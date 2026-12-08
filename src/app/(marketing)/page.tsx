import Link from "next/link";
import {
  ArrowRightIcon, BellIcon, CalendarClockIcon, ClipboardCheckIcon, FileWarningIcon, FolderLockIcon, GraduationCapIcon,
  HelpCircleIcon, LayersIcon, SearchIcon, ShieldCheckIcon, TruckIcon, UsersIcon, ShieldIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CtaBanner, FeatureGrid, Section, SectionHeading } from "@/components/marketing/sections";
import { DotLookupForm } from "@/components/marketing/dot-lookup-form";
import { DashboardPreview } from "@/components/marketing/dashboard-preview";
import { PricingTable } from "@/components/marketing/pricing-table";
import { ServicesGrid } from "@/components/marketing/services-grid";
import { FaqList } from "@/components/marketing/faq-list";
import { listPublicServices, listPublishedFaqs, listVisiblePlans } from "@/server/modules/catalog";
import { brand } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [plans, services, faqs] = await Promise.all([listVisiblePlans(), listPublicServices(), listPublishedFaqs()]);

  return (
    <>
      {/* 1. Hero + 2. USDOT lookup */}
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-accent-soft/70 via-background to-background">
        <div aria-hidden className="pointer-events-none absolute -top-40 right-0 size-[36rem] rounded-full bg-accent/10 blur-3xl" />
        <div className="container-page relative grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
              <ShieldIcon className="size-3.5 text-accent" aria-hidden /> Independent compliance software for U.S. carriers
            </p>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-primary sm:text-6xl">{brand.tagline}</h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground sm:text-xl">{brand.description}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" variant="accent" asChild>
                <Link href="/assessment">Get My Free Compliance Assessment <ArrowRightIcon /></Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/pricing">View Plans</Link>
              </Button>
            </div>
            <div className="mt-10 max-w-xl">
              <p className="mb-2 text-sm font-medium">Start with your USDOT number</p>
              <DotLookupForm />
            </div>
          </div>
          {/* 4. Interactive product preview */}
          <DashboardPreview />
        </div>
      </section>

      {/* 3. Common problems */}
      <Section>
        <SectionHeading eyebrow="The problem" title="Compliance shouldn't be a second full-time job" intro="Most small carriers don't have a compliance department. The work still has to get done." />
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            { icon: CalendarClockIcon, t: "Deadlines on different calendars", b: "Registrations, medical cards, inspections and filings each renew on their own schedule." },
            { icon: FileWarningIcon, t: "Records scattered everywhere", b: "Paper files, inboxes and phone photos make it hard to prove what you have." },
            { icon: HelpCircleIcon, t: "Unclear what applies to you", b: "Requirements depend on how, where and what you haul. That's hard to sort out alone." },
          ].map(({ icon: Icon, t, b }) => (
            <div key={t} className="rounded-xl bg-muted p-6">
              <Icon className="size-6 text-accent" aria-hidden />
              <h3 className="mt-4 font-semibold text-primary">{t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{b}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* 5. Core features */}
      <Section muted id="features">
        <SectionHeading eyebrow="Platform" title="Everything in one place" intro="One organized home for your obligations, records and team." />
        <FeatureGrid
          features={[
            { icon: ClipboardCheckIcon, title: "Compliance Center", body: "A personalized task list built from your operating profile, with due dates, instructions and source references." },
            { icon: SearchIcon, title: "DOT record monitoring", body: "See your public carrier information, when it was retrieved, and get notified about changes." },
            { icon: UsersIcon, title: "Driver management", body: "Driver profiles, license and medical certificate dates, training and qualification checklists." },
            { icon: TruckIcon, title: "Vehicle management", body: "Registrations, inspections, maintenance history and reminders for every unit." },
            { icon: FolderLockIcon, title: "Secure document vault", body: "Private, encrypted storage with expiration tracking and version history." },
            { icon: BellIcon, title: "Automated reminders", body: "Email reminders on a configurable schedule, starting up to 90 days out." },
            { icon: ShieldCheckIcon, title: "Safety Audit Center", body: "A readiness checklist and exportable document package for audit preparation." },
            { icon: GraduationCapIcon, title: "Training Academy", body: "Plain-English courses with quizzes, progress tracking and completion certificates." },
            { icon: LayersIcon, title: "Services marketplace", body: "Optional professional help, priced upfront, with government fees always shown separately." },
          ]}
        />
      </Section>

      {/* 6. How it works */}
      <Section>
        <SectionHeading eyebrow="How it works" title="From USDOT number to organized in four steps" />
        <ol className="mt-12 grid gap-6 md:grid-cols-4">
          {[
            ["Look up your company", "Enter your USDOT number to pull available public carrier information, or enter details manually."],
            ["Answer a few questions", "Tell us how you operate so we can tailor your checklist."],
            ["Get your free assessment", "See obligations that may apply, what's missing and what needs professional review."],
            ["Stay on top of it", "Subscribe to track tasks, documents and deadlines with automatic reminders."],
          ].map(([t, b], i) => (
            <li key={t} className="relative rounded-xl border bg-card p-6">
              <span className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-primary">{t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{b}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* 7. Pricing */}
      <Section muted id="pricing">
        <SectionHeading eyebrow="Pricing" title="Simple monthly plans" intro="Cancel anytime from your billing page. Prices in USD; taxes may apply." />
        <PricingTable plans={plans} />
      </Section>

      {/* 8. Professional services */}
      <Section>
        <SectionHeading eyebrow="Services" title="Need a hand? Add professional help." intro="One-time services, no subscription required. Our fees are private service fees; any government fees are separate and shown upfront." />
        <ServicesGrid services={services} limit={4} />
        <div className="mt-8 text-center">
          <Button variant="outline" asChild><Link href="/services">See all services</Link></Button>
        </div>
      </Section>

      {/* 9. FAQ */}
      <Section muted>
        <SectionHeading title="Frequently asked questions" />
        <FaqList faqs={faqs.slice(0, 6)} />
      </Section>

      {/* 10. Final CTA */}
      <CtaBanner />
    </>
  );
}
