import type { Metadata } from "next";
import { CtaBanner, PageHero, Section, SectionHeading } from "@/components/marketing/sections";
import { FaqList } from "@/components/marketing/faq-list";
import { listPublishedFaqs } from "@/server/modules/catalog";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "FAQ", description: "Answers to common questions about TruckPilot Pro, the free assessment, billing and security.", alternates: { canonical: "/faq" } };

const TOPIC_LABELS: Record<string, string> = { general: "General", assessment: "Free assessment", billing: "Billing", security: "Security & privacy" };

export default async function FaqPage() {
  const faqs = await listPublishedFaqs();
  const topics = [...new Set(faqs.map((f) => f.topic))];
  return (
    <>
      <PageHero eyebrow="FAQ" title="Frequently asked questions" />
      {faqs.length === 0 ? (
        <Section><EmptyState title="No questions yet" description="Check back soon or contact us." /></Section>
      ) : (
        topics.map((t, i) => (
          <Section key={t} muted={i % 2 === 1} className="py-12 sm:py-14">
            <SectionHeading title={TOPIC_LABELS[t] ?? t} />
            <FaqList faqs={faqs.filter((f) => f.topic === t)} />
          </Section>
        ))
      )}
      <CtaBanner />
    </>
  );
}
