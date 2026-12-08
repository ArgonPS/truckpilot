import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { getSetting, SETTINGS, type SettingKey } from "@/server/settings";
import { getPaymentProvider, isLivePaymentsAllowed } from "@/server/providers/payments";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { SettingForm } from "./setting-form";

export const metadata: Metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  await requireStaff("admin:settings:manage");
  const keys = Object.keys(SETTINGS) as SettingKey[];
  const [values, provider, live] = await Promise.all([Promise.all(keys.map((k) => getSetting(k))), getPaymentProvider(), isLivePaymentsAllowed()]);
  return (
    <>
      <PageHeader title="Settings" description="Runtime configuration. Every change is validated and recorded in the audit log." />
      <section className="mb-6 rounded-xl border bg-card p-5 text-sm" data-testid="payments-status">
        <h2 className="font-semibold">Payments</h2>
        <p className="mt-1">Provider: <strong>{provider.name}</strong>{provider.name === "stripe" && <> · {provider.livemode ? <Badge variant="destructive">Live</Badge> : <Badge variant="test">Test mode</Badge>}</>}</p>
        <p className="mt-1 text-muted-foreground">Live payments: {live ? "enabled" : "disabled"}. Enabling live payments requires STRIPE_LIVE_PAYMENTS_ENABLED=true in the server environment and the payments.live_mode_enabled database flag, both set by the owner. It can&apos;t be changed here.</p>
      </section>
      <div className="grid gap-4">
        {keys.map((k, i) => (
          <SettingForm key={k} settingKey={k} label={SETTINGS[k].label} description={SETTINGS[k].description} value={JSON.stringify(values[i], null, 2)} />
        ))}
      </div>
    </>
  );
}
