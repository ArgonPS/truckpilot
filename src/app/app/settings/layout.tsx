import { PageHeader } from "@/components/app/page-header";
import { SettingsTabs } from "./tabs";

export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  return (
    <>
      <PageHeader title="Settings" description="Manage your company profile, team and account security." />
      <SettingsTabs />
      <div className="mt-6 max-w-3xl">{children}</div>
    </>
  );
}
