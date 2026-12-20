BEGIN;
CREATE TABLE IF NOT EXISTS financial_recovery (
 id text PRIMARY KEY,
 space_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 actor_id text NOT NULL,
 keep_id text NOT NULL,
 archive_id text NOT NULL,
 action text NOT NULL,
 changes jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 undone_at timestamptz,
 undone_by text
);
CREATE INDEX IF NOT EXISTS recovery_space_idx ON financial_recovery(space_id, created_at);
ALTER TABLE financial_recovery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recovery_space_isolation ON financial_recovery;
CREATE POLICY recovery_space_isolation ON financial_recovery
  USING (space_id = nullif(current_setting('app.current_space_id', true), ''))
  WITH CHECK (space_id = nullif(current_setting('app.current_space_id', true), ''));
COMMIT;
