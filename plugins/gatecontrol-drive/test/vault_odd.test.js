'use strict';

// What does not open with the keys of the vault (ui/vault.js showOdd): marked and never trusted, until the person has looked and
// decided — then made anew, or deleted.

const test = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../server/ui');
const { t } = require('../server/text');
const VC = require('../ui/vaultcrypto');
const { withHost, ANNA } = require('./helpers');
const { createWindow } = require('./fake-dom');

const tick = () => new Promise((r) => setTimeout(r, 2));
async function until(what, fn, n = 2500) {
  for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); }
  throw new Error('timed out waiting for ' + what);
}
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));
const button = (root, text) => { let s = root.querySelectorAll('span').find((e) => textOf(e).trim() === text); while (s && s.localName !== 'button') s = s.parentNode; return s || null; };
const click = (root, text) => { const b = button(root, text); assert.ok(b, `no button "${text}"`); b.click(); };
const set = (n, v, type) => { if (typeof v === 'boolean') n.checked = v; else n.value = v; n.dispatchEvent({ type, target: n }); };

/** Test data: a name / a content in the format, under another key. */
const S = globalThis.crypto.subtle;
async function rawKey(tk, salt, info) {
  const ikm = await S.importKey('raw', tk, 'HKDF', false, ['deriveBits']);
  return S.importKey('raw', await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from(info) }, ikm, 256), 'AES-GCM', false, ['encrypt']);
}
const seal = async (key, iv, aad, pt) => Buffer.from(await S.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, pt));
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
async function oddName(tk, vaultId, kv, name) {
  const head = Buffer.concat([Buffer.from([1]), u32(kv)]);
  const iv = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(12)));
  const pad = Buffer.alloc(Math.ceil((Buffer.byteLength(name) + 1) / 32) * 32);
  pad[pad.write(name)] = 0x80;
  return Buffer.concat([head, iv, await seal(await rawKey(tk, new Uint8Array(0), `gcdrive-v1:name:${vaultId}`), iv, head, pad)]).toString('base64url');
}
async function oddContent(tk, vaultId, kv, text) {
  const salt = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  const head = Buffer.concat([Buffer.from('GCDV'), Buffer.from([1]), u32(kv), u32(1048576), salt]);
  return Buffer.concat([head, await seal(await rawKey(tk, salt, `gcdrive-v1:content:${vaultId}`), Buffer.alloc(12), Buffer.concat([head, u32(0), Buffer.from([1])]), Buffer.from(text))]);
}

test('portal: what is not confirmed is marked; only the person repairs or deletes it', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const keys = new Map();
    const viewer = { ...ANNA, portal: true, loggedIn: true };
    const handlers = [];
    let readOnly = false;
    const gc = {
      async call(method, p, body) {
        const [path, qs] = String(p).split('?');
        const r = await host.request({ method, path, query: Object.fromEntries(new URLSearchParams(qs || '')), body: body === undefined ? null : body, user: viewer, lang: 'de' });
        if (r.status !== 200) { const e = new Error('http ' + r.status); e.status = r.status; e.data = r.json; throw e; }
        return readOnly && r.json ? JSON.parse(JSON.stringify(r.json).replace(/"role":"(write|manage)"/g, '"role":"read"')) : r.json;
      },
      async upload(file) {
        const data = file.data ? Buffer.from(file.data) : Buffer.from(await file.arrayBuffer());
        const r = await host.upload(ANNA, data, file.type || 'application/octet-stream');
        return { mediaId: r.body.mediaId, mime: r.body.mime, bytes: r.body.bytes };
      },
      on(...z) { handlers.push(z[z.length - 1]); },
      keys: { get: async (n) => keys.get(n) || null, put: async (n, k) => { keys.set(n, k); return true; }, remove: async (n) => keys.delete(n) },
      saveFile: async () => ({ ok: true }),
      async mediaBytes(url, o) {
        const b = Buffer.from((await host.mediaFromUrl(url, { range: `bytes=${o.start}-${o.end}` })).body);
        return { data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length), start: o.start, end: o.end, total: 0 };
      },
    };
    // the vault, made by another device of Anna's; this browser is approved by it — two key generations
    const id = VC.newVaultId();
    const tks = new Map([[1, VC.newVaultKey()]]);
    const pair = async () => { const kp = await VC.recoveryKeyPair(VC.newRecoveryKey().key); return kp; };
    const first = await pair();
    const rec = VC.newRecoveryKey();
    const rk = await VC.recoveryKeyPair(rec.key);
    const made = await a('POST', 'vaults', { id, parentId: mine.rootId, nameCipher: await VC.encryptName(tks.get(1), id, 1, 'Steuer'), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(rec.key),
      recoveryWrap: await VC.wrapKey(tks.get(1), rk.publicRaw, id, 1), device: { publicKey: VC.b64u(first.publicRaw), name: 'PC' }, wrap: await VC.wrapKey(tks.get(1), first.publicRaw, id, 1) });
    assert.equal(made.status, 200);
    const firstId = (await a('GET', `vaults/${id}/devices`)).json.devices[0].deviceId;
    tks.set(2, VC.newVaultKey());
    const rot = await a('POST', `vaults/${id}/rotate`, { keyVersion: 2, wraps: [{ deviceId: firstId, wrap: await VC.wrapNext(tks.get(2), first.publicRaw, tks.get(1), id, 2) }], recoveryWrap: await VC.wrapKey(tks.get(2), rk.publicRaw, id, 2) });
    assert.equal(rot.status, 200, JSON.stringify(rot.json));
    const w = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true } }, t), gc);
    const $ = (x) => w.document.getElementById(x);
    const nav = (x) => { let n = $('dp-nav').querySelectorAll('[aria-label]').find((e) => e.getAttribute('aria-label') === x) || $('dp-nav').querySelectorAll('span').find((e) => textOf(e).trim() === x); while (n && n.localName !== 'button') n = n.parentNode; return n || null; };
    const lock = () => { w.window.dispatch('pagehide'); };
    const open = async () => {
      await until('no dialog', () => !button($('dp-dialog'), 'Freigeben'));
      const files = $('dp-pages').querySelectorAll('button').find((b) => textOf(b) === 'Dateien');
      if (files) files.click();
      nav('Meine Dateien').click();
      await until('my files', () => textOf($('dp-crumbs')).replace(/\s+/g, '') === 'MeineDateien');
      (nav('Steuer') || nav('Verschlüsselt')).click();
      let n = 0;
      await until('open', () => {
        if (textOf($('dp-crumbs')).includes('Steuer') && button($('dp-tools'), 'Hochladen')) return true;
        const b = button($('dp-main'), 'Entsperren');
        if (b && n++ % 100 === 0) b.click(); // (drawn again meanwhile: once more)
        return false;
      });
    };
    const open2 = async () => {
      if (!$('dp-dialog').hidden) button($('dp-dialog'), 'Schließen')?.click();
      nav('Meine Dateien').click();
      await until('my files', () => textOf($('dp-crumbs')).replace(/\s+/g, '') === 'MeineDateien');
      nav('Steuer').click();
      await until('the vault', () => textOf($('dp-crumbs')).includes('Steuer'));
    };
    w.window.URL = { createObjectURL: () => 'blob:test', revokeObjectURL() {} };
    try {
      w.run();
      await until('the app', () => !$('dp-app').hidden && nav('Verschlüsselt'));
      // this browser asks; the first device approves
      nav('Verschlüsselt').click();
      await until('ask', () => button($('dp-main'), 'Freigabe anfragen'));
      click($('dp-main'), 'Freigabe anfragen');
      const me = await until('the request', async () => (await a('GET', `vaults/${id}/devices`)).json.devices.find((d) => d.state === 'pending'));
      const wraps = await Promise.all([1, 2].map(async (kv) => ({ keyVersion: kv, wrap: await VC.wrapKey(tks.get(kv), VC.unb64u(me.publicKey), id, kv) })));
      assert.equal((await a('POST', `vaults/${id}/devices/${me.deviceId}/approve`, { wraps })).status, 200);
      await until('asked', () => button($('dp-dialog'), 'Schließen'));
      click($('dp-dialog'), 'Schließen');

      const root = (await a('GET', 'vaults')).json.vaults[0].nodeId;
      const none = new Uint8Array(0);
      const nought = new Uint8Array(32);
      const join = (parts) => Buffer.concat(parts.map((x) => Buffer.from(x)));
      const put = async (nameCipher, bytes) => {
        const up = await host.upload(ANNA, bytes, 'application/octet-stream');
        const r = await a('POST', 'uploads/commit', { mediaId: up.body.mediaId, parentId: root, encrypted: true, nameCipher, keyVersion: 2 });
        assert.equal(r.status, 200, JSON.stringify(r.json));
        return r.json.node.id;
      };
      const good = async (text) => join(await VC.encryptContent(tks.get(2), id, 2, Buffer.from(text)));
      const named = await put(await oddName(none, id, 2, 'Zugang.txt'), await good('Inhalt 1'));
      const both = await put(await oddName(nought, id, 2, 'Liste.txt'), await oddContent(nought, id, 2, 'Inhalt 2'));
      const away = await put(await oddName(none, id, 2, 'Fremd.txt'), await good('Inhalt 3'));
      const fine = await put(await VC.encryptName(tks.get(2), id, 2, 'Gut.txt'), await good('Inhalt 4'));
      const node = async (n) => (await a('GET', `nodes/${root}/children`)).json.items.find((x) => x.id === n);
      const before = JSON.stringify([await node(named), await node(both), await node(away), await node(fine)].map((n) => [n.nameCipher, n.mediaId]));
      await open();
      const main = () => textOf($('dp-main'));
      await until('marked', () => main().includes('3 Inhalte in diesem Ordner sind nicht bestätigt.'));
      assert.equal(main().split('Nicht bestätigt').length - 1, 3);
      for (const x of ['Zugang.txt', 'Liste.txt', 'Fremd.txt', 'Gut.txt']) assert.ok(main().includes(x), x);
      click($('dp-main'), 'Ansehen');
      const card = (name) => $('dp-dialog').querySelectorAll('div').find((d) => d.className === 'dp-vault-req' && textOf(d).includes(name));
      await until('looked at', () => card('Zugang.txt') && textOf(card('Zugang.txt')).includes('Nur der Name war ungeschützt, der Inhalt ist in Ordnung.') && textOf(card('Liste.txt')).includes('Name und Inhalt waren ungeschützt.'));
      const d = textOf($('dp-dialog'));
      for (const x of ['konnte diese Inhalte lesen und auch verändern', 'Ändere danach Passwörter', 'Ältere Sicherungen des Servers enthalten die ungeschützte Fassung noch.']) assert.ok(d.includes(x), x);
      assert.equal(JSON.stringify([await node(named), await node(both), await node(away), await node(fine)].map((n) => [n.nameCipher, n.mediaId])), before, 'nothing changes by itself');
      // the name only
      const old = (await node(named)).mediaId;
      click(card('Zugang.txt'), 'Reparieren');
      await until('the name', async () => VC.decryptName(tks, id, (await node(named)).nameCipher).then((x) => x === 'Zugang.txt', () => false));
      assert.equal((await node(named)).mediaId, old);
      // the name and the content: made anew, the old bytes go
      const gone = (await node(both)).mediaId;
      await until('the dialog drawn again', () => card('Liste.txt') && !card('Zugang.txt') && textOf(card('Liste.txt')).includes('Sieh ihn dir zuerst an'));
      assert.equal(button(card('Liste.txt'), 'Reparieren').disabled, true, 'looked at first');
      const look = async () => { click(card('Liste.txt'), 'Ansehen'); await until('looked at', () => button(card('Liste.txt'), 'Reparieren').disabled !== true); };
      await look();
      // swapped for another unprotected one after it was looked at: not sealed
      const bytes = host.media.get(gone).data;
      host.media.get(gone).data = await oddContent(nought, id, 2, 'GETAUSCH');
      click(card('Liste.txt'), 'Reparieren');
      await until('refused', () => textOf(card('Liste.txt')).includes('nicht mehr der, den du angesehen hast'));
      assert.equal((await node(both)).mediaId, gone);
      host.media.get(gone).data = bytes;
      await look();
      click(card('Liste.txt'), 'Reparieren');
      await until('the content', async () => (await node(both)).mediaId !== gone);
      await until('the old one gone', async () => !host.media.get(gone));
      const n = await node(both);
      const all = host.media.get(n.mediaId).data;
      assert.equal(await VC.decryptName(tks, id, n.nameCipher), 'Liste.txt');
      assert.equal(join(await VC.decryptContent(tks, id, async (x, y) => new Uint8Array(all.subarray(x, y + 1)), all.length)).toString(), 'Inhalt 2');
      assert.equal((await a('GET', `nodes/${both}/versions`)).json.versions.length, 0);
      // renamed here or elsewhere before the decision: not under an unconfirmed entry; what is there by now stays
      await until('the dialog drawn again', () => card('Fremd.txt') && !card('Liste.txt'));
      const as = await node(away);
      const newer = await VC.encryptName(tks.get(2), id, 2, 'Vom Handy.txt');
      assert.equal((await a('PATCH', `nodes/${away}`, { nameCipher: newer })).status, 200);
      click(card('Fremd.txt'), 'Reparieren');
      await until('said', () => textOf(w.document.body).includes('inzwischen an anderer Stelle geändert'));
      assert.equal((await node(away)).nameCipher, newer);
      assert.equal((await a('DELETE', `nodes/${away}`, { expect: { nameCipher: as.nameCipher, rev: as.rev } })).status, 409);
      assert.ok(await node(away));
      assert.equal((await a('PATCH', `nodes/${away}`, { nameCipher: await oddName(none, id, 2, 'Fremd.txt') })).status, 200);
      await open();
      await until('marked again', () => button($('dp-main'), 'Ansehen') && main().includes('Fremd.txt'));
      click($('dp-main'), 'Ansehen');
      // not wanted: asked once more, then gone for good
      await until('the dialog drawn again', () => card('Fremd.txt') && !card('Liste.txt'));
      click(card('Fremd.txt'), 'Endgültig löschen');
      await until('asked', () => textOf($('dp-dialog')).includes('Fremd.txt') && !card('Fremd.txt'));
      assert.ok(await node(away));
      click($('dp-dialog'), 'Endgültig löschen');
      await until('deleted', async () => !await node(away));
      await until('all well', () => !main().includes('nicht bestätigt') && !main().includes('Nicht bestätigt') && main().includes('Gut.txt') && main().includes('Liste.txt'));
      // the name is fine, the content is not: found when it is opened, never handed out as the vault's
      const inner = await put(await VC.encryptName(tks.get(2), id, 2, 'Innen.txt'), await oddContent(nought, id, 2, 'Inhalt 5'));
      await open();
      await until('listed', () => main().includes('Innen.txt'));
      assert.equal(main().includes('Nicht bestätigt'), false);
      $('dp-main').querySelectorAll('[aria-label]').find((e) => e.localName === 'button' && e.getAttribute('aria-label') === t('de', 'p.actions_for', { name: 'Innen.txt' })).click();
      await until('the menu', () => button($('dp-dialog'), 'Herunterladen'));
      click($('dp-dialog'), 'Herunterladen');
      await until('the dialog', () => card('Innen.txt') && textOf(card('Innen.txt')).includes('Nur der Inhalt war ungeschützt'));
      assert.ok(await node(inner));
      // who may only read: marked, with no button to change it
      readOnly = true;
      await open2();
      await until('marked', () => main().includes('nicht bestätigt'));
      click($('dp-main'), 'Ansehen');
      await until('the dialog', () => card('Innen.txt') && textOf($('dp-dialog')).includes('Du kannst hier nur lesen'));
      assert.ok(button($('dp-dialog'), 'Ansehen'));
      for (const no of ['Reparieren', 'Endgültig löschen']) assert.ok(!button($('dp-dialog'), no), no);
    } finally { w.stop(); }
  });
});
