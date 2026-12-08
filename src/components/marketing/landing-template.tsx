import { BellIcon, BuildingIcon, CalendarIcon, ChartColumnIcon, ClipboardCheckIcon, FileTextIcon, FolderLockIcon, GraduationCapIcon, SearchIcon, ShieldCheckIcon, TruckIcon, UsersIcon, InfoIcon } from "lucide-react";
import type { IconKey, LandingPage } from "@/content/landing-pages";
import { CheckList, CtaBanner, FeatureGrid, PageHero, Section, SectionHeading } from "./sections";
import { DotLookupForm } from "./dot-lookup-form";
import { FaqList } from "./faq-list";

const ICONS: Record<IconKey, typeof BellIcon> = {
  users: UsersIcon, truck: TruckIcon, file: FileTextIcon, calendar: CalendarIcon, shield: ShieldCheckIcon, graduation: GraduationCapIcon,
  clipboard: ClipboardCheckIcon, bell: BellIcon, search: SearchIcon, folder: FolderLockIcon, chart: ChartColumnIcon, building: BuildingIcon,
};

export function LandingTemplate({ page, faqs }: { page: LandingPage; faqs: { id: string; question: string; answer: string }[] }) {
  return (
    <>
      <PageHero eyebrow={page.eyebrow} title={page.title} intro={page.intro}>
        <DotLookupForm className="max-w-2xl" />
      </PageHero>
      <Section>
        <SectionHeading title={page.problemsTitle} />
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {page.problems.map((p) => (
            <div key={p.title} className="rounded-xl border-l-4 border-accent bg-muted p-6">
              <h3 className="font-semibold text-primary">{p.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section muted>
        <SectionHeading eyebrow="How TruckPilot Pro helps" title="Built for the way you work" />
        <FeatureGrid columns={2} features={page.features.map((f) => ({ ...f, icon: ICONS[f.icon] }))} />
      </Section>
      <Section>
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <SectionHeading align="left" title={page.checklistTitle} intro="Your free assessment shows which of these may apply to your operation and what information still needs confirming." />
          <div className="rounded-xl border bg-card p-6">
            <CheckList items={page.checklist} />
            {page.disclaimer && (
              <p className="mt-6 flex gap-2 border-t pt-4 text-xs text-muted-foreground"><InfoIcon className="size-4 shrink-0" aria-hidden />{page.disclaimer}</p>
            )}
          </div>
        </div>
      </Section>
      {faqs.length > 0 && (
        <Section muted>
          <SectionHeading title="Frequently asked questions" />
          <FaqList faqs={faqs} />
        </Section>
      )}
      <CtaBanner title={page.ctaTitle} />
    </>
  );
}
