-- gatecontrol-familie 1.33.0: steps of a rule whose result comes later (server/laterresults.js). run_id: GateControl's
-- id of the run, known to no browser and in no log; NULL: no result will come, the step becomes „nicht bestätigt“.
CREATE TABLE rule_results (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id     TEXT UNIQUE,
  log_id     INTEGER NOT NULL,
  idx        INTEGER NOT NULL,
  rule_id    INTEGER NOT NULL,
  step       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_rule_results_at ON rule_results(created_at);
