import type { Metadata } from "next";
import { InfoIcon } from "lucide-react";
import { CtaBanner, PageHero, Section } from "@/components/marketing/sections";
import { ServicesGrid } from "@/components/marketing/services-grid";
import { listPublicServices } from "@/server/modules/catalog";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Compliance services", description: "One-time professional compliance services for carriers. Clear private service fees; government fees always shown separately.", alternates: { canonical: "/services" } };

export default async function ServicesPage() {
  const services = await listPublicServices();
  return (
    <>
      <PageHero eyebrow="Services marketplace" title="Professional help when you need it" intro="Buy individual services without a subscription. Every price is a private service fee charged by TruckPilot." />
      <Section className="pt-4 sm:pt-8">
        <div className="flex gap-3 rounded-xl border bg-muted p-5 text-sm">
          <InfoIcon className="size-5 shrink-0 text-accent" aria-hidden />
          <p className="text-muted-foreground">
            <strong className="text-foreground">Private fees vs. government fees.</strong> Our prices cover our assistance only. Official government fees, where they apply, are separate and paid at cost.
            Many filings can be completed directly with the agency, sometimes for free; each service page says so where that applies.
            Services involving filings are fulfilled only by appropriately qualified or authorized personnel, and we do not submit anything to a government agency automatically.
          </p>
        </div>
        <ServicesGrid services={services} />
      </Section>
      <CtaBanner title="Not sure what you need?" body="Start with the free assessment and we'll suggest relevant services." />
    </>
  );
}
