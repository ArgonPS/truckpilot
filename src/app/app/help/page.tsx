import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoyIcon } from "lucide-react";
import { requireOrgContext } from "@/server/auth/session";
import { listTickets, ref, TICKET_CATEGORIES } from "@/server/modules/support";
import { formatDate } from "@/lib/format";
import { TICKET_STATUS } from "@/lib/ticket-status";
import { brand } from "@/config/brand";
import { PageHeader } from "@/components/app/page-header";
import { NewTicketForm } from "@/components/support/support-forms";
import { AssistantForm } from "@/components/help/help-forms";
import { getEntitlements } from "@/server/modules/billing";
import { aiEnabled } from "@/server/providers/ai";
import { getSetting } from "@/server/settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Help & Support" };

export default async function HelpPage() {
  const ctx = await requireOrgContext("support:use");
  const [tickets, ent, assistant] = await Promise.all([listTickets(ctx), getEntitlements(ctx.organizationId), getSetting("support.assistant")]);
  const showAssistant = assistant.enabled && aiEnabled() && ent.features.has("feature.ai_support");
  return (
    <>
      <PageHeader title="Help & Support" description="Search the help center, ask the assistant, or contact our team about the software, your account or billing." />
      {showAssistant && (
        <Card className="mb-4">
          <CardHeader><CardTitle>Help assistant</CardTitle><CardDescription>Instant answers from the <Link href="/help-center" className="text-accent underline">help center</Link>.</CardDescription></CardHeader>
          <CardContent><AssistantForm /></CardContent>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Your requests</CardTitle>
          </CardHeader>
          <CardContent>
            {tickets.length === 0 ? <p className="text-sm text-muted-foreground">You haven&apos;t contacted support yet.</p> : (
              <ul className="divide-y" data-testid="tickets-list">
                {tickets.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <Link href={`/app/help/${t.id}`} className="font-medium text-primary hover:underline">{t.subject}</Link>
                      <p className="text-xs text-muted-foreground">{ref(t.number)} · {TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category} · Updated {formatDate(t.updatedAt)}{t.createdBy && ` · ${t.createdBy.name}`}</p>
                    </div>
                    <Badge variant={TICKET_STATUS[t.status]?.variant ?? "secondary"}>{TICKET_STATUS[t.status]?.label ?? t.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <div className="grid content-start gap-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><LifeBuoyIcon className="size-4 text-accent" /> Contact support</CardTitle>
              <CardDescription>We reply by email. We help with the software; we can&apos;t give legal advice or file with agencies for you.</CardDescription>
            </CardHeader>
            <CardContent><NewTicketForm categories={Object.entries(TICKET_CATEGORIES)} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Self-help</CardTitle></CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <Link href="/help-center" className="text-accent underline">Help center</Link>
              <Link href="/faq" className="text-accent underline">Frequently asked questions</Link>
              <Link href="/resources" className="text-accent underline">Guides and resources</Link>
              <a href="https://www.fmcsa.dot.gov/" target="_blank" rel="noopener noreferrer" className="text-accent underline">FMCSA (official site)</a>
              <p className="text-xs text-muted-foreground">{brand.name} is an independent company, not a government agency. Official filings are free or low-cost on government websites.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
