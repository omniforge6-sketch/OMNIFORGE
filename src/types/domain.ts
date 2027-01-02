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

export type CatalogApprovalStatus = "pending" | "approved" | "rejected";

export type BentoSpan = "wide" | "tall" | "standard";

export interface ServiceDetailGroup {
  title: string;
  items: string[];
}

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
  detailGroups?: ServiceDetailGroup[];
  startingPrice: string;
  turnaround: string;
  mediaUrl: string;
  mediaPublicId?: string;
  mediaType: "image" | "video";
  images?: string[];
  imagePublicIds?: string[];
  order: number;
  published: boolean;
  approvalStatus?: CatalogApprovalStatus;
  submittedByEmail?: string;
  submittedByName?: string;
  submittedByRole?: UserRole;
  reviewNote?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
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
  mediaPublicId?: string;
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
  clientLogoPublicId?: string;
  summary: string;
  description: string;
  media: ProjectMediaItem[];
  tags: string[];
  liveUrl: string;
  featured: boolean;
  published: boolean;
  approvalStatus?: CatalogApprovalStatus;
  submittedByEmail?: string;
  submittedByName?: string;
  submittedByRole?: UserRole;
  reviewNote?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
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

export type RequestType = "existing_project" | "custom";

export type LeadWorkMode =
  | "unassigned"
  | "admin_direct"
  | "assigned_admin"
  | "team_members";

export interface LeadItem {
  id: string;
  requestType?: RequestType;
  referenceProjectId?: string;
  referenceProjectTitle?: string;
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
  workMode?: LeadWorkMode;
  assignedAdminEmails?: string[];
  assignedMemberEmails: string[];
  internalNotes: string;
  emailNotificationSent: boolean;
  emailNotificationError?: string;
  clientUid?: string;
  createdAt: string;
  updatedAt: string;
}

export type DeliverableStatus =
  | "pending_verification"
  | "verified"
  | "sent_to_client"
  | "revision_requested";

export interface DeliverableArtifact {
  url: string;
  publicId?: string;
  label?: string;
  type: "image" | "video" | "link" | "file";
}

export interface DeliverableSubmission {
  id: string;
  targetType: "lead" | "project";
  targetId: string;
  targetTitle: string;
  clientEmail: string;
  clientName: string;
  assignedMemberEmails?: string[];
  submittedByEmail: string;
  submittedByName: string;
  submittedByRole: UserRole;
  summary: string;
  artifactUrls: DeliverableArtifact[];
  liveUrl?: string;
  status: DeliverableStatus;
  adminReviewNote?: string;
  verifiedByEmail?: string;
  verifiedAt?: string;
  sentToClientAt?: string;
  sentByEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProjectMessageKind = "chat" | "verified_delivery" | "system";

export interface ProjectMessageItem {
  id: string;
  threadId: string;
  targetType: "lead" | "project";
  targetId: string;
  targetTitle: string;
  clientEmail: string;
  assignedAdminEmails: string[];
  assignedMemberEmails: string[];
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderRole: UserRole;
  kind: ProjectMessageKind;
  text: string;
  attachmentUrl?: string;
  attachmentPublicId?: string;
  attachmentType?: "image" | "video" | "link" | "file";
  deliverableId?: string;
  createdAt: string;
}

export interface ClientLogoItem {
  id: string;
  name: string;
  logoUrl: string;
  logoPublicId?: string;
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
  customIconPublicId?: string;
  active: boolean;
  isPlaceholder?: boolean;
}

export type ThemeRadiusScale = "sharp" | "rounded" | "pill";

export interface FeatureFlagsConfig {
  enableProductsShowcase: boolean;
  enablePortfolioShowcase: boolean;
  enableClientFeedbackSubmission: boolean;
  enableHireUsRequests: boolean;
  enableMemberSelfSubmissions: boolean;
  maintenanceBannerEnabled: boolean;
  maintenanceBannerMessage: string;
}

export interface SiteThemeConfig {
  presetId: string;
  canvasBg: string;
  surfaceBg: string;
  surfaceAltBg: string;
  borderColor: string;
  accentColor: string;
  accentHoverColor: string;
  textPrimary: string;
  textMuted: string;
  radiusScale: ThemeRadiusScale;
  updatedAt?: string;
}

export interface PaymentSettings {
  upiEnabled: boolean;
  upiId: string;
  upiPayeeName: string;
  shippingChargeInr: number;
  upiQrUrl?: string;
  upiQrPublicId?: string;
  instructions?: string;
}

export type ProductOrderStatus =
  | "pending_verification"
  | "paid"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface ProductOrderItem {
  id: string;
  orderCode: string;
  productId: string;
  productName: string;
  productSku?: string;
  productImageUrl?: string;
  quantity: number;
  unitPriceInr: number;
  shippingInr: number;
  totalInr: number;
  currency: "INR";
  customerName: string;
  customerMobile: string;
  address: string;
  pinCode: string;
  upiIdUsed: string;
  upiTransactionRef: string;
  status: ProductOrderStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SiteSettings {
  brandName: string;
  brandLogoUrl?: string;
  brandLogoPublicId?: string;
  heroBadge: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroMediaUrl: string;
  heroMediaPublicId?: string;
  heroMediaType: "image" | "video";
  requireFeedbackModeration: boolean;
  notificationEmails: string[];
  contactEmail?: string;
  contactPhone?: string;
  contactNote?: string;
  privacyPolicyText?: string;
  termsOfServiceText?: string;
  clientLogos: ClientLogoItem[];
  socialSectionTitle?: string;
  socialLinks?: SocialLinkItem[];
  theme?: SiteThemeConfig;
  featureFlags?: FeatureFlagsConfig;
  payment?: PaymentSettings;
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
  imagePublicIds?: string[];
  model3dUrl: string;
  model3dPublicId?: string;
  model3dFormat?: "glb" | "gltf" | "obj" | "image3d" | "";
  specs: string[];
  featured: boolean;
  published: boolean;
  approvalStatus?: CatalogApprovalStatus;
  submittedByEmail?: string;
  submittedByName?: string;
  submittedByRole?: UserRole;
  reviewNote?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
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

export type AdminNotificationTarget = "service" | "product" | "project" | "order";

export interface AdminNotificationItem {
  id: string;
  type: "member_submission" | "product_order";
  itemType: AdminNotificationTarget;
  itemId: string;
  itemTitle: string;
  category: string;
  summary?: string;
  submittedByEmail: string;
  submittedByName: string;
  status: "unread" | "read" | "resolved" | "rejected";
  emailNotificationSent?: boolean;
  emailNotificationError?: string;
  createdAt: string;
  updatedAt: string;
  resolvedByEmail?: string;
  resolvedAt?: string;
}

export type TeamBadge = "admin" | "lead" | "member";

export interface TeamMemberItem {
  id: string;
  name: string;
  title: string;
  teamBadge: TeamBadge;
  department: string;
  bio: string;
  currentlyWorkingOn: string;
  photoUrl: string;
  photoPublicId?: string;
  skills: string[];
  socialUrl?: string;
  linkedEmail?: string;
  isPinned: boolean;
  active: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PublicTeamPayload {
  settings: SiteSettings;
  members: TeamMemberItem[];
}
