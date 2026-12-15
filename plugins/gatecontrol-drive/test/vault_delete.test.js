'use strict';

// "Tresor löschen" (1.35.0, vault.js summary / remove, feature vaultDelete): at once and for good — no trash, no undo.
// Who: the write right and an approved vault device with its proof, or the recovery key's proof; since 1.37.0 with the
// confirmation alone a person with an approved device of the vault ('member') and a manager of the area (in a family's
// area, since 1.36.0, a parent of the family — 'manage'; until 1.36.x only without any approved device). A placeholder
// of "Nur auf diesem Gerät" holds it back (409 local_only with the list of folders). Everything goes: nodes, media of files and versions, keys, devices, placeholders; a push to
// the others with an approved device, the live event 'vault' { event: 'deleted' }, op 'purge' in the change log.

const test = require('node:test');
const assert = require('node:assert/strict');
const VC = require('../ui/vaultcrypto');
const { withHost, ANNA, MARC, LENA, OMA, BOB, FAMILY, GROUPS } = require('./helpers');

const concat = (parts) => Buffer.concat(parts.map((p) => Buffer.from(p)));

async function deviceOf() {
  const kp = await VC.generateDeviceKey();
  const raw = await VC.exportPublic(kp.publicKey);
  return { privateKey: kp.privateKey, publicRaw: raw, publicKey: VC.b64u(raw), id: await VC.deviceId(raw) };
}

async function makeVault(call, parentId, dev, name = 'Alte Unterlagen') {
  const id = VC.newVaultId();
  const tk = VC.newVaultKey();
  const rec = VC.newRecoveryKey();
  const rk = await VC.recoveryKeyPair(rec.key);
  const r = await call('POST', 'vaults', {
    id, parentId, nameCipher: await VC.encryptName(tk, id, 1, name), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(rec.key), recoveryWrap: await VC.wrapKey(tk, rk.publicRaw, id, 1),
    device: { publicKey: dev.publicKey, name: 'Pixel 8', platform: 'android' }, wrap: await VC.wrapKey(tk, dev.publicRaw, id, 1),
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { id, tk, rec, node: r.json.node };
}

const encName = (v, name) => VC.encryptName(v.tk, v.id, 1, name);

async function folder(call, v, parentId, name) {
  const r = await call('POST', 'nodes', { parentId, encrypted: true, nameCipher: await encName(v, name), keyVersion: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.node;
}

async function upload(c, user, v, parentId, name, data, extra = {}) {
  const parts = await VC.encryptContent(v.tk, v.id, 1, new Uint8Array(Buffer.from(data)));
  const mediaId = await c.upload(user, concat(parts), 'application/octet-stream');
  const r = await c.as(user)('POST', 'uploads/commit', { mediaId, parentId, encrypted: true, nameCipher: await encName(v, name), keyVersion: 1, ...extra });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.node;
}

/** The device's proof: the challenge opened with its key (what the apps do). */
async function proofOf(call, v, dev, path = 'challenge') {
  const r = await call('POST', `vaults/${v.id}/${path}`, { deviceId: dev.id });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const b = VC.unb64u(r.json.challenge);
  const info = new TextEncoder().encode(`gcdrive-v1:local-proof:${v.id}:${dev.id}`);
  return VC.b64u(await VC.hpkeOpen(dev.privateKey, dev.publicRaw, info, new Uint8Array(0), b.subarray(1)));
}

/** A vault of Anna's own files: a folder, two files, a second version, one file in the trash. */
async function setup(c) {
  const a = c.as(ANNA);
  const mine = await c.area(ANNA, 'mine');
  const dev = await deviceOf();
  const v = await makeVault(a, mine.rootId, dev);
  const sub = await folder(a, v, v.node.id, 'Steuer 2019');
  const f1 = await upload(c, ANNA, v, v.node.id, 'Vertrag.pdf', 'Vertrag');
  const f2 = await upload(c, ANNA, v, sub.id, 'Bescheid.pdf', 'Bescheid 2019');
  const f1b = await upload(c, ANNA, v, v.node.id, 'Vertrag.pdf', 'Vertrag, Fassung 2', { name: f1.name, onConflict: 'version' });
  const old = await upload(c, ANNA, v, sub.id, 'Alt.pdf', 'alt');
  assert.equal((await a('DELETE', `nodes/${old.id}`)).status, 200);
  return { a, mine, dev, v, sub, f1: f1b, f1old: f1, f2, old };
}

const count = async (host, sql, args = []) => (await host.gc.db.query(sql, args)).rows[0].n;

test('GET me: the feature word vaultDelete; GET vaults/<id>/summary: what would go and who may', async () => {
  await withHost({}, async (host, c) => {
    const t = await setup(c);
    const me = await t.a('GET', 'me');
    assert.ok(me.json.features.includes('vaultDelete'));
    assert.ok(me.json.features.includes('vaultPurge'));
    const s = await t.a('GET', `vaults/${t.v.id}/summary`);
    assert.equal(s.status, 200, JSON.stringify(s.json));
    const x = s.json.summary;
    assert.deepEqual([x.files, x.folders, x.scope, x.people, x.devices, x.keyless, x.canDelete], [2, 1, 'mine', 1, 1, false, true]);
    assert.equal(x.bytes, t.f1.size + t.f2.size);
    assert.equal(x.versions.count, 1);
    // the file deleted in the setup went for good at once (1.37.0: nothing of a vault in the trash)
    assert.equal(x.trash.files, 0);
    // Anna: an approved device of hers, a manager of her own files
    assert.deepEqual(x.ways, ['device', 'member', 'recovery', 'manage']);
    assert.deepEqual(x.local, []);
    // Marc reads no vault of Anna's own files
    assert.equal((await c.as(MARC)('GET', `vaults/${t.v.id}/summary`)).status, 404);
  });
});

test('with the device\'s proof: everything goes at once and for good — no trash, keys, devices, media, versions', async () => {
  await withHost({}, async (host, c) => {
    const t = await setup(c);
    const a = t.a;
    assert.equal((await a('PUT', `nodes/${t.f2.id}/offline`)).status, 200);
    const media = [t.f1.mediaId, t.f1old.mediaId, t.f2.mediaId];
    for (const m of media) assert.ok(host.media.has(m));
    assert.equal(host.media.has(t.old.mediaId), false, 'deleted in the vault: gone at once (1.37.0)');
    // without the confirmation, with a device but a wrong proof, with a device not hers: nothing happens
    const bare = await a('DELETE', `vaults/${t.v.id}`, {});
    assert.equal(bare.status, 400);
    assert.equal(bare.json.field, 'confirm');
    const noproof = await a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE', deviceId: t.dev.id, proof: VC.b64u(VC.random(32)) });
    assert.equal(noproof.status, 403);
    assert.equal(noproof.json.reason, 'proof');
    const other = await deviceOf();
    assert.equal((await a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE', deviceId: other.id })).json.reason, 'device');
    assert.equal((await a('GET', `vaults/${t.v.id}`)).status, 200, 'still there');
    // the proof (POST vaults/<id>/challenge — the same as …/local/challenge), then it goes
    const proof = await proofOf(a, t.v, t.dev);
    const seqBefore = (await a('GET', 'me')).json.latest;
    const r = await a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE', deviceId: t.dev.id, proof });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.deleted, r.json.vaultId, r.json.nodeId, r.json.files, r.json.folders, r.json.via], [true, t.v.id, t.v.node.id, 2, 1, 'device']);
    assert.equal(r.json.bytes, t.f1.size + t.f2.size);
    // gone: the vault, its nodes, its media and versions, its keys and devices — and not in the trash
    assert.equal((await a('GET', `vaults/${t.v.id}`)).status, 404);
    assert.deepEqual((await a('GET', 'vaults')).json.vaults, []);
    for (const id of [t.v.node.id, t.sub.id, t.f1.id, t.f2.id, t.old.id]) assert.equal((await a('GET', `nodes/${id}`)).status, 404);
    assert.deepEqual((await a('GET', 'trash')).json.items, []);
    for (const m of media) assert.equal(host.media.has(m), false, 'gone from the storage');
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM nodes WHERE vault_id = ?', [t.v.id]), 0);
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM versions'), 0);
    for (const tb of ['vaults', 'vault_wraps', 'vault_devices', 'vault_local', 'vault_local_proofs', 'offline_pins']) assert.equal(await count(host, `SELECT COUNT(*) AS n FROM ${tb}`), 0, tb);
    // again: not found (it is gone)
    assert.equal((await a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE', deviceId: t.dev.id, proof })).status, 404);
    // the change log: 'purge' of the vault's folder (no node, no name); the live events
    const ch = (await a('GET', 'changes', null, { since: seqBefore })).json.changes;
    const p = ch.find((x) => x.nodeId === t.v.node.id);
    assert.equal(p.op, 'purge');
    assert.equal(p.node, null);
    const ev = host.events.filter((e) => e.type === 'vault' && e.data.event === 'deleted');
    assert.equal(ev.length, 1);
    assert.deepEqual(ev[0].data, { vault: t.v.id, event: 'deleted', node: t.v.node.id });
    assert.deepEqual(ev[0].users, [ANNA.id]);
    assert.ok(host.events.some((e) => e.type === 'changed'));
    // no push to the one who deleted it
    assert.deepEqual(c.pushes().filter((x) => x.data && x.data.drive && x.data.drive.event === 'deleted'), []);
    // the server kept no name and no key on the way (the log names only how)
    const dump = JSON.stringify(host.logs) + JSON.stringify(host.notifications) + JSON.stringify(host.events);
    for (const n of ['Alte Unterlagen', 'Steuer 2019', 'Vertrag', proof, VC.hex(t.v.tk)]) assert.equal(dump.includes(n), false, n);
  });
});

test('a shared vault: the family member deletes it with his device — the others get a push without the name', async () => {
  await withHost({}, async (host, c) => {
    const fam = await c.area(ANNA, 'family');
    const annaDev = await deviceOf();
    const v = await makeVault(c.as(ANNA), fam.rootId, annaDev, 'Ausweise');
    await upload(c, ANNA, v, v.node.id, 'Pass.pdf', 'Pass');
    const m = c.as(MARC);
    const phone = await deviceOf();
    assert.equal((await m('POST', `vaults/${v.id}/devices`, { publicKey: phone.publicKey, name: 'Pixel', platform: 'android' })).status, 200);
    assert.equal((await c.as(ANNA)('POST', `vaults/${v.id}/devices/${phone.id}/approve`, { wrap: await VC.wrapKey(v.tk, phone.publicRaw, v.id, 1) })).status, 200);
    const s = (await m('GET', `vaults/${v.id}/summary`)).json.summary;
    assert.deepEqual([s.scope, s.people, s.devices, s.files], ['family', 2, 2, 1]);
    // Lena (a child of the family) reads the family's area: she sees it, but has no device to delete it with
    const l = await c.as(LENA)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' });
    assert.equal(l.status, 403);
    // Marc with his device
    const proof = await proofOf(m, v, phone, 'local/challenge');
    const r = await m('DELETE', `vaults/${v.id}`, { confirm: 'DELETE', deviceId: phone.id, proof });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const pushes = c.pushes().filter((x) => x.data && x.data.drive && x.data.drive.event === 'deleted');
    assert.equal(pushes.length, 1);
    assert.deepEqual(pushes[0].users, [ANNA.id], 'Anna, not Marc');
    assert.equal(pushes[0].topic, 'vault');
    assert.equal(pushes[0].title, 'Tresor wurde gelöscht');
    assert.match(pushes[0].body, /Marc/);
    assert.match(pushes[0].body, /Familie/);
    assert.equal(pushes[0].body.includes('Ausweise'), false);
    assert.deepEqual(Object.keys(pushes[0].data.drive).sort(), ['area', 'event', 'nameCipher', 'node', 'vault']);
    assert.equal(pushes[0].data.drive.vault, v.id);
    // the live event to every reader of the family's area
    const ev = host.events.find((e) => e.type === 'vault' && e.data.event === 'deleted');
    assert.deepEqual([...ev.users].sort(), [ANNA.id, MARC.id, LENA.id].sort());
  });
});

test('the recovery key\'s proof deletes it too (a writer without a device, not a parent); a wrong one is refused', async () => {
  await withHost({}, async (host, c) => {
    const fam = await c.area(ANNA, 'family');
    const v = await makeVault(c.as(ANNA), fam.rootId, await deviceOf(), 'Familie');
    // Lena: a child of the family — no device of the vault, no parent: only the recovery key
    const m = c.as(LENA);
    const no = await m('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' });
    assert.equal(no.status, 403);
    assert.equal(no.json.reason, 'device');
    assert.deepEqual((await m('GET', `vaults/${v.id}/summary`)).json.summary.ways, ['recovery']);
    const wrong = await m('DELETE', `vaults/${v.id}`, { confirm: 'DELETE', recoveryAuth: VC.b64u(VC.random(32)) });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.json.reason, 'recovery_auth');
    // POST vaults/<id>/delete: the same for clients that send no body with DELETE
    const r = await m('POST', `vaults/${v.id}/delete`, { confirm: 'DELETE', recoveryAuth: await VC.recoveryAuth(v.rec.key) });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.via, 'recovery');
    const p = c.pushes().filter((x) => x.data && x.data.drive && x.data.drive.event === 'deleted');
    assert.deepEqual(p.map((x) => x.users), [[ANNA.id]]);
  });
});

test('no approved device left: the manager of the area removes it with the confirmation only', async () => {
  await withHost({}, async (host, c) => {
    const t = await setup(c);
    // Anna's only device goes (lost): nobody can open it with a device
    assert.equal((await t.a('DELETE', `vaults/${t.v.id}/devices/${t.dev.id}`)).status, 200);
    const s = (await t.a('GET', `vaults/${t.v.id}/summary`)).json.summary;
    assert.deepEqual([s.keyless, s.devices, s.people, s.canDelete], [true, 0, 0, true]);
    assert.deepEqual(s.ways, ['recovery', 'manage']);
    assert.equal((await t.a('DELETE', `vaults/${t.v.id}`, { confirm: 'LÖSCHEN' })).status, 400, 'the word of the API is DELETE');
    const r = await t.a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.via, 'manage');
    assert.equal(host.media.has(t.f1.mediaId), false);
  });
});

// 1.36.0: a family's area has no manager — a keyless vault of the family: its parents (group role 'parent' in
// GateControl's family group; a family there knows only 'parent' and 'child') may remove it with the confirmation only,
// the same way 'manage'; a child not (403 { reason: 'manage' }), only with the recovery key; a parent of another family
// does not even see it.
const FAMILY_OMA = [...GROUPS, { id: FAMILY + 1, name: 'Familie Sonne', kind: 'family', members: [{ userId: OMA.id, role: 'parent' }] }];
const SEATS_OMA = { [ANNA.id]: 'family', [MARC.id]: 'family', [LENA.id]: 'family', [OMA.id]: 'family', [BOB.id]: 'business' };

test('no approved device left in the family: a parent removes it with the confirmation only — a child not', async () => {
  await withHost({ groups: FAMILY_OMA, seats: SEATS_OMA }, async (host, c) => {
    const fam = await c.area(ANNA, 'family');
    const dev = await deviceOf();
    const v = await makeVault(c.as(ANNA), fam.rootId, dev, 'Familie');
    await upload(c, ANNA, v, v.node.id, 'Pass.pdf', 'Pass');
    // while Anna's device is approved: Marc (a parent) may too (1.37.0 — see below); Lena only with the recovery key
    assert.deepEqual((await c.as(MARC)('GET', `vaults/${v.id}/summary`)).json.summary.ways, ['recovery', 'manage']);
    const early = await c.as(LENA)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' });
    assert.equal(early.status, 403);
    assert.equal(early.json.reason, 'device');
    // Anna's only device goes: keyless
    assert.equal((await c.as(ANNA)('DELETE', `vaults/${v.id}/devices/${dev.id}`)).status, 200);
    // Lena (a child of the family): no way without the recovery key
    const ls = (await c.as(LENA)('GET', `vaults/${v.id}/summary`)).json.summary;
    assert.deepEqual([ls.scope, ls.keyless, ls.canDelete, ls.ways], ['family', true, true, ['recovery']]);
    const no = await c.as(LENA)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' });
    assert.equal(no.status, 403);
    assert.equal(no.json.reason, 'manage');
    // Oma (a parent of another family): not her family — she does not see it
    assert.equal((await c.as(OMA)('GET', `vaults/${v.id}/summary`)).status, 404);
    assert.equal((await c.as(OMA)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' })).status, 404);
    // Marc (a parent): the way 'manage', the confirmation only
    const s = (await c.as(MARC)('GET', `vaults/${v.id}/summary`)).json.summary;
    assert.deepEqual([s.scope, s.keyless, s.canDelete, s.ways], ['family', true, true, ['recovery', 'manage']]);
    assert.equal((await c.as(MARC)('DELETE', `vaults/${v.id}`, { confirm: 'LÖSCHEN' })).status, 400, 'the word of the API is DELETE');
    const r = await c.as(MARC)('POST', `vaults/${v.id}/delete`, { confirm: 'DELETE' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.deleted, r.json.files, r.json.via], [true, 1, 'manage']);
    assert.equal((await c.as(ANNA)('GET', `vaults/${v.id}`)).status, 404);
    // no approved device: nobody to push; the live event to every reader of the family's area
    assert.deepEqual(c.pushes().filter((x) => x.data && x.data.drive && x.data.drive.event === 'deleted'), []);
    const ev = host.events.find((e) => e.type === 'vault' && e.data.event === 'deleted');
    assert.deepEqual([...ev.users].sort(), [ANNA.id, MARC.id, LENA.id].sort());
  });
  // a keyless vault of the family: the recovery key still works for a child
  await withHost({}, async (host, c) => {
    const fam = await c.area(ANNA, 'family');
    const dev = await deviceOf();
    const v = await makeVault(c.as(ANNA), fam.rootId, dev, 'Familie');
    assert.equal((await c.as(ANNA)('DELETE', `vaults/${v.id}/devices/${dev.id}`)).status, 200);
    const r = await c.as(LENA)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE', recoveryAuth: await VC.recoveryAuth(v.rec.key) });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.via, 'recovery');
  });
});

test('"Nur auf diesem Gerät": refused with the list of folders and devices — nothing goes', async () => {
  await withHost({ settings: { vault_local: true } }, async (host, c) => {
    const t = await setup(c);
    const a = t.a;
    const s = await a('POST', `vaults/${t.v.id}/local`, { nodeId: t.sub.id, deviceId: t.dev.id });
    assert.equal(s.status, 200, JSON.stringify(s.json));
    const items = s.json.manifest.items.map((x) => (x.isDir ? { id: x.id } : { id: x.id, rev: x.rev, sha256: x.sha256 }));
    const cm = await a('POST', `vaults/${t.v.id}/local/${t.sub.id}/commit`, { deviceId: t.dev.id, proof: await proofOf(a, t.v, t.dev), manifest: items });
    assert.equal(cm.status, 200, JSON.stringify(cm.json));
    const sum = (await a('GET', `vaults/${t.v.id}/summary`)).json.summary;
    assert.equal(sum.canDelete, false);
    assert.equal(sum.local.length, 1);
    const proof = await proofOf(a, t.v, t.dev);
    const r = await a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE', deviceId: t.dev.id, proof });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'local_only');
    assert.equal(r.json.reason, 'vault_delete');
    assert.match(r.json.error, /Pixel 8/);
    assert.deepEqual(r.json.folders, sum.local);
    const f = r.json.folders[0];
    assert.deepEqual([f.nodeId, f.parentId, f.nameCipher, f.keyVersion, f.deviceId, f.deviceName, f.platform, f.deviceState, f.state], [t.sub.id, t.v.node.id, t.sub.nameCipher, 1, t.dev.id, 'Pixel 8', 'android', 'approved', 'local']);
    assert.ok(f.since);
    assert.equal(await VC.decryptName(new Map([[1, t.v.tk]]), t.v.id, f.nameCipher), 'Steuer 2019', 'the apps show the name');
    assert.equal((await a('GET', `vaults/${t.v.id}`)).status, 200, 'still there');
    assert.ok(host.media.has(t.f1.mediaId));
  });
});

// 1.37.0: "Tresor löschen" without the recovery key — with the confirmation alone for a person with an approved device of
// the vault (from any browser or device: way and via 'member') and for a manager / a parent of the family while devices
// are approved ('manage'); a child without a device still needs the recovery key.
test('a person with an approved device deletes it from anywhere with the confirmation alone (way member)', async () => {
  await withHost({}, async (host, c) => {
    const fam = await c.area(ANNA, 'family');
    const annaDev = await deviceOf();
    const v = await makeVault(c.as(ANNA), fam.rootId, annaDev, 'Ausweise');
    await upload(c, ANNA, v, v.node.id, 'Pass.pdf', 'Pass');
    // Lena (a child, no device): no way but the recovery key
    const ls = (await c.as(LENA)('GET', `vaults/${v.id}/summary`)).json.summary;
    assert.deepEqual(ls.ways, ['recovery']);
    const no = await c.as(LENA)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' });
    assert.equal(no.status, 403);
    assert.equal(no.json.reason, 'device');
    // Anna (a parent too) from a browser that is not approved: the ways name 'member' before 'manage'
    const s = (await c.as(ANNA, 'browser-x')('GET', `vaults/${v.id}/summary`)).json.summary;
    assert.deepEqual(s.ways, ['device', 'member', 'recovery', 'manage']);
    assert.equal((await c.as(ANNA)('DELETE', `vaults/${v.id}`, { confirm: 'LÖSCHEN' })).status, 400, 'the word of the API is DELETE');
    // a placeholder of "Nur auf diesem Gerät" holds it back for this way too (shared vaults have none; see below)
    const r = await c.as(ANNA, 'browser-x')('POST', `vaults/${v.id}/delete`, { confirm: 'DELETE' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.deleted, r.json.files, r.json.via], [true, 1, 'member']);
    assert.equal((await c.as(ANNA)('GET', `vaults/${v.id}`)).status, 404);
    const ev = host.events.find((e) => e.type === 'vault' && e.data.event === 'deleted');
    assert.deepEqual([...ev.users].sort(), [ANNA.id, MARC.id, LENA.id].sort());
    assert.ok(host.logs.some((l) => JSON.stringify(l).includes('member')), 'the log names the way');
  });
});

test('a manager / a parent deletes it with the confirmation alone while devices are approved (way manage) — a push to the others', async () => {
  await withHost({}, async (host, c) => {
    const fam = await c.area(ANNA, 'family');
    const v = await makeVault(c.as(ANNA), fam.rootId, await deviceOf(), 'Familie');
    await upload(c, ANNA, v, v.node.id, 'Pass.pdf', 'Pass');
    const s = (await c.as(MARC)('GET', `vaults/${v.id}/summary`)).json.summary;
    assert.deepEqual([s.keyless, s.devices, s.canDelete, s.ways], [false, 1, true, ['recovery', 'manage']]);
    const r = await c.as(MARC)('DELETE', `vaults/${v.id}`, { confirm: 'DELETE' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.via, 'manage');
    const pushes = c.pushes().filter((x) => x.data && x.data.drive && x.data.drive.event === 'deleted');
    assert.deepEqual(pushes.map((x) => x.users), [[ANNA.id]]);
    assert.match(pushes[0].body, /Marc/);
  });
});

test('"Nur auf diesem Gerät" holds back the ways member and manage too', async () => {
  await withHost({ settings: { vault_local: true } }, async (host, c) => {
    const t = await setup(c);
    const a = t.a;
    const s = await a('POST', `vaults/${t.v.id}/local`, { nodeId: t.sub.id, deviceId: t.dev.id });
    const items = s.json.manifest.items.map((x) => (x.isDir ? { id: x.id } : { id: x.id, rev: x.rev, sha256: x.sha256 }));
    assert.equal((await a('POST', `vaults/${t.v.id}/local/${t.sub.id}/commit`, { deviceId: t.dev.id, proof: await proofOf(a, t.v, t.dev), manifest: items })).status, 200);
    const r = await a('DELETE', `vaults/${t.v.id}`, { confirm: 'DELETE' });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'local_only');
    assert.equal((await a('GET', `vaults/${t.v.id}`)).status, 200, 'still there');
  });
});
