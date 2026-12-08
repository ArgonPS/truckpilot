import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listRulesForAdmin } from "@/server/modules/admin";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Compliance rules" };

const REVIEW_VARIANT = { DRAFT: "secondary", PENDING_PROFESSIONAL_REVIEW: "warning", APPROVED: "success", RETIRED: "outline" } as const;

export default async function RulesPage() {
  const staff = await requireStaff("admin:rules:read");
  const rules = await listRulesForAdmin(staff);
  return (
    <>
      <PageHeader title="Compliance rules" description="Versioned rule catalogue. Rules generate customer tasks only when a professionally approved version is current and the rule is active. Open a rule to version it, record a professional review, preview its effect or activate it." />
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Rule</TableHead><TableHead>Category</TableHead><TableHead>Citation</TableHead><TableHead>Version</TableHead><TableHead>Review</TableHead><TableHead>Active</TableHead><TableHead>Last reviewed</TableHead></TableRow></TableHeader>
          <TableBody>
            {rules.map((r) => (
              <TableRow key={r.id}>
                <TableCell><Link href={`/admin/rules/${r.id}`} className="font-medium hover:underline">{r.currentVersion?.title ?? r.key}</Link><p className="font-mono text-xs text-muted-foreground">{r.key}</p></TableCell>
                <TableCell>{r.category.name}</TableCell>
                <TableCell className="text-xs">{r.currentVersion?.sourceUrl ? <a className="text-accent hover:underline" href={r.currentVersion.sourceUrl} target="_blank" rel="noreferrer">{r.currentVersion.sourceCitation}</a> : r.currentVersion?.sourceCitation}</TableCell>
                <TableCell>v{r.currentVersion?.version} <span className="text-xs text-muted-foreground">({r._count.versions})</span></TableCell>
                <TableCell>{r.currentVersion && <Badge variant={REVIEW_VARIANT[r.currentVersion.reviewStatus]}>{r.currentVersion.reviewStatus.replace(/_/g, " ").toLowerCase()}</Badge>}</TableCell>
                <TableCell>{r.isActive ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}</TableCell>
                <TableCell className="text-muted-foreground">{formatDate(r.currentVersion?.lastReviewedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
