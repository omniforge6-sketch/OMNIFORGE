"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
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
}

export function Navbar({
  brandName,
  brandLogoUrl = "/logo-mark.png",
  onOpenHireUs,
  showSetupHint = false,
}: NavbarProps) {
  const { user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardHref = user ? getDashboardPathForRole(user.role) : "/login";
  const roleLabel =
    user?.role === "admin"
      ? "Admin Panel"
      : user?.role === "member"
        ? "Member Area"
        : "Settings & Track";

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#0B0C10]/80 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3 group">
          <span className="w-9 h-9 rounded-xl overflow-hidden border border-violet-500/30 bg-[#0F1014] flex items-center justify-center shadow-[0_0_20px_rgba(124,58,237,0.35)] group-hover:scale-105 transition">
            <img
              src={brandLogoUrl || "/logo-mark.png"}
              alt={brandName || "OMNIFORGE"}
              className="w-full h-full object-cover"
            />
          </span>
          <div className="leading-tight">
            <span className="block font-display text-base sm:text-lg font-bold tracking-tight text-white">
              {brandName || "OMNIFORGE"}
            </span>
            <span className="hidden sm:block text-[9px] font-mono uppercase tracking-[0.22em] text-gray-400">
              Everything Services
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm text-gray-400">
          <a href="#services" className="hover:text-white transition">
            Services
          </a>
          <a href="#service-tabs" className="hover:text-white transition">
            Capabilities
          </a>
          <a href="#portfolio" className="hover:text-white transition">
            Portfolio
          </a>
          <a href="#products" className="hover:text-white transition">
            Products
          </a>
          <a href="#feedback" className="hover:text-white transition">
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

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/10 bg-[#141720] hover:border-violet-500/50 text-xs font-medium text-gray-200 transition"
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
                onClick={() => signOut()}
                title="Sign out"
                className="p-2 rounded-xl border border-white/10 text-gray-400 hover:text-white hover:border-white/20 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-gray-200 transition"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={onOpenHireUs}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.45)] transition cursor-pointer"
          >
            Hire Us
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 rounded-xl border border-white/10 text-gray-300"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-white/[0.07] bg-[#0B0C10] px-4 py-4 space-y-3">
          <div className="flex flex-col gap-2 text-sm text-gray-300">
            <a
              href="#services"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-white"
            >
              Services
            </a>
            <a
              href="#service-tabs"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-white"
            >
              Capabilities
            </a>
            <a
              href="#portfolio"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-white"
            >
              Portfolio
            </a>
            <a
              href="#products"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-white"
            >
              Products
            </a>
            <a
              href="#feedback"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-white"
            >
              Reviews
            </a>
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
                  onClick={() => {
                    signOut();
                    setMobileOpen(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-white/10 text-xs text-gray-300"
                >
                  Sign Out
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
