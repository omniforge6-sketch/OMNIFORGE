"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

interface SystemStatusState {
  firebaseClientConfigured: boolean;
  firebaseAdminConfigured: boolean;
  cloudinaryConfigured: boolean;
  mailerConfigured: boolean;
  hasAdmins: boolean;
  requiresSetupToken?: boolean;
}

export default function SetupPage() {
  const { user, firebaseUser, refreshSession } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<SystemStatusState | null>(null);
  const [loading, setLoading] = useState(true);
  const [seedStarter, setSeedStarter] = useState(true);
  const [setupToken, setSetupToken] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/setup/status");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to inspect environment configuration.");
      }
      setStatus(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to inspect environment configuration."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleClaimFirstAdmin() {
    if (!firebaseUser) {
      router.push("/login");
      return;
    }

    setClaiming(true);
    setError("");
    setMessage("");

    try {
      const idToken = await firebaseUser.getIdToken(true);
      const res = await fetch("/api/setup/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          seedStarter,
          ...(setupToken.trim() ? { setupToken: setupToken.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to initialize admin.");
      }

      await refreshSession();
      setMessage("Primary Admin account created! Redirecting to Admin Panel...");
      redirectTimerRef.current = setTimeout(() => {
        router.push("/admin");
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Initialization failed.");
    } finally {
      setClaiming(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 py-8 sm:py-12 px-3.5 sm:px-4">
      <div className="mx-auto max-w-3xl space-y-5 sm:space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-gray-400 hover:text-white transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Showcase
        </Link>

        <div className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-4 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl overflow-hidden border border-violet-500/40 bg-[#0F1014] flex items-center justify-center shrink-0">
              <img
                src="/logo-mark.png"
                alt="OMNIFORGE"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-white">
                Platform Setup & Integration Health
              </h1>
              <p className="text-sm text-gray-400 mt-1">
                Verify your Firebase Auth, Firestore Admin SDK, Cloudinary, and Gmail
                SMTP keys from <code className="text-violet-300">.env.local</code>, then
                initialize your first Admin in Firestore.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
              Checking environment keys...
            </div>
          ) : (
            status && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    label: "Firebase Client Auth",
                    ok: status.firebaseClientConfigured,
                    hint: "NEXT_PUBLIC_FIREBASE_*",
                  },
                  {
                    label: "Firebase Admin & Firestore",
                    ok: status.firebaseAdminConfigured,
                    hint: "FIREBASE_SERVICE_ACCOUNT_KEY or 3-key set",
                  },
                  {
                    label: "Cloudinary Photos & Videos",
                    ok: status.cloudinaryConfigured,
                    hint: "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME + API key/secret",
                  },
                  {
                    label: "Gmail SMTP Lead Alerts",
                    ok: status.mailerConfigured,
                    hint: "GMAIL_USER + GMAIL_APP_PASSWORD",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 flex items-start gap-3"
                  >
                    {item.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-white">{item.label}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{item.hint}</p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
              {message}
            </div>
          )}

          {status && !status.firebaseAdminConfigured && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">
                Add Firebase Admin Service Account Key to Finish Setup
              </h2>
              {user && (
                <p className="text-xs text-emerald-300">
                  Firebase Client Auth is working — signed in as{" "}
                  <span className="font-semibold text-white">{user.email}</span>.
                </p>
              )}
              <p className="text-xs text-amber-100/85 leading-relaxed">
                To let the server verify user roles and write to Firestore, open{" "}
                <strong>Firebase Console → Project Settings → Service Accounts → Generate new private key</strong>,
                then add <code className="text-white">FIREBASE_CLIENT_EMAIL</code> and{" "}
                <code className="text-white">FIREBASE_PRIVATE_KEY</code> (or{" "}
                <code className="text-white">FIREBASE_SERVICE_ACCOUNT_KEY</code>) to{" "}
                <code className="text-white">.env.local</code> and restart the dev server.
              </p>
            </div>
          )}

          {status && status.firebaseAdminConfigured && (
            <div className="rounded-2xl border border-violet-500/30 bg-violet-600/10 p-5 space-y-4">
              {status.hasAdmins ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      Admin Access Control Active
                    </div>
                    <p className="text-xs text-gray-300">
                      At least one Admin is already registered in Firestore. Manage
                      additional Admins and Members inside the Admin Panel.
                    </p>
                  </div>
                  <Link
                    href={user?.role === "admin" ? "/admin" : "/login"}
                    className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white text-center shrink-0 transition"
                  >
                    {user?.role === "admin" ? "Open Admin Panel" : "Sign In"}
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Claim First Admin Account
                    </h2>
                    <p className="text-xs text-gray-300 mt-1">
                      No Admin exists in <code className="text-violet-200">role_assignments</code>{" "}
                      yet. Sign in with your owner email and claim the primary Admin role
                      once. Afterward, you can add other Admin and Member emails from
                      the UI.
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 text-xs text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seedStarter}
                      onChange={(e) => setSeedStarter(e.target.checked)}
                      className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                    />
                    Also write editable starter services (IoT, Web Dev, Video Editing,
                    Room Decoration) & sample showcase into Firestore
                  </label>

                  {status.requiresSetupToken && (
                    <div>
                      <label
                        htmlFor="setup-token-input"
                        className="block text-xs text-gray-300 mb-1"
                      >
                        Setup Authorization Token *
                      </label>
                      <input
                        id="setup-token-input"
                        type="password"
                        value={setupToken}
                        onChange={(e) => setSetupToken(e.target.value)}
                        placeholder="Enter configured SETUP_TOKEN"
                        className="w-full max-w-sm rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {user ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-gray-300 break-all">
                        Signed in as <span className="text-white font-semibold">{user.email}</span>
                      </p>
                      <button
                        type="button"
                        disabled={claiming}
                        onClick={handleClaimFirstAdmin}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                      >
                        {claiming && <Loader2 className="w-4 h-4 animate-spin" />}
                        Initialize & Claim Admin Role
                      </button>
                    </div>
                  ) : (
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition"
                    >
                      Sign In First to Claim Admin
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
