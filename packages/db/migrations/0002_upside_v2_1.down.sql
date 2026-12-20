-- Rollback 0002: Upside V2.1
BEGIN;

DROP TABLE IF EXISTS "ai_usage_daily";
DROP TABLE IF EXISTS "whatsapp_message_log";
DROP TABLE IF EXISTS "whatsapp_link_code";
DROP TABLE IF EXISTS "whatsapp_link";
DROP TABLE IF EXISTS "merchant_alias";
DROP TABLE IF EXISTS "distinct_transaction_pair";
DROP TABLE IF EXISTS "admin_audit_log";
DROP TABLE IF EXISTS "global_integration_config";

DROP INDEX IF EXISTS "tx_space_external_unique_idx";

ALTER TABLE "subscription" DROP COLUMN IF EXISTS "last_paid_transaction_id";
ALTER TABLE "subscription" DROP COLUMN IF EXISTS "last_paid_cycle";
ALTER TABLE "subscription" DROP COLUMN IF EXISTS "last_paid_at";

ALTER TABLE "credit_card_profile" DROP COLUMN IF EXISTS "logo_url";
ALTER TABLE "credit_card_profile" DROP COLUMN IF EXISTS "color";
ALTER TABLE "credit_card_profile" DROP COLUMN IF EXISTS "level";
ALTER TABLE "credit_card_profile" DROP COLUMN IF EXISTS "available_limit_minor";

ALTER TABLE "transaction" DROP COLUMN IF EXISTS "extracted_items";
ALTER TABLE "transaction" DROP COLUMN IF EXISTS "merchant_cnpj";
ALTER TABLE "transaction" DROP COLUMN IF EXISTS "receipt_url";
ALTER TABLE "transaction" DROP COLUMN IF EXISTS "transfer_ignore";
ALTER TABLE "transaction" DROP COLUMN IF EXISTS "merged_into_id";
ALTER TABLE "transaction" DROP COLUMN IF EXISTS "review_status";
ALTER TABLE "transaction" DROP COLUMN IF EXISTS "origin";

ALTER TABLE "financial_account" DROP COLUMN IF EXISTS "owner_tax_id";
ALTER TABLE "financial_account" DROP COLUMN IF EXISTS "account_number";
ALTER TABLE "financial_account" DROP COLUMN IF EXISTS "pluggy_balance_minor";

ALTER TABLE "user" DROP COLUMN IF EXISTS "must_change_password";
ALTER TABLE "user" DROP COLUMN IF EXISTS "suspended";
ALTER TABLE "user" DROP COLUMN IF EXISTS "role";

COMMIT;
