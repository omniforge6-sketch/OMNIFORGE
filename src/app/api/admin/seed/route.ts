import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import {
  invalidateShowcaseCache,
  seedStarterDataIntoFirestore,
} from "@/lib/firestore-data";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const rl = await checkRateLimit({
    bucket: "admin-seed",
    identifier: authResult.user.uid,
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  try {
    await seedStarterDataIntoFirestore(authResult.user.email);
    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to seed starter data.", {
      route: "/api/admin/seed:POST",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
