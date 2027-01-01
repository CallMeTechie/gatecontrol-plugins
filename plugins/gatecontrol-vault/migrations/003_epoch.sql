-- 1.8.1: where this data comes from. One row per start of the plugin; GateControl raises every AUTOINCREMENT counter when a
-- database comes back from a backup (docs/plugins.md "Numbers after a restore"), so a gap between two starts means: brought
-- back. Then `epoch` is a new one, and the apps compare their copies with the server (sync `epoch`).
CREATE TABLE starts (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  epoch  TEXT NOT NULL
);
