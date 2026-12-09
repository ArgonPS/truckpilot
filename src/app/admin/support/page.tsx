import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { listTicketsForStaff, ref, TICKET_CATEGORIES } from "@/server/modules/support";
import { formatDate } from "@/lib/format";
import { TICKET_STATUS } from "@/lib/ticket-status";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Support" };

const TABS = [["open", "Needs reply"], ["waiting", "Waiting on customer"], ["closed", "Resolved"], ["all", "All"]] as const;

export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/support">) {
  const staff = await requireStaff("admin:support:manage");
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === sp.status)?.[0] ?? "open";
  const tickets = await listTicketsForStaff(staff, { status: tab });
  return (
    <>
      <PageHeader title="Support" description="Professional plan requests are listed first. Replies are emailed to the customer; internal notes are not." />
      <nav className="mb-3 flex gap-1 border-b" aria-label="Ticket views">
        {TABS.map(([k, label]) => (
          <Link key={k} href={k === "open" ? "/admin/support" : `/admin/support?status=${k}`} aria-current={tab === k ? "page" : undefined} className={cn("border-b-2 px-3 py-2 text-sm font-medium", tab === k ? "border-accent" : "border-transparent text-muted-foreground")}>{label}</Link>
        ))}
      </nav>
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Request</TableHead><TableHead>Customer</TableHead><TableHead>Status</TableHead><TableHead>Assignee</TableHead><TableHead>Updated</TableHead></TableRow></TableHeader>
          <TableBody>
            {tickets.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No requests here.</TableCell></TableRow>}
            {tickets.map((t) => (
              <TableRow key={t.id}>
                <TableCell><Link href={`/admin/support/${t.id}`} className="font-medium hover:underline">{t.subject}</Link><p className="text-xs text-muted-foreground">{ref(t.number)} · {TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}{t.priority === "HIGH" || t.priority === "URGENT" ? ` · ${t.priority === "HIGH" ? "Priority" : "Urgent"}` : ""}</p></TableCell>
                <TableCell>{t.organization.name}</TableCell>
                <TableCell><Badge variant={TICKET_STATUS[t.status]?.variant ?? "secondary"}>{TICKET_STATUS[t.status]?.label ?? t.status}</Badge></TableCell>
                <TableCell>{t.assignee?.name ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{formatDate(t.updatedAt, { dateStyle: "medium", timeStyle: "short" })}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
