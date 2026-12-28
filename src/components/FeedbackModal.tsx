"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Star } from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import type { FeedbackItem, ProjectItem } from "@/types/domain";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  projects: ProjectItem[];
  preselectedProjectId?: string;
  onSubmitted?: (feedback: FeedbackItem) => void;
}

export function FeedbackModal({
  open,
  onClose,
  projects,
  preselectedProjectId,
  onSubmitted,
}: FeedbackModalProps) {
  const { user } = useAuth();
  const toast = useToast();
  const [projectId, setProjectId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientCompany, setClientCompany] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    clientName?: string;
    comment?: string;
  }>({});
  const [doneMessage, setDoneMessage] = useState("");
  const wasOpenRef = useRef(false);
  const submitIdemKeyRef = useRef("");

  useEffect(() => {
    if (user) {
      setClientName((prev) => prev || user.displayName || "");
    }
  }, [user]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setProjectId(preselectedProjectId || projects[0]?.id || "");
    } else if (open && preselectedProjectId) {
      setProjectId(preselectedProjectId);
    } else if (!open) {
      setComment("");
      setClientCompany("");
      setRating(5);
      setDoneMessage("");
      setError("");
      submitIdemKeyRef.current = "";
    }
    wasOpenRef.current = open;
  }, [open, preselectedProjectId, projects]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const nextFieldErrors: { clientName?: string; comment?: string } = {};
    if (!clientName.trim()) {
      nextFieldErrors.clientName = "Please enter your display name.";
    }
    if (comment.trim().length < 6) {
      nextFieldErrors.comment = "Please write at least 6 characters for your review.";
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError("Please review the highlighted fields before submitting.");
      return;
    }
    setFieldErrors({});
    setSubmitting(true);

    try {
      if (!submitIdemKeyRef.current) {
        submitIdemKeyRef.current =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const res = await authFetch("/api/feedback", {
        method: "POST",
        headers: {
          "Idempotency-Key": submitIdemKeyRef.current,
        },
        body: JSON.stringify({
          projectId,
          clientName,
          clientCompany,
          rating,
          comment,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status < 500) {
          submitIdemKeyRef.current = "";
        }
        throw new Error(data.error || "Unable to submit review.");
      }

      submitIdemKeyRef.current = "";

      setDoneMessage(
        data.requiresModeration
          ? "Thank you! Your review has been sent to our Admin moderation queue before going live."
          : "Thank you! Your review is now live on the showcase."
      );
      toast.success(
        "Review submitted",
        data.requiresModeration ? "Queued for Admin moderation." : "Published on showcase."
      );
      setComment("");
      if (data.feedback && onSubmitted) {
        onSubmitted(data.feedback as FeedbackItem);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to submit feedback.";
      setError(msg);
      toast.error("Failed to submit review", msg);
    } finally {
      setSubmitting(false);
    }
  }

  function handleClose() {
    setComment("");
    setClientCompany("");
    setRating(5);
    setDoneMessage("");
    setError("");
    onClose();
  }

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      titleId="feedback-modal-title"
      closeLabel="Close feedback modal"
      maxWidthClass="max-w-lg"
      className="p-4 sm:p-7"
    >
      {!user ? (
        <div className="py-6 text-center space-y-4">
          <h3 id="feedback-modal-title" className="font-display text-xl font-bold text-white">
            Sign in to Leave a Review
          </h3>
          <p className="text-sm text-gray-400">
            Client reviews are verified by email so feedback remains authentic and tied
            to real collaborations.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition"
            >
              Sign In to Review
            </Link>
          </div>
        </div>
      ) : doneMessage ? (
        <div role="status" aria-live="polite" className="py-6 text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-violet-400 mx-auto" aria-hidden="true" />
          <h3 id="feedback-modal-title" className="font-display text-xl font-bold text-white">
            Review Submitted
          </h3>
          <p className="text-sm text-gray-300">{doneMessage}</p>
          <button
            type="button"
            onClick={handleClose}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition cursor-pointer"
          >
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="pr-10">
            <h3 id="feedback-modal-title" className="font-display text-xl font-bold text-white">
              Share Project Feedback
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Signed in as <span className="text-violet-300">{user.email}</span>
            </p>
          </div>

          {error && (
            <div role="alert" aria-live="assertive" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

            <div>
              <label htmlFor="fb-project" className="block text-xs font-medium text-gray-300 mb-1.5">
                Related Project
              </label>
              <select
                id="fb-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="">General Studio Collaboration</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="fb-name" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Your Name
                </label>
                <input
                  id="fb-name"
                  type="text"
                  required
                  aria-invalid={Boolean(fieldErrors.clientName)}
                  aria-describedby={fieldErrors.clientName ? "fb-name-err" : undefined}
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (fieldErrors.clientName) {
                      setFieldErrors((p) => ({ ...p, clientName: undefined }));
                    }
                  }}
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:outline-none ${
                    fieldErrors.clientName
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.clientName && (
                  <p id="fb-name-err" className="mt-1 text-[11px] text-rose-300">
                    {fieldErrors.clientName}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="fb-company" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Company / Role
                </label>
                <input
                  id="fb-company"
                  type="text"
                  value={clientCompany}
                  onChange={(e) => setClientCompany(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-gray-300 mb-1.5">
                Rating
              </span>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={star <= rating}
                    onClick={() => setRating(star)}
                    className="p-1.5 rounded-lg hover:bg-white/5 transition cursor-pointer"
                    aria-label={`Rate ${star} ${star === 1 ? "star" : "stars"}`}
                  >
                    <Star
                      aria-hidden="true"
                      className={`w-6 h-6 ${
                        star <= rating
                          ? "text-amber-400 fill-amber-400"
                          : "text-gray-400"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="fb-comment" className="block text-xs font-medium text-gray-300 mb-1.5">
                Your Review *
              </label>
              <textarea
                id="fb-comment"
                required
                minLength={6}
                rows={4}
                aria-invalid={Boolean(fieldErrors.comment)}
                aria-describedby={fieldErrors.comment ? "fb-comment-err" : undefined}
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  if (fieldErrors.comment) {
                    setFieldErrors((p) => ({ ...p, comment: undefined }));
                  }
                }}
                placeholder="How was the delivery speed, quality, and communication?"
                className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                  fieldErrors.comment
                    ? "border-rose-500 focus:border-rose-400"
                    : "border-white/10 focus:border-violet-500"
                }`}
              />
              {fieldErrors.comment && (
                <p id="fb-comment-err" className="mt-1 text-[11px] text-rose-300">
                  {fieldErrors.comment}
                </p>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/10 text-xs text-gray-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {submitting ? "Submitting..." : "Submit Review"}
              </button>
            </div>
        </form>
      )}
    </ModalDialog>
  );
}
