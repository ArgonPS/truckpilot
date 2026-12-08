# CLAUDE.md — TruckPilot Pro

Trucking compliance SaaS (modular monolith). Product source of truth: `docs/PRODUCT_SPEC.md`
(digest of the owner's spec). Read `docs/ARCHITECTURE.md` before structural changes.

@AGENTS.md

## Commands
- `pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck`
- `pnpm test` (vitest: `tests/unit`, `tests/integration` against `TEST_DATABASE_URL`, must end in `_test`)
- `pnpm test:e2e` (Playwright; needs `pnpm dev` with seeded dev DB and `AUTH_RATE_LIMIT=off`; set `CHROME_PATH` if Playwright's browser can't be downloaded)
- `pnpm db:migrate` (new migration) · `pnpm db:deploy` · `pnpm db:seed`
- Run lint, typecheck and tests after each phase.

## Stack notes (versions matter)
- Next.js 16: middleware is `src/proxy.ts`; `cacheComponents` is deliberately OFF; read `node_modules/next/dist/docs/` before using unfamiliar APIs.
- Prisma 7: client generated to `src/generated/prisma` (import from `@/generated/prisma/client`), datasource URL in `prisma.config.ts`, `@prisma/adapter-pg`.
- Better Auth 1.7 (`src/server/auth/auth.ts`): email+password, required email verification, TOTP 2FA, DB rate limits. Prisma models `User/Session/Account/Verification/TwoFactor/RateLimit` must keep the field names Better Auth expects.
- Tailwind v4 tokens in `src/app/globals.css`; UI primitives in `src/components/ui` are hand-written shadcn-style (the shadcn registry is not reachable from the build sandbox).

## Rules
- **Authorization:** every page/action/route calls `requireUser`, `requireOrgContext(permission)` or `requireStaff(permission)`. Domain services take a `TenantContext`/`StaffContext` and filter by `ctx.organizationId`, never by client-supplied org IDs. Check permission keys, never role names.
- **Audit:** sensitive and all admin mutations call `writeAuditLog` inside the same transaction. `audit_logs` is append-only (DB trigger).
- **No hardcoded business config:** prices, plan features, services, reminder schedules and compliance rules live in the DB and are admin-editable. Money is integer cents.
- **Regulatory content:** never hardcode legal requirements. Rules are versioned in `compliance_rule_versions`, seeded inactive and `PENDING_PROFESSIONAL_REVIEW`. Unknown applicability → `APPLICABILITY_UNKNOWN`, never a violation.
- **Honesty:** no fabricated reviews, stats, endorsements. Always show the independence notice; separate private fees from government fees; disclose free official options; readiness is "checklist completion", not a rating.
- **Integrations:** behind provider interfaces in `src/server/providers/*`, selected by env. Mock data must be flagged `isTestData` and badged in the UI. Production never falls back to mock.
- **Safety gates:** never deploy, enable live payments, activate rules, make regulated services available, or make the Managed plan purchasable without explicit owner authorization.
- **Data:** seeds use `example.com` emails and fictitious USDOT numbers 1000001–1000005. Never collect SSNs. Never send driver/financial/document data to ad platforms.
- Do not run `prisma migrate reset` without the owner's consent.
