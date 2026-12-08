# Database

PostgreSQL 16, Prisma 7 (driver adapter `@prisma/adapter-pg`). The schema lives in
`prisma/schema.prisma`; migrations in `prisma/migrations` are the source of truth for
production and are applied with `prisma migrate deploy`.

## Conventions

- UUID primary keys (`gen_random_uuid()` semantics via Prisma `uuid()`).
- `snake_case` tables and columns (`@@map` / `@map`), PascalCase models in code.
- `created_at` / `updated_at` on every mutable table; `archived_at` / `deleted_at` for lifecycle.
- Every tenant-owned row has `organization_id` with an index that starts with it.
- Money: integer cents, currency `usd`. Prices actually charged are snapshotted onto the
  subscription / order row so later admin price edits never rewrite history.
- Lifecycle states are Postgres enums (see the top of the schema).
- Financial and audit tables use `onDelete: Restrict` so an organization with financial history
  cannot be hard-deleted; account deletion anonymizes instead (see SECURITY.md).
- `audit_logs` is append-only, enforced by a database trigger (migration `audit_log_append_only`).

## Entity groups

| Group | Tables |
|---|---|
| Identity / auth | `users`, `sessions`, `accounts` (password hashes live here), `verifications`, `two_factors` |
| Authorization | `roles`, `permissions`, `role_permissions` |
| Tenancy | `organizations`, `organization_members` (role, status, invites, explicit grants, fleet-manager scoping) |
| Carrier data | `carrier_profiles` (current view + per-field provenance), `carrier_data_snapshots` (immutable retrievals with hash and detected changes), `onboarding_responses` |
| Fleet | `drivers`, `vehicles`, `driver_vehicle_assignments`, `inspection_records`, `maintenance_records` |
| Documents | `documents`, `document_versions` (private storage key, sha256, scan status), `document_reviews`, `document_templates` |
| Compliance engine | `compliance_categories`, `compliance_rules` (stable identity), `compliance_rule_versions` (all content, versioned), `compliance_tasks`, `task_comments`, `task_documents`, `task_activities`, `compliance_assessments` |
| Audit prep | `audit_preparations`, `audit_items` |
| Academy | `courses`, `course_modules`, `lessons`, `quizzes`, `quiz_attempts`, `course_progress`, `certificates` |
| Billing | `subscription_plans`, `plan_entitlements`, `promo_codes`, `subscriptions`, `payment_transactions`, `payment_authorizations`, `invoices`, `refunds` |
| Services | `services`, `service_orders`, `service_order_documents` |
| Specialists | `specialists`, `specialist_assignments` |
| Support | `support_tickets`, `support_messages` |
| Notifications | `notifications` (unique `dedupe_key`), `notification_preferences`, `notification_logs` (one row per channel, retries), `email_templates` |
| Growth | `affiliate_partners`, `affiliate_clicks`, `affiliate_conversions`, `marketing_attributions`, `consent_records` |
| Content | `blog_posts`, `faqs`, `announcements`, `contact_submissions` |
| Platform | `webhook_events` (unique `provider + external_id` for idempotency), `audit_logs`, `system_settings`, `jobs` |

## Notable modelling choices

**Rules vs. rule versions.** A `compliance_rules` row is only an identity (`key`, category,
active flag, pointer to the current version). Title, applicability conditions, deadline logic,
citations, review status etc. live on `compliance_rule_versions`. Editing a rule creates a new
version; tasks record the `rule_version_id` they were generated from, so history explains why a
task exists. Only versions with `review_status = APPROVED` can become current for an active rule.

**Task de-duplication.** `compliance_tasks(organization_id, occurrence_key)` is unique. The engine
builds keys like `RULE-MCS150-BIENNIAL:org:2027-06` so re-running generation is idempotent.

**Provenance.** `carrier_profiles.field_provenance` maps each field to `PUBLIC_RECORD`,
`CUSTOMER_PROVIDED` or `REQUIRES_REVIEW`. A sync never overwrites a `CUSTOMER_PROVIDED` value; it
records the difference in the snapshot's `changes_detected` and raises a notification instead.

**Fleet-manager scoping.** `organization_members.scoped_driver_ids / scoped_vehicle_ids` restrict a
fleet manager to assigned records; empty means all records in the organization.

**Sensitive data minimisation.** No SSN columns exist. Drivers store license class/jurisdiction/
expiry and medical certificate expiry only; the documents themselves live in private storage.

## Phase 2 tables

- `carrier_records`: local census copy keyed by USDOT (no personal columns); `carrier_dataset_imports`
  records each import (status, counts, file hash); a failed import leaves the previous data in place.
- `carrier_lookup_logs`: one row per provider attempt (outcome, latency) for health metrics.
- `funnel_events`: assessment → registration → checkout → payment → refund/cancellation, unique `dedupe_key`.
- `onboarding_responses` gains session/visitor keys, confirmed carrier snapshot, recovery consent and token hash.
- Billing: `subscriptions.stripe_checkout_session_id`, `invoices.subscription_id`,
  `payment_transactions.refunded_cents`, `livemode` flags.
- Constraints: one live (ACTIVE/TRIALING/PAST_DUE) subscription per organization; one live
  organization per USDOT number; refunded amount between 0 and the payment amount.

## Phase 3 changes (`20261208140000_phase3_core_saas`, additive only)

- `compliance_tasks`: `source` (`rule` | `record` | `custom`, CHECK constraint), `source_ref` (dedupe key
  for generated tasks), `recurrence` (JSON), `created_by_id`, `completed_by_id`, `completion_note`;
  indexes on `(organization_id, driver_id)` and `(organization_id, vehicle_id)`.
- `documents`: `description`, `dq_item_key` (links a file to a DQ checklist item); driver/vehicle
  indexes and a `lower(title)` search index. `document_versions`: `scanner`, `scan_detail`.
- `drivers`: `cdl_required`, `last_mvr_review_on`, `last_clearinghouse_query_on`, `notes`.
- `vehicles`: `gvwr_pounds`, `ifta_qualified`, `irp_apportioned`, `notes`.
- `organizations.compliance_facts` (+ `_updated_at`): the operation profile answers that drive rule
  applicability; missing facts mean "unknown", never "violation".
- `subscriptions.last_stripe_event_at`: newest applied Stripe event, so older events delivered late
  cannot roll the subscription back.

## Commands

```bash
pnpm db:migrate        # prisma migrate dev (local)
pnpm db:deploy         # prisma migrate deploy (CI / prod)
pnpm db:seed           # synthetic seed data (never real customers)
pnpm db:reset          # drop, migrate, seed (local only; destructive, ask first)
```

## Backups & restore

Production uses managed Postgres (RDS/Aurora) with automated daily snapshots + PITR (≥ 14 days).
A restore drill (`docs/DEPLOYMENT.md#restore-drill`) must be performed before launch and quarterly.
