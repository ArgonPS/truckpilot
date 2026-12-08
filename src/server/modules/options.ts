import "server-only";
import type { TenantContext } from "@/server/auth/session";
import { listDrivers, listVehicles } from "@/server/modules/fleet";

export type Option = { id: string; label: string };

/** Driver/vehicle pickers limited to what the member can see. */
export async function fleetOptions(ctx: TenantContext): Promise<{ drivers: Option[]; vehicles: Option[] }> {
  const [drivers, vehicles] = await Promise.all([
    ctx.permissions.has("drivers:read") ? listDrivers(ctx, { status: "ACTIVE" }) : Promise.resolve([]),
    ctx.permissions.has("vehicles:read") ? listVehicles(ctx, { status: "active" }) : Promise.resolve([]),
  ]);
  return {
    drivers: drivers.map((d) => ({ id: d.id, label: `${d.firstName} ${d.lastName}` })),
    vehicles: vehicles.map((v) => ({ id: v.id, label: vehicleLabel(v) })),
  };
}

export function vehicleLabel(v: { unitNumber: string | null; type: string; make?: string | null; vin?: string | null }) {
  const kind = v.type === "TRAILER" ? "Trailer" : "Unit";
  return v.unitNumber ? `${kind} ${v.unitNumber}` : `${kind} ${v.vin ? `…${v.vin.slice(-6)}` : ""}`.trim();
}
