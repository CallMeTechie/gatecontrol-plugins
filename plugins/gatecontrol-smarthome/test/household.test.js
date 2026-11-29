'use strict';

// 1.22.0 — a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household, kiosk,
// not signed in): the quick actions of every enabled device of the house (lights, plugs, groups, scenes, covers),
// marked household: true; its runs need no owner. plugin.json app.household: {} (quick actions only, no API).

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
  assert.equal(m.version, '1.22.0');
  assert.deepEqual(m.app, { household: {} });
}));
