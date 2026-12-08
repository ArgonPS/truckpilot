import type { Metadata } from "next";
import { LANDING_PAGES } from "@/content/landing-pages";
import { LandingTemplate } from "@/components/marketing/landing-template";
import { listPublishedFaqs } from "@/server/modules/catalog";

export const dynamic = "force-dynamic";
const page = LANDING_PAGES["driver-qualification-files"];

export const metadata: Metadata = { title: page.metaTitle, description: page.metaDescription, alternates: { canonical: "/driver-qualification-files" } };

export default async function Page() {
  const faqs = await listPublishedFaqs("general");
  return <LandingTemplate page={page} faqs={faqs} />;
}
