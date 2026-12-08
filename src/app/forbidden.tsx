import Link from "next/link";
import { ShieldXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <main id="main" className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <ShieldXIcon className="size-10 text-destructive" />
      <h1 className="mt-4 text-2xl font-bold text-primary">You don&apos;t have access to this page</h1>
      <p className="mt-2 max-w-md text-muted-foreground">Ask an owner of your organization to update your permissions if you need access.</p>
      <Button className="mt-6" asChild><Link href="/app">Go to dashboard</Link></Button>
    </main>
  );
}
