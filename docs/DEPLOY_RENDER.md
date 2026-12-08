# Deploying on Render (chosen launch setup)

TruckPilot Pro runs on [Render](https://render.com) from `render.yaml`. AWS keeps only three small pieces:
document storage (S3), malware scanning of uploads (GuardDuty Malware Protection for S3) and email (SES),
from `infra/aws-files-email.yaml`. `docs/DEPLOYMENT.md` describes the larger all-AWS alternative.

Nothing here turns on live payments, AI, compliance rules or partners. Stripe stays off until test keys are
added, and `STRIPE_LIVE_PAYMENTS_ENABLED` stays `false` until the owner authorizes live payments.

## What gets created

| Where | Resource | Plan | Approx. monthly |
|---|---|---|---|
| Render | `truckpilot-web` (Docker, Virginia) | 1 CPU / 2 GB | $25 |
| Render | `truckpilot-db` Postgres 16, private network only | 0.5 CPU / 1 GB, 10 GB disk | ~$22 |
| Render | 6 cron jobs (`cron-*`) calling `/api/cron/*` | billed per minute run | ~$5 |
| AWS | S3 bucket, GuardDuty scanning, SES, IAM user | usage based | ~$2–5 |

Roughly $55–60/month at launch, before tax. Prices from render.com/pricing and AWS pricing pages (Dec 2026).

## 1. AWS: storage, scanning and email (about 10 minutes, in the AWS console)

1. Download `infra/aws-files-email.yaml` from GitHub (open the file → Download raw file).
2. Region **US East (N. Virginia) us-east-1** (top right). Open **CloudFormation → Create stack → With new
   resources**. Choose **Upload a template file**, pick the file, **Next**.
3. Stack name `truckpilot-aws`. Keep `Domain = truckpilotpro.com`. **Next**, **Next**, tick
   *I acknowledge that AWS CloudFormation might create IAM resources with custom names*, **Submit**.
4. When it shows **CREATE_COMPLETE**, open the **Outputs** tab. Keep it open for steps 5, 7 and 9.
5. **IAM → Users → truckpilot-app → Security credentials → Create access key** → *Application running
   outside AWS* → **Create**. Copy the **Access key** and **Secret access key** (shown once).
6. **SES → Get set up / Account dashboard → Request production access**: mail type *Transactional*,
   website `https://truckpilotpro.com`, use case: account verification, password reset and compliance
   reminder emails to registered customers only. AWS usually answers within a day.

## 2. Render: app, database and jobs (about 10 minutes)

7. Sign up at render.com **with GitHub** and allow access to `ArgonPS/truckpilot`.
8. **New → Blueprint**, pick the repository and branch `main`. Render reads `render.yaml` and lists the
   services and their price.
9. Fill in the prompted values:
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`: from step 5
   - `S3_DOCUMENTS_BUCKET`: `DocumentsBucketName` from the Outputs tab
   - `FMCSA_WEBKEY`: leave empty for now (carrier lookups then use the other sources)
10. **Apply**. The first build takes about 10 minutes. Migrations run automatically before each deploy.

## 3. Domain (at the company where truckpilotpro.com is registered)

11. Render → `truckpilot-web` → **Settings → Custom Domains** shows the DNS records for `truckpilotpro.com`
    and `www`. Add them at your registrar. Render issues the HTTPS certificate itself.
12. Add the three SES CNAME records from the Outputs tab (`DkimRecord1–3`, name → value).
13. Optional but recommended for email delivery: a TXT record on `_dmarc.truckpilotpro.com` with
    `v=DMARC1; p=none; rua=mailto:support@truckpilotpro.com`.

## 4. First run (Render → truckpilot-web → Shell)

```bash
SEED_DEMO=false prisma db seed          # reference data only: plans, rules (inactive), courses, templates, help
```

Then sign up on https://truckpilotpro.com with your own email, verify it, and in the Shell:

```bash
tsx scripts/make-super-admin.ts you@yourdomain.com
```

Sign in again: the admin console asks you to set up 2FA first. Never run the demo seed in production.

## 5. Later, when ready

- **Stripe test mode:** add `STRIPE_SECRET_KEY` (sk_test_…), `STRIPE_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in Render → Environment, set `PAYMENTS_PROVIDER=stripe`, and add the
  webhook `https://truckpilotpro.com/api/webhooks/stripe` (events in DEPLOYMENT.md §6). Saving redeploys.
- **AI features:** `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`, after reviewing Anthropic's terms.
- **Analytics:** GTM/GA4/Ads IDs in Admin → Settings (no redeploy needed).
- **Carrier census import:** in the Shell, `tsx scripts/import-carrier-census.ts --url … --mode full`
  (see DEPLOYMENT.md §7); add a weekly Render cron job for it once the URL is settled.
- **More capacity:** raise `numInstances` or the plan in `render.yaml` (or the dashboard).

## Notes

- Deploys happen when `main` changes and GitHub CI passes (`autoDeployTrigger: checksPass`).
- `NEXT_PUBLIC_*` values are compiled in at build time; changing one needs a redeploy (Render does this
  when you save environment changes).
- Cron schedules are UTC. The database accepts connections only from Render's private network.
- Backups: paid Render Postgres plans include point-in-time recovery; check the database's Recovery tab
  after launch and export a backup before large changes.
