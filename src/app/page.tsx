import { LandingPageClient } from "@/components/LandingPageClient";
import { getPublicShowcaseData } from "@/lib/firestore-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialData = await getPublicShowcaseData();
  return <LandingPageClient initialData={initialData} />;
}
