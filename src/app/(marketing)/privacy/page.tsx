import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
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
      <p>You can request an export or deletion of your data. Some financial records must be retained as required by law.</p>
      <h2>Your choices and rights</h2>
      <p>[State-specific rights and cookie/consent details to be completed by counsel.]</p>
      <h2>Contact</h2>
      <p>{brand.supportEmail}</p>
    </LegalPage>
  );
}
