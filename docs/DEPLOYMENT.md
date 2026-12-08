# Deployment

> Nothing is deployed yet. Production deployment and live charges require the owner's explicit
> authorization.

## Local development

```bash
cp .env.example .env            # fill DATABASE_URL and BETTER_AUTH_SECRET
docker compose up -d db         # or a local PostgreSQL 16
pnpm install
pnpm db:deploy && pnpm db:seed
pnpm dev                        # http://localhost:3000
# pnpm worker                   # background jobs worker (arrives in Phase 3)
```

Seeded logins (synthetic, local only) are printed by the seed script. Mock FMCSA USDOT numbers
`1000001`–`1000005` return records marked **TEST DATA**.

## Target production topology (AWS)

| Concern | Service |
|---|---|
| Web app | ECS Fargate (Next.js standalone container) behind ALB, or AWS Amplify Hosting |
| Worker | ECS Fargate service running `scripts/worker.ts`, consuming SQS |
| Database | RDS PostgreSQL 16 (Multi-AZ), encrypted with KMS, PITR 14–35 days |
| Documents | S3 private bucket, Block Public Access, SSE-KMS, versioning, lifecycle rules |
| Email | SES (verified domain, DKIM, SPF, DMARC), bounce/complaint SNS → app |
| CDN | CloudFront for static assets |
| Secrets | AWS Secrets Manager → task env |
| Scheduling | EventBridge Scheduler → `/api/cron/*` (bearer `CRON_SECRET`) or SQS |
| Logs/metrics | CloudWatch + error monitoring (Sentry or equivalent) |
| DNS/TLS | Route 53 + ACM |

## Release process

1. CI: install → lint → typecheck → unit/integration tests (Postgres service) → build → Playwright.
2. `prisma migrate deploy` runs as a one-off task before the new app version starts.
3. Blue/green or rolling deploy; health check `/api/health`.
4. Migrations must be backward compatible with the previous app version (expand → migrate → contract).

## Feature gates for launch

| Gate | Default | Turn on when |
|---|---|---|
| `PAYMENTS_PROVIDER=stripe` + `STRIPE_LIVE_PAYMENTS_ENABLED=true` + admin `payments.live_mode_enabled` | off | Owner authorizes live charges; Stripe account verified |
| Managed plan purchasable | off (admin) | Specialists hired / partners contracted |
| Regulated services available | `COMING_SOON` | Authorized provider in place |
| Compliance rules active | inactive | Each rule professionally reviewed |
| Carrier providers (`CARRIER_PROVIDERS`) | mock (dev) | Census imported; FMCSA webKey issued |

## Carrier census import

The primary USDOT source is a local copy of the FMCSA Company Census (data.transportation.gov
dataset `az4n-8mr2`). Only non-personal columns are stored (no officer names, emails or phone numbers).

```bash
# Full refresh (deletes carriers missing from the new file). Refuses if the new file has fewer than
# 90% of the current row count, and keeps the previous data if anything fails.
pnpm carriers:import --url "https://data.transportation.gov/api/views/az4n-8mr2/rows.csv?accessType=DOWNLOAD" --mode full
# Incremental (upserts only), e.g. from a filtered export of recently changed rows
pnpm carriers:import --file ./census-delta.csv --mode incremental --published-at 2026-12-06
```

Schedule: daily or weekly full import from a US-hosted job (EventBridge → ECS task). Status and
history appear in Admin → Providers.

## Stripe (test mode)

1. Create Products/Prices in USD in the Stripe **test** Dashboard; put the Price IDs on each plan in
   Admin → Plans (or the `STRIPE_*_PRICE_ID` env vars).
2. Set `PAYMENTS_PROVIDER=stripe`, `STRIPE_SECRET_KEY=sk_test_…`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
3. Webhook endpoint `https://<host>/api/webhooks/stripe` with events: `checkout.session.completed`,
   `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`,
   `customer.subscription.created|updated|deleted`, `charge.refunded`, `refund.created|updated`.
   Locally: `stripe listen --forward-to localhost:3000/api/webhooks/stripe` and copy the `whsec_…`.
4. Enable the Customer Portal in Stripe (cancellation, payment method updates, invoice history).
5. Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 0341` (attach succeeds, charge fails),
   `4000 0025 0000 3155` (3-D Secure).

Live mode stays off until the owner authorizes it: a live key is refused unless both
`STRIPE_LIVE_PAYMENTS_ENABLED=true` and the admin setting are on, and live webhook events are ignored.

## Scheduled jobs

| Job | Endpoint (Bearer `CRON_SECRET`) | Suggested schedule |
|---|---|---|
| Billing reconciliation | `POST /api/cron/reconcile-billing` | Daily |
| Onboarding recovery email (consented, once) | `POST /api/cron/onboarding-recovery` | Hourly (flag `onboardingRecoveryEmails`) |
| Census import | `pnpm carriers:import` task | Daily/weekly |

## Restore drill

Quarterly and before launch: restore latest RDS snapshot into an isolated instance, run
the verification script (planned: row counts + checksum of ledger tables), restore a sample of S3 object versions,
record duration and outcome in the ops log.
