import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import { parse } from "csv-parse";
import pg from "pg";
import { CENSUS_DATASET_ID, normalizeCensusRow, type CensusDbRow } from "@/server/providers/fmcsa/census";

/**
 * Bulk import of the FMCSA Company Census CSV into `carrier_records`.
 *
 * Safety properties:
 * - Rows stream into an UNLOGGED staging table first; `carrier_records` is only touched inside one
 *   transaction after validation, so a failed or truncated import leaves the previous dataset intact.
 * - Full mode refuses to apply a file that is much smaller than the current dataset (minRatio).
 * - Incremental mode only upserts; it never deletes.
 * - An advisory lock prevents two imports running at once.
 * - Personal columns (officers, email, phone, cell, fax) are never read (see normalizeCensusRow).
 */
export interface CensusImportOptions {
  connectionString: string;
  input: Readable;
  mode: "full" | "incremental";
  fileName?: string;
  sourcePublishedAt?: Date | null;
  /** Full mode: minimum staged rows as a fraction of current rows (default 0.9). */
  minRatio?: number;
  batchSize?: number;
  onProgress?: (rowsRead: number) => void;
}

export interface CensusImportResult {
  importId: string;
  status: "SUCCEEDED" | "FAILED";
  rowsRead: number;
  rowsApplied: number;
  rowsRejected: number;
  rowsRemoved: number;
  error?: string;
}

const COLUMNS: { col: string; key: keyof CensusDbRow; cast?: string }[] = [
  { col: "usdot_number", key: "usdotNumber" }, { col: "legal_name", key: "legalName" }, { col: "dba_name", key: "dbaName" },
  { col: "mc_numbers", key: "mcNumbers", cast: "text[]" }, { col: "status_code", key: "statusCode" },
  { col: "carrier_operation", key: "carrierOperation" }, { col: "classification", key: "classification" },
  { col: "phy_street", key: "phyStreet" }, { col: "phy_city", key: "phyCity" }, { col: "phy_state", key: "phyState" },
  { col: "phy_zip", key: "phyZip" }, { col: "phy_country", key: "phyCountry" }, { col: "mail_city", key: "mailCity" },
  { col: "mail_state", key: "mailState" }, { col: "mail_zip", key: "mailZip" }, { col: "mail_country", key: "mailCountry" },
  { col: "power_units", key: "powerUnits", cast: "int" }, { col: "trucks", key: "trucks", cast: "int" },
  { col: "total_drivers", key: "totalDrivers", cast: "int" }, { col: "total_cdl", key: "totalCdl", cast: "int" },
  { col: "hazmat", key: "hazmat", cast: "boolean" }, { col: "cargo", key: "cargo", cast: "text[]" },
  { col: "mcs150_date", key: "mcs150Date", cast: "date" }, { col: "mcs150_mileage", key: "mcs150Mileage", cast: "int" },
  { col: "mcs150_mileage_year", key: "mcs150MileageYear", cast: "int" }, { col: "add_date", key: "addDate", cast: "date" },
  { col: "safety_rating", key: "safetyRating" }, { col: "safety_rating_date", key: "safetyRatingDate", cast: "date" },
];
const COL_LIST = COLUMNS.map((c) => `"${c.col}"`).join(", ");
const LOCK_KEY = 72_310_001;

export async function importCarrierCensus(opts: CensusImportOptions): Promise<CensusImportResult> {
  const pool = new pg.Pool({ connectionString: opts.connectionString, max: 2 });
  const client = await pool.connect();
  const batchSize = opts.batchSize ?? 1000;
  const hash = createHash("sha256");
  let rowsRead = 0, rowsRejected = 0, rowsApplied = 0, rowsRemoved = 0;
  let importId = "";
  try {
    const locked = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock($1) AS ok", [LOCK_KEY]);
    if (!locked.rows[0].ok) throw new Error("Another carrier census import is already running");

    importId = (
      await client.query<{ id: string }>(
        `INSERT INTO carrier_dataset_imports (id, source, dataset_id, mode, status, file_name, source_published_at)
         VALUES (gen_random_uuid(), 'fmcsa_company_census', $1, $2, 'RUNNING', $3, $4) RETURNING id`,
        [CENSUS_DATASET_ID, opts.mode, opts.fileName ?? null, opts.sourcePublishedAt ?? null],
      )
    ).rows[0].id;

    await client.query("DROP TABLE IF EXISTS carrier_records_staging");
    await client.query(`CREATE UNLOGGED TABLE carrier_records_staging (LIKE carrier_records INCLUDING DEFAULTS)`);
    await client.query(`ALTER TABLE carrier_records_staging ADD PRIMARY KEY (usdot_number)`);

    let batch: CensusDbRow[] = [];
    const flush = async () => {
      if (!batch.length) return;
      const values: unknown[] = [];
      const tuples = batch.map((row, i) => {
        const base = i * (COLUMNS.length + 1);
        COLUMNS.forEach((c) => values.push(row[c.key]));
        values.push(importId);
        return `(${COLUMNS.map((c, j) => `$${base + j + 1}${c.cast ? `::${c.cast}` : ""}`).join(", ")}, $${base + COLUMNS.length + 1}::uuid)`;
      });
      await client.query(
        `INSERT INTO carrier_records_staging (${COL_LIST}, import_id) VALUES ${tuples.join(", ")}
         ON CONFLICT (usdot_number) DO UPDATE SET ${COLUMNS.slice(1).map((c) => `"${c.col}" = EXCLUDED."${c.col}"`).join(", ")}`,
        values,
      );
      batch = [];
    };

    const parser = opts.input.pipe(parse({ columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), bom: true, relax_column_count: true, skip_empty_lines: true }));
    opts.input.on("data", (chunk: Buffer | string) => hash.update(chunk));
    for await (const raw of parser as AsyncIterable<Record<string, string>>) {
      rowsRead++;
      const row = normalizeCensusRow(raw);
      if (!row) { rowsRejected++; continue; }
      // De-duplicate within a batch (later row wins), Postgres rejects duplicate keys in one INSERT.
      const idx = batch.findIndex((b) => b.usdotNumber === row.usdotNumber);
      if (idx >= 0) batch[idx] = row; else batch.push(row);
      if (batch.length >= batchSize) await flush();
      if (rowsRead % 50_000 === 0) opts.onProgress?.(rowsRead);
    }
    await flush();

    const staged = Number((await client.query<{ n: string }>("SELECT count(*) AS n FROM carrier_records_staging")).rows[0].n);
    if (staged === 0) throw new Error("No valid rows in the file; previous dataset kept");
    if (opts.mode === "full") {
      const current = Number((await client.query<{ n: string }>("SELECT count(*) AS n FROM carrier_records")).rows[0].n);
      const minRatio = opts.minRatio ?? 0.9;
      if (current > 0 && staged < current * minRatio) {
        throw new Error(`File has ${staged} valid rows but the current dataset has ${current} (minimum ratio ${minRatio}); previous dataset kept`);
      }
    }

    await client.query("BEGIN");
    try {
      const upsert = await client.query(
        `INSERT INTO carrier_records (${COL_LIST}, import_id, updated_at)
         SELECT ${COL_LIST}, import_id, now() FROM carrier_records_staging
         ON CONFLICT (usdot_number) DO UPDATE SET ${COLUMNS.slice(1).map((c) => `"${c.col}" = EXCLUDED."${c.col}"`).join(", ")}, import_id = EXCLUDED.import_id, updated_at = now()
         WHERE (${COLUMNS.slice(1).map((c) => `carrier_records."${c.col}"`).join(", ")}) IS DISTINCT FROM (${COLUMNS.slice(1).map((c) => `EXCLUDED."${c.col}"`).join(", ")})`,
      );
      rowsApplied = upsert.rowCount ?? 0;
      if (opts.mode === "full") {
        const del = await client.query(`DELETE FROM carrier_records c WHERE NOT EXISTS (SELECT 1 FROM carrier_records_staging s WHERE s.usdot_number = c.usdot_number)`);
        rowsRemoved = del.rowCount ?? 0;
      }
      await client.query(`UPDATE carrier_dataset_imports SET is_current = false WHERE is_current = true`);
      await client.query(
        `UPDATE carrier_dataset_imports SET status = 'SUCCEEDED', is_current = true, finished_at = now(), rows_read = $2, rows_applied = $3, rows_rejected = $4, rows_removed = $5, file_sha256 = $6 WHERE id = $1`,
        [importId, rowsRead, rowsApplied, rowsRejected, rowsRemoved, hash.digest("hex")],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
    return { importId, status: "SUCCEEDED", rowsRead, rowsApplied, rowsRejected, rowsRemoved };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (importId) {
      await client.query(
        `UPDATE carrier_dataset_imports SET status = 'FAILED', finished_at = now(), rows_read = $2, rows_rejected = $3, error = $4 WHERE id = $1`,
        [importId, rowsRead, rowsRejected, message.slice(0, 2000)],
      ).catch(() => undefined);
    }
    return { importId, status: "FAILED", rowsRead, rowsApplied: 0, rowsRejected, rowsRemoved: 0, error: message };
  } finally {
    await client.query("DROP TABLE IF EXISTS carrier_records_staging").catch(() => undefined);
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => undefined);
    client.release();
    await pool.end();
  }
}
