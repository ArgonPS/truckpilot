import type { Metadata } from "next";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { listPublicArticles, searchArticles } from "@/server/modules/knowledge";
import { PageHero, Section } from "@/components/marketing/sections";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Help center", description: "How to use TruckPilot Pro: documents, drivers, audit preparation, training, billing and your account.", alternates: { canonical: "/help-center" } };

export default async function HelpCenterPage({ searchParams }: PageProps<"/help-center">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 200) : "";
  const [groups, results] = await Promise.all([listPublicArticles(), q ? searchArticles(q, 20) : Promise.resolve(null)]);
  return (
    <>
      <PageHero eyebrow="Help center" title="How can we help?" intro="Step-by-step help for using TruckPilot Pro." >
        <form className="mt-6 flex max-w-xl gap-2" role="search" action="/help-center">
          <label htmlFor="kb-q" className="sr-only">Search help articles</label>
          <Input id="kb-q" name="q" defaultValue={q} placeholder="Search, for example: expiration reminders" />
          <Button type="submit"><SearchIcon /> Search</Button>
        </form>
      </PageHero>
      <Section className="pt-4 sm:pt-8">
        {results ? (
          <div className="grid gap-3" data-testid="kb-results">
            <h2 className="text-lg font-semibold">{results.length ? `Results for "${q}"` : `No articles match "${q}"`}</h2>
            {results.map((a) => (
              <Link key={a.id} href={`/help-center/${a.slug}`} className="rounded-lg border bg-card p-4 hover:border-accent/60">
                <p className="font-medium">{a.title}</p>
                <p className="text-sm text-muted-foreground">{a.summary}</p>
              </Link>
            ))}
          </div>
        ) : (
          <div className="grid gap-8 md:grid-cols-2" data-testid="kb-categories">
            {groups.map((g) => (
              <section key={g.category}>
                <h2 className="mb-2 text-lg font-semibold">{g.category}</h2>
                <ul className="grid gap-2">
                  {g.articles.map((a) => (
                    <li key={a.slug}><Link href={`/help-center/${a.slug}`} className="font-medium text-accent hover:underline">{a.title}</Link><p className="text-sm text-muted-foreground">{a.summary}</p></li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
