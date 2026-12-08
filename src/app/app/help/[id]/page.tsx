import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { getTicket, ref, TICKET_CATEGORIES } from "@/server/modules/support";
import { NotFoundError } from "@/server/modules/scope";
import { formatDate } from "@/lib/format";
import { TICKET_STATUS } from "@/lib/ticket-status";
import { PageHeader } from "@/components/app/page-header";
import { CloseTicketButton, ReplyForm } from "@/components/support/support-forms";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Support request" };

export default async function TicketPage({ params, searchParams }: PageProps<"/app/help/[id]">) {
  const ctx = await requireOrgContext("support:use");
  const { id } = await params;
  const sp = await searchParams;
  const t = await getTicket(ctx, id).catch((e) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (!t) notFound();
  const closed = t.status === "CLOSED";
  return (
    <>
      <Link href="/app/help" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" /> Help & Support</Link>
      <PageHeader
        title={t.subject}
        description={<span className="flex flex-wrap items-center gap-2">{ref(t.number)} · {TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}<Badge variant={TICKET_STATUS[t.status]?.variant ?? "secondary"}>{TICKET_STATUS[t.status]?.label ?? t.status}</Badge></span>}
        actions={!closed && <CloseTicketButton ticketId={t.id} />}
      />
      {sp.created && <p role="status" className="mb-4 rounded-lg border border-success/30 bg-success-soft p-3 text-sm">Request sent. We&apos;ve emailed you a confirmation with reference {ref(t.number)}.</p>}
      <div className="grid max-w-3xl gap-3" data-testid="ticket-thread">
        {t.messages.map((m) => {
          const fromStaff = m.author?.platformRole && m.author.platformRole !== "NONE";
          return (
            <Card key={m.id} className={cn(fromStaff && "border-accent/40 bg-accent-soft/40")}>
              <CardContent className="pt-4 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{fromStaff ? "TruckPilot Pro support" : m.author?.name ?? "You"} · {formatDate(m.createdAt, { dateStyle: "medium", timeStyle: "short" })}</p>
                <p className="whitespace-pre-line">{m.body}</p>
              </CardContent>
            </Card>
          );
        })}
        <Card><CardContent className="pt-4"><ReplyForm ticketId={t.id} />{closed && <p className="mt-2 text-xs text-muted-foreground">Replying reopens this request.</p>}</CardContent></Card>
      </div>
    </>
  );
}
