import {
  getAdminDb,
  hasAnyAdminInDb,
  isFirebaseAdminConfigured,
} from "@/lib/firebase/admin";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { isMailerConfigured } from "@/lib/mailer";
import { isFirebaseClientConfigured } from "@/lib/firebase/client";
import { DEFAULT_SITE_SETTINGS, DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import type {
  FeedbackItem,
  ProductItem,
  ProjectItem,
  PublicShowcasePayload,
  ServiceItem,
  SiteSettings,
} from "@/types/domain";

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

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const db = getAdminDb();
    if (!db) return DEFAULT_SITE_SETTINGS;
    const doc = await db.collection("site_settings").doc("main").get();
    if (!doc.exists) return DEFAULT_SITE_SETTINGS;
    const plain = toPlainValue(doc.data()) as Partial<SiteSettings>;
    const hasSocialLinks = Array.isArray(plain.socialLinks);
    if (!hasSocialLinks) {
      // Non-destructive backfill: keep all existing settings untouched while persisting default social links once.
      void db
        .collection("site_settings")
        .doc("main")
        .set({ socialLinks: DEFAULT_SOCIAL_LINKS }, { merge: true })
        .catch(() => {});
    }

    return {
      ...DEFAULT_SITE_SETTINGS,
      ...plain,
      notificationEmails: Array.isArray(plain.notificationEmails)
        ? plain.notificationEmails
        : [],
      clientLogos: Array.isArray(plain.clientLogos) ? plain.clientLogos : [],
      socialLinks: hasSocialLinks ? plain.socialLinks! : DEFAULT_SOCIAL_LINKS,
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function getPublicShowcaseData(): Promise<PublicShowcasePayload> {
  const firebaseAdminConfigured = isFirebaseAdminConfigured();
  const firebaseClientConfigured = isFirebaseClientConfigured();
  const cloudinaryConfigured = isCloudinaryConfigured();
  const mailerConfigured = isMailerConfigured();

  const fallbackPayload: PublicShowcasePayload = {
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
      firebaseClientConfigured,
      firebaseAdminConfigured,
      cloudinaryConfigured,
      mailerConfigured,
      hasAdmins: false,
    },
  };

  try {
    const db = getAdminDb();
    if (!db) {
      return fallbackPayload;
    }

    const queryPromise = Promise.all([
      getSiteSettings(),
      db.collection("services").where("published", "==", true).get(),
      db.collection("projects").where("published", "==", true).get(),
      db.collection("products").where("published", "==", true).get(),
      db.collection("feedback").where("status", "==", "approved").get(),
      hasAnyAdminInDb(),
    ]);

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Firestore read timeout")), 6000)
    );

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
        };
      })
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

    const projects = projectsSnap.docs
      .map((d) => {
        const plain = toPlainValue(d.data()) as Partial<ProjectItem>;
        return {
          ...(plain as Omit<ProjectItem, "id">),
          id: d.id,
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
      .sort((a, b) =>
        String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
      );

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
      .sort((a, b) => {
        const orderDiff = (a.order ?? 999) - (b.order ?? 999);
        if (orderDiff !== 0) return orderDiff;
        return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      });

    const feedback = feedbackSnap.docs
      .map((d) => {
        const plain = toPlainValue(d.data()) as Partial<FeedbackItem>;
        return {
          ...(plain as Omit<FeedbackItem, "id">),
          id: d.id,
        };
      })
      .sort((a, b) =>
        String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
      );

    const reviewCount = feedback.length;
    const averageRating =
      reviewCount > 0
        ? Number(
            (
              feedback.reduce((sum, item) => sum + (Number(item.rating) || 5), 0) /
              reviewCount
            ).toFixed(1)
          )
        : 0;

    return {
      settings,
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
  } catch {
    return fallbackPayload;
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
      startingPrice: "$1,800+",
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
      startingPrice: "$1,500+",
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
      startingPrice: "$600+",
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
      startingPrice: "$1,200+",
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

  const existingServices = await db.collection("services").limit(1).get();
  const serviceIds: Record<string, string> = {};

  if (existingServices.empty) {
    for (const svc of starterServices) {
      const ref = db.collection("services").doc();
      serviceIds[svc.category] = ref.id;
      batch.set(ref, svc);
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
    }
  }

  const settingsRef = db.collection("site_settings").doc("main");
  const settingsSnap = await settingsRef.get();
  if (!settingsSnap.exists) {
    batch.set(settingsRef, {
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: now,
    });
  }

  await batch.commit();
}
