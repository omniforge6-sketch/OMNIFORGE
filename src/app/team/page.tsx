import type { Metadata } from "next";
import { TeamPageClient } from "@/components/TeamPageClient";
import { getPublicShowcaseData, getPublicTeamData } from "@/lib/firestore-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Our Team — OMNIFORGE",
  description:
    "Meet the OMNIFORGE admins, engineers, designers, and team members building IoT, web, video, and spatial projects.",
};

export default async function TeamPage() {
  const [teamData, showcaseData] = await Promise.all([
    getPublicTeamData(),
    getPublicShowcaseData(),
  ]);

  const needsSetup =
    !showcaseData.systemStatus.firebaseClientConfigured ||
    !showcaseData.systemStatus.firebaseAdminConfigured ||
    !showcaseData.systemStatus.hasAdmins;

  return (
    <TeamPageClient
      initialData={teamData}
      services={showcaseData.services}
      needsSetup={needsSetup}
    />
  );
}
