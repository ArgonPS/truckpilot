import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { PartnerError, recordPostback } from "@/server/modules/partners";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * Partner conversion postbacks: GET query string or POST (JSON or form). Parameters: partner, secret, ref,
 * click_id, status (referred|confirmed|rejected), commission and value in dollars. The secret may also be
 * sent in the X-Postback-Secret header.
 */
async function handle(req: NextRequest, body: Record<string, unknown>) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkRateLimit(`affiliate-postback:${ip}`, 120, 60_000).allowed) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const secret = req.headers.get("x-postback-secret");
  try {
    const c = await recordPostback({ ...body, ...(secret ? { secret } : {}) });
    return NextResponse.json({ ok: true, id: c.id });
  } catch (e) {
    if (e instanceof PartnerError) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    if (e instanceof ZodError) return NextResponse.json({ ok: false, error: "invalid", field: String(e.issues[0]?.path[0] ?? "") }, { status: 400 });
    throw e;
  }
}

export async function GET(req: NextRequest) {
  return handle(req, Object.fromEntries(req.nextUrl.searchParams));
}

export async function POST(req: NextRequest) {
  const type = req.headers.get("content-type") ?? "";
  let body: Record<string, unknown> = {};
  try {
    body = type.includes("application/json") ? await req.json() : Object.fromEntries(await req.formData());
  } catch {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }
  return handle(req, body);
}
