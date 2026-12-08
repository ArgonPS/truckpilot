/** Normalized carrier record. Every field may be null: missing public data is never a violation. */
export interface CarrierAddress {
  street: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
}

export interface CarrierRecord {
  usdotNumber: string;
  legalName: string | null;
  dbaName: string | null;
  mcNumber: string | null;
  physicalAddress: CarrierAddress | null;
  /** Mailing address: city/state/postal code only (street omitted to minimize personal data). */
  mailingAddress: CarrierAddress | null;
  phone: string | null;
  carrierOperation: string | null; // e.g. "Interstate"
  /** e.g. ["Authorized for hire", "Private property"] */
  operationClassification: string[] | null;
  /** USDOT registration status as published (e.g. "Active", "Inactive"). */
  registrationStatus: string | null;
  allowedToOperate: boolean | null;
  outOfService: boolean | null;
  outOfServiceDate: string | null;
  operatingAuthorityStatus: string | null;
  powerUnits: number | null;
  drivers: number | null;
  cargoCarried: string[] | null;
  hazmat: boolean | null;
  mcs150Date: string | null;
  mcs150Mileage: { miles: number | null; year: number | null } | null;
  safetyRating: string | null;
  safetyRatingDate: string | null;
  inspections: { vehicle: number | null; driver: number | null; hazmat: number | null } | null;
  /** Insurance on file (BIPD etc.). Not in the census; only some providers expose it. */
  insurance: { bipdOnFile: string | null; cargoOnFile: string | null; bondOnFile: string | null } | null;
  /** When the upstream dataset was last refreshed, if the provider reports it. */
  sourceUpdatedAt: string | null;
}

export type UnavailableReason = "not_configured" | "rate_limited" | "upstream_error" | "timeout" | "disabled" | "circuit_open";

export type LookupResult =
  | { status: "found"; record: CarrierRecord; source: string; isTestData: boolean; retrievedAt: string; raw: unknown }
  | { status: "not_found"; source: string; isTestData: boolean; retrievedAt: string }
  | { status: "unavailable"; source: string; reason: UnavailableReason; retryAfterSeconds?: number };

export interface CarrierDataProvider {
  readonly name: string;
  readonly isTestData: boolean;
  /** Human label shown next to results ("FMCSA Company Census", ...). */
  readonly label: string;
  lookupByUsdot(usdotNumber: string, opts?: { signal?: AbortSignal }): Promise<LookupResult>;
}

/** Keys of CarrierRecord the UI lists as "not available from this source" when null. */
export const CARRIER_DISPLAY_FIELDS = [
  "legalName", "dbaName", "mcNumber", "physicalAddress", "mailingAddress", "carrierOperation", "operationClassification",
  "registrationStatus", "operatingAuthorityStatus", "powerUnits", "drivers", "cargoCarried", "mcs150Date",
  "safetyRating", "inspections", "insurance",
] as const satisfies readonly (keyof CarrierRecord)[];

export function emptyCarrierRecord(usdotNumber: string): CarrierRecord {
  return {
    usdotNumber, legalName: null, dbaName: null, mcNumber: null, physicalAddress: null, mailingAddress: null, phone: null,
    carrierOperation: null, operationClassification: null, registrationStatus: null, allowedToOperate: null, outOfService: null,
    outOfServiceDate: null, operatingAuthorityStatus: null, powerUnits: null, drivers: null, cargoCarried: null, hazmat: null,
    mcs150Date: null, mcs150Mileage: null, safetyRating: null, safetyRatingDate: null, inspections: null, insurance: null,
    sourceUpdatedAt: null,
  };
}

export function unavailableFields(record: CarrierRecord): string[] {
  return CARRIER_DISPLAY_FIELDS.filter((k) => {
    const v = record[k];
    return v === null || (Array.isArray(v) && v.length === 0);
  });
}
