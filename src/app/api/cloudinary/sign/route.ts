import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { createCloudinarySignature, isCloudinaryConfigured } from "@/lib/cloudinary";

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Cloudinary is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const folder = String(body?.folder || "projects").replace(/[^a-zA-Z0-9_-]/g, "");
    const signed = createCloudinarySignature(folder || "projects");
    return NextResponse.json(signed);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to sign Cloudinary upload.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
