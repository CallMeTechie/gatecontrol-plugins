'use strict';

// A key that came to this browser without its content (ui/vault.js mend, newRecovery; server/vault.js ask `again`): said, and mended
// from the recovery key or by another device — never by itself.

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

test('portal: a damaged key is said; approved anew by another device, or from the recovery key; a new recovery key', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const keys = new Map();
    const viewer = { ...ANNA, portal: true, loggedIn: true };
    const handlers = [];
    const gc = {
      async call(method, p, body) {
        const [path, qs] = String(p).split('?');
        const r = await host.request({ method, path, query: Object.fromEntries(new URLSearchParams(qs || '')), body: body === undefined ? null : body, user: viewer, lang: 'de' });
        if (r.status !== 200) { const e = new Error('http ' + r.status); e.status = r.status; e.data = r.json; throw e; }
        return r.json;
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
    try {
      w.run();
      await until('the app', () => !$('dp-app').hidden && nav('Verschlüsselt'));
      // this browser asks; the first device approves
      (nav('Steuer') || nav('Verschlüsselt')).click();
      await until('ask', () => button($('dp-main'), 'Freigabe anfragen'));
      click($('dp-main'), 'Freigabe anfragen');
      const me = await until('the request', async () => (await a('GET', `vaults/${id}/devices`)).json.devices.find((d) => d.state === 'pending'));
      const wraps = await Promise.all([1, 2].map(async (kv) => ({ keyVersion: kv, wrap: await VC.wrapKey(tks.get(kv), VC.unb64u(me.publicKey), id, kv) })));
      assert.equal((await a('POST', `vaults/${id}/devices/${me.deviceId}/approve`, { wraps })).status, 200);
      await until('asked', () => button($('dp-dialog'), 'Schließen'));
      click($('dp-dialog'), 'Schließen');

      const main = () => textOf($('dp-main'));
      const dlg = () => textOf($('dp-dialog'));
      const api = (...z) => a(...z).then((r) => { assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json; });
      const mine2 = async () => (await api('GET', `vaults/${id}/devices`)).devices.find((d) => d.deviceId !== firstId);
      const approve = async (d) => api('POST', `vaults/${id}/devices/${d.deviceId}/approve`, { wraps: await Promise.all([1, 2].map(async (kv) => ({ keyVersion: kv, wrap: await VC.wrapKey(tks.get(kv), VC.unb64u(d.publicKey), id, kv) }))) });
      const page = w.window.DriveVaultCrypto;
      const unwrap = page.unwrapKey;
      let bad = 0; // this generation comes without its content
      page.unwrapKey = async (...z) => { const k = await unwrap(...z); return z[4] === bad ? k.fill(0) : k; };
      bad = 2;
      await open();
      await until('said', () => main().includes('Ein Schlüssel dieses Tresors ist in diesem Browser beschädigt.'));
      assert.equal((await mine2()).state, 'approved', 'nothing by itself');
      // approved anew by another device
      click($('dp-main'), 'Beheben');
      click($('dp-dialog'), 'Neu freigeben lassen');
      const asks = await until('the request', async () => { const d = await mine2(); return d.state === 'pending' && d; });
      await until('closed', () => !nav('Steuer') && dlg().length > 0);
      assert.equal((await api('GET', 'vaults')).vaults[0].needsRotation, false);
      bad = 0;
      await approve(asks);
      click($('dp-dialog'), 'Schließen');
      await open();
      await until('whole', () => !main().includes('beschädigt'));
      // a new recovery key: every key of the vault opens with it, the one before no longer
      nav('Steuer').parentNode.dispatchEvent({ type: 'contextmenu', preventDefault() {} });
      const go = await until('the menu', () => $('dp-dialog').querySelectorAll('button').find((b) => textOf(b).includes('Neuer Wiederherstellungsschlüssel')));
      go.click();
      await until('the key', () => dlg().match(/[0-9A-Z]{4}(-[0-9A-Z]{4}){13}/));
      const next = dlg().match(/[0-9A-Z]{4}(-[0-9A-Z]{4}){13}/)[0];
      assert.equal((await api('GET', `vaults/${id}/recovery`)).recoveryPub, VC.b64u(rk.publicRaw), 'not before it is kept');
      set($('dp-dialog').querySelectorAll('input').find((x) => x.type === 'checkbox'), true, 'change');
      $('dp-dialog').querySelectorAll('button').find((b) => textOf(b).trim() === t('de', 'p.v.recovery_done')).click();
      const kp = await VC.recoveryKeyPair(VC.parseRecoveryKey(next));
      const now = await until('saved', async () => { const r = await api('GET', `vaults/${id}/recovery`); return r.recoveryPub === VC.b64u(kp.publicRaw) && r; });
      assert.equal(now.keys.length, 2);
      for (const k of now.keys) assert.deepEqual(await VC.unwrapKey(k.wrap, kp.privateKey, kp.publicRaw, id, k.keyVersion), tks.get(k.keyVersion));
      // the recovery key whose package is damaged: said, this browser's keys stay as they are
      lock();
      bad = 2;
      nav('Meine Dateien').click();
      await until('my files', () => textOf($('dp-crumbs')).replace(/\s+/g, '') === 'MeineDateien');
      (nav('Steuer') || nav('Verschlüsselt')).click();
      await until('the offer', () => button($('dp-main'), 'Entsperren'));
      click($('dp-main'), 'Entsperren');
      await until('said', () => main().includes('beschädigt'));
      click($('dp-main'), 'Beheben');
      const wrapsBefore = JSON.stringify((await api('GET', `vaults/${id}/keys`, undefined, { deviceId: (await mine2()).deviceId })).keys);
      $('dp-dialog').querySelectorAll('button').find((b) => textOf(b).trim() === t('de', 'p.v.recover')).click();
      await until('the field', () => $('dp-dialog').querySelectorAll('textarea').length);
      set($('dp-dialog').querySelectorAll('textarea')[0], next, 'input');
      click($('dp-dialog'), t('de', 'p.v.open'));
      await until('said', () => dlg().includes('das dazu gespeicherte Schlüsselpaket ist beschädigt'));
      assert.equal(JSON.stringify((await api('GET', `vaults/${id}/keys`, undefined, { deviceId: (await mine2()).deviceId })).keys), wrapsBefore);
      // both approved devices ask at once: one stays approved
      const devs = (await api('GET', `vaults/${id}/devices`)).devices.filter((d) => d.state === 'approved');
      assert.equal(devs.length, 2);
      const both = await Promise.all(devs.map((d) => a('POST', `vaults/${id}/devices`, { publicKey: d.publicKey, name: d.name, platform: 'web', again: true })));
      assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
      const waiting = (await api('GET', `vaults/${id}/devices`)).devices.filter((d) => d.state === 'pending');
      assert.equal(waiting.length, 1);
      await approve(waiting[0]);
      // the only device: it cannot ask, or nobody could approve it
      await api('DELETE', `vaults/${id}/devices/${firstId}`);
      const r = await a('POST', `vaults/${id}/devices`, { publicKey: (await mine2()).publicKey, name: 'Browser', platform: 'web', again: true });
      assert.equal(r.status, 409);
      assert.equal(r.json.reason, 'only_device');
      assert.equal((await mine2()).state, 'approved');
    } finally { w.stop(); }
  });
});
