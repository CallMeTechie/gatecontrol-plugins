'use strict';

// 1.20.4: what „Löschen“ may delete for good. Deleting puts mail into the trash; only mail a person chose IN the trash goes for good:
// - `purge: true` of POST messages/delete (an app that says so): the mails of the call that lie in the trash, no others.
// - Without the field (older apps, rules, other callers) the plugin decides itself: the mail was listed to this person in the trash
//   folder after it came there, and it has been there for FRESH_MS. So a call that names a mail twice (two parts of a selection with
//   their conversations, the button pressed again after a time-out, an old list on another device) never deletes it for good.
// Kept in memory: after a restart the trash has to be listed again first.

const FRESH_MS = 2 * 60000;          // as long as „Rückgängig“ works (undo.js)
const SHOWN_MAX = 50000;

const shown = new Map();             // `${user}:${mail}` → when it was last listed in the trash
const moved = new Map();             // mail → when this plugin put it into the trash
const clock = { now: () => Date.now() };

function put(map, key, at) {
  map.delete(key);
  map.set(key, at);
  if (map.size > SHOWN_MAX) map.delete(map.keys().next().value);
}

/** Mails `ids` were listed to person `userId` in the trash folder. */
function listed(userId, ids) {
  const at = clock.now();
  for (const id of ids) put(shown, `${userId}:${id}`, at);
}

/** Mail `id` came into the trash (or, `into` false, left it). */
function went(id, into) {
  if (into) put(moved, id, clock.now()); else moved.delete(id);
}

/**
 * May mail `m` (its row now, in the trash) go for good without `purge`? `roots`: the mails the person ticked in the trash — one of the
 * same conversation stands for the others the list shows as one row. → 'yes' | 'fresh' (seen there, but only just put there) | 'no'
 */
function may(userId, m, roots) {
  let seen = shown.get(`${userId}:${m.id}`) || 0;
  for (const r of roots) if (r.thread_id != null && r.thread_id === m.thread_id) seen = Math.max(seen, shown.get(`${userId}:${r.id}`) || 0);
  const at = Math.max(moved.get(m.id) || 0, m.created_at || 0);
  if (!seen || seen < at) return 'no';
  return moved.has(m.id) && clock.now() - moved.get(m.id) < FRESH_MS ? 'fresh' : 'yes';
}

function reset() { shown.clear(); moved.clear(); }

module.exports = { FRESH_MS, clock, listed, went, may, reset };
