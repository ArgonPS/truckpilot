import * as React from "react";
import { Label } from "./label";
import { cn } from "@/lib/utils";

/** Accessible field wrapper: label, control, hint and error wired with aria attributes. */
export function FormField({ id, label, error, hint, children, className }: {
  id: string; label: string; error?: string; hint?: string; children: React.ReactElement<Record<string, unknown>>; className?: string;
}) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {React.cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
