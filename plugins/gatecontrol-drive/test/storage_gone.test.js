'use strict';

// A storage target that no longer exists (1.37.1, server/sync.js, server/files.js): the same file uploaded again gets its
// bytes back under the same media id; removed for good, a file without bytes goes — or its newest version takes its place.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { withHost, ANNA, MARC, FAMILY } = require('./helpers');

const AREA = `f${FAMILY}`;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

test('the same file again: check asks for it, commit brings the bytes back — no version, no change for anyone', async () => {
  await withHost({ storageGone: true }, async (host, c) => {
    const a = c.as(ANNA);
    const fam = await c.area(ANNA, 'family');
    const node = (await c.put(ANNA, fam.rootId, 'Foto.jpg', 'bild')).json.node;
    const q = { parentId: fam.rootId, name: 'Foto.jpg', sha256: sha('bild'), size: 4 };
    assert.equal((await a('POST', 'uploads/check', q)).json.same, true);
    host.mediaGone([node.mediaId]);
    assert.deepEqual((await a('POST', 'uploads/check', q)).json, { ok: true, exists: false, same: false, node: null });
    const latest = (await a('GET', 'me')).json.latest;
    const r = await c.put(ANNA, fam.rootId, 'Foto.jpg', 'bild');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.created, false);
    assert.deepEqual([r.json.node.id, r.json.node.rev, r.json.node.mediaId], [node.id, node.rev, node.mediaId]);
    assert.equal((await a('GET', 'me')).json.latest, latest, 'nothing in the change log');
    assert.equal((await a('GET', `nodes/${node.id}/versions`)).json.versions.length, 0);
    assert.equal((await a('POST', 'uploads/check', q)).json.same, true);
    // other content is a conflict as always
    host.mediaGone([node.mediaId]);
    assert.equal((await c.put(ANNA, fam.rootId, 'Foto.jpg', 'anderes')).status, 409);
  });
});

test('removed for good: files without bytes go, an older version that is here becomes the file', async () => {
  await withHost({ storageGone: true }, async (host, c) => {
    const a = c.as(ANNA);
    const fam = await c.area(ANNA, 'family');
    const put = async (name, data, o) => (await c.put(ANNA, fam.rootId, name, data, o)).json.node;
    const lost = await put('Weg.txt', 'weg');
    const stays = await put('Bleibt.txt', 'bleibt');
    const v1 = await put('Brief.txt', 'eins');
    const v2 = await put('Brief.txt', 'zwei!', { onConflict: 'version' });
    const v3 = await put('Brief.txt', 'drei!!', { onConflict: 'version' });
    const t1 = await put('Korb.txt', 'alt');
    const t2 = await put('Korb.txt', 'neuer', { onConflict: 'version' });
    await a('DELETE', `nodes/${t2.id}`);
    // of the letter only the oldest version is on the server
    host.mediaGone([lost.mediaId, v2.mediaId, v3.mediaId, t2.mediaId]);
    await host.mediaLost(AREA);
    assert.equal(host.asksLost, true, 'GateControl sees that Drive knows `lost`');
    assert.equal((await a('GET', `nodes/${lost.id}`)).status, 404);
    assert.equal((await a('GET', `nodes/${stays.id}`)).json.node.mediaId, stays.mediaId);
    const letter = (await c.as(MARC)('GET', `nodes/${v1.id}/versions`)).json;
    assert.deepEqual([letter.current.size, letter.versions.length], [4, 0]);
    assert.equal((await a('GET', `nodes/${v1.id}`)).json.node.mediaId, v1.mediaId);
    assert.equal((await host.mediaGet(ANNA, v1.mediaId)).status, 200);
    const back = await a('POST', `trash/${t2.id}/restore`);
    assert.equal(back.status, 200, JSON.stringify(back.json));
    assert.equal(back.json.node.mediaId, t1.mediaId);
    const ops = (await a('GET', 'changes', null, { since: 0 })).json.changes.filter((x) => x.device === 'nas').map((x) => x.op);
    assert.deepEqual(ops.sort(), ['purge', 'update']);
    // deleted on a NAS (not lost): the versions go with the file, as always
    await put('Bleibt.txt', 'bleibt 2', { onConflict: 'version' });
    await host.mediaScan(AREA, [{ type: 'removed', path: 'Bleibt.txt' }]);
    assert.equal((await a('GET', `nodes/${stays.id}`)).status, 404);
  });
});
