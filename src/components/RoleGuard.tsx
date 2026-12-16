"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types/domain";

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const allowedKey = allowedRoles.join(",");

  useEffect(() => {
    if (loading) return;
    if (!user) {
      const currentPath =
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : "";
      const nextParam =
        currentPath && currentPath !== "/login"
          ? `?next=${encodeURIComponent(currentPath)}`
          : "";
      router.replace(`/login${nextParam}`);
      return;
    }
    const allowed = allowedKey.split(",") as UserRole[];
    if (!allowed.includes(user.role)) {
      router.replace(getDashboardPathForRole(user.role));
    }
  }, [user, loading, allowedKey, router]);

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0C10] flex flex-col items-center justify-center gap-3 text-gray-300 px-4">
        <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
        <p className="text-sm tracking-wide text-gray-400">
          Verifying workspace permissions...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0C10] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <ShieldAlert className="w-10 h-10 text-violet-400" />
        <h2 className="text-xl font-semibold text-white">Authentication Required</h2>
        <p className="text-sm text-gray-400 max-w-md">
          Redirecting you to sign in with your registered email...
        </p>
        <Link
          href="/login"
          className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0C10] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <ShieldAlert className="w-10 h-10 text-amber-400" />
        <h2 className="text-xl font-semibold text-white">Redirecting to Your Portal</h2>
        <p className="text-sm text-gray-400 max-w-md">
          Your account role is <span className="text-violet-300 font-semibold">{user.role}</span>.
          Sending you to your assigned dashboard...
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
