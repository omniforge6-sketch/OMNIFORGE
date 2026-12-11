"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  getFirebaseAuth,
  getFirebaseDb,
  googleProvider,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import type { AppUser, RoleAssignment, UserRole } from "@/types/domain";

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
}

interface AuthContextValue {
  user: SessionUser | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  firebaseConfigured: boolean;
  signInWithEmail: (
    email: string,
    password: string
  ) => Promise<{ user: SessionUser; redirectTo: string }>;
  signUpWithEmail: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ user: SessionUser; redirectTo: string }>;
  signInWithGoogle: () => Promise<{ user: SessionUser; redirectTo: string }>;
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const firebaseConfigured = isFirebaseClientConfigured();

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
          const syncedUser = data.user as SessionUser;
          setUser(syncedUser);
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
          };
          setUser(fallbackUser);
          return {
            user: fallbackUser,
            redirectTo: getPostLoginPathForRole(role),
          };
        }

        throw new Error(data?.error || "Unable to verify user role.");
      } catch (err) {
        if (err instanceof TypeError) {
          // Network/transient error after Firebase Auth succeeded
          const role = await resolveRoleFromClientFirestore(normalizedEmail);
          const fallbackUser: SessionUser = {
            uid: fbUser.uid,
            email: normalizedEmail,
            displayName:
              fbUser.displayName || normalizedEmail.split("@")[0] || "User",
            photoURL: fbUser.photoURL || "",
            role,
          };
          setUser(fallbackUser);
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
        setLoading(false);
        return;
      }

      try {
        await syncWithBackend(fbUser);
      } catch {
        // Fallback so UI doesn't crash if Admin SDK isn't configured yet
        setUser({
          uid: fbUser.uid,
          email: (fbUser.email || "").toLowerCase(),
          displayName: fbUser.displayName || fbUser.email?.split("@")[0] || "User",
          photoURL: fbUser.photoURL || "",
          role: "client",
        });
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncWithBackend]);

  // Real-time Firestore onSnapshot listeners for the signed-in user's role & profile
  useEffect(() => {
    const db = getFirebaseDb();
    const email = firebaseUser?.email?.trim().toLowerCase();
    if (!db || !firebaseUser || !email) return;

    const unsubRole = onSnapshot(
      doc(db, "role_assignments", email),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<RoleAssignment>;
        const resolvedRole: UserRole =
          data.active !== false &&
          (data.role === "admin" ||
            data.role === "member" ||
            data.role === "client")
            ? data.role
            : "client";

        setUser((prev) => {
          if (!prev) return prev;
          if (prev.role !== resolvedRole) {
            void syncWithBackend(firebaseUser).catch(() => {});
          }
          return {
            ...prev,
            role: resolvedRole,
            displayName: data.name || prev.displayName,
          };
        });
      },
      () => {
        // Ignore permission-denied if Firestore rules have not been deployed yet
      }
    );

    const unsubUser = onSnapshot(
      doc(db, "users", firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<AppUser>;
        setUser((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            displayName: data.displayName || prev.displayName,
            photoURL: data.photoURL || prev.photoURL,
            role:
              data.role === "admin" ||
              data.role === "member" ||
              data.role === "client"
                ? data.role
                : prev.role,
          };
        });
      },
      () => {
        // Ignore permission-denied if Firestore rules have not been deployed yet
      }
    );

    return () => {
      unsubRole();
      unsubUser();
    };
  }, [firebaseUser, syncWithBackend]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error("Firebase Client SDK is not configured in .env.local.");
      }
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      return syncWithBackend(cred.user);
    },
    [syncWithBackend]
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error("Firebase Client SDK is not configured in .env.local.");
      }
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim() });
      }
      return syncWithBackend(cred.user);
    },
    [syncWithBackend]
  );

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error("Firebase Client SDK is not configured in .env.local.");
    }
    const cred = await signInWithPopup(auth, googleProvider);
    return syncWithBackend(cred.user);
  }, [syncWithBackend]);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) {
      await firebaseSignOut(auth);
    }
    await fetch("/api/auth/session", { method: "DELETE" });
    setUser(null);
    setFirebaseUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      firebaseUser,
      loading,
      firebaseConfigured,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOut,
      refreshSession,
      getDashboardPath: getDashboardPathForRole,
    }),
    [
      user,
      firebaseUser,
      loading,
      firebaseConfigured,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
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
