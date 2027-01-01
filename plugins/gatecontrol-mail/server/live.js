'use strict';

// The live search: GET search?stage=…&sid=… — an app asks while the person types, in three stages, each with an answer of its own:
//
//   quick  the own copy, fast: with the full-text index (search.js) everything it holds, else subject, sender, recipients and
//          snippet. `more: 'text'` says that the texts of the mails are still to be looked through.
//   text   the own copy, the rest: mails whose text holds the words (and not the fields of the list alone).
//   far    the accounts' servers: mail that is not in the copy here (older than the retention) or whose text is not — `far`
//          says how it went: 'done' | 'partial' (an account did not answer, or not in time) | 'limited' (too many of these
//          searches in a short time). A mail found before may come again: the app leaves it out.
//
// An app appends what the next stage brings, so no row moves. Without `stage` GET search is the one of
// before (messages.js) — older apps know nothing of this. All words have to be found (words.js).
//
// A statement cannot be stopped once it runs: what reads many mails goes in steps along the date, and between two steps it ends
// when the person has typed on (409 superseded) or its time is over (then `next` goes on from there, nothing is left out).
// A person has one search of the own copy and one at the servers running; of each app window (sid) only the newest waits.

const store = require('./store');
const engine = require('./engine');
const mailstore = require('./mailstore');
const searchIndex = require('./search');
const words = require('./words');
const { fail, posInt } = require('./util');

const LIMIT = 50;
const PARAMS = 95;           // parameters of a statement (GateControl takes 100)
const SPARE = 30;            // word forms in one statement (two parameters each; GateControl takes 100 a statement)
const SIDS = 4;              // windows of a person that may wait at the same time
const EXCERPT_CHARS = 20000; // characters of a text looked at for the place found
const SPELLINGS = 4;         // spellings of a word a mail server is asked for
const FAR_ITEMS = 100;        // mails of the servers in one answer
const STAGES = ['quick', 'text', 'far'];
// stepHead / stepText: mails a statement reads; budgetMs: an answer is given after this time at the latest; farMs: what the
// servers get; farMax searches at the servers per person within farWindowMs. A test changes them.
const limits = { stepHead: 10000, stepText: 2000, budgetMs: 5000, farMs: 12000, farMax: 40, farWindowMs: 10 * 60000 };

const on = (v) => v === '1' || v === 'true' || v === true;
const cursorOf = (r) => Buffer.from(`${r.date}.${r.id}`).toString('base64url');
function cursorArg(v) {
  if (v == null || v === '') return null;
  const m = /^(\d{1,15})\.(\d{1,15})$/.exec(Buffer.from(String(v), 'base64url').toString('utf8'));
  if (!m) throw fail('invalid', { field: 'cursor' });
  return { date: Number(m[1]), id: Number(m[2]) };
}
const dateArg = (v) => {
  if (v == null || v === '') return null;
  const n = /^\d{1,15}$/.test(String(v)) ? Number(v) : Date.parse(v);
  if (!Number.isFinite(n)) throw fail('invalid', { field: 'date' });
  return n;
};

// ─── one at a time ──────────────────────────────

const lanes = new Map(); // `${kind}:${user}` → { busy, sid, what, stale, waiting: Map(sid → { go, drop }) }

/**
 * fn(stale) as the one run of the person's lane. A newer one of the same window takes the place of the one that waits, and the
 * one that runs hears of it through stale() — both end with `superseded`.
 */
async function inLane(kind, userId, sid, what, fn) {
  const key = `${kind}:${userId}`;
  let lane = lanes.get(key);
  if (!lane) lanes.set(key, lane = { busy: false, sid: null, what: null, stale: false, waiting: new Map() });
  if (lane.busy) {
    if (lane.sid === sid) lane.stale = true;
    const old = lane.waiting.get(sid);
    if (old) { lane.waiting.delete(sid); old.drop(fail('superseded')); }
    if (lane.waiting.size >= SIDS) throw fail('busy');
    await new Promise((go, drop) => lane.waiting.set(sid, { go, drop }));
  }
  lane.busy = true; lane.sid = sid; lane.what = what; lane.stale = false;
  try { return await fn(() => lane.stale); } finally {
    const next = lane.waiting.entries().next().value;
    // the next one starts in this very moment: nobody gets between (busy stays)
    if (next) { lane.waiting.delete(next[0]); next[1].go(); } else lanes.delete(key);
  }
}

/** The person looks for something else now: nobody waits for what this window asked the servers before. */
function typedOn(userId, sid, what) {
  const lane = lanes.get(`far:${userId}`);
  if (!lane) return;
  if (lane.sid === sid && lane.what !== what) lane.stale = true;
  const old = lane.waiting.get(sid);
  if (old) { lane.waiting.delete(sid); old.drop(fail('superseded')); }
}

const farTimes = new Map(); // user id → [times]
function farAllowed(userId) {
  const now = Date.now();
  const list = (farTimes.get(userId) || []).filter((t) => now - t < limits.farWindowMs);
  const ok = list.length < limits.farMax;
  if (ok) list.push(now);
  farTimes.set(userId, list);
  return ok;
}

// ─── what is looked for ─────────────────────────

/**
 * A query: { groups: [{ forms, who }], from?, after?, before?, unread?, flagged?, attachments? } — every group has to be
 * found, by one of its forms (words.js); who: in the sender and the subject only.
 */
function groupsOf(text) {
  return words.split(text).map((w) => ({ word: w, forms: words.formsOf(w), who: false }));
}

/**
 * ?f=<JSON { words: [[one of these, …], …], from: [one of these, …] }> — filters with a choice (aisearch.js makes them, the person
 * changes them) → groups; `from`: in the sender or the subject.
 */
function filterGroups(json) {
  let f;
  try { f = JSON.parse(json); } catch { f = null; }
  const list = (v, max) => Array.isArray(v) && v.length <= max && v.every((w) => typeof w === 'string' && w.length <= 80);
  if (!f || typeof f !== 'object' || !Array.isArray(f.words || []) || (f.words || []).length > 8 || !(f.words || []).every((g) => list(g, 8)) || !list(f.from || [], 8)) throw fail('invalid', { field: 'f' });
  const group = (choice, who) => {
    // each choice stays one piece of text, its blanks included
    const texts = [...new Set(choice.map((w) => words.split(`"${w.replace(/["„“”]/g, ' ').trim()}"`)[0]).filter((w) => w && [...w].length >= 2))];
    return { word: texts[0], forms: texts.flatMap((w) => words.formsOf(w)), texts, who };
  };
  return [...(f.words || []).map((g) => group(g, false)), group(f.from || [], true)].filter((g) => g.forms.length);
}

/** Never more forms than a statement has room for: one of every group in turn, until it is full. */
function fit(groups) {
  const take = groups.map(() => 1);
  let room = SPARE - groups.length;
  for (let k = 1; room > 0 && groups.some((g) => g.forms.length > k); k++) groups.forEach((g, i) => { if (g.forms.length > k && room > 0) { take[i]++; room--; } });
  return groups.map((g, i) => ({ ...g, forms: g.forms.slice(0, take[i]) }));
}

// the recipients without the keys of their JSON: else „mail“ finds the word email of every row
const TO = "replace(replace(m.to_json, '\"name\":', ''), '\"email\":', '')";
const KEYS = '"name":"email":';
const WHO = 'm.subject || char(10) || m.from_name || char(10) || m.from_email';
const HEAD = `${WHO} || char(10) || m.snippet || char(10) || ${TO}`;

/** The patterns as one row `p` (each parameter once, however often the statement uses it). */
function patterns(groups) {
  const cols = [];
  const args = [];
  const names = groups.map((g, i) => g.forms.map((f, k) => {
    cols.push(`? AS l${i}_${k}`, `? AS g${i}_${k}`);
    args.push(words.likeOf(f), words.globOf(f));
    return [`p.l${i}_${k}`, `p.g${i}_${k}`];
  }));
  return { sql: cols.length ? `p AS MATERIALIZED (SELECT ${cols.join(', ')})` : '', args, names };
}
const holds = (expr, names) => `(${names.map(([l, g]) => `(${expr} LIKE ${l} ESCAPE '\\' AND ${expr} GLOB ${g})`).join(' OR ')})`;

/** What limits the mails whatever the words: the accounts, the filters, the place the list goes on from. */
function scope(acc, q, at) {
  const where = [`m.account_id IN (${store.marks(acc.length)})`, "f.role IS NOT 'trash'", "f.role IS NOT 'junk'"];
  const args = acc.map((a) => a.id);
  if (q.from) { where.push("m.from_email LIKE ? ESCAPE '\\'"); args.push(`%${String(q.from).toLowerCase().slice(0, 200).replace(/[%_\\]/g, '\\$&')}%`); }
  if (q.after) { where.push('m.date >= ?'); args.push(q.after); }
  if (q.before) { where.push('m.date < ?'); args.push(q.before); }
  if (q.attachments) where.push('m.has_att = 1');
  if (q.unread) where.push('m.unread = 1');
  if (q.flagged) where.push('m.flagged = 1');
  if (at) { where.push('(m.date, m.id) < (?, ?)'); args.push(at.date, at.id); }
  return { where, args };
}

const goOn = (o) => { if (o.stale()) throw fail('superseded'); };

/**
 * The mails whose fields (part 'head') or whose text and fields together, but not the fields alone (part 'text'), hold all
 * groups — newest first, step by step. `state`: only the ones with this mark of the index (search.js messages.fts), else all.
 * → { found: [{ id, date }] (≤ LIMIT + 1), stop: where it ended for want of time | null }
 */
async function scan(gc, userId, acc, q, groups, at, part, state, o) {
  const p = patterns(groups);
  const text = part === 'text';
  const head = groups.map((g, i) => holds(g.who ? 'x.who' : 'x.head', p.names[i]));
  const both = groups.map((g, i) => (g.who ? holds('x.who', p.names[i]) : `(${holds('x.head', p.names[i])} OR ${holds('x.body', p.names[i])})`));
  const test = text ? `NOT (${head.join(' AND ')}) AND ${both.join(' AND ')}` : head.join(' AND ') || '1';
  const marked = state == null;
  const from = `messages m INDEXED BY ${marked ? 'messages_user' : searchIndex.TODO_INDEX}`;
  const mine = marked ? 'm.user_id = ?' : 'm.fts <> 1 AND m.fts = ? AND m.user_id = ?';
  const own = marked ? [userId] : [state, userId];
  const step = text ? limits.stepText : limits.stepHead;
  const found = [];
  let pos = at;
  for (;;) {
    goOn(o);
    // where this step ends
    const end = await store.one(gc, `SELECT m.date, m.id FROM ${from} WHERE ${mine}${pos ? ' AND (m.date, m.id) < (?, ?)' : ''} ORDER BY m.date DESC, m.id DESC LIMIT 1 OFFSET ?`,
      [...own, ...(pos ? [pos.date, pos.id] : []), step - 1]);
    const s = scope(acc, q, pos);
    if (end) { s.where.push('(m.date, m.id) >= (?, ?)'); s.args.push(end.date, end.id); }
    const want = LIMIT + 1 - found.length;
    // ordered along the index: the step ends as soon as there are enough
    const rows = await store.all(gc, `WITH ${p.sql ? p.sql + ', ' : ''}x AS NOT MATERIALIZED (SELECT m.id, m.date, ${WHO} AS who, ${HEAD} AS head${text ? ', b.text AS body' : ''}
      FROM ${from} CROSS JOIN folders f ON f.id = m.folder_id${text ? ' CROSS JOIN bodies b ON b.message_id = m.id' : ''} WHERE ${mine} AND ${s.where.join(' AND ')})
      SELECT x.id, x.date FROM x${p.sql ? ' CROSS JOIN p' : ''} WHERE ${test} ORDER BY x.date DESC, x.id DESC LIMIT ?`, [...p.args, ...own, ...s.args, want]);
    found.push(...rows);
    if (found.length > LIMIT || !end) return { found, stop: null };
    pos = { date: end.date, id: end.id };
    // at least one step each time: the list always gets further
    if (Date.now() > o.until) return { found, stop: pos };
  }
}

/** The entries of several lists, one of each in turn (a limit then cuts every list, not the last ones away). */
function inTurn(lists) {
  const out = [];
  for (let i = 0; lists.some((l) => l.length > i); i++) for (const l of lists) if (l.length > i) out.push(l[i]);
  return out;
}

/** Can the index answer for a group: every form of it has the three characters of a trigram („mü“ is also „mue“). */
const indexable = (g) => g.forms.every((f) => f.length >= searchIndex.MIN_CHARS);

/** What the full-text index finds; a word below three characters is looked up in the mails the other words found. */
async function byIndex(gc, acc, q, groups, at) {
  const long = groups.filter(indexable).map((g) => ({ ...g, list: inTurn(g.forms.map((f) => words.phrasesOf(f))) }));
  const short = groups.filter((g) => !indexable(g));
  const match = long.map((g) => `(${g.list.slice(0, 4 * words.PHRASES_MAX).map((s) => {
    const cols = g.who ? '{subject sender} : ' : KEYS.includes(s) ? '{subject sender snippet body} : ' : '';
    return `${cols}${searchIndex.matchOf(s)}`;
  }).join(' OR ')})`).join(' AND ');
  const s = scope(acc, q, at);
  const p = patterns(short);
  const hits = Array.from({ length: searchIndex.SHARDS }, (_, k) => `SELECT rowid AS id FROM ${searchIndex.table(k)} WHERE ${searchIndex.table(k)} MATCH (SELECT v FROM t)`).join(' UNION ALL ');
  const list = `SELECT m.id, m.date FROM (${hits}) h CROSS JOIN messages m ON m.id = h.id CROSS JOIN folders f ON f.id = m.folder_id WHERE ${s.where.join(' AND ')} ORDER BY m.date DESC, m.id DESC`;
  if (!short.length) return store.all(gc, `WITH t AS MATERIALIZED (SELECT ? AS v) ${list} LIMIT ?`, [match, ...s.args, LIMIT + 1]);
  // in the order of the list, one by one (the inner LIMIT keeps SQLite from sorting last): ends with the page full
  const test = short.map((g, i) => (g.who ? holds(WHO, p.names[i]) : `(${holds(HEAD, p.names[i])} OR ${holds("COALESCE(b.text, '')", p.names[i])})`)).join(' AND ');
  return store.all(gc, `WITH t AS MATERIALIZED (SELECT ? AS v), ${p.sql} SELECT y.id, y.date FROM (${list} LIMIT -1) y CROSS JOIN p CROSS JOIN messages m ON m.id = y.id LEFT JOIN bodies b ON b.message_id = y.id
    WHERE ${test} LIMIT ?`, [match, ...p.args, ...s.args, LIMIT + 1]);
}

const byDate = (x, y) => y.date - x.date || y.id - x.id;

/** The page of `parts` (scan / byIndex answers), newest first → { page, next } — next also where a part ran out of time. */
function pageOf(parts) {
  const seen = new Set();
  // a part that stopped early knows nothing below its stop: the page ends there
  const stop = parts.map((x) => x.stop).filter(Boolean).sort(byDate)[0] || null;
  const all = parts.flatMap((x) => x.found).filter((r) => !seen.has(r.id) && seen.add(r.id)).sort(byDate).filter((r) => !stop || byDate(r, stop) <= 0);
  const page = all.slice(0, LIMIT);
  return { page, next: all.length > LIMIT ? cursorOf(page[page.length - 1]) : stop ? cursorOf(stop) : null };
}

const SUMMARY_COLS = `m.*, (SELECT COUNT(*) FROM messages t WHERE t.thread_id = m.thread_id AND t.user_id = m.user_id) AS thread_count,
  (SELECT COUNT(*) FROM attachments a WHERE a.message_id = m.id AND a.saved_node IS NOT NULL) AS saved_count,
  (SELECT r.summary FROM ai_results r WHERE r.message_id = m.id) AS ai_summary`;

/** The items of a page; `hit`: the place in the mail's text when the fields of the list do not show every word. */
async function itemsOf(gc, page, groups) {
  const byId = new Map();
  for (const part of store.chunks(page.map((r) => r.id))) {
    for (const r of await store.all(gc, `SELECT ${SUMMARY_COLS} FROM messages m WHERE m.id IN (${store.marks(part.length)})`, part)) byId.set(r.id, r);
  }
  const rows = page.map((r) => byId.get(r.id)).filter(Boolean);
  const regs = groups.map((g) => words.regexOf(g.forms));
  const hidden = new Map();
  for (const r of rows) {
    const shown = `${r.subject}\n${r.from_name || r.from_email}\n${r.snippet}`;
    const miss = regs.filter((x) => !x.test(shown));
    if (miss.length) hidden.set(r.id, miss);
  }
  const hit = new Map();
  for (const part of store.chunks([...hidden.keys()])) {
    for (const b of await store.all(gc, `SELECT message_id AS id, substr(text, 1, ${EXCERPT_CHARS}) AS text FROM bodies WHERE message_id IN (${store.marks(part.length)})`, part)) {
      const x = words.excerpt(b.text, hidden.get(b.id));
      if (x) hit.set(b.id, x);
    }
  }
  return rows.map((r) => mailstore.summary(r, hit.has(r.id) ? { hit: hit.get(r.id) } : {}));
}

// ─── the stages ─────────────────────────────────

/** The own copy, stage `quick` or `text` → { page, next, more } */
async function local(gc, userId, acc, q, groups, at, stage, o) {
  const indexed = searchIndex.isOn();
  const state = (await searchIndex.view(gc)).state;
  const useIndex = indexed && groups.some(indexable);
  if (!useIndex) {
    const r = pageOf([await scan(gc, userId, acc, q, groups, at, stage === 'text' ? 'text' : 'head', null, o)]);
    // one or two letters are in nearly every text: with the index on they are not looked for there (as GET search does)
    return { ...r, more: stage === 'quick' && groups.length && !indexed ? 'text' : null, state };
  }
  const parts = [];
  if (stage === 'quick') parts.push({ found: await byIndex(gc, acc, q, groups, at), stop: null });
  // what the index does not hold (completely): the build's rest and very long texts
  for (const s of [0, 2]) parts.push(await scan(gc, userId, acc, q, groups, at, stage === 'text' ? 'text' : 'head', s, o));
  return { ...pageOf(parts), more: stage === 'quick' ? 'text' : null, state };
}

/** The accounts' servers → { ids, how } */
async function remote(gc, userId, acc, q, groups, o) {
  if (!farAllowed(userId)) return { ids: [], how: 'limited' };
  // a mail server knows „ü“ and „u“ as two letters: the word as typed and a few other spellings
  const list = groups.filter((g) => !g.who).map((g) => [...new Set([...(g.texts || [g.word]), ...g.forms.map((f) => words.phrasesOf(f)[0]), ...words.phrasesOf(g.forms[0])])].slice(0, SPELLINGS));
  let how = 'done';
  const found = [];
  let timer;
  // the time is over or the person typed on: no further folder, no further question — the account's line is free for the rest
  let over = false;
  const stale = () => over || o.stale();
  const work = Promise.all(acc.map(async (a) => {
    try { await engine.remoteSearch(gc, a, { words: list, after: q.after, before: q.before, stale, found }); } catch { how = 'partial'; }
  })).then(() => true);
  const through = await Promise.race([work, new Promise((res) => { timer = setTimeout(res, limits.farMs, false); })]).finally(() => clearTimeout(timer));
  if (!through) { over = true; how = 'partial'; }
  if (o.stale()) throw fail('superseded');
  // what is there by now is shown, the time being over or not
  return { ids: [...new Set(found)], how };
}

/** The mails `ids` that pass the filters, newest first. */
async function within(gc, acc, q, groups, ids) {
  const out = [];
  const s = scope(acc, q, null);
  const p = patterns(groups.filter((g) => g.who));
  const who = p.names.map((n) => ` AND ${holds(WHO, n)}`).join('');
  // as many at a time as the statement has room for beside the patterns, the accounts and the filters
  for (const part of store.chunks(ids, Math.max(1, Math.min(50, PARAMS - p.args.length - s.args.length)))) {
    out.push(...await store.all(gc, `${p.sql ? `WITH ${p.sql} ` : ''}SELECT m.id, m.date FROM messages m CROSS JOIN folders f ON f.id = m.folder_id${p.sql ? ' CROSS JOIN p' : ''}
      WHERE m.id IN (${store.marks(part.length)}) AND ${s.where.join(' AND ')}${who}`, [...p.args, ...part, ...s.args]));
  }
  return out.sort(byDate).slice(0, FAR_ITEMS);
}

/**
 * GET search?stage=quick|text|far&sid=&q=&box=&from=&after=&before=&attachments=&unread=&flagged=&cursor=
 * → { items (with `hit`), next, stage, more: 'text' | null, far: null | 'done' | 'partial' | 'limited', index: { state } }
 */
async function search(gc, userId, q) {
  const stage = q.stage;
  if (!STAGES.includes(stage)) throw fail('invalid', { field: 'stage' });
  const sid = q.sid == null || q.sid === '' ? '-' : String(q.sid);
  if (!/^[\w-]{1,40}$/.test(sid)) throw fail('invalid', { field: 'sid' });
  const text = String(q.q || '').slice(0, 200).trim();
  const chosen = q.f == null || q.f === '' ? null : filterGroups(String(q.f).slice(0, 8000));
  const narrowed = chosen && (chosen.length || q.after || q.before || on(q.attachments) || on(q.unread) || on(q.flagged));
  if (chosen ? !narrowed : text ? [...text].length < 2 : !q.from) throw fail('invalid', { field: 'q' });
  const box = q.box == null || q.box === '' || q.box === 'all' ? 'all' : posInt(q.box);
  if (!box) throw fail('invalid', { field: 'box' });
  const all = await store.all(gc, 'SELECT * FROM accounts WHERE user_id = ? ORDER BY id', [userId]);
  const acc = box === 'all' ? all : all.filter((a) => a.id === box);
  const at = cursorArg(q.cursor);
  const filter = { from: q.from ? String(q.from) : null, after: dateArg(q.after), before: dateArg(q.before), attachments: on(q.attachments), unread: on(q.unread), flagged: on(q.flagged) };
  const groups = fit(chosen || groupsOf(text));
  // nothing but quotes typed: no word yet
  if (!acc.length || (text && !chosen && !groups.length)) return { items: [], next: null, stage, more: null, far: stage === 'far' ? 'done' : null, index: { state: 'off' } };
  const what = JSON.stringify([text, q.f || null, box, filter]);
  if (stage === 'quick') typedOn(userId, sid, what);
  return inLane(stage === 'far' ? 'far' : 'own', userId, sid, what, async (stale) => {
    const o = { stale, until: Date.now() + limits.budgetMs };
    if (stage === 'far') {
      // only a sender, a period or a mark: nothing to ask a mail server for
      const r = groups.some((g) => !g.who) ? await remote(gc, userId, acc, filter, groups, o) : { ids: [], how: null };
      return { items: await itemsOf(gc, await within(gc, acc, filter, groups, r.ids), groups), next: null, stage, more: null, far: r.how, index: { state: (await searchIndex.view(gc)).state } };
    }
    const r = await local(gc, userId, acc, filter, groups, at, stage, o);
    return { items: await itemsOf(gc, r.page, groups), next: r.next, stage, more: r.more, far: null, index: { state: r.state } };
  });
}

function reset() { lanes.clear(); farTimes.clear(); }

/** The body of POST search as the query of GET search: `f` as an object, the marks as true. */
function fromBody(b) {
  const out = {};
  for (const [k, v] of Object.entries(b && typeof b === 'object' && !Array.isArray(b) ? b : {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'f') out.f = typeof v === 'string' ? v : JSON.stringify(v);
    else if (v === true) out[k] = '1';
    else if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
  }
  return out;
}

module.exports = { fromBody, search, reset, limits, STAGES };
