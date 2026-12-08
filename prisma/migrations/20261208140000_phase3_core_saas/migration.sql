BEGIN;

-- AlterTable
ALTER TABLE "compliance_tasks" ADD COLUMN     "completed_by_id" UUID,
ADD COLUMN     "completion_note" TEXT,
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "recurrence" JSONB,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'rule',
ADD COLUMN     "source_ref" TEXT;

-- AlterTable
ALTER TABLE "document_versions" ADD COLUMN     "scan_detail" TEXT,
ADD COLUMN     "scanner" TEXT;

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "description" TEXT,
ADD COLUMN     "dq_item_key" TEXT;

-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "cdl_required" BOOLEAN,
ADD COLUMN     "last_clearinghouse_query_on" DATE,
ADD COLUMN     "last_mvr_review_on" DATE,
ADD COLUMN     "notes" TEXT;

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "compliance_facts" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "compliance_facts_updated_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "last_stripe_event_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "gvwr_pounds" INTEGER,
ADD COLUMN     "ifta_qualified" BOOLEAN,
ADD COLUMN     "irp_apportioned" BOOLEAN,
ADD COLUMN     "notes" TEXT;

-- CreateIndex
CREATE INDEX "compliance_tasks_organization_id_driver_id_idx" ON "compliance_tasks"("organization_id", "driver_id");

-- CreateIndex
CREATE INDEX "compliance_tasks_organization_id_vehicle_id_idx" ON "compliance_tasks"("organization_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_driver_id_idx" ON "documents"("organization_id", "driver_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_vehicle_id_idx" ON "documents"("organization_id", "vehicle_id");


-- Task source is one of a fixed set.
ALTER TABLE "compliance_tasks" ADD CONSTRAINT "compliance_tasks_source_check" CHECK ("source" IN ('rule', 'record', 'custom'));
-- Document title search.
CREATE INDEX "documents_title_lower_idx" ON "documents" (organization_id, lower(title));
COMMIT;
