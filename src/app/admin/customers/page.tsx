import type { Metadata } from "next";
import Link from "next/link";
import { BuildingIcon } from "lucide-react";
import { requireStaff } from "@/server/auth/session";
import { searchCustomers } from "@/server/modules/admin";
import { PageHeader } from "@/components/app/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Customers" };

const STATUS_VARIANT = { ONBOARDING: "secondary", ACTIVE: "success", PAST_DUE: "warning", SUSPENDED: "destructive", CANCELLED: "outline" } as const;

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const staff = await requireStaff("admin:customers:read");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, total, pageCount } = await searchCustomers(staff, q, page);
  return (
    <>
      <PageHeader title="Customers" description={`${total} organization${total === 1 ? "" : "s"}`} />
      <form className="mb-4 flex max-w-lg gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search customers</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Search by name, USDOT or member email" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={BuildingIcon} title="No customers found" description={q ? "Try a different search." : "Customers will appear here after they register."} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Organization</TableHead><TableHead>USDOT</TableHead><TableHead>Status</TableHead><TableHead>Plan</TableHead><TableHead className="text-right">Drivers</TableHead><TableHead className="text-right">Vehicles</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((o) => (
                <TableRow key={o.id}>
                  <TableCell><Link className="font-medium text-accent hover:underline" href={`/admin/customers/${o.id}`}>{o.name}</Link></TableCell>
                  <TableCell className="font-mono text-xs">{o.usdotNumber ?? "—"}</TableCell>
                  <TableCell><Badge variant={STATUS_VARIANT[o.status]}>{o.status.replace("_", " ").toLowerCase()}</Badge></TableCell>
                  <TableCell>{o.subscriptions[0]?.plan.name ?? <span className="text-muted-foreground">None</span>}</TableCell>
                  <TableCell className="text-right">{o._count.drivers}</TableCell>
                  <TableCell className="text-right">{o._count.vehicles}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(o.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {pageCount > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center gap-2 text-sm">
          {page > 1 && <Button variant="outline" size="sm" asChild><Link href={{ query: { q, page: page - 1 } }}>Previous</Link></Button>}
          <span className="text-muted-foreground">Page {page} of {pageCount}</span>
          {page < pageCount && <Button variant="outline" size="sm" asChild><Link href={{ query: { q, page: page + 1 } }}>Next</Link></Button>}
        </nav>
      )}
    </>
  );
}
