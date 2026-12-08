import "server-only";
import type { CarrierDataProvider } from "./types";
import { MockCarrierProvider } from "./mock";
import { QcMobileCarrierProvider } from "./qcmobile";

export type { CarrierDataProvider, CarrierRecord, LookupResult } from "./types";

class NotConfiguredProvider implements CarrierDataProvider {
  readonly name = "not_configured";
  readonly isTestData = false;
  async lookupByUsdot() {
    return { status: "unavailable" as const, source: this.name, reason: "not_configured" as const };
  }
}

let cached: CarrierDataProvider | undefined;

/** Selects the provider from env. Production never silently falls back to mock data. */
export function getCarrierProvider(): CarrierDataProvider {
  if (cached) return cached;
  const name = process.env.FMCSA_PROVIDER ?? "mock";
  if (name === "qcmobile" && process.env.FMCSA_WEBKEY) {
    cached = new QcMobileCarrierProvider(process.env.FMCSA_WEBKEY, process.env.FMCSA_BASE_URL);
  } else if (name === "mock" && process.env.NODE_ENV !== "production") {
    cached = new MockCarrierProvider();
  } else {
    cached = new NotConfiguredProvider();
  }
  return cached;
}
