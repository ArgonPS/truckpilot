import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { listPartnersForAdmin } from "@/server/modules/partners";
import { PARTNER_CATEGORIES } from "@/config/partners";
import { brand } from "@/config/brand";
import { PageHeader } from "@/components/app/page-header";
import { LegalReviewForm, PartnerForm, RotateSecretButton } from "@/components/admin/partner-forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Edit partner" };

export default async function AdminPartnerPage({ params }: PageProps<"/admin/partners/[id]">) {
  const { id } = await params;
  const staff = await requireStaff("admin:partners:manage");
  const p = (await listPartnersForAdmin(staff)).find((x) => x.id === id);
  if (!p) notFound();
  return (
    <>
      <PageHeader title={p.name} description={`${p.clicks30} clicks and ${p.conversions30} confirmed conversions in the last 30 days`} />
      <div className="grid gap-6">
        <Card><CardContent className="pt-6"><PartnerForm partner={p} categories={PARTNER_CATEGORIES} /></CardContent></Card>
        <Card>
          <CardHeader>
            <CardTitle>Legal review</CardTitle>
            <CardDescription>{p.legalReviewedAt ? `Reviewed by ${p.legalReviewedBy} on ${formatDate(p.legalReviewedAt)}.` : "Not reviewed. Required before publishing partners that need a licensed referral, such as insurance."}</CardDescription>
          </CardHeader>
          <CardContent><LegalReviewForm id={p.id} /></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Conversion postback</CardTitle>
            <CardDescription>Give the partner this URL and a secret. They call it when a referral converts. {p.postbackSecretHash ? "A secret is set." : "No secret is set, so postbacks are refused."}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <code className="rounded bg-muted p-2 text-xs break-all">{`${brand.url}/api/affiliate/postback?partner=${p.slug}&click_id={click_id}&ref={their_reference}&status=confirmed&commission={amount_usd}`}</code>
            <p className="text-xs text-muted-foreground">Send the secret in the X-Postback-Secret header (preferred) or a secret parameter. Repeated postbacks with the same ref update the same conversion.</p>
            <RotateSecretButton id={p.id} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
