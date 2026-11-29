'use strict';

// 1.22.0 — a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household, kiosk,
// not signed in): the quick actions of every enabled device of the house (lights, plugs, groups, scenes, covers),
// marked household: true; its runs need no owner. 1.23.0: also every heating room and every chain with "Von Hand (App)"
// (test/heating_access.test.js, test/logic_chains_stage2_server.test.js); plugin.json app.household.api the four routes
// of the heating and the chains (permissions.app), the rest of the API stays closed to the apps.

const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDeconz, withHost, connected, ADA } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };

test('a household device gets the house\'s devices as quick actions and runs them', () => withHost({ gateways: [fakeDeconz()] }, async (host) => {
  const { by } = await connected(host);
  const list = await host.quickActions(HH);
  assert.ok(list.length > 0);
  assert.ok(list.every((a) => a.household === true));
  assert.ok(list.some((a) => a.title === 'Stehlampe'));
  const r = await host.runQuickAction(HH, `light:${by('Stehlampe').id}`, 'de', { state: 'off' });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.body.ok, true, JSON.stringify(r));
  // a person without devices still gets nothing; a not signed-in person neither
  assert.deepEqual(await host.quickActions(ADA), []);
  assert.deepEqual(await host.quickActions({ ...ADA, loggedIn: false }), []);
  const m = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(m.version, '1.23.0');
  assert.equal(m.permissions.app, true);
  assert.deepEqual(m.app, { household: { api: [['GET', 'portal/heating'], ['POST', 'portal/heating/rooms/*'], ['GET', 'portal/chains'], ['POST', 'portal/chains/*/run']] } });
}));

test('the apps reach only the heating and the chains of the API; a household device nothing else either', () => withHost({ gateways: [fakeDeconz()] }, async (host) => {
  const { by } = await connected(host);
  const lamp = by('Stehlampe').id;
  const app = (user, method, p, body) => host.request({ method, path: p, body: body === undefined ? null : body, user });
  // a person's app token (GateControl: portal, loggedIn, app): the portal's devices and the admin API stay closed
  const ada = { ...ADA, portal: true, loggedIn: true, app: true };
  assert.equal((await app(ada, 'GET', '/portal')).status, 404);
  assert.equal((await app(ada, 'POST', `/portal/resources/${lamp}/state`, { patch: { on: false } })).status, 404);
  assert.equal((await app({ id: 1, name: 'admin', role: 'admin', portal: true, loggedIn: true, app: true }, 'GET', '/resources')).status, 403);
  assert.deepEqual([(await app(ada, 'GET', '/portal/heating')).status, (await app(ada, 'GET', '/portal/chains')).status], [200, 200]);
  // a household device: the host lets only app.household.api through
  assert.equal((await app(HH, 'GET', '/portal')).status, 403);
  assert.equal((await app(HH, 'POST', `/portal/resources/${lamp}/state`, { patch: { on: false } })).status, 403);
  const heat = await app(HH, 'GET', '/portal/heating');
  assert.deepEqual([heat.status, heat.json.admin, heat.json.plans], [200, false, []]);
  assert.deepEqual([(await app(HH, 'GET', '/portal/chains')).status, (await app(HH, 'GET', '/portal/chains')).json.chains], [200, []]);
}));
