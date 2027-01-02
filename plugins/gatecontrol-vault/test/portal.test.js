'use strict';

// The portal tab "Vault" (1.1.0): what render() hands the frame (everything inline, nothing the frame CSP blocks,
// texts in de and en), plugin.json, and a smoke test of the real ui/portal.js in a small fake DOM against the mock
// host: set up (recovery key shown and saved before the account is sent), a new entry encrypted in the "browser",
// masked until revealed, copied, locked (keys and every decrypted value gone from the page), unlocked again.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ui = require('../server/ui');
const texts = require('../server/texts.json');
const manifest = require('../plugin.json');
const { t } = require('../server/text');
const { withHost, ANNA, MARC, WALL, MIN } = require('./helpers');
const { createWindow } = require('./fake-dom');
const { loadUi } = require('./load-ui');
const { qrPicture, blankPicture, migrationUri } = require('./qr-image');
const { L } = loadUi();

const UI = path.join(__dirname, '..', 'ui');
const ctxOf = (html) => JSON.parse(html.split('window.VA_CTX=')[1].split(';</script>')[0]);
const portalHtml = (o) => ui.render({ view: 'portal', lang: 'de', user: { id: 2, loggedIn: true }, ...o }, t);

test('render: the portal tab inlines styles, the context and noble → crypto → logic → pdftext → portal; the admin page stays', () => {
  for (const lang of ['de', 'en']) {
    const html = portalHtml({ lang });
    assert.ok(!/\{\{t:/.test(html), 'all keys filled');
    assert.ok(!/<h1/i.test(html), 'GateControl shows the title');
    const ctx = ctxOf(html);
    assert.deepEqual([ctx.lang, ctx.view, ctx.loggedIn, ctx.viewer], [lang, 'portal', true, 2]);
    assert.equal(ctx.texts['p.lock_now'], texts[lang]['p.lock_now']);
    const order = ['var VaultNoble=', 'root.VaultCrypto = Object.freeze', 'root.VaultLogic = Object.freeze', 'root.VaultPdf = Object.freeze', "var CTX = window.VA_CTX || { texts: {}, lang: 'de' };"].map((s) => html.indexOf(s));
    assert.ok(order.every((i) => i > 0), 'all five scripts inline');
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'in this order');
    assert.equal((html.match(/<script>/g) || []).length, 6);
    assert.ok(!/<script[^>]*\bsrc=|<link\b|<iframe\b|@import|url\(\s*['"]?https?:/i.test(html), 'nothing loaded from elsewhere');
  }
  const de = portalHtml();
  assert.ok(de.includes('Entschlüsselt wird nur in diesem Browser-Tab. Er sperrt nach 5 Minuten ohne Eingabe und beim Schließen.'));
  assert.ok(de.includes('>Jetzt sperren</button>'));
  for (const id of ['vp-app', 'vp-nav', 'vp-rows', 'vp-detail', 'vp-q', 'vp-new', 'vp-lock-now', 'vp-login', 'vp-dialog', 'vp-file']) assert.ok(de.includes(`id="${id}"`), id);
  assert.equal(ctxOf(portalHtml({ user: { id: 2, loggedIn: false } })).loggedIn, false, 'device trust only: no Vault');
  assert.equal(ctxOf(portalHtml({ user: { id: 2, loggedIn: true, kiosk: true } })).loggedIn, false, 'never on a kiosk device');
  assert.equal(ctxOf(ui.render({ view: 'portal', loggedIn: true, user: { id: 2 } }, t)).loggedIn, true, 'view.loggedIn counts too');
  const admin = ui.render({ view: 'page', page: 'overview', lang: 'de' }, t);
  assert.ok(admin.includes('id="va-page"') && !admin.includes('VaultCrypto') && !admin.includes('VaultNoble'), 'the admin page has no crypto');
  // 1.8.0: ~0.7 MB with the backup codes and their PDF reader (ui/pdftext.js) — still a quarter below the host's 1 MiB
  assert.ok(Buffer.byteLength(de) < 1024 * 1024 * 0.75, `the page stays well below the host's 1 MB (${Buffer.byteLength(de)} bytes)`);
});

test('the frame\'s rules: no modals, no storage, no WebAssembly, no innerHTML, no blob: URLs, nothing in the console', () => {
  for (const f of ['portal.js', 'crypto.js', 'logic.js', 'pdftext.js', 'portal.html', 'portal.css']) {
    const src = fs.readFileSync(path.join(UI, f), 'utf8');
    assert.ok(!/\b(alert|confirm|prompt|print)\(/.test(src.replace(/window\.GC\./g, '')), `${f}: sandboxed frames have no modals`);
    assert.ok(!/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment/.test(src), `${f}: text only through textContent / attributes`);
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), `${f}: the frame has no storage (and keys never go there)`);
    assert.ok(!/WebAssembly\.|createObjectURL|\beval\(|new Function/.test(src), `${f}: CSP`);
    assert.ok(!/\bconsole\.\w+\(/.test(src), `${f}: nothing in the console`);
    assert.ok(!/https?:\/\/[\w.-]/.test(src.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), `${f}: no external URL`);
  }
  const noble = fs.readFileSync(path.join(UI, 'vendor', 'noble.js'), 'utf8');
  assert.ok(noble.startsWith('/*! ui/vendor/noble.js'), 'the licence notice first');
  assert.match(noble, /@noble\/hashes 1\.8\.0, @noble\/ciphers 1\.3\.0, @noble\/curves 1\.9\.7/);
  assert.match(noble, /Permission is hereby granted/);
  assert.match(noble, /jsQR 1\.4\.0 - .*Apache License,/, 'jsQR (1.2.0) with its licence');
  assert.match(fs.readFileSync(path.join(UI, 'vendor', 'LICENSE-jsqr.txt'), 'utf8'), /Apache License\s+Version 2\.0/);
  const lock = require('./vendor-build/package-lock.json');
  assert.equal(require('./vendor-build/package.json').dependencies.jsqr, '1.4.0', 'pinned exactly');
  assert.match(lock.packages['node_modules/jsqr'].integrity, /^sha512-/);
  assert.ok(!/WebAssembly|\beval\(|new Function|<\/script|<!--/i.test(noble.slice(noble.indexOf('*/'))), 'pure JS, inlinable');
});

test('texts: every key the portal uses exists in de and en (with .one/.other for counts); same keys in both', () => {
  assert.deepEqual(Object.keys(texts.de).sort(), Object.keys(texts.en).sort());
  for (const l of ['de', 'en']) for (const [k, v] of Object.entries(texts[l])) assert.ok(typeof v === 'string' && v.trim(), `${l}: ${k} empty`);
  const src = fs.readFileSync(path.join(UI, 'portal.js'), 'utf8') + fs.readFileSync(path.join(UI, 'logic.js'), 'utf8') + fs.readFileSync(path.join(UI, 'pdftext.js'), 'utf8');
  const html = fs.readFileSync(path.join(UI, 'portal.html'), 'utf8');
  const plain = new Set();
  const plural = new Set();
  for (const m of src.matchAll(/\bT\('([a-z0-9_.]+)'/gi)) plain.add(m[1]);
  for (const m of src.matchAll(/\bP\('([a-z0-9_.]+)'/gi)) plural.add(m[1]);
  for (const m of html.matchAll(/\{\{t:([a-z0-9_.-]+)\}\}/g)) plain.add(m[1]);
  for (const m of src.matchAll(/return '([a-z_]+\.[a-z_]+)';/g)) plain.add(m[1]); // draftError
  const dyn = [
    ...['login', 'totp', 'note', 'card', 'wifi', 'identity', 'apikey'].flatMap((x) => ['type.' + x, 'new.' + x]),
    ...['username', 'password', 'totp', 'holder', 'number', 'expiry', 'cvc', 'pin', 'ssid', 'security', 'name', 'email', 'phone', 'address', 'birthday'].map((x) => 'field.' + x),
    // 1.6.0: API keys — the detail's rows, environments, templates and their labels, quick choices, recognised formats
    ...['service', 'secret', 'keyId', 'environment', 'scopes', 'envName', 'expires', 'created', 'rotated'].map((x) => 'field.' + x),
    ...['production', 'staging', 'test', 'development'].map((x) => 'env.' + x),
    ...['generic', 'github_token', 'github_actions', 'aws', 'oauth', 'ssh'].flatMap((x) => ['preset.' + x, 'preset_hint.' + x, 'apikey.secret.' + x, 'apikey.keyid.' + x, 'apikey.envname_ph.' + x]),
    ...['30d', '90d', '1y', 'never'].map((x) => 'exp.choice_' + x),
    ...L.KEY_KINDS.map((x) => 'detect.' + x.replace(/-/g, '_')),
    'p.section_expiring',
    // 1.8.0: backup codes — classes of a shape, PDF errors, where codes came from, why a target fits, the filter
    ...['digit', 'hex', 'lower_alnum', 'upper_alnum', 'mixed'].map((x) => 'bk.cls_' + x),
    ...['not_pdf', 'too_large', 'encrypted', 'unreadable', 'no_text'].map((x) => 'bk.pdf_' + x),
    ...L.BACKUP_SOURCES.map((x) => 'bk.source_' + x),
    ...['title', 'url', 'app', 'user'].map((x) => 'bk.why_' + x),
    'p.section_backup_low',
    // 1.7.0: tags — what an import calls its folders
    ...['folders', 'collections', 'groups', 'tags', 'mixed'].map((x) => 'import.take_' + x),
    ...['read', 'write', 'manage'].flatMap((x) => ['role.' + x, 'roleHint.' + x]),
    ...['ready', 'requested', 'granted'].map((x) => 'em.status.' + x),
    ...['weak', 'fair', 'strong', 'very_strong'].map((x) => 'strength.' + x),
    ...['pw_rule', 'pw_mismatch', 'pw_match'].map((x) => 'setup.' + x),
    ...['gone', 'pending', 'unsure', 'done'].map((x) => 'recover.' + x),
    ...['favorites', 'all', 'trash'].map((x) => 'p.section_' + x),
    ...['invalid', 'login_required', 'forbidden', 'no_account', 'not_found', 'exists', 'conflict', 'stale_key', 'rekeying', 'last_manager', 'limit',
      'rate_limited', 'internal', 'network', 'timeout', 'not_running', 'plugin_error', 'invalid_answer', 'too_large', 'read_only', 'locked',
      'wrong_password', 'recovery_key', 'decrypt', 'user_key_damaged', 'recovery_key_damaged', 'access_damaged', 'key_mismatch', 'failed', 'empty', 'kdf_too_large'].map((c) => 'err.' + c),
  ];
  for (const k of [...plain, ...dyn]) {
    if (k.endsWith('.') || k.endsWith('_')) continue;
    for (const l of ['de', 'en']) assert.ok(texts[l][k], `${l}: ${k}`);
  }
  const dynPlural = ['tags.change_in', 'tags.change_n', 'tags.drop_in', 'tags.drop_n', 'tags.renamed', 'tags.removed'];
  for (const k of [...plural, ...dynPlural, 'em.hours', 'em.days']) for (const l of ['de', 'en']) for (const f of ['one', 'other']) assert.ok(texts[l][`${k}.${f}`], `${l}: ${k}.${f}`);
  assert.ok(texts.de['p.session_note'].includes('5 Minuten'));
});

test('plugin.json 1.8.3: the portal tab "Vault"; GateControl 1.197.0 (Start tiles with a QR code); portalVisible hides it on a kiosk device', async () => {
  assert.equal(manifest.version, '1.8.3');
  assert.match(manifest.description.de, /API-Keys/);
  assert.match(manifest.description.en, /API keys/);
  assert.equal(manifest.gatecontrol, '>=1.197.0', 'the Wi-Fi share on the portal start page needs tiles with qr / secret / until (1.197.0); GC.scanQr (1.196.0) is feature-detected');
  assert.deepEqual(manifest.permissions.services, ['gatecontrol-familie:wall_wifi'], 'the wall tablet\'s Wi-Fi through the Familie plugin');
  assert.equal(manifest.ui.camera, undefined, 'no camera: a sandboxed frame (opaque origin) gets none in Chromium');
  assert.equal(manifest.ui.scanQr, true, 'GateControl\'s own camera dialog (GC.scanQr), the frame gets the text only');
  assert.deepEqual(manifest.ui.portal, { label: { de: 'Vault', en: 'Vault' }, icon: manifest.ui.nav.icon });
  assert.equal(manifest.permissions.portal, true);
  assert.deepEqual(manifest.ui.pages.map((p) => p.id), ['overview']);
  const packed = require('../../../tools/stage').stagedFiles(path.join(__dirname, '..'));
  assert.ok(packed.includes('ui/vendor/noble.js'));
  assert.ok(packed.includes('ui/vendor/LICENSE-jsqr.txt'), 'jsQR\'s Apache-2.0 licence goes with the bundle');
  assert.ok(packed.includes('ui/pdftext.js'), '1.8.0: the PDF reader of the backup code import');
  assert.ok(!packed.some((x) => /\.pdf$/.test(x)), 'the test PDFs are not packed');
  assert.deepEqual(packed.filter((x) => /^(test|tools)\/|vendor-build|package(-lock)?\.json$/.test(x)), [], 'the bundle\'s build files are not packed');
  const changelog = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
  assert.match(changelog, /^## 1\.1\.0$/m);
  assert.match(changelog, /^## 1\.2\.0$/m);
  assert.match(changelog, /^## 1\.3\.0$/m);
  assert.match(changelog, /^## 1\.4\.0$/m);
  assert.match(changelog, /^## 1\.4\.1$/m);
  assert.match(changelog, /^## 1\.5\.0$/m);
  assert.match(changelog, /^## 1\.6\.0$/m);
  assert.match(changelog, /^## 1\.7\.0$/m);
  assert.match(changelog, /^## 1\.8\.0$/m);
  await withHost({}, async (host) => {
    assert.equal(await host.portalVisible({ ...ANNA, loggedIn: true }), true);
    assert.equal(await host.portalVisible({ ...WALL, loggedIn: true, kiosk: true }), false);
    const r = await host.render({ view: 'portal', user: { ...ANNA, portal: true, loggedIn: true } });
    assert.ok(r.html.includes('VaultCrypto'));
  });
});

// ── smoke test in a fake DOM ─────────────────────────────────

const tick = () => new Promise((r) => setImmediate(r));
/** Polls fn() until it is truthy (by rounds: the mock host's clock — Date — stands still). */
async function until(what, fn, ms = 30000) {
  for (let i = 0; i * 15 < ms; i++) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('timed out waiting for ' + what);
}

/** A frame with the bridge of plugin-bridge.js in front of the mock host (viewer = a signed-in portal user). */
function frame(host, user, lang = 'de') {
  const calls = [];
  const saved = [];
  const ctl = { holdSync: false, held: [], answer: null }; // answer(method, path, data, body): changes an answer on its way; holdSync: GET sync answers wait until released (ctl.held)
  const gc = {
    call(method, p, body) {
      calls.push({ method, path: p, body });
      const [pathPart, q] = String(p).split('?');
      const query = Object.fromEntries(new URLSearchParams(q || ''));
      const wire = body === undefined || body === null ? null : JSON.parse(JSON.stringify(body));
      const go = () => host.request({ method, path: pathPart, query, body: wire, user: { ...user, portal: true, loggedIn: true }, lang }).then((r) => {
        const data = JSON.parse(JSON.stringify(r.json));
        if (ctl.answer) ctl.answer(method, pathPart, data, body);
        if (r.status >= 200 && r.status < 300) return data;
        throw Object.assign(new Error(data.error || 'HTTP ' + r.status), { status: r.status, data });
      });
      if (ctl.holdSync && pathPart === 'sync') return new Promise((resolve, reject) => ctl.held.push(() => go().then(resolve, reject)));
      return go();
    },
    saveFile(blob, name) { return blob.text().then((text) => { saved.push({ name, type: blob.type, text }); return { ok: true, name }; }); },
  };
  return { gc, calls, saved, ctl };
}

const text = (el) => (el ? el.textContent : '');
const byText = (doc, tag, label) => doc.body.all().find((e) => e.localName === tag && e.textContent.trim() === label && !e.disabled);
function type(el, value) { el.value = value; el.dispatchEvent({ type: 'input' }); }

test('smoke: the real portal.js — set up, add a login, reveal, copy, lock (nothing left), unlock, recover', async () => {
  await withHost({}, async (host, c) => {
    const html = (await host.render({ view: 'portal', lang: 'de', user: { ...ANNA, portal: true, loggedIn: true } })).html;
    const f = frame(host, ANNA);
    const w = createWindow(html, f.gc);
    const doc = w.document;
    try {
      w.run(fastKdf({ started: 0, finished: 0 }));
      // not set up yet → the intro
      const start = await until('intro', () => byText(doc, 'button', 'Vault einrichten'));
      start.click();
      const pws = doc.getElementById('vp-screen').querySelectorAll('input').filter((i) => i.type === 'password');
      assert.equal(pws.length, 2);
      const PW = 'Sonnenblume-Kanu-Turm-47';
      type(pws[0], PW);
      type(pws[1], PW);
      byText(doc, 'button', 'Weiter').click();
      // the recovery key, before anything is sent
      const rk = await until('recovery key', () => doc.querySelector('.vp-rk'));
      const key = rk.childNodes.map((s) => s.textContent).join('-');
      assert.match(key, /^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/);
      assert.ok(!f.calls.some((c) => c.method === 'POST' && c.path === 'account'), 'nothing sent before the key was kept');
      byText(doc, 'button', 'Als Textdatei speichern').click();
      await until('file saved', () => f.saved.length);
      assert.deepEqual([f.saved[0].name, f.saved[0].type], ['Vault-Wiederherstellungsschlüssel.txt', 'text/plain']);
      assert.ok(f.saved[0].text.includes(key));
      byText(doc, 'button', 'Kopieren').click();
      assert.equal(doc.copied.pop(), key);
      const finish = doc.body.all().find((e) => e.localName === 'button' && e.textContent === 'Vault einrichten');
      assert.ok(finish.disabled, 'only after "Ich habe ihn sicher aufbewahrt"');
      const kept = doc.getElementById('vp-screen').querySelectorAll('input').find((i) => i.type === 'checkbox');
      kept.checked = true;
      kept.dispatchEvent({ type: 'change' });
      finish.click();
      // open: the personal vault
      await until('app', () => !doc.getElementById('vp-app').hidden && text(doc.getElementById('vp-nav')).includes('Persönlich'));
      const account = (await host.request({ method: 'GET', path: 'account', user: { ...ANNA, portal: true, loggedIn: true } })).json.account;
      assert.deepEqual([account.kdf.m, account.kdf.t], [65536, 3], 'the apps\' Argon2id parameters');
      // a new login
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Login').click();
      const detail = doc.getElementById('vp-detail');
      const inputs = detail.querySelectorAll('input');
      type(inputs.find((i) => i.type === 'text'), 'Stadtwerke');
      const pwField = inputs.find((i) => i.type === 'password');
      const userField = inputs[inputs.indexOf(pwField) - 1];
      type(userField, 'anna@example.org');
      const SECRET = 'Kw7!pQ2#zL9$mR4x';
      type(pwField, SECRET);
      byText(doc, 'button', 'Speichern').click();
      await until('saved', () => text(doc.getElementById('vp-toast')) === 'Gespeichert.');
      const sync = (await host.request({ method: 'GET', path: 'sync', query: { since: 0 }, user: { ...ANNA, portal: true, loggedIn: true } })).json;
      assert.equal(sync.items.length, 1);
      assert.equal(sync.items[0].rev, 1);
      assert.ok(!JSON.stringify(sync).includes(SECRET) && !JSON.stringify(sync).includes('Stadtwerke'), 'the server stores only ciphertext');
      const post = f.calls.find((c) => c.method === 'POST' && c.path === 'items');
      assert.equal(post.body.device, 'Portal');
      // the detail: masked until revealed; copy
      assert.ok(text(doc.getElementById('vp-rows')).includes('Stadtwerke'));
      assert.ok(text(detail).includes('anna@example.org'));
      assert.ok(!text(detail).includes(SECRET), 'masked');
      detail.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Anzeigen').click();
      assert.ok(text(detail).includes(SECRET), 'revealed');
      byText(doc, 'button', 'Passwort kopieren').click();
      assert.equal(doc.copied.pop(), SECRET);
      assert.equal(text(doc.getElementById('vp-toast')), 'Passwort kopiert');
      // lock: no key, no decrypted value, no DOM showing them
      doc.getElementById('vp-lock-now').click();
      assert.ok(doc.getElementById('vp-app').hidden);
      assert.equal(text(doc.getElementById('vp-toast')), 'Vault gesperrt.', 'no earlier toast (titles, names) stays');
      const all = text(doc.body);
      assert.ok(!all.includes(SECRET) && !all.includes('Stadtwerke') && !all.includes('anna@example.org'), 'nothing decrypted left on the page');
      assert.ok(all.includes('Vault ist gesperrt'));
      // unlock again: everything comes from the server and is decrypted here
      const pw = doc.getElementById('vp-screen').querySelector('input');
      type(pw, 'falsch-falsch-falsch');
      byText(doc, 'button', 'Entsperren').click();
      await until('wrong password', () => text(doc.getElementById('vp-screen')).includes('Falsches Hauptpasswort.'));
      type(pw, PW);
      byText(doc, 'button', 'Entsperren').click();
      await until('unlocked', () => text(doc.getElementById('vp-rows')).includes('Stadtwerke'));
      assert.equal(pw.value, '', 'the typed password does not stay in the field');
      // forgot the password: the recovery key → a new password and a new recovery key
      doc.getElementById('vp-lock-now').click();
      byText(doc, 'button', 'Passwort vergessen?').click();
      const rkIn = doc.getElementById('vp-screen').querySelector('textarea');
      type(rkIn, key.slice(0, 20));
      byText(doc, 'button', 'Weiter').click();
      assert.ok(text(doc.getElementById('vp-screen')).includes('56 Zeichen'), 'an incomplete key is caught before anything');
      type(rkIn, key.toLowerCase().replace(/-/g, ' '));
      byText(doc, 'button', 'Weiter').click();
      const npw = await until('the new password', () => { const x = doc.getElementById('vp-screen').querySelectorAll('input').filter((i) => i.type === 'password'); return x.length === 2 && x; });
      const PW2 = 'Wolke-Fahrrad-Leuchtturm-92';
      type(npw[0], PW2);
      type(npw[1], PW2);
      byText(doc, 'button', 'Speichern').click();
      const rk2 = await until('new recovery key', () => doc.querySelector('.vp-rk'));
      const key2 = rk2.childNodes.map((x) => x.textContent).join('-');
      assert.notEqual(key2, key);
      const asAnna = { ...ANNA, portal: true, loggedIn: true };
      const { VC } = loadUi();
      // nothing changes on the server before the new key was kept: the old key and password still work
      assert.ok(!f.calls.some((x) => x.method === 'PUT' && x.path === 'account'), 'no PUT account before "kept it"');
      assert.equal((await host.request({ method: 'GET', path: 'account', user: asAnna })).json.account.rev % 1024, 1);
      // and the tab does not lock itself while the key is being copied down
      c.clock.add(6 * MIN);
      await new Promise((r) => setTimeout(r, 5600));
      assert.ok(doc.querySelector('.vp-rk'), 'still showing the recovery key after 6 minutes');
      const kept2 = doc.getElementById('vp-screen').querySelectorAll('input').find((i) => i.type === 'checkbox');
      kept2.checked = true;
      kept2.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Fertig').click();
      await until('open after recovery', () => text(doc.getElementById('vp-rows')).includes('Stadtwerke'));
      const acc2 = (await host.request({ method: 'GET', path: 'account', user: asAnna })).json.account;
      assert.equal(acc2.rev % 1024, 2);
      assert.ok((await VC.unlock(acc2, PW2)).userKey.length === 32, 'the new password opens it');
      assert.deepEqual(VC.unlockWithRecovery(acc2, key2).userKey.length, 32, 'the new recovery key opens it');
      assert.throws(() => VC.unlockWithRecovery(acc2, key), (e) => e.code === 'decrypt', 'the old recovery key is spent');
      // lock → unlock → lock → unlock while the first sync still hangs: the second session syncs on its own
      const unlockWith = async (password) => {
        const input = await until('unlock screen', () => doc.getElementById('vp-screen').querySelector('input'));
        type(input, password);
        byText(doc, 'button', 'Entsperren').click();
      };
      f.ctl.holdSync = true;
      doc.getElementById('vp-lock-now').click();
      await unlockWith(PW2);
      await until('first sync waiting', () => f.ctl.held.length === 1);
      doc.getElementById('vp-lock-now').click();
      await unlockWith(PW2);
      await until('second sync started', () => f.ctl.held.length === 2, 15000);
      f.ctl.holdSync = false;
      for (const go of f.ctl.held.splice(0)) go();
      await until('entries after the second unlock', () => text(doc.getElementById('vp-rows')).includes('Stadtwerke'), 5000);
    } finally {
      w.stop();
      await tick();
    }
  });
});

/**
 * kdf.onStart(n) runs as the n-th Argon2id starts (the mock host freezes Date, so noble's time-based yields do not
 * happen here; in a browser the page stays responsive while it runs). Argon2id at 64 MiB runs ~20× slower inside a vm context (global lookups) than in a browser or in Node's own realm:
 * the frame's VaultNoble gets the same library's argon2idAsync from this realm (the vectors check it), counted.
 */
function fastKdf(kdf) {
  const { N } = loadUi();
  return (i, win) => {
    if (i !== 1 || !win.VaultNoble) return;
    const argon2idAsync = (...a) => {
      kdf.started++;
      if (kdf.onStart) kdf.onStart(kdf.started);
      return N.argon2idAsync(...a).finally(() => { kdf.finished++; });
    };
    win.VaultNoble = Object.freeze({ ...win.VaultNoble, argon2idAsync });
  };
}

/** The portal tab of `user`, set up through the page and open → { w, doc, f, PW, kdf } */
async function openPortal(host, user, answer = null) {
  const html = (await host.render({ view: 'portal', lang: 'de', user: { ...user, portal: true, loggedIn: true } })).html;
  const f = frame(host, user);
  f.ctl.answer = answer;
  const w = createWindow(html, f.gc);
  const doc = w.document;
  const kdf = { started: 0, finished: 0 };
  w.run(fastKdf(kdf));
  (await until('intro', () => byText(doc, 'button', 'Vault einrichten'))).click();
  const PW = 'Sonnenblume-Kanu-Turm-47';
  doc.getElementById('vp-screen').querySelectorAll('input').filter((i) => i.type === 'password').forEach((i) => type(i, PW));
  byText(doc, 'button', 'Weiter').click();
  await until('recovery key', () => doc.querySelector('.vp-rk'));
  const kept = doc.getElementById('vp-screen').querySelectorAll('input').find((i) => i.type === 'checkbox');
  kept.checked = true;
  kept.dispatchEvent({ type: 'change' });
  doc.body.all().find((e) => e.localName === 'button' && e.textContent === 'Vault einrichten').click();
  await until('app', () => !doc.getElementById('vp-app').hidden && text(doc.getElementById('vp-nav')).includes('Persönlich'));
  return { w, doc, f, PW, kdf };
}

const navTo = (doc, label) => doc.getElementById('vp-nav').querySelectorAll('button').find((b) => b.textContent.startsWith(label)).click();
const toastIs = (doc, s) => () => text(doc.getElementById('vp-toast')) === s;

/** A new entry through "Neu": fills the form's inputs in order (by label) and saves. */
async function newEntry(doc, kind, values) {
  doc.getElementById('vp-new').click();
  doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === kind).click();
  const detail = doc.getElementById('vp-detail');
  for (const [label, value] of Object.entries(values)) {
    const field = detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === label);
    assert.ok(field, 'field ' + label);
    const input = field.querySelectorAll('input,textarea,select')[0];
    if (input.localName === 'select') { input.value = value; input.dispatchEvent({ type: 'change' }); } else type(input, value);
  }
  byText(doc, 'button', 'Speichern').click();
  await until('saved ' + kind, toastIs(doc, 'Gespeichert.'));
  doc.getElementById('vp-toast').textContent = '';
}

async function annaKeys(host, user, pw) {
  const { VC } = loadUi();
  const k = await VC.unlock((await host.request({ method: 'GET', path: 'account', user })).json.account, pw);
  return [k.publicKey, k.secretKey];
}

/** A new vault key sealed the way the apps do it in a key change (README "Kryptoformat"). */
function sealNext({ VC, N }, next, publicKey, before, vaultId, rev) {
  const pk = Uint8Array.from(Buffer.from(publicKey, 'base64url'));
  const secretKey = N.hmac(N.sha256, before, Buffer.concat([Buffer.from(`gcv1:next:${vaultId}:${rev}:`), pk, next]));
  return VC.b64(VC.seal(next, publicKey, { secretKey, publicKey: N.x25519.getPublicKey(secretKey) }));
}

test('smoke: sharing (safety number first), a save during a key change, a conflict, emergency access, import / export, history, trash, a new master password', async () => {
  await withHost({}, async (host, c) => {
    // Marc has Vault (set up in his app): he can be added and named as a trusted person
    await c.setup({ id: 3, name: 'Marc', role: 'user' });
    const { w, doc, f, PW } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const anna = { ...ANNA, portal: true, loggedIn: true };
    try {
      // a shared vault "Familie" and Marc as a member — only after comparing his safety number
      navTo(doc, 'Tresore & Teilen');
      type(detail.querySelector('input'), 'Familie');
      byText(doc, 'button', 'Anlegen').click();
      await until('vault', () => text(detail).includes('Mitglieder · 1'));
      (await until('people', () => detail.querySelectorAll('.vp-vrow').find((b) => b.textContent.includes('Marc')))).click();
      assert.match(text(detail.querySelector('.vp-safety')), /^(\d{5} ){7}\d{5}$/);
      const add = byText(doc, 'button', 'Hinzufügen') || detail.querySelectorAll('button').find((b) => b.textContent === 'Hinzufügen');
      assert.ok(add.disabled, 'not before the numbers were compared');
      const cmp = detail.querySelectorAll('input').find((i) => i.type === 'checkbox');
      cmp.checked = true;
      cmp.dispatchEvent({ type: 'change' });
      add.click();
      await until('member added', () => text(detail).includes('Mitglieder · 2'));
      const sync0 = (await host.request({ method: 'GET', path: 'sync', query: { since: 0 }, user: anna })).json;
      const fam = sync0.vaults.find((v) => v.kind === 'shared');
      assert.deepEqual(fam.members.map((m) => [m.name, m.role]).sort(), [['Anna', 'manage'], ['Marc', 'write']]);
      // a Wi-Fi entry into "Familie"
      navTo(doc, 'Familie');
      await newEntry(doc, 'WLAN', { Titel: 'WLAN Zuhause', Netzwerk: 'Backes-5G', Passwort: 'Korrekt-Pferd', Sicherheit: 'WPA2' });
      assert.ok(text(doc.getElementById('vp-rows')).includes('WLAN Zuhause'));
      byText(doc, 'button', 'QR-Code zeigen').click();
      assert.ok(detail.querySelector('svg[role]') || detail.querySelectorAll('svg').some((s) => s.getAttribute('role') === 'img'), 'the QR code');
      assert.ok(text(detail).includes('Gäste scannen zum Verbinden'));
      // another app starts a key change of "Familie": the portal still has the old key → stale_key → sync → the new one
      const { VC, N } = loadUi();
      const newKey = VC.newVaultKey();
      const famKey = VC.openSealed(fam.sealedKey, ...await annaKeys(host, anna, PW));
      const annaPk = sync0.account.publicKey;
      const marcPk = (await host.request({ method: 'GET', path: 'people', user: anna })).json.people.find((p) => p.name === 'Marc').publicKey;
      const started = await host.request({ method: 'POST', path: `vaults/${fam.id}/rekey/start`, user: anna, body: { keyRev: 2, keys: [{ userId: 2, sealedKey: sealNext({ VC, N }, newKey, annaPk, famKey, fam.id, 2) }, { userId: 3, sealedKey: VC.sealKey(newKey, marcPk) }] } });
      assert.equal(started.status, 200, JSON.stringify(started.json));
      await newEntry(doc, 'Notiz', { Titel: 'Alarmanlage', Notiz: 'Code 4711' });
      const saves = f.calls.filter((x) => x.method === 'POST' && x.path === 'items').slice(-2);
      assert.deepEqual(saves.map((x) => x.body.items[0].keyRev), [1, 2], 'refused on the old key, sent again with the new one');
      const note = (await host.request({ method: 'GET', path: 'sync', query: { since: 0 }, user: anna })).json.items.find((i) => i.vaultId === fam.id && i.keyRev === 2);
      assert.ok(note, 'stored under the new key generation');
      assert.ok(VC.decryptItem(newKey, note).notes === 'Code 4711', 'readable with the pending key');
      // a conflict: someone else saved the note meanwhile
      const other = VC.encryptItem(newKey, { vaultId: fam.id, itemId: note.id, rev: 2 }, { v: 1, type: 'note', title: 'Alarmanlage', notes: 'Code 0815' });
      const r = await host.request({ method: 'POST', path: 'items', user: anna, body: { items: [{ id: note.id, vaultId: fam.id, blob: other, keyRev: 2, baseRev: 1 }] } });
      assert.equal(r.json.results[0].ok, true);
      byText(doc, 'button', 'Bearbeiten').click();
      const area = detail.querySelectorAll('textarea')[0];
      type(area, 'Code 1234');
      byText(doc, 'button', 'Speichern').click();
      await until('conflict', () => text(detail).includes('inzwischen auf einem anderen Gerät geändert'));
      byText(doc, 'button', 'Als Kopie speichern').click();
      await until('copy saved', toastIs(doc, 'Gespeichert.'));
      assert.ok(text(doc.getElementById('vp-rows')).includes('Alarmanlage (Konflikt)'));
      // history of the note: the earlier version can be restored
      doc.getElementById('vp-rows').querySelectorAll('button').find((b) => b.textContent.includes('Alarmanlage') && !b.textContent.includes('Konflikt')).click();
      await until('detail', () => text(detail).includes('Code 0815'));
      detail.querySelectorAll('button').find((b) => b.textContent === 'Verlauf ansehen').click();
      await until('history', () => text(detail).includes('Fassung 1'));
      detail.querySelectorAll('button').find((b) => b.textContent === 'Diese Fassung wiederherstellen').click();
      await until('restored', toastIs(doc, 'Fassung wiederhergestellt.'));
      assert.ok(text(detail).includes('Code 4711') && !text(detail).includes('Fassung 1'), 'back on the entry, the old text');
      // trash and back
      detail.querySelectorAll('button').find((b) => b.textContent === 'In den Papierkorb').click();
      await until('trashed', () => !text(doc.getElementById('vp-rows')).includes('Alarmanlage\n') && text(doc.getElementById('vp-toast')).includes('Papierkorb'));
      navTo(doc, 'Papierkorb');
      await until('trash list', () => text(doc.getElementById('vp-rows')).includes('Alarmanlage'));
      doc.getElementById('vp-rows').querySelectorAll('button')[0].click();
      byText(doc, 'button', 'Wiederherstellen').click();
      await until('restored from trash', toastIs(doc, 'Wiederhergestellt.'));
      // emergency access: Marc as a trusted person, after the safety number
      navTo(doc, 'Notfallzugriff');
      (await until('people', () => detail.querySelectorAll('.vp-vrow').find((b) => b.textContent.includes('Marc')))).click();
      const cmp2 = detail.querySelectorAll('input').find((i) => i.type === 'checkbox');
      cmp2.checked = true;
      cmp2.dispatchEvent({ type: 'change' });
      detail.querySelectorAll('button').find((b) => b.textContent === 'Hinzufügen').click();
      await until('trusted', () => text(detail).includes('Wartezeit 2 Tage'));
      const em = (await host.request({ method: 'GET', path: 'emergency', user: anna })).json;
      assert.deepEqual([em.granted.length, em.granted[0].grantee.name, em.granted[0].waitHours], [1, 'Marc', 48]);
      // import: a Chrome CSV into "Persönlich", the duplicate skipped
      navTo(doc, 'Importieren / Exportieren');
      const input = doc.getElementById('vp-file');
      byText(doc, 'button', 'Datei wählen').click();
      const csv = 'name,url,username,password,note\nBahn.de,https://bahn.de,marc,pw1,\nBahn.de,https://bahn.de,marc,pw1,\nKita,https://kita.de,anna,Kita-Kennwort-5821,\n';
      input.files = [{ size: csv.length, text: async () => csv }];
      input.onchange();
      await until('preview', () => text(detail).includes('3 Einträge erkannt'));
      assert.ok(text(detail).includes('1 Eintrag gibt es schon'));
      byText(doc, 'button', '2 Einträge importieren').click();
      await until('imported', () => text(doc.getElementById('vp-toast')).startsWith('2 Einträge importiert.'));
      // export: only after the warning, the box and the master password
      byText(doc, 'button', 'Weiter zum Export').click();
      const pwIn = detail.querySelectorAll('input').find((i) => i.type === 'password');
      type(pwIn, PW);
      const ok = detail.querySelectorAll('input').filter((i) => i.type === 'checkbox').pop();
      ok.checked = true;
      ok.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Als CSV exportieren').click();
      await until('exported', () => f.saved.length === 1);
      assert.equal(f.saved[0].type, 'text/csv');
      assert.match(f.saved[0].name, /^Vault-Export \d{4}-\d{2}-\d{2}\.csv$/);
      for (const s of ['Kita', 'Kita-Kennwort-5821', 'Korrekt-Pferd', 'Code 4711', 'Familie', 'Persönlich']) assert.ok(f.saved[0].text.includes(s), s);
      // a new master password: the old one stops working, the content stays
      navTo(doc, 'Hauptpasswort ändern');
      const pws = detail.querySelectorAll('input').filter((i) => i.type === 'password');
      type(pws[0], PW);
      type(pws[1], 'Wolke-Fahrrad-Leuchtturm-92');
      type(pws[2], 'Wolke-Fahrrad-Leuchtturm-92');
      byText(doc, 'button', 'Speichern').click();
      await until('changed', toastIs(doc, 'Hauptpasswort geändert.'));
      const acc = (await host.request({ method: 'GET', path: 'account', user: anna })).json.account;
      assert.equal(acc.rev % 1024, 2);
      await assert.rejects(VC.unlock(acc, PW), (e) => e.code === 'decrypt');
      assert.ok((await VC.unlock(acc, 'Wolke-Fahrrad-Leuchtturm-92')).userKey.length === 32);
      // no request with a secret in the clear ever left the frame
      const wire = JSON.stringify(f.calls);
      for (const s of ['Korrekt-Pferd', 'Code 4711', 'Kita-Kennwort-5821', PW, 'Wolke-Fahrrad-Leuchtturm-92']) assert.ok(!wire.includes(s), 'never sent: ' + s);
    } finally {
      w.stop();
      await tick();
    }
  });
});

test('smoke: emergency access between two portal tabs (request, approve, open read-only); the tab locks itself after 5 minutes', async () => {
  await withHost({}, async (host, c) => {
    const marc = await openPortal(host, MARC);
    const anna = await openPortal(host, ANNA);
    try {
      // Marc: a login, and Anna as a trusted person
      await newEntry(marc.doc, 'Login', { Titel: 'Sparkasse', Benutzername: 'marc.b', Passwort: 'Tresor-Geheim-1', Tags: 'Bank' });
      await newEntry(marc.doc, 'Notiz', { Titel: 'Einkauf', Notiz: 'Milch' });
      navTo(marc.doc, 'Notfallzugriff');
      const md = marc.doc.getElementById('vp-detail');
      (await until('people', () => md.querySelectorAll('.vp-vrow').find((b) => b.textContent.includes('Anna')))).click();
      const box = md.querySelectorAll('input').find((i) => i.type === 'checkbox');
      box.checked = true;
      box.dispatchEvent({ type: 'change' });
      md.querySelectorAll('button').find((b) => b.textContent === 'Hinzufügen').click();
      await until('trusted', () => text(md).includes('Wartezeit 2 Tage'));
      // Anna asks for access; Marc grants it right away
      navTo(anna.doc, 'Notfallzugriff');
      const ad = anna.doc.getElementById('vp-detail');
      (await until('request button', () => ad.querySelectorAll('button').find((b) => b.textContent === 'Anfordern'))).click();
      (await until('dialog', () => anna.doc.getElementById('vp-dialog').querySelectorAll('button').find((b) => b.textContent === 'Anfordern'))).click();
      await until('requested', () => text(anna.doc.getElementById('vp-toast')) === 'Angefordert.');
      navTo(marc.doc, 'Tresore & Teilen');
      navTo(marc.doc, 'Notfallzugriff');
      (await until('approve', () => md.querySelectorAll('button').find((b) => b.textContent === 'Sofort freigeben'))).click();
      marc.doc.getElementById('vp-dialog').querySelectorAll('button').find((b) => b.textContent === 'Sofort freigeben').click();
      await until('approved', () => text(marc.doc.getElementById('vp-toast')) === 'Freigegeben.');
      // Anna opens Marc's vault: read only, decrypted only in her tab
      navTo(anna.doc, 'Tresore & Teilen');
      navTo(anna.doc, 'Notfallzugriff');
      (await until('open', () => ad.querySelectorAll('button').find((b) => b.textContent === 'Öffnen'))).click();
      await until('emergency view', () => text(anna.doc.getElementById('vp-rows')).includes('Sparkasse'));
      assert.ok(text(anna.doc.getElementById('vp-nav')).includes('Vault von Marc'));
      assert.ok(anna.doc.getElementById('vp-new').hidden, 'nothing to add there');
      anna.doc.getElementById('vp-rows').querySelectorAll('.vp-row').find((b) => text(b).includes('Sparkasse')).click();
      assert.ok(text(ad).includes('marc.b') && text(ad).includes('Notfallzugriff · nur lesen'));
      assert.ok(!ad.querySelectorAll('button').some((b) => b.textContent === 'Bearbeiten' || b.textContent === 'In den Papierkorb'), 'read only');
      // 1.7.0: tags read-only, the bar filters the emergency view too (worked out from its own entries)
      const abar = anna.doc.getElementById('vp-tagbar');
      assert.deepEqual(abar.querySelectorAll('.vp-tchip').map((b) => b.textContent), ['Bank 1', 'Ohne Tag 1']);
      assert.ok(!text(abar).includes('Verwalten'), 'nothing to manage there');
      assert.ok(!ad.querySelectorAll('button').some((b) => b.getAttribute('aria-label') === 'Tags bearbeiten'));
      ad.querySelectorAll('.vp-rtag').find((b) => b.textContent === 'Bank').click();
      assert.ok(!text(anna.doc.getElementById('vp-rows')).includes('Einkauf') && text(anna.doc.getElementById('vp-rows')).includes('Sparkasse'));
      assert.equal(text(anna.doc.getElementById('vp-filterline')), 'Alle Tresore · Tag Bank · 1 von 2 EinträgenFilter zurücksetzen');
      byText(anna.doc, 'button', 'Filter zurücksetzen').click();
      assert.ok(anna.doc.getElementById('vp-filterline').hidden);
      byText(anna.doc, 'button', 'Passwort kopieren').click();
      assert.equal(anna.doc.copied.pop(), 'Tresor-Geheim-1');
      navTo(anna.doc, 'Zurück zu meinem Vault');
      assert.ok(!text(anna.doc.getElementById('vp-rows')).includes('Sparkasse'));
      assert.ok(anna.doc.getElementById('vp-tagbar').hidden, 'Anna has no tags: no bar');
      // the other types: a 2FA code (title from the otpauth label, the code counting down), a card (masked number)
      await newEntry(anna.doc, '2FA-Code', { '2FA-Schlüssel (otpauth-Link oder Base32)': 'otpauth://totp/GitHub:anna?secret=JBSWY3DPEHPK3PXP&issuer=GitHub' });
      assert.ok(text(anna.doc.getElementById('vp-rows')).includes('GitHub'));
      assert.match(text(ad.querySelector('.vp-code')), /^\d{3} \d{3}$/);
      assert.match(text(ad), /Noch \d+ s gültig/);
      await newEntry(anna.doc, 'Karte', { Titel: 'Visa', Karteninhaber: 'Anna B', Kartennummer: '4111 1111 1111 1234', Prüfnummer: '123' });
      assert.ok(text(anna.doc.getElementById('vp-rows')).includes('•••• 1234'));
      assert.ok(!text(ad).includes('4111 1111') && text(ad).includes('•••• 1234'), 'the number masked in the detail');
      await newEntry(anna.doc, 'Identität', { Titel: 'Ich', Name: 'Anna B', 'E-Mail': 'anna@example.org', Adresse: 'Weg 1\n12345 Ort' });
      assert.ok(text(ad).includes('Weg 1\n12345 Ort'));
      // rename the personal vault
      navTo(anna.doc, 'Tresore & Teilen');
      ad.querySelectorAll('.vp-vrow')[0].click();
      type(ad.querySelector('input'), 'Meins');
      ad.querySelectorAll('button').find((b) => b.textContent === 'Umbenennen').click();
      await until('renamed', () => text(anna.doc.getElementById('vp-nav')).includes('Meins'));
      // "Jetzt sperren" while Argon2id runs for a new master password (the page stays responsive): nothing is sent —
      // in particular no body wrapping the user key the lock just zeroed
      navTo(anna.doc, 'Hauptpasswort ändern');
      const pws = ad.querySelectorAll('input').filter((i) => i.type === 'password');
      type(pws[0], anna.PW);
      type(pws[1], 'Wolke-Fahrrad-Leuchtturm-92');
      type(pws[2], 'Wolke-Fahrrad-Leuchtturm-92');
      const before = anna.kdf.started;
      // the lock comes while the second Argon2id (the new password's) runs
      anna.kdf.onStart = (n) => { if (n === before + 2) anna.doc.getElementById('vp-lock-now').click(); };
      byText(anna.doc, 'button', 'Speichern').click();
      await until('both Argon2id done', () => anna.kdf.started === before + 2 && anna.kdf.finished === anna.kdf.started);
      anna.kdf.onStart = null;
      for (let i = 0; i < 20; i++) await tick();
      assert.ok(!anna.f.calls.some((x) => x.method === 'PUT' && x.path === 'account'), 'no PUT account after the lock');
      assert.equal((await host.request({ method: 'GET', path: 'account', user: { ...ANNA, portal: true, loggedIn: true } })).json.account.rev % 1024, 1);
      assert.ok(text(anna.doc.getElementById('vp-screen')).includes('Vault ist gesperrt'));
      // 5 minutes without input: Marc's tab locks itself and forgets everything
      c.clock.add(5 * MIN + 1000);
      await until('auto lock', () => marc.doc.getElementById('vp-app').hidden, 12000);
      assert.ok(text(marc.doc.body).includes('Nach 5 Minuten ohne Eingabe gesperrt.'));
      assert.ok(!text(marc.doc.body).includes('Sparkasse') && !text(marc.doc.body).includes('marc.b'));
    } finally {
      marc.w.stop();
      anna.w.stop();
      await tick();
    }
  });
});

// ── 1.2.0: the 2FA key from a QR code ────────────────────────

/**
 * The browser's picture APIs for the fake DOM: window.createImageBitmap(file) hands out file.bitmap (a picture
 * { width, height, data } or a promise of one), a <canvas> draws it and getImageData returns its RGBA pixels. Records
 * what the page did with them: bitmaps closed, pixel arrays handed out (to check they were zeroed), canvases emptied.
 */
function pictureApis(w) {
  const seen = { pixels: [], canvases: [], bitmaps: [] };
  w.window.createImageBitmap = (file) => Promise.resolve(file.bitmap).then((pic) => {
    const bmp = { width: pic.width, height: pic.height, pic, closed: false, close() { this.closed = true; } };
    seen.bitmaps.push(bmp);
    return bmp;
  });
  const doc = w.document;
  const make = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const el = make(tag);
    if (String(tag).toLowerCase() !== 'canvas') return el;
    let drawn = null;
    seen.canvases.push(el);
    el.getContext = () => ({
      drawImage(src, x, y, cw, ch) { drawn = { src, cw, ch }; },
      getImageData(x, y, cw, ch) {
        assert.deepEqual([cw, ch], [drawn.src.width, drawn.src.height], 'small pictures are read at their own size');
        const data = Uint8ClampedArray.from(drawn.src.pic.data);
        seen.pixels.push(data);
        return { width: cw, height: ch, data };
      },
    });
    return el;
  };
  return seen;
}
const picFile = (bitmap, o = {}) => ({ name: 'qr.png', type: 'image/png', size: 2048, bitmap, ...o });

test('smoke (1.2.0): a 2FA key from a QR code — chosen picture, pasted screenshot, HOTP / no code / unreadable, a Google Authenticator export, a lock while reading', async () => {
  await withHost({}, async (host) => {
    const anna = await openPortal(host, ANNA);
    const { doc, w } = anna;
    const { N } = loadUi();
    const seen = pictureApis(w);
    const detail = doc.getElementById('vp-detail');
    const status = () => text(detail.querySelector('.vp-qr-panel') && detail.querySelector('.vp-qr-panel').querySelectorAll('p').find((p) => p.getAttribute('role') === 'status'));
    const totpInput = () => detail.querySelectorAll('input').find((i) => i.getAttribute('aria-label') === '2FA-Schlüssel (otpauth-Link oder Base32)');
    const openPanel = () => {
      byText(doc, 'button', 'QR-Code aus Bild').click();
      const panel = detail.querySelector('.vp-qr-panel');
      assert.ok(panel, 'the panel opens under the field');
      return panel;
    };
    const paste = (file, o = {}) => {
      const ev = { type: 'paste', defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; }, clipboardData: { items: file ? [{ kind: 'file', type: file.type, getAsFile: () => file }] : [{ kind: 'string', type: 'text/plain' }], files: [] }, ...o };
      doc.dispatchEvent(ev);
      return ev;
    };
    try {
      // a new login: "QR-Code aus Bild" › "Bild wählen…"
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Login').click();
      const panel = openPanel();
      assert.ok(text(panel).includes('Bild wählen…'));
      assert.ok(text(panel).includes('oder Screenshot hier einfügen (Strg+V) / hineinziehen'));
      assert.ok(!text(panel).includes('Kamera'), 'no camera');
      const file = panel.querySelectorAll('input').find((i) => i.type === 'file');
      assert.equal(file.getAttribute('accept'), 'image/*');
      const URI = 'otpauth://totp/ACME%20Corp:anna%40example.org?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Corp';
      file.files = [picFile(qrPicture(N, URI))];
      file.value = 'C:\\fakepath\\qr.png';
      file.dispatchEvent({ type: 'change' });
      await until('applied', toastIs(doc, '2FA-Schlüssel aus dem QR-Code übernommen.'));
      assert.equal(totpInput().value, URI, 'the whole otpauth link goes into the field');
      const inputs = detail.querySelectorAll('input');
      const title = inputs.find((i) => i.type === 'text');
      const pwField = inputs.find((i) => i.type === 'password');
      const userField = inputs[inputs.indexOf(pwField) - 1];
      assert.equal(title.value, 'ACME Corp', 'the title from the issuer');
      assert.equal(userField.value, 'anna@example.org', 'the user name from the account');
      assert.equal(detail.querySelector('.vp-qr-panel'), null, 'the panel closes');
      // nothing of the picture is kept
      assert.equal(seen.bitmaps.length, 1);
      assert.ok(seen.bitmaps[0].closed, 'bitmap closed');
      assert.ok(seen.pixels[0].every((x) => x === 0), 'pixels zeroed');
      assert.ok(seen.canvases.every((c) => c.width === 0 && c.height === 0), 'canvas emptied');
      assert.equal(file.value, '', 'file input reset');
      assert.equal(doc.docListeners.paste.length, 0, 'no paste listener left');
      // saved like a typed key: the code shows up in the detail
      byText(doc, 'button', 'Speichern').click();
      await until('saved', toastIs(doc, 'Gespeichert.'));
      assert.ok(text(doc.getElementById('vp-rows')).includes('ACME Corp'));

      // a "2FA-Code" entry: a filled title and user name stay; a pasted screenshot
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === '2FA-Code').click();
      type(detail.querySelectorAll('input').find((i) => i.type === 'text'), 'Mein Titel');
      openPanel();
      const textPaste = paste(null);
      assert.equal(textPaste.defaultPrevented, false, 'pasted text goes where it was pasted');
      // HOTP, a picture without a code, another kind of code, a picture the browser cannot read
      assert.ok(paste(picFile(qrPicture(N, 'otpauth://hotp/ACME:anna?secret=JBSWY3DPEHPK3PXP&counter=1'))).defaultPrevented);
      await until('hotp', () => status() === 'HOTP wird nicht unterstützt – nur zeitbasierte 2FA-Codes (TOTP).');
      paste(picFile(blankPicture()));
      await until('no code', () => status() === 'Kein 2FA-QR-Code im Bild gefunden.');
      paste(picFile(qrPicture(N, 'https://example.org/login')));
      await until('not 2fa', () => status() === 'Kein 2FA-QR-Code im Bild gefunden.' && seen.bitmaps.length === 4);
      paste(picFile(Promise.reject(new Error('decode'))));
      await until('unreadable', () => status() === 'Bild konnte nicht gelesen werden.');
      paste(picFile(null, { type: 'image/png', size: 30 * 1024 * 1024 }));
      await until('too large', () => status() === 'Das Bild ist zu groß (höchstens 25 MB).');
      assert.equal(totpInput().value, '', 'nothing taken so far');
      // dropped: a Google Authenticator export with two accounts (one HOTP) → pick one
      const mig = migrationUri([
        { secret: Buffer.from('12345678901234567890'), name: 'lena@example.org', issuer: 'Schule' },
        { secret: Buffer.from('abcdefghij'), name: 'Bank:lena', type: 1 },
      ], { batchSize: 2, batchIndex: 0 });
      const drop = { type: 'drop', defaultPrevented: false, preventDefault() { drop.defaultPrevented = true; }, dataTransfer: { types: ['Files'], files: [picFile(qrPicture(N, mig))], items: [] } };
      doc.dispatchEvent(drop);
      assert.ok(drop.defaultPrevented, 'the browser does not open the dropped file');
      await until('choices', () => detail.querySelectorAll('.vp-qr-choice').length === 2);
      const choices = detail.querySelectorAll('.vp-qr-choice');
      assert.ok(text(detail).includes('Wähle eines:'));
      assert.ok(text(detail).includes('QR-Code 1 von 2 des Exports'));
      assert.equal(text(choices[0]), 'Schule · lena@example.org');
      assert.ok(choices[1].disabled && text(choices[1]).includes('HOTP – nicht unterstützt'));
      choices[0].click();
      await until('applied from the export', toastIs(doc, '2FA-Schlüssel aus dem QR-Code übernommen.'));
      assert.match(totpInput().value, /^otpauth:\/\/totp\/Schule:lena%40example\.org\?secret=[A-Z2-7]+&issuer=Schule$/);
      assert.equal(detail.querySelectorAll('input').find((i) => i.type === 'text').value, 'Mein Titel', 'a title typed before stays');

      // a lock while a picture is read: the late result is dropped, nothing is filled in, the bitmap still closed
      openPanel();
      let release;
      const late = new Promise((r) => { release = r; });
      const before = seen.pixels.length;
      paste(picFile(late));
      await until('reading', () => status() === 'Bild wird gelesen …');
      doc.getElementById('vp-lock-now').click();
      assert.equal(doc.docListeners.paste.length, 0, 'the lock removes the paste listener');
      release(qrPicture(N, URI));
      for (let i = 0; i < 20; i++) await tick();
      assert.equal(seen.pixels.length, before, 'not even decoded after the lock');
      assert.ok(seen.bitmaps[seen.bitmaps.length - 1].closed);
      assert.ok(!text(doc.body).includes('JBSWY3DPEHPK3PXP') && !text(doc.body).includes('übernommen'));
      assert.ok(text(doc.getElementById('vp-screen')).includes('Vault ist gesperrt'));
    } finally {
      w.stop();
      await tick();
    }
  });
});

// ── 1.3.0: „Mit Kamera scannen“ through GateControl's dialog (GC.scanQr) ──

test('smoke (1.3.0): „Mit Kamera scannen“ — only with GC.scanQr; the text goes the way of a picture; errors, cancel, a lock while scanning', async () => {
  await withHost({}, async (host) => {
    const { doc, w } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const status = () => text(detail.querySelector('.vp-qr-panel') && detail.querySelector('.vp-qr-panel').querySelectorAll('p').find((p) => p.getAttribute('role') === 'status'));
    const totpInput = () => detail.querySelectorAll('input').find((i) => i.getAttribute('aria-label') === '2FA-Schlüssel (otpauth-Link oder Base32)');
    const camBtn = () => detail.querySelectorAll('button').find((b) => b.textContent === 'Mit Kamera scannen');
    const newItem = (kind) => {
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === kind).click();
    };
    try {
      // an older GateControl (no GC.scanQr): no camera button, the picture stays
      newItem('Login');
      assert.equal(camBtn(), undefined, 'no button without GC.scanQr');
      assert.ok(byText(doc, 'button', 'QR-Code aus Bild'));

      // GateControl ≥ 1.196.0: the button next to "QR-Code aus Bild"
      const calls = [];
      let answer = null;
      w.window.GC.scanQr = (o) => { calls.push(JSON.parse(JSON.stringify(o))); return new Promise((r) => { answer = r; }); };
      newItem('Login');
      const row = totpInput().parentNode;
      assert.deepEqual(row.querySelectorAll('button').map((b) => b.textContent), ['QR-Code aus Bild', 'Mit Kamera scannen'], 'next to "QR-Code aus Bild"');
      camBtn().click();
      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0].accept, ['otpauth://', 'otpauth-migration://']);
      assert.match(calls[0].hint, /2FA-QR-Code/);
      assert.ok(detail.querySelector('.vp-qr-panel'), 'the panel shows the outcome');
      assert.equal(status(), 'Die Kamera öffnet sich in GateControl …');
      camBtn().click();
      assert.equal(calls.length, 1, 'one scan at a time');
      const URI = 'otpauth://totp/ACME%20Corp:anna%40example.org?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Corp';
      answer({ text: URI, code: null });
      await until('applied', toastIs(doc, '2FA-Schlüssel aus dem QR-Code übernommen.'));
      assert.equal(totpInput().value, URI);
      assert.equal(detail.querySelectorAll('input').find((i) => i.type === 'text').value, 'ACME Corp', 'the title from the issuer');
      assert.equal(detail.querySelector('.vp-qr-panel'), null, 'the panel closes');

      // a Google Authenticator export → the same choice as from a picture
      newItem('2FA-Code');
      camBtn().click();
      answer({
        text: migrationUri([
          { secret: Buffer.from('12345678901234567890'), name: 'lena@example.org', issuer: 'Schule' },
          { secret: Buffer.from('abcdefghij'), name: 'Bank:lena', type: 1 },
        ]),
        code: null,
      });
      await until('choices', () => detail.querySelectorAll('.vp-qr-choice').length === 2);
      detail.querySelectorAll('.vp-qr-choice')[0].click();
      await until('applied from the export', () => /^otpauth:\/\/totp\/Schule:lena%40example\.org\?secret=/.test(totpInput().value));

      // HOTP, a refusal of the camera, a cancel
      camBtn().click();
      answer({ text: 'otpauth://hotp/ACME:anna?secret=JBSWY3DPEHPK3PXP&counter=1', code: null });
      await until('hotp', () => status() === 'HOTP wird nicht unterstützt – nur zeitbasierte 2FA-Codes (TOTP).');
      camBtn().click();
      answer({ text: null, code: 'denied' });
      await until('denied', () => status() === 'Kein Zugriff auf die Kamera. Erlaube ihn im Browser – oder lies ein Bild des QR-Codes ein.');
      camBtn().click();
      answer({ text: null, code: 'insecure' });
      await until('insecure', () => /nur, wenn GateControl über HTTPS/.test(status()));
      camBtn().click();
      answer({ text: null, code: 'cancelled' });
      await until('cancelled', () => status() === '');
      assert.match(totpInput().value, /^otpauth:\/\/totp\/Schule:lena/, 'nothing changed by a failed scan');

      // a lock while GateControl's dialog is open: the late text is dropped unread
      camBtn().click();
      doc.getElementById('vp-lock-now').click();
      answer({ text: 'otpauth://totp/Late:x?secret=KRSXG5CTMVRXEZLU', code: null });
      for (let i = 0; i < 20; i++) await tick();
      assert.ok(!text(doc.body).includes('KRSXG5CTMVRXEZLU') && !text(doc.body).includes('übernommen'));
      assert.ok(text(doc.getElementById('vp-screen')).includes('Vault ist gesperrt'));
    } finally {
      w.stop();
      await tick();
    }
  });
});

test('smoke (1.4.0): a Wi-Fi entry — „Freigabe auf Portalseite“ with a duration and the warning, the running share, „Aktualisieren“ after a change, „Beenden“', async () => {
  await withHost({}, async (host) => {
    const { doc, f } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    try {
      await newEntry(doc, 'WLAN', { Titel: 'Gäste', Netzwerk: 'Gäste;WLAN', Passwort: 'Korrekt:Pferd', Sicherheit: 'WPA2' });
      doc.getElementById('vp-rows').querySelectorAll('button').find((b) => text(b).includes('Gäste')).click();
      await until('shares loaded', () => text(detail).includes('Dieses WLAN wird gerade nirgends gezeigt.'));
      assert.equal(byText(doc, 'button', 'Freigabe auf Wandtablet'), undefined, 'no Familie plugin: no wall button');
      assert.ok(text(detail).includes('sobald das Familie-Plugin'), 'and why');
      byText(doc, 'button', 'Freigabe auf Portalseite').click();
      const dlg = doc.getElementById('vp-dialog');
      assert.ok(!dlg.hidden);
      assert.ok(text(dlg).includes('alle angemeldeten Portal-Nutzer'), 'the warning');
      assert.ok(text(dlg).includes('Kopie'), 'that it is a copy');
      const radios = dlg.querySelectorAll('input').filter((i) => i.type === 'radio');
      assert.deepEqual(radios.map((r) => r.value), ['5m', '1h', '24h', 'forever']);
      assert.equal(radios.find((r) => r.checked).value, '1h', 'an hour by default');
      radios[0].checked = true;
      radios[0].dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Freigeben').click();
      await until('shared', toastIs(doc, 'Wird jetzt auf der Portal-Startseite gezeigt.'));
      const post = f.calls.find((c) => c.method === 'POST' && c.path === 'wifi-shares');
      assert.deepEqual({ ...post.body, itemId: undefined }, { itemId: undefined, target: 'portal', duration: '5m', ssid: 'Gäste;WLAN', security: 'WPA', password: 'Korrekt:Pferd', hidden: false });
      const tiles = await host.portalTiles({ ...MARC, loggedIn: true });
      assert.equal(tiles[0].qr, 'WIFI:T:WPA;S:Gäste\\;WLAN;P:Korrekt\\:Pferd;;');
      await until('running share', () => text(detail).includes('Auf der Portal-Startseite') && /noch \d:\d\d/.test(text(detail)));
      assert.equal(byText(doc, 'button', 'Freigabe auf Portalseite'), undefined, 'one per target');
      // the entry changes: the share is an older copy → „Aktualisieren“
      byText(doc, 'button', 'Bearbeiten').click();
      const pwIn = detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === 'Passwort').querySelectorAll('input')[0];
      type(pwIn, 'Neues:Passwort');
      byText(doc, 'button', 'Speichern').click();
      await until('saved', toastIs(doc, 'Gespeichert.'));
      await until('stale', () => text(detail).includes('Zeigt einen älteren Stand'));
      byText(doc, 'button', 'Aktualisieren').click();
      await until('updated', toastIs(doc, 'Freigabe aktualisiert.'));
      assert.equal((await host.portalTiles({ ...MARC, loggedIn: true }))[0].secret.value, 'Neues:Passwort');
      assert.equal(f.calls.filter((c) => c.path === 'wifi-shares' && c.method === 'POST').pop().body.duration, 'keep');
      await until('fresh', () => !text(detail).includes('Zeigt einen älteren Stand'));
      byText(doc, 'button', 'Beenden').click();
      await until('ended', toastIs(doc, 'Freigabe beendet.'));
      assert.deepEqual(await host.portalTiles({ ...MARC, loggedIn: true }), []);
      // a lock forgets the shares with everything else
      doc.getElementById('vp-lock-now').click();
      assert.ok(!text(doc.body).includes('Gäste'));
    } finally {
      doc.getElementById('vp-lock-now') && doc.getElementById('vp-lock-now').click();
    }
  });
});

test('smoke (1.4.1): „Verstecktes Netz“ in the Wi-Fi editor → fields.hidden, the QR code and the share get H:true', async () => {
  await withHost({}, async (host) => {
    const { doc, f } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    try {
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'WLAN').click();
      const field = (label) => detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === label).querySelectorAll('input')[0];
      type(field('Titel'), 'Keller');
      type(field('Netzwerk'), 'Keller-AP');
      type(field('Passwort'), 'geheim');
      const box = detail.querySelectorAll('input').find((i) => i.type === 'checkbox' && i.getAttribute('data-field') === 'hidden');
      assert.ok(box, 'the checkbox is there');
      assert.equal(box.checked, false);
      box.checked = true;
      box.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Speichern').click();
      await until('saved', toastIs(doc, 'Gespeichert.'));
      assert.ok(text(detail).includes('Verstecktes Netz'), 'the detail says so');
      byText(doc, 'button', 'Freigabe auf Portalseite').click();
      byText(doc, 'button', 'Freigeben').click();
      await until('shared', toastIs(doc, 'Wird jetzt auf der Portal-Startseite gezeigt.'));
      const post = f.calls.find((c) => c.method === 'POST' && c.path === 'wifi-shares');
      assert.equal(post.body.hidden, true);
      assert.equal((await host.portalTiles({ ...MARC, loggedIn: true }))[0].qr, 'WIFI:T:WPA;S:Keller-AP;P:geheim;H:true;;');
      // off again: the field goes
      byText(doc, 'button', 'Bearbeiten').click();
      const again = detail.querySelectorAll('input').find((i) => i.type === 'checkbox' && i.getAttribute('data-field') === 'hidden');
      assert.equal(again.checked, true);
      again.checked = false;
      again.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Speichern').click();
      await until('saved again', toastIs(doc, 'Gespeichert.'));
      assert.ok(!text(detail).includes('Verstecktes Netz'));
      await until('stale (the share is the older state now)', () => text(detail).includes('Zeigt einen älteren Stand'));
    } finally {
      doc.getElementById('vp-lock-now') && doc.getElementById('vp-lock-now').click();
    }
  });
});

test('smoke (1.5.0): „Passt zu“ under the web addresses — „Nur genau dieser Adresse“ saved, shown, back to „Ganzer Domain“', async () => {
  await withHost({}, async (host) => {
    const { doc } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const field = (label) => detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === label);
    try {
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Login').click();
      const fields = detail.querySelectorAll('.vp-field').map((x) => x.firstChild && x.firstChild.textContent);
      assert.equal(fields.indexOf('Passt zu'), fields.indexOf('Websites') + 1, 'right under the web addresses');
      const sel = field('Passt zu').querySelectorAll('select')[0];
      assert.equal(sel.getAttribute('data-field'), 'match');
      assert.ok(sel.className.includes('vp-input'), 'the form\'s own select');
      assert.deepEqual(sel.querySelectorAll('option').map((o) => [o.value, o.textContent]), [['domain', 'Ganzer Domain (Standard)'], ['exact', 'Nur genau dieser Adresse']]);
      assert.equal(sel.value, 'domain', 'the default');
      assert.ok(text(field('Passt zu')).includes('Wenn unter derselben Domain mehrere Dienste laufen, schlägt der Vault diesen Eintrag nur auf genau dieser Adresse vor.'));
      type(field('Titel').querySelectorAll('input')[0], 'NAS');
      type(field('Websites').querySelectorAll('input')[0], 'https://nas.example.test:5001');
      sel.value = 'exact';
      sel.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Speichern').click();
      await until('saved', toastIs(doc, 'Gespeichert.'));
      assert.ok(text(detail).includes('Passt zu') && text(detail).includes('Nur genau dieser Adresse'), 'the detail says so');
      // edit: still exact; back to the whole domain → gone from the detail
      byText(doc, 'button', 'Bearbeiten').click();
      const again = field('Passt zu').querySelectorAll('select')[0];
      assert.equal(again.value, 'exact');
      again.value = 'domain';
      again.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Speichern').click();
      await until('saved again', () => !text(detail).includes('Passt zu') && text(detail).includes('nas.example.test'));
      assert.ok(!text(detail).includes('Nur genau dieser Adresse'));
    } finally {
      doc.getElementById('vp-lock-now') && doc.getElementById('vp-lock-now').click();
    }
  });
});

// ── 1.6.0: API keys / secrets ────────────────────────────
// No real key anywhere: key-shaped values are built at run time from random characters.

const keyRnd = (n, set = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') => Array.from({ length: n }, () => set[require('node:crypto').randomInt(set.length)]).join('');
const fakeGh = () => ['gh', 'p_', keyRnd(36)].join('');

/** Anna's entries as an app of hers stores them: decrypted with her keys (tests only). */
async function storedEntries(host, PW) {
  const { VC } = loadUi();
  const anna = { ...ANNA, portal: true, loggedIn: true };
  const sync = (await host.request({ method: 'GET', path: 'sync', query: { since: 0 }, user: anna })).json;
  const keys = await VC.unlock(sync.account, PW);
  const byVault = new Map(sync.vaults.map((v) => [v.id, VC.openSealed(v.sealedKey, keys.publicKey, keys.secretKey)]));
  return { sync, keys, byVault, entries: sync.items.filter((i) => i.state !== 'purged').map((i) => ({ id: i.id, rev: i.rev, data: VC.decryptItem(byVault.get(i.vaultId), i) })) };
}

test('smoke (1.6.0): API key — template, recognised token, detail and copies, expiry reminder, rotate, a note turned into keys, a later version\'s entry read-only', async () => {
  await withHost({}, async (host) => {
    const { doc, f, PW } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const rows = doc.getElementById('vp-rows');
    const dialog = doc.getElementById('vp-dialog');
    const field = (label) => detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === label);
    const today = L.localDay(Date.now());
    try {
      // "Neu" → the seventh tile → "Welche Art von Schlüssel?"
      doc.getElementById('vp-new').click();
      const tiles = doc.querySelectorAll('.vp-type').map((b) => b.lastChild.textContent);
      assert.deepEqual(tiles, ['Login', '2FA-Code', 'Notiz', 'Karte', 'WLAN', 'Identität', 'API-Key / Secret']);
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'API-Key / Secret').click();
      assert.ok(text(dialog).includes('Welche Art von Schlüssel?'));
      assert.deepEqual(dialog.querySelectorAll('.vp-vrow').map((b) => b.querySelector('b').textContent), ['Allgemein', 'GitHub-Token', 'GitHub-Actions-Secret', 'AWS-Zugangsschlüssel', 'OAuth-Client', 'SSH-Schlüssel']);
      assert.ok(text(dialog).includes('bekannte Präfixe'));
      dialog.querySelectorAll('.vp-vrow').find((b) => b.getAttribute('data-preset') === 'github-token').click();
      assert.ok(dialog.hidden);
      assert.ok(text(detail).includes('Neuer API-Key'));
      const seg = field('Vorlage').querySelectorAll('button');
      assert.deepEqual(seg.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent), ['GitHub-Token']);
      assert.equal(field('Erstellt am').querySelectorAll('input')[0].value, today, '„Erstellt am“ = today');
      type(field('Titel').querySelectorAll('input')[0], 'GitHub Token Build');
      // pasting a token: recognised in the tab, "Dienst" suggested
      const TOKEN = fakeGh();
      const tokenIn = field('Token').querySelectorAll('input')[0];
      assert.equal(tokenIn.type, 'password', 'masked while typing');
      type(tokenIn, TOKEN);
      assert.equal(text(field('Token').querySelector('.vp-hint')), 'Sieht aus wie ein GitHub Personal Access Token (classic) – „Dienst“ vorgeschlagen. Geprüft nur in diesem Tab.');
      assert.equal(field('Dienst / Anbieter').querySelectorAll('input')[0].value, 'GitHub');
      const env = field('Umgebung').querySelectorAll('select')[0];
      assert.deepEqual(env.querySelectorAll('option').map((o) => o.textContent), ['—', 'Produktion', 'Staging', 'Test', 'Entwicklung']);
      env.value = 'production';
      env.dispatchEvent({ type: 'change' });
      type(field('Berechtigungen / Scopes').querySelectorAll('input')[0], 'repo, workflow');
      field('Läuft ab am').querySelectorAll('button').find((b) => b.textContent === '90 Tage').click();
      assert.equal(field('Läuft ab am').querySelectorAll('input')[0].value, L.addDays(today, 90));
      assert.ok(text(field('Läuft ab am')).includes('Der Server kennt das Datum nicht.'));
      type(field('Variablenname').querySelectorAll('input')[0], 'GH_TOKEN');
      assert.ok(text(field('Websites')).includes('beim automatischen Ausfüllen nicht vorgeschlagen'));
      byText(doc, 'button', 'Speichern').click();
      await until('saved', toastIs(doc, 'Gespeichert.'));
      // the detail: rows, masked token, three copies, the honest clipboard notice
      for (const s of ['API-Key / Secret · Persönlich', 'Dienst', 'GitHub', 'Umgebung', 'Produktion', 'Berechtigungen', 'repo', 'workflow', 'Variablenname', 'GH_TOKEN', 'Läuft ab', 'in 90 Tagen', 'Erstellt']) assert.ok(text(detail).includes(s), s);
      assert.ok(!text(detail).includes(TOKEN), 'masked');
      byText(doc, 'button', 'Token kopieren').click();
      assert.equal(doc.copied.pop(), TOKEN);
      byText(doc, 'button', 'Als Umgebungsvariablen kopieren').click();
      assert.equal(doc.copied.pop(), `GH_TOKEN=${TOKEN}`);
      assert.ok(text(detail).includes('kann die Zwischenablage nicht zuverlässig leeren'));
      assert.ok(text(rows).includes('GitHub · Produktion'), 'the list row: service · environment');
      assert.ok(rows.querySelector('.vp-av').querySelector('svg'), 'a key instead of a letter');
      assert.ok(!JSON.stringify(f.calls).includes(TOKEN), 'the server never sees the token');
      let stored = await storedEntries(host, PW);
      const gh = stored.entries.find((e) => e.data.title === 'GitHub Token Build');
      assert.deepEqual(gh.data, {
        v: 1, type: 'apikey', title: 'GitHub Token Build', urls: [], apps: [], custom: [],
        fields: { created: today, environment: 'production', envName: 'GH_TOKEN', expires: L.addDays(today, 90), preset: 'github-token', scopes: 'repo, workflow', secret: TOKEN, service: 'GitHub' },
      }, 'the same entry JSON as client-core / Android');

      // the expiry draws near: the notice above the list, the mark, "Läuft bald ab", the notice in the detail
      byText(doc, 'button', 'Bearbeiten').click();
      type(field('Läuft ab am').querySelectorAll('input')[0], L.addDays(today, 3));
      byText(doc, 'button', 'Speichern').click();
      await until('saved soon', () => text(doc.getElementById('vp-list-banner')).includes('1 API-Key läuft bald ab.'));
      assert.ok(text(rows).includes('läuft in 3 Tagen ab'));
      assert.ok(text(detail).includes('Läuft in 3 Tagen ab ('));
      navTo(doc, 'Läuft bald ab');
      assert.ok(text(rows).includes('Läuft bald ab · nach Datum') && text(rows).includes('in 3 Tagen'));
      rows.querySelectorAll('button')[0].click();
      // "Als rotiert markieren …": a new value and expiry; the old one stays in the history
      byText(doc, 'button', 'Als rotiert markieren …').click();
      assert.ok(text(dialog).includes('Schlüssel erneuert?'));
      const NEW = fakeGh();
      const newIn = dialog.querySelectorAll('input')[0];
      type(newIn, TOKEN);
      assert.equal(text(dialog.querySelector('.vp-hint')), 'Gleicher Wert wie bisher');
      type(newIn, NEW);
      assert.ok(text(dialog).includes('Anderer Wert als bisher'));
      dialog.querySelectorAll('button').find((b) => b.textContent === '1 Jahr').click();
      dialog.querySelectorAll('button').find((b) => b.textContent === 'Speichern').click();
      await until('rotated', toastIs(doc, 'Neuer Wert gespeichert.'));
      assert.ok(text(detail).includes('Zuletzt rotiert') && !text(detail).includes('Läuft in 3 Tagen'));
      assert.ok(!text(doc.getElementById('vp-list-banner')).includes('API-Key'), 'nothing due any more');
      stored = await storedEntries(host, PW);
      const rot = stored.entries.find((e) => e.data.title === 'GitHub Token Build');
      assert.deepEqual([rot.data.fields.secret, rot.data.fields.rotated, rot.data.fields.expires], [NEW, today, L.expiryChoice('1y', today)]);

      // a note with keys in it → two new API keys, the lines leave the note
      navTo(doc, 'Alle');
      const WX = `wx_${keyRnd(28)}1a`;
      const GT = fakeGh();
      await newEntry(doc, 'Notiz', { Titel: 'Server-Notizen', Notiz: `Build-Rechner\nGITHUB_TOKEN=${GT}\nWetter-API Key: ${WX}\nläuft ab 31.03.2027\nTelefon Support: +49 151 00000000` });
      assert.ok(text(doc.getElementById('vp-list-banner')).includes('1 Notiz sieht aus, als enthielte sie API-Keys.'));
      assert.ok(text(detail).includes('Diese Notiz enthält 2 Werte, die wie API-Keys aussehen.'));
      assert.ok(!text(detail).includes(GT) && !text(detail).includes(WX) && text(detail).includes('Telefon Support'), 'the found values masked in the note');
      byText(doc, 'button', 'In API-Key umwandeln …').click();
      assert.ok(text(dialog).includes('Notiz in API-Key umwandeln'));
      assert.ok(text(dialog).includes('GitHub (am Präfix erkannt)') && text(dialog).includes(`ghp_${'•'.repeat(12)}${GT.slice(-4)}`));
      assert.ok(!text(dialog).includes(GT), 'only masked in the preview');
      const svc = dialog.querySelectorAll('input').find((i) => i.type === 'text');
      type(svc, 'Wetterdienst');
      dialog.querySelectorAll('button').find((b) => b.textContent === '2 API-Keys anlegen').click();
      await until('converted', toastIs(doc, '2 API-Keys angelegt.'));
      stored = await storedEntries(host, PW);
      const byTitle = (t) => stored.entries.find((e) => e.data.title === t).data;
      assert.deepEqual(byTitle('GITHUB_TOKEN').fields, { created: today, envName: 'GITHUB_TOKEN', preset: 'github-token', secret: GT, service: 'GitHub' });
      assert.deepEqual(byTitle('Wetter-API Key').fields, { created: today, expires: '2027-03-31', preset: 'generic', secret: WX, service: 'Wetterdienst' });
      assert.equal(byTitle('Server-Notizen').notes, 'Build-Rechner\nTelefon Support: +49 151 00000000');

      // the generator's random bytes for a secret of one's own
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'API-Key / Secret').click();
      dialog.querySelectorAll('.vp-vrow')[0].click();
      field('Secret').querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Secret erzeugen').click();
      const gen = detail.querySelector('.vp-gen');
      assert.equal(gen.querySelectorAll('select')[0].value, 'hex');
      const out = gen.querySelectorAll('input')[0].value;
      assert.match(out, /^[0-9a-f]{64}$/);
      assert.ok(text(gen).includes('Sehr stark · 256 Bit · 64 Zeichen') && text(gen).includes('Länge: 32 Bytes'));
      byText(doc, 'button', 'Übernehmen').click();
      assert.equal(field('Secret').querySelectorAll('input')[0].value, out);
      byText(doc, 'button', 'Abbrechen').click();
      (await until('discard?', () => dialog.querySelectorAll('button').find((b) => b.textContent === 'Verwerfen'))).click();

      // an entry of a later version (another app wrote it): listed read-only, every field masked, never saved over
      const { VC } = loadUi();
      const pv = stored.sync.vaults.find((v) => v.kind === 'personal');
      const fid = VC.newId();
      const blob = VC.encryptItemBytes(stored.byVault.get(pv.id), { vaultId: pv.id, itemId: fid, rev: 1 }, VC.utf8(JSON.stringify({ v: 1, type: 'spaceship', title: 'Zukunft', fields: { warp: 'neun-komma-neun' }, notes: 'sichtbar' })));
      const put = await host.request({ method: 'POST', path: 'items', user: { ...ANNA, portal: true, loggedIn: true }, body: { items: [{ id: fid, vaultId: pv.id, blob, keyRev: pv.keyRev, baseRev: 0 }] } });
      assert.equal(put.json.results[0].ok, true);
      doc.dispatchEvent({ type: 'visibilitychange' });
      await until('later entry listed', () => text(rows).includes('Zukunft'));
      assert.ok(text(rows).includes('Unbekannte Art – nur lesen') && text(rows).includes('App aktualisieren'));
      assert.ok(!text(doc.getElementById('vp-list-banner')).includes('ließ sich nicht öffnen'), 'not "unreadable" any more');
      rows.querySelectorAll('button').find((b) => b.textContent.includes('Zukunft')).click();
      assert.ok(text(detail).includes('Diese Art von Eintrag kennt diese Version noch nicht.'));
      assert.ok(text(detail).includes('Unbekannte Art „spaceship“') && text(detail).includes('Nur lesen') && text(detail).includes('sichtbar'));
      assert.ok(!text(detail).includes('neun-komma-neun'), 'every field masked');
      assert.ok(!detail.querySelectorAll('button').some((b) => b.textContent === 'Bearbeiten'), 'no editing');
    } finally {
      doc.getElementById('vp-lock-now') && doc.getElementById('vp-lock-now').click();
    }
  });
});

// ── 1.7.0: tags ──────────────────────────────────────────

test('smoke (1.7.0): tags — chips and suggestions in the form, detail and rows, the filter bar, „Tags verwalten“ (read-only vault, trash, a conflict), import, export, lock', async () => {
  await withHost({}, async (host) => {
    const { doc, f, PW } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const rows = doc.getElementById('vp-rows');
    const bar = doc.getElementById('vp-tagbar');
    const line = doc.getElementById('vp-filterline');
    const dialog = doc.getElementById('vp-dialog');
    const anna = { ...ANNA, portal: true, loggedIn: true };
    const chips = () => bar.querySelectorAll('.vp-tchip').map((b) => b.textContent);
    const rowTitles = () => rows.querySelectorAll('.vp-row-t').map((x) => x.textContent);
    const tagInput = () => detail.querySelector('.vp-tagin').querySelectorAll('input')[0];
    const key = (el, k) => el.dispatchEvent({ type: 'keydown', key: k });
    const tagsOf = async (title) => (await storedEntries(host, PW)).entries.find((e) => e.data.title === title).data.tags;
    try {
      assert.ok(bar.hidden, 'no tags yet: no bar');
      // a shared vault "Eltern"
      navTo(doc, 'Tresore & Teilen');
      type(detail.querySelector('input'), 'Eltern');
      byText(doc, 'button', 'Anlegen').click();
      await until('vault', () => text(detail).includes('Mitglieder · 1'));
      navTo(doc, 'Alle');
      // the form: Enter and comma take a tag, Backspace removes the last chip
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Login').click();
      type(detail.querySelectorAll('.vp-field').find((x) => x.firstChild.textContent === 'Titel').querySelector('input'), 'Online-Banking');
      const tagField = detail.querySelectorAll('.vp-field').find((x) => x.getAttribute('data-field') === 'tags');
      assert.ok(text(tagField).includes('Noch keine Tags – Namen tippen und Enter drücken.'));
      const favIdx = detail.querySelectorAll('.vp-field,.vp-check').findIndex((x) => text(x) === 'Favorit');
      assert.equal(detail.querySelectorAll('.vp-field,.vp-check').indexOf(tagField), favIdx - 1, '„Tags“ right before „Favorit“');
      type(tagInput(), ' #Bank ');
      key(tagInput(), 'Enter');
      type(tagInput(), 'Finanzen');
      key(tagInput(), ',');
      type(tagInput(), 'Weg');
      key(tagInput(), 'Enter');
      assert.deepEqual(tagField.querySelectorAll('.vp-rtag').map((x) => x.textContent), ['Bank', 'Finanzen', 'Weg']);
      key(tagInput(), 'Backspace');
      assert.deepEqual(tagField.querySelectorAll('.vp-rtag').map((x) => x.textContent), ['Bank', 'Finanzen']);
      type(tagInput(), 'Privat, Arbeit');
      tagField.querySelectorAll('.vp-rtag').find((x) => x.firstChild.textContent === 'Privat').querySelector('button').click();
      byText(doc, 'button', 'Speichern').click();
      await until('saved', toastIs(doc, 'Gespeichert.'));
      assert.deepEqual(await tagsOf('Online-Banking'), ['Arbeit', 'Bank', 'Finanzen'], 'stored sorted; what was still typed is taken on save');
      // the detail: a row "Tags" with chips that filter
      const tagRow = detail.querySelectorAll('.vp-frow').find((r) => r.firstChild.textContent === 'Tags');
      assert.deepEqual(tagRow.querySelectorAll('.vp-rtag').map((b) => b.textContent), ['Arbeit', 'Bank', 'Finanzen']);
      assert.ok(tagRow.querySelectorAll('button').some((b) => b.getAttribute('aria-label') === 'Tags bearbeiten'));
      // suggestions: the existing spelling wins; the target vault first, then the others
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Karte').click();
      type(detail.querySelectorAll('.vp-field').find((x) => x.firstChild.textContent === 'Titel').querySelector('input'), 'Kreditkarte');
      type(tagInput(), 'ban');
      const sugg = detail.querySelector('.vp-sugg');
      assert.ok(!sugg.hidden);
      assert.deepEqual(sugg.querySelectorAll('button').map((b) => b.textContent), ['Bank1 Eintrag', 'Neuer Tag „ban“Enter']);
      assert.equal(text(sugg.querySelector('.vp-sugg-h')), 'In „Persönlich“');
      assert.equal(text(sugg.querySelector('mark')), 'Ban');
      type(tagInput(), 'bank');
      key(tagInput(), 'Enter');
      assert.deepEqual(detail.querySelector('.vp-tagin').querySelectorAll('.vp-rtag').map((x) => x.firstChild.textContent), ['Bank'], '„bank“ → „Bank“');
      tagInput().dispatchEvent({ type: 'focus' });
      assert.deepEqual(sugg.querySelectorAll('button').map((b) => b.textContent), ['Arbeit1 Eintrag', 'Finanzen1 Eintrag'], 'empty field: the vault\'s most used');
      byText(doc, 'button', 'Speichern').click();
      await until('saved card', toastIs(doc, 'Gespeichert.'));
      doc.getElementById('vp-toast').textContent = '';
      await newEntry(doc, 'Notiz', { Titel: 'Server-Notizen', Notiz: 'Rack 2' });
      await newEntry(doc, 'Login', { Titel: 'Videothek', Benutzername: 'nutzer01', Tags: 'Streaming' });
      navTo(doc, 'Eltern');
      await newEntry(doc, 'Login', { Titel: 'Mediathek', Benutzername: 'familie', Tags: 'streaming' });
      assert.deepEqual(await tagsOf('Mediathek'), ['Streaming'], 'the spelling of the other vault');
      // the bar: counts in the chosen vault, „Ohne Tag“, AND with the vault and the search
      navTo(doc, 'Alle');
      assert.ok(!bar.hidden);
      assert.deepEqual(chips(), ['Arbeit 1', 'Bank 2', 'Finanzen 1', 'Streaming 2', 'Ohne Tag 1']);
      assert.ok(text(bar).includes('Verwalten'));
      const row = rows.querySelectorAll('.vp-row').find((r) => text(r).includes('Online-Banking'));
      assert.deepEqual(row.querySelector('.vp-rtags').querySelectorAll('.vp-rtag').map((x) => x.textContent), ['Arbeit', 'Bank', '+1'], 'two tags and „+1“');
      bar.querySelectorAll('.vp-tchip').find((b) => b.textContent === 'Bank 2').click();
      assert.deepEqual(rowTitles(), ['Kreditkarte', 'Online-Banking']);
      assert.equal(text(line), 'Alle Tresore · Tag Bank · 2 von 5 EinträgenFilter zurücksetzen');
      bar.querySelectorAll('.vp-tchip').find((b) => b.textContent.startsWith('Ohne Tag')).click();
      assert.deepEqual(rowTitles(), ['Server-Notizen']);
      bar.querySelectorAll('.vp-tchip').find((b) => b.textContent === 'Streaming 2').click();
      navTo(doc, 'Persönlich');
      assert.deepEqual(rowTitles(), ['Videothek']);
      assert.deepEqual(chips(), ['Arbeit 1', 'Bank 2', 'Finanzen 1', 'Streaming 1', 'Ohne Tag 1'], 'counted in the vault; the choice stays');
      navTo(doc, 'Eltern');
      assert.equal(text(line), 'Tresor Eltern · Tag Streaming · 1 von 1 EintragFilter zurücksetzen');
      bar.querySelectorAll('.vp-tchip').find((b) => b.textContent === 'Streaming 1').click();
      navTo(doc, 'Persönlich');
      bar.querySelectorAll('.vp-tchip').find((b) => b.textContent === 'Finanzen 1').click();
      navTo(doc, 'Eltern');
      assert.equal(text(rows), 'Keine Einträge mit Tag „Finanzen“ in „Eltern“.Filter zurücksetzen');
      assert.deepEqual(chips(), ['Finanzen 0', 'Streaming 1'], 'tags with no hit hidden, except the chosen one');
      byText(doc, 'button', 'Filter zurücksetzen').click();
      assert.deepEqual(rowTitles(), ['Mediathek']);
      navTo(doc, 'Alle');
      type(doc.getElementById('vp-q'), 'finanz');
      assert.deepEqual(rowTitles(), ['Online-Banking'], 'tags are searched');
      type(doc.getElementById('vp-q'), '');
      // a chip in the detail filters the list
      rows.querySelectorAll('.vp-row').find((r) => text(r).includes('Online-Banking')).click();
      detail.querySelectorAll('.vp-frow').find((r) => r.firstChild.textContent === 'Tags').querySelectorAll('button').find((b) => b.textContent === 'Finanzen').click();
      assert.deepEqual(rowTitles(), ['Online-Banking']);
      assert.ok(text(line).includes('Tag Finanzen'));
      byText(doc, 'button', 'Filter zurücksetzen').click();

      // „Eltern“ becomes read-only for this tab (as if the manager had changed the role)
      let readOnly = null;
      const call = f.gc.call;
      f.gc.call = (m, p, b) => call(m, p, b).then((r) => {
        if (readOnly && String(p).startsWith('sync')) for (const v of r.vaults || []) if (v.id === readOnly) v.role = 'read';
        return r;
      });
      readOnly = (await storedEntries(host, PW)).sync.vaults.find((v) => v.kind === 'shared').id;
      doc.dispatchEvent({ type: 'visibilitychange' });
      rows.querySelectorAll('.vp-row').find((r) => text(r).includes('Mediathek')).click();
      await until('read only', () => text(detail).includes('Nur lesen'));
      assert.ok(!detail.querySelectorAll('button').some((b) => b.getAttribute('aria-label') === 'Tags bearbeiten'));

      // the card into the trash; another device changes the login meanwhile (a conflict for the rename)
      rows.querySelectorAll('.vp-row').find((r) => text(r).includes('Kreditkarte')).click();
      byText(doc, 'button', 'In den Papierkorb').click();
      await until('trashed', () => !rowTitles().includes('Kreditkarte'));
      const st = await storedEntries(host, PW);
      const ob = st.entries.find((e) => e.data.title === 'Online-Banking');
      const item = st.sync.items.find((i) => i.id === ob.id);
      const vault = st.sync.vaults.find((v) => v.id === item.vaultId);
      const { VC } = loadUi();
      const other = { ...ob.data, tags: [...ob.data.tags, 'Handy'], notes: 'vom Telefon' };
      const put = await host.request({ method: 'POST', path: 'items', user: anna, body: { items: [{ id: ob.id, vaultId: vault.id, blob: VC.encryptItem(st.byVault.get(vault.id), { vaultId: vault.id, itemId: ob.id, rev: ob.rev + 1 }, other), keyRev: vault.keyRev, baseRev: ob.rev }] } });
      assert.equal(put.json.results[0].ok, true);

      // „Tags verwalten“: every tag with its count and vaults; rename across the vaults one may write
      navTo(doc, 'Tags verwalten');
      assert.ok(text(detail).includes('4 Tags in 3 Einträgen.'), text(detail));
      const trow = (tag) => detail.querySelectorAll('.vp-trow').find((r) => r.getAttribute('data-tag') === tag);
      assert.equal(text(trow('Streaming').querySelector('.vp-trow-tx').lastChild), '2 Einträge · Persönlich 1 · Eltern 1 (nur lesen)');
      assert.ok(text(detail).includes('1 Eintrag hat keinen Tag.'));
      trow('Bank').querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Umbenennen').click();
      assert.ok(text(dialog).includes('Tag „Bank“ umbenennen'));
      assert.ok(text(dialog).includes('Ändert 2 Einträge in „Persönlich“.'), text(dialog));
      assert.ok(text(dialog).includes('Jede Änderung legt eine neue Fassung im Verlauf an.'));
      const nameIn = dialog.querySelectorAll('input')[0];
      type(nameIn, 'Finanzen');
      assert.ok(text(dialog).includes('„Finanzen“ gibt es schon – beide Tags werden zusammengeführt.'));
      type(nameIn, 'Geld');
      byText(doc, 'button', 'Umbenennen').click();
      await until('renamed', toastIs(doc, '2 Einträge geändert.'));
      const after = await storedEntries(host, PW);
      const by = (t) => after.entries.find((e) => e.data.title === t);
      assert.deepEqual(by('Online-Banking').data.tags, ['Arbeit', 'Finanzen', 'Geld', 'Handy'], 'the newer version changed again after the conflict');
      assert.equal(by('Online-Banking').data.notes, 'vom Telefon', 'nothing of the other device lost');
      assert.deepEqual(by('Kreditkarte').data.tags, ['Geld'], 'the trash too');
      assert.equal(after.sync.items.find((i) => i.id === by('Kreditkarte').id).state, 'trash', 'and it stays there');
      assert.equal(by('Kreditkarte').rev, 2, 'a new version in the history');
      assert.ok(dialog.hidden);
      assert.ok(trow('Geld') && !trow('Bank'));
      // remove: the read-only vault keeps it and is named
      trow('Streaming').querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Entfernen').click();
      assert.ok(text(dialog).includes('Der Tag wird von 1 Eintrag in „Persönlich“ entfernt.'));
      assert.ok(text(dialog).includes('1 Eintrag in „Eltern“ (nur lesen) behält „Streaming“.'));
      byText(doc, 'button', 'Von 1 Eintrag entfernen').click();
      await until('removed', toastIs(doc, 'Tag von 1 Eintrag entfernt.'));
      const rem = await storedEntries(host, PW);
      assert.ok(!('tags' in rem.entries.find((e) => e.data.title === 'Videothek').data), 'the last tag gone: no key');
      assert.deepEqual(rem.entries.find((e) => e.data.title === 'Mediathek').data.tags, ['Streaming']);
      // „Anzeigen“ → the list by that tag
      trow('Geld').querySelectorAll('button').find((b) => b.textContent === 'Anzeigen').click();
      assert.deepEqual(rowTitles(), ['Online-Banking']);
      byText(doc, 'button', 'Filter zurücksetzen').click();

      // import: Bitwarden folders become tags (on), one more tag for all; KeePass's recycle bin left out unless chosen
      navTo(doc, 'Importieren / Exportieren');
      const pick = (content) => {
        const input = doc.getElementById('vp-file');
        byText(doc, 'button', 'Datei wählen').click();
        input.files = [{ size: content.length, text: async () => content }];
        input.onchange();
      };
      pick(JSON.stringify({ encrypted: false, folders: [{ id: 'f1', name: 'Arbeit/Server' }], items: [
        { type: 1, name: 'Build', folderId: 'f1', login: { username: 'deploy', password: 'pw-1' } },
        { type: 1, name: 'Forum', folderId: null, login: { username: 'u', password: 'pw-2' } },
      ] }));
      await until('preview', () => text(detail).includes('2 Einträge erkannt'));
      assert.ok(text(detail).includes('Ordner als Tags übernehmen · 1 Tag, 1 Eintrag'));
      assert.ok(text(detail).includes('Arbeit/Server · 1') && text(detail).includes('1 Eintrag – bekommt keinen Tag'));
      byText(doc, 'button', 'Vorschlag').click();
      const extra = 'Import ' + new Date(Date.now()).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
      assert.ok(detail.querySelectorAll('.vp-prow').find((r) => text(r).includes('Build')).querySelectorAll('.vp-rtag').map((x) => x.textContent).includes(extra));
      byText(doc, 'button', '2 Einträge importieren').click();
      await until('imported', () => text(doc.getElementById('vp-toast')).startsWith('2 Einträge importiert.'));
      const imp = await storedEntries(host, PW);
      assert.deepEqual(imp.entries.find((e) => e.data.title === 'Build').data.tags, ['Arbeit/Server', extra]);
      assert.deepEqual(imp.entries.find((e) => e.data.title === 'Forum').data.tags, [extra]);
      navTo(doc, 'Importieren / Exportieren');
      pick('"Group","Title","Username","Password","URL","Notes"\n"Root/Internet","Mail","u","pw-3","",""\n"Root/Recycle Bin","Alt","u","pw-4","",""\n');
      await until('keepass preview', () => text(detail).includes('1 Eintrag erkannt'));
      assert.ok(text(detail).includes('Einträge aus dem KeePass-Papierkorb übernehmen · 1 Eintrag'));
      assert.ok(text(detail).includes('Gruppen als Tags übernehmen'));
      const binBox = detail.querySelectorAll('input').find((i) => i.getAttribute('data-option') === 'recycled');
      binBox.checked = true;
      binBox.dispatchEvent({ type: 'change' });
      assert.ok(text(detail).includes('2 Einträge erkannt'));
      const tagsBox = detail.querySelectorAll('input').find((i) => i.getAttribute('data-option') === 'tags');
      tagsBox.checked = false;
      tagsBox.dispatchEvent({ type: 'change' });
      assert.ok(!detail.querySelectorAll('.vp-prow').some((r) => r.querySelector('.vp-rtags')), '„Als Tags übernehmen“ off');
      byText(doc, 'button', 'Abbrechen').click();

      // export: the line „tags: …“ in „fields“ (older versions read it as a custom field)
      byText(doc, 'button', 'Weiter zum Export').click();
      type(detail.querySelectorAll('input').find((i) => i.type === 'password'), PW);
      const ok = detail.querySelectorAll('input').filter((i) => i.type === 'checkbox').pop();
      ok.checked = true;
      ok.dispatchEvent({ type: 'change' });
      byText(doc, 'button', 'Als CSV exportieren').click();
      await until('exported', () => f.saved.length === 1);
      assert.ok(f.saved[0].text.includes('tags: Arbeit, Finanzen, Geld, Handy'));
      const back = L.parseImport(f.saved[0].text);
      assert.deepEqual(back.entries.find((e) => e.title === 'Online-Banking').tags, ['Arbeit', 'Finanzen', 'Geld', 'Handy']);

      // more than 8 tags: the 8 most used and „Alle Tags …“ (a choice with a search field)
      navTo(doc, 'Alle');
      await newEntry(doc, 'Notiz', { Titel: 'Viele', Notiz: 'x', Tags: 'T1, T2, T3, T4, T5, T6, T7, T8, T9' });
      assert.equal(bar.querySelectorAll('.vp-tchip').filter((b) => !b.classList.contains('is-none') && !b.classList.contains('is-more')).length, 8);
      bar.querySelectorAll('.vp-tchip').find((b) => b.textContent === 'Alle Tags …').click();
      assert.ok(text(dialog).includes('Alle Tags'));
      type(dialog.querySelectorAll('input')[0], 't9');
      assert.deepEqual(dialog.querySelectorAll('.vp-tchip').map((b) => b.textContent), ['T9 1']);
      dialog.querySelectorAll('.vp-tchip')[0].click();
      assert.ok(dialog.hidden);
      assert.deepEqual(rowTitles(), ['Viele']);
      assert.ok(bar.querySelectorAll('.vp-tchip').some((b) => b.textContent === 'T9 1' && b.getAttribute('aria-pressed') === 'true'), 'the chosen one shows in the bar');

      // lock: the bar (decrypted tags) is gone with the rest
      assert.ok(!bar.hidden);
      doc.getElementById('vp-lock-now').click();
      assert.ok(bar.hidden && !bar.firstChild && line.hidden);
      assert.ok(!text(doc.body).includes('Finanzen'));
    } finally {
      doc.getElementById('vp-lock-now') && doc.getElementById('vp-lock-now').click();
    }
  });
});

// ── 1.8.0: backup codes ──────────────────────────────────

const BKPDF = path.join(__dirname, 'fixtures', 'backup-pdf');
/** A File as the browser hands it over (dropped, chosen or pasted). */
const bkFile = (name, content, type = 'text/plain') => {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  return { name, type, size: buf.length, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), text: async () => buf.toString('utf8') };
};
const CODES_TXT = 'BEISPIEL-CLOUD BACKUP-CODES\ntestperson\n\n1. 1047 2291    6. 6219 0458\n2. 3385 6102    7. 8803 1462\n3. 7741 9023    8. 2950 7781\n4. 5520 7314    9. 4416 3307\n5. 9068 2475   10. 1173 8864\n\n* Jeder Code kann nur einmal verwendet werden.\n';

test('smoke (1.8.0): backup codes — import (drop, PDF, paste, edit), the section (masked, copy, „Als verbraucht“), the warning and the filter, a merged conflict, a note taken over, the import of other managers, read-only, lock', async () => {
  await withHost({}, async (host, c) => {
    const marc = await openPortal(host, MARC);
    const { doc, f, PW } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const dialog = doc.getElementById('vp-dialog');
    const rows = doc.getElementById('vp-rows');
    const anna = { ...ANNA, portal: true, loggedIn: true };
    const stored = async (title) => (await storedEntries(host, PW)).entries.find((e) => e.data.title === title);
    const drop = (...files) => {
      const ev = { type: 'drop', defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; }, dataTransfer: { types: ['Files'], files } };
      doc.dispatchEvent(ev);
      return ev;
    };
    const section = () => detail.querySelector('.vp-bk');
    const codeButtons = () => section().querySelectorAll('.vp-bk-c');
    const boxes = () => section().querySelectorAll('input').filter((i) => i.type === 'checkbox');
    const today = L.localDay();
    try {
      // a login with 2FA: the quiet line „Noch keine hinterlegt“ with „Importieren …“
      await newEntry(doc, 'Login', { Titel: 'Beispiel-Cloud', Benutzername: 'testperson', '2FA-Schlüssel (otpauth-Link oder Base32)': 'JBSWY3DPEHPK3PXP' });
      assert.ok(text(section()).includes('Noch keine hinterlegt'));
      section().querySelectorAll('button').find((b) => b.textContent === 'Importieren …').click();
      assert.ok(text(dialog).includes('Backup-Codes für „Beispiel-Cloud“'));
      assert.ok(text(dialog).includes('Datei hierher ziehen, Datei wählen oder mit Strg+V Text einfügen'));
      assert.ok(text(dialog).includes('Die Datei verlässt diesen Browser-Tab nicht.'));
      // a dropped text file → the preview: what was read, the shape, the service, the target
      const ev = drop(bkFile('beispiel-cloud-backup-codes.txt', CODES_TXT));
      assert.ok(ev.defaultPrevented, 'the browser does not open the file');
      await until('preview', () => text(dialog).includes('Gefunden: 10 Codes'));
      assert.ok(text(dialog).includes('Gefunden: 10 Codes · Form 4+4 Ziffern · alle gleich aufgebaut'), text(dialog));
      assert.ok(text(dialog).includes('Dienst „Beispiel-Cloud“ (aus der Kopfzeile)'));
      assert.deepEqual(dialog.querySelectorAll('.vp-bk-line').slice(0, 4).map((l) => l.className.split(' ')[1]), ['is-ignored', 'is-ignored', 'is-empty', 'is-code']);
      const target = dialog.querySelectorAll('select').find((s) => s.getAttribute('aria-label') === 'Speichern in');
      assert.match(target.querySelectorAll('option').find((o) => o.selected).textContent, /^Beispiel-Cloud · Persönlich · testperson · passt: Name \+ Benutzer$/);
      byText(doc, 'button', '10 Codes speichern').click();
      await until('saved', toastIs(doc, '10 Backup-Codes gespeichert.'));
      assert.ok(text(dialog).includes('Originaldatei löschen?'));
      assert.ok(text(dialog).includes('Das Portal kann Dateien auf deinem Gerät nicht löschen – lösche „beispiel-cloud-backup-codes.txt“ bitte selbst'));
      byText(doc, 'button', 'Fertig').click();
      assert.ok(dialog.hidden);
      assert.deepEqual([doc.docListeners.drop.length, doc.docListeners.paste.length], [0, 0], 'no drop / paste listener left');
      let e = await stored('Beispiel-Cloud');
      assert.deepEqual(e.data.backup.codes.map((x) => x.c), ['1047 2291', '3385 6102', '7741 9023', '5520 7314', '9068 2475', '6219 0458', '8803 1462', '2950 7781', '4416 3307', '1173 8864'], 'in the order of their numbers');
      assert.deepEqual([e.data.backup.added, e.data.backup.source, e.data.fields.username], [today, 'file', 'testperson']);
      // the section: masked until „Anzeigen“, a click copies, copying asks — it never ticks by itself
      assert.ok(text(section()).includes('10 von 10 übrig'));
      assert.ok(!text(detail).includes('1047 2291'), 'masked');
      assert.equal(codeButtons()[0].textContent, '•••• ••••');
      codeButtons()[1].click();
      assert.equal(doc.copied.pop(), '3385 6102');
      assert.equal(text(doc.getElementById('vp-toast')), 'Backup-Code kopiert');
      assert.ok(text(section()).includes('„•••• ••••“ kopiert. Als verbraucht markieren?'));
      byText(doc, 'button', 'Nein').click();
      assert.ok(!text(section()).includes('Als verbraucht markieren?'));
      byText(doc, 'button', 'Anzeigen').click();
      assert.ok(text(section()).includes('1047 2291'));
      byText(doc, 'button', 'Nächsten kopieren').click();
      assert.equal(doc.copied.pop(), '1047 2291');
      section().querySelectorAll('button').find((b) => b.textContent === 'Als verbraucht').click();
      await until('marked', toastIs(doc, 'Als verbraucht markiert.'));
      e = await stored('Beispiel-Cloud');
      assert.equal(e.data.backup.codes[0].used, today);
      assert.ok(text(section()).includes('9 von 10 übrig'));
      assert.ok(section().querySelectorAll('.vp-bk-code')[0].className.includes('is-used'));
      // seven more: 2 left → yellow, the filter „Wenige Backup-Codes“, the banner, the notice
      for (let i = 1; i <= 7; i++) {
        const box = boxes()[i];
        box.checked = true;
        box.dispatchEvent({ type: 'change' });
        await until('tick ' + i, () => text(section()).includes(`${9 - i} von 10 übrig`));
      }
      const row = () => rows.querySelectorAll('.vp-row').find((r) => text(r).includes('Beispiel-Cloud'));
      assert.equal(text(row().querySelector('.vp-bk-badge')), '2/10');
      assert.ok(row().querySelector('.vp-bk-badge').className.includes('is-warn'));
      assert.ok(text(detail).includes('Nur noch 2 Backup-Codes übrig.Erzeuge beim Dienst neue und importiere sie hier.'));
      assert.ok(text(doc.getElementById('vp-list-banner')).includes('Bei 1 Dienst fast keine Backup-Codes mehr.'));
      assert.ok(text(doc.getElementById('vp-nav')).includes('FälligWenige Backup-Codes1'));
      navTo(doc, 'Wenige Backup-Codes');
      assert.deepEqual(rows.querySelectorAll('.vp-row-t').map((x) => x.textContent), ['Beispiel-Cloud']);
      assert.ok(text(rows).includes('Wenige Backup-Codes · wenigste zuerst'));
      navTo(doc, 'Alle');
      rows.querySelectorAll('.vp-row').find((r) => text(r).includes('Beispiel-Cloud')).click();
      // another device ticks a code meanwhile; ticking here meets a conflict that differs only in marks: merged
      const st = await storedEntries(host, PW);
      const item = st.sync.items.find((i) => i.id === e.id);
      const vault = st.sync.vaults.find((v) => v.id === item.vaultId);
      const cur = st.entries.find((x) => x.id === e.id);
      const other = JSON.parse(JSON.stringify(cur.data));
      other.backup.codes[8].used = '2026-10-01';
      const { VC } = loadUi();
      const put = await host.request({ method: 'POST', path: 'items', user: anna, body: { items: [{ id: e.id, vaultId: vault.id, blob: VC.encryptItem(st.byVault.get(vault.id), { vaultId: vault.id, itemId: e.id, rev: cur.rev + 1 }, other), keyRev: vault.keyRev, baseRev: cur.rev }] } });
      assert.equal(put.json.results[0].ok, true);
      doc.getElementById('vp-toast').textContent = '';
      const box9 = boxes()[9];
      box9.checked = true;
      box9.dispatchEvent({ type: 'change' });
      await until('merged', toastIs(doc, 'Als verbraucht markiert.'));
      e = await stored('Beispiel-Cloud');
      assert.deepEqual(e.data.backup.codes.slice(8).map((x) => x.used), ['2026-10-01', today], 'both marks kept');
      assert.ok(text(section()).includes('0 von 10 übrig'));
      assert.ok(row().querySelector('.vp-bk-badge').className.includes('is-crit'));
      assert.ok(text(detail).includes('Keine Backup-Codes mehr übrig.'));
      assert.equal((await storedEntries(host, PW)).entries.filter((x) => x.data.title.startsWith('Beispiel-Cloud')).length, 1, 'no conflict copy');
      // untick one again
      doc.getElementById('vp-toast').textContent = '';
      boxes()[9].checked = false;
      boxes()[9].dispatchEvent({ type: 'change' });
      await until('unmarked', toastIs(doc, 'Wieder als offen markiert.'));

      // a PDF through „Neu“ › „Backup-Codes importieren“: no entry fits → a new login without a password
      doc.getElementById('vp-new').click();
      byText(doc, 'button', 'Backup-Codes importieren').click();
      const fileIn = dialog.querySelectorAll('input').find((i) => i.type === 'file');
      assert.match(fileIn.getAttribute('accept'), /\.pdf/);
      fileIn.files = [bkFile('chat-app-backup-codes.pdf', fs.readFileSync(path.join(BKPDF, 'chat-app-backup-codes.pdf')), 'application/pdf')];
      fileIn.dispatchEvent({ type: 'change' });
      await until('pdf preview', () => text(dialog).includes('Gefunden: 10 Codes'));
      assert.ok(text(dialog).includes('Form 4-4 klein/Ziffer'));
      assert.ok(text(dialog).includes('Dienst „Chat-App“ (aus dem Dateinamen)'));
      const sel2 = dialog.querySelectorAll('select').find((s) => s.getAttribute('aria-label') === 'Speichern in');
      assert.equal(sel2.querySelectorAll('option').find((o) => o.selected).textContent, '+ Neuer Eintrag „Chat-App“');
      assert.ok(text(dialog).includes('Ein Login ohne Passwort, nur mit den Codes.'));
      byText(doc, 'button', '10 Codes speichern').click();
      await until('pdf saved', toastIs(doc, '10 Backup-Codes gespeichert.'));
      assert.ok(text(dialog).includes('Originaldatei löschen?'));
      byText(doc, 'button', 'Fertig').click();
      const chat = await stored('Chat-App');
      assert.deepEqual([chat.data.type, chat.data.fields, chat.data.backup.source, chat.data.backup.codes.length], ['login', {}, 'pdf', 10]);
      // a scan and a protected PDF: an honest message
      doc.getElementById('vp-new').click();
      byText(doc, 'button', 'Backup-Codes importieren').click();
      drop(bkFile('scan.pdf', fs.readFileSync(path.join(BKPDF, 'scan.pdf')), 'application/pdf'));
      await until('scan', () => text(dialog).includes('Diese PDF enthält keinen Text, nur ein Bild (vermutlich gescannt).'));
      drop(bkFile('protected.pdf', fs.readFileSync(path.join(BKPDF, 'protected.pdf')), 'application/pdf'));
      await until('protected', () => text(dialog).includes('Die PDF ist geschützt.'));
      drop(bkFile('bild.png', Buffer.from('x'), 'image/png'));
      await until('picture', () => text(dialog).includes('Bilder und Medien lassen sich nicht lesen'));
      // a paste, corrected in „Codes bearbeiten“, into the entry that has codes: replaced, the old set in the history
      const paste = { type: 'paste', defaultPrevented: false, preventDefault() { paste.defaultPrevented = true; }, target: doc.body, clipboardData: { files: [], getData: (t) => (t === 'text/plain' ? 'Beispiel-Cloud backup codes\n1111 2222\n3333 4444\n7777 8888\n5555 666?\n' : '') } };
      doc.dispatchEvent(paste);
      assert.ok(paste.defaultPrevented);
      await until('paste preview', () => text(dialog).includes('Gefunden: 4 Codes'));
      assert.ok(text(dialog).includes('1 Code sieht anders aus als die übrigen.'));
      assert.ok(text(dialog).includes('3 Codes speichern'), 'the unsure one is not chosen');
      const sel3 = dialog.querySelectorAll('select').find((s) => s.getAttribute('aria-label') === 'Speichern in');
      assert.ok(sel3.querySelectorAll('option').find((o) => o.selected).textContent.startsWith('Beispiel-Cloud'), 'the service and nothing else: still the best');
      assert.ok(text(dialog).includes('Der Eintrag hat schon 10 Backup-Codes (9 verbraucht).'));
      byText(doc, 'button', 'Codes bearbeiten').click();
      const editor = dialog.querySelector('textarea');
      assert.equal(editor.value, '1111 2222\n3333 4444\n7777 8888');
      type(editor, '1111 2222\n3333 4444 ✓\n5555 6666\n');
      byText(doc, 'button', '3 Codes speichern').click();
      await until('replaced', toastIs(doc, '3 Backup-Codes gespeichert.'));
      assert.ok(text(dialog).includes('Das Portal kann die Zwischenablage nicht leeren.'));
      byText(doc, 'button', 'Fertig').click();
      e = await stored('Beispiel-Cloud');
      assert.deepEqual(e.data.backup.codes.map((x) => [x.c, x.used || null]), [['1111 2222', null], ['3333 4444', today], ['5555 6666', null]]);
      assert.equal(e.data.backup.source, 'paste');
      const hist = (await host.request({ method: 'GET', path: `items/${e.id}/history`, user: anna })).json.history;
      assert.ok(hist.length >= 10, 'every mark and the old set are versions');

      // a note with codes: „In der Notiz stehen 3 Backup-Codes – übernehmen?“
      await newEntry(doc, 'Login', { Titel: 'Mail-Konto', Benutzername: 'testperson', Notiz: 'Hinweis\nBackup-Codes:\nk7m2-qp9x\nt4wd-8nhe\nr2xa-5vbc' });
      assert.ok(text(detail).includes('In der Notiz stehen 3 Backup-Codes – übernehmen?'));
      byText(doc, 'button', 'Übernehmen …').click();
      assert.ok(text(dialog).includes('k7m2-qp9x'));
      byText(doc, 'button', '3 Codes speichern').click();
      await until('taken over', toastIs(doc, '3 Backup-Codes gespeichert.'));
      const mail = await stored('Mail-Konto');
      assert.deepEqual([mail.data.notes, mail.data.backup.source, mail.data.backup.codes.length], ['Hinweis', 'note', 3]);
      assert.ok(!text(detail).includes('übernehmen?'));

      // the import of other managers: a field „Recovery Codes“ → `backup` (on); a file of codes goes to the dialog
      navTo(doc, 'Importieren / Exportieren');
      const pickImport = (file) => {
        const input = doc.getElementById('vp-file');
        byText(doc, 'button', 'Datei wählen').click();
        input.files = [file];
        input.onchange();
      };
      pickImport({ name: 'bitwarden.json', size: 100, text: async () => JSON.stringify({ encrypted: false, items: [{ type: 1, name: 'Codeplattform', login: { username: 'testperson', password: 'pw' }, fields: [{ name: 'Recovery Codes', value: '3f9a1-c07be\n82d4e-1a6f0\n5b0c9-e3d72', type: 1 }] }] }) });
      await until('bitwarden preview', () => text(detail).includes('1 Eintrag erkannt'));
      assert.ok(text(detail).includes('Backup-Codes übernehmen · 1 Eintrag hat Backup-Codes in Notiz oder Zusatzfeld'));
      byText(doc, 'button', '1 Eintrag importieren').click();
      await until('imported', () => text(doc.getElementById('vp-toast')).startsWith('1 Eintrag importiert'));
      const cp = await stored('Codeplattform');
      assert.deepEqual([cp.data.backup.codes.length, cp.data.backup.source, cp.data.custom], [3, 'import', []]);
      navTo(doc, 'Importieren / Exportieren');
      pickImport(bkFile('codeplattform-recovery-codes.txt', '3f9a1-c07be\n82d4e-1a6f0\n5b0c9-e3d72\nc41aa-90b3e\n'));
      await until('redirected', () => text(dialog).includes('Gefunden: 4 Codes'));
      assert.ok(text(dialog).includes('Backup-Codes importieren'));
      assert.ok(dialog.querySelectorAll('select').find((s) => s.getAttribute('aria-label') === 'Speichern in').querySelectorAll('option').find((o) => o.selected).textContent.startsWith('Codeplattform'));
      byText(doc, 'button', 'Abbrechen').click();
      assert.ok(dialog.hidden);
      // read only: Marc may read „Familie“ — he sees the codes, cannot tick or import
      navTo(doc, 'Tresore & Teilen');
      type(detail.querySelector('input'), 'Familie');
      byText(doc, 'button', 'Anlegen').click();
      await until('vault', () => text(detail).includes('Mitglieder · 1'));
      (await until('people', () => detail.querySelectorAll('.vp-vrow').find((b) => b.textContent.includes('Marc')))).click();
      const cmp = detail.querySelectorAll('input').find((i) => i.type === 'checkbox');
      cmp.checked = true;
      cmp.dispatchEvent({ type: 'change' });
      detail.querySelectorAll('button').find((b) => b.textContent === 'Hinzufügen').click();
      await until('member added', () => text(detail).includes('Mitglieder · 2'));
      const fam = (await host.request({ method: 'GET', path: 'sync', query: { since: 0 }, user: anna })).json.vaults.find((v) => v.kind === 'shared');
      assert.equal((await c.portal(ANNA)('PUT', `vaults/${fam.id}/members/3`, { role: 'read' })).status, 200);
      navTo(doc, 'Familie');
      doc.getElementById('vp-new').click();
      byText(doc, 'button', 'Backup-Codes importieren').click();
      drop(bkFile('familien-cloud-backup-codes.txt', '1047 2291\n3385 6102\n7741 9023\n'));
      await until('family preview', () => text(dialog).includes('Gefunden: 3 Codes'));
      const vsel = dialog.querySelectorAll('select').find((s) => s.getAttribute('aria-label') === 'Tresor');
      vsel.value = fam.id;
      vsel.dispatchEvent({ type: 'change' });
      byText(doc, 'button', '3 Codes speichern').click();
      await until('family saved', toastIs(doc, '3 Backup-Codes gespeichert.'));
      byText(doc, 'button', 'Fertig').click();
      const mdoc = marc.doc;
      mdoc.getElementById('vp-lock-now').click();
      const pw = await until('unlock screen', () => mdoc.getElementById('vp-screen').querySelector('input'));
      type(pw, marc.PW);
      byText(mdoc, 'button', 'Entsperren').click();
      await until('marc unlocked', () => text(mdoc.getElementById('vp-rows')).includes('Familien-Cloud'));
      mdoc.getElementById('vp-rows').querySelectorAll('.vp-row').find((r) => text(r).includes('Familien-Cloud')).click();
      const md = mdoc.getElementById('vp-detail');
      const msec = md.querySelector('.vp-bk');
      assert.ok(text(msec).includes('3 von 3 übrig'));
      assert.ok(msec.querySelectorAll('input').filter((i) => i.type === 'checkbox').every((i) => i.disabled), 'no ticking');
      assert.ok(!msec.querySelectorAll('button').some((b) => b.textContent === 'Importieren …'));
      assert.ok(text(msec).includes('Abhaken nur mit Schreibrecht.'));
      msec.querySelectorAll('.vp-bk-c')[0].click();
      assert.equal(mdoc.copied.pop(), '1047 2291', 'copying works');
      assert.ok(!text(msec).includes('Als verbraucht markieren?'), 'no question without write access');

      // a lock while the dialog is open: listeners gone, nothing left on the page
      doc.getElementById('vp-new').click();
      byText(doc, 'button', 'Backup-Codes importieren').click();
      drop(bkFile('beispiel-cloud-backup-codes.txt', CODES_TXT));
      await until('preview again', () => text(dialog).includes('Gefunden: 10 Codes'));
      doc.getElementById('vp-lock-now').click();
      assert.ok(dialog.hidden);
      assert.deepEqual([doc.docListeners.drop.length, doc.docListeners.paste.length], [0, 0]);
      assert.ok(!text(doc.body).includes('1047 2291') && !text(doc.body).includes('3385 6102'), 'nothing decrypted or read left');
    } finally {
      marc.w.stop();
    }
  });
});

test('smoke (1.8.1): a key of a vault this tab cannot place — readable, nothing is saved with it; the personal vault keeps its key', async () => {
  await withHost({}, async (host) => {
    const { doc } = await openPortal(host, ANNA);
    const detail = doc.getElementById('vp-detail');
    const anna = { ...ANNA, portal: true, loggedIn: true };
    const { VC } = loadUi();
    const sync = async () => (await host.request({ method: 'GET', path: 'sync', query: { since: 0 }, user: anna })).json;
    navTo(doc, 'Tresore & Teilen');
    type(detail.querySelector('input'), 'Familie');
    byText(doc, 'button', 'Anlegen').click();
    await until('vault', () => text(detail).includes('Mitglieder · 1'));
    const s0 = await sync();
    const fam = s0.vaults.find((v) => v.kind === 'shared');
    const own = s0.vaults.find((v) => v.kind === 'personal');
    navTo(doc, 'Familie');
    await newEntry(doc, 'Notiz', { Titel: 'Alt', Notiz: 'eins' });
    const other = VC.newVaultKey();
    const sealedKey = VC.sealKey(other, s0.account.publicKey);
    const refused = async (titel, toast) => {
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Notiz').click();
      type(detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === 'Titel').querySelectorAll('input')[0], titel);
      byText(doc, 'button', 'Speichern').click();
      await until('refused ' + titel, () => (text(doc.getElementById('vp-toast')) + text(detail)).includes(toast));
      assert.ok(!(await sync()).items.some((i) => { try { VC.decryptItem(other, i); return true; } catch { return false; } }), 'nothing with the other key');
      byText(doc, 'button', 'Abbrechen').click();
    };
    // a key change by an app that does not say which key it follows
    const r = await host.request({ method: 'POST', path: `vaults/${fam.id}/rekey/start`, user: anna, body: { keyRev: 2, keys: [{ userId: 2, sealedKey }] } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    await refused('Neu 1', 'bekommt gerade einen neuen Schlüssel');
    // … and for the personal vault and a finished change: another key in the list
    await host.gc.db.run('UPDATE vaults SET key_rev = 2 WHERE id = ?', [own.id]);
    await host.gc.db.run('UPDATE members SET sealed_key = ? WHERE vault_id = ?', [sealedKey, own.id]);
    assert.equal((await sync()).vaults.find((v) => v.id === own.id).keyRev, 2);
    navTo(doc, 'Persönlich');
    await refused('Neu 2', 'den diese Seite nicht zuordnen kann');
  });
});

test('smoke (1.8.1): a vault made in this tab, and one listed again, keep the key this tab knows', async () => {
  await withHost({}, async (host) => {
    const { VC } = loadUi();
    const other = VC.newVaultKey();
    let key = null;
    const change = (v) => Object.assign(v, { sealedKey: VC.sealKey(other, key), nameEnc: VC.encryptName(other, v.id, 'Persönlich'), keyRev: 2, pending: null });
    // from the first list on, after the account was made: another key for the personal vault
    let on = (v) => { if (v.kind === 'personal') change(v); };
    const { doc, f } = await openPortal(host, ANNA, (method, p, data) => {
      if (data.account && data.account.publicKey) key = data.account.publicKey;
      if (p === 'sync') for (const v of data.vaults || []) on(v);
    });
    const detail = doc.getElementById('vp-detail');
    const sentWithOther = () => f.calls.filter((c) => c.method === 'POST' && c.path === 'items').flatMap((c) => c.body.items)
      .filter((i) => { try { VC.decryptItem(other, { ...i, rev: i.baseRev + 1 }); return true; } catch { return false; } }).length;
    const tryNote = async (titel) => {
      doc.getElementById('vp-new').click();
      doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Notiz').click();
      type(detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === 'Titel').querySelectorAll('input')[0], titel);
      byText(doc, 'button', 'Speichern').click();
      await until('answer ' + titel, () => (text(doc.getElementById('vp-toast')) + text(detail)).includes('den diese Seite nicht zuordnen kann'));
      byText(doc, 'button', 'Abbrechen').click();
      doc.getElementById('vp-toast').textContent = '';
      assert.equal(sentWithOther(), 0, titel);
    };
    await tryNote('Eins');
    // another personal vault instead of it
    const real = f.calls.find((c) => c.method === 'POST' && c.path === 'account').body.personal.id;
    on = (v) => { if (v.id === real) { v.id = VC.newId(); change(v); } };
    navTo(doc, 'Persönlich');
    doc.getElementById('vp-new').click();
    doc.querySelectorAll('.vp-type').find((b) => b.lastChild.textContent === 'Notiz').click();
    type(detail.querySelectorAll('.vp-field').find((x) => x.firstChild && x.firstChild.textContent === 'Titel').querySelectorAll('input')[0], 'Zwei');
    byText(doc, 'button', 'Speichern').click();
    await until('synced', () => f.calls.at(-1).path.startsWith('sync'));
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 15));
    assert.equal(sentWithOther(), 0);
  });
});
