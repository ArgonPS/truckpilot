"use client";
import * as React from "react";
import { Switch as S, Checkbox as C } from "radix-ui";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: React.ComponentProps<typeof S.Root>) {
  return (
    <S.Root className={cn("peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input transition-colors data-[state=checked]:bg-accent disabled:opacity-50", className)} {...props}>
      <S.Thumb className="pointer-events-none block size-4 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-4" />
    </S.Root>
  );
}

export function Checkbox({ className, ...props }: React.ComponentProps<typeof C.Root>) {
  return (
    <C.Root className={cn("peer size-4 shrink-0 cursor-pointer rounded-[4px] border border-input shadow-xs data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-white", className)} {...props}>
      <C.Indicator className="flex items-center justify-center"><CheckIcon className="size-3.5" /></C.Indicator>
    </C.Root>
  );
}
