"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { AdminMfaGate } from "@/components/admin/AdminMfaGate";
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types/domain";

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const { user, loading, authError, clearAuthError, refreshSession } = useAuth();
  const router = useRouter();
  const allowedKey = allowedRoles.join(",");
  const [timedOut, setTimedOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [loginHref, setLoginHref] = useState("/login");

  useEffect(() => {
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (currentPath && currentPath !== "/login") {
      setLoginHref(`/login?next=${encodeURIComponent(currentPath)}`);
    } else {
      setLoginHref("/login");
    }
  }, []);

  useEffect(() => {
    if (!loading) {
      setTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setTimedOut(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    if (loading || timedOut || authError) return;
    if (!user) {
      router.replace(loginHref);
      return;
    }
    const allowed = allowedKey.split(",") as UserRole[];
    if (!allowed.includes(user.role)) {
      router.replace(getDashboardPathForRole(user.role));
    }
  }, [user, loading, timedOut, authError, allowedKey, loginHref, router]);

  async function handleRetry() {
    setRetrying(true);
    setTimedOut(false);
    clearAuthError();
    try {
      await refreshSession();
    } catch {
      // authError state is handled by AuthProvider
    } finally {
      setRetrying(false);
    }
  }

  if (authError || (loading && timedOut)) {
    return (
      <div className="min-h-[100dvh] bg-[var(--of-canvas,#08090c)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="w-12 h-12 rounded-2xl border border-amber-500/35 bg-amber-500/10 flex items-center justify-center text-amber-300">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 max-w-md">
          <h2 className="text-xl font-semibold text-white">
            Unable to Verify Workspace Access
          </h2>
          <p className="text-sm text-gray-400">
            {authError ||
              "Checking your permissions took longer than expected. Please retry or sign in again."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            disabled={retrying}
            onClick={() => void handleRetry()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition cursor-pointer disabled:opacity-60"
          >
            {retrying ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
            Retry
          </button>
          <Link
            href={loginHref}
            className="px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-sm font-medium text-white transition"
          >
            Go to Sign In
          </Link>
          <Link
            href="/"
            className="px-4 py-2.5 rounded-xl border border-white/10 text-sm font-medium text-gray-300 hover:text-white transition"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[var(--of-canvas,#08090c)] flex flex-col items-center justify-center gap-3 text-gray-300 px-4 text-center">
        <Loader2 className="w-7 h-7 animate-spin text-violet-400" aria-hidden="true" />
        <p className="text-sm tracking-wide text-gray-300">
          Checking workspace access...
        </p>
        <Link
          href={loginHref}
          className="text-xs text-violet-300 hover:text-violet-200 underline underline-offset-4 mt-1"
        >
          Switch or sign in account
        </Link>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-[var(--of-canvas,#08090c)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <ShieldAlert className="w-10 h-10 text-violet-400" aria-hidden="true" />
        <h2 className="text-xl font-semibold text-white">Sign In Required</h2>
        <p className="text-sm text-gray-400 max-w-md">
          Please sign in with an authorized account to open this workspace.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href={loginHref}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition"
          >
            Go to Sign In
          </Link>
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-medium text-gray-200 transition"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    const targetDashboard = getDashboardPathForRole(user.role);
    return (
      <div className="min-h-[100dvh] bg-[var(--of-canvas,#08090c)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <ShieldAlert className="w-10 h-10 text-amber-400" aria-hidden="true" />
        <h2 className="text-xl font-semibold text-white">Access Denied</h2>
        <p className="text-sm text-gray-400 max-w-md">
          Your signed-in role is{" "}
          <span className="text-violet-300 font-semibold capitalize">{user.role}</span>,
          which does not have permission for this page.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href={targetDashboard}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition"
          >
            Open My Dashboard
          </Link>
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-medium text-gray-200 transition"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (
    allowedRoles.includes("admin") &&
    user.role === "admin" &&
    (user.mfaRequired || user.mfaEnrollmentRequired)
  ) {
    return (
      <AdminMfaGate
        mode={user.mfaEnrollmentRequired ? "enroll" : "verify"}
      />
    );
  }

  return <>{children}</>;
}
