import { markServerShuttingDown } from "@/lib/health-check";
import { logServerEvent } from "@/lib/server-logger";

const globalHooks = globalThis as typeof globalThis & {
  __omniforgeShutdownRegistered?: boolean;
};

export function registerNodeShutdownHooks() {
  if (globalHooks.__omniforgeShutdownRegistered) return;
  globalHooks.__omniforgeShutdownRegistered = true;

  const handleShutdown = (signal: string) => {
    markServerShuttingDown();
    logServerEvent("INFO", "server_graceful_shutdown_started", { signal });
  };

  process.once("SIGTERM", () => handleShutdown("SIGTERM"));
  process.once("SIGINT", () => handleShutdown("SIGINT"));
}
