'use strict';

// 1.8.0 — a person signed in on a household TV ("Am TV anmelden", GateControl ≥ 1.330.0): the TV asks with the person
// as viewer (user.shared: true, user.device the TV of the household account). Jellyfin switches to the person (their
// own sign-in on that TV, the slot "<tv>~<person>"), the household's sign-in stays; without a mapping or right the
// household's stays (personProblem). Shares and casts stay the household's. Asking as the household again ends the
// person's sign-in at once; the reconcile ends a forgotten one after the longest sign-in.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, withJellyfin, withShare, pair, MILA, JONAS, BUERO, DEVICES } = require('./helpers');
const store = require('../server/store');

const HH_ID = 90;
const HH = { id: HH_ID, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };
// a person on the household TV, as GateControl 1.330.0 hands them to the plugin routes
const signedIn = (u) => ({ ...u, portal: true, loggedIn: true, app: true, shared: true });
const SESSION = 'a1b2c3d4e5f6a1b2c3d4e5f6';
// GateControl: the household account is no person (never in gc.users.list), its TV is listed by gc.devices.list
const hostOpts = () => ({ devices: devices(), host: { household: { id: HH_ID, name: 'Haushalt' } } });
const devices = () => [...DEVICES().filter((d) => d.id !== '12'), { id: '91', userId: HH_ID, name: 'Wohnzimmer-TV', platform: 'android', clientType: 'android-tv', online: true }];

/** The household TV linked with the Jellyfin user "gast" and signed in as the household. */
async function householdTv(t) {
  await withJellyfin(t);
  await t.appReq(HH, '91', 'GET', 'sources');
  const ppl = await t.adminReq('GET', 'people');
  const gast = ppl.jellyfinUsers['jf-1'].find((u) => u.name === 'gast');
  assert.equal((await t.adminReq('PUT', `sources/jf-1/mapping/${HH_ID}`, { jfUserId: gast.id })).status, 200);
  const p = await pair(t, HH, '91');
  assert.equal(p.status, 200, JSON.stringify(p));
  return (await t.appReq(HH, '91', 'GET', 'sources')).sources[0];
}

const reconcile = async () => {
  require('../server/index')._state.lastReconcile = 0;
  await new Promise((r) => setTimeout(r, 5));
};

test('signed in on the TV: Jellyfin switches to the person, the household\'s sign-in stays', async () => {
  const t = await setup(hostOpts());
  try {
    const house = await householdTv(t);
    assert.equal(house.paired, true);
    assert.equal(house.user.name, 'gast');
    assert.equal(house.personal, undefined);
    const l = await t.appReq(signedIn(MILA), '91', 'GET', 'sources');
    assert.equal(l.status, 200, JSON.stringify(l));
    const s = l.sources.find((x) => x.id === 'jf-1');
    assert.equal(s.personal, true);
    assert.equal(s.personProblem, undefined);
    assert.equal(s.user.name, 'mila');
    assert.equal(s.paired, false);
    assert.notEqual(s.device.id, house.device.id, 'a Jellyfin device of its own for the person on this TV');
    assert.equal(s.device.name, 'GateControl · Wohnzimmer-TV · Mila');
    assert.equal(l.deviceId, '91');
    assert.notEqual(l.rev, (await t.appReq(HH, '91', 'GET', 'sources')).rev, 'another list: the app loads it anew');
    // the person signs in to Jellyfin on the TV
    const p = await pair(t, signedIn(MILA), '91');
    assert.equal(p.status, 200, JSON.stringify(p));
    assert.equal(p.userName, 'mila');
    assert.equal(p.deviceId, s.device.id);
    assert.equal((await t.appReq(signedIn(MILA), '91', 'POST', 'jellyfin/paired', { sourceId: 'jf-1', jellyfinDeviceId: s.device.id })).ok, true);
    assert.equal((await t.appReq(signedIn(MILA), '91', 'GET', 'sources')).sources[0].paired, true);
    // both sign-ins in Jellyfin; the TV stays the household's device
    assert.equal(t.jelly.state.devices.get(house.device.id).LastUserName, 'gast');
    assert.equal(t.jelly.state.devices.get(s.device.id).LastUserName, 'mila');
    const known = await store.one(t.host.gc, 'SELECT user_id FROM known_devices WHERE device_id = ?', ['91']);
    assert.equal(known.user_id, HH_ID);
    // the devices tab shows the person's sign-in beside the household's
    const tv = (await t.adminReq('GET', 'devices')).devices.find((x) => x.id === '91');
    assert.deepEqual(tv.jellyfin.map((x) => [x.user, !!x.person]).sort(), [['gast', false], ['mila', true]]);
    assert.ok((await t.adminReq('GET', 'log')).log.some((x) => x.text === 'Wohnzimmer-TV · Mila bei Jellyfin (DS918+) als mila angemeldet (am Fernseher angemeldet)'));

    // signed out (also automatically): the TV asks as the household — the person's Jellyfin device goes at once
    const before = t.host.notifications.length;
    const back = await t.appReq(HH, '91', 'GET', 'sources');
    assert.equal(back.sources[0].paired, true, 'the household\'s sign-in is still there');
    assert.equal(back.sources[0].device.id, house.device.id);
    assert.equal(t.jelly.state.devices.has(s.device.id), false, 'the person\'s token is worthless');
    assert.equal(t.jelly.state.devices.has(house.device.id), true);
    assert.equal(t.host.notifications.slice(before).filter((n) => n.topic === 'media_signal').length, 0, 'no signal: the TV dropped it itself');
    assert.equal((await store.all(t.host.gc, "SELECT * FROM pairings WHERE device_id LIKE '91~%'")).length, 0);
    assert.ok((await t.adminReq('GET', 'log')).log.some((x) => /bei Jellyfin abgemeldet \(DS918\+, am Fernseher abgemeldet\)/.test(x.text)));
  } finally { await t.host.close(); }
});

test('no Jellyfin user for the person, no right: the household\'s stays, with personProblem', async () => {
  const t = await setup(hostOpts());
  try {
    const house = await householdTv(t);
    // Mila deliberately without a Jellyfin user
    assert.equal((await t.adminReq('PUT', `sources/jf-1/mapping/${MILA.id}`, { jfUserId: null })).status, 200);
    let l = await t.appReq(signedIn(MILA), '91', 'GET', 'sources');
    let s = l.sources[0];
    assert.equal(s.personal, undefined);
    assert.equal(s.personProblem, 'no_mapping');
    assert.equal(s.device.id, house.device.id);
    assert.equal(s.user.name, 'gast');
    assert.equal(s.paired, true, 'the TV keeps its household access');
    assert.equal(s.problem, null);
    // a sign-in in that state is the household's (e.g. after it was revoked meanwhile)
    const p = await pair(t, signedIn(MILA), '91');
    assert.equal(p.status, 200, JSON.stringify(p));
    assert.equal(p.userName, 'gast');
    assert.equal((await store.all(t.host.gc, "SELECT * FROM pairings WHERE device_id LIKE '91~%'")).length, 0);
    // no right "Medien" at all (no family): the household's, no_access
    l = await t.appReq(signedIn(BUERO), '91', 'GET', 'sources');
    assert.equal(l.media, true);
    s = l.sources[0];
    assert.equal(s.personProblem, 'no_access');
    assert.equal(s.device.id, house.device.id);
  } finally { await t.host.close(); }
});

test('shares and casts stay the household\'s while a person is signed in', async () => {
  const t = await setup(hostOpts());
  try {
    await householdTv(t);
    await withShare(t);
    const l = await t.appReq(signedIn(MILA), '91', 'GET', 'sources');
    assert.deepEqual(l.sources.map((x) => x.id), ['jf-1', 'sh-1']);
    const sec = await t.appReq(signedIn(MILA), '91', 'GET', 'sources/sh-1/secret');
    assert.equal(sec.status, 200, JSON.stringify(sec));
    const d = await store.one(t.host.gc, 'SELECT user_id FROM deliveries WHERE device_id = ? AND source_id = ?', ['91', 'sh-1']);
    assert.equal(d.user_id, HH_ID, 'handed out to the household\'s TV');
    // Jonas casts to the TV; the TV (Mila signed in) answers Jonas' phone as the household's receiver
    t.devices.push({ id: '22', userId: JONAS.id, name: 'Handy von Jonas', platform: 'android', online: true });
    const play = { v: 1, session: SESSION, seq: 0, at: 1764000000000, type: 'cast.play', source: { id: 'jf-1', kind: 'jellyfin' }, item: { id: 'item-1', name: 'Kobaltnacht', kind: 'movie' } };
    assert.equal((await t.appReq(JONAS, '22', 'POST', `cast/${SESSION}/message`, { to: '91', body: play })).ok, true);
    const r = await t.appReq(signedIn(MILA), '91', 'POST', `cast/${SESSION}/message`, { to: '22', body: { v: 1, session: SESSION, seq: 1, at: 1764000001000, type: 'cast.state', state: 'playing' } });
    assert.equal(r.ok, true, JSON.stringify(r));
    // and Mila's own phone is among the TV's targets while she is signed in
    const targets = await t.appReq(signedIn(MILA), '91', 'GET', 'cast/targets');
    assert.equal(targets.status, 200, JSON.stringify(targets));
  } finally { await t.host.close(); }
});

test('reconcile: the household\'s TV keeps its sign-in; a person\'s sign-in ends after the longest session', async () => {
  const t = await setup(hostOpts());
  try {
    const house = await householdTv(t);
    await pair(t, signedIn(MILA), '91');
    assert.equal(t.jelly.state.devices.size, 2);
    // the household account is not in gc.users.list: its TV is no removed device
    await reconcile();
    await t.host.tick();
    assert.equal(t.jelly.state.devices.has(house.device.id), true, 'household sign-in kept');
    assert.equal(t.jelly.state.devices.size, 2, 'a fresh person sign-in kept');
    // the TV never asked as the household again (switched off): after 4.5 h the person's sign-in ends
    await store.run(t.host.gc, "UPDATE pairings SET created_at = ? WHERE device_id = '91~1'", [Date.now() - 5 * 3600 * 1000]);
    const before = t.host.notifications.length;
    await reconcile();
    await t.host.tick();
    assert.equal(t.jelly.state.devices.size, 1);
    assert.equal(t.jelly.state.devices.has(house.device.id), true);
    assert.equal(t.host.notifications.slice(before).filter((n) => n.topic === 'media_signal').length, 0);
    // a person's mapping changed during the session: their sign-in ends, the TV hears it as the household's
    await pair(t, signedIn(MILA), '91');
    const before2 = t.host.notifications.length;
    const ppl = await t.adminReq('GET', 'people');
    const lenaJf = ppl.jellyfinUsers['jf-1'].find((u) => u.name === 'lena');
    await t.adminReq('PUT', `sources/jf-1/mapping/${MILA.id}`, { jfUserId: lenaJf.id });
    await reconcile();
    await t.host.tick();
    assert.equal(t.jelly.state.devices.size, 1);
    const sig = t.host.notifications.slice(before2).find((n) => n.topic === 'media_signal');
    assert.ok(sig, 'signal sent');
    assert.deepEqual([sig.users, sig.devices, sig.data.kind], [[HH_ID], ['91'], 'media.revoke']);
    // the TV removed in GateControl: the persons' sign-ins on it go as well
    await pair(t, signedIn(MILA), '91');
    assert.equal(t.jelly.state.devices.size, 2);
    await t.host.devicesChanged({ removed: [{ id: '91', userId: HH_ID, name: 'Wohnzimmer-TV', platform: 'android', reason: 'revoked' }] });
    assert.equal(t.jelly.state.devices.size, 0);
  } finally { await t.host.close(); }
});

test('the app signs out of Jellyfin while a person is signed in: only the person\'s sign-in goes', async () => {
  const t = await setup(hostOpts());
  try {
    const house = await householdTv(t);
    await pair(t, signedIn(MILA), '91');
    const r = await t.appReq(signedIn(MILA), '91', 'DELETE', 'jellyfin/device');
    assert.deepEqual(r.sources, ['jf-1'], JSON.stringify(r));
    assert.equal(t.jelly.state.devices.size, 1);
    assert.equal(t.jelly.state.devices.has(house.device.id), true);
  } finally { await t.host.close(); }
});

test('plugin.json (1.8.0)', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(m.version, '1.8.0');
});
