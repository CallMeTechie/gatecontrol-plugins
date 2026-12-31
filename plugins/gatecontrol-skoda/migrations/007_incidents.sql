-- gatecontrol-skoda 1.7.0: what the owner of a vehicle or the person who gave a command has to be told
-- (server/incidents.js). One row per incident, so a restart neither forgets nor repeats a notification.
--   type 'command'     a command until the vehicle confirmed it (outcome NULL = open, else why it failed)
--   type 'spin'        Škoda refused the S-PIN
--   type 'signed_out'  the account has to be signed in again; the row stays until it is
-- Times are milliseconds. No S-PIN, token, VIN, position or text of Škoda in here.
CREATE TABLE incidents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL,
  account_id  INTEGER NOT NULL,
  vehicle_id  INTEGER,
  action      TEXT,
  kind        TEXT,
  want        TEXT,
  user_id     INTEGER,
  automation  INTEGER NOT NULL DEFAULT 0,
  skip_user   INTEGER,
  at          INTEGER NOT NULL,
  accepted    INTEGER NOT NULL DEFAULT 0,
  checked     INTEGER NOT NULL DEFAULT 0,
  outcome     TEXT,
  told_at     INTEGER
);
CREATE INDEX idx_incidents_account ON incidents(account_id, type);
CREATE UNIQUE INDEX idx_incidents_signed_out ON incidents(account_id) WHERE type = 'signed_out';
