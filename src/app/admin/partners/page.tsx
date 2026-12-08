import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listPartnersForAdmin } from "@/server/modules/partners";
import { PARTNER_CATEGORIES } from "@/config/partners";
import { PageHeader } from "@/components/app/page-header";
import { PartnerForm } from "@/components/admin/partner-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCents } from "@/lib/format";

export const metadata: Metadata = { title: "Partners" };

export default async function AdminPartnersPage() {
  const staff = await requireStaff("admin:partners:manage");
  const partners = await listPartnersForAdmin(staff);
  return (
    <>
      <PageHeader title="Partner marketplace" description="Referral partners shown on /partners and in the app. Only published partners appear; partners needing a licensed referral also need a recorded legal review."
        actions={<Button variant="outline" asChild><Link href="/admin/partners/conversions">Conversions</Link></Button>} />
      <Card className="mb-6">
        <Table data-testid="admin-partners">
          <TableHeader><TableRow><TableHead>Partner</TableHead><TableHead>Status</TableHead><TableHead>Clicks (30d)</TableHead><TableHead>Confirmed (30d)</TableHead><TableHead>Commission (30d)</TableHead></TableRow></TableHeader>
          <TableBody>
            {partners.map((p) => (
              <TableRow key={p.id}>
                <TableCell><Link href={`/admin/partners/${p.id}`} className="font-medium text-primary hover:underline">{p.name}</Link><span className="block text-xs text-muted-foreground">{p.category}</span></TableCell>
                <TableCell className="space-x-1"><Badge variant={p.status === "PUBLISHED" ? "success" : "outline"}>{p.status.replace("_", " ").toLowerCase()}</Badge>{p.requiresLicensedReferral && !p.legalReviewedAt && <Badge variant="warning">needs legal review</Badge>}</TableCell>
                <TableCell>{p.clicks30}</TableCell>
                <TableCell>{p.conversions30}</TableCell>
                <TableCell>{formatCents(p.commission30)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Card>
        <CardHeader><CardTitle>Add partner</CardTitle></CardHeader>
        <CardContent><PartnerForm partner={null} categories={PARTNER_CATEGORIES} /></CardContent>
      </Card>
    </>
  );
}
