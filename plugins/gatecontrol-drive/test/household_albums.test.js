'use strict';

// 1.34.0 — family albums on the TV without signing in (household devices, GateControl ≥ 1.329.0): only albums someone
// with access shared for the household (PATCH albums/<id> { household }), taken back by any of them; the share holds
// only while the person who shared it still reads the album (else it is cleared); never a whole album switched on in
// the portal for the wall tablets, never an album of one's own files.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withHost, ANNA, MARC, LENA, BOB, FAMILY } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };

async function pic(c, user, area, name, day) {
  return (await c.put(user, area.rootId, name, `${name}-bytes`, { mime: 'image/jpeg', takenAt: Date.UTC(2026, 3, day) })).json.node;
}
const days = (r) => r.json.items.map((x) => new Date(x.takenAt).getUTCDate()).sort((a, b) => a - b);

test('a family album shared for the household: on the TV without signing in, taken back, gone with the access', async () => {
  await withHost({ gatecontrol: '1.210.0' }, async (host, c) => {
    const hh = (m, p, b, q) => c.call(HH, m, p, b, q);
    const anna = c.as(ANNA);
    const marc = c.as(MARC);
    const fam = await c.area(ANNA, 'family');
    const mine = await c.area(ANNA, 'mine');
    const p1 = await pic(c, ANNA, fam, 'Fest.jpg', 1);
    const p2 = await pic(c, ANNA, fam, 'Garten.jpg', 2);
    const own = await pic(c, ANNA, mine, 'Privat.jpg', 3);
    assert.ok((await anna('GET', 'me')).json.features.includes('householdAlbums'));
    const al = (await anna('POST', 'albums', { name: 'Sommer', areaId: fam.id })).json.album;
    assert.deepEqual([al.household, al.householdBy, al.canHousehold], [false, null, true]);
    await anna('POST', `albums/${al.id}/items`, { ids: [p1.id, p2.id] });
    // not shared: nothing on the TV, also not when it is in the frame of the wall tablets
    await anna('PATCH', `albums/${al.id}`, { frame: true });
    assert.deepEqual((await hh('GET', 'frame')).json.items, []);
    // Marc (a member of the family) shares it for the household
    let r = await marc('PATCH', `albums/${al.id}`, { household: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.album.household, r.json.album.householdBy], [true, MARC.id]);
    assert.deepEqual((await anna('GET', 'albums')).json.albums.find((x) => x.id === al.id).household, true, 'Anna sees the share');
    r = await hh('GET', 'frame');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(days(r), [1, 2]);
    for (const it of r.json.items) assert.match(it.url, /\/preview\?size=large$/, 'preview-only');
    // still only GET frame for the TV
    assert.equal((await hh('GET', 'albums')).status, 403);
    assert.equal((await hh('PATCH', `albums/${al.id}`, { household: false })).status, 403);
    // Anna takes it back (anyone with access may)
    r = await anna('PATCH', `albums/${al.id}`, { household: false });
    assert.deepEqual([r.json.album.household, r.json.album.householdBy], [false, null]);
    assert.deepEqual((await hh('GET', 'frame')).json.items, []);
    assert.equal((await hh('GET', 'frame')).json.on, true);
    // Marc shares it again — then leaves the family: the share no longer holds and is cleared
    await marc('PATCH', `albums/${al.id}`, { household: true });
    assert.deepEqual(days(await hh('GET', 'frame')), [1, 2]);
    host.editGroups.removeMember(FAMILY, MARC.id);
    assert.equal((await anna('GET', 'albums')).json.albums.find((x) => x.id === al.id).household, false, 'not shown as shared any more');
    assert.deepEqual((await hh('GET', 'frame')).json.items, []);
    assert.equal((await host.gc.db.get('SELECT household_by FROM albums WHERE id = ?', [al.id])).row.household_by, null, 'cleared');
    host.editGroups.setMember(FAMILY, MARC.id, 'parent');
    assert.deepEqual((await hh('GET', 'frame')).json.items, [], 'back in the family: not shared again by itself');
    // the setting frame_on off: nothing
    await anna('PATCH', `albums/${al.id}`, { household: true });
    assert.deepEqual(days(await hh('GET', 'frame')), [1, 2]);
    host.settings.frame_on = false;
    assert.deepEqual((await hh('GET', 'frame')).json.items, []);
    host.settings.frame_on = true;
    // who may not: a child of the family, someone without access, an album of one's own files, a bad value
    assert.equal((await c.as(LENA)('PATCH', `albums/${al.id}`, { household: false })).status, 403);
    assert.equal((await c.as(BOB)('PATCH', `albums/${al.id}`, { household: false })).status, 404);
    const priv = (await anna('POST', 'albums', { name: 'Ich' })).json.album;
    await anna('POST', `albums/${priv.id}/items`, { ids: [own.id] });
    assert.equal(priv.canHousehold, false);
    r = await anna('PATCH', `albums/${priv.id}`, { household: true });
    assert.deepEqual([r.status, r.json.field], [403, 'household']);
    assert.equal((await anna('PATCH', `albums/${al.id}`, { household: 'yes' })).status, 400);
    assert.deepEqual(days(await hh('GET', 'frame')), [1, 2], 'nothing of the own files');
  });
});

test('the household share needs only access: shared alone it does not touch name, cover or frame', async () => {
  await withHost({ gatecontrol: '1.210.0' }, async (host, c) => {
    const anna = c.as(ANNA);
    const fam = await c.area(ANNA, 'family');
    const al = (await anna('POST', 'albums', { name: 'Winter', areaId: fam.id })).json.album;
    const r = await c.as(MARC)('PATCH', `albums/${al.id}`, { household: true });
    assert.deepEqual([r.json.album.name, r.json.album.frame, r.json.album.household], ['Winter', false, true]);
    // a share of someone else that still holds stays theirs
    const again = await anna('PATCH', `albums/${al.id}`, { household: true });
    assert.equal(again.json.album.householdBy, MARC.id);
  });
});
