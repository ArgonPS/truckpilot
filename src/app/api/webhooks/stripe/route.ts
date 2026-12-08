import { NextResponse, type NextRequest } from "next/server";
import { getPaymentProvider } from "@/server/providers/payments";
import { processStripeEvent } from "@/server/modules/stripe-webhooks";
import { logger } from "@/lib/logger";

/**
 * Stripe webhook endpoint. The signature is verified against the raw body before anything is read.
 * Returns 400 for bad signatures, 500 for processing errors (so Stripe retries), 200 otherwise.
 */
export async function POST(req: NextRequest) {
  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });
  const raw = await req.text();
  const provider = await getPaymentProvider();
  if (provider.name === "disabled") return NextResponse.json({ error: "payments disabled" }, { status: 503 });
  let event;
  try {
    event = provider.constructWebhookEvent(raw, signature);
  } catch {
    logger.warn("stripe.webhook_bad_signature", {});
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }
  try {
    const outcome = await processStripeEvent(event, provider);
    return NextResponse.json({ received: true, ...outcome });
  } catch (err) {
    logger.error("stripe.webhook_failed", { type: event.type, err: String(err) });
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
