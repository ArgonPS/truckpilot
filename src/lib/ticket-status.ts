export const TICKET_STATUS: Record<string, { label: string; variant: "accent" | "warning" | "success" | "secondary" | "destructive" }> = {
  OPEN: { label: "Open", variant: "accent" },
  PENDING_STAFF: { label: "Waiting on support", variant: "accent" },
  PENDING_CUSTOMER: { label: "Waiting on you", variant: "warning" },
  ESCALATED: { label: "Escalated", variant: "destructive" },
  RESOLVED: { label: "Resolved", variant: "success" },
  CLOSED: { label: "Closed", variant: "secondary" },
};
