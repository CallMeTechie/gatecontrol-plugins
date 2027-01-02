'use strict';

// Once after the update to 1.25.1, in the background run: entries without sender, subject and size. Before 1.24.1 a change of flags on
// the mail server made one for a mail that was not stored here (imap.js) — and while it is there the mail itself never comes. Its headers
// are read from the mail server and it is stored as any other; a mail that is not there any more goes here.
// Nothing on the mail server changes.

const store = require('./store');
const mailstore = require('./mailstore');
const engine = require('./engine');
const imap = require('./imap');
const push = require('./push');

const KEY = 'empties.1251';
const LOOK = 1000;                   // mails looked at in one statement
const PART = 50;                     // … and read from the server in one step
const RUN_MS = 5000;
const PASSES = 24;                   // accounts that cannot be reached: looked at again, an hour apart
const PASS_MS = 60 * 60000;

/** Made of flags only: no size, no Message-ID, no sender, and its date is the moment it was made (a real mail always has a size). */
const isEmpty = (m) => m.uid != null && m.remote_id == null && m.size === 0 && m.message_id == null && m.from_email === '' && m.subject === '' && m.date === m.created_at;

const COLS = 'id, account_id, folder_id, uid, remote_id, size, message_id, from_email, subject, date, created_at';

/** The empty ones after number `from` → { rows, next (null: looked at all) } */
async function look(gc, from) {
  const list = await store.all(gc, `SELECT ${COLS} FROM messages WHERE id > ? ORDER BY id LIMIT ?`, [from, LOOK]);
  return { rows: list.filter(isEmpty), next: list.length < LOOK ? null : list[list.length - 1].id };
}

/** The account cannot be reached now: nothing more of it in this run. */
const ofAccount = (e) => !!e && ['unreachable', 'auth_failed', 'busy'].includes(e.code);

/** `rows` of one folder read again → { n: done, failed: still empty, for the next pass } */
async function repair(gc, a, f, rows) {
  const out = { n: 0, failed: 0 };
  await engine.withAccount(gc, a, async (s, x) => {
    // the account had its turn before this: the person may have moved or deleted one, then it has another place and number
    const now = new Map((await store.all(gc, `SELECT ${COLS} FROM messages WHERE id IN (${store.marks(rows.length)})`, rows.map((r) => r.id))).map((m) => [m.id, m]));
    const same = [];
    for (const r of rows) {
      const m = now.get(r.id);
      if (!m || !isEmpty({ ...m, uid: r.uid })) continue;
      if (m.folder_id === r.folder_id && m.uid === r.uid) same.push(r); else out.failed++; // the next pass finds it there
    }
    if (!same.length) return;
    x.openPath = null;
    await imap.openSame(s, f, true);
    const bad = [];
    const got = new Map((await imap.fetchUids(s, same.map((r) => r.uid), imap.FETCH_OPTS, bad)).map((h) => [h.uid, h]));
    const missing = same.filter((r) => !got.has(r.uid) && !bad.some((b) => b.uid === r.uid));
    const there = missing.length ? await imap.present(s, missing.map((r) => r.uid), f.path) : new Set();
    for (const r of same) {
      const h = got.get(r.uid);
      // nothing better came, or the server does not say: it stays for now
      if (h ? !(Number(h.size) > 0) : (there.has(r.uid) || !missing.includes(r))) { out.failed++; continue; }
      try {
        // both or nothing: without the entry and without the mail the sync would not look for it again. What is too old goes with tidy.js.
        await store.tx(gc, async () => {
          await mailstore.remove(gc, [r.id]);
          if (h) await mailstore.upsert(gc, a, f, imap.headerOf(h), { arrival: false });
        });
        out.n++;
      } catch { out.failed++; }
    }
  });
  if (out.n) await push.changed(gc, a.user_id, a.id, f.id);
  return out;
}

/** A part of the background run until it is through. left(): the run's rest in ms */
async function tick(gc, now, left = () => 1, skipUsers = new Set()) {
  let st = await gc.storage.get(KEY);
  if (st && (st.done || (st.at && now < st.at))) return false;
  if (!st) st = { from: 0, pass: 1, failed: 0, n: 0 };
  delete st.at;
  const end = Date.now() + RUN_MS;
  const down = new Set(); // accounts that failed in this run
  while (!st.done && !st.at && left() > 0 && Date.now() < end) {
    const r = await look(gc, st.from);
    const byFolder = new Map();
    for (const m of r.rows) { if (!byFolder.has(m.folder_id)) byFolder.set(m.folder_id, []); byFolder.get(m.folder_id).push(m); }
    for (const [folderId, rows] of byFolder) {
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [folderId]);
      const a = f && await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [f.account_id]);
      if (!a || engine.isGraph(a)) continue;
      if (down.has(a.id) || skipUsers.has(a.user_id) || a.state === 'auth_failed') { st.failed += rows.length; continue; }
      for (const part of store.chunks(rows, PART)) {
        if (down.has(a.id)) { st.failed += part.length; continue; }
        try {
          const o = await repair(gc, a, f, part);
          st.n += o.n;
          st.failed += o.failed;
        } catch (e) {
          st.failed += part.length;
          if (ofAccount(e)) down.add(a.id);
        }
      }
    }
    if (r.next != null) st.from = r.next;
    else if (st.failed && st.pass < PASSES) st = { ...st, from: 0, pass: st.pass + 1, failed: 0, at: now + PASS_MS };
    else st.done = true;
  }
  await gc.storage.set(KEY, st);
  if (st.done && (st.n || st.failed)) gc.log.info(`empties: ${st.n} empty entries read again${st.failed ? `, ${st.failed} stay as they are` : ''}`);
  return true;
}

module.exports = { tick, isEmpty, KEY };
