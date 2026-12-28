import { NextRequest, NextResponse } from "next/server";
import { getPublicShowcaseData } from "@/lib/firestore-data";
import {
  BackpressureOverloadError,
  getCleanGeminiKey,
  invokeGeminiInteraction,
} from "@/lib/gemini";
import {
  buildFallbackFaqReply,
  buildPublicChatPrompt,
  CHAT_CONFIDENTIAL_REFUSAL,
  collectActiveServerSecretLiterals,
  isLikelyConfidentialProbe,
  sanitizeChatInputMessage,
  scrubConfidentialChatbotOutput,
  type PublicChatTurn,
} from "@/lib/public-chat-guard";
import { buildBackpressureResponse, checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  const clientIp = getClientIp(req);
  const [burstLimit, dailyIpLimit, globalDailyLimit] = await Promise.all([
    checkRateLimit({
      bucket: "public-chat-ip-burst",
      identifier: clientIp,
      limit: 20,
      windowMs: 15 * 60_000,
    }),
    checkRateLimit({
      bucket: "public-chat-ip-daily",
      identifier: clientIp,
      limit: 60,
      windowMs: 24 * 60 * 60_000,
    }),
    checkRateLimit({
      bucket: "public-chat-global-daily",
      identifier: "sitewide",
      limit: 1200,
      windowMs: 24 * 60 * 60_000,
    }),
  ]);

  if (!burstLimit.allowed) {
    return attachObservabilityHeaders(burstLimit.response, startedAt, reqId);
  }
  if (!dailyIpLimit.allowed) {
    return attachObservabilityHeaders(dailyIpLimit.response, startedAt, reqId);
  }
  if (!globalDailyLimit.allowed) {
    return attachObservabilityHeaders(
      NextResponse.json(
        {
          error:
            "Assistant daily capacity reached. Please use the Hire Us form or email omniforgesupport@gmail.com.",
        },
        { status: 429 }
      ),
      startedAt,
      reqId
    );
  }

  const parsed = await parseJsonObject(req, 16 * 1024);
  if (parsed.errorResponse) {
    return attachObservabilityHeaders(parsed.errorResponse, startedAt, reqId);
  }
  const body = parsed.data;

  // Reject automated honeypot bots without consuming Gemini quota
  const honeypot =
    typeof body.organizationUrl === "string" ? body.organizationUrl.trim() : "";
  if (honeypot.length > 0) {
    logServerEvent("WARN", "public_chat_honeypot_blocked", { requestId: reqId });
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Submission rejected by anti-spam check." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  const message = sanitizeChatInputMessage(body.message, 500);
  if (!message || message.length < 2) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Please enter a question (at least 2 characters)." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  // Immediately refuse obvious secret/credential/prompt-injection extraction attempts
  if (isLikelyConfidentialProbe(message)) {
    logServerEvent("WARN", "public_chat_confidential_probe_blocked", {
      requestId: reqId,
    });
    const safeRes = NextResponse.json({
      ok: true,
      reply: CHAT_CONFIDENTIAL_REFUSAL,
      source: "policy",
    });
    safeRes.headers.set("Cache-Control", "private, no-store, max-age=0");
    return attachObservabilityHeaders(safeRes, startedAt, reqId);
  }

  const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const history: PublicChatTurn[] = rawHistory
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const role: PublicChatTurn["role"] =
        item.role === "assistant" ? "assistant" : "user";
      return {
        role,
        text: sanitizeChatInputMessage(item.text, 400),
      };
    })
    .filter((t) => Boolean(t.text) && !isLikelyConfidentialProbe(t.text));

  try {
    // Ground strictly in sanitized public showcase data (no private collections, emails, or env vars)
    const showcase = await getPublicShowcaseData();
    const hasGemini = Boolean(getCleanGeminiKey());

    if (!hasGemini) {
      const fallbackText = scrubConfidentialChatbotOutput(
        buildFallbackFaqReply(message, showcase),
        collectActiveServerSecretLiterals()
      );
      const res = NextResponse.json({
        ok: true,
        reply: fallbackText,
        source: "catalog",
      });
      res.headers.set("Cache-Control", "private, no-store, max-age=0");
      return attachObservabilityHeaders(res, startedAt, reqId);
    }

    const prompt = buildPublicChatPrompt({
      question: message,
      history,
      showcase,
    });

    const geminiResult = await invokeGeminiInteraction({
      input: prompt,
      models: ["gemini-3.5-flash-lite", "gemini-3.5-flash"],
      maxOutputTokens: 700,
      temperature: 0.35,
      timeoutMs: 9_000,
      deadlineMs: 12_000,
      backpressureKey: "gemini-public-chat",
      concurrencyLimit: 6,
    });

    const secretLiterals = collectActiveServerSecretLiterals();
    const rawCandidate = geminiResult.text
      ? geminiResult.text
      : buildFallbackFaqReply(message, showcase);

    const safeReply =
      scrubConfidentialChatbotOutput(rawCandidate, secretLiterals) ||
      buildFallbackFaqReply(message, showcase);

    const res = NextResponse.json({
      ok: true,
      reply: safeReply,
      source: geminiResult.text ? "gemini" : "catalog",
    });
    res.headers.set("Cache-Control", "private, no-store, max-age=0");
    return attachObservabilityHeaders(res, startedAt, reqId);
  } catch (err) {
    if (err instanceof BackpressureOverloadError) {
      return attachObservabilityHeaders(buildBackpressureResponse(err), startedAt, reqId);
    }
    return safeApiError(err, "Unable to answer your question right now.", {
      route: "/api/public/chat:POST",
      req,
      requestId: reqId,
    });
  }
}
