'use strict';

// Results that come later (1.33.0, GateControl ≥ 1.389.0, docs/plugins.md there): a quick action of a rule answers
// `pending` — the car was told to lock. The rule's log says „unterwegs“, and how it ended once the other plugin
// reported it (hook actionResult). Only the log changes: the plugin that runs the action tells the person itself
// (the contract of `pending`), a second notification about the same failure would be one too many.
//
// The runId is kept in rule_results only — never in results_json, which goes to browsers and apps.

const store = require('./store');

const WAIT_MS = 2 * 3600000 + 5 * 60000; // GateControl takes results for two hours
const EARLY_MS = 5 * 60000;
const EARLY_MAX = 200;
const MESSAGE_MAX = 120;

const early = new Map(); // runId → { result, message, at, seen }: reported before the log of the run was written
let writing = Promise.resolve(); // the hook and the log do not pass each other

const serial = (fn) => { const p = writing.then(fn, fn); writing = p.catch(() => {}); return p; };

/** What gc.actions.run says about it → the fields of a step's result. */
const fieldsOf = (x) => (x && x.ok === true && x.pending === true ? { pending: true, runId: typeof x.runId === 'string' ? x.runId : null } : {});

/** The results as they may be stored and shown. */
const shown = (results) => results.map(({ runId, ...x }) => x);

/**
 * Write a log row: insert(json, ok) does the INSERT and answers its result. Steps under way are remembered in the
 * same transaction. stepOf(result, index) → the step for rule_failures.
 */
async function write(gc, now, ruleId, results, insert, stepOf) {
  await serial(async () => {
    await store.tx(gc, async () => {
      const r = await insert(JSON.stringify(shown(results)), results.every((x) => x.ok) ? 1 : 0);
      for (const [i, x] of results.entries()) {
        if (x.pending) await store.run(gc, 'INSERT INTO rule_results (run_id, log_id, idx, rule_id, step, created_at) VALUES (?, ?, ?, ?, ?, ?)', [x.runId, Number(r.lastInsertRowid), i, ruleId, stepOf(x, i), now]);
      }
    });
    for (const x of results) {
      const e = x.runId && early.get(x.runId);
      if (e) { early.delete(x.runId); await settle(gc, x.runId, e); }
    }
  });
}

/** Put the end of a step into its log row. */
async function settleRow(gc, row, { result, message, at }) {
  await store.tx(gc, async () => {
    const log = await store.one(gc, 'SELECT results_json FROM presence_log WHERE id = ?', [row.log_id]);
    await store.run(gc, 'DELETE FROM rule_results WHERE id = ?', [row.id]);
    let list = null;
    try { list = JSON.parse(log.results_json); } catch { /* the log row is gone */ }
    const x = Array.isArray(list) ? list[row.idx] : null;
    if (!x || !x.pending) return;
    delete x.pending;
    Object.assign(x, { ok: result === 'ok', message, error: result === 'ok' ? null : (result === 'failed' ? 'failed' : 'unconfirmed'), endedAt: new Date(at).toISOString() });
    await store.run(gc, 'UPDATE presence_log SET results_json = ?, ok = ? WHERE id = ?', [JSON.stringify(list), list.every((y) => y.ok) ? 1 : 0, row.log_id]);
    // it worked: the same failure is told again next time (server/rulefail.js)
    if (result === 'ok') await store.run(gc, 'DELETE FROM rule_failures WHERE rule_id = ? AND step = ?', [row.rule_id, row.step]);
  });
}

/** → was the run known? */
async function settle(gc, runId, e) {
  const row = await store.one(gc, 'SELECT * FROM rule_results WHERE run_id = ?', [runId]);
  if (row) await settleRow(gc, row, e);
  return !!row;
}

/** Hook actionResult. It may come twice, before the log is written, or for a rule that is gone: never an error for that. */
function onResult(gc, arg, now) {
  const a = arg || {};
  if (typeof a.runId !== 'string' || !['ok', 'failed', 'unknown'].includes(a.result)) return Promise.resolve();
  const at = Date.parse(a.at);
  const e = { result: a.result, message: typeof a.message === 'string' ? a.message.replace(/[\0-\x1f\x7f]/g, ' ').trim().slice(0, MESSAGE_MAX) || null : null, at: Number.isFinite(at) ? at : now, seen: now };
  return serial(async () => {
    if (await settle(gc, a.runId, e)) return;
    if (early.size >= EARLY_MAX) early.delete(early.keys().next().value);
    early.set(a.runId, e);
  });
}

/** Every minute: no result came → „nicht bestätigt“. */
async function tick(gc, now) {
  for (const [k, e] of early) if (now - e.seen > EARLY_MS) early.delete(k);
  const rows = await store.all(gc, 'SELECT * FROM rule_results WHERE created_at <= ? ORDER BY id LIMIT 100', [now - WAIT_MS]);
  for (const row of rows) await serial(() => settleRow(gc, row, { result: 'unknown', message: null, at: now }));
}

function reset() { early.clear(); }

module.exports = { WAIT_MS, fieldsOf, write, onResult, tick, reset };
