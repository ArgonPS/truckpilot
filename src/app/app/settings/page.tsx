import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { CompanyForm } from "./company-form";
import { PublicRecordPanel } from "./public-record";

export const metadata: Metadata = { title: "Company settings" };

export default async function CompanySettingsPage() {
  const ctx = await requireOrgContext("org:read");
  const [org, profile] = await Promise.all([
    db.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { name: true, usdotNumber: true, phone: true, addressLine1: true, city: true, state: true, postalCode: true },
    }),
    db.carrierProfile.findUnique({ where: { organizationId: ctx.organizationId } }),
  ]);
  const prov = (profile?.fieldProvenance as Record<string, string> | undefined) ?? {};
  const f = (key: keyof NonNullable<typeof profile>, label: string, v: unknown) => ({ key: String(key), label, value: v === null || v === undefined || v === "" ? null : String(v), source: prov[String(key)] ?? null });
  const panel = profile
    ? {
        fields: [
          f("usdotNumber", "USDOT number", profile.usdotNumber), f("legalName", "Legal name", profile.legalName), f("dbaName", "DBA name", profile.dbaName),
          f("mcNumber", "MC number", profile.mcNumber), f("operatingAuthorityStatus", "Operating authority", profile.operatingAuthorityStatus),
          f("carrierOperation", "Carrier operation", profile.carrierOperation === "UNKNOWN" ? null : profile.carrierOperation.replace(/_/g, " ").toLowerCase()),
          f("powerUnits", "Power units", profile.powerUnits), f("driverCount", "Drivers", profile.driverCount), f("safetyRating", "Safety rating", profile.safetyRating),
        ],
        lastSyncedAt: profile.lastSyncedAt?.toISOString() ?? null,
        lastSyncSource: profile.lastSyncSource,
      }
    : null;
  return (
    <>
      <CompanyForm org={org} canEdit={ctx.permissions.has("org:update")} />
      <PublicRecordPanel profile={panel} canEdit={ctx.permissions.has("org:update")} />
    </>
  );
}
