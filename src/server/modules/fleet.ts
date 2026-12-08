import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import type { TenantContext } from "@/server/auth/session";
import { assertCanWrite, driverScope, NotFoundError, vehicleScope } from "@/server/modules/scope";
import { syncTasksQuietly } from "@/server/compliance/engine";
import { parseIsoDate } from "@/lib/compliance/dates";
import { getSetting } from "@/server/settings";
import { getEntitlements } from "@/server/modules/billing";

const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const optDate = z.string().trim().optional().transform((v, c) => {
  if (!v) return null;
  const d = parseIsoDate(v);
  if (!d) {
    c.addIssue({ code: "custom", message: "Use a valid date" });
    return z.NEVER;
  }
  return d;
});
const triBool = z.enum(["yes", "no", "unknown", ""]).optional().transform((v) => (v === "yes" ? true : v === "no" ? false : null));
const optInt = (max: number) => z.string().trim().optional().transform((v, c) => {
  if (!v) return null;
  const n = Number(v.replace(/,/g, ""));
  if (!Number.isInteger(n) || n < 0 || n > max) {
    c.addIssue({ code: "custom", message: "Enter a whole number" });
    return z.NEVER;
  }
  return n;
});

// ── Drivers ────────────────────────────────────────────────────────────
// Never collect SSNs or full license numbers: class, jurisdiction and expiration are enough to track.
export const driverSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email: z.string().trim().max(200).optional().transform((v) => (v ? v.toLowerCase() : null)).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email"),
  phone: optText(30),
  employmentStatus: z.enum(["EMPLOYEE", "OWNER_OPERATOR", "CONTRACTOR", "TERMINATED"]).default("EMPLOYEE"),
  employmentStartDate: optDate,
  licenseClass: z.enum(["A", "B", "C", "NON_CDL", ""]).optional().transform((v) => v || null),
  licenseJurisdiction: z.string().trim().toUpperCase().max(2).optional().transform((v) => v || null).refine((v) => !v || /^[A-Z]{2}$/.test(v), "Use a 2-letter state code"),
  licenseExpiresOn: optDate,
  medicalCertExpiresOn: optDate,
  cdlRequired: triBool,
  lastMvrReviewOn: optDate,
  lastClearinghouseQueryOn: optDate,
  notes: optText(2000),
});
export type DriverInput = z.input<typeof driverSchema>;

export async function listDrivers(ctx: TenantContext, opts: { status?: "ACTIVE" | "INACTIVE" | "ARCHIVED" | "all"; q?: string } = {}) {
  const where: Prisma.DriverWhereInput = { ...driverScope(ctx) };
  if (opts.status !== "all") where.status = opts.status ?? { in: ["ACTIVE", "INACTIVE"] };
  if (opts.q) where.OR = [{ firstName: { contains: opts.q, mode: "insensitive" } }, { lastName: { contains: opts.q, mode: "insensitive" } }];
  return db.driver.findMany({ where, orderBy: [{ status: "asc" }, { lastName: "asc" }], take: 500 });
}

export async function getDriver(ctx: TenantContext, id: string) {
  const d = await db.driver.findFirst({
    where: { ...driverScope(ctx), id },
    include: {
      assignments: { where: { endsAt: null }, include: { vehicle: { select: { id: true, unitNumber: true, make: true, year: true, type: true } } } },
    },
  });
  if (!d) throw new NotFoundError("Driver");
  return d;
}

async function fleetLimitCheck(ctx: TenantContext, kind: "drivers" | "vehicles") {
  const { fleetLimitMode } = await getSetting("billing.access");
  if (fleetLimitMode !== "enforce") return;
  const e = await getEntitlements(ctx.organizationId);
  const count = kind === "drivers"
    ? await db.driver.count({ where: { organizationId: ctx.organizationId, status: "ACTIVE" } })
    : await db.vehicle.count({ where: { organizationId: ctx.organizationId, status: { in: ["ACTIVE", "OUT_OF_SERVICE"] } } });
  const limit = kind === "drivers" ? e.includedDrivers : e.includedVehicles;
  if (count >= limit) throw new FleetLimitError(kind, limit);
}
export class FleetLimitError extends Error {
  constructor(readonly kind: string, readonly limit: number) {
    super(`Your plan includes ${limit} active ${kind}. Contact support to add more.`);
    this.name = "FleetLimitError";
  }
}

export async function createDriver(ctx: TenantContext, input: DriverInput) {
  await assertCanWrite(ctx, "drivers:write", "feature.fleet");
  const data = driverSchema.parse(input);
  await fleetLimitCheck(ctx, "drivers");
  const driver = await db.$transaction(async (tx) => {
    const d = await tx.driver.create({ data: { ...data, organizationId: ctx.organizationId } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "driver.create", targetType: "driver", targetId: d.id }, tx);
    return d;
  });
  await syncTasksQuietly(ctx.organizationId);
  return driver;
}

export async function updateDriver(ctx: TenantContext, id: string, input: DriverInput) {
  await assertCanWrite(ctx, "drivers:write", "feature.fleet");
  const existing = await getDriver(ctx, id);
  const data = driverSchema.parse(input);
  await db.$transaction(async (tx) => {
    await tx.driver.update({ where: { id: existing.id }, data });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "driver.update", targetType: "driver", targetId: id, metadata: { fields: Object.keys(data) } }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

export async function setDriverStatus(ctx: TenantContext, id: string, status: "ACTIVE" | "INACTIVE" | "ARCHIVED") {
  await assertCanWrite(ctx, "drivers:write", "feature.fleet");
  const d = await getDriver(ctx, id);
  if (status === "ACTIVE" && d.status !== "ACTIVE") await fleetLimitCheck(ctx, "drivers");
  await db.$transaction(async (tx) => {
    await tx.driver.update({ where: { id: d.id }, data: { status, archivedAt: status === "ARCHIVED" ? new Date() : null } });
    if (status !== "ACTIVE") await tx.driverVehicleAssignment.updateMany({ where: { driverId: d.id, endsAt: null }, data: { endsAt: new Date() } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: `driver.${status.toLowerCase()}`, targetType: "driver", targetId: id }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

// ── Vehicles and trailers ─────────────────────────────────────────────
export const vehicleSchema = z.object({
  type: z.enum(["TRACTOR", "STRAIGHT_TRUCK", "TRAILER", "OTHER"]),
  unitNumber: optText(30),
  vin: z.string().trim().toUpperCase().max(17).optional().transform((v) => v || null).refine((v) => !v || /^[A-HJ-NPR-Z0-9]{11,17}$/.test(v), "VIN should be 11–17 letters and numbers (no I, O or Q)"),
  make: optText(60),
  model: optText(60),
  year: optInt(2100).refine((v) => v === null || v >= 1950, "Enter a valid year"),
  registrationJurisdiction: z.string().trim().toUpperCase().max(2).optional().transform((v) => v || null),
  licensePlate: optText(20),
  registrationExpiresOn: optDate,
  inspectionExpiresOn: optDate,
  insuranceExpiresOn: optDate,
  odometerMiles: optInt(10_000_000),
  gvwrPounds: optInt(200_000),
  iftaQualified: triBool,
  irpApportioned: triBool,
  notes: optText(2000),
}).refine((v) => v.unitNumber || v.vin, { message: "Add a unit number or VIN", path: ["unitNumber"] });
export type VehicleInput = z.input<typeof vehicleSchema>;

export async function listVehicles(ctx: TenantContext, opts: { type?: "TRAILER" | "POWER" | "all"; status?: "active" | "all"; q?: string } = {}) {
  const where: Prisma.VehicleWhereInput = { ...vehicleScope(ctx) };
  if (opts.type === "TRAILER") where.type = "TRAILER";
  else if (opts.type === "POWER") where.type = { not: "TRAILER" };
  if (opts.status !== "all") where.status = { in: ["ACTIVE", "OUT_OF_SERVICE"] };
  if (opts.q) where.OR = [{ unitNumber: { contains: opts.q, mode: "insensitive" } }, { vin: { contains: opts.q, mode: "insensitive" } }, { make: { contains: opts.q, mode: "insensitive" } }];
  return db.vehicle.findMany({ where, orderBy: [{ status: "asc" }, { unitNumber: "asc" }], take: 500 });
}

export async function getVehicle(ctx: TenantContext, id: string) {
  const v = await db.vehicle.findFirst({
    where: { ...vehicleScope(ctx), id },
    include: {
      maintenanceRecords: { orderBy: { performedOn: "desc" }, take: 50 },
      inspectionRecords: { orderBy: { inspectedOn: "desc" }, take: 50 },
      assignments: { where: { endsAt: null }, include: { driver: { select: { id: true, firstName: true, lastName: true } } } },
    },
  });
  if (!v) throw new NotFoundError("Vehicle");
  return v;
}

function vinConflict(err: unknown) {
  return err && typeof err === "object" && "code" in err && (err as { code: string }).code === "P2002";
}
export class DuplicateVinError extends Error {
  constructor() {
    super("A vehicle with this VIN already exists.");
    this.name = "DuplicateVinError";
  }
}

export async function createVehicle(ctx: TenantContext, input: VehicleInput) {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const data = vehicleSchema.parse(input);
  await fleetLimitCheck(ctx, "vehicles");
  try {
    const v = await db.$transaction(async (tx) => {
      const v = await tx.vehicle.create({ data: { ...data, organizationId: ctx.organizationId } });
      await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "vehicle.create", targetType: "vehicle", targetId: v.id }, tx);
      return v;
    });
    await syncTasksQuietly(ctx.organizationId);
    return v;
  } catch (err) {
    if (vinConflict(err)) throw new DuplicateVinError();
    throw err;
  }
}

export async function updateVehicle(ctx: TenantContext, id: string, input: VehicleInput) {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const existing = await getVehicle(ctx, id);
  const data = vehicleSchema.parse(input);
  try {
    await db.$transaction(async (tx) => {
      await tx.vehicle.update({ where: { id: existing.id }, data });
      await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "vehicle.update", targetType: "vehicle", targetId: id }, tx);
    });
  } catch (err) {
    if (vinConflict(err)) throw new DuplicateVinError();
    throw err;
  }
  await syncTasksQuietly(ctx.organizationId);
}

export async function setVehicleStatus(ctx: TenantContext, id: string, status: "ACTIVE" | "OUT_OF_SERVICE" | "SOLD" | "ARCHIVED") {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const v = await getVehicle(ctx, id);
  if ((status === "ACTIVE" || status === "OUT_OF_SERVICE") && (v.status === "SOLD" || v.status === "ARCHIVED")) await fleetLimitCheck(ctx, "vehicles");
  await db.$transaction(async (tx) => {
    await tx.vehicle.update({ where: { id: v.id }, data: { status, archivedAt: status === "ARCHIVED" || status === "SOLD" ? new Date() : null } });
    if (status === "SOLD" || status === "ARCHIVED") await tx.driverVehicleAssignment.updateMany({ where: { vehicleId: v.id, endsAt: null }, data: { endsAt: new Date() } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: `vehicle.${status.toLowerCase()}`, targetType: "vehicle", targetId: id }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

export async function assignDriver(ctx: TenantContext, vehicleId: string, driverId: string | null) {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const v = await getVehicle(ctx, vehicleId);
  const d = driverId ? await db.driver.findFirst({ where: { ...driverScope(ctx), id: driverId, status: "ACTIVE" } }) : null;
  if (driverId && !d) throw new NotFoundError("Driver");
  await db.$transaction(async (tx) => {
    await tx.driverVehicleAssignment.updateMany({ where: { vehicleId: v.id, endsAt: null }, data: { endsAt: new Date() } });
    if (d) await tx.driverVehicleAssignment.create({ data: { organizationId: ctx.organizationId, vehicleId: v.id, driverId: d.id } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "vehicle.assign_driver", targetType: "vehicle", targetId: v.id, metadata: { driverId } }, tx);
  });
}

// ── Maintenance and inspections ───────────────────────────────────────
export const maintenanceSchema = z.object({
  performedOn: optDate.refine((v) => v !== null, "Date is required"),
  category: z.enum(["preventive", "repair", "tires", "brakes", "oil", "lights", "other"]),
  description: z.string().trim().min(2, "Describe the work").max(500),
  vendor: optText(120),
  odometerMiles: optInt(10_000_000),
  costDollars: z.string().trim().optional().transform((v, c) => {
    if (!v) return null;
    const m = /^\$?(\d{1,7})(?:\.(\d{1,2}))?$/.exec(v.replace(/,/g, ""));
    if (!m) {
      c.addIssue({ code: "custom", message: "Enter an amount like 125.50" });
      return z.NEVER;
    }
    return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  }),
  nextDueOn: optDate,
  nextDueMiles: optInt(10_000_000),
});

export async function addMaintenance(ctx: TenantContext, vehicleId: string, input: z.input<typeof maintenanceSchema>) {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const v = await getVehicle(ctx, vehicleId);
  const { costDollars, performedOn, ...rest } = maintenanceSchema.parse(input);
  const rec = await db.$transaction(async (tx) => {
    const r = await tx.maintenanceRecord.create({ data: { ...rest, performedOn: performedOn!, costCents: costDollars, organizationId: ctx.organizationId, vehicleId: v.id } });
    if (rest.odometerMiles && (!v.odometerMiles || rest.odometerMiles > v.odometerMiles)) await tx.vehicle.update({ where: { id: v.id }, data: { odometerMiles: rest.odometerMiles } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "vehicle.maintenance.add", targetType: "maintenance_record", targetId: r.id }, tx);
    return r;
  });
  await syncTasksQuietly(ctx.organizationId);
  return rec;
}

export async function deleteMaintenance(ctx: TenantContext, recordId: string) {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const r = await db.maintenanceRecord.findFirst({ where: { id: recordId, organizationId: ctx.organizationId, vehicle: vehicleScope(ctx) } });
  if (!r) throw new NotFoundError("Maintenance record");
  await db.$transaction(async (tx) => {
    await tx.maintenanceRecord.delete({ where: { id: r.id } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "vehicle.maintenance.delete", targetType: "maintenance_record", targetId: r.id }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

export const inspectionSchema = z.object({
  kind: z.enum(["annual_periodic", "roadside", "pre_trip", "post_trip", "other"]),
  inspectedOn: optDate.refine((v) => v !== null, "Date is required"),
  result: z.enum(["passed", "passed_with_defects", "failed", "out_of_service", ""]).optional().transform((v) => v || null),
  inspectorName: optText(120),
  notes: optText(1000),
  nextDueOn: optDate,
});

export async function addInspection(ctx: TenantContext, vehicleId: string, input: z.input<typeof inspectionSchema>) {
  await assertCanWrite(ctx, "vehicles:write", "feature.fleet");
  const v = await getVehicle(ctx, vehicleId);
  const { nextDueOn, inspectedOn, ...rest } = inspectionSchema.parse(input);
  const rec = await db.$transaction(async (tx) => {
    const r = await tx.inspectionRecord.create({ data: { ...rest, inspectedOn: inspectedOn!, organizationId: ctx.organizationId, vehicleId: v.id } });
    // A periodic inspection with a next due date updates the vehicle's tracked date.
    if (rest.kind === "annual_periodic" && nextDueOn && (!v.inspectionExpiresOn || nextDueOn > v.inspectionExpiresOn)) {
      await tx.vehicle.update({ where: { id: v.id }, data: { inspectionExpiresOn: nextDueOn } });
    }
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "vehicle.inspection.add", targetType: "inspection_record", targetId: r.id }, tx);
    return r;
  });
  await syncTasksQuietly(ctx.organizationId);
  return rec;
}
