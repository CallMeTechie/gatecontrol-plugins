'use strict';

// A vault key is copied at once for each piece of work (ui/vaultcrypto.js ownKey, ui/vault.js): the vault may be locked at any
// moment — what is encrypted or wrapped afterwards still uses the real key, or nothing is sent.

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

/** Calls fn before the n-th WebCrypto call from now → { calls(), off() } */
function atCrypto(n, fn) {
  const proto = Object.getPrototypeOf(globalThis.crypto.subtle);
  const names = ['importKey', 'sign', 'deriveBits', 'encrypt', 'generateKey', 'exportKey'];
  const real = {};
  let i = 0;
  for (const m of names) {
    real[m] = proto[m];
    proto[m] = function (...a) { if (i++ === n) fn(); return real[m].apply(this, a); };
  }
  return { calls: () => i, off: () => { for (const m of names) proto[m] = real[m]; } };
}

test('no key, one of zeros or of another length encrypts and wraps nothing', async () => {
  const kp = await VC.recoveryKeyPair(VC.newRecoveryKey().key);
  const id = VC.newVaultId();
  const good = VC.newVaultKey();
  const gone = (e) => e.code === 'vault_locked';
  for (const bad of [null, undefined, new Uint8Array(32), new Uint8Array(0), new Uint8Array(31).fill(1)]) {
    await assert.rejects(VC.encryptName(bad, id, 1, 'x'), gone);
    await assert.rejects(VC.encryptContent(bad, id, 1, new Uint8Array(3)), gone);
    await assert.rejects(VC.wrapKey(bad, kp.publicRaw, id, 1), gone);
    await assert.rejects(VC.wrapNext(bad, kp.publicRaw, good, id, 2), gone);
    await assert.rejects(VC.wrapNext(good, kp.publicRaw, bad, id, 2), gone);
  }
  const w = await VC.wrapKey(good, kp.publicRaw, id, 1);
  assert.equal(await VC.checkWrap(w, good, kp.privateKey, kp.publicRaw, id, 1), w);
  await assert.rejects(VC.checkWrap(w, VC.newVaultKey(), kp.privateKey, kp.publicRaw, id, 1), (e) => e.code === 'wrap_check');
});

test('the key overwritten at any point after the call: the result is made with the real one', async () => {
  const kp = await VC.recoveryKeyPair(VC.newRecoveryKey().key);
  const id = VC.newVaultId();
  const before = VC.newVaultKey();
  const jobs = {
    name: [(tk) => VC.encryptName(tk, id, 1, 'Geheim'), async (r, k) => assert.equal(await VC.decryptName(new Map([[1, k]]), id, r), 'Geheim')],
    content: [(tk) => VC.encryptContent(tk, id, 1, new Uint8Array([1, 2, 3])), async (r, k) => {
      const all = Buffer.concat(r);
      const parts = await VC.decryptContent(new Map([[1, k]]), id, async (a, b) => new Uint8Array(all.subarray(a, b + 1)), all.length);
      assert.deepEqual([...Buffer.concat(parts)], [1, 2, 3]);
    }],
    wrap: [(tk) => VC.wrapKey(tk, kp.publicRaw, id, 1), async (r, k) => assert.deepEqual(await VC.unwrapKey(r, kp.privateKey, kp.publicRaw, id, 1), k)],
    next: [(tk, b) => VC.wrapNext(tk, kp.publicRaw, b, id, 2), async (r, k) => {
      assert.deepEqual(await VC.unwrapKey(r, kp.privateKey, kp.publicRaw, id, 2), k);
      assert.equal(r, await VC.wrapNext(k, kp.publicRaw, before, id, 2), 'made by the holder of the key before');
    }],
  };
  for (const [name, [job, check]] of Object.entries(jobs)) {
    for (let n = 0; ; n++) {
      const tk = VC.newVaultKey();
      const real = tk.slice();
      const b = before.slice();
      const hook = atCrypto(n, () => { VC.wipe(tk); VC.wipe(b); });
      let p;
      try { p = job(tk, b); if (n === 0) { VC.wipe(tk); VC.wipe(b); } p = await p; } finally { hook.off(); }
      await check(p, real);
      if (hook.calls() <= n) break;
      assert.ok(n < 60, name);
    }
  }
});

test('portal: locked at any point of an approval, a new key with a new recovery key, or an upload — never anything made with a lost key', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const keys = new Map();
    const viewer = { ...ANNA, portal: true, loggedIn: true };
    let onUpload = null;
    const gc = {
      async call(method, p, body) {
        const [path, qs] = String(p).split('?');
        const r = await host.request({ method, path, query: Object.fromEntries(new URLSearchParams(qs || '')), body: body === undefined ? null : body, user: viewer, lang: 'de' });
        if (r.status !== 200) { const e = new Error('http ' + r.status); e.status = r.status; e.data = r.json; throw e; }
        return r.json;
      },
      async upload(file) {
        if (onUpload) onUpload();
        const data = file.data ? Buffer.from(file.data) : Buffer.from(await file.arrayBuffer());
        const r = await host.upload(ANNA, data, file.type || 'application/octet-stream');
        return { mediaId: r.body.mediaId, mime: r.body.mime, bytes: r.body.bytes };
      },
      on() {},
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
    let rec = VC.newRecoveryKey();
    let rk = await VC.recoveryKeyPair(rec.key);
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

      // approving: locked before each step of it
      let approved = 0;
      for (let n = 0, calls = 99; n <= calls && n < 60; n += 3) {
        const kp = await pair();
        const asked = (await a('POST', `vaults/${id}/devices`, { publicKey: VC.b64u(kp.publicRaw), name: `Gerät ${n}` })).json.device;
        await open();
        await until('the hint', () => button($('dp-main'), 'Ansehen'));
        click($('dp-main'), 'Ansehen');
        await until('approve', () => button($('dp-dialog'), 'Freigeben'));
        const hook = atCrypto(n, lock);
        click($('dp-dialog'), 'Freigeben');
        const state = await until('an end', async () => {
          const d = (await a('GET', `vaults/${id}/devices`)).json.devices.find((x) => x.deviceId === asked.deviceId);
          return d.state === 'approved' ? d.state : null;
        }).finally(() => hook.off());
        calls = hook.calls();
        assert.equal(state, 'approved');
        approved++;
        await sound((await a('GET', `vaults/${id}/keys`, null, { deviceId: asked.deviceId })).json.keys, kp, 2, `approval, step ${n}`);
        await a('DELETE', `vaults/${id}/devices/${asked.deviceId}`);
        if (button($('dp-dialog'), 'Schließen')) click($('dp-dialog'), 'Schließen');
      }
      assert.ok(approved > 3);

      // an upload: locked while it is on its way — its name and its content open with the vault's key
      await host.gc.db.run('UPDATE vaults SET needs_rotation = 0 WHERE id = ?', [id]);
      await open();
      onUpload = lock;
      const fi = $('dp-file');
      const data = 'geheimer Inhalt';
      fi.files = [{ name: 'Beleg.pdf', data, type: 'application/pdf', size: data.length, lastModified: 1, slice: (x, y) => ({ arrayBuffer: async () => new Uint8Array(Buffer.from(data).subarray(x, y)).buffer }) }];
      fi.dispatchEvent({ type: 'change', target: fi });
      const v = (await a('GET', 'vaults')).json.vaults[0];
      const it = await until('the file', async () => (await a('GET', `nodes/${v.nodeId}/children`)).json.items[0]);
      onUpload = null;
      const cipher = it.nameCipher;
      assert.ok(cipher, Object.keys(it).join());
      assert.equal(await VC.decryptName(tks, id, cipher), 'Beleg.pdf');
      for (const bad of [new Uint8Array(32), new Uint8Array(0)]) await assert.rejects(VC.decryptName(() => bad, id, cipher));
      const all = host.media.get(it.mediaId).data;
      assert.equal(Buffer.concat(await VC.decryptContent(tks, id, async (x, y) => new Uint8Array(all.subarray(x, y + 1)), all.length)).toString(), data);

      // a new key and a new recovery key (its holder left): every generation wrapped again, locked in between
      for (const n of [0, 8, 20, 32, 44, 56]) {
        const version = (await a('GET', 'vaults')).json.vaults[0].keyVersion;
        await host.gc.db.run('UPDATE vaults SET needs_rotation = 1, recovery_by = NULL WHERE id = ?', [id]).catch(() => host.gc.db.run('UPDATE vaults SET needs_rotation = 1 WHERE id = ?', [id]));
        await open();
        await until('the hint', () => button($('dp-main'), 'Schlüssel erneuern'));
        click($('dp-main'), 'Schlüssel erneuern');
        await until('the devices', () => button($('dp-dialog'), 'Erzeugen'));
        for (const b of $('dp-dialog').querySelectorAll('input').filter((i) => i.type === 'checkbox')) set(b, true, 'change');
        const swap = $('dp-dialog').querySelectorAll('button').find((x) => textOf(x) === 'Neuen Wiederherstellungsschlüssel erzeugen');
        if (swap) swap.click();
        await until('may go', () => button($('dp-dialog'), 'Erzeugen').disabled !== true);
        const hook = atCrypto(n, lock);
        click($('dp-dialog'), 'Erzeugen');
        const shown = await until('the new recovery key', () => $('dp-dialog').querySelectorAll('p').find((p) => p.className === 'dp-recovery')).finally(() => hook.off());
        rec = { key: VC.parseRecoveryKey(textOf(shown)) };
        rk = await VC.recoveryKeyPair(rec.key);
        set($('dp-dialog').querySelectorAll('input').find((i) => i.type === 'checkbox'), true, 'change');
        click($('dp-dialog'), 'Weiter');
        await until('the new version', async () => (await a('GET', 'vaults')).json.vaults[0].keyVersion === version + 1);
        const r = (await a('GET', `vaults/${id}/recovery`)).json;
        assert.equal(r.recoveryPub, VC.b64u(rk.publicRaw));
        await sound(r.keys, rk, version + 1, `new recovery key, step ${n}`);
      }
    } finally { w.stop(); }
  });
});
