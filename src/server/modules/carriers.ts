import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { enabledProviderNames, getProvider, PROVIDER_LABELS, type CarrierRecord, type LookupResult, type ProviderName } from "@/server/providers/fmcsa";
import { getSetting } from "@/server/settings";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

export function normalizeUsdot(input: string): string | null {
  const digits = input.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length >= 1 && digits.length <= 8 ? digits : null;
}

export type ChainAttempt = { provider: string; outcome: "found" | "not_found" | "unavailable" | "skipped"; reason?: string; latencyMs: number };
export type ChainLookupResult = LookupResult & { attempts: ChainAttempt[]; cacheHit: boolean; sourceLabel: string };

// ── Circuit breaker (per process) ────────────────────────────────────
type Health = { consecutiveFailures: number; openUntil: number; lastSuccessAt: number | null; lastFailureAt: number | null; lastError: string | null };
const health = new Map<string, Health>();
const getHealth = (name: string): Health => {
  let h = health.get(name);
  if (!h) health.set(name, (h = { consecutiveFailures: 0, openUntil: 0, lastSuccessAt: null, lastFailureAt: null, lastError: null }));
  return h;
};
export function providerHealthSnapshot() {
  return Object.fromEntries([...health.entries()].map(([k, v]) => [k, { ...v, circuitOpen: v.openUntil > Date.now() }]));
}
export function __resetCarrierHealthForTests() {
  health.clear();
}

async function withTimeout(p: (signal: AbortSignal) => Promise<LookupResult>, ms: number, source: string): Promise<LookupResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<LookupResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ status: "unavailable", source, reason: "timeout" });
    }, ms);
  });
  try {
    return await Promise.race([p(controller.signal), timeout]);
  } catch (err) {
    logger.warn("carrier.provider_threw", { provider: source, err: String(err) });
    return { status: "unavailable", source, reason: "upstream_error" };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveOrder(): Promise<ProviderName[]> {
  const [order, disabled] = await Promise.all([getSetting("carriers.provider_order"), getSetting("carriers.disabled_providers")]);
  const enabled = enabledProviderNames();
  const ordered = [...order, ...enabled.filter((n) => !order.includes(n))];
  return ordered.filter((n, i) => ordered.indexOf(n) === i && enabled.includes(n) && !disabled.includes(n));
}

async function logAttempt(usdot: string, a: ChainAttempt, cacheHit: boolean, isTestData: boolean) {
  try {
    await db.carrierLookupLog.create({ data: { usdotNumber: usdot, provider: a.provider, outcome: a.outcome, reason: a.reason, latencyMs: a.latencyMs, cacheHit, isTestData } });
  } catch (err) {
    logger.warn("carrier.log_failed", { err: String(err) });
  }
}

/**
 * Looks up a carrier across the configured provider chain with caching, timeouts, retries, per-provider
 * rate limits and a circuit breaker. Never fabricates data: when nothing is found the caller offers
 * manual entry. In production, test-data snapshots are never served.
 */
export async function lookupCarrier(usdotInput: string, opts: { bypassCache?: boolean } = {}): Promise<ChainLookupResult> {
  const now = new Date().toISOString();
  const usdot = normalizeUsdot(usdotInput);
  if (!usdot) return { status: "not_found", source: "input", isTestData: false, retrievedAt: now, attempts: [], cacheHit: false, sourceLabel: "" };

  const tuning = await getSetting("carriers.tuning");
  const order = await resolveOrder();
  const allowTestData = process.env.NODE_ENV !== "production";

  if (!opts.bypassCache && tuning.cacheTtlHours > 0) {
    const started = Date.now();
    const recent = await db.carrierDataSnapshot.findFirst({
      where: {
        usdotNumber: usdot,
        provider: { in: order },
        retrievedAt: { gte: new Date(Date.now() - tuning.cacheTtlHours * 3_600_000) },
        ...(allowTestData ? {} : { isTestData: false }),
      },
      orderBy: { retrievedAt: "desc" },
    });
    if (recent) {
      const attempt: ChainAttempt = { provider: recent.provider, outcome: "found", reason: "cache", latencyMs: Date.now() - started };
      await logAttempt(usdot, attempt, true, recent.isTestData);
      return {
        status: "found", record: recent.normalized as unknown as CarrierRecord, source: recent.provider, isTestData: recent.isTestData,
        retrievedAt: recent.retrievedAt.toISOString(), raw: null, attempts: [attempt], cacheHit: true, sourceLabel: PROVIDER_LABELS[recent.provider] ?? recent.provider,
      };
    }
  }

  const attempts: ChainAttempt[] = [];
  let firstNotFound: Extract<LookupResult, { status: "not_found" }> | null = null;
  let lastUnavailable: Extract<LookupResult, { status: "unavailable" }> | null = null;

  for (const name of order) {
    const provider = getProvider(name);
    if (!provider) continue;
    const h = getHealth(name);
    if (h.openUntil > Date.now()) {
      const a: ChainAttempt = { provider: name, outcome: "skipped", reason: "circuit_open", latencyMs: 0 };
      attempts.push(a);
      await logAttempt(usdot, a, false, provider.isTestData);
      lastUnavailable = { status: "unavailable", source: name, reason: "circuit_open" };
      continue;
    }
    if (!checkRateLimit(`carrier-provider:${name}`, tuning.perProviderPerMinute, 60_000).allowed) {
      const a: ChainAttempt = { provider: name, outcome: "skipped", reason: "rate_limited", latencyMs: 0 };
      attempts.push(a);
      await logAttempt(usdot, a, false, provider.isTestData);
      lastUnavailable = { status: "unavailable", source: name, reason: "rate_limited" };
      continue;
    }

    let result: LookupResult | null = null;
    for (let attempt = 0; attempt <= tuning.retries; attempt++) {
      const started = Date.now();
      result = await withTimeout((signal) => provider.lookupByUsdot(usdot, { signal }), tuning.timeoutMs, name);
      const a: ChainAttempt = {
        provider: name, outcome: result.status, reason: result.status === "unavailable" ? result.reason : undefined, latencyMs: Date.now() - started,
      };
      attempts.push(a);
      await logAttempt(usdot, a, false, provider.isTestData);
      const retryable = result.status === "unavailable" && (result.reason === "timeout" || result.reason === "upstream_error");
      if (!retryable) break;
      if (attempt < tuning.retries) await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
    if (!result) continue;

    if (result.status === "unavailable") {
      if (result.reason !== "not_configured") {
        h.consecutiveFailures++;
        h.lastFailureAt = Date.now();
        h.lastError = result.reason;
        if (h.consecutiveFailures >= tuning.circuitFailureThreshold) h.openUntil = Date.now() + tuning.circuitOpenSeconds * 1000;
      }
      lastUnavailable = result;
      continue;
    }
    h.consecutiveFailures = 0;
    h.openUntil = 0;
    h.lastSuccessAt = Date.now();

    if (result.status === "not_found") {
      firstNotFound ??= result;
      continue; // a newer source may know a recently registered carrier
    }

    const normalized = result.record as unknown as Prisma.InputJsonValue;
    await db.carrierDataSnapshot.create({
      data: {
        usdotNumber: usdot, provider: result.source, isTestData: result.isTestData, normalized,
        rawPayload: (result.raw ?? undefined) as Prisma.InputJsonValue | undefined,
        payloadHash: createHash("sha256").update(JSON.stringify(result.record)).digest("hex"),
        retrievedAt: new Date(result.retrievedAt),
      },
    });
    return { ...result, attempts, cacheHit: false, sourceLabel: provider.label };
  }

  if (firstNotFound) return { ...firstNotFound, attempts, cacheHit: false, sourceLabel: PROVIDER_LABELS[firstNotFound.source] ?? firstNotFound.source };
  const unavailable = lastUnavailable ?? { status: "unavailable" as const, source: "none", reason: "not_configured" as const };
  logger.warn("carrier.lookup_unavailable", { reason: unavailable.reason, providers: order });
  return { ...unavailable, attempts, cacheHit: false, sourceLabel: "" };
}

/** Lookup metrics for the admin provider dashboard. */
export async function carrierLookupStats(sinceHours = 24) {
  const since = new Date(Date.now() - sinceHours * 3_600_000);
  const rows = await db.carrierLookupLog.groupBy({
    by: ["provider", "outcome", "cacheHit"],
    where: { createdAt: { gte: since } },
    _count: { _all: true },
    _avg: { latencyMs: true },
    _max: { latencyMs: true },
  });
  return rows.map((r) => ({ provider: r.provider, outcome: r.outcome, cacheHit: r.cacheHit, count: r._count._all, avgLatencyMs: Math.round(r._avg.latencyMs ?? 0), maxLatencyMs: r._max.latencyMs ?? 0 }));
}
