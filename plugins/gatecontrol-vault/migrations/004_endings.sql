-- 1.8.2: a vault that ended for a person (deleted, or no member any more): its id, when it was made and when it ended, no
-- names. Sync names them to that person, so an app can tell them from a vault that is missing after a backup was brought
-- back. `created` says which vault of that id it was: an id can be used again. Kept 400 days.
CREATE TABLE endings (
  user_id   INTEGER NOT NULL,
  vault_id  TEXT NOT NULL,
  created   INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (user_id, vault_id, created)
);
CREATE INDEX endings_at ON endings (at);
