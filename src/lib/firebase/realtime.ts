"use client";

import {
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  limit,
  onSnapshot,
  query as firestoreQuery,
  startAfter,
  type DocumentData,
  type FirestoreError,
  type Query,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { DEFAULT_SITE_SETTINGS, DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import { sanitizeSiteTheme } from "@/lib/design-studio/theme-presets";
import { sanitizePaymentSettings } from "@/lib/payment";
import type {
  DeliverableSubmission,
  FeedbackItem,
  LeadItem,
  ProductItem,
  ProjectItem,
  ProjectMessageItem,
  ServiceItem,
  SiteSettings,
} from "@/types/domain";

export function normalizeFirestoreData<T>(value: unknown): T {
  if (value === null || value === undefined) return value as T;
  if (value instanceof Date) return value.toISOString() as T;
  if (
    typeof value === "object" &&
    "toDate" in (value as Record<string, unknown>) &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString() as T;
    } catch {
      return new Date().toISOString() as T;
    }
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeFirestoreData(item)) as T;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = normalizeFirestoreData(val);
      }
    }
    return out as T;
  }
  return value as T;
}

export function subscribeQuery<T>(
  q: Query<DocumentData>,
  onData: (items: T[]) => void,
  onError?: (err: FirestoreError) => void
): Unsubscribe {
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) => ({
        ...normalizeFirestoreData<Record<string, unknown>>(docSnap.data()),
        id: docSnap.id,
      })) as T[];
      onData(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeDoc<T>(
  collectionName: string,
  docId: string,
  onData: (item: T | null) => void,
  onError?: (err: FirestoreError) => void
): Unsubscribe {
  const db = getFirebaseDb();
  if (!db) return () => {};
  return onSnapshot(
    doc(db, collectionName, docId),
    (docSnap) => {
      if (!docSnap.exists()) {
        onData(null);
        return;
      }
      onData({
        ...normalizeFirestoreData<Record<string, unknown>>(docSnap.data()),
        id: docSnap.id,
      } as T);
    },
    (err) => {
      onError?.(err);
    }
  );
}

interface DedupedStreamEntry<T> {
  unsub: Unsubscribe;
  latest?: T[];
  lastError?: FirestoreError;
  callbacks: Set<(items: T[]) => void>;
  errorCallbacks: Set<(err: FirestoreError) => void>;
}

const activeStreams = new Map<string, DedupedStreamEntry<unknown>>();

/**
 * Shared real-time listener registry: avoids duplicate onSnapshot streams
 * across React StrictMode mounts or sibling components watching the same query.
 */
export function subscribeQueryDeduped<T>(
  streamKey: string,
  q: Query<DocumentData>,
  onData: (items: T[]) => void,
  onError?: (err: FirestoreError) => void
): Unsubscribe {
  let entry = activeStreams.get(streamKey) as DedupedStreamEntry<T> | undefined;
  if (!entry) {
    const callbacks = new Set<(items: T[]) => void>();
    const errorCallbacks = new Set<(err: FirestoreError) => void>();
    const created: DedupedStreamEntry<T> = {
      unsub: () => {},
      callbacks,
      errorCallbacks,
    };
    activeStreams.set(streamKey, created as DedupedStreamEntry<unknown>);
    created.unsub = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) => ({
          ...normalizeFirestoreData<Record<string, unknown>>(docSnap.data()),
          id: docSnap.id,
        })) as T[];
        created.latest = items;
        created.lastError = undefined;
        callbacks.forEach((cb) => cb(items));
      },
      (err) => {
        created.lastError = err;
        // Evict failed stream so subsequent mounts don't attach to a dead listener
        if (activeStreams.get(streamKey) === (created as DedupedStreamEntry<unknown>)) {
          activeStreams.delete(streamKey);
        }
        errorCallbacks.forEach((cb) => cb(err));
      }
    );
    entry = created;
  }

  entry.callbacks.add(onData);
  if (onError) entry.errorCallbacks.add(onError);
  if (entry.latest !== undefined) {
    onData(entry.latest);
  } else if (entry.lastError && onError) {
    onError(entry.lastError);
  }

  return () => {
    const current = activeStreams.get(streamKey) as
      | DedupedStreamEntry<T>
      | undefined;
    if (!current) return;
    current.callbacks.delete(onData);
    if (onError) current.errorCallbacks.delete(onError);
    if (current.callbacks.size === 0) {
      current.unsub();
      activeStreams.delete(streamKey);
    }
  };
}

/**
 * Fetches static/catalog documents using TTL-respecting sessionStorage fast path,
 * then network getDocs/getDocsFromServer, falling back to IndexedDB cache only on offline error.
 */
export async function fetchQueryCachedFirst<T>(
  q: Query<DocumentData>,
  cacheKey: string,
  options: { maxAgeMs?: number; forceServer?: boolean } = {}
): Promise<T[]> {
  const { maxAgeMs = 120_000, forceServer = false } = options;

  if (!forceServer) {
    const sessionCached = readLocalCache<T[]>(cacheKey, maxAgeMs);
    if (sessionCached) return sessionCached;
  }

  try {
    const snap = forceServer ? await getDocsFromServer(q) : await getDocs(q);
    const items = snap.docs.map((docSnap) => ({
      ...normalizeFirestoreData<Record<string, unknown>>(docSnap.data()),
      id: docSnap.id,
    })) as T[];
    writeLocalCache(cacheKey, items);
    return items;
  } catch (err) {
    if (!forceServer) {
      try {
        const idbSnap = await getDocsFromCache(q);
        if (!idbSnap.empty) {
          return idbSnap.docs.map((docSnap) => ({
            ...normalizeFirestoreData<Record<string, unknown>>(docSnap.data()),
            id: docSnap.id,
          })) as T[];
        }
      } catch {
        // Ignore cache error and rethrow original
      }
    }
    throw err;
  }
}

/**
 * Fetches a single document with TTL sessionStorage cache, refreshing via server
 * and falling back to persistent IndexedDB cache if offline.
 */
export async function fetchDocCachedFirst<T>(
  collectionName: string,
  docId: string,
  cacheKey: string,
  options: { maxAgeMs?: number; forceServer?: boolean } = {}
): Promise<T | null> {
  const { maxAgeMs = 120_000, forceServer = false } = options;
  const db = getFirebaseDb();
  if (!db) return null;

  if (!forceServer) {
    const sessionHit = readLocalCache<T>(cacheKey, maxAgeMs);
    if (sessionHit) return sessionHit;
  }

  const ref = doc(db, collectionName, docId);
  try {
    const snap = forceServer ? await getDocFromServer(ref) : await getDoc(ref);
    if (!snap.exists()) return null;
    const val = {
      ...normalizeFirestoreData<Record<string, unknown>>(snap.data()),
      id: snap.id,
    } as T;
    writeLocalCache(cacheKey, val);
    return val;
  } catch (err) {
    if (!forceServer) {
      try {
        const idbSnap = await getDocFromCache(ref);
        if (idbSnap.exists()) {
          return {
            ...normalizeFirestoreData<Record<string, unknown>>(idbSnap.data()),
            id: idbSnap.id,
          } as T;
        }
      } catch {
        // Fall through
      }
    }
    throw err;
  }
}

/**
 * Cursor-based Firestore pagination using limit() and startAfter() so "Load More"
 * never re-reads already loaded documents.
 */
export async function fetchQueryWithCursor<T>(
  baseQuery: Query<DocumentData>,
  pageSize: number,
  cursorDoc?: QueryDocumentSnapshot<DocumentData> | null
): Promise<{
  items: T[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const paged = cursorDoc
    ? firestoreQuery(baseQuery, startAfter(cursorDoc), limit(pageSize))
    : firestoreQuery(baseQuery, limit(pageSize));
  const snap = await getDocs(paged);
  const items = snap.docs.map((docSnap) => ({
    ...normalizeFirestoreData<Record<string, unknown>>(docSnap.data()),
    id: docSnap.id,
  })) as T[];
  const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
  return {
    items,
    lastDoc,
    hasMore: snap.docs.length === pageSize,
  };
}

export function clearLocalCacheKeys(keys: string[]): void {
  if (typeof window === "undefined") return;
  try {
    for (const k of keys) {
      window.sessionStorage.removeItem(`${CACHE_PREFIX}${k}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function normalizeService(raw: ServiceItem): ServiceItem {
  return {
    ...raw,
    deliverables: Array.isArray(raw.deliverables) ? raw.deliverables : [],
    ...(Array.isArray(raw.detailGroups) ? { detailGroups: raw.detailGroups } : {}),
    images: Array.isArray(raw.images) ? raw.images : [],
  };
}

export function normalizeProject(raw: ProjectItem): ProjectItem {
  return {
    ...raw,
    status: raw.status || "completed",
    media: Array.isArray(raw.media) ? raw.media : [],
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    assignedMemberEmails: Array.isArray(raw.assignedMemberEmails)
      ? raw.assignedMemberEmails
      : [],
    progressNotes: Array.isArray(raw.progressNotes) ? raw.progressNotes : [],
  };
}

export function normalizeLead(raw: LeadItem): LeadItem {
  return {
    ...raw,
    serviceIds: Array.isArray(raw.serviceIds) ? raw.serviceIds : [],
    serviceTitles: Array.isArray(raw.serviceTitles) ? raw.serviceTitles : [],
    assignedAdminEmails: Array.isArray(raw.assignedAdminEmails)
      ? raw.assignedAdminEmails
      : [],
    assignedMemberEmails: Array.isArray(raw.assignedMemberEmails)
      ? raw.assignedMemberEmails
      : [],
  };
}

export function normalizeDeliverable(
  raw: DeliverableSubmission
): DeliverableSubmission {
  return {
    ...raw,
    assignedMemberEmails: Array.isArray(raw.assignedMemberEmails)
      ? raw.assignedMemberEmails
      : [],
    artifactUrls: Array.isArray(raw.artifactUrls) ? raw.artifactUrls : [],
  };
}

export function normalizeProjectMessage(
  raw: ProjectMessageItem
): ProjectMessageItem {
  return {
    ...raw,
    assignedAdminEmails: Array.isArray(raw.assignedAdminEmails)
      ? raw.assignedAdminEmails
      : [],
    assignedMemberEmails: Array.isArray(raw.assignedMemberEmails)
      ? raw.assignedMemberEmails
      : [],
  };
}

export function sortByCreatedAsc<T extends { createdAt?: string }>(
  list: T[]
): T[] {
  return [...list].sort((a, b) => {
    const ca = String(a.createdAt || "");
    const cb = String(b.createdAt || "");
    return ca < cb ? -1 : ca > cb ? 1 : 0;
  });
}

const CACHE_PREFIX = "omniforge_cache_v1_";

export function readLocalCache<T>(key: string, maxAgeMs = 120_000): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts: number; data: T };
    if (!parsed || typeof parsed.ts !== "number") return null;
    if (Date.now() - parsed.ts > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeLocalCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({ ts: Date.now(), data })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllLocalCaches(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

export function normalizeFeedback(raw: FeedbackItem): FeedbackItem {
  const num = Number(raw.rating);
  const rating = Number.isFinite(num) ? Math.min(5, Math.max(1, Math.round(num))) : 5;
  return {
    ...raw,
    rating,
  };
}

export function normalizeSiteSettings(
  raw: Partial<SiteSettings> | null
): SiteSettings {
  if (!raw) return DEFAULT_SITE_SETTINGS;
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...raw,
    notificationEmails: Array.isArray(raw.notificationEmails)
      ? raw.notificationEmails
      : [],
    clientLogos: Array.isArray(raw.clientLogos) ? raw.clientLogos : [],
    socialLinks: Array.isArray(raw.socialLinks)
      ? raw.socialLinks
      : DEFAULT_SOCIAL_LINKS,
    theme: sanitizeSiteTheme(raw.theme),
    payment: sanitizePaymentSettings(raw.payment),
  };
}

export function sortServices(list: ServiceItem[]): ServiceItem[] {
  return [...list].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

export function normalizeProduct(raw: ProductItem): ProductItem {
  return {
    ...raw,
    images: Array.isArray(raw.images) ? raw.images : [],
    specs: Array.isArray(raw.specs) ? raw.specs : [],
    model3dUrl: raw.model3dUrl || "",
  };
}

export function sortProducts(list: ProductItem[]): ProductItem[] {
  return [...list].sort((a, b) => {
    const orderDiff = (a.order ?? 999) - (b.order ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
}

export function sortByCreatedDesc<T extends { createdAt?: string }>(
  list: T[]
): T[] {
  return [...list].sort((a, b) => {
    const ca = String(a.createdAt || "");
    const cb = String(b.createdAt || "");
    return cb < ca ? -1 : cb > ca ? 1 : 0;
  });
}
