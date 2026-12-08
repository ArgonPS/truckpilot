# Product Specification (condensed)

The full specification supplied by the product owner is the source of truth; this file is a
section-by-section digest for engineers. Section numbers match the original.

> **Revision 2026-12-08 (Phase 4).** TruckPilot Pro is a fully automated, self-service SaaS. There are
> no compliance specialists, no individual manual document reviews and no managed compliance plan or
> one-time professional services. Where the sections below mention them, this revision wins. Revenue
> is subscriptions (configurable tiers, per-unit extra vehicles/drivers) plus partner referrals.

**1. Overview.** TruckPilot Pro (working name; branding configurable in `src/config/brand.ts`) is a
subscription trucking-compliance SaaS for US owner-operators and small/medium carriers: FMCSA/DOT
obligations, documents, deadlines, drivers, vehicles, education and partner offers.

**2. Objectives.** Google Ads + SEO acquisition, convert to monthly subscribers, automated
onboarding/assessments, low ops overhead, one-time services and affiliate revenue, multi-tenant
scale, fully remote operation, real retention value.

**3. Audience.** Independent drivers, owner-operators with authority, new carriers, fleets of 1–10
and 10–50. Start with general freight carriers. Must be very easy to use.

**4. Revenue.** Starter $29 and Professional $79 per month (Managed removed in Phase 4) (one vehicle included; extra
vehicles/drivers configurable). All pricing, features, limits, intervals, discounts and promos are
admin-configurable. ~~Managed plan~~ removed. ~~One-time services
marketplace~~ disabled (example prices $59–$299, configurable). Private fees must be clearly separate from
government fees; disclose where the official service is free.

**5. Roles.** Owner, fleet manager (no billing unless granted), driver, compliance specialist,
support agent, super administrator (audited).

**6. Marketing site.** 21 required pages; homepage in 10 sections; headline "Trucking compliance,
simplified."; CTA "Get My Free Compliance Assessment" / "View Plans". Must state it is an
independent private company, not a government agency. No fabricated reviews, stats,
certifications, endorsements or testimonials.

**7. Funnel.** Landing → USDOT lookup (authorized FMCSA sources; never infer or call missing data a
violation; show retrieval date) → conditional questionnaire (manual path without USDOT) → free
assessment with provenance labels and suggested plan → account creation with email verification and
preserved progress → hosted checkout with clear price/interval/fees/cancellation/renewal →
activation (entitlements, org, initial tasks, import data, onboarding checklist, welcome email).

**8. Dashboard.** Collapsible sidebar with 15 sections; overview shows org, USDOT, authority status,
active drivers/vehicles, upcoming/overdue, documents needing attention, activity, announcements,
specialist. Readiness indicator = checklist completion, explicitly not a government rating.

**9. Compliance engine.** Configurable, versioned rules (fields listed in REGULATORY_RULES.md);
nine task statuses; tasks carry instructions, deadlines, documents, references, assignees,
comments, activity. No unvalidated hardcoded legal deadlines.

**10. FMCSA data.** QCMobile API / census datasets behind a provider abstraction; normalize, cache,
periodic sync, change detection + notifications, source and sync date, outage/rate-limit handling,
customer confirmation; never silently overwrite verified customer data; no scraping; mock data
clearly marked.

**11–12. Drivers & vehicles.** Fields and profiles as listed; configurable DQ checklists; no SSNs or
unnecessary medical info; vehicle maintenance, inspections, mileage, reminders.

**13. Document vault.** 12 categories; upload, preview, search, expiry, versions, permissions,
review requests, temporary links, malware scan, retention. Private storage only. Optional AI
extraction, always human-confirmed, never certifies compliance or authenticity.

**14. Notifications.** Email, in-app, consent-based SMS; default reminders 90/60/30/14/7/1/0/after;
configurable; preferences, delivery logs, retries, dedupe.

**15. Safety Audit Center.** Readiness checklist, reviews of driver/vehicle/training records,
missing evidence, notes, specialist review, progress, exportable package with index. Never
guarantee passing.

**16. Academy.** 24 course categories; chapters, text/video, resources, quizzes, progress,
certificates (no implied government accreditation); admin CMS; professional review before publish.

**17. Services marketplace.** Service fields, 11-step purchase workflow, 9 order statuses; regulated
work only by qualified/authorized people; no automatic government submissions in MVP.

**18. Affiliates.** 12 partner categories; listing fields; track impressions, clicks, referrals,
conversions, commissions, payouts; no data sharing without authorization; follow insurance/finance
referral licensing rules.

**19. Billing.** Monthly/annual/optional weekly, USD, cards, ACH (if approved), upgrades/downgrades,
add-ons, promo codes, one-time purchases, invoices, receipts, dunning, refunds, cancellations,
entitlements. Hosted collection; verified idempotent webhooks; explicit recurring authorization;
easy cancellation; consent and authorization history.

**20. Support.** Tickets (categories, priority, messaging, attachments, internal notes, assignment,
escalation, email), knowledge base, FAQ; optional grounded AI assistant that escalates.

**21. Admin.** Business analytics (MRR, ARR, churn, CAC, LTV, ROAS, cohorts, workload…), customer
management, compliance management, content management; audit-log every sensitive action.

**22. Marketing infrastructure.** Ads conversion tracking, GA4, GTM, UTM, GCLID (consent),
first/last-touch attribution, funnel conversions, actual revenue with refund adjustments, A/B
architecture, keyword landing templates. Attribution stored on org and orders. No sensitive data to
ad platforms. Honest ad copy.

**23. UI/UX.** Original premium B2B look: deep navy, electric blue accent, green/amber/red status,
white/subtle gray; accessible, mobile-first, skeletons, empty states, confirmations, toasts.
Responsive web app; optional PWA.

**24. Stack.** Next.js App Router, TypeScript, Tailwind, shadcn/ui, Lucide, React Hook Form, Zod,
TanStack Table, Recharts; PostgreSQL + Prisma; AWS (S3, SES, SQS, managed Postgres, CDN);
Docker locally; secure auth with MFA; Stripe hosted checkout. Modular monolith.

**25. Database.** See DATABASE.md (all listed entities implemented).

**26. Security.** See SECURITY.md.

**27. Roadmap / 28. MVP.** See ROADMAP.md. MVP excludes managed compliance, filing assistance and
regulated partner services until fulfilment exists.

**29. Testing.** Unit, integration, Playwright E2E for the listed journeys; all core workflows
end-to-end before "done".

**30. Process.** Plan, document, then build phase by phase; lint/typecheck/test each phase;
disabled states instead of fake integrations; never deploy or enable live charges without explicit
authorization.
