import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { getPaymentProvider } from "@/server/providers/payments";
import { reconcileSubscriptions } from "@/server/modules/stripe-webhooks";
import { syncAllFleetUsage } from "@/server/modules/fleet-billing";

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const provider = await getPaymentProvider();
  if (provider.name === "disabled") return NextResponse.json({ skipped: "payments disabled" });
  const reconciled = await reconcileSubscriptions(provider);
  // Then keep per-unit add-ons (extra vehicles/drivers) equal to actual fleet size.
  return NextResponse.json({ ...reconciled, fleet: await syncAllFleetUsage() });
}
