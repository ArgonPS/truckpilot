import { NextResponse } from "next/server";
import { templateCsv } from "@/lib/fleet-csv";

export async function GET(_req: Request, { params }: RouteContext<"/api/import/template/[kind]">) {
  const { kind } = await params;
  if (kind !== "drivers" && kind !== "vehicles") return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  return new NextResponse(templateCsv(kind), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="truckpilotpro-${kind}-template.csv"` } });
}
