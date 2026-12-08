import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/server/db/client";
import { getStorage, verifyDownloadToken } from "@/server/providers/storage";

/**
 * Local-storage file delivery behind a short-lived HMAC token issued by the authorized download route
 * (the S3 equivalent is a presigned URL). Served with no-store, nosniff and a sandboxing CSP.
 */
export async function GET(_req: NextRequest, { params }: RouteContext<"/api/files/[token]">) {
  const { token } = await params;
  const t = verifyDownloadToken(token);
  if (!t) return NextResponse.json({ error: { code: "expired", message: "This link has expired. Open the document again." } }, { status: 410 });
  const v = await db.documentVersion.findUnique({ where: { id: t.versionId } });
  if (!v || v.scanStatus !== "CLEAN") return NextResponse.json({ error: { code: "not_found", message: "File not found" } }, { status: 404 });
  const body = await getStorage().get(v.storageKey);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": v.mimeType,
      "Content-Length": String(body.length),
      "Content-Disposition": `${t.inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(v.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Browsers' built-in PDF viewers refuse to render under a CSP sandbox, so PDFs (type verified from
      // their bytes at upload) get the restrictive policy without it; everything else is fully sandboxed.
      "Content-Security-Policy": v.mimeType === "application/pdf" ? "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" : "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
