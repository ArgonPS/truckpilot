import { NextResponse, type NextRequest } from "next/server";
import { AuthorizationError, getCurrentUser, getTenantContext } from "@/server/auth/session";
import { downloadTemplate } from "@/server/modules/templates";
import { EntitlementError } from "@/server/modules/billing";
import { NotFoundError } from "@/server/modules/scope";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/templates/[key]/download">) {
  const { key } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/app/templates", req.url));
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: { code: "forbidden", message: "No organization" } }, { status: 403 });
  try {
    const { bytes, fileName } = await downloadTemplate(ctx, key);
    return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof NotFoundError) return NextResponse.json({ error: { code: "not_found", message: e.message } }, { status: 404 });
    if (e instanceof AuthorizationError) return NextResponse.json({ error: { code: "forbidden", message: e.message } }, { status: 403 });
    if (e instanceof EntitlementError) return NextResponse.json({ error: { code: "not_entitled", message: e.message } }, { status: 402 });
    throw e;
  }
}
