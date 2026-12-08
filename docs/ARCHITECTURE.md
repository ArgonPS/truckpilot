# TruckPilot Pro Architecture

## 1. Shape of the system

TruckPilot Pro is a **modular monolith**: one Next.js 16 (App Router) application that serves
the marketing site, the customer app, the staff/admin app and the REST/webhook endpoints,
backed by one PostgreSQL database. Background work runs in a separate worker process built
from the same codebase. No microservices in the MVP. Module boundaries are enforced by
folder structure and import rules so a module can be extracted later.

```
                 ┌───────────────────────── Next.js app (Node runtime) ─────────────────────────┐
 Browser ──CDN──▶│  (marketing)   (auth)   app/(customer)   admin/(staff)   api/*  webhooks/*  │
                 │        │            │           │                 │           │            │
                 │        └──── Server Components / Server Actions / Route Handlers ──────────┐ │
                 │                                   │                                        │ │
                 │                       src/server/modules/*  (domain services)              │ │
                 │                                   │                                        │ │
                 │   src/server/auth (session, RBAC, tenant context)   src/server/db (Prisma) │ │
                 │                                   │                                        │ │
                 │                 src/server/providers/* (FMCSA, payments, email, storage)   │ │
                 └───────────────────────────────────┼────────────────────────────────────────┘ │
                                                     ▼                                          │
                            PostgreSQL ◀── worker (jobs: reminders, carrier sync, scans) ◀── SQS/DB queue
                            S3 (private) · SES · Stripe · FMCSA QCMobile
```

## 2. Source layout

```
src/
  app/
    (marketing)/          public website, SEO landing pages, legal pages
    (auth)/               login, register, verify email, reset password, MFA
    app/                  customer dashboard (tenant-scoped)        → /app/*
    admin/                staff + super-admin console                → /admin/*
    api/                  REST endpoints, auth handler, health, webhooks
  components/
    ui/                   design-system primitives (shadcn/ui style, Radix based)
    marketing/            marketing sections
    app/                  dashboard shell, tables, empty states
  config/                 brand + navigation (no business prices here)
  lib/                    framework-agnostic helpers (format, cn, validation schemas)
  server/
    auth/                 Better Auth config, session helpers, permissions, guards
    db/                   Prisma client, tenant-scoped access helpers
    audit/                append-only audit log writer
    modules/              domain services: organizations, plans, services, carriers,
                          compliance, drivers, vehicles, documents, billing, support,
                          notifications, content, analytics
    providers/            integration adapters behind interfaces
      fmcsa/              CarrierDataProvider: mock | qcmobile
      payments/           PaymentProvider: disabled | stripe
      email/              EmailProvider: console | ses
      storage/            StorageProvider: local | s3
    jobs/                 job queue + handlers (worker entrypoint in scripts/worker.ts)
  generated/prisma        generated Prisma client (do not edit)
prisma/                   schema, migrations, seed
tests/                    unit (vitest), integration (vitest + DB), e2e (Playwright)
```

Rules:
- `app/**` may import `server/modules/*` and `server/auth/*`; it must not import Prisma directly
  except through module services (keeps authorization in one place).
- `server/modules/*` never import from `app/**` or React.
- Providers are only reached through their interface + factory (`getXProvider()`), chosen by env.

## 3. Request flow and authorization

1. `src/proxy.ts` (Next 16's renamed middleware) does cheap, optimistic checks only: redirects
   anonymous users away from `/app` and `/admin` when no session cookie exists, captures UTM/GCLID
   into a first-party cookie, sets security headers. It is **not** an authorization layer.
2. Every server entry point (page, action, route handler) calls a guard:
   - `requireUser()` – valid session, verified email, active account.
   - `requireOrgContext(permission?)` – resolves the active organization membership for the
     user, loads role permissions + explicit grants, asserts the permission. Returns a
     `TenantContext { userId, organizationId, role, permissions }`.
   - `requireStaff(permission)` – platform role check (support, specialist, super admin);
     super-admin actions additionally require MFA enabled on the account.
3. Domain services take the `TenantContext` as their first argument and always filter on
   `organizationId` from the context, never from client input.
4. Sensitive mutations write an `audit_logs` row in the same transaction.

## 4. Key design decisions

| Decision | Choice | Why |
|---|---|---|
| Framework | Next.js 16 App Router, Node runtime | One deployable for web, API and SSR. |
| Cache Components | **Off** for MVP | Nearly every route is a per-request tenant read; the classic dynamic model is simpler to reason about for authorization. Revisit for marketing pages. |
| Auth | Better Auth (self-hosted, Prisma adapter) | Email verification, password reset, TOTP 2FA, secure cookie sessions stored in our DB, no per-MAU fee. Sessions are revocable server-side. |
| RBAC | DB-backed roles → permissions, plus per-member explicit grants | Admin can audit/adjust; code checks permission keys, never role names. |
| Tenancy | Shared schema, `organization_id` on every tenant row, enforced in service layer | Scales to thousands of small tenants cheaply. Postgres RLS planned as defense in depth (see SECURITY.md). |
| Money | Integer cents, append-only payment ledger | Reconciliation and auditability. |
| Business config | Plans, prices, services, rules, reminders in DB, editable in admin | Spec requires no hardcoded pricing or legal deadlines. |
| Integrations | Interface + factory, env-selected, mock implementations clearly flagged `isTestData` | Replaceable providers, honest UI when not configured. |
| Jobs | `jobs` table queue in dev; SQS + worker in production behind the same interface | No infra needed locally; dedupe keys prevent duplicate work. |

## 5. External integrations

| Integration | Purpose | Status in code | Needs |
|---|---|---|---|
| Local census DB (`carrier_records`) | Primary USDOT lookup | ✅ Phase 2, `pnpm carriers:import` | US-hosted import job |
| FMCSA QCMobile API | Authority, insurance, safety fields | ✅ adapter Phase 2 | FMCSA webKey |
| data.transportation.gov (Socrata) | Live census fallback | ✅ adapter Phase 2 | App token (optional) |
| Stripe | Hosted Checkout, subscriptions, invoices, refunds, webhooks | ✅ adapter Phase 2 (test mode) | Test keys, price IDs, webhook secret |
| Amazon SES | Transactional email | ✅ Phase 3 SESv2 adapter (`EMAIL_PROVIDER=ses`); console in dev | Verified domain, production access |
| Amazon S3 | Private document storage | ✅ Phase 3 S3 adapter (SSE-KMS, presigned GET); local disk in dev | Bucket, KMS key, IAM role |
| Malware scanning | Upload scanning | ✅ Phase 3: dev (EICAR), ClamAV (clamd TCP), GuardDuty tag reader | Infra |
| Google Ads / GA4 / GTM | Conversion tracking | Consent-gated loader, Phase 2 | Container/measurement IDs |
| SMS (optional) | Reminders | Phase 6 | Provider + A2P 10DLC registration |
| Error monitoring | Sentry or equivalent | ✅ Phase 3 `reportError` + `onRequestError` (JSON logs, optional Sentry) | DSN (optional) |

## 6. Background jobs

Job types (all idempotent, keyed by `dedupe_key`):
`notifications.dispatch`, `reminders.scan` (daily), `carrier.sync` (weekly per org),
`compliance.regenerate` (on profile change), `documents.scan`, `billing.reconcile` (daily).

## 7. Environments

`development` (local Postgres, mock providers) → `staging` (real test-mode Stripe, sandbox SES,
mock or live FMCSA) → `production`. Live charges require `STRIPE_LIVE_PAYMENTS_ENABLED=true` **and**
the admin setting `payments.live_mode_enabled`; both default off. See DEPLOYMENT.md.

## 8. Phase 2 building blocks

- **Carrier lookup chain** (`src/server/modules/carriers.ts`): providers enabled by `CARRIER_PROVIDERS`
  are tried in the admin-set order. Each has a timeout, retry on timeout/upstream error, an in-memory
  rate limit and circuit breaker, and every attempt is logged in `carrier_lookup_logs`. `not_found`
  moves to the next provider; if none answers, the UI offers manual entry. Test-data snapshots are
  never served in production.
- **Settings registry** (`src/server/settings`): typed (Zod) admin-editable settings with defaults, a
  30-second cache and audited updates: provider order/kill switch/tuning, feature flags, tracking IDs,
  questionnaire options, plan suggestion and the assessment topic map (a small condition DSL).
- **Funnel** (`onboarding.ts`, `assessment.ts`, `funnel.ts`): anonymous session cookie `tp_onb`,
  pure `buildAssessmentResult`, funnel events with dedupe keys, first/last-touch attribution.
- **Billing** (`billing.ts`, `stripe-webhooks.ts`): Checkout creates an INCOMPLETE subscription and a
  payment authorization record; only verified webhooks activate it. Entitlements come from the plan
  and the subscription status (ACTIVE, TRIALING, PAST_DUE).

## 9. Phase 3 building blocks

- **Access model** (`billing.ts → getEntitlements`): features come from the plan; `access.canWrite`
  is true only for ACTIVE/TRIALING subscriptions, PAST_DUE inside the admin-set grace, or a missed
  renewal inside a short tolerance. Otherwise the account is read-only (data visible and downloadable
  during the retention window) and `AccessBanner` explains why. Pages gate writes with
  `permission && access.canWrite && feature`.
- **Compliance engine** (`src/server/compliance`, `tasks.ts`): three task sources, each idempotent by
  `source_ref`: `rule` (active, approved rule versions evaluated against `compliance_facts`; unknown
  facts give `APPLICABILITY_UNKNOWN` and no task), `record` (expirations and due dates on drivers,
  vehicles, inspections and documents) and `custom`. `syncOrganizationTasks` runs on every relevant
  change and daily; recurring tasks roll forward on completion.
- **Rules workflow** (`rules-admin.ts`, Admin → Rules): new version (draft) → submit for review →
  approve (needs `admin:rules:approve`, records reviewer and notes) → activate/deactivate, all audited,
  with a dry-run preview against any organization. Rules are global; nothing is active by default.
- **Documents** (`documents.ts`, `providers/storage`, `providers/scanning`): upload through the app
  (magic-byte sniffing, 25 MB), version record `PENDING` → scan → `CLEAN` or `QUARANTINED`; only clean
  versions are downloadable, through 5-minute signed URLs. Tenant scope on every query.
- **Reminders** (`reminders.ts`): daily job builds due/overdue digests per user from task deadlines
  and the org's reminder schedule setting, honours notification preferences, dedupes per item/day.
- **Support** (`support.ts`): tickets with customer/staff messages, internal notes hidden from
  customers, email notifications both ways.
- **Landing pages** (`src/content/ad-landing-pages.ts`, `/lp/[slug]`): copy is static, but pricing
  comes from the DB (purchasable plans only) and feature lists come only from built features.
- **Scope** (`scope.ts`): driver users see their own driver record; fleet managers may be limited to
  specific drivers/vehicles. Id lookups are combined with the scope under `AND`, so a direct id
  cannot escape it.
