import { NextResponse } from "next/server";
import { getPublicShowcaseData } from "@/lib/firestore-data";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = await getPublicShowcaseData();
  return NextResponse.json(data);
}
