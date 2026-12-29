import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import { resolveStoredPublicId } from "@/lib/cloudinary-assets";
import { invalidateTeamCache } from "@/lib/firestore-data";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidEmailAddress,
  isValidFirestoreId,
  parseJsonObject,
  parseStrictOrder,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type { TeamBadge, TeamMemberItem } from "@/types/domain";

const VALID_BADGES = new Set<TeamBadge>(["admin", "lead", "member"]);

function parseSkillsList(raw: unknown): string[] {
  const source = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of source) {
    const clean = clampString(item, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid team member ID." }, { status: 400 }),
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

  const rl = await checkRateLimit({
    bucket: "admin-team-mutate",
    identifier: user.uid,
    limit: 60,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("team_members").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Team member not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }

    const existing = snap.data() as TeamMemberItem;

    if (typeof body.name === "string" && !body.name.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Member name cannot be empty." }, { status: 400 }),
        startedAt,
        reqId
      );
    }
    if (typeof body.title === "string" && !body.title.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Role or title cannot be empty." }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    let photoUrl = existing.photoUrl || "";
    let photoPublicId = existing.photoPublicId;
    if (typeof body.photoUrl === "string") {
      const rawUrl = body.photoUrl.trim();
      const safeUrl = rawUrl ? sanitizeHttpUrl(rawUrl, { allowRelative: true }) : "";
      if (rawUrl && !safeUrl) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Profile photo URL must be a valid http(s) URL or uploaded image." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      photoUrl = safeUrl;
      photoPublicId = safeUrl
        ? resolveStoredPublicId(body.photoPublicId, safeUrl)
        : undefined;
    }

    let socialUrl = existing.socialUrl || "";
    if (typeof body.socialUrl === "string") {
      const rawSocial = body.socialUrl.trim();
      const safeSocial = rawSocial ? sanitizeHttpUrl(rawSocial) : "";
      if (rawSocial && !safeSocial) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Profile / social link must be a valid https:// URL." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      socialUrl = safeSocial;
    }

    let linkedEmail = existing.linkedEmail || "";
    if (typeof body.linkedEmail === "string") {
      const rawEmail = body.linkedEmail.trim() ? normalizeEmail(body.linkedEmail) : "";
      if (rawEmail && !isValidEmailAddress(rawEmail)) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Linked account email is invalid." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      linkedEmail = rawEmail;
    }

    const rawBadge = typeof body.teamBadge === "string" ? body.teamBadge.trim() : existing.teamBadge;
    const teamBadge: TeamBadge = VALID_BADGES.has(rawBadge as TeamBadge)
      ? (rawBadge as TeamBadge)
      : existing.teamBadge || "member";

    const updated: TeamMemberItem = {
      ...existing,
      id,
      name:
        typeof body.name === "string"
          ? clampString(body.name, 100)
          : existing.name,
      title:
        typeof body.title === "string"
          ? clampString(body.title, 120)
          : existing.title,
      teamBadge,
      department:
        typeof body.department === "string"
          ? clampString(body.department, 80) || "General Studio"
          : existing.department || "General Studio",
      bio:
        typeof body.bio === "string"
          ? clampString(body.bio, 600)
          : existing.bio || "",
      currentlyWorkingOn:
        typeof body.currentlyWorkingOn === "string"
          ? clampString(body.currentlyWorkingOn, 160)
          : existing.currentlyWorkingOn || "",
      photoUrl,
      ...(photoPublicId ? { photoPublicId } : { photoPublicId: "" }),
      skills:
        body.skills !== undefined
          ? parseSkillsList(body.skills)
          : Array.isArray(existing.skills)
            ? existing.skills
            : [],
      socialUrl,
      linkedEmail,
      isPinned:
        typeof body.isPinned === "boolean"
          ? body.isPinned
          : Boolean(existing.isPinned),
      active:
        typeof body.active === "boolean"
          ? body.active
          : existing.active !== false,
      order:
        body.order !== undefined
          ? parseStrictOrder(body.order, existing.order ?? 10)
          : existing.order ?? 10,
      updatedAt: new Date().toISOString(),
    };

    if (!updated.photoPublicId) {
      delete updated.photoPublicId;
    }
    if (!updated.socialUrl) {
      delete updated.socialUrl;
    }
    if (!updated.linkedEmail) {
      delete updated.linkedEmail;
    }

    await ref.set(updated);
    invalidateTeamCache();

    logServerEvent("INFO", "team_member_updated", {
      requestId: reqId,
      actorUid: user.uid,
      memberId: id,
      isPinned: updated.isPinned,
      active: updated.active,
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, member: updated }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update team member.", {
      route: "/api/team/[id]:PATCH",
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

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid team member ID." }, { status: 400 }),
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

  const rl = await checkRateLimit({
    bucket: "admin-team-mutate",
    identifier: user.uid,
    limit: 60,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  try {
    const ref = db.collection("team_members").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Team member not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }

    await ref.delete();
    invalidateTeamCache();

    logServerEvent("WARN", "team_member_deleted", {
      requestId: reqId,
      actorUid: user.uid,
      memberId: id,
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete team member.", {
      route: "/api/team/[id]:DELETE",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
