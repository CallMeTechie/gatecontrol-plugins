-- gatecontrol-remote 1.13.0 — which sessions run because of what (server/recheck.js): when a right, a share, a device or a
-- group changes, GateControl's tickets that this no longer allows end. One row per ticket of gc.remote.session (requests of
-- a screen and firewall rules keep theirs); it goes when the ticket is over.
CREATE TABLE tickets (
  ref TEXT PRIMARY KEY,                      -- the ticket (or 'wait:…' of the old app API until its session starts)
  device_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  basis TEXT NOT NULL,                       -- right: right and access | open: "Ohne Code" | code: allowed at the device | app: the old app API
  ssh_user TEXT,                             -- a Linux device: the account it was opened with
  token_id INTEGER,                          -- app: the API token (devices shared with tokens only)
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_tickets_device ON tickets(device_id);
CREATE INDEX idx_tickets_user ON tickets(user_id);
-- the ticket of a session: GateControl names it at the start, not at the end
ALTER TABLE sessions ADD COLUMN ref TEXT;
-- … so a screen that ended was never marked: none is running while the plugin is updated
UPDATE requests SET state = 'ended' WHERE state = 'allowed' AND screen_ref IS NOT NULL;
