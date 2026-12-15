'use strict';

// Nothing of a vault goes into the trash (1.37.0, feature vaultPurge): a file or a folder deleted in a vault is gone at
// once and for good — by DELETE nodes/<id> (an older app's "in den Papierkorb" too), a bulk job, a mark that comes due,
// the time travel; the media of the file and of its versions leave the storage. What of a vault lay in the trash from an
// older version goes for good at the start and in the housekeeping. A plain file still goes into the trash.

const test = require('node:test');
const assert = require('node:assert/strict');
const VC = require('../ui/vaultcrypto');
const { withHost, ANNA, MARC } = require('./helpers');

const MIN = 60000;
const concat = (parts) => Buffer.concat(parts.map((p) => Buffer.from(p)));

async function deviceOf() {
  const kp = await VC.generateDeviceKey();
  const raw = await VC.exportPublic(kp.publicKey);
  return { privateKey: kp.privateKey, publicRaw: raw, publicKey: VC.b64u(raw), id: await VC.deviceId(raw) };
}

async function makeVault(call, parentId, dev, name = 'Unterlagen') {
  const id = VC.newVaultId();
  const tk = VC.newVaultKey();
  const rec = VC.newRecoveryKey();
  const rk = await VC.recoveryKeyPair(rec.key);
  const r = await call('POST', 'vaults', {
    id, parentId, nameCipher: await VC.encryptName(tk, id, 1, name), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(rec.key), recoveryWrap: await VC.wrapKey(tk, rk.publicRaw, id, 1),
    device: { publicKey: dev.publicKey, name: 'Pixel 8', platform: 'android' }, wrap: await VC.wrapKey(tk, dev.publicRaw, id, 1),
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { id, tk, node: r.json.node };
}

const encName = (v, name) => VC.encryptName(v.tk, v.id, 1, name);

async function folder(call, v, parentId, name) {
  const r = await call('POST', 'nodes', { parentId, encrypted: true, nameCipher: await encName(v, name), keyVersion: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.node;
}

async function upload(c, v, parentId, name, data, extra = {}) {
  const parts = await VC.encryptContent(v.tk, v.id, 1, new Uint8Array(Buffer.from(data)));
  const mediaId = await c.upload(ANNA, concat(parts), 'application/octet-stream');
  const r = await c.as(ANNA)('POST', 'uploads/commit', { mediaId, parentId, encrypted: true, nameCipher: await encName(v, name), keyVersion: 1, ...extra });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.node;
}

const count = async (host, sql, args = []) => (await host.gc.db.query(sql, args)).rows[0].n;

async function setup(c) {
  const a = c.as(ANNA);
  const mine = await c.area(ANNA, 'mine');
  const v = await makeVault(a, mine.rootId, await deviceOf());
  return { a, mine, v };
}

test('DELETE nodes/<id> in a vault: gone for good at once — file, folder, versions, media; never in the trash', async () => {
  await withHost({}, async (host, c) => {
    const { a, mine, v } = await setup(c);
    const sub = await folder(a, v, v.node.id, 'Steuer');
    const f = await upload(c, v, sub.id, 'Beleg.pdf', 'Beleg');
    const f2 = await upload(c, v, sub.id, 'Beleg.pdf', 'Beleg, Fassung 2', { name: f.name, onConflict: 'version' });
    const g = await upload(c, v, v.node.id, 'Brief.pdf', 'Brief');
    assert.equal((await a('PUT', `nodes/${g.id}/offline`)).status, 200);
    const plain = (await c.put(ANNA, mine.rootId, 'klar.txt', 'klar')).json.node;
    const seq = (await a('GET', 'me')).json.latest;
    // a file (with "auf allen Geräten": the wipe works as before)
    const dg = await a('DELETE', `nodes/${g.id}`, null, { everywhere: 1 });
    assert.equal(dg.status, 200, JSON.stringify(dg.json));
    assert.deepEqual([dg.json.id, dg.json.trashed, dg.json.purged], [g.id, 1, true]);
    assert.equal(host.media.has(g.mediaId), false);
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM offline_pins'), 0);
    // a folder with a file and its older version
    const ds = await a('DELETE', `nodes/${sub.id}`);
    assert.deepEqual([ds.json.trashed, ds.json.purged], [2, true]);
    for (const m of [f.mediaId, f2.mediaId]) assert.equal(host.media.has(m), false, 'the file and its version');
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM versions'), 0);
    for (const id of [sub.id, f.id, g.id]) {
      assert.equal((await a('GET', `nodes/${id}`)).status, 404);
      assert.equal((await a('POST', `trash/${id}/restore`)).status, 404);
    }
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM nodes WHERE vault_id = ? AND id <> ?', [v.id, v.node.id]), 0);
    // a plain file: into the trash as ever
    const dp = await a('DELETE', `nodes/${plain.id}`);
    assert.equal(dp.json.purged, undefined);
    assert.deepEqual((await a('GET', 'trash')).json.items.map((x) => x.id), [plain.id]);
    // the change log: 'delete' and 'purge' of each (no node — the apps drop their copies)
    const ch = (await a('GET', 'changes', null, { since: seq })).json.changes.filter((x) => x.nodeId === g.id || x.nodeId === sub.id);
    assert.deepEqual(ch.map((x) => [x.nodeId, x.op, x.node]), [[g.id, 'delete', null], [g.id, 'purge', null], [sub.id, 'delete', null], [sub.id, 'purge', null]]);
    // the ransomware protection still counts the deletes (one row each in its journal, as for the trash)
    assert.equal(await count(host, "SELECT COUNT(*) AS n FROM guard_log WHERE op = 'delete' AND node_id IN (?, ?)", [g.id, sub.id]), 2);
  });
});

test('a bulk job, a mark that comes due, the time travel: nodes of a vault go for good — the undo skips them', async () => {
  await withHost({}, async (host, c) => {
    const { a, mine, v } = await setup(c);
    const f = await upload(c, v, v.node.id, 'a.pdf', 'a');
    const plain = (await c.put(ANNA, mine.rootId, 'klar.txt', 'klar')).json.node;
    // ops/check says how many go for good
    const chk = await a('POST', 'ops/check', { op: 'trash', ids: [f.id, plain.id] });
    assert.equal(chk.status, 200, JSON.stringify(chk.json));
    assert.deepEqual([chk.json.items, chk.json.forGood], [2, 1]);
    assert.equal((await a('POST', 'ops/check', { op: 'move', ids: [plain.id], target: mine.rootId })).json.forGood, undefined);
    const op = await a('POST', 'ops', { op: 'trash', ids: [f.id, plain.id] });
    assert.equal(op.status, 200, JSON.stringify(op.json));
    assert.equal(op.json.op.state, 'done', JSON.stringify(op.json.op));
    assert.equal(host.media.has(f.mediaId), false);
    assert.deepEqual((await a('GET', 'trash')).json.items.map((x) => x.id), [plain.id]);
    // the undo: the plain file comes back, the vault's file is gone
    assert.ok(op.json.op.undoUntil);
    const un = await a('POST', `ops/${op.json.op.id}/undo`);
    assert.equal(un.status, 200, JSON.stringify(un.json));
    assert.equal((await a('GET', `nodes/${plain.id}`)).status, 200);
    assert.equal((await a('GET', `nodes/${f.id}`)).status, 404);
    // a job of vault nodes only: done, no undo offered
    const g = await upload(c, v, v.node.id, 'b.pdf', 'b');
    const op2 = (await a('POST', 'ops', { op: 'trash', ids: [g.id] })).json.op;
    assert.equal(op2.state, 'done');
    assert.equal(op2.undoUntil, undefined);
    // the vault's folder: blocked in a job too (only "Tresor löschen")
    const top = await a('POST', 'ops', { op: 'trash', ids: [v.node.id] });
    assert.deepEqual(top.json.op.results.failed.map((x) => [x.id, x.reason]), [[v.node.id, 'forbidden']]);
    assert.equal((await a('GET', 'vaults')).json.vaults.length, 1);
    // a mark ("auf dem Gerät gelöscht"): when it comes due, gone for good — not into the trash
    const h = await upload(c, v, v.node.id, 'c.pdf', 'c');
    const mk = await a('DELETE', `nodes/${h.id}`, null, { after: 60 });
    assert.equal(mk.json.marked, true);
    c.clock.add(6 * MIN);
    await host.tick();
    assert.equal((await a('GET', `nodes/${h.id}`)).status, 404);
    assert.equal(host.media.has(h.mediaId), false);
    assert.deepEqual((await a('GET', 'trash')).json.items, []);
    // the time travel of the vault's folder: what is new since goes for good (the preview says so)
    const before = new Date(Date.now()).toISOString();
    c.clock.add(MIN);
    const n = await upload(c, v, v.node.id, 'neu.pdf', 'neu');
    c.clock.add(MIN);
    const pv = await a('GET', `nodes/${v.node.id}/timetravel`, null, { at: before });
    assert.equal(pv.status, 200, JSON.stringify(pv.json));
    assert.deepEqual([pv.json.trash, pv.json.forGood], [1, true]);
    assert.equal((await a('GET', `nodes/${mine.rootId}/timetravel`, null, { at: before })).json.forGood, false);
    const tt = await a('POST', `nodes/${v.node.id}/timetravel`, { at: before });
    assert.equal(tt.status, 200, JSON.stringify(tt.json));
    assert.equal(tt.json.trashed, 1);
    assert.equal(host.media.has(n.mediaId), false);
    assert.deepEqual((await a('GET', 'trash')).json.items, []);
  });
});

test('what of a vault lay in the trash (an older version) goes for good at the start and in the housekeeping', async () => {
  await withHost({}, async (host, c) => {
    const { a, mine, v } = await setup(c);
    const sub = await folder(a, v, v.node.id, 'Alt');
    const f = await upload(c, v, sub.id, 'x.pdf', 'x');
    const g = await upload(c, v, v.node.id, 'y.pdf', 'y');
    const plain = (await c.put(ANNA, mine.rootId, 'klar.txt', 'klar')).json.node;
    assert.equal((await a('DELETE', `nodes/${plain.id}`)).status, 200);
    // as 1.36.0 left them: a folder with a file and a single file in the trash
    const db = host.gc.db;
    const trashed = async (top, ids) => {
      for (const id of ids) await db.run('UPDATE nodes SET deleted_at = ?, deleted_by = ?, trash_id = ? WHERE id = ?', [Date.now(), ANNA.id, top, id]);
    };
    await trashed(sub.id, [sub.id, f.id]);
    // not listed, not to restore (only to purge)
    assert.deepEqual((await a('GET', 'trash')).json.items.map((x) => x.id), [plain.id]);
    assert.equal((await a('POST', `trash/${sub.id}/restore`)).status, 404);
    // the start: gone, with its media; logged with the count
    await host.start();
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM nodes WHERE id IN (?, ?)', [sub.id, f.id]), 0);
    assert.equal(host.media.has(f.mediaId), false);
    assert.ok(host.logs.some((l) => JSON.stringify(l).includes('vault trash purged')), 'logged');
    // the plain file stays in the trash
    assert.deepEqual((await a('GET', 'trash')).json.items.map((x) => x.id), [plain.id]);
    // what comes later (a placeholder's undo of then): the housekeeping
    await trashed(g.id, [g.id]);
    c.clock.add(6 * MIN);
    await host.tick();
    assert.equal(await count(host, 'SELECT COUNT(*) AS n FROM nodes WHERE id = ?', [g.id]), 0);
    assert.equal(host.media.has(g.mediaId), false);
    assert.equal((await a('GET', `vaults/${v.id}`)).status, 200, 'the vault itself stays');
    // Marc sees none of it
    assert.equal((await c.as(MARC)('GET', `vaults/${v.id}`)).status, 404);
  });
});
