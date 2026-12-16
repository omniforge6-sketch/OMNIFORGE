import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  isValidEmailAddress,
  isValidFirestoreId,
  parseJsonObject,
} from "@/lib/validation";
import type { LeadItem, LeadStatus, LeadWorkMode } from "@/types/domain";

const VALID_STATUSES: LeadStatus[] = [
  "new",
  "reviewing",
  "in_progress",
  "completed",
  "archived",
];

const VALID_WORK_MODES: LeadWorkMode[] = [
  "unassigned",
  "admin_direct",
  "assigned_admin",
  "team_members",
];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid lead ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("leads").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    const existing = snap.data() as LeadItem;

    if (
      user.role === "member" &&
      !(existing.assignedMemberEmails || []).map(normalizeEmail).includes(user.email)
    ) {
      return NextResponse.json(
        { error: "You can only update leads assigned to you." },
        { status: 403 }
      );
    }

    const updates: Partial<LeadItem> = {};

    if (body.status !== undefined) {
      if (
        typeof body.status !== "string" ||
        !VALID_STATUSES.includes(body.status as LeadStatus)
      ) {
        return NextResponse.json(
          { error: "Invalid lead status specified." },
          { status: 400 }
        );
      }
      updates.status = body.status as LeadStatus;
    }

    if (typeof body.internalNotes === "string") {
      updates.internalNotes = body.internalNotes.slice(0, 5000);
    }

    if (user.role === "admin" && Array.isArray(body.assignedMemberEmails)) {
      updates.assignedMemberEmails = Array.from(
        new Set(
          body.assignedMemberEmails
            .map((e: unknown) => normalizeEmail(String(e)))
            .filter((e: string) => isValidEmailAddress(e))
        )
      );
    }

    if (user.role === "admin" && Array.isArray(body.assignedAdminEmails)) {
      updates.assignedAdminEmails = Array.from(
        new Set(
          body.assignedAdminEmails
            .map((e: unknown) => normalizeEmail(String(e)))
            .filter((e: string) => isValidEmailAddress(e))
        )
      );
    }

    if (user.role === "admin" && body.workMode !== undefined) {
      if (
        typeof body.workMode !== "string" ||
        !VALID_WORK_MODES.includes(body.workMode as LeadWorkMode)
      ) {
        return NextResponse.json(
          { error: "Invalid work mode specified." },
          { status: 400 }
        );
      }
      updates.workMode = body.workMode as LeadWorkMode;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid updatable lead fields supplied." },
        { status: 400 }
      );
    }

    updates.updatedAt = new Date().toISOString();
    await ref.update(updates);
    const updatedSnap = await ref.get();
    return NextResponse.json({
      ok: true,
      lead: { id: updatedSnap.id, ...updatedSnap.data() },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update lead.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid lead ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("leads").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }
    await ref.delete();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete lead.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
