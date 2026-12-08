import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Terms of service", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="December 8, 2026">
      <p>These terms govern your use of {brand.name}, operated by {brand.legalName} (&quot;we&quot;, &quot;us&quot;). By creating an account or starting a subscription you agree to these terms.</p>
      <h2>1. Independent private service</h2>
      <p>{brand.independenceNotice}</p>
      <h2>2. Not legal advice</h2>
      <p>The platform, assessments, checklists, courses and communications provide general information and organizational tools. They are not legal advice and do not determine your legal obligations. You remain responsible for your own regulatory compliance.</p>
      <h2>3. No guarantees</h2>
      <p>We do not guarantee the outcome of any safety audit, inspection, registration, filing or enforcement action. The readiness indicator reflects checklist completion only and is not a safety rating or certification.</p>
      <h2>4. Accounts and security</h2>
      <ul><li>You must provide accurate information and keep your credentials secure.</li><li>Account owners are responsible for the team members they invite and the permissions they grant.</li></ul>
      <h2>5. Subscriptions and billing</h2>
      <ul><li>Subscriptions renew automatically at the end of each billing period until cancelled.</li><li>You can cancel at any time from your billing page; cancellation takes effect at the end of the current period.</li><li>Prices, included features and add-on charges are shown before purchase. See our Refund &amp; Cancellation Policy.</li><li>Paid features are activated only after your payment is confirmed. If a renewal payment fails, you keep full access for a short grace period (see our Privacy Policy); after that your account becomes read-only until payment succeeds. Read-only accounts can still view and export their records.</li><li>After cancellation your records remain available read-only for the retention period described in our Privacy Policy.</li></ul>
      <h2>6. Self-service software and automated features</h2>
      <p>{brand.name} is self-service software. We do not file with government agencies, review your documents individually, or provide consulting. Automated features, including document suggestions, audit preparation packages and the help assistant, organize your information and may be wrong or incomplete; review their output before relying on it. Document suggestions are only saved when you confirm them. Course completion records are issued by us and are not government certifications.</p>
      <h2>7. Third-party partners</h2>
      <p>Partner offers are provided by third parties under their own terms. We may receive compensation for referrals. We do not share your information with partners without your authorization.</p>
      <h2>8. Your content</h2>
      <p>You retain ownership of documents and data you upload. You grant us the limited rights needed to store, process and display them to provide the service.</p>
      <h2>9. Acceptable use, suspension and termination</h2>
      <p>We may suspend accounts for non-payment, security risks or misuse, with notice where practicable.</p>
      <h2>10. Limitation of liability, governing law, changes</h2>
      <p>[To be completed by counsel.]</p>
      <h2>Contact</h2>
      <p>{brand.supportEmail}</p>
    </LegalPage>
  );
}
