import { emptyCarrierRecord, type CarrierDataProvider, type CarrierRecord, type LookupResult } from "./types";

/**
 * FMCSA QCMobile API adapter (https://mobile.fmcsa.dot.gov/QCDevsite/docs/qcApi).
 * Requires a free webKey. Elements are only present when they have a value, so every field is
 * read defensively and missing values stay null.
 */
type Raw = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const yn = (v: unknown) => (v === "Y" ? true : v === "N" ? false : null);

export function normalizeQcCarrier(usdotNumber: string, carrier: Raw): CarrierRecord {
  const op = carrier.carrierOperation as Raw | undefined;
  return {
    ...emptyCarrierRecord(usdotNumber),
    legalName: str(carrier.legalName),
    dbaName: str(carrier.dbaName),
    mcNumber: str(carrier.mcNumber),
    physicalAddress: {
      street: str(carrier.phyStreet), city: str(carrier.phyCity), state: str(carrier.phyState),
      postalCode: str(carrier.phyZip ?? carrier.phyZipcode), country: str(carrier.phyCountry),
    },
    phone: str(carrier.telephone),
    carrierOperation: str(op?.carrierOperationDesc ?? carrier.carrierOperation),
    allowedToOperate: yn(carrier.allowToOperate ?? carrier.allowedToOperate),
    outOfService: yn(carrier.outOfService),
    outOfServiceDate: str(carrier.outOfServiceDate),
    operatingAuthorityStatus: str(carrier.commonAuthorityStatus),
    powerUnits: num(carrier.totalPowerUnits),
    drivers: num(carrier.totalDrivers),
    safetyRating: str(carrier.safetyRating),
    safetyRatingDate: str(carrier.safetyRatingDate),
    inspections: {
      vehicle: num(carrier.vehicleInsp), driver: num(carrier.driverInsp), hazmat: num(carrier.hazmatInsp),
    },
    registrationStatus: str(carrier.statusCode) === "A" ? "Active" : str(carrier.statusCode) === "I" ? "Inactive" : null,
    // QCMobile exposes an "mcs150Outdated" flag rather than the filing date, so mcs150Date stays null.
    insurance: carrier.bipdInsuranceOnFile !== undefined || carrier.cargoInsuranceOnFile !== undefined || carrier.bondInsuranceOnFile !== undefined
      ? { bipdOnFile: str(carrier.bipdInsuranceOnFile), cargoOnFile: str(carrier.cargoInsuranceOnFile), bondOnFile: str(carrier.bondInsuranceOnFile) }
      : null,
  };
}

export class QcMobileCarrierProvider implements CarrierDataProvider {
  readonly name = "fmcsa_qc_mobile";
  readonly label = "FMCSA QCMobile API";
  readonly isTestData = false;
  constructor(private readonly webKey: string, private readonly baseUrl = "https://mobile.fmcsa.dot.gov/qc/services") {}

  async lookupByUsdot(usdotNumber: string, opts?: { signal?: AbortSignal }): Promise<LookupResult> {
    const url = `${this.baseUrl}/carriers/${encodeURIComponent(usdotNumber)}?webKey=${encodeURIComponent(this.webKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    opts?.signal?.addEventListener("abort", () => controller.abort(), { once: true });
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" }, cache: "no-store" });
      const retrievedAt = new Date().toISOString();
      if (res.status === 429) {
        return { status: "unavailable", source: this.name, reason: "rate_limited", retryAfterSeconds: Number(res.headers.get("retry-after")) || 60 };
      }
      if (res.status === 404) return { status: "not_found", source: this.name, isTestData: false, retrievedAt };
      if (!res.ok) return { status: "unavailable", source: this.name, reason: "upstream_error" };
      const body = (await res.json()) as { content?: { carrier?: Raw } | null };
      const carrier = body.content?.carrier;
      if (!carrier) return { status: "not_found", source: this.name, isTestData: false, retrievedAt };
      return { status: "found", record: normalizeQcCarrier(usdotNumber, carrier), source: this.name, isTestData: false, retrievedAt, raw: body };
    } catch (err) {
      const aborted = err instanceof Error && err.name === "AbortError";
      return { status: "unavailable", source: this.name, reason: aborted ? "timeout" : "upstream_error" };
    } finally {
      clearTimeout(timer);
    }
  }
}
