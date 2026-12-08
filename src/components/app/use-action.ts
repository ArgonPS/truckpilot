"use client";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "@/components/ui/sonner";
import type { ActionState } from "@/server/actions/_result";

/** useActionState + success/error toasts. Field errors stay in state.errors for inline display. */
export function useAction(action: (prev: ActionState, fd: FormData) => Promise<ActionState>, opts: { onSuccess?: () => void } = {}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, { ok: false });
  const last = useRef(state);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (state.message) toast.success(state.message);
      opts.onSuccess?.();
    } else if (state.message) toast.error(state.message);
  }, [state, opts]);
  return [state, formAction, pending] as const;
}
