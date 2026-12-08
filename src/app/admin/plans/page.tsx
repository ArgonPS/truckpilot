import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { listPlansForAdmin } from "@/server/modules/admin";
import { PageHeader } from "@/components/app/page-header";
import { NewPlanForm, PlanForm } from "./plan-form";

export const metadata: Metadata = { title: "Plans & pricing" };

export default async function PlansPage() {
  const staff = await requireStaff("admin:plans:manage");
  const plans = await listPlansForAdmin(staff);
  return (
    <>
      <PageHeader title="Plans & pricing" description="Changes publish to the pricing page immediately and are recorded in the audit log. Existing subscriptions keep the price agreed at checkout." />
      <div className="grid gap-6">
        {plans.map((p) => (
          <PlanForm key={p.id} plan={{ ...p, subscriberCount: p._count.subscriptions }} />
        ))}
        <NewPlanForm />
      </div>
    </>
  );
}
