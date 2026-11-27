import type { Server } from 'node:http';

/** What the graceful shutdown needs to know about the process (D58: Container Apps sends SIGTERM, then SIGKILL at 30 s). */
export interface ShutdownPlan {
  /** Stop advertising readiness (GET /api/ready answers 503), so the ingress routes new requests elsewhere. */
  readonly markDraining?: () => void;
  /** Production: wait this long after markDraining before refusing connections (the ingress needs a moment to notice). */
  readonly drainDelayMs: number;
  /** The HTTP server of the API; absent for the worker. */
  readonly server?: Server;
  /** Closes the Nest application: stops pg-boss (running jobs finish), then disconnects Prisma. */
  readonly closeApp: () => Promise<void>;
  /** Total budget; open connections are cut and the process exits when it is spent. */
  readonly graceMs: number;
  readonly log: (message: string, fields?: Record<string, unknown>) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Stops accepting connections, lets open requests finish, then resolves (or when `deadline` is reached). */
async function drainServer(server: Server, deadline: number): Promise<void> {
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections();
  // Keep-alive sockets that finish a request become idle: close them as they do.
  const sweep = setInterval(() => server.closeIdleConnections(), 250);
  try {
    await Promise.race([closed, sleep(Math.max(0, deadline - Date.now()))]);
  } finally {
    clearInterval(sweep);
    server.closeAllConnections();
  }
}

/**
 * The ordered graceful shutdown: not ready → (delay) → stop accepting and finish open requests → close the app (jobs,
 * then database) → resolve with the exit code. Never throws: a failing step is logged and gives exit code 1.
 */
export async function shutdownGracefully(plan: ShutdownPlan): Promise<number> {
  const deadline = Date.now() + plan.graceMs;
  plan.markDraining?.();
  try {
    if (plan.drainDelayMs > 0) await sleep(Math.min(plan.drainDelayMs, plan.graceMs / 4));
    if (plan.server !== undefined) await drainServer(plan.server, deadline - 1_000);
    await Promise.race([
      plan.closeApp(),
      sleep(Math.max(0, deadline - Date.now())).then(() => {
        throw new Error('shutdown grace period exceeded');
      }),
    ]);
    plan.log('shutdown complete');
    return 0;
  } catch (error) {
    plan.log('shutdown failed', { reason: error instanceof Error ? error.message : String(error) });
    return 1;
  }
}

/** Runs `shutdown` once on SIGTERM / SIGINT; a second signal exits at once. */
export function onTerminate(shutdown: (signal: string) => Promise<number>): void {
  let running = false;
  const handle = (signal: NodeJS.Signals): void => {
    if (running) process.exit(1);
    running = true;
    void shutdown(signal).then((code) => process.exit(code));
  };
  process.on('SIGTERM', handle);
  process.on('SIGINT', handle);
}
