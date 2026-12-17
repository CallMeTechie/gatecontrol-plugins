'use strict';

// Zigbee-Diagnose (1.29.0, GateControl's tab "Funk" › "Zigbee-Diagnose"): the hook zigbeeDiag (names, rooms, chains on
// the server with a deCONZ trigger), „Auf deCONZ verlegen" (a chain on the server becomes a deCONZ rule when deCONZ can
// do it) and „Was ist passiert?" (the gateway's events of a chain's Zigbee devices, gc.radio.events — feature test).

const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDeconz, withHost, asAdmin, asPortal, connected, ADMIN, ADA } = require('./helpers');
const zigdiag = require('../server/zigdiag');

const LAMP1 = '00:17:88:01:0a:0b:0c:01';
const LAMP2 = '00:17:88:01:0a:0b:0c:02';
const MOTION = '00:15:8d:00:01:02:03:04';
const SWITCH = '00:15:8d:00:01:02:03:05';
const Z2M = '00:15:8d:00:00:00:00:aa';

/** A deCONZ with two lamps of the conservatory (one group), a motion sensor, a switch and a contact without IEEE. */
function house() {
  return fakeDeconz({
    lights: {
      1: { name: 'Lampe Wintergarten 1', type: 'Extended color light', uniqueid: LAMP1 + '-0b', state: { on: false, bri: 127, reachable: true } },
      2: { name: 'Lampe Wintergarten 2', type: 'Dimmable light', uniqueid: LAMP2 + '-0b', state: { on: false, bri: 127, reachable: true } },
    },
    groups: { 5: { name: 'Wintergarten', lights: ['1', '2'], state: { any_on: false }, scenes: [] } },
    sensors: {
      20: { name: 'Bewegungsmelder', type: 'ZHAPresence', uniqueid: MOTION + '-01-0406', state: { presence: false }, config: { battery: 64 } },
      21: { name: 'Bewegungsmelder Licht', type: 'ZHALightLevel', uniqueid: MOTION + '-01-0400', state: { lightlevel: 9000, lux: 8 } },
      22: { name: 'Schalter Küche', type: 'ZHASwitch', uniqueid: SWITCH + '-01-1000', modelid: 'RWL021', state: { buttonevent: 1002 } },
    },
  });
}

/** gc.radio with the administrator's actions: gateway 7 has deCONZ on target 0; events from `ev` (filtered like the gateway). */
function radio(ev, extra = {}) {
  const calls = [];
  return {
    calls,
    radio: {
      sensors: [],
      actions: {
        gateways: async () => ({ gateways: [{ id: 7, name: 'Pi Keller', online: true, stack: 'deconz', smarthome: { offer: false, index: 0 } }] }),
        pair: async () => ({ ok: true }),
        ...(ev === null ? {} : {
          events: async (gatewayId, o) => {
            calls.push({ gatewayId, ...o });
            if (extra.fail) throw extra.fail;
            const want = o.ieee == null ? null : new Set([].concat(o.ieee));
            const list = (typeof ev === 'function' ? ev() : ev).filter((e) => !want || (e.ieee && want.has(e.ieee)));
            return { gateway: { id: gatewayId, name: 'Pi Keller', online: true }, events: list };
          },
        }),
      },
    },
  };
}

const res = (h, name) => h.by(name).id;
const SERVER = (h, steps, extra = {}) => ({
  version: 2,
  triggers: [{ kind: 'motion', resourceId: res(h, 'Bewegungsmelder'), event: 'detected' }],
  conditions: { mode: 'all', list: [] },
  steps,
  retrigger: 'restart',
  ...extra,
});
const postServer = (host, name, definition) => asAdmin(host, 'POST', '/rules', { source: 'server', name, definition });

test('hook zigbeeDiag: names and rooms by IEEE (area, else the only group of a lamp), zigbee2mqtt of that gateway, chains on the server with a deCONZ trigger', () => withHost({ gateways: [house()] }, async (host) => {
  const h = await connected(host);
  await asAdmin(host, 'PUT', `/resources/${res(h, 'Bewegungsmelder')}`, { area: 'Wintergarten' });
  await asAdmin(host, 'PUT', `/resources/${res(h, 'Schalter Küche')}`, { area: 'Küche' });
  // a zigbee2mqtt device of GateControl gateway 7 and one of gateway 8 (not asked for)
  for (const [gw, name, mac] of [[7, 'Kellerlicht', Z2M], [8, 'Garagenlicht', '00:15:8d:00:00:00:00:bb']]) {
    await host.gc.db.run(`INSERT INTO resources (gateway_id, deconz_id, deconz_type, uniqueid, kind, name, capabilities_json, state_json, area)
      VALUES (0, ?, 'z2m', ?, 'light', ?, ?, '{}', 'Keller')`, [`z2m:${mac.replace(/:/g, '')}`, mac, name, JSON.stringify({ source: 'z2m', gateway_id: gw })]);
  }
  const chain = (await postServer(host, 'Wintergarten Licht bei Bewegung', SERVER(h, [{ kind: 'action', resourceId: res(h, 'Wintergarten'), set: { on: true } }]))).json.rule;
  assert.ok(chain && chain.id, 'chain on the server created');
  // a disabled one and one without a deCONZ trigger give no hint
  const off = (await postServer(host, 'Aus', SERVER(h, [{ kind: 'action', resourceId: res(h, 'Lampe Wintergarten 1'), set: { on: false } }]))).json.rule;
  await asAdmin(host, 'POST', `/rules/${off.id}/enabled`, { enabled: false });

  const out = await host.zigbeeDiag({ gatewayId: 7, devices: [LAMP1, LAMP2, MOTION, SWITCH, Z2M, '00:15:8d:00:00:00:00:bb', '00:11:22:33:44:55:66:77'].map((mac) => ({ mac, name: 'x' })) });
  const by = Object.fromEntries(out.devices.map((d) => [d.mac, d]));
  assert.deepEqual(by[LAMP1], { mac: LAMP1, name: 'Lampe Wintergarten 1', room: 'Wintergarten' });
  assert.deepEqual(by[MOTION], { mac: MOTION, name: 'Bewegungsmelder', room: 'Wintergarten' }, 'the presence sensor names the device');
  assert.equal(by[SWITCH].room, 'Küche');
  assert.deepEqual(by[Z2M], { mac: Z2M, name: 'Kellerlicht', room: 'Keller' });
  assert.equal(by['00:11:22:33:44:55:66:77'], undefined);
  assert.equal(by['00:15:8d:00:00:00:00:bb'], undefined, 'zigbee2mqtt of another gateway');
  assert.deepEqual(out.hints, [{ code: 'server_chain', chain: { id: String(chain.id), name: 'Wintergarten Licht bei Bewegung' }, path: `#chain:${chain.id}` }]);
  // nothing asked, nothing told; GateControl's spelling 0x… works too
  assert.deepEqual(await host.zigbeeDiag({ gatewayId: 7, devices: [] }), { devices: [], hints: [] });
  assert.equal((await host.zigbeeDiag({ gatewayId: 7, devices: [{ mac: '0x' + LAMP2.replace(/:/g, '') }] })).devices[0].name, 'Lampe Wintergarten 2');
}));

test('„Auf deCONZ verlegen": the list says it, one click makes a deCONZ rule of the gateway (wait → delay, time window), the chain on the server goes', () => withHost({ gateways: [house()] }, async (host) => {
  const h = await connected(host);
  const def = SERVER(h, [{ kind: 'wait', seconds: 120 }, { kind: 'action', resourceId: res(h, 'Wintergarten'), set: { on: true, bri: 60 } }],
    { conditions: { mode: 'all', list: [{ kind: 'time', from: '18:00', to: '23:30' }] }, retrigger: 'restart' });
  const chain = (await postServer(host, 'Wintergarten Licht bei Bewegung', def)).json.rule;
  const list = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json;
  const r = list.rules.find((x) => x.id === chain.id);
  assert.deepEqual(r.deconz, { gateway: { id: h.id, name: 'Wohnung' }, movable: true, reason: null });
  assert.equal(list.interval, 30);

  const moved = await asAdmin(host, 'POST', `/rules/${chain.id}/to-deconz`, {});
  assert.equal(moved.status, 200, JSON.stringify(moved.json));
  const rule = moved.json.rule;
  assert.equal(rule.source, 'deconz');
  assert.equal(rule.gateway_id, h.id);
  assert.equal(rule.name, 'Wintergarten Licht…', 'a deCONZ rule has at most 20 characters');
  assert.deepEqual(rule.definition, {
    triggers: [{ kind: 'motion', resourceId: res(h, 'Bewegungsmelder'), event: 'detected' }],
    actions: [{ kind: 'group', resourceId: res(h, 'Wintergarten'), set: { on: true, bri: 60 } }],
    timeWindow: { from: '18:00', to: '23:30' },
    delay: { minutes: 2, onRetrigger: 'reset' },
  });
  assert.ok(rule.deconz_rule_id, 'the objects are on deCONZ');
  const left = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json.rules;
  assert.equal(left.length, 0, 'the chain on the server is gone');
}));

test('„Auf deCONZ verlegen" refused with why: devices elsewhere, "seit", two triggers, a step deCONZ cannot do, started by another chain', () => withHost({ gateways: [house()] }, async (host) => {
  const h = await connected(host);
  await host.gc.db.run(`INSERT INTO resources (gateway_id, deconz_id, deconz_type, uniqueid, kind, name, capabilities_json, state_json)
    VALUES (0, ?, 'z2m', ?, 'light', 'Kellerlicht', ?, '{"on":false}')`, [`z2m:${Z2M.replace(/:/g, '')}`, Z2M, JSON.stringify({ source: 'z2m', gateway_id: 7 })]);
  const z2m = (await host.gc.db.get("SELECT id FROM resources WHERE deconz_type = 'z2m'")).row.id;
  const on = (id) => ({ kind: 'action', resourceId: id, set: { on: true } });
  const lamp = res(h, 'Lampe Wintergarten 1');
  const make = async (name, d) => { const x = await postServer(host, name, d); assert.equal(x.status, 200, JSON.stringify(x.json)); return x.json.rule; };
  const a = await make('elsewhere', SERVER(h, [on(z2m)]));
  const b = await make('for', SERVER(h, [on(lamp)], { triggers: [{ kind: 'motion', resourceId: res(h, 'Bewegungsmelder'), event: 'detected', for: 2 }] }));
  const c = await make('two', SERVER(h, [on(lamp)], { triggers: [{ kind: 'motion', resourceId: res(h, 'Bewegungsmelder'), event: 'detected' }, { kind: 'time', at: '07:00' }] }));
  const d = await make('wait', SERVER(h, [{ kind: 'wait', seconds: 90 }, on(lamp)]));
  const e = await make('started', SERVER(h, [on(lamp)]));
  await make('starter', { version: 2, triggers: [{ kind: 'time', at: '06:00' }], conditions: { mode: 'all', list: [] }, steps: [{ kind: 'chain', ruleId: e.id }], retrigger: 'restart' });
  const list = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json.rules;
  const why = (x) => list.find((y) => y.id === x.id).deconz;
  assert.deepEqual([a, b, c, d, e].map((x) => why(x).reason), ['devices', 'trigger', 'triggers', 'steps', 'used']);
  assert.ok([a, b, c, d, e].every((x) => why(x).movable === false));
  assert.equal(list.find((y) => y.name === 'starter').deconz, undefined, 'no deCONZ trigger, no hint');
  const r = await asAdmin(host, 'POST', `/rules/${b.id}/to-deconz`, {});
  assert.equal(r.status, 400);
  assert.equal(r.json.detail, 'move_trigger');
  assert.ok((await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json.rules.some((x) => x.id === b.id), 'stays on the server');
}));

test('„Was ist passiert?" of a deCONZ rule: received → rule → lamp answers; the next press without an answer; long silence; only the chain\'s devices', () => {
  const now = Date.now();
  const at = (ms) => new Date(now - ms).toISOString();
  const r = radio(() => [
    { t: at(5 * 3600e3), kind: 'state', ieee: SWITCH, value: { lowbattery: false } },
    { t: at(600e3), kind: 'trigger', ieee: SWITCH, value: { buttonevent: 1002 } },
    { t: at(600e3 - 1000), kind: 'rule', rule: 'RULE', value: { name: 'GC', count: 4 } },
    { t: at(600e3 - 400), kind: 'state', ieee: LAMP1, value: { on: true } },
    { t: at(300e3), kind: 'trigger', ieee: SWITCH, value: { buttonevent: 1002 } },
    { t: at(300e3 - 100), kind: 'trigger', ieee: SWITCH, value: { buttonevent: 1002 } },
    { t: at(300e3 - 1000), kind: 'rule', rule: 'RULE', value: { name: 'GC', count: 5 } },
    { t: at(20 * 60e3), kind: 'state', ieee: LAMP1, value: { on: false } },
    { t: at(200e3), kind: 'trigger', ieee: MOTION, value: { presence: true } },
  ].sort((x, y) => Date.parse(x.t) - Date.parse(y.t)));
  return withHost({ gateways: [house()], gatecontrol: '1.359.0', radio: r.radio }, async (host) => {
    const h = await connected(host);
    const made = await asAdmin(host, 'POST', '/rules', { gateway_id: h.id, name: 'Küche', definition: {
      triggers: [{ kind: 'button', resourceId: res(h, 'Schalter Küche'), button: 1, action: 'short' }],
      actions: [{ kind: 'light', resourceId: res(h, 'Lampe Wintergarten 1'), set: { on: true } }] } });
    assert.equal(made.status, 200, JSON.stringify(made.json));
    const rule = made.json.rule;
    // the rule events name deCONZ's rule id
    await host.gc.db.run('UPDATE rules SET deconz_rule_id = ? WHERE id = ?', ['RULE', rule.id]);
    const list = (await host.request({ path: '/rules', query: { gateway_id: String(h.id) }, user: ADMIN })).json;
    assert.equal(list.what_happened, true);

    const tl = (await asAdmin(host, 'GET', `/rules/${rule.id}/timeline`)).json.timeline;
    assert.equal(tl.available, true);
    assert.equal(tl.zigbee, true);
    assert.deepEqual(tl.gateways.map((g) => [g.id, g.name, g.online, g.error]), [[7, 'Pi Keller', true, null]]);
    assert.deepEqual(r.calls[0].ieee.sort(), [LAMP1, SWITCH].sort(), 'only the chain\'s devices');
    assert.equal(r.calls[0].actorId, ADMIN.id);
    assert.equal(r.calls[1].ieee, undefined, 'the rule counter has no device');
    assert.equal(tl.episodes.length, 2, 'the double report of one press is one');
    const [second, first] = tl.episodes;
    assert.equal(first.verdict, 'ok');
    assert.deepEqual(first.items.map((x) => x.k), ['trigger', 'rule', 'state']);
    assert.equal(first.items[2].ms, 400, 'Δ from the press: 0,4 s');
    assert.equal(second.verdict, 'noack');
    assert.deepEqual(second.items.map((x) => x.k), ['trigger', 'rule', 'noack']);
    assert.equal(second.items[2].last, at(600e3 - 400), 'last seen: the answer before');
    assert.deepEqual(tl.gaps.map((g) => g.mac), [SWITCH], 'over two hours nothing from the switch before the press');
    const sw = tl.devices.find((d) => d.mac === SWITCH);
    assert.equal(sw.role, 'trigger');
    // only administrators
    assert.equal((await asPortal(host, ADA, 'GET', `/rules/${rule.id}/timeline`)).status, 403);
  });
});

test('„Was ist passiert?" of a chain on the server: the chain sees the motion 28 s later (late); without an answer of the gateway its error', () => {
  const now = Date.now();
  const at = (ms) => new Date(now - ms).toISOString();
  const r = radio(() => [
    { t: at(120e3), kind: 'trigger', ieee: MOTION, value: { presence: true } },
    { t: at(92e3 - 300), kind: 'state', ieee: LAMP1, value: { on: true } },
    { t: at(60e3), kind: 'trigger', ieee: MOTION, value: { presence: false } },
  ]);
  return withHost({ gateways: [house()], gatecontrol: '1.359.0', radio: r.radio }, async (host) => {
    const h = await connected(host);
    const chain = (await postServer(host, 'Wintergarten', SERVER(h, [{ kind: 'action', resourceId: res(h, 'Lampe Wintergarten 1'), set: { on: true } }]))).json.rule;
    await host.gc.db.run(`INSERT INTO rule_runs (gateway_id, rule_id, uid, epoch, seq, started_at, finished_at, result, detail_json)
      VALUES (0, ?, 'e:1', 'e', 1, ?, ?, 'ok', '{}')`, [chain.id, at(92e3), at(92e3 - 100)]);
    const tl = (await asAdmin(host, 'GET', `/rules/${chain.id}/timeline`)).json.timeline;
    assert.equal(tl.place, 'server');
    assert.equal(tl.episodes.length, 1, 'motion ended is not what the chain waits for');
    const ep = tl.episodes[0];
    assert.equal(ep.verdict, 'late');
    assert.deepEqual(ep.items.map((x) => x.k), ['trigger', 'run', 'state']);
    assert.equal(ep.items[1].ms, 28000);
    const list = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json;
    assert.equal(list.rules[0].deconz.movable, true);
  });
});

test('„Was ist passiert?" names a gateway that cannot answer; without gc.radio.events there is no timeline (feature test)', async () => {
  const err = Object.assign(new Error('old'), { code: 'ERR_RADIO_NOT_RUNNING', reason: 'gateway_unsupported' });
  await withHost({ gateways: [house()], gatecontrol: '1.359.0', radio: radio([], { fail: err }).radio }, async (host) => {
    const h = await connected(host);
    const chain = (await postServer(host, 'W', SERVER(h, [{ kind: 'action', resourceId: res(h, 'Lampe Wintergarten 1'), set: { on: true } }]))).json.rule;
    const tl = (await asAdmin(host, 'GET', `/rules/${chain.id}/timeline`)).json.timeline;
    assert.equal(tl.gateways[0].error, 'old');
    assert.deepEqual(tl.episodes, []);
  });
  await withHost({ gateways: [house()], radio: radio(null).radio }, async (host) => {
    const h = await connected(host);
    const chain = (await postServer(host, 'W', SERVER(h, [{ kind: 'action', resourceId: res(h, 'Lampe Wintergarten 1'), set: { on: true } }]))).json.rule;
    const list = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json;
    assert.equal(list.what_happened, false);
    const tl = (await asAdmin(host, 'GET', `/rules/${chain.id}/timeline`)).json.timeline;
    assert.equal(tl.available, false);
  });
});

test('helpers: IEEE spellings, short names, waits, what a trigger report fits', () => {
  assert.equal(zigdiag.macOf('00:17:88:01:0A:0B:0C:01-0b'), LAMP1);
  assert.equal(zigdiag.macOf('0x00178801' + '0a0b0c01'), LAMP1);
  assert.equal(zigdiag.macOf('p1'), null);
  assert.equal(zigdiag.shortName('Küche'), 'Küche');
  assert.equal(zigdiag.shortName('Wintergarten Licht bei Bewegung'), 'Wintergarten Licht…');
  assert.ok(zigdiag.shortName('Abcdefghijklmnopqrstuvwxyz').length <= 20);
  assert.equal(zigdiag.waitOf({ delay: { minutes: 3 } }), 180);
  assert.equal(zigdiag.waitOf({ version: 2, steps: [{ kind: 'wait', seconds: 5 }, { kind: 'action' }, { kind: 'wait', seconds: 50 }] }), 5);
  assert.equal(zigdiag.fits({ kind: 'motion', event: 'detected' }, { presence: true }), true);
  assert.equal(zigdiag.fits({ kind: 'motion', event: 'detected' }, { presence: false }), false);
  assert.equal(zigdiag.fits({ kind: 'contact', event: 'closed' }, { open: false }), true);
  assert.equal(zigdiag.fits({ kind: 'button' }, { buttonevent: 1002 }), true);
});
