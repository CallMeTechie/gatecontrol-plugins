-- gatecontrol-familie 1.32.0: „Regel hat nicht geklappt“ (server/rulefail.js) — what the owner of a rule was told already.
-- One row per rule, step ('quick_action:<plugin>/<id>:<state>', 'internet:…', …) and reason; it goes as soon as the step
-- works again. told_at is ms since the epoch.
CREATE TABLE rule_failures (
  rule_id  INTEGER NOT NULL,
  step     TEXT NOT NULL,
  reason   TEXT NOT NULL,
  told_at  INTEGER NOT NULL,
  PRIMARY KEY (rule_id, step, reason)
);
