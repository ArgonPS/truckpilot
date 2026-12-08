import { appNavigation } from "@/config/app-navigation";
import { requireOrgContext, getCurrentUser } from "@/server/auth/session";
import { AppSidebar } from "@/components/app/app-sidebar";
import { AppTopbar } from "@/components/app/app-topbar";

export default async function CustomerAppLayout({ children }: LayoutProps<"/app">) {
  const ctx = await requireOrgContext();
  const user = (await getCurrentUser())!;
  const items = appNavigation.filter((i) => !i.permission || ctx.permissions.has(i.permission));
  return (
    <div className="flex min-h-screen bg-muted/50">
      <AppSidebar items={items} orgName={ctx.organizationName} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar items={items} user={{ name: user.name, email: user.email }} orgName={ctx.organizationName} isStaff={user.platformRole !== "NONE"} />
        <main id="main" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
