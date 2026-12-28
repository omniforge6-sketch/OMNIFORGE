"use client";

import React, { useRef, useState } from "react";
import { Loader2, RefreshCw, Upload } from "lucide-react";
import { authFetch } from "@/lib/api-client";

const ALLOWED_MEDIA_EXTENSIONS = new Set([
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

const ALLOWED_MODEL_EXTENSIONS = new Set(["glb", "gltf", "obj", "usdz", "fbx"]);
const DEFAULT_MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

interface UploadedMedia {
  url: string;
  publicId?: string;
  resourceType: "image" | "video" | "raw";
  fileName?: string;
}

interface CloudinaryUploadButtonProps {
  folder?: string;
  accept?: string;
  label?: string;
  onUploaded: (media: UploadedMedia) => void;
  className?: string;
}

function is3dModelFile(file: File): boolean {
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

export function CloudinaryUploadButton({
  folder = "projects",
  accept = "image/*,video/*",
  label = "Upload Photo / Video",
  onUploaded,
  className = "",
}: CloudinaryUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function processFileUpload(file: File) {
    lastFileRef.current = file;
    const ext = file.name.includes(".")
      ? file.name.split(".").pop()?.toLowerCase() || ""
      : "";
    const isModel = is3dModelFile(file);
    if (!ALLOWED_MEDIA_EXTENSIONS.has(ext) && !ALLOWED_MODEL_EXTENSIONS.has(ext)) {
      setError(
        `Unsupported format ".${ext || "unknown"}". Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV, GLB, GLTF, OBJ, USDZ, FBX.`
      );
      return;
    }

    const maxBytes = folder === "messages" ? 25 * 1024 * 1024 : DEFAULT_MAX_UPLOAD_BYTES;
    if (file.size <= 0 || file.size > maxBytes) {
      setError(
        `File must be under ${Math.round(maxBytes / (1024 * 1024))} MB before uploading.`
      );
      return;
    }

    setUploading(true);
    setError("");

    try {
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

        const resourceEndpoint = is3dModelFile(file)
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
            "Cloudinary upload failed.";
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

        onUploaded({
          url: finalUrl,
          publicId: uploadedPublicId,
          resourceType: mappedType,
          fileName: file.name,
        });
      } else {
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
              `Upload failed (HTTP ${proxyRes.status}).`
          );
        }

        onUploaded({
          url: String(proxyJson.url || ""),
          publicId: proxyJson.publicId ? String(proxyJson.publicId) : undefined,
          resourceType:
            proxyJson.resourceType === "video"
              ? "video"
              : proxyJson.resourceType === "raw"
                ? "raw"
                : "image",
          fileName: file.name,
        });
      }
      lastFileRef.current = null;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFileUpload(file);
  }

  return (
    <div className="space-y-1.5">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleFileChange}
        className="hidden"
      />
      <button
        type="button"
        disabled={uploading}
        aria-busy={uploading || undefined}
        onClick={() => inputRef.current?.click()}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-xs font-medium text-violet-200 transition disabled:opacity-50 cursor-pointer ${className}`}
      >
        {uploading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {uploading ? "Uploading..." : label}
      </button>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rose-400">
          <span>{error}</span>
          {lastFileRef.current && !uploading && (
            <button
              type="button"
              onClick={() => {
                if (lastFileRef.current) void processFileUpload(lastFileRef.current);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
