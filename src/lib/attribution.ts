/**
 * First-party attribution and consent cookies. Edge-safe (used by src/proxy.ts) and client-safe.
 * No personal data is stored in these cookies.
 */
export const VISITOR_COOKIE = "tp_vid";
export const FIRST_TOUCH_COOKIE = "tp_ft";
export const LAST_TOUCH_COOKIE = "tp_lt";
export const CONSENT_COOKIE = "tp_consent";
export const ONBOARDING_COOKIE = "tp_onb";
export const ATTRIBUTION_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

export interface Touch {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  gclid?: string;
  landingPath: string;
  referrer?: string;
  at: string;
}

const clip = (v: string | null | undefined, n = 150) => (v ? v.slice(0, n).replace(/[^\w\-.~:/ %+@,|]/g, "") || undefined : undefined);

/** Builds a touch from a landing URL. Returns null when the URL carries no campaign parameters. */
export function touchFromUrl(url: URL, referrer: string | null, now = new Date()): Touch | null {
  const p = url.searchParams;
  const touch: Touch = {
    utmSource: clip(p.get("utm_source")),
    utmMedium: clip(p.get("utm_medium")),
    utmCampaign: clip(p.get("utm_campaign")),
    utmTerm: clip(p.get("utm_term")),
    utmContent: clip(p.get("utm_content")),
    gclid: clip(p.get("gclid"), 200),
    landingPath: url.pathname.slice(0, 200),
    referrer: referrerHost(referrer, url.host),
    at: now.toISOString(),
  };
  const hasCampaign = touch.utmSource || touch.utmMedium || touch.utmCampaign || touch.gclid;
  return hasCampaign ? touch : null;
}

/** Organic/referral touch for a first visit without campaign parameters. */
export function organicTouch(url: URL, referrer: string | null, now = new Date()): Touch {
  return { landingPath: url.pathname.slice(0, 200), referrer: referrerHost(referrer, url.host), at: now.toISOString() };
}

function referrerHost(referrer: string | null, ownHost: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const h = new URL(referrer).host;
    return h && h !== ownHost ? h.slice(0, 120) : undefined; // host only, never full URLs (may contain PII)
  } catch {
    return undefined;
  }
}

export function encodeTouch(t: Touch): string {
  return encodeURIComponent(JSON.stringify(t));
}

export function decodeTouch(v: string | undefined | null): Touch | null {
  if (!v) return null;
  try {
    const t = JSON.parse(decodeURIComponent(v)) as Touch;
    return typeof t === "object" && t && typeof t.landingPath === "string" ? t : null;
  } catch {
    return null;
  }
}

export interface Consent {
  analytics: boolean;
  ads: boolean;
  decided: boolean;
}

/** Cookie format: "v1.a1.m0" (analytics on, ads/marketing off). Missing → undecided, everything off. */
export function parseConsent(v: string | undefined | null): Consent {
  const m = /^v1\.a([01])\.m([01])$/.exec(v ?? "");
  if (!m) return { analytics: false, ads: false, decided: false };
  return { analytics: m[1] === "1", ads: m[2] === "1", decided: true };
}

export function serializeConsent(c: { analytics: boolean; ads: boolean }): string {
  return `v1.a${c.analytics ? 1 : 0}.m${c.ads ? 1 : 0}`;
}
