import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  computeAdminApprovalPatch,
  notifyAdminsOfMemberSubmission,
  resolveAdminNotificationsForItem,
} from "@/lib/admin-notifications";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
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
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("products").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const existing = snap.data() as ProductItem;
    const isMember = user.role === "member";
    if (isMember) {
      const ownerMatch =
        (existing.createdBy || "").toLowerCase() === user.email ||
        (existing.submittedByEmail || "").toLowerCase() === user.email;
      if (!ownerMatch) {
        return NextResponse.json(
          { error: "Members may only edit their own pending product submissions." },
          { status: 403 }
        );
      }
      if (existing.published || existing.approvalStatus === "approved") {
        return NextResponse.json(
          { error: "Approved live products can only be edited by an Admin." },
          { status: 403 }
        );
      }
    }

    const updates: Partial<ProductItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.name === "string") {
      const cleanName = body.name.trim();
      if (!cleanName) {
        return NextResponse.json(
          { error: "Product name cannot be empty." },
          { status: 400 }
        );
      }
      updates.name = cleanName;
    }
    if (typeof body.category === "string") updates.category = body.category.trim();
    if (typeof body.sku === "string") updates.sku = body.sku.trim();
    if (typeof body.price === "string") updates.price = body.price.trim();
    if (
      body.availability === "in_stock" ||
      body.availability === "made_to_order" ||
      body.availability === "enterprise_quote"
    ) {
      updates.availability = body.availability as ProductAvailability;
    }
    if (typeof body.tagline === "string") {
      const cleanTagline = body.tagline.trim();
      if (!cleanTagline) {
        return NextResponse.json(
          { error: "Product tagline cannot be empty." },
          { status: 400 }
        );
      }
      updates.tagline = cleanTagline;
    }
    if (typeof body.description === "string")
      updates.description = body.description.trim();
    if (Array.isArray(body.images)) {
      updates.images = body.images
        .map((u: unknown) => sanitizeHttpUrl(String(u)))
        .filter(Boolean);
    }
    if (Array.isArray(body.specs)) {
      updates.specs = body.specs
        .map((s: unknown) => String(s).trim())
        .filter(Boolean);
    }
    if (typeof body.model3dUrl === "string") {
      const rawUrl = body.model3dUrl.trim();
      const cleanUrl = rawUrl ? sanitizeHttpUrl(rawUrl) : "";
      if (rawUrl && !cleanUrl) {
        return NextResponse.json(
          { error: "3D Model URL must be a valid http(s) URL." },
          { status: 400 }
        );
      }
      updates.model3dUrl = cleanUrl;
      updates.model3dFormat = inferModelFormat(
        cleanUrl,
        typeof body.model3dFormat === "string" ? body.model3dFormat : undefined
      );
    } else if (typeof body.model3dFormat === "string") {
      updates.model3dFormat = inferModelFormat(
        String(snap.data()?.model3dUrl || ""),
        body.model3dFormat
      );
    }
    if (typeof body.featured === "boolean" && !isMember) updates.featured = body.featured;
    if (body.order !== undefined) {
      updates.order = parseStrictOrder(body.order, Number(snap.data()?.order ?? 10));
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

    await ref.update(updates);
    const updatedSnap = await ref.get();
    const updatedProduct = {
      id: updatedSnap.id,
      ...(updatedSnap.data() as Omit<ProductItem, "id">),
    };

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
      return NextResponse.json({
        ok: true,
        product: updatedProduct,
        pendingApproval: true,
        adminAlert,
      });
    }

    if (resolveStatus) {
      await resolveAdminNotificationsForItem(
        db,
        "product",
        updatedProduct.id,
        resolveStatus,
        user.email
      );
    }

    invalidateShowcaseCache();
    return NextResponse.json({
      ok: true,
      product: updatedProduct,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update product.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("products").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    await ref.delete();
    invalidateShowcaseCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete product.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
