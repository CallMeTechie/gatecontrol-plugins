'use strict';

// GateControl 1.329.0 in the tooling: plugin.json app.household (household devices — a GateControl TV that belongs to
// nobody): checked here by the rules of docs/plugins.md "Household devices" and left out for an older pinned validator;
// the mock host answers a household viewer like GateControl (only app.household.api, quick actions household: true);
// which first-party plugins are on household devices — and that the personal ones are not.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withoutNewerKeys, householdError } = require('../validate');
const lib = require('../lib');

const raw = (household, extra = {}) => ({ permissions: { app: true, notify: true }, notifyTopics: [{ id: 'bell', label: 'Klingel' }], media: { maxBytes: 1, types: ['image/png'] }, app: { household }, ...extra });

test('app.household: api / media / push / pushDevices by the rules of GateControl 1.329.0', () => {
  assert.equal(householdError({ household: { api: [['GET', 'wall'], ['POST', 'tasks/*/done'], ['GET', 'cams/**']], media: true, push: ['bell'], pushDevices: ['bell'] } }, raw()), null);
  assert.equal(householdError({ household: {} }, raw()), null);
  assert.equal(householdError({}, raw()), null);
  assert.equal(householdError({ tv: 1 }, raw()), 'app: invalid');
  assert.equal(householdError({ household: { x: 1 } }, raw()), 'app.household: invalid');
  for (const bad of [[['HEAD', 'x']], [['GET', '/x']], [['GET', 'a//b']], [['GET', '**/a']], [['GET', 'a b']], ['GET x'], [['GET', Array(13).fill('a').join('/')]]]) {
    assert.equal(householdError({ household: { api: bad } }, raw()), 'app.household.api: invalid', JSON.stringify(bad));
  }
  assert.equal(householdError({ household: { api: [['GET', 'x']] } }, raw(null, { permissions: {} })), 'app.household.api: needs permissions.app');
  assert.equal(householdError({ household: { media: true } }, raw(null, { media: undefined })), 'app.household.media: needs media');
  assert.equal(householdError({ household: { push: ['nope'] } }, raw()), 'app.household.push: unknown topic nope');
  assert.equal(householdError({ household: { pushDevices: ['nope'] } }, raw()), 'app.household.pushDevices: unknown topic nope');
  // an older pinned GateControl: left out (it ignores the key anyway), errors reported
  const w = withoutNewerKeys(raw({ api: [['GET', 'wall']] }), '1.328.2');
  assert.deepEqual([w.errors, w.removed, 'app' in w.copy], [[], ['app (1.329.0)'], false]);
  assert.deepEqual(withoutNewerKeys(raw({ api: 'x' }), '1.328.2').errors, ['app.household.api: invalid']);
  assert.deepEqual(withoutNewerKeys(raw({ api: [['GET', 'wall']] }), '1.329.0').removed, [], 'the pinned GateControl knows it');
});

test('the first-party plugins on household devices — and the personal ones never', () => {
  const declares = (id) => {
    const m = lib.readJson(path.join(lib.pluginDir(id), 'plugin.json'));
    return !!(m.app && m.app.household);
  };
  for (const id of ['gatecontrol-door', 'gatecontrol-drive', 'gatecontrol-familie', 'gatecontrol-alltag', 'gatecontrol-smarthome', 'gatecontrol-raumklima', 'gatecontrol-medien', 'gatecontrol-gatedrop']) {
    assert.equal(declares(id), true, id);
  }
  for (const id of ['gatecontrol-mail', 'gatecontrol-messenger', 'gatecontrol-notizen', 'gatecontrol-vault', 'gatecontrol-schule', 'gatecontrol-skoda',
    'gatecontrol-remote', 'gatecontrol-print', 'gatecontrol-proxmox', 'gatecontrol-dns', 'gatecontrol-synology', 'gatecontrol-hello']) {
    if (fs.existsSync(lib.pluginDir(id))) assert.equal(declares(id), false, id);
  }
  // Drive: only the photo frame (photos shared one by one)
  const drive = lib.readJson(path.join(lib.pluginDir('gatecontrol-drive'), 'plugin.json'));
  assert.deepEqual(drive.app.household, { api: [['GET', 'frame']] });
});

test('mock host: a household viewer reaches only app.household.api; a plugin without it is unavailable', async () => {
  const { createHost } = require('../testing/mock-host');
  const HH = { id: 90, name: 'TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };
  const mail = await createHost(lib.pluginDir('gatecontrol-hello'), { users: [{ id: 1, name: 'Ada', role: 'admin' }] });
  try {
    const r = await mail.request({ method: 'GET', path: '/anything', user: HH });
    assert.deepEqual([r.status, r.json.reason], [404, 'plugin_unavailable']);
  } finally { if (typeof mail.close === 'function') await mail.close(); }
});
