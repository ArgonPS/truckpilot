import { execSync } from "node:child_process";
import { config as loadEnv } from "dotenv";

/**
 * Prepares the dedicated test database non-destructively: applies pending migrations and
 * upserts reference data. Tests create uniquely-named fixtures, so no reset is needed.
 * In CI, the database is created fresh per run.
 */
export default function setup() {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://truckpilot:truckpilot@localhost:5432/truckpilot_test";
  if (!/_test\b/.test(url)) throw new Error("TEST_DATABASE_URL must point to a database whose name ends in _test");
  const env = { ...process.env, DATABASE_URL: url, SEED_DEMO: "false" };
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "pipe" });
}
