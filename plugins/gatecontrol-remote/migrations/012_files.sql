-- gatecontrol-remote 1.14.0 — files of an SSH device (server/files.js; gc.remote version 15). Nothing is allowed by itself:
-- the main switch (settings) is off, and a row without a value gives no right.
ALTER TABLE rights ADD COLUMN files TEXT;               -- off | view | control, NULL: not set here
ALTER TABLE rights ADD COLUMN files_sudo INTEGER;       -- „Darf sudo in Dateien“: 1 | 0, NULL: not set here
-- what the ticket was made with, for server/recheck.js
ALTER TABLE tickets ADD COLUMN files TEXT;              -- view | control, NULL: no files
ALTER TABLE tickets ADD COLUMN files_sudo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tickets ADD COLUMN files_only INTEGER NOT NULL DEFAULT 0; -- no terminal beside them
