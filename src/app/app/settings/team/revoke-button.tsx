"use client";
import { useTransition } from "react";
import { revokeMemberAction } from "@/server/actions/organization";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";

export function RevokeButton({ memberId, name }: { memberId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <ConfirmDialog
      trigger={<Button variant="ghost" size="sm" className="text-destructive" disabled={pending}>Remove</Button>}
      title={`Remove ${name}?`}
      description="They will lose access to this organization immediately. You can invite them again later."
      confirmLabel="Remove access"
      destructive
      pending={pending}
      onConfirm={() => start(async () => { const r = await revokeMemberAction(memberId); if (r.ok) toast.success(r.message ?? "Removed"); else toast.error(r.message ?? "Failed"); })}
    />
  );
}
