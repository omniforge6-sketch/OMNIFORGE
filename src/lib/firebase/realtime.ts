"use client";

import {
  doc,
  onSnapshot,
  type DocumentData,
  type FirestoreError,
  type Query,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { DEFAULT_SITE_SETTINGS, DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import type {
  FeedbackItem,
  LeadItem,
  ProductItem,
  ProjectItem,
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

export function normalizeService(raw: ServiceItem): ServiceItem {
  return {
    ...raw,
    deliverables: Array.isArray(raw.deliverables) ? raw.deliverables : [],
  };
}

export function normalizeProject(raw: ProjectItem): ProjectItem {
  return {
    ...raw,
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
    assignedMemberEmails: Array.isArray(raw.assignedMemberEmails)
      ? raw.assignedMemberEmails
      : [],
  };
}

export function normalizeFeedback(raw: FeedbackItem): FeedbackItem {
  return {
    ...raw,
    rating: Number(raw.rating) || 5,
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
  return [...list].sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}
