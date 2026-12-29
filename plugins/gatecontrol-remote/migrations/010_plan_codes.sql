-- gatecontrol-remote 1.12.0 — a code that belongs to a plan of the KI-Assistent (server/assistant.js): GateControl makes and
-- keeps it, `code` and `url` stay NULL. The page only says that there is one.
ALTER TABLE enrollments ADD COLUMN plan INTEGER NOT NULL DEFAULT 0;
