import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { brand } from "@/config/brand";
import { getSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default async function PrivacyPage() {
  const access = await getSetting("billing.access");
  return (
    <LegalPage title="Privacy policy" updated="December 8, 2026">
      <p>This policy explains how {brand.legalName} collects, uses and protects information when you use {brand.name}.</p>
      <h2>Information we collect</h2>
      <ul>
        <li>Account information: name, business email, phone number, company details.</li>
        <li>Carrier information retrieved from public FMCSA data sources, labelled with its source and retrieval date.</li>
        <li>Operational records you choose to store: driver and vehicle details and compliance documents.</li>
        <li>Billing records. Card and bank details are collected by our payment processor; we do not store them.</li>
        <li>Usage and marketing attribution data (such as campaign parameters), subject to your consent choices.</li>
      </ul>
      <h2>Information we avoid</h2>
      <p>We do not ask for Social Security numbers or unnecessary medical information.</p>
      <h2>How we use information</h2>
      <ul><li>To provide and secure the service, send reminders and support you.</li><li>To process payments and keep required financial records.</li><li>To measure and improve our marketing, using only non-sensitive information.</li></ul>
      <h2>Sharing</h2>
      <p>We share information with service providers that help us operate (hosting, email, payments) under contract. We never send driver information, documents, compliance findings or financial details to advertising platforms. We do not share your information with partners without your authorization.</p>
      <h2>Security</h2>
      <p>Data is encrypted in transit and at rest. Documents are stored privately and never published at public URLs. Access is limited by role and logged.</p>
      <h2>Retention, export and deletion</h2>
      <p>You can export your records (tasks, drivers, vehicles, document index and maintenance log) as CSV files and download your documents at any time from your account, including after your subscription ends.</p>
      <ul>
        <li><strong>Payment problems:</strong> if a renewal payment fails, full access continues for {access.pastDueGraceDays} days while you update your payment method. After that the account becomes read-only until payment succeeds.</li>
        <li><strong>After cancellation or lapse:</strong> your account stays available in read-only mode, so you can view, download and export your records, for at least {access.readOnlyRetentionDays} days after the subscription ends.</li>
        <li><strong>After the retention period:</strong> we may delete your documents and records. We&apos;ll email the account owner before any deletion. You can ask us to delete your data sooner by contacting support.</li>
        <li><strong>Deleted documents</strong> are removed from your vault immediately. Stored copies are permanently deleted under our retention schedule.</li>
        <li>Some records, such as payment and tax records and security audit logs, are kept longer where the law requires.</li>
      </ul>
      <h2>Your choices and rights</h2>
      <p>[State-specific rights and cookie/consent details to be completed by counsel.]</p>
      <h2>Contact</h2>
      <p>{brand.supportEmail}</p>
    </LegalPage>
  );
}
