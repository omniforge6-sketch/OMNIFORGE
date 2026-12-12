import { cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from "firebase-admin/firestore";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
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
      return {
        projectId: parsed.project_id || parsed.projectId,
        clientEmail: parsed.client_email || parsed.clientEmail,
        privateKey: String(parsed.private_key || parsed.privateKey || "").replace(
          /\\n/g,
          "\n"
        ),
      };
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

let cachedAdminDb: Firestore | null = null;

export function getAdminDb(): Firestore | null {
  if (cachedAdminDb) return cachedAdminDb;
  try {
    const app = getAdminApp();
    if (!app) return null;
    try {
      cachedAdminDb = initializeFirestore(app, { preferRest: true });
    } catch {
      cachedAdminDb = getFirestore(app);
    }
    return cachedAdminDb;
  } catch {
    return null;
  }
}

function getInitialAdminEmails(): string[] {
  const raw = process.env.INITIAL_ADMIN_EMAILS || "";
  return raw
    .split(",")
    .map((item) => normalizeEmail(item))
    .filter(Boolean);
}

export async function hasAnyAdminInDb(): Promise<boolean> {
  try {
    const db = getAdminDb();
    if (!db) return false;
    const snapshot = await db
      .collection("role_assignments")
      .where("role", "==", "admin")
      .where("active", "==", true)
      .limit(1)
      .get();
    return !snapshot.empty;
  } catch {
    return false;
  }
}

export async function resolveRoleForEmail(
  email: string,
  displayName?: string
): Promise<UserRole> {
  const db = getAdminDb();
  const normalized = normalizeEmail(email);
  if (!db || !normalized) return "client";

  const roleRef = db.collection("role_assignments").doc(normalized);
  const roleSnap = await roleRef.get();

  if (roleSnap.exists) {
    const data = roleSnap.data() as RoleAssignment;
    if (data.active !== false && (data.role === "admin" || data.role === "member" || data.role === "client")) {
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
  isNewUser?: boolean;
}

export async function syncUserProfileAndRole(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
}): Promise<AuthenticatedContext> {
  const db = getAdminDb();
  const auth = getAdminAuth();
  const normalized = normalizeEmail(params.email);
  const role = await resolveRoleForEmail(normalized, params.displayName);
  const now = new Date().toISOString();
  let isNewUser = false;

  if (db) {
    const userRef = db.collection("users").doc(params.uid);
    await db.runTransaction(async (tx) => {
      const existing = await tx.get(userRef);
      const existingData = existing.exists
        ? (existing.data() as Record<string, unknown>)
        : null;
      isNewUser = !existing.exists && !existingData?.welcomeEmailSent;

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
      await auth.setCustomUserClaims(params.uid, { role });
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
    isNewUser,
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

  try {
    if (idToken) {
      const decoded = await auth.verifyIdToken(idToken);
      if (!decoded.email) return null;
      const role = await resolveRoleForEmail(decoded.email, decoded.name);
      return {
        uid: decoded.uid,
        email: normalizeEmail(decoded.email),
        displayName: decoded.name || normalizeEmail(decoded.email).split("@")[0],
        photoURL: decoded.picture || "",
        role,
      };
    }

    const cookieStore = req ? req.cookies : await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!sessionCookie) return null;

    const decoded = await auth.verifySessionCookie(sessionCookie, true);
    if (!decoded.email) return null;
    const role = await resolveRoleForEmail(decoded.email, decoded.name);
    return {
      uid: decoded.uid,
      email: normalizeEmail(decoded.email),
      displayName: decoded.name || normalizeEmail(decoded.email).split("@")[0],
      photoURL: decoded.picture || "",
      role,
    };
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
