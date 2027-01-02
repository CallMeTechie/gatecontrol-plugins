'use strict';

// IMAP accounts through GateControl's gc.mail (≥ 1.216.0): one session per account (engine.js holds it, IDLE on the
// posteingang), the folders and their messages written to the server's copy (mailstore.js).
//
// A folder sync: open → a new UIDVALIDITY drops the folder's copy; new mail above uid_next (the first sync newest first,
// FIRST_BATCH at a time below low_uid until the retention is reached); flags of the known ones (CONDSTORE changedSince
// where the server has it, else the newest FLAGS_RECENT); mail the server no longer has goes.

const store = require('./store');
const mailstore = require('./mailstore');
const { line, fail } = require('./util');

const HEAD_FIELDS = ['list-id', 'list-unsubscribe', 'precedence', 'auto-submitted', 'references'];
const FETCH_MAX = 500;
const FIRST_BATCH = 300;
const FLAGS_RECENT = 500;
const SYNCED_WRITE_MS = 60 * 60000;  // 1.13.1: „synced“ of a folder with nothing new is written at most this often
const synced = new Map();            // folder id → its last sync that was not written (this process)
const SKIP_USE = new Set(['\\All', '\\Flagged', '\\Important']);
const ROLE = { '\\Inbox': 'inbox', '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Archive': 'archive', '\\Junk': 'junk', '\\Trash': 'trash', '\\All': 'all' };
const NAME_ROLE = [
  [/^inbox$/i, 'inbox'], [/^(sent|gesendet|sent items|gesendete (objekte|elemente))$/i, 'sent'], [/^(drafts|entw(ü|ue)rfe)$/i, 'drafts'],
  [/^(archive|archiv)$/i, 'archive'], [/^(junk|spam|junk-e-mail|unerw(ü|ue)nscht)$/i, 'junk'], [/^(trash|papierkorb|gel(ö|oe)schte (objekte|elemente)|deleted items)$/i, 'trash'],
];
// 1.20.4: only when no folder has one of the names above
const MORE_ROLE = [[/^(gel(ö|oe)scht(e (nachrichten|mails|e-mails))?|deleted( (messages|objects|mails?))?)$/i, 'trash']];

/**
 * What a listed folder may be → { role, rank } or null: 0 the server marks it itself (LIST flags — gc.mail's `specialUse` is a guess
 * by the name on servers without marks), 1 a usual name, 2 another name or that guess. Names count on top or right below INBOX only:
 * „Projekte/Deleted“ is the person's own folder.
 */
function roleOf(x) {
  if (String(x.path).toUpperCase() === 'INBOX') return { role: 'inbox', rank: 0 };
  const marked = (x.flags || []).map((f) => Object.keys(ROLE).find((k) => k.toLowerCase() === String(f).toLowerCase())).find(Boolean);
  if (marked) return { role: ROLE[marked], rank: 0 };
  const parent = parentPathOf(x);
  const below = !!parent && parent.toUpperCase() !== 'INBOX';
  // „INBOX.Trash“ of a server that names no delimiter too; an ö may come as o and two dots
  const name = String(x.name || x.path || '').split(x.delimiter || '/').pop().replace(/^INBOX[./]/i, '').normalize('NFC').trim();
  // 1.20.5: „Gesendet“ further down counts too, last (a copy put there is never lost; without the folder it is missing)
  const named = NAME_ROLE.find(([re]) => re.test(name));
  if (below) return named && named[1] === 'sent' ? { role: 'sent', rank: 3 } : null;
  if (named) return { role: named[1], rank: 1 };
  for (const [re, role] of MORE_ROLE) if (re.test(name)) return { role, rank: 2 };
  return x.specialUse && ROLE[x.specialUse] ? { role: ROLE[x.specialUse], rank: 2 } : null;
}

/**
 * One folder per role (1.20.4, whatever the order of the list): the best rank; of several equal ones the folder that has the role
 * already, else none — the person's mail never goes into a folder picked by chance. „Gesendet“ (1.20.5) only takes copies: a folder that
 * has the role keeps it unless the server marks another, and of several equal ones the first is taken. → { role: [paths] } where none was
 */
function giveRoles(keep, rows) {
  const unsure = {};
  for (const role of new Set(keep.map((k) => k.role).filter(Boolean))) {
    const all = keep.filter((k) => k.role === role);
    const best = Math.min(...all.map((k) => k.rank));
    const first = all.filter((k) => k.rank === best);
    const has = (k) => rows.some((r) => r.path === k.path && r.role === role);
    let one = first.length === 1 ? first[0] : first.find(has);
    if (role === 'sent') one = (best > 0 && all.find(has)) || one || first[0];
    if (!one) unsure[role] = first.map((k) => k.path);
    for (const k of all) if (k !== one) k.role = null;
  }
  return unsure;
}

const unsureOf = new Map(); // account id → what giveRoles left open at the last LIST
/** 1.20.5: the folders of account `id` that may all be `role`, none chosen → [paths] ([] when there is none at all). */
const unsure = (id, role) => (unsureOf.get(id) || {})[role] || [];

/**
 * The parent path of a listed folder: gc.mail's `parent` (imapflow's parentPath), else the path up to its last
 * delimiter; null on top and on a server without hierarchy (no delimiter).
 */
function parentPathOf(x) {
  if (typeof x.parent === 'string' && x.parent) return x.parent;
  const d = x.delimiter;
  if (!d) return null;
  const i = x.path.lastIndexOf(d);
  return i > 0 ? x.path.slice(0, i) : null;
}

/** INBOX is case-insensitive (RFC 3501), also as the first part of a path: "Inbox/Kunden" → "INBOX/Kunden". */
function inboxCase(p, d) {
  const s = String(p);
  if (s.toUpperCase() === 'INBOX') return 'INBOX';
  return d && s.slice(0, 5 + d.length).toUpperCase() === `INBOX${d}`.toUpperCase() ? `INBOX${s.slice(5)}` : s;
}

/**
 * Whether the server keeps every folder below INBOX (a personal namespace "INBOX." as Courier and older Dovecot set
 * up): all folders but the inbox lie below it and the well-known ones too. Then they count as on top, not as the
 * inbox's children.
 */
function inboxNamespace(shown) {
  const others = shown.filter((k) => inboxCase(k.path, k.delim) !== 'INBOX');
  if (!others.length || !shown.some((k) => inboxCase(k.path, k.delim) === 'INBOX')) return false;
  return others.every((k) => inboxCase(k.path, k.delim).startsWith(`INBOX${k.delim}`)) && others.some((k) => k.role && k.role !== 'inbox');
}

/** LIST → the folders of account `a` (new ones made, gone ones dropped with their mail). → rows */
async function syncFolders(gc, a, s, now) {
  const listed = (await s.list()) || [];
  let keep = [];
  for (const x of listed) {
    if (!x || typeof x.path !== 'string') continue;
    if ((x.flags || []).some((fl) => /^\\(Noselect|NonExistent)$/i.test(fl))) continue;
    const { role, rank } = roleOf(x) || { role: null, rank: 9 };
    // Gmail's "All Mail" is kept (archiving moves there) but never synced or listed; "Flagged" / "Important" are views
    if (x.specialUse && SKIP_USE.has(x.specialUse) && role !== 'inbox' && role !== 'all') { keep.push({ path: x.path, skip: true, role }); continue; }
    keep.push({ path: x.path, name: line(x.name || x.path.split(x.delimiter || '/').pop()) || x.path, delim: x.delimiter || '/', role, rank, parent: parentPathOf(x) });
  }
  const rows = await store.all(gc, 'SELECT * FROM folders WHERE account_id = ?', [a.id]);
  // at most FOLDERS_MAX (like Microsoft): the well-known ones first, then the ones known from before (no folder comes
  // and goes because a new one is listed earlier), then the shallow ones. The rest: a hint in the log, no error.
  const all = keep.filter((k) => !k.skip);
  const over = Math.max(0, all.length - mailstore.FOLDERS_MAX);
  if (over) {
    const known = new Set(rows.map((r) => r.path));
    const depthOf = (k) => (k.delim ? k.path.split(k.delim).length : 1);
    const rank = (k) => [k.role ? 0 : 1, known.has(k.path) ? 0 : 1, depthOf(k)];
    const ranked = all.map((k, i) => ({ k, i, r: rank(k) })).sort((p, q) => p.r[0] - q.r[0] || p.r[1] - q.r[1] || p.r[2] - q.r[2] || p.i - q.i);
    const out = new Set(ranked.slice(mailstore.FOLDERS_MAX).map((x) => x.k));
    keep = keep.filter((k) => !out.has(k));
  }
  mailstore.folderHint(gc, a.id, all.length - over, over, 0);
  unsureOf.set(a.id, giveRoles(keep.filter((k) => !k.skip), rows));
  for (const k of keep) {
    if (k.skip) continue;
    const have = rows.find((r) => r.path === k.path);
    if (have) {
      if (have.role !== k.role || have.name !== k.name) await store.run(gc, 'UPDATE folders SET role = ?, name = ? WHERE id = ?', [k.role, k.name, have.id]);
    } else {
      await store.add(gc, 'INSERT INTO folders (account_id, path, name, delim, role) VALUES (?, ?, ?, ?, ?)', [a.id, k.path, k.name, k.delim, k.role]);
    }
  }
  const paths = new Set(keep.filter((k) => !k.skip).map((k) => k.path));
  for (const r of rows) {
    if (paths.has(r.path)) continue;
    const ids = (await store.all(gc, 'SELECT id FROM messages WHERE folder_id = ?', [r.id])).map((x) => x.id);
    await mailstore.remove(gc, ids);
    await store.run(gc, 'DELETE FROM folders WHERE id = ?', [r.id]);
  }
  // parents by the parent path the server lists (a parent it does not list, e.g. \Noselect, leaves the folder on top)
  const shown = keep.filter((k) => !k.skip);
  const lifted = inboxNamespace(shown);
  const parentOf = new Map(shown.map((k) => [inboxCase(k.path, k.delim), lifted && k.parent && inboxCase(k.parent, k.delim) === 'INBOX' ? null : k.parent]));
  const now2 = await store.all(gc, 'SELECT id, path, delim, parent_id FROM folders WHERE account_id = ?', [a.id]);
  const byPath = new Map(now2.map((r) => [inboxCase(r.path, r.delim), r]));
  for (const r of now2) {
    const pp = parentOf.get(inboxCase(r.path, r.delim));
    const parent = pp ? byPath.get(inboxCase(pp, r.delim)) : null;
    const pid = parent && parent.id !== r.id ? parent.id : null;
    if ((r.parent_id || null) !== pid) await store.run(gc, 'UPDATE folders SET parent_id = ? WHERE id = ?', [pid, r.id]);
  }
  void now;
  return store.all(gc, 'SELECT * FROM folders WHERE account_id = ?', [a.id]);
}

/** Does a body structure (imapflow's form) hold a real attachment? */
function hasAttachment(bs) {
  if (!bs || typeof bs !== 'object') return false;
  if (Array.isArray(bs.childNodes) && bs.childNodes.length) return bs.childNodes.some(hasAttachment);
  const disp = String(bs.disposition || '').toLowerCase();
  const type = String(bs.type || '').toLowerCase();
  if (disp === 'attachment') return true;
  if (disp === 'inline' && !/^text\//.test(type)) return false;
  return !!(bs.dispositionParameters && bs.dispositionParameters.filename) || !!(bs.parameters && bs.parameters.name && !/^text\//.test(type));
}

const hdr = (headers, name) => {
  if (!headers || typeof headers !== 'object') return null;
  const v = headers[name] != null ? headers[name] : headers[name.toLowerCase()];
  return v == null ? null : String(Array.isArray(v) ? v[0] : v).trim() || null;
};

/** "<https://…>, <mailto:…>" → { url?, mail? } | null */
function unsubOf(v) {
  if (!v) return null;
  const out = {};
  for (const m of String(v).matchAll(/<([^>]+)>/g)) {
    const u = m[1].trim();
    if (!out.url && /^https:\/\//i.test(u)) out.url = u.slice(0, 1000);
    if (!out.mail && /^mailto:/i.test(u)) out.mail = u.slice(7, 500);
  }
  return out.url || out.mail ? out : null;
}

/** A fetched IMAP entry → mailstore header. */
function headerOf(x) {
  const e = x.envelope || {};
  const flags = Array.isArray(x.flags) ? x.flags : [];
  const refs = hdr(x.headers, 'references');
  return {
    uid: x.uid, messageId: e.messageId, inReplyTo: e.inReplyTo, refs: refs ? refs.split(/\s+/) : [],
    date: Number.isFinite(e.date) ? e.date : (e.date ? Date.parse(e.date) : x.internalDate) || x.internalDate,
    from: (e.from || [])[0] || null, to: e.to, cc: e.cc, bcc: e.bcc, replyTo: e.replyTo, subject: e.subject || '',
    unread: !flags.includes('\\Seen'), flagged: flags.includes('\\Flagged'), answered: flags.includes('\\Answered'),
    hasAtt: hasAttachment(x.bodyStructure), size: x.size,
    listId: hdr(x.headers, 'list-id'), precedence: hdr(x.headers, 'precedence'), autoSubmitted: hdr(x.headers, 'auto-submitted'),
    listUnsub: unsubOf(hdr(x.headers, 'list-unsubscribe')),
  };
}

const FETCH_OPTS = { envelope: true, flags: true, size: true, internalDate: true, bodyStructure: true, headers: HEAD_FIELDS };

const clock = { now: () => Date.now() }; // a test puts its own in
const PRESENT_MAX = 80;             // uids in one search (gc.mail takes 1000 characters)
const BAD_MAX = 20;                 // more mails than this refused one by one: not the mails' fault

/** One mail or answer is at fault (gc.mail's check, the server refuses the command) — not the connection or the sign-in. */
const ofMail = (e) => !!e && (e.code === 'ERR_INVALID' || e.code === 'ERR_MAIL_PROTOCOL');

/**
 * Fetch `uids` (any number) in parts of FETCH_MAX → entries. With `bad` (an array, 1.24.1) a part that is refused is halved until the
 * mail at fault is found: its uid goes there, the others come.
 */
async function fetchUids(s, uids, opts = FETCH_OPTS, bad = null) {
  const out = [];
  const some = async (part) => {
    try { out.push(...((await s.fetch(part, opts)) || [])); } catch (e) {
      if (!bad || !ofMail(e) || bad.length >= BAD_MAX) throw e;
      if (part.length === 1) { bad.push({ uid: part[0], e }); return; }
      const half = Math.ceil(part.length / 2);
      await some(part.slice(0, half));
      await some(part.slice(half));
    }
  };
  for (let i = 0; i < uids.length; i += FETCH_MAX) await some(uids.slice(i, i + FETCH_MAX));
  return out;
}

/**
 * Did the server refuse to search the open folder? gc.mail answers a refusal with no uids, as if nothing was there: no mail at all in a
 * folder that says it has some (`exists`; or asked by STATUS of `path`).
 */
async function searchRefused(s, { exists = null, path = null }) {
  if (((await s.search({ uid: '1:*' })) || []).length) return false;
  if (exists == null) { try { exists = Number((await s.status(path, { messages: true })).messages); } catch { return true; } }
  return Number(exists) > 0;
}

/** Which of `uids` the open folder `path` still has → Set; all of them when the server does not say. */
async function present(s, uids, path) {
  const out = new Set();
  for (const part of store.chunks(uids, PRESENT_MAX)) for (const u of (await s.search({ uid: part.join(',') })) || []) out.add(Number(u));
  return !out.size && uids.length && await searchRefused(s, { path }) ? new Set(uids) : out;
}

const LEAVE_TRIES = 4;               // a mail that cannot be read is left out after this many syncs …
const LEAVE_MS = 30 * 60000;         // … over at least this time: a server may refuse for a while
const trouble = new Map();           // `${folder}:${uid}` → { n, since }

/** One more sync in which mail `uid` of folder `id` could not be read: enough to leave it out? gc.mail's own refusal (ERR_INVALID) at once. */
function leaveOut(id, uid, e, now) {
  // … but „no mailbox open“ is about the session
  if (e && e.code === 'ERR_INVALID' && !/mailbox/i.test(String(e.message))) return true;
  const k = `${id}:${uid}`;
  const t = trouble.get(k) || { n: 0, since: now };
  t.n++;
  if (t.n >= LEAVE_TRIES && now - t.since >= LEAVE_MS) { trouble.delete(k); return true; }
  if (trouble.size > 5000) trouble.clear();
  trouble.set(k, t);
  return false;
}

const sinceArg = (ms) => new Date(ms).toISOString();

/**
 * Sync folder `f` → { created: [message ids], changed }. o: { since (ms, 0 = everything), arrival (new mail may push),
 * budget (most new headers this run), reconcile (look for mail that went) }.
 */
async function syncFolder(gc, a, s, f, o) {
  const bad = [];
  const at = { step: 'open' };
  try {
    const out = await syncSteps(gc, a, s, f, o, bad, at);
    // 1.24.1: mails that could not be read — one of them never holds up its folder: `left` are left out, the others tried again
    if (bad.length) out.bad = bad;
    return out;
  } catch (e) {
    if (e && typeof e === 'object' && !e.step) e.step = at.step; // for the log
    throw e;
  }
}

/** Write one fetched entry; what is unusable about it (its data, not the database) is noted in `bad`. → upsert's answer or null */
async function put(gc, a, f, x, header, o, bad) {
  try {
    const r = await mailstore.upsert(gc, a, f, header(x), o);
    trouble.delete(`${f.id}:${x.uid}`);
    return r;
  } catch (e) {
    const own = e instanceof TypeError || e instanceof RangeError || (e && (e.code === 'ERR_INVALID' || /constraint/i.test(String(e.message))));
    if (!own || bad.length >= BAD_MAX) throw e;
    bad.push({ uid: x && x.uid, e: Object.assign(new Error('unusable'), { code: 'unusable' }) });
    return null;
  }
}
/** The server does not let the folder be searched: nothing is concluded from it. */
const refused = () => Object.assign(new Error('search refused'), { code: 'ERR_MAIL_PROTOCOL' });
const flagsOf = (x) => { const fl = x.flags || []; return { uid: x.uid, unread: !fl.includes('\\Seen'), flagged: fl.includes('\\Flagged'), answered: fl.includes('\\Answered') }; };

async function syncSteps(gc, a, s, f, o, bad, at) {
  const now = clock.now();
  /** The uids read in vain since `from` that are to be tried again (noted once per sync). */
  const again = (from) => bad.slice(from).filter((b) => { b.left = leaveOut(f.id, b.uid, b.e, now); return !b.left && Number.isSafeInteger(b.uid); }).map((b) => b.uid);
  /** `uids` without those stored here already. */
  const unknown = async (uids) => {
    const have = new Set();
    for (const part of store.chunks(uids)) for (const x of await store.all(gc, `SELECT uid FROM messages WHERE folder_id = ? AND uid IN (${store.marks(part.length)})`, [f.id, ...part])) have.add(x.uid);
    return uids.filter((u) => !have.has(u));
  };
  const st = await s.open(f.path, { readOnly: false });
  const out = { created: [], changed: false, st };
  if (f.uid_validity != null && st.uidValidity != null && Number(st.uidValidity) !== Number(f.uid_validity)) {
    const ids = (await store.all(gc, 'SELECT id FROM messages WHERE folder_id = ?', [f.id])).map((r) => r.id);
    await mailstore.remove(gc, ids);
    await store.run(gc, 'UPDATE folders SET uid_next = NULL, low_uid = NULL, modseq = NULL, complete = 0 WHERE id = ?', [f.id]);
    f.uid_next = null; f.low_uid = null; f.modseq = null; f.complete = 0;
    out.changed = true;
  }
  const budget = o.budget || FIRST_BATCH;
  const since = o.since || 0;
  let lowUid = f.low_uid;
  let uidNext = f.uid_next;
  // 1. new mail
  at.step = 'new mail';
  if (!uidNext) {
    // the first sync: newest first
    const all = ((await s.search(since ? { since: sinceArg(since) } : { uid: '1:*' })) || []).filter((u) => Number.isSafeInteger(u)).sort((x, y) => y - x);
    const take = all.slice(0, budget);
    for (const x of await fetchUids(s, take, FETCH_OPTS, bad)) {
      const r = await put(gc, a, f, x, headerOf, { arrival: false, now }, bad);
      if (r && r.created) out.created.push(r.id);
    }
    if (!all.length && Number(st.exists) > 0 && await searchRefused(s, { exists: st.exists })) throw refused();
    uidNext = Number(st.uidNext) || ((all[0] || 0) + 1);
    lowUid = all.length > take.length ? take[take.length - 1] : 0;
    // what is to be tried again counts to the rest of the first sync
    lowUid = Math.max(lowUid, ...again(0).map((u) => u + 1));
  } else if (Number(st.uidNext) > uidNext || st.uidNext == null) {
    const raw = (await s.search({ uid: `${uidNext}:*` })) || [];
    if (!raw.length && Number(st.exists) > 0 && await searchRefused(s, { exists: st.exists })) throw refused();
    const all = raw.filter((u) => Number.isSafeInteger(u) && u >= uidNext).sort((x, y) => x - y);
    const found = await unknown(all);
    let wait = Infinity; // the first one to be tried again: uid_next stays there
    for (const part of store.chunks(found, FETCH_MAX)) {
      const was = bad.length;
      for (const x of await fetchUids(s, part, FETCH_OPTS, bad)) {
        const r = await put(gc, a, f, x, headerOf, { arrival: o.arrival, now }, bad);
        if (r && r.created) out.created.push(r.id);
      }
      // thousands at once (a whole folder moved here): what is done stays done, should it break off
      wait = Math.min(wait, ...again(was));
      if (found.length > FETCH_MAX) await store.run(gc, 'UPDATE folders SET uid_next = ? WHERE id = ?', [Math.min(wait, part[part.length - 1] + 1), f.id]);
    }
    uidNext = Math.min(wait, Math.max(Number(st.uidNext) || 0, (all[all.length - 1] || 0) + 1, uidNext));
  }
  // 2. the rest of the first sync, below low_uid
  at.step = 'older mail';
  if (lowUid && lowUid > 1 && out.created.length < budget) {
    const older = await unknown(((await s.search(since ? { since: sinceArg(since), uid: `1:${lowUid - 1}` } : { uid: `1:${lowUid - 1}` })) || [])
      .filter((u) => Number.isSafeInteger(u) && u < lowUid).sort((x, y) => y - x));
    const was = bad.length;
    const take = older.slice(0, budget - out.created.length);
    for (const x of await fetchUids(s, take, FETCH_OPTS, bad)) {
      const r = await put(gc, a, f, x, headerOf, { arrival: false, now }, bad);
      if (r && r.created) out.created.push(r.id);
    }
    lowUid = Math.max(older.length > take.length ? take[take.length - 1] : 0, ...again(was).map((u) => u + 1));
  }
  // 3. flags of the known ones
  at.step = 'flags';
  const before = bad.length;
  const condstore = st.highestModseq != null && f.modseq != null;
  let known = [];
  if (condstore && String(st.highestModseq) !== String(f.modseq)) {
    // 1.24.1: which ones changed first, then their flags in parts — gc.mail gives at most 500 mails at once and refused more (ERR_INVALID):
    // after 500 changes the folder never got past this step again
    const changed = ((await s.search({ uid: '1:*', modseq: (BigInt(f.modseq) + 1n).toString() })) || []).filter((u) => Number.isSafeInteger(u));
    for (const part of store.chunks(changed)) known.push(...(await store.all(gc, `SELECT uid FROM messages WHERE folder_id = ? AND uid IN (${store.marks(part.length)})`, [f.id, ...part])).map((x) => x.uid));
  } else if (!condstore) {
    known = (await store.all(gc, 'SELECT uid FROM messages WHERE folder_id = ? AND uid IS NOT NULL ORDER BY uid DESC LIMIT ?', [f.id, FLAGS_RECENT])).map((x) => x.uid);
  }
  for (const x of known.length ? await fetchUids(s, known, { flags: true }, bad) : []) {
    const r = await put(gc, a, f, x, flagsOf, { now }, bad);
    if (r && r.changed) out.changed = true;
  }
  const flagsAgain = again(before).length > 0; // then the changes since the same point once more
  // 4. mail that went (another device moved or deleted it)
  at.step = 'mail that went';
  if (o.reconcile) {
    const seen = new Set(((await s.search(since ? { since: sinceArg(since) } : { uid: '1:*' })) || []).map(Number));
    // nothing at all: refused, or is it so? Else every mail here would go
    if (!seen.size && Number(st.exists) > 0 && await searchRefused(s, { exists: st.exists })) throw refused();
    const rows = await store.all(gc, 'SELECT id, uid FROM messages WHERE folder_id = ? AND uid IS NOT NULL AND date >= ?', [f.id, since ? since + 86400000 : 0]);
    const gone = rows.filter((r) => !seen.has(r.uid) && (!lowUid || r.uid >= lowUid)).map((r) => r.id);
    if (gone.length) { await mailstore.remove(gc, gone); out.changed = true; }
  }
  // 1.13.1: a folder as it was (the usual sync — every folder every 15 minutes, the posteingang every 5) writes nothing:
  // only „synced“ would change, and that is kept in memory (syncedAt) and written once it is older than SYNCED_WRITE_MS.
  // On a slow disk each of these writes took 0.2 … 0.9 s.
  // `complete` (nothing older on the server than what is here): without a retention once the first sync is through;
  // with one as older() found it — 1.17.2: before, every sync with a retention wrote 0 again (the list asked the server
  // for older mail at its end each time and showed „more“ where nothing was)
  const row = [st.uidValidity == null ? null : Number(st.uidValidity), uidNext, lowUid || 0, st.highestModseq == null ? null : String(flagsAgain && condstore ? f.modseq : st.highestModseq),
    Number(st.exists) || 0, lowUid ? 0 : (since ? (f.complete ? 1 : 0) : 1)];
  const same = f.synced_at && now - f.synced_at < SYNCED_WRITE_MS && (f.uid_validity == null ? null : Number(f.uid_validity)) === row[0] && f.uid_next === row[1]
    && (f.low_uid || 0) === row[2] && (f.modseq == null ? null : String(f.modseq)) === row[3] && (f.remote_total || 0) === row[4] && (f.complete || 0) === row[5];
  if (same) synced.set(f.id, now);
  else {
    await store.run(gc, 'UPDATE folders SET uid_validity = ?, uid_next = ?, low_uid = ?, modseq = ?, remote_total = ?, synced_at = ?, complete = ? WHERE id = ?',
      [row[0], row[1], row[2], row[3], row[4], now, row[5], f.id]);
    synced.delete(f.id);
  }
  if (out.created.length) out.changed = true;
  return out;
}

const DAY = 86400000;
const WINDOWS_MAX = 48;              // 1.17.2: the searches of one batch of older mail at most (days back, then halved)
/** Midnight (UTC) of the day of `ms` — IMAP's dates are whole days (imapflow sends the UTC day). */
const dayOf = (ms) => Math.floor(ms / DAY) * DAY;

/**
 * Headers older than `before` (ms) the server keeps beyond the retention → created ids (about `count`; whole days).
 *
 * 1.17.2: the newest by their date — the Date header, as the list sorts (SENTBEFORE / SENTSINCE), not by UID. Before,
 * the `count` highest UIDs came: in a folder that was imported or filled from elsewhere (the UIDs follow the moment a
 * mail came into the folder, not its date) they were mails of years ago; the list moved its cursor down to them, and
 * the newer mails that came later lay above the cursor — the person never saw them, or the list jumped.
 * Now: one search for the mails older than `before` not known here (as before; nothing left → the folder is
 * complete). Are there more than `count`, windows of whole days back from `before` (each twice as long as the one
 * before — a few searches on a folder of any size, no header of all of them fetched) until they hold `count`; the
 * last window halved again while it holds far more. One day more below it: the Date header's zone shifts its day.
 */
async function older(gc, a, s, f, before, count) {
  await s.open(f.path, { readOnly: true });
  const known = new Set((await store.all(gc, 'SELECT uid FROM messages WHERE folder_id = ? AND uid IS NOT NULL', [f.id])).map((r) => r.uid));
  const fresh = (list) => (list || []).filter((u) => Number.isSafeInteger(u) && !known.has(u));
  const between = async (lo, hi) => fresh(await s.search(lo > 0 ? { sentSince: sinceArg(lo), sentBefore: sinceArg(hi) } : { sentBefore: sinceArg(hi) }));
  // the day of `before` too (the mails known here are left out): else the older mails of that day never loaded (1.17.1)
  const top = Math.min(dayOf(before) + DAY, dayOf(8.64e15 - DAY));
  const all = await between(0, top);
  let take = all;
  if (all.length > count) {
    take = [];
    let hi = top;
    let span = DAY;
    let n = 1;
    for (;;) {
      const lo = Math.max(hi - span, 0);
      let w = await between(lo, hi);
      n++;
      if (take.length + w.length >= count || lo <= 0 || n >= WINDOWS_MAX) {
        // the last window: halved (the newer half kept when it holds enough) while it holds far more than needed
        let wlo = lo;
        while (hi - wlo > DAY && take.length + w.length > 2 * count && n < WINDOWS_MAX) {
          const mid = hi - Math.floor((hi - wlo) / DAY / 2) * DAY;
          const upper = await between(mid, hi);
          n++;
          if (take.length + upper.length >= count) { wlo = mid; w = upper; } else {
            const up = new Set(upper);
            take.push(...upper);
            w = w.filter((u) => !up.has(u));
            hi = mid;
          }
        }
        take.push(...w);
        if (wlo > 0) take.push(...await between(Math.max(wlo - DAY, 0), wlo));
        break;
      }
      take.push(...w);
      hi = lo;
      span *= 2;
    }
    take = [...new Set(take)];
  }
  const created = [];
  for (const x of await fetchUids(s, take.sort((x, y) => y - x))) {
    const r = await mailstore.upsert(gc, a, f, headerOf(x), { arrival: false });
    if (r.created) created.push(r.id);
  }
  // nothing older left on the server than what is here now (1.17.2: known at once, not one batch later)
  const took = new Set(take);
  if (all.every((u) => took.has(u))) await store.run(gc, 'UPDATE folders SET complete = 1 WHERE id = ?', [f.id]);
  return created;
}

/** The full message (body and the list of attachments) of row `m` in folder `f`. → the parsed mail */
/** Has folder row `f` the numbers of the folder as it was opened (`st`)? A server may number a folder anew: then the sync reads it again. */
const sameNumbers = (f, st) => f.uid_validity == null || !st || st.uidValidity == null || Number(st.uidValidity) === Number(f.uid_validity);

/** Open folder `f` for work with the numbers (uid) of our rows; numbered anew and not read again yet: 409 busy { reason: 'renumbered' } */
async function openSame(s, f, readOnly) {
  const st = await s.open(f.path, { readOnly });
  if (!sameNumbers(f, st)) throw fail('busy', { reason: 'renumbered', folderId: f.id, retryAfter: 60 });
  return st;
}

async function message(s, f, m, maxBytes) {
  await openSame(s, f, true);
  return s.message(m.uid, { attachments: 'meta', ...(maxBytes ? { maxBytes } : {}) });
}

/** The files of mail row `m` as its structure names them: [{ name, mime, size (as encoded), base64 }] — no part is loaded */
async function filesOf(s, f, m) {
  await openSame(s, f, true);
  const [x] = (await s.fetch([m.uid], { bodyStructure: true })) || [];
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    const name = (n.dispositionParameters && n.dispositionParameters.filename) || (n.parameters && n.parameters.name);
    if (name) out.push({ name, mime: n.type, size: Number(n.size) || 0, base64: /^base64$/i.test(n.encoding || '') });
    for (const c of n.childNodes || []) walk(c);
  };
  walk(x && x.bodyStructure);
  return out;
}

async function download(s, f, m, att, maxBytes) {
  await openSame(s, f, true);
  return s.download(m.uid, att.part_id, { name: att.name, maxBytes });
}

/** Search the server (beyond the retention) → uids of folder `f`. */
async function search(s, f, q) {
  await s.open(f.path, { readOnly: true });
  return ((await s.search(q)) || []).filter(Number.isSafeInteger).sort((x, y) => y - x).slice(0, 50);
}

/** As search, for mails that hold all of `words` (each a list of its spellings; the three longest are asked for, one after the other). */
async function searchWords(s, f, words, { after, before, stale } = {}) {
  await s.open(f.path, { readOnly: true });
  let found = null;
  for (const list of [...words].sort((x, y) => y[0].length - x[0].length).slice(0, 3)) {
    if (found && stale && stale()) return [];
    const q = { or: list.flatMap((w) => [{ subject: w }, { from: w }, { body: w }]) };
    if (after) q.since = new Date(after).toISOString();
    if (before) q.before = new Date(before + 86400000).toISOString(); // IMAP knows days only; the exact time is checked here
    const uids = new Set(((await s.search(q)) || []).filter(Number.isSafeInteger));
    found = found ? found.filter((u) => uids.has(u)) : [...uids];
    if (!found.length) break;
  }
  return (found || []).sort((x, y) => y - x).slice(0, 50);
}

/** 1.13.1: the last sync of folder `id` this process did not write (0: none). */
const syncedAt = (id) => synced.get(id) || 0;

module.exports = { clock, present, unsure, filesOf, openSame, sameNumbers, syncedAt, forgetSynced: () => { synced.clear(); trouble.clear(); }, syncFolders, syncFolder, older, message, download, search, headerOf, roleOf, hasAttachment, unsubOf, fetchUids, FETCH_OPTS, HEAD_FIELDS, searchWords };
