import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { DEFAULT_EMAIL_TEMPLATES } from "@/server/notifications/default-templates";
import { PageHeader } from "@/components/app/page-header";
import { EmailTemplateForm } from "../settings/setting-form";

export const metadata: Metadata = { title: "Email templates" };

export default async function EmailTemplatesPage() {
  await requireStaff("admin:content:manage");
  const rows = new Map((await db.emailTemplate.findMany()).map((t) => [t.key, t]));
  return (
    <>
      <PageHeader title="Email templates" description="Transactional emails. Links in emails always point to this site. Changes are audited." />
      <div className="grid gap-4">
        {Object.entries(DEFAULT_EMAIL_TEMPLATES).map(([key, def]) => {
          const row = rows.get(key);
          return <EmailTemplateForm key={key} templateKey={key} description={def.description} variables={def.variables} subject={row?.subject ?? def.subject} bodyText={row?.bodyText ?? def.bodyText} />;
        })}
      </div>
    </>
  );
}
