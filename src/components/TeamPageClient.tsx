"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUpRight,
  Briefcase,
  ExternalLink,
  FolderKanban,
  Layers,
  MessageSquarePlus,
  Pencil,
  Pin,
  Shield,
  Sparkles,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { TeamAvatar } from "@/components/TeamAvatar";
import { SocialIcon } from "@/components/SocialIcon";
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";
import type {
  PublicTeamPayload,
  ServiceItem,
  TeamBadge,
  TeamMemberItem,
} from "@/types/domain";

const HireUsModal = dynamic(
  () => import("@/components/HireUsModal").then((mod) => mod.HireUsModal),
  { ssr: false }
);
const PublicChatWidget = dynamic(
  () => import("@/components/PublicChatWidget").then((mod) => mod.PublicChatWidget),
  { ssr: false }
);

const BADGE_META: Record<
  TeamBadge,
  { label: string; className: string }
> = {
  admin: {
    label: "Admin",
    className:
      "border-violet-500/45 bg-violet-600/20 text-violet-200",
  },
  lead: {
    label: "Team Lead",
    className:
      "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  },
  member: {
    label: "Team Member",
    className:
      "border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] text-gray-200",
  },
};

export function TeamPageClient({
  initialData,
  services,
  needsSetup = false,
}: {
  initialData: PublicTeamPayload;
  services: ServiceItem[];
  needsSetup?: boolean;
}) {
  const { user } = useAuth();
  const { settings, members } = initialData;
  const [roleFilter, setRoleFilter] = useState<"all" | "admins" | "members">("all");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [hireModalOpen, setHireModalOpen] = useState(false);

  const departments = useMemo(() => {
    const unique = new Set<string>();
    for (const m of members) {
      if (m.department?.trim()) unique.add(m.department.trim());
    }
    return Array.from(unique);
  }, [members]);

  const pinnedCount = useMemo(
    () => members.filter((m) => m.isPinned).length,
    [members]
  );

  const filteredMembers = useMemo(() => {
    return members.filter((member) => {
      if (roleFilter === "admins" && member.teamBadge === "member") return false;
      if (roleFilter === "members" && member.teamBadge !== "member") return false;
      if (
        departmentFilter !== "all" &&
        (member.department || "").trim() !== departmentFilter
      ) {
        return false;
      }
      return true;
    });
  }, [members, roleFilter, departmentFilter]);

  const gridClass =
    filteredMembers.length === 1
      ? "grid grid-cols-1 max-w-md mx-auto gap-5"
      : filteredMembers.length === 2
        ? "grid grid-cols-1 sm:grid-cols-2 max-w-3xl mx-auto gap-5"
        : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5";

  return (
    <div className="min-h-[100dvh] bg-[var(--of-canvas)] text-[var(--of-ink-primary)] flex flex-col">
      <Navbar
        brandName={settings.brandName}
        brandLogoUrl={settings.brandLogoUrl}
        onOpenHireUs={() => setHireModalOpen(true)}
        showSetupHint={needsSetup}
        linkPrefix="/"
      />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* Header Hero */}
        <section className="py-8 sm:py-12 border-b border-[var(--of-hairline)]">
          <div className="mx-auto max-w-6xl px-3 sm:px-5 lg:px-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
              <div className="space-y-2.5 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/35 bg-violet-600/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-200">
                  <UsersRound className="w-3.5 h-3.5" aria-hidden="true" />
                  Our Team
                </span>
                <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
                  Meet the people building {settings.brandName}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--of-ink-muted)] leading-relaxed">
                  Engineers, designers, video editors, and studio leads currently
                  building client projects across IoT, web platforms, media, and
                  spatial design.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {user?.role === "admin" && (
                  <Link
                    href="/admin?tab=team"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-violet-500/50 bg-violet-600/20 hover:bg-violet-600/30 text-xs font-semibold text-violet-100 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Manage Team Page
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setHireModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] transition cursor-pointer"
                >
                  Work With Us
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {members.length > 0 && (
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 max-w-lg">
                {[
                  { label: "Active Members", value: members.length },
                  { label: "Pinned Leads", value: pinnedCount },
                  { label: "Departments", value: Math.max(1, departments.length) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] px-3 py-2.5"
                  >
                    <p className="text-[10px] sm:text-[11px] text-[var(--of-ink-muted)] truncate">
                      {stat.label}
                    </p>
                    <p className="mt-0.5 font-display text-lg sm:text-xl font-bold text-white tabular-nums">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Filters + Team Grid */}
        <section className="py-7 sm:py-10">
          <div className="mx-auto max-w-6xl px-3 sm:px-5 lg:px-6 space-y-6">
            {members.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: "all" as const, label: `All (${members.length})` },
                    {
                      id: "admins" as const,
                      label: `Admins & Leads (${members.filter((m) => m.teamBadge !== "member").length})`,
                    },
                    {
                      id: "members" as const,
                      label: `Team Members (${members.filter((m) => m.teamBadge === "member").length})`,
                    },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setRoleFilter(pill.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                        roleFilter === pill.id
                          ? "border-violet-500/70 bg-violet-600 text-white"
                          : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] text-gray-300 hover:bg-[var(--of-surface-2)] hover:text-white"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {departments.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDepartmentFilter("all")}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                        departmentFilter === "all"
                          ? "border-violet-400/60 bg-violet-500/20 text-violet-100"
                          : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] text-gray-300 hover:text-white"
                      }`}
                    >
                      All Teams
                    </button>
                    {departments.map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => setDepartmentFilter(dept)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                          departmentFilter === dept
                            ? "border-violet-400/60 bg-violet-500/20 text-violet-100"
                            : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] text-gray-300 hover:text-white"
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {members.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] px-6 py-14 text-center space-y-3">
                <div className="mx-auto w-12 h-12 rounded-2xl border border-violet-500/30 bg-violet-600/15 flex items-center justify-center text-violet-300">
                  <UsersRound className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-lg font-bold text-white">
                  Team profiles are coming soon
                </h2>
                <p className="text-xs sm:text-sm text-[var(--of-ink-muted)] max-w-md mx-auto">
                  Our admin team can add member photos, roles, bios, and current
                  assignments from the Admin Control Center.
                </p>
                {user?.role === "admin" && (
                  <div className="pt-2">
                    <Link
                      href="/admin?tab=team"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      Add Team Members
                    </Link>
                  </div>
                )}
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="rounded-2xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] p-10 text-center space-y-3">
                <p className="text-sm text-gray-300">
                  No team members match this filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter("all");
                    setDepartmentFilter("all");
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] text-xs font-medium text-white hover:border-violet-400 transition cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className={gridClass}>
                {filteredMembers.map((member: TeamMemberItem) => {
                  const badge = BADGE_META[member.teamBadge] || BADGE_META.member;
                  return (
                    <article
                      key={member.id}
                      className={`group rounded-lg border bg-[var(--of-surface-1)] overflow-hidden flex flex-col transition-colors duration-200 ${
                        member.isPinned
                          ? "border-violet-500/45 shadow-[0_14px_40px_-20px_rgba(124,58,237,0.45)]"
                          : "border-[var(--of-hairline)] hover:border-[var(--of-hairline-strong)]"
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full bg-[#06070A] border-b border-[var(--of-hairline)] overflow-hidden">
                        <TeamAvatar
                          name={member.name}
                          photoUrl={member.photoUrl}
                          caption={`${member.name} — ${member.title}`}
                          badgeTone={member.teamBadge}
                        />
                        {member.isPinned && (
                          <span className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-[#0b0c10]/85 px-2.5 py-0.5 text-[10px] font-semibold text-violet-200 backdrop-blur-md">
                            <Pin className="w-3 h-3 text-violet-300" aria-hidden="true" />
                            Pinned
                          </span>
                        )}
                      </div>

                      <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                            >
                              {member.teamBadge === "admin" && (
                                <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                              )}
                              {badge.label}
                            </span>
                            {member.department && (
                              <span className="rounded-full border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-2 py-0.5 text-[10px] text-gray-300">
                                {member.department}
                              </span>
                            )}
                          </div>

                          <h2 className="font-display text-lg font-bold text-white leading-snug">
                            {member.name}
                          </h2>
                          <p className="text-xs font-medium text-violet-300">
                            {member.title}
                          </p>
                        </div>

                        {member.bio && (
                          <p className="text-xs sm:text-[13px] text-[var(--of-ink-muted)] leading-relaxed">
                            {member.bio}
                          </p>
                        )}

                        {member.currentlyWorkingOn && (
                          <div className="rounded-xl border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-3 py-2 text-[11px] text-gray-200 flex items-start gap-2">
                            <Briefcase
                              className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <span className="block text-[10px] font-mono uppercase tracking-wider text-gray-400">
                                Currently working on
                              </span>
                              <span className="text-gray-100">
                                {member.currentlyWorkingOn}
                              </span>
                            </div>
                          </div>
                        )}

                        {(member.skills?.length > 0 || member.socialUrl) && (
                          <div className="mt-auto pt-3 border-t border-[var(--of-hairline)] flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1.5">
                              {(member.skills || []).slice(0, 6).map((skill) => (
                                <span
                                  key={skill}
                                  className="rounded-md border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-2 py-0.5 text-[10px] text-gray-300"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                            {member.socialUrl && (
                              <a
                                href={member.socialUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-300 hover:text-white transition shrink-0"
                              >
                                Profile
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="py-6 sm:py-10">
          <div className="mx-auto max-w-6xl px-3 sm:px-5 lg:px-6">
            <div
              className="relative overflow-hidden border border-violet-500/30 bg-[var(--of-surface-1)] p-5 sm:p-8 text-center"
              style={{ borderRadius: "var(--of-card-radius)" }}
            >
              <div className="max-w-lg mx-auto space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-violet-200">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  Build With Our Team
                </span>
                <h2 className="font-display text-lg sm:text-2xl font-bold text-white">
                  Have a project ready? Let&apos;s build it together.
                </h2>
                <p className="text-xs sm:text-sm text-[var(--of-ink-muted)]">
                  Submit a quick brief and our admins will match you with the right
                  specialist on the team.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setHireModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Hire Us Now
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] hover:text-white text-xs font-medium text-gray-200 transition"
                  >
                    Explore Home
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--of-hairline)] py-5 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-6 text-xs text-gray-400">
        <div className="mx-auto max-w-6xl px-3 sm:px-5 lg:px-6 space-y-4">
          {(settings.socialLinks || []).filter(
            (s) => s.active !== false && s.url && !s.isPlaceholder
          ).length > 0 && (
            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-1.5 pb-3 border-b border-[var(--of-hairline)]">
              {(settings.socialLinks || [])
                .filter((s) => s.active !== false && s.url && !s.isPlaceholder)
                .map((social) => (
                  <a
                    key={social.id}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-1)] hover:bg-[var(--of-surface-2)] text-[11px] font-medium text-gray-200 transition"
                  >
                    <SocialIcon
                      platform={social.platform}
                      customIconUrl={social.customIconUrl}
                      alt=""
                      className="w-3.5 h-3.5 text-violet-400"
                    />
                    <span>{social.label}</span>
                  </a>
                ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <p>© {new Date().getFullYear()} {settings.brandName} — Everything Services.</p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link href="/" className="hover:text-white transition">
                Home
              </Link>
              <Link href="/#services" className="hover:text-white transition">
                Services
              </Link>
              <Link href="/#portfolio" className="hover:text-white transition">
                Projects
              </Link>
              <Link href="/privacy" className="hover:text-white transition">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-white transition">
                Terms
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#0b0c10]/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14 max-w-md mx-auto">
          <Link
            href="/#services"
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>Services</span>
          </Link>
          <Link
            href="/#portfolio"
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <FolderKanban className="w-4 h-4" aria-hidden="true" />
            <span>Portfolio</span>
          </Link>
          <Link
            href="/team"
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-violet-300 transition"
          >
            <UsersRound className="w-4 h-4 text-violet-400" aria-hidden="true" />
            <span>Team</span>
          </Link>
          <button
            type="button"
            onClick={() => setHireModalOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
            <span>Hire Us</span>
          </button>
          <Link
            href={user ? getDashboardPathForRole(user.role) : "/login"}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <UserCheck className="w-4 h-4" aria-hidden="true" />
            <span>{user ? "Account" : "Sign In"}</span>
          </Link>
        </div>
      </nav>

      {hireModalOpen && (
        <HireUsModal
          open={hireModalOpen}
          onClose={() => setHireModalOpen(false)}
          services={services}
          requestType="custom"
        />
      )}

      <PublicChatWidget
        brandName={settings.brandName}
        onOpenHireUs={() => setHireModalOpen(true)}
      />
    </div>
  );
}
