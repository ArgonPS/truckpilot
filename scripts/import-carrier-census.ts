/**
 * Imports the FMCSA Company Census (data.transportation.gov az4n-8mr2) into the local carrier table.
 *
 *   pnpm carriers:import --file ./census.csv [--mode full|incremental] [--published-at 2026-12-06] [--min-ratio 0.9]
 *   pnpm carriers:import --url "https://data.transportation.gov/api/views/az4n-8mr2/rows.csv?accessType=DOWNLOAD"
 *
 * Run it on a schedule (daily) from a worker in an environment that can reach data.transportation.gov.
 * A failed import leaves the previous dataset in place.
 */
import { createReadStream } from "node:fs";
import { basename } from "node:path";
import { Readable } from "node:stream";
import { config as loadEnv } from "dotenv";
import { importCarrierCensus } from "../src/server/carriers/census-import";

loadEnv();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const file = arg("file");
  const url = arg("url");
  const mode = (arg("mode") ?? "full") as "full" | "incremental";
  if (!file && !url) throw new Error("Pass --file <path> or --url <url>");
  if (mode !== "full" && mode !== "incremental") throw new Error("--mode must be full or incremental");
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  let input: Readable;
  let fileName: string;
  if (file) {
    input = createReadStream(file);
    fileName = basename(file);
  } else {
    const headers: Record<string, string> = {};
    if (process.env.SOCRATA_APP_TOKEN) headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
    const res = await fetch(url!, { headers });
    if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`);
    input = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
    fileName = new URL(url!).pathname;
  }
  const publishedAt = arg("published-at");
  const result = await importCarrierCensus({
    connectionString, input, mode, fileName,
    sourcePublishedAt: publishedAt ? new Date(`${publishedAt}T00:00:00Z`) : null,
    minRatio: arg("min-ratio") ? Number(arg("min-ratio")) : undefined,
    onProgress: (n) => console.log(`… ${n.toLocaleString()} rows read`),
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "SUCCEEDED") process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
