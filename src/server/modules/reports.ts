import "server-only";
import { db } from "@/server/db/client";
import { assertPermission, type TenantContext } from "@/server/auth/session";
import { driverScope, subjectScope, vehicleScope } from "@/server/modules/scope";
import { computeReadiness } from "@/lib/readiness";
import { TASK_STATUS_LABEL } from "@/lib/task-status";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import { toCsv } from "@/lib/csv";
import { getSetting } from "@/server/settings";

/**
 * Basic compliance reports. Figures describe checklist completion and the records the customer keeps
 * in TruckPilot Pro. They are not a safety rating, an audit result or a statement of legal compliance.
 * Reports and exports stay available in read-only accounts so customers can retrieve their records.
 */
export async function getComplianceReport(ctx: TenantContext, now = new Date()) {
  assertPermission(ctx, "reports:generate");
  const today = new Date(now.toISOString().slice(0, 10));
  const in90 = new Date(today.getTime() + 90 * 86_400_000);
  const in60 = new Date(today.getTime() + 60 * 86_400_000);
  const [org, tasks, drivers, vehicles, docsExpiring, dqItems, dqDocs] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { name: true, usdotNumber: true } }),
    db.complianceTask.findMany({ where: subjectScope(ctx, "tasks:read"), select: { id: true, title: true, status: true, dueOn: true, source: true, completedAt: true, rule: { select: { category: { select: { name: true } } } } } }),
    db.driver.findMany({ where: { ...driverScope(ctx), status: "ACTIVE" }, orderBy: { lastName: "asc" } }),
    ctx.permissions.has("vehicles:read") ? db.vehicle.findMany({ where: { ...vehicleScope(ctx), status: { in: ["ACTIVE", "OUT_OF_SERVICE"] } }, orderBy: { unitNumber: "asc" } }) : Promise.resolve([]),
    db.document.findMany({ where: { ...subjectScope(ctx, "documents:read"), deletedAt: null, expiresOn: { lte: in60 } }, orderBy: { expiresOn: "asc" }, select: { id: true, title: true, category: true, expiresOn: true } }),
    getSetting("dq.checklist"),
    db.document.findMany({ where: { organizationId: ctx.organizationId, dqItemKey: { not: null }, deletedAt: null, status: "ACTIVE" }, select: { driverId: true, dqItemKey: true } }),
  ]);
  const readiness = computeReadiness(tasks.map((t) => t.status));
  const byStatus = new Map<string, number>();
  for (const t of tasks) byStatus.set(t.status, (byStatus.get(t.status) ?? 0) + 1);
  const byArea = new Map<string, { total: number; completed: number }>();
  for (const t of tasks) {
    if (t.status === "NOT_APPLICABLE") continue;
    const area = t.source === "rule" ? t.rule?.category.name ?? "Rules" : t.source === "record" ? "Tracked dates" : "Your own tasks";
    const a = byArea.get(area) ?? { total: 0, completed: 0 };
    a.total++;
    if (t.status === "COMPLETED") a.completed++;
    byArea.set(area, a);
  }
  const completed30 = tasks.filter((t) => t.completedAt && t.completedAt >= new Date(today.getTime() - 30 * 86_400_000)).length;
  return {
    org, generatedAt: now, readiness,
    statusCounts: [...byStatus.entries()].map(([status, count]) => ({ status, label: TASK_STATUS_LABEL[status as keyof typeof TASK_STATUS_LABEL] ?? status, count })),
    areas: [...byArea.entries()].map(([area, v]) => ({ area, ...v })).sort((a, b) => a.area.localeCompare(b.area)),
    overdue: tasks.filter((t) => t.status === "OVERDUE").sort((a, b) => +a.dueOn! - +b.dueOn!),
    upcoming: tasks.filter((t) => t.dueOn && t.dueOn >= today && t.dueOn <= in90 && !["COMPLETED", "NOT_APPLICABLE"].includes(t.status)).sort((a, b) => +a.dueOn! - +b.dueOn!),
    completed30,
    drivers: drivers.map((d) => ({
      id: d.id, name: `${d.firstName} ${d.lastName}`, licenseExpiresOn: d.licenseExpiresOn, medicalCertExpiresOn: d.medicalCertExpiresOn,
      dqOnFile: dqItems.filter((i) => dqDocs.some((x) => x.driverId === d.id && x.dqItemKey === i.key)).length, dqTotal: dqItems.length,
    })),
    vehicles: vehicles.map((v) => ({ id: v.id, unit: v.unitNumber ?? v.vin ?? "—", type: v.type, registrationExpiresOn: v.registrationExpiresOn, inspectionExpiresOn: v.inspectionExpiresOn, insuranceExpiresOn: v.insuranceExpiresOn })),
    docsExpiring: docsExpiring.map((d) => ({ ...d, categoryLabel: DOCUMENT_CATEGORY_LABELS[d.category] })),
  };
}

export const EXPORTS = ["tasks", "drivers", "vehicles", "documents", "maintenance"] as const;
export type ExportKind = (typeof EXPORTS)[number];

export async function exportCsv(ctx: TenantContext, kind: ExportKind): Promise<string> {
  switch (kind) {
    case "tasks": {
      assertPermission(ctx, "tasks:read");
      const rows = await db.complianceTask.findMany({ where: subjectScope(ctx, "tasks:read"), orderBy: { dueOn: "asc" }, include: { driver: { select: { firstName: true, lastName: true } }, vehicle: { select: { unitNumber: true } } } });
      return toCsv([["Title", "Status", "Due", "Source", "Driver", "Vehicle", "Completed at", "Completion note", "Reference"], ...rows.map((t) => [t.title, TASK_STATUS_LABEL[t.status], t.dueOn, t.source, t.driver ? `${t.driver.firstName} ${t.driver.lastName}` : "", t.vehicle?.unitNumber ?? "", t.completedAt, t.completionNote, t.regulatoryReference])]);
    }
    case "drivers": {
      const rows = await db.driver.findMany({ where: driverScope(ctx), orderBy: { lastName: "asc" } });
      return toCsv([["First name", "Last name", "Status", "Employment", "Start date", "License class", "License state", "License expires", "Medical card expires", "Last MVR review", "Last Clearinghouse query", "Email", "Phone"], ...rows.map((d) => [d.firstName, d.lastName, d.status, d.employmentStatus, d.employmentStartDate, d.licenseClass, d.licenseJurisdiction, d.licenseExpiresOn, d.medicalCertExpiresOn, d.lastMvrReviewOn, d.lastClearinghouseQueryOn, d.email, d.phone])]);
    }
    case "vehicles": {
      const rows = await db.vehicle.findMany({ where: vehicleScope(ctx), orderBy: { unitNumber: "asc" } });
      return toCsv([["Unit", "Type", "VIN", "Year", "Make", "Model", "Plate", "Plate state", "Status", "GVWR (lbs)", "Registration expires", "Inspection due", "Insurance expires", "Odometer"], ...rows.map((v) => [v.unitNumber, v.type, v.vin, v.year, v.make, v.model, v.licensePlate, v.registrationJurisdiction, v.status, v.gvwrPounds, v.registrationExpiresOn, v.inspectionExpiresOn, v.insuranceExpiresOn, v.odometerMiles])]);
    }
    case "documents": {
      const rows = await db.document.findMany({ where: { ...subjectScope(ctx, "documents:read"), deletedAt: null }, orderBy: { createdAt: "asc" }, include: { currentVersion: { select: { fileName: true, sizeBytes: true } }, driver: { select: { firstName: true, lastName: true } }, vehicle: { select: { unitNumber: true } } } });
      return toCsv([["Title", "Category", "Status", "Expires", "Driver", "Vehicle", "File name", "Size (bytes)", "Uploaded"], ...rows.map((d) => [d.title, DOCUMENT_CATEGORY_LABELS[d.category], d.status, d.expiresOn, d.driver ? `${d.driver.firstName} ${d.driver.lastName}` : "", d.vehicle?.unitNumber ?? "", d.currentVersion?.fileName, d.currentVersion?.sizeBytes, d.createdAt])]);
    }
    case "maintenance": {
      const rows = await db.maintenanceRecord.findMany({ where: { organizationId: ctx.organizationId, vehicle: vehicleScope(ctx) }, orderBy: { performedOn: "desc" }, include: { vehicle: { select: { unitNumber: true, vin: true } } } });
      return toCsv([["Vehicle", "Date", "Category", "Description", "Vendor", "Odometer", "Cost (USD)", "Next due", "Next due miles"], ...rows.map((m) => [m.vehicle.unitNumber ?? m.vehicle.vin, m.performedOn, m.category, m.description, m.vendor, m.odometerMiles, m.costCents !== null ? (m.costCents / 100).toFixed(2) : "", m.nextDueOn, m.nextDueMiles])]);
    }
  }
}
