import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNodeShutdownHooks } = await import("@/lib/instrumentation-node");
    registerNodeShutdownHooks();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  try {
    const { logServerEvent } = await import("@/lib/server-logger");
    const digest =
      typeof err === "object" && err !== null && "digest" in err
        ? String((err as { digest?: unknown }).digest || "")
        : undefined;
    logServerEvent("ERROR", "next_request_error", {
      method: request.method,
      path: String(request.path || "/").split("?")[0],
      routePath: context.routePath,
      routeType: context.routeType,
      routerKind: context.routerKind,
      ...(digest ? { digest } : {}),
      error: err instanceof Error ? err : String(err),
    });
  } catch {
    // Ignore secondary instrumentation failures
  }
};
