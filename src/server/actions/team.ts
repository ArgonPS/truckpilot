"use server";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/server/auth/session";
import { updateMemberAccess } from "@/server/modules/team";
import { toActionError, type ActionState } from "./_result";

export async function updateMemberAccessAction(memberId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext("members:manage");
  const limitDrivers = fd.get("limitDrivers") === "on";
  const limitVehicles = fd.get("limitVehicles") === "on";
  if ((limitDrivers && !fd.getAll("driverIds").length) || (limitVehicles && !fd.getAll("vehicleIds").length)) {
    return { ok: false, message: "Select at least one driver or vehicle, or turn off the limit." };
  }
  try {
    await updateMemberAccess(ctx, memberId, {
      roleKey: String(fd.get("roleKey")) as "org.fleet_manager",
      extraPermissions: fd.getAll("extraPermissions").map(String) as ["billing:read"],
      scopedDriverIds: limitDrivers ? fd.getAll("driverIds").map(String) : [],
      scopedVehicleIds: limitVehicles ? fd.getAll("vehicleIds").map(String) : [],
    });
    revalidatePath("/app/settings/team");
    revalidatePath(`/app/settings/team/${memberId}`);
    return { ok: true, message: "Access updated. It applies on their next page load." };
  } catch (err) {
    return toActionError(err);
  }
}
