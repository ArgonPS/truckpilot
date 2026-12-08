import { NextResponse, type NextRequest } from "next/server";
import { AuthorizationError, getCurrentUser, getTenantContext } from "@/server/auth/session";
import { generateAuditPackage } from "@/server/modules/audit-prep";
import { EntitlementError } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";
import { checkRateLimit } from "@/lib/rate-limit";

/** ZIP of the workspace's documents with an index. Authorized, rate limited and audited. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/audit/[id]/package">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/app/audit-center/${id}`, req.url));
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: { code: "forbidden", message: "No organization" } }, { status: 403 });
  if (!checkRateLimit(`audit-package:${ctx.organizationId}`, 10, 60 * 60_000).allowed) return NextResponse.json({ error: { code: "rate_limited", message: "Too many packages this hour. Try again later." } }, { status: 429 });
  try {
    const { zip, fileName } = await generateAuditPackage(ctx, id);
    return new NextResponse(Buffer.from(zip), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof NotFoundError) return NextResponse.json({ error: { code: "not_found", message: e.message } }, { status: 404 });
    if (e instanceof AuthorizationError) return NextResponse.json({ error: { code: "forbidden", message: e.message } }, { status: 403 });
    if (e instanceof EntitlementError) return NextResponse.json({ error: { code: "not_entitled", message: e.message } }, { status: 402 });
    throw e;
  }
}
