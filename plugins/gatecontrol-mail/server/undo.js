'use strict';

// 1.13.0: „Rückgängig“ for a move, a copy, an archive, a delete (into the trash) or junk — POST messages/undo { token }.
// A bulk call keeps what reversing it needs for UNDO_MS (table undo_log): per mail its folder before and after, its
// local id after, and where the server put it (IMAP: the new uid from MOVE / COPYUID, else the target's UIDNEXT before
// and the Message-ID; Microsoft: the new Graph id). The token is the person's alone and works once.

const crypto = require('node:crypto');
const store = require('./store');
const engine = require('./engine');
const jobs = require('./jobs');
const { fail, parse } = require('./util');

const UNDO_MS = 2 * 60000;
const KINDS = new Set(['move', 'copy', 'archive', 'delete', 'junk']);
const SYNC_WAIT_MS = 8000;
const brokeOff = new Set();           // tokens whose undo ended with an error: looked at more closely the next time
const RUNNING_MS = 60 * 60000;
const ITEMS_MAX = 300;               // mails with their summary in an answer (GateControl takes 1 MB of a plugin)

/** p, waited for at most `ms` (the sync goes on in the background). */
function within(p, ms) {
  let timer;
  return Promise.race([p.catch(() => null), new Promise((res) => { timer = setTimeout(res, ms); if (timer.unref) timer.unref(); })]).finally(() => clearTimeout(timer));
}

/**
 * The undo of a change under way (jobs.js): add(entries) keeps what reversing them needs ([{ id, newId, accountId, fromFolderId,
 * toFolderId, uid, remoteId, hint }]) — each call a row of its own (`token`, `token.1`, …: nothing is written twice) —, close() starts
 * the two minutes, view() → the API's `undo` ({ token, kind, count, expiresAt, items }) or null when there is nothing to take back.
 */
function open(gc, userId, kind, job) {
  const items = [];
  let token = null;
  let n = 0;
  let expiresAt = 0;
  const end = () => token && store.run(gc, 'UPDATE undo_log SET expires_at = ? WHERE token = ? OR (token > ? AND token < ?)', [expiresAt, token, `${token}.`, `${token}/`]);
  let line = Promise.resolve(); // the accounts of a job write side by side: one after the other here
  const write = async (entries) => {
    const now = Date.now();
    if (!token) {
      await store.run(gc, 'DELETE FROM undo_log WHERE expires_at < ?', [now - UNDO_MS]);
      token = crypto.randomBytes(18).toString('base64url');
      job.token = token;
    }
    // while the job runs (and should the plugin end before it does)
    expiresAt = now + RUNNING_MS;
    await store.run(gc, 'INSERT INTO undo_log (token, user_id, kind, data_json, at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      [n ? `${token}.${n}` : token, userId, kind, JSON.stringify(entries), now, expiresAt]);
    n++;
    items.push(...entries);
  };
  return {
    add(entries) {
      if (!KINDS.has(kind) || !entries.length) return line;
      const p = line.then(() => write(entries));
      line = p.catch(() => {});
      return p;
    },
    async close() { await line; expiresAt = Date.now() + UNDO_MS; await end(); },
    /** The copy of mail `id` is here with id `newId` (for the answer only). */
    found(id, newId) { const e = items.find((x) => x.id === id); if (e) e.newId = newId; },
    view: () => (token ? {
      token, kind, count: items.length, expiresAt,
      items: items.map((e) => ({ id: e.id, newId: e.newId || null, accountId: e.accountId, fromFolderId: e.fromFolderId, toFolderId: e.toFolderId })),
    } : null),
  };
}

/** POST messages/undo { token, job? } → { ok, kind, restored, failed, items (Summary), job? } */
async function run(gc, userId, b, answerRows) {
  const token = b && b.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw fail('invalid', { field: 'token' });
  const row = await store.one(gc, 'SELECT token, kind, expires_at FROM undo_log WHERE token = ? AND user_id = ? AND used = 0', [token, userId]);
  if (!row) throw fail('not_found', { field: 'token' });
  if (row.expires_at < Date.now()) throw fail('undo_expired');
  jobs.room(userId); // before the token is taken
  // taken at once: a second tap (or a second device) does not move the mail twice
  const took = await store.run(gc, 'UPDATE undo_log SET used = 1 WHERE token = ? AND used = 0', [token]);
  if (took && took.changes === 0) throw fail('not_found', { field: 'token' });
  const res = { restored: 0, failed: 0, ids: [] };
  const job = jobs.start(gc, userId, 'undo', 0, (j) => back(gc, userId, row, j, res));
  job.answerOf = async () => ({ ok: true, kind: row.kind, restored: res.restored, failed: res.failed, items: row.kind === 'copy' ? [] : await answerRows(gc, userId, res.ids.slice(0, ITEMS_MAX)) });
  return jobs.answer(job, job.answerOf, !!(b && b.job === true));
}

async function back(gc, userId, row, job, res) {
  const { token } = row;
  // the change itself still runs: it ends after the part it is at, what it did goes back
  const running = jobs.ofToken(userId, token);
  if (running) { running.stop = true; await running.promise; }
  const rows = await store.all(gc, 'SELECT data_json FROM undo_log WHERE user_id = ? AND (token = ? OR (token > ? AND token < ?)) ORDER BY at, LENGTH(token), token', [userId, token, `${token}.`, `${token}/`]);
  const entries = rows.flatMap((r) => parse(r.data_json, []));
  job.total = entries.length;
  const byAccount = new Map();
  for (const e of entries) { if (!byAccount.has(e.accountId)) byAccount.set(e.accountId, []); byAccount.get(e.accountId).push(e); }
  const list = [];
  for (const [accountId, items] of byAccount) {
    const a = await store.one(gc, 'SELECT * FROM accounts WHERE id = ? AND user_id = ?', [accountId, userId]);
    if (a) list.push({ a, list: items }); else for (const e of items) job.failed.set(e.id, 'not_found');
  }
  const have = new Set();
  const broken = brokeOff.has(token);
  await job.each(list, async (a, part, memo) => {
    const again = broken || !!memo.tried;
    memo.tried = true;
    const r = row.kind === 'copy' ? await engine.dropCopies(gc, a, part) : await engine.moveBack(gc, a, part, { again });
    res.restored += r.done;
    for (const id of r.restored || []) { have.add(id); res.ids.push(id); }
    for (const e of part) { job.touch(a.id, e.fromFolderId); job.touch(a.id, e.toFolderId); }
    // which ones failed is not known one by one: the count is
    return { done: part.slice(0, r.done).map((e) => e.id), failed: part.slice(r.done).map((e) => ({ id: e.id, code: (r.error && r.error.code) || 'not_found' })), error: r.error };
  });
  res.failed = entries.length - res.restored;
  // the server could not be reached: the token stays (asking again finds what went back already in place)
  if (job.error) brokeOff.add(token);
  if (job.error) await store.run(gc, 'UPDATE undo_log SET used = 0, expires_at = MAX(expires_at, ?) WHERE token = ?', [Date.now() + UNDO_MS, token]);
  if (row.kind === 'copy' || !res.restored) return;
  for (const { a, list: items } of list) {
    // the folders the mail came from load again (mail back without a new uid comes with this sync)
    for (const fid of new Set(items.map((e) => e.fromFolderId))) {
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [fid]);
      if (f) await within(engine.syncOne(gc, a, f), SYNC_WAIT_MS);
    }
    // mail that came back without a new uid is here again with a new id (found by its Message-ID)
    for (const e of items) {
      if (res.ids.length >= ITEMS_MAX) break;
      if (have.has(e.newId) || !e.messageId) continue;
      const again = await store.one(gc, 'SELECT id FROM messages WHERE folder_id = ? AND message_id = ? ORDER BY id DESC', [e.fromFolderId, e.messageId]);
      if (again && !have.has(again.id)) { have.add(again.id); res.ids.push(again.id); }
    }
  }
}

module.exports = { open, run, UNDO_MS, ITEMS_MAX };
