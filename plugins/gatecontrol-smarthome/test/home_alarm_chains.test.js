'use strict';

// Hausalarm (1.24.0) — the server part: the trigger "Hausalarm" only in chains on the server (a gateway's and a deCONZ
// rule refuse it), administrators only, never a quick action or released for the portal; gc.homeAlarm (GateControl
// 1.339.0, checked at run time) starts the chains at once, sends the switching steps together, the all-clear ends the
// wait; the cursor in gc.storage, what was missed fetched at start, deduplicated by id; too old: only "verspätet".
// The engine itself: test/home_alarm_engine.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHost, hostError } = require('../../../tools/testing/mock-host');
const { DIR, ADA, BOB, USERS, ADMIN } = require('./helpers');

const GW7 = { id: 7, name: 'Pi Keller', state: 'running', version: '1.20.0' };
const GW8 = { id: 8, name: 'Pi Garage', state: 'running', version: '1.20.0' };
const WATCHERS = [{ id: 12, name: 'Gateway Zuhause', watcher: true, sensor: true }];

async function withHost(o, fn) {
  const calls = [];
  const state = { hold: null };
  const call = async (gatewayId, method, params) => {
    if (method === 'info') return { version: '1.12.0', startedAt: '2026-11-18T04:00:00.000Z', mqtt: 'ok', lan: [], devices: 0, found: 0 };
    if (method === 'discover') return { devices: [] };
    if (method === 'runs') return { epoch: 'e1', runs: [], more: false };
    if (method === 'command') {
      const c = { gatewayId, params, start: Date.now(), end: null };
      calls.push(c);
      // gateway 7 stands for a Wi-Fi device that does not answer during the attack (held until the test lets go)
      if (gatewayId === 7 && state.hold) await state.hold;
      c.end = Date.now();
      return { sent: 1 };
    }
    throw hostError('edge_error', `unknown_method: unknown method ${method}`);
  };
  const host = await createHost(DIR, { users: USERS, gatecontrol: o.gatecontrol || '1.339.0', edge: { gateways: [GW7, GW8], call }, ...(o.homeAlarm === false ? {} : { homeAlarm: { gateways: WATCHERS } }) });
  try {
    await host.start();
    await fn(host, calls, state);
  } finally {
    await host.stop();
    await host.close();
  }
}

const admin = (host, method, p, body, user = ADMIN) => {
  const [pathOnly, qs] = String(p).split('?');
  return host.request({ method, path: pathOnly, query: Object.fromEntries(new URLSearchParams(qs || '')), body: body === undefined ? null : body, user });
};
const until = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};
const settle = () => new Promise((r) => setTimeout(r, 50));

/** A lamp behind gateway 7 (Flurlicht) and one behind gateway 8 (Hoflicht). */
async function house(host) {
  const mk = async (gw, name) => (await admin(host, 'POST', '/edge/devices', { gateway_id: gw, name, family: 'shelly2' })).json.credentials;
  const now = new Date().toISOString();
  const flur = await mk(7, 'Flurlicht');
  const hof = await mk(8, 'Hoflicht');
  await host.edgeEvent(7, 'states', { devices: [{ base: flur.base, family: 'shelly2', online: true, seenAt: now, ch: { 'light:0': { on: false, bri: 40 } }, sensor: {}, info: {}, drop: [] }] });
  await host.edgeEvent(8, 'states', { devices: [{ base: hof.base, family: 'shelly2', online: true, seenAt: now, ch: { 'light:0': { on: false, bri: 40 } }, sensor: {}, info: {}, drop: [] }] });
  const res = (await host.gc.db.query("SELECT id, name FROM resources WHERE deconz_type = 'edge'")).rows;
  return { id: (name) => res.find((r) => r.name === name).id, base: { flur: flur.base, hof: hof.base } };
}

const BASE = (triggers, steps, extra = {}) => ({ version: 2, triggers, conditions: { mode: 'all', list: [] }, steps, retrigger: 'ignore', ...extra });
const server = (host, name, definition, extra = {}) => admin(host, 'POST', '/rules', { source: 'server', name, definition, ...extra });
const runsOf = async (host) => (await admin(host, 'GET', '/rules/runs?server=1')).json.runs;

test('the trigger only on the server, administrators only, never a quick action or for the portal; what is refused', () => withHost({}, async (host) => {
  const h = await house(host);
  const on = [{ kind: 'action', resourceId: h.id('Hoflicht'), set: { on: true } }];
  const detail = async (body) => (await admin(host, 'POST', '/rules', body)).json.detail;
  // a gateway's chain and a deCONZ rule do not know "hoch"
  assert.equal(await detail({ gateway_id: 7, source: 'edge', name: 'G', definition: BASE([{ kind: 'alarm', level: 'high' }], [{ kind: 'action', resourceId: h.id('Flurlicht'), set: { on: true } }]) }), 'alarm_not_server');
  assert.equal(await detail({ gateway_id: 7, source: 'edge', name: 'G', definition: BASE([{ kind: 'time', at: '07:00' }], [{ kind: 'action', resourceId: h.id('Flurlicht'), set: { on: true } }, { kind: 'wait', seconds: 60, until: 'clear' }]) }), 'alarm_not_server');
  assert.equal(await detail({ gateway_id: 1, name: 'D', definition: { triggers: [{ kind: 'alarm', level: 'high' }], actions: [{ kind: 'light', resourceId: 1, set: { on: true } }] } }), 'alarm_not_server');
  // never a quick action, never released for the portal
  assert.equal(await detail({ source: 'server', name: 'Q', definition: BASE([{ kind: 'alarm', level: 'high' }, { kind: 'manual' }], on) }), 'alarm_manual');
  assert.equal(await detail({ source: 'server', name: 'Q', definition: BASE([{ kind: 'alarm', level: 'high' }], on), quick_users: [ADA.id] }), 'alarm_quick');
  for (const bad of [{ kind: 'alarm', level: 'low' }, { kind: 'alarm', level: 'high', causes: ['deauth'] }, { kind: 'alarm', level: 'medium', causes: [] },
    { kind: 'alarm', level: 'medium', causes: ['mac'] }, { kind: 'alarm', level: 'high', afterHigh: true }, { kind: 'alarm', level: 'high', gatewayId: 'x' }]) {
    assert.equal(await detail({ source: 'server', name: 'B', definition: BASE([bad], on) }), 'bad_alarm_trigger', JSON.stringify(bad));
  }
  assert.equal(await detail({ source: 'server', name: 'W', definition: BASE([{ kind: 'alarm' }], [...on, { kind: 'wait', seconds: 60, until: 'later' }]) }), 'bad_wait');
  // administrators only (the admin API)
  const def = BASE([{ kind: 'alarm', level: 'medium' }], [...on, { kind: 'wait', seconds: 900, until: 'clear' }]);
  for (const u of [ADA, { ...ADMIN, portal: true }]) assert.equal((await admin(host, 'POST', '/rules', { source: 'server', name: 'X', definition: def }, u)).status, 403);
  // saved: "mittel" without the failed radio sensor (the default causes), the quick users cleared
  const r = await server(host, 'Alarm mittel', def);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.rule.quick_users, []);
  const compiled = require('../server/edgerules').compileRule(r.json.rule.id, def, await require('../server/edgerules').resourcesOf(host.gc, 0), new Map(), { server: true });
  assert.deepEqual(compiled.when, [{ k: 'alarm', level: 'medium', gw: null, causes: ['deauth', 'outage'] }]);
  assert.deepEqual(compiled.steps[1], { k: 'wait', s: 900, until: 'clear' });
  const upd = await admin(host, 'PUT', `/rules/${r.json.rule.id}`, { name: 'Alarm mittel', definition: def, quick_users: [BOB.id] });
  assert.equal(upd.json.detail, 'alarm_quick');
  // no quick action of the apps, not in the portal — not even for an administrator
  assert.deepEqual((await host.quickActions(ADMIN)).filter((a) => /^chain:/.test(a.id)), []);
  const pc = await host.request({ method: 'GET', path: '/portal/chains', body: null, user: { ...ADMIN, portal: true, loggedIn: true } });
  assert.deepEqual(pc.json.chains || [], []);
  // the editor: the trigger is usable, the gateways with a watcher, the family of a Wi-Fi device
  const devs = (await admin(host, 'GET', '/rules/devices?server=1')).json;
  assert.deepEqual(devs.alarm, { available: true, gateways: [{ id: 12, name: 'Gateway Zuhause' }] });
  assert.equal(devs.resources.find((x) => x.name === 'Hoflicht').family, 'shelly2');
  // the manifest asks for it; the minimum version stays (checked at run time)
  const m = JSON.parse(fs.readFileSync(path.join(DIR, 'plugin.json'), 'utf8'));
  assert.equal(m.permissions.homeAlarm, true);
  assert.equal(m.gatecontrol, '>=1.326.0');
}));

test('an older GateControl (no gc.homeAlarm): the plugin runs as before, the editor greys the trigger out', () => withHost({ gatecontrol: '1.338.0', homeAlarm: false }, async (host) => {
  await house(host);
  assert.equal(host.gc.homeAlarm, undefined);
  assert.deepEqual((await admin(host, 'GET', '/rules/devices?server=1')).json.alarm, { available: false, gateways: [] });
}));

test('the hook starts the chain at once: switching steps together, the all-clear ends the wait, the protocol says why', () => withHost({}, async (host, calls, state) => {
  const h = await house(host);
  const def = BASE([{ kind: 'alarm', level: 'high' }], [
    { kind: 'action', resourceId: h.id('Flurlicht'), set: { on: true } },
    { kind: 'action', resourceId: h.id('Hoflicht'), set: { on: true } },
    { kind: 'wait', seconds: 900, until: 'clear' },
    { kind: 'action', resourceId: h.id('Flurlicht'), set: { on: false } },
    { kind: 'action', resourceId: h.id('Hoflicht'), set: { on: false } },
  ]);
  const r = await server(host, 'Bei Alarm Licht an', def);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  let release;
  state.hold = new Promise((res) => { release = res; });
  const raised = await host.homeAlarm.raise({ level: 'high', gatewayId: 12, incidentId: 7, startedAt: new Date(Date.now() - 60000).toISOString() });
  // gateway 7 hangs — the lamp on gateway 8 is switched anyway
  const hof = await until(() => calls.find((c) => c.gatewayId === 8 && c.params.op === 'on'));
  const flur = calls.find((c) => c.gatewayId === 7 && c.params.op === 'on');
  assert.ok(flur && flur.end === null, 'gateway 7 still busy while gateway 8 was switched');
  assert.deepEqual([hof.params.base, flur.params.base], [h.base.hof, h.base.flur]);
  release();
  state.hold = null;
  await settle();
  assert.ok(!calls.some((c) => c.params.op === 'off'), 'waits');
  // the all-clear of that incident: the off steps at once
  await host.homeAlarm.raise({ type: 'cleared', gatewayId: 12, incidentId: 7, kind: 'attack' });
  await until(() => calls.filter((c) => c.params.op === 'off').length === 2);
  const run = await until(async () => { const x = await runsOf(host); return x.length && x[0].result !== 'running' ? x[0] : null; }, 8000);
  assert.equal(run.by, 'alarm');
  assert.deepEqual(run.alarm, { level: 'high', kind: 'attack', cause: 'deauth', gid: 12, gw: 'Gateway Zuhause', inc: 7, start: raised.startedAt, watched: 4, down: 2 });
  assert.deepEqual(run.ev.map((e) => e[1]).filter((c) => ['alarm', 'wait', 'clear', 'waited'].includes(c)), ['alarm', 'wait', 'clear']);
  // the cursor moved on
  const kept = await host.gc.storage.get('homeAlarm');
  assert.equal(kept.seq, host.homeAlarm.state.seq);
  assert.ok(kept.seen.includes('wa:12:7:high') && kept.seen.includes('wa:12:7:clear'));
}));

test('a restart: what was missed is fetched from the cursor, once per id; older than 10 minutes only "verspätet"', () => withHost({}, async (host, calls) => {
  const h = await house(host);
  const r = await server(host, 'Hoflicht bei Alarm', BASE([{ kind: 'alarm', level: 'high' }], [{ kind: 'action', resourceId: h.id('Hoflicht'), set: { on: true } }]));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  await host.homeAlarm.raise({ level: 'high', incidentId: 1 });
  await until(() => calls.filter((c) => c.params.op === 'on').length === 1);
  // the same transition again (the hook and the fetch may both bring it): once
  await host.homeAlarm.raise({ id: 'wa:12:1:high', level: 'high', incidentId: 1 });
  await settle();
  assert.equal(calls.filter((c) => c.params.op === 'on').length, 1);

  // the plugin is away (an update): an old alarm and a fresh one come meanwhile
  await host.stop();
  const old = new Date(Date.now() - 30 * 60000).toISOString();
  host.homeAlarm.store({ level: 'high', incidentId: 2, startedAt: old, at: old });
  // incident 3 began long ago, its step up to "hoch" just now: it switches
  host.homeAlarm.store({ level: 'high', incidentId: 3, startedAt: new Date(Date.now() - 40 * 60000).toISOString(), at: new Date(Date.now() - 60000).toISOString() });
  await host.start();
  await until(() => calls.filter((c) => c.params.op === 'on').length === 2);
  const runs = await until(async () => { const x = await runsOf(host); return x.length >= 3 && x.every((y) => y.result !== 'running') ? x : null; }, 8000);
  const late = runs.filter((x) => x.reason === 'late');
  assert.deepEqual(late.map((x) => [x.result, x.alarm.inc, x.ev.map((e) => e[1])]), [['skip', 2, ['alarm', 'late']]]);
  assert.equal(runs.filter((x) => x.by === 'alarm' && x.result !== 'skip').length, 2);
  // another restart: nothing new, nothing twice
  await host.stop();
  await host.start();
  await settle();
  assert.equal(calls.filter((c) => c.params.op === 'on').length, 2);
  assert.equal((await host.gc.storage.get('homeAlarm')).seq, host.homeAlarm.state.seq);
  // GateControl's store was reset (a restored backup): its newest seq becomes the cursor
  await host.stop();
  host.homeAlarm.reset(1);
  await host.start();
  await until(async () => (await host.gc.storage.get('homeAlarm')).seq === 1);
}));

test('the rules page: "+ Hausalarm" (server only, greyed out before 1.339.0), the wait option, the template, the Wi-Fi warning, the protocol texts', () => withHost({}, async (host) => {
  const texts = require('../server/texts.json');
  for (const lang of ['de', 'en']) {
    const html = (await host.render({ view: 'page', page: 'rules', lang })).html;
    for (const id of ['shr-e-add-alarm', 'shr-e-alarm-old', 'shr-e-tpl', 'shr-e-tpl-alarm', 'shr-e-wlan', 'shr-e-wlan-text']) assert.match(html, new RegExp(`id="${id}"`), id);
    assert.doesNotMatch(html, /\{\{t:/);
    // the button and the template are hidden until the editor is at the server's place
    assert.match(html, /id="shr-e-add-alarm" hidden/);
    assert.match(html, /id="shr-e-tpl" hidden/);
    assert.match(html, new RegExp(texts[lang]['chain.only_server']));
  }
  // the keys the page builds from a prefix exist in both languages
  const keys = [...['high', 'medium', 'clear'].map((l) => `chain.alarm_${l}`), ...['high', 'medium', 'clear'].map((l) => `chain.alarm_hint_${l}`),
    ...['deauth', 'outage', 'sensor'].flatMap((c) => [`chain.alarm_cause_${c}`, `chain.alarm_short_${c}`]),
    ...['attack', 'outage', 'deauth', 'sensor'].map((k) => `chain.alarm_kind_${k}`)];
  for (const k of keys) assert.ok(texts.de[k] && texts.en[k], k);
  assert.equal(texts.de['chain.tpl_alarm_name'], 'Bei Alarm nachts Licht an');
  assert.equal(texts.de['chain.why_late'], 'verspätet, nicht geschaltet');
  assert.match(texts.de['chain.tl_alarm'], /^ausgelöst durch Hausalarm/);
  assert.equal(texts.de['chain.tl_wait_clear'], 'Entwarnung, Warten vorzeitig beendet');
  // the page's code: the template (hoch, sunset–sunrise, Zigbee first, 15 min ending on the all-clear, ignore) and that a
  // chain of the home alarm is never released for the portal
  const js = fs.readFileSync(path.join(DIR, 'ui/rules.js'), 'utf8');
  assert.match(js, /triggers: \[\{ kind: 'alarm', level: 'high' \}\]/);
  assert.match(js, /from: \{ sun: 'sunset', offset: 0 \}, to: \{ sun: 'sunrise', offset: 0 \}/);
  assert.match(js, /\{ kind: 'wait', seconds: 900, until: 'clear' \}/);
  assert.match(js, /retrigger: 'ignore'/);
  assert.match(js, /r\.source !== 'edge'/, 'Zigbee lights first');
  assert.match(js, /edHasAlarm\(\) \? \[\] : readQuick\(\)/);
  // the page runs in a browser: its script parses
  assert.doesNotThrow(() => new Function(js));
}));
