import type { NextRequest } from "next/server";
import type { Firestore } from "firebase-admin/firestore";
import { getSiteSettings } from "@/lib/firestore-data";
import {
  getRequestBaseUrl,
  sendMemberSubmissionNotificationEmail,
} from "@/lib/mailer";
export {
  canMemberAccessCatalogItem,
  computeAdminApprovalPatch,
  getCatalogApprovalState,
  isApprovedPublishedItem,
} from "@/lib/catalog-approval";
import type {
  AdminNotificationItem,
  AdminNotificationTarget,
  RoleAssignment,
} from "@/types/domain";

export async function notifyAdminsOfMemberSubmission(
  db: Firestore,
  req: NextRequest,
  params: {
    itemType: Exclude<AdminNotificationTarget, "order">;
    itemId: string;
    itemTitle: string;
    category: string;
    summary: string;
    submittedByEmail: string;
    submittedByName: string;
  }
): Promise<{
  notificationId: string;
  emailSent: boolean;
  emailError?: string;
}> {
  const now = new Date().toISOString();
  const notifId = `${params.itemType}_${params.itemId}`;
  const notifRef = db.collection("admin_notifications").doc(notifId);

  const notificationDoc: AdminNotificationItem = {
    id: notifId,
    type: "member_submission",
    itemType: params.itemType,
    itemId: params.itemId,
    itemTitle: params.itemTitle.trim().slice(0, 180),
    category: params.category.trim().slice(0, 100),
    summary: params.summary.trim().slice(0, 400),
    submittedByEmail: params.submittedByEmail,
    submittedByName: params.submittedByName,
    status: "unread",
    emailNotificationSent: false,
    createdAt: now,
    updatedAt: now,
  };

  await notifRef.set(notificationDoc);

  let emailSent = false;
  let emailError: string | undefined;

  try {
    const [adminsSnap, settings] = await Promise.all([
      db
        .collection("role_assignments")
        .where("role", "==", "admin")
        .where("active", "==", true)
        .select("email")
        .get(),
      getSiteSettings(),
    ]);

    const adminEmails = adminsSnap.docs.map(
      (d) => (d.data() as RoleAssignment).email
    );
    const recipients = [...adminEmails, ...(settings.notificationEmails || [])];

    const mailResult = await sendMemberSubmissionNotificationEmail({
      itemType: params.itemType,
      itemTitle: params.itemTitle,
      category: params.category,
      summary: params.summary,
      submittedByName: params.submittedByName,
      submittedByEmail: params.submittedByEmail,
      recipientEmails: recipients,
      brandName: settings.brandName || "OMNIFORGE",
      appBaseUrl: getRequestBaseUrl(req),
    });

    emailSent = mailResult.sent;
    emailError = mailResult.error;

    await notifRef.update({
      emailNotificationSent: mailResult.sent,
      emailNotificationError: mailResult.error || "",
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    emailError =
      err instanceof Error ? err.message : "Failed to dispatch admin email alert.";
  }

  return { notificationId: notifId, emailSent, emailError };
}

export async function resolveAdminNotificationsForItem(
  db: Firestore,
  itemType: AdminNotificationTarget,
  itemId: string,
  resolution: "resolved" | "rejected",
  adminEmail: string
): Promise<void> {
  const now = new Date().toISOString();
  const notifRef = db
    .collection("admin_notifications")
    .doc(`${itemType}_${itemId}`);
  const snap = await notifRef.get();
  if (snap.exists) {
    await notifRef.update({
      status: resolution,
      resolvedByEmail: adminEmail,
      resolvedAt: now,
      updatedAt: now,
    });
  }
}
