import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { brand } from "@/config/brand";
import { getSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default async function PrivacyPage() {
  const [access, retention] = await Promise.all([getSetting("billing.access"), getSetting("retention.policy")]);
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
      <h2>Automated processing and AI</h2>
      <ul>
        <li><strong>Document suggestions</strong> are off until an account owner turns them on. When on, files that pass our malware scan are sent to our AI provider, Anthropic, to suggest a category, title and expiration date. Suggestions are saved only when someone on your team confirms them. Under its commercial terms, Anthropic does not use this data to train its models.</li>
        <li><strong>The help assistant</strong> sends your question and matching help articles to Anthropic to write an answer. Don&apos;t include personal information in questions. We keep questions and answers to improve the help center.</li>
      </ul>
      <h2>Sharing</h2>
      <p>We share information with service providers that help us operate (hosting, email, payments) under contract. We never send driver information, documents, compliance findings or financial details to advertising platforms. We do not share your information with partners without your authorization. When you follow a partner link we record the click with an anonymous reference so the partner can tell us a referral happened.</p>
      <h2>Security</h2>
      <p>Data is encrypted in transit and at rest. Documents are stored privately and never published at public URLs. Access is limited by role and logged.</p>
      <h2>Retention, export and deletion</h2>
      <p>Account owners can download a full export of their records and documents at any time from Settings, including after the subscription ends.</p>
      <ul>
        <li><strong>Payment problems:</strong> if a renewal payment fails, full access continues for {access.pastDueGraceDays} days while you update your payment method. After that the account becomes read-only until payment succeeds.</li>
        <li><strong>After cancellation or lapse:</strong> your account stays available in read-only mode, so you can view, download and export your records, for at least {access.readOnlyRetentionDays} days after the subscription ends.</li>
        <li><strong>After the retention period:</strong> {retention.purgeLapsedAccounts ? <>we permanently delete your documents and records. We email account owners {retention.noticeDaysBefore.join(" and ")} days before.</> : <>we may delete your documents and records after emailing account owners.</>}</li>
        <li><strong>Deletion on request:</strong> account owners can schedule deletion of all company data from Settings. It runs {retention.deletionGraceDays} days later and can be canceled until then.</li>
        <li><strong>Deleted documents</strong> are removed from your vault immediately and permanently deleted after {retention.deletedDocumentDays} days.</li>
        <li>Some records, such as payment and tax records and security audit logs, are kept longer where the law requires.</li>
      </ul>
      <h2>Your choices and rights</h2>
      <p>[State-specific rights and cookie/consent details to be completed by counsel.]</p>
      <h2>Contact</h2>
      <p>{brand.supportEmail}</p>
    </LegalPage>
  );
}
