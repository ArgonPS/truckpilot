import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertCircleIcon, ClipboardCheckIcon, FileTextIcon, HelpCircleIcon, ScaleIcon, SparklesIcon } from "lucide-react";
import { Section } from "@/components/marketing/sections";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAssessmentForViewer } from "@/server/modules/onboarding";
import { readOnboardingSessionKey } from "@/server/modules/onboarding-session";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { restartAssessmentAction } from "@/server/actions/onboarding";
import { attachAssessmentAction } from "@/server/actions/assessment";
import type { AssessmentTopicResult, Provenance } from "@/server/modules/assessment";
import { formatCents, formatDate } from "@/lib/format";
import { AnalyticsEvent } from "@/components/analytics/analytics-event";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your preliminary assessment", robots: { index: false, follow: false } };

const PROVENANCE: Record<Provenance, { label: string; variant: "accent" | "secondary" | "outline" }> = {
  PUBLIC_RECORD: { label: "Public record", variant: "accent" },
  CUSTOMER_PROVIDED: { label: "You told us", variant: "secondary" },
  NOT_AVAILABLE: { label: "Not available", variant: "outline" },
};

export default async function AssessmentResultsPage({ params, searchParams }: PageProps<"/assessment/results/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const [sessionKey, user] = await Promise.all([readOnboardingSessionKey(), getCurrentUser()]);
  const memberships = user ? await db.organizationMember.findMany({ where: { userId: user.id, status: "ACTIVE" }, select: { organizationId: true } }) : [];
  const a = await getAssessmentForViewer(id, { sessionKey, token: typeof sp.t === "string" ? sp.t : null, organizationIds: memberships.map((m) => m.organizationId) });
  if (!a) notFound();
  const r = a.result;
  const plan = r.suggestedPlan ? await db.subscriptionPlan.findUnique({ where: { key: r.suggestedPlan.key } }) : null;
  const companyName = r.company.find((c) => c.label === "Company name")?.value ?? "your company";
  const linkedToMyOrg = Boolean(a.organizationId && memberships.some((m) => m.organizationId === a.organizationId));

  return (
    <>
      <AnalyticsEvent event="assessment_results_view" params={{ suggested_plan: r.suggestedPlan?.key ?? null }} />
      <section className="border-b bg-gradient-to-b from-accent-soft/60 to-background">
        <div className="container-page py-12 sm:py-16">
          <Badge variant="warning">Preliminary · informational</Badge>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-primary sm:text-4xl">Your compliance assessment for {companyName}</h1>
          <p className="mt-4 max-w-3xl text-muted-foreground">
            Based on {r.publicRecord.found ? "available public data and " : ""}your answers. Generated {formatDate(r.generatedAt, { dateStyle: "medium", timeStyle: "short" })}.
            This is a starting checklist, not a determination of your legal obligations, and it does not identify violations.
          </p>
        </div>
      </section>

      <Section className="py-10">
        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          <div className="grid gap-8">
            {r.startHere.length > 0 && (
              <ResultBlock icon={<SparklesIcon />} title="Good places to start" intro="Based on what you told us about your current records.">
                <TopicList topics={r.startHere} />
              </ResultBlock>
            )}

            <ResultBlock icon={<ClipboardCheckIcon />} title="Topics that may apply to you" intro="Common requirement areas for operations like yours. Each should be confirmed for your situation.">
              {r.topics.length ? <TopicList topics={r.topics} /> : <p className="text-sm text-muted-foreground">No additional topics based on your answers.</p>}
            </ResultBlock>

            <div className="grid gap-6 md:grid-cols-2">
              <ResultBlock icon={<FileTextIcon />} title="Recommended documents">
                <ul className="list-disc space-y-1 pl-5 text-sm">{r.recommendedDocuments.map((d) => <li key={d}>{d}</li>)}</ul>
              </ResultBlock>
              <ResultBlock icon={<ClipboardCheckIcon />} title="Suggested next tasks">
                <ul className="list-disc space-y-1 pl-5 text-sm">{r.recommendedTasks.map((d) => <li key={d}>{d}</li>)}</ul>
              </ResultBlock>
            </div>

            {r.needsInformation.length > 0 && (
              <ResultBlock icon={<HelpCircleIcon />} title="Areas where we need more information">
                <ul className="grid gap-2 text-sm">{r.needsInformation.map((n, i) => <li key={i}><span className="font-medium">{n.topic}:</span> {n.reason}</li>)}</ul>
              </ResultBlock>
            )}

            {r.professionalReview.length > 0 && (
              <ResultBlock icon={<ScaleIcon />} title="Areas that need professional review">
                <ul className="grid gap-2 text-sm">{r.professionalReview.map((n, i) => <li key={i}><span className="font-medium">{n.topic}:</span> {n.reason}</li>)}</ul>
              </ResultBlock>
            )}

            <ResultBlock icon={<FileTextIcon />} title="Company information" intro="Every value shows where it came from.">
              {r.publicRecord.found ? (
                <p className="mb-3 text-xs text-muted-foreground">
                  Public record source: {r.publicRecord.isTestData ? "development test data (fictitious carrier)" : r.publicRecord.sourceLabel}
                  {r.publicRecord.retrievedAt && <> · retrieved {formatDate(r.publicRecord.retrievedAt, { dateStyle: "medium", timeStyle: "short" })}</>}
                  {r.publicRecord.isTestData && <Badge variant="test" className="ml-2">Test data</Badge>}
                </p>
              ) : (
                <p className="mb-3 text-xs text-muted-foreground">No public record was used. All values below are what you told us.</p>
              )}
              <dl className="divide-y rounded-lg border text-sm">
                {r.company.map((c) => (
                  <div key={c.label} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <dt className="text-muted-foreground">{c.label}</dt>
                    <dd className="flex items-center gap-2">
                      <span className={c.value ? "font-medium" : "italic text-muted-foreground"}>{c.value ?? "Not available"}</span>
                      <Badge variant={PROVENANCE[c.provenance].variant}>{PROVENANCE[c.provenance].label}</Badge>
                    </dd>
                  </div>
                ))}
              </dl>
              {r.differences.length > 0 && (
                <div className="mt-4 flex gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
                  <AlertCircleIcon className="size-5 shrink-0 text-accent" aria-hidden />
                  <div>
                    <p className="font-medium">Your answers differ from the public record</p>
                    <ul className="mt-1 list-disc pl-5">{r.differences.map((d) => <li key={d.field}>{d.field}: public record shows {d.publicValue}, you told us {d.customerValue}.</li>)}</ul>
                    <p className="mt-1 text-muted-foreground">Public records can be out of date. If yours is, FMCSA lets carriers update their registration information directly, at no cost.</p>
                  </div>
                </div>
              )}
            </ResultBlock>

            {r.services.length > 0 && (
              <ResultBlock icon={<SparklesIcon />} title="Services you were interested in">
                <ul className="grid gap-2 text-sm">
                  {r.services.map((s) => (
                    <li key={s.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3">
                      <Link href={`/services#${s.slug}`} className="font-medium underline underline-offset-2">{s.name}</Link>
                      {s.availability === "AVAILABLE" ? <span>{formatCents(s.priceCents)} private service fee</span> : <Badge variant="outline">Coming soon</Badge>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">Service fees are private fees charged by TruckPilot and are separate from any government fees. Many registrations can be completed directly with the agency, often at no cost.</p>
              </ResultBlock>
            )}

            <p className="rounded-lg border bg-muted/40 p-4 text-xs text-muted-foreground" data-testid="assessment-disclaimer">{r.disclaimer}</p>
          </div>

          <aside className="grid content-start gap-4 lg:sticky lg:top-24">
            {plan && r.suggestedPlan && plan.isPurchasable ? (
              <div className="rounded-2xl border border-accent bg-card p-6 shadow-sm" data-testid="suggested-plan">
                <p className="text-xs font-semibold tracking-wide text-accent uppercase">Suggested plan</p>
                <h2 className="mt-1 text-xl font-semibold text-primary">{plan.name}</h2>
                <p className="mt-2 flex items-baseline gap-1"><span className="text-3xl font-bold text-primary">{formatCents(plan.monthlyPriceCents)}</span><span className="text-sm text-muted-foreground">/month</span></p>
                <p className="mt-2 text-sm text-muted-foreground">{r.suggestedPlan.reason}</p>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{plan.featureBullets.slice(0, 5).map((f) => <li key={f}>{f}</li>)}</ul>
                {linkedToMyOrg || user ? (
                  <Button className="mt-5 w-full" variant="accent" asChild><Link href={`/app/billing?plan=${plan.key}`}>Choose {plan.name}</Link></Button>
                ) : (
                  <Button className="mt-5 w-full" variant="accent" asChild><Link href={`/register?assessment=${a.id}&plan=${plan.key}`}>Create my account</Link></Button>
                )}
                <p className="mt-2 text-center text-xs text-muted-foreground">Billed monthly in USD. Cancel anytime from your billing page.</p>
                <Link href="/pricing" className="mt-3 block text-center text-sm text-accent underline underline-offset-2">Compare all plans</Link>
              </div>
            ) : (
              <div className="rounded-2xl border bg-card p-6"><Button className="w-full" variant="accent" asChild><Link href={`/register?assessment=${a.id}`}>Create my free account</Link></Button></div>
            )}
            {user && !linkedToMyOrg && memberships.length > 0 && (
              <form action={attachAssessmentAction.bind(null, a.id)} className="rounded-2xl border bg-card p-6 text-sm">
                <p>Save this assessment to your company account?</p>
                <Button type="submit" variant="outline" className="mt-3 w-full">Save to my account</Button>
              </form>
            )}
            <form action={restartAssessmentAction}>
              <Button type="submit" variant="ghost" className="w-full">Start a new assessment</Button>
            </form>
          </aside>
        </div>
      </Section>
    </>
  );
}

function ResultBlock({ icon, title, intro, children }: { icon: React.ReactNode; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-primary [&_svg]:size-5 [&_svg]:text-accent">{icon}{title}</h2>
      {intro && <p className="mt-1 text-sm text-muted-foreground">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function TopicList({ topics }: { topics: AssessmentTopicResult[] }) {
  return (
    <ul className="grid gap-3">
      {topics.map((t) => (
        <li key={t.categoryKey} className="rounded-lg border p-4" data-testid={`topic-${t.categoryKey}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{t.name}</h3>
            {t.status === "needs_information" ? <Badge variant="warning">Needs more information</Badge> : <Badge variant="accent">May apply</Badge>}
            {t.professionalReview && <Badge variant="outline">Professional review recommended</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{t.why}</p>
        </li>
      ))}
    </ul>
  );
}
