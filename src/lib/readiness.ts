/**
 * Compliance readiness = completed applicable tasks / applicable tasks.
 * This is a checklist-completion indicator only. It is NOT a government safety rating
 * and does not certify legal compliance.
 */
export type ReadinessTaskStatus =
  | "NOT_STARTED" | "IN_PROGRESS" | "AWAITING_DOCUMENTATION" | "AWAITING_CUSTOMER_CONFIRMATION"
  | "UNDER_PROFESSIONAL_REVIEW" | "COMPLETED" | "OVERDUE" | "NOT_APPLICABLE" | "APPLICABILITY_UNKNOWN";

export interface Readiness {
  percent: number | null; // null when nothing applicable yet
  completed: number;
  applicable: number;
  unknown: number;
}

export function computeReadiness(statuses: readonly ReadinessTaskStatus[]): Readiness {
  let completed = 0;
  let applicable = 0;
  let unknown = 0;
  for (const s of statuses) {
    if (s === "NOT_APPLICABLE") continue;
    if (s === "APPLICABILITY_UNKNOWN") {
      unknown++;
      continue;
    }
    applicable++;
    if (s === "COMPLETED") completed++;
  }
  return { percent: applicable === 0 ? null : Math.round((completed / applicable) * 100), completed, applicable, unknown };
}
