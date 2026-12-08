import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Refund and cancellation policy", alternates: { canonical: "/refund-policy" } };

export default function RefundPolicyPage() {
  return (
    <LegalPage title="Refund and cancellation policy" updated="December 8, 2026">
      <h2>Cancelling a subscription</h2>
      <ul>
        <li>Cancel anytime from <strong>Billing</strong> in your dashboard. No phone call is required.</li>
        <li>Your plan remains active until the end of the current billing period and will not renew.</li>
        <li>You will receive an email confirming the cancellation.</li>
      </ul>
      <h2>Subscription refunds</h2>
      <p>Subscription fees for a billing period that has started are generally non-refundable, except where required by law or where we determine a refund is appropriate (for example, a billing error). [Specific terms to be confirmed by counsel.]</p>
      <h2>One-time services</h2>
      <ul>
        <li>Each service lists its own refund terms before purchase.</li>
        <li>Services cancelled before work begins are fully refunded.</li>
        <li>Government fees paid on your behalf follow the policies of the relevant agency or program.</li>
      </ul>
      <h2>How refunds are issued</h2>
      <p>Approved refunds are returned to the original payment method through our payment processor. Processing times depend on your bank.</p>
      <h2>Questions</h2>
      <p>Contact {brand.supportEmail}.</p>
    </LegalPage>
  );
}
