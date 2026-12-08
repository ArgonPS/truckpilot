import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { listServicesForAdmin } from "@/server/modules/admin";
import { PageHeader } from "@/components/app/page-header";
import { ServiceForm } from "./service-form";

export const metadata: Metadata = { title: "Services" };

export default async function AdminServicesPage() {
  const staff = await requireStaff("admin:services:manage");
  const services = await listServicesForAdmin(staff);
  return (
    <>
      <PageHeader title="Marketplace services" description="Prices are private service fees. Keep government fee disclosures accurate. Services stay 'coming soon' until fulfilment is staffed." />
      <div className="grid gap-3">{services.map((s) => <ServiceForm key={s.id} s={{ ...s, orderCount: s._count.orders }} />)}</div>
    </>
  );
}
