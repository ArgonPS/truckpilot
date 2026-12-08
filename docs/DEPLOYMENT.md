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
| `PAYMENTS_PROVIDER=stripe` + `PAYMENTS_LIVE_MODE=true` | off | Owner authorizes live charges; Stripe account verified |
| Managed plan purchasable | off (admin) | Specialists hired / partners contracted |
| Regulated services available | `COMING_SOON` | Authorized provider in place |
| Compliance rules active | inactive | Each rule professionally reviewed |
| FMCSA live provider | mock | FMCSA webKey issued |

## Restore drill

Quarterly and before launch: restore latest RDS snapshot into an isolated instance, run
the verification script (planned: row counts + checksum of ledger tables), restore a sample of S3 object versions,
record duration and outcome in the ops log.
