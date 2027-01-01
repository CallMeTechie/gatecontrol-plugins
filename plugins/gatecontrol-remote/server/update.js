'use strict';

// 1.17: updates of the Linux agent from the page „Geräte“ — the version, „Update verfügbar“, the button, how far it is, and
// „Automatisch aktualisieren“.
//
// GateControl never says what to install: an order is a random id that means „look for an update now“ (host/state → update.ask). The
// computer fetches the release of the project itself, checks its signature and decides. The agent reports in every heartbeat
//   update: { can, off, latest, looked, ask, look, run: { run, at, state: run|done|none|fail, step: look|load|install|start|back, from, to, code, back, path, freeMb, needMb } }
// kept as config.agent_update; what is wanted stands in config.agent_update_want { auto, ask: { id, at, by }, look: { id, at } }.
//
// The newest version is the higher one of what the computer saw and what GateControl's own /agent.sh installs (gc.remote version 17:
// enrollment.agent() → { version, wget, curl }); an agent that is too old for the button gets that one line instead.

const crypto = require('node:crypto');
const store = require('./store');
const devices = require('./devices');
const log = require('./log');
const { fail, clip } = require('./util');

const VERSION_RE = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CODE_RE = /^[a-z_]{1,32}$/;
const STATES = ['run', 'done', 'none', 'fail'];
const STEPS = ['look', 'load', 'install', 'start', 'back'];
// an order nobody fetched in this time is void: a computer that was off does not do it days later
const ORDER_MS = 10 * 60 * 1000;

const iso = (v) => { const t = typeof v === 'string' && v.length <= 40 ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const ver = (v) => (typeof v === 'string' && VERSION_RE.test(v) ? v : null);
const mb = (v) => (Number.isInteger(v) && v >= 0 && v < 1e7 ? v : null);

/** Is a newer than b (X.Y.Z)? */
function newer(a, b) {
  if (!ver(a) || !ver(b)) return false;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The part „update“ of a report, checked → what is kept, or null (an older agent). */
function reportOf(b) {
  const u = b && b.update && typeof b.update === 'object' && !Array.isArray(b.update) ? b.update : null;
  if (!u) return null;
  const r = u.run && typeof u.run === 'object' ? u.run : null;
  return {
    can: u.can === true, off: u.off === true, latest: ver(u.latest), looked: iso(u.looked), ask: ID_RE.test(u.ask || '') ? u.ask : null, look: ID_RE.test(u.look || '') ? u.look : null,
    run: r && STATES.includes(r.state) ? {
      run: clip(typeof r.run === 'string' ? r.run : '', 64) || null, at: iso(r.at), state: r.state, step: STEPS.includes(r.step) ? r.step : 'look', from: ver(r.from), to: ver(r.to),
      code: typeof r.code === 'string' && CODE_RE.test(r.code) ? r.code : (r.state === 'fail' ? 'internal' : null), back: r.back === true,
      path: typeof r.path === 'string' && /^\/[\w./-]{0,100}$/.test(r.path) ? r.path : null, freeMb: mb(r.freeMb), needMb: mb(r.needMb),
    } : null,
  };
}

const open = (o, now) => !!(o && o.id && now - o.at < ORDER_MS);

/** What the agent gets in its answer, or null for an agent without updates. */
async function answer(gc, d, now = Date.now()) {
  const rep = d.config.agent_update;
  if (!rep) return null;
  const w = d.config.agent_update_want || {};
  const busy = await store.one(gc, "SELECT 1 AS x FROM sessions WHERE status = 'active' AND device_id = ?", [d.id]);
  return { auto: w.auto === true, busy: !!busy, ...(open(w.ask, now) && rep.ask !== w.ask.id ? { ask: w.ask.id } : {}), ...(open(w.look, now) && rep.look !== w.look.id ? { look: w.look.id } : {}) };
}

/** Keep a report; the pages hear of it when it says something new. → changed */
async function noted(gc, d, rep, now = Date.now()) {
  const was = d.config.agent_update || null;
  if (!rep && !was) return false;
  if (JSON.stringify(rep) === JSON.stringify(was)) return false;
  const config = devices.configChange(d.config, { ...d.config, agent_update: rep || undefined });
  await store.run(gc, `UPDATE devices SET config = ${config.sql} WHERE id = ?`, [...config.params, d.id]);
  const r = rep && rep.run;
  if (r && (r.state === 'done' || r.state === 'fail') && !(was && was.run && was.run.run === r.run && was.run.state === r.state)) {
    const w = d.config.agent_update_want || {};
    const mine = w.ask && rep.ask === w.ask.id && r.at && Date.parse(r.at) >= w.ask.at - 120000;
    await log.write(gc, r.state === 'done' ? 'remote_agent_updated' : 'remote_agent_update_failed', { device: d, userId: mine ? w.ask.by : null, details: { from: r.from, to: r.to, ...(r.state === 'fail' ? { code: r.code, back: r.back } : {}) } }, now);
  }
  return true;
}

/** GateControl's own set-up line → { version, wget, curl } | null (an older GateControl, no https address). */
async function core(gc) {
  const f = gc.remote && gc.remote.version >= 17 && gc.remote.enrollment && gc.remote.enrollment.agent;
  if (typeof f !== 'function') return null;
  try { const r = await f(); return r && ver(r.version) && typeof r.wget === 'string' ? { version: r.version, wget: r.wget, curl: typeof r.curl === 'string' ? r.curl : null } : null; } catch (e) { gc.log.debug('set-up line failed', (e && e.code) || 'error'); return null; }
}

/** For the admin page, or null: no Linux device of the agent. */
function view(d, line, now = Date.now()) {
  if (!devices.isLinux(d) || !d.host.registered) return null;
  const rep = d.config.agent_update || null;
  const w = d.config.agent_update_want || {};
  const version = d.host.appVersion || null;
  const latest = [rep && rep.latest, line && line.version].filter(Boolean).reduce((a, b) => (!a || newer(b, a) ? b : a), null);
  const can = !!(rep && rep.can);
  const waiting = can && open(w.ask, now) && rep.ask !== w.ask.id;
  const run = rep && rep.run && rep.run.state !== 'none' ? rep.run : null;
  const after = !!(w.ask && rep && rep.ask === w.ask.id); // the last order arrived
  return {
    version, latest, available: newer(latest, version), can, off: !!(rep && rep.off), auto: w.auto === true, looked: rep ? rep.looked : null, looking: can && open(w.look, now) && rep.look !== w.look.id,
    // the order is on its way / the computer never fetched it
    state: waiting ? 'asked' : (run ? run.state : null), run: waiting ? null : run, missed: !!(w.ask && !after && !waiting && now - w.ask.at < 3600000),
    line: !can && !(rep && rep.off) && line ? { wget: line.wget, curl: line.curl } : null,
  };
}

/** PUT admin/devices/<id>/agent-update { auto } · POST { what: 'install' | 'look' } (administrators only, like the whole admin page) */
async function set(gc, user, id, b, now = Date.now()) {
  const d = await need(gc, id);
  if (!b || typeof b.auto !== 'boolean') throw fail('invalid', { field: 'auto' });
  await want(gc, d, { auto: b.auto }, now);
  await log.write(gc, 'remote_agent_update_auto', { device: d, userId: user.id, details: { on: b.auto } }, now);
  await told(gc, d);
}

async function ask(gc, user, id, b, now = Date.now()) {
  const d = await need(gc, id);
  const what = b && b.what;
  if (what !== 'install' && what !== 'look') throw fail('invalid', { field: 'what' });
  if (!d.host.online) throw fail('agent_offline');
  const order = { id: crypto.randomBytes(12).toString('base64url'), at: now };
  const w = d.config.agent_update_want || {};
  if (what === 'look') await want(gc, d, { look: order }, now);
  else {
    const run = d.config.agent_update.run;
    if (run && run.state === 'run') return; // it is at it
    if (open(w.ask, now) && d.config.agent_update.ask !== w.ask.id) return; // on its way
    await want(gc, d, { ask: { ...order, by: user.id } }, now);
    await log.write(gc, 'remote_agent_update_asked', { device: d, userId: user.id, details: { from: d.host.appVersion || null } }, now);
  }
  await told(gc, d);
}

async function need(gc, id) {
  const d = await devices.need(gc, id);
  if (!devices.isLinux(d)) throw fail('invalid', { field: 'kind' });
  if (!d.host.registered || !d.config.agent_update || !d.config.agent_update.can) throw fail(d.config.agent_update && d.config.agent_update.off ? 'agent_update_off' : 'agent_update');
  return d;
}
async function want(gc, d, x, now) {
  const config = devices.configChange(d.config, { ...d.config, agent_update_want: { ...(d.config.agent_update_want || {}), ...x } });
  await store.run(gc, `UPDATE devices SET config = ${config.sql}, updated_at = ? WHERE id = ?`, [...config.params, now, d.id]);
}
async function told(gc, d) {
  await require('./support').signal(gc, d, { type: 'remote.update' });
  await require('./hosts').changed(gc, [d.id]);
}

module.exports = { newer, reportOf, answer, noted, core, view, set, ask, ORDER_MS };
