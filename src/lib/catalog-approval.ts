import type { CatalogApprovalStatus } from "@/types/domain";

/**
 * Pure approval & visibility rules shared across public showcases, client/member portals,
 * and server API handlers (zero server SDK imports).
 */
export function isApprovedPublishedItem(raw: {
  published?: boolean;
  approvalStatus?: string;
}): boolean {
  return (
    raw.published === true &&
    raw.approvalStatus !== "pending" &&
    raw.approvalStatus !== "rejected"
  );
}

export function getCatalogApprovalState(raw: {
  published?: boolean;
  approvalStatus?: CatalogApprovalStatus;
}): CatalogApprovalStatus {
  if (raw.approvalStatus === "pending") return "pending";
  if (raw.approvalStatus === "rejected") return "rejected";
  if (raw.published) return "approved";
  return "pending";
}

export function canMemberAccessCatalogItem(
  raw: {
    published?: boolean;
    approvalStatus?: string;
    createdBy?: string;
    submittedByEmail?: string;
    assignedMemberEmails?: string[];
  },
  memberEmail: string
): boolean {
  const email = memberEmail.trim().toLowerCase();
  if (isApprovedPublishedItem(raw)) return true;
  if ((raw.createdBy || "").trim().toLowerCase() === email) return true;
  if ((raw.submittedByEmail || "").trim().toLowerCase() === email) return true;
  if (
    Array.isArray(raw.assignedMemberEmails) &&
    raw.assignedMemberEmails.some((e) => e.trim().toLowerCase() === email)
  ) {
    return true;
  }
  return false;
}

export function computeAdminApprovalPatch(params: {
  approvalAction?: unknown;
  requestedPublished?: unknown;
  existingPublished?: boolean;
  existingApprovalStatus?: CatalogApprovalStatus;
  reviewNote?: unknown;
  adminEmail: string;
}): {
  published?: boolean;
  approvalStatus?: CatalogApprovalStatus;
  reviewNote?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  shouldResolveNotification?: "resolved" | "rejected";
} {
  const now = new Date().toISOString();
  const action =
    typeof params.approvalAction === "string"
      ? params.approvalAction.trim()
      : "";
  const cleanNote =
    typeof params.reviewNote === "string"
      ? params.reviewNote.trim().slice(0, 1000)
      : undefined;

  if (action === "approve") {
    return {
      published: true,
      approvalStatus: "approved",
      ...(cleanNote !== undefined ? { reviewNote: cleanNote } : {}),
      reviewedByEmail: params.adminEmail,
      reviewedAt: now,
      shouldResolveNotification: "resolved",
    };
  }

  if (action === "reject") {
    return {
      published: false,
      approvalStatus: "rejected",
      reviewNote: cleanNote || "Admin requested revisions before publishing.",
      reviewedByEmail: params.adminEmail,
      reviewedAt: now,
      shouldResolveNotification: "rejected",
    };
  }

  const nextPublished =
    typeof params.requestedPublished === "boolean"
      ? params.requestedPublished
      : undefined;

  if (nextPublished === true) {
    return {
      published: true,
      approvalStatus: "approved",
      ...(cleanNote !== undefined ? { reviewNote: cleanNote } : {}),
      reviewedByEmail: params.adminEmail,
      reviewedAt: now,
      ...(params.existingApprovalStatus === "pending" ||
      params.existingApprovalStatus === "rejected"
        ? { shouldResolveNotification: "resolved" as const }
        : {}),
    };
  }

  if (nextPublished === false) {
    return {
      published: false,
      ...(cleanNote !== undefined ? { reviewNote: cleanNote } : {}),
    };
  }

  return {
    ...(cleanNote !== undefined ? { reviewNote: cleanNote } : {}),
  };
}
