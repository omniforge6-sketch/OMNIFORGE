import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import { resolveStoredPublicId } from "@/lib/cloudinary-assets";
import {
  invalidateTeamCache,
  sanitizePublicTeamMember,
  sortTeamMembers,
} from "@/lib/firestore-data";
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
  parseBoundedLimit,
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

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const wantAll = req.nextUrl.searchParams.get("all") === "true";

  if (wantAll) {
    const authResult = await requireRole(req, ["admin"]);
    if (authResult.errorResponse) return authResult.errorResponse;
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
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      wantAll ? 100 : 80,
      150
    );

    const baseQuery = wantAll
      ? db.collection("team_members")
      : db.collection("team_members").where("active", "==", true);

    const snap = await getQueryWithIndexFallback(
      baseQuery.orderBy("order", "asc").limit(maxDocs),
      baseQuery.limit(Math.max(maxDocs, 100))
    );

    const members = sortTeamMembers(
      snap.docs.map((d) => {
        const raw = { id: d.id, ...(d.data() as Omit<TeamMemberItem, "id">) };
        return wantAll ? raw : sanitizePublicTeamMember(raw);
      })
    ).slice(0, maxDocs);

    const response = NextResponse.json({ members });
    if (!wantAll) {
      response.headers.set(
        "Cache-Control",
        "public, s-maxage=30, stale-while-revalidate=60"
      );
    }
    return attachObservabilityHeaders(response, startedAt, reqId);
  } catch (err) {
    return safeApiError(err, "Failed to load team members.", {
      route: "/api/team:GET",
      req,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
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
    const name = clampString(body.name, 100);
    const title = clampString(body.title, 120);
    if (!name) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Member name is required." }, { status: 400 }),
        startedAt,
        reqId
      );
    }
    if (!title) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Role or title is required." }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    const rawPhotoUrl = typeof body.photoUrl === "string" ? body.photoUrl.trim() : "";
    const photoUrl = rawPhotoUrl
      ? sanitizeHttpUrl(rawPhotoUrl, { allowRelative: true })
      : "";
    if (rawPhotoUrl && !photoUrl) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Profile photo URL must be a valid http(s) URL or uploaded image." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const rawSocialUrl = typeof body.socialUrl === "string" ? body.socialUrl.trim() : "";
    const socialUrl = rawSocialUrl ? sanitizeHttpUrl(rawSocialUrl) : "";
    if (rawSocialUrl && !socialUrl) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Profile / social link must be a valid https:// URL." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const rawLinkedEmail =
      typeof body.linkedEmail === "string" ? normalizeEmail(body.linkedEmail) : "";
    if (rawLinkedEmail && !isValidEmailAddress(rawLinkedEmail)) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Linked account email is invalid." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const rawBadge = typeof body.teamBadge === "string" ? body.teamBadge.trim() : "member";
    const teamBadge: TeamBadge = VALID_BADGES.has(rawBadge as TeamBadge)
      ? (rawBadge as TeamBadge)
      : "member";
    const photoPublicId = resolveStoredPublicId(body.photoPublicId, photoUrl);
    const now = new Date().toISOString();
    const ref = db.collection("team_members").doc();

    const record: TeamMemberItem = {
      id: ref.id,
      name,
      title,
      teamBadge,
      department: clampString(body.department, 80) || "General Studio",
      bio: clampString(body.bio, 600),
      currentlyWorkingOn: clampString(body.currentlyWorkingOn, 160),
      photoUrl,
      ...(photoPublicId ? { photoPublicId } : {}),
      skills: parseSkillsList(body.skills),
      ...(socialUrl ? { socialUrl } : {}),
      ...(rawLinkedEmail ? { linkedEmail: rawLinkedEmail } : {}),
      isPinned: Boolean(body.isPinned),
      active: body.active !== false,
      order: parseStrictOrder(body.order, 10),
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(record);
    invalidateTeamCache();

    logServerEvent("INFO", "team_member_created", {
      requestId: reqId,
      actorUid: user.uid,
      memberId: ref.id,
      teamBadge,
      isPinned: record.isPinned,
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, member: record }, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to create team member.", {
      route: "/api/team:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
