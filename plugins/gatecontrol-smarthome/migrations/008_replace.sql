-- gatecontrol-smarthome 1.26.0: "Gateway ersetzen" — a defective or exchanged Zigbee gateway hands everything over to
-- a new one. A place is 'd:<gateways.id>' (a deCONZ gateway of this plugin) or 'z:<GateControl gateway id>' (its
-- zigbee2mqtt). The move stays open until an administrator finishes it: each device moves when it turns up at the new
-- place (the same IEEE id) and keeps its row — name, owners, area, kind and every reference (chains, heating).
--
-- replacements: state open | done | undone; rest keep | remove (what happened to the devices that had not moved when
-- it was finished: kept as "nicht erreichbar" — they still move when they turn up — or removed).
CREATE TABLE replacements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  old_place   TEXT NOT NULL,
  old_name    TEXT NOT NULL,
  new_place   TEXT NOT NULL,
  new_name    TEXT NOT NULL,
  state       TEXT NOT NULL DEFAULT 'open',
  rest        TEXT,
  started_by  INTEGER,
  started_at  TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
CREATE INDEX idx_replacements_state ON replacements(state);
-- replacement_items: what moves. type device (ref_id = resources.id, ieee its Zigbee id) | group (a deCONZ group,
-- made anew at the new place) | rule (ref_id = rules.id). old_json: the row as it was ("Rückgängig" puts it back);
-- status waiting | moved | removed | failed; note: JSON (where it went, why a chain could not move, last try).
CREATE TABLE replacement_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  replacement_id INTEGER NOT NULL,
  type           TEXT NOT NULL,
  ref_id         INTEGER NOT NULL,
  ieee           TEXT,
  old_json       TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'waiting',
  note           TEXT,
  done_at        TEXT
);
CREATE INDEX idx_replacement_items_rep ON replacement_items(replacement_id);
CREATE INDEX idx_replacement_items_ieee ON replacement_items(ieee);
