import "server-only";
import { cookies } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { logger } from "@/lib/logger";
import { CONSENT_COOKIE, FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, VISITOR_COOKIE, decodeTouch, parseConsent, type Touch } from "@/lib/attribution";

export const FUNNEL_EVENTS = [
  "assessment_started", "assessment_completed", "registration", "checkout_initiated", "first_payment", "renewal",
  "one_time_purchase", "payment_failed", "refund", "cancellation",
] as const;
export type FunnelEventName = (typeof FUNNEL_EVENTS)[number];

export interface FunnelEventInput {
  name: FunnelEventName;
  dedupeKey?: string;
  visitorKey?: string | null;
  sessionKey?: string | null;
  userId?: string | null;
  organizationId?: string | null;
  valueCents?: number | null;
  currency?: string | null;
  livemode?: boolean;
  /** Non-personal properties only (plan key, interval, source...). */
  properties?: Record<string, string | number | boolean | null>;
}

type Tx = Pick<typeof db, "funnelEvent">;

/** Records a funnel event. With a dedupeKey, repeated calls are no-ops (returns false). */
export async function recordFunnelEvent(e: FunnelEventInput, tx: Tx = db): Promise<boolean> {
  try {
    const res = await tx.funnelEvent.createMany({
      data: [{
        name: e.name, dedupeKey: e.dedupeKey ?? null, visitorKey: e.visitorKey ?? null, sessionKey: e.sessionKey ?? null,
        userId: e.userId ?? null, organizationId: e.organizationId ?? null, valueCents: e.valueCents ?? null,
        currency: e.currency ?? null, livemode: e.livemode ?? false, properties: (e.properties ?? {}) as Prisma.InputJsonValue,
      }],
      skipDuplicates: true,
    });
    return res.count > 0;
  } catch (err) {
    logger.warn("funnel.record_failed", { name: e.name, err: String(err) });
    return false;
  }
}

export interface RequestAttribution {
  visitorKey: string | null;
  firstTouch: Touch | null;
  lastTouch: Touch | null;
  consent: ReturnType<typeof parseConsent>;
}

export async function readRequestAttribution(): Promise<RequestAttribution> {
  const jar = await cookies();
  return {
    visitorKey: jar.get(VISITOR_COOKIE)?.value ?? null,
    firstTouch: decodeTouch(jar.get(FIRST_TOUCH_COOKIE)?.value),
    lastTouch: decodeTouch(jar.get(LAST_TOUCH_COOKIE)?.value),
    consent: parseConsent(jar.get(CONSENT_COOKIE)?.value),
  };
}

/** Persists first- and last-touch attribution for an organization (at registration or purchase). */
export async function persistAttribution(
  target: { organizationId?: string | null; userId?: string | null; serviceOrderId?: string | null },
  attr: RequestAttribution,
  tx: Pick<typeof db, "marketingAttribution"> = db,
) {
  if (!attr.visitorKey) return;
  const rows: Prisma.MarketingAttributionCreateManyInput[] = [];
  for (const [touch, t] of [["first", attr.firstTouch], ["last", attr.lastTouch ?? attr.firstTouch]] as const) {
    if (!t) continue;
    rows.push({
      organizationId: target.organizationId ?? null, userId: target.userId ?? null, serviceOrderId: target.serviceOrderId ?? null,
      visitorKey: attr.visitorKey, touch, utmSource: t.utmSource, utmMedium: t.utmMedium, utmCampaign: t.utmCampaign,
      utmTerm: t.utmTerm, utmContent: t.utmContent,
      gclid: attr.consent.ads ? t.gclid : null, // click IDs only with ad-measurement consent
      landingPath: t.landingPath, referrer: t.referrer, capturedAt: new Date(t.at),
    });
  }
  if (rows.length) await tx.marketingAttribution.createMany({ data: rows });
}
