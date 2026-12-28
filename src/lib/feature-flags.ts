import type { FeatureFlagsConfig } from "@/types/domain";

export const DEFAULT_FEATURE_FLAGS: FeatureFlagsConfig = {
  enableProductsShowcase: true,
  enablePortfolioShowcase: true,
  enableClientFeedbackSubmission: true,
  enableHireUsRequests: true,
  enableMemberSelfSubmissions: true,
  maintenanceBannerEnabled: false,
  maintenanceBannerMessage: "",
};

function parseEnvBooleanOverride(envName: string): boolean | undefined {
  const raw = (process.env[envName] || "").trim().toLowerCase();
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return undefined;
}

/**
 * Resolves effective feature flags safely from defaults -> Firestore settings -> server env overrides.
 */
export function resolveFeatureFlags(
  persisted?: Partial<FeatureFlagsConfig> | null
): FeatureFlagsConfig {
  const base: FeatureFlagsConfig = {
    enableProductsShowcase:
      persisted?.enableProductsShowcase !== undefined
        ? Boolean(persisted.enableProductsShowcase)
        : DEFAULT_FEATURE_FLAGS.enableProductsShowcase,
    enablePortfolioShowcase:
      persisted?.enablePortfolioShowcase !== undefined
        ? Boolean(persisted.enablePortfolioShowcase)
        : DEFAULT_FEATURE_FLAGS.enablePortfolioShowcase,
    enableClientFeedbackSubmission:
      persisted?.enableClientFeedbackSubmission !== undefined
        ? Boolean(persisted.enableClientFeedbackSubmission)
        : DEFAULT_FEATURE_FLAGS.enableClientFeedbackSubmission,
    enableHireUsRequests:
      persisted?.enableHireUsRequests !== undefined
        ? Boolean(persisted.enableHireUsRequests)
        : DEFAULT_FEATURE_FLAGS.enableHireUsRequests,
    enableMemberSelfSubmissions:
      persisted?.enableMemberSelfSubmissions !== undefined
        ? Boolean(persisted.enableMemberSelfSubmissions)
        : DEFAULT_FEATURE_FLAGS.enableMemberSelfSubmissions,
    maintenanceBannerEnabled: Boolean(persisted?.maintenanceBannerEnabled),
    maintenanceBannerMessage:
      typeof persisted?.maintenanceBannerMessage === "string"
        ? persisted.maintenanceBannerMessage.trim().slice(0, 240)
        : "",
  };

  if (typeof process === "undefined" || !process.env) {
    return base;
  }

  const productsEnv = parseEnvBooleanOverride("FEATURE_FLAG_PRODUCTS_SHOWCASE");
  const portfolioEnv = parseEnvBooleanOverride("FEATURE_FLAG_PORTFOLIO_SHOWCASE");
  const feedbackEnv = parseEnvBooleanOverride("FEATURE_FLAG_FEEDBACK_SUBMISSION");
  const hireUsEnv = parseEnvBooleanOverride("FEATURE_FLAG_HIRE_US_REQUESTS");
  const memberSubmitEnv = parseEnvBooleanOverride("FEATURE_FLAG_MEMBER_SUBMISSIONS");
  const maintenanceEnv = parseEnvBooleanOverride("FEATURE_FLAG_MAINTENANCE_BANNER");

  return {
    ...base,
    ...(productsEnv !== undefined ? { enableProductsShowcase: productsEnv } : {}),
    ...(portfolioEnv !== undefined ? { enablePortfolioShowcase: portfolioEnv } : {}),
    ...(feedbackEnv !== undefined
      ? { enableClientFeedbackSubmission: feedbackEnv }
      : {}),
    ...(hireUsEnv !== undefined ? { enableHireUsRequests: hireUsEnv } : {}),
    ...(memberSubmitEnv !== undefined
      ? { enableMemberSelfSubmissions: memberSubmitEnv }
      : {}),
    ...(maintenanceEnv !== undefined
      ? { maintenanceBannerEnabled: maintenanceEnv }
      : {}),
  };
}
