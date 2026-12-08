import "server-only";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import type { TenantContext } from "@/server/auth/session";
import { syncTasksQuietly } from "@/server/compliance/engine";
import { driverSchema, vehicleSchema } from "@/server/modules/fleet";
import { countActive, fleetPlans, syncFleetUsageQuietly } from "@/server/modules/fleet-billing";
import { assertCanWrite } from "@/server/modules/scope";
import { getSetting } from "@/server/settings";
import { canAddUnit, fleetLimitMessage } from "@/lib/fleet-billing";
import { CsvImportError, parseFleetCsv } from "@/lib/fleet-csv";

export type ImportPreview = { valid: number; errors: { row: number; message: string }[]; ignoredColumns: string[]; truncated: boolean; limitMessage: string | null; imported?: number };

/** Validates every row (dry run) and, when `commit` is set and nothing is wrong, creates them in one transaction. */
export async function importFleet(ctx: TenantContext, kind: "drivers" | "vehicles", text: string, commit: boolean): Promise<ImportPreview> {
  await assertCanWrite(ctx, kind === "drivers" ? "drivers:write" : "vehicles:write", "feature.fleet");
  if (ctx.scopedDriverIds.length || ctx.scopedVehicleIds.length) throw new CsvImportError("Members limited to some drivers or vehicles can't import.");
  if (text.length > 1_000_000) throw new CsvImportError("The file is too large. Import up to 500 rows at a time.");
  const { rows, truncated, ignoredColumns } = parseFleetCsv(kind, text);
  const schema = kind === "drivers" ? driverSchema : vehicleSchema;
  const errors: { row: number; message: string }[] = [];
  const parsed: Record<string, unknown>[] = [];
  const vins = new Set<string>();
  rows.forEach((r, i) => {
    const res = schema.safeParse(r);
    if (!res.success) {
      const iss = res.error.issues[0];
      errors.push({ row: i + 2, message: `${String(iss?.path[0] ?? "row")}: ${iss?.message ?? "invalid"}` });
      return;
    }
    const vin = (res.data as { vin?: string | null }).vin;
    if (vin) {
      if (vins.has(vin)) errors.push({ row: i + 2, message: `vin: ${vin} appears more than once in the file` });
      vins.add(vin);
    }
    parsed.push(res.data);
  });
  if (vins.size) {
    const existing = await db.vehicle.findMany({ where: { organizationId: ctx.organizationId, vin: { in: [...vins] } }, select: { vin: true } });
    for (const e of existing) errors.push({ row: 0, message: `vin: ${e.vin} is already in your fleet` });
  }
  // Fleet limits: would adding all rows go past the plan?
  let limitMessage: string | null = null;
  const { fleetLimitMode } = await getSetting("billing.access");
  const sub = await db.subscription.findFirst({ where: { organizationId: ctx.organizationId, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] } }, include: { plan: true }, orderBy: { createdAt: "desc" } });
  if (sub && fleetLimitMode !== "off") {
    const counts = await countActive(ctx.organizationId);
    const d = canAddUnit(fleetPlans(sub)[kind], counts[kind] + parsed.length - 1);
    if (!d.allowed) limitMessage = fleetLimitMessage(kind, d);
  }
  const preview: ImportPreview = { valid: parsed.length, errors, ignoredColumns, truncated, limitMessage };
  if (!commit || errors.length || !parsed.length || (limitMessage && fleetLimitMode === "enforce")) return preview;

  await db.$transaction(async (tx) => {
    if (kind === "drivers") await tx.driver.createMany({ data: parsed.map((p) => ({ ...(p as object), organizationId: ctx.organizationId })) as never });
    else await tx.vehicle.createMany({ data: parsed.map((p) => ({ ...(p as object), organizationId: ctx.organizationId })) as never });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: `${kind === "drivers" ? "driver" : "vehicle"}.import`, targetType: "organization", targetId: ctx.organizationId, metadata: { rows: parsed.length } }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
  await syncFleetUsageQuietly(ctx.organizationId);
  return { ...preview, imported: parsed.length };
}
