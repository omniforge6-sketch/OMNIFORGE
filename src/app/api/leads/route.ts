import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  isFirebaseAdminConfigured,
  normalizeEmail,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { resolveFeatureFlags } from "@/lib/feature-flags";
import { getSiteSettings } from "@/lib/firestore-data";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
  releaseIdempotencyKey,
} from "@/lib/idempotency";
import { verifyPublicFormBotProtection } from "@/lib/bot-protection";
import { getRequestBaseUrl, sendLeadNotificationEmail } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  canonicalizeEmailForRateLimit,
  isValidEmailAddress,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { LeadItem, RoleAssignment } from "@/types/domain";

function sanitizeLeadForViewer(
  data: LeadItem,
  role: "admin" | "member" | "client"
): LeadItem {
  if (role === "client") {
    return {
      ...data,
      internalNotes: "",
      assignedAdminEmails: [],
      assignedMemberEmails: [],
      emailNotificationError: undefined,
    };
  }
  if (role === "member") {
    return {
      ...data,
      emailNotificationError: undefined,
    };
  }
  return data;
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin", "member", "client"]);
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

  try {
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      40,
      100
    );
    const rawCursor = String(req.nextUrl.searchParams.get("cursor") || "").trim();
    const cursor = isValidFirestoreId(rawCursor) ? rawCursor : "";

    let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    if (user.role === "admin") {
      let query = db
        .collection("leads")
        .orderBy("createdAt", "desc")
        .limit(maxDocs);
      if (cursor) {
        const cursorSnap = await db.collection("leads").doc(cursor).get();
        if (cursorSnap.exists) {
          query = db
            .collection("leads")
            .orderBy("createdAt", "desc")
            .startAfter(cursorSnap)
            .limit(maxDocs);
        }
      }
      const snap = await query.get();
      docs = snap.docs;
    } else if (user.role === "member") {
      const memberBase = db
        .collection("leads")
        .where("assignedMemberEmails", "array-contains", user.email);
      const snap = await getQueryWithIndexFallback(
        memberBase.orderBy("createdAt", "desc").limit(maxDocs),
        memberBase.limit(Math.max(maxDocs, 150))
      );
      docs = snap.docs;
    } else {
      const clientEmailBase = db
        .collection("leads")
        .where("clientEmail", "==", user.email);
      const clientUidBase = db
        .collection("leads")
        .where("clientUid", "==", user.uid);
      const [emailSnap, uidSnap] = await Promise.all([
        getQueryWithIndexFallback(
          clientEmailBase.orderBy("createdAt", "desc").limit(maxDocs),
          clientEmailBase.limit(Math.max(maxDocs, 150))
        ),
        getQueryWithIndexFallback(
          clientUidBase.orderBy("createdAt", "desc").limit(maxDocs),
          clientUidBase.limit(Math.max(maxDocs, 150))
        ),
      ]);
      const merged = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
      for (const d of [...emailSnap.docs, ...uidSnap.docs]) {
        merged.set(d.id, d);
      }
      docs = Array.from(merged.values());
    }

    const leads = docs
      .map((doc) =>
        sanitizeLeadForViewer(
          { id: doc.id, ...(doc.data() as Omit<LeadItem, "id">) },
          user.role
        )
      )
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, maxDocs);

    const nextCursor =
      leads.length === maxDocs ? leads[leads.length - 1]?.id || null : null;

    return attachObservabilityHeaders(
      NextResponse.json({ leads, nextCursor }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load leads.", {
      route: "/api/leads:GET",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Service is temporarily unavailable." },
        { status: 503 }
      ),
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

  const ipLimit = await checkRateLimit({
    bucket: "leads-submit-ip",
    identifier: getClientIp(req),
    limit: 8,
    windowMs: 15 * 60_000,
  });
  if (!ipLimit.allowed) {
    return attachObservabilityHeaders(ipLimit.response, startedAt, reqId);
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const botCheck = await verifyPublicFormBotProtection(req, body, {
    formName: "hire_us_lead",
    requestId: reqId,
  });
  if (!botCheck.allowed) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: botCheck.reason || "Anti-spam verification failed." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  const clientEmailCandidate = normalizeEmail(String(body.clientEmail || ""));
  const idemKey = readIdempotencyKey(req);
  let idemDocId: string | null = null;

  try {
    const currentUser = await verifyAuthFromRequest(req);
    const settingsSnapshot = await getSiteSettings();
    const featureFlags = resolveFeatureFlags(settingsSnapshot.featureFlags);
    if (!featureFlags.enableHireUsRequests && currentUser?.role !== "admin") {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "New project inquiries are temporarily paused for maintenance." },
          { status: 503 }
        ),
        startedAt,
        reqId
      );
    }

    const clientName = String(body.clientName || "").trim().slice(0, 120);
    const clientEmail = clientEmailCandidate;
    const clientPhone = String(body.clientPhone || "").trim().slice(0, 40);
    const company = String(body.company || "").trim().slice(0, 120);
    const budget = String(body.budget || "").trim().slice(0, 80);
    const timeline = String(body.timeline || "").trim().slice(0, 80);
    const requirements = String(body.requirements || "").trim().slice(0, 5000);
    const requestType =
      body.requestType === "existing_project" ? "existing_project" : "custom";
    const rawRefProjectId = String(body.referenceProjectId || "").trim();
    const referenceProjectId = isValidFirestoreId(rawRefProjectId)
      ? rawRefProjectId
      : "";
    let referenceProjectTitle = String(body.referenceProjectTitle || "")
      .trim()
      .slice(0, 160);
    const serviceIds = Array.isArray(body.serviceIds)
      ? Array.from(
          new Set(
            body.serviceIds
              .map((id: unknown) => String(id).trim())
              .filter((id: string) => isValidFirestoreId(id))
          )
        ).slice(0, 20)
      : [];
    const providedTitles = Array.isArray(body.serviceTitles)
      ? body.serviceTitles
          .map((t: unknown) => String(t).trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 20)
      : [];

    if (!clientName || !isValidEmailAddress(clientEmail) || !requirements) {
      return attachObservabilityHeaders(
        NextResponse.json(
          {
            error:
              "Please provide your name, a valid email address, and project requirements.",
          },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const emailLimit = await checkRateLimit({
      bucket: "leads-submit-email",
      identifier: canonicalizeEmailForRateLimit(clientEmail),
      limit: 5,
      windowMs: 15 * 60_000,
    });
    if (!emailLimit.allowed) {
      return attachObservabilityHeaders(emailLimit.response, startedAt, reqId);
    }

    const claim = await claimIdempotencyKey({
      scope: `leads:create:${canonicalizeEmailForRateLimit(clientEmail)}`,
      key: idemKey,
    });
    if (!claim.proceed) {
      return attachObservabilityHeaders(claim.replayResponse, startedAt, reqId);
    }
    idemDocId = claim.docId;

    if (referenceProjectId) {
      const refSnap = await db
        .collection("projects")
        .doc(referenceProjectId)
        .get();
      if (!refSnap.exists) {
        await releaseIdempotencyKey(idemDocId);
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Referenced project was not found." },
            { status: 404 }
          ),
          startedAt,
          reqId
        );
      }
      const refData = refSnap.data();
      if (refData?.published === false && currentUser?.role !== "admin") {
        await releaseIdempotencyKey(idemDocId);
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Referenced project is unavailable." },
            { status: 403 }
          ),
          startedAt,
          reqId
        );
      }
      referenceProjectTitle = String(refData?.title || referenceProjectTitle).slice(
        0,
        160
      );
    }

    // Fetch only requested service docs directly rather than scanning the full collection
    let serviceTitles = providedTitles;
    if (serviceIds.length > 0) {
      const refs = serviceIds.map((id: string) => db.collection("services").doc(id));
      const serviceDocs = await db.getAll(...refs);
      const map = new Map<string, string>();
      serviceDocs.forEach((doc) => {
        if (doc.exists) {
          const data = doc.data();
          map.set(doc.id, String(data?.title || doc.id));
        }
      });
      const dbTitles = serviceIds.map((id: string) => map.get(id) || id);
      const extraCustom = providedTitles.filter((t) => !dbTitles.includes(t));
      serviceTitles = [...dbTitles, ...extraCustom].slice(0, 20);
    }

    const now = new Date().toISOString();
    const leadRef = db.collection("leads").doc();
    const ownerUid =
      currentUser && currentUser.email === clientEmail ? currentUser.uid : "";

    const newLead: LeadItem = {
      id: leadRef.id,
      requestType,
      ...(referenceProjectId ? { referenceProjectId } : {}),
      ...(referenceProjectTitle ? { referenceProjectTitle } : {}),
      clientName,
      clientEmail,
      clientPhone,
      company,
      serviceIds,
      serviceTitles,
      budget,
      timeline,
      requirements,
      status: "new",
      workMode: "unassigned",
      assignedAdminEmails: [],
      assignedMemberEmails: [],
      internalNotes: "",
      emailNotificationSent: false,
      clientUid: ownerUid,
      createdAt: now,
      updatedAt: now,
    };

    await leadRef.set(newLead);

    const [adminsSnap, settings] = await Promise.all([
      db
        .collection("role_assignments")
        .where("role", "==", "admin")
        .where("active", "==", true)
        .select("email")
        .limit(50)
        .get(),
      getSiteSettings(),
    ]);

    const adminEmails = adminsSnap.docs.map((doc) => {
      const data = doc.data() as RoleAssignment;
      return data.email;
    });

    const recipients = [...adminEmails, ...(settings.notificationEmails || [])];
    const mailResult = await sendLeadNotificationEmail(
      newLead,
      recipients,
      settings.brandName || "OMNIFORGE",
      getRequestBaseUrl(req)
    );

    if (!mailResult.sent && mailResult.error) {
      logServerEvent("WARN", "lead_notification_mail_failed", {
        route: "/api/leads:POST",
        requestId: reqId,
        leadId: newLead.id,
        error: mailResult.error,
      });
    }

    const finalUpdatedAt = new Date().toISOString();
    await leadRef.update({
      emailNotificationSent: mailResult.sent,
      emailNotificationError: mailResult.error || "",
      updatedAt: finalUpdatedAt,
    });

    const responseBody = {
      ok: true,
      lead: {
        ...newLead,
        emailNotificationSent: mailResult.sent,
        updatedAt: finalUpdatedAt,
      },
      emailNotificationSent: mailResult.sent,
      emailNotificationWarning: mailResult.sent
        ? undefined
        : "Your request was saved, though automatic team email notification could not be dispatched.",
    };
    await completeIdempotencyKey(idemDocId, 201, responseBody);

    return attachObservabilityHeaders(
      NextResponse.json(responseBody, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idemDocId);
    return safeApiError(err, "Failed to submit inquiry.", {
      route: "/api/leads:POST",
      req,
      requestId: reqId,
    });
  }
}
