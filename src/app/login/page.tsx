"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { getPostLoginPathForRole, useAuth } from "@/context/AuthContext";

function getSafeNextPath(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("next");
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export default function LoginPage() {
  const {
    user,
    loading,
    firebaseConfigured,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
  } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && user) {
      router.replace(getSafeNextPath() || getPostLoginPathForRole(user.role));
    }
  }, [user, loading, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const result =
        mode === "signin"
          ? await signInWithEmail(email, password)
          : await signUpWithEmail(name, email, password);

      router.replace(getSafeNextPath() || result.redirectTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    setSubmitting(true);
    setError("");

    try {
      const result = await signInWithGoogle();
      router.replace(getSafeNextPath() || result.redirectTo);
    } catch (err) {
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
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Showcase
        </Link>

        <div className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-5 sm:p-8 shadow-2xl space-y-5 sm:space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl overflow-hidden border border-violet-500/35 bg-[#0F1014] flex items-center justify-center shadow-[0_0_24px_rgba(124,58,237,0.35)]">
                <img
                  src="/logo-mark.png"
                  alt="OMNIFORGE"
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
              {mode === "signin" ? "Sign in to your portal" : "Create your account"}
            </h1>
            <p className="text-xs sm:text-sm text-gray-400">
              Clients go straight to our Services showcase (with Settings to track
              requests); Team Members and Admins route to their workspaces.
            </p>
          </div>

          {!firebaseConfigured && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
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

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-[#0B0C10] p-1">
            <button
              type="button"
              aria-pressed={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setError("");
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "signin"
                  ? "bg-violet-600 text-white"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              aria-pressed={mode === "signup"}
              onClick={() => {
                setMode("signup");
                setError("");
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "signup"
                  ? "bg-violet-600 text-white"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="block text-xs font-medium text-gray-300 mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-gray-400 absolute left-3.5 top-3"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-full-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-xl border border-white/10 bg-[#0B0C10] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-gray-300 mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-gray-400 absolute left-3.5 top-3"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-gray-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-gray-400 absolute left-3.5 top-3"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] pl-10 pr-11 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-white transition cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !firebaseConfigured}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.4)] transition disabled:opacity-50 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === "signin" ? "Sign In with Email" : "Create Account"}
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-white/10" />
            <span className="mx-3 text-[11px] uppercase tracking-wider text-gray-500">
              or
            </span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          <button
            type="button"
            disabled={submitting || !firebaseConfigured}
            onClick={handleGoogle}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-sm font-medium text-white transition disabled:opacity-50 cursor-pointer"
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
            {mode === "signup" ? "Sign up with Google" : "Continue with Google"}
          </button>

          <p className="text-center text-[11px] text-gray-500">
            Setting up a fresh deployment?{" "}
            <Link href="/setup" className="text-violet-400 hover:text-violet-300">
              Open Setup Checklist
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
