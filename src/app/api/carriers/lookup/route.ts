import { NextResponse, type NextRequest } from "next/server";
import { lookupCarrier, normalizeUsdot } from "@/server/modules/carriers";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const limit = checkRateLimit(`lookup:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: { code: "rate_limited", message: "Too many lookups. Please wait a minute and try again." } },
      { status: 429, headers: { "retry-after": String(Math.ceil(limit.retryAfterMs / 1000)) } },
    );
  }
  const usdot = normalizeUsdot(req.nextUrl.searchParams.get("usdot") ?? "");
  if (!usdot) return NextResponse.json({ error: { code: "invalid_usdot", message: "Enter a valid USDOT number (1–8 digits)." } }, { status: 400 });
  const result = await lookupCarrier(usdot);
  // Raw upstream payloads are never sent to the browser.
  const body = result.status === "found" ? { ...result, raw: undefined } : result;
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
