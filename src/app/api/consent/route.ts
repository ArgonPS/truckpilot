import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { CONSENT_COOKIE, VISITOR_COOKIE, serializeConsent } from "@/lib/attribution";
import { checkRateLimit } from "@/lib/rate-limit";

const body = z.object({ analytics: z.boolean(), ads: z.boolean() });
const CONSENT_VERSION = "cookies-2026-12-08";

/** Records a visitor's cookie choice (analytics + ad measurement) and sets the consent cookie. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkRateLimit(`consent:${ip}`, 30, 60_000).allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const visitorKey = req.cookies.get(VISITOR_COOKIE)?.value ?? null;
  const meta = { visitorKey, documentVersion: CONSENT_VERSION, ipAddress: ip === "local" ? null : ip, userAgent: req.headers.get("user-agent") };
  await db.consentRecord.createMany({
    data: [
      { ...meta, type: "ANALYTICS_COOKIES", granted: parsed.data.analytics },
      { ...meta, type: "PARTNER_DATA_SHARING", granted: parsed.data.ads },
    ],
  });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(CONSENT_COOKIE, serializeConsent(parsed.data), { httpOnly: false, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 60 * 60 * 24 * 180 });
  return res;
}
