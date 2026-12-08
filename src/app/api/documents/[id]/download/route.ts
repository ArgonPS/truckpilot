import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, getTenantContext } from "@/server/auth/session";
import { createDownloadUrl, NotDownloadableError } from "@/server/modules/documents";
import { NotFoundError } from "@/server/modules/scope";

/** Authorizes, audits and redirects to a short-lived signed URL. Works in read-only accounts. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/documents/[id]/download">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/app/documents/${id}`, req.url));
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: { code: "forbidden", message: "No organization" } }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  try {
    const url = await createDownloadUrl(ctx, id, { versionId: sp.get("version"), inline: sp.get("inline") === "1" });
    const res = NextResponse.redirect(new URL(url, req.url), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    if (e instanceof NotFoundError) return NextResponse.json({ error: { code: "not_found", message: e.message } }, { status: 404 });
    if (e instanceof NotDownloadableError) return NextResponse.json({ error: { code: "not_available", message: e.message } }, { status: 409 });
    throw e;
  }
}
