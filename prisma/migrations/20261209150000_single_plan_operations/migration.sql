-- One public subscription. Existing plan rows and their subscriptions stay, so a current
-- billing agreement is not rewritten. New signups use truckpilot only.

ALTER TABLE "organizations" ADD COLUMN "intake_local_part" TEXT;
CREATE UNIQUE INDEX "organizations_intake_local_part_key" ON "organizations"("intake_local_part");

CREATE TABLE "inbound_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "provider_message_id" TEXT NOT NULL,
  "from_email" TEXT NOT NULL,
  "subject" TEXT,
  "status" TEXT NOT NULL,
  "rejection_reason" TEXT,
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inbound_messages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inbound_messages_provider_message_id_key" ON "inbound_messages"("provider_message_id");
CREATE INDEX "inbound_messages_organization_id_received_at_idx" ON "inbound_messages"("organization_id", "received_at");
ALTER TABLE "inbound_messages" ADD CONSTRAINT "inbound_messages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "unfiled_documents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "inbound_message_id" UUID NOT NULL,
  "file_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "storage_key" TEXT NOT NULL,
  "sha256" TEXT NOT NULL,
  "scan_status" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'UNFILED',
  "document_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "unfiled_documents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "unfiled_documents_organization_id_sha256_key" ON "unfiled_documents"("organization_id", "sha256");
CREATE INDEX "unfiled_documents_organization_id_status_idx" ON "unfiled_documents"("organization_id", "status");
ALTER TABLE "unfiled_documents" ADD CONSTRAINT "unfiled_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "unfiled_documents" ADD CONSTRAINT "unfiled_documents_inbound_message_id_fkey" FOREIGN KEY ("inbound_message_id") REFERENCES "inbound_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "public_inspections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "source_id" TEXT NOT NULL,
  "inspected_on" DATE,
  "report_state" TEXT,
  "location" TEXT,
  "level" TEXT,
  "violation_count" INTEGER,
  "out_of_service" BOOLEAN,
  "content_hash" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "retrieved_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "public_inspections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "public_inspections_organization_id_source_id_key" ON "public_inspections"("organization_id", "source_id");
CREATE INDEX "public_inspections_organization_id_inspected_on_idx" ON "public_inspections"("organization_id", "inspected_on");
ALTER TABLE "public_inspections" ADD CONSTRAINT "public_inspections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "public_crashes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "source_id" TEXT NOT NULL,
  "crash_date" DATE,
  "report_state" TEXT,
  "location" TEXT,
  "classification" TEXT,
  "fatalities" INTEGER,
  "injuries" INTEGER,
  "tow_away" BOOLEAN,
  "content_hash" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "retrieved_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "public_crashes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "public_crashes_organization_id_source_id_key" ON "public_crashes"("organization_id", "source_id");
CREATE INDEX "public_crashes_organization_id_crash_date_idx" ON "public_crashes"("organization_id", "crash_date");
ALTER TABLE "public_crashes" ADD CONSTRAINT "public_crashes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "carrier_monitor_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "field" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "previous_value" TEXT,
  "current_value" TEXT,
  "source" TEXT NOT NULL,
  "retrieved_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "carrier_monitor_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "carrier_monitor_events_organization_id_created_at_idx" ON "carrier_monitor_events"("organization_id", "created_at");
ALTER TABLE "carrier_monitor_events" ADD CONSTRAINT "carrier_monitor_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "monthly_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "period_year" INTEGER NOT NULL,
  "period_month" INTEGER NOT NULL,
  "summary" JSONB NOT NULL,
  "storage_key" TEXT,
  "emailed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "monthly_reports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "monthly_reports_organization_id_period_year_period_month_key" ON "monthly_reports"("organization_id", "period_year", "period_month");
ALTER TABLE "monthly_reports" ADD CONSTRAINT "monthly_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "clearinghouse_queries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "driver_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "completed_on" DATE,
  "next_due_on" DATE,
  "notes" TEXT,
  "document_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "clearinghouse_queries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "clearinghouse_queries_organization_id_driver_id_idx" ON "clearinghouse_queries"("organization_id", "driver_id");
ALTER TABLE "clearinghouse_queries" ADD CONSTRAINT "clearinghouse_queries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clearinghouse_queries" ADD CONSTRAINT "clearinghouse_queries_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "driver_applications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "applicant" JSONB,
  "consent_at" TIMESTAMP(3),
  "submitted_at" TIMESTAMP(3),
  "driver_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "driver_applications_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "driver_applications_token_hash_key" ON "driver_applications"("token_hash");
CREATE INDEX "driver_applications_organization_id_status_idx" ON "driver_applications"("organization_id", "status");
ALTER TABLE "driver_applications" ADD CONSTRAINT "driver_applications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "accident_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "occurred_at" TIMESTAMP(3) NOT NULL,
  "location" TEXT NOT NULL,
  "driver_id" UUID,
  "vehicle_id" UUID,
  "description" TEXT NOT NULL,
  "injuries" INTEGER,
  "fatalities" INTEGER,
  "towed" BOOLEAN,
  "insurance_claim_ref" TEXT,
  "corrective_action" TEXT,
  "notes" TEXT,
  "post_accident_test" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "accident_records_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "accident_records_organization_id_occurred_at_idx" ON "accident_records"("organization_id", "occurred_at");
ALTER TABLE "accident_records" ADD CONSTRAINT "accident_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "accident_records" ADD CONSTRAINT "accident_records_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "accident_records" ADD CONSTRAINT "accident_records_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "background_job_runs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "detail" TEXT,
  "stats" JSONB,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMP(3),
  CONSTRAINT "background_job_runs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "background_job_runs_name_started_at_idx" ON "background_job_runs"("name", "started_at");

UPDATE "subscription_plans"
SET "is_purchasable" = false, "is_visible" = false, "highlight" = false
WHERE "key" IN ('starter', 'professional', 'managed', 'fleet');

INSERT INTO "subscription_plans" (
  "id", "key", "name", "tagline", "monthly_price_cents", "annual_price_cents",
  "included_vehicles", "included_drivers", "extra_vehicle_cents", "extra_driver_cents",
  "max_vehicles", "max_drivers", "is_purchasable", "is_visible", "highlight", "sort_order", "feature_bullets", "updated_at"
) VALUES (
  gen_random_uuid(), 'truckpilot', 'TruckPilot Pro', 'One subscription for the whole platform',
  2900, NULL, 1, 2, 0, 0, 1, 2, true, true, true, 0, ARRAY[]::TEXT[], CURRENT_TIMESTAMP
) ON CONFLICT ("key") DO NOTHING;

INSERT INTO "plan_entitlements" ("id", "plan_id", "key", "enabled")
SELECT gen_random_uuid(), p."id", k."key", true
FROM "subscription_plans" p
CROSS JOIN (
  VALUES
    ('feature.dashboard'),
    ('feature.checklist'),
    ('feature.reminders'),
    ('feature.fleet'),
    ('feature.documents'),
    ('feature.public_record'),
    ('feature.dq_files'),
    ('feature.academy'),
    ('feature.templates'),
    ('feature.audit_center'),
    ('feature.document_intake'),
    ('feature.public_safety'),
    ('feature.monthly_report'),
    ('feature.clearinghouse'),
    ('feature.driver_applications'),
    ('feature.accident_register'),
    ('support.email')
) AS k("key")
WHERE p."key" = 'truckpilot'
ON CONFLICT ("plan_id", "key") DO NOTHING;

-- Existing subscribers keep their price. They also receive the new software features.
INSERT INTO "plan_entitlements" ("id", "plan_id", "key", "enabled")
SELECT gen_random_uuid(), p."id", k."key", true
FROM "subscription_plans" p
CROSS JOIN (
  VALUES
    ('feature.document_intake'),
    ('feature.public_safety'),
    ('feature.monthly_report'),
    ('feature.clearinghouse'),
    ('feature.driver_applications'),
    ('feature.accident_register'),
    ('feature.dq_files'),
    ('feature.audit_center')
) AS k("key")
WHERE p."key" IN ('starter', 'professional')
ON CONFLICT ("plan_id", "key") DO NOTHING;
