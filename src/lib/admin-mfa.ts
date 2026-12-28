import crypto from "node:crypto";
import {
  getLegacyFirebaseDerivedPepperSecret,
  getOtpPepperSecret,
} from "./auth-otp.ts";
import { timingSafeTokenEqual } from "./security-csrf.ts";

export const MFA_COOKIE_NAME = "omniforge_mfa";
export const MFA_PERIOD_SECONDS = 30;
export const MFA_DIGITS = 6;
export const MFA_ALLOWED_SKEW_STEPS = 1;
export const MFA_SESSION_MAX_AGE_SECONDS = 5 * 24 * 60 * 60;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export interface AdminMfaSessionStatus {
  enabled: boolean;
  verifiedForSession: boolean;
  requiresVerification: boolean;
  requiresEnrollment: boolean;
  recoveryCodesRemaining: number;
}

export function isAdminMfaMandatoryPolicy(): boolean {
  const raw = (process.env.REQUIRE_ADMIN_MFA || "").trim().toLowerCase();
  return raw === "true" || raw === "1";
}

function deriveScopedAesKey(saltHex: string, masterOverride?: string): Buffer {
  const master = Buffer.from(masterOverride || getOtpPepperSecret(), "utf8");
  const salt = Buffer.from(saltHex, "hex");
  return Buffer.from(
    crypto.hkdfSync("sha256", master, salt, Buffer.from("omniforge-admin-totp-v1"), 32)
  );
}

function deriveMfaCookieHmacKey(): Buffer {
  return crypto
    .createHmac("sha256", getOtpPepperSecret())
    .update("omniforge-admin-mfa-cookie-v1")
    .digest();
}

export function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return encodeBase32(crypto.randomBytes(20));
}

export function buildTotpOtpAuthUri(params: {
  secret: string;
  email: string;
  issuer?: string;
}): string {
  const issuer = (params.issuer || "OMNIFORGE").trim();
  const label = encodeURIComponent(`${issuer}:${params.email.trim().toLowerCase()}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(MFA_DIGITS),
    period: String(MFA_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function generateTotpCodeForStep(secretBase32: string, step: number): string {
  const key = decodeBase32(secretBase32);
  if (key.length === 0) {
    throw new Error("Invalid TOTP secret.");
  }

  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(step / 0x100000000);
  const low = step >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** MFA_DIGITS;
  return String(binary % mod).padStart(MFA_DIGITS, "0");
}

export function generateCurrentTotp(
  secretBase32: string,
  timestampMs = Date.now()
): { code: string; step: number } {
  const step = Math.floor(timestampMs / 1000 / MFA_PERIOD_SECONDS);
  return { code: generateTotpCodeForStep(secretBase32, step), step };
}

export function verifyTotpCode(params: {
  secretBase32: string;
  code: string;
  timestampMs?: number;
  minValidStepExclusive?: number;
}): { valid: true; matchedStep: number } | { valid: false } {
  const cleanCode = params.code.replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false };
  }

  const nowMs = params.timestampMs ?? Date.now();
  const currentStep = Math.floor(nowMs / 1000 / MFA_PERIOD_SECONDS);
  const minStep = params.minValidStepExclusive ?? -1;

  for (let delta = -MFA_ALLOWED_SKEW_STEPS; delta <= MFA_ALLOWED_SKEW_STEPS; delta++) {
    const candidateStep = currentStep + delta;
    if (candidateStep < 0 || candidateStep <= minStep) continue;
    const expected = generateTotpCodeForStep(params.secretBase32, candidateStep);
    if (timingSafeTokenEqual(cleanCode, expected)) {
      return { valid: true, matchedStep: candidateStep };
    }
  }

  return { valid: false };
}

export function encryptMfaSecret(secretBase32: string): string {
  const saltHex = crypto.randomBytes(16).toString("hex");
  const key = deriveScopedAesKey(saltHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(secretBase32, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1.${saltHex}.${iv.toString("hex")}.${authTag.toString("hex")}.${encrypted.toString("hex")}`;
}

export function decryptMfaSecret(encryptedPayload: string): string {
  const parts = encryptedPayload.split(".");
  if (parts.length !== 5 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted MFA secret payload.");
  }
  const [, saltHex, ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  const encrypted = Buffer.from(dataHex, "hex");

  const decryptWithMaster = (masterOverride?: string): string => {
    const key = deriveScopedAesKey(saltHex, masterOverride);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString("utf8");
  };

  try {
    return decryptWithMaster();
  } catch (err) {
    const legacy = getLegacyFirebaseDerivedPepperSecret();
    if (legacy && legacy !== getOtpPepperSecret()) {
      return decryptWithMaster(legacy);
    }
    throw err;
  }
}

const RECOVERY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_CHARS[bytes[j] % RECOVERY_CHARS.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(rawCode: string, salt: string, uid: string): string {
  const normalized = normalizeRecoveryCode(rawCode);
  return crypto
    .createHmac("sha256", `${getOtpPepperSecret()}:${salt}`)
    .update(`mfa-recovery:${uid}:${normalized}`)
    .digest("hex");
}

export function consumeRecoveryCode(params: {
  rawCode: string;
  salt: string;
  uid: string;
  storedHashes: string[];
}): { valid: true; remainingHashes: string[] } | { valid: false } {
  const normalized = normalizeRecoveryCode(params.rawCode);
  if (normalized.length < 8) return { valid: false };

  const candidateHash = hashRecoveryCode(normalized, params.salt, params.uid);
  const matchIdx = params.storedHashes.findIndex((stored) =>
    timingSafeTokenEqual(stored, candidateHash)
  );
  if (matchIdx === -1) {
    return { valid: false };
  }

  return {
    valid: true,
    remainingHashes: params.storedHashes.filter((_, idx) => idx !== matchIdx),
  };
}

export function createMfaClearanceToken(params: {
  uid: string;
  authTime: number;
  maxAgeSeconds?: number;
}): string {
  const ttlMs = (params.maxAgeSeconds ?? MFA_SESSION_MAX_AGE_SECONDS) * 1000;
  const payloadObj = {
    uid: params.uid,
    authTime: Number(params.authTime || 0),
    expMs: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", deriveMfaCookieHmacKey())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

export function verifyMfaClearanceToken(
  token: string | undefined | null,
  expected: { uid: string; authTime: number }
): boolean {
  if (!token || typeof token !== "string") return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", deriveMfaCookieHmacKey())
    .update(encodedPayload)
    .digest("base64url");

  if (!timingSafeTokenEqual(providedSig, expectedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as { uid?: string; authTime?: number; expMs?: number };
    if (parsed.uid !== expected.uid) return false;
    if (Number(parsed.expMs || 0) <= Date.now()) return false;
    if (Number(parsed.authTime || 0) !== Number(expected.authTime || 0)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
