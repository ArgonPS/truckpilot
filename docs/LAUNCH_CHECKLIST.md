# Production launch checklist

Every item marked **Owner** needs a decision, an account or a credential from the owner. Nothing here
has been done on the owner's behalf: no infrastructure purchased, nothing deployed, live payments off.

## 1. Accounts and credentials (Owner)
- [ ] Domain and final brand name; business address for email footers
- [ ] AWS account, cost approval for the topology in `DEPLOYMENT.md` §2
- [ ] SES: verified domain (DKIM/SPF/DMARC) and production access request approved
- [ ] Stripe account verified; **test-mode** products/prices in USD; webhook endpoint + secret; Customer Portal enabled
- [ ] FMCSA QCMobile webKey (free, Login.gov); optional Socrata app token
- [ ] Google Tag Manager, GA4 and Google Ads conversion IDs/labels
- [ ] Optional Sentry project (DSN)

## 2. Infrastructure (after approval)
- [ ] Build out `DEPLOYMENT.md` §2 in us-east-1 and complete the §10 security checklist
- [ ] Secrets in Secrets Manager; production env per `DEPLOYMENT.md` §3 (no dev overrides)
- [ ] Run `pnpm db:deploy` as a one-off task, then `SEED_DEMO=false pnpm db:seed` (reference data only:
  roles, permissions, plans, services, inactive rule candidates, templates). **Never seed demo tenants in production.**
- [ ] First census import from the US environment; schedule it weekly
- [ ] EventBridge schedules for the four `/api/cron/*` jobs with `CRON_SECRET`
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
- [ ] Mobile check on a real phone (iOS Safari, Android Chrome)

## 4. Content, legal and compliance (Owner)
- [ ] Attorney review of Terms, Privacy, refund policy, disclaimers; remove "draft" banners after review
- [ ] Qualified compliance professional reviews each candidate rule; approve and activate rules in Admin → Rules
  (rules stay inactive until then; customers see the "rules pending review" notice)
- [ ] Review plan feature bullets in Admin → Plans: remove items not yet built (academy, audit prep,
  templates, monitoring) or mark them "coming soon"
- [ ] Review the 7 ad landing pages and set Ads final URLs to `/lp/<slug>`
- [ ] Managed plan and professional services stay unavailable until staff and partners are in place

## 5. Go-live decisions (Owner, explicit authorization each)
- [ ] Deploy to production
- [ ] Switch Stripe to live keys and set `STRIPE_LIVE_PAYMENTS_ENABLED=true` + admin `payments.live_mode_enabled`
- [ ] Turn on Google Ads campaigns
