'use strict';

// "Im Smart Home einbinden" on a GateControl gateway (1.25.0, GateControl ≥ 1.351.0): the host assigned the route to
// deCONZ on that gateway and calls the hook connectFromGateway — the plugin fetches the key at once and creates (or
// updates) its gateway; errors come back as codes. Empty places of the target list (a deleted route) are shown but
// never offered for a new gateway.

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../server/service');
const { fakeDeconz, withHost, asAdmin, connected } = require('./helpers');

const call = (host, o) => host.connectFromGateway({ target: 'gateway', index: 0, name: 'Pi Keller', unlocked: true, ...o });

test('a new gateway: key fetched, named like the GateControl gateway, synced at once', () => withHost({ gateways: [fakeDeconz()] }, async (host) => {
  const r = await call(host);
  assert.equal(r.supported, true);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.gateway, { id: r.gateway.id, name: 'Pi Keller', created: true });
  assert.equal(r.counts.lights, 2);
  assert.equal(r.counts.plugs, 1);
  assert.ok(r.counts.sensors >= 2);
  assert.equal(await host.gc.settings.get(`gw.${r.gateway.id}.apikey`), 'NEWKEY99');
  const list = (await asAdmin(host, 'GET', '/gateways')).json.gateways;
  assert.deepEqual(list.map((g) => [g.name, g.target_index, g.has_key, g.target_missing]), [['Pi Keller', 0, true, false]]);
}));

test('a gateway already on this target: kept with its name; the key only renewed when it no longer works', () => withHost({ gateways: [fakeDeconz()] }, async (host) => {
  const { id } = await connected(host, { name: 'Wohnung' }); // key KEY1234567 works
  let r = await call(host);
  assert.deepEqual(r.gateway, { id, name: 'Wohnung', created: false });
  assert.equal(host.fetches.filter((f) => f.path === '/api').length, 0, 'no new key needed');
  await host.gc.settings.setSecret(`gw.${id}.apikey`, 'STALEKEY00');
  r = await call(host, { name: 'anders' });
  assert.equal(r.ok, true);
  assert.equal(r.gateway.name, 'Wohnung');
  assert.equal(await host.gc.settings.get(`gw.${id}.apikey`), 'NEWKEY99');
  assert.equal((await asAdmin(host, 'GET', '/gateways')).json.gateways.length, 1, 'no second gateway');
}));

test('no key (link button / old gateway without unlock): a code, nothing created', () => withHost({ gateways: [fakeDeconz({ linkPressed: false })] }, async (host) => {
  const r = await call(host, { unlocked: false });
  assert.deepEqual(r, { ok: false, code: 'DECONZ_LINK_BUTTON_NOT_PRESSED', supported: true });
  assert.deepEqual((await asAdmin(host, 'GET', '/gateways')).json.gateways, []);
}));

test('bad payloads and an empty place are refused with codes', () => withHost({ gateways: [{ missing: true }] }, async (host) => {
  assert.equal((await host.connectFromGateway({ target: 'other', index: 0 })).code, 'INVALID');
  assert.equal((await host.connectFromGateway({ target: 'gateway', index: '0' })).code, 'INVALID');
  assert.equal((await call(host)).code, 'SMARTHOME_NO_TARGET');
}));

test('the new route may not be on the gateway yet: unreachable is tried again, then given up', () => withHost({ gateways: [fakeDeconz()] }, async (host) => {
  // the route is not on the gateway yet: the host's connection fails until `down` is cleared
  let down = true;
  let waits = 0;
  const gc = { ...host.gc, net: { ...host.gc.net, fetchTarget: async (id, p, o) => { if (down) throw Object.assign(new Error('down'), { code: 'ERR_NET' }); return host.gc.net.fetchTarget(id, p, o); } } };
  const r = await service.connectFromGateway(gc, { index: 0, name: 'Pi Garten' }, { wait: async () => { waits++; if (waits === 2) down = false; } });
  assert.equal(r.gateway.created, true);
  assert.equal(waits, 2);
  down = true;
  waits = 0;
  await assert.rejects(service.connectFromGateway(gc, { index: 0, name: 'Pi Garten' }, { tries: 3, wait: async () => { waits++; } }), { code: 'DECONZ_UNREACHABLE' });
  assert.equal(waits, 2);
}));

test('an empty place (deleted route) is shown on the gateway and never offered for a new one', () => withHost({ gateways: [fakeDeconz(), { missing: true }] }, async (host) => {
  const { id } = await connected(host, { name: 'Wohnung' });
  await asAdmin(host, 'PUT', `/gateways/${id}`, { target_index: 1 });
  const g = (await asAdmin(host, 'GET', '/gateways')).json.gateways[0];
  assert.equal(g.target_missing, true);
  assert.equal(g.target_label, 'Route gelöscht (#101)');
  const t = (await asAdmin(host, 'GET', '/targets')).json.targets;
  assert.deepEqual(t.map((x) => [x.index, !!x.missing]), [[0, false], [1, true]]);
}));
