import { NextRequest } from "next/server";
import { buildLivenessResponse, handleReadinessProbe } from "@/lib/health-check";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("probe") === "live") {
    return buildLivenessResponse(req);
  }
  return handleReadinessProbe(req);
}
