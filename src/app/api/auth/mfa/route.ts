import { NextRequest, NextResponse } from "next/server";
import { requireRole, resolveAdminMfaStatus } from "@/lib/firebase/admin";
import { attachObservabilityHeaders, getRequestId } from "@/lib/server-logger";

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"], { allowMfaPending: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const mfaStatus = await resolveAdminMfaStatus(req, user);

  const res = NextResponse.json({
    mfaStatus,
    issuer: "OMNIFORGE",
    accountEmail: user.email,
  });
  res.headers.set("Cache-Control", "private, no-store, max-age=0");
  return attachObservabilityHeaders(res, startedAt, reqId);
}
