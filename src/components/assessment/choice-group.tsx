"use client";
import { useId } from "react";
import { cn } from "@/lib/utils";

/** Accessible radio / checkbox group rendered as large tap targets (mobile-first). */
export function ChoiceGroup<T extends string>({
  legend, options, value, onChange, error, help, multiple = false, columns = 2, name,
}: {
  legend: string;
  name: string;
  options: readonly (readonly [T, string])[];
  value: T | T[] | undefined;
  onChange: (v: T | T[]) => void;
  error?: string;
  help?: string;
  multiple?: boolean;
  columns?: 1 | 2 | 3;
}) {
  const id = useId();
  const selected = (k: T) => (multiple ? Array.isArray(value) && value.includes(k) : value === k);
  const toggle = (k: T) => {
    if (!multiple) return onChange(k);
    const cur = Array.isArray(value) ? value : [];
    onChange(cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]);
  };
  return (
    <fieldset className="grid gap-2" aria-describedby={error ? `${id}-err` : undefined} aria-invalid={error ? true : undefined}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {help && <HelpText text={help} />}
      <div className={cn("grid gap-2", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-3")}>
        {options.map(([k, label]) => (
          <label
            key={k}
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              selected(k) ? "border-accent bg-accent-soft font-medium" : "hover:bg-muted",
            )}
          >
            <input
              type={multiple ? "checkbox" : "radio"} name={name} value={k} checked={selected(k)} onChange={() => toggle(k)}
              className="size-4 accent-[var(--color-accent)]"
            />
            {label}
          </label>
        ))}
      </div>
      {error && <p id={`${id}-err`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </fieldset>
  );
}

export function HelpText({ text }: { text: string }) {
  return (
    <details className="group text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none font-medium text-accent underline underline-offset-2">What does this mean?</summary>
      <p className="mt-1 max-w-prose">{text}</p>
    </details>
  );
}
