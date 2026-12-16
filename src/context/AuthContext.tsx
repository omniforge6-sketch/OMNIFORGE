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
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import type { RoleAssignment, UserRole } from "@/types/domain";

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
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
  firebaseConfigured: boolean;
  pendingLink: PendingCredentialLink | null;
  clearPendingLink: () => void;
  requestEmailOtp: (
    email: string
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [pendingLink, setPendingLink] = useState<PendingCredentialLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [authActionBusy, setAuthActionBusy] = useState(false);
  const manualAuthInProgressRef = useRef(false);
  const lastRoleRef = useRef<UserRole | null>(null);
  const firebaseConfigured = isFirebaseClientConfigured();

  const clearPendingLink = useCallback(() => setPendingLink(null), []);

  const resolveRoleFromClientFirestore = useCallback(
    async (email: string): Promise<UserRole> => {
      const db = getFirebaseDb();
      if (!db || !email) return "client";
      try {
        const snap = await getDoc(doc(db, "role_assignments", email));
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
      } catch {
        // Ignore if rules block client read
      }
      return "client";
    },
    []
  );

  const syncWithBackend = useCallback(
    async (fbUser: FirebaseUser) => {
      const normalizedEmail = (fbUser.email || "").trim().toLowerCase();
      try {
        const idToken = await fbUser.getIdToken(true);
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
        });

        const data = await res.json();
        if (res.ok && data?.user) {
          const syncedUser: SessionUser = {
            ...(data.user as SessionUser),
            linkedProviders: getProviderIds(fbUser),
          };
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
          const fallbackUser: SessionUser = {
            uid: fbUser.uid,
            email: normalizedEmail,
            displayName:
              fbUser.displayName || normalizedEmail.split("@")[0] || "User",
            photoURL: fbUser.photoURL || "",
            role,
            linkedProviders: getProviderIds(fbUser),
          };
          setUser(fallbackUser);
          lastRoleRef.current = role;
          return {
            user: fallbackUser,
            redirectTo: getPostLoginPathForRole(role),
          };
        }

        throw new Error(data?.error || "Unable to verify user role.");
      } catch (err) {
        if (err instanceof TypeError) {
          const role = await resolveRoleFromClientFirestore(normalizedEmail);
          const fallbackUser: SessionUser = {
            uid: fbUser.uid,
            email: normalizedEmail,
            displayName:
              fbUser.displayName || normalizedEmail.split("@")[0] || "User",
            photoURL: fbUser.photoURL || "",
            role,
            linkedProviders: getProviderIds(fbUser),
          };
          setUser(fallbackUser);
          lastRoleRef.current = role;
          return {
            user: fallbackUser,
            redirectTo: getPostLoginPathForRole(role),
          };
        }
        throw err;
      }
    },
    [resolveRoleFromClientFirestore]
  );

  const refreshSession = useCallback(async (): Promise<SessionUser | null> => {
    const auth = getFirebaseAuth();
    if (auth?.currentUser) {
      const result = await syncWithBackend(auth.currentUser);
      return result.user;
    }

    const res = await fetch("/api/auth/session");
    const data = await res.json();
    if (data?.authenticated && data.user) {
      setUser(data.user as SessionUser);
      return data.user as SessionUser;
    }

    setUser(null);
    return null;
  }, [syncWithBackend]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUser(null);
        lastRoleRef.current = null;
        setLoading(false);
        return;
      }

      if (manualAuthInProgressRef.current) {
        setLoading(false);
        return;
      }

      try {
        const result = await syncWithBackend(fbUser);
        lastRoleRef.current = result.user.role;
      } catch {
        setUser({
          uid: fbUser.uid,
          email: (fbUser.email || "").toLowerCase(),
          displayName: fbUser.displayName || fbUser.email?.split("@")[0] || "User",
          photoURL: fbUser.photoURL || "",
          role: "client",
          linkedProviders: getProviderIds(fbUser),
        });
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncWithBackend]);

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

  const requestEmailOtp = useCallback(async (email: string) => {
    const res = await fetch("/api/auth/otp/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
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
        const res = await fetch("/api/auth/otp/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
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
    await Promise.allSettled([
      fetch("/api/auth/session", { method: "DELETE" }),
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
      firebaseConfigured,
      pendingLink,
      clearPendingLink,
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
      firebaseConfigured,
      pendingLink,
      clearPendingLink,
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
