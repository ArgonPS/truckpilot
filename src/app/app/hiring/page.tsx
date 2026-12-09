import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { listApplications, ONBOARDING_STEPS } from "@/server/modules/operations";
import { getEntitlements } from "@/server/modules/billing";
import { PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { applicationLinkAction, onboardingStepAction } from "@/server/actions/operations";
import { Button } from "@/components/ui/button";
import { ApplicationLinkButton } from "./link-button";

export const metadata: Metadata = { title: "Hiring" };

export default async function HiringPage() {
  const ctx = await requireOrgContext("drivers:read");
  const ent = await getEntitlements(ctx.organizationId);
  if (!ent.features.has("feature.driver_applications")) {
    return (<><PageHeader title="Hiring" /><UpgradeNotice feature="feature.driver_applications" canManageBilling={ctx.permissions.has("billing:manage")} /></>);
  }
  const apps = await listApplications(ctx);
  return (
    <>
      <PageHeader title="Hiring" description="Send a link so a person can submit contact details, experience and history. This form has not been reviewed as a legal employment application. Do not collect a Social Security number." />
      {ctx.permissions.has("drivers:write") && <ApplicationLinkButton action={applicationLinkAction} />}
      <ul className="mt-6 space-y-4">
        {apps.map((app) => {
          const person = (app.applicant ?? {}) as { firstName?: string; lastName?: string; email?: string; checklist?: Record<string, boolean> };
          return (
            <li key={app.id} className="rounded-xl border p-4 text-sm">
              <p className="font-medium">{app.status === "OPEN" ? "Link open" : `${person.firstName ?? ""} ${person.lastName ?? ""}`} · {app.status}</p>
              {person.email && <p className="text-muted-foreground">{person.email}</p>}
              {app.status === "SUBMITTED" && (
                <ul className="mt-2 space-y-1">
                  {ONBOARDING_STEPS.map((step) => (
                    <li key={step}>
                      <form action={onboardingStepAction}>
                        <input type="hidden" name="id" value={app.id} />
                        <input type="hidden" name="step" value={step} />
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="done" defaultChecked={Boolean(person.checklist?.[step])} />
                          {step}
                          <Button type="submit" variant="outline">Save</Button>
                        </label>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">The checklist is a working list for your process. It is not a determination that every line is legally required.</p>
    </>
  );
}
