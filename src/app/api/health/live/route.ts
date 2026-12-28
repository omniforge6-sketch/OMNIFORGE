import { NextRequest } from "next/server";
import { buildLivenessResponse } from "@/lib/health-check";

export const dynamic = "force-dynamic";

/**
 * Lightweight zero-DB liveness probe: verifies process responsiveness only.
 */
export async function GET(req: NextRequest) {
  return buildLivenessResponse(req);
}
