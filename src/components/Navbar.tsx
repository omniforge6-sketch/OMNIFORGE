"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Loader2,
  LogOut,
  Menu,
  Settings,
  UserCheck,
  X,
} from "lucide-react";
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";

interface NavbarProps {
  brandName: string;
  brandLogoUrl?: string;
  onOpenHireUs: () => void;
  showSetupHint?: boolean;
  linkPrefix?: "" | "/";
}

export function Navbar({
  brandName,
  brandLogoUrl = "/logo-mark.png",
  onOpenHireUs,
  showSetupHint = false,
  linkPrefix = "",
}: NavbarProps) {
  const { user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoSrc, setLogoSrc] = useState(brandLogoUrl || "/logo-mark.png");
  const mobileToggleRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLogoSrc(brandLogoUrl || "/logo-mark.png");
  }, [brandLogoUrl]);

  useEffect(() => {
    if (!mobileOpen) return;
    const raf = window.requestAnimationFrame(() => {
      const firstLink = drawerRef.current?.querySelector<HTMLElement>("a, button");
      firstLink?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        mobileToggleRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  const dashboardHref = user ? getDashboardPathForRole(user.role) : "/login";
  const roleLabel =
    user?.role === "admin"
      ? "Admin Panel"
      : user?.role === "member"
        ? "Member Area"
        : "Client Portal";

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--of-hairline)] bg-[var(--of-canvas)]/85 backdrop-blur-xl backdrop-saturate-150">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-violet-600 focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6 h-10 sm:h-12 flex items-center justify-between gap-2 sm:gap-3">
        <Link href="/" className="flex items-center gap-1.5 sm:gap-2.5 group min-w-0">
          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg overflow-hidden border border-violet-500/30 bg-[var(--of-surface-1)] flex items-center justify-center shadow-[0_0_16px_rgba(124,58,237,0.3)] group-hover:scale-105 transition shrink-0">
            <img
              src={logoSrc}
              alt={brandName || "OMNIFORGE"}
              width={36}
              height={36}
              onError={() => setLogoSrc("/logo-mark.png")}
              className="w-full h-full object-cover"
            />
          </span>
          <div className="leading-tight min-w-0">
            <span className="block font-display text-[11px] sm:text-sm font-bold tracking-tight text-white truncate">
              {brandName || "OMNIFORGE"}
            </span>
            <span className="hidden sm:block text-[8px] font-mono uppercase tracking-[0.2em] text-gray-400 truncate">
              Everything Services
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-5 text-xs text-gray-300">
          <a href={`${linkPrefix}#services`} className="hover:text-white transition">
            Services
          </a>
          <a href={`${linkPrefix}#portfolio`} className="hover:text-white transition">
            Projects
          </a>
          <a href={`${linkPrefix}#products`} className="hover:text-white transition">
            Products
          </a>
          <Link href="/team" className="hover:text-white transition">
            Team
          </Link>
          <a href={`${linkPrefix}#feedback`} className="hover:text-white transition">
            Reviews
          </a>
          {showSetupHint && (
            <Link
              href="/setup"
              className="text-violet-300 hover:text-violet-200 font-medium transition"
            >
              Setup
            </Link>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          {user ? (
            <>
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#141720] hover:border-violet-500/50 text-[11px] font-medium text-gray-200 transition"
              >
                {user.role === "client" ? (
                  <Settings className="w-3.5 h-3.5 text-violet-400" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5 text-violet-400" />
                )}
                <span>{roleLabel}</span>
              </Link>
              <button
                type="button"
                disabled={signingOut}
                aria-busy={signingOut || undefined}
                onClick={async () => {
                  setSigningOut(true);
                  await signOut().catch(() => {});
                  setSigningOut(false);
                }}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 rounded-xl border border-white/10 text-gray-300 hover:text-white hover:border-white/20 disabled:opacity-50 transition cursor-pointer"
              >
                {signingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-medium text-gray-200 transition"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={onOpenHireUs}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold text-white shadow-[0_0_18px_rgba(124,58,237,0.4)] transition cursor-pointer"
          >
            Hire Us
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          <Link
            href={dashboardHref}
            className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#141720] text-[11px] font-medium text-gray-200 transition"
          >
            {user ? (
              user.role === "client" ? (
                <Settings className="w-3 h-3 text-violet-400" aria-hidden="true" />
              ) : (
                <UserCheck className="w-3 h-3 text-violet-400" aria-hidden="true" />
              )
            ) : null}
            <span>{user ? (user.role === "client" ? "Portal" : user.role) : "Sign In"}</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenHireUs();
            }}
            className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold text-white shadow-[0_0_12px_rgba(124,58,237,0.4)] transition cursor-pointer"
          >
            Hire Us
            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            ref={mobileToggleRef}
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/10 text-gray-300 hover:text-white transition cursor-pointer"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
          >
            {mobileOpen ? (
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Menu className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          ref={drawerRef}
          id="mobile-nav-drawer"
          className="md:hidden border-t border-white/[0.07] bg-[#0B0C10] px-2.5 py-2.5 pb-[max(4.25rem,env(safe-area-inset-bottom))] max-h-[calc(100dvh-2.5rem)] overflow-y-auto space-y-1.5"
        >
          <div className="flex flex-col gap-0.5 text-xs text-gray-300">
            <a
              href={`${linkPrefix}#services`}
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-2 rounded-lg hover:bg-white/[0.04] hover:text-white transition"
            >
              Services
            </a>
            <a
              href={`${linkPrefix}#portfolio`}
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-2 rounded-lg hover:bg-white/[0.04] hover:text-white transition"
            >
              Projects
            </a>
            <a
              href={`${linkPrefix}#products`}
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-2 rounded-lg hover:bg-white/[0.04] hover:text-white transition"
            >
              Products
            </a>
            <Link
              href="/team"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-2 rounded-lg hover:bg-white/[0.04] hover:text-white transition"
            >
              Our Team
            </Link>
            <a
              href={`${linkPrefix}#feedback`}
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-2 rounded-lg hover:bg-white/[0.04] hover:text-white transition"
            >
              Reviews
            </a>
            {showSetupHint && (
              <Link
                href="/setup"
                onClick={() => setMobileOpen(false)}
                className="py-2.5 px-2 rounded-lg text-violet-300 hover:bg-white/[0.04] hover:text-violet-200 font-medium transition"
              >
                Setup
              </Link>
            )}
          </div>
          <div className="pt-2 border-t border-white/[0.07] flex flex-wrap gap-2">
            {user ? (
              <>
                <Link
                  href={dashboardHref}
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center px-3.5 py-2.5 rounded-xl border border-white/10 bg-[#141720] text-xs font-medium text-white"
                >
                  {roleLabel}
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  aria-busy={signingOut || undefined}
                  onClick={async () => {
                    setSigningOut(true);
                    await signOut().catch(() => {});
                    setSigningOut(false);
                    setMobileOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-white/10 text-xs text-gray-300 disabled:opacity-50"
                >
                  {signingOut ? "Signing Out..." : "Sign Out"}
                </button>
              </>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center px-4 py-2.5 rounded-xl border border-white/10 text-xs font-medium text-gray-200"
              >
                Sign In
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenHireUs();
              }}
              className="flex-1 px-4 py-2.5 rounded-xl bg-violet-600 text-xs font-semibold text-white"
            >
              Hire Us
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
