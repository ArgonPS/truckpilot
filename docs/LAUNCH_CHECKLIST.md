# Production launch checklist

Every item marked **Owner** needs a decision, an account or a credential from the owner. Nothing here
has been done on the owner's behalf: no infrastructure purchased, nothing deployed, live payments off.

## 1. Accounts and credentials (Owner)
- [x] Brand: TruckPilot Pro; intended domain truckpilotpro.com (set `NEXT_PUBLIC_APP_URL=https://truckpilotpro.com`)
- [ ] Register/confirm truckpilotpro.com and DNS; business address for email footers
- [ ] AWS account, cost approval for the topology in `DEPLOYMENT.md` §2
- [ ] SES: verify truckpilotpro.com (DKIM/SPF/DMARC), `EMAIL_FROM` on that domain, production access approved
- [ ] Stripe account verified; **test-mode** products/prices in USD; webhook endpoint + secret; Customer Portal enabled
- [ ] FMCSA QCMobile webKey (free, Login.gov); optional Socrata app token
- [ ] Google Tag Manager, GA4 and Google Ads conversion IDs/labels
- [ ] Optional Sentry project (DSN)
- [ ] Anthropic API key (Console account; data-use terms reviewed) for AI document suggestions and the help
  assistant; set `AI_PROVIDER=anthropic`. Leave `disabled` to launch without AI (both features hide themselves)
- [ ] Stripe per-unit prices for extra vehicles/drivers; paste their price IDs into Admin → Plans
  (`stripeExtraVehiclePriceId`, `stripeExtraDriverPriceId`). Until set, extras are allowed but not billed

## 2. Infrastructure (after approval)
- [ ] Build out `DEPLOYMENT.md` §2 in us-east-1 and complete the §10 security checklist
- [ ] Secrets in Secrets Manager; production env per `DEPLOYMENT.md` §3 (no dev overrides)
- [ ] Run `pnpm db:deploy` as a one-off task, then `SEED_DEMO=false pnpm db:seed` (reference data only:
  roles, permissions, plans, inactive rule candidates, academy courses, templates, help articles, draft
  placeholder partners). **Never seed demo tenants in production.**
- [ ] First census import from the US environment; schedule it weekly
- [ ] EventBridge schedules for the six `/api/cron/*` jobs with `CRON_SECRET` (DEPLOYMENT.md §5), including
  `document-ai` and `retention`
- [ ] Malware scanning (GuardDuty Malware Protection for S3 or clamd) confirmed with the EICAR file
- [ ] Alarms: app errors, ALB 5xx, unhealthy targets, RDS, failed cron jobs
- [ ] Backups configured and the restore drill done once

## 3. End-to-end verification in the hosted environment (Stripe test mode)
- [ ] Ad landing page → assessment → registration → email verification arrives (SES)
- [ ] Checkout with `4242…` → subscription becomes active only after the webhook; failed card → no access
- [ ] Add drivers and vehicles; upload PDF/JPG; preview; new version; EICAR file is quarantined
- [ ] Tasks appear and complete with evidence; reminder email received the next morning
- [ ] Reports and CSV exports; support ticket round trip with staff reply email
- [ ] Billing portal: change plan, cancel at period end → read-only retention banner after period end
- [ ] Consent banner: no tags before consent; conversions fire once per purchase (`dedupeKey`)
- [ ] Academy: finish a course, get a completion record, open its public verification link
- [ ] Audit preparation: create a workspace, upload a missing item, download the ZIP and check INDEX.csv
- [ ] Templates: download each PDF and print one
- [ ] AI (if enabled): opt in under Settings → Data & privacy, upload a medical card, confirm the suggestion
- [ ] Help assistant answers from a help article; an unanswerable question offers escalation to a ticket
- [ ] Fleet size: add a vehicle past the included count → Stripe subscription shows the add-on quantity
- [ ] CSV import of drivers and vehicles; fleet manager limited to one driver sees only that driver
- [ ] Data export ZIP; schedule and cancel deletion; retention cron run on a test company
- [ ] Mobile check on a real phone (iOS Safari, Android Chrome)

## 4. Content, legal and compliance (Owner)
- [ ] Attorney review of Terms, Privacy, refund policy, disclaimers; remove "draft" banners after review
- [ ] Qualified compliance professional reviews each candidate rule; approve and activate rules in Admin → Rules
  (rules stay inactive until then; customers see the "rules pending review" notice)
- [x] Plan bullets are generated from the built-feature catalogue; review feature checkboxes per plan in Admin → Plans
- [ ] Compliance professional reviews the 5 regulatory academy courses and records their name in Admin → Academy
  (until then each shows "Not yet professionally reviewed")
- [ ] Regulatory help articles (if any are written) verified in Admin → Help center before customers or the
  assistant can see them
- [ ] Partner marketplace: sign partner agreements; replace the draft placeholders with real partners, tracking
  links and postback secrets; record legal review for insurance (licensed referral) before publishing
- [ ] Attorney: affiliate disclosures, insurance referral rules by state, AI processing disclosures, retention and
  deletion wording (Privacy policy now states the configured periods)
- [ ] Decide retention settings in Admin → Settings (`retention.policy`, `billing.access.readOnlyRetentionDays`);
  automatic purge of ended subscriptions is ON by default
- [ ] Review the 7 ad landing pages and set Ads final URLs to `/lp/<slug>`
- [x] Managed plan removed and services catalogue disabled (self-service model, Phase 4)

## 5. Go-live decisions (Owner, explicit authorization each)
- [ ] Deploy to production
- [ ] Switch Stripe to live keys and set `STRIPE_LIVE_PAYMENTS_ENABLED=true` + admin `payments.live_mode_enabled`
- [ ] Turn on Google Ads campaigns
- [ ] Turn on AI features (`AI_PROVIDER=anthropic`) and publish partners
