-- A decision held for missing data is never edited. Re-running it with current data creates a NEW decision that
-- links back to the held one. The link is written once, at INSERT time, so the append-only triggers still hold.
ALTER TABLE decision ADD COLUMN rerun_of TEXT REFERENCES decision(id);
CREATE INDEX idx_decision_rerun ON decision(rerun_of);
