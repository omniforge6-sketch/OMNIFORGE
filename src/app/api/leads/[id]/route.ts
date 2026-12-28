import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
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
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid lead ID." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("leads").doc(id);
    const txResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return { kind: "error" as const, status: 404, error: "Lead not found." };
      }

      const existing = snap.data() as LeadItem;

      if (
        user.role === "member" &&
        !(existing.assignedMemberEmails || []).map(normalizeEmail).includes(user.email)
      ) {
        return {
          kind: "error" as const,
          status: 403,
          error: "You can only update leads assigned to you.",
        };
      }

      const updates: Partial<LeadItem> = {};

      if (body.status !== undefined) {
        if (
          typeof body.status !== "string" ||
          !VALID_STATUSES.includes(body.status as LeadStatus)
        ) {
          return {
            kind: "error" as const,
            status: 400,
            error: "Invalid lead status specified.",
          };
        }
        updates.status = body.status as LeadStatus;
      }

      if (typeof body.internalNotes === "string") {
        updates.internalNotes = clampString(body.internalNotes, 5000);
      }

      if (user.role === "admin" && Array.isArray(body.assignedMemberEmails)) {
        updates.assignedMemberEmails = Array.from(
          new Set(
            body.assignedMemberEmails
              .slice(0, 30)
              .map((e: unknown) => normalizeEmail(String(e)))
              .filter((e: string) => isValidEmailAddress(e))
          )
        );
      }

      if (user.role === "admin" && Array.isArray(body.assignedAdminEmails)) {
        updates.assignedAdminEmails = Array.from(
          new Set(
            body.assignedAdminEmails
              .slice(0, 20)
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
          return {
            kind: "error" as const,
            status: 400,
            error: "Invalid work mode specified.",
          };
        }
        updates.workMode = body.workMode as LeadWorkMode;
      }

      if (Object.keys(updates).length === 0) {
        return {
          kind: "error" as const,
          status: 400,
          error: "No valid updatable lead fields supplied.",
        };
      }

      updates.updatedAt = new Date().toISOString();
      tx.update(ref, updates);
      return {
        kind: "ok" as const,
        lead: { ...existing, ...updates, id: snap.id } as LeadItem,
      };
    });

    if (txResult.kind === "error") {
      return attachObservabilityHeaders(
        NextResponse.json({ error: txResult.error }, { status: txResult.status }),
        startedAt,
        reqId
      );
    }

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, lead: txResult.lead }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update lead.", {
      route: "/api/leads/[id]:PATCH",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid lead ID." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const ref = db.collection("leads").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Lead not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }
    await ref.delete();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete lead.", {
      route: "/api/leads/[id]:DELETE",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
