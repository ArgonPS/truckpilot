"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser, getRequestMeta, requireOrgContext, requireStaff } from "@/server/auth/session";
import { BillingError, cancelSubscription, changePlan, openCustomerPortal, refundPayment, resumeSubscription, startSubscriptionCheckout } from "@/server/modules/billing";
import { readRequestAttribution } from "@/server/modules/funnel";
import { PaymentsDisabledError } from "@/server/providers/payments";
import { logger } from "@/lib/logger";

export type BillingActionState = { ok: boolean; message?: string };

const planInput = z.object({ planKey: z.string().regex(/^[a-z0-9_-]{1,40}$/), interval: z.enum(["month", "year"]) });

function friendly(err: unknown): BillingActionState {
  if (err instanceof BillingError || err instanceof PaymentsDisabledError) return { ok: false, message: err.message };
  logger.error("billing.action_failed", { err: String(err) });
  return { ok: false, message: "Something went wrong with the payment service. Nothing was charged. Please try again." };
}

export async function startCheckoutAction(_prev: BillingActionState, formData: FormData): Promise<BillingActionState> {
  const ctx = await requireOrgContext("billing:manage");
  const user = (await getCurrentUser())!;
  const parsed = planInput.safeParse({ planKey: formData.get("planKey"), interval: formData.get("interval") });
  if (!parsed.success) return { ok: false, message: "Choose a plan." };
  if (formData.get("agree") !== "on") return { ok: false, message: "Please confirm the recurring charge to continue." };
  let url: string;
  try {
    const res = await startSubscriptionCheckout(ctx, { ...parsed.data, email: user.email, attribution: await readRequestAttribution(), meta: await getRequestMeta() });
    url = res.url;
  } catch (err) {
    return friendly(err);
  }
  redirect(url);
}

export async function openPortalAction(): Promise<BillingActionState> {
  const ctx = await requireOrgContext("billing:manage");
  let url: string;
  try {
    url = (await openCustomerPortal(ctx)).url;
  } catch (err) {
    return friendly(err);
  }
  redirect(url);
}

export async function cancelSubscriptionAction(_prev: BillingActionState, formData: FormData): Promise<BillingActionState> {
  const ctx = await requireOrgContext("billing:manage");
  try {
    await cancelSubscription(ctx, String(formData.get("reason") ?? "").trim() || null, await getRequestMeta());
  } catch (err) {
    return friendly(err);
  }
  revalidatePath("/app/billing");
  return { ok: true, message: "Your subscription will end at the end of the current billing period. You won't be charged again." };
}

export async function resumeSubscriptionAction(): Promise<BillingActionState> {
  const ctx = await requireOrgContext("billing:manage");
  try {
    await resumeSubscription(ctx, await getRequestMeta());
  } catch (err) {
    return friendly(err);
  }
  revalidatePath("/app/billing");
  return { ok: true, message: "Your subscription will continue." };
}

export async function changePlanAction(_prev: BillingActionState, formData: FormData): Promise<BillingActionState> {
  const ctx = await requireOrgContext("billing:manage");
  const parsed = planInput.safeParse({ planKey: formData.get("planKey"), interval: formData.get("interval") });
  if (!parsed.success) return { ok: false, message: "Choose a plan." };
  try {
    await changePlan(ctx, parsed.data, await getRequestMeta());
  } catch (err) {
    return friendly(err);
  }
  revalidatePath("/app/billing");
  return { ok: true, message: "Plan change requested. It will show here as soon as Stripe confirms it (usually a few seconds)." };
}

const refundInput = z.object({ paymentTransactionId: z.string().uuid(), amount: z.string().regex(/^\d+(\.\d{1,2})?$/), reason: z.string().trim().min(3).max(500) });

export async function refundPaymentAction(_prev: BillingActionState, formData: FormData): Promise<BillingActionState> {
  const staff = await requireStaff("admin:billing:refund");
  const parsed = refundInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Enter an amount and a reason." };
  try {
    await refundPayment(staff, { paymentTransactionId: parsed.data.paymentTransactionId, amountCents: Math.round(Number(parsed.data.amount) * 100), reason: parsed.data.reason }, await getRequestMeta());
  } catch (err) {
    return friendly(err);
  }
  revalidatePath("/admin/payments");
  return { ok: true, message: "Refund submitted to Stripe. Its status updates when Stripe confirms it." };
}
