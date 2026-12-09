import { NextResponse } from "next/server";
import { requireOrgContext } from "@/server/auth/session";
import { exportDriverQualification } from "@/server/modules/operations";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const tenant = await requireOrgContext("documents:read");
  const file = await exportDriverQualification(tenant, id);
  return new NextResponse(new Uint8Array(file.body), {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${file.filename}"` },
  });
}
