BEGIN;
-- CreateEnum
CREATE TYPE "DatasetImportStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "billing_reason" TEXT,
ADD COLUMN     "livemode" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "subscription_id" UUID;

-- AlterTable
ALTER TABLE "marketing_attributions" ADD COLUMN     "user_id" UUID;

-- AlterTable
ALTER TABLE "onboarding_responses" ADD COLUMN     "carrier_confirmed_at" TIMESTAMP(3),
ADD COLUMN     "carrier_snapshot_id" UUID,
ADD COLUMN     "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "recovery_consent_at" TIMESTAMP(3),
ADD COLUMN     "recovery_email" TEXT,
ADD COLUMN     "recovery_email_sent_at" TIMESTAMP(3),
ADD COLUMN     "recovery_token_hash" TEXT,
ADD COLUMN     "user_id" UUID,
ADD COLUMN     "visitor_key" TEXT;

-- AlterTable
ALTER TABLE "payment_transactions" ADD COLUMN     "livemode" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "refunded_cents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stripe_invoice_id" TEXT;

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "activated_at" TIMESTAMP(3),
ADD COLUMN     "last_payment_failed_at" TIMESTAMP(3),
ADD COLUMN     "livemode" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripe_checkout_session_id" TEXT,
ADD COLUMN     "stripe_price_id" TEXT;

-- CreateTable
CREATE TABLE "carrier_records" (
    "usdot_number" TEXT NOT NULL,
    "legal_name" TEXT,
    "dba_name" TEXT,
    "mc_numbers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status_code" TEXT,
    "carrier_operation" TEXT,
    "classification" TEXT,
    "phy_street" TEXT,
    "phy_city" TEXT,
    "phy_state" TEXT,
    "phy_zip" TEXT,
    "phy_country" TEXT,
    "mail_city" TEXT,
    "mail_state" TEXT,
    "mail_zip" TEXT,
    "mail_country" TEXT,
    "power_units" INTEGER,
    "trucks" INTEGER,
    "total_drivers" INTEGER,
    "total_cdl" INTEGER,
    "hazmat" BOOLEAN,
    "cargo" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mcs150_date" DATE,
    "mcs150_mileage" INTEGER,
    "mcs150_mileage_year" INTEGER,
    "add_date" DATE,
    "safety_rating" TEXT,
    "safety_rating_date" DATE,
    "import_id" UUID NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carrier_records_pkey" PRIMARY KEY ("usdot_number")
);

-- CreateTable
CREATE TABLE "carrier_dataset_imports" (
    "id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" "DatasetImportStatus" NOT NULL DEFAULT 'RUNNING',
    "file_name" TEXT,
    "file_sha256" TEXT,
    "source_published_at" TIMESTAMP(3),
    "rows_read" INTEGER NOT NULL DEFAULT 0,
    "rows_applied" INTEGER NOT NULL DEFAULT 0,
    "rows_rejected" INTEGER NOT NULL DEFAULT 0,
    "rows_removed" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "carrier_dataset_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carrier_lookup_logs" (
    "id" UUID NOT NULL,
    "usdot_number" TEXT,
    "provider" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "cache_hit" BOOLEAN NOT NULL DEFAULT false,
    "latency_ms" INTEGER NOT NULL,
    "is_test_data" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carrier_lookup_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "funnel_events" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "dedupe_key" TEXT,
    "visitor_key" TEXT,
    "session_key" TEXT,
    "user_id" UUID,
    "organization_id" UUID,
    "value_cents" INTEGER,
    "currency" TEXT,
    "livemode" BOOLEAN NOT NULL DEFAULT false,
    "properties" JSONB NOT NULL DEFAULT '{}',
    "client_reported_at" TIMESTAMP(3),
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "funnel_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "carrier_records_mc_numbers_idx" ON "carrier_records" USING GIN ("mc_numbers");

-- CreateIndex
CREATE INDEX "carrier_records_legal_name_idx" ON "carrier_records"("legal_name");

-- CreateIndex
CREATE INDEX "carrier_dataset_imports_status_started_at_idx" ON "carrier_dataset_imports"("status", "started_at");

-- CreateIndex
CREATE INDEX "carrier_lookup_logs_created_at_idx" ON "carrier_lookup_logs"("created_at");

-- CreateIndex
CREATE INDEX "carrier_lookup_logs_provider_created_at_idx" ON "carrier_lookup_logs"("provider", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "funnel_events_dedupe_key_key" ON "funnel_events"("dedupe_key");

-- CreateIndex
CREATE INDEX "funnel_events_name_occurred_at_idx" ON "funnel_events"("name", "occurred_at");

-- CreateIndex
CREATE INDEX "funnel_events_organization_id_idx" ON "funnel_events"("organization_id");

-- CreateIndex
CREATE INDEX "funnel_events_visitor_key_idx" ON "funnel_events"("visitor_key");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_responses_recovery_token_hash_key" ON "onboarding_responses"("recovery_token_hash");

-- CreateIndex
CREATE INDEX "onboarding_responses_completed_at_last_activity_at_idx" ON "onboarding_responses"("completed_at", "last_activity_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_stripe_invoice_id_key" ON "payment_transactions"("stripe_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_stripe_checkout_session_id_key" ON "subscriptions"("stripe_checkout_session_id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written constraints (not expressible in the Prisma schema)
-- One live organization per USDOT number (prevents duplicate company accounts).
CREATE UNIQUE INDEX "organizations_usdot_live_key" ON "organizations" ("usdot_number") WHERE "usdot_number" IS NOT NULL AND "deleted_at" IS NULL;
-- At most one paid-state subscription per organization.
CREATE UNIQUE INDEX "subscriptions_one_live_per_org" ON "subscriptions" ("organization_id") WHERE "status" IN ('ACTIVE', 'TRIALING', 'PAST_DUE');
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_refunded_range" CHECK ("refunded_cents" >= 0 AND "refunded_cents" <= "amount_cents");
ALTER TABLE "carrier_dataset_imports" ADD CONSTRAINT "carrier_dataset_imports_counts_nonneg" CHECK ("rows_read" >= 0 AND "rows_applied" >= 0 AND "rows_rejected" >= 0 AND "rows_removed" >= 0);

COMMIT;
