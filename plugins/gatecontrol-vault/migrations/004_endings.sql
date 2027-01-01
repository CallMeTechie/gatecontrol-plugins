-- 1.8.2: a vault that ended for a person (deleted, or no member any more): ids and the time only, no names. Sync names
-- them to that person, so an app can tell them from a vault that is missing after a backup was brought back. Kept 400 days.
CREATE TABLE endings (
  user_id   INTEGER NOT NULL,
  vault_id  TEXT NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (user_id, vault_id)
);
CREATE INDEX endings_at ON endings (at);
