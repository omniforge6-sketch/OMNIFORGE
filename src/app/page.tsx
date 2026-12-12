import { LandingPageClient } from "@/components/LandingPageClient";
import { DEFAULT_SITE_SETTINGS } from "@/lib/constants";
import { getPublicShowcaseData } from "@/lib/firestore-data";
import type { PublicShowcasePayload } from "@/types/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function HomePage() {
  let initialData: PublicShowcasePayload;
  try {
    initialData = await getPublicShowcaseData();
  } catch {
    initialData = {
      settings: DEFAULT_SITE_SETTINGS,
      services: [],
      projects: [],
      products: [],
      feedback: [],
      stats: {
        activeServices: 0,
        projectsDelivered: 0,
        averageRating: 0,
        reviewCount: 0,
      },
      systemStatus: {
        firebaseClientConfigured: false,
        firebaseAdminConfigured: false,
        cloudinaryConfigured: false,
        mailerConfigured: false,
        hasAdmins: false,
      },
    };
  }
  return <LandingPageClient initialData={initialData} />;
}
