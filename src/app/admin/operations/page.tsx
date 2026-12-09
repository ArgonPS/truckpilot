import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { getSetting } from "@/server/settings";
import { PageHeader } from "@/components/app/page-header";

export const metadata: Metadata = { title: "Operations" };

export default async function OperationsAdminPage() {
  await requireStaff("admin:settings:manage");
  const [schedule, clearinghouse, testing, filing, jobs, intake, plans] = await Promise.all([
    getSetting("operations.schedule"),
    getSetting("clearinghouse.deadlines"),
    getSetting("integrations.testing_consortium"),
    getSetting("integrations.filing"),
    db.backgroundJobRun.findMany({ orderBy: { startedAt: "desc" }, take: 15 }),
    db.inboundMessage.findMany({ orderBy: { receivedAt: "desc" }, take: 15, select: { id: true, status: true, rejectionReason: true, receivedAt: true } }),
    db.subscriptionPlan.findMany({ orderBy: { sortOrder: "asc" }, select: { key: true, name: true, monthlyPriceCents: true, isPurchasable: true, includedDrivers: true, includedVehicles: true } }),
  ]);
  return (
    <>
      <PageHeader title="Operations" description="The subscription, schedules and partner switches. Testing and filing stay off until you approve a contract. Change prices and limits under Plans. Change schedules under Settings." />
      <section className="mb-6 text-sm">
        <h2 className="font-semibold">Plans on sale</h2>
        <ul className="mt-2">{plans.filter((p) => p.isPurchasable).map((p) => <li key={p.key}>{p.name}: ${(p.monthlyPriceCents / 100).toFixed(0)}/month, {p.includedVehicles} truck, {p.includedDrivers} drivers</li>)}</ul>
        <p className="mt-2 text-muted-foreground">Hidden plans remain for existing subscriptions and are not for sale.</p>
      </section>
      <section className="mb-6 text-sm">
        <h2 className="font-semibold">Schedules</h2>
        <p>Carrier check every {schedule.monitorIntervalHours} hours. Monthly summary {schedule.monthlyReportEnabled ? "on" : "off"}. Monday digest {schedule.weeklyDigestEnabled ? "on" : "off"}. Inspection import {schedule.safetyImportEnabled ? "on" : "off"}.</p>
        <p className="mt-2">Clearinghouse deadline calculation: {clearinghouse.validated ? "on" : "off"}.</p>
      </section>
      <section className="mb-6 text-sm">
        <h2 className="font-semibold">Partners</h2>
        <p>Drug and alcohol consortium: {testing.enabled ? "enabled" : "disabled"}. {testing.providerName || "No provider named."} The product will not enroll a driver or advertise a pool while this is off.</p>
        <p className="mt-2">Filing assistance: {filing.enabled ? "enabled" : "disabled"}. A $79 filing fee is not for sale.</p>
      </section>
      <section className="mb-6 text-sm">
        <h2 className="font-semibold">Recent jobs</h2>
        <ul>{jobs.map((j) => <li key={j.id}>{j.name} · {j.status} · {j.startedAt.toISOString()}</li>)}</ul>
      </section>
      <section className="text-sm">
        <h2 className="font-semibold">Recent document intake</h2>
        <ul>{intake.map((m) => <li key={m.id}>{m.receivedAt.toISOString()} · {m.status} {m.rejectionReason ?? ""}</li>)}</ul>
      </section>
    </>
  );
}
