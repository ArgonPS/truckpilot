"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CONSENT_COOKIE, parseConsent, type Consent } from "@/lib/attribution";

/**
 * Cookie consent banner + consent-gated Google tags (Consent Mode v2).
 * Nothing from Google loads until the visitor allows analytics or ad measurement.
 * Re-open with: window.dispatchEvent(new Event("tp:open-consent")).
 */
interface TrackingConfig {
  consentBanner: boolean;
  gtmContainerId: string;
  ga4MeasurementId: string;
  googleAdsId: string;
  googleAdsPurchaseLabel: string;
}

function readConsent(): Consent {
  const m = document.cookie.split("; ").find((c) => c.startsWith(`${CONSENT_COOKIE}=`));
  return parseConsent(m ? decodeURIComponent(m.split("=")[1]) : null);
}

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    gtag?: Gtag;
  }
}

function ensureGtag(): Gtag {
  window.dataLayer = window.dataLayer ?? [];
  if (!window.gtag) {
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params -- gtag requires the arguments object
      window.dataLayer!.push(arguments);
    };
    window.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied", wait_for_update: 500 });
  }
  return window.gtag;
}

function loadScript(src: string, id: string) {
  if (document.getElementById(id)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  s.id = id;
  document.head.appendChild(s);
}

function applyTags(cfg: TrackingConfig, c: Consent) {
  const gtag = ensureGtag();
  gtag("consent", "update", {
    analytics_storage: c.analytics ? "granted" : "denied",
    ad_storage: c.ads ? "granted" : "denied",
    ad_user_data: c.ads ? "granted" : "denied",
    ad_personalization: "denied", // never used for remarketing audiences from this site
  });
  if (!c.analytics && !c.ads) return;
  if (cfg.gtmContainerId) {
    window.dataLayer!.push({ "gtm.start": Date.now(), event: "gtm.js" });
    loadScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(cfg.gtmContainerId)}`, "tp-gtm");
    return;
  }
  const primary = (c.analytics && cfg.ga4MeasurementId) || (c.ads && cfg.googleAdsId);
  if (!primary) return;
  loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(primary)}`, "tp-gtag");
  gtag("js", new Date());
  if (c.analytics && cfg.ga4MeasurementId) gtag("config", cfg.ga4MeasurementId, { anonymize_ip: true, allow_google_signals: false });
  if (c.ads && cfg.googleAdsId) gtag("config", cfg.googleAdsId, { allow_enhanced_conversions: false });
}

export function ConsentAndTags() {
  const [cfg, setCfg] = useState<TrackingConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [choice, setChoice] = useState({ analytics: false, ads: false });

  useEffect(() => {
    let alive = true;
    fetch("/api/tracking-config")
      .then((r) => (r.ok ? r.json() : null))
      .then((c: TrackingConfig | null) => {
        if (!alive || !c) return;
        setCfg(c);
        const current = readConsent();
        if (current.decided) applyTags(c, current);
        else if (c.consentBanner) setOpen(true);
      })
      .catch(() => undefined);
    const reopen = () => {
      setChoice(readConsent());
      setCustom(true);
      setOpen(true);
    };
    window.addEventListener("tp:open-consent", reopen);
    return () => {
      alive = false;
      window.removeEventListener("tp:open-consent", reopen);
    };
  }, []);

  const save = useCallback(async (c: { analytics: boolean; ads: boolean }) => {
    setOpen(false);
    await fetch("/api/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) }).catch(() => undefined);
    if (cfg) applyTags(cfg, { ...c, decided: true });
  }, [cfg]);

  if (!open) return null;
  return (
    <div role="dialog" aria-label="Cookie preferences" aria-live="polite" className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 p-4 shadow-lg backdrop-blur sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-md sm:rounded-xl sm:border" data-testid="consent-banner">
      <p className="text-sm font-semibold">Cookies</p>
      <p className="mt-1 text-xs text-muted-foreground">
        We use essential cookies to run the site. With your permission we also use analytics and ad-measurement cookies to understand which pages and ads work.
        We never send driver, financial or document information to advertising platforms. <Link href="/privacy" className="underline">Privacy policy</Link>
      </p>
      {custom && (
        <div className="mt-3 grid gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked disabled className="size-4" /> Essential (always on)</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={choice.analytics} onChange={(e) => setChoice((c) => ({ ...c, analytics: e.target.checked }))} /> Analytics</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={choice.ads} onChange={(e) => setChoice((c) => ({ ...c, ads: e.target.checked }))} /> Ad measurement</label>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {custom ? (
          <Button size="sm" onClick={() => save(choice)}>Save choices</Button>
        ) : (
          <>
            <Button size="sm" onClick={() => save({ analytics: true, ads: true })}>Accept all</Button>
            <Button size="sm" variant="outline" onClick={() => save({ analytics: false, ads: false })}>Essential only</Button>
            <Button size="sm" variant="ghost" onClick={() => setCustom(true)}>Customize</Button>
          </>
        )}
      </div>
    </div>
  );
}

export function CookiePreferencesLink({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("tp:open-consent"))}>
      Cookie preferences
    </button>
  );
}
