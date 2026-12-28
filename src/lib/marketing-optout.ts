import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { getOtpPepperSecret } from "./auth-otp.ts";
import { timingSafeTokenEqual } from "./security-csrf.ts";
import { isValidEmailAddress } from "./validation-core.ts";

function getUnsubscribeHmacKey(): Buffer {
  return crypto
    .createHmac("sha256", getOtpPepperSecret())
    .update("omniforge-marketing-optout-v1")
    .digest();
}

export function getEmailPreferenceDocId(email: string): string {
  return crypto
    .createHash("sha256")
    .update(`pref:${email.trim().toLowerCase()}`)
    .digest("hex");
}

export function createUnsubscribeToken(email: string): string {
  const normalized = email.trim().toLowerCase();
  const payload = Buffer.from(normalized, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getUnsubscribeHmacKey())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): string | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getUnsubscribeHmacKey())
    .update(payload)
    .digest("base64url");
  if (!timingSafeTokenEqual(sig, expectedSig)) {
    return null;
  }

  try {
    const email = Buffer.from(payload, "base64url").toString("utf8").trim().toLowerCase();
    return isValidEmailAddress(email) ? email : null;
  } catch {
    return null;
  }
}

export function maskEmailAddress(email: string): string {
  const clean = email.trim().toLowerCase();
  const [local = "", domain = ""] = clean.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}${"*".repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export async function setMarketingOptOut(
  db: Firestore,
  email: string,
  optedOut: boolean
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailAddress(normalized)) return;

  const docId = getEmailPreferenceDocId(normalized);
  await db.collection("email_preferences").doc(docId).set(
    {
      email: normalized,
      marketingOptOut: Boolean(optedOut),
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function filterOutOptedOutEmails(
  db: Firestore,
  emails: string[]
): Promise<string[]> {
  const unique = Array.from(
    new Set(
      emails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => isValidEmailAddress(e))
    )
  );
  if (unique.length === 0) return [];

  const refs = unique.map((email) =>
    db.collection("email_preferences").doc(getEmailPreferenceDocId(email))
  );

  // Batch getAll in chunks of 100 docs
  const optedOutSet = new Set<string>();
  for (let i = 0; i < refs.length; i += 100) {
    const chunk = refs.slice(i, i + 100);
    const snaps = await db.getAll(...chunk);
    snaps.forEach((snap, idx) => {
      if (snap.exists && snap.data()?.marketingOptOut === true) {
        const email = unique[i + idx];
        if (email) optedOutSet.add(email);
      }
    });
  }

  return unique.filter((email) => !optedOutSet.has(email));
}
