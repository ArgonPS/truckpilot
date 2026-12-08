import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardListIcon, SearchIcon, FileCheck2Icon } from "lucide-react";
import { PageHero, Section } from "@/components/marketing/sections";
import { DotLookupForm } from "@/components/marketing/dot-lookup-form";

export const metadata: Metadata = { title: "Free compliance assessment", description: "Get a free, preliminary trucking compliance assessment based on public FMCSA data and your answers.", alternates: { canonical: "/assessment" } };

export default function AssessmentPage() {
  return (
    <>
      <PageHero eyebrow="Free · no credit card" title="Get your free compliance assessment" intro="Start with your USDOT number. We'll combine available public data with a few questions about your operation to build a preliminary, personalized checklist.">
        <DotLookupForm className="max-w-2xl" />
        <p className="mt-3 text-sm text-muted-foreground">
          Don&apos;t have a USDOT number yet? <Link href="/register?flow=manual" className="font-medium text-accent underline underline-offset-4">Start without one</Link>.
        </p>
      </PageHero>
      <Section className="py-12">
        <ol className="grid gap-6 md:grid-cols-3">
          {[
            [SearchIcon, "1. Company lookup", "We retrieve available public information for your USDOT number and show when it was retrieved."],
            [ClipboardListIcon, "2. A few questions", "Interstate or intrastate, fleet size, cargo, CDL drivers and current records. Questions adapt to your answers."],
            [FileCheck2Icon, "3. Your assessment", "Obligations that may apply, items to confirm, recommended documents and tasks, each labelled by where the information came from."],
          ].map(([Icon, t, b]) => {
            const I = Icon as typeof SearchIcon;
            return (
              <li key={t as string} className="rounded-xl border bg-card p-6">
                <I className="size-6 text-accent" aria-hidden />
                <h2 className="mt-3 font-semibold text-primary">{t as string}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{b as string}</p>
              </li>
            );
          })}
        </ol>
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs text-muted-foreground">
          The assessment is preliminary and educational. It is not legal advice and does not determine your legal obligations. Items marked &quot;needs professional review&quot; should be confirmed with a qualified professional.
        </p>
      </Section>
    </>
  );
}
