import type { Metadata } from "next";
import { DownloadIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getRetentionStatus } from "@/server/modules/retention";
import { aiEnabled } from "@/server/providers/ai";
import { getEntitlements } from "@/server/modules/billing";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { AiToggle, CancelDeletionButton, DeletionRequestForm } from "../data-forms";

export const metadata: Metadata = { title: "Data and privacy" };

export default async function DataSettingsPage() {
  const ctx = await requireOrgContext("org:read");
  const s = await getRetentionStatus(ctx);
  const isOwner = ctx.permissions.has("org:delete") && !ctx.scopedDriverIds.length && !ctx.scopedVehicleIds.length;
  const canAi = ctx.permissions.has("org:update");
  const hasAiFeature = (await getEntitlements(ctx.organizationId)).features.has("feature.ai_documents");
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">Document suggestions {s.aiDocumentAssist ? <Badge variant="success">On</Badge> : <Badge variant="outline">Off</Badge>}</CardTitle>
          <CardDescription>When on, new uploads that pass the malware scan are sent to our AI provider (Anthropic) to suggest a category, title and expiration date. Suggestions are never saved until someone on your team reviews and confirms them. Files over 10 MB and HEIC photos are skipped. Anthropic does not use this data to train models under its commercial terms.</CardDescription>
        </CardHeader>
        <CardContent>
          {!aiEnabled() ? <p className="text-sm text-muted-foreground">Document suggestions are not available yet.</p>
            : canAi && hasAiFeature ? <AiToggle enabled={s.aiDocumentAssist} />
            : <p className="text-sm text-muted-foreground">An owner on a plan that includes document suggestions can turn this on.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Export your data</CardTitle>
          <CardDescription>Download a ZIP with your drivers, vehicles, tasks, maintenance and document lists as CSV files, your company profile, and the current version of every document. Available even if your subscription has ended.</CardDescription>
        </CardHeader>
        <CardContent>
          {isOwner ? <Button variant="outline" asChild><a href="/api/org/export" data-testid="org-export"><DownloadIcon /> Download export</a></Button> : <p className="text-sm text-muted-foreground">Only owners can export all company data.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Retention</CardTitle>
          <CardDescription>
            If your subscription ends, your records stay available read-only for {s.policy.purgeLapsedAccounts ? "a limited time" : "now"} so you can view and export them.
            {s.policy.purgeLapsedAccounts && <> After that we permanently delete them, and we email owners {s.policy.noticeDaysBefore.join(" and ")} days before. Deleted documents are permanently removed {s.policy.deletedDocumentDays} days after you delete them. Billing records and security logs are kept as required for accounting and security.</>}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          {s.retentionEndsAt && <p data-testid="retention-ends">Your read-only period ends on <strong>{formatDate(s.retentionEndsAt)}</strong>. Renew your subscription to keep your records.</p>}
          {s.deletionScheduledFor ? (
            <div className="grid gap-3 rounded-lg border border-destructive/30 bg-destructive-soft p-4" data-testid="deletion-scheduled">
              <p>Deletion of all company data is scheduled for <strong>{formatDate(s.deletionScheduledFor)}</strong>.</p>
              {isOwner && <CancelDeletionButton />}
            </div>
          ) : isOwner ? (
            <div className="grid gap-2">
              <p className="font-medium">Delete your company&apos;s data</p>
              <p className="text-muted-foreground">We permanently delete your records and files {s.policy.deletionGraceDays} days after you ask, so you have time to change your mind and download an export. Cancel your subscription on the Billing page so you aren&apos;t charged again.</p>
              <DeletionRequestForm companyName={ctx.organizationName} />
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
