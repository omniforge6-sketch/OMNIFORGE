import crypto from "node:crypto";

export const OTP_TTL_SECONDS = 30;
export const OTP_COOLDOWN_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 5;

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

export function hashOtpCode(code: string, salt: string): string {
  return crypto
    .createHmac("sha256", salt)
    .update(code.trim())
    .digest("hex");
}

export function verifyOtpHash(code: string, salt: string, expectedHex: string): boolean {
  if (!code || !salt || !expectedHex) return false;
  try {
    const actual = Buffer.from(hashOtpCode(code, salt), "hex");
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length === 0 || actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
