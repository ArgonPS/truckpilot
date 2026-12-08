import { NextResponse, type NextRequest } from "next/server";
import { lookupCarrier, normalizeUsdot } from "@/server/modules/carriers";
import { getSetting } from "@/server/settings";
import { checkRateLimit } from "@/lib/rate-limit";
import { unavailableFields } from "@/server/providers/fmcsa/types";

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const limit = checkRateLimit(`lookup:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: { code: "rate_limited", message: "Too many lookups. Please wait a minute and try again." } },
      { status: 429, headers: { "retry-after": String(Math.ceil(limit.retryAfterMs / 1000)) } },
    );
  }
  const flags = await getSetting("features.flags");
  if (!flags.carrierLookup) {
    return NextResponse.json({ status: "unavailable", source: "none", reason: "disabled" }, { headers: { "cache-control": "no-store" } });
  }
  const usdot = normalizeUsdot(req.nextUrl.searchParams.get("usdot") ?? "");
  if (!usdot) return NextResponse.json({ error: { code: "invalid_usdot", message: "Enter a valid USDOT number (1–8 digits)." } }, { status: 400 });
  const result = await lookupCarrier(usdot);
  // Raw upstream payloads and internal attempt details are never sent to the browser.
  const { attempts: _attempts, ...rest } = result;
  void _attempts;
  const body = rest.status === "found" ? { ...rest, raw: undefined, unavailableFields: unavailableFields(rest.record) } : rest;
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
