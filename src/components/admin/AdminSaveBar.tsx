"use client";

import { CheckCircle2, Loader2, Save } from "lucide-react";

interface AdminSaveBarProps {
  dirty?: boolean;
  saving?: boolean;
  buttonLabel?: string;
  idleNote?: string;
  dirtyNote?: string;
  savedMessage?: string;
  errorMessage?: string;
  type?: "button" | "submit";
  onSave?: () => void;
}

/**
 * Sticky bottom Save bar for Admin forms so admins always see a visible Save button
 * right after entering or modifying data, with inline save status and error feedback.
 */
export function AdminSaveBar({
  dirty = false,
  saving = false,
  buttonLabel = "Save Changes",
  idleNote = "Existing database entries are preserved when you save updates.",
  dirtyNote = "You have unsaved changes. Click Save to store them in Firestore.",
  savedMessage = "",
  errorMessage = "",
  type = "button",
  onSave,
}: AdminSaveBarProps) {
  return (
    <div
      className={`sticky bottom-3 z-20 rounded-2xl border p-3.5 sm:p-4 backdrop-blur-xl transition ${
        dirty
          ? "border-violet-500/70 bg-[#151725]/95 shadow-[0_12px_36px_rgba(124,58,237,0.3)]"
          : "border-white/10 bg-[#11131A]/95 shadow-lg"
      }`}
    >
      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {savedMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mb-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{savedMessage}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {dirty && (
              <span
                aria-hidden="true"
                className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse motion-reduce:animate-none shrink-0"
              />
            )}
            <p className="text-xs font-medium text-gray-200">
              {dirty ? dirtyNote : idleNote}
            </p>
          </div>
        </div>

        <button
          type={type}
          disabled={saving || (type === "button" && !onSave)}
          onClick={type === "button" ? onSave : undefined}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer shrink-0"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4" aria-hidden="true" />
          )}
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
