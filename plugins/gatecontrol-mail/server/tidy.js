'use strict';

// Once after the update to 1.20.2, in the background run: what is kept for a mail but is older than the mail, or has no mail any more,
// goes. A text or an attachment is read from the mail server again when somebody opens the mail. Nothing on the mail server changes.

const store = require('./store');
const mailstore = require('./mailstore');

const KEY = 'tidy.1202';
const STEP = store.CHUNK;

const old = (table, at) => `message_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.id = ${table}.message_id AND m.created_at <= ${table}.${at})`;

/** What is read at once: small tables. */
async function small(gc) {
  let n = 0;
  for (const [table, at] of [['ai_results', 'at'], ['image_once', 'at'], ['filing', 'created_at'], ['todo_done', 'at'], ['todo_taken', 'at']]) {
    n += Number((await store.run(gc, `DELETE FROM ${table} WHERE ${old(table, at)}`)).changes) || 0;
  }
  // an answered invitation stays with its event, only not at the mail
  await store.run(gc, `UPDATE messages SET invite = NULL WHERE id IN (SELECT i.message_id FROM invitations i WHERE i.created_at < messages.created_at)
    AND NOT EXISTS (SELECT 1 FROM invitations i WHERE i.message_id = messages.id AND i.created_at >= messages.created_at)`);
  n += Number((await store.run(gc, `UPDATE invitations SET message_id = NULL WHERE ${old('invitations', 'created_at')}`)).changes) || 0;
  return n;
}

/** The next texts after number `from` → { next: the last one looked at | null, n } */
async function texts(gc, from) {
  const ids = (await store.all(gc, 'SELECT message_id AS id FROM bodies WHERE message_id > ? ORDER BY message_id LIMIT ?', [from, STEP])).map((r) => r.id);
  if (!ids.length) return { next: null, n: 0 };
  const gone = (await store.all(gc, `SELECT message_id AS id FROM bodies WHERE message_id IN (${store.marks(ids.length)}) AND ${old('bodies', 'at')}`, ids)).map((r) => r.id);
  for (const id of gone) {
    for (const t of await store.all(gc, 'SELECT * FROM attachments WHERE message_id = ?', [id])) await mailstore.dropAttachment(gc, t);
    // Microsoft's preview comes with the mail, the others' is made of the text
    await store.run(gc, "UPDATE messages SET body_state = 'none', snippet = CASE WHEN remote_id IS NULL THEN '' ELSE snippet END WHERE id = ?", [id]);
    await store.run(gc, 'DELETE FROM bodies WHERE message_id = ?', [id]);
  }
  return { next: ids[ids.length - 1], n: gone.length };
}

/** The next attachments after number `from`: without a mail they go, a file older than the mail goes and is read again. */
async function files(gc, from) {
  const rows = await store.all(gc, `SELECT a.*, m.created_at AS mail_at FROM attachments a LEFT JOIN messages m ON m.id = a.message_id WHERE a.id > ? ORDER BY a.id LIMIT ?`, [from, STEP]);
  if (!rows.length) return { next: null, n: 0 };
  let n = 0;
  for (const r of rows) {
    if (r.mail_at == null) { await mailstore.dropAttachment(gc, r); n++; continue; }
    if (!r.media_id || r.used_at == null || r.used_at >= r.mail_at) continue;
    try { await gc.media.delete(r.media_id); } catch { /* gone */ }
    await store.run(gc, 'UPDATE attachments SET media_id = NULL, media_bytes = NULL, drive_media = NULL, drive_media_at = NULL WHERE id = ? AND media_id = ?', [r.id, r.media_id]);
    n++;
  }
  return { next: rows[rows.length - 1].id, n };
}

/** A part of the background run until it is through. left(): the run's rest in ms */
async function tick(gc, left = () => 1) {
  let st = await gc.storage.get(KEY);
  if (st && st.done) return false;
  if (!st) st = { part: 'texts', from: 0, n: await small(gc) };
  while (!st.done && left() > 0) {
    const r = await (st.part === 'texts' ? texts : files)(gc, st.from);
    st = { ...st, n: st.n + r.n, from: r.next || 0, ...(r.next == null ? (st.part === 'texts' ? { part: 'files' } : { done: true }) : {}) };
  }
  await gc.storage.set(KEY, st);
  if (st.done && st.n) gc.log.info(`tidy: ${st.n} entries without their mail removed`);
  return true;
}

/**
 * Mail row `m` is about to get its text from the mail server again. What the AI made of the one before goes, and the files of its
 * attachments (read again on opening). other: the text was the one of another mail — then the ticks, what was taken over, what went into
 * Drive, its pictures and its invitation were not about this mail either.
 */
async function forget(gc, m, { other }) {
  for (const t of await store.all(gc, 'SELECT * FROM attachments WHERE message_id = ?', [m.id])) {
    if (other) { await mailstore.dropAttachment(gc, t); continue; }
    if (t.media_id) { try { await gc.media.delete(t.media_id); } catch { /* gone */ } }
    await store.run(gc, 'UPDATE attachments SET media_id = NULL, media_bytes = NULL, checksum = NULL, drive_media = NULL, drive_media_at = NULL WHERE id = ?', [t.id]);
  }
  for (const table of ['ai_results', ...(other ? ['image_once', 'filing', 'todo_done', 'todo_taken'] : [])]) await store.run(gc, `DELETE FROM ${table} WHERE message_id = ?`, [m.id]);
  await store.run(gc, "UPDATE messages SET snippet = CASE WHEN remote_id IS NULL THEN '' ELSE snippet END WHERE id = ?", [m.id]);
  if (!other) return;
  const was = await store.run(gc, 'UPDATE invitations SET message_id = NULL WHERE message_id = ?', [m.id]);
  await store.run(gc, `UPDATE messages SET filed = 0${was.changes ? ', invite = NULL' : ''} WHERE id = ?`, [m.id]);
}

module.exports = { forget, tick, KEY };
