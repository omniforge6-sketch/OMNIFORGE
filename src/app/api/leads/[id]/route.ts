import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import type { LeadItem, LeadStatus } from "@/types/domain";

const VALID_STATUSES: LeadStatus[] = [
  "new",
  "reviewing",
  "in_progress",
  "completed",
  "archived",
];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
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

    const body = await req.json();
    const updates: Partial<LeadItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body?.status === "string" && VALID_STATUSES.includes(body.status as LeadStatus)) {
      updates.status = body.status as LeadStatus;
    }

    if (typeof body?.internalNotes === "string") {
      updates.internalNotes = body.internalNotes;
    }

    if (user.role === "admin" && Array.isArray(body?.assignedMemberEmails)) {
      updates.assignedMemberEmails = Array.from(
        new Set(
          body.assignedMemberEmails
            .map((e: unknown) => normalizeEmail(String(e)))
            .filter(Boolean)
        )
      );
    }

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
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await db.collection("leads").doc(id).delete();
  return NextResponse.json({ ok: true });
}
