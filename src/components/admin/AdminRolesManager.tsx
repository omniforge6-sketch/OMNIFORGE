"use client";

import { useMemo, useRef, useState } from "react";
import {
  Edit3,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import { useDebouncedValue } from "@/lib/use-debounce";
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
  const [filterTab, setFilterTab] = useState<
    "admins" | "members" | "clients" | "users"
  >("admins");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [role, setRole] = useState<UserRole>("member");
  const [saving, setSaving] = useState(false);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebouncedValue(searchQuery, 200);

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
  const clientList = useMemo(
    () => assignments.filter((a) => a.role === "client"),
    [assignments]
  );

  async function handleAddOrUpdate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    setActionError("");
    setActionSuccess("");

    try {
      const normalized = email.trim().toLowerCase();
      const res = await authFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify({
          email: normalized,
          name: name.trim(),
          title: title.trim(),
          role,
          active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update role.");

      setSuccess(`${normalized} saved as ${role.toUpperCase()} in Firestore.`);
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
    const normalized = targetEmail.trim().toLowerCase();
    setBusyEmail(normalized);
    setActionError("");
    setActionSuccess("");
    try {
      const res = await authFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify({ email: normalized, role: nextRole, active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to update role.");
      }
      setActionSuccess(
        `Updated ${normalized} to ${nextRole.toUpperCase()}${active ? "" : " (revoked)"}.`
      );
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update role.");
    } finally {
      setBusyEmail(null);
    }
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
    const normalized = targetEmail.trim().toLowerCase();
    setBusyEmail(normalized);
    setActionError("");
    setActionSuccess("");
    try {
      const res = await authFetch(
        `/api/admin/roles?email=${encodeURIComponent(normalized)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to delete role entry.");
      }
      setActionSuccess(`Removed ${normalized} from role list.`);
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to delete role entry."
      );
    } finally {
      setBusyEmail(null);
    }
  }

  const rawAssignments =
    filterTab === "admins"
      ? adminList
      : filterTab === "members"
        ? memberList
        : clientList;

  const q = debouncedQuery.trim().toLowerCase();
  const displayedAssignments = useMemo(() => {
    if (!q) return rawAssignments;
    return rawAssignments.filter(
      (a) =>
        (a.email || "").toLowerCase().includes(q) ||
        (a.name || "").toLowerCase().includes(q) ||
        (a.title || "").toLowerCase().includes(q)
    );
  }, [rawAssignments, q]);

  const filteredUsers = useMemo(() => {
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.email || "").toLowerCase().includes(q) ||
        (u.displayName || "").toLowerCase().includes(q) ||
        (u.role || "").toLowerCase().includes(q)
    );
  }, [users, q]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">
          Team &amp; Role Access
        </h2>
        <p className="text-xs sm:text-sm text-gray-400">
          Add Admin or Member emails here. Anyone signing in with a listed email
          is routed directly to their Admin Panel or Member Workspace; everyone else
          routes to the Client Portal.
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
            <label htmlFor="rbac-email" className="block text-xs text-gray-300 mb-1">
              Email Address *
            </label>
            <input
              id="rbac-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@gmail.com"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="rbac-role" className="block text-xs text-gray-300 mb-1">
              Role *
            </label>
            <select
              id="rbac-role"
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
            <label htmlFor="rbac-name" className="block text-xs text-gray-300 mb-1">
              Display Name
            </label>
            <input
              id="rbac-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="rbac-title" className="block text-xs text-gray-300 mb-1">
              Specialty / Title
            </label>
            <input
              id="rbac-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., IoT Engineer"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={saving}
          >
            {!saving && <Save className="w-4 h-4" aria-hidden="true" />}
            Save to Role Database
          </Button>
        </div>
      </form>

      {/* Filter Tabs + Debounced Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-2">
          <Button
            variant={filterTab === "admins" ? "primary" : "secondary"}
            size="xs"
            onClick={() => setFilterTab("admins")}
          >
            <Shield className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
            Admin List ({adminList.length})
          </Button>
          <Button
            variant={filterTab === "members" ? "primary" : "secondary"}
            size="xs"
            onClick={() => setFilterTab("members")}
          >
            <Users className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            Member List ({memberList.length})
          </Button>
          {clientList.length > 0 && (
            <Button
              variant={filterTab === "clients" ? "primary" : "secondary"}
              size="xs"
              onClick={() => setFilterTab("clients")}
            >
              Client Overrides ({clientList.length})
            </Button>
          )}
          <Button
            variant={filterTab === "users" ? "primary" : "secondary"}
            size="xs"
            onClick={() => setFilterTab("users")}
          >
            All Registered Accounts ({users.length})
          </Button>
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search accounts and roles"
            placeholder="Search email or name..."
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear role search"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
        >
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300"
        >
          {actionSuccess}
        </div>
      )}

      {filterTab !== "users" ? (
        <div className="space-y-3">
          {displayedAssignments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
              No {filterTab} added yet. Use the form above to add an email.
            </div>
          ) : (
            displayedAssignments.map((entry) => {
              const entryEmail = entry.email.toLowerCase();
              const isSelf = currentUser?.email?.toLowerCase() === entryEmail;
              const isRegistered = registeredEmailSet.has(entryEmail);
              const isRowBusy = busyEmail === entryEmail;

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
                      {!entry.active && (
                        <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] text-rose-300">
                          Revoked / Inactive
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400">
                      {entry.name || "Unnamed"} · {entry.title || entry.role} · Added
                      by {entry.addedBy}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!entry.active && !isSelf && (
                      <Button
                        variant="success"
                        size="xs"
                        loading={isRowBusy}
                        disabled={isRowBusy}
                        onClick={() =>
                          handleQuickRoleChange(entry.email, entry.role, true)
                        }
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Reactivate
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={isRowBusy}
                      onClick={() => startEditAssignment(entry)}
                      title="Edit name, title, or role"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <select
                      aria-label={`Change role for ${entry.email}`}
                      disabled={isSelf || isRowBusy}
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
                        disabled={isRowBusy}
                        onClick={() => handleRemove(entry.email)}
                        aria-label={`Remove ${entry.email} from role list`}
                        className="p-2 rounded-xl border border-white/10 hover:border-rose-500/40 text-rose-300 transition cursor-pointer disabled:opacity-50"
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
          {filteredUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
              {q ? `No accounts matching "${debouncedQuery.trim()}".` : "No users have signed in yet."}
            </div>
          ) : (
            filteredUsers.map((u) => {
              const userEmail = u.email.toLowerCase();
              const isSelf = currentUser?.email?.toLowerCase() === userEmail;
              const isRowBusy = busyEmail === userEmail;
              return (
                <div
                  key={u.uid}
                  className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        {u.displayName || u.email}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono uppercase text-violet-300">
                        {u.role}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 break-all">
                      {u.email} · Last login:{" "}
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleDateString()
                        : "—"}
                    </p>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Assign role for ${u.email}`}
                        disabled={isRowBusy}
                        value={u.role}
                        onChange={(e) =>
                          handleQuickRoleChange(u.email, e.target.value as UserRole)
                        }
                        className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white disabled:opacity-50"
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
