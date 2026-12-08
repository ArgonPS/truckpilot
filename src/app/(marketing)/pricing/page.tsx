import type { Metadata } from "next";
import { PageHero, Section, SectionHeading, CtaBanner } from "@/components/marketing/sections";
import { PricingTable } from "@/components/marketing/pricing-table";
import { FaqList } from "@/components/marketing/faq-list";
import { listPublishedFaqs, listVisiblePlans } from "@/server/modules/catalog";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pricing", description: "Simple monthly plans for owner-operators and small fleets. Cancel anytime.", alternates: { canonical: "/pricing" } };

export default async function PricingPage() {
  const [plans, faqs] = await Promise.all([listVisiblePlans(), listPublishedFaqs("billing")]);
  return (
    <>
      <PageHero eyebrow="Pricing" title="Plans that grow with your operation" intro="Every plan includes one vehicle. Add vehicles and drivers as you grow. No long-term contract." />
      <Section className="pt-4 sm:pt-8">
        <PricingTable plans={plans} />
        <div className="mx-auto mt-12 grid max-w-4xl gap-6 rounded-xl border bg-muted p-6 text-sm sm:grid-cols-2">
          <div>
            <h2 className="font-semibold text-primary">Billing terms</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Subscriptions renew automatically each billing period until cancelled.</li>
              <li>You authorize recurring charges at checkout and can cancel anytime from Billing.</li>
              <li>Cancellation takes effect at the end of the current period; no further charges.</li>
              <li>Payments are processed by our payment provider. We never store card numbers.</li>
            </ul>
          </div>
          <div>
            <h2 className="font-semibold text-primary">Fees we don&apos;t charge</h2>
            <p className="mt-2 text-muted-foreground">
              Government registration fees are not included in any plan. Where an agency charges a fee, it is shown separately and paid at cost.
              Many updates, such as the MCS-150, can be filed directly with FMCSA at no cost.
            </p>
          </div>
        </div>
      </Section>
      {faqs.length > 0 && (
        <Section muted>
          <SectionHeading title="Billing questions" />
          <FaqList faqs={faqs} />
        </Section>
      )}
      <CtaBanner />
    </>
  );
}
