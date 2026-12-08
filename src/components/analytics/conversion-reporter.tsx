"use client";
import { useEffect, useRef } from "react";
import { pushEvent } from "@/lib/datalayer";

/**
 * Hands one server-verified purchase to the dataLayer (GA4 "purchase" / Google Ads conversion via GTM).
 * transaction_id lets GA4 and Google Ads de-duplicate; the server also marks it reported so it is sent once.
 * No personal data is included.
 */
export function ConversionReporter({ transactionId, valueCents, currency, plan, livemode }: { transactionId: string; valueCents: number; currency: string; plan: string; livemode: boolean }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    pushEvent("purchase", { transaction_id: transactionId, value: valueCents / 100, currency: currency.toUpperCase(), plan, test_mode: !livemode });
  }, [transactionId, valueCents, currency, plan, livemode]);
  return null;
}
