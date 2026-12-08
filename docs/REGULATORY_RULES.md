# Regulatory Rules

> **Status: every rule in this catalog is a candidate awaiting professional review.**
> Nothing here is legal advice. Rules are seeded with `review_status = PENDING_PROFESSIONAL_REVIEW`
> and `is_active = false`. A rule produces customer-facing tasks only after a qualified
> compliance professional approves a version and an administrator activates it.

## Principles

1. **No hardcoded law.** Requirements, deadlines and reminder schedules live in
   `compliance_rule_versions` and are editable through the admin console with full versioning.
2. **Cite the source.** Every version carries `source_citation` (e.g. `49 CFR 390.19`) and
   `source_url` pointing to eCFR / FMCSA, plus `effective_date` and `last_reviewed_at`.
3. **Unknown is a valid answer.** If the engine lacks the data to decide applicability, the task is
   created with status `APPLICABILITY_UNKNOWN` and asks the customer to confirm. Missing public data
   is never presented as a violation.
4. **Provenance everywhere.** Assessment items are labelled *Verified public record*,
   *You told us*, or *Needs professional review*.
5. **Readiness ≠ compliance.** The dashboard readiness indicator is the share of applicable tasks
   completed. It is not a safety rating and never claims legal compliance.

## Rule version structure

| Field | Meaning |
|---|---|
| `key` (on rule) | Stable identifier, e.g. `RULE-MCS150-BIENNIAL` |
| `title`, `description`, `instructions` | Customer-facing text |
| `category` | One of the compliance categories (FMCSA registration, MCS-150, UCR, …) |
| `jurisdiction` | `US-FEDERAL` or a state code |
| `subject_type` | `ORGANIZATION`, `DRIVER` or `VEHICLE` (one task per subject) |
| `applicability` | Condition tree (below) |
| `required_evidence` | List of document categories / descriptions |
| `deadline_logic` | Declarative deadline (below) |
| `recurrence` | `{ "every": { "months": 24 } }`, `{ "every": { "years": 1 } }`, or null |
| `reminder_schedule_days` | Days before due (negative = after), default `90,60,30,14,7,1,0,-1` |
| `source_citation`, `source_url`, `effective_date`, `last_reviewed_at` | Source tracking |
| `review_status` | `DRAFT → PENDING_PROFESSIONAL_REVIEW → APPROVED → RETIRED` |
| `version` | Monotonic per rule; tasks reference the version that created them |

### Applicability condition tree

```json
{ "all": [
  { "fact": "operation.interstate", "op": "eq", "value": true },
  { "any": [
    { "fact": "fleet.powerUnits", "op": "gte", "value": 1 },
    { "fact": "profile.hasUsdot", "op": "eq", "value": true }
  ]}
]}
```

Operators: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `exists`. Combinators: `all`, `any`, `not`.
Evaluation is three-valued: if any required fact is unknown the result is `UNKNOWN`
(→ task status `APPLICABILITY_UNKNOWN`), not `false`.

Available facts (Phase 3 engine): `profile.hasUsdot`, `profile.isNewEntrant`,
`profile.monthsSinceAuthority`, `operation.interstate`, `operation.forHire`, `cargo.hazmat`,
`cargo.types`, `fleet.powerUnits`, `fleet.drivers`, `fleet.requiresCdl`, `fleet.gvwrOver10k`,
`program.drugAlcohol`, `driver.licenseClass`, `driver.medicalCertExpiresOn`,
`vehicle.type`, `vehicle.inspectionExpiresOn`, `ifta.qualifiedVehicle`, `irp.apportioned`.

### Deadline logic types

| `type` | Example | Meaning |
|---|---|---|
| `anchor_field` | `{ "type":"anchor_field", "field":"driver.medicalCertExpiresOn" }` | Due on a stored date |
| `anchor_offset` | `{ "type":"anchor_offset", "field":"vehicle.lastInspectionOn", "offset":{"months":12} }` | Date + offset |
| `annual_fixed` | `{ "type":"annual_fixed", "month":12, "day":31 }` | Same date each year |
| `quarterly_following_month_end` | IFTA-style | Last day of month after quarter end |
| `usdot_digit_schedule` | MCS-150 | Month from last digit, year parity from next-to-last digit |
| `relative_to_start` | `{ "type":"relative_to_start", "field":"profile.authorityGrantedOn", "offset":{"months":12} }` | New-entrant windows |
| `none` | | No deadline (one-off checklist item) |

## Candidate rule catalog (all pending professional review)

| Key | Category | Summary (to be validated) | Citation to verify |
|---|---|---|---|
| RULE-USDOT-REGISTRATION | FMCSA registration | Interstate CMV operators (and some intrastate per state law) need a USDOT number | 49 CFR 390.19, 390.201 |
| RULE-MCS150-BIENNIAL | MCS-150 | Biennial update; month by last USDOT digit, year by next-to-last digit parity | 49 CFR 390.19(b)(2) |
| RULE-OPERATING-AUTHORITY | Operating authority | For-hire interstate carriers of regulated commodities need MC authority | 49 CFR Part 365 |
| RULE-BOC3 | BOC-3 | Process agent designation on file for authority holders | 49 CFR Part 366 |
| RULE-UCR-ANNUAL | UCR | Annual UCR registration for interstate carriers; registration year and enforcement dates to be confirmed each year | UCR Agreement; 49 U.S.C. 14504a |
| RULE-INSURANCE-FILING | Insurance | Minimum financial responsibility on file; amounts depend on cargo | 49 CFR Part 387 |
| RULE-DQ-FILE | Driver qualification | Maintain a DQ file per driver | 49 CFR 391.51 |
| RULE-MED-CERT | Medical certificates | Track medical examiner certificate expiry (max certificate period to be confirmed) | 49 CFR 391.41–391.45 |
| RULE-CDL-EXPIRY | CDL | Track CDL expiration where CDL required | 49 CFR Part 383 |
| RULE-MVR-ANNUAL | MVR review | Annual driving record inquiry and review | 49 CFR 391.25 |
| RULE-DA-PROGRAM | Drug & alcohol | Testing program for CDL drivers | 49 CFR Part 382, Part 40 |
| RULE-CLEARINGHOUSE-QUERY | Clearinghouse | Pre-employment full query and annual queries for CDL drivers | 49 CFR 382.701 |
| RULE-HOS-RECORDS | Hours of service | Records of duty status retention | 49 CFR Part 395 |
| RULE-ELD | ELD | ELD required unless an exception applies | 49 CFR 395.8, Subpart B |
| RULE-ANNUAL-INSPECTION | Periodic inspection | Annual periodic inspection per CMV | 49 CFR 396.17 |
| RULE-MAINT-RECORDS | Vehicle maintenance | Systematic inspection, repair & maintenance records | 49 CFR 396.3 |
| RULE-IFTA-QUARTERLY | IFTA | Quarterly fuel tax returns for qualified motor vehicles | IFTA Articles of Agreement |
| RULE-IRP | IRP | Apportioned registration renewal | IRP Plan |
| RULE-ACCIDENT-REGISTER | Accident records | Maintain accident register | 49 CFR 390.15 |
| RULE-NEW-ENTRANT-AUDIT | New entrant | Safety audit during the new entrant monitoring period | 49 CFR Part 385 Subpart D |

Each row becomes a seed `compliance_rules` + version 1 with `is_active=false`.

## Review workflow

1. Author (admin) drafts a version → `DRAFT`.
2. Submits for review → `PENDING_PROFESSIONAL_REVIEW`; reviewer name and date recorded.
3. Reviewer approves → `APPROVED`; admin may set it as current and activate the rule.
4. Changes create a new version; existing open tasks keep their version until regenerated.
5. `last_reviewed_at` older than the configured interval (default 12 months) flags the rule
   on the admin "Regulatory content review" queue.

## Dependencies before launch

- Qualified compliance professional (and counsel for disclaimers) to validate each rule.
- Confirm current-year UCR fees/dates, insurance minimums, and any state intrastate thresholds.
- Decide initial scope: general freight, interstate, non-hazmat first (per spec §3).
