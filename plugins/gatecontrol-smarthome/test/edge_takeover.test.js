'use strict';

// Since 1.28.0: Shelly and Tasmota that turn up at the gateway's MQTT broker are taken over by themselves — also with an
// account made by hand in GateControl's tab MQTT (the user's case: Tasmota 16, standard build without mDNS, Topic =
// account, Full Topic tasmota/%topic%/%prefix%/) — and "Gerät hinzufügen" finds devices without mDNS (the gateway's
// neighbours). A device removed in the plugin does not come back unasked.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const normalize = require('../edge/normalize');
const { createHost, hostError } = require('../../../tools/testing/mock-host');
const { DIR, ADMIN, USERS } = require('./helpers');

const ENTRY = path.join(__dirname, '..', 'edge', 'index.js');
const LAN = { eth0: [{ address: '192.168.1.23', netmask: '255.255.255.0', family: 'IPv4', internal: false }] };

// Tasmota 16.0.0 answering Status 0 (one message on stat/STATUS0)
const STATUS0 = {
  Status: { Module: 1, DeviceName: 'Sonoff Basic', FriendlyName: ['Steckdose Flur'], Topic: 'steckdose1', ButtonTopic: '0', Power: '0', PowerOnState: 3 },
  StatusPRM: { Baudrate: 115200 },
  StatusFWR: { Version: '16.0.0(release-tasmota)', BuildDateTime: '2026-11-01T10:00:00' },
  StatusNET: { Hostname: 'tasmota-A1B2C3-0451', IPAddress: '192.168.1.63', Gateway: '192.168.1.1', Mac: '24:A1:60:A1:B2:C3' },
  StatusMQT: { MqttHost: '192.168.1.23', MqttPort: 1883, MqttClient: 'DVES_A1B2C3', MqttUser: 'steckdose1' },
  StatusSTS: { Time: '2026-12-16T10:00:00', POWER: 'ON' },
};

// ─── what a device says about itself ───

test('normalize: Tasmota Status 0 (one message or split), Shelly GetDeviceInfo and its address', () => {
  const r = normalize.parse('tasmota/steckdose1/stat/STATUS0', JSON.stringify(STATUS0));
  assert.deepEqual(r.patch.info, { name: 'Steckdose Flur', deviceName: 'Sonoff Basic', model: 'Sonoff Basic', id: 'steckdose1', firmware: '16.0.0(release-tasmota)', ip: '192.168.1.63', mac: '24:A1:60:A1:B2:C3' });
  assert.deepEqual(r.patch.tasmota, { power: { 1: true } }, 'the state in Status 0 counts too');
  // older Tasmota: Status 0 split into STATUS, STATUS2, STATUS5
  assert.deepEqual(normalize.parse('tasmota/t2/stat/STATUS', JSON.stringify({ Status: STATUS0.Status })).patch.info.name, 'Steckdose Flur');
  assert.deepEqual(normalize.parse('tasmota/t2/stat/STATUS5', JSON.stringify({ StatusNET: STATUS0.StatusNET })).patch.info, { ip: '192.168.1.63', mac: '24:A1:60:A1:B2:C3' });
  assert.equal(normalize.parse('tasmota/t2/stat/STATUS0', JSON.stringify({ StatusPRM: {} })), null);
  // Shelly Gen2+: the answer to Shelly.GetDeviceInfo, our own request is none of ours
  const g = normalize.parse('shellies/flur/gcinfo/rpc', JSON.stringify({ id: 1, src: 'shellyplus1-aabbcc', dst: 'shellies/flur/gcinfo', result: { name: 'Licht Flur', id: 'shellyplus1-aabbcc', mac: 'AABBCC001122', model: 'SNSW-001X16EU', gen: 2, ver: '1.4.4', app: 'Plus1' } }));
  assert.deepEqual(g, { base: 'shellies/flur', family: 'shelly2', patch: { info: { name: 'Licht Flur', id: 'shellyplus1-aabbcc', mac: 'AABBCC001122', model: 'Plus1', firmware: '1.4.4', gen: 2 } } });
  assert.equal(normalize.parse('shellies/flur/rpc', JSON.stringify({ id: 1, src: 'shellies/flur/gcinfo', method: 'Shelly.GetDeviceInfo' })), null);
  const full = normalize.parse('shellies/flur/events/rpc', JSON.stringify({ src: 'shellyplus1-aabbcc', method: 'NotifyFullStatus', params: { wifi: { sta_ip: '192.168.1.70', status: 'got ip' }, 'switch:0': { output: true } } }));
  assert.equal(full.patch.info.ip, '192.168.1.70');
});

// ─── the edge part ───

function load({ request, neighbors } = {}) {
  delete require.cache[require.resolve(ENTRY)];
  const part = require(ENTRY);
  part._test.hooks.interfaces = () => LAN;
  const handlers = new Map();
  const listeners = [];
  const events = [];
  const published = [];
  const subs = [];
  const state = { config: null };
  const gc = Object.freeze({
    id: 'gatecontrol-smarthome',
    version: '1.28.0',
    handle: (m, fn) => handlers.set(m, fn),
    emit: (name, data) => events.push({ name, data: JSON.parse(JSON.stringify(data)) }),
    config: () => state.config,
    onConfig: (fn) => listeners.push(fn),
    log: Object.freeze({ info: () => {}, warn: () => {}, error: () => {} }),
    store: Object.freeze({ get: async () => null, set: async () => {}, delete: async () => {} }),
    lan: Object.freeze({
      http: Object.freeze({ request: request || (async () => { throw Object.assign(new Error('x'), { code: 'net_error' }); }) }),
      mdns: Object.freeze({ browse: async () => ({ stop: async () => {} }) }),
      ...(neighbors ? { neighbors } : {}),
    }),
    mqtt: Object.freeze({
      subscribe: async (topic, fn) => { const s = { topic, fn, on: true }; subs.push(s); return { unsubscribe: async () => { s.on = false; } }; },
      publish: async (topic, payload) => { published.push({ topic, payload: String(payload) }); },
    }),
  });
  return {
    part, gc, events, published,
    async call(method, params) { return JSON.parse(JSON.stringify(await handlers.get(method)(params === undefined ? null : params, gc))); },
    configure(data) { state.config = data; for (const fn of listeners) fn(data, gc); },
    deliver(topic, payload, retain = false) {
      for (const s of subs) if (s.on && topic.startsWith(s.topic.replace(/#$/, ''))) s.fn(topic, Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload)), { retain, qos: 0 });
    },
  };
}
const tick = () => new Promise((r) => setImmediate(r));
const seen = (e) => e.events.filter((x) => x.name === 'seen').flatMap((x) => x.data.devices);

test('edge: a Tasmota with a hand-made account (Full Topic tasmota/%topic%/%prefix%/) is asked once and reported to be taken over', async () => {
  const e = load();
  e.part.start(e.gc);
  try {
    await tick();
    e.deliver('tasmota/steckdose1/tele/LWT', 'Online', true);
    e.part._test.flush();
    assert.deepEqual(seen(e), [], 'not before the server part sent its list');
    e.configure({ devices: [{ base: 'tasmota/truhe', family: 'tasmota' }] });
    await tick();
    e.published.length = 0;
    // a retained "Online" alone: asked what it is, but not reported (it may be gone for long)
    e.deliver('tasmota/steckdose1/tele/LWT', 'Online', true);
    assert.deepEqual(e.published, [{ topic: 'tasmota/steckdose1/cmnd/STATUS', payload: '0' }]);
    e.part._test.flush();
    assert.deepEqual(seen(e), []);
    // it answers (live): reported with its own name, once
    e.deliver('tasmota/steckdose1/stat/STATUS0', STATUS0);
    e.deliver('tasmota/steckdose1/tele/STATE', { POWER: 'ON' });
    e.part._test.flush();
    e.part._test.flush();
    assert.deepEqual(seen(e), [{ base: 'tasmota/steckdose1', family: 'tasmota', name: 'Steckdose Flur', model: 'Sonoff Basic', firmware: '16.0.0(release-tasmota)', ip: '192.168.1.63', mac: '24:A1:60:A1:B2:C3', id: 'steckdose1' }]);
    assert.equal(e.published.length, 1, 'asked only once');
    assert.deepEqual((await e.call('seen')).devices.map((d) => d.base), ['tasmota/steckdose1'], 'the server part may ask after a restart');
    // the server part took it over: no longer unknown, its states go out
    e.configure({ devices: [{ base: 'tasmota/truhe', family: 'tasmota' }, { base: 'tasmota/steckdose1', family: 'tasmota' }] });
    await tick();
    assert.deepEqual((await e.call('seen')).devices, []);
    e.deliver('tasmota/steckdose1/stat/POWER', 'OFF');
    e.part._test.flush();
    const states = e.events.filter((x) => x.name === 'states').flatMap((x) => x.data.devices);
    assert.deepEqual(states.find((d) => d.base === 'tasmota/steckdose1').ch, { 'switch:0': { on: false } });
  } finally { e.part.stop(e.gc); }
});

test('edge: a Shelly Gen2 at the broker is asked with Shelly.GetDeviceInfo; a configured device never', async () => {
  const e = load();
  e.part.start(e.gc);
  try {
    await tick();
    e.configure({ devices: [{ base: 'shellies/kueche', family: 'shelly2' }] });
    await tick();
    e.published.length = 0;
    e.deliver('shellies/kueche/online', 'true');
    assert.deepEqual(e.published, [], 'configured: nothing asked');
    e.deliver('shellies/flur/online', 'true');
    await tick();
    assert.deepEqual(e.published.map((m) => m.topic), ['shellies/flur/rpc', 'shellies/flur/command']);
    assert.deepEqual(JSON.parse(e.published[0].payload), { id: 1, src: 'shellies/flur/gcinfo', method: 'Shelly.GetDeviceInfo' });
    e.part._test.flush();
    assert.deepEqual(seen(e), [], 'which Shelly it is is not known yet');
    e.deliver('shellies/flur/gcinfo/rpc', { id: 1, src: 'shellyplus1-aabbcc', result: { name: null, id: 'shellyplus1-aabbcc', mac: 'AABBCC001122', gen: 2, ver: '1.4.4', app: 'Plus1' } });
    e.part._test.flush();
    assert.deepEqual(seen(e), [{ base: 'shellies/flur', family: 'shelly2', model: 'Plus1', firmware: '1.4.4', mac: 'AABBCC001122', id: 'shellyplus1-aabbcc' }]);
  } finally { e.part.stop(e.gc); }
});

test('edge: "Gerät hinzufügen" also probes the gateway\'s neighbours (no mDNS) — private, not its own, slowly, not twice', async () => {
  const asked = [];
  const request = async (o) => {
    const u = new URL(o.url);
    asked.push({ ip: u.hostname, path: u.pathname + u.search, timeoutMs: o.timeoutMs });
    const json = (status, body) => ({ status, headers: {}, text: () => JSON.stringify(body) });
    if (u.hostname === '192.168.1.63') return u.pathname === '/shelly' ? json(404, {}) : json(200, STATUS0);
    throw Object.assign(new Error('x'), { code: 'net_error' });
  };
  const neighbors = async () => [{ ip: '192.168.1.63', mac: '24:a1:60:a1:b2:c3' }, { ip: '192.168.1.23', mac: 'x' }, { ip: '8.8.8.8', mac: 'x' }, { ip: '192.168.1.80', mac: 'x' }];
  const e = load({ request, neighbors });
  e.part.start(e.gc);
  try {
    await tick();
    const r = await e.call('discover');
    assert.equal(r.scanning, true);
    for (let i = 0; i < 100 && (e.part._test.st.probing || e.part._test.st.scanning); i++) await new Promise((x) => setTimeout(x, 50));
    assert.deepEqual([...new Set(asked.map((a) => a.ip))], ['192.168.1.63', '192.168.1.80'], 'not the gateway itself, never a public address');
    assert.ok(asked.every((a) => a.timeoutMs === 2500));
    const found = e.events.filter((x) => x.name === 'found').flatMap((x) => x.data.devices);
    assert.deepEqual(found.map((d) => [d.ip, d.family, d.name]), [['192.168.1.63', 'tasmota', 'Steckdose Flur']]);
    const again = await e.call('discover');
    assert.deepEqual(again.devices.map((d) => d.ip), ['192.168.1.63']);
    await tick();
    assert.equal(asked.filter((a) => a.ip === '192.168.1.80').length, 1, 'a neighbour is probed at most every 30 minutes');
  } finally { e.part.stop(e.gc); }
});

test('edge: an older gateway without gc.lan.neighbors — the search works as before', async () => {
  const e = load();
  e.part.start(e.gc);
  try {
    await tick();
    const r = await e.call('discover');
    assert.deepEqual(r.devices, []);
  } finally { e.part.stop(e.gc); }
});

// ─── the server part ───

const GW = { id: 7, name: 'Pi Keller', state: 'running', version: '1.65.1' };
const SEEN_TASMOTA = { base: 'tasmota/steckdose1', family: 'tasmota', name: 'Steckdose Flur', model: 'Sonoff Basic', firmware: '16.0.0(release-tasmota)', ip: '192.168.1.63', mac: '24:A1:60:A1:B2:C3', id: 'steckdose1' };

async function withEdge(fn) {
  const edge = { calls: [], seen: [], scanning: false };
  const call = async (gatewayId, method, params) => {
    edge.calls.push({ gatewayId, method, params });
    if (method === 'info') return { version: '1.28.0', mqtt: 'ok', lan: ['192.168.1.23'] };
    if (method === 'seen') return { devices: edge.seen };
    if (method === 'discover') return { devices: [], scanning: edge.scanning };
    if (method === 'setup' || method === 'probe' || method === 'command') return { ok: true, sent: 1 };
    throw hostError('edge_error', `unknown_method: unknown method ${method}`);
  };
  const host = await createHost(DIR, { users: USERS, gatecontrol: '1.228.1', edge: { gateways: [GW], call } });
  try {
    await host.start();
    await fn(host, edge);
  } finally {
    await host.stop();
    await host.close();
  }
}
const admin = (host, method, p, body) => {
  const [pathOnly, qs] = String(p).split('?');
  return host.request({ method, path: pathOnly, query: Object.fromEntries(new URLSearchParams(qs || '')), body: body === undefined ? null : body, user: ADMIN });
};
const devices = async (host) => (await admin(host, 'GET', '/edge/devices?gateway_id=7')).json.devices;

test('server: the user\'s Tasmota (hand-made account) is taken over — own name, area "Neu", no account of the plugin, the page says so', () => withEdge(async (host) => {
  await host.edgeEvent(7, 'seen', { devices: [SEEN_TASMOTA] });
  let list = await devices(host);
  assert.equal(list.length, 1);
  const d = list[0];
  assert.deepEqual([d.name, d.area, d.family, d.base, d.prefix, d.username, d.configured, d.ip, d.model], ['Steckdose Flur', 'Neu', 'tasmota', 'tasmota/steckdose1', 'steckdose1', null, true, '192.168.1.63', 'Sonoff Basic']);
  assert.ok(d.config.adopted, 'marked as taken over');
  assert.deepEqual(host.edgeConfigs.get(7).devices, [{ base: 'tasmota/steckdose1', family: 'tasmota' }], 'the gateway reports its states from now on');
  // its report makes the resources as for every device (switch, power …)
  await host.edgeEvent(7, 'states', { devices: [{ base: 'tasmota/steckdose1', family: 'tasmota', online: true, seenAt: new Date().toISOString(), ch: { 'switch:0': { on: true, power: 12 } }, sensor: {}, info: {}, drop: [] }] });
  list = await devices(host);
  assert.deepEqual(list[0].resources.map((r) => [r.kind, r.name, r.area, r.state.on]), [['plug', 'Steckdose Flur', 'Neu', true]]);
  // "n Gerät(e) neu übernommen"
  let a = await admin(host, 'GET', '/edge/adopted?gateway_id=7');
  assert.deepEqual(a.json.devices.map((x) => [x.name, x.area]), [['Steckdose Flur', 'Neu']]);
  await admin(host, 'POST', '/edge/adopted/ack', { gateway_id: 7 });
  a = await admin(host, 'GET', '/edge/adopted?gateway_id=7');
  assert.deepEqual(a.json.devices, []);
  // the same device again: no second one
  await host.edgeEvent(7, 'seen', { devices: [SEEN_TASMOTA] });
  assert.equal((await devices(host)).length, 1);
  // the plugin never made an account for it
  assert.deepEqual(await host.gc.mqtt.accounts.list(7), []);
}));

test('server: removed in the plugin → not taken over again (also under another topic, same MAC); "Wieder aufnehmen" brings it back', () => withEdge(async (host, edge) => {
  await host.edgeEvent(7, 'seen', { devices: [SEEN_TASMOTA] });
  const id = (await devices(host))[0].id;
  const del = await admin(host, 'DELETE', `/edge/devices/${id}`);
  assert.equal(del.status, 200);
  assert.equal(host.settings['edge.orphans'], undefined, 'an account the plugin did not make is not touched');
  await host.edgeEvent(7, 'seen', { devices: [SEEN_TASMOTA, { ...SEEN_TASMOTA, base: 'tasmota/anders', mac: '24a160a1b2c3' }] });
  assert.deepEqual(await devices(host), [], 'not unasked');
  const ign = await admin(host, 'GET', '/edge/ignored?gateway_id=7');
  assert.deepEqual(ign.json.devices.map((x) => [x.name, x.base]), [['Steckdose Flur', 'tasmota/steckdose1']]);
  edge.seen = [SEEN_TASMOTA];
  const back = await admin(host, 'POST', '/edge/ignored/restore', { gateway_id: 7, base: 'tasmota/steckdose1' });
  assert.equal(back.json.removed, 1);
  assert.equal(back.json.added.length, 1, 'asked the gateway at once');
  assert.ok(edge.calls.some((c) => c.method === 'seen'));
  assert.deepEqual((await admin(host, 'GET', '/edge/ignored?gateway_id=7')).json.devices, []);
  assert.equal((await devices(host))[0].name, 'Steckdose Flur');
  assert.equal((await admin(host, 'POST', '/edge/ignored/restore', { gateway_id: 7, base: 'nope' })).status, 400);
}));

test('server: what is not taken over — set up already (topic or MAC), broken entries; a restart asks the gateway', () => withEdge(async (host, edge) => {
  await host.edgeEvent(7, 'seen', { devices: [
    { base: 'zigbee2mqtt/0x00158d0001a2b3c4', family: 'tasmota' },
    { base: 'tasmota/x1', family: 'shelly2' },
    { base: 'shellies/y1', family: null },
    { base: 'shellies/../x', family: 'shelly2' },
    null, 'kaputt',
  ] });
  assert.deepEqual(await devices(host), []);
  await host.edgeEvent(7, 'seen', { devices: [{ base: 'shellies/flur', family: 'shelly2', mac: 'AABBCC001122', id: 'shellyplus1-aabbcc' }] });
  let list = await devices(host);
  assert.deepEqual(list.map((d) => [d.name, d.family]), [['shellyplus1-aabbcc', 'shelly2']], 'without a name: its id');
  await host.edgeEvent(7, 'seen', { devices: [{ base: 'shellies/flur-neu', family: 'shelly2', mac: 'aa:bb:cc:00:11:22' }] });
  assert.equal((await devices(host)).length, 1, 'the same MAC under another topic: set up already');
  edge.seen = [{ ...SEEN_TASMOTA, name: 'Steckdose\u0000Flur' }];
  await host.edgeEvent(7, '$online', {});
  list = await devices(host);
  assert.deepEqual(list.map((d) => d.name).sort(), ['Steckdose Flur', 'shellyplus1-aabbcc'], 'pulled after $online, the name cleaned');
  edge.scanning = true;
  const f = await admin(host, 'GET', '/edge/found?gateway_id=7&ask=1');
  assert.equal(f.json.scanning, true, 'the page asks again while the gateway still probes');
}));
