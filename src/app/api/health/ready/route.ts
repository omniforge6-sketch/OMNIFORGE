import { NextRequest } from "next/server";
import { handleReadinessProbe } from "@/lib/health-check";

export const dynamic = "force-dynamic";

/**
 * Readiness & dependency probe: verifies Firestore database connectivity (+ Admin ?deep=1 checks).
 */
export async function GET(req: NextRequest) {
  return handleReadinessProbe(req);
}
