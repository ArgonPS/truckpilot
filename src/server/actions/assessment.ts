"use server";
import { redirect } from "next/navigation";
import { db } from "@/server/db/client";
import { requireOrgContext } from "@/server/auth/session";
import { writeAuditLog } from "@/server/audit/log";
import { getAssessmentForViewer } from "@/server/modules/onboarding";
import { readOnboardingSessionKey } from "@/server/modules/onboarding-session";

/** Returning customer: attach an assessment taken in this browser to their organization. */
export async function attachAssessmentAction(assessmentId: string) {
  const ctx = await requireOrgContext("org:update");
  const sessionKey = await readOnboardingSessionKey();
  const a = await getAssessmentForViewer(assessmentId, { sessionKey });
  if (!a || (a.organizationId && a.organizationId !== ctx.organizationId)) redirect("/app");
  await db.$transaction(async (tx) => {
    await tx.complianceAssessment.update({ where: { id: a.id }, data: { organizationId: ctx.organizationId } });
    if (a.onboardingResponseId) await tx.onboardingResponse.update({ where: { id: a.onboardingResponseId }, data: { organizationId: ctx.organizationId, userId: ctx.userId } });
    await writeAuditLog({ actorId: ctx.userId, organizationId: ctx.organizationId, action: "assessment.attach", targetType: "compliance_assessment", targetId: a.id }, tx);
  });
  redirect("/app");
}
