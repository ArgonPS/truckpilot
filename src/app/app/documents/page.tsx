import type { Metadata } from "next";
import Link from "next/link";
import { FolderLockIcon, SearchIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listDocuments, type DocumentFilters } from "@/server/modules/documents";
import { fleetOptions } from "@/server/modules/options";
import { getEntitlements } from "@/server/modules/billing";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/file-types";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { Expiry } from "@/components/app/expiry";
import { DocumentUploader } from "@/components/documents/uploader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Documents" };

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  ACTIVE: { label: "Ready", variant: "success" },
  PENDING_SCAN: { label: "Scanning", variant: "warning" },
  QUARANTINED: { label: "Blocked", variant: "destructive" },
  ARCHIVED: { label: "Archived", variant: "secondary" },
};

export default async function DocumentsPage({ searchParams }: PageProps<"/app/documents">) {
  const ctx = await requireOrgContext();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filters: DocumentFilters = {
    q: str("q")?.slice(0, 100), category: str("category"), driverId: str("driverId"), vehicleId: str("vehicleId"),
    expiring: (["30", "60", "expired"] as const).find((v) => v === str("expiring")), status: str("status") === "attention" ? "attention" : undefined,
  };
  const [docs, options, ent] = await Promise.all([listDocuments(ctx, filters), fleetOptions(ctx), getEntitlements(ctx.organizationId)]);
  const canUpload = ctx.permissions.has("documents:write") && ent.access.canWrite && ent.features.has("feature.documents");
  const filtered = Object.values(filters).some(Boolean);
  const vehicleName = (v: { unitNumber: string | null; type: string } | null) => (v ? `${v.type === "TRAILER" ? "Trailer" : "Unit"} ${v.unitNumber ?? ""}`.trim() : null);

  return (
    <>
      <PageHeader title="Documents" description="Your private document vault. Files are encrypted at rest, scanned for malware and only downloadable through short-lived links." actions={<Button variant="outline" asChild><Link href="/app/documents/inbox">Unfiled inbox</Link></Button>} />
      {str("deleted") && <p role="status" className="mb-4 rounded-lg border bg-card p-3 text-sm">Document deleted.</p>}
      {canUpload && (
        <Card className="mb-4">
          <CardHeader><CardTitle>Upload</CardTitle></CardHeader>
          <CardContent><DocumentUploader drivers={options.drivers} vehicles={options.vehicles} /></CardContent>
        </Card>
      )}

      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Filter documents">
        <div className="relative lg:col-span-2">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={filters.q} placeholder="Search title, file name or notes" aria-label="Search documents" className="pl-8" />
        </div>
        <NativeSelect name="category" defaultValue={filters.category ?? ""} aria-label="Category">
          <option value="">All categories</option>
          {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </NativeSelect>
        {options.drivers.length > 0 ? (
          <NativeSelect name="driverId" defaultValue={filters.driverId ?? ""} aria-label="Driver">
            <option value="">All drivers</option>
            {options.drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </NativeSelect>
        ) : <span className="hidden lg:block" />}
        <NativeSelect name="expiring" defaultValue={filters.expiring ?? ""} aria-label="Expiration">
          <option value="">Any expiration</option>
          <option value="30">Expiring in 30 days</option>
          <option value="60">Expiring in 60 days</option>
          <option value="expired">Expired</option>
        </NativeSelect>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="flex-1">Filter</Button>
          {filtered && <Button variant="ghost" asChild><Link href="/app/documents">Reset</Link></Button>}
        </div>
      </form>

      {docs.length === 0 ? (
        <EmptyState icon={FolderLockIcon} title={filtered ? "No documents match these filters" : "No documents yet"} description={filtered ? "Try a different search or reset the filters." : "Upload licenses, medical cards, registrations, insurance and inspection reports to track their expiration dates."} />
      ) : (
        <Card>
          <Table data-testid="documents-table">
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead className="hidden md:table-cell">Category</TableHead>
                <TableHead className="hidden lg:table-cell">Linked to</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead className="hidden lg:table-cell">Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="max-w-[16rem]">
                    <Link href={`/app/documents/${d.id}`} className="font-medium text-primary hover:underline">{d.title}</Link>
                    <p className="truncate text-xs text-muted-foreground">{d.currentVersion?.fileName}{d._count.versions > 1 && ` · ${d._count.versions} versions`}</p>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{DOCUMENT_CATEGORY_LABELS[d.category]}</TableCell>
                  <TableCell className="hidden text-sm lg:table-cell">
                    {[d.driver && `${d.driver.firstName} ${d.driver.lastName}`, vehicleName(d.vehicle)].filter(Boolean).join(" · ") || <span className="text-muted-foreground">Company</span>}
                  </TableCell>
                  <TableCell><Expiry date={d.expiresOn} /></TableCell>
                  <TableCell className="hidden sm:table-cell"><Badge variant={STATUS[d.status]?.variant ?? "secondary"}>{STATUS[d.status]?.label ?? d.status}</Badge></TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{formatDate(d.updatedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
