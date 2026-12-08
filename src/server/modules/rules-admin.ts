import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertStaffPermission, type StaffContext } from "@/server/auth/session";
import { NotFoundError } from "@/server/modules/scope";
import { desiredTasksForRule, loadFactBundle } from "@/server/compliance/engine";
import { todayIn } from "@/lib/compliance/dates";

/**
 * Rule versioning workflow (staff):
 *   DRAFT → PENDING_PROFESSIONAL_REVIEW → APPROVED (by a named qualified reviewer) → current version
 * A rule only generates customer tasks when it is active AND its current version is APPROVED.
 * Activation is a separate, audited step that requires typing the rule key, because it is the point
 * at which regulatory content starts reaching customers.
 */
export class RuleWorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleWorkflowError";
  }
}

const jsonField = (label: string) => z.string().transform((v, c) => {
  try {
    return JSON.parse(v) as Prisma.InputJsonValue;
  } catch {
    c.addIssue({ code: "custom", message: `${label} must be valid JSON` });
    return z.NEVER;
  }
});

export const ruleVersionSchema = z.object({
  title: z.string().trim().min(5).max(200),
  description: z.string().trim().min(10).max(2000),
  instructions: z.string().trim().max(4000).optional().transform((v) => v || null),
  subjectType: z.enum(["ORGANIZATION", "DRIVER", "VEHICLE"]),
  applicability: jsonField("Applicability"),
  deadlineLogic: jsonField("Deadline logic"),
  recurrence: z.string().trim().optional().transform((v, c) => {
    if (!v) return null;
    try {
      return JSON.parse(v) as Prisma.InputJsonValue;
    } catch {
      c.addIssue({ code: "custom", message: "Recurrence must be valid JSON" });
      return z.NEVER;
    }
  }),
  requiredEvidence: z.string().trim().optional().transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [])),
  reminderScheduleDays: z.string().trim().transform((v, c) => {
    const days = v.split(",").map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
    if (!days.length || days.some((d) => !Number.isInteger(d) || d < -90 || d > 365)) {
      c.addIssue({ code: "custom", message: "Use comma-separated whole numbers between -90 and 365" });
      return z.NEVER;
    }
    return days;
  }),
  sourceCitation: z.string().trim().min(3).max(300),
  sourceUrl: z.string().trim().url().optional().or(z.literal("")).transform((v) => v || null),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((v) => new Date(`${v}T00:00:00Z`)),
  changeNote: z.string().trim().min(3, "Describe what changed").max(1000),
});

export async function getRuleWithVersions(staff: StaffContext, ruleId: string) {
  assertStaffPermission(staff, "admin:rules:read");
  const rule = await db.complianceRule.findUnique({ where: { id: ruleId }, include: { category: true, versions: { orderBy: { version: "desc" }, include: { author: { select: { name: true } } } }, _count: { select: { tasks: true } } } });
  if (!rule) throw new NotFoundError("Rule");
  return rule;
}

export async function createRuleVersion(staff: StaffContext, ruleId: string, input: z.input<typeof ruleVersionSchema>) {
  assertStaffPermission(staff, "admin:rules:manage");
  const rule = await getRuleWithVersions(staff, ruleId);
  const v = ruleVersionSchema.parse(input);
  const next = (rule.versions[0]?.version ?? 0) + 1;
  return db.$transaction(async (tx) => {
    const created = await tx.complianceRuleVersion.create({
      data: { ...v, recurrence: v.recurrence ?? undefined, requiredEvidence: v.requiredEvidence, ruleId: rule.id, version: next, reviewStatus: "DRAFT", authorId: staff.userId },
    });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.rule.version_create", targetType: "compliance_rule_version", targetId: created.id, metadata: { rule: rule.key, version: next } }, tx);
    return created;
  });
}

async function versionFor(staff: StaffContext, versionId: string) {
  const v = await db.complianceRuleVersion.findUnique({ where: { id: versionId }, include: { rule: true } });
  if (!v) throw new NotFoundError("Rule version");
  return v;
}

export async function submitVersionForReview(staff: StaffContext, versionId: string) {
  assertStaffPermission(staff, "admin:rules:manage");
  const v = await versionFor(staff, versionId);
  if (v.reviewStatus !== "DRAFT") throw new RuleWorkflowError("Only drafts can be submitted for review.");
  await db.$transaction(async (tx) => {
    await tx.complianceRuleVersion.update({ where: { id: v.id }, data: { reviewStatus: "PENDING_PROFESSIONAL_REVIEW" } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.rule.submit_review", targetType: "compliance_rule_version", targetId: v.id, metadata: { rule: v.rule.key, version: v.version } }, tx);
  });
}

export const approvalSchema = z.object({
  reviewedByName: z.string().trim().min(3, "Enter the reviewer's full name").max(160),
  reviewerCredentials: z.string().trim().min(3, "Enter the reviewer's qualification").max(300),
  attest: z.literal("on", { message: "Confirm the reviewer approved this exact version" }),
});

/** Records a qualified professional's approval and makes the version current. Does not activate the rule. */
export async function approveVersion(staff: StaffContext, versionId: string, input: z.input<typeof approvalSchema>) {
  assertStaffPermission(staff, "admin:rules:manage");
  if (!staff.permissions.has("admin:rules:approve")) throw new RuleWorkflowError("Only staff allowed to approve rules can record a professional approval.");
  const v = await versionFor(staff, versionId);
  if (v.reviewStatus !== "PENDING_PROFESSIONAL_REVIEW") throw new RuleWorkflowError("Submit the version for review first.");
  const a = approvalSchema.parse(input);
  await db.$transaction(async (tx) => {
    await tx.complianceRuleVersion.update({ where: { id: v.id }, data: { reviewStatus: "APPROVED", reviewedByName: `${a.reviewedByName} (${a.reviewerCredentials})`.slice(0, 480), lastReviewedAt: new Date() } });
    await tx.complianceRuleVersion.updateMany({ where: { ruleId: v.ruleId, id: { not: v.id }, reviewStatus: "APPROVED" }, data: { reviewStatus: "RETIRED" } });
    await tx.complianceRule.update({ where: { id: v.ruleId }, data: { currentVersionId: v.id } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: "admin.rule.approve", targetType: "compliance_rule_version", targetId: v.id, metadata: { rule: v.rule.key, version: v.version, reviewer: a.reviewedByName, credentials: a.reviewerCredentials } }, tx);
  });
}

export async function setRuleActive(staff: StaffContext, ruleId: string, active: boolean, confirmKey?: string) {
  assertStaffPermission(staff, "admin:rules:manage");
  if (!staff.permissions.has("admin:rules:approve")) throw new RuleWorkflowError("Only staff allowed to approve rules can activate or deactivate them.");
  const rule = await db.complianceRule.findUnique({ where: { id: ruleId }, include: { currentVersion: true } });
  if (!rule) throw new NotFoundError("Rule");
  if (active) {
    if (rule.currentVersion?.reviewStatus !== "APPROVED") throw new RuleWorkflowError("A rule can only be activated once its current version is professionally approved.");
    if (confirmKey !== rule.key) throw new RuleWorkflowError(`Type ${rule.key} to confirm activation.`);
  }
  await db.$transaction(async (tx) => {
    await tx.complianceRule.update({ where: { id: rule.id }, data: { isActive: active } });
    await writeAuditLog({ actorId: staff.userId, actorRole: staff.platformRole, action: active ? "admin.rule.activate" : "admin.rule.deactivate", targetType: "compliance_rule", targetId: rule.id, metadata: { rule: rule.key, version: rule.currentVersion?.version ?? null } }, tx);
  });
  // Customer task lists pick up the change on the next daily sync (or immediately on their next edit).
}

/** Dry run: what a version would generate for one customer. Nothing is written. */
export async function previewVersion(staff: StaffContext, versionId: string, organizationId: string) {
  assertStaffPermission(staff, "admin:rules:manage");
  assertStaffPermission(staff, "admin:customers:read");
  const v = await versionFor(staff, versionId);
  const bundle = await loadFactBundle(organizationId);
  return desiredTasksForRule({ id: v.ruleId, key: v.rule.key, version: v }, bundle, todayIn(bundle.timezone));
}
