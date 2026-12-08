"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { applyPublicValues, checkPublicRecord, type ProfileChange } from "@/server/modules/carrier-profile";
import { EntitlementError } from "@/server/modules/billing";

export type CheckState =
  | { status: "idle" }
  | { status: "found"; snapshotId: string | null; changes: ProfileChange[]; source: string; retrievedAt: string; isTestData: boolean }
  | { status: "message"; message: string; upgrade?: boolean };

export async function checkPublicRecordAction(): Promise<CheckState> {
  const ctx = await requireOrgContext("org:update");
  try {
    const r = await checkPublicRecord(ctx);
    if (r.status === "found") return { status: "found", snapshotId: r.snapshotId, changes: r.changes, source: r.source, retrievedAt: r.retrievedAt, isTestData: r.isTestData };
    if (r.status === "no_usdot") return { status: "message", message: "Add your USDOT number to your company profile first." };
    if (r.status === "not_found") return { status: "message", message: "We couldn't find your USDOT number in the public data we checked." };
    return { status: "message", message: "Public carrier data is temporarily unavailable. Please try again later." };
  } catch (err) {
    if (err instanceof EntitlementError) return { status: "message", message: "Public record monitoring is included with a paid plan.", upgrade: true };
    throw err;
  }
}

export async function applyPublicValuesAction(snapshotId: string, fields: string[]): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireOrgContext("org:update");
  try {
    await applyPublicValues(ctx, snapshotId, fields);
  } catch (err) {
    if (err instanceof EntitlementError) return { ok: false, message: "Public record monitoring is included with a paid plan." };
    return { ok: false, message: "Couldn't apply the update. Please check the public record again." };
  }
  revalidatePath("/app/settings");
  return { ok: true, message: "Company profile updated from the public record." };
}
