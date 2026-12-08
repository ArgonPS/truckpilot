"use client";
import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { acceptInviteAction } from "@/server/actions/organization";
import { Button } from "@/components/ui/button";

export function AcceptInviteButton({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <Button size="lg" variant="accent" disabled={pending} onClick={() => start(async () => { const r = await acceptInviteAction(token); if (!r.ok) setError(r.message ?? "Error"); })}>
        {pending && <Loader2Icon className="animate-spin" />} Accept invitation
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
