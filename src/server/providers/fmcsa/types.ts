/** Normalized carrier record. Every field may be null: missing public data is never a violation. */
export interface CarrierRecord {
  usdotNumber: string;
  legalName: string | null;
  dbaName: string | null;
  mcNumber: string | null;
  physicalAddress: { street: string | null; city: string | null; state: string | null; postalCode: string | null; country: string | null } | null;
  phone: string | null;
  carrierOperation: string | null; // e.g. "Interstate"
  allowedToOperate: boolean | null;
  outOfService: boolean | null;
  outOfServiceDate: string | null;
  operatingAuthorityStatus: string | null;
  powerUnits: number | null;
  drivers: number | null;
  safetyRating: string | null;
  safetyRatingDate: string | null;
  inspections: { vehicle: number | null; driver: number | null; hazmat: number | null } | null;
}

export type LookupResult =
  | { status: "found"; record: CarrierRecord; source: string; isTestData: boolean; retrievedAt: string; raw: unknown }
  | { status: "not_found"; source: string; isTestData: boolean; retrievedAt: string }
  | { status: "unavailable"; source: string; reason: "not_configured" | "rate_limited" | "upstream_error" | "timeout"; retryAfterSeconds?: number };

export interface CarrierDataProvider {
  readonly name: string;
  readonly isTestData: boolean;
  lookupByUsdot(usdotNumber: string): Promise<LookupResult>;
}
