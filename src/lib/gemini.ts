import {
  BackpressureOverloadError,
  retryWithBackoff,
  withBackpressureLimit,
} from "@/lib/resilience";

export { BackpressureOverloadError };

export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-4-hydrogen",
] as const;

export function getCleanGeminiKey(): string {
  const raw = (process.env.GEMINI_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  return raw && !raw.toLowerCase().includes("your_") ? raw : "";
}

export function extractGeminiInteractionText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const steps = (
    payload as {
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    }
  ).steps;
  if (!Array.isArray(steps)) return "";
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const c of step.content) {
        if (typeof c?.text === "string" && c.text.trim()) {
          chunks.push(c.text);
        }
      }
    }
  }
  return chunks.join("\n").trim();
}

export interface GeminiInteractionOptions {
  input: string;
  models?: string[];
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  deadlineMs?: number;
  backpressureKey?: string;
  concurrencyLimit?: number;
}

export interface GeminiInteractionResult {
  text: string;
  modelUsed: string;
  lastStatus: number;
}

/**
 * Invokes Google Gemini `/v1beta/interactions` safely with strict output token budget,
 * AbortController timeout, retry backoff, and concurrency backpressure.
 */
export async function invokeGeminiInteraction(
  options: GeminiInteractionOptions
): Promise<GeminiInteractionResult> {
  const geminiKey = getCleanGeminiKey();
  if (!geminiKey) {
    return { text: "", modelUsed: "", lastStatus: 503 };
  }

  const models =
    options.models && options.models.length > 0
      ? options.models
      : [...DEFAULT_GEMINI_MODELS];
  const maxOutputTokens = Math.min(Math.max(options.maxOutputTokens ?? 512, 64), 2048);
  const temperature = options.temperature ?? 0.4;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const deadlineMs = options.deadlineMs ?? 20_000;
  const backpressureKey = options.backpressureKey || "gemini-interactions";
  const concurrencyLimit = options.concurrencyLimit ?? 6;

  let text = "";
  let modelUsed = "";
  let lastStatus = 502;

  await withBackpressureLimit(backpressureKey, concurrencyLimit, async () => {
    for (const model of models) {
      try {
        const extracted = await retryWithBackoff(
          async () => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
              const res = await fetch(
                "https://generativelanguage.googleapis.com/v1beta/interactions",
                {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": geminiKey,
                  },
                  body: JSON.stringify({
                    model,
                    input: options.input,
                    generation_config: {
                      max_output_tokens: maxOutputTokens,
                      temperature,
                    },
                  }),
                  signal: controller.signal,
                }
              );

              const json = (await res.json().catch(() => null)) as {
                error?: { message?: string };
              } | null;

              if (!res.ok) {
                lastStatus = res.status;
                const err = new Error(
                  json?.error?.message || `Gemini status ${res.status}`
                ) as Error & { status?: number; retryAfterMs?: number };
                err.status = res.status;
                const retryHdr = Number(res.headers.get("retry-after"));
                if (Number.isFinite(retryHdr) && retryHdr > 0) {
                  err.retryAfterMs = Math.min(3000, retryHdr * 1000);
                }
                throw err;
              }

              return extractGeminiInteractionText(json);
            } finally {
              clearTimeout(timer);
            }
          },
          {
            maxAttempts: 2,
            baseDelayMs: 400,
            maxDelayMs: 2000,
            deadlineMs,
            shouldRetry: (err) => {
              const st = (err as { status?: number })?.status;
              return st === 429 || st === 503 || st === 502 || !st;
            },
            getRetryAfterMs: (err) =>
              (err as { retryAfterMs?: number })?.retryAfterMs,
          }
        );

        if (extracted) {
          text = extracted;
          modelUsed = model;
          break;
        }
      } catch {
        // Continue cleanly to fallback Gemini model candidate
      }
    }
  });

  return { text, modelUsed, lastStatus };
}
