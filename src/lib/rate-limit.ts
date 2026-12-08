/**
 * Fixed-window in-memory limiter for public endpoints on a single instance.
 * Phase 2: replace with a shared store (Postgres/Redis) for multi-instance deployments.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return { allowed: true, remaining: limit - 1, retryAfterMs: 0 };
  }
  b.count++;
  return { allowed: b.count <= limit, remaining: Math.max(0, limit - b.count), retryAfterMs: Math.max(0, b.resetAt - now) };
}
