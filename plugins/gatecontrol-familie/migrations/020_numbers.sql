-- 1.33.4: the number of a rule place and of a reminder is given once (server/store.js add): the highest that was ever removed. Phones
-- and „Notizen & Aufgaben“ keep these numbers for a while.
CREATE TABLE numbers (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
INSERT INTO numbers (name, n) SELECT 'rule_places', COALESCE(MAX(id), 0) FROM rule_places;
INSERT INTO numbers (name, n) SELECT 'rule_reminders', COALESCE(MAX(id), 0) FROM rule_reminders;
CREATE TRIGGER rule_places_number AFTER DELETE ON rule_places BEGIN UPDATE numbers SET n = old.id WHERE name = 'rule_places' AND n < old.id; END;
CREATE TRIGGER rule_reminders_number AFTER DELETE ON rule_reminders BEGIN UPDATE numbers SET n = old.id WHERE name = 'rule_reminders' AND n < old.id; END;
