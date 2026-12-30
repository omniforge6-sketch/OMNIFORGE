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
import { ModalDialog } from "@/components/ModalDialog";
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
  { label: string; className: string; ringClass: string }
> = {
  admin: {
    label: "Admin",
    className:
      "border-violet-500/45 bg-violet-600/20 text-violet-200",
    ringClass:
      "ring-2 ring-violet-400/75 group-hover:ring-violet-300 shadow-[0_0_16px_-6px_rgba(124,58,237,0.65)]",
  },
  lead: {
    label: "Team Lead",
    className:
      "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
    ringClass:
      "ring-2 ring-cyan-400/70 group-hover:ring-cyan-300 shadow-[0_0_14px_-6px_rgba(6,182,212,0.55)]",
  },
  member: {
    label: "Team Member",
    className:
      "border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] text-gray-200",
    ringClass:
      "ring-2 ring-white/25 group-hover:ring-violet-300/80",
  },
};

const TEAM_CATEGORY_ORDER = [
  "Technical Team",
  "Design Team",
  "Social Media Team",
  "Support Team",
];

function resolveTeamCategory(department?: string): string {
  const clean = (department || "").trim();
  const lower = clean.toLowerCase();
  if (
    !clean ||
    lower === "members" ||
    lower === "member" ||
    lower === "team members" ||
    lower === "general studio" ||
    lower === "general"
  ) {
    return "Members";
  }
  const canonical = TEAM_CATEGORY_ORDER.find(
    (name) => name.toLowerCase() === lower
  );
  return canonical || clean;
}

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
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<TeamMemberItem | null>(null);

  const tieredSections = useMemo(() => {
    const admins = members.filter((m) => m.teamBadge === "admin");
    const nonAdmins = members.filter((m) => m.teamBadge !== "admin");

    const categoryMap = new Map<string, TeamMemberItem[]>();
    for (const m of nonAdmins) {
      const cat = resolveTeamCategory(m.department);
      const bucket = categoryMap.get(cat) || [];
      bucket.push(m);
      categoryMap.set(cat, bucket);
    }

    const orderedCategories: { id: string; title: string; isAdmin: boolean; items: TeamMemberItem[] }[] = [];

    if (admins.length > 0) {
      orderedCategories.push({
        id: "admin",
        title: "Admins",
        isAdmin: true,
        items: admins,
      });
    }

    for (const preset of TEAM_CATEGORY_ORDER) {
      const items = categoryMap.get(preset);
      if (items && items.length > 0) {
        orderedCategories.push({
          id: preset,
          title: preset,
          isAdmin: false,
          items,
        });
        categoryMap.delete(preset);
      }
    }

    const membersBucket = categoryMap.get("Members");
    categoryMap.delete("Members");

    // Any custom team categories created in the Admin Panel
    for (const [customCat, items] of categoryMap.entries()) {
      if (items.length > 0) {
        orderedCategories.push({
          id: customCat,
          title: customCat,
          isAdmin: false,
          items,
        });
      }
    }

    if (membersBucket && membersBucket.length > 0) {
      orderedCategories.push({
        id: "Members",
        title: "Members",
        isAdmin: false,
        items: membersBucket,
      });
    }

    return orderedCategories;
  }, [members]);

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
        <section className="py-6 sm:py-10">
          <div className="mx-auto max-w-5xl px-3 sm:px-6 space-y-6">
            {/* Clean Minimal Top Heading */}
            <div className="relative flex flex-col items-center justify-center text-center gap-2 border-b border-[var(--of-hairline)] pb-4">
              <h1 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-white">
                Our Team
              </h1>
              {user?.role === "admin" && (
                <Link
                  href="/admin?tab=team"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-violet-500/45 bg-violet-600/15 hover:bg-violet-600/25 text-[11px] font-semibold text-violet-100 transition"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                  Manage Team
                </Link>
              )}
            </div>

            {members.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] px-6 py-12 text-center space-y-2.5">
                <div className="mx-auto w-10 h-10 rounded-full border border-violet-500/30 bg-violet-600/15 flex items-center justify-center text-violet-300">
                  <UsersRound className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="font-display text-sm sm:text-base font-semibold text-white">
                  Team profiles are coming soon
                </p>
                {user?.role === "admin" && (
                  <div className="pt-1">
                    <Link
                      href="/admin?tab=team"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      Add Team Members
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {tieredSections.map((section) => {
                  const sectionPillClass = section.isAdmin
                    ? BADGE_META.admin.className
                    : section.id === "Technical Team"
                      ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                      : section.id === "Design Team"
                        ? "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200"
                        : section.id === "Social Media Team"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          : section.id === "Support Team"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                            : BADGE_META.member.className;
                  return (
                    <div key={section.id} className="space-y-3">
                      <div className="flex justify-center">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${sectionPillClass}`}
                        >
                          {section.isAdmin && (
                            <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                          )}
                          {section.title}
                        </span>
                      </div>

                      <div className="flex flex-wrap justify-center gap-3 sm:gap-4">
                        {section.items.map((member: TeamMemberItem) => {
                          const badge = BADGE_META[member.teamBadge] || BADGE_META.member;
                          return (
                            <button
                              key={member.id}
                              type="button"
                              onClick={() => setSelectedMember(member)}
                              aria-label={`View profile of ${member.name}`}
                              className="group w-[96px] sm:w-[112px] rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-1)] hover:border-violet-400/60 hover:bg-[var(--of-surface-2)] px-2 py-2.5 flex flex-col items-center gap-1.5 text-center transition duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                            >
                              <div className="relative">
                                <div
                                  className={`rounded-full p-0.5 transition duration-150 group-hover:scale-[1.04] motion-reduce:group-hover:scale-100 ${badge.ringClass}`}
                                >
                                  <TeamAvatar
                                    name={member.name}
                                    photoUrl={member.photoUrl}
                                    mode="circle"
                                    badgeTone={member.teamBadge}
                                  />
                                </div>
                                {member.isPinned && (
                                  <span
                                    title="Pinned"
                                    className="absolute -top-0.5 -right-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-violet-400/60 bg-[#0b0c10] text-violet-300 shadow-sm"
                                  >
                                    <Pin className="w-2.5 h-2.5" aria-hidden="true" />
                                  </span>
                                )}
                              </div>
                              <span className="font-display text-[10px] sm:text-[11px] font-semibold text-white group-hover:text-violet-200 transition leading-tight line-clamp-2 w-full">
                                {member.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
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

      <ModalDialog
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        titleId="team-member-modal-title"
        closeLabel="Close member profile"
        maxWidthClass="max-w-lg"
      >
        {selectedMember && (() => {
          const badge = BADGE_META[selectedMember.teamBadge] || BADGE_META.member;
          return (
            <div className="space-y-4">
              <div className="relative w-full h-56 sm:h-64 rounded-lg overflow-hidden border border-[var(--of-hairline)] bg-[#06070A]">
                <TeamAvatar
                  name={selectedMember.name}
                  photoUrl={selectedMember.photoUrl}
                  caption={`${selectedMember.name} — ${selectedMember.title}`}
                  badgeTone={selectedMember.teamBadge}
                />
                {selectedMember.isPinned && (
                  <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-[#0b0c10]/85 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-semibold text-violet-200">
                    <Pin className="w-2.5 h-2.5 text-violet-300" aria-hidden="true" />
                    Pinned
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                  >
                    {selectedMember.teamBadge === "admin" && (
                      <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                    )}
                    {badge.label}
                  </span>
                  {selectedMember.department && (
                    <span className="rounded-full border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-2 py-0.5 text-[10px] text-gray-300">
                      {selectedMember.department}
                    </span>
                  )}
                </div>
                <h2
                  id="team-member-modal-title"
                  className="font-display text-lg sm:text-xl font-bold text-white"
                >
                  {selectedMember.name}
                </h2>
                <p className="text-xs sm:text-sm font-medium text-violet-300">
                  {selectedMember.title}
                </p>
              </div>

              {selectedMember.bio && (
                <p className="text-xs sm:text-sm text-[var(--of-ink-muted)] leading-relaxed whitespace-pre-line">
                  {selectedMember.bio}
                </p>
              )}

              {selectedMember.currentlyWorkingOn && (
                <div className="rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-3 py-2.5 text-xs text-gray-200 flex items-start gap-2">
                  <Briefcase
                    className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-gray-400">
                      Currently working on
                    </span>
                    <span className="text-gray-100 leading-snug">
                      {selectedMember.currentlyWorkingOn}
                    </span>
                  </div>
                </div>
              )}

              {selectedMember.skills?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedMember.skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-2 py-0.5 text-[10px] text-gray-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {selectedMember.socialUrl && (
                <div className="pt-2 border-t border-[var(--of-hairline)] flex flex-wrap items-center justify-end gap-2">
                  <a
                    href={selectedMember.socialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] hover:text-white text-xs font-medium text-gray-200 transition"
                  >
                    External Profile
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          );
        })()}
      </ModalDialog>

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
