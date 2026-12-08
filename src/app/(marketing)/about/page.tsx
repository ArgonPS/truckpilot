import type { Metadata } from "next";
import { CtaBanner, PageHero, Section, SectionHeading, CheckList } from "@/components/marketing/sections";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "About us", description: `${brand.name} builds compliance software for owner-operators and small trucking companies.`, alternates: { canonical: "/about" } };

export default function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About" title="Software that respects your time on the road" intro={`${brand.name} helps independent drivers and small carriers keep their compliance records organized, so they can spend less time on paperwork and more time running their business.`} />
      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <SectionHeading align="left" title="What we believe" />
          <CheckList items={[
            "Clear information beats fear. We never use false urgency or alarming warnings to sell.",
            "You deserve to know where information comes from: public records, your own answers, or professional review.",
            "Free official options should be disclosed. If an agency lets you do something yourself at no cost, we say so.",
            "Your data is yours. We don't share it with partners without your permission.",
            "Software can organize and remind. It can't guarantee audit outcomes, and we won't pretend it can.",
          ]} />
        </div>
      </Section>
      <Section muted>
        <div className="mx-auto max-w-3xl rounded-xl border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <h2 className="text-base font-semibold text-primary">Independent and private</h2>
          <p className="mt-2">{brand.independenceNotice}</p>
        </div>
      </Section>
      <CtaBanner />
    </>
  );
}
