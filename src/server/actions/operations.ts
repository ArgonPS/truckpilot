"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  addClearinghouseQuery, createAccident, createApplicationLink, fileUnfiledDocument, setOnboardingStep, submitApplication,
} from "@/server/modules/operations";

export type OpState = { ok: boolean; message?: string; url?: string };

export async function fileUnfiledForm(formData: FormData) {
  await fileUnfiledAction({ ok: false }, formData);
}

export async function fileUnfiledAction(_prev: OpState, formData: FormData): Promise<OpState> {
  const ctx = await requireOrgContext("documents:write");
  try {
    await fileUnfiledDocument(ctx, {
      unfiledId: String(formData.get("unfiledId")),
      title: String(formData.get("title") ?? ""),
      category: String(formData.get("category") ?? ""),
      expiresOn: String(formData.get("expiresOn") ?? ""),
      driverId: String(formData.get("driverId") ?? ""),
      vehicleId: String(formData.get("vehicleId") ?? ""),
    });
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not file that document." };
  }
  revalidatePath("/app/documents/inbox");
  return { ok: true, message: "Filed." };
}

export async function clearinghouseForm(formData: FormData) {
  await clearinghouseAction({ ok: false }, formData);
}

export async function clearinghouseAction(_prev: OpState, formData: FormData): Promise<OpState> {
  const ctx = await requireOrgContext("drivers:write");
  try {
    await addClearinghouseQuery(ctx, {
      driverId: formData.get("driverId"),
      kind: formData.get("kind"),
      completedOn: formData.get("completedOn") ?? "",
      notes: formData.get("notes") ?? "",
    });
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not save that record." };
  }
  revalidatePath("/app/clearinghouse");
  return { ok: true, message: "Saved. You still run the query on the official Clearinghouse site." };
}

export async function applicationLinkAction(): Promise<OpState> {
  const ctx = await requireOrgContext("drivers:write");
  try {
    const url = await createApplicationLink(ctx);
    revalidatePath("/app/hiring");
    return { ok: true, url };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not create a link." };
  }
}

export async function onboardingStepAction(formData: FormData) {
  const ctx = await requireOrgContext("drivers:write");
  await setOnboardingStep(ctx, String(formData.get("id")), String(formData.get("step")), formData.get("done") === "on");
  revalidatePath("/app/hiring");
}

export async function accidentForm(formData: FormData) {
  await accidentAction({ ok: false }, formData);
}

export async function accidentAction(_prev: OpState, formData: FormData): Promise<OpState> {
  const ctx = await requireOrgContext("org:update");
  try {
    await createAccident(ctx, {
      occurredAt: String(formData.get("occurredAt") ?? ""),
      location: String(formData.get("location") ?? ""),
      description: String(formData.get("description") ?? ""),
      driverId: String(formData.get("driverId") ?? ""),
      vehicleId: String(formData.get("vehicleId") ?? ""),
      injuries: formData.get("injuries") ? Number(formData.get("injuries")) : undefined,
      fatalities: formData.get("fatalities") ? Number(formData.get("fatalities")) : undefined,
      towed: (formData.get("towed") || undefined) as "yes" | "no" | "unknown" | undefined,
      insuranceClaimRef: String(formData.get("insuranceClaimRef") ?? ""),
      correctiveAction: String(formData.get("correctiveAction") ?? ""),
      notes: String(formData.get("notes") ?? ""),
      postAccidentTest: (formData.get("postAccidentTest") || undefined) as "NOT_RECORDED" | "COMPLETED" | "NOT_APPLICABLE" | undefined,
    });
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not save the accident." };
  }
  revalidatePath("/app/accidents");
  return { ok: true, message: "Saved to your accident register. This record does not assign fault." };
}

export async function publicApplicationAction(_prev: OpState, formData: FormData): Promise<OpState> {
  const token = String(formData.get("token") ?? "");
  const limit = checkRateLimit(`apply:${token.slice(0, 12)}`, 8, 60 * 60 * 1000);
  if (!limit.allowed) return { ok: false, message: "Too many attempts. Try again later." };
  try {
    await submitApplication(token, {
      firstName: formData.get("firstName"), lastName: formData.get("lastName"), email: formData.get("email"),
      phone: formData.get("phone"), license: formData.get("license"), experience: formData.get("experience"),
      employmentHistory: formData.get("employmentHistory"), consent: formData.get("consent") === "on" ? "yes" : "",
    });
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not submit." };
  }
  return { ok: true, message: "Submitted. The company will review what you sent." };
}
