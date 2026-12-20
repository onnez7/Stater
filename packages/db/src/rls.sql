-- Idempotent Postgres setup for Stater (pgvector + RLS foundation)

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE IF EXISTS audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_log_space_isolation ON audit_log;
CREATE POLICY audit_log_space_isolation
  ON audit_log
  USING (
    space_id IS NULL
    OR current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS financial_account ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS financial_account_space_isolation ON financial_account;
CREATE POLICY financial_account_space_isolation
  ON financial_account
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS balance_snapshot ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS balance_snapshot_space_isolation ON balance_snapshot;
CREATE POLICY balance_snapshot_space_isolation
  ON balance_snapshot
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS category ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS category_space_isolation ON category;
CREATE POLICY category_space_isolation
  ON category
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS tag ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tag_space_isolation ON tag;
CREATE POLICY tag_space_isolation
  ON tag
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS "transaction" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS transaction_space_isolation ON "transaction";
CREATE POLICY transaction_space_isolation
  ON "transaction"
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS transaction_split ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS transaction_split_space_isolation ON transaction_split;
CREATE POLICY transaction_split_space_isolation
  ON transaction_split
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS rule ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rule_space_isolation ON rule;
CREATE POLICY rule_space_isolation
  ON rule
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS credit_card_profile ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS credit_card_profile_space_isolation ON credit_card_profile;
CREATE POLICY credit_card_profile_space_isolation
  ON credit_card_profile
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS installment_plan ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS installment_plan_space_isolation ON installment_plan;
CREATE POLICY installment_plan_space_isolation
  ON installment_plan
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS card_statement ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS card_statement_space_isolation ON card_statement;
CREATE POLICY card_statement_space_isolation
  ON card_statement
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS scheduled_bill ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scheduled_bill_space_isolation ON scheduled_bill;
CREATE POLICY scheduled_bill_space_isolation
  ON scheduled_bill
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS bank_connection ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bank_connection_space_isolation ON bank_connection;
CREATE POLICY bank_connection_space_isolation
  ON bank_connection
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS notification_item ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_item_space_isolation ON notification_item;
CREATE POLICY notification_item_space_isolation
  ON notification_item
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS subscription ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_space_isolation ON subscription;
CREATE POLICY subscription_space_isolation
  ON subscription
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS subscription_price_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_price_history_space_isolation ON subscription_price_history;
CREATE POLICY subscription_price_history_space_isolation
  ON subscription_price_history
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS subscription_dismissed_candidate ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_dismissed_candidate_space_isolation ON subscription_dismissed_candidate;
CREATE POLICY subscription_dismissed_candidate_space_isolation
  ON subscription_dismissed_candidate
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

-- Higiene de dados e índice único para evitar transações duplicadas e órfãs
UPDATE "transaction" t
SET deleted_at = NOW(), updated_at = NOW()
FROM financial_account a
WHERE t.account_id = a.id AND a.deleted_at IS NOT NULL AND t.deleted_at IS NULL;

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY space_id, external_id ORDER BY created_at ASC, id ASC) AS rn
  FROM "transaction"
  WHERE external_id IS NOT NULL AND deleted_at IS NULL
)
UPDATE "transaction"
SET deleted_at = NOW(), updated_at = NOW()
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS transaction_space_external_id_uniq
  ON "transaction" (space_id, external_id)
  WHERE external_id IS NOT NULL AND deleted_at IS NULL;

ALTER TABLE IF EXISTS exchange_connection ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exchange_connection_space_isolation ON exchange_connection;
CREATE POLICY exchange_connection_space_isolation
  ON exchange_connection
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS investment_position ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS investment_position_space_isolation ON investment_position;
CREATE POLICY investment_position_space_isolation
  ON investment_position
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS investment_transaction ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS investment_transaction_space_isolation ON investment_transaction;
CREATE POLICY investment_transaction_space_isolation
  ON investment_transaction
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS budget ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS budget_space_isolation ON budget;
CREATE POLICY budget_space_isolation
  ON budget
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS savings_goal ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS savings_goal_space_isolation ON savings_goal;
CREATE POLICY savings_goal_space_isolation
  ON savings_goal
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS ai_conversation ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_conversation_space_isolation ON ai_conversation;
CREATE POLICY ai_conversation_space_isolation
  ON ai_conversation
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS ai_message ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_message_space_isolation ON ai_message;
CREATE POLICY ai_message_space_isolation
  ON ai_message
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS ai_insight ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_insight_space_isolation ON ai_insight;
CREATE POLICY ai_insight_space_isolation
  ON ai_insight
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS transaction_embedding ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS transaction_embedding_space_isolation ON transaction_embedding;
CREATE POLICY transaction_embedding_space_isolation
  ON transaction_embedding
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE IF EXISTS mcp_access_token ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mcp_access_token_space_isolation ON mcp_access_token;
CREATE POLICY mcp_access_token_space_isolation
  ON mcp_access_token
  USING (
    current_setting('app.current_space_id', true) IS NULL
    OR current_setting('app.current_space_id', true) = ''
    OR space_id = current_setting('app.current_space_id', true)
  );

ALTER TABLE financial_recovery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recovery_space_isolation ON financial_recovery;
CREATE POLICY recovery_space_isolation ON financial_recovery
  USING (space_id = nullif(current_setting('app.current_space_id', true), ''))
  WITH CHECK (space_id = nullif(current_setting('app.current_space_id', true), ''));
