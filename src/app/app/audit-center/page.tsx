import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheckIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { AUDIT_DISCLAIMER, listAuditPreps } from "@/server/modules/audit-prep";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { NewAuditForm } from "@/components/audit/audit-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Audit Preparation" };

export default async function AuditCenterPage() {
  const ctx = await requireOrgContext("audit:prepare");
  const ent = await getEntitlements(ctx.organizationId);
  const header = <PageHeader title="Audit Preparation" description="Gather your company, vehicle and driver records in one place and download them as an organized package." />;
  if (!ent.features.has("feature.audit_center")) return (<>{header}<UpgradeNotice feature="feature.audit_center" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  if (ctx.scopedDriverIds.length || ctx.scopedVehicleIds.length) {
    return (<>{header}<EmptyState icon={ClipboardCheckIcon} title="Whole-fleet access needed" description="Audit preparation covers every driver and vehicle. Ask an owner to remove your driver or vehicle limits." /></>);
  }
  const preps = await listAuditPreps(ctx);
  return (
    <>
      {header}
      <p className="mb-6 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground" data-testid="audit-disclaimer">{AUDIT_DISCLAIMER}</p>
      {ent.access.canWrite && (
        <Card className="mb-6">
          <CardHeader><CardTitle>Start a workspace</CardTitle></CardHeader>
          <CardContent><NewAuditForm /></CardContent>
        </Card>
      )}
      {preps.length === 0 ? (
        <EmptyState icon={ClipboardCheckIcon} title="No workspaces yet" description="Create one when you receive an audit notice, or any time you want to check that your records are organized." />
      ) : (
        <div className="grid gap-3" data-testid="audit-list">
          {preps.map((p) => (
            <Link key={p.id} href={`/app/audit-center/${p.id}`} className="flex items-center justify-between rounded-xl border bg-card p-4 hover:border-accent/60">
              <div>
                <p className="font-medium">{p.title}</p>
                <p className="text-xs text-muted-foreground">Created {formatDate(p.createdAt)}{p.auditNoticeReceivedOn ? ` · notice received ${formatDate(p.auditNoticeReceivedOn)}` : ""}</p>
              </div>
              <span className="text-sm font-semibold">{p.readinessPercent}% gathered</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
