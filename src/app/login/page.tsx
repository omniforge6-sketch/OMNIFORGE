"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Link2,
  Mail,
  RotateCcw,
} from "lucide-react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import {
  AccountLinkRequiredError,
  getPostLoginPathForRole,
  useAuth,
} from "@/context/AuthContext";
import { isValidEmailAddress } from "@/lib/validation-core";

function getSafeNextPath(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("next");
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return null;
  }
  try {
    const resolved = new URL(raw, window.location.origin);
    if (resolved.origin !== window.location.origin) return null;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const {
    user,
    loading,
    firebaseConfigured,
    pendingLink,
    clearPendingLink,
    requestEmailOtp,
    verifyEmailOtp,
    signInWithGoogle,
  } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [infoBanner, setInfoBanner] = useState("");
  const [error, setError] = useState("");
  const [organizationUrl, setOrganizationUrl] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; otp?: string }>({});
  const formStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!loading && user && !submitting && !sendingOtp && !pendingLink) {
      router.replace(getSafeNextPath() || getPostLoginPathForRole(user.role));
    }
  }, [user, loading, submitting, sendingOtp, pendingLink, router]);

  const otpTimerActive = step === "otp" && (resendIn > 0 || otpSecondsLeft > 0);

  useEffect(() => {
    if (!otpTimerActive) return;
    const timer = setInterval(() => {
      setResendIn((prev) => (prev > 1 ? prev - 1 : 0));
      setOtpSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpTimerActive]);

  async function sendCode() {
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      setFieldErrors({ email: "Please enter a valid email address (name@domain.com)." });
      setError("Please enter a valid email address.");
      return;
    }
    setFieldErrors({});
    setSendingOtp(true);
    setError("");
    setInfoBanner("");

    try {
      const result = await requestEmailOtp(cleanEmail, {
        captchaToken: captchaToken || undefined,
        organizationUrl: organizationUrl || undefined,
        formStartedAt: formStartedAtRef.current,
      });
      const validSeconds = result.expiresInSeconds ?? 30;
      setEmail(cleanEmail);
      setStep("otp");
      setOtp("");
      setCaptchaReset((prev) => prev + 1);
      setResendIn(result.retryAfterSeconds ?? 30);
      setOtpSecondsLeft(validSeconds);
      setInfoBanner(
        `We sent a 6-digit login OTP to ${cleanEmail}. Valid for ${validSeconds} seconds.`
      );
    } catch (err) {
      setCaptchaReset((prev) => prev + 1);
      setError(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (step === "email") {
      await sendCode();
      return;
    }

    const cleanOtp = otp.replace(/\s+/g, "").trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setFieldErrors({ otp: "Enter the exact 6-digit numeric OTP from your inbox." });
      setError("Please enter the 6-digit code sent to your email.");
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    setError("");

    try {
      const result = await verifyEmailOtp(email, cleanOtp);
      router.replace(getSafeNextPath() || result.redirectTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    setSubmitting(true);
    setError("");
    setInfoBanner("");

    try {
      const result = await signInWithGoogle();
      router.replace(getSafeNextPath() || result.redirectTo);
    } catch (err) {
      if (err instanceof AccountLinkRequiredError) {
        setEmail(err.pendingLink.email);
        setStep("email");
        setOtp("");
        setError("");
        return;
      }
      const msg = err instanceof Error ? err.message : "Google Sign-In failed.";
      if (msg.includes("auth/operation-not-allowed")) {
        setError(
          "Google Sign-In is disabled in Firebase Console. Enable Google under Authentication → Sign-in method."
        );
      } else if (msg.includes("auth/unauthorized-domain")) {
        setError(
          "This domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains."
        );
      } else if (msg.includes("auth/popup-closed-by-user")) {
        setError("Google sign-in popup was closed before completing.");
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 flex flex-col justify-center px-3.5 sm:px-4 py-8 sm:py-12 relative overflow-hidden">
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-96 w-96 rounded-full bg-violet-600/15 blur-[130px]" />

      <div className="relative mx-auto w-full max-w-md space-y-5 sm:space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-gray-400 hover:text-white transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Showcase
        </Link>

        <div className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-5 sm:p-8 shadow-2xl space-y-5 sm:space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl overflow-hidden border border-violet-500/35 bg-[#0F1014] flex items-center justify-center shadow-[0_0_24px_rgba(124,58,237,0.35)]">
                <img
                  src="/logo-mark.png"
                  alt="OMNIFORGE"
                  width={44}
                  height={44}
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <p className="font-display text-sm font-bold tracking-wider text-white">
                  OMNIFORGE
                </p>
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-gray-400">
                  Everything Services
                </p>
              </div>
            </div>
            <h1 className="font-display text-2xl font-bold text-white pt-1">
              Sign in or get started
            </h1>
            <p className="text-xs sm:text-sm text-gray-400">
              Sign up directly with Google, or enter your email ID to receive a one-time
              verification code (OTP).
            </p>
          </div>

          {!firebaseConfigured && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                Firebase Client SDK not configured yet
              </div>
              <p className="text-amber-200/80">
                Add your <code className="text-white">NEXT_PUBLIC_FIREBASE_*</code>{" "}
                keys in <code className="text-white">.env.local</code>, then visit{" "}
                <Link href="/setup" className="underline text-white">
                  /setup
                </Link>{" "}
                to claim the first Admin account.
              </p>
            </div>
          )}

          {pendingLink && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl border border-violet-500/45 bg-violet-600/15 p-4 text-xs text-violet-100 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Link2 className="w-4 h-4 text-violet-300" aria-hidden="true" />
                  Verify Email OTP to Link Google
                </span>
                <button
                  type="button"
                  onClick={clearPendingLink}
                  className="text-[11px] text-gray-300 hover:text-white underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <p className="text-gray-200 leading-relaxed">
                An account for <strong className="text-white">{pendingLink.email}</strong>{" "}
                already exists. Verify via Email OTP below to sign in and connect Google
                to your single account automatically.
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          {infoBanner && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoBanner}</span>
            </div>
          )}

          {/* Option 1: Direct Sign Up / Login with Google */}
          <button
            type="button"
            disabled={submitting || sendingOtp || !firebaseConfigured}
            onClick={handleGoogle}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.11] text-sm font-semibold text-white shadow-sm transition disabled:opacity-50 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
              />
              <path
                fill="#34A853"
                d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5c-3.7 0-6.9 2.1-8.4 4.9z"
              />
              <path
                fill="#FBBC05"
                d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-3-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.7-1.7-5.5-4l-3.2 2.5c1.5 3 4.7 5.2 8.7 5.2z"
              />
              <path
                fill="#4285F4"
                d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.5-2.2 3.3l3 2.4c1.8-1.6 2.8-4.1 2.8-8z"
              />
            </svg>
            Sign up / Continue with Google
          </button>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-white/10" />
            <span className="mx-3 text-[11px] uppercase tracking-wider text-gray-400">
              or login with email otp
            </span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          {/* Option 2: Email ID + OTP Login */}
          <form onSubmit={handleOtpSubmit} noValidate className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-gray-300"
                >
                  Email ID
                </label>
                {step === "otp" && (
                  <button
                    type="button"
                    disabled={submitting || sendingOtp}
                    onClick={() => {
                      setStep("email");
                      setOtp("");
                      setError("");
                      setInfoBanner("");
                    }}
                    className="text-[11px] text-violet-300 hover:text-violet-200 underline cursor-pointer"
                  >
                    Change email
                  </button>
                )}
              </div>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-gray-400 absolute left-3.5 top-3"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  readOnly={step === "otp"}
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "auth-email-err" : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                    if (error) setError("");
                  }}
                  placeholder="you@domain.com"
                  className={`w-full rounded-xl border bg-[#0B0C10] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.email
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  } ${step === "otp" ? "opacity-75 cursor-not-allowed" : ""}`}
                />
              </div>
              {fieldErrors.email && (
                <p id="auth-email-err" className="mt-1 text-[11px] text-rose-300">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            {step === "otp" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-otp"
                    className="block text-xs font-medium text-gray-300"
                  >
                    6-Digit OTP Code
                  </label>
                  <span
                    className={`text-[11px] tabular-nums font-medium ${
                      otpSecondsLeft === 0
                        ? "text-rose-400"
                        : otpSecondsLeft <= 10
                          ? "text-amber-300"
                          : "text-gray-400"
                    }`}
                  >
                    {otpSecondsLeft > 0
                      ? `Expires in ${otpSecondsLeft}s`
                      : "Code expired — click Resend OTP"}
                  </span>
                </div>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-violet-400 absolute left-3.5 top-3"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    aria-invalid={Boolean(fieldErrors.otp)}
                    aria-describedby={fieldErrors.otp ? "auth-otp-err" : undefined}
                    value={otp}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                      setOtp(digits);
                      if (fieldErrors.otp) setFieldErrors((p) => ({ ...p, otp: undefined }));
                      if (error) setError("");
                    }}
                    placeholder="Enter 6-digit OTP"
                    className={`w-full rounded-xl border bg-[#0B0C10] pl-10 pr-3.5 py-2.5 text-base font-mono tracking-[0.35em] text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-sans placeholder:text-gray-400 focus:outline-none ${
                      fieldErrors.otp
                        ? "border-rose-500 focus:border-rose-400"
                        : "border-violet-500/40 focus:border-violet-500"
                    }`}
                  />
                </div>
                {fieldErrors.otp && (
                  <p id="auth-otp-err" className="mt-1 text-[11px] text-rose-300">
                    {fieldErrors.otp}
                  </p>
                )}
              </div>
            )}

            <div className="hidden" aria-hidden="true">
              <label htmlFor="auth-org-url">Organization Website</label>
              <input
                id="auth-org-url"
                name="organizationUrl"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={organizationUrl}
                onChange={(e) => setOrganizationUrl(e.target.value)}
              />
            </div>

            <TurnstileWidget onToken={setCaptchaToken} resetSignal={captchaReset} />

            {step === "email" ? (
              <Button
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                loading={sendingOtp}
                disabled={submitting || !firebaseConfigured}
              >
                Send OTP
              </Button>
            ) : (
              <div className="space-y-2.5">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  fullWidth
                  loading={submitting}
                  disabled={sendingOtp || !firebaseConfigured || otp.length !== 6}
                >
                  Verify OTP &amp; Login
                </Button>

                <button
                  type="button"
                  disabled={resendIn > 0 || sendingOtp || submitting}
                  onClick={sendCode}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-white/10 bg-[#0B0C10] hover:border-white/25 text-xs text-gray-300 hover:text-white transition disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  {resendIn > 0
                    ? `Resend OTP in ${resendIn}s`
                    : sendingOtp
                      ? "Sending new OTP..."
                      : "Resend OTP"}
                </button>
              </div>
            )}
          </form>

          <p className="text-center text-[11px] text-gray-400">
            By signing in, you agree to our{" "}
            <Link href="/privacy" className="text-violet-400 hover:text-violet-300">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link href="/terms" className="text-violet-400 hover:text-violet-300">
              Terms
            </Link>
            . Setting up a fresh deployment?{" "}
            <Link href="/setup" className="text-violet-400 hover:text-violet-300">
              Setup Checklist
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
