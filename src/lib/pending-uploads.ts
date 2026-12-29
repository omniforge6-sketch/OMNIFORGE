"use client";

import { useCallback, useEffect, useRef } from "react";
import { authFetch } from "@/lib/api-client";

export const ALLOWED_MEDIA_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "mp4",
  "webm",
  "mov",
]);

export const ALLOWED_MODEL_EXTENSIONS = new Set(["glb", "gltf", "obj", "usdz", "fbx"]);
const DEFAULT_MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

export interface UploadedAssetRecord {
  url: string;
  publicId?: string;
  resourceType: "image" | "video" | "raw";
  deliveryType?: "upload" | "authenticated";
  fileName?: string;
  rollbackGrant?: { gu: string; ge: number; gs: string };
}

export interface PendingLocalUpload {
  localId: string;
  previewUrl: string;
  file: File;
  folder: string;
  resourceType: "image" | "video" | "raw";
  fileName: string;
}

export function is3dModelFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith(".glb") ||
    lower.endsWith(".gltf") ||
    lower.endsWith(".obj") ||
    lower.endsWith(".usdz") ||
    lower.endsWith(".fbx") ||
    file.type.startsWith("model/")
  );
}

export function getLocalResourceType(file: File): "image" | "video" | "raw" {
  if (is3dModelFile(file)) return "raw";
  if (file.type.startsWith("video/")) return "video";
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mov")) {
    return "video";
  }
  if (file.type.startsWith("image/")) return "image";
  const ext = lower.includes(".") ? lower.split(".").pop() || "" : "";
  if (ALLOWED_MEDIA_EXTENSIONS.has(ext) && ext !== "mp4" && ext !== "webm" && ext !== "mov") {
    return "image";
  }
  return "raw";
}

export function validateCandidateFile(file: File, folder: string): string | null {
  const ext = file.name.includes(".")
    ? file.name.split(".").pop()?.toLowerCase() || ""
    : "";
  if (!ALLOWED_MEDIA_EXTENSIONS.has(ext) && !ALLOWED_MODEL_EXTENSIONS.has(ext)) {
    return `Unsupported format ".${ext || "unknown"}" (${file.name}). Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV, GLB, GLTF, OBJ, USDZ, FBX.`;
  }

  const maxBytes = folder === "messages" ? 25 * 1024 * 1024 : DEFAULT_MAX_UPLOAD_BYTES;
  if (file.size <= 0 || file.size > maxBytes) {
    return `${file.name} must be under ${Math.round(maxBytes / (1024 * 1024))} MB before saving.`;
  }
  return null;
}

export async function uploadFileToCloudinary(
  file: File,
  folder: string
): Promise<UploadedAssetRecord> {
  const validationError = validateCandidateFile(file, folder);
  if (validationError) {
    throw new Error(validationError);
  }

  const isModel = is3dModelFile(file);
  const uploadKind = isModel ? "model3d" : "media";
  const signRes = await authFetch("/api/cloudinary/sign", {
    method: "POST",
    body: JSON.stringify({ folder, uploadKind }),
  });

  if (signRes.ok) {
    const signData = await signRes.json();
    const form = new FormData();
    form.append("file", file);
    form.append("api_key", signData.apiKey);
    form.append("timestamp", String(signData.timestamp));
    form.append("signature", signData.signature);
    form.append("folder", signData.folder);
    if (signData.deliveryType === "authenticated") {
      form.append("type", "authenticated");
    }
    if (signData.allowedFormats) {
      form.append("allowed_formats", String(signData.allowedFormats));
    }

    const resourceEndpoint = isModel
      ? "raw"
      : file.type.startsWith("video/")
        ? "video"
        : file.type.startsWith("image/")
          ? "image"
          : "auto";
    const uploadRes = await fetch(
      `https://api.cloudinary.com/v1_1/${signData.cloudName}/${resourceEndpoint}/upload`,
      { method: "POST", body: form }
    );
    const uploadText = await uploadRes.text();
    let uploadJson: Record<string, unknown> = {};
    try {
      uploadJson = JSON.parse(uploadText);
    } catch {
      uploadJson = {};
    }
    if (!uploadRes.ok) {
      const msg =
        (uploadJson?.error as { message?: string } | undefined)?.message ||
        `Cloudinary upload failed for ${file.name}.`;
      throw new Error(msg);
    }

    const mappedType: "image" | "video" | "raw" =
      uploadJson.resource_type === "video"
        ? "video"
        : uploadJson.resource_type === "raw"
          ? "raw"
          : "image";

    const uploadedPublicId = uploadJson.public_id ? String(uploadJson.public_id) : undefined;
    let finalUrl = String(uploadJson.secure_url || "");
    if (signData.deliveryType === "authenticated" && uploadedPublicId) {
      const q = new URLSearchParams({
        publicId: uploadedPublicId,
        rt: mappedType,
      });
      if (signData.privateGrant?.gu && signData.privateGrant?.ge && signData.privateGrant?.gs) {
        q.set("gu", String(signData.privateGrant.gu));
        q.set("ge", String(signData.privateGrant.ge));
        q.set("gs", String(signData.privateGrant.gs));
      }
      finalUrl = `/api/media/private?${q.toString()}`;
    }

    return {
      url: finalUrl,
      publicId: uploadedPublicId,
      resourceType: mappedType,
      deliveryType: signData.deliveryType === "authenticated" ? "authenticated" : "upload",
      fileName: file.name,
      rollbackGrant: signData.rollbackGrant,
    };
  }

  if (signRes.status === 401 || signRes.status === 403 || signRes.status === 503) {
    const signErr = await signRes.json().catch(() => ({}));
    throw new Error(signErr?.error || "Upload not authorized or unconfigured.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  const proxyRes = await authFetch("/api/upload", {
    method: "POST",
    body: formData,
  });
  const proxyText = await proxyRes.text();
  let proxyJson: Record<string, unknown> = {};
  try {
    proxyJson = JSON.parse(proxyText);
  } catch {
    proxyJson = {};
  }
  if (!proxyRes.ok) {
    throw new Error(
      (typeof proxyJson.error === "string" && proxyJson.error) ||
        `Upload failed for ${file.name} (HTTP ${proxyRes.status}).`
    );
  }

  return {
    url: String(proxyJson.url || ""),
    publicId: proxyJson.publicId ? String(proxyJson.publicId) : undefined,
    resourceType:
      proxyJson.resourceType === "video"
        ? "video"
        : proxyJson.resourceType === "raw"
          ? "raw"
          : "image",
    deliveryType: proxyJson.deliveryType === "authenticated" ? "authenticated" : "upload",
    fileName: file.name,
    rollbackGrant: proxyJson.rollbackGrant as
      | { gu: string; ge: number; gs: string }
      | undefined,
  };
}

export async function rollbackUploadedAssets(
  assets: UploadedAssetRecord[]
): Promise<void> {
  const candidates = assets.filter((a) => Boolean(a.publicId));
  if (candidates.length === 0) return;

  try {
    await authFetch("/api/cloudinary/rollback", {
      method: "POST",
      body: JSON.stringify({
        assets: candidates.map((a) => ({
          publicId: a.publicId,
          resourceType: a.resourceType,
          deliveryType: a.deliveryType || "upload",
          rollbackGrant: a.rollbackGrant,
        })),
      }),
    });
  } catch {
    // Best-effort immediate rollback; daily cron cleanup sweeps remaining orphans after grace period.
  }
}

export interface DeferredUploadSession {
  resolveUrl: (maybeBlobUrl: string) => string;
  getPublicId: (maybeBlobUrlOrRemoteUrl: string) => string | undefined;
  uploadedAssets: UploadedAssetRecord[];
  commitCleanup: () => void;
  rollback: () => Promise<void>;
}

/**
 * Manages local blob previews queued before saving, uploading selected files to
 * Cloudinary only when committing changes, and providing compensating rollback
 * if the subsequent database write fails.
 */
export function usePendingUploads() {
  const pendingRef = useRef<Map<string, PendingLocalUpload>>(new Map());
  const resolvedPublicIdsRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const refMap = pendingRef.current;
    return () => {
      for (const item of refMap.values()) {
        if (item.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      refMap.clear();
    };
  }, []);

  const queueFiles = useCallback(
    (files: File[], folder: string): { queued: PendingLocalUpload[]; errors: string[] } => {
      const queued: PendingLocalUpload[] = [];
      const errors: string[] = [];

      for (const file of files) {
        const err = validateCandidateFile(file, folder);
        if (err) {
          errors.push(err);
          continue;
        }
        const previewUrl = URL.createObjectURL(file);
        const entry: PendingLocalUpload = {
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          previewUrl,
          file,
          folder,
          resourceType: getLocalResourceType(file),
          fileName: file.name,
        };
        pendingRef.current.set(previewUrl, entry);
        queued.push(entry);
      }

      return { queued, errors };
    },
    []
  );

  const discardPreview = useCallback((url?: string | null) => {
    if (!url || !url.startsWith("blob:")) return;
    const existing = pendingRef.current.get(url);
    if (existing) {
      URL.revokeObjectURL(existing.previewUrl);
      pendingRef.current.delete(url);
    }
  }, []);

  const clearAll = useCallback(() => {
    for (const item of pendingRef.current.values()) {
      if (item.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
    pendingRef.current.clear();
  }, []);

  const registerKnownPublicId = useCallback((url: string, publicId?: string) => {
    if (url && publicId) {
      resolvedPublicIdsRef.current.set(url, publicId);
    }
  }, []);

  const commitUploads = useCallback(
    async (
      candidateUrls: Array<string | null | undefined>,
      onProgress?: (completed: number, total: number) => void
    ): Promise<DeferredUploadSession> => {
      const uniquePendingUrls: string[] = [];
      const seen = new Set<string>();

      for (const raw of candidateUrls) {
        const url = String(raw || "").trim();
        if (!url || seen.has(url)) continue;
        seen.add(url);
        if (url.startsWith("blob:") && pendingRef.current.has(url)) {
          uniquePendingUrls.push(url);
        }
      }

      const blobToRemote = new Map<string, UploadedAssetRecord>();
      const uploadedAssets: UploadedAssetRecord[] = [];

      try {
        for (let i = 0; i < uniquePendingUrls.length; i += 1) {
          const previewUrl = uniquePendingUrls[i];
          const item = pendingRef.current.get(previewUrl);
          if (!item) continue;
          const uploaded = await uploadFileToCloudinary(item.file, item.folder);
          blobToRemote.set(previewUrl, uploaded);
          uploadedAssets.push(uploaded);
          if (uploaded.publicId) {
            resolvedPublicIdsRef.current.set(uploaded.url, uploaded.publicId);
          }
          onProgress?.(i + 1, uniquePendingUrls.length);
        }
      } catch (err) {
        await rollbackUploadedAssets(uploadedAssets);
        throw err;
      }

      return {
        resolveUrl(maybeBlobUrl: string): string {
          const trimmed = String(maybeBlobUrl || "").trim();
          const uploaded = blobToRemote.get(trimmed);
          return uploaded ? uploaded.url : trimmed;
        },
        getPublicId(urlOrBlob: string): string | undefined {
          const trimmed = String(urlOrBlob || "").trim();
          const uploaded = blobToRemote.get(trimmed);
          if (uploaded?.publicId) return uploaded.publicId;
          return resolvedPublicIdsRef.current.get(trimmed);
        },
        uploadedAssets,
        commitCleanup() {
          for (const previewUrl of uniquePendingUrls) {
            const existing = pendingRef.current.get(previewUrl);
            if (existing) {
              URL.revokeObjectURL(existing.previewUrl);
              pendingRef.current.delete(previewUrl);
            }
          }
        },
        async rollback() {
          await rollbackUploadedAssets(uploadedAssets);
        },
      };
    },
    []
  );

  return {
    queueFiles,
    discardPreview,
    clearAll,
    registerKnownPublicId,
    commitUploads,
  };
}
