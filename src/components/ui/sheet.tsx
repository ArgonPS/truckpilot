"use client";
import * as React from "react";
import { Dialog as D } from "radix-ui";
import { XIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const Sheet = D.Root;
export const SheetTrigger = D.Trigger;
export const SheetClose = D.Close;
export function SheetContent({ className, children, side = "left", title, ...props }: React.ComponentProps<typeof D.Content> & { side?: "left" | "right"; title: string }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <D.Content
        className={cn("fixed inset-y-0 z-50 flex w-72 max-w-[85vw] flex-col shadow-xl", side === "left" ? "left-0" : "right-0", className)}
        {...props}
      >
        <D.Title className="sr-only">{title}</D.Title>
        <D.Description className="sr-only">{title}</D.Description>
        {children}
        <D.Close className="absolute top-4 right-4 rounded-sm opacity-80 hover:opacity-100" aria-label="Close menu">
          <XIcon className="size-5" />
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}
