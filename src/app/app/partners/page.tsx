import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { listVisiblePartners } from "@/server/modules/partners";
import { PageHeader } from "@/components/app/page-header";
import { PartnerList } from "@/components/partners/partner-list";

export const metadata: Metadata = { title: "Partner offers" };

export default async function AppPartnersPage() {
  await requireOrgContext("org:read");
  const groups = await listVisiblePartners();
  return (
    <>
      <PageHeader title="Partner offers" description="Insurance, factoring, fuel cards, ELDs and drug testing. You apply directly with each provider." />
      <PartnerList groups={groups} from="/app/partners" />
    </>
  );
}
