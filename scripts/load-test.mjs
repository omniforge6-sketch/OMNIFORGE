#!/usr/bin/env node
/**
 * OMNIFORGE Controlled Load, Smoke, & Spike Benchmark Runner
 *
 * Only targets safe read-only / health / RBAC-boundary routes (never sends emails or mutates DB).
 * Usage:
 *   LOAD_BASE_URL=http://127.0.0.1:3003 node scripts/load-test.mjs
 */

const BASE_URL = (process.env.LOAD_BASE_URL || "http://127.0.0.1:3003").replace(
  /\/$/,
  ""
);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(1));
}

function summarizeLatencies(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    avgMs: sorted.length ? Number((sum / sorted.length).toFixed(1)) : 0,
    minMs: sorted.length ? Number(sorted[0].toFixed(1)) : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(1)) : 0,
  };
}

async function timedFetch(path, expectedStatuses, extraHeaders = {}) {
  const start = performance.now();
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: {
        "Accept-Encoding": "gzip, br",
        ...extraHeaders,
      },
      redirect: "manual",
    });
    await res.arrayBuffer();
    const durationMs = performance.now() - start;
    return {
      ok: expectedStatuses.includes(res.status),
      status: res.status,
      etag: res.headers.get("etag") || "",
      durationMs,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      etag: "",
      durationMs: performance.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function runPhase(name, concurrency, totalRequests, workerFn) {
  const latencies = [];
  const statusCounts = {};
  let failures = 0;
  let nextIdx = 0;
  const phaseStart = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= totalRequests) break;
      const result = await workerFn(idx);
      latencies.push(result.durationMs);
      statusCounts[result.status] = (statusCounts[result.status] || 0) + 1;
      if (!result.ok) failures += 1;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker())
  );

  const wallMs = Math.max(1, performance.now() - phaseStart);
  const rps = Number(((totalRequests / wallMs) * 1000).toFixed(1));
  const stats = summarizeLatencies(latencies);

  return {
    name,
    concurrency,
    totalRequests,
    wallMs: Number(wallMs.toFixed(1)),
    rps,
    failures,
    errorRatePct: Number(((failures / Math.max(1, totalRequests)) * 100).toFixed(2)),
    statusCounts,
    ...stats,
  };
}

async function main() {
  // 1. Smoke phase + capture showcase ETag for conditional 304 test
  const showcaseProbe = await timedFetch("/api/public/showcase", [200]);
  const etag = showcaseProbe.etag;

  const smoke = await runPhase("smoke", 1, 15, async (i) => {
    const routes = [
      { path: "/api/health/live", expected: [200] },
      { path: "/api/health/ready", expected: [200] },
      { path: "/api/public/showcase", expected: [200] },
      { path: "/", expected: [200] },
      {
        path: "/api/public/showcase",
        expected: etag ? [304, 200] : [200],
        headers: etag ? { "If-None-Match": etag } : {},
      },
    ];
    const target = routes[i % routes.length];
    return timedFetch(target.path, target.expected, target.headers || {});
  });

  // 2. Load phase (15 concurrent clients x 45 requests across mixed endpoints)
  const load = await runPhase("load_15_workers", 15, 45, async (i) => {
    const routes = [
      { path: "/api/health/live", expected: [200] },
      { path: "/api/public/showcase", expected: [200] },
      { path: "/", expected: [200] },
      { path: "/api/admin/roles", expected: [401] },
      {
        path: "/api/public/showcase",
        expected: etag ? [304, 200] : [200],
        headers: etag ? { "If-None-Match": etag } : {},
      },
    ];
    const target = routes[i % routes.length];
    return timedFetch(target.path, target.expected, target.headers || {});
  });

  // 3. Spike burst phase (30 simultaneous connections)
  const spike = await runPhase("spike_30_burst", 30, 30, async (i) => {
    const path = i % 2 === 0 ? "/api/health/live" : "/api/public/showcase";
    return timedFetch(path, [200]);
  });

  const report = {
    baseUrl: BASE_URL,
    timestamp: new Date().toISOString(),
    etagDetected: Boolean(etag),
    phases: [smoke, load, spike],
  };

  console.log(JSON.stringify(report, null, 2));

  const totalFailures = smoke.failures + load.failures + spike.failures;
  if (totalFailures > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
