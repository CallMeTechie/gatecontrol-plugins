-- gatecontrol-skoda 1.8.0: the run of another plugin (a rule) that waits for the result of this command; GateControl's id,
-- in no log and no answer. NULL again once it was reported (server/incidents.js reportRuns).
ALTER TABLE incidents ADD COLUMN run_id TEXT;
