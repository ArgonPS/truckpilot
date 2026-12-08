# Routes and API

Most UI mutations use **Server Actions** (CSRF-protected by Next.js origin checks, typed, Zod
validated). REST route handlers exist where a non-browser client, a webhook, or a public
lookup needs them. All JSON errors use `{ "error": { "code": string, "message": string } }`.

## Page routes

### Public marketing — `src/app/(marketing)`
| Path | Page |
|---|---|
| `/` | Homepage (hero, DOT lookup, problems, dashboard preview, features, how it works, pricing, services, FAQ, CTA) |
| `/pricing` | Plans from DB, add-on pricing, billing terms |
| `/features` | Feature overview |
| `/dot-lookup` | USDOT lookup (Phase 2 live; Phase 1 uses mock provider, labelled test data) |
| `/assessment` | Free compliance assessment funnel (Phase 2) |
| `/owner-operators`, `/small-fleets`, `/new-trucking-companies` | Audience landing pages |
| `/safety-audit-preparation`, `/driver-qualification-files`, `/dot-compliance-training` | Topic landing pages |
| `/services`, `/services/[slug]` | Services marketplace (catalog public, purchase requires account) |
| `/about`, `/contact`, `/faq` | Company pages |
| `/resources`, `/resources/[slug]` | Blog / resources |
| `/lp/[slug]` | Reusable paid-search landing page template (Phase 2) |
| `/terms`, `/privacy`, `/refund-policy` | Legal (drafts, require legal review) |

### Auth — `src/app/(auth)`
`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/two-factor`,
`/invite/[token]`

### Customer app — `src/app/app` (requires session + org membership)
`/app` overview · `/app/compliance` · `/app/drivers`, `/app/drivers/[id]` · `/app/vehicles`,
`/app/vehicles/[id]` · `/app/documents` · `/app/calendar` · `/app/dot-monitoring` ·
`/app/audit-center` · `/app/academy` · `/app/services` · `/app/partners` · `/app/messages` ·
`/app/billing` · `/app/settings` (profile, organization, team, notifications, security) · `/app/help`

### Staff console — `src/app/admin` (requires platform role; super admin requires MFA)
`/admin` analytics overview · `/admin/customers`, `/admin/customers/[id]` · `/admin/plans` ·
`/admin/services` · `/admin/rules` · `/admin/content` (courses, blog, FAQs, announcements) ·
`/admin/partners` · `/admin/support` · `/admin/staff` · `/admin/audit-log` · `/admin/settings` ·
`/admin/funnel` (funnel + attribution) · `/admin/providers` (carrier provider health, imports) ·
`/admin/payments` (payments, refunds) · `/admin/email-templates`

The questionnaire, carrier confirmation, assessment submission, checkout, portal, plan change,
cancel/resume and refunds are Server Actions (`src/server/actions/onboarding.ts`, `billing.ts`).

## REST endpoints

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | none | Liveness + DB check |
| `ALL /api/auth/*` | — | Better Auth handler (sign-up, sign-in, verify, reset, 2FA, sessions) |
| `GET /api/carriers/lookup?usdot=` | none, rate-limited | Normalized carrier record with `source`, `retrievedAt`, `isTestData` |
| `GET /assessment/resume?token=` | signed token | Resume an unfinished assessment from the recovery email |
| `POST /api/consent` | none, rate-limited | Store cookie choice (`tp_consent`) and a consent record |
| `GET /api/tracking-config` | none | GTM/GA4/Ads IDs from admin settings (loaded only after consent) |
| `POST /api/cron/reconcile-billing` | `CRON_SECRET` bearer | Re-sync subscriptions with Stripe |
| `POST /api/cron/onboarding-recovery` | `CRON_SECRET` bearer | Send consented, one-time resume emails |
| `POST /api/contact` | none, rate-limited | Contact form |
| `GET /api/documents/[id]/download[?inline=1]` | `documents:read` (scoped) | Redirects to a 5-minute signed URL; 409 while scanning or quarantined |
| `POST /api/documents/upload` | `documents:write` + active subscription | Multipart upload; type sniffing, scan, new document or new version |
| `GET /api/files/[token]` | signed token | Local storage download (dev); S3 presigned URLs in production |
| `GET /api/reports/export/[kind]` | `reports:generate` | CSV export (tasks, drivers, vehicles, documents, maintenance) |
| `POST /api/cron/daily-compliance` | `CRON_SECRET` bearer | Regenerate tasks, mark overdue, send reminder emails |
| `POST /api/cron/scan-documents` | `CRON_SECRET` bearer | Process pending malware scans |
| `POST /api/webhooks/stripe` | Stripe signature | Idempotent payment sync |
| `GET /api/affiliate/[slug]/go` | optional session | Records click, redirects to partner |

## Server action modules (by domain)

`organizations` (create, update profile, invite member, change role, revoke) ·
`admin/plans` (create/update plan, entitlements) · `admin/services` (create/update service) ·
`admin/customers` (suspend/reinstate, assign specialist) · `drivers`, `vehicles`, `documents`,
`tasks`, `compliance`, `support`, `admin/rules`, `notifications` (Phase 3).

## Webhook idempotency

Every webhook is stored in `webhook_events` with unique `(provider, external_id)` **before**
processing. A duplicate delivery hits the unique constraint and returns `200` without
re-processing. Processing runs inside a transaction; failures mark the event `FAILED` and return
`500` so the provider retries.
