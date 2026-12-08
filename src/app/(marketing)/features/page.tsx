import type { Metadata } from "next";
import { BellIcon, CalendarDaysIcon, ClipboardCheckIcon, FolderLockIcon, GraduationCapIcon, LayersIcon, LifeBuoyIcon, SearchIcon, ShieldCheckIcon, TruckIcon, UsersIcon, HandshakeIcon } from "lucide-react";
import { CtaBanner, FeatureGrid, PageHero, Section, SectionHeading, CheckList } from "@/components/marketing/sections";
import { DashboardPreview } from "@/components/marketing/dashboard-preview";

export const metadata: Metadata = { title: "Features", description: "Compliance tasks, DOT monitoring, drivers, vehicles, documents, reminders, audit preparation and training in one platform.", alternates: { canonical: "/features" } };

export default function FeaturesPage() {
  return (
    <>
      <PageHero eyebrow="Features" title="One platform for your compliance work" intro="Designed to be simple enough for a single owner-operator and organized enough for a 50-truck fleet." />
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading align="left" eyebrow="Compliance Center" title="A task list built around your operation" intro="Tasks come from a rule set reviewed by qualified professionals, matched to how you operate. Each task explains what to do, when, and where the requirement comes from." />
            <CheckList className="mt-6" items={["Statuses from 'Not started' to 'Completed', plus 'Applicability unknown' when we need your input", "Due dates, instructions and regulatory references", "Comments, assignees and full activity history", "Readiness indicator based on checklist completion"]} />
            <p className="mt-6 text-xs text-muted-foreground">The readiness indicator reflects checklist completion. It is not a government safety rating or a certification of legal compliance.</p>
          </div>
          <DashboardPreview />
        </div>
      </Section>
      <Section muted>
        <SectionHeading title="Every module you need" />
        <FeatureGrid
          features={[
            { icon: SearchIcon, title: "DOT monitoring", body: "Public carrier data with source and retrieval date. Changes are flagged, never silently overwritten." },
            { icon: UsersIcon, title: "Drivers", body: "Profiles, license and medical dates, assigned vehicles, training and qualification checklists." },
            { icon: TruckIcon, title: "Vehicles", body: "VIN, unit numbers, registrations, inspections, maintenance, repairs and mileage." },
            { icon: FolderLockIcon, title: "Document vault", body: "Private encrypted storage, previews, search, version history and expiring download links." },
            { icon: CalendarDaysIcon, title: "Calendar", body: "Every deadline across drivers, vehicles and the company in one view." },
            { icon: BellIcon, title: "Reminders", body: "Email and in-app reminders at 90, 60, 30, 14, 7 and 1 days, on the day, and after." },
            { icon: ShieldCheckIcon, title: "Safety Audit Center", body: "Readiness checklist, gap identification and an exportable, indexed document package." },
            { icon: GraduationCapIcon, title: "Training Academy", body: "Courses, quizzes, progress tracking and completion certificates." },
            { icon: LayersIcon, title: "Services marketplace", body: "Optional professional services with clear pricing and separate government fees." },
            { icon: HandshakeIcon, title: "Partner offers", body: "Vetted trucking products with clear disclosures. We never share your data without permission." },
            { icon: LifeBuoyIcon, title: "Support", body: "Ticketed support with history, and escalation to specialists for compliance questions." },
            { icon: ClipboardCheckIcon, title: "Team roles", body: "Owners, fleet managers and drivers each see what they need, and nothing they shouldn't." },
          ]}
        />
      </Section>
      <CtaBanner />
    </>
  );
}
