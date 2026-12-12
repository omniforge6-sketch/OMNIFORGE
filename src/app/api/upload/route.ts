import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { isCloudinaryConfigured, uploadBufferToCloudinary } from "@/lib/cloudinary";

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      {
        error:
          "Cloudinary is not configured. Add NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to .env.local.",
      },
      { status: 503 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const folder = String(formData.get("folder") || "projects").replace(/[^a-zA-Z0-9_-]/g, "");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const lowerName = file.name.toLowerCase();
    const is3dModel =
      lowerName.endsWith(".glb") ||
      lowerName.endsWith(".gltf") ||
      lowerName.endsWith(".obj") ||
      lowerName.endsWith(".usdz") ||
      lowerName.endsWith(".fbx") ||
      file.type.startsWith("model/");

    const resourceType = is3dModel
      ? "raw"
      : file.type.startsWith("video/")
        ? "video"
        : file.type.startsWith("image/")
          ? "image"
          : "auto";

    const result = await uploadBufferToCloudinary(buffer, {
      folder: folder || "projects",
      resourceType,
    });

    return NextResponse.json({
      ok: true,
      url: result.url,
      publicId: result.publicId,
      resourceType: result.resourceType,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cloudinary upload failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
