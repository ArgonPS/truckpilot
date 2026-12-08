import "server-only";
import { logger } from "@/lib/logger";

/**
 * Error monitoring without a vendor SDK: every error is logged as structured JSON (shipped to
 * CloudWatch Logs on AWS), and when SENTRY_DSN is set the error is also sent to Sentry's envelope
 * endpoint. Only the error name, message, stack and route are sent: never request bodies, cookies,
 * headers or user data.
 */
interface ErrorContext { route?: string; method?: string; kind?: string; digest?: string }

function parseDsn(dsn: string) {
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\//, "");
    if (!u.username || !projectId) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/`, key: u.username, dsn };
  } catch {
    return null;
  }
}

export async function reportError(error: unknown, ctx: ErrorContext = {}) {
  const err = error instanceof Error ? error : new Error(String(error));
  logger.error("unhandled_error", { name: err.name, message: err.message, stack: err.stack?.split("\n").slice(0, 8).join("\n"), ...ctx });
  const dsn = process.env.SENTRY_DSN ? parseDsn(process.env.SENTRY_DSN) : null;
  if (!dsn || process.env.NODE_ENV === "test") return;
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: "node",
    level: "error",
    environment: process.env.APP_ENV ?? process.env.NODE_ENV,
    release: process.env.APP_RELEASE,
    tags: { route: ctx.route, method: ctx.method, kind: ctx.kind },
    exception: { values: [{ type: err.name, value: err.message.slice(0, 500), stacktrace: err.stack ? { frames: err.stack.split("\n").slice(1, 20).reverse().map((l) => ({ function: l.trim().slice(0, 200) })) } : undefined }] },
  };
  const body = `${JSON.stringify({ event_id: eventId, dsn: dsn.dsn, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`;
  try {
    await fetch(dsn.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=truckpilot/1.0` },
      body,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    /* monitoring must never break the request */
  }
}
