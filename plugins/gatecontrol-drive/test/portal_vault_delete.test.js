'use strict';

// "Tresor löschen" in the portal (1.35.0, ui/vault.js menu / remove): the menu ⋯ of the vault and a right click in the
// menu "Tresore", the dialog (what goes, private or shared, the name typed — the red button only then), at once and for
// good with this browser's proof; without an approved device the area's manager (1.36.0: in a family's area a parent)
// types „LÖSCHEN“; a vault with folders that lie on a device only shows them instead.

const test = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../server/ui');
const { t } = require('../server/text');
const VC = require('../ui/vaultcrypto');
const { withHost, ANNA, MARC } = require('./helpers');
const { createWindow } = require('./fake-dom');

const portalHtml = (u = ANNA) => ui.render({ view: 'portal', lang: 'de', user: { id: u.id, loggedIn: true } }, t);
const tick = () => new Promise((r) => setTimeout(r, 2));
async function until(what, fn, n = 2500) {
  for (let i = 0; i < n; i++) {
    const v = fn();
    if (v) return v;
    await tick();
  }
  throw new Error('timed out waiting for ' + what);
}
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));
const byText = (root, tag, text) => root.querySelectorAll(tag).find((e) => textOf(e).trim() === text);
const navItem = (nav, label) => {
  const icon = nav.querySelectorAll('[aria-label]').find((e) => e.getAttribute('aria-label') === label);
  if (icon) return icon;
  let n = byText(nav, 'span', label);
  while (n && n.localName !== 'button') n = n.parentNode;
  return n || null;
};
const buttonOf = (root, text) => { let s = byText(root, 'span', text); assert.ok(s, `no button "${text}"`); while (s.localName !== 'button' && s.parentNode) s = s.parentNode; return s; };
const click = (root, text) => buttonOf(root, text).click();
const type = (input, value) => { input.value = value; input.dispatchEvent({ type: 'input', target: input }); };

function frameGc(host, user, keys) {
  const viewer = { ...user, portal: true, loggedIn: true };
  return {
    async call(method, p, body) {
      const [pathPart, qs] = String(p).split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      const r = await host.request({ method, path: pathPart, query, body: body === undefined ? null : body, user: viewer, lang: 'de' });
      if (r.status !== 200) { const e = new Error('http ' + r.status); e.status = r.status; e.data = r.json; throw e; }
      return r.json;
    },
    on() {},
    keys: {
      get: async (name) => (keys.has(name) ? keys.get(name) : null),
      put: async (name, k) => { keys.set(name, k); return true; },
      remove: async (name) => keys.delete(name),
    },
    async mediaBytes() { throw new Error('not here'); },
    saveFile: async () => ({ ok: true }),
  };
}

/** Drive opens on the overview: „Meine Dateien“ from the menu. */
async function openMine($) {
  await until('the app', () => !$('dp-app').hidden && navItem($('dp-nav'), 'Meine Dateien'));
  navItem($('dp-nav'), 'Meine Dateien').click();
  await until('my files', () => byText($('dp-tools'), 'span', 'Neu'));
}

/** "Neu" › "Neuer Tresor" (Nur ich), the recovery key kept → the vault in the menu. */
async function makeInUi($, name) {
  buttonOf($('dp-tools'), 'Neu').click();
  click(await until('the menu', () => byText($('dp-dialog'), 'span', 'Neuer Tresor') && $('dp-dialog')), 'Neuer Tresor');
  const input = await until('name field', () => $('dp-dialog').querySelector('input'));
  input.value = name;
  click($('dp-dialog'), 'Weiter');
  const box = await until('the recovery key', () => $('dp-dialog').querySelectorAll('input').find((i) => i.type === 'checkbox'));
  box.checked = true;
  box.dispatchEvent({ type: 'change', target: box });
  click($('dp-dialog'), 'Weiter');
  await until('the vault in the menu', () => navItem($('dp-nav'), name));
}

/** The dialog "„name“ löschen?": the red button only once the name is typed. */
async function confirmWith($, word, title) {
  await until('the dialog', () => textOf($('dp-dialog')).includes(title));
  const go = buttonOf($('dp-dialog'), 'Endgültig löschen');
  assert.ok(go.className.includes('dp-btn-crit'), 'the red button');
  assert.equal(go.disabled, true, 'not before the name');
  const input = $('dp-dialog').querySelectorAll('input').find((i) => i.type === 'text');
  type(input, word.slice(0, -1));
  assert.equal(go.disabled, true);
  type(input, word);
  assert.equal(go.disabled, false);
  go.click();
}

test('portal: ⋯ in the vault › „Tresor löschen …“ — the dialog, the name typed, gone at once and for good', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const keys = new Map();
    const w = createWindow(portalHtml(), frameGc(host, ANNA, keys));
    const $ = (id) => w.document.getElementById(id);
    try {
      w.run();
      await openMine($);
      await makeInUi($, 'Alte Unterlagen');
      const v = (await a('GET', 'vaults')).json.vaults[0];
      navItem($('dp-nav'), 'Alte Unterlagen').click();
      await until('inside', () => textOf($('dp-crumbs')).includes('Alte Unterlagen'));
      navItem($('dp-tools'), 'Tresor-Menü').click();
      await until('the menu', () => byText($('dp-dialog'), 'span', 'Tresor löschen …'));
      assert.ok(byText($('dp-dialog'), 'span', 'Sperren'), 'lock as well');
      assert.ok(textOf($('dp-dialog')).includes('Sofort und unwiderruflich'));
      click($('dp-dialog'), 'Tresor löschen …');
      await until('the dialog', () => textOf($('dp-dialog')).includes('„Alte Unterlagen“ löschen?'));
      const d = textOf($('dp-dialog'));
      for (const x of ['0 Dateien', 'Privat · nur deine Geräte haben den Schlüssel', 'sofort und unwiderruflich gelöscht', 'keinen Papierkorb und kein Rückgängig', 'Zur Bestätigung den Namen eintippen']) assert.ok(d.includes(x), x);
      assert.equal(d.includes('30 Tage'), false);
      // Abbrechen: nothing happens
      click($('dp-dialog'), 'Abbrechen');
      assert.equal((await a('GET', 'vaults')).json.vaults.length, 1);
      navItem($('dp-tools'), 'Tresor-Menü').click();
      click(await until('the menu', () => byText($('dp-dialog'), 'span', 'Tresor löschen …') && $('dp-dialog')), 'Tresor löschen …');
      await confirmWith($, 'Alte Unterlagen', '„Alte Unterlagen“ löschen?');
      await until('deleted', () => textOf($('dp-toast')).includes('„Alte Unterlagen“ wurde gelöscht.'));
      assert.deepEqual((await a('GET', 'vaults')).json.vaults, []);
      assert.equal((await a('GET', `nodes/${v.nodeId}`)).status, 404);
      assert.deepEqual((await a('GET', 'trash')).json.items, [], 'not in the trash');
      await until('out of the vault', () => !textOf($('dp-crumbs')).includes('Alte Unterlagen') && textOf($('dp-nav')).includes('Noch kein Tresor'));
    } finally { w.stop(); }
  });
});

test('portal: a right click in the menu „Tresore“; no approved device left — the manager types „LÖSCHEN“', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const keys = new Map();
    const w = createWindow(portalHtml(), frameGc(host, ANNA, keys));
    const $ = (id) => w.document.getElementById(id);
    try {
      w.run();
      await openMine($);
      await makeInUi($, 'Ausweise');
      const v = (await a('GET', 'vaults')).json.vaults[0];
      // this browser's device goes (lost): no key anywhere
      const dev = v.myDevices[0].deviceId;
      assert.equal((await a('DELETE', `vaults/${v.id}/devices/${dev}`)).status, 200);
      const row = await until('the row', () => $('dp-nav').querySelectorAll('.dp-tree-row').find((r) => textOf(r).includes('Ausweise')));
      row.dispatchEvent({ type: 'contextmenu' });
      click(await until('the menu', () => byText($('dp-dialog'), 'span', 'Tresor löschen …') && $('dp-dialog')), 'Tresor löschen …');
      await until('the dialog', () => textOf($('dp-dialog')).includes('Kein Gerät ist mehr freigegeben'));
      assert.ok(textOf($('dp-dialog')).includes('Als Verwalter dieses Bereichs'));
      await confirmWith($, 'LÖSCHEN', 'Tresor löschen?');
      await until('deleted', () => textOf($('dp-toast')).includes('Der Tresor wurde gelöscht.'));
      assert.deepEqual((await a('GET', 'vaults')).json.vaults, []);
    } finally { w.stop(); }
  });
});

test('portal: a family vault without an approved device — a parent types „LÖSCHEN“ (1.36.0)', async () => {
  await withHost({}, async (host, c) => {
    // Anna made it in the family's area with her phone, the phone is gone: keyless
    const fam = await c.area(ANNA, 'family');
    const kp = await VC.generateDeviceKey();
    const raw = await VC.exportPublic(kp.publicKey);
    const id = VC.newVaultId();
    const tk = VC.newVaultKey();
    const rec = VC.newRecoveryKey();
    const rk = await VC.recoveryKeyPair(rec.key);
    const made = await c.as(ANNA)('POST', 'vaults', {
      id, parentId: fam.rootId, nameCipher: await VC.encryptName(tk, id, 1, 'Ausweise'), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(rec.key),
      recoveryWrap: await VC.wrapKey(tk, rk.publicRaw, id, 1), device: { publicKey: VC.b64u(raw), name: 'Pixel 8', platform: 'android' }, wrap: await VC.wrapKey(tk, raw, id, 1),
    });
    assert.equal(made.status, 200, JSON.stringify(made.json));
    assert.equal((await c.as(ANNA)('DELETE', `vaults/${id}/devices/${await VC.deviceId(raw)}`)).status, 200);
    // Marc (a parent of the family) in the portal
    const w = createWindow(portalHtml(MARC), frameGc(host, MARC, new Map()));
    const $ = (x) => w.document.getElementById(x);
    try {
      w.run();
      await until('the app', () => !$('dp-app').hidden && navItem($('dp-nav'), 'Meine Dateien'));
      const row = await until('the row', () => $('dp-nav').querySelectorAll('.dp-tree-row').find((r) => textOf(r).includes('Verschlüsselt')));
      row.dispatchEvent({ type: 'contextmenu' });
      click(await until('the menu', () => byText($('dp-dialog'), 'span', 'Tresor löschen …') && $('dp-dialog')), 'Tresor löschen …');
      await until('the dialog', () => textOf($('dp-dialog')).includes('Kein Gerät ist mehr freigegeben'));
      assert.ok(textOf($('dp-dialog')).includes('Als Elternteil der Familie'));
      assert.equal($('dp-dialog').querySelectorAll('textarea').length, 0, 'no recovery key asked');
      await confirmWith($, 'LÖSCHEN', 'Tresor löschen?');
      await until('deleted', () => textOf($('dp-toast')).includes('Der Tresor wurde gelöscht.'));
      assert.equal((await c.as(ANNA)('GET', `vaults/${id}`)).status, 404);
    } finally { w.stop(); }
  });
});

test('portal: folders „Nur auf diesem Gerät“ — „Noch nicht möglich“ with the folder and its device, nothing deleted', async () => {
  await withHost({ settings: { vault_local: true } }, async (host, c) => {
    const a = c.as(ANNA);
    const keys = new Map();
    const w = createWindow(portalHtml(), frameGc(host, ANNA, keys));
    const $ = (id) => w.document.getElementById(id);
    try {
      w.run();
      await openMine($);
      await makeInUi($, 'Privat');
      const v = (await a('GET', 'vaults')).json.vaults[0];
      // the browser's key opens the vault key (as the page does) — a folder, then it moves to this device
      const kp = [...keys.values()][0];
      const raw = await VC.exportPublic(kp.publicKey);
      const dev = await VC.deviceId(raw);
      const wrap = (await a('GET', `vaults/${v.id}/keys`, null, { deviceId: dev })).json.keys[0].wrap;
      const tk = await VC.unwrapKey(wrap, kp.privateKey, raw, v.id, 1);
      const sub = (await a('POST', 'nodes', { parentId: v.nodeId, encrypted: true, nameCipher: await VC.encryptName(tk, v.id, 1, 'Kontoauszüge'), keyVersion: 1 })).json.node;
      const s = await a('POST', `vaults/${v.id}/local`, { nodeId: sub.id, deviceId: dev });
      assert.equal(s.status, 200, JSON.stringify(s.json));
      const ch = (await a('POST', `vaults/${v.id}/challenge`, { deviceId: dev })).json.challenge;
      const proof = VC.b64u(await VC.hpkeOpen(kp.privateKey, raw, new TextEncoder().encode(`gcdrive-v1:local-proof:${v.id}:${dev}`), new Uint8Array(0), VC.unb64u(ch).subarray(1)));
      assert.equal((await a('POST', `vaults/${v.id}/local/${sub.id}/commit`, { deviceId: dev, proof, manifest: [] })).status, 200);
      navItem($('dp-nav'), 'Privat').click();
      await until('inside', () => textOf($('dp-crumbs')).includes('Privat'));
      navItem($('dp-tools'), 'Tresor-Menü').click();
      click(await until('the menu', () => byText($('dp-dialog'), 'span', 'Tresor löschen …') && $('dp-dialog')), 'Tresor löschen …');
      await until('refused', () => textOf($('dp-dialog')).includes('Noch nicht möglich'));
      const d = textOf($('dp-dialog'));
      for (const x of ['Kontoauszüge', 'nur auf Portal (Browser)', 'Hole diese Ordner zuerst zurück auf den Server']) assert.ok(d.includes(x), x);
      assert.equal((await a('GET', 'vaults')).json.vaults.length, 1, 'nothing deleted');
    } finally { w.stop(); }
  });
});

// 1.37.0: "Tresor löschen" from a browser that is not approved — a person with an approved device elsewhere types
// „LÖSCHEN“ (way 'member', no recovery key); a file deleted in a vault: „Endgültig löschen“, never the trash.
test('portal: a browser that is not approved — with an approved device elsewhere „LÖSCHEN“ suffices (1.37.0)', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const w1 = createWindow(portalHtml(), frameGc(host, ANNA, new Map()));
    const $1 = (id) => w1.document.getElementById(id);
    try {
      w1.run();
      await openMine($1);
      await makeInUi($1, 'Ausweise');
    } finally { w1.stop(); }
    const v = (await a('GET', 'vaults')).json.vaults[0];
    // another browser of Anna's (its own key store): not approved for the vault
    const w = createWindow(portalHtml(), frameGc(host, ANNA, new Map()));
    const $ = (id) => w.document.getElementById(id);
    try {
      w.run();
      await until('the app', () => !$('dp-app').hidden && navItem($('dp-nav'), 'Meine Dateien'));
      const row = await until('the row', () => $('dp-nav').querySelectorAll('.dp-tree-row').find((r) => textOf(r).includes('Verschlüsselt')));
      row.dispatchEvent({ type: 'contextmenu' });
      click(await until('the menu', () => byText($('dp-dialog'), 'span', 'Tresor löschen …') && $('dp-dialog')), 'Tresor löschen …');
      await until('the dialog', () => textOf($('dp-dialog')).includes('Weil eines deiner Geräte für ihn freigegeben ist'));
      assert.equal($('dp-dialog').querySelectorAll('textarea').length, 0, 'no recovery key asked');
      await confirmWith($, 'LÖSCHEN', 'Tresor löschen?');
      await until('deleted', () => textOf($('dp-toast')).includes('Der Tresor wurde gelöscht.'));
      assert.equal((await a('GET', `vaults/${v.id}`)).status, 404);
    } finally { w.stop(); }
  });
});

test('portal: a folder in a vault — „Endgültig löschen“ with the warning, gone at once, not in the trash (1.37.0)', async () => {
  await withHost({}, async (host, c) => {
    const a = c.as(ANNA);
    const keys = new Map();
    const w = createWindow(portalHtml(), frameGc(host, ANNA, keys));
    const $ = (id) => w.document.getElementById(id);
    try {
      w.run();
      await openMine($);
      await makeInUi($, 'Privat');
      const v = (await a('GET', 'vaults')).json.vaults[0];
      const kp = [...keys.values()][0];
      const raw = await VC.exportPublic(kp.publicKey);
      const dev = await VC.deviceId(raw);
      const wrap = (await a('GET', `vaults/${v.id}/keys`, null, { deviceId: dev })).json.keys[0].wrap;
      const tk = await VC.unwrapKey(wrap, kp.privateKey, raw, v.id, 1);
      const sub = (await a('POST', 'nodes', { parentId: v.nodeId, encrypted: true, nameCipher: await VC.encryptName(tk, v.id, 1, 'Kontoauszüge'), keyVersion: 1 })).json.node;
      navItem($('dp-nav'), 'Privat').click();
      await until('inside', () => textOf($('dp-crumbs')).includes('Privat'));
      const card = await until('the folder', () => $('dp-main').querySelectorAll('.dp-card').find((x) => textOf(x).includes('Kontoauszüge')));
      card.querySelector('.dp-more').click();
      await until('menu', () => byText($('dp-dialog'), 'span', 'Endgültig löschen'));
      assert.equal(byText($('dp-dialog'), 'span', 'In den Papierkorb'), undefined, 'no trash in a vault');
      byText($('dp-dialog'), 'span', 'Endgültig löschen').parentNode.click();
      await until('confirm', () => textOf($('dp-dialog')).includes('Endgültig löschen?'));
      const d = textOf($('dp-dialog'));
      for (const x of ['„Kontoauszüge“', 'sofort und unwiderruflich gelöscht', 'kommt nicht in den Papierkorb']) assert.ok(d.includes(x), x);
      assert.equal(d.includes('Tage'), false);
      $('dp-dialog').querySelectorAll('button').find((b) => b.className.includes('dp-btn-danger')).click();
      await until('deleted', () => textOf($('dp-toast')).includes('„Kontoauszüge“ wurde endgültig gelöscht.'));
      assert.equal((await a('GET', `nodes/${sub.id}`)).status, 404);
      assert.deepEqual((await a('GET', 'trash')).json.items, []);
    } finally { w.stop(); }
  });
});
