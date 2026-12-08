import type { Metadata } from "next";
import { MailIcon, ClockIcon } from "lucide-react";
import { PageHero, Section } from "@/components/marketing/sections";
import { ContactForm } from "@/components/marketing/contact-form";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Contact us", description: "Questions about plans, services or your account? Contact our team.", alternates: { canonical: "/contact" } };

export default async function ContactPage({ searchParams }: PageProps<"/contact">) {
  const topic = (await searchParams).topic;
  return (
    <>
      <PageHero eyebrow="Contact" title="Talk to our team" intro="Questions about plans, services or your account? Send us a message." />
      <Section className="pt-4 sm:pt-8">
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <ContactForm topic={typeof topic === "string" ? topic.slice(0, 60) : undefined} />
          <aside className="space-y-6 text-sm">
            <div className="flex gap-3"><MailIcon className="size-5 text-accent" /><div><p className="font-medium">Email</p><a className="text-muted-foreground hover:text-foreground" href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a></div></div>
            <div className="flex gap-3"><ClockIcon className="size-5 text-accent" /><div><p className="font-medium">Response time</p><p className="text-muted-foreground">We aim to reply within one business day.</p></div></div>
            <p className="rounded-lg bg-muted p-4 text-xs text-muted-foreground">We can&apos;t provide legal advice. For questions about your specific legal obligations, consult FMCSA or a qualified attorney.</p>
          </aside>
        </div>
      </Section>
    </>
  );
}
