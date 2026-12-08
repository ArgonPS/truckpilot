# TruckPilot Pro: handoff guide (for Cursor and any AI coding agent)

Start here. This file explains what the app is, how it is built, how to run it, what is done, what is
left and the rules any change must follow. Deeper detail lives in the other files in `docs/`.

> **Status (2026-12-08):** Phases 1–4 are complete and merged into `main` (PR #3). Nothing is deployed.
> Live payments are off. All compliance rules are inactive, pending professional review.
> The unmerged branch `render-deploy` holds a proposed Render deployment (see §8).

---

## 1. What the product is

TruckPilot Pro is a **self-service compliance SaaS for U.S. owner-operators and small trucking fleets**.
It helps them keep track of their DOT obligations, drivers, vehicles, documents, deadlines and training.

- **Public website (marketing).** Feature, pricing and FAQ pages, plus a free USDOT lookup and assessment
  funnel (`/assessment`) and Google Ads landing pages (`/lp/[slug]`).
- **Customer app (`/app/*`).** This is tenant-scoped: each company is an *organization*. It includes:
  - a dashboard, compliance tasks and a calendar
  - drivers (with their driver qualification checklist) and vehicles
  - a document vault with upload, malware scan, versions and preview
  - reports and CSV exports, plus CSV import of drivers and vehicles
  - a training academy (courses, quizzes and completion records) and downloadable PDF templates
  - an audit preparation workspace that produces a ZIP package
  - a partner marketplace, a help center with an AI help assistant, and billing
- **Staff console (`/admin/*`)**, for staff and the super admin. It manages:
  - customers, plans and prices, and settings
  - rules (a versioned review workflow), courses, templates and help articles (knowledge)
  - partners, email templates, payments and refunds
  - the sign-up funnel, attribution and provider health
  - the audit log and support tickets
- **Business model (owner decision).** Fully automated and self-service. There are no human compliance
  specialists. The "Managed" plan is removed or hidden and must never become purchasable without the
  owner's explicit OK.

The full product specification is in `docs/PRODUCT_SPEC.md`. Phase history is in `docs/ROADMAP.md`.

## 2. Tech stack (versions matter; these are newer than most training data)

| Piece | Version / notes |
|---|---|
| Next.js | **16** App Router, Node runtime. Middleware lives in **`src/proxy.ts`** (renamed in v16). `cacheComponents` is deliberately **off**. Before using an unfamiliar API, read the docs in `node_modules/next/dist/docs/`. |
| React | 19 |
| TypeScript | strict |
| Database | PostgreSQL 16 |
| ORM | **Prisma 7**. The client is generated to `src/generated/prisma`; import it from `@/generated/prisma/client`. The datasource URL is in `prisma.config.ts`. It uses the `@prisma/adapter-pg` driver adapter. |
| Auth | **Better Auth 1.7** (`src/server/auth/auth.ts`): email and password, required email verification, TOTP 2FA, rate limits stored in the database. Do not rename the fields on the `User`, `Session`, `Account`, `Verification`, `TwoFactor` and `RateLimit` models; Better Auth relies on them. |
| Styling | **Tailwind v4**. Design tokens are in `src/app/globals.css`. UI primitives in `src/components/ui` are hand-written in shadcn style on top of Radix. |
| Forms / validation | react-hook-form and Zod 4 |
| Payments | Stripe (test mode only) |
| Email / files | Amazon SES, Amazon S3 (with a local console/disk fallback in development) |
| AI | Anthropic SDK; optional and off by default (`AI_PROVIDER=disabled`) |
| Tests | Vitest (unit and integration) and Playwright (end-to-end, plus axe accessibility checks) |
| Package manager | **pnpm 10** on Node 22 |

## 3. Running it locally

You need Node 22, pnpm 10, and Docker (or a local PostgreSQL 16).

```bash
cp .env.example .env               # do this BEFORE install so the Prisma client generates
# edit .env: set BETTER_AUTH_SECRET (openssl rand -base64 32); add ADMIN_MFA_OPTIONAL=true for local work
pnpm install
docker compose up -d db            # Postgres 16 on :5432; also creates the truckpilot_test database
pnpm db:deploy && pnpm db:seed     # migrations + synthetic demo data
pnpm dev                           # http://localhost:3000
```

**Demo logins.** These are synthetic and local only. The password for all of them is `DemoPass!2026`.

| Email | Role |
|---|---|
| owner@example.com | Owner, Example Freight Lines (Professional plan) |
| fleet@example.com | Fleet manager, Example Freight Lines |
| owner2@example.com | Owner, Sample Regional Transport (Starter) |
| admin@example.com | Super admin |
| support@example.com | Support agent |
| reviewer@example.com | Content reviewer |

**Development behaviour:**
- **Emails** (verification, password reset and others) are printed to the dev server console and written
  to `.storage/dev-outbox.jsonl`.
- **Uploaded documents** go to `.storage/`. The dev malware scanner flags only the EICAR test string.
- **Mock USDOT numbers:**

  | Number | Result |
  |---|---|
  | `1000001`–`1000004` | Found, badged TEST DATA |
  | `1000999` | Simulated outage |
  | Anything else | Not found |

## 4. Commands

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm lint` / `pnpm typecheck` | ESLint, `next typegen && tsc --noEmit` |
| `pnpm test` | Unit and integration tests. Needs `TEST_DATABASE_URL`, and the database name **must end in `_test`**. |
| `pnpm test:e2e` | Playwright. Needs `pnpm dev` running against the seeded dev database, with `AUTH_RATE_LIMIT=off` set. |
| `pnpm db:migrate` | Creates a new migration (`prisma migrate dev`) |
| `pnpm db:deploy` | Applies migrations |
| `pnpm db:seed` | Seeds data. `SEED_DEMO=false` seeds reference data only, for production. |
| `pnpm carriers:import` | Imports the FMCSA company census into `carrier_records` (see `docs/DEPLOYMENT.md` §7) |

**Never run `pnpm db:reset` or `prisma migrate reset` without the owner's OK.**

Run lint, typecheck and tests after every change. CI (`.github/workflows/ci.yml`) runs on each PR, in this
order: lint, typecheck, migrate and seed, tests, build, Playwright.

## 5. How the code is organized

```
src/
  proxy.ts                 Next 16 middleware: cheap redirects, UTM/GCLID capture, security headers (NOT auth)
  app/
    (marketing)/           public site, legal pages, /assessment, /dot-lookup, /lp/[slug]
    (auth)/                login, register, verify-email, reset, two-factor, invite
    app/                   customer app  → /app/*
    admin/                 staff console → /admin/*
    onboarding/            post-signup onboarding
    api/                   REST: auth, carriers, documents, files, reports, import, cron/*, webhooks/*, health
  components/ui            design-system primitives
  config/                  brand, navigation, features.ts (the built-feature catalogue that drives pricing)
  content/                 static copy (e.g. ad landing pages)
  lib/                     framework-free helpers (format, cn, zod schemas)
  server/
    auth/                  Better Auth config, session, permissions, guards (requireUser/OrgContext/Staff)
    db/                    Prisma client
    audit/                 writeAuditLog (append-only)
    settings/              typed admin-editable settings registry (Zod, 30 s cache, audited)
    compliance/            rule evaluation engine
    modules/               domain services: billing, tasks, documents, fleet, academy, audit-prep,
                           partners, knowledge, ai-support, document-ai, retention, reminders, support, …
    providers/             integrations behind interfaces, selected by env:
      fmcsa/               local_census | fmcsa_qc_mobile | socrata_census | mock (never in prod)
      payments/            disabled | stripe
      email/               console (dev only) | ses
      storage/             local (dev only) | s3
      scanning/            dev | clamav | guardduty
      ai/                  disabled | anthropic
  generated/prisma         generated client (do not edit)
prisma/                    schema.prisma, migrations/, seed.ts, seed-data/
scripts/                   carrier census import, test DB init
tests/                     unit/, integration/ (real Postgres), e2e/ (Playwright), fixtures/
docs/                      see §10
```

### Request flow and authorization (the most important pattern)
1. `src/proxy.ts` only does optimistic redirects. **It is not security.**
2. **Every** page, server action and route handler calls one of these guards:
   - `requireUser()`
   - `requireOrgContext(permission)`, which returns a `TenantContext` with `userId`, `organizationId`, `role` and `permissions`
   - `requireStaff(permission)`; super-admin actions also need 2FA
3. Domain services in `src/server/modules/*` take that context as their first argument and **always filter
   on `ctx.organizationId`**, never on an organization ID supplied by the client. Driver users and limited
   fleet managers are further restricted by `scope.ts`.
4. Code checks **permission keys** (for example `admin:rules:approve`), never role names.
5. Sensitive and admin mutations call `writeAuditLog` inside the same transaction. The `audit_logs` table is
   append-only, enforced by a database trigger.

### Key subsystems

**Billing** (`billing.ts`, `stripe-webhooks.ts`, `fleet-billing.ts`)
- Checkout creates an INCOMPLETE subscription; only a verified webhook activates it.
- Entitlements come from the plan plus the subscription status.
- Failed payments get a grace period. After that, or after cancellation, the account becomes read-only
  for a retention window.
- Per-unit add-ons cover extra vehicles and drivers.
- Live mode needs **both** `STRIPE_LIVE_PAYMENTS_ENABLED=true` and the admin setting `payments.live_mode_enabled`.

**Compliance engine** (`server/compliance`, `tasks.ts`)
- Tasks come from three sources:
  - *rule*: active, approved rule versions evaluated against company facts
  - *record*: expiry dates on drivers, vehicles and documents
  - *custom*: tasks people create
- An unknown fact gives `APPLICABILITY_UNKNOWN`, never a violation.
- Rules go through a workflow: draft → review → approve → activate. All of it is audited, and every rule is
  currently inactive.

**Documents** (`documents.ts`)
- On upload the app checks the real file type from its contents, caps size at 25 MB and stores the file as
  PENDING.
- A scan then marks it CLEAN or QUARANTINED. Only clean files can be downloaded, through signed URLs that
  expire after 5 minutes.

**Carrier lookup** (`carriers.ts`)
- Providers are tried in the order an admin sets.
- Each has timeouts, retries, a circuit breaker and a cache, and every lookup is logged.
- If nothing answers, the user enters the details manually.

**Cron jobs.** These are `POST /api/cron/*` endpoints protected by `Authorization: Bearer $CRON_SECRET`:
- `daily-compliance`
- `scan-documents`
- `reconcile-billing`
- `document-ai`
- `retention`
- `onboarding-recovery`

Schedules are in `docs/DEPLOYMENT.md` §5.

**Settings** (`server/settings`): admin-editable, typed configuration. Feature flags, provider order,
tracking IDs and similar live here instead of in code.

## 6. Rules every change must follow (from `CLAUDE.md`, the project's agent instructions)

**Authorization and audit**
- **Authorization:** see §5. Every entry point needs a guard, and every query is tenant-filtered.
- **Audit:** sensitive and admin mutations call `writeAuditLog` in the same transaction.

**Business and regulatory content**
- **No hardcoded business config:** prices, plan features, services, reminder schedules and compliance
  rules belong in the database and are editable in the admin console. Money is stored as **integer cents**.
- **Regulatory content:** never hardcode legal requirements. Rules are versioned in
  `compliance_rule_versions` and are seeded inactive with status `PENDING_PROFESSIONAL_REVIEW`.
- **Honesty:**
  - No fabricated reviews, stats or endorsements.
  - Always show the independence notice (not affiliated with DOT or FMCSA).
  - Show private fees separately from government fees, and mention free official options.
  - Readiness means "checklist completion", never a rating.

**Integrations**
- Every integration sits behind a provider interface. Mock data is flagged `isTestData` and badged in the
  UI. Production never falls back to a mock.

**Safety gates.** None of these happen without explicit owner authorization:
- deploying
- enabling live payments
- activating compliance rules
- making regulated services available
- making the Managed plan purchasable

**Data**
- Seeds use `example.com` emails and fictitious USDOT numbers 1000001–1000005.
- Never collect Social Security numbers.
- Never send driver, financial or document data to ad platforms.

**Next.js 16**
- This is not the Next.js most models know. Check `node_modules/next/dist/docs/` and heed deprecation
  notices (also see `AGENTS.md`).

## 7. What's done and what's left

**Done (Phases 1–4):** everything in §1, with unit, integration and E2E tests. See `docs/ROADMAP.md` for
the itemized list.

**Known gaps:**
- No Postgres row-level security yet. Tenancy is enforced in the service layer and covered by isolation tests.
- Uploads go through the app server; there are no direct-to-S3 uploads.
- Live Stripe and live FMCSA calls are not yet verified from a real US environment.

**Phase 5 ideas:**
- business analytics (MRR, churn, LTV, ROAS)
- SMS reminders
- a PWA, so drivers can upload offline
- direct-to-S3 uploads and row-level security
- FMCSA change alerts

**Owner actions that block launch** (full list in `docs/LAUNCH_CHECKLIST.md`):
- the domain (truckpilotpro.com) and DNS
- a hosting account
- a Stripe account (test mode first)
- an FMCSA QCMobile webKey (free, via Login.gov)
- the email sending domain
- a compliance professional to review rules and courses
- an attorney to review the legal pages
- an optional Anthropic API key for the AI features

## 8. Deployment: current state

Two plans exist:

1. **`docs/DEPLOYMENT.md` (on `main`): full AWS.** ECS Fargate, RDS Multi-AZ, S3, SES, WAF and
   EventBridge. It is robust but costs roughly a few hundred dollars a month, and it is complex to run.
2. **Branch `render-deploy` (not merged yet): Render plus a little AWS.**
   - Render runs the app (from `Dockerfile`), Postgres and six cron jobs, all defined in `render.yaml`.
   - AWS keeps only S3, GuardDuty scanning and SES, set up from `infra/aws-files-email.yaml`.
   - The branch also adds `scripts/make-super-admin.ts` and `scripts/cron-call.mjs`.
   - Its estimate is about $55–60 a month.
   - The step-by-step guide is in `docs/DEPLOY_RENDER.md` on that branch.

   **To use it:** review the branch, open a PR into `main`, let CI pass, merge, then follow `DEPLOY_RENDER.md`.

A third option was discussed but not built: no AWS at all. It would use Cloudflare R2 for storage
(S3-compatible) and Resend or Postmark for email. It needs two small code changes:
- an optional S3 endpoint setting in `src/server/providers/storage/index.ts`, so R2 can be used
- a new email provider in `src/server/providers/email/index.ts`

The production code already refuses console email, local storage and the dev scanner, so a no-AWS setup
also needs ClamAV (a `clamav/clamav` container) with `MALWARE_SCANNER=clamav`.

**Production environment variables:** see `.env.example` and `docs/DEPLOYMENT.md` §3. **Never** set any of
these in production:
- `AUTH_RATE_LIMIT=off`
- `ADMIN_MFA_OPTIONAL=true`
- `ALLOW_LOCAL_STORAGE_IN_PRODUCTION=true`
- `FMCSA_PROVIDER=mock`

**First run in production:**
1. Run `SEED_DEMO=false pnpm db:seed` (reference data only; **never** the demo seed).
2. Sign up with your own account.
3. Promote it to super admin. On the Render branch that is `tsx scripts/make-super-admin.ts <email>`.
4. Enroll in 2FA.

## 9. Working on this repo with Cursor

- `.cursor/rules/truckpilot.mdc` is always applied and summarizes §5–6. `AGENTS.md` is also read by Cursor.
  `CLAUDE.md` holds the same rules for Claude Code.
- Prisma agent skills are installed in `.agents/skills`, `.claude/skills` and `.windsurf/skills` (pinned in
  `skills-lock.json`). Ask Cursor to read the relevant `SKILL.md` when working on Prisma.
- Branches: `main` is the default. Work on a feature branch and open a PR; CI must pass before merging.
- When a schema change is needed:
  1. Edit `prisma/schema.prisma`.
  2. Run `pnpm db:migrate --name <change>`.
  3. Commit the new migration folder.
  4. Update the seed if reference data changes.
- Tests to copy when adding something:
  - tenant isolation: `tests/integration/tenant-isolation.test.ts`
  - permissions: `tests/unit/permissions.test.ts`
  - E2E helpers: `tests/e2e/helpers.ts`

**A good first prompt for Cursor:**
> Read docs/CURSOR_HANDOFF.md, CLAUDE.md, AGENTS.md and docs/ARCHITECTURE.md. Then run the app locally
> (section 3), run lint/typecheck/tests, and tell me what passes before changing anything.

## 10. Documentation index

| File | Contents |
|---|---|
| `docs/PRODUCT_SPEC.md` | Product specification digest (source of truth for features) |
| `docs/ARCHITECTURE.md` | Modules, request flow, design decisions, integrations |
| `docs/DATABASE.md` | Schema conventions and entity groups |
| `docs/API.md` | Page routes, REST endpoints, webhooks |
| `docs/SECURITY.md` | Security controls and their status |
| `docs/REGULATORY_RULES.md` | Rule model and the candidate rule catalogue (pending review) |
| `docs/DEPLOYMENT.md` | Local setup, AWS production target, env vars, crons, Stripe, backups |
| `docs/LAUNCH_CHECKLIST.md` | Everything needed before going live, owner items marked |
| `docs/ROADMAP.md` | Phases, what's done, what's next, owner dependencies |
| `CLAUDE.md` / `AGENTS.md` | Agent conventions |
