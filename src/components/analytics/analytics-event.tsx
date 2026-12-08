"use client";
import { useEffect, useRef } from "react";
import { pushEvent } from "@/lib/datalayer";

/** Pushes one dataLayer event on mount. Params must never contain personal data. */
export function AnalyticsEvent({ event, params }: { event: string; params?: Record<string, string | number | boolean | null> }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    pushEvent(event, params);
  }, [event, params]);
  return null;
}
