"use client";

import { getFirebaseAuth } from "@/lib/firebase/client";

const CSRF_COOKIE_NAME = "omniforge_csrf";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

let sharedTokenPromise: Promise<string | null> | null = null;
const inFlightGetRequests = new Map<string, Promise<Response>>();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error("Auth state check timed out.")),
      ms
    );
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

export function readCsrfCookieToken(): string {
  if (typeof document === "undefined") return "";
  const pairs = document.cookie.split(";");
  for (const part of pairs) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${CSRF_COOKIE_NAME}=`)) {
      return decodeURIComponent(trimmed.slice(CSRF_COOKIE_NAME.length + 1));
    }
  }
  return "";
}

async function resolveCurrentBearerToken(): Promise<string | null> {
  if (sharedTokenPromise) return sharedTokenPromise;

  sharedTokenPromise = (async () => {
    const auth = getFirebaseAuth();
    if (!auth) return null;
    try {
      await withTimeout(auth.authStateReady(), 3500);
      const currentUser = auth.currentUser;
      if (!currentUser) return null;
      return await withTimeout(currentUser.getIdToken(), 4000);
    } catch {
      return null;
    } finally {
      sharedTokenPromise = null;
    }
  })();

  return sharedTokenPromise;
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(
    init.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  const method = (
    init.method ?? (input instanceof Request ? input.method : "GET")
  ).toUpperCase();

  const token = await resolveCurrentBearerToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (UNSAFE_METHODS.has(method)) {
    const csrfToken = readCsrfCookieToken();
    if (csrfToken && !headers.has("x-csrf-token")) {
      headers.set("x-csrf-token", csrfToken);
    }
  }

  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const requestUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const canDedupeGet =
    method === "GET" &&
    !init.signal &&
    !init.cache &&
    !(input instanceof Request);

  if (canDedupeGet) {
    const authScope = token ? token.slice(-16) : "anon";
    const key = `${authScope}:${requestUrl}`;
    const existing = inFlightGetRequests.get(key);
    if (existing) {
      const sharedRes = await existing;
      return sharedRes.clone();
    }

    const networkPromise = fetch(input, {
      ...init,
      credentials: init.credentials ?? "same-origin",
      headers,
    }).finally(() => {
      inFlightGetRequests.delete(key);
    });

    inFlightGetRequests.set(key, networkPromise);
    const response = await networkPromise;
    return response.clone();
  }

  return fetch(input, {
    ...init,
    credentials: init.credentials ?? "same-origin",
    headers,
  });
}
