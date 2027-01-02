'use strict';

// A key that came to this browser without its content (ui/portal.js mend, newRecovery; server/vault.js ask `again`): said, and mended
// from the recovery key or by another device — never by itself.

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

test('portal: a damaged key is said; approved anew by another device; a new recovery key', async () => {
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
    await h.ok(ANNA, 'POST', 'notes', { notebookId: made.notebook.id, titleCipher: await VC.encryptName(tk, id, 1, 'Gut'), cipher: VC.b64u(Buffer.concat((await VC.encryptContent(tk, id, 1, Buffer.from('x'))).map((x) => Buffer.from(x)))), keyVersion: 1 });
    let two = { deviceId: null };
    f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true } }), {
      async call(method, p, body) {
        const [pth, qs] = String(p).split('?');
        const r = await h.host.request({ method, path: pth, body: body === undefined ? null : body, query: Object.fromEntries(new URLSearchParams(qs || '')), user: { ...ANNA, portal: true, loggedIn: true }, lang: 'de' });
        if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
        return r.json;
      },
      on() {},
      async upload(file) { const r = await h.host.upload(ANNA, file.data ? Buffer.from(file.data) : Buffer.from(await file.arrayBuffer()), 'application/octet-stream'); return { mediaId: r.body.mediaId }; },
      async mediaBytes(url) { const b = Buffer.from((await h.host.mediaFromUrl(url)).body); return { data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; },
      saveFile: async () => ({ ok: true }),
      keys: { get: async () => ({ privateKey: kp.privateKey, publicKey: kp.publicKey }), put: async () => true },
    });
    f.window.navigator = { userAgent: 'test' };
    f.window.Uint8Array = Uint8Array;
    f.window.document.createElement('template');
    f.run();
    let bad = true; // the key comes without its content
    const unwrap = f.window.NotesVaultCrypto.unwrapKey;
    f.window.NotesVaultCrypto.unwrapKey = async (...z) => { const k = await unwrap(...z); return bad ? k.fill(0) : k; };
    const all = () => f.document.body.all();
    const button = (text) => all().filter((x) => x.localName === 'button' && textOf(x).trim() === text).pop() || null;
    const main = () => textOf(f.document.getElementById('na-main'));
    const dlg = () => f.document.getElementById('na-dialog');
    const inDlg = (text) => dlg().all().find((x) => x.localName === 'button' && textOf(x).trim() === text);
    const state = async () => (await h.ok(ANNA, 'GET', `vaults/${id}/devices`)).devices.find((d) => d.deviceId !== two.deviceId);
    const nb = () => all().find((x) => x.localName === 'button' && /^(Tresor|Privates)\d*$/.test(textOf(x).trim()));
    (await until('the menu', nb)).click();
    await until('said', () => main().includes('Ein Schlüssel dieses Tresors ist in diesem Browser beschädigt.'));
    assert.equal((await state()).state, 'approved', 'nothing by itself');
    button('Beheben').click();
    // the only device: nobody could approve it — said, and the window goes on
    inDlg('Neu freigeben lassen').click();
    await until('said', () => textOf(dlg()).includes('Kein anderes Gerät ist für diesen Tresor freigegeben. Nimm den Wiederherstellungsschlüssel.'));
    assert.deepEqual([dlg().hidden, !!inDlg('Neu freigeben lassen').disabled, (await state()).state], [false, false, 'approved']);
    // another device of Anna's, approved: now it works, with the same button
    const pc = await VC.recoveryKeyPair(VC.newRecoveryKey().key);
    two = (await h.ok(ANNA, 'POST', `vaults/${id}/devices`, { publicKey: VC.b64u(pc.publicRaw), name: 'PC', platform: 'windows' })).device;
    await h.ok(ANNA, 'POST', `vaults/${id}/devices/${two.deviceId}/approve`, { wraps: [{ keyVersion: 1, wrap: await VC.wrapKey(tk, pc.publicRaw, id, 1) }] });
    inDlg('Neu freigeben lassen').click();
    const me = await until('the request', async () => { const d = await state(); return d.state === 'pending' && d; });
    bad = false;
    await h.ok(ANNA, 'POST', `vaults/${id}/devices/${me.deviceId}/approve`, { wraps: [{ keyVersion: 1, wrap: await VC.wrapKey(tk, raw, id, 1) }] });
    (await until('asked', () => inDlg('Schließen'))).click();
    await until('open and whole', async () => { nb().click(); await new Promise((r) => setTimeout(r, 60)); const o = button('Öffnen'); if (o) o.click(); return /Gut/.test(main()) && !main().includes('beschädigt'); }, 60);
    // a new recovery key opens the Tresor; saved only once it is kept
    all().find((x) => x.localName === 'button' && /Privates/.test(x.getAttribute('aria-label') || '') && x.getAttribute('aria-haspopup')).click();
    (await until('the menu', () => all().find((x) => x.localName === 'button' && /Neuer Wiederherstellungsschlüssel/.test(textOf(x))))).click();
    const next = (await until('the key', () => textOf(dlg()).match(/[0-9A-Z]{4}(-[0-9A-Z]{4}){13}/)))[0];
    assert.equal((await h.ok(ANNA, 'GET', `vaults/${id}/recovery`)).recoveryPub, VC.b64u(rk.publicRaw));
    const kept = dlg().all().find((x) => x.localName === 'input');
    kept.checked = true;
    kept.dispatchEvent({ type: 'change', target: kept });
    dlg().all().filter((x) => x.localName === 'button').pop().click();
    const n = await VC.recoveryKeyPair(VC.parseRecoveryKey(next));
    const now = await until('saved', async () => { const r = await h.ok(ANNA, 'GET', `vaults/${id}/recovery`); return r.recoveryPub === VC.b64u(n.publicRaw) && r; });
    assert.deepEqual(await VC.unwrapKey(now.keys[0].wrap, n.privateKey, n.publicRaw, id, 1), tk);
    // both approved devices ask at once: one stays approved
    const devs = (await h.ok(ANNA, 'GET', `vaults/${id}/devices`)).devices.filter((d) => d.state === 'approved');
    assert.equal(devs.length, 2);
    const both = await Promise.all(devs.map((d) => h.call(ANNA, 'POST', `vaults/${id}/devices`, { publicKey: d.publicKey, name: d.name, platform: 'web', again: true })));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
    const waits = (await h.ok(ANNA, 'GET', `vaults/${id}/devices`)).devices.filter((d) => d.state === 'pending');
    assert.equal(waits.length, 1);
    await h.ok(ANNA, 'POST', `vaults/${id}/devices/${waits[0].deviceId}/approve`, { wraps: [{ keyVersion: 1, wrap: await VC.wrapKey(tk, VC.unb64u(waits[0].publicKey), id, 1) }] });
    // the only device: it cannot ask, or nobody could approve it
    await h.ok(ANNA, 'DELETE', `vaults/${id}/devices/${two.deviceId}`);
    const r = await h.call(ANNA, 'POST', `vaults/${id}/devices`, { publicKey: VC.b64u(raw), name: 'Browser', platform: 'web', again: true });
    assert.equal(r.status, 409);
    assert.equal((await state()).state, 'approved');
  } finally { if (f) f.stop(); await h.close(); }
});
