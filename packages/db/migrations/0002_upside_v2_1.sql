-- Migration 0002: Upside V2.1 (Admin, Pluggy por espaço, Reconciliação, WhatsApp, Cartões, Temas Dark/Light)
-- IMPORTANTE: Faça backup com `pg_dump` antes de aplicar em produção!

BEGIN;

-- 1. user: role, suspended, must_change_password
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT 'user';
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "suspended" boolean NOT NULL DEFAULT false;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "must_change_password" boolean NOT NULL DEFAULT false;

-- 2. user_preferences: migrar 5 temas antigos para dark / light
UPDATE "user_preferences"
SET "theme" = CASE
  WHEN "theme" IN ('light', 'light-blue') THEN 'light'
  WHEN "theme" = 'system' THEN 'system'
  ELSE 'dark'
END;

-- 3. financial_account: saldo oficial Pluggy + identificadores de conta
ALTER TABLE "financial_account" ADD COLUMN IF NOT EXISTS "pluggy_balance_minor" bigint;
ALTER TABLE "financial_account" ADD COLUMN IF NOT EXISTS "account_number" text;
ALTER TABLE "financial_account" ADD COLUMN IF NOT EXISTS "owner_tax_id" text;

-- 4. transaction: origin, review_status, merged_into_id, transfer_ignore, receipt, CNPJ, itens
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "origin" text NOT NULL DEFAULT 'manual';
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "review_status" text NOT NULL DEFAULT 'confirmed';
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "merged_into_id" text;
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "transfer_ignore" boolean NOT NULL DEFAULT false;
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "receipt_url" text;
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "merchant_cnpj" text;
ALTER TABLE "transaction" ADD COLUMN IF NOT EXISTS "extracted_items" jsonb;

-- Índice único parcial (space_id, external_id) para impedir duplicação futura de transações Pluggy
CREATE UNIQUE INDEX IF NOT EXISTS "tx_space_external_unique_idx"
  ON "transaction" ("space_id", "external_id")
  WHERE "external_id" IS NOT NULL AND "deleted_at" IS NULL;

-- 5. credit_card_profile: level, available_limit_minor, color, logo_url
ALTER TABLE "credit_card_profile" ADD COLUMN IF NOT EXISTS "available_limit_minor" bigint;
ALTER TABLE "credit_card_profile" ADD COLUMN IF NOT EXISTS "level" text NOT NULL DEFAULT 'standard';
ALTER TABLE "credit_card_profile" ADD COLUMN IF NOT EXISTS "color" text NOT NULL DEFAULT '#005AFF';
ALTER TABLE "credit_card_profile" ADD COLUMN IF NOT EXISTS "logo_url" text;

-- 6. subscription: rastreamento de último pagamento
ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "last_paid_at" timestamptz;
ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "last_paid_cycle" text;
ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "last_paid_transaction_id" text;

-- 7. pluggy_credential: migrar PK de user_id para space_id (preservando dados existentes)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'pluggy_credential' AND column_name = 'user_id'
  ) THEN
    ALTER TABLE "pluggy_credential" ADD COLUMN IF NOT EXISTS "space_id" text;
    ALTER TABLE "pluggy_credential" ADD COLUMN IF NOT EXISTS "updated_by_user_id" text;
    ALTER TABLE "pluggy_credential" ADD COLUMN IF NOT EXISTS "encrypted_previous_webhook_signing_secret" text;
    ALTER TABLE "pluggy_credential" ADD COLUMN IF NOT EXISTS "webhook_key" text;
    ALTER TABLE "pluggy_credential" ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'configured';
    ALTER TABLE "pluggy_credential" ADD COLUMN IF NOT EXISTS "rotated_at" timestamptz;

    UPDATE "pluggy_credential" pc
    SET
      "space_id" = COALESCE(
        pc."default_space_id",
        (SELECT m."organization_id" FROM "member" m WHERE m."user_id" = pc."user_id" ORDER BY m."created_at" ASC LIMIT 1)
      ),
      "updated_by_user_id" = pc."user_id",
      "webhook_key" = COALESCE(pc."webhook_secret", md5(random()::text || clock_timestamp()::text))
    WHERE pc."space_id" IS NULL;

    DELETE FROM "pluggy_credential" WHERE "space_id" IS NULL;

    ALTER TABLE "pluggy_credential" DROP CONSTRAINT IF EXISTS "pluggy_credential_pkey";
    ALTER TABLE "pluggy_credential" ALTER COLUMN "space_id" SET NOT NULL;
    ALTER TABLE "pluggy_credential" ALTER COLUMN "webhook_key" SET NOT NULL;
    ALTER TABLE "pluggy_credential" ADD PRIMARY KEY ("space_id");
    ALTER TABLE "pluggy_credential"
      ADD CONSTRAINT "pluggy_credential_space_id_fk"
      FOREIGN KEY ("space_id") REFERENCES "organization"("id") ON DELETE CASCADE;
    ALTER TABLE "pluggy_credential"
      ADD CONSTRAINT "pluggy_credential_updated_by_fk"
      FOREIGN KEY ("updated_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS "pluggy_credential_webhook_key_idx" ON "pluggy_credential"("webhook_key");

    ALTER TABLE "pluggy_credential" DROP COLUMN IF EXISTS "user_id";
    ALTER TABLE "pluggy_credential" DROP COLUMN IF EXISTS "default_space_id";
    ALTER TABLE "pluggy_credential" DROP COLUMN IF EXISTS "webhook_secret";
  END IF;
END $$;

-- 8. Novas tabelas: Admin, Reconciliação, WhatsApp, IA Usage
CREATE TABLE IF NOT EXISTS "global_integration_config" (
  "key" text PRIMARY KEY,
  "encrypted_payload" text,
  "public_config" jsonb,
  "masked_hint" text,
  "enabled" boolean NOT NULL DEFAULT false,
  "updated_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "admin_audit_log" (
  "id" text PRIMARY KEY,
  "admin_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "action" text NOT NULL,
  "target_type" text,
  "target_id" text,
  "metadata" jsonb,
  "ip_address" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "admin_audit_log_created_idx" ON "admin_audit_log"("created_at");

CREATE TABLE IF NOT EXISTS "distinct_transaction_pair" (
  "id" text PRIMARY KEY,
  "space_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "tx_id_a" text NOT NULL REFERENCES "transaction"("id") ON DELETE CASCADE,
  "tx_id_b" text NOT NULL REFERENCES "transaction"("id") ON DELETE CASCADE,
  "reason" text NOT NULL DEFAULT 'not_duplicate',
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "distinct_tx_pair_unique_idx"
  ON "distinct_transaction_pair"("space_id", "tx_id_a", "tx_id_b");

CREATE TABLE IF NOT EXISTS "merchant_alias" (
  "id" text PRIMARY KEY,
  "space_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "match_type" text NOT NULL DEFAULT 'name',
  "match_key" text NOT NULL,
  "display_name" text NOT NULL,
  "category_id" text REFERENCES "category"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "merchant_alias_space_key_idx"
  ON "merchant_alias"("space_id", "match_type", "match_key");

CREATE TABLE IF NOT EXISTS "whatsapp_link" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "default_space_id" text REFERENCES "organization"("id") ON DELETE SET NULL,
  "phone_e164" text NOT NULL UNIQUE,
  "verified_at" timestamptz,
  "opt_out_at" timestamptz,
  "proactive_enabled" boolean NOT NULL DEFAULT true,
  "auto_merge_enabled" boolean NOT NULL DEFAULT false,
  "consent_accepted_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "whatsapp_link_user_idx" ON "whatsapp_link"("user_id");

CREATE TABLE IF NOT EXISTS "whatsapp_link_code" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "space_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "code" text NOT NULL UNIQUE,
  "expires_at" timestamptz NOT NULL,
  "used_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "whatsapp_link_code_user_idx" ON "whatsapp_link_code"("user_id");

CREATE TABLE IF NOT EXISTS "whatsapp_message_log" (
  "id" text PRIMARY KEY,
  "meta_message_id" text NOT NULL UNIQUE,
  "phone_e164" text NOT NULL,
  "user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "space_id" text REFERENCES "organization"("id") ON DELETE SET NULL,
  "direction" text NOT NULL DEFAULT 'inbound',
  "message_type" text NOT NULL DEFAULT 'text',
  "status" text NOT NULL DEFAULT 'received',
  "media_object_key" text,
  "error" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "whatsapp_msg_log_phone_idx" ON "whatsapp_message_log"("phone_e164", "created_at");

CREATE TABLE IF NOT EXISTS "ai_usage_daily" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "date" text NOT NULL,
  "provider" text NOT NULL,
  "task" text NOT NULL,
  "requests_count" integer NOT NULL DEFAULT 0,
  "estimated_cost_usd_cents" integer NOT NULL DEFAULT 0,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "ai_usage_daily_unique_idx"
  ON "ai_usage_daily"("user_id", "date", "provider", "task");

COMMIT;
