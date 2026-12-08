# Security

Security is a product requirement. This document lists each control, where it lives, and its
status. **Status key:** ✅ implemented · 🟡 partial · ⏳ planned (phase).

## Identity and sessions
| Control | Status | Notes |
|---|---|---|
| Password hashing (scrypt via Better Auth) | ✅ | Hashes in `accounts.password`, never logged |
| Email verification required before app access | ✅ | `requireEmailVerification: true` |
| Password reset with expiring single-use token | ✅ | Tokens in `verifications` |
| TOTP MFA + backup codes | ✅ | Better Auth `twoFactor` plugin |
| MFA required for super admins | ✅ | `requireStaff()` refuses super-admin actions without `twoFactorEnabled` |
| Secure cookies (`HttpOnly`, `Secure` in prod, `SameSite=Lax`) | ✅ | Better Auth defaults + `useSecureCookies` in prod |
| Server-side session revocation | ✅ | Sessions stored in DB; suspend/deactivate deletes sessions |
| Login / sign-up rate limiting | ✅ | Better Auth rate limiter (DB storage) |

## Authorization and tenancy
| Control | Status | Notes |
|---|---|---|
| Server-side guard on every protected page/action/route | ✅ | `requireUser`, `requireOrgContext`, `requireStaff` |
| Permission keys, not role names, in checks | ✅ | `src/server/auth/permissions.ts` |
| Tenant scoping from session context only | ✅ | Services take `TenantContext`; IDs from client are re-checked against `organizationId` |
| Cross-organization access tests | ✅ | `tests/integration/tenant-isolation.test.ts` |
| Postgres row-level security (defense in depth) | ⏳ Phase 3 | Plan: `SET LOCAL app.org_id` per transaction + RLS policies on tenant tables |
| Audit logging of sensitive/admin actions | ✅ | `audit_logs`, append-only trigger |

## Input/output
| Control | Status | Notes |
|---|---|---|
| Zod validation on every action/route input | ✅ | `src/lib/validation` |
| SQL injection | ✅ | Prisma parameterized queries; no raw SQL with interpolation |
| XSS | ✅ | React escaping; no `dangerouslySetInnerHTML` except JSON-LD built from constants |
| CSRF | ✅ | Server Actions origin check; Better Auth origin check; webhooks signature-verified |
| Security headers (HSTS, frame-deny, nosniff, referrer policy) | ✅ | `next.config.ts` |
| Content Security Policy | ⏳ Phase 2 | Nonce-based CSP once GTM is added |
| Public endpoint rate limiting | 🟡 | In-memory limiter for single instance; Phase 2 move to Postgres/Redis-backed |

## Documents
| Control | Status | Notes |
|---|---|---|
| Private storage only, no public URLs | ✅ | Local disk (dev) or S3 with SSE-KMS; keys are `org/<orgId>/doc/<docId>/v<n>-<random>` paths |
| Tenant isolation | ✅ | Every query filters by `ctx.organizationId`; driver users see only their own records; fleet-manager scope respected |
| Expiring signed URLs (5 min) | ✅ | S3 presigned GET, or HMAC token for `/api/files/[token]` locally |
| File type/size validation (magic bytes, not extension) | ✅ | PDF, PNG, JPEG, WEBP, HEIC; 25 MB |
| Malware scanning, quarantine on detection | ✅ | Not downloadable until `CLEAN`; ClamAV or GuardDuty in prod; dev scanner refused in prod |
| Safe previews | ✅ | `Content-Disposition` + `nosniff`; non-PDF files served with a sandbox CSP |
| Read-only access after cancellation/lapse | ✅ | Uploads and edits blocked; downloads allowed during retention |
| Retention & deletion | ⏳ | Policy published (90 days read-only, then deletion with notice); automatic purge job not built |

## Payments
| Control | Status | Notes |
|---|---|---|
| Hosted checkout; no card/bank data touches our servers | ✅ | Stripe Checkout / Billing Portal |
| Webhook signature verification + idempotency | ✅ | Raw-body signature check; `webhook_events` unique key; minimal payload stored |
| Paid access only after confirmed payment | ✅ | Entitlements from webhook-synced subscription status; out-of-order events ignored by timestamp |
| No indefinite unpaid access | ✅ | Past-due grace (admin setting, ≤ 30 days), then read-only; missed renewals expire after a short tolerance |
| Live charges disabled by default | ✅ | Live key refused unless `STRIPE_LIVE_PAYMENTS_ENABLED=true` + admin toggle; live events ignored |
| Refunds | ✅ | Staff permission `admin:billing:refund`, audited, idempotency key |
| Consent and payment authorization records | ✅ schema | `consent_records`, `payment_authorizations` |

## Secrets, logging, ops
- Secrets only in environment variables / AWS Secrets Manager; `.env*` git-ignored; `.env.example` has no values.
- Structured logger redacts `password`, `token`, `secret`, `authorization`, `cookie` keys.
- No real customer data in seeds or fixtures; seed data uses reserved domains (`example.com`) and fictitious USDOT numbers flagged as test data.
- Dependency scanning: `pnpm audit` in CI + Dependabot (Phase 2, once repo exists).
- Backups: managed Postgres PITR; S3 versioning; documented restore drill (DEPLOYMENT.md).
- Data export & deletion: owner-initiated export (Phase 3) and deletion → anonymize PII, keep financial ledger as legally required.

## Advertising data boundaries
Only non-sensitive conversion events (event name, plan, value, transaction id) are sent to ad
platforms, and tags load only after consent (Consent Mode v2 defaults to denied). No email or other
personal identifiers are sent. Never driver data, documents, compliance findings or financial details.
GCLID stored only when ad-measurement consent is present.
