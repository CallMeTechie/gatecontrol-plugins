-- Mail 1.19.0: the AI's „Zu tun“ only as a suggestion. Up to 1.18.0 every to-do the AI found in a mail (the apps ask the
-- AI on opening a mail) went to „Notizen & Aufgaben“ as a task without asking — advertising too. Now only what the
-- person takes over in the mail („Als Aufgabe übernehmen“ — server/ai.js, server/notizen.js).

-- Taken over: a to-do of the AI ('todo:<messageId>:<key>', key as in todo_done). auto = 1: made automatically before
-- 1.19.0 and kept on the update (nothing leaves the overview unasked) — so it can be told apart later.
CREATE TABLE todo_taken (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  auto       INTEGER NOT NULL DEFAULT 0,
  at         INTEGER NOT NULL
);
CREATE INDEX todo_taken_message ON todo_taken (message_id);

-- The mails whose to-dos went to the overview automatically before the update: on start their to-dos are entered one by
-- one as taken over (auto = 1) and the row goes (notizen.adoptLegacy — the key is a SHA-1, made in JS).
CREATE TABLE todo_legacy (
  message_id INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL
);
INSERT INTO todo_legacy (message_id, user_id)
  SELECT r.message_id, m.user_id FROM ai_results r JOIN messages m ON m.id = r.message_id WHERE r.todos_json <> '[]';
