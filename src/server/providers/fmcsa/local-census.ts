import "server-only";
import { db } from "@/server/db/client";
import type { CarrierDataProvider, LookupResult } from "./types";
import { censusRowToCarrierRecord } from "./census";

/**
 * Reads the locally imported FMCSA Company Census (see scripts/import-carrier-census.ts).
 * Reports "not_configured" until a dataset has been imported successfully, so the chain moves on.
 */
export class LocalCensusProvider implements CarrierDataProvider {
  readonly name = "local_census";
  readonly label = "FMCSA Company Census (local copy)";
  readonly isTestData = false;

  async lookupByUsdot(usdotNumber: string): Promise<LookupResult> {
    const current = await db.carrierDatasetImport.findFirst({ where: { isCurrent: true, status: "SUCCEEDED" }, orderBy: { finishedAt: "desc" } });
    if (!current) return { status: "unavailable", source: this.name, reason: "not_configured" };
    const row = await db.carrierRecord.findUnique({ where: { usdotNumber } });
    const retrievedAt = new Date().toISOString();
    const freshness = (current.sourcePublishedAt ?? current.finishedAt ?? current.startedAt).toISOString();
    if (!row) return { status: "not_found", source: this.name, isTestData: false, retrievedAt };
    return { status: "found", record: censusRowToCarrierRecord(row, freshness), source: this.name, isTestData: false, retrievedAt, raw: null };
  }
}
