import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, getTenantContext, AuthorizationError } from "@/server/auth/session";
import { EXPORTS, exportCsv, type ExportKind } from "@/server/modules/reports";
import { writeAuditLog } from "@/server/audit/log";

/** CSV exports. Available in read-only accounts so customers can always retrieve their records. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/reports/export/[kind]">) {
  const { kind } = await params;
  if (!(EXPORTS as readonly string[]).includes(kind)) return NextResponse.json({ error: { code: "not_found", message: "Unknown export" } }, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/app/reports", req.url));
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: { code: "forbidden", message: "No organization" } }, { status: 403 });
  try {
    const csv = await exportCsv(ctx, kind as ExportKind);
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "report.export", targetType: "export", targetId: kind });
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="truckpilot-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AuthorizationError) return NextResponse.json({ error: { code: "forbidden", message: e.message } }, { status: 403 });
    throw e;
  }
}
