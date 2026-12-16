import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { isCloudinaryConfigured, uploadBufferToCloudinary } from "@/lib/cloudinary";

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

const BLOCKED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".svg",
  ".js",
  ".mjs",
  ".cjs",
  ".exe",
  ".bat",
  ".cmd",
  ".sh",
  ".php",
]);

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      {
        error:
          "Cloudinary is not configured. Add NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to .env.local.",
      },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data request body." },
      { status: 400 }
    );
  }

  try {
    const file = formData.get("file");
    const requestedFolder = String(formData.get("folder") || "projects")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .trim();
    const folder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : "uploads";

    if (user.role === "client" && folder !== "messages") {
      return NextResponse.json(
        { error: "Clients may only upload attachments inside project messages." },
        { status: 403 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const maxBytes = user.role === "client" ? 25 * 1024 * 1024 : 60 * 1024 * 1024;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds maximum size limit (${Math.round(maxBytes / (1024 * 1024))} MB).` },
        { status: 413 }
      );
    }

    const lowerName = file.name.toLowerCase();
    const dotIdx = lowerName.lastIndexOf(".");
    const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : "";
    if (BLOCKED_EXTENSIONS.has(ext) || file.type === "text/html" || file.type === "image/svg+xml") {
      return NextResponse.json(
        { error: "Executable or scriptable file types (.html, .svg, scripts) are not permitted." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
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
      folder,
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
