import type { Metadata } from "next";
import { listVisiblePartners } from "@/server/modules/partners";
import { PartnerList } from "@/components/partners/partner-list";
import { PageHero, Section } from "@/components/marketing/sections";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Partner offers", description: "Insurance, factoring, fuel card, ELD and drug testing providers for trucking companies.", alternates: { canonical: "/partners" } };

export default async function PartnersPage() {
  const groups = await listVisiblePartners();
  return (
    <>
      <PageHero eyebrow="Partners" title="Partner offers" intro="Services trucking companies often need. Compare options and apply directly with each provider." />
      <Section className="pt-4 sm:pt-8"><PartnerList groups={groups} from="/partners" /></Section>
    </>
  );
}
