'use strict';

// 2.3.0 — a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household, kiosk,
// not signed in): the power toggle of every enabled air conditioner of the house, marked household: true, without an
// owner. plugin.json app.household: {} (quick actions only, no API).

const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeAc, fakeCloud, withHost, asAdmin, connectCloud, ADA } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };
const A = '153931628798542';

test('a household device switches the house\'s air conditioners', () => {
  const dev = fakeAc({ power: true, mode: 'cool', targetTemp: 22 });
  const cloud = fakeCloud({ devices: { [A]: dev }, appliances: [{ id: A, sn: 'SN-A', name: 'Wohnzimmer', type: '0xAC', onlineStatus: '1' }] });
  return withHost({ cloud }, async (host) => {
    await connectCloud(host, cloud);
    const id = (await asAdmin(host, 'POST', '/devices', { transport: 'cloud', cloud_appliance_id: A, name: 'Wohnzimmer' })).json.device.id;
    const list = await host.quickActions(HH);
    assert.equal(list.length, 1);
    assert.equal(list[0].household, true);
    const r = await host.runQuickAction(HH, list[0].id, 'de', { state: 'off' });
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.equal(r.body.ok, true, JSON.stringify(r));
    assert.equal(dev.state.power, false);
    assert.deepEqual(await host.quickActions(ADA), [], 'Ada owns nothing');
    assert.ok(Number.isInteger(id));
    await new Promise((res) => setTimeout(res, 300));
    const m = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'plugin.json'), 'utf8'));
    assert.equal(m.version, '2.3.0');
    assert.deepEqual(m.app, { household: {} });
  });
});
