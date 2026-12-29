"use client";

import React, { useRef, useState } from "react";
import { ImagePlus, Loader2, RefreshCw, Upload } from "lucide-react";
import {
  type PendingLocalUpload,
  type UploadedAssetRecord,
  uploadFileToCloudinary,
} from "@/lib/pending-uploads";

export type { PendingLocalUpload, UploadedAssetRecord };

interface CloudinaryUploadButtonProps {
  folder?: string;
  accept?: string;
  label?: string;
  multiple?: boolean;
  maxFiles?: number;
  /**
   * Deferred local-state flow: validates & creates local `blob:` preview entries
   * without uploading to Cloudinary until the parent form saves.
   */
  onQueueFiles?: (
    files: File[],
    folder: string
  ) => { queued: PendingLocalUpload[]; errors: string[] };
  onQueued?: (items: PendingLocalUpload[]) => void;
  /** Legacy immediate mode (prefer onQueueFiles + onQueued so Save controls uploads). */
  onUploaded?: (media: UploadedAssetRecord) => void;
  className?: string;
}

export function CloudinaryUploadButton({
  folder = "projects",
  accept = "image/*,video/*",
  label = "Upload Photo / Video",
  multiple = false,
  maxFiles = 15,
  onQueueFiles,
  onQueued,
  onUploaded,
  className = "",
}: CloudinaryUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastFilesRef = useRef<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");

  async function processFilesImmediate(files: File[]) {
    if (files.length === 0) return;
    lastFilesRef.current = [];
    setUploading(true);
    setError("");
    setProgressText(files.length > 1 ? `1/${files.length}` : "");

    const failedFiles: File[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (files.length > 1) {
          setProgressText(`${i + 1}/${files.length}`);
        }
        try {
          const uploaded = await uploadFileToCloudinary(file, folder);
          onUploaded?.(uploaded);
        } catch (err) {
          failedFiles.push(file);
          errors.push(
            err instanceof Error ? err.message : `Upload failed for ${file.name}.`
          );
        }
      }

      if (failedFiles.length > 0) {
        lastFilesRef.current = failedFiles;
        setError(
          failedFiles.length === 1
            ? errors[0]
            : `${failedFiles.length} of ${files.length} files failed: ${errors[0]}`
        );
      }
    } finally {
      setUploading(false);
      setProgressText("");
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    const cap = multiple ? Math.max(1, maxFiles) : 1;
    const bounded = picked.slice(0, cap);

    if (onQueueFiles && onQueued) {
      setError("");
      const { queued, errors } = onQueueFiles(bounded, folder);
      if (queued.length > 0) {
        onQueued(queued);
      }
      if (errors.length > 0) {
        setError(errors[0]);
      }
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    await processFilesImmediate(bounded);
  }

  const isDeferred = Boolean(onQueueFiles && onQueued);

  return (
    <div className="space-y-1.5">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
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
        ) : isDeferred ? (
          <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {uploading
          ? progressText
            ? `Uploading ${progressText}...`
            : "Uploading..."
          : label}
      </button>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rose-400">
          <span>{error}</span>
          {!isDeferred && lastFilesRef.current.length > 0 && !uploading && (
            <button
              type="button"
              onClick={() => {
                if (lastFilesRef.current.length > 0) {
                  void processFilesImmediate([...lastFilesRef.current]);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Retry Failed
            </button>
          )}
        </div>
      )}
    </div>
  );
}
