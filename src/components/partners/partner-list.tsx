import { ExternalLinkIcon, HandshakeIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MARKETPLACE_DISCLOSURE } from "@/config/partners";

type Group = { category: string; partners: { id: string; slug: string; name: string; description: string; eligibility: string | null; offerSummary: string | null; disclosure: string }[] };

export function PartnerList({ groups, from }: { groups: Group[]; from: string }) {
  return (
    <div className="grid gap-8" data-testid="partner-list">
      <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground" data-testid="marketplace-disclosure">{MARKETPLACE_DISCLOSURE}</p>
      {groups.length === 0 ? (
        <EmptyState icon={HandshakeIcon} title="No partner offers yet" description="We list partners here once agreements are in place." />
      ) : groups.map((g) => (
        <section key={g.category} className="grid gap-3">
          <h2 className="text-lg font-semibold">{g.category}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {g.partners.map((p) => (
              <Card key={p.id} className="flex flex-col">
                <CardHeader>
                  <CardTitle>{p.name}</CardTitle>
                  {p.offerSummary && <p className="text-sm font-medium text-accent">{p.offerSummary}</p>}
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3 text-sm">
                  <p className="text-muted-foreground">{p.description}</p>
                  {p.eligibility && <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Who it&apos;s for:</span> {p.eligibility}</p>}
                  <p className="text-xs text-muted-foreground">{p.disclosure}</p>
                  <a href={`/api/affiliate/${p.slug}/go?from=${encodeURIComponent(from)}`} rel="sponsored noopener noreferrer" target="_blank" data-testid={`partner-${p.slug}`}
                    className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
                    Visit {p.name} <ExternalLinkIcon className="size-3.5" aria-hidden />
                  </a>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
