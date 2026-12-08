import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { processPendingScans } from "@/server/modules/documents";

/** Every few minutes: collect asynchronous malware scan results (GuardDuty) and retry failed scans. */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await processPendingScans());
}
