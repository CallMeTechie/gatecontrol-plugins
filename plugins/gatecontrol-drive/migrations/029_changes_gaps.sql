-- 1.37.4: numbers of the change log that nobody has any more. After a backup was put in GateControl lets the log go on far above and notes
-- what it skipped: (lo, hi]. A device whose `since` is in there was ahead of the backup (server/changes.js).
CREATE TABLE changes_gaps (lo INTEGER NOT NULL, hi INTEGER NOT NULL);
