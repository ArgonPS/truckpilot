import type { Metadata } from "next";
import { InfoIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { ORG_FACTS } from "@/lib/compliance/facts";
import { formatDate } from "@/lib/format";
import { ComplianceProfileForm } from "@/components/app/compliance-profile-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Operation details" };

export default async function ComplianceSettingsPage() {
  const ctx = await requireOrgContext("org:read");
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { complianceFacts: true, complianceFactsUpdatedAt: true } });
  const stored = (org.complianceFacts ?? {}) as Record<string, unknown>;
  const values = Object.fromEntries(Object.entries(stored).map(([k, v]) => [k, v === true ? "yes" : v === false ? "no" : String(v)]));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Operation details</CardTitle>
        <CardDescription>Your answers decide which checklist items and reminders apply to you. Answer &quot;Not sure&quot; whenever you&apos;re unsure: we never assume, and unknown items are shown as needing your confirmation rather than as problems.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="mb-5 flex gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground"><InfoIcon className="size-4 shrink-0" />Public carrier records and your assessment answers are used when you haven&apos;t answered here. Your answers here take priority.{org.complianceFactsUpdatedAt && ` Last updated ${formatDate(org.complianceFactsUpdatedAt)}.`}</p>
        <ComplianceProfileForm facts={ORG_FACTS} values={values} canEdit={ctx.permissions.has("org:update")} />
      </CardContent>
    </Card>
  );
}
