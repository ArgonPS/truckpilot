import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listTemplatesForAdmin } from "@/server/modules/templates";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TemplateForm } from "@/components/admin/template-form";

export const metadata: Metadata = { title: "Templates" };

export default async function AdminTemplatesPage() {
  const staff = await requireStaff("admin:content:manage");
  const templates = await listTemplatesForAdmin(staff);
  return (
    <>
      <PageHeader title="Document templates" description="Fill-in PDFs customers can download. The body is structured JSON, rendered to PDF on download. Every page carries a 'sample to adapt' notice." />
      <Card className="mb-6">
        <Table data-testid="admin-templates">
          <TableHeader><TableRow><TableHead>Template</TableHead><TableHead>Status</TableHead><TableHead>Downloads</TableHead></TableRow></TableHeader>
          <TableBody>
            {templates.map((t) => (
              <TableRow key={t.id}>
                <TableCell><Link href={`/admin/templates/${t.id}`} className="font-medium text-primary hover:underline">{t.title}</Link><span className="block text-xs text-muted-foreground">{t.key}</span></TableCell>
                <TableCell><Badge variant={t.status === "PUBLISHED" ? "success" : "outline"}>{t.status.replace("_", " ").toLowerCase()}</Badge></TableCell>
                <TableCell>{t.downloads}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Card>
        <CardHeader><CardTitle>New template</CardTitle></CardHeader>
        <CardContent><TemplateForm template={null} /></CardContent>
      </Card>
    </>
  );
}
