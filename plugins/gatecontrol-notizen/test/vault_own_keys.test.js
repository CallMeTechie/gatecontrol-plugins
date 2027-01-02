'use strict';

// A Tresor key is copied at once for each piece of work (ui/vaultcrypto.js ownKey, ui/portal.js): the Tresor may be locked at any
// moment — what is encrypted or wrapped afterwards still uses the real key, or nothing is sent.

const test = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../server/ui');
const VC = require('../ui/vaultcrypto');
const { withHost, ANNA } = require('./helpers');
const { createWindow } = require('./fake-dom');

const tick = () => new Promise((r) => setTimeout(r, 2));
async function until(what, fn, n = 2500) {
  for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); }
  throw new Error('timed out waiting for ' + what);
}
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));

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

test('portal: locked at any point while a note is saved, a device approved or a new key made — never anything made with a lost key', async () => {
  const h = await withHost();
  let f;
  try {
    // this browser's device made the Tresor; it has two key generations
    const kp = await VC.generateDeviceKey();
    const raw = await VC.exportPublic(kp.publicKey);
    const dev = { privateKey: kp.privateKey, publicKey: kp.publicKey, publicRaw: raw };
    const id = VC.newVaultId();
    const tks = new Map([[1, VC.newVaultKey()], [2, VC.newVaultKey()]]);
    let rk = await VC.recoveryKeyPair(VC.newRecoveryKey().key);
    const made = await h.ok(ANNA, 'POST', 'vaults', { id, area: 'private', nameCipher: await VC.encryptName(tks.get(1), id, 1, 'Privates'), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(VC.newRecoveryKey().key),
      recoveryWrap: await VC.wrapKey(tks.get(1), rk.publicRaw, id, 1), device: { publicKey: VC.b64u(raw), name: 'Browser', platform: 'web' }, wrap: await VC.wrapKey(tks.get(1), raw, id, 1) });
    const me = (await h.ok(ANNA, 'GET', `vaults/${id}/devices`)).devices[0].deviceId;
    await h.ok(ANNA, 'POST', `vaults/${id}/rotate`, { keyVersion: 2, wraps: [{ deviceId: me, wrap: await VC.wrapNext(tks.get(2), raw, tks.get(1), id, 2) }], recoveryWrap: await VC.wrapKey(tks.get(2), rk.publicRaw, id, 2) });
    const join = (parts) => Buffer.concat(parts.map((x) => Buffer.from(x)));
    const note = (await h.ok(ANNA, 'POST', 'notes', { notebookId: made.notebook.id, titleCipher: await VC.encryptName(tks.get(2), id, 2, 'Notiz'), cipher: VC.b64u(join(await VC.encryptContent(tks.get(2), id, 2, Buffer.from('Text 0')))), keyVersion: 2 })).note;

    let onRequired = null;
    const gc = {
      async call(method, p, body) {
        const [pth, qs] = String(p).split('?');
        const r = await h.host.request({ method, path: pth, body: body === undefined ? null : body, query: Object.fromEntries(new URLSearchParams(qs || '')), user: { ...ANNA, portal: true, loggedIn: true }, lang: 'de' });
        if (onRequired && r.json && r.json.reason === 'recovery_required') onRequired();
        if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
        return r.json;
      },
      on() {},
      upload: async () => ({ mediaId: 'x' }),
      mediaBytes: async () => ({ data: new ArrayBuffer(0) }),
      saveFile: async () => ({ ok: true }),
      keys: { get: async () => dev, put: async () => true },
    };
    f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true } }), gc);
    f.window.navigator = { userAgent: 'test' };
    f.window.Uint8Array = Uint8Array; // (a browser has one; the test window would have its own)
    f.window.document.createElement('template');
    f.run();
    const all = () => f.document.body.all();
    const button = (text) => all().filter((x) => x.localName === 'button' && textOf(x).trim() === text).pop() || null;
    const press = async (text) => { (await until(`"${text}"`, () => button(text))).click(); };
    const set = (n, v, type) => { if (typeof v === 'boolean') n.checked = v; else n.value = v; n.dispatchEvent({ type, target: n }); };
    const lock = () => f.window.dispatch('pagehide');
    const nav = () => all().filter((x) => x.localName === 'button' && /^(Privates|Tresor)\d*$/.test(textOf(x).trim()))[0];
    const open = async () => {
      let n = 0;
      await until('the Tresor', () => {
        if (button('Neue Notiz') && !button('Neue Notiz').disabled && /Notiz/.test(textOf(f.document.getElementById('na-main')))) return true;
        const b = button('Öffnen') || nav();
        if (b && n++ % 100 === 0) b.click();
        return false;
      });
    };
    const sound = async (list, pair, want, what) => {
      assert.equal(list.length, want, what);
      for (const k of list) {
        const got = await VC.unwrapKey(k.wrap, pair.privateKey, pair.publicRaw, id, k.keyVersion);
        assert.ok(got.some((x) => x !== 0), `${what}: generation ${k.keyVersion} is lost`);
        if (tks.has(k.keyVersion)) assert.deepEqual(got, tks.get(k.keyVersion), what); else tks.set(k.keyVersion, got);
      }
    };
    await until('the menu', nav);

    // approving a device
    for (let n = 0, calls = 99; n <= calls && n < 60; n += 3) {
      const pair = await VC.recoveryKeyPair(VC.newRecoveryKey().key);
      const asked = (await h.ok(ANNA, 'POST', `vaults/${id}/devices`, { publicKey: VC.b64u(pair.publicRaw), name: 'Handy', platform: 'android' })).device;
      await open();
      if (!button('Ansehen')) nav().click();
      await press('Ansehen');
      await until('approve', () => button('Freigeben'));
      const hook = atCrypto(n, lock);
      await press('Freigeben');
      const got = await until('approved', async () => { const k = await h.ok(ANNA, 'GET', `vaults/${id}/keys`, null, { deviceId: asked.deviceId }); return k.state === 'approved' ? k : null; }).finally(() => hook.off());
      calls = hook.calls();
      await sound(got.keys, pair, 2, `approval, step ${n}`);
      await h.ok(ANNA, 'DELETE', `vaults/${id}/devices/${asked.deviceId}`);
    }

    // a note: what the server has after each save opens with the Tresor's key
    const read = async () => {
      const n = (await h.ok(ANNA, 'GET', 'notes/' + note.id)).note;
      const b = Buffer.from(n.cipher, 'base64url');
      return [await VC.decryptName(tks, id, n.titleCipher), join(await VC.decryptContent(tks, id, async (x, y) => new Uint8Array(b.subarray(x, y + 1)), b.length)).toString()];
    };
    let saved = 0;
    for (let n = 0; n < 14; n++) {
      await open();
      let k = 0;
      const ta = await until('the editor', () => {
        const t = all().find((x) => x.localName === 'textarea');
        if (t) return t;
        if (k++ % 60) return null;
        if (button('Bearbeiten')) { button('Bearbeiten').click(); return null; }
        let c = all().filter((x) => textOf(x).trim() === 'Notiz').pop();
        while (c && !(c.localName === 'button' || (c.className || '').includes('na-note'))) c = c.parentNode;
        if (c) c.click();
        return null;
      });
      set(ta, `Text ${n + 1}`, 'input');
      const before = await read();
      const hook = atCrypto(n, lock);
      await press('Fertig');
      for (let i = 0; i < 30; i++) await tick();
      hook.off();
      const now = await read(); // (throws when it was made with another key)
      assert.ok(now[1] === `Text ${n + 1}` || now[1] === before[1], now.join());
      if (now[1] === `Text ${n + 1}`) saved++;
    }
    assert.ok(saved > 5, `saved ${saved} times`);

    // a new key and a new recovery key (the person who had it left): every generation wrapped again
    for (const n of [0, 6, 14, 24, 34, 44, 54]) {
      const version = (await h.ok(ANNA, 'GET', `vaults/${id}`)).vault.keyVersion;
      await h.host.gc.db.run('UPDATE notebooks SET needs_rotation = 1, recovery_holder = 9999 WHERE vault_id = ?', [id]);
      // the page drawn anew: the hint of now, not the one before
      all().filter((x) => x.localName === 'button' && /^Mein Tag/.test(textOf(x).trim()))[0].click();
      await until('away', () => !button('Neuen Schlüssel') && !button('Öffnen'));
      await open();
      let k = 0;
      await until('the hint', () => { if (button('Neuen Schlüssel')) return true; if (k++ % 150 === 0) (button('Öffnen') || nav()).click(); return false; });
      // locked while the new recovery key's wraps are made (the server asked for it)
      let hook = null;
      onRequired = () => { hook = atCrypto(n, lock); };
      await press('Neuen Schlüssel');
      const shown = await until('the new recovery key', () => all().find((x) => x.className === 'dp-recovery')).finally(() => { onRequired = null; if (hook) hook.off(); });
      assert.ok(hook && hook.calls() > 50);
      rk = await VC.recoveryKeyPair(VC.parseRecoveryKey(textOf(shown)));
      set(all().find((x) => x.localName === 'input' && x.type === 'checkbox' && /./.test(textOf(x.parentNode))), true, 'change');
      await press('Weiter');
      await until('the new version', async () => (await h.ok(ANNA, 'GET', `vaults/${id}`)).vault.keyVersion === version + 1);
      const r = await h.ok(ANNA, 'GET', `vaults/${id}/recovery`);
      assert.equal(r.recoveryPub, VC.b64u(rk.publicRaw));
      await sound(r.keys, rk, version + 1, `new recovery key, step ${n}`);
    }
  } finally { if (f) f.stop(); await h.close(); }
});

test('portal: a Tresor notebook that is being looked at stays closed after the time — until the person opens it', async () => {
  const h = await withHost();
  let f;
  try {
    const kp = await VC.generateDeviceKey();
    const raw = await VC.exportPublic(kp.publicKey);
    const id = VC.newVaultId();
    const tk = VC.newVaultKey();
    const rec = VC.newRecoveryKey();
    const rk = await VC.recoveryKeyPair(rec.key);
    const made = await h.ok(ANNA, 'POST', 'vaults', { id, area: 'private', nameCipher: await VC.encryptName(tk, id, 1, 'Privates'), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(rec.key),
      recoveryWrap: await VC.wrapKey(tk, rk.publicRaw, id, 1), device: { publicKey: VC.b64u(raw), name: 'Browser', platform: 'web' }, wrap: await VC.wrapKey(tk, raw, id, 1) });
    const cipher = Buffer.concat((await VC.encryptContent(tk, id, 1, Buffer.from('Inhalt'))).map((x) => Buffer.from(x)));
    await h.ok(ANNA, 'POST', 'notes', { notebookId: made.notebook.id, titleCipher: await VC.encryptName(tk, id, 1, 'Geheime Notiz'), cipher: VC.b64u(cipher), keyVersion: 1 });
    let asked = 0;
    const handlers = [];
    f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true } }), {
      async call(method, p, body) {
        const [pth, qs] = String(p).split('?');
        if (/^vaults\/[^/]+\/keys$/.test(pth)) asked++;
        const r = await h.host.request({ method, path: pth, body: body === undefined ? null : body, query: Object.fromEntries(new URLSearchParams(qs || '')), user: { ...ANNA, portal: true, loggedIn: true }, lang: 'de' });
        if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
        return r.json;
      },
      on(...a) { handlers.push(a[a.length - 1]); },
      upload: async () => ({ mediaId: 'x' }),
      keys: { get: async () => ({ privateKey: kp.privateKey, publicKey: kp.publicKey }), put: async () => true },
    });
    f.window.navigator = { userAgent: 'test' };
    f.window.Uint8Array = Uint8Array;
    f.window.document.createElement('template');
    // the 15 minutes: run by hand
    let time = null;
    const real = f.window.setTimeout;
    f.window.setTimeout = (fn, ms) => { if (ms === 15 * 60000) { time = fn; return 0; } return real(fn, ms); };
    f.run();
    const all = () => f.document.body.all();
    const button = (text) => all().filter((x) => x.localName === 'button' && textOf(x).trim() === text).pop() || null;
    const page = () => textOf(f.document.getElementById('na-main')) + textOf(f.document.getElementById('na-nav'));
    (await until('the menu', () => all().find((x) => x.localName === 'button' && /^Tresor\d*$/.test(textOf(x).trim())))).click();
    await until('open', () => /Geheime Notiz/.test(page()) && /Privates/.test(page()));
    for (let i = 0; i < 2; i++) {
      const before = asked;
      await until('the clock', () => time);
      time();
      time = null;
      // whatever comes meanwhile: the page redraws itself, something changed elsewhere, another view and back
      for (const fn of handlers) { try { fn({ type: 'changed', topic: 'changed', what: 'notebooks', data: {} }); } catch { /* not for this */ } }
      for (let n = 0; n < 60; n++) { await tick(); assert.ok(!/Geheime Notiz|Privates/.test(page()), 'closed'); }
      all().find((x) => x.localName === 'button' && /^Mein Tag/.test(textOf(x).trim())).click();
      await until('away', () => !button('Öffnen'));
      all().find((x) => x.localName === 'button' && /^Tresor\d*$/.test(textOf(x).trim())).click();
      await until('the closed notebook', () => button('Öffnen'));
      for (let n = 0; n < 30; n++) { await tick(); assert.ok(!/Geheime Notiz/.test(page()), 'still closed'); }
      assert.equal(asked, before, 'no key was fetched');
      button('Öffnen').click();
      await until('open again', () => /Geheime Notiz/.test(page()));
    }
  } finally { if (f) f.stop(); await h.close(); }
});
