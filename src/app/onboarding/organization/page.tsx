import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { requireUser } from "@/server/auth/session";
import { OrgForm } from "./org-form";

export const metadata: Metadata = { title: "Set up your organization" };

export default async function OnboardingOrgPage() {
  const user = await requireUser();
  return (
    <main id="main" className="mx-auto w-full max-w-lg px-6 py-12">
      <Logo />
      <h1 className="mt-10 text-2xl font-bold text-primary">Welcome, {user.name.split(" ")[0]}</h1>
      <p className="mt-2 text-muted-foreground">Tell us about your company to set up your workspace. You can change this later.</p>
      <div className="mt-8"><OrgForm /></div>
    </main>
  );
}
