import * as React from "react";
import { Label } from "@/components/ui/label";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Base = { name: string; label: string; error?: string; hint?: string; className?: string };

export function TextField({ name, label, error, hint, className, ...input }: Base & React.ComponentProps<"input">) {
  const id = `f-${name}`;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} {...input} />
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function TextAreaField({ name, label, error, hint, className, ...input }: Base & React.ComponentProps<"textarea">) {
  const id = `f-${name}`;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} {...input} />
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function SelectField({ name, label, error, hint, className, options, ...select }: Base & React.ComponentProps<"select"> & { options: readonly (readonly [string, string])[] }) {
  const id = `f-${name}`;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} {...select}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </NativeSelect>
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

export const dateValue = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");
export const triValue = (b: boolean | null | undefined) => (b === true ? "yes" : b === false ? "no" : "unknown");
export const TRI_OPTIONS = [["unknown", "Not sure"], ["yes", "Yes"], ["no", "No"]] as const;
