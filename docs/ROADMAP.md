# Roadmap

Ordered to reach paying customers fastest (spec §28) while keeping each phase shippable and tested.

## Phase 1 — Foundation and marketing website  ✅ complete
- [x] Repository scaffold: Next.js 16, TypeScript strict, Tailwind v4, Radix/shadcn-style UI
- [x] Full PostgreSQL schema + initial migration, append-only audit log trigger
- [x] Synthetic seed: roles/permissions, plans, services, candidate rules (inactive), FAQs, partners, demo org
- [x] Authentication: email/password, email verification, password reset, TOTP MFA
- [x] Organizations: create on sign-up, membership, RBAC guards, team invites
- [x] Design system: tokens, buttons, inputs, cards, badges, tables, dialogs, toasts, skeletons, empty states
- [x] Marketing site: all §6 pages, DB-driven pricing and services, legal drafts, independence disclaimer
- [x] Admin foundation: overview metrics, customers, plans editor, services editor, audit log, rules (read)
- [x] Customer app shell with sidebar and overview (real counts, empty states)
- [x] Tests: unit (permissions, readiness, money), integration (tenant isolation), Playwright smoke

### Phase 1 notes (completed 2026-12-08)
- Verified: lint, typecheck, production build; 40 unit/integration tests; 16 Playwright tests
  (registration + email verification, role permissions, admin price edit + audit, USDOT lookup
  states, axe WCAG A/AA on key pages, mobile layout).
- Customer-app modules beyond Overview/Settings show as disabled "Soon" items rather than
  placeholder pages; they are built in Phases 2–5.
- `/assessment` currently runs the USDOT lookup step; the questionnaire and assessment result are Phase 2.
- Carried into Phase 2: UTM/GCLID capture in `proxy.ts`, nonce CSP, shared (multi-instance) rate limiter,
  SES email adapter, Stripe adapter. Phase 3: Postgres RLS, S3 storage, malware scanning.
- Legal pages are drafts marked "pending legal review".

## Phase 2 — Acquisition and billing  ✅ complete (test mode, branch `phase-2`)
- [x] USDOT lookup provider chain: local census DB → FMCSA QCMobile → Socrata census, with admin-set
      order, kill switch, timeouts, retries, per-provider rate limit, circuit breaker, cache, lookup log
- [x] Local carrier DB (`carrier_records`) + `pnpm carriers:import` (full/incremental, staging table,
      min-ratio guard, keeps the previous dataset on failure)
- [x] Questionnaire with conditional steps, save-as-you-go, resume link (consented reminder email)
- [x] Preliminary assessment with provenance, "may apply / needs information" language, disclaimer
- [x] Registration keeps the assessment and pre-fills the organization (never overwrites confirmed values)
- [x] Stripe (test mode): hosted Checkout, Billing Portal, plan change, cancel/resume, refunds,
      verified idempotent webhooks, reconciliation cron, entitlements after confirmed payment only
- [x] Consent banner (Consent Mode v2), GTM/GA4/Ads loaded only after consent, UTM/GCLID first/last
      touch, funnel events stored in DB
- [x] Admin: funnel, attribution, provider health, payments/refunds, settings registry, email templates
- [x] Ten editable email templates (welcome, verification, assessment, subscription, receipt,
      failed payment, cancellation, password reset, support, onboarding recovery)
- [ ] `/lp/[slug]` landing templates (moved to Phase 4 with marketing analytics)

### Phase 2 notes
- Live carrier connectivity and live Stripe API calls could not be exercised from the build sandbox
  (outbound blocked). Both are covered by contract tests with recorded/fake responses; verify from a
  US environment with real test credentials before launch.
- Without a carrier provider, production falls back to manual entry. The mock never runs in production.

## Phase 3 — Core SaaS  ✅ complete (test mode, branch `phase-3`)
- [x] Customer dashboard with quick start, upcoming items, access banner (grace / read-only / choose plan)
- [x] Rules workflow: draft → submit for review → approve → activate, versioned, dry-run preview per org;
      all rules still inactive pending professional review
- [x] Task engine: tasks from profile answers, drivers, vehicles and document expirations; recurring
      tasks, anchor dates, evidence, comments, activity, assignment, custom tasks
- [x] Drivers + DQ file checklist, vehicles/trailers, assignments, maintenance and inspections
- [x] Document vault: drag-and-drop upload, magic-byte type check (PDF/PNG/JPG/WEBP/HEIC, 25 MB),
      malware scan gate, versions, PDF/image preview, 5-minute signed URLs, search/filters, links
      to drivers/vehicles/tasks, local storage (dev) and S3 SSE-KMS (prod)
- [x] Compliance calendar (month grid + agenda), reminder emails with per-user settings and dedupe
- [x] Reports with CSV exports; support tickets (customer + staff console)
- [x] Seven `/lp/[slug]` Google Ads landing pages (only built features, purchasable plans, assessment CTA)
- [x] Billing: entitlements only after verified payment, out-of-order webhook handling, configurable
      grace, no indefinite unpaid access, read-only retention after cancellation, deduplicated conversions
- [x] SES email provider, error monitoring hook, Dockerfile, AWS deployment guide, launch checklist

### Phase 3 notes
- Not done: Postgres RLS (tenancy is enforced in the service layer and covered by isolation tests),
  automatic purge after the retention window, automated per-vehicle billing (limits warn only),
  UI for fleet-manager driver/vehicle scoping, data export self-service.
- Uploads go through the app server (validated and scanned there), not direct presigned S3 uploads.

## Phase 4 — Retention and monetization
Training academy (CMS, quizzes, certificates) · services marketplace checkout + order workflow · affiliate marketplace with tracking · business analytics (MRR, churn, LTV, ROAS).

## Phase 5 — Managed compliance
Specialist console and assignments · document reviews · audit preparation packages (export) ·
partner fulfilment · monthly compliance reports.

## Phase 6 — Advanced automation
AI document extraction (human-confirmed) · advanced carrier monitoring · AI help assistant (grounded,
escalates) · SMS (consent) · PWA · advanced marketing analytics.

## Dependencies that block launch (owner actions)

| Dependency | Needed for | Owner |
|---|---|---|
| FMCSA QCMobile webKey | Authority, insurance and safety fields | You (free registration with Login.gov) |
| Census import schedule (US-hosted job) | Primary USDOT source | You (infra) |
| Stripe account (test then live) | Billing | You |
| AWS account (ECS, RDS, S3, SES, WAF) | Hosting | You |
| Malware scanning choice (GuardDuty or ClamAV) | Document uploads | You (infra) |
| Domain + brand name confirmation | Marketing, email | You |
| Compliance professional | Rule validation, course review, managed services | You |
| Attorney review | Terms, privacy, refund policy, disclaimers, affiliate/insurance referral rules | You |
| Google Ads / GA4 / GTM accounts | Conversion tracking | You |
