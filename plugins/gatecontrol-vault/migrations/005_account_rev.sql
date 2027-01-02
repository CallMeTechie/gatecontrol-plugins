-- 1.8.3: `rev` of an account as the apps see it begins at a number of its own (server/account.js revBase). The next sync names
-- every account once more, so that the copies on the devices have it.
UPDATE meta SET value = value + 1 WHERE key = 'seq';
UPDATE accounts SET seq = (SELECT value FROM meta WHERE key = 'seq');
