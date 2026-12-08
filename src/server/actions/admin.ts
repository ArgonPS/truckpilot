"use server";
import { revalidatePath } from "next/cache";
import { getRequestMeta, requireStaff } from "@/server/auth/session";
import { createPlan, planCreateSchema, setCustomerSuspended, updatePlan, updateService, planUpdateSchema, serviceUpdateSchema } from "@/server/modules/admin";
import { parseDollarsToCents } from "@/lib/format";

export type AdminFormState = { ok: boolean; message?: string; errors?: Record<string, string> };

function errorsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const e: Record<string, string> = {};
  for (const i of issues) e[String(i.path[0])] ??= i.message;
  return e;
}
function dollars(v: FormDataEntryValue | null) {
  const s = String(v ?? "").trim();
  return s === "" ? null : parseDollarsToCents(s);
}

export async function updatePlanAction(_prev: AdminFormState, fd: FormData): Promise<AdminFormState> {
  const staff = await requireStaff("admin:plans:manage");
  const input = {
    id: fd.get("id"), name: fd.get("name"), tagline: fd.get("tagline") || undefined,
    monthlyPriceCents: dollars(fd.get("monthlyPrice")), annualPriceCents: dollars(fd.get("annualPrice")), weeklyPriceCents: dollars(fd.get("weeklyPrice")),
    includedVehicles: fd.get("includedVehicles"), includedDrivers: fd.get("includedDrivers"),
    extraVehicleCents: dollars(fd.get("extraVehiclePrice")) ?? 0, extraDriverCents: dollars(fd.get("extraDriverPrice")) ?? 0,
    maxVehicles: String(fd.get("maxVehicles") ?? "").trim() || null, maxDrivers: String(fd.get("maxDrivers") ?? "").trim() || null,
    features: fd.getAll("features").map(String),
    isPurchasable: fd.get("isPurchasable") === "on", isVisible: fd.get("isVisible") === "on", highlight: fd.get("highlight") === "on",
    stripeMonthlyPriceId: String(fd.get("stripeMonthlyPriceId") ?? "").trim() || null,
    stripeAnnualPriceId: String(fd.get("stripeAnnualPriceId") ?? "").trim() || null,
    stripeExtraVehiclePriceId: String(fd.get("stripeExtraVehiclePriceId") ?? "").trim() || null,
    stripeExtraDriverPriceId: String(fd.get("stripeExtraDriverPriceId") ?? "").trim() || null,
  };
  const parsed = planUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: errorsOf(parsed.error.issues), message: "Please fix the highlighted fields." };
  await updatePlan(staff, parsed.data, await getRequestMeta());
  revalidatePath("/admin/plans");
  revalidatePath("/pricing");
  return { ok: true, message: "Plan saved. Changes apply to new purchases; existing subscriptions keep their agreed price." };
}

export async function createPlanAction(_prev: AdminFormState, fd: FormData): Promise<AdminFormState> {
  const staff = await requireStaff("admin:plans:manage");
  const parsed = planCreateSchema.safeParse({
    key: fd.get("key"), name: fd.get("name"), monthlyPriceCents: dollars(fd.get("monthlyPrice")),
    includedVehicles: fd.get("includedVehicles"), includedDrivers: fd.get("includedDrivers"),
  });
  if (!parsed.success) return { ok: false, errors: errorsOf(parsed.error.issues), message: "Please fix the highlighted fields." };
  try {
    await createPlan(staff, parsed.data, await getRequestMeta());
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not create the plan." };
  }
  revalidatePath("/admin/plans");
  return { ok: true, message: "Plan created (hidden and not purchasable). Configure it below, then publish it." };
}

export async function updateServiceAction(_prev: AdminFormState, fd: FormData): Promise<AdminFormState> {
  const staff = await requireStaff("admin:services:manage");
  const parsed = serviceUpdateSchema.safeParse({
    id: fd.get("id"), name: fd.get("name"), summary: fd.get("summary"), priceCents: dollars(fd.get("price")),
    governmentFeeNote: fd.get("governmentFeeNote") || undefined, freeOfficialAlternative: fd.get("freeOfficialAlternative") || undefined,
    processingEstimate: fd.get("processingEstimate") || undefined, refundTerms: fd.get("refundTerms"), availability: fd.get("availability"),
  });
  if (!parsed.success) return { ok: false, errors: errorsOf(parsed.error.issues), message: "Please fix the highlighted fields." };
  try {
    await updateService(staff, parsed.data, await getRequestMeta());
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not save service." };
  }
  revalidatePath("/admin/services");
  return { ok: true, message: "Service saved." };
}

export async function setSuspendedAction(_prev: AdminFormState, fd: FormData): Promise<AdminFormState> {
  const staff = await requireStaff("admin:customers:manage");
  const suspend = fd.get("suspend") === "true";
  try {
    await setCustomerSuspended(staff, { organizationId: String(fd.get("organizationId")), reason: String(fd.get("reason") ?? "") }, suspend, await getRequestMeta());
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) return { ok: false, message: "Enter a reason of at least 5 characters." };
    return { ok: false, message: "Could not update the account." };
  }
  revalidatePath(`/admin/customers/${fd.get("organizationId")}`);
  return { ok: true, message: suspend ? "Account suspended." : "Account reinstated." };
}
