import { revalidateTag, unstable_cache } from "next/cache";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  hasAnyAdminInDbStrict,
  isFirebaseAdminConfigured,
} from "@/lib/firebase/admin";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { isMailerConfigured } from "@/lib/mailer";
import { isFirebaseClientConfigured } from "@/lib/firebase/client";
import { DEFAULT_SITE_SETTINGS, DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import { sanitizeSiteTheme } from "@/lib/design-studio/theme-presets";
import { resolveFeatureFlags } from "@/lib/feature-flags";
import { sanitizePaymentSettings } from "@/lib/payment";
import { isApprovedPublishedItem } from "@/lib/admin-notifications";
import { clampRating } from "@/lib/validation";
import type {
  FeedbackItem,
  ProductItem,
  ProjectItem,
  PublicShowcasePayload,
  PublicTeamPayload,
  ServiceItem,
  SiteSettings,
  TeamMemberItem,
} from "@/types/domain";

export function invalidateShowcaseCache(): void {
  try {
    revalidateTag("showcase", { expire: 0 });
  } catch {
    // Ignore outside request/route-handler execution contexts
  }
}

export function invalidateTeamCache(): void {
  try {
    revalidateTag("team", { expire: 0 });
  } catch {
    // Ignore outside request/route-handler execution contexts
  }
}

export function sortTeamMembers(items: TeamMemberItem[]): TeamMemberItem[] {
  return [...items].sort((a, b) => {
    const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const orderDiff = (a.order ?? 999) - (b.order ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
}

export function sanitizePublicTeamMember(
  item: TeamMemberItem
): TeamMemberItem {
  return {
    id: item.id,
    name: item.name || "",
    title: item.title || "",
    teamBadge:
      item.teamBadge === "admin" || item.teamBadge === "lead"
        ? item.teamBadge
        : "member",
    department: item.department || "",
    bio: item.bio || "",
    currentlyWorkingOn: item.currentlyWorkingOn || "",
    photoUrl: item.photoUrl || "",
    skills: Array.isArray(item.skills) ? item.skills : [],
    ...(item.socialUrl ? { socialUrl: item.socialUrl } : {}),
    isPinned: Boolean(item.isPinned),
    active: item.active !== false,
    order: typeof item.order === "number" ? item.order : 999,
    createdAt: item.createdAt || "",
    updatedAt: item.updatedAt || "",
    createdBy: "",
  };
}

function toPlainValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === "object" &&
    "toDate" in (value as Record<string, unknown>) &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (Array.isArray(value)) {
    return value.map((item) => toPlainValue(item));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = toPlainValue(v);
      }
    }
    return out;
  }
  return value;
}

export async function getSiteSettingsOrThrow(): Promise<SiteSettings> {
  const db = getAdminDb();
  if (!db) {
    throw new Error("Firestore Admin DB is unavailable.");
  }
  const doc = await db.collection("site_settings").doc("main").get();
  if (!doc.exists) return DEFAULT_SITE_SETTINGS;
  const plain = toPlainValue(doc.data()) as Partial<SiteSettings>;
  const hasSocialLinks = Array.isArray(plain.socialLinks);

  return {
    ...DEFAULT_SITE_SETTINGS,
    ...plain,
    notificationEmails: Array.isArray(plain.notificationEmails)
      ? plain.notificationEmails
      : [],
    clientLogos: Array.isArray(plain.clientLogos) ? plain.clientLogos : [],
    socialLinks: hasSocialLinks ? plain.socialLinks! : DEFAULT_SOCIAL_LINKS,
    theme: sanitizeSiteTheme(plain.theme),
    featureFlags: resolveFeatureFlags(plain.featureFlags),
    payment: sanitizePaymentSettings(plain.payment),
  };
}

const getCachedSiteSettings = unstable_cache(
  async () => getSiteSettingsOrThrow(),
  ["omniforge-site-settings-v1"],
  { revalidate: 60, tags: ["showcase"] }
);

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    return await getCachedSiteSettings();
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

function sanitizePublicSettings(settings: SiteSettings): SiteSettings {
  const safePayment = sanitizePaymentSettings(settings.payment);
  return {
    ...settings,
    notificationEmails: [],
    contactEmail:
      typeof settings.contactEmail === "string" && settings.contactEmail.trim()
        ? settings.contactEmail.trim()
        : "omniforgesupport@gmail.com",
    contactPhone: typeof settings.contactPhone === "string" ? settings.contactPhone.trim() : "",
    contactNote:
      typeof settings.contactNote === "string" && settings.contactNote.trim()
        ? settings.contactNote.trim()
        : "Reach out anytime for project support, service questions, or orders.",
    ...(typeof settings.privacyPolicyText === "string" && settings.privacyPolicyText.trim()
      ? { privacyPolicyText: settings.privacyPolicyText }
      : {}),
    ...(typeof settings.termsOfServiceText === "string" && settings.termsOfServiceText.trim()
      ? { termsOfServiceText: settings.termsOfServiceText }
      : {}),
    featureFlags: resolveFeatureFlags(settings.featureFlags),
    payment: {
      upiEnabled: safePayment.upiEnabled,
      upiId: safePayment.upiId,
      upiPayeeName: safePayment.upiPayeeName,
      shippingChargeInr: safePayment.shippingChargeInr,
      ...(safePayment.upiQrUrl ? { upiQrUrl: safePayment.upiQrUrl } : {}),
      instructions: safePayment.instructions,
    },
  };
}

function buildFallbackPayload(flags: {
  firebaseClientConfigured: boolean;
  firebaseAdminConfigured: boolean;
  cloudinaryConfigured: boolean;
  mailerConfigured: boolean;
}): PublicShowcasePayload {
  return {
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
      ...flags,
      hasAdmins: false,
    },
  };
}

async function fetchShowcaseDataUncached(): Promise<PublicShowcasePayload> {
  const firebaseAdminConfigured = isFirebaseAdminConfigured();
  const firebaseClientConfigured = isFirebaseClientConfigured();
  const cloudinaryConfigured = isCloudinaryConfigured();
  const mailerConfigured = isMailerConfigured();

  const db = getAdminDb();
  if (!db) {
    throw new Error("Database unavailable for showcase fetch.");
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    // Composite indexes in firestore.indexes.json match these orderBy + where + limit queries;
    // fallback queries ensure clean rendering before indexes are deployed.
    const servicesBase = db
      .collection("services")
      .where("published", "==", true)
      .select(
        "title",
        "slug",
        "category",
        "tagline",
        "description",
        "icon",
        "bentoSpan",
        "deliverables",
        "detailGroups",
        "startingPrice",
        "turnaround",
        "mediaUrl",
        "mediaType",
        "images",
        "order",
        "published",
        "approvalStatus"
      );
    const projectsBase = db
      .collection("projects")
      .where("published", "==", true)
      .select(
        "title",
        "slug",
        "serviceId",
        "category",
        "clientName",
        "clientLogoUrl",
        "summary",
        "description",
        "media",
        "tags",
        "liveUrl",
        "featured",
        "published",
        "approvalStatus",
        "status",
        "createdAt"
      );
    const productsBase = db
      .collection("products")
      .where("published", "==", true)
      .select(
        "name",
        "slug",
        "category",
        "sku",
        "price",
        "availability",
        "tagline",
        "description",
        "images",
        "model3dUrl",
        "model3dFormat",
        "specs",
        "featured",
        "published",
        "approvalStatus",
        "order",
        "createdAt"
      );
    const feedbackBase = db
      .collection("feedback")
      .where("status", "==", "approved")
      .select(
        "projectId",
        "projectTitle",
        "clientName",
        "clientCompany",
        "rating",
        "comment",
        "status",
        "createdAt"
      );

    const queryPromise = Promise.all([
      getSiteSettingsOrThrow(),
      getQueryWithIndexFallback(
        servicesBase.orderBy("order", "asc").limit(24),
        servicesBase.limit(100)
      ),
      getQueryWithIndexFallback(
        projectsBase.orderBy("createdAt", "desc").limit(24),
        projectsBase.limit(100)
      ),
      getQueryWithIndexFallback(
        productsBase.orderBy("order", "asc").limit(24),
        productsBase.limit(100)
      ),
      getQueryWithIndexFallback(
        feedbackBase.orderBy("createdAt", "desc").limit(16),
        feedbackBase.limit(100)
      ),
      hasAnyAdminInDbStrict(),
    ]);

    queryPromise.catch(() => {});

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Firestore read timeout")), 5000);
    });

    const [
      settings,
      servicesSnap,
      projectsSnap,
      productsSnap,
      feedbackSnap,
      hasAdmins,
    ] = await Promise.race([queryPromise, timeoutPromise]);

    const services = servicesSnap.docs
      .map((d) => {
        const plain = toPlainValue(d.data()) as Partial<ServiceItem>;
        return {
          ...(plain as Omit<ServiceItem, "id">),
          id: d.id,
          deliverables: Array.isArray(plain.deliverables) ? plain.deliverables : [],
          ...(Array.isArray(plain.detailGroups) ? { detailGroups: plain.detailGroups } : {}),
          images: Array.isArray(plain.images) ? plain.images : [],
        };
      })
      .filter((s) => isApprovedPublishedItem(s))
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .slice(0, 24);

    const projects = projectsSnap.docs
      .map((d) => {
        const plain = toPlainValue(d.data()) as Partial<ProjectItem>;
        return {
          ...(plain as Omit<ProjectItem, "id">),
          id: d.id,
          status: plain.status || "completed",
          media: Array.isArray(plain.media) ? plain.media : [],
          tags: Array.isArray(plain.tags) ? plain.tags : [],
          assignedMemberEmails: Array.isArray(plain.assignedMemberEmails)
            ? plain.assignedMemberEmails
            : [],
          progressNotes: Array.isArray(plain.progressNotes)
            ? plain.progressNotes
            : [],
        };
      })
      .filter((p) => isApprovedPublishedItem(p))
      .sort((a, b) => {
        const ca = String(a.createdAt || "");
        const cb = String(b.createdAt || "");
        return cb < ca ? -1 : cb > ca ? 1 : 0;
      })
      .slice(0, 24);

    const products = productsSnap.docs
      .map((d) => {
        const plain = toPlainValue(d.data()) as Partial<ProductItem>;
        return {
          ...(plain as Omit<ProductItem, "id">),
          id: d.id,
          images: Array.isArray(plain.images) ? plain.images : [],
          specs: Array.isArray(plain.specs) ? plain.specs : [],
          model3dUrl: plain.model3dUrl || "",
        };
      })
      .filter((p) => isApprovedPublishedItem(p))
      .sort((a, b) => {
        const orderDiff = (a.order ?? 999) - (b.order ?? 999);
        if (orderDiff !== 0) return orderDiff;
        const ca = String(a.createdAt || "");
        const cb = String(b.createdAt || "");
        return cb < ca ? -1 : cb > ca ? 1 : 0;
      })
      .slice(0, 24);

    const feedback = feedbackSnap.docs
      .map((d) => {
        const plain = toPlainValue(d.data()) as Partial<FeedbackItem>;
        return {
          ...(plain as Omit<FeedbackItem, "id">),
          id: d.id,
          rating: clampRating(plain.rating),
        };
      })
      .sort((a, b) => {
        const ca = String(a.createdAt || "");
        const cb = String(b.createdAt || "");
        return cb < ca ? -1 : cb > ca ? 1 : 0;
      })
      .slice(0, 16);

    const reviewCount = feedback.length;
    const averageRating =
      reviewCount > 0
        ? Number(
            (
              feedback.reduce((sum, item) => sum + clampRating(item.rating), 0) /
              reviewCount
            ).toFixed(1)
          )
        : 0;

    return {
      settings: sanitizePublicSettings(settings),
      services,
      projects,
      products,
      feedback,
      stats: {
        activeServices: services.length,
        projectsDelivered: projects.length,
        averageRating,
        reviewCount,
      },
      systemStatus: {
        firebaseClientConfigured,
        firebaseAdminConfigured,
        cloudinaryConfigured,
        mailerConfigured,
        hasAdmins,
      },
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

const getCachedShowcase = unstable_cache(
  fetchShowcaseDataUncached,
  ["omniforge-public-showcase-v1"],
  { revalidate: 60, tags: ["showcase"] }
);

export async function getPublicShowcaseData(): Promise<PublicShowcasePayload> {
  try {
    return await getCachedShowcase();
  } catch {
    return buildFallbackPayload({
      firebaseClientConfigured: isFirebaseClientConfigured(),
      firebaseAdminConfigured: isFirebaseAdminConfigured(),
      cloudinaryConfigured: isCloudinaryConfigured(),
      mailerConfigured: isMailerConfigured(),
    });
  }
}

async function fetchPublicTeamUncached(): Promise<PublicTeamPayload> {
  const db = getAdminDb();
  if (!db) {
    throw new Error("Database unavailable for team fetch.");
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const teamBase = db
      .collection("team_members")
      .where("active", "==", true)
      .select(
        "name",
        "title",
        "teamBadge",
        "department",
        "bio",
        "currentlyWorkingOn",
        "photoUrl",
        "skills",
        "socialUrl",
        "isPinned",
        "active",
        "order",
        "createdAt",
        "updatedAt"
      );

    const queryPromise = Promise.all([
      getSiteSettingsOrThrow(),
      getQueryWithIndexFallback(
        teamBase.orderBy("order", "asc").limit(80),
        teamBase.limit(100)
      ),
    ]);
    queryPromise.catch(() => {});

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Team read timeout")), 5000);
    });

    const [settings, teamSnap] = await Promise.race([queryPromise, timeoutPromise]);
    const members = sortTeamMembers(
      teamSnap.docs
        .map((d) => {
          const plain = toPlainValue(d.data()) as Partial<TeamMemberItem>;
          return sanitizePublicTeamMember({
            ...(plain as TeamMemberItem),
            id: d.id,
          });
        })
        .filter((m) => m.active !== false && Boolean(m.name.trim()))
    ).slice(0, 80);

    return {
      settings: sanitizePublicSettings(settings),
      members,
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

const getCachedPublicTeam = unstable_cache(
  fetchPublicTeamUncached,
  ["omniforge-public-team-v1"],
  { revalidate: 60, tags: ["team", "showcase"] }
);

export async function getPublicTeamData(): Promise<PublicTeamPayload> {
  try {
    return await getCachedPublicTeam();
  } catch {
    return {
      settings: sanitizePublicSettings(DEFAULT_SITE_SETTINGS),
      members: [],
    };
  }
}

export async function seedStarterDataIntoFirestore(actorEmail: string) {
  const db = getAdminDb();
  if (!db) {
    throw new Error("Firebase Admin SDK is not configured.");
  }

  const now = new Date().toISOString();
  const batch = db.batch();

  const starterServices: Omit<ServiceItem, "id">[] = [
    {
      title: "IoT & Smart Automation",
      slug: "iot-smart-automation",
      category: "IoT",
      tagline: "Connected ESP32/Raspberry Pi telemetry, ambient sensors, and mobile control hubs.",
      description:
        "End-to-end embedded firmware, MQTT/WebSocket cloud pipelines, and real-time control dashboards tailored for smart spaces, retail installations, and industrial telemetry.",
      icon: "Cpu",
      bentoSpan: "wide",
      deliverables: [
        "Custom PCB & microcontroller prototyping",
        "Real-time cloud telemetry dashboard",
        "Automated triggers & mobile alerts",
        "Over-the-air (OTA) firmware updates",
      ],
      startingPrice: "₹15,000+",
      turnaround: "3–5 weeks",
      mediaUrl: "",
      mediaType: "image",
      order: 1,
      published: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actorEmail,
    },
    {
      title: "Website Building & Web Apps",
      slug: "website-building",
      category: "Web Development",
      tagline: "High-contrast Next.js & full-stack platforms built for speed, SEO, and conversion.",
      description:
        "Custom full-stack web applications using Next.js, Tailwind CSS, Firebase/Node APIs, role-based dashboards, payment flows, and CMS-driven landing experiences.",
      icon: "Globe",
      bentoSpan: "tall",
      deliverables: [
        "Responsive Next.js + Tailwind UI/UX",
        "Database & role-based auth architecture",
        "CMS / Admin control panel",
        "Core Web Vitals & SEO optimization",
      ],
      startingPrice: "₹10,000+",
      turnaround: "2–4 weeks",
      mediaUrl: "",
      mediaType: "image",
      order: 2,
      published: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actorEmail,
    },
    {
      title: "Video Editing & Motion",
      slug: "video-editing",
      category: "Video Editing",
      tagline: "Rhythmic launch reels, color grading, kinetic typography, and creator edits.",
      description:
        "High-retention product launch films, short-form social reels, documentary cuts, sound design, and crisp motion graphics engineered to stand out in dark feeds.",
      icon: "Film",
      bentoSpan: "standard",
      deliverables: [
        "4K multi-cam & rhythmic narrative cut",
        "Color grading & sound mastering",
        "Kinetic motion graphics & titles",
        "9:16 vertical + 16:9 widescreen exports",
      ],
      startingPrice: "₹2,000+",
      turnaround: "5–10 days",
      mediaUrl: "",
      mediaType: "image",
      order: 3,
      published: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actorEmail,
    },
    {
      title: "Room Decoration & Spatial Design",
      slug: "room-decoration",
      category: "Room Decoration",
      tagline: "Obsidian-modern studio interiors, acoustic treatment, and programmable LED lighting.",
      description:
        "Physical workspace, creator studio, and modern room transformations blending ambient lighting design, smart WLED strips, acoustic paneling, and curated furniture layouts.",
      icon: "LampFloor",
      bentoSpan: "standard",
      deliverables: [
        "3D spatial layout & moodboard",
        "Programmable ambient lighting design",
        "Acoustic & desk ergonomics setup",
        "Sourcing checklist & installation guide",
      ],
      startingPrice: "₹8,000+",
      turnaround: "2–3 weeks",
      mediaUrl: "",
      mediaType: "image",
      order: 4,
      published: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actorEmail,
    },
  ];

  const existingServices = await db
    .collection("services")
    .select("category")
    .limit(20)
    .get();
  const serviceIds: Record<string, string> = {};
  let writeCount = 0;

  if (existingServices.empty) {
    for (const svc of starterServices) {
      const ref = db.collection("services").doc();
      serviceIds[svc.category] = ref.id;
      batch.set(ref, svc);
      writeCount++;
    }
  } else {
    for (const doc of existingServices.docs) {
      const cat = String(doc.data().category || "").trim();
      if (cat && !serviceIds[cat]) {
        serviceIds[cat] = doc.id;
      }
    }
  }

  const existingProjects = await db.collection("projects").limit(1).get();
  if (existingProjects.empty) {
    const starterProjects: Omit<ProjectItem, "id">[] = [
      {
        title: "AetherHome Climate & Lighting Mesh",
        slug: "aetherhome-climate-lighting-mesh",
        serviceId: serviceIds["IoT"] || "",
        category: "IoT",
        clientName: "Aether Living",
        clientLogoUrl: "",
        summary: "Multi-room ESP32 sensor nodes with automated circadian RGBWW lighting and live telemetry.",
        description:
          "Designed and deployed 18 wireless sensor nodes measuring air quality, occupancy, and ambient lux, connected to a custom Next.js control console.",
        media: [],
        tags: ["ESP32", "MQTT", "Next.js", "WLED"],
        liveUrl: "",
        featured: true,
        published: true,
        assignedMemberEmails: [],
        status: "completed",
        progressNotes: [],
        createdAt: now,
        updatedAt: now,
        createdBy: actorEmail,
      },
      {
        title: "Vanguard Robotics Commerce Portal",
        slug: "vanguard-robotics-portal",
        serviceId: serviceIds["Web Development"] || "",
        category: "Web Development",
        clientName: "Vanguard Labs",
        clientLogoUrl: "",
        summary: "Dark-mode B2B ordering platform with real-time inventory sync and client portal.",
        description:
          "Built a dynamic multi-role SaaS portal featuring instant spec filtering, quote requests, and automated team notifications.",
        media: [],
        tags: ["Next.js", "Tailwind CSS", "Firebase", "RBAC"],
        liveUrl: "",
        featured: true,
        published: true,
        assignedMemberEmails: [],
        status: "completed",
        progressNotes: [],
        createdAt: now,
        updatedAt: now,
        createdBy: actorEmail,
      },
      {
        title: "Nocturne Studio Creator Setup",
        slug: "nocturne-studio-creator-setup",
        serviceId: serviceIds["Room Decoration"] || "",
        category: "Room Decoration",
        clientName: "Nocturne Media",
        clientLogoUrl: "",
        summary: "Acoustic-treated obsidian podcast & editing suite with sync-reactive violet lighting.",
        description:
          "Transformed a raw 240 sq ft room into a dual-camera production studio with concealed cable routing, slatted walnut acoustics, and smart lighting scenes.",
        media: [],
        tags: ["Acoustic Design", "Smart Lighting", "Studio Build"],
        liveUrl: "",
        featured: false,
        published: true,
        assignedMemberEmails: [],
        status: "completed",
        progressNotes: [],
        createdAt: now,
        updatedAt: now,
        createdBy: actorEmail,
      },
    ];

    let firstProjectId = "";
    let firstProjectTitle = "";

    for (const proj of starterProjects) {
      const ref = db.collection("projects").doc();
      if (!firstProjectId) {
        firstProjectId = ref.id;
        firstProjectTitle = proj.title;
      }
      batch.set(ref, proj);
      writeCount++;
    }

    const existingFeedback = await db.collection("feedback").limit(1).get();
    if (existingFeedback.empty && firstProjectId) {
      const fbRef = db.collection("feedback").doc();
      const starterFeedback: Omit<FeedbackItem, "id"> = {
        projectId: firstProjectId,
        projectTitle: firstProjectTitle,
        clientUid: "seed",
        clientEmail: "client@aetherliving.example",
        clientName: "Rohan Mehta",
        clientCompany: "Aether Living",
        rating: 5,
        comment:
          "OmniForge connected our hardware sensors and web dashboard in record time. Every milestone was transparent and the final obsidian UI looks extraordinary.",
        status: "approved",
        createdAt: now,
        moderatedAt: now,
        moderatedBy: actorEmail,
      };
      batch.set(fbRef, starterFeedback);
      writeCount++;
    }
  }

  const settingsRef = db.collection("site_settings").doc("main");
  const settingsSnap = await settingsRef.get();
  if (!settingsSnap.exists) {
    batch.set(settingsRef, {
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: now,
    });
    writeCount++;
  }

  if (writeCount > 0) {
    await batch.commit();
    invalidateShowcaseCache();
  }
  return { seededCount: writeCount };
}
