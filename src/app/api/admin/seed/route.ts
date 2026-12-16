import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { invalidateShowcaseCache, seedStarterDataIntoFirestore } from "@/lib/firestore-data";

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    await seedStarterDataIntoFirestore(authResult.user.email);
    invalidateShowcaseCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to seed starter data.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
