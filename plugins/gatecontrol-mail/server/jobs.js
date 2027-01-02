'use strict';

// 1.23.0: changes to many mails (messages.js, undo.js) as a job: part by part (as many mails per IMAP command as the
// server does in some ten seconds, a batch of STEP_GRAPH for Microsoft), each part first in the account's line, the accounts side by side; the background work of these accounts waits
// (engine.hold). GateControl ends a request after 30 s — the answer comes after ANSWER_MS at the latest with what is done by then, the
// job goes on. An app that asks for a job (`job: true`) gets its state after QUICK_MS and asks GET messages/jobs/<id> for the rest.
//
// What counts as done is what the mail server took, nothing else: every mail of the job ends in `ids` (done), `failed` (with a code) or
// `skipped` (not where it was any more); while the job runs, in none of them. Jobs live in this process: after a restart the rest was simply not done.

const crypto = require('node:crypto');
const engine = require('./engine');
const push = require('./push');
const { t } = require('./text');
const { fail, isKnown } = require('./util');

const limits = {
  answerMs: 20000, quickMs: 1000, keepMs: 10 * 60000, liveMs: 5000, pauseMs: 1000,
  // 1.24.1: mails per IMAP command — the first ones, then as many as the server does in about partMs (some need a second per mail)
  first: 25, least: 5, most: 200, partMs: 10000,
};
const STEP_GRAPH = 20;
const KEEP_MAX = 200;
const RUNNING_MAX = 10;      // jobs of one person at a time
const ACCOUNTS_AT_ONCE = 4;

const jobs = new Map();      // id → job
const pace = new Map();      // IMAP account → ms per mail, as its server was last
let stopping = false;

/** Codes that concern the account or the connection: the rest of the account's mails would only fail too. */
const ofAccount = (code) => ['auth_failed', 'unreachable', 'busy', 'tls', 'imap_disabled', 'no_folder', 'stopped'].includes(code);
const codeOf = (e) => (isKnown(e) ? e.code : 'internal');

/** Mails for the next command of IMAP account `id`: what it does in partMs at its last pace, at most `max`. */
function sizeFor(id, max) {
  const ms = pace.get(id);
  return Math.max(limits.least, Math.min(limits.most, max, ms ? Math.floor(limits.partMs / ms) : limits.most));
}

/** One more job for person `userId`? Else too_many_jobs. */
function room(userId) {
  if ([...jobs.values()].filter((j) => j.userId === userId && !j.endedAt).length >= RUNNING_MAX) {
    throw fail('too_many_jobs', { retryAfter: 10, hint: { de: t('de', 'error.too_many_jobs'), en: t('en', 'error.too_many_jobs') } });
  }
}

/**
 * Start a job of person `userId`: `work(job)` does it with job.each / job.mark and may return the fields its answer has besides
 * (answerOf). `total`: its mails. → job
 */
function start(gc, userId, kind, total, work) {
  const now = Date.now();
  for (const [id, j] of jobs) if (j.endedAt && (now - j.endedAt > limits.keepMs || jobs.size > KEEP_MAX)) jobs.delete(id);
  room(userId);
  const job = {
    id: crypto.randomBytes(12).toString('base64url'), userId, kind, total, state: 'running', startedAt: now, endedAt: null, stop: false,
    done: new Set(), skipped: new Set(), failed: new Map(), code: null, error: null, token: null, touched: new Map(), liveAt: now,
    halt: () => job.stop || stopping,
  };
  /** Folder `folderId` of account `accountId` changed (the live event, now and then while the job runs and at its end). */
  job.touch = (accountId, folderId) => {
    if (!job.touched.has(accountId)) job.touched.set(accountId, new Set());
    job.touched.get(accountId).add(folderId);
  };
  const live = async () => { job.liveAt = Date.now(); for (const [acc, fs] of job.touched) for (const f of fs) await push.changed(gc, userId, acc, f); };
  /**
   * step(a, part, memo) over `list` ([{ a, list }]: items with an `id`) → { done: [ids], failed: [{ id, code }], error }; throws: the
   * whole part failed. A lost connection is tried once more per part (`once`: never — a copy).
   */
  job.each = async (list, step, { once = false } = {}) => {
    const queue = [...list];
    const one = async ({ a, list: items }) => {
      let size = engine.isGraph(a) ? STEP_GRAPH : sizeFor(a.id, limits.first);
      const release = engine.hold(a.id);
      try {
        for (let i = 0, next = 0; i < items.length; i = next) {
          const part = items.slice(i, i + size);
          next = i + part.length;
          const since = Date.now();
          let out = null;
          const memo = {};
          for (let n = 0; !out; n++) {
            if (job.halt()) { out = { done: [], failed: [], error: fail('stopped') }; break; }
            try { out = await step(a, part, memo); } catch (e) {
              if (n === 0 && !once && e && e.code === 'unreachable') { await new Promise((r) => setTimeout(r, limits.pauseMs)); continue; }
              out = { done: [], failed: part.map((m) => ({ id: m.id, code: codeOf(e) })), error: ofAccount(codeOf(e)) ? e : null, thrown: e };
            }
          }
          for (const id of out.done) job.done.add(id);
          if (!engine.isGraph(a) && out.done.length) { pace.set(a.id, (Date.now() - since) / out.done.length); size = sizeFor(a.id, size * 4); }
          const error = out.error && !out.thrown && out.error.code !== 'stopped' ? await engine.mailError(gc, a, out.error) : out.error || out.thrown;
          for (const f of out.failed) if (!job.done.has(f.id)) job.failed.set(f.id, f.code);
          if (error && !job.error) { job.error = error; job.code = codeOf(error); }
          if (out.error) {
            for (const m of items.slice(i)) if (!job.done.has(m.id) && !job.failed.has(m.id)) job.failed.set(m.id, codeOf(error));
            break;
          }
          // neither done nor failed: not where it was any more (another change was faster) — not counted as done
          for (const m of part) if (!job.done.has(m.id) && !job.failed.has(m.id)) job.skipped.add(m.id);
          if (Date.now() - job.liveAt > limits.liveMs) await live();
        }
      } finally { release(); }
    };
    const run = async () => { for (let x = queue.shift(); x; x = queue.shift()) await one(x); };
    await Promise.all(Array.from({ length: Math.min(ACCOUNTS_AT_ONCE, list.length) }, run));
  };
  jobs.set(job.id, job);
  job.promise = (async () => {
    try { await work(job); } catch (e) {
      if (!job.error) { job.error = e; job.code = codeOf(e); }
      if (!isKnown(e)) gc.log.warn('mail job failed', kind, (e && (e.code || e.message)) || 'error');
    }
    job.state = job.stop ? 'stopped' : 'done';
    job.endedAt = Date.now();
    // for the log, without the mails: what stayed as it was, and why
    if (job.failed.size) gc.log.warn('mail change incomplete', `${kind}: ${job.done.size} done, ${job.failed.size} not`, job.code || [...job.failed.values()][0], `${Math.round((job.endedAt - job.startedAt) / 1000)} s`);
    await live().catch(() => {});
  })();
  return job;
}

/** The job's state for the apps. */
function view(job) {
  return { id: job.id, kind: job.kind, state: job.state, total: job.total, done: job.done.size, failed: job.failed.size, skipped: job.skipped.size, code: job.code };
}

/**
 * The answer to a request: the job waited for (ANSWER_MS, or QUICK_MS with `quick`), then answerOf(job) with `job` while it runs or
 * when the app asked for one, and `partial` { code, ids } for what failed. Nothing done and all failed: the error, as without a job.
 */
async function answer(job, answerOf, quick) {
  let timer;
  await Promise.race([job.promise, new Promise((r) => { timer = setTimeout(r, quick ? limits.quickMs : limits.answerMs); })]);
  clearTimeout(timer);
  if (job.endedAt && job.error && !job.done.size) throw job.error;
  return full(job, answerOf, quick);
}

async function full(job, answerOf, always) {
  const out = await answerOf(job);
  // an undo counts only (which of its mails failed is not known one by one)
  if (job.failed.size && job.kind !== 'undo') out.partial = { code: job.code || [...job.failed.values()][0], ids: [...job.failed.keys()] };
  if (job.skipped.size) out.skipped = [...job.skipped];
  if (always || !job.endedAt) out.job = view(job);
  return out;
}

const own = (userId, id) => { const j = jobs.get(String(id)); if (!j || j.userId !== userId) throw fail('not_found'); return j; };

/** GET messages/jobs → { jobs } (the running ones of the person) */
const list = (userId) => ({ jobs: [...jobs.values()].filter((j) => j.userId === userId && !j.endedAt).map(view) });

/** POST messages/jobs/<id>/stop: after the part it is at. */
function halt(userId, id) { const j = own(userId, id); j.stop = true; return { ok: true, job: view(j) }; }

/** The running job that wrote undo token `token`. */
const ofToken = (userId, token) => [...jobs.values()].find((j) => j.userId === userId && j.token === token && !j.endedAt) || null;

function reset() { jobs.clear(); pace.clear(); stopping = false; }
/** The plugin stops: every job ends after the part it is at. */
function stop() { stopping = true; }

module.exports = { start, room, answer, full, view, own, list, halt, ofToken, limits, reset, stop, STEP_GRAPH };
