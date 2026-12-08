import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { getPaymentProvider } from "@/server/providers/payments";
import { reconcileSubscriptions } from "@/server/modules/stripe-webhooks";

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const provider = await getPaymentProvider();
  if (provider.name === "disabled") return NextResponse.json({ skipped: "payments disabled" });
  return NextResponse.json(await reconcileSubscriptions(provider));
}
