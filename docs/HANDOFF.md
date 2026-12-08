# TruckPilot Pro: handoff guide (for any developer or AI coding tool)

Read this first, then `CLAUDE.md` (rules) and the doc for the area you touch. As of 2026-12-08.

## 1. What the product is

TruckPilot Pro (truckpilotpro.com) is a **self-service subscription SaaS** that helps US trucking
owner-operators and small fleets keep FMCSA/DOT paperwork organised. It is software only: no compliance
specialists, no manual document reviews, no managed plan. It is not a government agency and never claims
to be. Product source of truth: `docs/PRODUCT_SPEC.md`; roadmap: `docs/ROADMAP.md`.

Main areas (customer app under `/app`):
- Company profile + public carrier record lookup (USDOT), drivers, vehicles, documents with versions
- Compliance tasks and calendar from **admin-managed rules** (all seeded inactive, pending professional review)
- Training academy (courses, quizzes, completion records with a public verify link)
- Audit preparation workspace + one-click ZIP package; printable PDF templates
- Optional AI document suggestions (type + expiry dates; the user must confirm) and an AI help assistant
  that only answers from verified help articles
- Partner marketplace (insurance, factoring, fuel cards, ELD, drug testing) with click/postback tracking
- Billing via Stripe Checkout (test mode only), fleet-size limits and per-unit add-ons
- Data export, scheduled deletion and automatic retention purges; team roles and per-member access
- Staff console under `/admin`: plans, rules, academy, templates, help center, partners, customers,
  support, settings, audit log, funnel

## 2. Stack (versions matter)

Next.js 16.5 (App Router, Turbopack, middleware is `src/proxy.ts`, `cacheComponents` off) · React 19 ·
TypeScript · Prisma 7 (client generated to `src/generated/prisma`, config in `prisma.config.ts`,
`@prisma/adapter-pg`) · PostgreSQL 16 · Better Auth 1.7 (email/password, email verification, TOTP 2FA) ·
Tailwind v4 with hand-written shadcn-style components in `src/components/ui` · Zod 4 · Stripe ·
AWS SDK (S3, SES) · Anthropic SDK · vitest + Playwright.

Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before using unfamiliar APIs
(see `AGENTS.md`).

## 3. Code map

```
src/app/(marketing)   public site, pricing, partners, help center, legal pages, ad landing pages /lp/*
src/app/(auth)        sign in/up, verify, reset, 2FA
src/app/onboarding    first-run company setup
src/app/app           customer app (each page calls requireOrgContext(permission))
src/app/admin         staff console (each page calls requireStaff(permission))
src/app/api           route handlers: cron jobs, webhooks, file download, exports, affiliate links
src/server/modules    domain logic (one file per area: documents.ts, fleet.ts, billing.ts, academy.ts…)
src/server/actions    server actions called by forms; thin wrappers over modules
src/server/auth       Better Auth setup, permissions (keys, not role names), context helpers
src/server/providers  swappable integrations chosen by env: storage, email, scanning, payments, ai, fmcsa
src/server/settings   admin-editable settings with Zod schemas and defaults
src/config            brand, feature catalogue, partner categories
prisma/               schema, migrations, seed + seed-data (rules, courses, templates, help articles)
tests/unit|integration|e2e
docs/                 ARCHITECTURE, DATABASE, API, SECURITY, REGULATORY_RULES, DEPLOY_RENDER, LAUNCH_CHECKLIST
```

## 4. Non-negotiable rules (full list in CLAUDE.md)

- Every page/action/route authorizes: `requireUser`, `requireOrgContext(permission)` or `requireStaff(permission)`.
  Domain code filters by `ctx.organizationId`, never by an org ID from the client.
- Sensitive and all admin changes call `writeAuditLog` inside the same transaction.
- No hardcoded business config: prices, plan features, rules, reminder schedules live in the DB. Money is cents.
- Never hardcode legal requirements or invent violations, fines, deadlines or ratings. Unknown → "applicability unknown".
- No fake reviews, stats, badges. Pricing pages list only built features (from `src/config/features.ts`).
- Mock data is flagged `isTestData`; production never falls back to mock providers.
- Never collect SSNs. Never send driver, financial or document data to ad platforms.
- Owner approval required before: deploying, enabling live payments (`STRIPE_LIVE_PAYMENTS_ENABLED`),
  activating compliance rules, publishing regulated services. Never commit secrets.
- Never run `prisma migrate reset` on a real database.

## 5. Run it locally (macOS, no Docker needed)

1. Install Postgres.app (postgresapp.com), open it, click Initialize. Then:
   ```bash
   P=/Applications/Postgres.app/Contents/Versions/latest/bin
   $P/psql postgres -c "CREATE USER truckpilot WITH SUPERUSER PASSWORD 'truckpilot';"
   $P/createdb -O truckpilot truckpilot
   $P/createdb -O truckpilot truckpilot_test
   ```
2. In the repo:
   ```bash
   cp .env.example .env      # set BETTER_AUTH_SECRET (openssl rand -base64 32); add ADMIN_MFA_OPTIONAL=true for local only
   pnpm install
   pnpm db:deploy && pnpm db:seed
   pnpm dev                  # http://localhost:3000
   ```
3. Demo logins, password `DemoPass!2026`: owner@example.com (customer), fleet@example.com (limited fleet
   manager), admin@example.com (super admin), support@example.com, reviewer@example.com. Emails print in the terminal.

## 6. Checks before every commit

```bash
pnpm lint && pnpm typecheck && pnpm test     # vitest: unit + integration against TEST_DATABASE_URL (…_test)
pnpm test:e2e                                # Playwright; needs `AUTH_RATE_LIMIT=off pnpm dev` running
```
Schema change: edit `prisma/schema.prisma`, then `pnpm db:migrate` (creates a migration), commit it.

## 7. Where things stand

- `main` has Phases 1–4 (see the Phase 4 report linked in the PR history and `docs/ROADMAP.md`).
- PR #4 (`render-deploy`) adds production hosting: Render for the app, database and cron jobs; AWS only for
  S3 documents, GuardDuty malware scanning and SES email. Merge it, then follow `docs/DEPLOY_RENDER.md`.
- Nothing is deployed yet. Payments are disabled until Stripe **test** keys are added. AI is off.
- Owner to-dos are in `docs/LAUNCH_CHECKLIST.md` (attorney review, compliance professional review of rules
  and courses, partner agreements, Stripe test setup, FMCSA webKey, SES production access, DNS).

## 8. Known gaps / sensible next work

- No Postgres row-level security (isolation is enforced in app code and tested).
- Uploads stream through the app server rather than direct-to-S3.
- Organisations that never paid are not purged automatically.
- Weekly carrier census import is a manual Shell command on Render until a cron is added.
- Stripe, SES, GuardDuty and Anthropic paths are tested with fakes; verify them in the hosted test environment.
