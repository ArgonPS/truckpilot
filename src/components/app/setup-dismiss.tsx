"use client";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { dismissSetupAction } from "@/server/actions/setup";

export function SetupDismissButton({ dismissed }: { dismissed: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="ghost" disabled={pending} data-testid="setup-dismiss" onClick={() => start(async () => { await dismissSetupAction(!dismissed); })}>
      {dismissed ? "Show setup checklist" : "Hide checklist"}
    </Button>
  );
}
