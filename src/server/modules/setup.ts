import "server-only";
import { z } from "zod";
import { db } from "@/server/db/client";
import { writeAuditLog } from "@/server/audit/log";
import { assertPermission, type TenantContext } from "@/server/auth/session";
import type { OrgPermission } from "@/server/auth/permissions";

export type SetupStep = { key: string; label: string; help: string; href: string; done: boolean; optional?: boolean };

const stateSchema = z.object({ dismissedAt: z.string().optional(), skipped: z.array(z.string()).default([]) }).catch({ skipped: [] });

/**
 * Guided setup, computed from real data so it can't drift. Each step shows only to members who can do it.
 * Owners can hide the checklist once they're done with it.
 */
export async function getSetupChecklist(ctx: TenantContext) {
  const org = ctx.organizationId;
  const [o, drivers, vehicles, docs, subs, members, progress, done, dq] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: org }, select: { usdotNumber: true, complianceFacts: true, onboardingState: true } }),
    db.driver.count({ where: { organizationId: org } }),
    db.vehicle.count({ where: { organizationId: org } }),
    db.document.count({ where: { organizationId: org, deletedAt: null } }),
    db.subscription.count({ where: { organizationId: org, activatedAt: { not: null } } }),
    db.organizationMember.count({ where: { organizationId: org } }),
    db.courseProgress.count({ where: { organizationId: org, userId: ctx.userId } }),
    db.complianceTask.count({ where: { organizationId: org, status: "COMPLETED" } }),
    db.document.count({ where: { organizationId: org, deletedAt: null, dqItemKey: { not: null } } }),
  ]);
  const state = stateSchema.parse(o.onboardingState ?? {});
  const facts = (o.complianceFacts ?? {}) as Record<string, unknown>;
  const all: (SetupStep & { perm: OrgPermission })[] = [
    { key: "plan", label: "Choose a plan", help: "Start your subscription to add your fleet and records.", href: "/app/billing", done: subs > 0, perm: "billing:manage" },
    { key: "company", label: "Confirm your company and operation details", help: "Your USDOT number and a few questions about how you operate.", href: "/app/settings/compliance", done: !!o.usdotNumber && Object.keys(facts).length > 0, perm: "org:update" },
    { key: "drivers", label: "Add your drivers (including yourself)", help: "Add them one at a time or import a spreadsheet.", href: "/app/drivers", done: drivers > 0, perm: "drivers:write" },
    { key: "vehicles", label: "Add your trucks and trailers", help: "Add them one at a time or import a spreadsheet.", href: "/app/vehicles", done: vehicles > 0, perm: "vehicles:write" },
    { key: "documents", label: "Upload key documents", help: "License, medical card, registration and insurance. Add expiration dates to get reminders.", href: "/app/documents", done: docs > 0, perm: "documents:write" },
    { key: "dq", label: "Start a driver qualification file", help: "Open a driver and upload items against their checklist.", href: "/app/drivers", done: dq > 0, perm: "documents:write", optional: true },
    { key: "task", label: "Review your task list and complete a task", help: "Tasks come from the dates and records you track.", href: "/app/compliance", done: done > 0, perm: "tasks:write" },
    { key: "team", label: "Invite your team", help: "Give a dispatcher or office manager their own login.", href: "/app/settings/team", done: members > 1, perm: "members:manage", optional: true },
    { key: "academy", label: "Take the getting-started course", help: "A 15-minute tour of TruckPilot Pro.", href: "/app/academy", done: progress > 0, perm: "training:access", optional: true },
  ];
  const steps = all.filter((s) => ctx.permissions.has(s.perm) && !state.skipped.includes(s.key)).map((s) => ({ key: s.key, label: s.label, help: s.help, href: s.href, done: s.done, optional: s.optional }));
  const required = steps.filter((s) => !s.optional);
  const percent = steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 100;
  return { steps, percent, complete: required.every((s) => s.done), dismissed: !!state.dismissedAt, canDismiss: ctx.permissions.has("org:update") };
}

export async function dismissSetupChecklist(ctx: TenantContext, dismissed: boolean) {
  assertPermission(ctx, "org:update");
  const o = await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { onboardingState: true } });
  const state = stateSchema.parse(o.onboardingState ?? {});
  await db.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: ctx.organizationId }, data: { onboardingState: { ...state, dismissedAt: dismissed ? new Date().toISOString() : undefined } } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: dismissed ? "org.setup_dismissed" : "org.setup_restored", targetType: "organization", targetId: ctx.organizationId }, tx);
  });
}
