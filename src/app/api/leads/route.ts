import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  isFirebaseAdminConfigured,
  normalizeEmail,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/firestore-data";
import { getRequestBaseUrl, sendLeadNotificationEmail } from "@/lib/mailer";
import {
  isValidEmailAddress,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { LeadItem, RoleAssignment } from "@/types/domain";

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      40,
      100
    );

    let snap;
    if (user.role === "admin") {
      snap = await db
        .collection("leads")
        .orderBy("createdAt", "desc")
        .limit(maxDocs)
        .get();
    } else if (user.role === "member") {
      const memberBase = db
        .collection("leads")
        .where("assignedMemberEmails", "array-contains", user.email);
      snap = await getQueryWithIndexFallback(
        memberBase.orderBy("createdAt", "desc").limit(maxDocs),
        memberBase.limit(Math.max(maxDocs, 150))
      );
    } else {
      const clientBase = db
        .collection("leads")
        .where("clientEmail", "==", user.email);
      snap = await getQueryWithIndexFallback(
        clientBase.orderBy("createdAt", "desc").limit(maxDocs),
        clientBase.limit(Math.max(maxDocs, 150))
      );
    }

    const leads = snap.docs
      .map((doc) => {
        const data = { id: doc.id, ...(doc.data() as Omit<LeadItem, "id">) };
        if (user.role === "client") {
          // Redact staff-only notes & internal metadata from client API responses
          return {
            ...data,
            internalNotes: "",
            assignedAdminEmails: [],
            assignedMemberEmails: [],
            emailNotificationError: undefined,
          };
        }
        return data;
      })
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, maxDocs);

    return NextResponse.json({ leads });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load leads.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured. Complete setup first." },
      { status: 503 }
    );
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const currentUser = await verifyAuthFromRequest(req);

    const clientName = String(body.clientName || "").trim().slice(0, 120);
    const clientEmail = normalizeEmail(String(body.clientEmail || ""));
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
    const referenceProjectTitle = String(body.referenceProjectTitle || "")
      .trim()
      .slice(0, 160);
    const serviceIds = Array.isArray(body.serviceIds)
      ? body.serviceIds
          .map((id: unknown) => String(id).trim())
          .filter((id: string) => isValidFirestoreId(id))
          .slice(0, 20)
      : [];
    const providedTitles = Array.isArray(body.serviceTitles)
      ? body.serviceTitles
          .map((t: unknown) => String(t).trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 20)
      : [];

    if (!clientName || !isValidEmailAddress(clientEmail) || !requirements) {
      return NextResponse.json(
        {
          error:
            "Please provide your name, a valid email address, and project requirements.",
        },
        { status: 400 }
      );
    }

    // Fetch only requested service docs directly rather than scanning the full collection
    let serviceTitles = providedTitles;
    if (serviceIds.length > 0 && serviceTitles.length === 0) {
      const refs = serviceIds.map((id: string) => db.collection("services").doc(id));
      const serviceDocs = await db.getAll(...refs);
      const map = new Map<string, string>();
      serviceDocs.forEach((doc) => {
        if (doc.exists) {
          const data = doc.data();
          map.set(doc.id, String(data?.title || doc.id));
        }
      });
      serviceTitles = serviceIds.map((id: string) => map.get(id) || id);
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

    const finalUpdatedAt = new Date().toISOString();
    await leadRef.update({
      emailNotificationSent: mailResult.sent,
      emailNotificationError: mailResult.error || "",
      updatedAt: finalUpdatedAt,
    });

    return NextResponse.json(
      {
        ok: true,
        lead: {
          ...newLead,
          emailNotificationSent: mailResult.sent,
          emailNotificationError: mailResult.error,
          updatedAt: finalUpdatedAt,
        },
        emailNotificationSent: mailResult.sent,
        emailNotificationWarning: mailResult.sent ? undefined : mailResult.error,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit inquiry.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
