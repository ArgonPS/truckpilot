import type { ReadinessTaskStatus } from "./readiness";

export const TASK_STATUS_LABEL: Record<ReadinessTaskStatus, string> = {
  NOT_STARTED: "Not started", IN_PROGRESS: "In progress", AWAITING_DOCUMENTATION: "Awaiting documentation",
  AWAITING_CUSTOMER_CONFIRMATION: "Awaiting confirmation", UNDER_PROFESSIONAL_REVIEW: "Under review", COMPLETED: "Completed",
  OVERDUE: "Overdue", NOT_APPLICABLE: "Not applicable", APPLICABILITY_UNKNOWN: "Applicability unknown",
};

export const TASK_STATUS_VARIANT: Record<ReadinessTaskStatus, "secondary" | "accent" | "warning" | "success" | "destructive" | "outline"> = {
  NOT_STARTED: "secondary", IN_PROGRESS: "accent", AWAITING_DOCUMENTATION: "warning", AWAITING_CUSTOMER_CONFIRMATION: "warning",
  UNDER_PROFESSIONAL_REVIEW: "accent", COMPLETED: "success", OVERDUE: "destructive", NOT_APPLICABLE: "outline", APPLICABILITY_UNKNOWN: "warning",
};
