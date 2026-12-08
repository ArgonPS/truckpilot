import type { Metadata } from "next";
import { PageHero, Section } from "@/components/marketing/sections";
import { AssessmentWizard } from "@/components/assessment/assessment-wizard";
import { getCurrentOnboarding } from "@/server/modules/onboarding-session";
import { getSetting } from "@/server/settings";
import { db } from "@/server/db/client";
import { PROVIDER_LABELS } from "@/server/providers/fmcsa";
import { unavailableFields, type CarrierRecord } from "@/server/providers/fmcsa/types";
import { STEPS, type PartialAnswers, type StepKey } from "@/lib/questionnaire";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Free compliance assessment",
  description: "Get a free, preliminary trucking compliance assessment based on public FMCSA data and your answers.",
  alternates: { canonical: "/assessment" },
};

export default async function AssessmentPage({ searchParams }: PageProps<"/assessment">) {
  const sp = await searchParams;
  const prefillUsdot = typeof sp.usdot === "string" && /^\d{1,8}$/.test(sp.usdot) ? sp.usdot : null;
  const manual = sp.manual === "1";
  const [onboarding, settings, services] = await Promise.all([
    getCurrentOnboarding(),
    getSetting("questionnaire.settings"),
    db.service.findMany({ where: { availability: { not: "DISABLED" } }, select: { slug: true, name: true, availability: true, priceCents: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  // A finished assessment starts a new one; an in-progress one resumes where it left off.
  const resumable = onboarding && !onboarding.completedAt && (!prefillUsdot || onboarding.usdotNumber === prefillUsdot) ? onboarding : null;
  let initialCarrier = null;
  if (resumable?.carrierSnapshotId) {
    const snap = await db.carrierDataSnapshot.findUnique({ where: { id: resumable.carrierSnapshotId } });
    if (snap && !(snap.isTestData && process.env.NODE_ENV === "production")) {
      const record = snap.normalized as unknown as CarrierRecord;
      initialCarrier = { status: "found" as const, record, isTestData: snap.isTestData, retrievedAt: snap.retrievedAt.toISOString(), sourceLabel: PROVIDER_LABELS[snap.provider] ?? snap.provider, unavailableFields: unavailableFields(record) };
    }
  }
  const step = (STEPS.find((s) => s.key === resumable?.step)?.key ?? "company") as StepKey;
  return (
    <>
      <PageHero eyebrow="Free · about 3 minutes · no credit card" title="Your free compliance assessment" intro="We combine available public data with a few questions about your operation to build a preliminary, personalized checklist. Nothing here is a finding of a violation." />
      <Section className="pt-10 pb-16">
        {/* No key tied to the onboarding row: the first action creates it and refreshes this page,
            and remounting then would throw away the visitor's in-progress state. */}
        <AssessmentWizard
          initialAnswers={(resumable?.answers as PartialAnswers | undefined) ?? {}}
          initialStep={step}
          initialCarrier={initialCarrier}
          initialCarrierConfirmed={Boolean(resumable?.carrierConfirmedAt)}
          prefillUsdot={prefillUsdot}
          manual={manual}
          services={services}
          settings={{ ...settings, showServicesStep: settings.showServicesStep && services.length > 0 }}
          hasRecoveryEmail={Boolean(resumable?.recoveryConsentAt)}
        />
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs text-muted-foreground">
          The assessment is preliminary and educational. It is not legal advice and does not determine your legal obligations. Items marked &quot;needs professional review&quot; should be confirmed with a qualified professional.
        </p>
      </Section>
    </>
  );
}
