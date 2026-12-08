# TruckPilot Pro

Subscription compliance platform for U.S. owner-operators and small trucking fleets:
DOT obligations, drivers, vehicles, documents, deadlines, training and professional services.

> Status: **Phase 1 (foundation + marketing site) complete.** See `docs/ROADMAP.md`.
> Nothing is deployed and live payments are disabled.

Production: see [docs/DEPLOY_RENDER.md](docs/DEPLOY_RENDER.md).

## Quick start

```bash
cp .env.example .env               # set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm install                       # also generates the Prisma client (needs .env)
docker compose up -d db            # PostgreSQL 16 (also creates truckpilot_test)
pnpm db:deploy && pnpm db:seed     # migrations + synthetic seed data
pnpm dev                           # http://localhost:3000
```

Set `ADMIN_MFA_OPTIONAL=true` in `.env` for local work; otherwise super admins must enroll in 2FA
before the staff console opens.

Demo logins (password `DemoPass!2026`, synthetic data, local only):

| Email | Role |
|---|---|
| owner@example.com | Owner, Example Freight Lines (Professional plan) |
| fleet@example.com | Fleet manager, Example Freight Lines |
| owner2@example.com | Owner, Sample Regional Transport (Starter) |
| admin@example.com | Super administrator |
| support@example.com | Support agent |
| reviewer@example.com | Content reviewer (courses, templates, help articles) |

Mock USDOT numbers: `1000001`–`1000004` (found, labelled TEST DATA), `1000999` (simulated outage),
anything else (not found). Verification and reset emails print to the dev server console and to
`.storage/dev-outbox.jsonl`.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `build` / `start` | Next.js |
| `pnpm lint` / `typecheck` | ESLint, `tsc --noEmit` |
| `pnpm test` | Unit + integration tests (uses `TEST_DATABASE_URL`) |
| `pnpm test:e2e` | Playwright journeys (desktop + mobile, axe accessibility checks) |
| `pnpm db:migrate` / `db:deploy` / `db:seed` | Prisma |

## Documentation

- `docs/CURSOR_HANDOFF.md` — **start here**: how the app works, setup, status, rules (for Cursor/AI agents)
- `docs/PRODUCT_SPEC.md` — product specification digest
- `docs/ARCHITECTURE.md` — modules, request flow, decisions, integrations
- `docs/DATABASE.md` — schema conventions and entity groups
- `docs/API.md` — page routes, REST endpoints, webhooks
- `docs/SECURITY.md` — controls and their status
- `docs/REGULATORY_RULES.md` — rule model and candidate rule catalogue (pending review)
- `docs/DEPLOYMENT.md` — local setup, AWS target, launch gates
- `docs/ROADMAP.md` — phases and owner dependencies
- `CLAUDE.md` — conventions for AI-assisted development

TruckPilot Pro is an independent private company, not affiliated with the DOT or FMCSA.
