import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, getTenantContext } from "@/server/auth/session";
import { PartnerError, recordClick } from "@/server/modules/partners";
import { NotFoundError } from "@/server/modules/scope";
import { checkRateLimit } from "@/lib/rate-limit";

/** Records a click (opaque token only) and redirects to the partner. Signed-in clicks are attributed to the company. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/affiliate/[slug]/go">) {
  const { slug } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkRateLimit(`affiliate-click:${ip}`, 30, 60_000).allowed) return NextResponse.json({ error: { code: "rate_limited", message: "Too many requests" } }, { status: 429 });
  const user = await getCurrentUser().catch(() => null);
  const ctx = user ? await getTenantContext().catch(() => null) : null;
  try {
    const url = await recordClick(slug, { organizationId: ctx?.organizationId ?? null, userId: user?.id ?? null, sourcePage: req.nextUrl.searchParams.get("from") });
    const res = NextResponse.redirect(url, 302);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Robots-Tag", "noindex");
    return res;
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PartnerError) return NextResponse.redirect(new URL("/partners", req.url), 302);
    throw e;
  }
}
