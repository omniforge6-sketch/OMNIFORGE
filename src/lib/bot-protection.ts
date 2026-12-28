import type { NextRequest } from "next/server";
import { getClientIp } from "@/lib/rate-limit";
import { logServerEvent } from "@/lib/server-logger";

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface BotCheckResult {
  allowed: boolean;
  reason?: string;
  mode: "turnstile" | "honeypot_timing";
}

function cleanEnv(raw?: string | null): string {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}

export function isTurnstileConfigured(): boolean {
  const secret = cleanEnv(process.env.TURNSTILE_SECRET_KEY);
  const siteKey = cleanEnv(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  return Boolean(secret && siteKey);
}

/**
 * Evaluates multi-layer bot protection on public unauthenticated forms (`POST /api/leads`, `POST /api/auth/otp/request`):
 * 1. Hidden honeypot field check (rejects automated naive form fillers).
 * 2. Optional interaction latency check when `formStartedAt` is provided (< 650ms).
 * 3. Server-verified Cloudflare Turnstile token check whenever `TURNSTILE_SECRET_KEY` is configured.
 */
export async function verifyPublicFormBotProtection(
  req: NextRequest,
  body: Record<string, unknown>,
  options: { formName: string; requestId?: string }
): Promise<BotCheckResult> {
  const honeypot =
    typeof body.organizationUrl === "string"
      ? body.organizationUrl.trim()
      : typeof body.hpField === "string"
        ? body.hpField.trim()
        : "";

  if (honeypot.length > 0) {
    logServerEvent("WARN", "bot_honeypot_triggered", {
      requestId: options.requestId,
      formName: options.formName,
    });
    return {
      allowed: false,
      reason: "Submission rejected by anti-spam verification.",
      mode: "honeypot_timing",
    };
  }

  if (typeof body.formStartedAt === "number" && Number.isFinite(body.formStartedAt)) {
    const elapsedMs = Date.now() - body.formStartedAt;
    if (elapsedMs >= 0 && elapsedMs < 650) {
      logServerEvent("WARN", "bot_timing_guard_triggered", {
        requestId: options.requestId,
        formName: options.formName,
        elapsedMs,
      });
      return {
        allowed: false,
        reason: "Please take a moment before submitting the form.",
        mode: "honeypot_timing",
      };
    }
  }

  const secretKey = cleanEnv(process.env.TURNSTILE_SECRET_KEY);
  if (!secretKey) {
    return { allowed: true, mode: "honeypot_timing" };
  }

  const captchaToken =
    typeof body.captchaToken === "string"
      ? body.captchaToken.trim()
      : typeof body["cf-turnstile-response"] === "string"
        ? String(body["cf-turnstile-response"]).trim()
        : "";

  if (!captchaToken || captchaToken.length > 4096) {
    return {
      allowed: false,
      reason: "Please complete the human verification challenge before submitting.",
      mode: "turnstile",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const params = new URLSearchParams({
      secret: secretKey,
      response: captchaToken,
    });
    const clientIp = getClientIp(req);
    if (clientIp && clientIp !== "unknown") {
      params.set("remoteip", clientIp);
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => null)) as {
      success?: boolean;
      "error-codes"?: string[];
    } | null;

    if (!res.ok || !json?.success) {
      logServerEvent("WARN", "turnstile_verification_failed", {
        requestId: options.requestId,
        formName: options.formName,
        codes: json?.["error-codes"] || [],
      });
      return {
        allowed: false,
        reason: "Human verification check failed or expired. Please retry.",
        mode: "turnstile",
      };
    }

    return { allowed: true, mode: "turnstile" };
  } catch (err) {
    logServerEvent("ERROR", "turnstile_verification_error", {
      requestId: options.requestId,
      formName: options.formName,
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      allowed: false,
      reason: "Unable to verify anti-bot check right now. Please try again.",
      mode: "turnstile",
    };
  } finally {
    clearTimeout(timer);
  }
}
