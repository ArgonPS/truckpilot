import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listAuditLog } from "@/server/modules/admin";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditLogPage({ searchParams }: PageProps<"/admin/audit-log">) {
  const staff = await requireStaff("admin:audit:read");
  const sp = await searchParams;
  const action = typeof sp.action === "string" ? sp.action.slice(0, 60) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, total, pageCount } = await listAuditLog(staff, { action, page });
  return (
    <>
      <PageHeader title="Audit log" description={`${total} events · append-only`} />
      <form className="mb-4 flex max-w-md gap-2" role="search">
        <label htmlFor="action" className="sr-only">Filter by action prefix</label>
        <Input id="action" name="action" defaultValue={action} placeholder="Filter by action, e.g. admin." />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {rows.length === 0 ? <EmptyState title="No events" /> : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Action</TableHead><TableHead>Actor</TableHead><TableHead>Organization</TableHead><TableHead>Target</TableHead><TableHead>IP</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.createdAt, { dateStyle: "short", timeStyle: "medium" })}</TableCell>
                  <TableCell className="font-mono text-xs">{r.action}</TableCell>
                  <TableCell>{r.actor?.name ?? "System"}{r.actorRole && <span className="text-xs text-muted-foreground"> ({r.actorRole.toLowerCase()})</span>}</TableCell>
                  <TableCell>{r.organization?.name ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{r.targetType ? `${r.targetType}:${r.targetId?.slice(0, 8)}` : "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{r.ipAddress ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {pageCount > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center gap-2 text-sm">
          {page > 1 && <Button variant="outline" size="sm" asChild><Link href={{ query: { action, page: page - 1 } }}>Previous</Link></Button>}
          <span className="text-muted-foreground">Page {page} of {pageCount}</span>
          {page < pageCount && <Button variant="outline" size="sm" asChild><Link href={{ query: { action, page: page + 1 } }}>Next</Link></Button>}
        </nav>
      )}
    </>
  );
}
