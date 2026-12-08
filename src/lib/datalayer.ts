/**
 * Client-side analytics events (Google Tag Manager dataLayer). Never include personal data:
 * no names, emails, phone numbers, USDOT numbers, driver or document information.
 * GTM itself only loads after consent (see components/analytics/tag-manager.tsx).
 */
type Params = Record<string, string | number | boolean | null | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export function pushEvent(event: string, params: Params = {}) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push({ event, ...params });
}
