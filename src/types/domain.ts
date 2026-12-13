export type UserRole = "admin" | "member" | "client";

export interface RoleAssignment {
  email: string;
  role: UserRole;
  name: string;
  title: string;
  active: boolean;
  addedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string;
}

export type BentoSpan = "wide" | "tall" | "standard";

export interface ServiceItem {
  id: string;
  title: string;
  slug: string;
  category: string;
  tagline: string;
  description: string;
  icon: string;
  bentoSpan: BentoSpan;
  deliverables: string[];
  startingPrice: string;
  turnaround: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  order: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ProjectMediaItem {
  url: string;
  publicId?: string;
  type: "image" | "video";
  caption?: string;
}

export interface ProjectProgressNote {
  id: string;
  authorEmail: string;
  authorName: string;
  note: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  createdAt: string;
}

export type ProjectStatus = "planning" | "in_progress" | "completed";

export interface ProjectItem {
  id: string;
  title: string;
  slug: string;
  serviceId: string;
  category: string;
  clientName: string;
  clientLogoUrl: string;
  summary: string;
  description: string;
  media: ProjectMediaItem[];
  tags: string[];
  liveUrl: string;
  featured: boolean;
  published: boolean;
  assignedMemberEmails: string[];
  status: ProjectStatus;
  progressNotes: ProjectProgressNote[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type FeedbackStatus = "pending" | "approved" | "rejected";

export interface FeedbackItem {
  id: string;
  projectId: string;
  projectTitle: string;
  clientUid: string;
  clientEmail: string;
  clientName: string;
  clientCompany: string;
  rating: number;
  comment: string;
  status: FeedbackStatus;
  createdAt: string;
  moderatedAt?: string;
  moderatedBy?: string;
}

export type LeadStatus =
  | "new"
  | "reviewing"
  | "in_progress"
  | "completed"
  | "archived";

export interface LeadItem {
  id: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  company: string;
  serviceIds: string[];
  serviceTitles: string[];
  budget: string;
  timeline: string;
  requirements: string;
  status: LeadStatus;
  assignedMemberEmails: string[];
  internalNotes: string;
  emailNotificationSent: boolean;
  emailNotificationError?: string;
  clientUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientLogoItem {
  id: string;
  name: string;
  logoUrl: string;
  websiteUrl?: string;
}

export type SocialPlatform =
  | "instagram"
  | "youtube"
  | "twitter"
  | "facebook"
  | "linkedin"
  | "whatsapp"
  | "telegram"
  | "github"
  | "discord"
  | "website"
  | "custom";

export interface SocialLinkItem {
  id: string;
  platform: SocialPlatform;
  label: string;
  url: string;
  customIconUrl?: string;
  active: boolean;
  isPlaceholder?: boolean;
}

export interface SiteSettings {
  brandName: string;
  brandLogoUrl?: string;
  heroBadge: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroMediaUrl: string;
  heroMediaType: "image" | "video";
  requireFeedbackModeration: boolean;
  notificationEmails: string[];
  clientLogos: ClientLogoItem[];
  socialSectionTitle?: string;
  socialLinks?: SocialLinkItem[];
  updatedAt: string;
}

export type ProductAvailability =
  | "in_stock"
  | "made_to_order"
  | "enterprise_quote";

export interface ProductItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  sku: string;
  price: string;
  availability: ProductAvailability;
  tagline: string;
  description: string;
  images: string[];
  model3dUrl: string;
  model3dFormat?: "glb" | "gltf" | "obj" | "image3d" | "";
  specs: string[];
  featured: boolean;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PublicShowcasePayload {
  settings: SiteSettings;
  services: ServiceItem[];
  projects: ProjectItem[];
  products: ProductItem[];
  feedback: FeedbackItem[];
  stats: {
    activeServices: number;
    projectsDelivered: number;
    averageRating: number;
    reviewCount: number;
  };
  systemStatus: {
    firebaseClientConfigured: boolean;
    firebaseAdminConfigured: boolean;
    cloudinaryConfigured: boolean;
    mailerConfigured: boolean;
    hasAdmins: boolean;
  };
}

export type BroadcastAudience =
  | "active_clients"
  | "clients_and_leads"
  | "all_users"
  | "selected";

export interface BroadcastItem {
  id: string;
  subject: string;
  headline: string;
  message: string;
  audience: BroadcastAudience;
  serviceId?: string;
  serviceTitle?: string;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  recipientsPreview: string[];
  sentBy: string;
  status: "sent" | "partial" | "failed";
  error?: string;
  createdAt: string;
}
