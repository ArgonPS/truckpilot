import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { requireStaff } from "@/server/auth/session";
import { getTicketForStaff, ref, TICKET_CATEGORIES } from "@/server/modules/support";
import { NotFoundError } from "@/server/modules/scope";
import { formatDate } from "@/lib/format";
import { TICKET_STATUS } from "@/lib/ticket-status";
import { PageHeader } from "@/components/app/page-header";
import { ReplyForm, StaffStatusForm } from "@/components/support/support-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Support request" };

export default async function AdminTicketPage({ params }: PageProps<"/admin/support/[id]">) {
  const staff = await requireStaff("admin:support:manage");
  const { id } = await params;
  const t = await getTicketForStaff(staff, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!t) notFound();
  return (
    <>
      <Link href="/admin/support" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Support</Link>
      <PageHeader title={t.subject} description={<span className="flex flex-wrap items-center gap-2">{ref(t.number)} · {TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}<Badge variant={TICKET_STATUS[t.status]?.variant ?? "secondary"}>{TICKET_STATUS[t.status]?.label ?? t.status}</Badge></span>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-3 lg:col-span-2">
          {t.messages.map((m) => {
            const fromStaff = m.author?.platformRole && m.author.platformRole !== "NONE";
            return (
              <Card key={m.id} className={cn(m.isInternalNote && "border-warning/40 bg-warning-soft/50", fromStaff && !m.isInternalNote && "border-accent/40")}>
                <CardContent className="pt-4 text-sm">
                  <p className="mb-1 text-xs text-muted-foreground">{m.author?.name ?? "Unknown"}{m.isInternalNote && " · internal note"} · {formatDate(m.createdAt, { dateStyle: "medium", timeStyle: "short" })}</p>
                  <p className="whitespace-pre-line">{m.body}</p>
                </CardContent>
              </Card>
            );
          })}
          <Card><CardContent className="pt-4"><ReplyForm ticketId={t.id} staff /></CardContent></Card>
        </div>
        <Card className="content-start">
          <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <p><span className="font-medium">{t.organization.name}</span>{t.organization.usdotNumber && <span className="text-muted-foreground"> · USDOT {t.organization.usdotNumber}</span>}</p>
            {t.createdBy && <p>{t.createdBy.name}<br /><span className="text-muted-foreground">{t.createdBy.email}</span></p>}
            <p className="text-muted-foreground">Assignee: {t.assignee?.name ?? "Unassigned (first reply assigns you)"}</p>
            <StaffStatusForm ticketId={t.id} current={t.status} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
