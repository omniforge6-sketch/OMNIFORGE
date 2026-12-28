"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";

interface AdminMfaGateProps {
  mode: "verify" | "enroll";
}

export function AdminMfaGate({ mode }: AdminMfaGateProps) {
  const { user, refreshSession, signOut } = useAuth();
  const toast = useToast();

  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Enrollment state (only when REQUIRE_ADMIN_MFA=true forces setup on login)
  const [setupSecret, setSetupSecret] = useState("");
  const [otpauthUri, setOtpauthUri] = useState("");
  const [loadingSetup, setLoadingSetup] = useState(mode === "enroll");
  const [recoveryCodesOnce, setRecoveryCodesOnce] = useState<string[] | null>(null);

  useEffect(() => {
    if (mode !== "enroll") return;
    let active = true;
    setLoadingSetup(true);
    authFetch("/api/auth/mfa/enroll", {
      method: "POST",
      body: JSON.stringify({ action: "start" }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.manualSecret) {
          setSetupSecret(String(data.manualSecret));
          setOtpauthUri(String(data.otpauthUri || ""));
        } else {
          setError(data?.error || "Unable to prepare authenticator enrollment.");
        }
      })
      .catch(() => {
        if (active) setError("Unable to reach 2FA setup service.");
      })
      .finally(() => {
        if (active) setLoadingSetup(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await authFetch("/api/auth/mfa/verify", {
        method: "POST",
        body: JSON.stringify(
          useRecovery
            ? { recoveryCode: recoveryCode.trim() }
            : { code: code.trim() }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Invalid verification code.");
      }
      toast.success("Admin 2FA verified");
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : "2FA verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmEnroll(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await authFetch("/api/auth/mfa/enroll", {
        method: "POST",
        body: JSON.stringify({ action: "confirm", code: code.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to activate 2FA.");
      }
      if (Array.isArray(data.recoveryCodes)) {
        setRecoveryCodesOnce(data.recoveryCodes as string[]);
      } else {
        await refreshSession();
      }
      toast.success("Authenticator App 2FA activated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify setup code.");
    } finally {
      setSubmitting(false);
    }
  }

  if (recoveryCodesOnce) {
    return (
      <div className="min-h-[100dvh] bg-[var(--of-canvas,#08090c)] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-emerald-500/35 bg-[#11131A] p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-300">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                Save Your Backup Recovery Codes
              </h1>
              <p className="text-xs text-gray-300">
                Shown once only. Each code can recover one lost device login.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#0B0C10] p-4 font-mono text-xs text-violet-200">
            {recoveryCodesOnce.map((rc) => (
              <div key={rc} className="px-2 py-1 rounded bg-white/[0.04] text-center">
                {rc}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => {
                void navigator.clipboard.writeText(recoveryCodesOnce.join("\n"));
                toast.success("Copied recovery codes");
              }}
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy Codes
            </Button>
            <Button
              variant="primary"
              size="sm"
              fullWidth
              onClick={() => void refreshSession()}
            >
              Continue to Admin Panel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--of-canvas,#08090c)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#11131A] p-6 sm:p-8 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-300">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-white">
              {mode === "enroll"
                ? "Admin 2FA Setup Required"
                : "Admin Two-Factor Verification"}
            </h1>
            <p className="text-xs text-gray-400 truncate">{user?.email}</p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {mode === "enroll" ? (
          <form onSubmit={handleConfirmEnroll} noValidate className="space-y-4">
            <p className="text-xs text-gray-300 leading-relaxed">
              Add this secret key to Google Authenticator, Authy, 1Password, or Apple
              Passwords, then enter the 6-digit code to unlock Admin controls.
            </p>
            {loadingSetup ? (
              <p className="text-xs text-gray-400">Generating encrypted TOTP key...</p>
            ) : (
              setupSecret && (
                <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-gray-400">Setup Key (Base32)</span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(setupSecret);
                        toast.success("Copied TOTP key");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      Copy
                    </button>
                  </div>
                  <p className="font-mono text-xs text-white break-all tracking-wider">
                    {setupSecret}
                  </p>
                  {otpauthUri && (
                    <a
                      href={otpauthUri}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-300 hover:underline pt-1"
                    >
                      <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                      Open Authenticator App
                    </a>
                  )}
                </div>
              )
            )}

            <div>
              <label
                htmlFor="mfa-enroll-code"
                className="block text-xs font-medium text-gray-300 mb-1.5"
              >
                6-Digit Authenticator Code
              </label>
              <input
                id="mfa-enroll-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="w-full rounded-xl border border-white/15 bg-[#0B0C10] px-3.5 py-2.5 text-base font-mono tracking-[0.35em] text-white placeholder:text-gray-400 focus:border-violet-500"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              loading={submitting}
              disabled={loadingSetup || code.length !== 6}
            >
              Activate 2FA &amp; Enter Admin
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerifySubmit} noValidate className="space-y-4">
            <p className="text-xs text-gray-300 leading-relaxed">
              {useRecovery
                ? "Enter one of your single-use backup recovery codes (XXXX-XXXX)."
                : "Enter the 6-digit code shown in your Authenticator App for this Admin account."}
            </p>

            {useRecovery ? (
              <div>
                <label
                  htmlFor="mfa-recovery-input"
                  className="block text-xs font-medium text-gray-300 mb-1.5"
                >
                  Backup Recovery Code
                </label>
                <input
                  id="mfa-recovery-input"
                  type="text"
                  required
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                  placeholder="ABCD-EFGH"
                  className="w-full rounded-xl border border-white/15 bg-[#0B0C10] px-3.5 py-2.5 text-sm font-mono tracking-widest text-white placeholder:text-gray-400 focus:border-violet-500"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="mfa-totp-input"
                  className="block text-xs font-medium text-gray-300 mb-1.5"
                >
                  6-Digit Code
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-violet-400 absolute left-3.5 top-3"
                    aria-hidden="true"
                  />
                  <input
                    id="mfa-totp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-xl border border-white/15 bg-[#0B0C10] pl-10 pr-3.5 py-2.5 text-base font-mono tracking-[0.35em] text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-sans placeholder:text-gray-400 focus:border-violet-500"
                  />
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              loading={submitting}
              disabled={useRecovery ? recoveryCode.trim().length < 8 : code.length !== 6}
            >
              Verify &amp; Unlock Admin
            </Button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setUseRecovery((v) => !v);
                  setError("");
                }}
                className="text-violet-300 hover:text-violet-200 underline cursor-pointer"
              >
                {useRecovery ? "Use Authenticator Code" : "Use Recovery Code"}
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1 text-gray-400 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </form>
        )}

        <div className="pt-2 border-t border-white/[0.08] text-center">
          <Link href="/" className="text-xs text-gray-400 hover:text-white">
            Back to Public Showcase
          </Link>
        </div>
      </div>
    </div>
  );
}
