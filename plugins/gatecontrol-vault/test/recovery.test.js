'use strict';

// A new master password and recovery key after a recovery count from "Fertig" on and not before, whatever happens to the answer or
// the tab; and what the portal says where what is stored with the password or the recovery key cannot be used.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withHost, ANNA, MARC } = require('./helpers');
const { createWindow } = require('./fake-dom');
const { loadUi } = require('./load-ui');

const { N, VC } = loadUi();
const FAST = { m: 19456, t: 2 };
const code = (c) => (e) => e && e.code === c;
const text = (el) => (el ? el.textContent : '');
async function until(what, fn) {
  for (let i = 0; i < 1500; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); }
  throw new Error('timed out waiting for ' + what);
}
const type = (el, value) => { el.value = value; el.dispatchEvent({ type: 'input' }); };
const OLD = 'Sonnenblume-Kanu-Turm-47';
const NEW = 'Wolke-Fahrrad-Leuchtturm-92';
const NONE = { userKey: new Uint8Array(32) };
const as = { ...ANNA, portal: true, loggedIn: true };

/** An account of Anna, and the portal on its locked page. net.how(when, body): around PUT account, 'before' and 'after' the server. */
async function locked(fn) {
  await withHost({}, async (host) => {
    const net = { how: null, puts: 0, user: as };
    const req = async (method, path, body) => {
      const r = await host.request({ method, path, body: body === undefined ? null : JSON.parse(JSON.stringify(body)), query: path === 'sync' ? { since: 0 } : {}, user: net.user, lang: 'de' });
      return { status: r.status, json: JSON.parse(JSON.stringify(r.json)) };
    };
    const made = await VC.createAccount(OLD, 'Persönlich', { kdf: VC.newKdf(FAST) });
    assert.equal((await req('POST', 'account', made.body)).status, 200);
    const account = async () => (await req('GET', 'account')).json.account;
    const put = async (patch) => { const a = await account(); assert.equal((await req('PUT', 'account', { rev: a.rev, kdf: a.kdf, userKeyPw: a.userKeyPw, ...patch })).status, 200); };
    const html = (await host.render({ view: 'portal', lang: 'de', user: as })).html;
    const w = createWindow(html, {
      async call(method, p, body) {
        const isPut = method === 'PUT' && p === 'account';
        if (isPut) net.puts++;
        if (isPut && net.how) await net.how('before', body);
        const r = await req(method, String(p).split('?')[0], body);
        if (isPut && net.how) await net.how('after', body);
        if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
        return r.json;
      },
      saveFile: async () => ({ ok: true }),
    });
    const doc = w.document;
    const screen = () => doc.getElementById('vp-screen');
    const button = (label) => doc.body.all().find((e) => e.localName === 'button' && e.textContent.trim() === label && !e.disabled);
    try {
      w.run((i, win) => { if (i === 1 && win.VaultNoble) win.VaultNoble = Object.freeze({ ...win.VaultNoble, argon2idAsync: (...a) => N.argon2idAsync(...a) }); });
      await until('locked', () => button('Entsperren'));
      const unlock = async (pw) => { type(await until('the field', () => screen().querySelector('input')), pw); (await until('the button', () => button('Entsperren'))).click(); };
      const open = () => until('open', () => !doc.getElementById('vp-app').hidden && text(doc.getElementById('vp-nav')).includes('Persönlich'));
      const recover = async (key) => {
        (await until('forgot', () => button('Passwort vergessen?'))).click();
        type(screen().querySelector('textarea'), key);
        button('Weiter').click();
      };
      /** … to the page with the new recovery key, kept → its text */
      const toKey = async (key = made.recoveryKey) => {
        await recover(key);
        const f = await until('the new password', () => { const x = screen().querySelectorAll('input').filter((i) => i.type === 'password'); return x.length === 2 && x; });
        f.forEach((i) => type(i, NEW));
        button('Speichern').click();
        const rk = await until('the new key', () => doc.querySelector('.vp-rk'));
        const kept = screen().querySelectorAll('input').find((i) => i.type === 'checkbox');
        kept.checked = true;
        kept.dispatchEvent({ type: 'change' });
        return rk.childNodes.map((x) => x.textContent).join('-');
      };
      await fn({ host, req, made, account, put, net, doc, screen, button, unlock, open, recover, toKey, said: (s) => until(s, () => text(screen()).includes(s)) });
    } finally { w.stop(); await new Promise((r) => setImmediate(r)); }
  });
}
const gone = () => Object.assign(new Error('network error'), { status: 0 });

test('a recovery not finished: said on the locked page, the old password and the old key go on', () => locked(async ({ made, account, net, button, toKey, screen, said, unlock, open }) => {
  const before = await account();
  await toKey();
  assert.ok(text(screen()).includes('Er gilt erst, wenn du auf „Fertig“ klickst.'));
  button('Abbrechen').click();
  await said('wurden nicht gespeichert. Es gelten weiter die alten.');
  assert.deepEqual([net.puts, await account()], [0, before]);
  VC.unlockWithRecovery(before, made.recoveryKey);
  await unlock(OLD);
  await open();
}));

test('the answer to "Fertig" is lost: said, and once more "Fertig" finishes it without changing anything again', () => locked(async ({ account, net, button, toKey, said, open, screen }) => {
  const key = await toKey();
  net.how = async (when) => { if (when === 'after') throw gone(); };
  button('Fertig').click();
  await said('Ob es gespeichert wurde, ist offen. Klicke noch einmal auf „Fertig“.');
  assert.ok(!text(screen()).includes('Bis dahin gelten'), 'no longer certain');
  net.how = null;
  button('Fertig').click();
  await open();
  const a = await account();
  assert.equal(a.rev % 1024, 2, 'changed once');
  assert.ok(VC.unlockWithRecovery(a, key));
}));

test('the answer is lost and then cancelled: it is open which ones count, the new password is tried first', () => locked(async ({ net, button, toKey, said, unlock, open }) => {
  await toKey();
  net.how = async (when) => { if (when === 'after') throw gone(); };
  button('Fertig').click();
  await said('ist offen');
  button('Abbrechen').click();
  await said('Probiere zuerst das neue Passwort.');
  await unlock(NEW);
  await open();
}));

test('locked while "Fertig" is under way: the note says how it ended', async () => {
  for (const taken of [true, false]) {
    await locked(async ({ net, button, toKey, said, doc, unlock, open }) => {
      await toKey();
      let go;
      net.how = (when) => (when === (taken ? 'after' : 'before') ? new Promise((ok, no) => { go = () => (taken ? ok() : no(Object.assign(new Error('http 403'), { status: 403, data: { ok: false, code: 'forbidden' } }))); }) : null);
      button('Fertig').click();
      await until('under way', () => go);
      doc.getElementById('vp-lock-now').click();
      await said('Die Antwort des Servers steht noch aus.');
      assert.equal(button('Entsperren'), undefined, 'not before it is known which password counts');
      go();
      await said(taken ? 'gelten ab jetzt.' : 'Es gelten weiter die alten.');
      await unlock(taken ? NEW : OLD);
      await open();
    });
  }
});

test('the password is right but holds no key: said so, the recovery key helps; a wrong password stays a wrong password', () => locked(async ({ made, account, put, screen, unlock, said, button, toKey, open }) => {
  const a = await account();
  const mk = await VC.masterKey(OLD, a.kdf);
  await put({ userKeyPw: VC.b64(VC.wrap(mk, NONE.userKey, VC.AD.userKeyPw)) });
  await unlock('etwas-ganz-anderes-1');
  await said('Falsches Hauptpasswort.');
  assert.ok(!text(screen()).includes('beschädigt'));
  await unlock(OLD);
  await said('Dein Passwort stimmt, aber der dazu gespeicherte Schlüssel ist beschädigt.');
  await said('installiere die App nicht neu.');
  assert.equal(screen().querySelector('input').value, '');
  const shown = () => screen().all().some((x) => (x.className || '').includes('vp-note-error') && !x.hidden && /^Dein Passwort stimmt/.test(text(x)));
  assert.ok(shown());
  await unlock('etwas-ganz-anderes-1');
  await said('Falsches Hauptpasswort.');
  assert.ok(!shown(), 'about the password typed before');
  await unlock(OLD);
  await until('said again', shown);
  button('Wiederherstellungsschlüssel eingeben').click();
  assert.ok(screen().querySelector('textarea'));
  button('Zurück').click();
  await toKey(made.recoveryKey);
  button('Fertig').click();
  await open();
  assert.ok(await VC.unlock(await account(), NEW));
}));

test('open here, and what is stored with the password cannot be used: a new password stores the key again', () => locked(async ({ account, put, unlock, open, doc, button, made }) => {
  const a = await account();
  const mk = await VC.masterKey(OLD, a.kdf);
  const wrapped = VC.b64(VC.wrap(mk, NONE.userKey, VC.AD.userKeyPw));
  await unlock(OLD);
  await open();
  await put({ userKeyPw: wrapped });
  (await until('change password', () => button('Hauptpasswort ändern'))).click();
  const f = await until('the form', () => { const x = doc.getElementById('vp-detail').querySelectorAll('input').filter((i) => i.type === 'password'); return x.length === 3 && x; });
  type(f[0], OLD);
  type(f[1], NEW);
  type(f[2], NEW);
  button('Speichern').click();
  await until('changed', () => text(doc.getElementById('vp-toast')) === 'Hauptpasswort geändert.');
  assert.deepEqual((await VC.unlock(await account(), NEW)).userKey, VC.unlockWithRecovery(made.body, made.recoveryKey).userKey);
}));

test('the recovery key: right but without a key; replaced on another device since the page was opened', () => locked(async ({ made, account, put, recover, said, button, screen }) => {
  const a = await account();
  const rk = VC.parseRecoveryKey(made.recoveryKey);
  await put({ userKeyRk: VC.b64(VC.wrap(rk, NONE.userKey, VC.AD.userKeyRk)) });
  await recover(made.recoveryKey);
  await said('Dein Wiederherstellungsschlüssel stimmt, aber der dazu gespeicherte Schlüssel ist beschädigt.');
  const keys = VC.unlockWithRecovery(a, made.recoveryKey);
  const next = await VC.recover(await account(), keys, OLD, FAST);
  await put({ kdf: next.body.kdf, userKeyPw: next.body.userKeyPw, userKeyRk: next.body.userKeyRk });
  button('Weiter').click();
  await said('Mit diesem Wiederherstellungsschlüssel lässt sich dein Vault nicht öffnen.');
  type(screen().querySelector('textarea'), next.recoveryKey);
  button('Weiter').click();
  await said('Neues Hauptpasswort');
}));

test('crypto: nothing is made of a key that is not the account\'s; a trusted person\'s access without a key', async () => {
  const a = await VC.createAccount('a', 'P', { kdf: VC.newKdf(FAST) });
  const b = await VC.createAccount('b', 'P', { kdf: VC.newKdf(FAST) });
  const account = { ...a.body, rev: 1 };
  assert.equal(VC.isUserKey(account, a.keys.userKey), true);
  assert.equal(VC.isUserKey(account, b.keys.userKey), false);
  for (const k of [b.keys, NONE]) {
    await assert.rejects(VC.changePassword(account, k, 'neu', FAST), code('key_mismatch'));
    await assert.rejects(VC.recover(account, k, 'neu', FAST), code('key_mismatch'));
  }
  const access = (key) => ({ sealedKey: VC.sealKey(key, b.keys.publicKey), grantor: { publicKey: a.body.publicKey, privateKeyEnc: a.body.privateKeyEnc } });
  assert.deepEqual(VC.openEmergency(access(a.keys.userKey), b.keys).userKey, a.keys.userKey);
  assert.throws(() => VC.openEmergency(access(NONE.userKey), b.keys), code('access_damaged'));
  assert.throws(() => VC.openEmergency(access(b.keys.userKey), b.keys), code('decrypt'));
});

test('PUT account goes with the `publicKey` it is for, after a recovery and for a new password', async () => {
  for (const who of ['another login', 'set up again']) {
    for (const way of ['recovery', 'password']) {
      await locked(async ({ req, net, account, button, toKey, unlock, open, doc, said, made }) => {
        if (way === 'recovery') await toKey(); else {
          await unlock(OLD);
          await open();
          (await until('change password', () => button('Hauptpasswort ändern'))).click();
          const f = await until('the form', () => { const x = doc.getElementById('vp-detail').querySelectorAll('input').filter((i) => i.type === 'password'); return x.length === 3 && x; });
          [OLD, NEW, NEW].forEach((v, i) => type(f[i], v));
        }
        if (who === 'another login') net.user = { ...MARC, portal: true, loggedIn: true };
        else assert.equal((await req('POST', 'account/delete', { confirm: 'DELETE' })).status, 200);
        const other = await VC.createAccount('ganz-anderes-Passwort-3', 'P', { kdf: VC.newKdf(FAST) });
        assert.equal((await req('POST', 'account', other.body)).status, 200);
        const before = await account();
        button(way === 'recovery' ? 'Fertig' : 'Speichern').click();
        if (way === 'recovery') await said('gehört nicht zu diesem Konto. Es wurde nichts geändert.');
        else await until('said', () => text(doc.getElementById('vp-detail')).includes('gehört nicht zu diesem Konto. Es wurde nichts geändert.'));
        assert.deepEqual([net.puts, await account()], [1, before], who + ', ' + way);
        assert.ok(made);
      });
    }
  }
});
