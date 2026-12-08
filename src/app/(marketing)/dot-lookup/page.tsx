import type { Metadata } from "next";
import { PageHero, Section } from "@/components/marketing/sections";
import { DotLookupForm } from "@/components/marketing/dot-lookup-form";

export const metadata: Metadata = { title: "USDOT number lookup", description: "Look up the public FMCSA information for a USDOT number and start a free compliance assessment.", alternates: { canonical: "/dot-lookup" } };

export default function DotLookupPage() {
  return (
    <>
      <PageHero eyebrow="Free tool" title="USDOT number lookup" intro="See the public carrier information available for your USDOT number, then continue to a free preliminary compliance assessment.">
        <DotLookupForm className="max-w-2xl" />
      </PageHero>
      <Section className="py-12">
        <div className="mx-auto max-w-3xl space-y-3 text-sm text-muted-foreground">
          <h2 className="text-base font-semibold text-primary">About this data</h2>
          <p>Information comes from authorized public FMCSA data sources and is shown with the date it was retrieved. Public records can lag behind recent changes.</p>
          <p>If a field is blank, the information was not available in the public record. A missing field is not a violation and does not mean anything is wrong.</p>
          <p>You can view your official record directly on FMCSA&apos;s SAFER website at no cost. TruckPilot Pro is an independent private company and is not affiliated with FMCSA.</p>
        </div>
      </Section>
    </>
  );
}
