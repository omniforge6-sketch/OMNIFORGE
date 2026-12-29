import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  computeAdminApprovalPatch,
  notifyAdminsOfMemberSubmission,
  resolveAdminNotificationsForItem,
} from "@/lib/admin-notifications";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  buildPublicIdListForUrls,
  resolveStoredPublicId,
} from "@/lib/cloudinary-assets";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidFirestoreId,
  parseJsonObject,
  parseStrictOrder,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type { ProductAvailability, ProductItem } from "@/types/domain";

function inferModelFormat(
  url: string,
  explicit?: string
): ProductItem["model3dFormat"] {
  if (!url.trim()) return "";
  if (
    explicit === "glb" ||
    explicit === "gltf" ||
    explicit === "obj" ||
    explicit === "image3d"
  ) {
    return explicit;
  }
  const cleanPath = url.split("?")[0]?.split("#")[0]?.toLowerCase() || "";
  if (cleanPath.endsWith(".glb")) return "glb";
  if (cleanPath.endsWith(".gltf")) return "gltf";
  if (cleanPath.endsWith(".obj")) return "obj";
  return "image3d";
}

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
      NextResponse.json({ error: "Invalid product ID." }, { status: 400 }),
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
    const ref = db.collection("products").doc(id);
    const isMember = user.role === "member";

    if (typeof body.name === "string" && !body.name.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Product name cannot be empty." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }
    if (typeof body.tagline === "string" && !body.tagline.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Product tagline cannot be empty." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    let cleanModelUrl: string | undefined;
    if (typeof body.model3dUrl === "string") {
      const rawUrl = body.model3dUrl.trim();
      cleanModelUrl = rawUrl ? sanitizeHttpUrl(rawUrl) : "";
      if (rawUrl && !cleanModelUrl) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "3D Model URL must be a valid http(s) URL." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
    }

    const txResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return { kind: "error" as const, status: 404, error: "Product not found." };
      }

      const existing = snap.data() as ProductItem;
      if (isMember) {
        const ownerMatch =
          (existing.createdBy || "").toLowerCase() === user.email ||
          (existing.submittedByEmail || "").toLowerCase() === user.email;
        if (!ownerMatch) {
          return {
            kind: "error" as const,
            status: 403,
            error: "Members may only edit their own pending product submissions.",
          };
        }
        if (existing.published || existing.approvalStatus === "approved") {
          return {
            kind: "error" as const,
            status: 403,
            error: "Approved live products can only be edited by an Admin.",
          };
        }
      }

      const updates: Partial<ProductItem> = {
        updatedAt: new Date().toISOString(),
      };

      if (typeof body.name === "string") updates.name = clampString(body.name, 160);
      if (typeof body.category === "string")
        updates.category = clampString(body.category, 80);
      if (typeof body.sku === "string") updates.sku = clampString(body.sku, 80);
      if (typeof body.price === "string") updates.price = clampString(body.price, 80);
      if (
        body.availability === "in_stock" ||
        body.availability === "made_to_order" ||
        body.availability === "enterprise_quote"
      ) {
        updates.availability = body.availability as ProductAvailability;
      }
      if (typeof body.tagline === "string")
        updates.tagline = clampString(body.tagline, 260);
      if (typeof body.description === "string")
        updates.description = clampString(body.description, 4000);
      if (Array.isArray(body.images)) {
        const cleanImages = body.images
          .slice(0, 15)
          .map((u: unknown) => sanitizeHttpUrl(String(u)))
          .filter(Boolean);
        updates.images = cleanImages;
        const explicitImgPids = Array.isArray(body.imagePublicIds)
          ? body.imagePublicIds
              .slice(0, 15)
              .map((p: unknown) => clampString(p, 240))
              .filter(Boolean)
          : [];
        updates.imagePublicIds = Array.from(
          new Set([...explicitImgPids, ...buildPublicIdListForUrls(cleanImages)])
        ).slice(0, 15);
      }
      if (Array.isArray(body.specs)) {
        updates.specs = body.specs
          .slice(0, 25)
          .map((s: unknown) => clampString(s, 180))
          .filter(Boolean);
      }
      if (cleanModelUrl !== undefined) {
        updates.model3dUrl = cleanModelUrl;
        updates.model3dPublicId =
          resolveStoredPublicId(body.model3dPublicId, cleanModelUrl) || "";
        updates.model3dFormat = inferModelFormat(
          cleanModelUrl,
          typeof body.model3dFormat === "string" ? body.model3dFormat : undefined
        );
      } else if (typeof body.model3dFormat === "string") {
        updates.model3dFormat = inferModelFormat(
          String(existing.model3dUrl || ""),
          body.model3dFormat
        );
      }
      if (typeof body.featured === "boolean" && !isMember) {
        updates.featured = body.featured;
      }
      if (body.order !== undefined) {
        updates.order = parseStrictOrder(body.order, Number(existing.order ?? 10));
      }

      let resolveStatus: "resolved" | "rejected" | undefined;
      if (isMember) {
        updates.featured = false;
        updates.published = false;
        updates.approvalStatus = "pending";
        updates.reviewNote = "";
        updates.submittedByEmail = user.email;
        updates.submittedByName = user.displayName;
        updates.submittedByRole = "member";
      } else {
        const approvalPatch = computeAdminApprovalPatch({
          approvalAction: body.approvalAction,
          requestedPublished: body.published,
          existingPublished: existing.published,
          existingApprovalStatus: existing.approvalStatus,
          reviewNote: body.reviewNote,
          adminEmail: user.email,
        });
        resolveStatus = approvalPatch.shouldResolveNotification;
        const { shouldResolveNotification: _omit, ...fields } = approvalPatch;
        void _omit;
        Object.assign(updates, fields);
      }

      tx.update(ref, updates);
      return {
        kind: "ok" as const,
        resolveStatus,
        product: { ...existing, ...updates, id: snap.id } as ProductItem,
      };
    });

    if (txResult.kind === "error") {
      return attachObservabilityHeaders(
        NextResponse.json({ error: txResult.error }, { status: txResult.status }),
        startedAt,
        reqId
      );
    }

    const updatedProduct = txResult.product;

    if (isMember) {
      const adminAlert = await notifyAdminsOfMemberSubmission(db, req, {
        itemType: "product",
        itemId: updatedProduct.id,
        itemTitle: updatedProduct.name,
        category: updatedProduct.category,
        summary: updatedProduct.tagline,
        submittedByEmail: user.email,
        submittedByName: user.displayName,
      });
      return attachObservabilityHeaders(
        NextResponse.json({
          ok: true,
          product: updatedProduct,
          pendingApproval: true,
          adminAlert,
        }),
        startedAt,
        reqId
      );
    }

    if (txResult.resolveStatus) {
      await resolveAdminNotificationsForItem(
        db,
        "product",
        updatedProduct.id,
        txResult.resolveStatus,
        user.email
      );
    }

    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        product: updatedProduct,
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update product.", {
      route: "/api/products/[id]:PATCH",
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
      NextResponse.json({ error: "Invalid product ID." }, { status: 400 }),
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
    const ref = db.collection("products").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Product not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }
    await ref.delete();
    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete product.", {
      route: "/api/products/[id]:DELETE",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
