import type { CarrierDataProvider, LookupResult } from "./types";
import { CENSUS_DATASET_ID, censusRowToCarrierRecord, normalizeCensusRow } from "./census";

/**
 * Live lookup against the FMCSA Company Census on data.transportation.gov (Socrata SODA API).
 * Public data; an app token (X-App-Token) is optional but raises throttling limits.
 * Only non-personal columns are requested via $select.
 */
const SELECT = [
  "dot_number", "legal_name", "dba_name", "status_code", "carrier_operation", "classdef",
  "phy_street", "phy_city", "phy_state", "phy_zip", "phy_country",
  "carrier_mailing_city", "carrier_mailing_state", "carrier_mailing_zip", "carrier_mailing_country",
  "power_units", "truck_units", "total_drivers", "total_cdl", "hm_ind",
  "docket1prefix", "docket1", "docket2prefix", "docket2", "docket3prefix", "docket3",
  "mcs150_date", "mcs150_mileage", "mcs150_mileage_year", "add_date", "safety_rating", "safety_rating_date",
  "crgo_genfreight", "crgo_household", "crgo_metalsheet", "crgo_motoveh", "crgo_drivetow", "crgo_logpole", "crgo_bldgmat",
  "crgo_mobilehome", "crgo_machlrg", "crgo_produce", "crgo_liqgas", "crgo_intermodal", "crgo_passengers", "crgo_oilfield",
  "crgo_livestock", "crgo_grainfeed", "crgo_coalcoke", "crgo_meat", "crgo_garbage", "crgo_usmail", "crgo_chem",
  "crgo_drybulk", "crgo_coldfood", "crgo_beverages", "crgo_paperprod", "crgo_utility", "crgo_farmsupp", "crgo_construct",
  "crgo_waterwell", "crgo_cargoothr", "crgo_cargoothr_desc",
].join(",");

export class SocrataCensusProvider implements CarrierDataProvider {
  readonly name = "socrata_census";
  readonly label = "FMCSA Company Census (data.transportation.gov)";
  readonly isTestData = false;
  constructor(
    private readonly appToken: string | undefined,
    private readonly baseUrl = "https://data.transportation.gov",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  buildUrl(usdotNumber: string): string {
    const params = new URLSearchParams({ $select: SELECT, $where: `dot_number = ${Number(usdotNumber)}`, $limit: "1" });
    return `${this.baseUrl}/resource/${CENSUS_DATASET_ID}.json?${params.toString()}`;
  }

  async lookupByUsdot(usdotNumber: string, opts?: { signal?: AbortSignal }): Promise<LookupResult> {
    if (!/^\d{1,8}$/.test(usdotNumber)) return { status: "not_found", source: this.name, isTestData: false, retrievedAt: new Date().toISOString() };
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.appToken) headers["X-App-Token"] = this.appToken;
    try {
      const res = await this.fetchImpl(this.buildUrl(usdotNumber), { headers, signal: opts?.signal, cache: "no-store" });
      const retrievedAt = new Date().toISOString();
      if (res.status === 429) return { status: "unavailable", source: this.name, reason: "rate_limited", retryAfterSeconds: Number(res.headers.get("retry-after")) || 60 };
      if (!res.ok) return { status: "unavailable", source: this.name, reason: "upstream_error" };
      const rows = (await res.json()) as unknown;
      if (!Array.isArray(rows)) return { status: "unavailable", source: this.name, reason: "upstream_error" };
      const row = rows[0] ? normalizeCensusRow(rows[0] as Record<string, unknown>) : null;
      if (!row) return { status: "not_found", source: this.name, isTestData: false, retrievedAt };
      // The census row has no per-record update stamp; mcs150_date is shown separately.
      return { status: "found", record: censusRowToCarrierRecord(row, null), source: this.name, isTestData: false, retrievedAt, raw: rows[0] };
    } catch (err) {
      const aborted = err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
      return { status: "unavailable", source: this.name, reason: aborted ? "timeout" : "upstream_error" };
    }
  }
}
