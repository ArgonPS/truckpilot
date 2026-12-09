"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { OpState } from "@/server/actions/operations";

export function ApplicationLinkButton({ action }: { action: () => Promise<OpState> }) {
  const [url, setUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div>
      <Button type="button" onClick={async () => {
        const res = await action();
        setUrl(res.url ?? null);
        setMessage(res.message ?? null);
      }}>Create a 14-day application link</Button>
      {url && <p className="mt-2 break-all font-mono text-sm">{url}</p>}
      {message && <p className="mt-2 text-sm text-destructive">{message}</p>}
    </div>
  );
}
