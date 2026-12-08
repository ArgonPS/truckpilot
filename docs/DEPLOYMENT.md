# Deployment (AWS us-east-1)

> **Launch setup:** the owner chose Render for hosting, with AWS only for S3, GuardDuty scanning and
> SES. Follow `docs/DEPLOY_RENDER.md`. This document is the all-AWS alternative for later scale.

> **Nothing is deployed and no infrastructure has been purchased.** Everything below is a plan for
> the owner to approve. Creating AWS resources, deploying, and enabling live charges each require the
> owner's explicit authorization. Live Stripe payments stay off.

## 1. Local development

```bash
cp .env.example .env            # fill DATABASE_URL and BETTER_AUTH_SECRET
docker compose up -d db         # or a local PostgreSQL 16
pnpm install
pnpm db:deploy && pnpm db:seed  # synthetic data only
pnpm dev                        # http://localhost:3000
```

Seeded logins (synthetic, local only) are printed by the seed script. Mock USDOT numbers
`1000001`–`1000005` return records marked **TEST DATA**. Documents go to `.storage/` and the dev
scanner only flags the EICAR test string.

## 2. Production topology

| Concern | AWS service | Notes |
|---|---|---|
| Web app | ECS Fargate service (image `runner` target of `Dockerfile`) behind an Application Load Balancer | 2+ tasks across 2 AZs, 0.5 vCPU / 1 GB to start; health check `GET /api/health` |
| One-off tasks | ECS RunTask with the `tasks` image target | `prisma migrate deploy` before each release; census import |
| Database | RDS for PostgreSQL 16, Multi-AZ, KMS-encrypted, `rds.force_ssl=1` | Private subnets only; automated backups 14–35 days; deletion protection on |
| Documents | S3 private bucket, Block Public Access, versioning, SSE-KMS (`S3_KMS_KEY_ID`), bucket policy denying non-TLS | Separate bucket for ALB/S3 access logs |
| Malware scanning | GuardDuty Malware Protection for S3 (`MALWARE_SCANNER=guardduty`) **or** a clamd sidecar (`MALWARE_SCANNER=clamav`) | Files stay unavailable until the scan is clean |
| Email | Amazon SES v2 (`EMAIL_PROVIDER=ses`) | Verified domain with DKIM, SPF, DMARC; request production access; configuration set for bounces/complaints |
| Scheduled jobs | EventBridge Scheduler → HTTPS `POST /api/cron/*` with `Authorization: Bearer $CRON_SECRET` (API destination) | See §5 |
| Secrets | AWS Secrets Manager → ECS task `secrets` | Never in the image, the repo or plain task env |
| TLS / DNS | ACM certificate + Route 53 | HTTP → HTTPS redirect at the ALB |
| Edge protection | AWS WAF on the ALB (managed common rules, known bad inputs, IP rate rule) | App also rate-limits auth and public APIs |
| Logs / metrics | CloudWatch Logs (JSON lines from `reportError`), Container Insights, alarms | Optional Sentry via `SENTRY_DSN` |
| Images | ECR with scan on push, immutable tags | Tag = git SHA, also set as `APP_RELEASE` |

Estimated starting footprint: 2 small Fargate tasks, one `db.t4g.medium` Multi-AZ instance, one S3
bucket, SES, WAF. **Get the owner's approval on cost before creating anything.**

### IAM (least privilege)

- **Task role (web):** `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `s3:GetObjectTagging` on
  `arn:aws:s3:::<bucket>/*` only; `kms:Encrypt/Decrypt/GenerateDataKey` on the documents key;
  `ses:SendEmail` on the verified identity (and configuration set). No other permissions.
- **Execution role:** pull from ECR, write CloudWatch Logs, read the specific Secrets Manager secrets.
- **Tasks role (migrate/import):** network access to RDS only; no S3 or SES.
- **CI deploy role:** assumed through GitHub OIDC, limited to ECR push, `ecs:RegisterTaskDefinition`,
  `ecs:UpdateService`, `ecs:RunTask` and `iam:PassRole` for the two task roles.
- No long-lived access keys anywhere. `AWS_REGION=us-east-1`.

## 3. Environment variables (production)

Set from Secrets Manager (S) or plain task env (E). `.env.example` documents each one.

| Variable | Kind | Production value |
|---|---|---|
| `DATABASE_URL` | S | RDS URL with `sslmode=require` |
| `BETTER_AUTH_SECRET` | S | 32+ random bytes |
| `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` | E | `https://<domain>` |
| `CRON_SECRET` | S | 32+ random chars |
| `PAYMENTS_PROVIDER` | E | `stripe` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | S | **test-mode** keys until live is authorized |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | E | matching publishable key |
| `STRIPE_LIVE_PAYMENTS_ENABLED` | E | `false` (owner decision to change) |
| `STRIPE_*_PRICE_ID` | E | only if not set on plans in Admin → Plans |
| `EMAIL_PROVIDER`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SES_CONFIGURATION_SET` | E | `ses`, verified sender |
| `STORAGE_PROVIDER`, `S3_DOCUMENTS_BUCKET`, `S3_KMS_KEY_ID` | E | `s3`, bucket, key ARN |
| `MALWARE_SCANNER` (+ `CLAMAV_HOST/PORT`) | E | `guardduty` or `clamav` (`dev` is refused in production) |
| `CARRIER_PROVIDERS` | E | `local_census,fmcsa_qc_mobile,socrata_census` (never `mock`) |
| `FMCSA_WEBKEY`, `SOCRATA_APP_TOKEN` | S | from FMCSA / data.transportation.gov |
| `NEXT_PUBLIC_GTM_ID`, `NEXT_PUBLIC_GA4_ID`, `NEXT_PUBLIC_GOOGLE_ADS_*` | E | or set in Admin → Settings |
| `SENTRY_DSN` | S | optional |
| `APP_ENV`, `APP_RELEASE`, `LOG_LEVEL` | E | `production`, git SHA, `info` |

Never set in production: `AUTH_RATE_LIMIT=off`, `ADMIN_MFA_OPTIONAL=true`,
`ALLOW_LOCAL_STORAGE_IN_PRODUCTION=true`, `FMCSA_PROVIDER=mock`.

## 4. Release process (CI/CD)

1. **CI** (`.github/workflows/ci.yml`, already active): lint → typecheck → migrate + seed a throwaway
   DB → unit/integration tests → `pnpm audit` → build → Playwright.
2. **Build image:** `docker build --target runner -t <ecr>/truckpilot-web:<sha> .` and
   `--target tasks` for the migrate/import image. Push to ECR.
3. **Migrate:** run the `tasks` image once with ECS RunTask (`pnpm db:deploy`). Migrations must be
   backward compatible with the running version (expand → deploy → contract).
4. **Deploy:** register a new task definition with the new image and `APP_RELEASE=<sha>`; rolling
   update with the ECS deployment circuit breaker (auto-rollback) and ALB health checks.
5. **Smoke:** `GET /api/health`, sign in with a staff test account, open `/app` and `/admin`.

A **template** for steps 2–4 is in `docs/deploy/github-deploy.example.yml`. It is deliberately not in
`.github/workflows/`, runs only by manual dispatch, and targets a protected GitHub `production`
environment that requires a reviewer. Copy it into place only after the owner approves the infrastructure.

## 5. Scheduled jobs

All endpoints are idempotent and require `Authorization: Bearer $CRON_SECRET`.

| Job | Endpoint / command | Schedule (EventBridge, `America/Chicago`) |
|---|---|---|
| Compliance: regenerate recurring tasks, flag overdue items, send due reminder emails | `POST /api/cron/daily-compliance` | Daily 06:00 |
| Document scanning (process pending scans, GuardDuty tags or clamd) | `POST /api/cron/scan-documents` | Every 5 minutes |
| Billing reconciliation with Stripe, then fleet-size add-on sync | `POST /api/cron/reconcile-billing` | Daily 03:00 |
| AI document suggestions for opted-in companies (after a clean scan) | `POST /api/cron/document-ai` | Every 5 minutes |
| Retention: purge deleted documents, deletion notices, scheduled and retention-expired deletions | `POST /api/cron/retention` | Daily 04:00 |
| Onboarding recovery email (consented, once) | `POST /api/cron/onboarding-recovery` | Hourly |
| Carrier census import | ECS RunTask `tasks` image, command `pnpm carriers:import --url … --mode full` | Weekly, Sunday 02:00 |

Alarm when any job returns non-2xx twice in a row (EventBridge retry policy + DLQ + CloudWatch alarm).

## 6. Stripe

1. Create Products/Prices in USD in the Stripe **test** Dashboard; put the Price IDs on each plan in
   Admin → Plans (or the `STRIPE_*_PRICE_ID` env vars).
2. Set `PAYMENTS_PROVIDER=stripe`, `STRIPE_SECRET_KEY=sk_test_…`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
3. Webhook endpoint `https://<host>/api/webhooks/stripe` with events: `checkout.session.completed`,
   `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`,
   `customer.subscription.created|updated|deleted`, `charge.refunded`, `refund.created|updated`.
   Locally: `stripe listen --forward-to localhost:3000/api/webhooks/stripe` and copy the `whsec_…`.
4. Enable the Customer Portal (cancellation at period end, payment method updates, invoice history).
5. Admin → Settings → `billing.access`: grace for failed payments (default 7 days, max 30), tolerance
   for a missed renewal (3 days), read-only retention after cancellation (90 days).
6. Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 0341` (charge fails),
   `4000 0025 0000 3155` (3-D Secure).

Live mode stays off: a live key is refused unless both `STRIPE_LIVE_PAYMENTS_ENABLED=true` and the
admin setting `payments.live_mode_enabled` are on, and live webhook events are ignored otherwise.

## 7. Carrier census import

The primary USDOT source is a local copy of the FMCSA Company Census (data.transportation.gov dataset
`az4n-8mr2`). Only non-personal columns are stored. The build sandbox cannot reach this host, so
the first import must run from the US-hosted environment.

```bash
pnpm carriers:import --url "https://data.transportation.gov/api/views/az4n-8mr2/rows.csv?accessType=DOWNLOAD" --mode full
pnpm carriers:import --file ./census-delta.csv --mode incremental --published-at 2026-12-06
```

A full import refuses a file with fewer than 90% of the current rows and keeps the previous data if
anything fails. Status and history appear in Admin → Providers.

## 8. Backups and restore

- **RDS:** automated backups with PITR (14 days minimum, 35 recommended), daily snapshot copied to
  `us-west-2` (AWS Backup plan, vault lock optional), deletion protection, final snapshot on delete.
- **S3:** versioning on; lifecycle moves noncurrent versions to Glacier Instant Retrieval after 30
  days and expires them after 365; optional cross-region replication to `us-west-2`.
- **Restore drill** (before launch, then quarterly): restore the latest snapshot into an isolated
  instance, run `prisma migrate status`, compare row counts of `organizations`, `subscriptions`,
  `invoices`, `documents`, `audit_logs`; restore a sample of S3 object versions; record duration
  and outcome.

## 9. Error monitoring

`reportError` writes one JSON line per error (`level: "error"`, route, digest, release) to stdout,
which ECS ships to CloudWatch Logs. Next.js `onRequestError` (`src/instrumentation.ts`) reports every
unhandled server error. With `SENTRY_DSN` set, the same errors are also sent to Sentry. Create a
CloudWatch metric filter on `"level":"error"` with an alarm to email/SNS, plus ALB 5xx and target
health alarms and RDS CPU/storage/connection alarms.

## 10. Security configuration checklist

- [ ] VPC with public subnets (ALB) and private subnets (ECS, RDS); no public RDS endpoint
- [ ] Security groups: ALB → web 3000 only; web/tasks → RDS 5432 only; clamd only from web
- [ ] ACM TLS, HTTPS only, HSTS (sent by the app), WAF attached
- [ ] Secrets in Secrets Manager with rotation for the DB password
- [ ] S3 Block Public Access (account and bucket), SSE-KMS, TLS-only bucket policy, versioning
- [ ] GuardDuty (account) and Malware Protection for the documents bucket, or clamd sidecar
- [ ] CloudTrail (all regions) to a locked log bucket; AWS Config basic rules
- [ ] Staff accounts use TOTP MFA (`ADMIN_MFA_OPTIONAL` unset)
- [ ] SES: DKIM, SPF, DMARC `p=quarantine`, bounce/complaint handling
- [ ] Stripe: webhook secret set, test mode verified end to end, live flags off
- [ ] Restore drill done and recorded
