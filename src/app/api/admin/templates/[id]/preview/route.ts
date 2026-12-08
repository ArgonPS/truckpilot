import { NextResponse } from "next/server";
import { requireStaff } from "@/server/auth/session";
import { previewTemplatePdf } from "@/server/modules/templates";

export async function GET(_req: Request, { params }: RouteContext<"/api/admin/templates/[id]/preview">) {
  const staff = await requireStaff("admin:content:manage");
  const { id } = await params;
  const { bytes, fileName } = await previewTemplatePdf(staff, id);
  return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fileName}"`, "Cache-Control": "no-store" } });
}
