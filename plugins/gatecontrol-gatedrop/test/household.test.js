'use strict';

// GateDrop 1.8.0 — a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household,
// kiosk, not signed in; owner the household account): open for everyone from its first request, every person sends to
// it through the server; it only receives (pending, the file, opened) and never sends. plugin.json app.household:
// the receiving routes, the files (media) and the topic received to the named TV only (pushDevices).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withHost, devices, ANNA, MARC, PDF } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };
const withTv = () => [...devices(), { id: 'hh-tv', userId: HH.id, name: 'Wohnzimmer-TV', platform: 'android', clientType: 'android-tv', online: true }];
const tv = (c) => (m, p, b, q) => c.call({ ...HH, device: { id: 'hh-tv', platform: 'android', clientType: 'android-tv' } }, m, p, b, q);

test('everyone sends to the household TV; it receives through the server and never sends', async () => {
  await withHost({ devices: withTv(), household: { id: HH.id } }, async (host, c) => {
    // the TV asked once: it is open for everyone
    assert.equal((await tv(c)('GET', 'pending')).status, 200);
    for (const [who, dev] of [[ANNA, 'anna-phone'], [MARC, 'marc-phone']]) {
      const t = (await c.as(who, dev)('GET', 'targets')).json;
      assert.ok(t.peopleDevices.some((d) => d.id === 'hh-tv' && d.owner.id === HH.id), `${who.name}: ${JSON.stringify(t.peopleDevices)}`);
    }
    const m = await c.upload(ANNA, PDF, 'application/pdf');
    const r = (await c.as(ANNA, 'anna-phone')('POST', 'sends', { items: [{ mediaId: m, name: 'rezept.pdf' }], to: { devices: ['hh-tv'] } })).json;
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(r.deliveries.map((d) => [d.kind, d.target, d.status]), [['device', 'hh-tv', 'delivered']]);
    const push = c.pushes().filter((p) => !p.silent).at(-1);
    assert.deepEqual([push.topic, push.users, push.devices], ['received', [HH.id], ['hh-tv']]);
    assert.deepEqual((await tv(c)('GET', 'pending')).json.items.map((s) => s.id), [r.id]);
    assert.equal((await tv(c)('GET', `items/${m}`)).status, 200);
    assert.equal(await host.plugin.mediaAccess({ user: HH, mediaId: m, owner: ANNA.id }, host.gc), true, 'the file for the TV it was sent to');
    assert.deepEqual((await tv(c)('POST', `sends/${r.id}/opened`)).json.send.deliveries.map((d) => [d.target, d.status]), [['hh-tv', 'opened']]);
    // it never sends, lists no people, changes nothing
    for (const [meth, p, b] of [['GET', 'targets'], ['POST', 'sends', { text: 'x', to: { people: [ANNA.id] } }], ['PUT', 'device', { receiveFrom: 'self' }], ['GET', `sends/${r.id}`]]) {
      assert.equal((await tv(c)(meth, p, b || null)).status, 403, `${meth} ${p}`);
    }
  });
});

test('plugin.json (1.8.0): app.household — receiving only, the files, received to the named TV', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(m.version, '1.8.0');
  const api = m.app.household.api.map(([x, p]) => `${x} ${p}`);
  for (const want of ['GET pending', 'GET inbox', 'GET items/*', 'GET device', 'POST sends/*/opened', 'POST transfers/*/result']) assert.ok(api.includes(want), want);
  for (const never of ['GET targets', 'POST sends', 'PUT device', 'DELETE links/*']) assert.ok(!api.includes(never), never);
  assert.equal(m.app.household.media, true);
  assert.deepEqual(m.app.household.pushDevices, ['received']);
});
