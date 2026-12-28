export interface RetryWithBackoffOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  deadlineMs?: number;
  jitterRatio?: number;
  signal?: AbortSignal;
  shouldRetry?: (err: unknown, attempt: number) => boolean;
  getRetryAfterMs?: (err: unknown) => number | undefined;
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
}

export class BackpressureOverloadError extends Error {
  bucket: string;
  retryAfterSeconds: number;

  constructor(bucket: string, retryAfterSeconds = 5) {
    super(`Service busy for ${bucket}. Please retry in ${retryAfterSeconds}s.`);
    this.name = "BackpressureOverloadError";
    this.bucket = bucket;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isTransientNetworkOrSmtpError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as {
    code?: unknown;
    responseCode?: unknown;
    status?: unknown;
    name?: unknown;
    message?: unknown;
  };

  if (rec.name === "AbortError") return false;

  const code = String(rec.code ?? "").toUpperCase();
  if (
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "EPIPE" ||
    code === "ENOTFOUND" ||
    code === "ESOCKET"
  ) {
    return true;
  }

  const responseCode = Number(rec.responseCode || 0);
  if (responseCode === 421 || responseCode === 450 || responseCode === 451) {
    return true;
  }

  const status = Number(rec.status || 0);
  if (status === 429 || status === 502 || status === 503 || status === 504) {
    return true;
  }

  const msg = String(rec.message || "").toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("connection closed") ||
    msg.includes("socket hang up") ||
    msg.includes("temporarily unavailable")
  );
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Operation aborted."));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Operation aborted."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Retries transient failures using truncated exponential backoff with randomized jitter,
 * optional Retry-After honor, overall deadline cap, and AbortSignal cancellation.
 */
export async function retryWithBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryWithBackoffOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? 250);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 4000);
  const deadlineMs = Math.max(100, options.deadlineMs ?? 12000);
  const jitterRatio = Math.min(1, Math.max(0, options.jitterRatio ?? 0.3));
  const shouldRetry = options.shouldRetry ?? isTransientNetworkOrSmtpError;

  const deadlineAt = Date.now() + deadlineMs;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new Error("Operation aborted.");
    }
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      const remainingMs = deadlineAt - Date.now();
      if (attempt >= maxAttempts || remainingMs <= 20 || !shouldRetry(err, attempt)) {
        throw err;
      }

      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.round(expDelay * jitterRatio * Math.random());
      const retryAfter = options.getRetryAfterMs?.(err);
      const targetDelay = retryAfter && retryAfter > 0 ? retryAfter : expDelay + jitter;
      const boundedDelay = Math.min(targetDelay, Math.max(0, remainingMs - 10));

      if (boundedDelay <= 0) {
        throw err;
      }
      options.onRetry?.(err, attempt, boundedDelay);
      await sleepWithAbort(boundedDelay, options.signal);
    }
  }

  throw lastError;
}

const activeConcurrencyMap = new Map<string, number>();

export function getActiveConcurrencyCount(bucket: string): number {
  return activeConcurrencyMap.get(bucket) || 0;
}

/**
 * In-flight concurrency semaphore applying immediate backpressure (`503` / `BackpressureOverloadError`)
 * before expensive endpoints saturate server memory or upstream quotas.
 */
export async function withBackpressureLimit<T>(
  bucket: string,
  maxConcurrent: number,
  work: () => Promise<T>,
  retryAfterSeconds = 5
): Promise<T> {
  const current = activeConcurrencyMap.get(bucket) || 0;
  if (current >= Math.max(1, maxConcurrent)) {
    throw new BackpressureOverloadError(bucket, retryAfterSeconds);
  }
  activeConcurrencyMap.set(bucket, current + 1);
  try {
    return await work();
  } finally {
    const after = (activeConcurrencyMap.get(bucket) || 1) - 1;
    if (after <= 0) {
      activeConcurrencyMap.delete(bucket);
    } else {
      activeConcurrencyMap.set(bucket, after);
    }
  }
}
