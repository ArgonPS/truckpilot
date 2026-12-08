import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterForm } from "./register-form";
import { getCurrentOnboarding } from "@/server/modules/onboarding-session";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import type { PartialAnswers } from "@/lib/questionnaire";
import { formatCents } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create your account" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const planKey = typeof sp.plan === "string" && /^[a-z0-9_-]{1,40}$/.test(sp.plan) ? sp.plan : undefined;
  const interval = sp.interval === "year" ? "year" : sp.interval === "month" ? "month" : undefined;
  if (await getCurrentUser()) redirect(planKey ? `/app/billing?plan=${planKey}` : "/app");
  const [onboarding, plan] = await Promise.all([
    getCurrentOnboarding(),
    planKey ? db.subscriptionPlan.findFirst({ where: { key: planKey, isVisible: true, isPurchasable: true } }) : null,
  ]);
  const answers = (onboarding?.answers as PartialAnswers | undefined) ?? {};
  const qUsdot = typeof sp.usdot === "string" ? sp.usdot.replace(/\D/g, "").slice(0, 8) : undefined;
  return (
    <RegisterForm
      usdot={answers.usdotNumber ?? qUsdot}
      companyName={answers.companyName}
      fromAssessment={Boolean(onboarding?.completedAt)}
      plan={plan ? { key: plan.key, name: plan.name, price: formatCents(interval === "year" && plan.annualPriceCents ? plan.annualPriceCents : plan.monthlyPriceCents), interval: interval === "year" && plan.annualPriceCents ? "year" : "month" } : undefined}
    />
  );
}
