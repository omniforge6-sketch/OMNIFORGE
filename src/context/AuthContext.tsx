"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  fetchSignInMethodsForEmail,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  OAuthProvider,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithPopup,
  signOut as firebaseSignOut,
  type AuthCredential,
  type User as FirebaseUser,
} from "firebase/auth";
import type { FirebaseError } from "firebase/app";
import {
  getFirebaseAuth,
  getFirebaseDb,
  googleProvider,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";
import { clearAllLocalCaches } from "@/lib/firebase/realtime";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { readCsrfCookieToken } from "@/lib/api-client";
import type { RoleAssignment, UserRole } from "@/types/domain";

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  authTime?: number;
  mfaEnabled?: boolean;
  mfaVerified?: boolean;
  mfaRequired?: boolean;
  mfaEnrollmentRequired?: boolean;
  linkedProviders?: string[];
}

export interface PendingCredentialLink {
  email: string;
  providerId: string;
  existingMethods: string[];
  credential: AuthCredential;
}

export class AccountLinkRequiredError extends Error {
  pendingLink: PendingCredentialLink;

  constructor(pendingLink: PendingCredentialLink) {
    super(
      `An account already exists for ${pendingLink.email} with another sign-in method. Sign in using Email OTP below to access your existing account${pendingLink.providerId ? " and link Google automatically" : ""}.`
    );
    this.name = "AccountLinkRequiredError";
    this.pendingLink = pendingLink;
  }
}

interface AuthContextValue {
  user: SessionUser | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  authError: string | null;
  firebaseConfigured: boolean;
  pendingLink: PendingCredentialLink | null;
  clearPendingLink: () => void;
  clearAuthError: () => void;
  requestEmailOtp: (
    email: string,
    botMeta?: {
      captchaToken?: string;
      organizationUrl?: string;
      formStartedAt?: number;
    }
  ) => Promise<{ retryAfterSeconds?: number; expiresInSeconds?: number }>;
  verifyEmailOtp: (
    email: string,
    otp: string,
    displayName?: string
  ) => Promise<{ user: SessionUser; redirectTo: string }>;
  signInWithGoogle: () => Promise<{ user: SessionUser; redirectTo: string }>;
  linkGoogleToCurrentUser: () => Promise<SessionUser | null>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<SessionUser | null>;
  getDashboardPath: (role?: UserRole) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getDashboardPathForRole(role?: UserRole): string {
  if (role === "admin") return "/admin";
  if (role === "member") return "/member";
  return "/client";
}

export function getPostLoginPathForRole(role?: UserRole): string {
  if (role === "admin") return "/admin";
  if (role === "member") return "/member";
  return "/#services";
}

function getProviderIds(fbUser: FirebaseUser): string[] {
  const ids = fbUser.providerData
    .map((p) => p.providerId)
    .filter((id): id is string => Boolean(id && id !== "password"));
  return ids.length > 0 ? ids : ["email-otp"];
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init?.headers);
  const method = (init?.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    const csrf = readCsrfCookieToken();
    if (csrf && !headers.has("x-csrf-token")) {
      headers.set("x-csrf-token", csrf);
    }
  }
  try {
    return await fetch(url, {
      ...(init || {}),
      credentials: init?.credentials ?? "same-origin",
      headers,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [pendingLink, setPendingLink] = useState<PendingCredentialLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authActionBusy, setAuthActionBusy] = useState(false);
  const manualAuthInProgressRef = useRef(false);
  const lastRoleRef = useRef<UserRole | null>(null);
  const firebaseConfigured = isFirebaseClientConfigured();

  const clearPendingLink = useCallback(() => setPendingLink(null), []);
  const clearAuthError = useCallback(() => setAuthError(null), []);

  const resolveRoleFromClientFirestore = useCallback(
    async (email: string): Promise<UserRole | null> => {
      const db = getFirebaseDb();
      if (!db || !email) return null;
      try {
        const snap = await withTimeout(
          getDoc(doc(db, "role_assignments", email)),
          4000,
          "Role lookup timed out."
        );
        if (snap.exists()) {
          const data = snap.data() as Partial<RoleAssignment>;
          if (
            data.active !== false &&
            (data.role === "admin" ||
              data.role === "member" ||
              data.role === "client")
          ) {
            return data.role;
          }
        }
        return "client";
      } catch {
        return null;
      }
    },
    []
  );

  const syncWithBackend = useCallback(
    async (fbUser: FirebaseUser, forceRefresh: boolean = false) => {
      const normalizedEmail = (fbUser.email || "").trim().toLowerCase();
      try {
        const idToken = await withTimeout(
          fbUser.getIdToken(forceRefresh),
          6000,
          "Authentication token check timed out."
        );
        const res = await fetchWithTimeout(
          "/api/auth/session",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken }),
          },
          7000
        );

        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.user) {
          const syncedUser: SessionUser = {
            ...(data.user as SessionUser),
            linkedProviders: getProviderIds(fbUser),
          };
          setAuthError(null);
          setUser(syncedUser);
          lastRoleRef.current = syncedUser.role;
          return {
            user: syncedUser,
            redirectTo:
              (data.redirectTo as string) ||
              getPostLoginPathForRole(syncedUser.role),
          };
        }

        if (res.status === 503 || res.status >= 500) {
          const role = await resolveRoleFromClientFirestore(normalizedEmail);
          if (role) {
            const fallbackUser: SessionUser = {
              uid: fbUser.uid,
              email: normalizedEmail,
              displayName:
                fbUser.displayName || normalizedEmail.split("@")[0] || "User",
              photoURL: fbUser.photoURL || "",
              role,
              linkedProviders: getProviderIds(fbUser),
            };
            setAuthError(null);
            setUser(fallbackUser);
            lastRoleRef.current = role;
            return {
              user: fallbackUser,
              redirectTo: getPostLoginPathForRole(role),
            };
          }
        }

        throw new Error(data?.error || "Unable to verify workspace permissions.");
      } catch (err) {
        const isNetworkOrTimeout =
          err instanceof TypeError ||
          (err instanceof Error &&
            (err.name === "AbortError" ||
              err.name === "TimeoutError" ||
              err.message.toLowerCase().includes("timed out")));

        if (isNetworkOrTimeout) {
          const role = await resolveRoleFromClientFirestore(normalizedEmail);
          if (role) {
            const fallbackUser: SessionUser = {
              uid: fbUser.uid,
              email: normalizedEmail,
              displayName:
                fbUser.displayName || normalizedEmail.split("@")[0] || "User",
              photoURL: fbUser.photoURL || "",
              role,
              linkedProviders: getProviderIds(fbUser),
            };
            setAuthError(null);
            setUser(fallbackUser);
            lastRoleRef.current = role;
            return {
              user: fallbackUser,
              redirectTo: getPostLoginPathForRole(role),
            };
          }
        }
        throw err;
      }
    },
    [resolveRoleFromClientFirestore]
  );

  const checkServerCookieSession = useCallback(async (): Promise<SessionUser | null> => {
    try {
      const res = await fetchWithTimeout("/api/auth/session", undefined, 4500);
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      if (data?.authenticated && data.user) {
        const sessionUser = data.user as SessionUser;
        setAuthError(null);
        setUser(sessionUser);
        lastRoleRef.current = sessionUser.role;
        return sessionUser;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<SessionUser | null> => {
    setAuthError(null);
    const auth = getFirebaseAuth();
    if (auth?.currentUser) {
      try {
        const result = await syncWithBackend(auth.currentUser, true);
        return result.user;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Permission check failed.";
        setAuthError(msg);
        return null;
      }
    }

    const res = await fetchWithTimeout("/api/auth/session", undefined, 5000);
    const data = await res.json().catch(() => ({}));
    if (data?.authenticated && data.user) {
      setUser(data.user as SessionUser);
      setAuthError(null);
      return data.user as SessionUser;
    }

    setUser(null);
    return null;
  }, [syncWithBackend]);

  useEffect(() => {
    let active = true;
    const auth = getFirebaseAuth();

    const finishLoading = () => {
      if (active) setLoading(false);
    };

    if (!auth) {
      void checkServerCookieSession().finally(finishLoading);
      return () => {
        active = false;
      };
    }

    let authResolved = false;
    const guardTimer = window.setTimeout(() => {
      if (!active || authResolved) return;
      void checkServerCookieSession().then((cookieUser) => {
        if (!active || authResolved) return;
        if (!cookieUser) {
          setUser(null);
          setAuthError(
            "Workspace verification took too long. Please retry or sign in again."
          );
        }
        finishLoading();
      });
    }, 6500);

    const unsubscribe = onAuthStateChanged(
      auth,
      async (fbUser) => {
        authResolved = true;
        window.clearTimeout(guardTimer);
        if (!active) return;

        setFirebaseUser(fbUser);
        if (!fbUser) {
          const cookieUser = await checkServerCookieSession();
          if (!active) return;
          if (!cookieUser) {
            setUser(null);
            lastRoleRef.current = null;
          }
          finishLoading();
          return;
        }

        if (manualAuthInProgressRef.current) {
          finishLoading();
          return;
        }

        try {
          const result = await syncWithBackend(fbUser, false);
          if (!active) return;
          lastRoleRef.current = result.user.role;
          setAuthError(null);
        } catch (err) {
          if (!active) return;
          const cookieUser = await checkServerCookieSession();
          if (!active) return;
          if (!cookieUser) {
            setUser(null);
            setAuthError(
              err instanceof Error
                ? err.message
                : "Failed to verify workspace permissions."
            );
          }
        } finally {
          finishLoading();
        }
      },
      (err) => {
        authResolved = true;
        window.clearTimeout(guardTimer);
        if (!active) return;
        setAuthError(
          err instanceof Error ? err.message : "Authentication check failed."
        );
        finishLoading();
      }
    );

    return () => {
      active = false;
      window.clearTimeout(guardTimer);
      unsubscribe();
    };
  }, [syncWithBackend, checkServerCookieSession]);

  const currentUserEmail = (firebaseUser?.email || user?.email || "")
    .trim()
    .toLowerCase();

  useEffect(() => {
    const db = getFirebaseDb();
    if (!db || !firebaseUser || !currentUserEmail) return;

    const unsubRole = onSnapshot(
      doc(db, "role_assignments", currentUserEmail),
      (snap) => {
        const resolvedRole: UserRole = (() => {
          if (!snap.exists()) return "client";
          const data = snap.data() as Partial<RoleAssignment>;
          return data.active !== false &&
            (data.role === "admin" ||
              data.role === "member" ||
              data.role === "client")
            ? data.role
            : "client";
        })();

        const data = snap.exists() ? (snap.data() as Partial<RoleAssignment>) : null;
        const providers = getProviderIds(firebaseUser);

        setUser((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            role: resolvedRole,
            displayName: data?.name || prev.displayName,
            linkedProviders: providers,
          };
        });

        if (lastRoleRef.current !== null && lastRoleRef.current !== resolvedRole) {
          lastRoleRef.current = resolvedRole;
          void syncWithBackend(firebaseUser).catch(() => {});
        } else {
          lastRoleRef.current = resolvedRole;
        }
      },
      () => {
        // Ignore permission-denied if Firestore rules have not been deployed yet
      }
    );

    return () => {
      unsubRole();
    };
  }, [firebaseUser, currentUserEmail, syncWithBackend]);

  const requestEmailOtp = useCallback(
    async (
      email: string,
      botMeta?: {
        captchaToken?: string;
        organizationUrl?: string;
        formStartedAt?: number;
      }
    ) => {
      const csrf = readCsrfCookieToken();
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          ...(botMeta?.captchaToken ? { captchaToken: botMeta.captchaToken } : {}),
          ...(botMeta?.organizationUrl ? { organizationUrl: botMeta.organizationUrl } : {}),
          ...(typeof botMeta?.formStartedAt === "number"
            ? { formStartedAt: botMeta.formStartedAt }
            : {}),
        }),
      });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Failed to send OTP email.");
    }
    return {
      retryAfterSeconds: Number(data.retryAfterSeconds ?? 30),
      expiresInSeconds: Number(data.expiresInSeconds ?? 30),
    };
  }, []);

  const verifyEmailOtp = useCallback(
    async (email: string, otp: string, displayName?: string) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error("Firebase Client SDK is not configured in .env.local.");
      }

      const normalizedEmail = email.trim().toLowerCase();
      manualAuthInProgressRef.current = true;
      setAuthActionBusy(true);

      try {
        const csrf = readCsrfCookieToken();
        const res = await fetch("/api/auth/otp/verify", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            ...(csrf ? { "x-csrf-token": csrf } : {}),
          },
          body: JSON.stringify({
            email: normalizedEmail,
            otp: otp.trim(),
            displayName: displayName?.trim() || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.customToken) {
          throw new Error(data.error || "Failed to verify Email OTP.");
        }

        const cred = await signInWithCustomToken(auth, String(data.customToken));

        if (pendingLink && pendingLink.email === normalizedEmail) {
          try {
            const linked = await linkWithCredential(
              cred.user,
              pendingLink.credential
            );
            setPendingLink(null);
            return await syncWithBackend(linked.user);
          } catch {
            setPendingLink(null);
          }
        }

        return await syncWithBackend(cred.user);
      } finally {
        manualAuthInProgressRef.current = false;
        setAuthActionBusy(false);
      }
    },
    [pendingLink, syncWithBackend]
  );

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error("Firebase Client SDK is not configured in .env.local.");
    }
    manualAuthInProgressRef.current = true;
    setAuthActionBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setPendingLink(null);
      return await syncWithBackend(cred.user);
    } catch (err) {
      const fbErr = err as FirebaseError & { customData?: { email?: string } };
      if (fbErr?.code === "auth/account-exists-with-different-credential") {
        const credential =
          GoogleAuthProvider.credentialFromError(fbErr) ||
          OAuthProvider.credentialFromError(fbErr);
        const existingEmail = String(fbErr.customData?.email || "")
          .trim()
          .toLowerCase();

        if (credential && existingEmail) {
          const existingMethods = await fetchSignInMethodsForEmail(
            auth,
            existingEmail
          ).catch(() => [] as string[]);

          const pending: PendingCredentialLink = {
            email: existingEmail,
            providerId: credential.providerId || "google.com",
            existingMethods,
            credential,
          };
          setPendingLink(pending);
          throw new AccountLinkRequiredError(pending);
        }
      }
      throw err;
    } finally {
      manualAuthInProgressRef.current = false;
      setAuthActionBusy(false);
    }
  }, [syncWithBackend]);

  const linkGoogleToCurrentUser = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) {
      throw new Error("Please sign in first before linking Google.");
    }
    const res = await linkWithPopup(auth.currentUser, googleProvider);
    const synced = await syncWithBackend(res.user);
    return synced.user;
  }, [syncWithBackend]);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    clearAllLocalCaches();
    const csrf = readCsrfCookieToken();
    await Promise.allSettled([
      fetch("/api/auth/session", {
        method: "DELETE",
        credentials: "same-origin",
        headers: csrf ? { "x-csrf-token": csrf } : undefined,
      }),
      auth ? firebaseSignOut(auth) : Promise.resolve(),
    ]);
    setUser(null);
    setFirebaseUser(null);
    setPendingLink(null);
    lastRoleRef.current = null;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      firebaseUser,
      loading: loading || authActionBusy,
      authError,
      firebaseConfigured,
      pendingLink,
      clearPendingLink,
      clearAuthError,
      requestEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      linkGoogleToCurrentUser,
      signOut,
      refreshSession,
      getDashboardPath: getDashboardPathForRole,
    }),
    [
      user,
      firebaseUser,
      loading,
      authActionBusy,
      authError,
      firebaseConfigured,
      pendingLink,
      clearPendingLink,
      clearAuthError,
      requestEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      linkGoogleToCurrentUser,
      signOut,
      refreshSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
