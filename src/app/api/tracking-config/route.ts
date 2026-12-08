import { NextResponse } from "next/server";
import { getSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** Public tag IDs (not secrets). Admin settings win; env vars are the fallback. */
export async function GET() {
  const [t, flags] = await Promise.all([getSetting("tracking.config"), getSetting("features.flags")]);
  return NextResponse.json(
    {
      consentBanner: flags.consentBanner,
      gtmContainerId: t.gtmContainerId || process.env.NEXT_PUBLIC_GTM_ID || "",
      ga4MeasurementId: t.ga4MeasurementId || process.env.NEXT_PUBLIC_GA4_ID || "",
      googleAdsId: t.googleAdsId || process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || "",
      googleAdsPurchaseLabel: t.googleAdsPurchaseLabel || process.env.NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL || "",
      googleAdsLeadLabel: t.googleAdsLeadLabel || process.env.NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL || "",
    },
    { headers: { "cache-control": "public, max-age=60" } },
  );
}
