'use strict';

// Once after the update to 1.20.3, where more than one person uses Mail: the texts that were stored right after their mail came are read
// from the mail server again and compared, a few a minute, newest first, 30 days back. A mail with files is told by their names and sizes
// (they were stored together with its text): none of it is loaded. Where one differs, text and attachments are replaced and what
// was made of them (the AI's result, its to-dos, pictures allowed once, the invitation) is made anew. Until then the text here stays and
// is found by the search. Nothing on the mail server changes. How far it is, is kept per account: a restart goes on there.

const store = require('./store');
const engine = require('./engine');
const imap = require('./imap');
const mailstore = require('./mailstore');
const push = require('./push');
const tidy = require('./tidy');
const { htmlText } = require('./util');

const KEY = 'recheck.1203';
const NEAR_MS = 2 * 60000;     // stored this soon after the mail came
const BACK_MS = 30 * 86400000; // no older mails than this
const PER_RUN = 1;             // mails a run (every 15 s)
const LOOK = 50;               // rows looked at in one statement …
const LOOKS = 10;              // … and such statements in a run
const AGAIN_MS = 30 * 60000;   // the server did not answer: the account waits
const TRIES = 5;               // then the mail is left as it is

const later = new Map();       // account id → not before (this process)

/** A text without what two readings of the same mail may differ in. */
const plain = (v) => String(v || '').replace(/\s+/g, ' ').trim();
const files = (list) => list.map((x) => `${x.name}\n${x.mime}\n${Number(x.size) || 0}`).sort().join('\n\n');

/** Account `id` below `at`: the next mail whose text was stored near its coming → { m: null when none of those looked at, at: null at the end } */
async function next(gc, id, at, before) {
  const rows = await store.all(gc, `SELECT m.*, b.at AS body_at FROM messages m LEFT JOIN bodies b ON b.message_id = m.id
    WHERE m.account_id = ? AND m.date >= ? AND (m.date < ? OR (m.date = ? AND m.id < ?)) ORDER BY m.date DESC, m.id DESC LIMIT ?`, [id, before - BACK_MS, at.date, at.date, at.id, LOOK]);
  const m = rows.find((r) => r.body_at != null && r.created_at < before && r.body_at - r.created_at <= NEAR_MS) || null;
  const last = m || rows[rows.length - 1];
  return { m, at: last ? { date: last.date, id: last.id } : null };
}

/** Is what the server has (`p`) what is stored for mail `m`? */
async function same(gc, m, p) {
  const b = await store.one(gc, 'SELECT text FROM bodies WHERE message_id = ?', [m.id]);
  if (!b) return true; // it went meanwhile (the quota): read on opening
  const html = p.html ? (await gc.mail.sanitize(p.html, { images: 'placeholder' })).html : '';
  if (plain(b.text) !== plain(p.text != null && String(p.text).trim() ? p.text : htmlText(html))) return false;
  return files(await store.all(gc, 'SELECT name, mime, size FROM attachments WHERE message_id = ?', [m.id])) === files((p.attachments || []).slice(0, 100).map(mailstore.attachmentOf));
}

/** Has mail `m` (IMAP) files on its server, and are they the ones stored here? Only the structure of the mail is asked for. */
async function sameFiles(gc, s, x, m) {
  const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [m.folder_id]);
  if (!f) return false;
  x.openPath = null;
  const there = await imap.filesOf(s, f, m);
  const have = await store.all(gc, 'SELECT name, mime, size FROM attachments WHERE message_id = ?', [m.id]);
  return there.length > 0 && there.every((t) => {
    const y = mailstore.attachmentOf(t);
    const i = have.findIndex((h) => h.name === y.name && h.mime === y.mime && Math.abs(h.size - y.size) <= 64 + y.size * 0.05);
    return i >= 0 && have.splice(i, 1).length === 1;
  });
}

/** Mail `m` against its server → 'same' | 'replaced' | 'gone' */
function check(gc, a, m) {
  return engine.withAccount(gc, a, async (s, x) => {
    let p;
    try {
      if (s && await sameFiles(gc, s, x, m)) return 'same';
      p = await engine.parsedNow(gc, a, s, x, m);
    } catch (e) {
      if (!e || !['not_found', 'ERR_INVALID'].includes(e.code)) throw e;
      // the server does not have it any more: the text stays, what the AI made of it does not
      await store.run(gc, 'DELETE FROM ai_results WHERE message_id = ?', [m.id]);
      return 'gone';
    }
    if (await same(gc, m, p)) return 'same';
    await tidy.forget(gc, m);
    await engine.storeParsed(gc, a, m, p, s, x, false);
    await push.changed(gc, m.user_id, a.id, m.folder_id, { messageId: m.id });
    return 'replaced';
  });
}

async function begin(gc, now) {
  const accounts = await store.all(gc, 'SELECT id, user_id FROM accounts ORDER BY id');
  const st = { before: now, last: 0, n: 0, replaced: 0, gone: 0, accounts: {} };
  if (new Set(accounts.map((a) => a.user_id)).size < 2) return { ...st, done: true };
  for (const a of accounts) st.accounts[a.id] = { date: Number.MAX_SAFE_INTEGER, id: Number.MAX_SAFE_INTEGER, tries: 0 };
  return st;
}

/** A part of the background run until it is through → true while it is at work */
async function tick(gc, now, left = () => 1, skipUsers = new Set()) {
  let st = await gc.storage.get(KEY);
  if (st && st.done) return false;
  // first what is known to be old (tidy.js)
  const first = await gc.storage.get(tidy.KEY);
  if (!first || !first.done) return false;
  if (!st) st = await begin(gc, now);
  let checked = 0;
  for (let looks = 0; !st.done && looks < LOOKS && checked < PER_RUN && left() > 0; looks++) {
    const ids = Object.keys(st.accounts).map(Number);
    if (!ids.length) { st.done = true; break; }
    // the accounts take turns
    const ready = ids.filter((id) => (later.get(id) || 0) <= now).sort((p, q) => p - q);
    const id = ready.find((x) => x > st.last) || ready[0];
    if (!id) break;
    st.last = id;
    const a = await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [id]);
    if (!a) { delete st.accounts[id]; continue; }
    if (a.state === 'auth_failed' || skipUsers.has(a.user_id)) { later.set(id, now + AGAIN_MS); continue; }
    const at = st.accounts[id];
    const r = await next(gc, id, at, st.before);
    if (!r.at) { delete st.accounts[id]; continue; }
    if (r.m) {
      checked++;
      try {
        const out = await check(gc, a, r.m);
        st.n++;
        if (out !== 'same') st[out]++;
      } catch (e) {
        // the server does not answer now: the same mail once more later
        later.set(id, now + AGAIN_MS);
        at.tries++;
        gc.log.debug('recheck waits', id, (e && e.code) || 'error');
        if (at.tries < TRIES) continue;
      }
    }
    st.accounts[id] = { ...r.at, tries: 0 };
  }
  await gc.storage.set(KEY, st);
  if (st.done && st.n) gc.log.info(`recheck: ${st.n} mails read again, ${st.replaced} replaced, ${st.gone} not on the server any more`);
  return true;
}

module.exports = { tick, KEY, AGAIN_MS, reset: () => later.clear() };
