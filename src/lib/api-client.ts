"use client";

import { getFirebaseAuth } from "@/lib/firebase/client";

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
      await auth.authStateReady();
      const currentUser = auth.currentUser;
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.set("Authorization", `Bearer ${token}`);
      }
    } catch {
      // Fall back to HTTP-only session cookie
    }
  }

  if (
    typeof init.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
