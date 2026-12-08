-- Audit logs are append-only: block UPDATE and DELETE at the database level.
CREATE OR REPLACE FUNCTION audit_logs_block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_logs_block_mutation();

-- Financial sanity checks.
ALTER TABLE "subscription_plans"
  ADD CONSTRAINT subscription_plans_prices_non_negative
  CHECK (monthly_price_cents >= 0 AND (annual_price_cents IS NULL OR annual_price_cents >= 0)
         AND (weekly_price_cents IS NULL OR weekly_price_cents >= 0)
         AND extra_vehicle_cents >= 0 AND extra_driver_cents >= 0);
ALTER TABLE "services" ADD CONSTRAINT services_price_non_negative CHECK (price_cents >= 0);
ALTER TABLE "refunds" ADD CONSTRAINT refunds_amount_positive CHECK (amount_cents > 0);
ALTER TABLE "promo_codes" ADD CONSTRAINT promo_codes_percent_range
  CHECK (percent_off IS NULL OR (percent_off > 0 AND percent_off <= 100));
