import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { MFA_COOKIE_NAME } from "@/lib/admin-mfa";
import {
  getAdminAuth,
  getAdminDb,
  isFirebaseAdminConfigured,
  SESSION_COOKIE_NAME,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { getEmailPreferenceDocId, setMarketingOptOut } from "@/lib/marketing-optout";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import { checkRateLimit } from "@/lib/rate-limit";
import { CSRF_COOKIE_NAME } from "@/lib/security-csrf";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const EXPECTED_CONFIRMATION = "DELETE MY ACCOUNT";

/**
 * Allows signed-in users to inspect their email preference or delete their account & personal data.
 */
export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Service unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }
  const user = await verifyAuthFromRequest(req);
  if (!user) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Authentication required." }, { status: 401 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  let marketingOptOut = false;
  if (db) {
    const snap = await db
      .collection("email_preferences")
      .doc(getEmailPreferenceDocId(user.email))
      .get()
      .catch(() => null);
    marketingOptOut = Boolean(snap?.exists && snap.data()?.marketingOptOut === true);
  }

  return attachObservabilityHeaders(
    NextResponse.json({
      marketingOptOut,
    }),
    startedAt,
    reqId
  );
}

export async function PATCH(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const user = await verifyAuthFromRequest(req);
  if (!user) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Authentication required." }, { status: 401 }),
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
  const parsed = await parseJsonObject(req, 4096);
  if (parsed.errorResponse) return parsed.errorResponse;
  if (typeof parsed.data.marketingOptOut !== "boolean") {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "marketingOptOut boolean is required." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  try {
    await setMarketingOptOut(db, user.email, parsed.data.marketingOptOut);
    logServerEvent("INFO", "user_marketing_preference_changed", {
      requestId: reqId,
      uid: user.uid,
      marketingOptOut: parsed.data.marketingOptOut,
    });
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, marketingOptOut: parsed.data.marketingOptOut }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to save email preference.", {
      route: "/api/auth/account:PATCH",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

export async function DELETE(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Service unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const user = await verifyAuthFromRequest(req);
  if (!user) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Authentication required." }, { status: 401 }),
      startedAt,
      reqId
    );
  }

  const rl = await checkRateLimit({
    bucket: "account-self-delete",
    identifier: user.uid,
    limit: 3,
    windowMs: 60 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req, 4096);
  if (parsed.errorResponse) return parsed.errorResponse;
  const confirmText = String(parsed.data.confirmText || "").trim().toUpperCase();
  if (confirmText !== EXPECTED_CONFIRMATION) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: `Please type "${EXPECTED_CONFIRMATION}" to confirm account deletion.` },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  if (user.role === "admin") {
    return attachObservabilityHeaders(
      NextResponse.json(
        {
          error:
            "Active Admin accounts cannot self-delete directly. Ask another Admin to revoke Admin privileges first.",
        },
        { status: 403 }
      ),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  const adminAuth = getAdminAuth();
  if (!db || !adminAuth) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Account service unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const anonymizedTag = crypto
      .createHash("sha256")
      .update(user.uid)
      .digest("hex")
      .slice(0, 12);
    const anonymizedEmail = `deleted-${anonymizedTag}@redacted.local`;

    // 1. Delete user profile, role assignment, preference, and authored reviews
    const [feedbackByUid, feedbackByEmail] = await Promise.all([
      db.collection("feedback").where("clientUid", "==", user.uid).limit(100).get(),
      db.collection("feedback").where("clientEmail", "==", user.email).limit(100).get(),
    ]);
    const feedbackRefs = new Map<string, FirebaseFirestore.DocumentReference>();
    for (const d of [...feedbackByUid.docs, ...feedbackByEmail.docs]) {
      feedbackRefs.set(d.id, d.ref);
    }

    const batch = db.batch();
    batch.delete(db.collection("users").doc(user.uid));
    batch.delete(db.collection("role_assignments").doc(user.email));
    batch.delete(
      db.collection("email_preferences").doc(getEmailPreferenceDocId(user.email))
    );
    for (const ref of feedbackRefs.values()) {
      batch.delete(ref);
    }
    await batch.commit();

    // 2. Anonymize PII on retained leads and project messages
    const [leadsByUid, leadsByEmail, msgsBySender, msgsByClient] = await Promise.all([
      db.collection("leads").where("clientUid", "==", user.uid).limit(100).get(),
      db.collection("leads").where("clientEmail", "==", user.email).limit(100).get(),
      db.collection("project_messages").where("senderUid", "==", user.uid).limit(200).get(),
      db.collection("project_messages").where("clientEmail", "==", user.email).limit(200).get(),
    ]);

    const writeOps: Array<Promise<unknown>> = [];
    const seenLeads = new Set<string>();
    for (const d of [...leadsByUid.docs, ...leadsByEmail.docs]) {
      if (seenLeads.has(d.id)) continue;
      seenLeads.add(d.id);
      writeOps.push(
        d.ref.update({
          clientName: "Deleted User",
          clientEmail: anonymizedEmail,
          clientPhone: "",
          clientUid: "",
          updatedAt: new Date().toISOString(),
        })
      );
    }

    const seenMsgs = new Set<string>();
    for (const d of [...msgsBySender.docs, ...msgsByClient.docs]) {
      if (seenMsgs.has(d.id)) continue;
      seenMsgs.add(d.id);
      const data = d.data() as { senderUid?: string; clientEmail?: string };
      const patch: Record<string, unknown> = {};
      if (data.senderUid === user.uid) {
        patch.senderEmail = anonymizedEmail;
        patch.senderName = "Deleted User";
      }
      if (data.clientEmail === user.email) {
        patch.clientEmail = anonymizedEmail;
      }
      if (Object.keys(patch).length > 0) {
        writeOps.push(d.ref.update(patch));
      }
    }
    await Promise.allSettled(writeOps);

    // 3. Revoke tokens and delete Firebase Auth user
    await adminAuth.revokeRefreshTokens(user.uid).catch(() => {});
    await adminAuth.deleteUser(user.uid).catch(() => {});
    invalidateShowcaseCache();

    logServerEvent("INFO", "user_account_deleted", {
      requestId: reqId,
      uid: user.uid,
      role: user.role,
      anonymizedLeads: seenLeads.size,
      deletedFeedback: feedbackRefs.size,
    });

    const response = NextResponse.json({ ok: true });
    for (const cookieName of [SESSION_COOKIE_NAME, MFA_COOKIE_NAME, CSRF_COOKIE_NAME]) {
      response.cookies.set(cookieName, "", {
        httpOnly: cookieName !== CSRF_COOKIE_NAME,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }
    return attachObservabilityHeaders(response, startedAt, reqId);
  } catch (err) {
    return safeApiError(err, "Failed to delete user account.", {
      route: "/api/auth/account:DELETE",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
