import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { createCloudinarySignature, isCloudinaryConfigured } from "@/lib/cloudinary";

const ALLOWED_FOLDERS = new Set([
  "projects",
  "services",
  "products",
  "deliverables",
  "messages",
  "hero",
  "logos",
  "uploads",
  "misc",
]);

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Cloudinary is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const requestedFolder = String(body?.folder || "projects")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .trim();
    const folder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : "uploads";

    if (user.role === "client" && folder !== "messages") {
      return NextResponse.json(
        { error: "Clients may only upload attachments inside project messages." },
        { status: 403 }
      );
    }

    const signed = createCloudinarySignature(folder);
    return NextResponse.json(signed);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to sign Cloudinary upload.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
