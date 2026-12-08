import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { getCarrierProvider, type LookupResult } from "@/server/providers/fmcsa";
import { logger } from "@/lib/logger";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function normalizeUsdot(input: string): string | null {
  const digits = input.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length >= 1 && digits.length <= 8 ? digits : null;
}

/**
 * Looks up a carrier with a 24h cache backed by immutable snapshots. Never fabricates data:
 * an unavailable provider returns "unavailable" so the UI can offer manual entry.
 */
export async function lookupCarrier(usdotInput: string): Promise<LookupResult> {
  const usdot = normalizeUsdot(usdotInput);
  const provider = getCarrierProvider();
  if (!usdot) return { status: "not_found", source: provider.name, isTestData: provider.isTestData, retrievedAt: new Date().toISOString() };

  const recent = await db.carrierDataSnapshot.findFirst({
    where: { usdotNumber: usdot, provider: provider.name, retrievedAt: { gte: new Date(Date.now() - CACHE_TTL_MS) } },
    orderBy: { retrievedAt: "desc" },
  });
  if (recent) {
    return { status: "found", record: recent.normalized as never, source: recent.provider, isTestData: recent.isTestData, retrievedAt: recent.retrievedAt.toISOString(), raw: null };
  }

  const result = await provider.lookupByUsdot(usdot);
  if (result.status === "found") {
    const normalized = result.record as unknown as Prisma.InputJsonValue;
    await db.carrierDataSnapshot.create({
      data: {
        usdotNumber: usdot,
        provider: result.source,
        isTestData: result.isTestData,
        normalized,
        rawPayload: (result.raw ?? undefined) as Prisma.InputJsonValue | undefined,
        payloadHash: createHash("sha256").update(JSON.stringify(result.record)).digest("hex"),
        retrievedAt: new Date(result.retrievedAt),
      },
    });
  } else if (result.status === "unavailable") {
    logger.warn("carrier.lookup_unavailable", { provider: result.source, reason: result.reason });
  }
  return result;
}
