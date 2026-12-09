/**
 * Default transactional email templates. Seeded into `email_templates` (create-only) and editable in
 * the admin console. Placeholders use {{name}}; unknown placeholders render empty.
 * Every email states that TruckPilot Pro is an independent private company.
 */
export interface TemplateDef { subject: string; bodyText: string; description: string; variables: string[] }

const FOOTER = "\n\n—\nTruckPilot Pro is an independent private company. We are not affiliated with or endorsed by the U.S. Department of Transportation, FMCSA or any government agency.";

export const DEFAULT_EMAIL_TEMPLATES: Record<string, TemplateDef> = {
  verify_email: {
    description: "Sent at registration (and sign-in while unverified).",
    variables: ["name", "url"],
    subject: "Verify your email for TruckPilot Pro",
    bodyText: "Hi {{name}},\n\nPlease confirm your email address to activate your account:\n\n{{url}}\n\nThis link expires in 24 hours. If you didn't create an account, you can ignore this email." + FOOTER,
  },
  password_reset: {
    description: "Password reset link.",
    variables: ["name", "url"],
    subject: "Reset your TruckPilot Pro password",
    bodyText: "Hi {{name}},\n\nUse this link to reset your password. It expires in 30 minutes.\n\n{{url}}\n\nIf you did not request this, you can ignore this email." + FOOTER,
  },
  welcome: {
    description: "After the email address is verified.",
    variables: ["name", "dashboardUrl"],
    subject: "Welcome to TruckPilot Pro",
    bodyText: "Hi {{name}},\n\nYour account is ready. Your dashboard shows your checklist, documents and upcoming dates:\n\n{{dashboardUrl}}\n\nTruckPilot Pro helps you organize records and track tasks. It doesn't provide legal advice or guarantee audit outcomes." + FOOTER,
  },
  assessment_completed: {
    description: "Assessment results link (only sent when the visitor gave their email and consent).",
    variables: ["companyName", "resultsUrl"],
    subject: "Your preliminary compliance assessment for {{companyName}}",
    bodyText: "Here is the link to the preliminary assessment you completed:\n\n{{resultsUrl}}\n\nThe assessment is informational and based on public data and your answers. Items marked \"needs professional review\" should be confirmed with a qualified professional." + FOOTER,
  },
  onboarding_recovery: {
    description: "One reminder to finish an abandoned assessment (only with consent).",
    variables: ["resumeUrl"],
    subject: "Pick up your TruckPilot Pro assessment where you left off",
    bodyText: "You started a free compliance assessment but didn't finish. Your answers are saved for 30 days:\n\n{{resumeUrl}}\n\nWe'll only send this reminder once. You asked us to send it when you started the assessment." + FOOTER,
  },
  subscription_confirmed: {
    description: "First successful subscription payment.",
    variables: ["name", "planName", "amount", "interval", "billingUrl"],
    subject: "Your TruckPilot Pro {{planName}} subscription is active",
    bodyText: "Hi {{name}},\n\nThanks for subscribing. Your {{planName}} plan is now active.\n\nYou'll be charged {{amount}} every {{interval}} until you cancel. You can cancel anytime from your billing page; your plan stays active until the end of the period you've paid for:\n\n{{billingUrl}}" + FOOTER,
  },
  payment_receipt: {
    description: "Every successful payment.",
    variables: ["name", "amount", "description", "date", "invoiceUrl"],
    subject: "Receipt for your TruckPilot Pro payment ({{amount}})",
    bodyText: "Hi {{name}},\n\nWe received your payment of {{amount}} on {{date}} for {{description}}.\n\nView or download your invoice: {{invoiceUrl}}" + FOOTER,
  },
  payment_failed: {
    description: "A subscription payment failed.",
    variables: ["name", "amount", "billingUrl"],
    subject: "Action needed: your TruckPilot Pro payment didn't go through",
    bodyText: "Hi {{name}},\n\nWe couldn't process your payment of {{amount}}. Our payment processor will retry automatically. To avoid an interruption, please update your payment method:\n\n{{billingUrl}}" + FOOTER,
  },
  subscription_canceled: {
    description: "Subscription ended or set to cancel.",
    variables: ["name", "planName", "endDate", "billingUrl"],
    subject: "Your TruckPilot Pro subscription has been canceled",
    bodyText: "Hi {{name}},\n\nYour {{planName}} subscription is canceled. You keep access until {{endDate}} and won't be charged again.\n\nChanged your mind? You can resubscribe anytime: {{billingUrl}}" + FOOTER,
  },
  support_confirmation: {
    description: "Contact form / support request received.",
    variables: ["name", "reference"],
    subject: "We received your message (ref {{reference}})",
    bodyText: "Hi {{name}},\n\nThanks for reaching out. We received your message and will reply by email, usually within one business day. Your reference is {{reference}}." + FOOTER,
  },
  reminder_digest: {
    description: "Daily digest of upcoming and overdue dates (tasks, documents, renewals). Sent only on days something is on the reminder schedule.",
    variables: ["name", "companyName", "count", "items", "appUrl", "preferencesUrl"],
    subject: "{{count}} upcoming or overdue items for {{companyName}}",
    bodyText: "Hi {{name}},\n\nHere's what's coming up or past due for {{companyName}}:\n\n{{items}}\n\nOpen your compliance center to update or complete them:\n{{appUrl}}\n\nDates come from your rules checklist and the records you entered. Reminders are a convenience, not a guarantee; please keep your own calendar for critical deadlines.\n\nChange email preferences: {{preferencesUrl}}" + FOOTER,
  },
  support_ticket_reply: {
    description: "A support agent replied to a customer's ticket.",
    variables: ["name", "reference", "ticketUrl"],
    subject: "New reply on your support request ({{reference}})",
    bodyText: "Hi {{name}},\n\nOur team replied to your support request {{reference}}. Read and respond here:\n\n{{ticketUrl}}" + FOOTER,
  },
  document_quarantined: {
    description: "An uploaded file failed the malware scan.",
    variables: ["name", "documentTitle", "documentsUrl"],
    subject: "A file you uploaded was blocked by our malware scan",
    bodyText: "Hi {{name}},\n\nThe file you uploaded for \"{{documentTitle}}\" was flagged by our malware scan, so we blocked it and nobody can download it. If you think this is a mistake, scan the file on your device and upload a clean copy:\n\n{{documentsUrl}}" + FOOTER,
  },
  data_deletion_notice: {
    description: "Sent before an organization's data is permanently deleted (ended subscription past retention, or a deletion request).",
    variables: ["name", "organizationName", "deleteOn", "reason", "dataUrl"],
    subject: "Your TruckPilot Pro records for {{organizationName}} will be deleted on {{deleteOn}}",
    bodyText: "Hi {{name}},\n\n{{reason}} On {{deleteOn}} we will permanently delete the records, documents and files stored for {{organizationName}}. Billing records and security logs are kept as required for accounting and security.\n\nTo keep a copy, download your data export before then:\n\n{{dataUrl}}\n\nTo keep your account, renew your subscription or cancel the deletion request on the same page." + FOOTER,
  },
  weekly_digest: {
    description: "Monday list of tasks due within seven days.",
    variables: ["name", "companyName", "summary", "appUrl"],
    subject: "Deadlines this week for {{companyName}}",
    bodyText: "Hi {{name}},\n\n{{summary}}\n\nOpen your task list:\n\n{{appUrl}}\n\nThis is a reminder from your account, not a notice from a government agency." + FOOTER,
  },
  monthly_report: {
    description: "Monthly organizational summary. Not a compliance certificate.",
    variables: ["name", "companyName", "period", "summary", "reportUrl"],
    subject: "Your {{period}} TruckPilot Pro summary for {{companyName}}",
    bodyText: "Hi {{name}},\n\nHere is the organizational summary for {{companyName}} ({{period}}). It lists what is in your account. It is not a government certificate or a safety rating.\n\n{{summary}}\n\nOpen the summary:\n\n{{reportUrl}}" + FOOTER,
  },
  carrier_change: {
    description: "A public carrier record field changed.",
    variables: ["name", "companyName", "changes", "recordsUrl"],
    subject: "A public record for {{companyName}} changed",
    bodyText: "Hi {{name}},\n\nWe retrieved a newer public record for {{companyName}}. This is not a violation notice.\n\n{{changes}}\n\nCompare it with what you have on file:\n\n{{recordsUrl}}\n\nIf a public record is wrong, correct it with the agency that published it. FMCSA lets carriers update the MCS-150 directly, often at no charge." + FOOTER,
  },
  unfiled_documents: {
    description: "Reminder that forwarded documents are still in the inbox.",
    variables: ["name", "count", "inboxUrl"],
    subject: "You have {{count}} documents waiting to be filed",
    bodyText: "Hi {{name}},\n\n{{count}} forwarded documents are in your inbox. Open each one, choose who it belongs to, and set the category and expiration date:\n\n{{inboxUrl}}" + FOOTER,
  },
  application_submitted: {
    description: "A driver submitted an application.",
    variables: ["name", "applicantName", "applicationsUrl"],
    subject: "{{applicantName}} submitted a driver application",
    bodyText: "Hi {{name}},\n\n{{applicantName}} submitted an application. The form is a collection worksheet, not a reviewed legal employment application.\n\n{{applicationsUrl}}" + FOOTER,
  },
  data_deletion_completed: {
    description: "Confirms an organization's data was deleted.",
    variables: ["name", "organizationName"],
    subject: "Your TruckPilot Pro records for {{organizationName}} were deleted",
    bodyText: "Hi {{name}},\n\nAs scheduled, we deleted the records, documents and files stored for {{organizationName}}. Billing records and security logs are kept as required for accounting and security. Your user login still works for any other company you belong to." + FOOTER,
  },
};
