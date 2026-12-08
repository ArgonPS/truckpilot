import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma, TaskStatus } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import type { TenantContext } from "@/server/auth/session";
import { assertCanWrite, driverScope, NotFoundError, subjectScope, vehicleScope } from "@/server/modules/scope";
import { OPEN_STATUSES, syncTasksQuietly } from "@/server/compliance/engine";
import { nextRecurrence, type DeadlineLogic } from "@/lib/compliance/deadlines";
import { isoDate, parseIsoDate, todayIn } from "@/lib/compliance/dates";
import { ORG_FACT_KEYS } from "@/lib/compliance/facts";

export class TaskError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskError";
  }
}

const taskScope = (ctx: TenantContext): Prisma.ComplianceTaskWhereInput => subjectScope(ctx, "tasks:read");

export interface TaskFilters { view?: "open" | "overdue" | "upcoming" | "unknown" | "completed" | "all"; source?: "rule" | "record" | "custom"; driverId?: string; vehicleId?: string; q?: string; from?: Date; to?: Date }

export async function listTasks(ctx: TenantContext, f: TaskFilters = {}) {
  const and: Prisma.ComplianceTaskWhereInput[] = [taskScope(ctx)];
  const today = new Date(new Date().toISOString().slice(0, 10));
  switch (f.view ?? "open") {
    case "open": and.push({ status: { in: OPEN_STATUSES.filter((s) => s !== "APPLICABILITY_UNKNOWN") } }); break;
    case "overdue": and.push({ status: "OVERDUE" }); break;
    case "upcoming": and.push({ status: { in: OPEN_STATUSES }, dueOn: { gte: today, lte: new Date(today.getTime() + 30 * 86_400_000) } }); break;
    case "unknown": and.push({ status: "APPLICABILITY_UNKNOWN" }); break;
    case "completed": and.push({ status: "COMPLETED" }); break;
    case "all": and.push({ status: { not: "NOT_APPLICABLE" } }); break;
  }
  if (f.source) and.push({ source: f.source });
  if (f.driverId) and.push({ driverId: f.driverId });
  if (f.vehicleId) and.push({ vehicleId: f.vehicleId });
  if (f.q) and.push({ title: { contains: f.q, mode: "insensitive" } });
  if (f.from || f.to) and.push({ dueOn: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } });
  return db.complianceTask.findMany({
    where: { AND: and },
    include: {
      driver: { select: { id: true, firstName: true, lastName: true } },
      vehicle: { select: { id: true, unitNumber: true, type: true } },
      assignee: { select: { id: true, name: true } },
      rule: { select: { category: { select: { name: true } } } },
      _count: { select: { documents: true, comments: true } },
    },
    orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 500,
  });
}

export async function getTask(ctx: TenantContext, id: string) {
  const t = await db.complianceTask.findFirst({
    where: { AND: [taskScope(ctx), { id }] },
    include: {
      driver: { select: { id: true, firstName: true, lastName: true } },
      vehicle: { select: { id: true, unitNumber: true, type: true } },
      assignee: { select: { id: true, name: true } },
      ruleVersion: { select: { title: true, description: true, sourceCitation: true, sourceUrl: true, requiredEvidence: true, deadlineLogic: true, reviewStatus: true, reviewedByName: true, lastReviewedAt: true } },
      documents: { include: { document: { select: { id: true, title: true, category: true, status: true, expiresOn: true } } } },
      comments: { where: { isInternal: false }, orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
      activity: { orderBy: { createdAt: "desc" }, take: 30 },
    },
  });
  if (!t) throw new NotFoundError("Task");
  return t;
}

async function loadForWrite(ctx: TenantContext, id: string) {
  await assertCanWrite(ctx, "tasks:write", "feature.checklist");
  return getTask(ctx, id);
}

const ANCHOR_COLUMNS: Record<string, { model: "driver" | "vehicle"; column: string }> = {
  "driver.licenseExpiresOn": { model: "driver", column: "licenseExpiresOn" },
  "driver.medicalCertExpiresOn": { model: "driver", column: "medicalCertExpiresOn" },
  "driver.lastMvrReviewOn": { model: "driver", column: "lastMvrReviewOn" },
  "driver.lastClearinghouseQueryOn": { model: "driver", column: "lastClearinghouseQueryOn" },
  "vehicle.registrationExpiresOn": { model: "vehicle", column: "registrationExpiresOn" },
  "vehicle.inspectionExpiresOn": { model: "vehicle", column: "inspectionExpiresOn" },
  "vehicle.insuranceExpiresOn": { model: "vehicle", column: "insuranceExpiresOn" },
};

/** The tracked date a task depends on, which completing the task can update (renewal or "done on"). */
export function anchorFieldFor(task: { source: string; sourceRef: string | null; ruleVersion?: { deadlineLogic: unknown } | null }): { field: string; meaning: "new_expiration" | "completed_on" } | null {
  if (task.source === "record" && task.sourceRef && (ANCHOR_COLUMNS[task.sourceRef] || task.sourceRef === "org.insuranceExpiresOn")) return { field: task.sourceRef, meaning: "new_expiration" };
  const logic = task.ruleVersion?.deadlineLogic as DeadlineLogic | undefined;
  if (logic?.type === "anchor_offset" && ANCHOR_COLUMNS[logic.field]) return { field: logic.field, meaning: "completed_on" };
  if (logic?.type === "anchor_field" && (ANCHOR_COLUMNS[logic.field] || ORG_FACT_KEYS.has(logic.field))) return { field: logic.field, meaning: "new_expiration" };
  return null;
}

export const completeSchema = z.object({
  note: z.string().trim().max(2000).optional().transform((v) => v || null),
  anchorDate: z.string().trim().optional().transform((v) => (v ? parseIsoDate(v) : null)),
});

export async function completeTask(ctx: TenantContext, id: string, input: z.input<typeof completeSchema>) {
  const t = await loadForWrite(ctx, id);
  if (t.status === "COMPLETED") return t;
  if (t.status === "APPLICABILITY_UNKNOWN") throw new TaskError("Confirm whether this applies first (update your compliance profile or mark it not applicable).");
  const { note, anchorDate } = completeSchema.parse(input);
  const required = Array.isArray(t.ruleVersion?.requiredEvidence) ? (t.ruleVersion!.requiredEvidence as string[]) : [];
  if (required.length && t.documents.length === 0 && !note) throw new TaskError("Attach a supporting document, or add a note explaining where the record is kept.");
  const anchor = anchorFieldFor(t);
  await db.$transaction(async (tx) => {
    await tx.complianceTask.update({ where: { id: t.id }, data: { status: "COMPLETED", completedAt: new Date(), completedById: ctx.userId, completionNote: note } });
    await tx.taskActivity.create({ data: { taskId: t.id, actorId: ctx.userId, action: "completed", fromStatus: t.status, toStatus: "COMPLETED", metadata: { note, anchorDate: anchorDate ? isoDate(anchorDate) : null } } });
    if (anchor && anchorDate) {
      const col = ANCHOR_COLUMNS[anchor.field];
      if (col?.model === "driver" && t.driverId) await tx.driver.update({ where: { id: t.driverId }, data: { [col.column]: anchorDate } });
      else if (col?.model === "vehicle" && t.vehicleId) await tx.vehicle.update({ where: { id: t.vehicleId }, data: { [col.column]: anchorDate } });
      else if (ORG_FACT_KEYS.has(anchor.field)) {
        const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { complianceFacts: true } });
        await tx.organization.update({ where: { id: ctx.organizationId }, data: { complianceFacts: { ...(org.complianceFacts as object), [anchor.field]: isoDate(anchorDate) }, complianceFactsUpdatedAt: new Date() } });
      }
    }
    // Custom recurring tasks: schedule the next occurrence.
    if (t.source === "custom" && t.recurrence && t.dueOn) {
      const next = nextRecurrence(t.dueOn, t.recurrence as { every?: { days?: number; months?: number; years?: number } });
      if (next) {
        await tx.complianceTask.createMany({
          data: [{ organizationId: ctx.organizationId, source: "custom", sourceRef: t.sourceRef, occurrenceKey: `custom:${t.sourceRef}:${isoDate(next)}`, title: t.title, instructions: t.instructions, dueOn: next, recurrence: t.recurrence as Prisma.InputJsonValue, subjectType: t.subjectType, driverId: t.driverId, vehicleId: t.vehicleId, assigneeId: t.assigneeId, createdById: ctx.userId }],
          skipDuplicates: true,
        });
      }
    }
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "task.complete", targetType: "task", targetId: t.id }, tx);
  });
  await syncTasksQuietly(ctx.organizationId);
}

export async function setTaskStatus(ctx: TenantContext, id: string, status: "NOT_STARTED" | "IN_PROGRESS" | "AWAITING_DOCUMENTATION" | "NOT_APPLICABLE", reason?: string | null) {
  const t = await loadForWrite(ctx, id);
  if (status === "NOT_APPLICABLE" && !reason?.trim()) throw new TaskError("Add a short reason why this doesn't apply.");
  const today = todayIn("America/Chicago");
  const effective: TaskStatus = status !== "NOT_APPLICABLE" && t.dueOn && t.dueOn < today ? "OVERDUE" : status;
  await db.$transaction(async (tx) => {
    await tx.complianceTask.update({ where: { id: t.id }, data: { status: effective, completedAt: null, completedById: null, ...(status === "NOT_APPLICABLE" ? { completionNote: reason!.trim().slice(0, 1000) } : {}) } });
    await tx.taskActivity.create({ data: { taskId: t.id, actorId: ctx.userId, action: "status_changed", fromStatus: t.status, toStatus: effective, metadata: reason ? { reason } : undefined } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "task.status", targetType: "task", targetId: t.id, metadata: { from: t.status, to: effective } }, tx);
  });
}

export async function addTaskComment(ctx: TenantContext, id: string, body: string) {
  const t = await loadForWrite(ctx, id);
  const text = body.trim();
  if (!text) throw new TaskError("Write a comment first.");
  await db.taskComment.create({ data: { organizationId: ctx.organizationId, taskId: t.id, authorId: ctx.userId, body: text.slice(0, 4000) } });
}

export async function assignTask(ctx: TenantContext, id: string, userId: string | null) {
  const t = await loadForWrite(ctx, id);
  if (userId) {
    const m = await db.organizationMember.findFirst({ where: { organizationId: ctx.organizationId, userId, status: "ACTIVE" } });
    if (!m) throw new NotFoundError("Team member");
  }
  await db.$transaction(async (tx) => {
    await tx.complianceTask.update({ where: { id: t.id }, data: { assigneeId: userId } });
    await tx.taskActivity.create({ data: { taskId: t.id, actorId: ctx.userId, action: "assigned", metadata: { assigneeId: userId } } });
  });
}

export const customTaskSchema = z.object({
  title: z.string().trim().min(3, "Add a title").max(200),
  instructions: z.string().trim().max(2000).optional().transform((v) => v || null),
  dueOn: z.string().trim().optional().transform((v, c) => {
    if (!v) return null;
    const d = parseIsoDate(v);
    if (!d) {
      c.addIssue({ code: "custom", message: "Use a valid date" });
      return z.NEVER;
    }
    return d;
  }),
  repeat: z.enum(["none", "monthly", "quarterly", "yearly", "every_2_years"]).default("none"),
  driverId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  vehicleId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
}).refine((v) => v.repeat === "none" || v.dueOn, { message: "Recurring tasks need a first due date", path: ["dueOn"] });

const REPEAT: Record<string, { every: { months?: number; years?: number } } | null> = {
  none: null, monthly: { every: { months: 1 } }, quarterly: { every: { months: 3 } }, yearly: { every: { years: 1 } }, every_2_years: { every: { years: 2 } },
};

export async function createCustomTask(ctx: TenantContext, input: z.input<typeof customTaskSchema>) {
  await assertCanWrite(ctx, "tasks:write", "feature.checklist");
  const v = customTaskSchema.parse(input);
  if (v.driverId && !(await db.driver.findFirst({ where: { ...driverScope(ctx), id: v.driverId }, select: { id: true } }))) throw new NotFoundError("Driver");
  if (v.vehicleId && !(await db.vehicle.findFirst({ where: { ...vehicleScope(ctx), id: v.vehicleId }, select: { id: true } }))) throw new NotFoundError("Vehicle");
  const series = randomUUID();
  const task = await db.$transaction(async (tx) => {
    const t = await tx.complianceTask.create({
      data: {
        organizationId: ctx.organizationId, source: "custom", sourceRef: series, occurrenceKey: `custom:${series}:${v.dueOn ? isoDate(v.dueOn) : "once"}`,
        title: v.title, instructions: v.instructions, dueOn: v.dueOn, recurrence: (REPEAT[v.repeat] ?? undefined) as Prisma.InputJsonValue | undefined,
        subjectType: v.driverId ? "DRIVER" : v.vehicleId ? "VEHICLE" : "ORGANIZATION", driverId: v.driverId, vehicleId: v.vehicleId, createdById: ctx.userId,
      },
    });
    await tx.taskActivity.create({ data: { taskId: t.id, actorId: ctx.userId, action: "created" } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "task.create", targetType: "task", targetId: t.id }, tx);
    return t;
  });
  await syncTasksQuietly(ctx.organizationId);
  return task;
}

export async function deleteCustomTask(ctx: TenantContext, id: string) {
  const t = await loadForWrite(ctx, id);
  if (t.source !== "custom") throw new TaskError("Only tasks you created can be deleted. Mark others as not applicable instead.");
  await db.$transaction(async (tx) => {
    await tx.complianceTask.delete({ where: { id: t.id } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "task.delete", targetType: "task", targetId: t.id }, tx);
  });
}

/** Links an existing document as evidence. */
export async function linkEvidence(ctx: TenantContext, taskId: string, documentId: string) {
  const t = await loadForWrite(ctx, taskId);
  const doc = await db.document.findFirst({ where: { AND: [subjectScope(ctx, "documents:read"), { id: documentId, deletedAt: null }] }, select: { id: true } });
  if (!doc) throw new NotFoundError("Document");
  await db.$transaction(async (tx) => {
    await tx.taskDocument.upsert({ where: { taskId_documentId: { taskId: t.id, documentId: doc.id } }, update: {}, create: { taskId: t.id, documentId: doc.id } });
    await tx.taskActivity.create({ data: { taskId: t.id, actorId: ctx.userId, action: "evidence_added", metadata: { documentId: doc.id } } });
  });
}
