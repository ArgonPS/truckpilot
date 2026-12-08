import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeDollarSignIcon, ClockIcon, LandmarkIcon, RotateCcwIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckList, Section } from "@/components/marketing/sections";
import { getPublicService } from "@/server/modules/catalog";
import { formatCents } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/services/[slug]">): Promise<Metadata> {
  const s = await getPublicService((await params).slug);
  return s ? { title: s.name, description: s.summary, alternates: { canonical: `/services/${s.slug}` } } : { title: "Service not found" };
}

export default async function ServicePage({ params }: PageProps<"/services/[slug]">) {
  const s = await getPublicService((await params).slug);
  if (!s) notFound();
  const available = s.availability === "AVAILABLE";
  return (
    <Section>
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground"><Link href="/services" className="hover:text-foreground">Services</Link> / {s.name}</nav>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-primary sm:text-4xl">{s.name}</h1>
            {!available && <Badge variant="secondary">Coming soon</Badge>}
          </div>
          <p className="mt-4 text-lg text-muted-foreground">{s.summary}</p>
          <p className="mt-6 leading-relaxed">{s.description}</p>
          {s.deliverables.length > 0 && (<><h2 className="mt-10 text-lg font-semibold text-primary">What you get</h2><CheckList className="mt-3" items={s.deliverables} /></>)}
          {s.requiredDocuments.length > 0 && (<><h2 className="mt-8 text-lg font-semibold text-primary">What we&apos;ll need from you</h2><CheckList className="mt-3" items={s.requiredDocuments} /></>)}
          {s.eligibility && (<><h2 className="mt-8 text-lg font-semibold text-primary">Eligibility</h2><p className="mt-2 text-muted-foreground">{s.eligibility}</p></>)}
        </div>
        <aside className="h-fit rounded-2xl border bg-card p-6 shadow-sm lg:sticky lg:top-24">
          <p className="text-sm text-muted-foreground">Private service fee</p>
          <p className="text-4xl font-bold text-primary">{formatCents(s.priceCents)}</p>
          <dl className="mt-6 space-y-4 text-sm">
            <div className="flex gap-3"><LandmarkIcon className="size-4 shrink-0 text-accent" /><div><dt className="font-medium">Government fees</dt><dd className="text-muted-foreground">{s.governmentFeeNote ?? "No government fee is associated with this service."}</dd></div></div>
            {s.freeOfficialAlternative && <div className="flex gap-3"><BadgeDollarSignIcon className="size-4 shrink-0 text-accent" /><div><dt className="font-medium">Free official option</dt><dd className="text-muted-foreground">{s.freeOfficialAlternative}</dd></div></div>}
            {s.processingEstimate && <div className="flex gap-3"><ClockIcon className="size-4 shrink-0 text-accent" /><div><dt className="font-medium">Processing</dt><dd className="text-muted-foreground">{s.processingEstimate}</dd></div></div>}
            <div className="flex gap-3"><RotateCcwIcon className="size-4 shrink-0 text-accent" /><div><dt className="font-medium">Refunds</dt><dd className="text-muted-foreground">{s.refundTerms}</dd></div></div>
          </dl>
          <div className="mt-6">
            {available ? (
              <Button className="w-full" variant="accent" asChild><Link href={`/app/services/${s.slug}`}>Get started</Link></Button>
            ) : (
              <Button className="w-full" variant="outline" asChild><Link href={`/contact?topic=service-${s.slug}`}>Notify me when available</Link></Button>
            )}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">TruckPilot is an independent private company, not a government agency.</p>
        </aside>
      </div>
    </Section>
  );
}
