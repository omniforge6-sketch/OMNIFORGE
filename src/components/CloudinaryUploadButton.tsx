"use client";

import React, { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { authFetch } from "@/lib/api-client";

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
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError("");

    try {
      const signRes = await authFetch("/api/cloudinary/sign", {
        method: "POST",
        body: JSON.stringify({ folder }),
      });

      if (signRes.ok) {
        const signData = await signRes.json();
        const form = new FormData();
        form.append("file", file);
        form.append("api_key", signData.apiKey);
        form.append("timestamp", String(signData.timestamp));
        form.append("signature", signData.signature);
        form.append("folder", signData.folder);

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

        onUploaded({
          url: String(uploadJson.secure_url || ""),
          publicId: uploadJson.public_id ? String(uploadJson.public_id) : undefined,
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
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
        onClick={() => inputRef.current?.click()}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-xs font-medium text-violet-200 transition disabled:opacity-50 cursor-pointer ${className}`}
      >
        {uploading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Upload className="w-3.5 h-3.5" />
        )}
        {uploading ? "Uploading to Cloudinary..." : label}
      </button>
      {error && <p className="text-xs text-rose-400">{error}</p>}
    </div>
  );
}
