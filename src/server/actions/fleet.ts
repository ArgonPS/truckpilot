"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext } from "@/server/auth/session";
import { addInspection, addMaintenance, assignDriver, createDriver, createVehicle, deleteMaintenance, setDriverStatus, setVehicleStatus, updateDriver, updateVehicle } from "@/server/modules/fleet";
import { formObject, toActionError, type ActionState } from "./_result";

export async function saveDriverAction(driverId: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  let id = driverId;
  try {
    if (driverId) await updateDriver(ctx, driverId, formObject(fd) as never);
    else id = (await createDriver(ctx, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/app/drivers");
  if (!driverId) redirect(`/app/drivers/${id}?created=1`);
  revalidatePath(`/app/drivers/${id}`);
  return { ok: true, message: "Driver saved." };
}

export async function setDriverStatusAction(driverId: string, status: "ACTIVE" | "INACTIVE" | "ARCHIVED"): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await setDriverStatus(ctx, driverId, status);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/app/drivers");
  revalidatePath(`/app/drivers/${driverId}`);
  return { ok: true, message: status === "ACTIVE" ? "Driver reactivated." : status === "ARCHIVED" ? "Driver archived." : "Driver marked inactive." };
}

export async function saveVehicleAction(vehicleId: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  let id = vehicleId;
  try {
    if (vehicleId) await updateVehicle(ctx, vehicleId, formObject(fd) as never);
    else id = (await createVehicle(ctx, formObject(fd) as never)).id;
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/app/vehicles");
  if (!vehicleId) redirect(`/app/vehicles/${id}?created=1`);
  revalidatePath(`/app/vehicles/${id}`);
  return { ok: true, message: "Vehicle saved." };
}

export async function setVehicleStatusAction(vehicleId: string, status: "ACTIVE" | "OUT_OF_SERVICE" | "SOLD" | "ARCHIVED"): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await setVehicleStatus(ctx, vehicleId, status);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/vehicles/${vehicleId}`);
  revalidatePath("/app/vehicles");
  return { ok: true, message: "Status updated." };
}

export async function assignDriverAction(vehicleId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await assignDriver(ctx, vehicleId, String(fd.get("driverId") ?? "") || null);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/vehicles/${vehicleId}`);
  return { ok: true, message: "Assignment saved." };
}

export async function addMaintenanceAction(vehicleId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await addMaintenance(ctx, vehicleId, formObject(fd) as never);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/vehicles/${vehicleId}`);
  return { ok: true, message: "Maintenance record added." };
}

export async function deleteMaintenanceAction(vehicleId: string, recordId: string): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await deleteMaintenance(ctx, recordId);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/vehicles/${vehicleId}`);
  return { ok: true, message: "Record deleted." };
}

export async function addInspectionAction(vehicleId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOrgContext();
  try {
    await addInspection(ctx, vehicleId, formObject(fd) as never);
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath(`/app/vehicles/${vehicleId}`);
  return { ok: true, message: "Inspection recorded." };
}
