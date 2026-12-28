import crypto from "node:crypto";

export const OTP_TTL_SECONDS = 30;
export const OTP_COOLDOWN_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 5;

const globalPepper = globalThis as typeof globalThis & {
  __omniforgeEphemeralOtpSecret?: string;
  __omniforgeWarnedMissingPepper?: boolean;
};

export function getLegacyFirebaseDerivedPepperSecret(): string | null {
  const firebasePriv = (process.env.FIREBASE_PRIVATE_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const firebaseJson = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const material = firebasePriv || firebaseJson;
  if (material && !material.includes("YOUR_PRIVATE_KEY_HERE")) {
    return crypto
      .createHmac("sha256", "omniforge-otp-pepper-v1")
      .update(material)
      .digest("hex");
  }
  return null;
}

/**
 * Derives the server-side OTP HMAC pepper from `OTP_HMAC_SECRET` (preferred),
 * or deterministically derives a domain-separated key from the server private key.
 * Pure Node crypto ensures offline DB snapshots cannot brute-force 6-digit OTP hashes.
 */
export function getOtpPepperSecret(): string {
  const configured = (process.env.OTP_HMAC_SECRET || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  if (configured && configured.length >= 16) {
    return configured;
  }

  if (
    process.env.NODE_ENV === "production" &&
    !globalPepper.__omniforgeWarnedMissingPepper
  ) {
    globalPepper.__omniforgeWarnedMissingPepper = true;
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "WARN",
        event: "otp_hmac_secret_not_configured",
        detail:
          "Set dedicated OTP_HMAC_SECRET (min 16 random chars) to decouple OTP/TOTP crypto from Firebase key rotation.",
      })
    );
  }

  const legacy = getLegacyFirebaseDerivedPepperSecret();
  if (legacy) {
    return legacy;
  }

  if (!globalPepper.__omniforgeEphemeralOtpSecret) {
    globalPepper.__omniforgeEphemeralOtpSecret = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalPepper.__omniforgeEphemeralOtpSecret;
}

export function getOtpChallengeId(normalizedEmail: string): string {
  return crypto
    .createHash("sha256")
    .update(normalizedEmail.trim().toLowerCase())
    .digest("hex");
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function generateOtpSalt(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function hashOtpCode(
  code: string,
  salt: string,
  email = "",
  purpose = "login"
): string {
  const cleanEmail = email.trim().toLowerCase();
  const key = `${getOtpPepperSecret()}:${salt}`;
  const payload = `${purpose}:${cleanEmail}:${code.trim()}`;
  return crypto.createHmac("sha256", key).update(payload).digest("hex");
}

export function verifyOtpHash(
  code: string,
  salt: string,
  expectedHex: string,
  email = "",
  purpose = "login"
): boolean {
  if (!code || !salt || !expectedHex) return false;
  try {
    const actual = Buffer.from(
      hashOtpCode(code, salt, email, purpose),
      "hex"
    );
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length === 0 || actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
