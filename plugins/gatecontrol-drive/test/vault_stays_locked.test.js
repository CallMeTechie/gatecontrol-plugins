'use strict';

// A vault locked while its keys are on their way stays closed until "Entsperren" (ui/vault.js); an older key that came without
// its content is never handed on.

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
const zeros = (b) => b.every((x) => x === 0);

test('portal: locked while the keys come; an older key without its content', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const keys = new Map();
    const viewer = { ...ANNA, portal: true, loggedIn: true };
    let asked = 0;
    let hold = null;
    const handlers = [];
    const gc = {
      async call(method, p, body) {
        const [path, qs] = String(p).split('?');
        if (/^vaults\/[^/]+\/keys$/.test(path)) { asked++; if (hold) await hold; }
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
        const b = Buffer.from(host.mediaFromUrl(url, { range: `bytes=${o.start}-${o.end}` }).body);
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
    /** Every wrap of a device (or of the recovery key) gives the real key. */
    const sound = async (list, kp, want, what) => {
      assert.equal(list.length, want, what);
      for (const k of list) {
        const got = await VC.unwrapKey(k.wrap, kp.privateKey, kp.publicRaw, id, k.keyVersion);
        assert.ok(!zeros(got), `${what}: generation ${k.keyVersion} is lost`);
        if (tks.has(k.keyVersion)) assert.deepEqual(got, tks.get(k.keyVersion), what); else tks.set(k.keyVersion, got);
      }
    };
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
      nav('Verschlüsselt').click();
      await until('ask', () => button($('dp-main'), 'Freigabe anfragen'));
      click($('dp-main'), 'Freigabe anfragen');
      const me = await until('the request', async () => (await a('GET', `vaults/${id}/devices`)).json.devices.find((d) => d.state === 'pending'));
      const wraps = await Promise.all([1, 2].map(async (kv) => ({ keyVersion: kv, wrap: await VC.wrapKey(tks.get(kv), VC.unb64u(me.publicKey), id, kv) })));
      assert.equal((await a('POST', `vaults/${id}/devices/${me.deviceId}/approve`, { wraps })).status, 200);
      await until('asked', () => button($('dp-dialog'), 'Schließen'));
      click($('dp-dialog'), 'Schließen');


      // locked while the keys are on their way: closed, until "Entsperren"
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      const away = async () => { nav('Meine Dateien').click(); await until('away', () => textOf($('dp-crumbs')).replace(/\s+/g, '') === 'MeineDateien'); };
      const back = async () => { (nav('Steuer') || nav('Verschlüsselt')).click(); await pause(150); };
      for (const how of ['a new key elsewhere', 'Entsperren']) {
        await open();
        if (how === 'Entsperren') { lock(); await away(); await back(); await until('locked', () => button($('dp-main'), 'Entsperren')); }
        const at = asked;
        let free;
        hold = new Promise((r) => { free = r; });
        if (how === 'Entsperren') click($('dp-main'), 'Entsperren');
        else for (const fn of handlers) { try { fn({ type: 'vault', data: { event: 'rotated', vault: id } }); } catch { /* not for this */ } }
        await until('keys asked', () => asked > at);
        lock();
        hold = null;
        free();
        await pause(150);
        await away();
        await back();
        assert.ok(button($('dp-main'), 'Entsperren'), `${how}: closed`);
        assert.equal(textOf($('dp-crumbs')).includes('Steuer'), false, `${how}: no name`);
      }

      // an older generation that came without its content: a new key works, handing on does not — and says why
      const lost = await VC.hpkeSeal(VC.unb64u(me.publicKey), new TextEncoder().encode(`gcdrive-v1:tk:${id}:1`), new Uint8Array(0), new Uint8Array(32));
      const now = [{ keyVersion: 1, wrap: VC.b64u(Buffer.concat([Buffer.from([1]), Buffer.from(lost)])) }, { keyVersion: 2, wrap: await VC.wrapKey(tks.get(2), VC.unb64u(me.publicKey), id, 2) }];
      assert.equal((await a('POST', `vaults/${id}/devices/${me.deviceId}/approve`, { wraps: now })).status, 200);
      // (the vault's name under the current key: the older one opens nothing here any more)
      assert.equal((await a('PATCH', `nodes/${(await a('GET', 'vaults')).json.vaults[0].nodeId}`, { nameCipher: await VC.encryptName(tks.get(2), id, 2, 'Steuer') })).status, 200);
      const other = await pair();
      const asked2 = (await a('POST', `vaults/${id}/devices`, { publicKey: VC.b64u(other.publicRaw), name: 'Handy' })).json.device;
      lock();
      await open();
      await until('the hint', () => button($('dp-main'), 'Ansehen'));
      click($('dp-main'), 'Ansehen');
      await until('approve', () => button($('dp-dialog'), 'Freigeben'));
      click($('dp-dialog'), 'Freigeben');
      await until('why not', () => textOf($('dp-toast')).includes('Ein älterer Schlüssel dieses Tresors ist in diesem Browser beschädigt.'));
      assert.equal((await a('GET', `vaults/${id}/devices`)).json.devices.find((d) => d.deviceId === asked2.deviceId).state, 'pending');
      await a('DELETE', `vaults/${id}/devices/${asked2.deviceId}`);
      $('dp-dialog').querySelectorAll('[aria-label]').find((e) => e.getAttribute('aria-label') === 'Schließen').click();
      await host.gc.db.run('UPDATE vaults SET needs_rotation = 1 WHERE id = ?', [id]);
      lock();
      await open();
      await until('the hint', () => button($('dp-main'), 'Schlüssel erneuern'));
      click($('dp-main'), 'Schlüssel erneuern');
      await until('the devices', () => button($('dp-dialog'), 'Erzeugen'));
      for (const b of $('dp-dialog').querySelectorAll('input').filter((i) => i.type === 'checkbox')) set(b, true, 'change');
      set($('dp-dialog').querySelectorAll('input').find((i) => i.type !== 'checkbox'), rec.text, 'input');
      click($('dp-dialog'), 'Erzeugen');
      await until('version 3', async () => (await a('GET', 'vaults')).json.vaults[0].keyVersion === 3);
      const r = (await a('GET', `vaults/${id}/recovery`)).json;
      await sound(r.keys, rk, 3, 'the recovery key');
    } finally { w.stop(); }
  });
});
