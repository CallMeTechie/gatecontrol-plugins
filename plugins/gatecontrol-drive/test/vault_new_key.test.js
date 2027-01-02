'use strict';

// A new key of a vault (ui/vault.js sendRotate): whatever happens before the server's answer, the vault ends open with every key
// or closed without any, and after a lock no key is left readable in memory.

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

test('portal: a new key while the vault locks, opens again or hears of it from elsewhere first', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const keys = new Map();
    const viewer = { ...ANNA, portal: true, loggedIn: true };
    let asked = 0;
    let hold = null;
    let holdRot = null;
    let without = 0; // a generation the next answers leave out
    const got = []; // every key this page unwrapped
    const handlers = [];
    const gc = {
      async call(method, p, body) {
        const [path, qs] = String(p).split('?');
        if (/^vaults\/[^/]+\/keys$/.test(path)) { asked++; if (hold) await hold; }
        const r = await host.request({ method, path, query: Object.fromEntries(new URLSearchParams(qs || '')), body: body === undefined ? null : body, user: viewer, lang: 'de' });
        if (/\/rotate$/.test(path) && holdRot) await holdRot;
        if (without && r.json && Array.isArray(r.json.keys)) r.json.keys = r.json.keys.filter((k) => k.keyVersion !== without);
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
      const page = w.window.DriveVaultCrypto;
      const unwrap = page.unwrapKey;
      page.unwrapKey = async (...z) => { const k = await unwrap(...z); got.push(k); return k; };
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

      let gen = 2;
      const isOpen = () => !!button($('dp-tools'), 'Hochladen') && textOf($('dp-crumbs')).includes('Steuer') && !button($('dp-main'), 'Entsperren');
      const isShut = () => !!button($('dp-main'), 'Entsperren') && !button($('dp-tools'), 'Hochladen') && !nav('Steuer');
      const readable = () => got.filter((k) => !zeros(k)).length;
      for (const [how, ends] of [['nothing else', isOpen], ['heard of it first', isOpen], ['locked and opened again', isOpen], ['locked', isShut], ['locked, opened again before the new key was there', isShut]]) {
        await host.gc.db.run('UPDATE vaults SET needs_rotation = 1 WHERE id = ?', [id]);
        lock();
        await open();
        await until('the hint', () => button($('dp-main'), 'Schlüssel erneuern'));
        click($('dp-main'), 'Schlüssel erneuern');
        await until('the devices', () => button($('dp-dialog'), 'Erzeugen'));
        for (const b of $('dp-dialog').querySelectorAll('input').filter((x) => x.type === 'checkbox')) set(b, true, 'change');
        set($('dp-dialog').querySelectorAll('input').find((x) => x.type !== 'checkbox'), rec.text, 'input');
        let free;
        holdRot = new Promise((r) => { free = r; });
        click($('dp-dialog'), 'Erzeugen');
        gen++;
        await until('the new version', async () => (await a('GET', 'vaults')).json.vaults[0].keyVersion === gen);
        if (how === 'heard of it first') { for (const fn of handlers) { try { fn({ type: 'vault', data: { event: 'rotated', vault: id } }); } catch { /* not for this */ } } await pause(200); }
        if (how.startsWith('locked')) lock();
        // (an answer of the server without the new key: the one of a moment before)
        if (how.endsWith('was there')) without = gen;
        if (how.includes('opened again')) { await open(); await pause(100); }
        without = 0;
        holdRot = null;
        free();
        await pause(250);
        await away();
        await back();
        await until(`${how}: the right end`, ends, 200);
        assert.ok(got.length > 0);
        lock();
        await pause(50);
        assert.equal(readable(), 0, `${how}: keys left after a lock`);
        got.length = 0;
      }
    } finally { w.stop(); }
  });
});
