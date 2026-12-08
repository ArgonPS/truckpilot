import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { CompanyForm } from "./company-form";

export const metadata: Metadata = { title: "Company settings" };

export default async function CompanySettingsPage() {
  const ctx = await requireOrgContext("org:read");
  const org = await db.organization.findUniqueOrThrow({
    where: { id: ctx.organizationId },
    select: { name: true, usdotNumber: true, phone: true, addressLine1: true, city: true, state: true, postalCode: true },
  });
  return <CompanyForm org={org} canEdit={ctx.permissions.has("org:update")} />;
}
