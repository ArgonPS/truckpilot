import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function createClient() {
  // `next build` imports route modules to collect their config, which creates this client. The
  // production image is built without a database, so the build gets a placeholder URL; no query
  // runs during the build (pages that read data are dynamic), so it is never connected to.
  const connectionString =
    process.env.DATABASE_URL ??
    (process.env.NEXT_PHASE === "phase-production-build" ? "postgresql://build:build@127.0.0.1:1/build" : undefined);
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
