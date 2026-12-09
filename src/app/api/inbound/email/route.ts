import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { receiveInboundEmail } from "@/server/modules/operations";

/** SES (or a forwarder) posts parsed mail here. Authorize with the same bearer secret as cron. */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null) as { to?: string; from?: string; messageId?: string; subject?: string; attachments?: { filename?: string; contentBase64?: string }[] } | null;
  if (!body?.to || !body.from || !body.messageId) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const result = await receiveInboundEmail({
    to: body.to, from: body.from, messageId: body.messageId, subject: body.subject,
    attachments: (body.attachments ?? []).filter((a) => a.filename && a.contentBase64).map((a) => ({ filename: a.filename!, contentBase64: a.contentBase64! })),
  });
  return NextResponse.json(result);
}
