/**
 * Tri-state applicability for compliance rules. A rule applies (true), does not apply (false) or we
 * don't know yet (null) because a fact the rule depends on is missing. Unknown is never treated as
 * "applies" or as a violation: it produces an APPLICABILITY_UNKNOWN task asking the customer to confirm.
 *
 * Shape: { all: [...] } | { any: [...] } | { not: c } | { fact, op, value } | { always: true }
 */
export type RuleCondition =
  | { all: RuleCondition[] }
  | { any: RuleCondition[] }
  | { not: RuleCondition }
  | { always: true }
  | { fact: string; op: "eq" | "neq" | "in" | "gt" | "gte" | "lt" | "lte" | "includes" | "exists"; value?: unknown };

export type Tri = true | false | null;
export type Facts = Record<string, unknown>;

export function evaluateTri(c: unknown, facts: Facts): Tri {
  if (!c || typeof c !== "object") return null;
  const o = c as Record<string, unknown>;
  if (o.always === true) return true;
  if (Array.isArray(o.all)) {
    let unknown = false;
    for (const x of o.all) {
      const r = evaluateTri(x, facts);
      if (r === false) return false;
      if (r === null) unknown = true;
    }
    return unknown ? null : true;
  }
  if (Array.isArray(o.any)) {
    let unknown = false;
    for (const x of o.any) {
      const r = evaluateTri(x, facts);
      if (r === true) return true;
      if (r === null) unknown = true;
    }
    return unknown ? null : false;
  }
  if ("not" in o) {
    const r = evaluateTri(o.not, facts);
    return r === null ? null : !r;
  }
  const key = typeof o.fact === "string" ? o.fact : typeof o.field === "string" ? o.field : null;
  if (!key) return null;
  const v = facts[key];
  if (o.op === "exists") return v !== undefined && v !== null;
  if (v === undefined || v === null) return null;
  const val = o.value;
  switch (o.op) {
    case "eq": return v === val;
    case "neq": return v !== val;
    case "in": return Array.isArray(val) ? val.includes(v) : null;
    case "includes": return Array.isArray(v) ? v.includes(val) : null;
    case "gt": return typeof v === "number" && typeof val === "number" ? v > val : null;
    case "gte": return typeof v === "number" && typeof val === "number" ? v >= val : null;
    case "lt": return typeof v === "number" && typeof val === "number" ? v < val : null;
    case "lte": return typeof v === "number" && typeof val === "number" ? v <= val : null;
    default: return null;
  }
}

/** Facts a condition reads, for explaining "what we need to know". */
export function factsUsed(c: unknown, out = new Set<string>()): Set<string> {
  if (!c || typeof c !== "object") return out;
  const o = c as Record<string, unknown>;
  for (const k of ["all", "any"]) if (Array.isArray(o[k])) (o[k] as unknown[]).forEach((x) => factsUsed(x, out));
  if ("not" in o) factsUsed(o.not, out);
  if (typeof o.fact === "string") out.add(o.fact);
  if (typeof o.field === "string") out.add(o.field);
  return out;
}
