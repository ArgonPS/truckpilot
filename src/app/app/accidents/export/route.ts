import { NextResponse } from "next/server";
import { requireOrgContext } from "@/server/auth/session";
import { accidentsCsv, listAccidents } from "@/server/modules/operations";

export async function GET() {
  const ctx = await requireOrgContext("org:read");
  const rows = await listAccidents(ctx);
  return new NextResponse(accidentsCsv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=accident-register.csv" },
  });
}
