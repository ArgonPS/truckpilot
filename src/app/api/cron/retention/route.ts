import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { runRetention } from "@/server/modules/retention";

/** Daily: purge deleted documents, send deletion notices, run scheduled and retention-expired deletions. */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await runRetention());
}
