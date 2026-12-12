import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  normalizeEmail,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/firestore-data";
import { getRequestBaseUrl, sendLeadNotificationEmail } from "@/lib/mailer";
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
    const snapshot = await db.collection("leads").get();
    const allLeads = snapshot.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() as Omit<LeadItem, "id">) }))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    if (user.role === "admin") {
      return NextResponse.json({ leads: allLeads });
    }

    if (user.role === "member") {
      const assigned = allLeads.filter((lead) =>
        (lead.assignedMemberEmails || []).map(normalizeEmail).includes(user.email)
      );
      return NextResponse.json({ leads: assigned });
    }

    const clientLeads = allLeads.filter(
      (lead) =>
        normalizeEmail(lead.clientEmail || "") === user.email ||
        (lead.clientUid && lead.clientUid === user.uid)
    );
    return NextResponse.json({ leads: clientLeads });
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

  try {
    const currentUser = await verifyAuthFromRequest(req);
    const body = await req.json();

    const clientName = String(body?.clientName || "").trim();
    const clientEmail = normalizeEmail(String(body?.clientEmail || ""));
    const clientPhone = String(body?.clientPhone || "").trim();
    const company = String(body?.company || "").trim();
    const budget = String(body?.budget || "").trim();
    const timeline = String(body?.timeline || "").trim();
    const requirements = String(body?.requirements || "").trim();
    const serviceIds = Array.isArray(body?.serviceIds)
      ? body.serviceIds.map((id: unknown) => String(id).trim()).filter(Boolean)
      : [];
    const providedTitles = Array.isArray(body?.serviceTitles)
      ? body.serviceTitles.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [];

    if (!clientName || !clientEmail || !clientEmail.includes("@") || !requirements) {
      return NextResponse.json(
        {
          error:
            "Please provide your name, a valid email address, and project requirements.",
        },
        { status: 400 }
      );
    }

    // Resolve service titles dynamically from Firestore if IDs were passed
    let serviceTitles = providedTitles;
    if (serviceIds.length > 0 && serviceTitles.length === 0) {
      const servicesSnap = await db.collection("services").get();
      const map = new Map<string, string>();
      servicesSnap.docs.forEach((doc) => {
        const data = doc.data();
        map.set(doc.id, String(data.title || doc.id));
      });
      serviceTitles = serviceIds.map((id: string) => map.get(id) || id);
    }

    const now = new Date().toISOString();
    const leadRef = db.collection("leads").doc();

    const newLead: LeadItem = {
      id: leadRef.id,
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
      assignedMemberEmails: [],
      internalNotes: "",
      emailNotificationSent: false,
      clientUid: currentUser?.uid || "",
      createdAt: now,
      updatedAt: now,
    };

    await leadRef.set(newLead);

    // Gather all active Admin emails + site notificationEmails for Gmail SMTP notification
    const [adminsSnap, settings] = await Promise.all([
      db
        .collection("role_assignments")
        .where("role", "==", "admin")
        .where("active", "==", true)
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

    await leadRef.update({
      emailNotificationSent: mailResult.sent,
      emailNotificationError: mailResult.error || "",
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        ok: true,
        lead: {
          ...newLead,
          emailNotificationSent: mailResult.sent,
          emailNotificationError: mailResult.error,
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
