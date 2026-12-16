import { cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import {
  getFirestore,
  initializeFirestore,
  type DocumentData,
  type Firestore,
  type Query,
  type QuerySnapshot,
} from "firebase-admin/firestore";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { isValidEmailAddress } from "@/lib/validation";
import type { RoleAssignment, UserRole } from "@/types/domain";

export const SESSION_COOKIE_NAME = "omniforge_session";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getDashboardRoute(role: UserRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "member":
      return "/member";
    case "client":
    default:
      return "/#services";
  }
}

function cleanEnvValue(value?: string): string {
  if (!value) return "";
  return value.trim().replace(/^["']|["']$/g, "");
}

function parseServiceAccount(): ServiceAccount | null {
  const rawJson = cleanEnvValue(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
  if (rawJson.length > 0) {
    try {
      const parsed = rawJson.startsWith("{")
        ? JSON.parse(rawJson)
        : JSON.parse(Buffer.from(rawJson, "base64").toString("utf8"));
      const projectId = String(parsed?.project_id || parsed?.projectId || "").trim();
      const clientEmail = String(
        parsed?.client_email || parsed?.clientEmail || ""
      ).trim();
      const privateKey = String(
        parsed?.private_key || parsed?.privateKey || ""
      )
        .replace(/\\n/g, "\n")
        .trim();
      if (
        !projectId ||
        !clientEmail ||
        !privateKey ||
        projectId === "your_project_id" ||
        clientEmail.includes("xxxxx") ||
        privateKey.includes("YOUR_PRIVATE_KEY_HERE")
      ) {
        return null;
      }
      return { projectId, clientEmail, privateKey };
    } catch {
      return null;
    }
  }

  const projectId = cleanEnvValue(process.env.FIREBASE_PROJECT_ID);
  const clientEmail = cleanEnvValue(process.env.FIREBASE_CLIENT_EMAIL);
  const privateKey = cleanEnvValue(process.env.FIREBASE_PRIVATE_KEY);

  if (
    projectId &&
    clientEmail &&
    privateKey &&
    projectId !== "your_project_id" &&
    !clientEmail.includes("xxxxx") &&
    !privateKey.includes("YOUR_PRIVATE_KEY_HERE")
  ) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    };
  }

  return null;
}

export function isFirebaseAdminConfigured(): boolean {
  return parseServiceAccount() !== null;
}

let cachedAdminApp: App | null = null;

export function getAdminApp(): App | null {
  if (cachedAdminApp) return cachedAdminApp;
  if (getApps().length > 0) {
    cachedAdminApp = getApps()[0];
    return cachedAdminApp;
  }

  const serviceAccount = parseServiceAccount();
  if (!serviceAccount) {
    return null;
  }

  try {
    cachedAdminApp = initializeApp({
      credential: cert(serviceAccount),
    });
    return cachedAdminApp;
  } catch {
    return null;
  }
}

export function getAdminAuth(): Auth | null {
  try {
    const app = getAdminApp();
    return app ? getAuth(app) : null;
  } catch {
    return null;
  }
}

const globalForAdmin = globalThis as typeof globalThis & {
  __omniforgeAdminDb?: Firestore;
  __omniforgeAdminDbConfigured?: boolean;
};

export function getAdminDb(): Firestore | null {
  if (globalForAdmin.__omniforgeAdminDb) return globalForAdmin.__omniforgeAdminDb;
  try {
    const app = getAdminApp();
    if (!app) return null;
    let db: Firestore;
    try {
      db = initializeFirestore(app, { preferRest: true });
    } catch {
      db = getFirestore(app);
    }
    if (!globalForAdmin.__omniforgeAdminDbConfigured) {
      try {
        db.settings({ ignoreUndefinedProperties: true });
        globalForAdmin.__omniforgeAdminDbConfigured = true;
      } catch {
        globalForAdmin.__omniforgeAdminDbConfigured = true;
      }
    }
    globalForAdmin.__omniforgeAdminDb = db;
    return db;
  } catch {
    return null;
  }
}

function isMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; message?: unknown };
  const codeStr = String(record.code ?? "").toLowerCase();
  const msg = String(record.message ?? "").toLowerCase();
  return (
    record.code === 9 ||
    codeStr === "failed-precondition" ||
    codeStr === "failed_precondition" ||
    msg.includes("requires an index") ||
    msg.includes("failed_precondition")
  );
}

/**
 * Executes a composite-indexed query and falls back to an unordered query
 * when Firestore composite indexes are not yet built/deployed.
 */
export async function getQueryWithIndexFallback<T extends DocumentData = DocumentData>(
  indexedQuery: Query<T>,
  fallbackQuery: Query<T>
): Promise<QuerySnapshot<T>> {
  try {
    return await indexedQuery.get();
  } catch (err) {
    if (isMissingIndexError(err)) {
      return await fallbackQuery.get();
    }
    throw err;
  }
}

function getInitialAdminEmails(): string[] {
  const raw = process.env.INITIAL_ADMIN_EMAILS || "";
  return raw
    .split(",")
    .map((item) => normalizeEmail(item))
    .filter((item) => isValidEmailAddress(item));
}

export async function hasAnyAdminInDbStrict(): Promise<boolean> {
  const db = getAdminDb();
  if (!db) {
    throw new Error("Firestore Admin DB unavailable.");
  }
  const snapshot = await db
    .collection("role_assignments")
    .where("role", "==", "admin")
    .where("active", "==", true)
    .select("role")
    .limit(1)
    .get();
  return !snapshot.empty;
}

export async function hasAnyAdminInDb(): Promise<boolean> {
  try {
    return await hasAnyAdminInDbStrict();
  } catch {
    return false;
  }
}

export async function resolveRoleForEmail(
  email: string,
  displayName?: string,
  options?: { emailVerified?: boolean }
): Promise<UserRole> {
  const db = getAdminDb();
  const normalized = normalizeEmail(email);
  if (!db || !isValidEmailAddress(normalized)) return "client";

  // Reject unverified email/password identities from inheriting privileged roles
  const isVerified = options?.emailVerified !== false;
  if (!isVerified) {
    return "client";
  }

  const roleRef = db.collection("role_assignments").doc(normalized);
  const roleSnap = await roleRef.get();

  if (roleSnap.exists) {
    const data = roleSnap.data() as RoleAssignment;
    if (
      data.active !== false &&
      (data.role === "admin" || data.role === "member" || data.role === "client")
    ) {
      return data.role;
    }
    return "client";
  }

  // Bootstrap admin from environment variable if explicitly configured
  const bootstrapAdmins = getInitialAdminEmails();
  if (bootstrapAdmins.includes(normalized)) {
    const now = new Date().toISOString();
    const record: RoleAssignment = {
      email: normalized,
      role: "admin",
      name: displayName || normalized.split("@")[0],
      title: "Platform Admin",
      active: true,
      addedBy: "env-bootstrap",
      createdAt: now,
      updatedAt: now,
    };
    await roleRef.set(record, { merge: true });
    return "admin";
  }

  return "client";
}

export interface AuthenticatedContext {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  emailVerified: boolean;
  isNewUser?: boolean;
}

export async function syncUserProfileAndRole(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  emailVerified?: boolean;
}): Promise<AuthenticatedContext> {
  const db = getAdminDb();
  const auth = getAdminAuth();
  const normalized = normalizeEmail(params.email);
  const emailVerified = params.emailVerified !== false;
  const role = await resolveRoleForEmail(normalized, params.displayName, {
    emailVerified,
  });
  const now = new Date().toISOString();
  let isNewUser = false;

  if (db) {
    const userRef = db.collection("users").doc(params.uid);
    await db.runTransaction(async (tx) => {
      const existing = await tx.get(userRef);
      const existingData = existing.exists
        ? (existing.data() as Record<string, unknown>)
        : null;
      isNewUser = existingData?.welcomeEmailSent !== true;

      tx.set(
        userRef,
        {
          uid: params.uid,
          email: normalized,
          displayName: params.displayName || normalized.split("@")[0],
          photoURL: params.photoURL || "",
          role,
          lastLoginAt: now,
          ...(existing.exists ? {} : { createdAt: now }),
          ...(isNewUser ? { welcomeEmailSent: true, welcomeEmailSentAt: now } : {}),
        },
        { merge: true }
      );
    });
  }

  if (auth) {
    try {
      const userRecord = await auth.getUser(params.uid);
      const existingClaims = userRecord.customClaims || {};
      if (existingClaims.role !== role) {
        await auth.setCustomUserClaims(params.uid, { ...existingClaims, role });
      }
    } catch {
      // Non-fatal if user claims cannot be updated synchronously
    }
  }

  return {
    uid: params.uid,
    email: normalized,
    displayName: params.displayName || normalized.split("@")[0],
    photoURL: params.photoURL || "",
    role,
    emailVerified,
    isNewUser,
  };
}

async function resolveAuthContextFromToken(
  auth: ReturnType<typeof getAdminAuth>,
  decoded: {
    uid: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  }
): Promise<AuthenticatedContext | null> {
  if (!auth) return null;
  const userRecord = decoded.email
    ? null
    : await auth.getUser(decoded.uid).catch(() => null);
  const resolvedEmail = decoded.email || userRecord?.email || "";
  if (!resolvedEmail) return null;

  const emailVerified = decoded.email
    ? decoded.email_verified === true
    : userRecord?.emailVerified === true;
  const resolvedName =
    decoded.name ||
    userRecord?.displayName ||
    normalizeEmail(resolvedEmail).split("@")[0];
  const resolvedPhoto = decoded.picture || userRecord?.photoURL || "";
  const role = await resolveRoleForEmail(resolvedEmail, resolvedName, {
    emailVerified,
  });

  return {
    uid: decoded.uid,
    email: normalizeEmail(resolvedEmail),
    displayName: resolvedName,
    photoURL: resolvedPhoto,
    role,
    emailVerified,
  };
}

export async function verifyAuthFromRequest(
  req?: NextRequest
): Promise<AuthenticatedContext | null> {
  const auth = getAdminAuth();
  if (!auth) return null;

  let idToken: string | null = null;
  if (req) {
    const header = req.headers.get("authorization");
    if (header?.startsWith("Bearer ")) {
      idToken = header.slice(7).trim();
    }
  }

  if (idToken) {
    try {
      const decoded = await auth.verifyIdToken(idToken, true);
      const context = await resolveAuthContextFromToken(auth, decoded);
      if (context) return context;
    } catch {
      // Fall through to verify HTTP-only session cookie if present
    }
  }

  try {
    const cookieStore = req ? req.cookies : await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!sessionCookie) return null;

    const decoded = await auth.verifySessionCookie(sessionCookie, true);
    return await resolveAuthContextFromToken(auth, decoded);
  } catch {
    return null;
  }
}

export async function requireRole(
  req: NextRequest,
  allowedRoles: UserRole[]
): Promise<
  | { user: AuthenticatedContext; errorResponse?: never }
  | { user?: never; errorResponse: NextResponse }
> {
  if (!isFirebaseAdminConfigured()) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            "Firebase Admin SDK is not configured. Check .env.local and /setup.",
        },
        { status: 503 }
      ),
    };
  }

  const user = await verifyAuthFromRequest(req);
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(user.role)) {
    return {
      errorResponse: NextResponse.json(
        {
          error: `Forbidden. Requires role: ${allowedRoles.join(" or ")}. Current role: ${user.role}.`,
        },
        { status: 403 }
      ),
    };
  }

  return { user };
}
