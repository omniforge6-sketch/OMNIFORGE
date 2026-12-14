"use client";

import React, { useMemo, useRef, useState } from "react";
import { Edit3, Loader2, Save, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import type { AppUser, RoleAssignment, UserRole } from "@/types/domain";

interface AdminRolesManagerProps {
  assignments: RoleAssignment[];
  users: AppUser[];
  onRefresh: () => Promise<void>;
}

export function AdminRolesManager({
  assignments,
  users,
  onRefresh,
}: AdminRolesManagerProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { user: currentUser } = useAuth();
  const [filterTab, setFilterTab] = useState<"admins" | "members" | "users">(
    "admins"
  );
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [role, setRole] = useState<UserRole>("member");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const registeredEmailSet = useMemo(
    () => new Set(users.map((u) => u.email.toLowerCase())),
    [users]
  );

  const adminList = useMemo(
    () => assignments.filter((a) => a.role === "admin"),
    [assignments]
  );
  const memberList = useMemo(
    () => assignments.filter((a) => a.role === "member"),
    [assignments]
  );

  async function handleAddOrUpdate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const res = await authFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify({
          email,
          name,
          title,
          role,
          active: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update role.");

      setSuccess(
        `${email.toLowerCase()} saved as ${role.toUpperCase()} in Firestore.`
      );
      setEmail("");
      setName("");
      setTitle("");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save email role.");
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickRoleChange(
    targetEmail: string,
    nextRole: UserRole,
    active = true
  ) {
    setError("");
    setSuccess("");
    const res = await authFetch("/api/admin/roles", {
      method: "POST",
      body: JSON.stringify({ email: targetEmail, role: nextRole, active }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Unable to update role.");
      return;
    }
    setSuccess(`Updated ${targetEmail} to ${nextRole.toUpperCase()}.`);
    await onRefresh();
  }

  function startEditAssignment(entry: RoleAssignment) {
    setEmail(entry.email);
    setRole(entry.role);
    setName(entry.name || "");
    setTitle(entry.title || "");
    setError("");
    setSuccess("");
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  async function handleRemove(targetEmail: string) {
    if (
      !confirm(
        `Remove ${targetEmail} from the privileged role list? Existing accounts revert to Client role.`
      )
    ) {
      return;
    }
    setError("");
    const res = await authFetch(
      `/api/admin/roles?email=${encodeURIComponent(targetEmail)}`,
      { method: "DELETE" }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Unable to delete role entry.");
      return;
    }
    await onRefresh();
  }

  const displayedAssignments =
    filterTab === "admins" ? adminList : memberList;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">
          Dynamic Role-Based Access Control (RBAC)
        </h2>
        <p className="text-xs sm:text-sm text-gray-400">
          Add Admin or Member emails directly into Firestore. Whenever someone signs in
          with a listed email via Firebase Auth, they are automatically routed to{" "}
          <code className="text-violet-300">/admin</code> or{" "}
          <code className="text-cyan-300">/member</code>; everyone else routes to{" "}
          <code className="text-emerald-300">/client</code>.
        </p>
      </div>

      {/* Add Admin or Member Form */}
      <form
        ref={formRef}
        onSubmit={handleAddOrUpdate}
        className="rounded-2xl sm:rounded-3xl border border-violet-500/30 bg-[#11131A] p-4 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <UserPlus className="w-4 h-4 text-violet-400" />
          Add or Update Email in Admin / Member List
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-gray-300 mb-1">Email Address *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@gmail.com"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-300 mb-1">Role *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            >
              <option value="admin">Admin (Full Control)</option>
              <option value="member">Member (Team Area)</option>
              <option value="client">Client (Portal Only)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-300 mb-1">Display Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Specialty / Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., IoT Engineer"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            Save to Role Database
          </button>
        </div>
      </form>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilterTab("admins")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
            filterTab === "admins"
              ? "border-violet-500 bg-violet-600/20 text-white"
              : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white"
          }`}
        >
          <Shield className="w-3.5 h-3.5 text-violet-400" />
          Admin List ({adminList.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterTab("members")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
            filterTab === "members"
              ? "border-cyan-500 bg-cyan-500/15 text-white"
              : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white"
          }`}
        >
          <Users className="w-3.5 h-3.5 text-cyan-400" />
          Member List ({memberList.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterTab("users")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
            filterTab === "users"
              ? "border-emerald-500 bg-emerald-500/15 text-white"
              : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white"
          }`}
        >
          All Registered Accounts ({users.length})
        </button>
      </div>

      {filterTab !== "users" ? (
        <div className="space-y-3">
          {displayedAssignments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
              No {filterTab} added yet. Use the form above to add an email.
            </div>
          ) : (
            displayedAssignments.map((entry) => {
              const isSelf = currentUser?.email === entry.email;
              const isRegistered = registeredEmailSet.has(entry.email.toLowerCase());

              return (
                <div
                  key={entry.email}
                  className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-white break-all sm:truncate">
                        {entry.email}
                      </span>
                      {isSelf && (
                        <span className="rounded-full bg-violet-500/20 border border-violet-500/40 px-2 py-0.5 text-[10px] text-violet-200">
                          You
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] border ${
                          isRegistered
                            ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                            : "bg-amber-500/15 border-amber-500/30 text-amber-300"
                        }`}
                      >
                        {isRegistered ? "Signed In" : "Pre-authorized"}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400">
                      {entry.name || "Unnamed"} · {entry.title || entry.role} · Added
                      by {entry.addedBy}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEditAssignment(entry)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-white/10 hover:border-violet-500/40 text-xs text-gray-200 transition cursor-pointer"
                      title="Edit name, title, or role"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit
                    </button>
                    <select
                      disabled={isSelf}
                      value={entry.role}
                      onChange={(e) =>
                        handleQuickRoleChange(
                          entry.email,
                          e.target.value as UserRole,
                          entry.active
                        )
                      }
                      className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white disabled:opacity-50"
                    >
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                      <option value="client">Client</option>
                    </select>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => handleRemove(entry.email)}
                        aria-label={`Remove ${entry.email} from role list`}
                        className="p-2 rounded-xl border border-white/10 hover:border-rose-500/40 text-rose-300 transition cursor-pointer"
                        title="Remove from list"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {users.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
              No users have signed in yet.
            </div>
          ) : (
            users.map((u) => {
              const isSelf = currentUser?.email === u.email;
              return (
                <div
                  key={u.uid}
                  className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {u.displayName || u.email}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono uppercase text-violet-300">
                        {u.role}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400">
                      {u.email} · Last login:{" "}
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleDateString()
                        : "—"}
                    </p>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-2">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleQuickRoleChange(u.email, e.target.value as UserRole)
                        }
                        className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white"
                      >
                        <option value="client">Client</option>
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
