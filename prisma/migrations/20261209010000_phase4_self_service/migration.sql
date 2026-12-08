BEGIN;
-- AlterTable
ALTER TABLE "affiliate_clicks" ADD COLUMN     "source_page" TEXT,
ADD COLUMN     "user_id" UUID;

-- AlterTable
ALTER TABLE "affiliate_conversions" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'postback',
ADD COLUMN     "value_cents" INTEGER;

-- AlterTable
ALTER TABLE "affiliate_partners" ADD COLUMN     "commission_note" TEXT,
ADD COLUMN     "legal_reviewed_at" TIMESTAMP(3),
ADD COLUMN     "legal_reviewed_by" TEXT,
ADD COLUMN     "offer_summary" TEXT,
ADD COLUMN     "postback_secret_hash" TEXT,
ADD COLUMN     "tracking_url_template" TEXT;

-- AlterTable
ALTER TABLE "audit_items" ADD COLUMN     "auto_status" TEXT NOT NULL DEFAULT 'MISSING',
ADD COLUMN     "manual_status" TEXT,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "scope" TEXT NOT NULL DEFAULT 'org',
ADD COLUMN     "subject_id" UUID,
ADD COLUMN     "subject_label" TEXT;

-- AlterTable
ALTER TABLE "audit_preparations" ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "last_evaluated_at" TIMESTAMP(3),
ADD COLUMN     "package_generated_at" TIMESTAMP(3),
ADD COLUMN     "readiness_percent" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "audience" TEXT NOT NULL DEFAULT 'all',
ADD COLUMN     "estimated_minutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "level" TEXT NOT NULL DEFAULT 'beginner',
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sources" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "document_templates" ADD COLUMN     "body" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "downloads" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "summary" TEXT;

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "ai_processed_at" TIMESTAMP(3),
ADD COLUMN     "ai_status" TEXT;

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "ai_document_assist" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "data_purged_at" TIMESTAMP(3),
ADD COLUMN     "deletion_requested_at" TIMESTAMP(3),
ADD COLUMN     "deletion_requested_by_id" UUID,
ADD COLUMN     "deletion_scheduled_for" TIMESTAMP(3),
ADD COLUMN     "onboarding_state" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "retention_notices" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "subscription_plans" ADD COLUMN     "max_drivers" INTEGER,
ADD COLUMN     "max_vehicles" INTEGER,
ADD COLUMN     "stripe_extra_driver_price_id" TEXT,
ADD COLUMN     "stripe_extra_vehicle_price_id" TEXT;

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "fleet_usage_synced_at" TIMESTAMP(3),
ADD COLUMN     "stripe_extra_driver_item_id" TEXT,
ADD COLUMN     "stripe_extra_vehicle_item_id" TEXT;

-- CreateTable
CREATE TABLE "course_assignments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assigned_by_id" UUID,
    "due_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_articles" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'PRODUCT',
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "verified_by_name" TEXT,
    "verified_at" TIMESTAMP(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,
    "helpful_yes" INTEGER NOT NULL DEFAULT 0,
    "helpful_no" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "knowledge_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_support_messages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT,
    "outcome" TEXT NOT NULL,
    "article_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "ticket_id" UUID,
    "helpful" BOOLEAN,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_assignments_organization_id_user_id_idx" ON "course_assignments"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "course_assignments_organization_id_course_id_user_id_key" ON "course_assignments"("organization_id", "course_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_articles_slug_key" ON "knowledge_articles"("slug");

-- CreateIndex
CREATE INDEX "knowledge_articles_status_category_idx" ON "knowledge_articles"("status", "category");

-- CreateIndex
CREATE INDEX "ai_support_messages_organization_id_created_at_idx" ON "ai_support_messages"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "affiliate_conversions_partner_id_external_reference_key" ON "affiliate_conversions"("partner_id", "external_reference");

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "course_assignments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "course_assignments_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignments" ADD CONSTRAINT "course_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_support_messages" ADD CONSTRAINT "ai_support_messages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_support_messages" ADD CONSTRAINT "ai_support_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Knowledge base full-text search (used by the help center and the AI assistant retrieval).
CREATE INDEX "knowledge_articles_fts_idx" ON "knowledge_articles"
  USING GIN (to_tsvector('english', title || ' ' || summary || ' ' || body));
-- AI suggestion status values.
ALTER TABLE "documents" ADD CONSTRAINT "documents_ai_status_check"
  CHECK ("ai_status" IS NULL OR "ai_status" IN ('PENDING', 'READY', 'FAILED', 'SKIPPED', 'CONFIRMED', 'DISMISSED'));
ALTER TABLE "knowledge_articles" ADD CONSTRAINT "knowledge_articles_kind_check" CHECK ("kind" IN ('PRODUCT', 'REGULATORY'));
COMMIT;
