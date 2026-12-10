'use strict';

// GateControl 1.339.0 "Hausalarm" for the mock host (tools/testing/mock-host.js): gc.homeAlarm (src/services/homeAlarm.js,
// hostApi.js homeAlarmCall, the child bootstrap's case 'homeAlarm'; docs/plugins.md "Home alarm", docs/feature-wlan-guard.md
// §8). Opt-in: opts.homeAlarm or opts.gatecontrol ≥ '1.339.0'; only a plugin with permissions.homeAlarm: true has
// gc.homeAlarm (an older GateControl ignores the key — no gc.homeAlarm; without the permission ERR_HOME_ALARM_DENIED).
//
//   createHost(dir, { homeAlarm: { gateways: [{ id, name, watcher, sensor }], events: [<event>] } })
//
// Like the host:
//   on(handler) → off()         the hook homeAlarm: host.homeAlarm.raise(ev) stores a transition (seq, id) and delivers it
//                               to every handler (awaited here, so a test sees what the handler did)
//   events({ after, limit })    { events, cursor, more } — seq > after, oldest first, at most 24 hours back (by `at`);
//                               limit 1…500 (100); cursor = the last seq returned, else the newest seq there is
//                               (ERR_INVALID: after not an integer ≥ 0, limit outside 1…500)
//   state()                     the open incidents (a raised without a later cleared of the same gateway and incident)
//   gateways()                  opts.homeAlarm.gateways
// host.homeAlarm = { state, raise(ev), store(ev) (stored, not delivered: what a plugin misses while it is not running),
//                    reset(seq) (the store of the host is empty again, e.g. a restored backup: its newest seq is `seq`) }.
// An event: { id: 'wa:<gateway>:<incident>:<level>', seq, type, level, kind, cause, incidentId, gatewayId, gateway,
//             startedAt, endedAt, at, watched, down } — what raise/store do not get is filled in.

const DAY = 24 * 3600 * 1000;

function install({ opts, perms, atLeast, hostError }) {
  const o = opts.homeAlarm && typeof opts.homeAlarm === 'object' ? opts.homeAlarm : null;
  const hostHas = !!o || atLeast(339);
  if (hostHas && perms.homeAlarm != null && typeof perms.homeAlarm !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.homeAlarm: invalid');
  const on = hostHas && perms.homeAlarm === true;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const state = { gateways: copy((o && o.gateways) || []), events: [], seq: 0, handlers: [], calls: [] };
  const need = () => { if (perms.homeAlarm !== true) throw hostError('ERR_HOME_ALARM_DENIED', 'this plugin has no homeAlarm permission'); };

  /** a full event as the host stores it */
  function make(ev) {
    const e = ev && typeof ev === 'object' ? ev : {};
    const now = new Date().toISOString();
    const type = e.type || (e.level === 'clear' ? 'cleared' : 'raised');
    const level = e.level || (type === 'cleared' ? 'clear' : 'high');
    const gatewayId = e.gatewayId == null ? 12 : e.gatewayId;
    const incidentId = e.incidentId == null ? 7 : e.incidentId;
    const gw = state.gateways.find((g) => g.id === gatewayId);
    state.seq = Number.isSafeInteger(e.seq) ? Math.max(state.seq, e.seq) : state.seq + 1;
    return {
      id: e.id || `wa:${gatewayId}:${incidentId}:${level}`,
      seq: Number.isSafeInteger(e.seq) ? e.seq : state.seq,
      type, level,
      kind: e.kind || (level === 'high' ? 'attack' : 'outage'),
      cause: e.cause !== undefined ? e.cause : (level === 'high' ? 'deauth' : null),
      incidentId, gatewayId, gateway: e.gateway || (gw && gw.name) || 'Gateway',
      startedAt: e.startedAt || now, endedAt: e.endedAt !== undefined ? e.endedAt : (type === 'cleared' ? now : null), at: e.at || now,
      watched: e.watched !== undefined ? e.watched : 4, down: e.down !== undefined ? e.down : (type === 'cleared' ? 0 : 2),
    };
  }
  function store(ev) {
    const e = make(ev);
    state.events.push(e);
    return copy(e);
  }
  async function raise(ev) {
    const e = store(ev);
    const arg = Object.freeze(copy(e));
    for (const fn of state.handlers.slice()) await fn(arg);
    return e;
  }
  function reset(seq) { state.events = []; state.seq = Number.isSafeInteger(seq) ? seq : 0; }

  const api = {};
  const rec = (name, fn) => { api['homeAlarm.' + name] = async (args) => { need(); state.calls.push({ name, args: copy(args || {}) }); return fn(args || {}); }; };
  rec('events', ({ after, limit }) => {
    if (after != null && !(Number.isSafeInteger(after) && after >= 0)) throw hostError('ERR_INVALID', 'after');
    if (limit != null && !(Number.isInteger(limit) && limit >= 1 && limit <= 500)) throw hostError('ERR_INVALID', 'limit');
    const from = after || 0;
    const n = limit || 100;
    const since = Date.now() - DAY;
    const all = state.events.filter((e) => e.seq > from && Date.parse(e.at) >= since).sort((a, b) => a.seq - b.seq);
    const events = all.slice(0, n).map(copy);
    const newest = state.events.reduce((m, e) => Math.max(m, e.seq), state.seq);
    return { events, cursor: events.length ? events[events.length - 1].seq : newest, more: all.length > n };
  });
  rec('state', () => {
    const open = new Map();
    for (const e of state.events.slice().sort((a, b) => a.seq - b.seq)) {
      const k = `${e.gatewayId}:${e.incidentId}`;
      if (e.type === 'cleared') open.delete(k);
      else open.set(k, { incidentId: e.incidentId, gatewayId: e.gatewayId, gateway: e.gateway, kind: e.kind, level: e.level, cause: e.cause, startedAt: e.startedAt, clearPending: false, watched: e.watched, down: e.down });
    }
    return [...open.values()].reverse();
  });
  rec('gateways', () => copy(state.gateways));

  const gcPart = (call) => Object.freeze({
    on: (fn) => {
      if (typeof fn !== 'function') throw new TypeError('gc.homeAlarm.on(handler)');
      state.handlers.push(fn);
      return () => { const i = state.handlers.indexOf(fn); if (i >= 0) state.handlers.splice(i, 1); };
    },
    events: (x) => call('homeAlarm.events', x && typeof x === 'object' ? { after: x.after, limit: x.limit } : {}),
    state: () => call('homeAlarm.state', {}),
    gateways: () => call('homeAlarm.gateways', {}),
  });

  for (const e of (o && Array.isArray(o.events) ? o.events : [])) store(e);
  return { on, api, gcPart, state, control: { state, raise, store, reset } };
}

module.exports = { install };
