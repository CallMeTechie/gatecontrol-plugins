'use strict';

// 1.12.0 — household devices (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household,
// kiosk: true, loggedIn: false): the household's right on every lock and every camera from the settings
// (householdLevel default 'open' — the front door without signing in, householdCameras default on), the quick
// actions marked household: true, the doorbell to the household, and plugin.json app.household.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withDoor, app, kiosk, ANNA } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };

test('a household device opens the front door without signing in (default) and sees the locks', () => withDoor({}, async (host, { call, lockId, openerId, bridge }) => {
  const me = (await call(HH, 'GET', '/me')).json;
  assert.equal(me.me.canAct, true);
  assert.deepEqual(me.locks.map((l) => l.id).sort(), [lockId, openerId].sort());
  for (const a of ['unlock', 'lock', 'open']) {
    const r = await call(HH, 'POST', `/locks/${lockId}/${a}`);
    assert.equal(r.status, 200, `${a}: ${JSON.stringify(r.json)}`);
  }
  assert.equal(bridge.requests.filter((r) => r.path === '/lockAction').length, 3);
  // the history names the device
  const h = (await call(app(ANNA), 'GET', '/history')).json.items;
  assert.ok(h.some((x) => x.userName === 'Wohnzimmer-TV'));
  // a kiosk device of a person still only looks
  assert.equal((await call(kiosk(ANNA), 'POST', `/locks/${lockId}/unlock`)).json.code, 'read_only');
}));

test('householdLevel and householdCameras: lock only, view only, nothing', () => withDoor({}, async (host, { call, admin, lockId }) => {
  await call(HH, 'GET', '/me'); // remembered
  assert.equal((await admin('PUT', 'settings', { householdLevel: 'lock' })).status, 200);
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/unlock`)).status, 200);
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/open`)).json.code, 'no_right');
  await admin('PUT', 'settings', { householdLevel: 'view' });
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/unlock`)).json.code, 'no_right');
  assert.ok((await call(HH, 'GET', '/me')).json.locks.length > 0, 'view: the locks are shown');
  await admin('PUT', 'settings', { householdLevel: 'none', householdCameras: false });
  assert.deepEqual((await call(HH, 'GET', '/me')).json.locks, []);
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/unlock`)).status, 404);
  assert.equal((await admin('PUT', 'settings', { householdLevel: 'everything' })).status, 400);
  const s = (await admin('GET', 'settings')).json.config;
  assert.deepEqual([s.householdLevel, s.householdCameras], ['none', false]);
}));

// 1.13.0 — the administrator chooses the locks one by one (householdLocks): the level only on the chosen ones, the
// others the TV only sees (while householdCameras is on), checked on the server, also for quick actions
test('householdLocks: only the chosen locks may be worked; default every lock, also when the page is saved', () => withDoor({}, async (host, { call, admin, lockId, openerId }) => {
  await call(HH, 'GET', '/me'); // remembered
  let s = (await admin('GET', 'settings')).json;
  assert.equal(s.config.householdLocks, null, 'default: every lock (as before 1.13.0)');
  assert.deepEqual(s.locks.map((l) => l.id).sort(), [lockId, openerId].sort(), 'the locks to choose');
  assert.ok(s.locks.every((l) => typeof l.name === 'string'));
  // saving other settings leaves it alone
  assert.equal((await admin('PUT', 'settings', { motionGapMin: 7 })).json.config.householdLocks, null);
  assert.equal((await call(HH, 'POST', `/locks/${openerId}/open`)).status, 200);
  // only the lock: the opener is seen, never worked — also not through a quick action
  s = (await admin('PUT', 'settings', { householdLocks: [lockId, lockId] })).json;
  assert.deepEqual(s.config.householdLocks, [lockId]);
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/unlock`)).status, 200);
  assert.equal((await call(HH, 'POST', `/locks/${openerId}/open`)).json.code, 'no_right');
  const me = (await call(HH, 'GET', '/me')).json;
  assert.deepEqual(me.locks.map((l) => l.id).sort(), [lockId, openerId].sort(), 'with the cameras on both are seen');
  const qa = await host.quickActions(HH);
  assert.ok(qa.length > 0 && qa.every((a) => !a.id.startsWith(`${openerId}:`)), JSON.stringify(qa.map((a) => a.id)));
  assert.equal((await host.runQuickAction(HH, `${openerId}:open`, 'de')).body.ok, false);
  // a person's rights are not touched
  assert.equal((await call(app(ANNA), 'POST', `/locks/${openerId}/open`)).status, 200);
  // cameras off: the opener is gone for the TV
  await admin('PUT', 'settings', { householdCameras: false });
  assert.deepEqual((await call(HH, 'GET', '/me')).json.locks.map((l) => l.id), [lockId]);
  // none chosen: nothing to work
  await admin('PUT', 'settings', { householdLocks: [] });
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/unlock`)).status, 404);
  // a lock that is gone drops out; null: every lock again
  for (const bad of [['x'], [0], 'all', Array.from({ length: 201 }, (_, i) => i + 1)]) assert.equal((await admin('PUT', 'settings', { householdLocks: bad })).status, 400, JSON.stringify(bad).slice(0, 30));
  await admin('PUT', 'settings', { householdLocks: [999] });
  assert.equal((await call(HH, 'POST', `/locks/${lockId}/unlock`)).status, 404);
  assert.equal((await admin('PUT', 'settings', { householdLocks: null, householdCameras: true })).json.config.householdLocks, null);
  assert.equal((await call(HH, 'POST', `/locks/${openerId}/open`)).status, 200);
}));

test('quick actions for a household device: the locks, marked household: true', () => withDoor({}, async (host, { lockId }) => {
  const list = await host.quickActions(HH);
  assert.ok(list.length > 0);
  assert.ok(list.every((a) => a.household === true));
  assert.ok(list.some((a) => a.id === `${lockId}:toggle`));
  const r = await host.runQuickAction(HH, `${lockId}:toggle`, 'de', { state: 'off' });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.body.ok, true, JSON.stringify(r));
  // a person's phone gets the same actions without the mark
  assert.ok((await host.quickActions(app(ANNA))).every((a) => !('household' in a)));
}));

test('plugin.json: app.household — the door, the cameras, the doorbell; nothing personal', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(m.version, '1.13.0');
  const api = m.app.household.api.map(([meth, p]) => `${meth} ${p}`);
  for (const want of ['GET me', 'POST locks/*/*', 'GET cameras/home', 'GET cameras/home/*/live', 'GET cameras/home/*/still', 'GET events/*']) assert.ok(api.includes(want), want);
  for (const never of ['GET history', 'PUT cameras/*/prefs', 'PUT cameras/home/*/prefs', 'POST modes/*/*']) assert.ok(!api.includes(never), never);
  assert.deepEqual(m.app.household.push, ['doorbell', 'kamera']);
});
