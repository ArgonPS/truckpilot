import { NextResponse, type NextRequest } from "next/server";
import { AuthorizationError, getCurrentUser, getTenantContext } from "@/server/auth/session";
import { buildOrgExport } from "@/server/modules/retention";
import { checkRateLimit } from "@/lib/rate-limit";

/** Full data export (owners). Works in read-only accounts so customers can always take their data. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/app/settings/data", req.url));
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: { code: "forbidden", message: "No organization" } }, { status: 403 });
  if (!checkRateLimit(`org-export:${ctx.organizationId}`, 5, 60 * 60_000).allowed) return NextResponse.json({ error: { code: "rate_limited", message: "Too many exports this hour. Try again later." } }, { status: 429 });
  try {
    const { zip, fileName } = await buildOrgExport(ctx);
    return new NextResponse(Buffer.from(zip), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AuthorizationError) return NextResponse.json({ error: { code: "forbidden", message: e.message } }, { status: 403 });
    throw e;
  }
}
