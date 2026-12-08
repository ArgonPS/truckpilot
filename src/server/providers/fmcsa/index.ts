import "server-only";
import type { CarrierDataProvider } from "./types";
import { MockCarrierProvider } from "./mock";
import { QcMobileCarrierProvider } from "./qcmobile";
import { SocrataCensusProvider } from "./socrata";
import { LocalCensusProvider } from "./local-census";

export type { CarrierDataProvider, CarrierRecord, LookupResult, UnavailableReason } from "./types";

export const PROVIDER_NAMES = ["local_census", "fmcsa_qc_mobile", "socrata_census", "mock"] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

export const PROVIDER_LABELS: Record<string, string> = {
  local_census: "FMCSA Company Census (local copy)",
  fmcsa_qc_mobile: "FMCSA QCMobile API",
  socrata_census: "FMCSA Company Census (data.transportation.gov)",
  mock: "Development test data (fictitious carriers)",
  cache: "Cached public record",
};

const isProd = () => process.env.NODE_ENV === "production";

/**
 * Providers enabled by environment. CARRIER_PROVIDERS is a comma list; the legacy FMCSA_PROVIDER=mock
 * still enables the mock. Admin settings then decide order and can disable any of these, but can never
 * enable a provider the environment did not configure, and the mock never runs in production.
 */
export function enabledProviderNames(): ProviderName[] {
  const raw = process.env.CARRIER_PROVIDERS ?? (process.env.FMCSA_PROVIDER === "mock" ? "mock" : isProd() ? "local_census,fmcsa_qc_mobile,socrata_census" : "mock");
  const names = raw.split(",").map((s) => s.trim()).filter((s): s is ProviderName => (PROVIDER_NAMES as readonly string[]).includes(s));
  return names.filter((n) => {
    if (n === "mock") return !isProd();
    if (n === "fmcsa_qc_mobile") return Boolean(process.env.FMCSA_WEBKEY);
    return true;
  });
}

const instances = new Map<ProviderName, CarrierDataProvider>();

export function getProvider(name: ProviderName): CarrierDataProvider | null {
  if (!enabledProviderNames().includes(name)) return null;
  const existing = instances.get(name);
  if (existing) return existing;
  let p: CarrierDataProvider;
  switch (name) {
    case "local_census": p = new LocalCensusProvider(); break;
    case "fmcsa_qc_mobile": p = new QcMobileCarrierProvider(process.env.FMCSA_WEBKEY!, process.env.FMCSA_BASE_URL || undefined); break;
    case "socrata_census": p = new SocrataCensusProvider(process.env.SOCRATA_APP_TOKEN || undefined, process.env.SOCRATA_BASE_URL || undefined); break;
    case "mock": p = new MockCarrierProvider(); break;
  }
  instances.set(name, p);
  return p;
}

/** Test hook: replace a provider instance (integration tests for failover). */
export function __setProviderForTests(name: ProviderName, provider: CarrierDataProvider | null) {
  if (provider) instances.set(name, provider);
  else instances.delete(name);
}
