'use strict';

// Hausalarm (1.24.0) — the engine (edge/rules.js) as the server runs it: the trigger { k: 'alarm' } with level, gateway
// and causes, "nur nach hoch", the age limit (10 min: only a record "verspätet"), the wait that ends on the all-clear and
// the switching steps sent together (io.parallel).

const test = require('node:test');
const assert = require('node:assert/strict');
const engineLib = require('../edge/rules');

const T0 = Date.parse('2026-12-09T01:15:00.000Z');

/** The engine with a clock and timers of the test; act(step) resolves when the test says so (per base). */
function rig(o = {}) {
  const st = { now: T0, timers: [], seq: 0, acts: [], records: new Map(), hold: new Map(), devices: new Map() };
  const io = {
    now: () => st.now,
    setTimer: (fn, ms) => { const t = { fn, at: st.now + ms, id: ++st.seq }; st.timers.push(t); return t; },
    clearTimer: (t) => { st.timers = st.timers.filter((x) => x !== t); },
    device: (base) => st.devices.get(base) || null,
    publish: async () => { throw new Error('no MQTT on the server'); },
    act: (s) => {
      st.acts.push(`${s.base}:${s.op}`);
      const h = st.hold.get(s.base);
      if (h === 'fail') return Promise.reject(Object.assign(new Error('offline'), { code: 'SMARTHOME_EDGE_UNREACHABLE' }));
      if (h) return h.promise;
      return Promise.resolve();
    },
    record: (rec) => st.records.set(rec.u, rec),
    parallel: o.parallel !== false,
  };
  const engine = engineLib.create(io);
  const advance = async (ms) => {
    const end = st.now + ms;
    await flush();
    for (;;) {
      const next = st.timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      st.now = next.at;
      st.timers = st.timers.filter((t) => t !== next);
      next.fn();
      await flush();
    }
    st.now = end;
  };
  const runs = () => [...st.records.values()];
  return { st, engine, advance, runs };
}
const flush = () => new Promise((r) => setImmediate(r));
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

const act = (id, op) => ({ k: 'act', base: `res/${id}`, family: 'res', ch: 'light:0', op });
const chain = (id, when, steps, extra = {}) => ({ id, v: 2, when, cond: { mode: 'all', list: [] }, steps, re: 'ignore', ...extra });
const ev = (x = {}) => ({
  id: 'wa:12:7:high', seq: 1, type: 'raised', level: 'high', kind: 'attack', cause: 'deauth', incidentId: 7, gatewayId: 12, gateway: 'Gateway Zuhause',
  startedAt: new Date(T0 - 60000).toISOString(), endedAt: null, at: new Date(T0).toISOString(), watched: 4, down: 2, ...x,
});

test('cleanRule: the trigger "Hausalarm" and the wait "endet früher bei Entwarnung" — what is kept, what is refused', () => {
  const ok = (w) => engineLib.cleanRule(chain(1, [w], [act(1, 'on')]));
  assert.deepEqual(ok({ k: 'alarm', level: 'high', gw: null }).when, [{ k: 'alarm', level: 'high', gw: null }]);
  assert.deepEqual(ok({ k: 'alarm', level: 'medium', gw: 12, causes: ['outage', 'deauth'] }).when, [{ k: 'alarm', level: 'medium', gw: 12, causes: ['deauth', 'outage'] }]);
  assert.deepEqual(ok({ k: 'alarm', level: 'clear', gw: null, high: true }).when, [{ k: 'alarm', level: 'clear', gw: null, high: true }]);
  for (const bad of [{ k: 'alarm', level: 'low', gw: null }, { k: 'alarm', level: 'medium', gw: null }, { k: 'alarm', level: 'medium', gw: null, causes: ['mac'] },
    { k: 'alarm', level: 'high', gw: 'x' }, { k: 'alarm', level: 'medium', gw: null, causes: ['deauth', 'deauth'] }]) assert.equal(ok(bad), null, JSON.stringify(bad));
  const w = engineLib.cleanRule(chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(1, 'on'), { k: 'wait', s: 900, until: 'clear' }]));
  assert.deepEqual(w.steps[1], { k: 'wait', s: 900, until: 'clear' });
  assert.equal(engineLib.cleanRule(chain(1, [{ k: 'man' }], [act(1, 'on'), { k: 'wait', s: 9, until: 'later' }])), null);
});

test('the trigger: level, gateway and causes of "mittel" — the failed radio sensor only when ticked', async () => {
  const { engine, advance, runs } = rig();
  engine.set({ rules: [
    chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(1, 'on')]),
    chain(2, [{ k: 'alarm', level: 'medium', gw: null, causes: ['deauth', 'outage'] }], [act(2, 'on')]),
    chain(3, [{ k: 'alarm', level: 'medium', gw: 99, causes: ['sensor'] }], [act(3, 'on')]),
    chain(4, [{ k: 'alarm', level: 'clear', gw: 12 }], [act(4, 'off')]),
  ] });
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:8:medium', level: 'medium', kind: 'sensor', cause: null, incidentId: 8 })), 0, 'the radio sensor: not ticked');
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:9:medium', level: 'medium', kind: 'outage', cause: 'router_or_power', incidentId: 9 })), 1);
  assert.equal(engine.onAlarm(ev({ id: 'wa:99:1:medium', level: 'medium', kind: 'sensor', cause: null, gatewayId: 99, incidentId: 1 })), 1, 'chain 3: its gateway');
  assert.equal(engine.onAlarm(ev()), 1, 'hoch');
  assert.equal(engine.onAlarm(ev({ id: 'wa:13:1:clear', type: 'cleared', level: 'clear', gatewayId: 13, incidentId: 1 })), 0, 'another gateway');
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:7:clear', type: 'cleared', level: 'clear', endedAt: new Date(T0).toISOString(), down: 0 })), 1);
  await advance(6000); // the records go out once the devices' reports had their time
  const started = runs().filter((r) => r.by === 'alarm').map((r) => r.r).sort();
  assert.deepEqual(started, [1, 2, 3, 4]);
  const r1 = runs().find((r) => r.r === 1);
  assert.deepEqual(r1.ctx, { level: 'high', kind: 'attack', cause: 'deauth', gid: 12, gw: 'Gateway Zuhause', inc: 7, start: new Date(T0 - 60000).toISOString(), watched: 4, down: 2 });
  assert.deepEqual(r1.ev[0], [0, 'alarm', 0]);
  assert.equal(engine.onAlarm({ type: 'raised', level: 'high' }), 0, 'not an event');
});

test('"nur nach hoch": the all-clear of an incident that was only "mittel" does not start the chain', async () => {
  const { engine, advance, runs } = rig();
  engine.set({ rules: [chain(1, [{ k: 'alarm', level: 'clear', gw: null, high: true }], [act(1, 'off')])] });
  const clear = (inc, kind) => ev({ id: `wa:12:${inc}:clear`, type: 'cleared', level: 'clear', kind, incidentId: inc, endedAt: new Date(T0).toISOString() });
  assert.equal(engine.onAlarm(clear(3, 'outage')), 0, 'a router restart');
  // mittel → hoch → Entwarnung (the clear keeps the kind it was raised with)
  engine.onAlarm(ev({ id: 'wa:12:4:medium', level: 'medium', kind: 'outage', incidentId: 4 }));
  engine.onAlarm(ev({ id: 'wa:12:4:high', incidentId: 4 }));
  assert.equal(engine.onAlarm(clear(4, 'outage')), 1);
  await advance(6000);
  assert.equal(runs().filter((r) => r.by === 'alarm').length, 1);
});

test('delivered more than 10 minutes after it happened (`at`): nothing is switched, the protocol says "verspätet"', async () => {
  const { st, engine, runs } = rig();
  engine.set({ rules: [chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(1, 'on')]), chain(2, [{ k: 'alarm', level: 'clear', gw: null }], [act(1, 'off')])] });
  // fetched after a restart: the transition happened 11 minutes ago
  const old = new Date(T0 - 11 * 60000).toISOString();
  assert.equal(engine.onAlarm(ev({ startedAt: old, at: old })), 0);
  // an all-clear of a long incident, just now: it switches
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:7:clear', type: 'cleared', level: 'clear', startedAt: new Date(T0 - 30 * 60000).toISOString(), endedAt: new Date(T0 - 60000).toISOString(), at: new Date(T0 - 60000).toISOString() })), 1);
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:5:clear', type: 'cleared', level: 'clear', incidentId: 5, endedAt: new Date(T0 - 20 * 60000).toISOString(), at: new Date(T0 - 20 * 60000).toISOString() })), 0);
  // without `at`: startedAt is the fallback
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:6:high', incidentId: 6, startedAt: old, at: undefined })), 0);
  await flush();
  assert.deepEqual(st.acts, ['res/1:off']);
  const late = runs().filter((r) => r.why === 'late');
  assert.deepEqual(late.map((r) => [r.r, r.res, r.ev.map((e) => e[1])]), [[1, 'skip', ['alarm', 'late']], [2, 'skip', ['alarm', 'late']], [1, 'skip', ['alarm', 'late']]]);
});

test('a step up mittel → hoch after more than 10 minutes of the incident switches at once', async () => {
  const { st, engine } = rig();
  engine.set({ rules: [chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(1, 'on')])] });
  const start = new Date(T0 - 15 * 60000).toISOString();
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:7:medium', level: 'medium', kind: 'outage', startedAt: start, at: start })), 0);
  assert.equal(engine.onAlarm(ev({ startedAt: start, at: new Date(T0).toISOString() })), 1);
  await flush();
  assert.deepEqual(st.acts, ['res/1:on']);
});

test('the wait "endet früher bei Entwarnung": the all-clear of the run\'s incident ends it, the off steps run at once', async () => {
  const { st, engine, advance, runs } = rig();
  engine.set({ rules: [chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(1, 'on'), act(2, 'on'), { k: 'wait', s: 900, until: 'clear' }, act(1, 'off'), act(2, 'off')])] });
  engine.onAlarm(ev());
  await flush();
  assert.deepEqual(st.acts, ['res/1:on', 'res/2:on']);
  // mittel → hoch of the same incident while it runs: ignored (re 'ignore'), no second run
  assert.equal(engine.onAlarm(ev({ id: 'wa:12:7:high2' })), 0);
  await advance(60000);
  // the all-clear of another incident: the wait goes on
  engine.onAlarm(ev({ id: 'wa:12:8:clear', type: 'cleared', level: 'clear', incidentId: 8, endedAt: new Date(st.now).toISOString() }));
  await flush();
  assert.equal(st.acts.length, 2);
  engine.onAlarm(ev({ id: 'wa:12:7:clear', type: 'cleared', level: 'clear', endedAt: new Date(st.now).toISOString() }));
  await flush();
  assert.deepEqual(st.acts, ['res/1:on', 'res/2:on', 'res/1:off', 'res/2:off']);
  await advance(6000);
  const run = runs().find((r) => r.r === 1);
  assert.ok(run.ev.some((e) => e[1] === 'clear' && e[2] === 2), JSON.stringify(run.ev));
  assert.ok(!run.ev.some((e) => e[1] === 'waited'));
  // without the all-clear: after 15 minutes
  st.acts = [];
  engine.onAlarm(ev({ id: 'wa:12:9:high', incidentId: 9 }));
  await flush();
  await advance(899000);
  assert.equal(st.acts.length, 2);
  await advance(1000);
  assert.deepEqual(st.acts.slice(2), ['res/1:off', 'res/2:off']);
});

test('an all-clear while the run still switches: the wait is skipped; a plain wait ignores the all-clear', async () => {
  const { st, engine } = rig();
  const slow = deferred();
  st.hold.set('res/2', slow);
  engine.set({ rules: [
    chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(2, 'on'), { k: 'wait', s: 900, until: 'clear' }, act(2, 'off')]),
    chain(2, [{ k: 'alarm', level: 'high', gw: null }], [act(3, 'on'), { k: 'wait', s: 900 }, act(3, 'off')]),
  ] });
  engine.onAlarm(ev());
  await flush();
  engine.onAlarm(ev({ id: 'wa:12:7:clear', type: 'cleared', level: 'clear', endedAt: new Date(T0).toISOString() }));
  slow.resolve();
  await flush(); await flush();
  assert.ok(st.acts.includes('res/2:off'), JSON.stringify(st.acts));
  assert.ok(!st.acts.includes('res/3:off'), 'the plain wait goes on');
});

test('switching steps in a row go out together: a device that does not answer does not hold up the others', async () => {
  const { st, engine, runs } = rig();
  const tuya = deferred();
  st.hold.set('res/5', tuya);
  st.hold.set('res/6', 'fail');
  engine.set({ rules: [chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(5, 'on'), act(1, 'on'), act(6, 'on'), act(1, 'off'), act(2, 'on')])] });
  engine.onAlarm(ev());
  await flush();
  // 5 (hangs), 1 and 6 at once; device 1 again starts the next batch — after the first is done
  assert.deepEqual(st.acts, ['res/5:on', 'res/1:on', 'res/6:on']);
  tuya.resolve();
  await flush(); await flush();
  assert.deepEqual(st.acts.slice(3), ['res/1:off', 'res/2:on']);
  const run = runs().find((r) => r.r === 1);
  assert.equal(run.ev.filter((e) => e[1] === 'fail').length, 1);
  assert.ok(['running', 'partial'].includes(run.res));
  // without io.parallel (a gateway): one after the other
  const g = rig({ parallel: false });
  const hold = deferred();
  g.st.hold.set('res/5', hold);
  g.engine.set({ rules: [chain(1, [{ k: 'alarm', level: 'high', gw: null }], [act(5, 'on'), act(1, 'on')])] });
  g.engine.onAlarm(ev());
  await flush();
  assert.deepEqual(g.st.acts, ['res/5:on']);
  hold.resolve();
  await flush(); await flush();
  assert.deepEqual(g.st.acts, ['res/5:on', 'res/1:on']);
});
