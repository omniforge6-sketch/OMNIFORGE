"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { AdminSaveBar } from "@/components/admin/AdminSaveBar";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { TeamAvatar } from "@/components/TeamAvatar";
import { Button } from "@/components/ui/Button";
import { authFetch } from "@/lib/api-client";
import { usePendingUploads } from "@/lib/pending-uploads";
import type {
  AppUser,
  RoleAssignment,
  TeamBadge,
  TeamMemberItem,
} from "@/types/domain";

interface AdminTeamManagerProps {
  members: TeamMemberItem[];
  assignments: RoleAssignment[];
  users: AppUser[];
  onRefresh: () => Promise<void>;
}

const TEAM_CATEGORY_PRESETS = [
  "Technical Team",
  "Design Team",
  "Social Media Team",
  "Support Team",
  "Members",
];

const DEPARTMENT_SUGGESTIONS = [
  ...TEAM_CATEGORY_PRESETS,
  "Leadership & Strategy",
  "IoT & Hardware",
  "Web Development",
  "Video Editing",
  "Room Decoration",
  "Operations",
];

const BADGE_LABEL: Record<TeamBadge, string> = {
  admin: "Admin",
  lead: "Team Lead",
  member: "Team Member",
};

interface MemberFormState {
  id: string | null;
  name: string;
  title: string;
  teamBadge: TeamBadge;
  department: string;
  bio: string;
  currentlyWorkingOn: string;
  photoUrl: string;
  photoPublicId?: string;
  skillsText: string;
  socialUrl: string;
  linkedEmail: string;
  order: string;
  isPinned: boolean;
  active: boolean;
}

function emptyForm(nextOrder: number): MemberFormState {
  return {
    id: null,
    name: "",
    title: "",
    teamBadge: "member",
    department: "Technical Team",
    bio: "",
    currentlyWorkingOn: "",
    photoUrl: "",
    photoPublicId: undefined,
    skillsText: "",
    socialUrl: "",
    linkedEmail: "",
    order: String(nextOrder),
    isPinned: false,
    active: true,
  };
}

/**
 * Admin Panel manager for the public `/team` Members page: create, edit, upload profile
 * photos (deferred Cloudinary upload + rollback), pin key members to the top, reorder,
 * show/hide, or import existing Admin & Member role accounts in one click.
 */
export function AdminTeamManager({
  members,
  assignments,
  users,
  onRefresh,
}: AdminTeamManagerProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();

  const [form, setForm] = useState<MemberFormState>(() =>
    emptyForm(members.length + 1)
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const userPhotoByEmail = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      if (u.email && u.photoURL) {
        map.set(u.email.trim().toLowerCase(), u.photoURL);
      }
    }
    return map;
  }, [users]);

  const unlinkedStaff = useMemo(() => {
    const linked = new Set(
      members
        .map((m) => (m.linkedEmail || "").trim().toLowerCase())
        .filter(Boolean)
    );
    return assignments.filter(
      (a) =>
        a.active !== false &&
        (a.role === "admin" || a.role === "member") &&
        !linked.has(a.email.trim().toLowerCase())
    );
  }, [assignments, members]);

  const sortedMembers = useMemo(() => {
    return [...members].sort((a, b) => {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      const orderDiff = (a.order ?? 999) - (b.order ?? 999);
      if (orderDiff !== 0) return orderDiff;
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }, [members]);

  function updateField<K extends keyof MemberFormState>(
    key: K,
    value: MemberFormState[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setError("");
    setSuccess("");
  }

  function resetForm() {
    if (form.photoUrl.startsWith("blob:")) {
      discardPreview(form.photoUrl);
    }
    clearAll();
    setForm(emptyForm(members.length + 1));
    setDirty(false);
    setError("");
  }

  function startEdit(member: TeamMemberItem) {
    if (form.photoUrl.startsWith("blob:")) {
      discardPreview(form.photoUrl);
    }
    setForm({
      id: member.id,
      name: member.name || "",
      title: member.title || "",
      teamBadge: member.teamBadge || "member",
      department: member.department || "General Studio",
      bio: member.bio || "",
      currentlyWorkingOn: member.currentlyWorkingOn || "",
      photoUrl: member.photoUrl || "",
      photoPublicId: member.photoPublicId,
      skillsText: (member.skills || []).join(", "),
      socialUrl: member.socialUrl || "",
      linkedEmail: member.linkedEmail || "",
      order: String(member.order ?? 10),
      isPinned: Boolean(member.isPinned),
      active: member.active !== false,
    });
    setDirty(false);
    setError("");
    setSuccess("");
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function prefillFromRole(entry: RoleAssignment) {
    const emailKey = entry.email.trim().toLowerCase();
    const googlePhoto = userPhotoByEmail.get(emailKey) || "";
    if (form.photoUrl.startsWith("blob:")) {
      discardPreview(form.photoUrl);
    }
    setForm({
      id: null,
      name: entry.name || entry.email.split("@")[0],
      title:
        entry.title ||
        (entry.role === "admin" ? "Administrator" : "Studio Member"),
      teamBadge: entry.role === "admin" ? "admin" : "member",
      department: entry.role === "admin" ? "Leadership & Strategy" : "Operations",
      bio: "",
      currentlyWorkingOn: "",
      photoUrl: googlePhoto,
      photoPublicId: undefined,
      skillsText: "",
      socialUrl: "",
      linkedEmail: emailKey,
      order: String(members.length + 1),
      isPinned: entry.role === "admin",
      active: true,
    });
    setDirty(true);
    setError("");
    setSuccess("");
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function importAllMissingStaff() {
    if (unlinkedStaff.length === 0) return;
    setImporting(true);
    setError("");
    setSuccess("");
    try {
      let imported = 0;
      for (let i = 0; i < unlinkedStaff.length; i += 1) {
        const entry = unlinkedStaff[i];
        const emailKey = entry.email.trim().toLowerCase();
        const res = await authFetch("/api/team", {
          method: "POST",
          body: JSON.stringify({
            name: entry.name || emailKey.split("@")[0],
            title:
              entry.title ||
              (entry.role === "admin" ? "Administrator" : "Studio Member"),
            teamBadge: entry.role === "admin" ? "admin" : "member",
            department:
              entry.role === "admin" ? "Leadership & Strategy" : "General Studio",
            bio: "",
            currentlyWorkingOn: "",
            photoUrl: userPhotoByEmail.get(emailKey) || "",
            skills: [],
            linkedEmail: emailKey,
            isPinned: entry.role === "admin",
            active: true,
            order: members.length + i + 1,
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d?.error || `Failed to import ${emailKey}.`);
        }
        imported += 1;
      }
      setSuccess(
        `Imported ${imported} team account(s). Click Edit on any card to upload a custom photo and bio.`
      );
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to import team members."
      );
    } finally {
      setImporting(false);
    }
  }

  async function handleSave(e?: React.FormEvent) {
    e?.preventDefault();
    if (!form.name.trim()) {
      setError("Please enter the team member's full name.");
      return;
    }
    if (!form.title.trim()) {
      setError("Please enter a role or title (e.g. Founder, IoT Engineer).");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    let uploadSession: Awaited<ReturnType<typeof commitUploads>> | null = null;
    try {
      uploadSession = await commitUploads([form.photoUrl]);
      const resolvedPhotoUrl = form.photoUrl.trim()
        ? uploadSession.resolveUrl(form.photoUrl)
        : "";
      const resolvedPublicId = resolvedPhotoUrl
        ? uploadSession.getPublicId(form.photoUrl) ?? form.photoPublicId
        : undefined;

      const skills = form.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

      const parsedOrder = Number(form.order);
      const payload = {
        name: form.name.trim(),
        title: form.title.trim(),
        teamBadge: form.teamBadge,
        department: form.department.trim() || "General Studio",
        bio: form.bio.trim(),
        currentlyWorkingOn: form.currentlyWorkingOn.trim(),
        photoUrl: resolvedPhotoUrl,
        ...(resolvedPublicId ? { photoPublicId: resolvedPublicId } : {}),
        skills,
        socialUrl: form.socialUrl.trim(),
        linkedEmail: form.linkedEmail.trim().toLowerCase(),
        isPinned: form.isPinned,
        active: form.active,
        order: Number.isFinite(parsedOrder) ? parsedOrder : members.length + 1,
      };

      const isEdit = Boolean(form.id);
      const res = await authFetch(isEdit ? `/api/team/${form.id}` : "/api/team", {
        method: isEdit ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to save team member.");
      }

      uploadSession.commitCleanup();
      clearAll();
      setForm(emptyForm(isEdit ? members.length + 1 : members.length + 2));
      setDirty(false);
      setSuccess(
        isEdit
          ? `Updated "${payload.name}" on the public Team page.`
          : `Added "${payload.name}" to the public Team page.`
      );
      await onRefresh();
    } catch (err) {
      if (uploadSession) {
        await uploadSession.rollback();
      }
      setError(
        err instanceof Error ? err.message : "Failed to save team member."
      );
    } finally {
      setSaving(false);
    }
  }

  async function patchMember(
    member: TeamMemberItem,
    patch: Partial<TeamMemberItem>,
    okMessage: string
  ) {
    setBusyId(member.id);
    setError("");
    setSuccess("");
    try {
      const res = await authFetch(`/api/team/${member.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update team member.");
      }
      setSuccess(okMessage);
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update team member."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function moveMember(index: number, direction: -1 | 1) {
    const current = sortedMembers[index];
    const target = sortedMembers[index + direction];
    if (!current || !target) return;
    if (Boolean(current.isPinned) !== Boolean(target.isPinned)) return;

    setBusyId(current.id);
    setError("");
    setSuccess("");
    try {
      const currentOrder = current.order ?? index + 1;
      const targetOrder = target.order ?? index + direction + 1;
      const nextCurrentOrder =
        currentOrder === targetOrder ? targetOrder + direction : targetOrder;
      const nextTargetOrder =
        currentOrder === targetOrder ? currentOrder - direction : currentOrder;

      const [r1, r2] = await Promise.all([
        authFetch(`/api/team/${current.id}`, {
          method: "PATCH",
          body: JSON.stringify({ order: nextCurrentOrder }),
        }),
        authFetch(`/api/team/${target.id}`, {
          method: "PATCH",
          body: JSON.stringify({ order: nextTargetOrder }),
        }),
      ]);
      if (!r1.ok || !r2.ok) {
        throw new Error("Could not reorder team members.");
      }
      setSuccess("Updated display order on the Team page.");
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reorder team members."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function deleteMember(member: TeamMemberItem) {
    if (
      !confirm(
        `Remove "${member.name}" from the public Team page? Their role login access is not changed.`
      )
    ) {
      return;
    }
    setBusyId(member.id);
    setError("");
    setSuccess("");
    try {
      const res = await authFetch(`/api/team/${member.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete team member.");
      }
      if (form.id === member.id) {
        resetForm();
      }
      setSuccess(`Removed "${member.name}" from the public Team page.`);
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete team member."
      );
    } finally {
      setBusyId(null);
    }
  }

  const visibleCount = members.filter((m) => m.active !== false).length;
  const pinnedCount = members.filter((m) => m.isPinned).length;
  const adminCount = members.filter((m) => m.teamBadge === "admin").length;

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="rounded-2xl sm:rounded-3xl border border-violet-500/30 bg-[var(--of-surface-1)] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
              <UsersRound className="w-5 h-5 text-violet-400" aria-hidden="true" />
              Team &amp; Members Page Manager
            </h2>
            <p className="text-xs sm:text-sm text-[var(--of-ink-muted)] mt-1">
              Manage everyone shown on your public <code className="text-violet-300">/team</code>{" "}
              page — upload photos, write descriptions, show what each member is working
              on, and pin key admins or leads to the top.
            </p>
          </div>
          <Link
            href="/team"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] hover:border-violet-400 text-xs font-semibold text-white transition shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
            View Live /team Page
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: "Total Profiles", value: members.length, tone: "text-white" },
            { label: "Visible on /team", value: visibleCount, tone: "text-emerald-300" },
            { label: "Pinned to Top", value: pinnedCount, tone: "text-violet-300" },
            { label: "Admin Profiles", value: adminCount, tone: "text-cyan-300" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3 py-2.5"
            >
              <p className="text-[11px] text-gray-400">{stat.label}</p>
              <p className={`mt-0.5 font-display text-xl font-bold tabular-nums ${stat.tone}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 1-Click Import From Existing Admin & Member Role List */}
      {unlinkedStaff.length > 0 && (
        <div className="rounded-2xl border border-dashed border-violet-500/40 bg-[var(--of-surface-1)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-violet-400" aria-hidden="true" />
                Import from Admin &amp; Member Roles ({unlinkedStaff.length} ready)
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Quickly pull your existing admins and team members onto the Team page,
                then upload custom photos and descriptions. Emails stay hidden publicly.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              loading={importing}
              onClick={importAllMissingStaff}
            >
              {!importing && <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              Import All ({unlinkedStaff.length})
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {unlinkedStaff.map((entry) => (
              <button
                key={entry.email}
                type="button"
                onClick={() => prefillFromRole(entry)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] hover:border-violet-400 px-3 py-1.5 text-xs text-gray-200 transition cursor-pointer"
              >
                {entry.role === "admin" && (
                  <Shield className="w-3 h-3 text-violet-300" aria-hidden="true" />
                )}
                <span className="font-medium text-white">
                  {entry.name || entry.email.split("@")[0]}
                </span>
                <span className="text-[10px] uppercase font-mono text-gray-400">
                  {entry.role}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit Team Member Form */}
      <form
        ref={formRef}
        onSubmit={handleSave}
        className="rounded-2xl sm:rounded-3xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-white">
            {form.id ? "Edit Team Member Profile" : "Add New Team Member"}
          </h3>
          {form.id && (
            <Button variant="secondary" size="xs" onClick={resetForm}>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Cancel Edit
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Portrait Preview & Upload */}
          <div className="lg:col-span-4 space-y-3">
            <div className="relative aspect-[4/3] w-full rounded-2xl border border-[var(--of-hairline)] bg-[#06070A] overflow-hidden">
              <TeamAvatar
                name={form.name || "Member"}
                photoUrl={form.photoUrl}
                badgeTone={form.teamBadge}
              />
              {form.isPinned && (
                <span className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-[#0b0c10]/85 px-2.5 py-0.5 text-[10px] font-semibold text-violet-200">
                  <Pin className="w-3 h-3" aria-hidden="true" />
                  Pinned
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <CloudinaryUploadButton
                folder="team"
                accept="image/*"
                label="Upload Photo"
                onQueueFiles={queueFiles}
                onQueued={(items) => {
                  const first = items[0];
                  if (!first) return;
                  if (form.photoUrl.startsWith("blob:")) {
                    discardPreview(form.photoUrl);
                  }
                  setForm((prev) => ({
                    ...prev,
                    photoUrl: first.previewUrl,
                    photoPublicId: undefined,
                  }));
                  setDirty(true);
                  setError("");
                  setSuccess("");
                }}
              />
              {form.photoUrl && (
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={() => {
                    if (form.photoUrl.startsWith("blob:")) {
                      discardPreview(form.photoUrl);
                    }
                    updateField("photoUrl", "");
                    setForm((prev) => ({ ...prev, photoPublicId: undefined }));
                  }}
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>

            <div>
              <label
                htmlFor="team-photo-url"
                className="block text-[11px] text-gray-400 mb-1"
              >
                Or paste image URL (optional)
              </label>
              <input
                id="team-photo-url"
                type="text"
                value={form.photoUrl.startsWith("blob:") ? "" : form.photoUrl}
                onChange={(e) => {
                  if (form.photoUrl.startsWith("blob:")) {
                    discardPreview(form.photoUrl);
                  }
                  setForm((prev) => ({
                    ...prev,
                    photoUrl: e.target.value,
                    photoPublicId: undefined,
                  }));
                  setDirty(true);
                }}
                placeholder={
                  form.photoUrl.startsWith("blob:")
                    ? "Local photo ready — click Save to upload"
                    : "https://res.cloudinary.com/..."
                }
                className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <p className="text-[11px] text-gray-400">
              Selected photos preview locally and only upload to Cloudinary when you click
              Save.
            </p>
          </div>

          {/* Member Details */}
          <div className="lg:col-span-8 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="team-name"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="team-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="team-title"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Role / Title *
                </label>
                <input
                  id="team-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => updateField("title", e.target.value)}
                  placeholder="e.g. Founder & Lead Engineer"
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="team-badge"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Badge
                </label>
                <select
                  id="team-badge"
                  value={form.teamBadge}
                  onChange={(e) =>
                    updateField("teamBadge", e.target.value as TeamBadge)
                  }
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  <option value="admin">Admin</option>
                  <option value="lead">Team Lead</option>
                  <option value="member">Team Member</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="team-department"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Team / Department
                </label>
                <input
                  id="team-department"
                  list="team-dept-suggestions"
                  type="text"
                  value={form.department}
                  onChange={(e) => updateField("department", e.target.value)}
                  placeholder="e.g. Technical Team"
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
                <datalist id="team-dept-suggestions">
                  {DEPARTMENT_SUGGESTIONS.map((dept) => (
                    <option key={dept} value={dept} />
                  ))}
                </datalist>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {TEAM_CATEGORY_PRESETS.map((preset) => {
                    const active =
                      form.department.trim().toLowerCase() ===
                      preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateField("department", preset)}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition cursor-pointer ${
                          active
                            ? "border-violet-400 bg-violet-600 text-white"
                            : "border-white/10 bg-[#0b0c10] text-gray-300 hover:border-violet-400/50 hover:text-white"
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label
                  htmlFor="team-order"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Display Order
                </label>
                <input
                  id="team-order"
                  type="number"
                  min={0}
                  max={9999}
                  value={form.order}
                  onChange={(e) => updateField("order", e.target.value)}
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="team-bio"
                className="block text-xs text-gray-300 mb-1"
              >
                Description / Bio
              </label>
              <textarea
                id="team-bio"
                rows={3}
                value={form.bio}
                onChange={(e) => updateField("bio", e.target.value)}
                placeholder="Short description of their background, expertise, and role at OMNIFORGE..."
                className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="team-working-on"
                className="block text-xs text-gray-300 mb-1"
              >
                Currently Working On (Optional)
              </label>
              <input
                id="team-working-on"
                type="text"
                value={form.currentlyWorkingOn}
                onChange={(e) => updateField("currentlyWorkingOn", e.target.value)}
                placeholder="e.g. Smart Home IoT controller & Next.js client builds"
                className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="team-skills"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Skills / Tags (comma-separated)
                </label>
                <input
                  id="team-skills"
                  type="text"
                  value={form.skillsText}
                  onChange={(e) => updateField("skillsText", e.target.value)}
                  placeholder="ESP32, Next.js, Motion Design"
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3.5 py-2 text-xs sm:text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="team-social"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Profile / Social Link (Optional)
                </label>
                <input
                  id="team-social"
                  type="url"
                  value={form.socialUrl}
                  onChange={(e) => updateField("socialUrl", e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3.5 py-2 text-xs sm:text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
              <div>
                <label
                  htmlFor="team-linked-email"
                  className="block text-xs text-gray-300 mb-1"
                >
                  Link to Role Account (Admin-only, hidden publicly)
                </label>
                <select
                  id="team-linked-email"
                  value={form.linkedEmail}
                  onChange={(e) => updateField("linkedEmail", e.target.value)}
                  className="w-full rounded-xl border border-[var(--of-hairline)] bg-[#0b0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                >
                  <option value="">None (standalone profile)</option>
                  {assignments
                    .filter((a) => a.role === "admin" || a.role === "member")
                    .map((a) => (
                      <option key={a.email} value={a.email.toLowerCase()}>
                        {a.name || a.email} ({a.role}) — {a.email}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-3 sm:pt-5 text-xs text-gray-200">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isPinned}
                    onChange={(e) => updateField("isPinned", e.target.checked)}
                    className="rounded border-white/20 bg-[#0b0c10] text-violet-600"
                  />
                  <Pin className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                  Pin to top
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => updateField("active", e.target.checked)}
                    className="rounded border-white/20 bg-[#0b0c10] text-violet-600"
                  />
                  Show on /team
                </label>
              </div>
            </div>
          </div>
        </div>

        <AdminSaveBar
          type="submit"
          dirty={dirty}
          saving={saving}
          buttonLabel={form.id ? "Save Member Changes" : "Add Member to Team Page"}
          idleNote="Add profile details, upload a photo, and click Save to publish on /team."
          dirtyNote="Unsaved profile changes ready. Click Save to upload photo & update /team."
          savedMessage={success}
          errorMessage={error}
        />
      </form>

      {/* Existing Team Members List */}
      <div className="space-y-3">
        <h3 className="font-display text-lg font-bold text-white">
          Team Directory ({sortedMembers.length})
        </h3>

        {sortedMembers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] p-8 text-center text-sm text-gray-400">
            No team members added yet. Add yourself above or import from Admin &amp;
            Member Roles.
          </div>
        ) : (
          <div className="space-y-3">
            {sortedMembers.map((member, idx) => {
              const isBusy = busyId === member.id;
              const prevSameGroup =
                idx > 0 &&
                Boolean(sortedMembers[idx - 1].isPinned) ===
                  Boolean(member.isPinned);
              const nextSameGroup =
                idx < sortedMembers.length - 1 &&
                Boolean(sortedMembers[idx + 1].isPinned) ===
                  Boolean(member.isPinned);

              return (
                <div
                  key={member.id}
                  className={`rounded-2xl border bg-[var(--of-surface-1)] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    member.isPinned
                      ? "border-violet-500/45"
                      : "border-[var(--of-hairline)]"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <TeamAvatar
                      name={member.name}
                      photoUrl={member.photoUrl}
                      mode="thumbnail"
                      badgeTone={member.teamBadge}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-white">
                          {member.name}
                        </span>
                        {member.isPinned && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/45 bg-violet-600/20 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                            <Pin className="w-2.5 h-2.5" aria-hidden="true" />
                            Pinned
                          </span>
                        )}
                        <span className="rounded-full border border-[var(--of-hairline-strong)] bg-[var(--of-surface-2)] px-2 py-0.5 text-[10px] text-gray-200">
                          {BADGE_LABEL[member.teamBadge] || "Team Member"}
                        </span>
                        {member.active === false && (
                          <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
                            Hidden
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-violet-300">
                        {member.title}
                        {member.department ? ` · ${member.department}` : ""}
                      </p>
                      {member.currentlyWorkingOn && (
                        <p className="text-[11px] text-gray-300 flex items-center gap-1">
                          <Briefcase
                            className="w-3 h-3 text-gray-400 shrink-0"
                            aria-hidden="true"
                          />
                          {member.currentlyWorkingOn}
                        </p>
                      )}
                      {member.bio && (
                        <p className="text-[11px] text-gray-400 line-clamp-2">
                          {member.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      title={member.isPinned ? "Unpin member" : "Pin to top"}
                      aria-label={
                        member.isPinned
                          ? `Unpin ${member.name}`
                          : `Pin ${member.name} to top`
                      }
                      onClick={() =>
                        patchMember(
                          member,
                          { isPinned: !member.isPinned },
                          member.isPinned
                            ? `Unpinned ${member.name}.`
                            : `Pinned ${member.name} to the top of /team.`
                        )
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer disabled:opacity-45 ${
                        member.isPinned
                          ? "border-violet-500/50 bg-violet-600/20 text-violet-200 hover:bg-violet-600/30"
                          : "border-[var(--of-hairline)] bg-[var(--of-surface-2)] text-gray-300 hover:text-white"
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : member.isPinned ? (
                        <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {member.isPinned ? "Unpin" : "Pin"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      title={member.active === false ? "Show on /team" : "Hide from /team"}
                      aria-label={
                        member.active === false
                          ? `Show ${member.name} on /team`
                          : `Hide ${member.name} from /team`
                      }
                      onClick={() =>
                        patchMember(
                          member,
                          { active: member.active === false },
                          member.active === false
                            ? `${member.name} is now visible on /team.`
                            : `${member.name} is now hidden from /team.`
                        )
                      }
                      className="p-2 rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-2)] text-gray-300 hover:text-white transition cursor-pointer disabled:opacity-45"
                    >
                      {member.active === false ? (
                        <Eye className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || !prevSameGroup}
                      aria-label={`Move ${member.name} up`}
                      onClick={() => moveMember(idx, -1)}
                      className="p-2 rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-2)] text-gray-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !nextSameGroup}
                      aria-label={`Move ${member.name} down`}
                      onClick={() => moveMember(idx, 1)}
                      className="p-2 rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-2)] text-gray-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>

                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={isBusy}
                      onClick={() => startEdit(member)}
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Delete ${member.name}`}
                      onClick={() => deleteMember(member)}
                      className="p-2 rounded-lg border border-[var(--of-hairline)] hover:border-rose-500/45 text-rose-300 transition cursor-pointer disabled:opacity-45"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {success && !dirty && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}
    </div>
  );
}
