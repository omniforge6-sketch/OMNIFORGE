"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, LogOut } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";

export interface DashboardTabItem {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: number;
}

interface DashboardShellProps {
  title: string;
  subtitle: string;
  tabs: DashboardTabItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function DashboardShell({
  title,
  subtitle,
  tabs,
  activeTab,
  onTabChange,
  headerActions,
  children,
}: DashboardShellProps) {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const roleBadgeColor =
    user?.role === "admin"
      ? "bg-violet-600/25 border-violet-500/50 text-violet-200"
      : user?.role === "member"
        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
        : "bg-emerald-500/20 border-emerald-500/40 text-emerald-200";

  return (
    <div className="min-h-[100dvh] bg-[var(--of-canvas)] text-[var(--of-ink-primary)] flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--of-hairline)] bg-[var(--of-canvas)]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 h-12 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link
              href="/"
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl overflow-hidden border border-violet-500/35 bg-[#0F1014] flex items-center justify-center shrink-0"
            >
              <img
                src="/logo-mark.png"
                alt="OMNIFORGE"
                width={36}
                height={36}
                className="w-full h-full object-cover"
              />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <h1 className="font-display text-xs sm:text-lg font-bold text-white truncate">
                  {title}
                </h1>
                {user && (
                  <span
                    className={`rounded-full border px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-mono uppercase tracking-wider shrink-0 ${roleBadgeColor}`}
                  >
                    {user.role}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-400 truncate hidden sm:block">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {headerActions}
            <Link
              href="/"
              aria-label="Open live site"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <span className="hidden sm:inline">Live Site</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Button
              variant="destructive"
              size="sm"
              loading={signingOut}
              aria-label="Sign out"
              onClick={async () => {
                setSigningOut(true);
                await signOut().catch(() => {});
                router.replace("/");
              }}
            >
              {!signingOut && <LogOut className="w-3.5 h-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8 py-3.5 sm:py-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 lg:gap-8">
        <aside className="lg:col-span-3 space-y-2.5 sm:space-y-4 min-w-0">
          <div className="rounded-xl sm:rounded-2xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] px-3 py-2 sm:p-4 flex items-center justify-between lg:block gap-2 min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-white truncate min-w-0">
              {user?.displayName}
            </p>
            <p className="text-[11px] sm:text-xs text-gray-400 truncate min-w-0">{user?.email}</p>
          </div>

          <nav
            aria-label="Dashboard navigation"
            className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:pb-0 -mx-3 px-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center justify-between gap-2 whitespace-nowrap shrink-0 min-h-[40px] px-3 py-1.5 sm:px-3.5 sm:py-2.5 rounded-lg sm:rounded-xl text-[11px] sm:text-sm font-medium border transition cursor-pointer ${
                    active
                      ? "border-violet-500/60 bg-violet-600/20 text-white"
                      : "border-transparent text-gray-400 hover:text-white hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {tab.icon}
                    {tab.label}
                  </span>
                  {typeof tab.badge === "number" && tab.badge > 0 && (
                    <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="lg:col-span-9 min-w-0">{children}</main>
      </div>
    </div>
  );
}
