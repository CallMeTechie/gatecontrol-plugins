-- 1.16.1: the number of a device is given once (server/devices.js nextId): the highest that was ever removed.
CREATE TABLE numbers (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
INSERT INTO numbers (name, n) SELECT 'devices', COALESCE(MAX(id), 0) FROM devices;
CREATE TRIGGER devices_number AFTER DELETE ON devices BEGIN UPDATE numbers SET n = old.id WHERE name = 'devices' AND n < old.id; END;
