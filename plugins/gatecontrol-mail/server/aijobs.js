'use strict';

// The questions to the AI of the search (aisearch.js, aianswer.js): one at a time per person, and an answer that takes longer
// than a request may wait (GateControl ends one after 30 s; a model at home needs minutes) is fetched later:
//   POST … → the answer, or { pending: <id> }; GET search/ai/<id> → the same again. A job is its person's alone, kept in memory
//   for KEEP_MS after it is through — neither the question nor the answer is stored or logged.

const crypto = require('node:crypto');
const { fail } = require('./util');

const limits = { waitMs: 20000, keepMs: 10 * 60000 };
const jobs = new Map(); // id → { userId, kind, key, done, at, p }

function sweep() { const now = Date.now(); for (const [id, j] of jobs) if (j.done && now - j.at > limits.keepMs) jobs.delete(id); }

/** The answer of job `id` within the wait, or { pending }. */
async function wait(id) {
  const j = jobs.get(id);
  let timer;
  const r = await Promise.race([j.p, new Promise((res) => { timer = setTimeout(res, limits.waitMs, null); })]).finally(() => clearTimeout(timer));
  if (!r) return { pending: id };
  // handed out: it is the app's now
  jobs.delete(id);
  if (r.error) throw r.error;
  return r.value;
}

/** fn() as the person's one job; the same question (`key`) asked again meanwhile joins it, another one is `busy`. */
function start(userId, kind, key, fn) {
  sweep();
  for (const [id, j] of jobs) {
    if (j.userId !== userId || j.done) continue;
    if (j.kind === kind && j.key === key) return wait(id);
    throw fail('busy');
  }
  const id = crypto.randomBytes(12).toString('hex');
  const j = { userId, kind, key, done: false, at: Date.now(), p: null };
  jobs.set(id, j);
  j.p = Promise.resolve().then(fn).then((value) => ({ value }), (error) => ({ error })).then((r) => { j.done = true; j.at = Date.now(); return r; });
  return wait(id);
}

/** GET search/ai/<id> — only the person's own. */
async function get(userId, id) {
  sweep();
  const j = jobs.get(String(id));
  if (!j || j.userId !== userId) throw fail('not_found');
  return wait(String(id));
}

function reset() { jobs.clear(); }

module.exports = { start, get, reset, limits };
