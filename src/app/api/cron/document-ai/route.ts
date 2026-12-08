import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { processDocumentAi } from "@/server/modules/document-ai";

/** Every few minutes: AI suggestions for documents queued by opted-in organizations (after a CLEAN scan). */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await processDocumentAi({ limit: 25 }));
}
