import type { Metadata } from "next";
import { DownloadIcon, FileTextIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listTemplates } from "@/server/modules/templates";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TEMPLATE_NOTICE } from "@/lib/templates/schema";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  const ctx = await requireOrgContext("documents:read");
  const ent = await getEntitlements(ctx.organizationId);
  const header = <PageHeader title="Templates" description="Printable forms and logs for keeping your records organized. Fill them in, then upload the completed copy to Documents." />;
  if (!ent.features.has("feature.templates")) return (<>{header}<UpgradeNotice feature="feature.templates" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  const templates = await listTemplates(ctx);
  return (
    <>
      {header}
      <p className="mb-6 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">{TEMPLATE_NOTICE}</p>
      {templates.length === 0 ? <EmptyState icon={FileTextIcon} title="No templates yet" description="Templates appear here as they are published." /> : (
        <div className="grid gap-4 md:grid-cols-2" data-testid="template-list">
          {templates.map((t) => (
            <Card key={t.id} className="flex flex-col">
              <CardHeader>
                <p className="text-xs text-muted-foreground">{DOCUMENT_CATEGORY_LABELS[t.category] ?? t.category}</p>
                <CardTitle>{t.title}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3 text-sm">
                <p className="text-muted-foreground">{t.summary ?? t.description}</p>
                <Button size="sm" variant="outline" className="mt-auto w-fit" asChild>
                  <a href={`/api/templates/${t.key}/download`} data-testid={`template-${t.key}`}><DownloadIcon /> Download PDF</a>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
