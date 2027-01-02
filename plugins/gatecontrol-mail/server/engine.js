'use strict';

// The sync engine: one worker per account, the work of an account in order (its line of steps). IMAP accounts keep
// a session with IDLE on the posteingang (new mail → a sync of the posteingang at once), the other folders every 15
// minutes and when a list of them is opened; Microsoft accounts are asked every minute (posteingang) and every 15
// minutes (the rest). A session that breaks is opened again in the next background run (with a growing pause).
// A refused sign-in (1.19.2): the first refusal of an IMAP account only waits (AUTH_RECHECK_MS) and tries again — a
// second one at least AUTH_CONFIRM_MS later marks it auth_failed; a refusal with a temporary answer of the server
// ([UNAVAILABLE], [LIMIT], [INUSE], [SERVERBUG], THROTTLED, SMTP 4xx) only marks it unreachable. An auth_failed account
// is tried again by the background run after AUTH_RETRY_MS (15 minutes, 1 hour, then every 6 hours) and is ok again
// as soon as the sign-in works — or when the person enters the password again or signs in anew.
// GateControl allows the plugin MAX_SESSIONS IMAP sessions at once — beyond them an account works with a session per run.
//
// Syncing goes in short steps (a folder listing, a Graph delta page, an IMAP folder run with a budget, a body), each a
// job of the line — never a whole first sync in one go. What a person waits for never waits behind a sync:
// * Microsoft: bodies, attachments, flags, moves and deletes go beside the line (Graph is plain HTTP; at most
//   DIRECT_PER_ACCOUNT requests of the person per mailbox at once). The access token is renewed once for all
//   (microsoft.js).
// * IMAP: a body or an attachment runs at once in the line when it is free; while a step runs, on a short session of
//   its own beside it (closed right after; at most SIDE_PER_ACCOUNT per account and SIDE_MAX in all, within the plugin's
//   maxConnections) — an IMAP command cannot be broken off and one session has one open mailbox, so sharing the busy
//   session is no option, and a step (300 headers, a large body) may take longer than the person can wait. Without a
//   free short session, and for flags, moves and deletes, the work goes first in the line, before the waiting steps.
// A body or an attachment that loads already is joined, never loaded twice.
//
// Since 1.13.1 the background run keeps to a time budget (GateControl ends a run after 120 s — "background run failed:
// plugin did not answer in time"): the accounts have their turns side by side (TURNS at once, who waited longest
// first), a turn works until its slice is used up and goes on in the next run where it stopped (the round through the
// folders keeps its place, a Graph delta round its nextLink — nothing is fetched twice). An account that cannot be
// reached ends its turn at the first failure (not once per folder) and waits with a growing pause; a turn that hangs
// on its server is left alone — the run does not wait for it and the other accounts go on.

const store = require('./store');
const config = require('./config');
const secrets = require('./secrets');
const providers = require('./providers');
const imap = require('./imap');
const graph = require('./graph');
const ms = require('./microsoft');
const mailstore = require('./mailstore');
const push = require('./push');
const storage = require('./storage');
const scan = require('./scan');
const { fail, MONTH } = require('./util');

const MAX_SESSIONS = 90;
const MAX_CONNECTIONS = 100;          // plugin.json permissions.mail.maxConnections
const SIDE_MAX = 8;
const SIDE_PER_ACCOUNT = 2;
const DIRECT_PER_ACCOUNT = 3;         // Graph allows 4 requests at once per mailbox — one stays for the sync
const FIRST_STEP = 50;                // the first step of a first sync: the newest mail of the posteingang
const HOLD_MS = 30000;                // a background step beside a person's long job, at most this often
const PAGES = 10;                     // Graph delta pages per folder and run (a step each)
const LIVE_MS = 5000;                 // the live event while a long sync goes on, at most this often per folder
const INBOX_IMAP_MS = 5 * 60000;
const INBOX_GRAPH_MS = 60000;
const FOLDERS_MS = 15 * 60000;
const RECONCILE_MS = 5 * 60000;
const ARRIVAL_BODIES = 20;
const BACKFILL = 10;
const ATT_ALWAYS_MAX = 10 * 1024 * 1024;
const ATT_MAX = 50 * 1024 * 1024;
const BODY_MAX = 50 * 1024 * 1024;
// the background run (1.13.1) — `limits` so that a test can shorten them
const limits = {
  totalMs: 60000,          // a whole background run (index.js): its parts start while this is not used up …
  hardMs: 100000,          // … and it answers GateControl after this at the latest, whatever still hangs
  runMs: 40000,            // the mail's part of a background run
  turnMs: 20000,           // one account's turn in a run
  turns: 4,                // turns at once
  graceMs: 3000,           // what a run waits for the turns beyond its budget
  connectMs: 10000,        // opening the IMAP session in the background (a person's sign-in waits 30 s)
  graphMs: 15000,          // one Graph request of a sync
  callMs: 60000,           // one IMAP command of the account's session (GateControl itself waits 2 … 10 minutes) …
  moveMs: 300000,          // … a move, a copy, a delete (1.24.1): the server works on the mails one by one; a lost connection ends it at once
  dataMs: 180000,          // … a body, an attachment, a copy into „Gesendet“
  roundMaxMs: 60 * 60000,  // a round through the folders that never ends starts over
  writeMs: 60 * 60000,     // „synced“ of a folder / an account is written at most this often when nothing else changed
};
// 1.19.2: refused sign-ins. Not more often: providers lock an account after many failed sign-ins in a row.
const AUTH_CONFIRM_MS = 5 * 60000;    // a second refusal counts only this long after the first (an IMAP account)
const AUTH_RECHECK_MS = 10 * 60000;   // after the first refusal the background run tries again after this
const AUTH_RETRY_MS = [15 * 60000, 60 * 60000, 6 * 60 * 60000]; // auth_failed: tried again after these, then every 6 h
// the server's answer says "not now" (RFC 5530 and the providers' own words), not "wrong password"
const AUTH_TEMPORARY = new Set(['UNAVAILABLE', 'LIMIT', 'INUSE', 'SERVERBUG', 'THROTTLED']);
const DATA_OPS = new Set(['message', 'download', 'append']);
const MOVE_OPS = new Set(['move', 'copy', 'expunge']);
const limitOf = (op) => (DATA_OPS.has(op) ? limits.dataMs : (MOVE_OPS.has(op) ? limits.moveMs : limits.callMs));
const TIMED_OPS = ['list', 'status', 'open', 'search', 'fetch', 'flags', 'move', 'copy', 'expunge', 'idle', 'noop', 'message', 'download', 'append'];

const st = new Map();
const bodies = new Map();   // mail (mailstore.keyFor) → the load of its body that runs
const files = new Map();    // attachment (keyFor) → its download that runs
const waited = new Set();   // since 1.5.0: message ids whose prefetch waited for room at GateControl (storage.js)
const WAITED_MAX = 1000;
const WAITED_PER_RUN = 5;
let sideOpen = 0;
let stopped = false;
let gcRef = null;

const isGraph = (a) => providers.isMicrosoft(a.provider);

function stateOf(id) {
  let s = st.get(id);
  if (!s) {
    s = {
      prio: [], queue: [], busy: false, s: null, openPath: null, retryAt: 0, pause: 0, dirty: false, lastInbox: 0, lastAll: 0, lastReconcile: 0, timer: null,
      side: 0, jobs: 0, heldAt: 0, direct: 0, directWait: [], inbox: null, again: false, newest: new Set(), liveAt: new Map(),
      // 1.13.1: the turn of a background run that goes on (null: none), when it began, when the account had its last
      // turn, the round through the folders under way (the folder ids still to do) and when the folders were listed
      turn: null, turnSince: 0, turnAt: 0, slow: false, round: null, roundAt: 0, listedAt: 0, syncedAt: 0, all: null,
      // 1.19.2: refused sign-ins in a row (first at authFirstAt); auth_failed: the next try (authNextAt) and how many failed
      authFails: 0, authFirstAt: 0, authNextAt: 0, authTry: 0,
    };
    st.set(id, s);
  }
  return s;
}

/**
 * Run fn(x) for account `a` in its line, after the step that runs now: `prio` (a person waits) before the waiting
 * background steps, else after them.
 */
function run(gc, a, fn, o = {}) {
  const x = stateOf(a.id);
  return new Promise((resolve, reject) => {
    (o.prio ? x.prio : x.queue).push({ fn, resolve, reject });
    pump(x);
  });
}

async function pump(x) {
  if (x.busy) return;
  x.busy = true;
  let job;
  while ((job = x.prio.shift() || (held(x) ? null : x.queue.shift()))) {
    try { job.resolve(await job.fn(x)); } catch (e) { job.reject(e); }
  }
  x.busy = false;
}

const waiting = (x) => x.prio.length + x.queue.length;

/** A person's long job (jobs.js) works on the account: the waiting background steps stay behind it — one may go every HOLD_MS. */
function held(x) {
  if (!x.jobs || !x.queue.length) return false;
  const now = Date.now();
  if (now - x.heldAt < HOLD_MS) return true;
  x.heldAt = now;
  return false;
}

/** A long job of account `id` begins → the function that ends it. */
function hold(id) {
  const x = stateOf(id);
  if (!x.jobs) x.heldAt = Date.now();
  x.jobs++;
  const timer = setInterval(() => pump(x), HOLD_MS);
  if (timer.unref) timer.unref();
  let over2 = false;
  return () => {
    if (over2) return;
    over2 = true;
    clearInterval(timer);
    x.jobs--;
    pump(x);
  };
}

// 1.17.2: the clock of the time budgets (deadline) — a test puts its own in (the run's steps take its time, not the
// machine's: the same result on a slow machine)
const clock = { now: () => Date.now() };

/** A point in time `ms` from now: { left(), over() }. */
function deadline(ms) {
  const end = clock.now() + Math.max(0, ms);
  return { left: () => end - clock.now(), over: () => clock.now() >= end };
}
const over = (until) => !!(until && until.over());

/** An account in a log line: its id and what it is — never the address. */
const logName = (a) => `account ${a.id} (${isGraph(a) ? 'Microsoft' : `IMAP ${a.provider || ''}`.trim()})`;

/** Why a request failed, for a log line: the code and (IMAP) the server's own words, (Graph) its error code. */
function reasonOf(e) {
  if (!e) return 'error';
  const parts = [e.code || e.message || 'error'];
  if (e.extra && e.extra.reason && e.extra.reason !== parts[0]) parts.push(String(e.extra.reason).slice(0, 60));
  // 1.24.1: what was invalid — gc.mail's own fixed words (a limit, a field's name), never data — and the step of the sync
  if (e.code === 'ERR_INVALID' && typeof e.message === 'string' && e.message !== e.code) parts.push(e.message.replace(/[^\x20-\x7e]+/g, ' ').slice(0, 80));
  if (typeof e.serverText === 'string' && e.serverText) parts.push(e.serverText.replace(/\s+/g, ' ').slice(0, 120));
  if (e.step) parts.push(`at ${e.step}`);
  return parts.join(': ');
}

async function row(gc, id) {
  return store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [id]);
}

/** Account state ok | syncing | auth_failed | unreachable (+ the error code) and the live event. */
async function setState(gc, a, state, code) {
  if (a.state === state && (a.error_code || null) === (code || null)) return;
  const at = code ? Date.now() : null;
  await store.run(gc, 'UPDATE accounts SET state = ?, error_code = ?, error_at = ? WHERE id = ?', [state, code || null, at, a.id]);
  Object.assign(a, { state, error_code: code || null, error_at: at });
  await push.changed(gc, a.user_id, a.id, null);
}

const openSessions = () => [...st.values()].filter((x) => x.s).length;

const isAuthError = (e) => !!(e && (e.code === 'ERR_MAIL_AUTH' || e.auth || e.code === 'auth_failed'));

/**
 * 1.19.2: the server's response code of a refusal (IMAP "[UNAVAILABLE]", "THROTTLED", SMTP "454") — the field
 * GateControl hands over when it has one, else read from the start of the server's words — or null. Only letters,
 * digits, "_" and "-" (it goes into the account's error code and the log, never the server's words themselves).
 */
function responseCodeOf(e) {
  if (!e) return null;
  const clean = (v) => {
    if (typeof v !== 'string' && typeof v !== 'number') return null;
    const c = String(v).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30);
    return c || null;
  };
  for (const k of ['responseCode', 'serverCode', 'serverResponseCode']) {
    const v = clean(e[k]) || (e.extra && typeof e.extra === 'object' ? clean(e.extra[k]) : null);
    if (v) return v;
  }
  const t = typeof e.serverText === 'string' ? e.serverText.slice(0, 200) : '';
  if (!t) return null;
  // a response code stands right at the start ("[UNAVAILABLE] …", "NO [LIMIT] …", "a1 NO [INUSE] …")
  const bracket = /\[([A-Za-z][A-Za-z0-9-]{0,29})[\] ]/.exec(t.slice(0, 40));
  if (bracket) return bracket[1].toUpperCase();
  if (/\bTHROTTLED\b/i.test(t)) return 'THROTTLED';
  const smtp = /^\s*([2-5]\d\d)[\s-]/.exec(t);
  return smtp ? smtp[1] : null;
}

/** A refusal of the sign-in that only says "not now" (the server is busy, in maintenance, the session limit). */
const temporaryAuth = (rc) => !!rc && (AUTH_TEMPORARY.has(rc) || /^4\d\d$/.test(rc));

/** auth_failed: the next try of the background run (AUTH_RETRY_MS — known after a restart from error_at). */
function authRetryDue(a, x, now) {
  if (!x.authNextAt) {
    const since = Number(a.error_at) || now;
    const age = Math.max(0, now - since);
    x.authTry = age >= AUTH_RETRY_MS[0] + AUTH_RETRY_MS[1] ? 2 : age >= AUTH_RETRY_MS[0] ? 1 : 0;
    x.authNextAt = x.authTry ? now : since + AUTH_RETRY_MS[0];
  }
  return now >= x.authNextAt;
}

function authNext(x, now) {
  x.authNextAt = now + AUTH_RETRY_MS[Math.min(x.authTry, AUTH_RETRY_MS.length - 1)];
}

/** The sign-in worked (a session opened, a sync went through): no refusal in a row any more. */
function authWorked(x) {
  x.authFails = 0;
  x.authFirstAt = 0;
  x.authNextAt = 0;
  x.authTry = 0;
}

/** gc.mail's refusals → the account's state; throws the API code. */
async function mailError(gc, a, e) {
  const code = e && e.code;
  const x = stateOf(a.id);
  if (isAuthError(e)) {
    const rc = responseCodeOf(e);
    if (temporaryAuth(rc)) {
      // the server says "not now": like an unreachable server, the password is not in question
      if (a.state === 'auth_failed') return fail('unreachable', { net: true });
      if (a.state !== 'unreachable') gc.log.warn('account unreachable', logName(a), `sign-in refused for now (${rc})`);
      await setState(gc, a, 'unreachable', 'temporary');
      return fail('unreachable', { net: true });
    }
    if (a.state === 'auth_failed') return fail('auth_failed');
    const now = clock.now();
    if (!isGraph(a) && !(x.authFails && now - x.authFirstAt >= AUTH_CONFIRM_MS)) {
      // the first refusal (or one right after it): IMAP servers refuse a good password now and then — tried again later
      if (!x.authFails) {
        x.authFails = 1;
        x.authFirstAt = now;
        gc.log.info('account sign-in refused, trying again', logName(a), `${code || 'auth'}${rc ? ` (${rc})` : ''}`);
      }
      x.retryAt = Math.max(x.retryAt || 0, Date.now() + AUTH_RECHECK_MS - Math.min(AUTH_RECHECK_MS, now - x.authFirstAt));
      return fail('auth_failed');
    }
    // refused again: auth_failed (once in the log: the account, the code and the server's response code — never its
    // words, the address or the password)
    gc.log.warn('account sign-in refused', logName(a), `${code || 'auth'}${rc ? ` (${rc})` : ''}`);
    await setState(gc, a, 'auth_failed', rc ? `auth.${rc}` : 'auth');
    x.authFails = 0;
    x.authTry = 0;
    authNext(x, now);
    return fail('auth_failed');
  }
  if (code === 'ERR_MAIL_NET' || code === 'ERR_NETWORK_DENIED' || code === 'unreachable' || code === 'ERR_MAIL_PROTOCOL') {
    // 1.19.2: an auth_failed account stays so while its server does not answer (the next try tells)
    if (a.state === 'auth_failed') return fail('unreachable');
    // 1.13.1: once in the log when the account stops answering — which account and why (not at every attempt)
    if (a.state !== 'unreachable') gc.log.warn('account unreachable', logName(a), reasonOf(e));
    const storageFailed = code === 'unreachable' && e.extra && e.extra.reason === 'storage';
    await setState(gc, a, 'unreachable', code === 'ERR_NETWORK_DENIED' ? 'network_denied' : code === 'ERR_MAIL_PROTOCOL' ? 'protocol' : storageFailed ? 'storage' : 'network');
    return fail('unreachable');
  }
  if (code === 'busy') return e;
  if (code === 'ERR_MAIL_LIMIT') return fail('busy');
  return e;
}

/**
 * 1.19.2: gc.mail.smtp's refusals of a send → the API code — the account's state stays as it is (the mail is not
 * sent, the IMAP account still works; before, a refused SMTP sign-in marked the whole account auth_failed).
 */
function smtpError(e) {
  const code = e && e.code;
  if (isAuthError(e)) return temporaryAuth(responseCodeOf(e)) ? fail('unreachable', { server: 'smtp' }) : fail('auth_failed', { server: 'smtp' });
  if (code === 'ERR_MAIL_NET' || code === 'ERR_NETWORK_DENIED' || code === 'ERR_MAIL_PROTOCOL') return fail('unreachable', { server: 'smtp' });
  if (code === 'ERR_MAIL_LIMIT') return fail('busy');
  return e;
}

/** Connect options of IMAP account `a` (timeoutMs: how long the connection may take). */
async function imapOpts(gc, a, timeoutMs = 30000) {
  const cred = await secrets.get(gc, a.id);
  if (!cred || !cred.password) throw Object.assign(fail('auth_failed'), { auth: true });
  return { host: a.imap_host, port: a.imap_port, security: a.imap_security, auth: { user: a.username || a.email, pass: cred.password }, timeoutMs };
}

/**
 * 1.13.1: the account's session with a limit per command (limits.callMs / moveMs / dataMs). GateControl waits 2 … 10 minutes for
 * an IMAP command — a server that stops answering in the middle of one held the account's line (and the background
 * run) that long. After the limit the session is closed (the command ends with it) and the step fails like a lost
 * connection: the next run opens a new one.
 */
function timed(s, x) {
  const w = Object.create(s);
  for (const op of TIMED_OPS) {
    if (typeof s[op] !== 'function') continue;
    w[op] = (...args) => {
      let t;
      const late = new Promise((resolve, reject) => {
        t = setTimeout(() => {
          if (x.s === w) { x.s = null; x.openPath = null; }
          Promise.resolve().then(() => s.close()).catch(() => {});
          reject(Object.assign(new Error('the mail server did not answer in time'), { code: 'ERR_MAIL_NET', serverText: `no answer to ${op} in ${Math.round(limitOf(op) / 1000)} s` }));
        }, limitOf(op));
      });
      const p = Promise.resolve().then(() => s[op](...args));
      p.catch(() => {});
      return Promise.race([p, late]).finally(() => clearTimeout(t));
    };
  }
  for (const k of ['on', 'close']) if (typeof s[k] === 'function') w[k] = (...args) => s[k](...args);
  return w;
}

/** The account's IMAP session (opened when needed, IDLE events wired). */
async function session(gc, a, x) {
  if (x.s) return x.s;
  if (!gc.mail || !gc.mail.imap) throw fail('unreachable');
  const s = timed(await gc.mail.imap.connect(await imapOpts(gc, a, limits.connectMs)), x);
  x.s = s;
  x.openPath = null;
  x.pause = 0;
  authWorked(x);
  // 1.19.2: the sign-in works again (a try of the background run, or a person who opened the account meanwhile)
  if (a.state === 'auth_failed') {
    gc.log.info('account signed in again', logName(a));
    await setState(gc, a, 'ok', null);
  }
  const drop = () => { if (x.s === s) { x.s = null; x.openPath = null; } };
  s.on('close', drop);
  s.on('error', drop);
  s.on('exists', () => { x.dirty = true; soon(a.id); });
  s.on('expunge', () => { x.dirty = true; soon(a.id); });
  s.on('flags', () => { x.dirty = true; soon(a.id); });
  return s;
}

/** A sync of the posteingang shortly (new mail during IDLE). */
function soon(accountId) {
  const x = stateOf(accountId);
  if (x.timer || stopped || !gcRef) return;
  x.timer = setTimeout(async () => {
    x.timer = null;
    const a = await row(gcRef, accountId).catch(() => null);
    if (a) await syncInbox(gcRef, a).catch(() => {});
  }, 800);
  if (x.timer.unref) x.timer.unref();
}

/** After work in another folder: back to the posteingang and IDLE (persistent sessions). */
async function backToIdle(gc, a, x) {
  if (!x.s || isGraph(a)) return;
  const inbox = await store.one(gc, "SELECT path FROM folders WHERE account_id = ? AND role = 'inbox'", [a.id]);
  if (!inbox) return;
  try {
    if (x.openPath !== inbox.path) { x.openSt = await x.s.open(inbox.path, { readOnly: false }); x.openPath = inbox.path; }
    await x.s.idle();
  } catch { x.s = null; x.openPath = null; }
}

/**
 * Work with the account's session (IMAP) inside its line: fn(s) for IMAP, fn(null) for Microsoft. A session beyond
 * MAX_SESSIONS is closed after the work; else it goes back to the posteingang and IDLE — unless more work waits or
 * follows at once (o.stay: the next step of the same run). o: { prio (run), stay }.
 */
function withAccount(gc, a, fn, o = {}) {
  return run(gc, a, async (x) => {
    if (isGraph(a)) {
      try { return await fn(null, x); } catch (e) { throw await mailError(gc, a, e); }
    }
    const temp = !x.s && openSessions() >= MAX_SESSIONS;
    let s;
    try { s = await session(gc, a, x); } catch (e) { x.retryAt = Date.now() + backoff(x); throw await mailError(gc, a, e); }
    try {
      const out = await fn(s, x);
      return out;
    } catch (e) {
      if (e && (e.code === 'ERR_MAIL_NET' || e.code === 'ERR_MAIL_PROTOCOL')) { try { await s.close(); } catch { /* gone */ } x.s = null; }
      throw await mailError(gc, a, e);
    } finally {
      if (temp && x.s) { try { await x.s.close(); } catch { /* gone */ } x.s = null; x.openPath = null; } else if (!waiting(x) && !o.stay) await backToIdle(gc, a, x);
    }
  }, o);
}

/** Microsoft: work of a person beside the account's line — at most DIRECT_PER_ACCOUNT at once (the rest waits for a turn). */
async function direct(gc, a, fn) {
  const x = stateOf(a.id);
  if (x.direct >= DIRECT_PER_ACCOUNT) await new Promise((r) => x.directWait.push(r)); else x.direct++;
  try {
    return await fn();
  } catch (e) {
    throw await mailError(gc, a, e);
  } finally {
    // the turn goes straight to the next one waiting
    const next = x.directWait.shift();
    if (next) next(); else x.direct--;
  }
}

const NO_SIDE = Symbol('no side session');

/** IMAP: fn(s, x) on a short session of its own (closed after) → its result, or NO_SIDE when none could be opened. */
async function beside(gc, a, x, fn) {
  x.side++;
  sideOpen++;
  let s = null;
  try {
    try {
      s = await gc.mail.imap.connect(await imapOpts(gc, a));
    } catch {
      // the provider's own limit, a hiccup, a refused login: the account's line decides (and reports)
      return NO_SIDE;
    }
    s.on('error', () => { /* closed below */ });
    try { return await fn(s, { openPath: null }); } catch (e) { throw await mailError(gc, a, e); }
  } finally {
    if (s) { try { await s.close(); } catch { /* gone */ } }
    x.side--;
    sideOpen--;
  }
}

/**
 * Work a person waits for (a body, an attachment): Microsoft beside the line; IMAP at once in a free line, beside a busy
 * one on a short session, else first in the line. fn(s, x) like withAccount.
 */
async function forPerson(gc, a, fn) {
  if (isGraph(a)) return direct(gc, a, () => fn(null, { openPath: null }));
  const x = stateOf(a.id);
  const room = x.busy && x.side < SIDE_PER_ACCOUNT && sideOpen < SIDE_MAX && openSessions() + sideOpen < MAX_CONNECTIONS - 1 && gc.mail && gc.mail.imap;
  if (room) {
    const r = await beside(gc, a, x, fn);
    if (r !== NO_SIDE) return r;
  }
  return withAccount(gc, a, fn, { prio: true });
}

/** Work a person waits for that changes the account (flags, moves, deletes): Microsoft beside the line, IMAP first in it. */
function change(gc, a, fn) {
  if (isGraph(a)) return direct(gc, a, () => fn(null, { openPath: null }));
  return withAccount(gc, a, fn, { prio: true });
}

function backoff(x) {
  x.pause = Math.min(x.pause ? x.pause * 2 : 30000, 30 * 60000);
  return x.pause;
}

/** Open folder `f` for work (IMAP) — remembers which one is open. */
async function openFolder(s, x, f, readOnly = false) {
  if (x.openPath === f.path && !readOnly && imap.sameNumbers(f, x.openSt)) return;
  x.openPath = null;
  x.openSt = await imap.openSame(s, f, readOnly);
  x.openPath = readOnly ? null : f.path;
}

// ─── syncing ────────────────────────────────────

async function foldersOf(gc, a) {
  return store.all(gc, 'SELECT * FROM folders WHERE account_id = ?', [a.id]);
}

/** The live event while a long sync goes on (at most every LIVE_MS per folder; the end of the sync sends its own). */
function liveSoon(gc, a, x, folderId) {
  const now = Date.now();
  if (now - (x.liveAt.get(folderId) || 0) < LIVE_MS) return;
  x.liveAt.set(folderId, now);
  push.changed(gc, a.user_id, a.id, folderId).catch(() => {});
}

/**
 * One step of folder row `f` (in the line) → { created, changed, more }. The first sync of a posteingang begins with its
 * newest mail (Graph: the newest FIRST_STEP by date, then the delta round; IMAP: the newest FIRST_STEP).
 */
async function folderStep(gc, a, s, x, f, o) {
  if (isGraph(a)) {
    if (o.newest && !f.synced_at && !f.delta && !x.newest.has(f.id)) {
      x.newest.add(f.id);
      try {
        return { ...(await graph.latest(gc, a, f, FIRST_STEP, o.since, limits.graphMs)), more: true };
      } catch (e) {
        // only a head start: the delta round brings the same
        if (e && (e.auth || e.code === 'auth_failed')) throw e;
        return { created: [], changed: false, more: true };
      }
    }
    return graph.syncFolder(gc, a, f, { since: o.since, arrival: o.arrival, pages: 1, timeoutMs: limits.graphMs });
  }
  const budget = o.budget || (o.newest && f.uid_next == null ? FIRST_STEP : undefined);
  const r = await imap.syncFolder(gc, a, s, f, { since: o.since, arrival: o.arrival, reconcile: o.reconcile, budget });
  x.openPath = f.path;
  x.openSt = r.st;
  // without what the server said: it may name a folder or an address
  for (const [left, text] of [[true, 'mails left out of a folder'], [false, 'mails of a folder not readable, tried again']]) {
    const l = (r.bad || []).filter((b) => b.left === left);
    if (l.length) gc.log.warn(text, logName(a), `folder ${f.id}${f.role ? ` (${f.role})` : ''}`, String(l.length), l[0].e.code === 'ERR_INVALID' ? reasonOf({ code: l[0].e.code, message: l[0].e.message }) : l[0].e.code);
  }
  return { created: r.created, changed: r.changed, more: false };
}

// the sign-in or the network failed, or the server asks for a pause (Graph 429 / 503): the next folder would fail the
// same way — since 1.13.1 also a Graph request without an answer (before, every folder of the account waited for its
// own time limit, one after the other: 30 s each, „folder sync failed <id> unreachable“ for each)
const hardError = (e) => !!(e && (e.code === 'ERR_MAIL_AUTH' || e.auth || e.code === 'auth_failed' || e.code === 'ERR_MAIL_NET' || e.code === 'busy'
  || (e.code === 'unreachable' && e.extra && e.extra.net)));

/**
 * Sync a folder in steps (each a job of the line; Graph: a page each, at most PAGES + 1) → { created, changed, folder }.
 * pick(s, x) → the folder row (in the first step; later steps read it again). o: { since, arrival, reconcile, budget,
 * newest, prio, live (events between the steps), soft (a failing folder is skipped with a warning, unless the sign-in
 * or the network failed), until (1.13.1: a deadline — no further step after it; `more`: the folder has steps left) }.
 */
async function folderSteps(gc, a, pick, o) {
  const out = { created: [], changed: false, folder: null, more: false };
  const steps = isGraph(a) ? PAGES + 1 : 1;
  let id = null;
  for (let i = 0; i < steps; i++) {
    if (i > 0 && over(o.until)) { out.more = true; break; }
    const r = await withAccount(gc, a, async (s, x) => {
      const f = id == null ? await pick(s, x) : await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [id]);
      if (!f) return null;
      id = f.id;
      try {
        return await folderStep(gc, a, s, x, f, o);
      } catch (e) {
        if (!o.soft || hardError(e)) throw e;
        // 1.13.1: with the account, the folder (its id and role — never its name) and the reason
        gc.log.warn('folder sync failed', logName(a), `folder ${f.id}${f.role ? ` (${f.role})` : ''}`, reasonOf(e));
        return null;
      }
    }, { prio: o.prio, stay: o.stay });
    if (!r) break;
    out.created.push(...r.created);
    if (r.changed) out.changed = true;
    if (!r.more) break;
    if (o.live && r.changed) liveSoon(gc, a, stateOf(a.id), id);
  }
  if (id != null) out.folder = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [id]);
  return out;
}

/**
 * Sync the posteingang of account `a` now (in steps of its line) → { created }. A sync of it that runs already is
 * joined (and goes once more when asked meanwhile — new mail during a long first sync).
 */
function syncInbox(gc, a, o = {}) {
  const x = stateOf(a.id);
  if (x.inbox) { x.again = true; return x.inbox; }
  const p = (async () => {
    let out;
    do {
      x.again = false;
      out = await inboxRun(gc, a, x, o);
    } while (x.again && !stopped);
    return out;
  })();
  x.inbox = p;
  p.finally(() => { if (x.inbox === p) x.inbox = null; }).catch(() => {});
  return p;
}

async function inboxRun(gc, a, x, o) {
  const cfg = await config.get(gc);
  const since = config.retentionStart(cfg, Date.now());
  const arrival = a.first_done === 1;
  const reconcile = Date.now() - x.lastReconcile > RECONCILE_MS;
  const r = await folderSteps(gc, a, async (s) => {
    let folders = await foldersOf(gc, a);
    if (!folders.length || Date.now() - x.listedAt > FOLDERS_MS * 4) {
      folders = isGraph(a) ? await graph.syncFolders(gc, a, limits.graphMs) : await imap.syncFolders(gc, a, s, Date.now());
      x.listedAt = Date.now();
    }
    return folders.find((f) => f.role === 'inbox') || null;
  }, { since, arrival, reconcile, budget: o.budget, newest: !arrival, live: !arrival, until: o.until });
  const f = r.folder;
  if (!f) return { created: [] };
  if (reconcile) x.lastReconcile = Date.now();
  x.dirty = false;
  x.lastInbox = Date.now();
  // the newest bodies at once (snippets; new mail: before its push), a step each; the rest in the background
  await arrivalBodies(gc, a, r.created, o.until);
  if (!arrival && (isGraph(a) ? !!f.synced_at : (f.uid_next != null && !f.low_uid))) {
    // the first sync of the posteingang is through: new mail from now on is "arrival" (pushes, bodies at once)
    await store.run(gc, 'UPDATE accounts SET first_done = 1 WHERE id = ?', [a.id]);
    a.first_done = 1;
  }
  // accounts.synced_at only orders the accounts of the first run after a start (tick; nothing else reads it): since
  // 1.13.1 written when mail came or the stored time is older than limits.writeMs, not at every sync of the posteingang
  x.syncedAt = Date.now();
  if (r.created.length || !a.synced_at || x.syncedAt - a.synced_at > limits.writeMs) {
    await store.run(gc, 'UPDATE accounts SET synced_at = ? WHERE id = ?', [x.syncedAt, a.id]);
    a.synced_at = x.syncedAt;
  }
  if (a.state !== 'ok') {
    if (a.state === 'unreachable') gc.log.info('account reachable again', logName(a));
    if (a.state === 'auth_failed') gc.log.info('account signed in again', logName(a));
    await setState(gc, a, 'ok', null);
  }
  authWorked(x);
  if (r.changed) await push.changed(gc, a.user_id, a.id, f.id);
  if (arrival && r.created.length) await push.newMail(gc, a);
  return { created: r.created };
}

/**
 * The bodies of the newest ARRIVAL_BODIES of `created` (message ids), a job of the line each. Past `until` (1.13.1) the
 * rest is left to the background (backfill takes the newest mail without a body first).
 */
async function arrivalBodies(gc, a, created, until) {
  if (!created.length) return;
  const rows = [];
  for (const part of store.chunks(created)) rows.push(...await store.all(gc, `SELECT * FROM messages WHERE id IN (${store.marks(part.length)})`, part));
  rows.sort((p, q) => q.date - p.date || q.id - p.id);
  const take = rows.slice(0, ARRIVAL_BODIES);
  for (const [i, m] of take.entries()) {
    const last = i === take.length - 1 || (i > 0 && over(until));
    await withAccount(gc, a, async (s, x) => {
      try { await bodyInLine(gc, a, s, x, m); } catch (e) { if (e && (e.code === 'ERR_MAIL_AUTH' || e.auth)) throw e; }
    }, { stay: !last });
    if (last) break;
  }
}

/**
 * Sync every other folder of account `a` (the posteingang has its own rhythm) — a folder at a time. → true when the
 * round is through. 1.13.1: past `until` the round stops and goes on with its next folder at the next call (x.round:
 * the folders still to do — none is synced twice in a round); a failure of the sign-in or the network leaves the
 * round where it is, too (the folder that failed comes first after the pause).
 */
function syncAll(gc, a, until) {
  // one at a time per account (they share the round's place): a second call joins the one that runs
  const x = stateOf(a.id);
  if (x.all) return x.all;
  const p = allRun(gc, a, until).finally(() => { if (x.all === p) x.all = null; });
  x.all = p;
  return p;
}

async function allRun(gc, a, until) {
  const cfg = await config.get(gc);
  const since = config.retentionStart(cfg, Date.now());
  const x = stateOf(a.id);
  if (x.round && Date.now() - x.roundAt > limits.roundMaxMs) x.round = null;
  if (!x.round) {
    const folders = await withAccount(gc, a, (s) => (isGraph(a) ? graph.syncFolders(gc, a, limits.graphMs) : imap.syncFolders(gc, a, s, Date.now())), { stay: true });
    x.listedAt = Date.now();
    x.round = folders.filter((f) => f.role !== 'inbox' && f.role !== 'all').map((f) => f.id);
    x.roundAt = Date.now();
    if (!x.round.length) await withAccount(gc, a, () => null);
  }
  let worked = false;
  while (x.round && x.round.length) {
    const round = x.round;
    // out of time: back to the posteingang (IDLE), the rest in the next run
    if (over(until)) { if (worked) await withAccount(gc, a, () => null); return false; }
    const id = round[0];
    worked = true;
    const r = await folderSteps(gc, a, () => store.one(gc, 'SELECT * FROM folders WHERE id = ?', [id]),
      { since, arrival: false, reconcile: true, budget: 200, soft: true, stay: round.length > 1, until });
    if (r.changed) await push.changed(gc, a.user_id, a.id, id);
    // a Graph delta round with pages left when the time ran out: the same folder again in the next run
    if (r.more && over(until)) { await withAccount(gc, a, () => null); return false; }
    if (x.round === round) round.shift();
  }
  x.round = null;
  x.lastAll = Date.now();
  return true;
}

/** One folder now (a list of it was opened and its copy is older than a few minutes) — before the background steps. */
async function syncOne(gc, a, f) {
  const cfg = await config.get(gc);
  const since = config.retentionStart(cfg, Date.now());
  return folderSteps(gc, a, () => store.one(gc, 'SELECT * FROM folders WHERE id = ?', [f.id]), { since, arrival: false, reconcile: true, budget: 200, prio: true });
}

/** Headers of folder `f` older than `before` from the server (a list scrolled past the retention). */
async function loadOlder(gc, a, f, before, count = 50) {
  return withAccount(gc, a, async (s, x) => {
    const r = isGraph(a) ? await graph.older(gc, a, f, before, count) : await imap.older(gc, a, s, f, before, count);
    if (!isGraph(a)) x.openPath = null;
    return r;
  }, { prio: true });
}

// ─── bodies and attachments ─────────────────────

/**
 * Sanitize and store a parsed mail of row `m` (read with session `s` / state `x`). The administrator's "always": its
 * attachments follow — at once in the line, later in the line when a person waits for the body (`person`).
 */
async function storeParsed(gc, a, m, p, s, x, person) {
  const now = Date.now();
  let html = null;
  let images = [];
  let trackers = 0;
  if (p.html) {
    const san = await gc.mail.sanitize(p.html, { images: 'placeholder' });
    html = san.html; images = san.images || []; trackers = san.trackers || 0;
  }
  const kept = await mailstore.setBody(gc, m, { html, text: p.text, images, trackers }, now);
  await mailstore.setAttachments(gc, m, p.attachments || [], now);
  // gone while it was fetched: nothing of it stays
  if (kept == null) return;
  // invitations (1.2.0): the calendar parts of gc.mail ≥ 1.219.0, Microsoft's event messages — never fail the mail
  try {
    const invites = require('./invites');
    if (Array.isArray(p.calendar) && p.calendar.length) {
      if (await invites.fromParts(gc, a, m, p.calendar)) await push.changed(gc, m.user_id, a.id, m.folder_id, { messageId: m.id });
    } else if (isGraph(a) && m.invite) {
      if (await invites.fromGraph(gc, a, m)) await push.changed(gc, m.user_id, a.id, m.folder_id, { messageId: m.id });
    }
  } catch (e) { gc.log.warn('invitation failed', (e && (e.code || e.message)) || 'error'); }
  // a Microsoft message: List-Id & co. only come with the body — the rules may decide now
  if (p.headers && m.tab_by !== 'user' && m.tab_by !== 'learned') {
    const h = p.headers;
    const pick = (k) => (h[k] == null ? null : String(Array.isArray(h[k]) ? h[k][0] : h[k]));
    if (pick('list-id') || /^(bulk|list|junk)$/i.test(pick('precedence') || '') || (pick('auto-submitted') && !/^no$/i.test(pick('auto-submitted')))) {
      await store.run(gc, "UPDATE messages SET tab = 'other', tab_by = 'rule', ai_pending = 0, list_id = COALESCE(list_id, ?) WHERE id = ? AND created_at = ?", [pick('list-id'), m.id, m.created_at]);
    }
  }
  const cfg = await config.get(gc);
  if (cfg.attachments !== 'always') return;
  if (person) withAccount(gc, a, (s2, x2) => alwaysFiles(gc, a, m, s2, x2)).catch(() => {});
  else await alwaysFiles(gc, a, m, s, x);
}

/**
 * The attachments of row `m` up to ATT_ALWAYS_MAX into the media (in the line; one that loads already is left to it).
 * Since 1.5.0 not while GateControl has no room for new files (storage.js): they come on demand or with a later mail.
 */
async function alwaysFiles(gc, a, m, s, x) {
  const wait = () => { if (waited.size < WAITED_MAX) waited.add(m.id); };
  if (storage.paused()) { wait(); return; }
  const atts = await store.all(gc, 'SELECT * FROM attachments WHERE message_id = ? AND media_id IS NULL AND inline = 0 AND size <= ?', [m.id, ATT_ALWAYS_MAX]);
  for (const t of atts) {
    const key = mailstore.keyFor(m, t);
    if (files.has(key)) continue;
    try { await once(files, key, () => downloadNow(gc, a, m, t, s, x)); } catch (e) {
      // on demand later; no room for files: not the next one either — the mail waits for filesLater
      if (e && (e.code === 'storage_unavailable' || e.code === 'server_full')) { wait(); break; }
    }
  }
}

/**
 * Since 1.5.0: the prefetch of mails that waited for room at GateControl (storage.js), a few mails per background run
 * once there is room again (in the account's line). → mails handled
 */
async function filesLater(gc) {
  if (!waited.size || storage.paused()) return 0;
  if ((await config.get(gc)).attachments !== 'always') { waited.clear(); return 0; }
  let n = 0;
  for (const id of [...waited].slice(0, WAITED_PER_RUN)) {
    waited.delete(id);
    const m = await store.one(gc, 'SELECT * FROM messages WHERE id = ?', [id]);
    const a = m ? await row(gc, m.account_id) : null;
    if (!a || a.state === 'auth_failed') continue;
    try { await withAccount(gc, a, (s, x) => alwaysFiles(gc, a, m, s, x)); n++; } catch { /* on demand */ }
    if (storage.paused()) break;
  }
  return n;
}

/** fn() as the one run of `key` in `map` (removed when it ends). */
function once(map, key, fn) {
  const p = Promise.resolve().then(fn).finally(() => { if (map.get(key) === p) map.delete(key); });
  map.set(key, p);
  return p;
}

/** Mail row `m` as its server has it now, with session `s` (IMAP) / state `x`: parsed, nothing stored. */
async function parsedNow(gc, a, s, x, m) {
  const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [m.folder_id]);
  if (!f) throw fail('not_found');
  let p;
  if (isGraph(a)) p = await graph.message(gc, a, m);
  else {
    try { p = await imap.message(s, f, m); } catch (e) {
      if (!e || e.code !== 'ERR_MAIL_LIMIT') throw e;
      // larger than 25 MB: once more with GateControl's most (50 MB), else the headers only
      try { p = await imap.message(s, f, m, BODY_MAX); } catch (e2) {
        if (!e2 || e2.code !== 'ERR_MAIL_LIMIT') throw e2;
        p = { html: null, text: m.snippet || '', attachments: [] };
      }
    }
    x.openPath = null;
  }
  if (!p) throw fail('not_found');
  return p;
}

/** The body of row `m` from the server, stored. */
async function bodyNow(gc, a, s, x, m, person = false) {
  await storeParsed(gc, a, m, await parsedNow(gc, a, s, x, m), s, x, person);
}

/** In the line (arrivals, the background): the body of row `m` — unless a person's load of it runs already. */
async function bodyInLine(gc, a, s, x, m) {
  const key = mailstore.keyFor(m);
  if (bodies.has(key)) return;
  await once(bodies, key, () => bodyNow(gc, a, s, x, m));
}

/**
 * The body of message row `m` from the server, for a person who waits (forPerson: never behind a sync step). A load of
 * it that runs already is joined.
 */
function loadBody(gc, a, m) {
  const key = mailstore.keyFor(m);
  return bodies.get(key) || once(bodies, key, () => forPerson(gc, a, (s, x) => bodyNow(gc, a, s, x, m, true)));
}

/**
 * An attachment into the plugin's media (claimed — since 1.5.0 into the area `attachments`, storage.js) with session `s`
 * (IMAP) → { mediaId, bytes, mime }. No room for a new file at GateControl → 409 storage_unavailable / server_full.
 */
async function downloadNow(gc, a, m, t, s, x) {
  let got;
  try {
    if (isGraph(a)) got = await graph.download(gc, a, m, t, ATT_MAX);
    else {
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [m.folder_id]);
      if (!f) throw fail('not_found');
      if (!s) throw fail('unreachable');
      try { got = await imap.download(s, f, m, t, ATT_MAX); } finally { if (x) x.openPath = null; }
    }
  } catch (e) {
    // 1.8.0: GateControl's virus scan deleted it at once ("Sofort löschen"): kept as removed, never loaded again
    if (scan.isInfected(e)) { await scan.removed(gc, t.id, (e && e.finding) || null); throw fail('attachment_removed', { scan: { state: 'infected', blocked: true, finding: (e && e.finding) || null, removed: true } }); }
    throw storage.failed(e) || e;
  }
  await storage.claim(gc, got.mediaId, t);
  const bytes = Number(got.bytes) || Number(t.size) || 0;
  if (!(await mailstore.setAttachment(gc, m, t, 'media_id = ?, media_bytes = ?, used_at = ?', [got.mediaId, bytes, Date.now()]))) {
    // the mail went while its file was fetched
    try { await gc.media.delete(got.mediaId); } catch { /* gone */ }
    throw fail('not_found');
  }
  // 1.8.0: the virus scan's result of the new copy (scan.js)
  const info = await gc.media.info(got.mediaId).catch(() => null);
  const sc = info ? await scan.keepAttachment(gc, t.id, info.scan) : null;
  return { mediaId: got.mediaId, bytes, mime: got.mime || t.mime, scan: sc };
}

/** The cached copy of attachment `t` of row `m` (downloaded when needed — never behind a sync step; a download that runs is joined). */
async function attachment(gc, a, m, t) {
  // 1.8.0: removed by GateControl's virus scan — never loaded again
  if (t.scan_state === 'removed') throw fail('attachment_removed', { scan: scan.ofRow(t) });
  if (t.media_id) {
    const info = await gc.media.info(t.media_id).catch(() => null);
    if (info) {
      await store.run(gc, 'UPDATE attachments SET used_at = ? WHERE id = ?', [Date.now(), t.id]);
      // the virus scan's state now (a later check may have changed it) — `scan` of the copy, null without one
      const sc = (await scan.keepAttachment(gc, t.id, info.scan)) || scan.ofRow(t);
      return { mediaId: t.media_id, bytes: info.bytes, mime: info.mime || t.mime, scan: sc };
    }
  }
  const key = mailstore.keyFor(m, t);
  return files.get(key) || once(files, key, () => forPerson(gc, a, (s, x) => downloadNow(gc, a, m, t, s, x)));
}

// ─── changes the person makes ───────────────────

/**
 * What Graph answered (graph.js many) for `rows` → the failed ones [{ id, code }]; an error of the account or the connection is the
 * code of all it left out. `onOk(row, result)` for the others.
 */
async function settle(rows, r, onOk) {
  const failed = [];
  for (let i = 0; i < rows.length; i++) {
    const x = r.results[i];
    if (x && x.ok) await onOk(rows[i], x); else failed.push({ id: rows[i].id, code: x ? x.code : (r.error && r.error.code) || 'stopped' });
  }
  return failed;
}

/**
 * Flags of rows `list` (one account): { unread?, flagged?, answered? } — on the server, then here. → { done: [ids], failed: [{ id,
 * code }], error } (error: of the account or the connection, the rest was not asked for).
 */
async function setFlags(gc, a, list, want, o = {}) {
  const out = { done: [], failed: [], error: null };
  if (!list.length) return out;
  const sets = [];
  const args = [];
  if (want.unread != null) { sets.push('unread = ?'); args.push(want.unread ? 1 : 0); }
  if (want.flagged != null) { sets.push('flagged = ?'); args.push(want.flagged ? 1 : 0); }
  if (want.answered != null) { sets.push('answered = ?'); args.push(want.answered ? 1 : 0); }
  await change(gc, a, async (s, x) => {
    if (isGraph(a)) {
      const body = {};
      if (want.unread != null) body.isRead = !want.unread;
      if (want.flagged != null) body.flag = { flagStatus: want.flagged ? 'flagged' : 'notFlagged' };
      if (!Object.keys(body).length) { out.done = list.map((m) => m.id); return; }
      const r = await graph.patchMany(gc, a, list, body, o);
      out.failed = await settle(list, r, (m) => out.done.push(m.id));
      out.error = r.error;
      return;
    }
    for (const [folderId, rows] of byFolder(list)) {
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [folderId]);
      if (!f) continue;
      await openFolder(s, x, f);
      // 1.23.0: as they lie now (another call may have moved one meanwhile)
      const now = await still(gc, folderId, rows);
      const uids = now.map((m) => m.uid).filter(Number.isSafeInteger);
      if (uids.length) {
        const add = []; const rem = [];
        if (want.unread === true) rem.push('\\Seen'); else if (want.unread === false) add.push('\\Seen');
        if (want.flagged === true) add.push('\\Flagged'); else if (want.flagged === false) rem.push('\\Flagged');
        if (want.answered === true) add.push('\\Answered');
        if (add.length) await s.flags(uids, { add });
        if (rem.length) await s.flags(uids, { remove: rem });
      }
      out.done.push(...now.map((m) => m.id));
    }
  });
  for (const part of store.chunks(out.done)) await store.run(gc, `UPDATE messages SET ${sets.join(', ')} WHERE id IN (${store.marks(part.length)})`, [...args, ...part]);
  return out;
}

function byFolder(list) {
  const out = new Map();
  for (const m of list) { if (!out.has(m.folder_id)) out.set(m.folder_id, []); out.get(m.folder_id).push(m); }
  return out;
}

/** 1.20.4: the rows of `list` as they are now — only those still in folder `folderId` (another call may have moved one meanwhile). */
async function still(gc, folderId, list) {
  const now = new Map();
  for (const part of store.chunks(list.map((m) => m.id))) {
    for (const r of await store.all(gc, `SELECT * FROM messages WHERE id IN (${store.marks(part.length)})`, part)) now.set(r.id, r);
  }
  return list.map((m) => now.get(m.id)).filter((r) => r && r.folder_id === folderId);
}

/**
 * IMAP: what the target folder gives the next mail (UIDNEXT, UIDVALIDITY) before a move or copy — with the Message-ID it
 * finds the mail there again when the server answers without new UIDs (no UIDPLUS / COPYUID). null when unknown.
 */
async function nextUid(s, to) {
  try {
    const st = await s.status(to.path, { uidNext: true, uidValidity: true });
    return st && Number.isSafeInteger(Number(st.uidNext)) ? { uidNext: Number(st.uidNext), uidValidity: st.uidValidity == null ? null : Number(st.uidValidity) } : null;
  } catch { return null; }
}

/** IMAP: the uids of `rows` the open folder still has → Set (1.24.1). */
const stillHere = async (s, rows, path) => (rows.length ? imap.present(s, rows.map((m) => m.uid), path) : new Set());

/** IMAP: the UIDs in the open folder of mail with Message-ID `mid` from `from` on (what a move or copy without new UIDs made). */
async function findAgain(s, mid, from) {
  if (!mid || !from) return [];
  try {
    const r = await s.search({ uid: `${from}:*`, header: { 'Message-ID': String(mid).slice(0, 900) } });
    return (r || []).filter((u) => Number.isSafeInteger(u) && u >= from);
  } catch { return []; }
}

/**
 * Move rows `list` (one account) to folder row `to`; on the server, then here (new uid / id where known).
 * → { done: [{ id, fromFolderId, kept (the row went along), uid (IMAP: the new uid), remoteId (Graph: the new id), hint (IMAP
 * without a new uid: { uidNext, uidValidity, messageId } of the target before) }] — 1.13.0: what an undo needs —, failed: [{ id, code }],
 * error }. What is not in its folder any more is in neither. An IMAP command that fails throws (nothing of its folder is known then);
 * `o.before` (kept by the caller for the next try): the target as it was before the first one.
 */
async function move(gc, a, list, to, o = {}) {
  const out = { done: [], failed: [], error: null };
  await change(gc, a, async (s, x) => {
    for (const [folderId, rows] of byFolder(list)) {
      if (folderId === to.id) continue;
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [folderId]);
      if (!f) continue;
      if (isGraph(a)) {
        const now = await still(gc, folderId, rows);
        const r = await graph.moveMany(gc, a, now, to, o);
        out.failed.push(...await settle(now, r, async (m, y) => {
          let kept = true;
          await store.run(gc, 'UPDATE messages SET folder_id = ?, remote_id = ? WHERE id = ?', [to.id, y.id || m.remote_id, m.id]).catch(async () => { kept = false; await mailstore.remove(gc, [m.id]); });
          out.done.push({ id: m.id, fromFolderId: folderId, kept, uid: null, remoteId: y.id || m.remote_id, hint: null });
        }));
        if (r.error) { out.error = r.error; return; }
        continue;
      }
      await openFolder(s, x, f);
      const again = !!(o.before && folderId in o.before);
      const before = again ? o.before[folderId] : await nextUid(s, to);
      if (o.before) o.before[folderId] = before;
      let valid = (await still(gc, folderId, rows)).filter((m) => Number.isSafeInteger(m.uid));
      if (again && valid.length) valid = await afterBreak(gc, s, x, f, to, before, valid, out);
      if (!valid.length) continue;
      const res = await s.move(valid.map((m) => m.uid), to.path);
      const map = (res && res.uidMap) || {};
      // 1.24.1: the server refused it (a full mailbox, no right to the folder) or some of them — gc.mail then just names no new uids
      const rest = await stillHere(s, valid.filter((m) => map[m.uid] == null), f.path);
      out.failed.push(...valid.filter((m) => rest.has(m.uid)).map((m) => ({ id: m.id, code: 'refused' })));
      const gone = [];
      for (const m of valid) {
        if (rest.has(m.uid)) continue;
        const nu = map[m.uid] != null ? Number(map[m.uid]) : null;
        let kept = !!nu;
        if (nu) await store.run(gc, 'UPDATE messages SET folder_id = ?, uid = ? WHERE id = ?', [to.id, nu, m.id]).catch(() => { kept = false; });
        if (!kept) gone.push(m.id); // it comes back with the next sync of the target
        // the server names the new uids and not this one: the mail was not there any more, nothing to take back
        if (!nu && Object.keys(map).length) continue;
        out.done.push({ id: m.id, fromFolderId: folderId, kept, uid: nu, remoteId: null, hint: nu ? null : { ...(before || {}), messageId: m.message_id || null } });
      }
      await mailstore.remove(gc, gone);
    }
  });
  return out;
}

/**
 * A move whose connection broke, before it is asked for again: a server without MOVE copies first and deletes then — in between, asking
 * again would make a second copy. What left folder `f` was moved (→ out.done); what is in both, or cannot be told, stays as it is
 * (→ out.failed). → the rows nothing has happened to, folder `f` open again.
 */
async function afterBreak(gc, s, x, f, to, before, rows, out) {
  const now = await nextUid(s, to);
  if (before && now && now.uidNext === before.uidNext && now.uidValidity === before.uidValidity) return rows; // nothing came there
  const here = await stillHere(s, rows, f.path);
  const sure = before && now && now.uidValidity === before.uidValidity;
  const todo = [];
  await openFolder(s, x, to);
  for (const m of rows) {
    const hits = sure && m.message_id ? await findAgain(s, m.message_id, before.uidNext) : null;
    if (here.has(m.uid)) {
      if (hits && !hits.length) todo.push(m); else out.failed.push({ id: m.id, code: 'unreachable' });
      continue;
    }
    const uid = hits && hits.length === 1 ? hits[0] : null;
    let kept = !!uid;
    if (uid) await store.run(gc, 'UPDATE messages SET folder_id = ?, uid = ? WHERE id = ?', [to.id, uid, m.id]).catch(() => { kept = false; });
    if (!kept) await mailstore.remove(gc, [m.id]);
    out.done.push({ id: m.id, fromFolderId: f.id, kept, uid, remoteId: null, hint: uid ? null : { ...(before || {}), messageId: m.message_id || null } });
  }
  await openFolder(s, x, f);
  return todo;
}

/**
 * 1.13.0: copy rows `list` (one account) into folder row `to` on the server (the copies come here with the next sync of
 * `to`). → { done: [{ id, uid (IMAP: the copy's uid), remoteId (Graph: the copy's id), hint }], failed, error } as move
 */
async function copy(gc, a, list, to, o = {}) {
  const out = { done: [], failed: [], error: null };
  await change(gc, a, async (s, x) => {
    for (const [folderId, rows] of byFolder(list)) {
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [folderId]);
      if (!f) continue;
      if (isGraph(a)) {
        const r = await graph.copyMany(gc, a, rows, to, o);
        out.failed.push(...await settle(rows, r, (m, y) => out.done.push({ id: m.id, uid: null, remoteId: y.id, hint: null })));
        if (r.error) { out.error = r.error; return; }
        continue;
      }
      await openFolder(s, x, f);
      const valid = (await still(gc, folderId, rows)).filter((m) => Number.isSafeInteger(m.uid));
      if (!valid.length) continue;
      const before = await nextUid(s, to);
      const res = await s.copy(valid.map((m) => m.uid), to.path);
      const map = (res && res.uidMap) || {};
      if (!Object.keys(map).length && before) {
        const after = await nextUid(s, to);
        if (after && after.uidNext === before.uidNext) { out.failed.push(...valid.map((m) => ({ id: m.id, code: 'refused' }))); continue; } // nothing came there
      }
      for (const m of valid) {
        const nu = map[m.uid] != null ? Number(map[m.uid]) : null;
        out.done.push({ id: m.id, uid: nu, remoteId: null, hint: { ...(before || {}), messageId: m.message_id || null } });
      }
    }
  });
  return out;
}

/**
 * 1.13.0 (undo): where the mails of `entries` lie now in folder row `at` — [{ e, row (the local row or null), uid |
 * remoteId }]. A row that is still here tells; else what the move or copy gave (the new uid / Graph id), else (IMAP)
 * the Message-ID from the target's UIDNEXT before on (only while UIDVALIDITY is the same).
 */
async function locate(gc, a, s, x, at, entries) {
  const out = [];
  for (const e of entries) {
    const row = e.newId ? await store.one(gc, 'SELECT * FROM messages WHERE id = ? AND folder_id = ?', [e.newId, at.id]) : null;
    if (isGraph(a)) {
      const rid = (row && row.remote_id) || e.remoteId;
      if (rid) out.push({ e, row, remoteId: rid });
      continue;
    }
    if (row && Number.isSafeInteger(row.uid)) { out.push({ e, row, uid: row.uid }); continue; }
    if (Number.isSafeInteger(e.uid)) { out.push({ e, row: null, uid: e.uid }); continue; }
    const h = e.hint;
    if (!h || !h.uidNext || !h.messageId) continue;
    if (h.uidValidity != null && at.uid_validity != null && Number(at.uid_validity) !== Number(h.uidValidity)) continue;
    await openFolder(s, x, at);
    // the first one: a later mail with the same Message-ID came another way and stays
    const found = await findAgain(s, h.messageId, h.uidNext);
    if (found.length) out.push({ e, row: null, uid: Math.min(...found) });
  }
  return out;
}

/**
 * 1.13.0 (undo of a move, an archive, a delete or junk): the mails of `entries` ({ id, newId, fromFolderId, toFolderId,
 * uid, remoteId, hint }, one account) back from where they went to where they came from. → { restored: [local ids],
 * failed: n }. `again`: a try before this one broke off — what lies in its old folder too (a server without MOVE) is left. Rows here follow (new uid / id); mail that comes back without a new uid comes with the next sync.
 */
async function moveBack(gc, a, entries, { again = false } = {}) {
  const restored = [];
  let done = 0;
  let error = null;
  await change(gc, a, async (s, x) => {
    const groups = new Map();
    for (const e of entries) {
      const k = `${e.toFolderId}>${e.fromFolderId}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    for (const list of groups.values()) {
      const at = await store.one(gc, 'SELECT * FROM folders WHERE id = ? AND account_id = ?', [list[0].toFolderId, a.id]);
      const back = await store.one(gc, 'SELECT * FROM folders WHERE id = ? AND account_id = ?', [list[0].fromFolderId, a.id]);
      if (!at || !back) continue;
      // what is back already (asked again after a failure) counts, and is not asked for
      const back0 = new Map();
      for (const part of store.chunks(list.map((e) => e.newId).filter(Boolean))) {
        for (const r of await store.all(gc, `SELECT id FROM messages WHERE folder_id = ? AND id IN (${store.marks(part.length)})`, [back.id, ...part])) back0.set(r.id, true);
      }
      done += back0.size;
      restored.push(...back0.keys());
      let found = await locate(gc, a, s, x, at, list.filter((e) => !back0.has(e.newId)));
      if (isGraph(a)) {
        const asked = found.map((w) => ({ ...w, remote_id: w.remoteId, message_id: w.e.messageId || (w.row && w.row.message_id) || null }));
        const r = await graph.moveMany(gc, a, asked, back);
        await settle(asked, r, async (w, y) => {
          done++;
          if (w.row) {
            await store.run(gc, 'UPDATE messages SET folder_id = ?, remote_id = ? WHERE id = ?', [back.id, y.id || w.remoteId, w.row.id]).catch(async () => { await mailstore.remove(gc, [w.row.id]); });
            restored.push(w.row.id);
          }
        });
        if (r.error) { error = r.error; return; }
        continue;
      }
      if (!found.length) continue;
      await openFolder(s, x, at);
      // 1.23.0: only what the server still has there — a mail deleted for good meanwhile is not back
      const there = await stillHere(s, found, at.path);
      found = found.filter((w) => there.has(w.uid));
      if (again && found.length) {
        await openFolder(s, x, back);
        const free = [];
        for (const w of found) { const mid = w.e.messageId || (w.row && w.row.message_id); if (mid && !(await findAgain(s, mid, 1)).length) free.push(w); }
        found = free;
        await openFolder(s, x, at);
      }
      if (!found.length) continue;
      const res = await s.move(found.map((w) => w.uid), back.path);
      const map = (res && res.uidMap) || {};
      const rest = await stillHere(s, found.filter((w) => map[w.uid] == null), at.path);
      for (const w of found) {
        if (rest.has(w.uid)) continue;
        done++;
        if (!w.row) continue;
        const nu = map[w.uid] != null ? Number(map[w.uid]) : null;
        if (nu) {
          await store.run(gc, 'UPDATE messages SET folder_id = ?, uid = ? WHERE id = ?', [back.id, nu, w.row.id]).catch(async () => { await mailstore.remove(gc, [w.row.id]); });
          restored.push(w.row.id);
        } else await mailstore.remove(gc, [w.row.id]); // back with the next sync of the folder
      }
    }
  });
  return { restored, done, failed: Math.max(0, entries.length - done), error };
}

/**
 * 1.20.4 (undo of a copy, IMAP): the uids in folder `at` of the copies that are beyond doubt, as locate() gives them. With the server's
 * new uid: the mail there has the same Message-ID. Without one: exactly one mail with it came there since, and the original still lies
 * where it was copied from — else that one may be the original. What is not certain stays.
 */
async function certainCopies(gc, a, s, x, at, entries) {
  const out = [];
  for (const e of entries) {
    const h = e.hint || {};
    const mid = h.messageId || e.messageId;
    await openFolder(s, x, at);
    if (h.uidValidity != null && Number(x.openSt && x.openSt.uidValidity) !== Number(h.uidValidity)) continue;
    let uid = null;
    if (Number.isSafeInteger(e.uid)) {
      if (!mid || (await findAgain(s, mid, e.uid)).includes(e.uid)) uid = e.uid;
    } else if (mid && h.uidNext) {
      const hits = await findAgain(s, mid, h.uidNext);
      const from = await store.one(gc, 'SELECT f.* FROM folders f JOIN messages m ON m.folder_id = f.id WHERE m.id = ? AND f.id = ? AND f.account_id = ?', [e.id, e.fromFolderId, a.id]);
      if (hits.length !== 1 || !from || from.id === at.id) continue;
      const orig = await store.one(gc, 'SELECT uid FROM messages WHERE id = ?', [e.id]);
      await openFolder(s, x, from);
      if (orig && Number.isSafeInteger(orig.uid) && (await findAgain(s, mid, orig.uid)).includes(orig.uid)) uid = hits[0];
    }
    if (uid == null) continue;
    const row = await store.one(gc, 'SELECT * FROM messages WHERE folder_id = ? AND uid = ?', [at.id, uid]);
    out.push({ e, row, uid });
  }
  return out;
}

/** 1.13.0 (undo of a copy): the copies of `entries` ({ id, newId, toFolderId, uid, remoteId, hint }) deleted for good. */
async function dropCopies(gc, a, entries) {
  let done = 0;
  let error = null;
  const gone = [];
  await change(gc, a, async (s, x) => {
    const groups = new Map();
    for (const e of entries) { if (!groups.has(e.toFolderId)) groups.set(e.toFolderId, []); groups.get(e.toFolderId).push(e); }
    for (const [folderId, list] of groups) {
      const at = await store.one(gc, 'SELECT * FROM folders WHERE id = ? AND account_id = ?', [folderId, a.id]);
      if (!at) continue;
      const found = isGraph(a) ? await locate(gc, a, s, x, at, list) : await certainCopies(gc, a, s, x, at, list);
      if (isGraph(a)) {
        const asked = found.map((w) => ({ ...w, remote_id: w.remoteId }));
        const rids = [];
        const r = await graph.destroyMany(gc, a, asked);
        await settle(asked, r, (w) => { done++; if (w.row) gone.push(w.row.id); else rids.push(w.remoteId); });
        error = r.error;
        for (const part of store.chunks(rids)) {
          for (const r of await store.all(gc, `SELECT id FROM messages WHERE folder_id = ? AND remote_id IN (${store.marks(part.length)})`, [at.id, ...part])) gone.push(r.id);
        }
        continue;
      }
      if (!found.length) continue;
      await openFolder(s, x, at);
      let uids = found.map((w) => w.uid);
      await s.flags(uids, { add: ['\\Deleted'] });
      const rest = (await s.expunge(uids)) === false ? await imap.present(s, uids, at.path) : new Set();
      uids = uids.filter((u) => !rest.has(u));
      done += uids.length;
      for (const w of found) if (w.row && !rest.has(w.uid)) gone.push(w.row.id);
      for (const part of store.chunks(uids)) {
        for (const r of await store.all(gc, `SELECT id FROM messages WHERE folder_id = ? AND uid IN (${store.marks(part.length)})`, [at.id, ...part])) gone.push(r.id);
      }
    }
  });
  await mailstore.remove(gc, [...new Set(gone)]);
  return { done, failed: Math.max(0, entries.length - done), error };
}

/**
 * Delete rows `list` for good — only what lies in the account's trash folder at that moment (1.20.4). → { done: [ids], failed, error } as move
 */
async function destroy(gc, a, list, o = {}) {
  const out = { done: [], failed: [], error: null };
  await change(gc, a, async (s, x) => {
    for (const [folderId, rows] of byFolder(list)) {
      const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [folderId]);
      if (!f) continue;
      if (f.role !== 'trash') { out.failed.push(...rows.map((m) => ({ id: m.id, code: 'no_trash' }))); continue; }
      if (isGraph(a)) {
        const now = await still(gc, folderId, rows);
        const r = await graph.destroyMany(gc, a, now, o);
        const gone = [];
        out.failed.push(...await settle(now, r, (m) => gone.push(m.id)));
        await mailstore.remove(gc, gone);
        out.done.push(...gone);
        if (r.error) { out.error = r.error; return; }
        continue;
      }
      await openFolder(s, x, f);
      const now = (await still(gc, folderId, rows)).filter((m) => Number.isSafeInteger(m.uid));
      const uids = now.map((m) => m.uid);
      if (!uids.length) continue;
      await s.flags(uids, { add: ['\\Deleted'] });
      const rest = (await s.expunge(uids)) === false ? await imap.present(s, uids, f.path) : new Set();
      const gone = now.filter((m) => !rest.has(m.uid)).map((m) => m.id);
      out.failed.push(...now.filter((m) => rest.has(m.uid)).map((m) => ({ id: m.id, code: 'refused' })));
      await mailstore.remove(gc, gone);
      out.done.push(...gone);
    }
  });
  return out;
}

/** 1.20.4: the folders of account `a` read from the server again (a trash that was not known). */
async function relist(gc, a) {
  await change(gc, a, async (s) => { if (isGraph(a)) await graph.syncFolders(gc, a, limits.graphMs); else await imap.syncFolders(gc, a, s, Date.now()); });
}

/** The sent mail (raw media) into the account's Sent folder (IMAP; Gmail and Microsoft keep it themselves). */
async function appendSent(gc, a, rawMediaId) {
  const find = () => store.one(gc, "SELECT * FROM folders WHERE account_id = ? AND role = 'sent'", [a.id]);
  let sent = await find();
  // 1.20.5: the folders read again, then said (compose.js) — before, the copy was missing without a word
  if (!sent) { await relist(gc, a); sent = await find(); }
  if (!sent) throw fail('no_folder', { role: 'sent' });
  await withAccount(gc, a, async (s, x) => {
    await s.append(sent.path, rawMediaId, { flags: ['\\Seen'] });
    x.openPath = null;
  });
}

/**
 * Search the account's server beyond the retention → created / found rows. q.text: one piece of text; q.words (the live search,
 * live.js): all of these words, each a list of its spellings; q.stale(): nobody waits any more — no further folder is opened.
 * q.found: a list the rows go into one by one (the caller may stop waiting and keep what is there).
 */
async function remoteSearch(gc, a, q) {
  const found = q.found || [];
  await withAccount(gc, a, async (s, x) => {
    if (q.stale && q.stale()) return;
    const folders = await foldersOf(gc, a);
    if (isGraph(a)) {
      for (const g of await graph.search(gc, a, q.words ? q.words.map((w) => w[0]).join(' ') : q.text)) {
        const f = folders.find((ff) => ff.remote_id === g.parentFolderId);
        if (!f) continue;
        const r = await mailstore.upsert(gc, a, f, graph.headerOf(g), { arrival: false });
        found.push(r.id);
      }
      return;
    }
    const search = q.text ? { or: [{ subject: q.text }, { from: q.text }, { body: q.text }] } : { uid: '1:*' };
    if (q.after) search.since = new Date(q.after).toISOString();
    if (q.before) search.before = new Date(q.before).toISOString();
    for (const f of folders.filter((ff) => ff.role === 'inbox' || ff.role === 'archive' || ff.role === 'sent')) {
      if (q.stale && q.stale()) return;
      const uids = q.words ? await imap.searchWords(s, f, q.words, q) : await imap.search(s, f, search);
      x.openPath = null;
      const known = new Set((await store.all(gc, `SELECT uid FROM messages WHERE folder_id = ? AND uid IN (${store.marks(Math.min(uids.length, 90) || 1)})`, [f.id, ...(uids.slice(0, 90).length ? uids.slice(0, 90) : [0])])).map((r) => r.uid));
      const want = uids.filter((u) => !known.has(u)).slice(0, 25);
      if (q.stale && q.stale()) return;
      if (want.length) {
        await s.open(f.path, { readOnly: true });
        for (const e of await imap.fetchUids(s, want)) {
          const r = await mailstore.upsert(gc, a, f, imap.headerOf(e), { arrival: false });
          found.push(r.id);
        }
      }
      for (const u of uids) if (known.has(u)) { const r = await store.one(gc, 'SELECT id FROM messages WHERE folder_id = ? AND uid = ?', [f.id, u]); if (r) found.push(r.id); }
    }
  }, { prio: true });
  return found;
}

// ─── the background run ─────────────────────────

/** Bodies of mail without one (newest first, within the quota) — BACKFILL per account and run, a step each. */
async function backfill(gc, a, quota, until) {
  if (await mailstore.usage(gc, a.user_id) > quota * 0.85) return 0;
  const rows = await store.all(gc, `SELECT m.* FROM messages m JOIN folders f ON f.id = m.folder_id WHERE m.account_id = ? AND m.body_state = 'none'
    AND f.role IN ('inbox', 'sent', 'archive') ORDER BY m.date DESC LIMIT ?`, [a.id, BACKFILL]);
  if (!rows.length) return 0;
  let n = 0;
  for (const [i, m] of rows.entries()) {
    // 1.13.1: out of time → the rest in the next run (they are still without a body)
    const last = i === rows.length - 1 || (i > 0 && over(until));
    await withAccount(gc, a, async (s, x) => {
      try { await bodyInLine(gc, a, s, x, m); } catch (e) {
        // the account does not answer (or asks for a pause): the mail keeps waiting for its body — only a mail that
        // itself cannot be loaded is marked
        if (hardError(e)) throw e;
        await store.run(gc, "UPDATE messages SET body_state = 'failed' WHERE id = ?", [m.id]);
      }
    }, { stay: !last });
    n++;
    if (last) break;
  }
  return n;
}

/** Mail older than the retention that nobody looked at for a week goes (with its body and attachments). */
async function retention(gc, cfg, now) {
  const since = config.retentionStart(cfg, now);
  if (!since) return 0;
  const rows = await store.all(gc, 'SELECT id, folder_id FROM messages WHERE date < ? AND (seen_at IS NULL OR seen_at < ?) AND flagged = 0 LIMIT 2000', [since, now - 7 * 86400000]);
  if (rows.length) {
    await mailstore.remove(gc, rows.map((r) => r.id));
    // 1.17.2: their folders have older mail on the server again (a sync keeps `complete` now — imap.js / graph.js)
    const ids = [...new Set(rows.map((r) => r.folder_id))];
    for (const part of store.chunks(ids)) await store.run(gc, `UPDATE folders SET complete = 0 WHERE complete = 1 AND id IN (${store.marks(part.length)})`, part);
  }
  return rows.length;
}

/** One account's turn in a background run: the posteingang when due, then the round through the folders or a few bodies. */
async function turn(gc, cfg, a, now, until) {
  const x = stateOf(a.id);
  // 1.19.2: an auth_failed account's try (tick): the posteingang only — it is ok again when its sync goes through
  const retrying = a.state === 'auth_failed';
  const due = retrying || (isGraph(a) ? now - x.lastInbox >= INBOX_GRAPH_MS : (!x.s || x.dirty || now - x.lastInbox >= INBOX_IMAP_MS));
  try {
    if (retrying) {
      await syncInbox(gc, a, { until });
      if (a.state === 'auth_failed') { x.authTry++; authNext(x, clock.now()); }
      return;
    }
    if (due || a.first_done !== 1) await syncInbox(gc, a, { until });
    if (a.first_done === 1 && (x.round || now - x.lastAll >= FOLDERS_MS)) { if (!over(until)) await syncAll(gc, a, until); }
    else if (a.first_done === 1 && !over(until)) await backfill(gc, a, config.quotaBytes(cfg), until);
    x.retryAt = 0;
  } catch (e) {
    // Graph / the server asks for a pause: as long as it says; else a growing pause (30 s … 30 minutes)
    if (e && e.code === 'busy' && e.extra && e.extra.retryAfter) x.retryAt = Date.now() + Math.min(Number(e.extra.retryAfter) || 30, 1800) * 1000;
    else if (!x.retryAt || x.retryAt <= now) x.retryAt = Date.now() + backoff(x);
    if (e && e.code !== 'auth_failed' && e.code !== 'unreachable' && e.code !== 'busy') gc.log.warn('sync failed', logName(a), reasonOf(e));
    if (retrying && a.state === 'auth_failed') { x.authTry++; authNext(x, clock.now()); }
  }
}

/**
 * The background run (every 15 s, GateControl's tick; ≤ budgetMs): per account the posteingang when due (IMAP: lost
 * session, a new-mail event, every 5 minutes; Microsoft: every minute), the other folders every 15 minutes, a few bodies.
 * 1.13.1: the accounts have their turns side by side (limits.turns at once), who waited longest first; a turn works for
 * limits.turnMs at most and goes on in the next run. The run ends with its budget — a turn that still hangs on its
 * server goes on alone (its account has no new turn until it ended) and is named in the log once.
 */
async function tick(gc, now, budgetMs = limits.runMs, skipUsers = new Set()) {
  gcRef = gc;
  const until = deadline(budgetMs);
  const cfg = await config.get(gc);
  // 1.19.2: auth_failed accounts too — tried again after AUTH_RETRY_MS (authRetryDue)
  const accounts = await store.all(gc, 'SELECT * FROM accounts ORDER BY COALESCE(synced_at, 0)');
  const list = [];
  for (const a of accounts) {
    // a person an administrator switched off (seats.js): their accounts rest
    if (skipUsers.has(a.user_id)) continue;
    const x = stateOf(a.id);
    if (a.state === 'auth_failed' && !authRetryDue(a, x, clock.now())) continue;
    if (x.turn) {
      if (!x.slow && Date.now() - x.turnSince > 120000) { x.slow = true; gc.log.warn('account sync takes long', logName(a), `${Math.round((Date.now() - x.turnSince) / 1000)} s`); }
      continue;
    }
    if (x.retryAt > now) continue;
    list.push(a);
  }
  // who had no turn for the longest time first (the accounts of a first run: as their last sync says)
  list.sort((p, q) => stateOf(p.id).turnAt - stateOf(q.id).turnAt);
  let next = 0;
  const worker = async () => {
    while (next < list.length && !until.over()) {
      const a = list[next++];
      const x = stateOf(a.id);
      x.turnAt = Date.now();
      x.turnSince = x.turnAt;
      x.slow = false;
      const p = turn(gc, cfg, a, now, deadline(Math.min(limits.turnMs, until.left()))).catch(() => {}).finally(() => { if (x.turn === p) x.turn = null; });
      x.turn = p;
      await p;
    }
  };
  const all = Promise.all(Array.from({ length: Math.max(1, Math.min(limits.turns, list.length)) }, worker));
  let t;
  const late = new Promise((resolve) => { t = setTimeout(resolve, Math.max(0, until.left()) + limits.graceMs, 'late'); });
  const out = await Promise.race([all, late]);
  clearTimeout(t);
  return { accounts: accounts.length, turns: next, waiting: list.length - next, late: out === 'late' };
}

/** Start: the sessions come with the first background run. */
function start(gc) { gcRef = gc; stopped = false; st.clear(); bodies.clear(); files.clear(); waited.clear(); sideOpen = 0; imap.forgetSynced(); graph.forgetSynced(); }

/** 1.13.1: when folder `f` was last synced — the row's time, or a later one this process knows (not written every time). */
function folderSynced(f) {
  return Math.max(Number(f.synced_at) || 0, imap.syncedAt(f.id), graph.syncedAt(f.id));
}

async function stop() {
  stopped = true;
  for (const x of st.values()) {
    if (x.timer) { clearTimeout(x.timer); x.timer = null; }
    if (x.s) { try { await x.s.close(); } catch { /* gone */ } x.s = null; }
  }
}

/** An account was removed or its credentials changed: drop its session and tokens. */
async function forget(accountId) {
  const x = st.get(accountId);
  if (x) {
    if (x.timer) clearTimeout(x.timer);
    if (x.s) { try { await x.s.close(); } catch { /* gone */ } }
    st.delete(accountId);
  }
  ms.forget(accountId);
}

/** Test an IMAP login (POST accounts) → the session (kept for the account) or throws gc.mail's error. */
async function probe(gc, opts) {
  return gc.mail.imap.connect(opts);
}

/** Adopt a probed session for a new account. */
function adopt(gc, a, s0) {
  const x = stateOf(a.id);
  const s = timed(s0, x);
  x.s = s;
  const drop = () => { if (x.s === s) { x.s = null; x.openPath = null; } };
  s.on('close', drop);
  s.on('error', drop);
  s.on('exists', () => { x.dirty = true; soon(a.id); });
}

module.exports = {
  clock, run, withAccount, direct, syncInbox, syncAll, syncOne, loadOlder, parsedNow, storeParsed, loadBody, attachment, filesLater, setFlags, move, destroy, relist, hold, hardError, appendSent, remoteSearch,
  retention, tick, start, stop, forget, probe, adopt, setState, isGraph, mailError, smtpError, stateOf, backfill, MONTH, copy, moveBack, dropCopies,
  limits, deadline, folderSynced, responseCodeOf, AUTH_CONFIRM_MS, AUTH_RECHECK_MS, AUTH_RETRY_MS,
};
