"use client";

import { getFirebaseAuth } from "@/lib/firebase/client";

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

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(
    init.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  const auth = getFirebaseAuth();

  if (auth) {
    try {
      await withTimeout(auth.authStateReady(), 3500);
      const currentUser = auth.currentUser;
      if (currentUser) {
        const token = await withTimeout(currentUser.getIdToken(), 4000);
        headers.set("Authorization", `Bearer ${token}`);
      }
    } catch {
      // Fall back cleanly to HTTP-only session cookie
    }
  }

  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(input, {
    ...init,
    credentials: init.credentials ?? "same-origin",
    headers,
  });
}
