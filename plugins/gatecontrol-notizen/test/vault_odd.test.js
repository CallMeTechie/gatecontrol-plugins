'use strict';

// Notes that do not open with the keys of the Tresor (ui/portal.js oddBox): marked and never trusted, until the person has read and
// decided — then made anew, or deleted.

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

const { oddName, oddContent } = require('./vault-odd');

test('portal: a note that is not confirmed is marked; only the person repairs or deletes it', async () => {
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
    const join = (parts) => Buffer.concat(parts.map((x) => Buffer.from(x)));
    const put = (titleCipher, bytes) => h.ok(ANNA, 'POST', 'notes', { notebookId: made.notebook.id, titleCipher, cipher: VC.b64u(bytes), keyVersion: 1 }).then((r) => r.note);
    const good = async (x) => join(await VC.encryptContent(tk, id, 1, Buffer.from(x)));
    const none = new Uint8Array(0);
    const nought = new Uint8Array(32);
    const a = await put(await oddName(none, id, 1, 'Router'), await oddContent(nought, id, 1, 'Kennwort 123\n- [ ] ändern'));
    const b = await put(await VC.encryptName(tk, id, 1, 'Fremd'), await oddContent(none, id, 1, 'Nicht von mir'));
    const c = await put(await VC.encryptName(tk, id, 1, 'Gut'), await good('Alles richtig'));
    const attach = async (n, nameCipher, bytes) => {
      const up = await h.host.upload(ANNA, bytes, 'application/octet-stream');
      const r = await h.ok(ANNA, 'POST', 'attachments', { kind: 'note', refId: n.id, mediaId: up.body.mediaId, nameCipher });
      return { id: r.attachment.id, mediaId: up.body.mediaId };
    };
    const scan = await attach(c, await oddName(none, id, 1, 'scan.txt'), await oddContent(nought, id, 1, 'Anhang 1'));
    const other = await attach(c, await VC.encryptName(tk, id, 1, 'namen-gut.txt'), await oddContent(none, id, 1, 'Anhang 2'));
    let readOnly = false;
    const handlers = [];
    f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true } }), {
      async call(method, p, body) {
        const [pth, qs] = String(p).split('?');
        const r = await h.host.request({ method, path: pth, body: body === undefined ? null : body, query: Object.fromEntries(new URLSearchParams(qs || '')), user: { ...ANNA, portal: true, loggedIn: true }, lang: 'de' });
        if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
        const text = readOnly ? JSON.stringify(r.json).replace(/"canEdit":true/g, '"canEdit":false') : null;
        return text ? JSON.parse(text) : r.json;
      },
      on(...z) { handlers.push(z[z.length - 1]); },
      async upload(file) { const r = await h.host.upload(ANNA, file.data ? Buffer.from(file.data) : Buffer.from(await file.arrayBuffer()), 'application/octet-stream'); return { mediaId: r.body.mediaId }; },
      async mediaBytes(url) { const b = Buffer.from((await h.host.mediaFromUrl(url)).body); return { data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; },
      saveFile: async () => ({ ok: true }),
      keys: { get: async () => ({ privateKey: kp.privateKey, publicKey: kp.publicKey }), put: async () => true },
    });
    f.window.navigator = { userAgent: 'test' };
    f.window.Uint8Array = Uint8Array;
    f.window.document.createElement('template');
    f.run();
    const all = () => f.document.body.all();
    const button = (text) => all().filter((x) => x.localName === 'button' && textOf(x).trim() === text).pop() || null;
    const page = () => textOf(f.document.getElementById('na-main')) + textOf(f.document.getElementById('na-nav'));
    (await until('the menu', () => all().find((x) => x.localName === 'button' && /^Tresor\d*$/.test(textOf(x).trim())))).click();
    await until('the notes', () => /Router/.test(page()) && /Gut/.test(page()));
    const box = () => all().find((x) => x.localName === 'div' && (x.className || '').split(' ').includes('na-odd'));
    const reload = () => { for (const fn of handlers) { try { fn({ plugin: 'gatecontrol-notizen', type: 'changed', data: { what: 'notes' } }); } catch { /* not for this */ } } (all().find((x) => x.localName === 'button' && /^Tresor\d*$|^Privates\d*$/.test(textOf(x).trim()))).click(); };
    const card = (title) => all().find((x) => (x.className || '').split(' ')[0] === 'na-nc' && textOf(x).startsWith(title));
    const side = () => textOf(f.document.getElementById('na-side'));
    assert.match(textOf(card('Router')), /Nicht bestätigt/);
    assert.doesNotMatch(textOf(card('Gut')), /Nicht bestätigt/);
    const raw0 = (n) => h.ok(ANNA, 'GET', 'notes/' + n.id).then((r) => [r.note.titleCipher, r.note.cipher]);
    const before = JSON.stringify([await raw0(a), await raw0(b), await raw0(c)]);
    card('Router').click();
    await until('marked', () => /Titel und Text dieser Notiz sind nicht bestätigt\./.test(side()));
    for (const x of ['konnte sie lesen und auch verändern', 'Ändere danach Passwörter', 'Ältere Sicherungen des Servers', 'Kennwort 123']) assert.ok(side().includes(x), x);
    assert.equal(textOf(all().find((x) => (x.className || '') === 'na-state')), 'nicht bestätigt');
    assert.ok(all().filter((x) => (x.className || '').includes('nm-box')).every((x) => x.disabled), 'no ticks');
    assert.ok(all().filter((x) => x.localName === 'button' && textOf(x).trim() === 'Bearbeiten').every((x) => x.parentNode.hidden), 'no editing');
    assert.equal(JSON.stringify([await raw0(a), await raw0(b), await raw0(c)]), before, 'nothing changes by itself');
    const m = new Map([[1, tk]]);
    // written anew by another device while it is shown here: neither repairing nor deleting reaches that
    const odd = await raw0(a);
    const phone = async () => { const r = await h.ok(ANNA, 'PATCH', 'notes/' + a.id, { titleCipher: await VC.encryptName(tk, id, 1, 'Router'), cipher: VC.b64u(await good('Vom Handy')), keyVersion: 1 }); return r.note.cipher; };
    const back = async () => { await h.ok(ANNA, 'PATCH', 'notes/' + a.id, { titleCipher: odd[0], cipher: odd[1], keyVersion: 1 }); await until('shown again', async () => { card('Router').click(); await new Promise((r) => setTimeout(r, 60)); return /Titel und Text dieser Notiz sind nicht bestätigt/.test(side()); }, 60); };
    let now = await phone();
    button('Reparieren').click();
    await until('shown anew', () => side().includes('Vom Handy'));
    assert.equal((await raw0(a))[1], now);
    await back();
    now = await phone();
    button('Endgültig löschen').click();
    (await until('asked', () => f.document.getElementById('na-dialog').all().find((x) => x.localName === 'button' && textOf(x).trim() === 'Endgültig löschen'))).click();
    await until('shown anew', () => side().includes('Vom Handy'));
    assert.equal((await raw0(a))[1], now);
    assert.equal((await h.call(ANNA, 'DELETE', 'notes/' + a.id, null, { purge: '1' })).status, 400, 'never without its rev');
    await back();
    button('Reparieren').click();
    await until('made anew', async () => { const [t] = await raw0(a); return VC.decryptName(m, id, t).then((x) => x === 'Router', () => false); });
    const bytes = Buffer.from((await raw0(a))[1], 'base64url');
    assert.equal(join(await VC.decryptContent(m, id, async (x, y) => new Uint8Array(bytes.subarray(x, y + 1)), bytes.length)).toString(), 'Kennwort 123\n- [ ] ändern');
    await until('no mark', () => card('Router') && !/Nicht bestätigt/.test(textOf(card('Router'))) && !/nicht bestätigt/.test(side()));
    // an attachment: looked at, then made anew — the text points to the new one
    card('Gut').click();
    const files = () => all().filter((x) => (x.className || '') === 'na-att').map((x) => x.all().find((y) => y.localName === 'a'));
    await until('the attachments', () => files().length === 2 && files().every((x) => /Nicht bestätigt/.test(textOf(x)) || textOf(x) === 'namen-gut.txt'));
    const dlg = () => f.document.getElementById('na-dialog');
    const inDlg = (text) => dlg().all().find((x) => x.localName === 'button' && textOf(x).trim() === text);
    const open = async (name) => { files().find((x) => textOf(x).startsWith(name)).dispatchEvent({ type: 'click', preventDefault() {} }); await until('asked', () => !dlg().hidden && textOf(dlg()).includes('Nicht bestätigter Anhang')); };
    await open('scan.txt');
    assert.match(textOf(dlg()), /Name und Inhalt waren ungeschützt\./);
    const atts = async () => (await h.ok(ANNA, 'GET', 'notes/' + c.id)).note.attachments;
    assert.equal((await atts()).length, 2);
    inDlg('Reparieren').click();
    await until('made anew', async () => { const l = await atts(); return l.length === 2 && l.every((x) => x.id !== scan.id); });
    const fresh = (await atts()).find((x) => x.id !== other.id);
    assert.equal(await VC.decryptName(m, id, fresh.nameCipher), 'scan.txt');
    assert.equal(h.host.media.get(scan.mediaId), undefined);
    await until('drawn again', () => dlg().hidden && files().length === 2 && files().filter((x) => /Nicht bestätigt/.test(textOf(x))).length === 0);
    await open('namen-gut.txt');
    assert.match(textOf(dlg()), /Nur der Inhalt war ungeschützt/);
    inDlg('Endgültig löschen').click();
    await until('asked once more', () => /„namen-gut\.txt“ endgültig löschen\?/.test(textOf(dlg())));
    assert.equal((await atts()).length, 2);
    inDlg('Endgültig löschen').click();
    await until('deleted', async () => (await atts()).length === 1);
    // who may only read: marked, with no button to change it
    readOnly = true;
    reload();
    await until('read only', async () => { card('Fremd').click(); await new Promise((r) => setTimeout(r, 60)); return /Du kannst hier nur lesen/.test(side()); }, 60);
    assert.equal(box().all().filter((x) => x.localName === 'button').length, 0);
    readOnly = false;
    reload();
    // only the text, and not wanted: asked once more, then gone for good
    await until('marked', async () => { card('Fremd').click(); await new Promise((r) => setTimeout(r, 60)); return /Der Text dieser Notiz ist nicht bestätigt\./.test(side()) && !!box() && box().all().some((x) => x.localName === 'button'); }, 60);
    box().all().find((x) => x.localName === 'button' && textOf(x).trim() === 'Endgültig löschen').click();
    await until('asked', () => /„Fremd“ endgültig löschen\?/.test(textOf(dlg())));
    assert.equal((await h.call(ANNA, 'GET', 'notes/' + b.id)).status, 200);
    inDlg('Endgültig löschen').click();
    await until('gone', async () => (await h.call(ANNA, 'GET', 'notes/' + b.id)).status !== 200);
    const row = (await h.host.gc.db.get('SELECT title, body, title_cipher, cipher FROM notes WHERE id = ?', [b.id])).row;
    assert.deepEqual({ ...row }, { title: '', body: '', title_cipher: null, cipher: null });
  } finally { if (f) f.stop(); await h.close(); }
});
