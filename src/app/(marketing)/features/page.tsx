import type { Metadata } from "next";
import { BellIcon, CalendarDaysIcon, ClipboardCheckIcon, FolderLockIcon, GraduationCapIcon, LayersIcon, LifeBuoyIcon, SearchIcon, ShieldCheckIcon, TruckIcon, UsersIcon, HandshakeIcon } from "lucide-react";
import { CtaBanner, FeatureGrid, PageHero, Section, SectionHeading, CheckList } from "@/components/marketing/sections";
import { DashboardPreview } from "@/components/marketing/dashboard-preview";

export const metadata: Metadata = { title: "Features", description: "Compliance tasks, drivers, vehicles, documents, reminders, audit preparation, templates and training in one self-service platform.", alternates: { canonical: "/features" } };

export default function FeaturesPage() {
  return (
    <>
      <PageHero eyebrow="Features" title="One platform for your compliance work" intro="Designed to be simple enough for a single owner-operator and organized enough for a 50-truck fleet." />
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading align="left" eyebrow="Compliance Center" title="A task list built around your operation" intro="Tasks come from your own records: license, medical card, inspection and document dates, plus tasks you add. Rule-based tasks are added only after each rule passes review by a qualified professional." />
            <CheckList className="mt-6" items={["Statuses from 'Not started' to 'Completed', plus 'Applicability unknown' when we need your input", "Due dates, recurring schedules and evidence uploads", "Comments, assignees and full activity history", "Readiness indicator based on checklist completion"]} />
            <p className="mt-6 text-xs text-muted-foreground">The readiness indicator reflects checklist completion. It is not a government safety rating or a certification of legal compliance.</p>
          </div>
          <DashboardPreview />
        </div>
      </Section>
      <Section muted>
        <SectionHeading title="Every module you need" />
        <FeatureGrid
          features={[
            { icon: SearchIcon, title: "USDOT lookup", body: "Public carrier data with its source and retrieval date, used to pre-fill your profile. You confirm every value." },
            { icon: UsersIcon, title: "Drivers", body: "Profiles, license and medical dates, assigned vehicles, training and qualification checklists." },
            { icon: TruckIcon, title: "Vehicles", body: "VIN, unit numbers, registrations, inspections, maintenance, repairs and mileage." },
            { icon: FolderLockIcon, title: "Document vault", body: "Private encrypted storage, previews, search, version history and expiring download links." },
            { icon: CalendarDaysIcon, title: "Calendar", body: "Every deadline across drivers, vehicles and the company in one view." },
            { icon: BellIcon, title: "Reminders", body: "Email reminders before and after due dates, on a schedule you can change." },
            { icon: ShieldCheckIcon, title: "Audit preparation", body: "A checklist generated from your drivers, vehicles and documents, plus a downloadable, indexed document package." },
            { icon: GraduationCapIcon, title: "Training Academy", body: "Self-paced courses with quizzes, team assignments, progress tracking and completion records." },
            { icon: LayersIcon, title: "Document templates", body: "Printable forms and logs, such as a driver application and a maintenance log, to adapt for your company." },
            { icon: HandshakeIcon, title: "Partner offers", body: "Insurance, factoring, fuel card, ELD and drug-testing providers, with clear disclosures. We never share your data." },
            { icon: LifeBuoyIcon, title: "Help center and support", body: "Searchable articles, an AI assistant that answers from them, and ticketed email support." },
            { icon: ClipboardCheckIcon, title: "Team roles", body: "Owners, fleet managers and drivers each see what they need, and nothing they shouldn't." },
          ]}
        />
      </Section>
      <CtaBanner />
    </>
  );
}
