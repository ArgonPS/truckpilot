import "server-only";
import { db } from "@/server/db/client";
import { assertStaffPermission, type StaffContext } from "@/server/auth/session";
import { carrierLookupStats, providerHealthSnapshot } from "@/server/modules/carriers";
import { enabledProviderNames, PROVIDER_LABELS } from "@/server/providers/fmcsa";
import { getSetting } from "@/server/settings";
import { FUNNEL_EVENTS } from "@/server/modules/funnel";

export async function getFunnelReport(staff: StaffContext, days = 30) {
  assertStaffPermission(staff, "admin:analytics:read");
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db.funnelEvent.groupBy({ by: ["name", "livemode"], where: { occurredAt: { gte: since } }, _count: { _all: true }, _sum: { valueCents: true } });
  const counts = Object.fromEntries(FUNNEL_EVENTS.map((n) => [n, { live: 0, test: 0, liveValueCents: 0, testValueCents: 0 }]));
  for (const r of rows) {
    const c = counts[r.name];
    if (!c) continue;
    if (r.livemode) { c.live += r._count._all; c.liveValueCents += r._sum.valueCents ?? 0; }
    else { c.test += r._count._all; c.testValueCents += r._sum.valueCents ?? 0; }
  }
  const total = (n: string) => counts[n].live + counts[n].test;
  const rate = (a: string, b: string) => (total(b) ? Math.round((total(a) / total(b)) * 1000) / 10 : null);
  const steps = [
    { key: "assessment_started", label: "Assessment started" },
    { key: "assessment_completed", label: "Assessment completed", rate: rate("assessment_completed", "assessment_started") },
    { key: "registration", label: "Registered", rate: rate("registration", "assessment_completed") },
    { key: "checkout_initiated", label: "Checkout started", rate: rate("checkout_initiated", "registration") },
    { key: "first_payment", label: "First payment", rate: rate("first_payment", "checkout_initiated") },
  ].map((s) => ({ ...s, ...counts[s.key] }));
  const abandonment = await db.onboardingResponse.count({ where: { createdAt: { gte: since }, completedAt: null, lastActivityAt: { lt: new Date(Date.now() - 86_400_000) } } });
  const abandonedByStep = await db.onboardingResponse.groupBy({ by: ["step"], where: { createdAt: { gte: since }, completedAt: null }, _count: { _all: true } });
  return { days, steps, counts, abandonment, abandonedByStep: abandonedByStep.map((s) => ({ step: s.step, count: s._count._all })) };
}

export async function getAttributionReport(staff: StaffContext, days = 90) {
  assertStaffPermission(staff, "admin:analytics:read");
  const since = new Date(Date.now() - days * 86_400_000);
  const touches = await db.marketingAttribution.findMany({
    where: { createdAt: { gte: since }, organizationId: { not: null } },
    select: { organizationId: true, touch: true, utmSource: true, utmMedium: true, utmCampaign: true, gclid: true, landingPath: true },
  });
  const paying = new Set(
    (await db.funnelEvent.findMany({ where: { name: "first_payment", organizationId: { not: null } }, select: { organizationId: true } })).map((e) => e.organizationId!),
  );
  const revenue = await db.funnelEvent.groupBy({ by: ["organizationId"], where: { name: { in: ["first_payment", "renewal", "one_time_purchase"] }, livemode: true }, _sum: { valueCents: true } });
  const revByOrg = new Map(revenue.map((r) => [r.organizationId, r._sum.valueCents ?? 0]));
  const group = (touch: "first" | "last") => {
    const m = new Map<string, { source: string; campaign: string; registrations: number; paying: number; liveRevenueCents: number; withClickId: number }>();
    const seen = new Set<string>();
    for (const t of touches.filter((x) => x.touch === touch)) {
      const k = `${t.organizationId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const source = t.utmSource ?? (t.gclid ? "google (click id)" : "direct / organic");
      const campaign = t.utmCampaign ?? "—";
      const key = `${source}|${campaign}`;
      const row = m.get(key) ?? { source, campaign, registrations: 0, paying: 0, liveRevenueCents: 0, withClickId: 0 };
      row.registrations++;
      if (paying.has(t.organizationId!)) row.paying++;
      row.liveRevenueCents += revByOrg.get(t.organizationId) ?? 0;
      if (t.gclid) row.withClickId++;
      m.set(key, row);
    }
    return [...m.values()].sort((a, b) => b.registrations - a.registrations);
  };
  const landing = new Map<string, number>();
  for (const t of touches.filter((x) => x.touch === "first")) landing.set(t.landingPath ?? "—", (landing.get(t.landingPath ?? "—") ?? 0) + 1);
  return { days, firstTouch: group("first"), lastTouch: group("last"), landingPages: [...landing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15) };
}

export async function getBillingHealth(staff: StaffContext, days = 30) {
  assertStaffPermission(staff, "admin:billing:read");
  const since = new Date(Date.now() - days * 86_400_000);
  const [failed, refunds, cancellations, webhookFailures, pastDue] = await Promise.all([
    db.paymentTransaction.count({ where: { status: "FAILED", occurredAt: { gte: since } } }),
    db.refund.aggregate({ where: { createdAt: { gte: since }, status: "SUCCEEDED" }, _sum: { amountCents: true }, _count: { _all: true } }),
    db.funnelEvent.count({ where: { name: "cancellation", occurredAt: { gte: since } } }),
    db.webhookEvent.count({ where: { status: "FAILED" } }),
    db.subscription.count({ where: { status: "PAST_DUE" } }),
  ]);
  return { failed, refundsCents: refunds._sum.amountCents ?? 0, refundCount: refunds._count._all, cancellations, webhookFailures, pastDue };
}

export async function getProviderDashboard(staff: StaffContext) {
  assertStaffPermission(staff, "admin:analytics:read");
  const [order, disabled, tuning, stats24, stats7d, imports, records] = await Promise.all([
    getSetting("carriers.provider_order"), getSetting("carriers.disabled_providers"), getSetting("carriers.tuning"),
    carrierLookupStats(24), carrierLookupStats(24 * 7),
    db.carrierDatasetImport.findMany({ orderBy: { startedAt: "desc" }, take: 10 }),
    db.carrierRecord.count(),
  ]);
  const enabled = enabledProviderNames();
  const health = providerHealthSnapshot();
  const summarize = (rows: Awaited<ReturnType<typeof carrierLookupStats>>) => {
    const by = new Map<string, { provider: string; found: number; notFound: number; unavailable: number; skipped: number; cacheHits: number; avgLatencyMs: number; maxLatencyMs: number; n: number }>();
    for (const r of rows) {
      const row = by.get(r.provider) ?? { provider: r.provider, found: 0, notFound: 0, unavailable: 0, skipped: 0, cacheHits: 0, avgLatencyMs: 0, maxLatencyMs: 0, n: 0 };
      if (r.cacheHit) row.cacheHits += r.count;
      else if (r.outcome === "found") row.found += r.count;
      else if (r.outcome === "not_found") row.notFound += r.count;
      else if (r.outcome === "unavailable") row.unavailable += r.count;
      else row.skipped += r.count;
      if (!r.cacheHit && r.outcome !== "skipped") {
        row.avgLatencyMs = Math.round((row.avgLatencyMs * row.n + r.avgLatencyMs * r.count) / (row.n + r.count));
        row.n += r.count;
      }
      row.maxLatencyMs = Math.max(row.maxLatencyMs, r.maxLatencyMs);
      by.set(r.provider, row);
    }
    return [...by.values()].map((r) => ({ ...r, successRate: r.found + r.notFound + r.unavailable ? Math.round(((r.found + r.notFound) / (r.found + r.notFound + r.unavailable)) * 1000) / 10 : null }));
  };
  return {
    providers: [...new Set([...order, ...enabled])].map((name) => ({
      name, label: PROVIDER_LABELS[name] ?? name, enabledByEnv: enabled.includes(name), disabledByAdmin: disabled.includes(name),
      position: order.indexOf(name), health: health[name] ?? null,
    })),
    tuning, last24h: summarize(stats24), last7d: summarize(stats7d), imports, localRecords: records,
  };
}
