"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";

interface MfaState {
  enabled: boolean;
  verifiedForSession: boolean;
  recoveryCodesRemaining: number;
  requiresEnrollment: boolean;
}

export function AdminMfaSettings() {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const [status, setStatus] = useState<MfaState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [setupSecret, setSetupSecret] = useState("");
  const [otpauthUri, setOtpauthUri] = useState("");
  const [confirmCode, setConfirmCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [recoveryCodesOnce, setRecoveryCodesOnce] = useState<string[] | null>(null);

  const loadMfaStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/auth/mfa");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.mfaStatus) {
        setStatus(data.mfaStatus as MfaState);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMfaStatus();
  }, [loadMfaStatus]);

  async function handleStartEnroll() {
    setBusy(true);
    setError("");
    setRecoveryCodesOnce(null);
    try {
      const res = await authFetch("/api/auth/mfa/enroll", {
        method: "POST",
        body: JSON.stringify({ action: "start" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to start 2FA enrollment.");
      setSetupSecret(String(data.manualSecret || ""));
      setOtpauthUri(String(data.otpauthUri || ""));
      setConfirmCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initialize 2FA.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmEnroll(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await authFetch("/api/auth/mfa/enroll", {
        method: "POST",
        body: JSON.stringify({ action: "confirm", code: confirmCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Code verification failed.");

      setSetupSecret("");
      setOtpauthUri("");
      setConfirmCode("");
      if (Array.isArray(data.recoveryCodes)) {
        setRecoveryCodesOnce(data.recoveryCodes as string[]);
      }
      toast.success("Admin 2FA enabled", "Save your one-time recovery codes.");
      await Promise.all([loadMfaStatus(), refreshSession()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableMfa(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await authFetch("/api/auth/mfa/disable", {
        method: "POST",
        body: JSON.stringify({ code: disableCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to disable 2FA.");
      setDisableCode("");
      setRecoveryCodesOnce(null);
      toast.success("Admin 2FA disabled");
      await Promise.all([loadMfaStatus(), refreshSession()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disable 2FA.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-violet-500/30 bg-[#11131A] p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl border border-violet-500/35 bg-violet-600/15 flex items-center justify-center text-violet-300 shrink-0">
            {status?.enabled ? (
              <ShieldCheck className="w-5 h-5 text-emerald-300" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-300" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Admin Two-Factor Authentication (TOTP Authenticator)
            </h3>
            <p className="text-xs text-gray-300 mt-0.5">
              Protect your Admin account against stolen Google sessions or inbox compromises with an authenticator app and encrypted recovery codes.
            </p>
          </div>
        </div>
        {!loading && status && (
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-semibold border ${
              status.enabled
                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/35 bg-amber-500/15 text-amber-200"
            }`}
          >
            {status.enabled
              ? `2FA Active (${status.recoveryCodesRemaining} backup codes left)`
              : "2FA Not Enrolled"}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {recoveryCodesOnce && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Save Your 8 One-Time Recovery Codes Now (Shown Once)
            </p>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                void navigator.clipboard.writeText(recoveryCodesOnce.join("\n"));
                toast.success("Copied recovery codes");
              }}
            >
              <Copy className="w-3 h-3" aria-hidden="true" />
              Copy All
            </Button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs text-white">
            {recoveryCodesOnce.map((rc) => (
              <div
                key={rc}
                className="rounded-lg border border-white/10 bg-[#0B0C10] px-2.5 py-1.5 text-center"
              >
                {rc}
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && !status?.enabled && !setupSecret && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-gray-400">
            Supports Google Authenticator, Authy, 1Password, Bitwarden, and Apple Passwords.
          </span>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() => void handleStartEnroll()}
          >
            <Smartphone className="w-4 h-4" aria-hidden="true" />
            Enable Authenticator App 2FA
          </Button>
        </div>
      )}

      {setupSecret && (
        <form
          onSubmit={handleConfirmEnroll}
          className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Step 1: Add Setup Key to Your Authenticator App
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(setupSecret);
                toast.success("Copied secret key");
              }}
              className="inline-flex items-center gap-1 text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy Key
            </button>
          </div>
          <p className="font-mono text-xs text-violet-200 break-all bg-white/[0.04] rounded-xl px-3 py-2">
            {setupSecret}
          </p>
          {otpauthUri && (
            <a
              href={otpauthUri}
              className="inline-flex items-center gap-1.5 text-xs text-violet-300 hover:underline"
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              Open in Authenticator App
            </a>
          )}
          <div className="flex flex-wrap items-end gap-2 pt-1">
            <div className="flex-1 min-w-[180px]">
              <label
                htmlFor="admin-mfa-confirm"
                className="block text-[11px] text-gray-300 mb-1"
              >
                Step 2: Enter 6-Digit Verification Code
              </label>
              <input
                id="admin-mfa-confirm"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={confirmCode}
                onChange={(e) =>
                  setConfirmCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="123456"
                className="w-full rounded-xl border border-white/15 bg-[#11131A] px-3 py-2 text-sm font-mono tracking-[0.3em] text-white"
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={busy}
              disabled={confirmCode.length !== 6}
            >
              Confirm &amp; Activate
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSetupSecret("");
                setOtpauthUri("");
                setConfirmCode("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {!loading && status?.enabled && !setupSecret && (
        <form
          onSubmit={handleDisableMfa}
          className="rounded-2xl border border-white/[0.08] bg-[#0B0C10] p-4 flex flex-wrap items-end justify-between gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label
              htmlFor="admin-mfa-disable"
              className="block text-[11px] text-gray-300 mb-1"
            >
              Enter current 6-digit code to disable or rotate 2FA
            </label>
            <div className="relative">
              <KeyRound
                className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5"
                aria-hidden="true"
              />
              <input
                id="admin-mfa-disable"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={disableCode}
                onChange={(e) =>
                  setDisableCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="123456"
                className="w-full rounded-xl border border-white/15 bg-[#11131A] pl-9 pr-3 py-2 text-xs font-mono tracking-[0.25em] text-white"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={busy}
              onClick={() => void handleStartEnroll()}
            >
              Rotate Key
            </Button>
            <Button
              type="submit"
              variant="destructive"
              size="sm"
              loading={busy}
              disabled={disableCode.length !== 6}
            >
              Disable 2FA
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
