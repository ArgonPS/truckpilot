import type { Metadata } from "next";
import { LANDING_PAGES } from "@/content/landing-pages";
import { LandingTemplate } from "@/components/marketing/landing-template";
import { listPublishedFaqs } from "@/server/modules/catalog";

export const dynamic = "force-dynamic";
const page = LANDING_PAGES["dot-compliance-training"];

export const metadata: Metadata = { title: page.metaTitle, description: page.metaDescription, alternates: { canonical: "/dot-compliance-training" } };

export default async function Page() {
  const faqs = await listPublishedFaqs("general");
  return <LandingTemplate page={page} faqs={faqs} />;
}
