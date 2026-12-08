import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { listTemplatesForAdmin } from "@/server/modules/templates";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TemplateForm } from "@/components/admin/template-form";

export const metadata: Metadata = { title: "Edit template" };

export default async function AdminTemplatePage({ params }: PageProps<"/admin/templates/[id]">) {
  const { id } = await params;
  const staff = await requireStaff("admin:content:manage");
  const t = (await listTemplatesForAdmin(staff)).find((x) => x.id === id);
  if (!t) notFound();
  return (
    <>
      <PageHeader title={t.title} description={`${t.downloads} downloads`} actions={<Button variant="outline" asChild><a href={`/api/admin/templates/${t.id}/preview`} target="_blank" rel="noreferrer">Preview PDF</a></Button>} />
      <Card><CardContent className="pt-6"><TemplateForm template={{ ...t, body: JSON.stringify(t.body, null, 2) }} /></CardContent></Card>
    </>
  );
}
