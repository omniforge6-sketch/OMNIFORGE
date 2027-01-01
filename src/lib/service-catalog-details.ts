import type { ServiceDetailGroup, ServiceItem } from "../types/domain.ts";

export type ServiceCapabilityGroup = ServiceDetailGroup;

const WEB_DEVELOPMENT_GROUPS: ServiceCapabilityGroup[] = [
  {
    title: "Authentication & Security",
    items: [
      "Firebase Authentication",
      "Google OAuth (1-Click Sign In)",
      "Email OTP Authentication",
      "Login & Sign Up Flows",
      "Role-Based Access Control (Admin / Member / Client)",
      "CSRF, Rate-Limit & Bot Protection",
      "SSL / HTTPS & Data Encryption",
      "Ongoing Security Support",
    ],
  },
  {
    title: "Languages & Frameworks",
    items: [
      "Python",
      "JavaScript & TypeScript",
      "C & C++",
      "HTML & CSS",
      "Node.js & Express",
      "React & Next.js",
      "Tailwind CSS",
      "REST APIs & Full-Stack Web Apps",
    ],
  },
  {
    title: "Databases & Cloud Storage",
    items: [
      "MongoDB",
      "MySQL",
      "Apache Cassandra",
      "PostgreSQL",
      "Firebase Firestore",
      "SQLite & Redis Cache",
      "Cloud Media Storage (Cloudinary)",
    ],
  },
  {
    title: "Payments, Shipping & Integrations",
    items: [
      "Payment Gateways (UPI, Razorpay, Stripe, PhonePe, Paytm)",
      "Shipping & Courier APIs (Shiprocket, Delhivery, Pin-Code Check)",
      "Order Tracking & Checkout Flows",
      "Email / SMTP & WhatsApp Notifications",
      "Admin Panels & Custom Dashboards",
      "SEO, Speed & Mobile Optimization",
    ],
  },
];

const IOT_GROUPS: ServiceCapabilityGroup[] = [
  {
    title: "Microcontrollers & Hardware",
    items: [
      "ESP32 & ESP8266",
      "Arduino (Uno, Nano, Mega)",
      "Raspberry Pi & NodeMCU",
      "Custom PCB Prototyping",
      "3D-Printed Enclosures",
    ],
  },
  {
    title: "Sensors, Relays & Control",
    items: [
      "Temperature, Humidity & Gas Sensors",
      "Motion, IR & Ultrasonic Sensors",
      "Smart Relays & Power Switching",
      "Servo & Stepper Motors",
      "RFID & Biometric Access Locks",
    ],
  },
  {
    title: "Connectivity & Cloud Dashboards",
    items: [
      "Wi-Fi, Bluetooth & BLE",
      "MQTT & WebSocket Real-Time Sync",
      "Live Web & Mobile Control Dashboards",
      "OTA (Over-the-Air) Firmware Updates",
      "Instant Alerts & Automation Triggers",
    ],
  },
  {
    title: "Solutions We Build",
    items: [
      "Smart Home & Room Automation",
      "School & College IoT Project Kits",
      "Industrial Telemetry & Monitoring",
      "Security & Access Control Systems",
      "Energy & Water Level Monitoring",
    ],
  },
];

const PHOTO_VIDEO_GROUPS: ServiceCapabilityGroup[] = [
  {
    title: "Short-Form Reels & Social Videos",
    items: [
      "Instagram Reels",
      "Facebook Reels",
      "YouTube Shorts",
      "Trending Captions & Beat-Sync Edits",
      "Engaging Hooks & Smooth Transitions",
    ],
  },
  {
    title: "YouTube & Brand Videos",
    items: [
      "YouTube Long-Form Videos",
      "Product Launch Videos",
      "Promo, Ad & Teaser Cuts",
      "Horizontal (16:9) & Vertical / Portrait (9:16) Videos",
      "Color Grading & Sound Design",
      "Motion Graphics & Kinetic Titles",
    ],
  },
  {
    title: "Photo & Video Shoots",
    items: [
      "Mobile Video & Photo Shoots",
      "Studio & Outdoor Photoshoots",
      "Wedding Video Shoots",
      "Wedding Photography & Highlight Films",
      "Product Photography & Retouching",
    ],
  },
  {
    title: "Custom Printing & Merch",
    items: [
      "Custom Mug Printing",
      "Phone Cover Printing",
      "Photo Frames & Glossy Prints",
      "Personalized Gift & Event Merchandise",
    ],
  },
];

const ROOM_DECOR_GROUPS: ServiceCapabilityGroup[] = [
  {
    title: "Room & Studio Styling",
    items: [
      "Bedroom & Living Room Makeovers",
      "Creator & YouTube Studio Setups",
      "Gaming & Study Desk Designs",
      "3D Spatial Planning & Moodboards",
    ],
  },
  {
    title: "Smart Ambient Lighting",
    items: [
      "Programmable RGBIC / WLED Strips",
      "Warm Cove & Accent Lighting",
      "Custom Neon & LED Signs",
      "App-Controlled Lighting Scenes",
    ],
  },
  {
    title: "Acoustics & Organization",
    items: [
      "Acoustic Wall Panels & Sound Treatment",
      "Clean Cable Management",
      "Wall Shelves, Pegboards & Display Racks",
      "Ergonomic Desk & Monitor Setup",
    ],
  },
  {
    title: "Sourcing & Installation",
    items: [
      "Budget-Friendly Product Sourcing",
      "Complete Material Checklist",
      "Guided / On-Site Setup Support",
      "Custom Wall Art & Framed Prints",
    ],
  },
];

/**
 * Sanitizes Admin-managed `"View"` modal detail groups so arbitrary client input
 * stays bounded and free of empty headings or rows.
 */
export function sanitizeServiceDetailGroups(raw: unknown): ServiceDetailGroup[] {
  if (!Array.isArray(raw)) return [];
  const groups: ServiceDetailGroup[] = [];
  for (const entry of raw.slice(0, 12)) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { title?: unknown; items?: unknown };
    const title = String(obj.title || "").trim().slice(0, 80);
    const items = Array.isArray(obj.items)
      ? obj.items
          .slice(0, 30)
          .map((item) => String(item || "").trim().slice(0, 120))
          .filter(Boolean)
      : [];
    if (!title && items.length === 0) continue;
    groups.push({
      title: title || "Included Features",
      items,
    });
  }
  return groups;
}

/**
 * Returns the built-in curated capability groups matching a service's category,
 * slug, and title. Used as initial defaults until Admin saves custom `detailGroups`.
 */
export function getDefaultServiceCapabilityGroups(
  service: Pick<ServiceItem, "category" | "slug" | "title">
): ServiceCapabilityGroup[] {
  const key = `${service.category || ""} ${service.slug || ""} ${service.title || ""}`.toLowerCase();

  if (/\b(web|website|app|software|full[\s-]?stack|saas|ecommerce|e-commerce)\b/.test(key)) {
    return WEB_DEVELOPMENT_GROUPS.map((g) => ({ title: g.title, items: [...g.items] }));
  }
  if (/\b(iot|hardware|arduino|esp32|raspberry|automation|embedded|sensor|electronic)\b/.test(key)) {
    return IOT_GROUPS.map((g) => ({ title: g.title, items: [...g.items] }));
  }
  if (/\b(photo|video|edit|reel|short|youtube|shoot|wedding|media|print|mug|cover)\b/.test(key)) {
    return PHOTO_VIDEO_GROUPS.map((g) => ({ title: g.title, items: [...g.items] }));
  }
  if (/\b(room|decor|spatial|interior|lighting|studio|acoustic)\b/.test(key)) {
    return ROOM_DECOR_GROUPS.map((g) => ({ title: g.title, items: [...g.items] }));
  }

  return [];
}

/**
 * Returns the capability groups displayed inside the `"View"` modal for a service:
 * uses Admin-saved `detailGroups` whenever defined (including `[]` if cleared),
 * otherwise falls back to curated category defaults.
 */
export function getServiceCapabilityGroups(
  service: Pick<ServiceItem, "category" | "slug" | "title" | "detailGroups">
): ServiceCapabilityGroup[] {
  if (Array.isArray(service.detailGroups)) {
    return sanitizeServiceDetailGroups(service.detailGroups);
  }
  return getDefaultServiceCapabilityGroups(service);
}
