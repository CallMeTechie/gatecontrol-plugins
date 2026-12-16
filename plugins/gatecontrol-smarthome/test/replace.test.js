'use strict';

// "Gateway ersetzen" (1.26.0, server/replace.js): a Zigbee gateway hands everything over to a new one — pairing over
// the IEEE id, the old row keeps its id (name, owners, area, kind, chains, heating), deCONZ ids that collide, groups
// anew at the new deCONZ (a group of the plugin with zigbee2mqtt), chains to the new deCONZ or to the server, the end
// (keep / remove the late ones), undo, and when the page proposes it (over two days unreachable).

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { fakeDeconz, withHost, asAdmin, asPortal, ADA, BOB, ADMIN } = require('./helpers');
const replace = require('../server/replace');
const store = require('../server/store');
const zigbee = require('../server/zigbee');
const radio = require('../server/radio');

const IEEE = { decke: '00:17:88:01:00:00:00:01', steh: '00:17:88:01:00:00:00:02', bewegung: '00:15:8d:00:00:00:00:03', fenster: '00:15:8d:00:00:00:00:04' };
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** The old Phoscon: two lamps (in group "Wohnzimmer" with a scene), a motion sensor, a window contact. */
function oldGateway() {
  return fakeDeconz({
    lights: {
      1: { name: 'Deckenlampe', type: 'Extended color light', uniqueid: `${IEEE.decke}-0b`, state: { on: false, bri: 100, reachable: true } },
      2: { name: 'Stehlampe', type: 'Color temperature light', uniqueid: `${IEEE.steh}-0b`, state: { on: true, bri: 200, ct: 300, reachable: true } },
    },
    groups: { 5: { name: 'Wohnzimmer', lights: ['1', '2'], state: { any_on: true }, scenes: [{ id: '1', name: 'Abend' }] } },
    sensors: {
      7: { name: 'Bewegung Flur', type: 'ZHAPresence', uniqueid: `${IEEE.bewegung}-01-0406`, state: { presence: false } },
      8: { name: 'Fenster Keller', type: 'ZHAOpenClose', uniqueid: `${IEEE.fenster}-01-0006`, state: { open: false } },
    },
  });
}

/** The new deCONZ: empty at first; devices turn up there with NEW ids (as after pairing anew). */
function newGateway() {
  return fakeDeconz({ key: 'KEY7654321', lights: {}, groups: {}, sensors: {} });
}

async function connect(host, index, name, key) {
  const r = await asAdmin(host, 'POST', '/gateways', { name, target_index: index, apiKey: key });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  await asAdmin(host, 'POST', `/gateways/${r.json.gateway.id}/sync`);
  return r.json.gateway.id;
}

const rows = async (host, gid) => (await host.request({ path: '/resources', query: { gateway_id: String(gid) }, user: ADMIN })).json.resources;
const byName = (list, n) => list.find((r) => r.name === n);
const resById = async (host, id) => store.getResource(host.gc, id);

/** Old gateway set up (owners, area, a rule, a chain on the server, a heating offset), then silent for three days. */
async function setUp(host, oldGw) {
  const oldId = await connect(host, 0, 'Phoscon-Gateway', 'KEY1234567');
  const res = await rows(host, oldId);
  const decke = byName(res, 'Deckenlampe');
  const bewegung = byName(res, 'Bewegung Flur');
  const fenster = byName(res, 'Fenster Keller');
  const wohnzimmer = byName(res, 'Wohnzimmer');
  assert.deepEqual(wohnzimmer.capabilities.members, [`${IEEE.decke}-0b`, `${IEEE.steh}-0b`], 'a group keeps its lamps');
  await asAdmin(host, 'PUT', `/resources/${decke.id}/owners`, { userIds: [ADA.id] });
  await asAdmin(host, 'PUT', `/resources/${decke.id}`, { area: 'Wohnzimmer' });
  await asAdmin(host, 'PUT', `/resources/${wohnzimmer.id}/owners`, { userIds: [BOB.id] });
  const rule = await asAdmin(host, 'POST', '/rules', { gateway_id: oldId, name: 'Flur',
    definition: { triggers: [{ kind: 'motion', resourceId: bewegung.id, event: 'detected' }], actions: [{ kind: 'light', resourceId: decke.id, set: { on: true } }] } });
  assert.equal(rule.status, 200, JSON.stringify(rule.json));
  const chain = await asAdmin(host, 'POST', '/rules', { source: 'server', name: 'Fenster',
    definition: { version: 2, triggers: [{ kind: 'contact', resourceId: fenster.id, event: 'open' }], conditions: { mode: 'all', list: [] }, steps: [{ kind: 'action', resourceId: decke.id, set: { on: false } }], retrigger: 'restart' } });
  assert.equal(chain.status, 200, JSON.stringify(chain.json));
  oldGw.down = true;
  await host.gc.db.run("UPDATE gateways SET last_seen_at = datetime('now', '-3 days') WHERE id = ?", [oldId]);
  return { oldId, decke, bewegung, fenster, wohnzimmer, ruleId: rule.json.rule.id, chainId: chain.json.rule.id };
}

describe('pairing and the proposal (pure)', () => {
  it('pairUp: the same uniqueid first, then the same kind / reading, then the class; endpoints in order', () => {
    const o = (id, uniqueid, kind, reading, ch) => ({ id, uniqueid, kind, capabilities: { ...(reading ? { reading } : {}), ...(ch ? { channel_no: ch } : {}) } });
    const olds = [
      o(1, '00:11:22:33:44:55:66:77-0b', 'light'), o(2, '00:11:22:33:44:55:66:77-0c', 'light'),
      o(3, 'aa:bb:cc:dd:ee:ff:00:11-01-0406', 'sensor', 'presence'), o(4, 'aa:bb:cc:dd:ee:ff:00:11-02-0402', 'sensor', 'temperature'),
      o(5, '01:01:01:01:01:01:01:01-01', 'plug'), o(6, null, 'light'),
    ];
    const news = [
      // zigbee2mqtt: one device with two channels, one sensor with temperature, a light where a plug was
      o(11, '00:11:22:33:44:55:66:77', 'relay', null, 2), o(10, '00:11:22:33:44:55:66:77', 'light', null, 1),
      o(12, 'aa:bb:cc:dd:ee:ff:00:11', 'sensor', 'temperature'), o(13, '01:01:01:01:01:01:01:01', 'light'), o(14, '99:99:99:99:99:99:99:99', 'light'),
    ];
    const pairs = replace.pairUp(olds, news).map(([a, b]) => [a.id, b.id]).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(pairs, [[1, 10], [2, 11], [4, 12], [5, 13]]);
    // deCONZ ↔ deCONZ: the exact uniqueid wins over the order
    const exact = replace.pairUp([o(1, '00:11:22:33:44:55:66:77-0b', 'light'), o(2, '00:11:22:33:44:55:66:77-0c', 'light')],
      [o(20, '00:11:22:33:44:55:66:77-0c', 'light'), o(21, '00:11:22:33:44:55:66:77-0b', 'light')]).map(([a, b]) => [a.id, b.id]);
    assert.deepEqual(exact.sort(), [[1, 21], [2, 20]]);
    assert.equal(replace.ieeeOf('00:17:88:01:00:BD:C7:B9-0b-0006'), '00:17:88:01:00:bd:c7:b9');
    assert.equal(replace.ieeeOf('p1'), null);
  });

  it('suggestion: only over two days unreachable, a new gateway that answers and came after it', () => {
    const now = Date.parse('2026-12-15T12:00:00Z');
    const old = (h) => ({ key: 'd:1', kind: 'deconz', name: 'Phoscon-Gateway', enabled: true, lastSeen: now - h * HOUR, since: now - 400 * DAY });
    const fresh = { key: 'd:2', kind: 'deconz', name: 'Raspberry Pi', enabled: true, lastSeen: now - 60 * 1000, since: now - DAY };
    assert.equal(replace.suggestion([old(47), fresh], new Set(), now), null, '47 hours: not yet');
    assert.equal(replace.suggestion([old(48), fresh], new Set(), now), null, 'exactly two days: not yet');
    const s = replace.suggestion([old(49), fresh], new Set(), now);
    assert.deepEqual(s, { old: { key: 'd:1', name: 'Phoscon-Gateway' }, new: { key: 'd:2', name: 'Raspberry Pi', kind: 'deconz' }, days: 2 });
    assert.equal(replace.suggestion([old(68 * 24), fresh], new Set(), now).days, 68);
    // the new one does not answer, or was there before the old one went silent, or is busy; the old one is off
    assert.equal(replace.suggestion([old(72), { ...fresh, lastSeen: now - 2 * HOUR }], new Set(), now), null);
    assert.equal(replace.suggestion([old(72), { ...fresh, since: now - 10 * DAY }], new Set(), now), null);
    assert.equal(replace.suggestion([old(72), fresh], new Set(['d:2']), now), null);
    assert.equal(replace.suggestion([{ ...old(72), enabled: false }, fresh], new Set(), now), null);
    // never seen: nothing to replace; a zigbee2mqtt gateway without devices yet counts as new
    assert.equal(replace.suggestion([{ ...old(72), lastSeen: null }, fresh], new Set(), now), null);
    assert.equal(replace.suggestion([old(72), { key: 'z:7', kind: 'z2m', name: 'DS918+', enabled: true, lastSeen: now - 1000, since: null }], new Set(), now).new.key, 'z:7');
  });

  it('swapRef: a resource in triggers, conditions and steps — swapped, or taken out (an empty "alle davon" goes)', () => {
    const def = { version: 2, triggers: [{ kind: 'all', parts: [{ kind: 'state', resourceId: 5 }] }, { kind: 'state', resourceId: 6 }],
      conditions: { mode: 'all', list: [{ kind: 'state', resourceId: 5 }] }, steps: [{ kind: 'action', resourceId: 5, set: { on: true } }, { kind: 'wait', seconds: 3 }] };
    const [a, ch] = replace.swapRef(def, 5, 9);
    assert.ok(ch);
    assert.deepEqual([a.triggers[0].parts[0].resourceId, a.conditions.list[0].resourceId, a.steps[0].resourceId], [9, 9, 9]);
    const [b] = replace.swapRef(def, 5, null);
    assert.deepEqual(b.triggers, [{ kind: 'state', resourceId: 6 }]);
    assert.deepEqual([b.conditions.list, b.steps], [[], [{ kind: 'wait', seconds: 3 }]]);
    assert.deepEqual(replace.swapRef(def, 77, 1)[1], false);
  });
});

describe('deCONZ ids that collide (store.upsertResource)', () => {
  it('two lamps swap their ids: each keeps its row and its owners, the sync does not fail', async () => {
    const gw = oldGateway();
    await withHost({ gateways: [gw] }, async (host) => {
      const id = await connect(host, 0, 'Phoscon-Gateway', 'KEY1234567');
      const before = await rows(host, id);
      await asAdmin(host, 'PUT', `/resources/${byName(before, 'Deckenlampe').id}/owners`, { userIds: [ADA.id] });
      const [a, b] = [gw.lights[1], gw.lights[2]];
      gw.lights = { 1: b, 2: a };
      const r = await asAdmin(host, 'POST', `/gateways/${id}/sync`);
      assert.equal(r.status, 200);
      const after = await rows(host, id);
      const decke = byName(after, 'Deckenlampe');
      assert.deepEqual([decke.id, decke.deconz_id, decke.enabled, decke.owners.map((o) => o.id)], [byName(before, 'Deckenlampe').id, '2', 1, [ADA.id]]);
      assert.deepEqual([byName(after, 'Stehlampe').deconz_id, byName(after, 'Stehlampe').owners], ['1', []]);
      // a new device under an id another one had: never the old row (its owners would go to the wrong device)
      gw.lights = { 2: a, 1: { name: 'Neu', type: 'Dimmable light', uniqueid: '00:17:88:01:00:00:00:99-0b', state: { on: false } } };
      await asAdmin(host, 'POST', `/gateways/${id}/sync`);
      const last = await rows(host, id);
      assert.deepEqual(byName(last, 'Neu').owners, []);
      assert.notEqual(byName(last, 'Neu').id, byName(before, 'Stehlampe').id);
      assert.equal(byName(last, 'Stehlampe').enabled, 0, 'gone from the gateway: off, its row stays');
    });
  });
});

describe('deCONZ → deCONZ', () => {
  it('suggested after two days; devices move one by one with name, owners, area; group anew; the rule on the new deCONZ; keep the late one', async () => {
    const oldGw = oldGateway();
    const newGw = newGateway();
    await withHost({ gateways: [oldGw, newGw] }, async (host) => {
      const s = await setUp(host, oldGw);
      const newId = await connect(host, 1, 'Raspberry Pi', 'KEY7654321');
      let st = (await asAdmin(host, 'GET', '/replace')).json;
      assert.deepEqual([st.suggestion.old.key, st.suggestion.new.key, st.suggestion.days], [`d:${s.oldId}`, `d:${newId}`, 3]);
      assert.deepEqual(st.active, []);

      const cand = (await host.request({ path: '/replace/candidates', query: { old: `d:${s.oldId}` }, user: ADMIN })).json;
      assert.deepEqual(cand.places.map((p) => [p.key, p.kind, p.online, p.fresh]), [[`d:${newId}`, 'deconz', true, true]]);
      const pv = (await host.request({ path: '/replace/preview', query: { old: `d:${s.oldId}`, new: `d:${newId}` }, user: ADMIN })).json.preview;
      assert.deepEqual([pv.devices, pv.lights, pv.sensors, pv.chains, pv.groups, pv.scenes, pv.cross], [4, 2, 2, 2, 1, 1, false]);

      // only administrators
      assert.equal((await asPortal(host, ADA, 'POST', '/replace', { old: `d:${s.oldId}`, new: `d:${newId}` })).status, 403);
      let r = await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: `d:${newId}` });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      const rid = r.json.replacement.id;
      assert.deepEqual([r.json.replacement.moved, r.json.replacement.total, r.json.replacement.can.join], [0, 4, true]);
      assert.equal((await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: `d:${newId}` })).json.code, 'SMARTHOME_REPLACE_BUSY');
      st = (await asAdmin(host, 'GET', '/replace')).json;
      assert.equal(st.suggestion, null, 'no proposal while it runs');
      assert.deepEqual(st.active.map((a) => [a.id, a.moved, a.total]), [[rid, 0, 4]]);

      // "Anlernen starten": the new deCONZ lets devices in for 3 minutes
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/join`)).status, 200);
      assert.equal(newGw.permitjoin, 180);

      // the ceiling lamp and the motion sensor turn up at the new gateway — with ids the old one had for others
      newGw.lights[2] = { name: 'Extended color light 2', type: 'Extended color light', uniqueid: `${IEEE.decke}-0b`, state: { on: true, bri: 10, reachable: true } };
      newGw.sensors[8] = { name: 'Presence 8', type: 'ZHAPresence', uniqueid: `${IEEE.bewegung}-01-0406`, state: { presence: true } };
      // read before the step: the fresh rows exist for a moment — with a heating room and an offset of their own
      await asAdmin(host, 'POST', `/gateways/${newId}/sync`);
      const freshLamp = byName(await rows(host, newId), 'Extended color light 2');
      await host.gc.db.run("INSERT INTO heat_rooms (room_key, members_json) VALUES (?, ?)", [`t:${freshLamp.id}`, JSON.stringify([freshLamp.id])]);
      await host.gc.db.run('INSERT INTO heat_thermostats (resource_id, temp_offset) VALUES (?, 1.5)', [freshLamp.id]);
      r = await asAdmin(host, 'GET', `/replace/${rid}`);
      let v = r.json.replacement;
      assert.deepEqual([v.moved, v.total], [2, 4]);
      const decke = await resById(host, s.decke.id);
      assert.deepEqual([decke.gateway_id, decke.deconz_id, decke.name, decke.area, decke.enabled], [newId, '2', 'Deckenlampe', 'Wohnzimmer', 1]);
      assert.deepEqual(await store.ownerIdsOf(host.gc, s.decke.id), [ADA.id]);
      assert.equal(newGw.lights[2].name, 'Deckenlampe', 'the name goes to the new deCONZ');
      assert.equal((await rows(host, newId)).filter((x) => x.kind === 'light').length, 1, 'no second entry');
      const room = (await host.gc.db.get('SELECT room_key, members_json FROM heat_rooms WHERE room_key = ?', [`t:${s.decke.id}`])).row;
      assert.deepEqual([room && room.room_key, room && JSON.parse(room.members_json)], [`t:${s.decke.id}`, [s.decke.id]], 'the heating points at the old row');
      assert.equal((await host.gc.db.get('SELECT temp_offset FROM heat_thermostats WHERE resource_id = ?', [s.decke.id])).row.temp_offset, 1.5);
      // the next sync of the new gateway keeps it (the same row, the old name)
      await asAdmin(host, 'POST', `/gateways/${newId}/sync`);
      assert.deepEqual([(await resById(host, s.decke.id)).name, (await rows(host, newId)).filter((x) => x.kind === 'light').length], ['Deckenlampe', 1]);
      // the group waits for its second lamp; the rule moved (both its devices are there) and runs on the new deCONZ
      assert.deepEqual(v.groups.map((g) => g.status), ['waiting']);
      assert.deepEqual(v.rules.map((x) => [x.name, x.status]), [['Flur', 'moved']]);
      const rule = (await host.request({ path: '/rules', query: { gateway_id: String(newId) }, user: ADMIN })).json.rules;
      assert.deepEqual(rule.map((x) => [x.name, x.synced, x.orphaned, x.enabled]), [['Flur', true, false, true]]);
      assert.ok(Object.values(newGw.rules).some((x) => /^GC:\d+:Flur/.test(x.name)), 'on the new deCONZ');

      // the floor lamp: the group is made anew with both lamps, its owners stay
      newGw.lights[9] = { name: 'Color temperature light 9', type: 'Color temperature light', uniqueid: `${IEEE.steh}-0b`, state: { on: false, reachable: true } };
      await asAdmin(host, 'POST', `/gateways/${newId}/sync`);
      await host.tick();
      v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.deepEqual([v.moved, v.groups.map((g) => g.status)], [3, ['moved']]);
      const grp = await resById(host, s.wohnzimmer.id);
      assert.equal(grp.gateway_id, newId);
      assert.deepEqual(newGw.groups[grp.deconz_id].lights.sort(), ['2', '9']);
      assert.equal(newGw.groups[grp.deconz_id].name, 'Wohnzimmer');
      assert.deepEqual(await store.ownerIdsOf(host.gc, s.wohnzimmer.id), [BOB.id]);

      // finish: the window contact did not come — kept as "nicht erreichbar"; the old gateway leaves the plugin
      r = await asAdmin(host, 'POST', `/replace/${rid}/finish`, { rest: 'keep' });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.deepEqual([r.json.replacement.state, r.json.replacement.rest], ['done', 'keep']);
      assert.equal(await store.getGateway(host.gc, s.oldId), null);
      let fenster = await resById(host, s.fenster.id);
      assert.deepEqual([fenster.enabled, fenster.deconz_type, fenster.name], [0, 'moved', 'Fenster Keller']);
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/undo`)).json.code, 'SMARTHOME_REPLACE_STATE', 'no undo after the end');
      st = (await asAdmin(host, 'GET', '/replace')).json;
      assert.deepEqual(st.active.map((a) => [a.state, a.waiting]), [['done', 1]]);
      // it turns up later: it still moves, the chain on the server points at it all along
      newGw.sensors[3] = { name: 'OpenClose 3', type: 'ZHAOpenClose', uniqueid: `${IEEE.fenster}-01-0006`, state: { open: true } };
      await asAdmin(host, 'POST', `/gateways/${newId}/sync`);
      await host.tick();
      fenster = await resById(host, s.fenster.id);
      assert.deepEqual([fenster.enabled, fenster.gateway_id, fenster.deconz_id], [1, newId, '3']);
      const chains = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json.rules;
      assert.deepEqual(chains.map((x) => [x.name, x.orphaned]), [['Fenster', false]]);
      assert.deepEqual((await asAdmin(host, 'GET', '/replace')).json.active, []);
      assert.ok(host.logs.some((l) => /Gateway ersetzen: #\d+ abgeschlossen/.test(l.message)), 'in the plugin log');
    });
  });

  it('undo: every row back at the old gateway; the device stays at the new one as a new entry', async () => {
    const oldGw = oldGateway();
    const newGw = newGateway();
    await withHost({ gateways: [oldGw, newGw] }, async (host) => {
      const s = await setUp(host, oldGw);
      const newId = await connect(host, 1, 'Raspberry Pi', 'KEY7654321');
      newGw.lights[4] = { name: 'L4', type: 'Extended color light', uniqueid: `${IEEE.decke}-0b`, state: { on: true, reachable: true } };
      newGw.sensors[5] = { name: 'P5', type: 'ZHAPresence', uniqueid: `${IEEE.bewegung}-01-0406`, state: { presence: false } };
      const rid = (await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: `d:${newId}` })).json.replacement.id;
      let v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.deepEqual([v.moved, v.rules[0].status], [2, 'moved']);
      const onNew = Object.keys(newGw.rules).length;
      assert.ok(onNew > 0);
      const r = await asAdmin(host, 'POST', `/replace/${rid}/undo`);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.replacement.state, 'undone');
      const decke = await resById(host, s.decke.id);
      assert.deepEqual([decke.gateway_id, decke.deconz_id, decke.area], [s.oldId, '1', 'Wohnzimmer']);
      assert.deepEqual(await store.ownerIdsOf(host.gc, s.decke.id), [ADA.id]);
      const rule = (await host.gc.db.get('SELECT * FROM rules WHERE id = ?', [s.ruleId])).row;
      assert.equal(rule.gateway_id, s.oldId);
      assert.equal(Object.keys(newGw.rules).length, 0, 'its objects left the new deCONZ');
      const fresh = (await rows(host, newId)).find((x) => x.deconz_type === 'lights' && x.deconz_id === '4');
      assert.ok(fresh && fresh.id !== s.decke.id, 'a new entry at the new gateway');
      assert.deepEqual(fresh.owners, []);
      v = (await asAdmin(host, 'GET', '/replace')).json;
      assert.deepEqual(v.active, []);
    });
  });
});

describe('with "Im Smart Home einbinden" (hook connectFromGateway, 1.25.0)', () => {
  it('a gateway connected with one click is proposed as the new one and offered first', async () => {
    const oldGw = oldGateway();
    const newGw = newGateway();
    newGw.newKey = 'KEY7654321';
    await withHost({ gateways: [oldGw, newGw] }, async (host) => {
      const s = await setUp(host, oldGw);
      const c = await host.connectFromGateway({ target: 'gateway', index: 1, name: 'Raspberry Pi', unlocked: true });
      assert.equal(c.ok, true, JSON.stringify(c));
      const st = (await asAdmin(host, 'GET', '/replace')).json;
      assert.deepEqual([st.suggestion.old.key, st.suggestion.new.key, st.suggestion.new.name], [`d:${s.oldId}`, `d:${c.gateway.id}`, 'Raspberry Pi']);
      const cand = (await host.request({ path: '/replace/candidates', query: { old: `d:${s.oldId}` }, user: ADMIN })).json;
      assert.deepEqual([cand.places[0].name, cand.places[0].fresh, cand.places[0].online], ['Raspberry Pi', true, true]);
    });
  });
});

describe('deCONZ → zigbee2mqtt and back', () => {
  const z2mDevice = (ieee, name, kind, extra = {}) => ({ id: 'z2m:' + ieee.replace(/:/g, ''), gatewayId: 7, gateway: 'DS918+', ieee, name, model: 'M', vendor: 'V', kind,
    caps: extra.caps || (kind === 'light' ? { bri: true } : {}), values: extra.values || (kind === 'light' ? { on: false, bri: 40 } : { occupancy: false }), online: true, seenAt: new Date().toISOString() });

  it('devices take the zigbee2mqtt identity (name kept over reports), the group stays one of the plugin, the rule becomes a chain on the server', async () => {
    const oldGw = oldGateway();
    let devices = [];
    const sent = [];
    zigbee._mem.at = 0;
    radio._mem.at = 0;
    const radioOpts = { sensors: () => [], zigbee: () => ({ gateways: [{ id: 7, name: 'DS918+', reportedAt: new Date().toISOString(), capabilities: [] }], devices }),
      command: async (id, set) => { sent.push([id, set]); return { accepted: true }; } };
    await withHost({ gateways: [oldGw], radio: radioOpts }, async (host) => {
      const s = await setUp(host, oldGw);
      const st = (await asAdmin(host, 'GET', '/replace')).json;
      assert.deepEqual([st.suggestion.old.key, st.suggestion.new.key], [`d:${s.oldId}`, 'z:7'], 'a zigbee2mqtt gateway without devices is new');
      const pv = (await host.request({ path: '/replace/preview', query: { old: `d:${s.oldId}`, new: 'z:7' }, user: ADMIN })).json.preview;
      assert.equal(pv.cross, true);
      const r = await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: 'z:7' });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      const rid = r.json.replacement.id;
      assert.equal(r.json.replacement.can.join, false);
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/join`)).json.code, 'SMARTHOME_REPLACE_JOIN');
      assert.equal(r.json.replacement.can.touchlink, false, 'GateControl without touchlink');

      devices = [z2mDevice(IEEE.decke, 'Bulb', 'light'), z2mDevice(IEEE.steh, 'Bulb 2', 'light'), z2mDevice(IEEE.bewegung, 'Motion', 'sensor')];
      let v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.deepEqual([v.moved, v.total], [3, 4]);
      const decke = await resById(host, s.decke.id);
      assert.deepEqual([decke.gateway_id, decke.deconz_type, decke.uniqueid, decke.name, decke.capabilities.named], [0, 'z2m', IEEE.decke, 'Deckenlampe', true]);
      // the next report of zigbee2mqtt keeps the name; the page lists it under the gateway's radio source
      zigbee._mem.at = 0;
      await zigbee.sync(host.gc, { force: true });
      assert.equal((await resById(host, s.decke.id)).name, 'Deckenlampe');
      const list = (await host.request({ path: '/ble/resources', query: { gateway_id: '7' }, user: ADMIN })).json.resources;
      assert.deepEqual(list.filter((x) => x.kind === 'light').map((x) => x.name).sort(), ['Deckenlampe', 'Stehlampe']);
      assert.equal(list.find((x) => x.name === 'Deckenlampe').id, s.decke.id);
      // the group: a group of the plugin, switched lamp by lamp; Bob keeps it, the portal shows no lamp ids
      v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.deepEqual(v.groups.map((g) => g.status), ['moved']);
      const grp = await resById(host, s.wohnzimmer.id);
      assert.deepEqual([grp.deconz_type, grp.capabilities.gateway_id, grp.capabilities.resources.length], ['vgroup', 7, 2]);
      assert.ok(list.some((x) => x.id === s.wohnzimmer.id), 'the group is on the radio source');
      assert.equal((await asAdmin(host, 'POST', `/resources/${s.wohnzimmer.id}/state`, { on: true })).status, 200);
      assert.deepEqual(sent.map((x) => x[0]).sort(), ['z2m:0017880100000001', 'z2m:0017880100000002']);
      const portal = await asPortal(host, BOB, 'GET', '/portal');
      assert.equal(portal.status, 200, JSON.stringify(portal.json));
      const g = portal.json.devices.find((x) => x.id === s.wohnzimmer.id);
      assert.ok(g && !('resources' in g.capabilities) && !('members' in g.capabilities));
      // the deCONZ rule is a chain on the server now (version 2), the same devices
      assert.deepEqual(v.rules.map((x) => x.status), ['moved']);
      const chains = (await host.request({ path: '/rules', query: { source: 'server' }, user: ADMIN })).json.rules;
      const flur = chains.find((x) => x.name === 'Flur');
      assert.deepEqual([flur.source, flur.definition.version, flur.orphaned], ['server', 2, false]);

      // finish with "remove": the window contact goes with its place in the chain "Fenster"
      const f = await asAdmin(host, 'POST', `/replace/${rid}/finish`, { rest: 'remove' });
      assert.equal(f.status, 200, JSON.stringify(f.json));
      assert.equal(await resById(host, s.fenster.id), null);
      const fensterChain = (await host.gc.db.get('SELECT definition_json FROM rules WHERE id = ?', [s.chainId])).row;
      assert.ok(!fensterChain.definition_json.includes(`"resourceId":${s.fenster.id}`));
      assert.equal(await store.getGateway(host.gc, s.oldId), null);
    });
  });

  it('zigbee2mqtt → deCONZ: one output of two moves to its endpoint with name and owners; finishing keeps the other', async () => {
    const newGw = newGateway();
    let devices = [
      { ...z2mDevice('a4:c1:38:00:00:11:22:33', 'Doppel', 'plug', { caps: { channels: ['l1', 'l2'] }, values: { ch: { l1: true, l2: false } } }) },
      z2mDevice(IEEE.bewegung, 'Motion', 'sensor'),
    ];
    zigbee._mem.at = 0;
    radio._mem.at = 0;
    const radioOpts = { sensors: () => [], zigbee: () => ({ gateways: [{ id: 7, name: 'DS918+', reportedAt: new Date(Date.now() - 3 * DAY).toISOString(), capabilities: [] }], devices }),
      command: async () => ({ accepted: true }) };
    await withHost({ gateways: [newGw], radio: radioOpts }, async (host) => {
      await zigbee.sync(host.gc, { force: true });
      const z = (await host.request({ path: '/ble/resources', query: { gateway_id: '7' }, user: ADMIN })).json.resources;
      const ch1 = z.find((x) => x.name === 'Doppel 1');
      await asAdmin(host, 'PUT', `/resources/${ch1.id}`, { kind: 'light' });
      await asAdmin(host, 'PUT', `/resources/${ch1.id}/owners`, { userIds: [ADA.id] });
      const newId = await connect(host, 0, 'Raspberry Pi', 'KEY7654321');
      const rid = (await asAdmin(host, 'POST', '/replace', { old: 'z:7', new: `d:${newId}` })).json.replacement.id;
      // the gateway lost its devices (it is gone); at deCONZ the two outputs come as two lights with endpoints
      devices = [];
      newGw.lights[3] = { name: 'L3', type: 'On/Off light', uniqueid: 'a4:c1:38:00:00:11:22:33-01', state: { on: true, reachable: true } };
      newGw.lights[4] = { name: 'L4', type: 'On/Off plug-in unit', uniqueid: 'a4:c1:38:00:00:11:22:33-02', state: { on: false, reachable: true } };
      const v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.deepEqual([v.moved, v.total], [1, 2]);
      const moved = await resById(host, ch1.id);
      assert.deepEqual([moved.gateway_id, moved.deconz_type, moved.deconz_id, moved.name], [newId, 'lights', '3', 'Doppel 1']);
      assert.deepEqual(await store.ownerIdsOf(host.gc, ch1.id), [ADA.id]);
      assert.equal(newGw.lights[3].name, 'Doppel 1');
      const f = await asAdmin(host, 'POST', `/replace/${rid}/finish`, { rest: 'keep' });
      assert.equal(f.status, 200, JSON.stringify(f.json));
      assert.equal(f.json.replacement.state, 'done');
    });
  });
});

describe('GateControl\'s radio actions (GateControl ≥ 1.354.0)', () => {
  const NOW = () => new Date().toISOString();
  /** gc.radio with the administrator's actions; every call is noted with its arguments (o.actorId checked by the mock). */
  function actionsOpts(gws, extra = {}) {
    const calls = [];
    const note = (name, ret) => async (...a) => { calls.push([name, ...a]); return typeof ret === 'function' ? ret(...a) : ret; };
    const actions = {
      gateways: note('gateways', () => ({ gateways: gws })),
      pair: note('pair', (id, o) => ({ accepted: true, seconds: o.seconds, permitUntil: new Date(Date.now() + o.seconds * 1000).toISOString() })),
      pairState: note('pairState', () => ({ stack: 'zigbee2mqtt', live: true, permitUntil: null, recent: [] })),
      touchlinkScan: note('touchlinkScan', { accepted: true }),
      touchlinkResult: note('touchlinkResult', () => ({ state: 'idle', scannedAt: NOW(), own: 1, last: null, error: null, results: [
        { ieee: IEEE.steh, signal: 'strong', rssi: -40, channel: 11, factoryNew: false, manufacturer: 'Philips', model: 'LTW012', name: null },
        { ieee: '00:17:88:01:00:00:00:99', signal: 'weak', rssi: -80, channel: 15, factoryNew: true, manufacturer: 'IKEA', model: 'TRADFRI', name: null }] })),
      touchlinkIdentify: note('touchlinkIdentify', { accepted: true }),
      touchlinkReset: note('touchlinkReset', { accepted: true }),
      ...extra,
    };
    return { calls, actions };
  }

  // pairing and connects are kept in memory per replacement id: every test starts with a fresh database
  beforeEach(() => { replace._joins.clear(); replace._connects.clear(); });

  it('an older GateControl (no actions): zigbee2mqtt pairing and Touchlink as before — not offered', async () => {
    zigbee._mem.at = 0;
    radio._mem.at = 0;
    const oldGw = oldGateway();
    const gws = [{ id: 7, name: 'DS918+', reportedAt: NOW(), capabilities: ['radio-touchlink'] }];
    await withHost({ gateways: [oldGw], radio: { sensors: () => [], zigbee: () => ({ gateways: gws, devices: [] }), command: async () => ({}) } }, async (host) => {
      const s = await setUp(host, oldGw);
      const rid = (await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: 'z:7' })).json.replacement.id;
      const v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.deepEqual([v.can.join, v.can.touchlink, v.join, v.found], [false, false, null, []]);
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/touchlink`)).json.code, 'SMARTHOME_REPLACE_TOUCHLINK');
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/join`)).json.code, 'SMARTHOME_REPLACE_JOIN');
      const cand = (await host.request({ path: '/replace/candidates', query: { old: `d:${s.oldId}` }, user: ADMIN })).json;
      assert.equal(cand.connect, null, 'no one-click connect offered');
      assert.equal((await asAdmin(host, 'POST', '/replace/connect', { gateway: 9 })).json.code, 'SMARTHOME_REPLACE_CONNECT');
    });
  });

  it('zigbee2mqtt: pairing through GateControl with the time left; what joined is shown and matched by IEEE', async () => {
    zigbee._mem.at = 0;
    radio._mem.at = 0;
    const oldGw = oldGateway();
    let devices = [];
    const gws = [{ id: 7, name: 'DS918+', reportedAt: NOW(), capabilities: [] }];
    const { calls, actions } = actionsOpts([{ id: 7, name: 'DS918+', online: true, stack: 'zigbee2mqtt', touchlink: false }], {});
    let recent = [];
    actions.pairState = async (id, o) => { calls.push(['pairState', id, o]); return { stack: 'zigbee2mqtt', live: true, permitUntil: new Date(Date.now() + 100000).toISOString(), recent }; };
    await withHost({ gateways: [oldGw], radio: { sensors: () => [], zigbee: () => ({ gateways: gws, devices }), command: async () => ({}), actions } }, async (host) => {
      const s = await setUp(host, oldGw);
      const r = await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: 'z:7' });
      const rid = r.json.replacement.id;
      assert.deepEqual([r.json.replacement.can.join, r.json.replacement.can.touchlink], [true, false], 'GateControl starts the pairing; the gateway has no Touchlink');
      const j = await asAdmin(host, 'POST', `/replace/${rid}/join`);
      assert.equal(j.status, 200, JSON.stringify(j.json));
      assert.equal(j.json.seconds, 180);
      assert.ok(Math.abs(Date.parse(j.json.until) - Date.now() - 180000) < 5000);
      assert.deepEqual(calls.find((c) => c[0] === 'pair'), ['pair', 7, { actorId: ADMIN.id, seconds: 180 }], 'for the administrator of the request');
      // GateControl saw the lamp join; zigbee2mqtt has not reported it yet
      recent = [{ ieee: IEEE.decke, type: 'light', name: '0x0017880100000001', model: null, manufacturer: null, at: NOW() }, { ieee: 'nope', at: NOW() }];
      let v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.ok(Date.parse(v.join.until) - Date.now() > 90000, 'the time left from GateControl');
      assert.deepEqual(v.found, [{ ieee: IEEE.decke, name: '0x0017880100000001', status: 'pairing', match: 'Deckenlampe' }]);
      assert.deepEqual(calls.find((c) => c[0] === 'pairState'), ['pairState', 7, { actorId: ADMIN.id }]);
      // reported: it moves onto the old entry; an unknown device is "new"
      devices = [{ id: 'z2m:' + IEEE.decke.replace(/:/g, ''), gatewayId: 7, gateway: 'DS918+', ieee: IEEE.decke, name: 'Bulb', model: 'M', vendor: 'V', kind: 'light', caps: { bri: true }, values: { on: false, bri: 40 }, online: true, seenAt: NOW() },
        { id: 'z2m:00158d0000000077', gatewayId: 7, gateway: 'DS918+', ieee: '00:15:8d:00:00:00:00:77', name: 'Fremder Sensor', model: 'M', vendor: 'V', kind: 'sensor', caps: {}, values: { occupancy: false }, online: true, seenAt: NOW() }];
      zigbee._mem.at = 0;
      v = (await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement;
      assert.equal(v.moved, 1);
      const byIeee = Object.fromEntries(v.found.map((d) => [d.ieee, d]));
      assert.deepEqual(byIeee[IEEE.decke], { ieee: IEEE.decke, name: 'Deckenlampe', status: 'moved', match: 'Deckenlampe' });
      assert.deepEqual([byIeee['00:15:8d:00:00:00:00:77'].status, byIeee['00:15:8d:00:00:00:00:77'].match], ['new', null]);
      // GateControl says no: the reason in words
      actions.pair = async () => { throw Object.assign(new Error('busy'), { code: 'ERR_RADIO_FAILED', reason: 'busy' }); };
      const busy = await asAdmin(host, 'POST', `/replace/${rid}/join`);
      assert.deepEqual([busy.status, busy.json.code, busy.json.reason], [409, 'SMARTHOME_REPLACE_JOIN', 'busy']);
      assert.match(busy.json.error, /beschäftigt/);
      actions.pair = async () => { throw Object.assign(new Error('no'), { code: 'ERR_FORBIDDEN' }); };
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/join`)).status, 403);
    });
  });

  it('Touchlink: only where the gateway names radio-touchlink; search, hits matched to the old lamps, blink, reset (60 s pairing)', async () => {
    zigbee._mem.at = 0;
    radio._mem.at = 0;
    const oldGw = oldGateway();
    const gws = [{ id: 7, name: 'DS918+', reportedAt: NOW(), capabilities: ['radio-touchlink'] }];
    const list = [{ id: 7, name: 'DS918+', online: true, stack: 'zigbee2mqtt', touchlink: true }];
    const { calls, actions } = actionsOpts(list);
    await withHost({ gateways: [oldGw], radio: { sensors: () => [], zigbee: () => ({ gateways: gws, devices: [] }), command: async () => ({}), actions } }, async (host) => {
      const s = await setUp(host, oldGw);
      const rid = (await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: 'z:7' })).json.replacement.id;
      assert.equal((await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement.can.touchlink, true);
      assert.deepEqual((await asAdmin(host, 'POST', `/replace/${rid}/touchlink`)).json, { ok: true });
      assert.deepEqual(calls.find((c) => c[0] === 'touchlinkScan'), ['touchlinkScan', 7, { actorId: ADMIN.id }]);
      const tl = (await asAdmin(host, 'GET', `/replace/${rid}/touchlink`)).json;
      assert.deepEqual([tl.state, tl.own, tl.results.length], ['idle', 1, 2]);
      assert.deepEqual(tl.results[0], { ieee: IEEE.steh, signal: 'strong', manufacturer: 'Philips', model: 'LTW012', name: null, match: 'Stehlampe' });
      assert.equal(tl.results[1].match, null);
      assert.deepEqual((await asAdmin(host, 'POST', `/replace/${rid}/touchlink/identify`, { ieee: IEEE.steh })).json, { ok: true });
      assert.deepEqual(calls.find((c) => c[0] === 'touchlinkIdentify'), ['touchlinkIdentify', 7, IEEE.steh, { actorId: ADMIN.id }]);
      const rs = await asAdmin(host, 'POST', `/replace/${rid}/touchlink/reset`, { ieee: IEEE.steh.toUpperCase() });
      assert.equal(rs.status, 200, JSON.stringify(rs.json));
      assert.deepEqual(calls.find((c) => c[0] === 'touchlinkReset'), ['touchlinkReset', 7, IEEE.steh, { actorId: ADMIN.id, name: 'Stehlampe' }]);
      assert.ok(Date.parse(rs.json.until) - Date.now() > 50000, 'the gateway lets the lamp in for 60 s');
      assert.ok((await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement.join, 'shown like pairing');
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/touchlink/reset`, { ieee: 'lampe' })).status, 400);
      actions.touchlinkScan = async () => { throw Object.assign(new Error('old'), { code: 'ERR_RADIO_NOT_RUNNING', reason: 'gateway_unsupported' }); };
      const old = await asAdmin(host, 'POST', `/replace/${rid}/touchlink`);
      assert.deepEqual([old.json.code, old.json.reason], ['SMARTHOME_REPLACE_TOUCHLINK', 'gateway_unsupported']);
      list[0].touchlink = false;
      assert.equal((await asAdmin(host, 'GET', `/replace/${rid}`)).json.replacement.can.touchlink, false);
      assert.equal((await asAdmin(host, 'GET', `/replace/${rid}/touchlink`)).json.code, 'SMARTHOME_REPLACE_TOUCHLINK');
    });
  });

  it('a new deCONZ on a GateControl gateway: Touchlink through that gateway (its access target), pairing still over deCONZ', async () => {
    const oldGw = oldGateway();
    const newGw = newGateway();
    const { calls, actions } = actionsOpts([{ id: 12, name: 'Raspberry Pi', online: true, stack: 'deconz', touchlink: true, smarthome: { offer: false, index: 1 } },
      { id: 13, name: 'Anderer Pi', online: true, stack: 'deconz', touchlink: true, smarthome: { offer: false, index: 5 } }]);
    await withHost({ gateways: [oldGw, newGw], radio: { sensors: () => [], actions } }, async (host) => {
      const s = await setUp(host, oldGw);
      const newId = await connect(host, 1, 'Raspberry Pi', 'KEY7654321');
      const r = await asAdmin(host, 'POST', '/replace', { old: `d:${s.oldId}`, new: `d:${newId}` });
      const rid = r.json.replacement.id;
      assert.deepEqual([r.json.replacement.can.join, r.json.replacement.can.touchlink], [true, true]);
      await asAdmin(host, 'POST', `/replace/${rid}/touchlink`);
      assert.deepEqual(calls.find((c) => c[0] === 'touchlinkScan').slice(0, 2), ['touchlinkScan', 12]);
      assert.equal((await asAdmin(host, 'POST', `/replace/${rid}/join`)).status, 200);
      assert.equal(newGw.permitjoin, 180, 'deCONZ itself');
      assert.equal(calls.filter((c) => c[0] === 'pair').length, 0);
    });
  });

  it('step 1: a GateControl gateway with deCONZ is connected with one click and chosen', async () => {
    const oldGw = oldGateway();
    const newGw = newGateway();
    let host = null;
    let fail = null;
    let slow = null;
    const { calls, actions } = actionsOpts([{ id: 12, name: 'Raspberry Pi', online: true, stack: 'deconz', touchlink: false, smarthome: { offer: true, index: null } },
      { id: 13, name: 'DS918+', online: true, stack: 'zigbee2mqtt', touchlink: false, smarthome: { offer: false, index: null } }], {
      connectSmarthome: async (id, o) => {
        calls.push(['connectSmarthome', id, o]);
        if (fail) throw fail;
        if (slow) await slow;
        // GateControl assigns the route and calls the plugin's hook connectFromGateway
        const c = await host.connectFromGateway({ target: 'gateway', index: 1, name: 'Raspberry Pi', unlocked: true });
        return { index: 1, routeCreated: true, unlocked: true, smarthome: { state: 'connected', gateway: c.gateway, counts: c.counts } };
      },
    });
    await withHost({ gateways: [oldGw, newGw], radio: { sensors: () => [], actions } }, async (h) => {
      host = h;
      const s = await setUp(host, oldGw);
      let cand = (await host.request({ path: '/replace/candidates', query: { old: `d:${s.oldId}` }, user: ADMIN })).json;
      assert.deepEqual(cand.connect, [{ id: 12, name: 'Raspberry Pi', online: true, connect: null }], 'only deCONZ gateways GateControl offers');
      fail = Object.assign(new Error('key'), { code: 'ERR_SMARTHOME_LINK', reason: 'smarthome_key' });
      assert.deepEqual((await asAdmin(host, 'POST', '/replace/connect', { gateway: 12 })).json.connect, { state: 'failed', code: 'smarthome_key' });
      fail = null;
      const c = (await asAdmin(host, 'POST', '/replace/connect', { gateway: 12 })).json.connect;
      assert.equal(c.state, 'done', JSON.stringify(c));
      assert.match(c.place, /^d:\d+$/);
      assert.equal(c.name, 'Raspberry Pi');
      assert.deepEqual(calls.filter((x) => x[0] === 'connectSmarthome').at(-1), ['connectSmarthome', 12, { actorId: ADMIN.id }]);
      cand = (await host.request({ path: '/replace/candidates', query: { old: `d:${s.oldId}` }, user: ADMIN })).json;
      assert.ok(cand.places.some((p) => p.key === c.place && p.name === 'Raspberry Pi'), 'the new place is there to choose');
      // longer than the request may take: "running", asked again
      replace._tune.connectWaitMs = 20;
      let go;
      slow = new Promise((res) => { go = res; });
      replace._connects.clear();
      assert.deepEqual((await asAdmin(host, 'POST', '/replace/connect', { gateway: 12 })).json.connect, { state: 'running' });
      assert.deepEqual((await host.request({ path: '/replace/connect', query: { gateway: '12' }, user: ADMIN })).json.connect, { state: 'running' });
      go();
      await new Promise((res) => setTimeout(res, 50));
      assert.equal((await host.request({ path: '/replace/connect', query: { gateway: '12' }, user: ADMIN })).json.connect.state, 'done');
      replace._tune.connectWaitMs = 20000;
      assert.equal((await asAdmin(host, 'POST', '/replace/connect', { gateway: 'x' })).status, 400);
    });
  });
});
