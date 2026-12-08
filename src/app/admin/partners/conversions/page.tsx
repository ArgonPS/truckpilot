import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { listConversions, listPartnersForAdmin } from "@/server/modules/partners";
import { PageHeader } from "@/components/app/page-header";
import { ManualConversionForm } from "@/components/admin/partner-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatCents } from "@/lib/format";

export const metadata: Metadata = { title: "Partner conversions" };

export default async function ConversionsPage() {
  const staff = await requireStaff("admin:partners:manage");
  const [rows, partners] = await Promise.all([listConversions(staff), listPartnersForAdmin(staff)]);
  return (
    <>
      <PageHeader title="Partner conversions" description="Reported by partner postbacks or entered from partner statements." />
      <Card className="mb-6">
        <CardHeader><CardTitle>Add or update from a statement</CardTitle></CardHeader>
        <CardContent><ManualConversionForm partners={partners.map((p) => ({ id: p.id, name: p.name }))} /></CardContent>
      </Card>
      <Card>
        <Table data-testid="admin-conversions">
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Partner</TableHead><TableHead>Reference</TableHead><TableHead>Company</TableHead><TableHead>Status</TableHead><TableHead>Commission</TableHead><TableHead>Payout</TableHead><TableHead>Source</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{formatDate(c.createdAt)}</TableCell>
                <TableCell>{c.partner.name}</TableCell>
                <TableCell className="font-mono text-xs">{c.externalReference}</TableCell>
                <TableCell>{c.organization?.name ?? "Not attributed"}</TableCell>
                <TableCell><Badge variant={c.status === "CONFIRMED" ? "success" : c.status === "REJECTED" ? "destructive" : "outline"}>{c.status.toLowerCase()}</Badge></TableCell>
                <TableCell>{c.commissionCents == null ? "" : formatCents(c.commissionCents)}</TableCell>
                <TableCell>{c.payoutStatus.toLowerCase()}</TableCell>
                <TableCell>{c.source}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
