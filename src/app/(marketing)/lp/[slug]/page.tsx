import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { AD_LANDING_PAGES } from "@/content/ad-landing-pages";
import { advertisedFeatures } from "@/config/features";
import { listVisiblePlans } from "@/server/modules/catalog";
import { CheckList, CtaBanner, FeatureGrid, Section, SectionHeading, Eyebrow } from "@/components/marketing/sections";
import { MARKETING_ICONS } from "@/components/marketing/icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/lib/format";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Paid-search landing pages. Not indexed (the organic pages cover these topics); attribution is captured by the proxy. */
export async function generateMetadata({ params }: PageProps<"/lp/[slug]">): Promise<Metadata> {
  const page = AD_LANDING_PAGES[(await params).slug];
  if (!page) return {};
  return { title: page.metaTitle, description: page.metaDescription, robots: { index: false, follow: true }, alternates: { canonical: `/lp/${page.slug}` } };
}

export default async function AdLandingPage({ params }: PageProps<"/lp/[slug]">) {
  const { slug } = await params;
  const page = AD_LANDING_PAGES[slug];
  if (!page) notFound();
  const all = await listVisiblePlans();
  // Only plans customers can actually buy today, in the order the page prefers.
  const plans = page.plans.map((k) => all.find((p) => p.key === k && p.isPurchasable)).filter((p): p is NonNullable<typeof p> => Boolean(p)).sort((a, b) => a.sortOrder - b.sortOrder);
  const assessmentHref = `/assessment?from=${page.slug}`;

  return (
    <div data-testid={`lp-${page.slug}`}>
      <section className="border-b bg-gradient-to-b from-accent-soft/60 to-background">
        <div className="container-page grid gap-10 py-14 sm:py-20 lg:grid-cols-5 lg:items-center">
          <div className="lg:col-span-3">
            <Eyebrow>{page.eyebrow}</Eyebrow>
            <h1 className="mt-3 text-4xl font-bold tracking-tight text-primary sm:text-5xl">{page.headline}</h1>
            <p className="mt-5 text-lg text-muted-foreground">{page.subhead}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" variant="accent" asChild><Link href={assessmentHref} data-testid="lp-cta">Start the free assessment <ArrowRightIcon /></Link></Button>
              <Button size="lg" variant="outline" asChild><Link href="#pricing">See pricing</Link></Button>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">Free, about five minutes, no credit card.</p>
          </div>
          <div className="rounded-2xl border bg-card p-6 shadow-sm lg:col-span-2">
            <CheckList items={page.bullets} />
          </div>
        </div>
      </section>

      <Section>
        <SectionHeading title="What TruckPilot Pro does" intro="Every feature below is available in the product today." />
        <FeatureGrid columns={page.features.length > 4 ? 3 : 2} features={page.features.map((f) => ({ ...f, icon: MARKETING_ICONS[f.icon] }))} />
        {page.note && <p className="mx-auto mt-8 flex max-w-3xl gap-2 rounded-xl border bg-muted p-4 text-sm text-muted-foreground" data-testid="lp-note"><InfoIcon className="mt-0.5 size-4 shrink-0" />{page.note}</p>}
      </Section>

      <Section muted>
        <SectionHeading title={page.howTitle} />
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {page.steps.map((s, i) => (
            <li key={s.title} className="rounded-xl border bg-card p-6">
              <span className="flex size-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-primary">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
        {page.official && (
          <p className="mt-6 text-center text-sm">
            Official source: <a href={page.official.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent underline">{page.official.label}<ExternalLinkIcon className="size-3.5" /></a>
          </p>
        )}
      </Section>

      <Section id="pricing">
        <SectionHeading title="Simple monthly pricing" intro="No long-term contract. Cancel anytime from Billing. Government fees are never included or marked up." />
        {plans.length === 0 ? (
          <p className="mt-8 text-center text-muted-foreground">See our <Link href="/pricing" className="underline">pricing page</Link> for current plans.</p>
        ) : (
          <div className={cn("mx-auto mt-10 grid max-w-4xl gap-6", plans.length > 1 && "md:grid-cols-2")} data-testid="lp-pricing">
            {plans.map((p) => {
              const included = advertisedFeatures(p.entitlements.filter((e) => e.enabled).map((e) => e.key)).map((f) => f.label);
              return (
                <div key={p.key} className={cn("flex flex-col rounded-2xl border bg-card p-6", p.highlight && "border-accent ring-1 ring-accent")}>
                  <div className="flex items-center justify-between gap-2"><h3 className="text-lg font-semibold text-primary">{p.name}</h3>{p.highlight && <Badge variant="accent">Most popular</Badge>}</div>
                  {p.tagline && <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>}
                  <p className="mt-4"><span className="text-4xl font-bold text-primary">{formatCents(p.monthlyPriceCents)}</span><span className="text-sm text-muted-foreground">/month</span></p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Includes {p.includedVehicles} vehicle{p.includedVehicles === 1 ? "" : "s"} and {p.includedDrivers} driver{p.includedDrivers === 1 ? "" : "s"}.
                    {p.extraVehicleCents > 0 && ` Additional vehicles ${formatCents(p.extraVehicleCents)}/mo each.`}
                    {p.extraDriverCents > 0 && ` Additional drivers ${formatCents(p.extraDriverCents)}/mo each.`}
                  </p>
                  <CheckList items={included} className="mt-5 flex-1" />
                  <Button className="mt-6 w-full" variant={p.highlight ? "accent" : "outline"} asChild><Link href={assessmentHref}>Start with the free assessment</Link></Button>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-6 text-center text-sm"><Link href="/pricing" className="text-accent underline">Compare all plans and billing terms</Link></p>
      </Section>

      <Section muted>
        <SectionHeading title="Questions" />
        <dl className="mx-auto mt-8 grid max-w-3xl gap-4">
          {page.faqs.map((f) => (
            <div key={f.q} className="rounded-xl border bg-card p-5">
              <dt className="font-semibold text-primary">{f.q}</dt>
              <dd className="mt-2 text-sm text-muted-foreground">{f.a}</dd>
            </div>
          ))}
        </dl>
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs text-muted-foreground">{brand.name} is an independent company and is not affiliated with, endorsed by or acting on behalf of FMCSA, USDOT or any government agency.</p>
      </Section>

      <CtaBanner title="See which topics apply to your operation." />
    </div>
  );
}
