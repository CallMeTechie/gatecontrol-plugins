'use strict';

// 1.7.0 — a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household, kiosk,
// not signed in; owner the household account): the house's media (the sources everyone sees) with a Jellyfin sign-in
// of its own; every person casts to it ("Auf TV abspielen") and it answers the device that started the session.
// plugin.json app.household: the app API v1 and the signal topic media_signal (pushDevices: only to the TV a cast names).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, withJellyfin, pair, MILA, JONAS, DEVICES, USERS } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };
const SESSION = 'a1b2c3d4e5f6a1b2c3d4e5f6';
// the household account: GateControl lists its devices (gc.devices.list) like a person's
const hostOpts = () => ({ devices: devices(), host: { users: [...USERS, { id: 90, name: 'Haushalt', role: 'user' }] } });
const devices = () => [...DEVICES().filter((d) => d.id !== '12'), { id: '91', userId: HH.id, name: 'Wohnzimmer-TV', platform: 'android', clientType: 'android-tv', online: true }];
const play = (x = {}) => ({ v: 1, session: SESSION, seq: 0, at: 1764000000000, type: 'cast.play', source: { id: 'jf-1', kind: 'jellyfin' },
  item: { id: 'item-1', name: 'Kobaltnacht', kind: 'movie' }, ...x });

test('a household device sees the house\'s sources and signs in to Jellyfin as itself', async () => {
  const t = await setup(hostOpts());
  try {
    await withJellyfin(t);
    const r = await t.appReq(HH, '91', 'GET', 'sources');
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.deepEqual(r.sources.map((s) => s.id), ['jf-1']);
    // not linked yet: the administrator links the household row with a Jellyfin user
    assert.equal((await pair(t, HH, '91')).code, 'no_mapping');
    const ppl = await t.adminReq('GET', 'people');
    const row = ppl.people.find((x) => x.id === HH.id);
    assert.ok(row && row.media.effective === true, JSON.stringify(row));
    const jfId = ppl.jellyfinUsers['jf-1'][0].id;
    const m = await t.adminReq('PUT', `sources/jf-1/mapping/${HH.id}`, { jfUserId: jfId });
    assert.equal(m.status, 200, JSON.stringify(m));
    const p = await pair(t, HH, '91');
    assert.equal(p.status, 200, JSON.stringify(p));
  } finally { await t.host.close(); }
});

test('cast: every person casts to the household TV, the TV answers only the device of the session', async () => {
  const t = await setup(hostOpts());
  try {
    await withJellyfin(t);
    await t.appReq(HH, '91', 'GET', 'sources'); // the TV asked once: the plugin knows the household
    const targets = await t.appReq(MILA, '11', 'GET', 'cast/targets');
    assert.deepEqual(targets.devices.map((d) => [d.id, d.kind]), [['91', 'tv']]);
    let r = await t.appReq(MILA, '11', 'POST', `cast/${SESSION}/message`, { to: '91', body: play() });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(t.host.events.at(-1).users, [HH.id]);
    const push = t.host.notifications.at(-1);
    assert.deepEqual([push.topic, push.users, push.devices], ['media_signal', [HH.id], ['91']]);
    // the TV answers Mila's phone (and nobody else)
    r = await t.appReq(HH, '91', 'POST', `cast/${SESSION}/message`, { to: '11', body: { v: 1, session: SESSION, seq: 1, at: 1764000001000, type: 'cast.state', state: 'playing' } });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(t.host.events.at(-1).users, [MILA.id]);
    r = await t.appReq(HH, '91', 'POST', `cast/${SESSION}/message`, { to: '21', body: { v: 1, session: SESSION, seq: 2, at: 1764000002000, type: 'cast.state', state: 'playing' } });
    assert.equal(r.code, 'no_access', 'not the device of the session');
    r = await t.appReq(HH, '91', 'POST', 'cast/bbbbbbbbbbbbbbbb/message', { to: '11', body: { v: 1, session: 'bbbbbbbbbbbbbbbb', seq: 1, at: 1, type: 'cast.state', state: 'playing' } });
    assert.equal(r.code, 'no_access', 'no session');
    // Jonas may cast to it as well
    assert.deepEqual((await t.appReq(JONAS, '21', 'GET', 'cast/targets')).devices.map((d) => d.id), ['91']);
  } finally { await t.host.close(); }
});

test('plugin.json (1.7.0): app.household — the app API v1 and media_signal', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(m.version, '1.7.0');
  const api = m.app.household.api.map(([x, p]) => `${x} ${p}`);
  for (const want of ['GET v1/sources', 'POST v1/jellyfin/pair', 'POST v1/cast/*/message', 'GET v1/cast/targets']) assert.ok(api.includes(want), want);
  assert.deepEqual(m.app.household.pushDevices, ['media_signal'], 'only to the TV a cast names');
});
