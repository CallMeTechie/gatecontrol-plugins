'use strict';

// The portal tab's pure parts (ui/logic.js, window.VaultLogic) — the same cases as gatecontrol-client-core's
// utils/vault tests where the rules are shared: entry JSON v1, 2FA codes (RFC 6238 vectors), the generator,
// imports of other password managers, the server's JSON and merging a sync page; plus the portal's own: list
// sections, drafts, the CSV export (read back by the importer), the Wi-Fi QR code (decoded again with jsQR); 1.2.0:
// the text of a scanned 2FA QR code (otpauth://totp, HOTP refused, Google Authenticator's export) and the bundled
// decoder reading pictures made with the bundled encoder.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadUi } = require('./load-ui');
const { qrPicture, blankPicture, migrationUri, bytesField, intField } = require('./qr-image');

const { L, N } = loadUi();
const VID = 'Vt9bJm0n2QwErTyUiOpAsD';
const V2 = 'Wt9bJm0n2QwErTyUiOpAsE';
const A = 'Aa1111111111111111111a';
const B = 'Bb2222222222222222222b';

function b32(ascii) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...Buffer.from(ascii)].map((x) => x.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{1,5}/g).map((g) => alphabet[parseInt(g.padEnd(5, '0'), 2)]).join('');
}

test('entry JSON v1: unknown keys kept, other versions and types refused, rows without secrets', () => {
  const e = L.normalizeEntry({ v: 1, type: 'login', title: 'X', fields: { username: 'u', future: 'f', empty: '', n: 5 }, urls: ['a.de', ' ', 3], later: { x: 1 } });
  assert.deepEqual(e.fields, { future: 'f', username: 'u' });
  assert.deepEqual(e.urls, ['a.de']);
  assert.deepEqual(L.normalizeEntry(JSON.parse(JSON.stringify(e))).later, { x: 1 });
  assert.equal(L.normalizeEntry({ v: 2, type: 'login' }), null);
  assert.equal(L.normalizeEntry({ v: 1, type: 'spaceship' }), null);
  assert.equal(L.normalizeEntry({ type: 'note', title: 'neu' }).v, 1);
  const proto = L.normalizeEntry(JSON.parse('{"v":1,"type":"note","title":"p","__proto__":{"polluted":1}}'));
  assert.equal({}.polluted, undefined);
  assert.deepEqual(proto.__proto__, { polluted: 1 }, 'kept as a plain key, not the prototype');
  const d = L.normalizeEntry({ type: 'login', title: 'Bank', urls: ['https://www.bank.de/login'], fields: { username: 'anna', password: 'geheim' }, custom: [{ name: 'PIN', value: '1234', secret: true }] });
  const row = L.entrySummary({ id: A, vaultId: VID, rev: 2, trashed: false, data: d });
  assert.equal(row.sub, 'anna · bank.de');
  assert.ok(!JSON.stringify(row).includes('geheim') && !JSON.stringify(row).includes('1234'));
  assert.equal(L.entrySubtitle(L.normalizeEntry({ type: 'card', title: 'Visa', fields: { number: '4111 1111 1111 1234' } })), '•••• 1234');
  assert.equal(L.entrySubtitle(L.normalizeEntry({ type: 'wifi', title: 'WLAN', fields: { ssid: 'Backes-5G', security: 'WPA3', password: 'x' } })), 'Backes-5G · WPA3');
});

test('TOTP: RFC 6238 appendix B for SHA1, SHA256, SHA512; bare secrets; labels', () => {
  const s1 = b32('12345678901234567890');
  const s256 = b32('12345678901234567890123456789012');
  const s512 = b32('1234567890123456789012345678901234567890123456789012345678901234');
  const cases = [
    [59, ['94287082', '46119246', '90693936']],
    [1111111109, ['07081804', '68084774', '25091201']],
    [1111111111, ['14050471', '67062674', '99943326']],
    [1234567890, ['89005924', '91819424', '93441116']],
    [2000000000, ['69279037', '90698825', '38618901']],
    [20000000000, ['65353130', '77737706', '47863826']],
  ];
  for (const [t, want] of cases) {
    assert.equal(L.totpCode(L.parseTotp(`otpauth://totp/x?secret=${s1}&digits=8`), t * 1000).code, want[0], `SHA1 ${t}`);
    assert.equal(L.totpCode(L.parseTotp(`otpauth://totp/x?secret=${s256}&digits=8&algorithm=SHA256`), t * 1000).code, want[1], `SHA256 ${t}`);
    assert.equal(L.totpCode(L.parseTotp(`otpauth://totp/x?secret=${s512}&digits=8&algorithm=sha512`), t * 1000).code, want[2], `SHA512 ${t}`);
  }
  const plain = L.parseTotp(s1.toLowerCase().match(/.{1,4}/g).join(' '));
  const c = L.totpCode(plain, 59000);
  assert.deepEqual([c.code, c.secondsLeft], ['287082', 1]);
  assert.equal(L.prettyCode('482913'), '482 913');
  assert.equal(L.parseTotp(`otpauth://hotp/x?secret=${s1}`), null);
  assert.equal(L.parseTotp('not base32 !'), null);
  assert.equal(L.totpLabel(`otpauth://totp/Sparkasse:marc?secret=${s1}&issuer=Sparkasse`), 'Sparkasse');
  assert.equal(L.totpLabel(`otpauth://totp/GitHub%3Amarc?secret=${s1}`), 'GitHub');
});

test('generator and strength: classes, look-alikes, words; the master password rule', () => {
  for (let i = 0; i < 50; i++) {
    const p = L.generatePassword({ length: 20 });
    assert.equal(p.length, 20);
    assert.ok(/[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p), p);
    const q = L.generatePassword({ length: 12, symbols: false, avoidAmbiguous: true });
    assert.ok(!/[l1IO0]/.test(q) && /^[A-Za-z0-9]{12}$/.test(q), q);
  }
  assert.equal(L.generatePassword({ length: 200 }).length, 64);
  const w = L.generatePassword({ words: true, wordCount: 4 });
  assert.equal(w.split('-').length, 4);
  assert.ok(/\d/.test(w));
  assert.equal(L.passwordStrength('Passw0rd!'), 'weak');
  assert.equal(L.passwordStrength('Sonnenblume-Kanu-Turm-47'), 'very_strong');
  assert.deepEqual(L.masterCheck('kurz', ''), { ok: false, hint: 'pw_rule' });
  assert.deepEqual(L.masterCheck('Sonnenblume-Kanu-Turm-47', 'x'), { ok: false, hint: 'pw_mismatch' });
  assert.deepEqual(L.masterCheck('Sonnenblume-Kanu-Turm-47', 'Sonnenblume-Kanu-Turm-47'), { ok: true, hint: 'pw_match' });
  const seen = new Set();
  for (let i = 0; i < 2000; i++) seen.add(L.randomInt(7));
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5, 6]);
});

test('import: Bitwarden JSON, Chrome / Bitwarden / Firefox / KeePass / 1Password CSV, duplicates', () => {
  const json = JSON.stringify({ encrypted: false, items: [
    { type: 1, name: 'GitHub', favorite: true, notes: 'n', login: { username: 'me', password: 'pw', totp: 'JBSWY3DPEHPK3PXP', uris: [{ uri: 'https://github.com' }, { uri: 'androidapp://com.github.android' }] }, fields: [{ name: 'PIN', value: '1234', type: 1 }] },
    { type: 2, name: 'Notiz', notes: 'Text' },
    { type: 3, name: 'Visa', card: { cardholderName: 'M B', number: '4111', expMonth: '3', expYear: '2029', code: '123' } },
    { type: 4, name: 'Ich', identity: { firstName: 'Marc', lastName: 'B', email: 'm@b.de', address1: 'Weg 1', postalCode: '12345', city: 'Ort' } },
    { type: 5, name: 'SSH' },
    { type: 1, name: '', login: { uris: [{ uri: 'https://shop.example.com/x' }] } },
  ] });
  const r = L.parseImport('\uFEFF' + json);
  assert.deepEqual([r.ok, r.source, r.entries.length], [true, 'Bitwarden', 6]);
  assert.deepEqual(r.entries[0].apps, ['com.github.android']);
  assert.ok(r.entries[0].fav && r.entries[0].custom[0].secret);
  assert.equal(r.entries[2].fields.expiry, '03/29');
  assert.equal(r.entries[3].fields.address, 'Weg 1, 12345 Ort');
  assert.deepEqual([r.entries[4].type, r.entries[4].title, r.entries[4].fields], ['apikey', 'SSH', { preset: 'ssh' }], '1.6.0: an SSH key (type 5) is an API key');
  assert.equal(r.entries[5].title, 'shop.example.com');
  assert.deepEqual(L.importCounts(r.entries), { total: 6, logins: 2, withTotp: 1, notes: 1, cards: 1, apikeys: 1 });
  assert.deepEqual(L.parseImport('{"encrypted":true,"data":"x"}'), { ok: false, code: 'encrypted' });
  assert.deepEqual(L.parseImport('{broken'), { ok: false, code: 'unknown' });

  const chrome = L.parseImport('name,url,username,password,note\r\nBank,https://bank.de,anna,"p,w""x","zwei\nZeilen"\r\n,https://shop.example.com/login,bob,secret,\n');
  assert.equal(chrome.source, 'Chrome / Edge');
  assert.equal(chrome.entries[0].fields.password, 'p,w"x');
  assert.equal(chrome.entries[0].notes, 'zwei\nZeilen');
  assert.deepEqual(L.duplicateFlags([...chrome.entries, chrome.entries[1]], [chrome.entries[0]]), [true, false, true]);
  assert.deepEqual(L.parseImport('just,some\ncsv,file'), { ok: false, code: 'unknown' });
  const bw = L.parseImport('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,1,login,Mail,,,0,https://mail.de,me,pw,JBSWY3DPEHPK3PXP\n,,note,Zettel,Inhalt,,0,,,,\n');
  assert.equal(bw.source, 'Bitwarden');
  assert.deepEqual(bw.entries.map((e) => [e.type, e.title, e.fav === true]), [['login', 'Mail', true], ['note', 'Zettel', false]]);
  assert.equal(L.parseImport('url,username,password,httpRealm,formActionOrigin,guid\nhttps://a.de,u,p,,,{x}\n').source, 'Firefox');
  assert.equal(L.parseImport('"Group","Title","Username","Password","URL","Notes"\n"Root","A","u","p","https://a.de",""\n').source, 'KeePass');
  assert.equal(L.parseImport('Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nA,https://a.de,u,p,,,,,\n').source, '1Password');
  assert.equal(L.parseImport('Title;Username;Password;URL\nA;u;p;https://a.de\n').entries[0].fields.username, 'u');
});

test('export: CSV with BOM and CRLF, quoted; the importer reads its logins and notes back', () => {
  const list = [
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'login', title: 'Bank "Süd"', fav: true, urls: ['https://bank.de', 'https://app.bank.de'], fields: { username: 'anna', password: ' p,w;x ', totp: 'JBSWY3DPEHPK3PXP' }, notes: 'zwei\nZeilen', custom: [{ name: 'PIN', value: '1234', secret: true }] }) },
    { vaultName: 'Familie', data: L.normalizeEntry({ type: 'note', title: 'Zettel', notes: 'Inhalt' }) },
    { vaultName: 'Familie', data: L.normalizeEntry({ type: 'wifi', title: 'WLAN', fields: { ssid: 'Backes-5G', password: 'geheim', security: 'WPA2' } }) },
  ];
  const csv = L.exportCsv(list);
  assert.ok(csv.startsWith('\uFEFFvault,type,title,favorite,url,username,password,totp,notes,fields\r\n'));
  const rows = L.csvRows(csv.slice(1));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[1].slice(0, 8), ['Persönlich', 'login', 'Bank "Süd"', '1', 'https://bank.de', 'anna', ' p,w;x ', 'JBSWY3DPEHPK3PXP']);
  assert.equal(rows[1][9], 'url: https://app.bank.de\nPIN: 1234');
  assert.equal(rows[3][9], 'security: WPA2\nssid: Backes-5G');
  assert.equal(rows[3][6], 'geheim', 'a Wi-Fi password in the password column');
  const back = L.parseImport(csv);
  assert.equal(back.ok, true);
  assert.deepEqual(back.entries[0].fields, { password: ' p,w;x ', totp: 'JBSWY3DPEHPK3PXP', username: 'anna' });
  assert.equal(back.entries[0].fav, true);
  assert.deepEqual([back.entries[1].type, back.entries[1].title, back.entries[1].notes], ['note', 'Zettel', 'Inhalt']);
});

test('server JSON: invalid shapes are dropped; a sync page merges (tombstones, gone vaults, older copies)', () => {
  const vault = (id, o) => ({ id, kind: 'shared', ownerId: 2, nameEnc: 'AAAA', role: 'write', keyRev: 1, sealedKey: 'BBBB', members: [{ userId: 2, name: 'Anna', role: 'manage' }], ...o });
  const item = (id, o) => ({ id, vaultId: VID, rev: 1, keyRev: 1, blob: 'CCCC', state: 'live', seq: 1, ...o });
  assert.equal(L.parseVault(vault('short')), null);
  assert.equal(L.parseVault(vault(VID, { role: 'owner' })), null);
  assert.equal(L.parseVault(vault(VID, { pending: { keyRev: 'x' } })), null);
  assert.equal(L.wantedKeyRev(L.parseVault(vault(VID, { pending: { keyRev: 2, sealedKey: 'DDDD' } }))), 2);
  assert.equal(L.parseItem(item(A, { blob: null })), null);
  assert.equal(L.parseItem(item(A, { blob: null, state: 'purged' })).blob, null);
  assert.equal(L.parseSync({ vaults: [], seq: 'x', next: 1 }), null);
  let s = L.emptyState();
  s = L.mergePage(s, L.parseSync({ seq: 5, next: 5, vaults: [vault(VID)], items: [item(A, { seq: 3 }), item(B, { seq: 4 })], account: null }));
  s.seq = 5;
  assert.deepEqual([...s.items.keys()], [A, B]);
  s = L.mergePage(s, L.parseSync({ seq: 7, next: 7, vaults: [vault(VID), vault(V2)], items: [item(A, { seq: 6, state: 'purged', blob: null }), item(B, { seq: 2, rev: 1 })] }));
  assert.deepEqual([...s.items.keys()], [B]);
  assert.deepEqual(s.fresh, [V2], 'a vault shared since: fetch its entries');
  const before = s.items.get(B);
  s = L.putItem(s, { ...before, seq: 1, rev: 9 });
  assert.equal(s.items.get(B).rev, 1, 'an older answer never wins');
  s = L.savedItem(s, { id: B, vaultId: VID, blob: 'EEEE', keyRev: 2, baseRev: 1 }, { rev: 2, seq: 9 }, { device: 'Portal' });
  assert.deepEqual([s.items.get(B).rev, s.items.get(B).keyRev, s.items.get(B).device], [2, 2, 'Portal']);
  s = L.mergePage(s, L.parseSync({ seq: 9, next: 9, vaults: [vault(V2)], items: [] }));
  assert.equal(s.items.size, 0, 'a vault missing from the list is gone with its entries');
  assert.equal(L.dropVault(L.putVault(s, L.parseVault(vault(VID))), VID).vaults.length, 1);
  const batches = L.batches(Array.from({ length: 250 }, (_, i) => ({ id: `id${String(i).padStart(14, '0')}`, vaultId: VID, blob: 'x'.repeat(100) })));
  assert.deepEqual(batches.map((b) => b.length), [100, 100, 50]);
  assert.equal(L.batches([{ id: A, vaultId: VID, blob: 'x'.repeat(30000) }, { id: B, vaultId: VID, blob: 'x'.repeat(30000) }]).length, 2, '≤ 48 KB a request');
  assert.equal(L.failureCode({ status: 409, data: { ok: false, code: 'stale_key' } }), 'stale_key');
  assert.equal(L.failureCode(new Error('network error')), 'network');
  assert.equal(L.failureCode({ status: 0 }), 'network');
});

test('page helpers: sections, search, drafts, safe links, waiting times, candidates', () => {
  const rows = [
    { id: A, vaultId: VID, title: 'Bahn.de', subtitle: 'marc', username: 'marc', host: 'bahn.de', urls: [], fav: true, trashed: false },
    { id: B, vaultId: V2, title: 'Überweisung', subtitle: '', username: '', host: null, urls: [], fav: false, trashed: false },
    { id: 'Cc3333333333333333333c', vaultId: VID, title: 'Alt', subtitle: '', username: '', host: null, urls: [], fav: false, trashed: true },
  ];
  assert.deepEqual(L.listSections(rows, { vaultId: 'all' }).map((s) => [s.key, s.items.length]), [['favorites', 1], ['all', 2]]);
  assert.deepEqual(L.listSections(rows, { vaultId: 'all', query: 'uberw' }).map((s) => [s.key, s.items.map((x) => x.id)]), [['all', [B]]], 'umlauts folded');
  assert.deepEqual(L.listSections(rows, { vaultId: V2 })[0].items.map((x) => x.id), [B]);
  assert.deepEqual(L.listSections(rows, { vaultId: 'trash' }), [{ key: 'trash', items: [rows[2]] }]);
  assert.deepEqual(L.listSections(rows, { vaultId: 'favorites' })[0].items.map((x) => x.id), [A]);
  const entry = { id: A, vaultId: VID, data: L.normalizeEntry({ type: 'login', title: 'X', urls: ['a.de'], fields: { username: 'u' }, future: { k: 1 } }) };
  const d = L.draftFrom(entry);
  assert.deepEqual(d.extra, { future: { k: 1 } });
  d.fields.password = 'neu';
  d.custom.push({ name: '', value: '', secret: false });
  const out = L.draftToData(d);
  assert.deepEqual(out.fields, { password: 'neu', username: 'u' });
  assert.deepEqual(out.custom, []);
  assert.deepEqual(out.future, { k: 1 }, 'unknown keys of other apps stay');
  assert.ok(L.draftChanged(d, L.draftFrom(entry)));
  assert.equal(L.draftError({ ...L.emptyDraft('login', VID), title: ' ' }), 'edit.title_required');
  assert.equal(L.draftError({ ...L.emptyDraft('totp', VID), title: 'x', fields: { totp: 'not base32 !' } }), 'totp.invalid');
  assert.equal(L.draftError({ ...L.emptyDraft('note', VID), title: 'x' }), null);
  assert.equal(L.openableUrl('bank.de/login'), 'https://bank.de/login');
  assert.equal(L.openableUrl('javascript:alert(1)'), null);
  assert.equal(L.openableUrl('nas.local:5000'), 'https://nas.local:5000');
  assert.deepEqual(L.waitParts(168), { key: 'em.days', count: 7 });
  assert.deepEqual(L.waitParts(36), { key: 'em.hours', count: 36 });
  assert.deepEqual(L.remaining(new Date(Date.now() + 61 * 60000 + 30000).toISOString()), { hours: 1, minutes: 1 });
  assert.deepEqual(L.candidates([{ id: 3, name: 'Oma', publicKey: null }, { id: 4, name: 'Lena', publicKey: 'k' }, { id: 2, name: 'Anna', publicKey: 'k' }], [{ userId: 2 }]).map((p) => p.id), [4, 3]);
  assert.equal(L.letter(' 1Password'), '1');
  assert.equal(L.letter('ärger'), 'Ä');
  assert.ok(L.tone('Bahn.de') >= 0 && L.tone('Bahn.de') < 5);
  assert.deepEqual(L.recoveryGroups('ab12-cd34 ef56'), ['AB12', 'CD34', 'EF56']);
});

test('Wi-Fi QR code: the WIFI: text escapes; the matrix decodes back (jsQR)', () => {
  const d = L.normalizeEntry({ type: 'wifi', title: 'WLAN', fields: { ssid: 'Backes;5G', password: 'ge"heim:\\', security: 'WPA2/WPA3' } });
  assert.equal(L.wifiQrText(d), 'WIFI:T:WPA;S:Backes\\;5G;P:ge\\"heim\\:\\\\;;');
  assert.equal(L.wifiQrText(L.normalizeEntry({ type: 'wifi', title: 'Gast', fields: { ssid: 'Gast' } })), 'WIFI:T:nopass;S:Gast;;');
  assert.equal(L.wifiQrText(L.normalizeEntry({ type: 'wifi', title: 'x', fields: { ssid: 'S', password: 'p', security: 'WPA3' } })), 'WIFI:T:SAE;S:S;P:p;;');
  assert.equal(L.wifiQrText(L.normalizeEntry({ type: 'wifi', title: 'x', fields: { password: 'p' } })), null);
  const text = L.wifiQrText(L.normalizeEntry({ type: 'wifi', title: 'WLAN', fields: { ssid: 'Backes-5G Grüße', password: 'Korrekt Pferd Batterie', security: 'WPA2' } }));
  const m = L.qrMatrix(text);
  assert.ok(m && m.size >= 21 && m.data.length === m.size && m.data[0].length === m.size);
  // the finder pattern in the top left corner
  assert.deepEqual(m.data[0].slice(0, 7), [true, true, true, true, true, true, true]);
  assert.deepEqual(m.data[1].slice(0, 7), [true, false, false, false, false, false, true]);
  const pic = qrPicture(N, text);
  const got = N.qrDecode(pic.data, pic.width, pic.height);
  assert.ok(got, 'decodes');
  assert.equal(got.data, text);
});

test('2FA QR code (1.2.0): otpauth://totp taken with title and account; HOTP, other links and other codes refused', () => {
  const s = 'JBSWY3DPEHPK3PXP';
  const uri = `otpauth://totp/ACME%20Corp:anna%40example.org?secret=${s}&issuer=ACME%20Corp&algorithm=SHA256&digits=8&period=60`;
  assert.deepEqual(L.qrTotp(uri), { kind: 'totp', uri, title: 'ACME Corp', account: 'anna@example.org' });
  assert.deepEqual(L.qrTotp(`  otpauth://totp/GitHub:marc?secret=${s}\n`), { kind: 'totp', uri: `otpauth://totp/GitHub:marc?secret=${s}`, title: 'GitHub', account: 'marc' });
  assert.deepEqual(L.qrTotp(`OTPAUTH://TOTP/marc?secret=${s}`), { kind: 'totp', uri: `OTPAUTH://TOTP/marc?secret=${s}`, title: 'marc', account: 'marc' });
  assert.deepEqual(L.qrTotp(`otpauth://totp/?secret=${s}&issuer=Bank`), { kind: 'totp', uri: `otpauth://totp/?secret=${s}&issuer=Bank`, title: 'Bank', account: null });
  const code = (t) => L.qrTotp(t).code;
  assert.equal(code(`otpauth://hotp/ACME:anna?secret=${s}&counter=0`), 'hotp');
  assert.equal(code(`otpauth://HOTP?secret=${s}`), 'hotp');
  assert.equal(code('otpauth://totp/x?secret=not!base32'), 'invalid');
  assert.equal(code('otpauth://totp/x'), 'invalid', 'no secret');
  assert.equal(code(`otpauth://totp/x?secret=${s}&algorithm=MD5`), 'invalid');
  assert.equal(code(`otpauth://steam/x?secret=${s}`), 'invalid');
  assert.equal(code(`otpauth://totpx/x?secret=${s}`), 'invalid');
  assert.equal(code(`otpauth://totp/a\u0000b?secret=${s}`), 'invalid', 'control characters');
  assert.equal(code(`otpauth://totp/${'a'.repeat(2100)}?secret=${s}`), 'invalid', 'too long');
  for (const other of ['https://example.org', 'WIFI:T:WPA;S:x;P:y;;', s, '', null]) assert.equal(code(other), 'not_2fa', String(other));
  assert.equal(L.totpAccount(`otpauth://totp/GitHub%3Amarc?secret=${s}`), 'marc');
  assert.equal(L.totpAccount('https://x'), null);
  // base32 both ways
  for (const n of [1, 5, 10, 16, 20, 33]) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
    assert.deepEqual([...L.base32Decode(L.base32Encode(bytes))], [...bytes], `${n} bytes`);
  }
  assert.equal(L.base32Encode(Buffer.from('12345678901234567890')), b32('12345678901234567890'));
});

test('2FA QR code (1.2.0): Google Authenticator export — entries to pick from, HOTP / MD5 marked, broken data refused', () => {
  const secret = Buffer.from('12345678901234567890');
  const r = L.qrTotp(migrationUri([
    { secret, name: 'anna@example.org', issuer: 'ACME', algorithm: 1, digits: 1, type: 2 },
    { secret, name: 'GitHub:marc', algorithm: 2, digits: 2, type: 2 },
    { secret, name: 'Bank: Lena', issuer: 'Bank', type: 1, counter: 5 },
    { secret, name: 'Alt', issuer: 'Old', algorithm: 4 },
    { secret, name: 'Grüße', issuer: '', algorithm: 0, digits: 0, type: 0 },
  ], { batchSize: 3, batchIndex: 1 }));
  assert.equal(r.kind, 'migration');
  assert.deepEqual([r.batchIndex, r.batchSize], [1, 3]);
  const s = b32('12345678901234567890');
  assert.deepEqual(r.entries, [
    { title: 'ACME', issuer: 'ACME', account: 'anna@example.org', uri: `otpauth://totp/ACME:anna%40example.org?secret=${s}&issuer=ACME`, code: null },
    { title: 'GitHub', issuer: 'GitHub', account: 'marc', uri: `otpauth://totp/GitHub:marc?secret=${s}&issuer=GitHub&algorithm=SHA256&digits=8`, code: null },
    { title: 'Bank', issuer: 'Bank', account: 'Lena', uri: null, code: 'hotp' },
    { title: 'Old', issuer: 'Old', account: 'Alt', uri: null, code: 'invalid' },
    { title: 'Grüße', issuer: null, account: 'Grüße', uri: `otpauth://totp/Gr%C3%BC%C3%9Fe?secret=${s}`, code: null },
  ]);
  // each link is a valid 2FA key with the right code (RFC 6238 SHA1 at T=59)
  const first = L.qrTotp(r.entries[0].uri);
  assert.deepEqual([first.kind, first.title, first.account], ['totp', 'ACME', 'anna@example.org']);
  assert.equal(L.totpCode(L.parseTotp(r.entries[0].uri), 59000).code, '287082');
  assert.equal(L.parseTotp(r.entries[1].uri).digits, 8);
  // '+' / '/' of base64 not percent-encoded; URL-safe alphabet
  const raw = decodeURIComponent(migrationUri([{ secret: Buffer.from([0xfb, 0xff, 0xfe, 0x01]), name: 'x' }]).split('data=')[1]);
  assert.match(raw, /[+/]/);
  assert.equal(L.qrTotp('otpauth-migration://offline?data=' + raw).entries[0].uri, 'otpauth://totp/x?secret=7P774AI');
  assert.equal(L.qrTotp('otpauth-migration://offline?data=' + raw.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')).kind, 'migration');
  // unknown fields (also fixed64 / fixed32) are skipped
  const withExtra = migrationUri([{ secret, name: 'a', issuer: 'b' }], { extra: [...intField(9, 7), 0x51, 1, 2, 3, 4, 5, 6, 7, 8, 0x6d, 1, 2, 3, 4, ...bytesField(10, [1, 2])] });
  assert.equal(L.qrTotp(withExtra).entries.length, 1);
  const code = (t) => L.qrTotp(t).code;
  assert.equal(code('otpauth-migration://offline?data='), 'invalid');
  assert.equal(code('otpauth-migration://offline?data=%%%'), 'invalid');
  assert.equal(code('otpauth-migration://offline?data=' + Buffer.from([0x0a, 0x50, 1, 2]).toString('base64')), 'invalid', 'length past the end');
  assert.equal(code('otpauth-migration://offline?data=' + Buffer.from([0x0b]).toString('base64')), 'invalid', 'wire type 3');
  assert.equal(code('otpauth-migration://offline?data=' + Buffer.from(intField(2, 1)).toString('base64')), 'invalid', 'no entries');
  assert.equal(code('otpauth-migration://online?data=' + Buffer.from(intField(2, 1)).toString('base64')), 'invalid');
  const unusable = L.qrTotp(migrationUri([{ secret: Buffer.alloc(0), name: 'a' }]));
  assert.deepEqual([unusable.kind, unusable.entries[0].code], ['migration', 'invalid'], 'shown in the list, not usable');
  const many = Array.from({ length: 101 }, (_, i) => ({ secret: Buffer.from([i + 1]), name: 'n' + i }));
  assert.equal(code(migrationUri(many)), 'too_big');
  assert.equal(code('otpauth-migration://offline?data=' + 'A'.repeat(9000)), 'too_big');
});

test('2FA QR code (1.2.0): pictures made with the bundled encoder (uqr) decode with the bundled decoder (jsQR)', () => {
  const texts = [
    'otpauth://totp/ACME:anna%40example.org?secret=JBSWY3DPEHPK3PXP&issuer=ACME',
    migrationUri([{ secret: Buffer.from('12345678901234567890'), name: 'anna', issuer: 'ACME' }, { secret: Buffer.from('abc'), name: 'b', type: 1 }]),
  ];
  for (const t of texts) {
    for (const o of [{}, { scale: 2 }, { scale: 7, border: 10 }, { invert: true }]) {
      const pic = qrPicture(N, t, o);
      const got = N.qrDecode(pic.data, pic.width, pic.height, { inversionAttempts: 'attemptBoth' });
      assert.ok(got, `decodes ${JSON.stringify(o)}`);
      assert.equal(got.data, t);
    }
  }
  const mig = qrPicture(N, texts[1]);
  const r = L.qrTotp(N.qrDecode(mig.data, mig.width, mig.height).data);
  assert.deepEqual(r.entries.map((e) => [e.title, e.code]), [['ACME', null], ['b', 'hotp']]);
  const blank = blankPicture();
  assert.equal(N.qrDecode(blank.data, blank.width, blank.height, { inversionAttempts: 'attemptBoth' }), null);
  // inverted pictures only with attemptBoth (the camera reads 'dontInvert' for speed)
  const inv = qrPicture(N, texts[0], { invert: true });
  assert.equal(N.qrDecode(inv.data, inv.width, inv.height, { inversionAttempts: 'dontInvert' }), null);
});

test('export: spreadsheet formulas are defused (\'), passwords and 2FA keys stay as they are; the importer undoes it', () => {
  const d = L.normalizeEntry({ type: 'login', title: '=HYPERLINK("http://x","klick")', urls: ['@evil'], fields: { username: '+49 170 1234', password: '=1+1', totp: '-JBSWY3DPEHPK3PXP' }, notes: '-minus', custom: [{ name: 'x', value: 'y' }] });
  const csv = L.exportCsv([{ vaultName: '=Familie', data: d }, { vaultName: 'Tab', data: L.normalizeEntry({ type: 'note', title: '\tTab', notes: '\rCR' }) }]);
  const rows = L.csvRows(csv.slice(1));
  assert.deepEqual(rows[1].slice(0, 9), ["'=Familie", 'login', '\'=HYPERLINK("http://x","klick")', '', "'@evil", "'+49 170 1234", '=1+1', '-JBSWY3DPEHPK3PXP', "'-minus"]);
  assert.equal(rows[2][2], "'\tTab");
  for (const r of rows.slice(1)) {
    r.forEach((cell, i) => {
      if (L.EXPORT_VERBATIM.includes(L.EXPORT_COLUMNS[i])) return;
      assert.ok(!/^[=+\-@\t\r]/.test(cell), `${L.EXPORT_COLUMNS[i]}: ${JSON.stringify(cell)}`);
    });
  }
  const back = L.parseImport(csv);
  assert.equal(back.source, 'Vault');
  assert.deepEqual([back.entries[0].title, back.entries[0].urls[0], back.entries[0].notes], ['=HYPERLINK("http://x","klick")', '@evil', '-minus']);
  assert.deepEqual(back.entries[0].fields, { password: '=1+1', totp: '-JBSWY3DPEHPK3PXP', username: '+49 170 1234' });
  assert.equal(back.entries[1].title, '\tTab', 'the escape is gone, the title exactly as it was (1.6.0: like client-core)');
  // another program's CSV is read as it is
  assert.equal(L.parseImport("name,url,username,password,note\n'=x,https://a.de,u,p,\n").entries[0].title, "'=x");
});

test('„Passt zu“ (1.5.0): match "exact" kept, "domain" not written, another value kept; drafts; Bitwarden host / exact', () => {
  const base = { type: 'login', title: 'NAS', urls: ['https://nas.example.test:5001/'] };
  assert.equal(L.normalizeEntry({ ...base, match: 'exact' }).match, 'exact');
  assert.equal('match' in L.normalizeEntry({ ...base, match: 'domain' }), false, 'the default is not written');
  assert.equal('match' in L.normalizeEntry(base), false);
  assert.equal(L.normalizeEntry({ ...base, match: 'starts' }).match, 'starts', 'a later version\'s value stays');
  // drafts: exact round trip, back to the default removes the key, an unknown value survives an edit
  const ex = L.draftFrom({ id: A, vaultId: VID, data: L.normalizeEntry({ ...base, match: 'exact' }) });
  assert.equal(ex.match, 'exact');
  assert.deepEqual(ex.extra, {}, 'match is a known key, not an extra');
  assert.equal(L.draftToData(ex).match, 'exact');
  ex.match = null;
  assert.equal('match' in L.draftToData(ex), false, 'back to „Ganzer Domain“: the key goes');
  const later = L.draftFrom({ id: A, vaultId: VID, data: L.normalizeEntry({ ...base, match: 'starts' }) });
  later.title = 'NAS 2';
  assert.equal(L.draftToData(later).match, 'starts');
  assert.equal('match' in L.draftToData(L.emptyDraft('login', VID)), false);
  assert.ok(L.draftChanged(ex, L.draftFrom({ id: A, vaultId: VID, data: L.normalizeEntry({ ...base, match: 'exact' }) })));
  // which entries fit a page, and in which order
  const nas = L.normalizeEntry({ type: 'login', title: 'NAS', urls: ['https://nas.example.test:5001'], match: 'exact' });
  const cloud = L.normalizeEntry({ type: 'login', title: 'Cloud', urls: ['cloud.example.test'] });
  const root = L.normalizeEntry({ type: 'login', title: 'Root', urls: ['https://example.test'] });
  const www = L.normalizeEntry({ type: 'login', title: 'WWW', urls: ['https://www.example.test'], match: 'exact' });
  const odd = L.normalizeEntry({ type: 'login', title: 'Odd', urls: ['https://other.example.test'], match: 'starts' });
  const app = L.normalizeEntry({ type: 'login', title: 'App', urls: ['androidapp://test.example.app'], apps: ['test.example.app'] });
  assert.equal(L.exactHost('HTTPS://user@NAS.Example.Test.:5001/x?y#z'), 'nas.example.test');
  assert.equal(L.exactHost('https://www.example.test'), 'www.example.test', '"www." is not dropped');
  assert.equal(L.pageMatch(nas, 'https://nas.example.test/login'), 'host', 'no port, no case');
  assert.equal(L.pageMatch(nas, 'https://NAS.example.test.'), 'host', 'trailing dot');
  assert.equal(L.pageMatch(nas, 'https://cloud.example.test'), null, 'exact: not on another host of the domain');
  assert.equal(L.pageMatch(www, 'https://example.test'), null, 'exact: www. is another host');
  assert.equal(L.pageMatch(cloud, 'https://nas.example.test'), 'domain');
  assert.equal(L.pageMatch(odd, 'https://nas.example.test'), 'domain', 'another value counts as domain');
  assert.equal(L.pageMatch(cloud, 'https://example.org'), null);
  assert.equal(L.pageMatch(app, 'https://example.test'), null, 'app links are no web addresses');
  const list = [cloud, root, nas, www, odd, app].map((data, i) => ({ id: String(i), data }));
  assert.deepEqual(L.forPage(list, 'https://nas.example.test').map((x) => x.data.title), ['NAS', 'Cloud', 'Root', 'Odd'], 'host first, then domain in the given order');
  assert.deepEqual(L.forPage(list, 'https://example.test').map((x) => x.data.title), ['Root', 'Cloud', 'Odd']);
  assert.deepEqual(L.forPage([cloud, nas], 'nas.example.test').map((x) => x.title), ['NAS', 'Cloud'], 'plain data too');
  // Bitwarden: 1 (host) and 3 (exact) → "exact"; 0 (domain), null, mixed → the default
  const bw = (uris) => L.parseImport(JSON.stringify({ items: [{ type: 1, name: 'x', login: { uris } }] })).entries[0];
  assert.equal(bw([{ uri: 'https://nas.example.test', match: 1 }]).match, 'exact');
  assert.equal(bw([{ uri: 'https://nas.example.test/a', match: 3 }, { uri: 'androidapp://test.example.app', match: null }]).match, 'exact');
  assert.equal('match' in bw([{ uri: 'https://nas.example.test', match: 0 }]), false);
  assert.equal('match' in bw([{ uri: 'https://nas.example.test', match: null }]), false);
  assert.equal('match' in bw([{ uri: 'https://nas.example.test', match: 3 }, { uri: 'https://cloud.example.test', match: 0 }]), false, 'mixed: the whole domain');
});

// ── 1.6.0: API keys / secrets (type "apikey") — the same cases as client-core's test/vault-apikey.test.js ──
// No real key anywhere: every key-shaped value is built at run time from random characters.

const nodeCrypto = require('node:crypto');
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const rnd = (n, set = ALNUM) => Array.from({ length: n }, () => set[nodeCrypto.randomInt(set.length)]).join('');
const join = (...parts) => parts.join('');
const fake = {
  ghClassic: () => join('gh', 'p_', rnd(36)),
  ghFine: () => join('github', '_pat_', rnd(22), '_', rnd(59)),
  ghOauth: () => join('gh', 'o_', rnd(36)),
  awsId: () => join('AK', 'IA', rnd(16, UPPER)),
  awsTemp: () => join('AS', 'IA', rnd(16, UPPER)),
  stripeLive: () => join('sk', '_live_', rnd(24)),
  stripeTest: () => join('sk', '_test_', rnd(24)),
  gitlab: () => join('gl', 'pat-', rnd(20)),
  slackBot: () => join('xo', 'xb-', rnd(12, '0123456789'), '-', rnd(24)),
  slackUser: () => join('xo', 'xp-', rnd(12, '0123456789'), '-', rnd(24)),
  pem: (label) => join('-----', 'BEGIN ', label, '-----\n', rnd(64), '\n-----', 'END ', label, '-----'),
  sshPub: () => join('ssh-', 'ed25519 ', rnd(68)),
  plain: () => rnd(40),
};
const plainObj = (o) => JSON.parse(JSON.stringify(o));

test('apikey: the seventh type — entry JSON, list summary without the secret, search, never a login', () => {
  assert.deepEqual([...L.TYPES], ['login', 'totp', 'note', 'card', 'wifi', 'identity', 'apikey']);
  assert.deepEqual([...L.APIKEY_FIELDS], ['service', 'secret', 'keyId', 'environment', 'scopes', 'envName', 'expires', 'remind', 'created', 'rotated', 'preset']);
  assert.deepEqual([...L.APIKEY_ENVIRONMENTS], ['production', 'staging', 'test', 'development']);
  assert.deepEqual([...L.APIKEY_PRESETS], ['generic', 'github-token', 'github-actions', 'aws', 'oauth', 'ssh']);
  const secret = fake.awsId() + rnd(8);
  const keyId = fake.awsId();
  const d = L.normalizeEntry({ type: 'apikey', title: 'AWS Deploy', fields: { service: 'AWS', secret, keyId, environment: 'production', expires: '2026-12-14', remind: '14', preset: 'aws', later: 'x' } });
  assert.equal(d.fields.later, 'x', 'unknown field keys stay');
  const sum = L.entrySummary({ id: A, vaultId: VID, rev: 1, data: d, trashed: false });
  assert.equal(sum.subtitle, 'AWS');
  assert.equal(sum.known, true);
  assert.deepEqual([sum.service, sum.environment, sum.preset, sum.expires, sum.remind, sum.hasSecret], ['AWS', 'production', 'aws', '2026-12-14', 14, true]);
  assert.equal(sum.keyIdHint, `${keyId.slice(0, 4)}…${keyId.slice(-4)}`);
  assert.ok(!JSON.stringify(sum).includes(secret), 'no secret in the list');
  assert.equal(L.entrySummary({ data: L.normalizeEntry({ type: 'apikey', title: 'x', fields: { environment: 'mars', preset: 'nope' } }) }).environment, '');
  assert.equal(L.entrySubtitle(L.normalizeEntry({ type: 'apikey', title: 'x', fields: { envName: 'DEPLOY_TOKEN' } })), 'DEPLOY_TOKEN');
  assert.ok(L.matches(sum, 'aws production'), 'service and environment are searched');
  assert.ok(!L.matches(sum, secret.slice(0, 12)), 'the secret never');
  // never offered for a page: no username / password, and forPage only looks at web addresses of logins' data
  assert.equal(L.entryUsername(d), '');
  assert.equal(L.field(d, 'password'), '');
});

test('apikey: environment variables (shell quoting, AWS pair), the formats recognised in the tab, masks', () => {
  const secret = fake.plain();
  assert.equal(L.envText(L.normalizeEntry({ type: 'apikey', title: 'CI', fields: { secret, envName: 'DEPLOY_TOKEN' } })), `DEPLOY_TOKEN=${secret}`);
  const keyId = fake.awsId();
  assert.equal(L.envText(L.normalizeEntry({ type: 'apikey', title: 'AWS', fields: { preset: 'aws', keyId, secret: 'a/b+c=' } })), `AWS_ACCESS_KEY_ID=${keyId}\nAWS_SECRET_ACCESS_KEY=a/b+c=`);
  assert.equal(L.envText(L.normalizeEntry({ type: 'apikey', title: 'q', fields: { envName: 'X', secret: "it's two\nlines" } })), "X='it'\\''s two\nlines'");
  assert.equal(L.envText(L.normalizeEntry({ type: 'apikey', title: 'n', fields: { envName: '1 bad', secret: 's' } })), '', 'no valid name → nothing');
  assert.equal(L.envText(L.normalizeEntry({ type: 'login', title: 'l', fields: { password: 'p' } })), '');
  assert.ok(L.validEnvName('GH_TOKEN') && !L.validEnvName('1X') && !L.validEnvName('A B'));
  const cases = [
    [fake.ghClassic(), 'github-token', 'GitHub', 'github-classic'],
    [fake.ghFine(), 'github-token', 'GitHub', 'github-fine'],
    [fake.ghOauth(), 'github-token', 'GitHub', 'github-oauth'],
    [fake.awsId(), 'aws', 'AWS', 'aws-key-id'],
    [fake.awsTemp(), 'aws', 'AWS', 'aws-temp-key-id'],
    [fake.stripeLive(), 'generic', 'Stripe', 'stripe-live'],
    [fake.stripeTest(), 'generic', 'Stripe', 'stripe-test'],
    [fake.gitlab(), 'generic', 'GitLab', 'gitlab-pat'],
    [fake.slackBot(), 'generic', 'Slack', 'slack-bot'],
    [fake.slackUser(), 'generic', 'Slack', 'slack-user'],
    [fake.pem('OPENSSH PRIVATE KEY'), 'ssh', '', 'ssh-private'],
    [fake.pem('RSA PRIVATE KEY'), 'generic', '', 'pem-private'],
    [fake.pem('CERTIFICATE'), 'generic', '', 'pem'],
    [fake.sshPub(), 'ssh', '', 'ssh-public'],
  ];
  for (const [value, preset, service, kind] of cases) {
    const m = L.detectSecret(`  ${value}\n`);
    assert.ok(m, kind);
    assert.deepEqual([m.preset, m.service, m.kind], [preset, service, kind], kind);
    assert.ok(L.KEY_KINDS.includes(kind), `${kind} has a hint text`);
  }
  assert.equal(L.detectSecret(fake.stripeLive()).environment, 'production');
  assert.equal(L.detectSecret(fake.stripeTest()).environment, 'test');
  assert.ok(L.isKeyIdKind('aws-key-id') && !L.isKeyIdKind('github-classic'));
  for (const no of [fake.plain(), 'ghp_kurz', `${fake.ghClassic()} und mehr`, '', null, 42, 'x'.repeat(20000)]) assert.equal(L.detectSecret(no), null, String(no).slice(0, 20));
  const gh = fake.ghClassic();
  assert.equal(L.maskSecret(gh), `ghp_${'•'.repeat(12)}${gh.slice(-4)}`);
  const aws = fake.awsId();
  assert.equal(L.maskSecret(aws), `AKIA${'•'.repeat(12)}${aws.slice(-4)}`);
  assert.equal(L.maskSecret('kurz'), '•'.repeat(12));
});

test('apikey: notes with keys — found lines, the rest, masked view, conversion (new entries / the note itself)', () => {
  const gh = fake.ghClassic();
  const weather = `wx_${rnd(28)}1a`;
  const stripe = fake.stripeTest();
  const notes = [
    'Build-Rechner', `GITHUB_TOKEN=${gh}`, `Wetter-API Key: ${weather}`, 'läuft ab 31.03.2027', 'Telefon Support: +49 151 00000000',
    `export PAY_SECRET="${stripe}"`, 'Passwort: kurz', `Anmerkung: ${rnd(30)}`, fake.awsId(),
  ].join('\n');
  const { items } = L.noteSecrets(notes);
  assert.deepEqual(plainObj(items.map((x) => [x.title, x.service, x.preset, x.envName, x.expires, x.lines])), [
    ['GITHUB_TOKEN', 'GitHub', 'github-token', 'GITHUB_TOKEN', '', [1]],
    ['Wetter-API Key', 'Wetter-API', 'generic', '', '2027-03-31', [2, 3]],
    ['PAY_SECRET', 'Stripe', 'generic', 'PAY_SECRET', '', [5]],
    ['AWS', 'AWS', 'aws', '', '', [8]],
  ]);
  assert.deepEqual([items[0].secret, items[1].secret, items[2].secret, items[2].environment], [gh, weather, stripe, 'test']);
  const rest = L.noteWithout(notes, items.flatMap((x) => x.lines)).split('\n');
  assert.deepEqual(rest.slice(0, 3), ['Build-Rechner', 'Telefon Support: +49 151 00000000', 'Passwort: kurz']);
  assert.equal(rest.length, 4);
  assert.deepEqual(plainObj(L.noteSecrets('läuft ab 31.03.2027').items), []);
  const masked = L.noteMasked(notes, items);
  for (const x of items) assert.ok(!masked.includes(x.secret), 'every found value masked');
  assert.ok(masked.includes('GITHUB_TOKEN=••••') && masked.includes('Telefon Support: +49 151 00000000'));
  assert.equal(L.entrySummary({ data: L.normalizeEntry({ type: 'note', title: 'n', notes }) }).secretNotes, 4);
  assert.equal(L.entrySummary({ data: L.normalizeEntry({ type: 'note', title: 'n', notes: 'Einkauf' }) }).secretNotes, 0);

  // conversion — client-core VaultService.convertNote's fields
  const note = L.normalizeEntry({ type: 'note', title: 'Server-Notizen', fav: true, notes: `Build-Rechner\nGITHUB_TOKEN=${gh}\nWetter-API Key: ${weather}\nläuft ab 31.03.2027\nTelefon Support: +49 151 00000000` });
  assert.equal(L.noteConversion(note, [{ index: 0 }, { index: 1 }], { mode: 'replace' }), null, 'replace needs exactly one');
  assert.equal(L.noteConversion(note, [{ index: 7 }], { mode: 'new' }), null);
  assert.equal(L.noteConversion(note, [{ index: 0 }], { mode: 'all' }), null);
  const r = L.noteConversion(note, [{ index: 0 }, { index: 1, service: 'Wetterdienst' }], { mode: 'new', today: '2026-12-05' });
  assert.deepEqual(plainObj(r.entries.map((e) => [e.type, e.title, e.fields])), [
    ['apikey', 'GITHUB_TOKEN', { created: '2026-12-05', envName: 'GITHUB_TOKEN', preset: 'github-token', secret: gh, service: 'GitHub' }],
    ['apikey', 'Wetter-API Key', { created: '2026-12-05', expires: '2027-03-31', preset: 'generic', secret: weather, service: 'Wetterdienst' }],
  ]);
  assert.equal(r.note.notes, 'Build-Rechner\nTelefon Support: +49 151 00000000');
  assert.equal(L.noteConversion(note, [{ index: 0 }], { mode: 'new', remove: false }).note, null, 'the note stays as it is');
  const one = L.normalizeEntry({ type: 'note', title: 'Nur ein Key', fav: true, notes: `TOKEN=${weather}\nRest` });
  const r2 = L.noteConversion(one, [{ index: 0 }], { mode: 'replace', today: '2026-12-05' });
  assert.deepEqual(r2.entries, []);
  assert.deepEqual([r2.note.type, r2.note.title, r2.note.fav, r2.note.notes, r2.note.fields.secret, r2.note.fields.envName], ['apikey', 'Nur ein Key', true, 'Rest', weather, 'TOKEN']);
});

test('apikey: expiry and reminder (missing = 14, 0 = off), quick choices, rotate, "Läuft bald ab"', () => {
  const at = (iso) => new Date(`${iso}T12:00:00`).getTime();
  const key = (expires, remind) => L.normalizeEntry({ type: 'apikey', title: 'k', fields: { expires, ...(remind === undefined ? {} : { remind }) } });
  assert.deepEqual(plainObj(L.expiryInfo(key('2026-12-14'), at('2026-12-05'))), { expires: '2026-12-14', days: 9, remind: 14, state: 'soon', reminds: true });
  assert.equal(L.expiryInfo(key('2026-12-14', '7'), at('2026-12-05')).state, 'ok');
  assert.equal(L.expiryInfo(key('2026-12-12', '7'), at('2026-12-05')).state, 'soon');
  assert.equal(L.expiryInfo(key('2026-12-05'), at('2026-12-05')).state, 'soon', 'the last day');
  assert.deepEqual(plainObj(L.expiryInfo(key('2026-12-01'), at('2026-12-05'))), { expires: '2026-12-01', days: -4, remind: 14, state: 'expired', reminds: true });
  assert.equal(L.expiryInfo(key('2026-12-14', '0'), at('2026-12-05')).state, 'ok', 'reminder off');
  const off = L.expiryInfo(key('2026-12-01', '0'), at('2026-12-05'));
  assert.deepEqual([off.state, off.reminds], ['expired', false], 'past is past, but no reminder');
  assert.equal(L.expiryInfo(key('2027-02-30'), at('2026-12-05')), null);
  assert.equal(L.expiryInfo(L.normalizeEntry({ type: 'login', title: 'l', fields: { expires: '2026-12-06' } })), null);
  assert.equal(L.isoDay('5.3.2027'), '2027-03-05');
  assert.equal(L.isoDay('31.02.2027'), '');
  assert.equal(L.addDays('2026-12-05', 90), '2027-03-05');
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.localDay(at('2026-12-05')), '2026-12-05');
  assert.deepEqual(['30d', '90d', '1y', 'never'].map((c) => L.expiryChoice(c, '2026-12-05')), ['2027-01-04', '2027-03-05', '2027-12-05', '']);
  assert.equal(L.expiryChoice('1y', '2028-02-29'), '2029-03-01');
  assert.equal(L.remindDays('30'), 30);
  assert.equal(L.remindDays('x'), 14);
  // rotate: new secret, new expiry or none, "Zuletzt rotiert" = today; the rest stays
  const old = L.normalizeEntry({ type: 'apikey', title: 'GH', fields: { secret: 'alt', expires: '2026-12-01', service: 'GitHub', remind: '7' } });
  const now = fake.ghClassic();
  assert.deepEqual(plainObj(L.rotateEntry(old, now, '2027-03-05', '2026-12-05').fields), { expires: '2027-03-05', remind: '7', rotated: '2026-12-05', secret: now, service: 'GitHub' });
  assert.equal(L.rotateEntry(old, now, '', '2026-12-05').fields.expires, undefined);
  // the list filter "Läuft bald ab": reminders due, soonest first; trashed and switched off ones are not
  const sum = (id, fields, o) => L.entrySummary({ id, vaultId: VID, rev: 1, trashed: false, ...o, data: L.normalizeEntry({ type: 'apikey', title: id, fields }) });
  const list = [
    sum('aws', { expires: '2026-12-14' }), sum('gh', { expires: '2026-12-01' }), sum('far', { expires: '2027-06-01' }),
    sum('off', { expires: '2026-12-06', remind: '0' }), sum('bin', { expires: '2026-12-06' }, { trashed: true }), sum('none', {}),
  ];
  assert.deepEqual(L.dueSummaries(list, at('2026-12-05')).map((e) => e.id), ['gh', 'aws']);
  const secs = L.listSections(list, { vaultId: 'expiring', query: '', now: at('2026-12-05') });
  assert.deepEqual(secs.map((s) => [s.key, s.items.map((e) => e.id)]), [['expiring', ['gh', 'aws']]]);
  assert.deepEqual(L.listSections(list, { vaultId: 'expiring', query: 'aws', now: at('2026-12-05') })[0].items.map((e) => e.id), ['aws']);
});

test('apikey: drafts — template and "Erstellt am", days and variable names checked, no reminder without a day', () => {
  const dr = L.emptyDraft('apikey', VID, { preset: 'aws', today: '2026-12-05' });
  assert.deepEqual([dr.type, dr.fields.preset, dr.fields.created, dr.urls.length], ['apikey', 'aws', '2026-12-05', 0]);
  assert.equal(L.emptyDraft('apikey', VID, { preset: 'evil' }).fields.preset, 'generic');
  dr.title = 'AWS Deploy';
  dr.fields.secret = ' mit Leerzeichen ';
  dr.fields.envName = ' AWS_SECRET_ACCESS_KEY ';
  dr.fields.remind = '7';
  assert.equal(L.draftError(dr), null);
  let data = L.draftToData(dr);
  assert.deepEqual(plainObj(data.fields), { created: '2026-12-05', envName: 'AWS_SECRET_ACCESS_KEY', preset: 'aws', secret: ' mit Leerzeichen ' }, 'a secret as it is; no reminder without a day');
  dr.fields.expires = '2027-03-05';
  assert.equal(L.draftToData(dr).fields.remind, '7');
  dr.fields.envName = 'kein name';
  assert.equal(L.draftError(dr), 'apikey.env_invalid');
  dr.fields.envName = '';
  dr.fields.expires = '2027-02-30';
  assert.equal(L.draftError(dr), 'apikey.day_invalid');
  const back = L.draftFrom({ id: A, vaultId: VID, data: L.normalizeEntry({ type: 'apikey', title: 'x', fields: { secret: 's', later: 'l' }, future: 1 }) });
  data = L.draftToData(back);
  assert.deepEqual([data.fields.later, data.future], ['l', 1], 'unknown keys survive an edit');
});

test('apikey: generator bytes (hex / base64url), Bitwarden SSH keys, the CSV export and its re-import', () => {
  assert.match(L.generatePassword({ format: 'hex', bytes: 32 }), /^[0-9a-f]{64}$/);
  assert.match(L.generatePassword({ format: 'base64url', bytes: 16 }), /^[A-Za-z0-9_-]{22}$/);
  assert.equal(L.generatePassword({ format: 'hex', bytes: 999 }).length, 128, 'at most 64 bytes');
  assert.equal(L.generatorOptions({ format: 'evil' }).format, 'chars');
  assert.equal(L.base64url(Uint8Array.from([0xfb, 0xff])), '-_8');
  // Bitwarden type 5 → apikey/ssh: private key the secret, public key the key id, fingerprint a custom field
  const priv = fake.pem('OPENSSH PRIVATE KEY');
  const pub = fake.sshPub();
  const bw = L.parseImport(JSON.stringify({ encrypted: false, items: [{ type: 5, name: 'Server', favorite: true, sshKey: { privateKey: priv, publicKey: pub, keyFingerprint: 'SHA256:abc' }, fields: [{ name: 'Host', value: 'nas', type: 0 }] }] }));
  assert.deepEqual(plainObj(bw.entries[0]), { v: 1, type: 'apikey', title: 'Server', fav: true, urls: [], apps: [], fields: { keyId: pub, preset: 'ssh', secret: priv }, custom: [{ name: 'Fingerprint', value: 'SHA256:abc', secret: false }, { name: 'Host', value: 'nas', secret: false }] });

  const secret = `=${fake.plain()}`;
  const keyId = fake.awsId();
  const list = [
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'apikey', title: 'AWS', fav: true, notes: 'n', urls: ['https://console.example.test'], fields: { service: 'AWS', secret, keyId, environment: 'production', expires: '2027-03-05', preset: 'aws', scopes: 's3:PutObject' }, custom: [{ name: 'Region', value: 'eu-central-1', secret: false }] }) },
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'apikey', title: 'SSH', fields: { preset: 'ssh', secret: priv, keyId: pub } }) },
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'card', title: 'Karte', fields: { holder: 'A B', number: '4111 0000 0000 0000', expiry: '03/29', cvc: '000' } }) },
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'wifi', title: 'WLAN', fields: { ssid: 'Gaeste', password: 'wlan-pw', security: 'WPA' } }) },
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'identity', title: 'Ich', fields: { name: 'Test Person', phone: '+49 151 00000000', address: 'Weg 1\n12345 Ort' } }) },
    { vaultName: 'Persönlich', data: L.normalizeEntry({ type: 'login', title: '+Login', urls: ['https://a.example.test', 'https://b.example.test'], apps: ['com.example'], fields: { username: 'u', password: '=pw', totp: 'JBSWY3DPEHPK3PXP' } }) },
  ];
  const text = L.exportCsv(list);
  assert.ok(text.startsWith('﻿vault,type,title,favorite,url,username,password,totp,notes,fields\r\n'));
  const rows = L.csvRows(text.slice(1));
  assert.deepEqual(rows[1].slice(0, 8), ['Persönlich', 'apikey', 'AWS', '1', 'https://console.example.test', keyId, secret, ''], 'secret → password column (verbatim), key id → username');
  assert.equal(rows[1][9], 'environment: production\nexpires: 2027-03-05\npreset: aws\nscopes: s3:PutObject\nservice: AWS\nRegion: eu-central-1');
  assert.ok(text.includes('"\'+Login"'), 'other columns are escaped');
  const r = L.parseImport(text);
  assert.equal(r.source, 'Vault');
  assert.deepEqual(plainObj(r.entries), plainObj(list.map((x) => x.data)), 'every type and field comes back');
  assert.deepEqual(plainObj(L.importCounts(r.entries)), { total: 6, logins: 1, withTotp: 1, notes: 0, cards: 1, apikeys: 2 });
  // a type this version does not know → a note with everything in its text (client-core the same)
  const later = L.parseImport('﻿vault,type,title,favorite,url,username,password,totp,notes,fields\r\n"P","spaceship","Zukunft","","","pilot","warp-9","","Text","antrieb: warp"\r\n');
  assert.deepEqual([later.entries[0].type, later.entries[0].notes], ['note', 'Text\n\nantrieb: warp\nusername: pilot\npassword: warp-9']);
});

test('entries of a later version: kept on reading (keepUnknown), never a draft, summary known: false', () => {
  const later = { v: 1, type: 'spaceship', title: 'Zukunft', fields: { warp: '9' }, notes: 'n' };
  assert.equal(L.normalizeEntry(later), null);
  const d = L.normalizeEntry(later, { keepUnknown: true });
  assert.deepEqual([d.type, d.fields.warp, d.notes], ['spaceship', '9', 'n']);
  assert.equal(L.entrySummary({ data: d }).known, false);
  assert.equal(L.isKnownType('spaceship'), false);
  assert.equal(L.normalizeEntry({ ...later, type: 'Bad Type!' }, { keepUnknown: true }), null);
  assert.equal(L.normalizeEntry({ ...later, v: 2 }, { keepUnknown: true }), null);
  assert.equal(L.draftError({ ...L.emptyDraft('note', VID), type: 'spaceship', title: 'x' }), 'err.invalid');
});

// ── 1.7.0: tags ──────────────────────────────────────────
// test/fixtures/tag-vectors.json is the shared file: client-core and the Android app check the same cases.

const TV = require('./fixtures/tag-vectors.json');
const sum = (id, vaultId, data, o) => L.entrySummary({ id, vaultId, rev: 1, trashed: false, ...o, data: L.normalizeEntry(data) });

test('tags: the shared vectors (clean, normalise, same tag, entry JSON, CSV line, KeePass groups, cells, rename)', () => {
  assert.deepEqual([TV.limits.maxTags, TV.limits.maxChars], [L.MAX_TAGS, L.MAX_TAG_CHARS]);
  for (const c of TV.cleanTag) assert.equal(L.cleanTag(c.in), c.out, JSON.stringify(c.in));
  for (const c of TV.normalizeTags) assert.deepEqual(plainObj(L.normalizeTags(c.in)), c.out, JSON.stringify(c.in));
  for (const c of TV.sameTag) assert.equal(L.tagKey(L.cleanTag(c.a)) === L.tagKey(L.cleanTag(c.b)), c.same, `${c.a} / ${c.b}`);
  for (const c of TV.entry) {
    const n = L.normalizeEntry(c.in);
    assert.equal(Object.prototype.hasOwnProperty.call(n, 'tags'), c.hasKey, c.$comment);
    if (c.hasKey) assert.deepEqual(plainObj(n.tags), c.stored, c.$comment);
    assert.equal(L.tagsEditable(c.in), c.editable, c.$comment);
    assert.deepEqual(plainObj(L.entryTags(n)), c.shown, c.$comment);
    assert.deepEqual(plainObj(L.normalizeEntry(plainObj(n))), plainObj(n), 'stable: ' + c.$comment);
  }
  for (const c of TV.csvLine) {
    const csv = L.exportCsv([{ data: L.normalizeEntry({ v: 1, type: 'note', title: 'N', tags: c.tags }), vaultName: 'P' }]);
    assert.equal(L.csvRows(csv.slice(1))[1][9], c.fields);
    const back = L.parseImport(csv).entries[0];
    assert.deepEqual(back.tags === undefined ? null : plainObj(back.tags), c.back);
  }
  for (const c of TV.ownCsvRead) {
    const csv = L.EXPORT_COLUMNS.join(',') + '\r\n"P","note","N","","","","","","","' + c.fields.replace(/"/g, '""') + '"\r\n';
    const e = L.parseImport(csv).entries[0];
    assert.deepEqual(e.tags === undefined ? null : plainObj(e.tags), c.tags, c.fields);
    assert.deepEqual(plainObj(e.custom), c.custom);
  }
  for (const c of TV.keepassGroup) assert.deepEqual(plainObj(L.keepassGroup(c.in)), { tag: c.tag, recycled: c.recycled }, c.in);
  for (const c of TV.splitCell) assert.deepEqual(plainObj(L.normalizeTags(L.splitTags(c.in))), c.out, c.in);
  for (const c of TV.retag) {
    const d = L.normalizeEntry({ v: 1, type: 'login', title: 'X', tags: c.tags });
    const n = L.retagEntry(d, c.from, c.to);
    assert.equal(!!n, c.changed, JSON.stringify(c));
    const tags = n ? n.tags : d.tags;
    assert.deepEqual(tags === undefined ? null : plainObj(tags), c.out, JSON.stringify(c));
  }
});

test('tags: entry JSON — no key without tags (byte for byte as before), drafts without a false change, a later format kept', () => {
  const plain = { v: 1, type: 'login', title: 'Bank', urls: ['https://bank.example.test'], apps: [], fields: { username: 'u' }, custom: [] };
  assert.equal(JSON.stringify(L.normalizeEntry(plain)), JSON.stringify(L.normalizeEntry(plain)));
  assert.ok(!JSON.stringify(L.normalizeEntry(plain)).includes('tags'));
  const e = { id: A, vaultId: VID, rev: 3, data: L.normalizeEntry({ ...plain, tags: ['Finanzen', 'Bank'] }) };
  assert.deepEqual(plainObj(e.data.tags), ['Bank', 'Finanzen']);
  assert.ok(JSON.stringify(e.data).endsWith('"custom":[],"tags":["Bank","Finanzen"]}'), 'after custom');
  const dr = L.draftFrom(e);
  assert.deepEqual(plainObj(dr.tags), ['Bank', 'Finanzen']);
  assert.equal(L.draftChanged(dr, L.draftFrom(e)), false);
  assert.deepEqual(plainObj(L.draftToData(dr)), plainObj(e.data), 'saved unchanged');
  dr.tags = ['Finanzen', 'Bank'];
  assert.equal(L.draftChanged(dr, L.draftFrom(e)), false, 'the editor\'s order is no change');
  dr.tags = [];
  assert.equal(L.draftChanged(dr, L.draftFrom(e)), true);
  assert.ok(!('tags' in L.draftToData(dr)), 'the last tag removed → no key');
  assert.deepEqual(plainObj(L.emptyDraft('note', VID).tags), []);
  assert.ok(!('tags' in L.draftToData(L.emptyDraft('note', VID))));
  // a later version's format: shown (strings), never edited, saved as it is
  const later = { id: B, vaultId: VID, rev: 1, data: L.normalizeEntry({ ...plain, tags: ['Bank', { name: 'Arbeit' }] }) };
  const ld = L.draftFrom(later);
  assert.deepEqual(plainObj(ld.tags), []);
  ld.title = 'Bank 2';
  assert.deepEqual(plainObj(L.draftToData(ld).tags), ['Bank', { name: 'Arbeit' }]);
  assert.deepEqual(plainObj(L.entrySummary(later).tags), ['Bank']);
});

test('tags: search, the filter (one tag or "Ohne Tag", always AND), favourites go while a tag is chosen', () => {
  const list = [
    sum(A, VID, { type: 'login', title: 'Online-Banking', fav: true, tags: ['Bank', 'Finanzen'] }),
    sum(B, VID, { type: 'login', title: 'Router', fav: true, tags: ['Netzwerk'] }),
    sum('Cc3333333333333333333c', V2, { type: 'note', title: 'Notiz' }),
    sum('Dd4444444444444444444d', V2, { type: 'card', title: 'Karte', tags: ['bank'] }),
    sum('Ee5555555555555555555e', V2, { type: 'login', title: 'Alt', tags: ['Bank'] }, { trashed: true }),
  ];
  assert.ok(L.matches(list[0], 'finanz'), 'tags are searched');
  assert.ok(!L.matches(list[2], 'bank'));
  const titles = (f) => L.listSections(list, f).map((s) => [s.key, s.items.map((x) => x.title)]);
  assert.deepEqual(titles({ vaultId: 'all' }), [['favorites', ['Online-Banking', 'Router']], ['all', ['Online-Banking', 'Router', 'Notiz', 'Karte']]]);
  assert.deepEqual(titles({ vaultId: 'all', tag: 'BANK' }), [['all', ['Online-Banking', 'Karte']]], 'any spelling; no favourites section');
  assert.deepEqual(titles({ vaultId: V2, tag: 'Bank' }), [['all', ['Karte']]], 'vault AND tag');
  assert.deepEqual(titles({ vaultId: 'favorites', tag: 'Bank' }), [['favorites', ['Online-Banking']]]);
  assert.deepEqual(titles({ vaultId: 'all', untagged: true }), [['all', ['Notiz']]]);
  assert.deepEqual(titles({ vaultId: 'trash', tag: 'bank' }), [['trash', ['Alt']]], 'the trash filters too');
  assert.deepEqual(titles({ vaultId: 'all', tag: 'Bank', query: 'karte' }), [['all', ['Karte']]], 'AND the search');
  assert.deepEqual(titles({ vaultId: 'all', tag: '#' }), titles({ vaultId: 'all' }), 'nothing left of the tag: no filter');
});

test('tags: index, the most used, suggestions (target vault first, then others, „Neuer Tag“), spelling, adding', () => {
  const list = [
    sum(A, VID, { type: 'login', title: 'a', tags: ['Bank', 'Versicherung'] }),
    sum(B, VID, { type: 'login', title: 'b', tags: ['Bank'] }),
    sum('Cc3333333333333333333c', V2, { type: 'login', title: 'c', tags: ['bank', 'Server'] }),
    sum('Dd4444444444444444444d', V2, { type: 'login', title: 'd', tags: ['Server', 'Netzwerk'] }),
  ];
  const index = L.tagIndex(list);
  assert.deepEqual(plainObj(index), [
    { tag: 'Bank', key: 'bank', count: 3, vaults: { [VID]: 2, [V2]: 1 } },
    { tag: 'Netzwerk', key: 'netzwerk', count: 1, vaults: { [V2]: 1 } },
    { tag: 'Server', key: 'server', count: 2, vaults: { [V2]: 2 } },
    { tag: 'Versicherung', key: 'versicherung', count: 1, vaults: { [VID]: 1 } },
  ]);
  assert.deepEqual(L.topTags(index, 2).map((x) => x.tag), ['Bank', 'Server'], 'the most used, shown A–Z');
  const s = L.tagSuggestions(index, 'ver', { vaultId: VID, taken: [] });
  assert.deepEqual(plainObj(s.items.map((x) => [x.tag, x.count, x.here])), [['Versicherung', 1, true], ['Server', 2, false]], 'starts with before contains; the target vault first');
  assert.deepEqual(plainObj(s.items[1].vaults), { [V2]: 2 });
  assert.equal(s.create, 'ver');
  assert.equal(L.tagSuggestions(index, 'BANK', { vaultId: VID }).create, null, 'it exists: no new tag');
  assert.deepEqual(L.tagSuggestions(index, 'ban', { vaultId: VID, taken: ['bank'] }).items.map((x) => x.tag), [], 'the entry has it');
  assert.deepEqual(L.tagSuggestions(index, '', { vaultId: V2 }).items.map((x) => [x.tag, x.count]), [['Server', 2], ['Bank', 1], ['Netzwerk', 1]], 'empty field: the target vault\'s most used');
  assert.equal(L.canonicalTag(index, ' #bank '), 'Bank', 'the existing spelling');
  assert.equal(L.canonicalTag(index, 'Neu, Tag'), 'Neu Tag');
  let r = L.addTag(['Bank'], 'bank');
  assert.deepEqual([r.added, r.reason], [false, 'double']);
  r = L.addTag(['Bank'], 'Zeitung');
  assert.deepEqual(plainObj(r.tags), ['Bank', 'Zeitung'], 'the editor\'s order');
  assert.equal(L.addTag(['Bank'], ' # ').reason, 'empty');
  const full = Array.from({ length: 20 }, (_, i) => 'T' + i);
  assert.equal(L.addTag(full, 'mehr').reason, 'full');
});

test('tags: renaming / removing across vaults — read-only vaults kept and named, the trash changed too, merging, one vault only', () => {
  const RO = 'Ro9bJm0n2QwErTyUiOpAsR';
  const mk = (id, vaultId, tags, o) => ({ id, vaultId, rev: 4, trashed: false, ...o, data: L.normalizeEntry({ v: 1, type: 'login', title: id, tags }, { keepUnknown: true }) });
  const entries = [
    mk(A, VID, ['Streaming', 'Filme']),
    mk(B, V2, ['streaming']),
    mk('Cc3333333333333333333c', V2, ['Streaming'], { trashed: true }),
    mk('Dd4444444444444444444d', RO, ['Streaming']),
    mk('Ee5555555555555555555e', VID, ['Bank']),
    { id: 'Ff6666666666666666666f', vaultId: VID, rev: 1, trashed: false, data: L.normalizeEntry({ v: 1, type: 'login', title: 'f', tags: ['Streaming', { x: 1 }] }) },
    { id: 'Gg7777777777777777777g', vaultId: VID, rev: 1, trashed: false, data: L.normalizeEntry({ v: 1, type: 'spaceship', title: 'g', tags: ['Streaming'] }, { keepUnknown: true }) },
  ];
  const plan = L.retagPlan(entries, { from: 'Streaming', to: 'Filme', writable: [VID, V2] });
  assert.deepEqual(plan.changes.map((c) => [c.id, c.rev, c.trashed, plainObj(c.data.tags)]), [
    [A, 4, false, ['Filme']], [B, 4, false, ['Filme']], ['Cc3333333333333333333c', 4, true, ['Filme']],
  ]);
  assert.deepEqual(plainObj(plan.kept), { [RO]: 1 }, '"1 Eintrag in „Eltern“ (nur lesen) behält …"');
  assert.equal(plan.locked, 2, 'a later format or type stays');
  assert.equal(plan.merge, true, 'Filme exists: merged');
  assert.equal(L.retagPlan(entries, { from: 'Streaming', to: 'Neu', writable: [VID, V2] }).merge, false);
  const one = L.retagPlan(entries, { from: 'streaming', to: null, writable: [VID, V2], scope: V2 });
  assert.deepEqual(one.changes.map((c) => [c.id, c.data.tags === undefined]), [[B, true], ['Cc3333333333333333333c', true]], 'removed: no key left');
  assert.equal(L.retagPlan(entries, { from: '', to: 'x' }), null);
  assert.equal(L.retagPlan(entries, { from: 'Bank', to: ' # ' }), null, 'an empty new name');
  assert.equal(L.retagEntry(entries[0].data, 'Filme', 'Filme'), null, 'nothing to change');
});

test('tags on import: Bitwarden folders and collections, its CSV, KeePassXC groups (root off, recycle bin marked), 1Password, LastPass, generic', () => {
  const bw = L.parseImport(JSON.stringify({
    encrypted: false,
    folders: [{ id: 'f1', name: 'Arbeit/Server' }, { id: 'f2', name: 'Privat, Familie' }],
    collections: [{ id: 'c1', name: 'Team' }],
    items: [
      { type: 1, name: 'Build', folderId: 'f1', login: { username: 'deploy', password: 'x' } },
      { type: 2, name: 'Notiz', folderId: null, collectionIds: ['c1', 'gone'] },
      { type: 1, name: 'Forum', folderId: 'f2', login: { username: 'u', password: 'y' } },
      { type: 1, name: 'Ohne', login: { username: 'u', password: 'z' } },
    ],
  }));
  assert.deepEqual(bw.entries.map((e) => e.tags === undefined ? null : plainObj(e.tags)), [['Arbeit/Server'], ['Team'], ['Privat Familie'], null]);
  assert.deepEqual(plainObj(bw.tagsFrom), ['folders', 'collections']);
  const bwCsv = L.parseImport('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\nArbeit/Server,,login,Build,,,0,,deploy,pw,\n"Privat, Familie",,login,Forum,,,0,,u,pw,\n');
  assert.deepEqual([bwCsv.source, ...bwCsv.entries.map((e) => plainObj(e.tags))], ['Bitwarden', ['Arbeit/Server'], ['Privat Familie']], 'a folder is one tag');
  const org = L.parseImport('collections,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n"Team,Ops",login,Build,,,0,,deploy,pw,\n');
  assert.deepEqual([plainObj(org.entries[0].tags), plainObj(org.tagsFrom)], [['Ops', 'Team'], ['collections']]);
  const kp = L.parseImport('"Group","Title","Username","Password","URL","Notes","TOTP"\n"Root/Internet/Mail","Mail","u","p","","",""\n"Root","Oben","u","p","","",""\n"Root/Recycle Bin","Alt","u","p","","",""\n');
  assert.equal(kp.source, 'KeePass');
  assert.deepEqual(kp.entries.map((e) => e.tags === undefined ? null : plainObj(e.tags)), [['Internet/Mail'], null, null]);
  assert.deepEqual([kp.recycled, plainObj(kp.recycledFlags), plainObj(kp.tagsFrom)], [1, [false, false, true], ['groups']]);
  const op = L.parseImport('Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nBank,https://bank.example.test,u,p,,,,"Finanzen; Bank,Privat",\n');
  assert.deepEqual([op.source, plainObj(op.entries[0].tags), plainObj(op.tagsFrom)], ['1Password', ['Bank', 'Finanzen', 'Privat'], ['tags']]);
  const lp = L.parseImport('url,username,password,totp,extra,name,grouping,fav\nhttps://a.example.test,u,p,,,A,Einkaufen,0\n');
  assert.deepEqual([plainObj(lp.entries[0].tags), plainObj(lp.tagsFrom)], [['Einkaufen'], ['folders']]);
  const gen = L.parseImport('title,password,kategorie\nA,p,"Bank;Arbeit"\n');
  assert.deepEqual(plainObj(gen.entries[0].tags), ['Arbeit', 'Bank']);
  const chrome = L.parseImport('name,url,username,password,note\nA,https://a.example.test,u,p,\n');
  assert.deepEqual([chrome.entries[0].tags, plainObj(chrome.tagsFrom)], [undefined, []], 'no folders: no tags');
  // the preview: counts; "Als Tags übernehmen" off; one more tag for all (it always fits)
  const t = L.importTags(bw.entries);
  assert.deepEqual(plainObj(t), { tags: [{ tag: 'Arbeit/Server', count: 1 }, { tag: 'Privat Familie', count: 1 }, { tag: 'Team', count: 1 }], tagged: 3, untagged: 1 });
  assert.deepEqual(L.importWithTags(bw.entries, { keep: false }).map((e) => e.tags), [undefined, undefined, undefined, undefined]);
  assert.deepEqual(L.importWithTags(bw.entries, { keep: true, extra: 'Import 06.12.2026' }).map((e) => plainObj(e.tags)),
    [['Arbeit/Server', 'Import 06.12.2026'], ['Import 06.12.2026', 'Team'], ['Import 06.12.2026', 'Privat Familie'], ['Import 06.12.2026']]);
  const many = L.normalizeEntry({ v: 1, type: 'note', title: 'n', tags: Array.from({ length: 20 }, (_, i) => 'T' + i) });
  assert.ok(L.importWithTags([many], { extra: 'Import' })[0].tags.includes('Import'));
  assert.deepEqual(plainObj(L.duplicateFlags(bw.entries, [L.normalizeEntry({ type: 'login', title: 'Build', fields: { username: 'deploy' } })])), [true, false, false, false], 'duplicates are found without tags');
});

test('tags: a note\'s new API keys take its tags; the note keeps its own', () => {
  const notes = 'GITHUB_TOKEN=' + fake.ghClassic();
  const note = L.normalizeEntry({ type: 'note', title: 'Server', notes, tags: ['Arbeit'] });
  const r = L.noteConversion(note, [{ index: 0 }], { mode: 'new', remove: true, today: '2026-12-06' });
  assert.deepEqual(plainObj(r.entries[0].tags), ['Arbeit']);
  assert.ok(!r.note || plainObj(r.note.tags)[0] === 'Arbeit');
  const one = L.noteConversion(note, [{ index: 0 }], { mode: 'replace', today: '2026-12-06' });
  assert.deepEqual(plainObj(one.note.tags), ['Arbeit']);
  const none = L.noteConversion(L.normalizeEntry({ type: 'note', title: 'S', notes }), [{ index: 0 }], { mode: 'new', today: '2026-12-06' });
  assert.ok(!('tags' in none.entries[0]));
});

// ── 1.8.0: backup codes ──────────────────────────────────
// test/fixtures/backup-code-vectors.json is the shared file: client-core and the Android app check the same cases.
// ui/pdftext.js (window.VaultPdf) reads the PDFs in fixtures/backup-pdf (a browser's print, an office suite's
// export, a scan, a protected file) and the small PDFs test/pdf-sample.js writes.

const BV = require('./fixtures/backup-code-vectors.json');
const fs = require('node:fs');
const path = require('node:path');
const { PDF } = loadUi();
const samples = require('./pdf-sample');
const PDFDIR = path.join(__dirname, 'fixtures', 'backup-pdf');
const parsed = (r) => plainObj({
  codes: r.codes.map((c) => ({ c: c.c, used: c.used, sure: c.sure })), shape: r.shape ? r.shape.key : null, expected: r.expected,
  service: r.service, serviceFrom: r.serviceFrom, account: r.account, single: r.single, lines: r.lines.map((l) => l.k),
});
const pick = (c) => ({ codes: c.codes, shape: c.shape, expected: c.expected, service: c.service, serviceFrom: c.serviceFrom, account: c.account, single: c.single, lines: c.lines });

test('backup codes: the shared vectors (codes, entry JSON, counts, marks, a new set, reading text, files, notes, merge, CSV, target)', () => {
  assert.deepEqual([BV.limits.maxCodes, BV.limits.maxChars, BV.limits.maxText, BV.limits.low], [L.MAX_BACKUP_CODES, L.MAX_BACKUP_CHARS, L.MAX_BACKUP_TEXT, L.BACKUP_LOW]);
  for (const c of BV.cleanCode) assert.equal(L.cleanBackupCode(c.in), c.out, JSON.stringify(c.in));
  for (const c of BV.sameCode) assert.equal(L.backupKey(c.a) === L.backupKey(c.b), c.same, `${c.a} / ${c.b}`);
  for (const c of BV.normalize) {
    assert.deepEqual(plainObj(L.normalizeBackup(c.in)), c.out, JSON.stringify(c.in).slice(0, 80));
    assert.equal(L.backupEditable({ backup: c.in }), c.editable);
  }
  for (const c of BV.entry) {
    const n = L.normalizeEntry(c.in);
    assert.equal(Object.prototype.hasOwnProperty.call(n, 'backup'), c.hasKey, c.$comment);
    assert.deepEqual(n.backup === undefined ? null : plainObj(n.backup), c.stored, c.$comment);
    assert.equal(L.backupEditable(c.in), c.editable, c.$comment);
    assert.deepEqual(plainObj(L.normalizeEntry(plainObj(n))), plainObj(n), 'stable: ' + c.$comment);
  }
  for (const c of BV.info) {
    const i = L.backupInfo({ backup: c.backup });
    assert.deepEqual([i.total, i.left, i.used, i.single, i.state, i.lastUsed], [c.total, c.left, c.used, c.single, c.state, c.lastUsed], JSON.stringify(c.backup).slice(0, 60));
  }
  for (const c of BV.summary) {
    const s = sum(A, VID, c.entry);
    assert.deepEqual([s.backupLeft == null ? null : s.backupLeft, s.backupTotal == null ? null : s.backupTotal, L.backupLowSummaries([s]).length === 1], [c.backupLeft, c.backupTotal, c.low], c.$comment);
  }
  for (const c of BV.setUsed) {
    const r = L.backupSetUsed(L.normalizeEntry({ v: 1, type: 'login', title: 'X', backup: c.backup }), c.key, c.day);
    assert.deepEqual(r ? plainObj(r.backup) : null, c.out, c.key);
  }
  for (const c of BV.apply) assert.deepEqual(plainObj(L.backupApply(c.before, c.codes, { today: c.today, source: c.source })), c.out, c.source);
  for (const c of BV.parse) {
    const text = c.text === null ? c.textRepeat.line.repeat(c.textRepeat.times) : c.text;
    const r = L.parseBackupCodes(text, { fileName: c.fileName });
    if (c.error) { assert.equal(r.error, c.error, c.$comment); continue; }
    assert.deepEqual(parsed(r), pick(c), c.$comment);
  }
  for (const c of BV.decode) assert.equal(L.decodeText(new Uint8Array(Buffer.from(c.hex, 'hex'))), c.text, c.$comment);
  for (const c of BV.serviceFromFile) assert.equal(L.backupServiceFromFile(c.in), c.out, c.in);
  for (const c of BV.pdfText) {
    const text = L.pdfText(c.items);
    assert.equal(text, c.text, c.$comment);
    assert.deepEqual(parsed(L.parseBackupCodes(text, { fileName: c.fileName })), pick(c), c.$comment);
  }
  for (const c of BV.note) {
    const n = L.noteBackupCodes(c.notes);
    assert.deepEqual(n ? plainObj({ codes: n.codes, lines: n.lines }) : { codes: null, lines: null }, { codes: c.codes, lines: c.lines }, c.$comment);
  }
  for (const c of BV.offer) assert.deepEqual(plainObj(L.backupOffer(L.normalizeEntry(c.entry))), c.offer, c.$comment);
  for (const c of BV.takeOver) {
    const d = L.normalizeEntry(c.entry);
    assert.deepEqual(plainObj(L.backupTakeOver(d, L.backupOffer(d), { remove: c.remove, today: c.today })), c.out);
  }
  for (const c of BV.merge) assert.deepEqual(plainObj(L.backupMerge(c.mine, c.theirs, c.base)), c.out, c.$comment);
  for (const c of BV.csvLine) {
    assert.equal(L.backupCsvLine({ backup: c.backup }), c.line);
    assert.deepEqual(plainObj(L.backupFromCsv(c.line.replace(/^backup: /, ''), BV.today).map((x) => ({ c: x.c, used: x.used || null }))), c.back);
  }
  for (const c of BV.target) {
    const r = L.backupTarget(BV.targetSummaries, c.query, c.writable ? { writable: c.writable } : {});
    assert.deepEqual(plainObj(r), { best: c.best, ranked: c.ranked }, c.$comment);
  }
  for (const c of BV.importRedirect) { const r = L.parseImport(c.text); assert.equal(r.ok ? 'ok' : r.code, c.code); }
});

test('backup codes: the PDFs of fixtures/backup-pdf — two columns from a browser, an office export, uneven columns, a scan, a protected file', async () => {
  for (const c of BV.pdfFiles) {
    const r = await PDF.textItems(new Uint8Array(fs.readFileSync(path.join(PDFDIR, c.file))));
    const error = r.error || (r.items.length ? null : 'no_text');
    assert.equal(error, c.error, c.file);
    if (error) continue;
    const p = L.parseBackupCodes(L.pdfText(r.items), { fileName: c.file });
    assert.deepEqual(p.codes.filter((x) => x.sure).map((x) => x.c), c.codes, c.file);
  }
  // the vectors' items are what this reader gives (rounded): the other clients check the same lines
  for (const c of BV.pdfText.filter((x) => fs.existsSync(path.join(PDFDIR, x.fileName)))) {
    const r = await PDF.textItems(new Uint8Array(fs.readFileSync(path.join(PDFDIR, c.fileName))));
    assert.equal(L.pdfText(r.items), c.text, c.fileName);
    assert.equal(r.items.length, c.items.length);
  }
});

test('backup codes: the PDF reader — object streams with a predictor, Type0 + ToUnicode, two content streams, TJ gaps, a Form XObject, Differences, ASCIIHex, T* / \' / Tz, an inline picture, an incremental update; errors', async () => {
  const modern = await PDF.textItems(samples.modernPdf());
  assert.equal(modern.pages, 1);
  assert.deepEqual(modern.items.map((i) => i.str), ['BACKUP CODES', '1. 1047 2291', '4. 5520 7314', '2.', '3385', '6102', '3. 7741 9023']);
  assert.ok(modern.items.every((i) => i.page === 1 && i.h > 10 && i.w > 0));
  assert.equal(modern.items[2].y, 700, 'the TJ gap starts a new item on the same line');
  assert.ok(modern.items[2].x > 250, 'after a 12 em gap');
  assert.deepEqual([Math.round(modern.items[6].x), Math.round(modern.items[6].y)], [72, 664], 'the form, moved by cm');
  const mt = L.pdfText(modern.items);
  assert.equal(mt, 'BACKUP CODES\n1. 1047 2291   4. 5520 7314\n2. 3385 6102\n3. 7741 9023');
  assert.deepEqual(L.parseBackupCodes(mt).codes.map((c) => c.c), ['1047 2291', '3385 6102', '7741 9023', '5520 7314'], 'by their numbers');
  const classic = await PDF.textItems(samples.classicPdf());
  const ct = L.pdfText(classic.items);
  assert.equal(ct, 'Recovery codes for Beispiel-Bank\n7741 9023\n3385 6102\n1047 2291\n5520 7314');
  assert.ok(!ct.includes('stale'), 'the content of the incremental update wins');
  const r = L.parseBackupCodes(ct, { fileName: 'scan.pdf' });
  assert.deepEqual([r.codes.length, r.service, r.serviceFrom, r.shape.key], [4, 'Beispiel-Bank', 'head', '4+4 digit']);
  assert.deepEqual(await PDF.textItems(samples.encryptedPdf()), { error: 'encrypted' });
  assert.deepEqual(await PDF.textItems(new Uint8Array(Buffer.from('1047 2291\n3385 6102\n'))), { error: 'not_pdf' });
  const big = new Uint8Array(PDF.MAX_BYTES + 1);
  big.set(Buffer.from('%PDF-1.7\n'));
  assert.deepEqual(await PDF.textItems(big), { error: 'too_large' });
  assert.deepEqual(await PDF.textItems(new Uint8Array(Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 9 0 R >> endobj\n'))), { items: [], pages: 0 }, 'no pages: no text, no error');
  const broken = await PDF.textItems(new Uint8Array(Buffer.concat([Buffer.from(samples.modernPdf()).subarray(0, 900), Buffer.from('%%EOF')])));
  assert.ok(broken.error === 'unreadable' || Array.isArray(broken.items), 'a cut file never throws');
});

test('backup codes: entry JSON — no key without codes (byte for byte as before), drafts keep them, a later shape is kept, the list and its filter', () => {
  const plain = { v: 1, type: 'login', title: 'Bank', urls: [], apps: [], fields: { username: 'u' }, custom: [] };
  assert.ok(!JSON.stringify(L.normalizeEntry(plain)).includes('backup'));
  const withCodes = L.normalizeEntry({ ...plain, backup: { codes: [{ c: '1047 2291' }, { c: '3385 6102', used: '2026-12-02' }], added: '2026-12-18', source: 'file' } });
  assert.ok(JSON.stringify(withCodes).endsWith('"custom":[],"backup":{"codes":[{"c":"1047 2291"},{"c":"3385 6102","used":"2026-12-02"}],"added":"2026-12-18","source":"file"}}'));
  // the form leaves the codes alone (also when the type changes to one without the section)
  const e = { id: A, vaultId: VID, rev: 2, data: withCodes };
  const dr = L.draftFrom(e);
  assert.deepEqual(plainObj(L.draftToData(dr)), plainObj(withCodes));
  assert.equal(L.draftChanged(dr, L.draftFrom(e)), false);
  dr.type = 'note';
  assert.deepEqual(plainObj(L.draftToData(dr).backup), plainObj(withCodes.backup));
  const later = L.normalizeEntry({ ...plain, backup: { codes: 'v2', sets: [1] } });
  assert.deepEqual(plainObj(later.backup), { codes: 'v2', sets: [1] });
  assert.equal(L.backupEditable(later), false);
  assert.equal(L.backupInfo(later), null);
  assert.equal(L.backupSetUsed(later, '1047 2291', '2026-12-18'), null, 'a later shape is never ticked');
  assert.equal(L.backupOffer({ ...later, notes: 'Backup codes\n1047 2291\n3385 6102\n7741 9023' }), null);
  // an older client (1.7.0's normalizeEntry kept unknown keys) is simulated by a key it did not know: kept
  const legacy = L.normalizeEntry({ ...plain, futureKey: { x: 1 } });
  assert.deepEqual(plainObj(legacy.futureKey), { x: 1 });
  // the list: badge counts, the filter „Wenige Backup-Codes“, never the codes in the search
  const mk = (n, used) => ({ codes: Array.from({ length: n }, (_, i) => ({ c: '1047 ' + (2000 + i), ...(i < used ? { used: '2026-12-01' } : {}) })) });
  const list = [
    sum(A, VID, { ...plain, title: 'Beispiel-Cloud', backup: mk(10, 3) }),
    sum(B, VID, { ...plain, title: 'Codeplattform', backup: mk(16, 16) }),
    sum('Cc3333333333333333333c', VID, { ...plain, title: 'Chat-App', backup: mk(10, 8) }),
    sum('Dd4444444444444444444d', VID, { ...plain, title: 'Konto', backup: mk(1, 1) }),
    sum('Ee5555555555555555555e', VID, { ...plain, title: 'Alt', backup: mk(10, 9) }, { trashed: true }),
  ];
  assert.deepEqual(L.listSections(list, { vaultId: 'backup_low' }).map((s) => [s.key, s.items.map((x) => x.title)]), [['backup_low', ['Codeplattform', 'Chat-App']]]);
  assert.deepEqual(L.listSections(list, { vaultId: 'backup_low', query: 'chat' })[0].items.map((x) => x.title), ['Chat-App']);
  assert.deepEqual(L.listSections(list, { query: '1047' })[0].items, [], 'the search never looks at codes');
  assert.ok(!JSON.stringify(list).includes('1047'), 'a summary holds counts, never codes');
  assert.deepEqual([list[0].backupLeft, list[0].backupTotal, list[3].backupLeft, list[3].backupTotal], [7, 10, 0, 1]);
});

test('backup codes: CSV export and import, other managers\' notes and fields (Bitwarden JSON, KeePass CSV), a file of codes in the import', () => {
  const d = L.normalizeEntry({ v: 1, type: 'login', title: 'Beispiel-Cloud', fields: { username: 'testperson' }, tags: ['Cloud'], backup: { codes: [{ c: '1047 2291', used: '2026-12-02' }, { c: '3385 6102' }] } });
  const csv = L.exportCsv([{ data: d, vaultName: 'P' }]);
  assert.equal(L.csvRows(csv.slice(1))[1][9], 'tags: Cloud\nbackup: 1047 2291 ✓, 3385 6102', 'after the tags, no new column');
  const back = L.parseImport(csv).entries[0];
  assert.deepEqual(back.backup.codes.map((c) => [c.c, !!c.used]), [['1047 2291', true], ['3385 6102', false]]);
  assert.equal(back.backup.source, 'import');
  assert.deepEqual(plainObj(back.custom), [], 'no custom field "backup"');
  // Bitwarden: a hidden field „Recovery Codes“ and a note with a block; „Backup-Codes übernehmen“
  const bw = L.parseImport(JSON.stringify({ encrypted: false, items: [
    { type: 1, name: 'Beispiel-Cloud', login: { username: 'testperson' }, fields: [{ name: 'Recovery Codes', value: '1047 2291\n3385 6102\n7741 9023', type: 1 }] },
    { type: 1, name: 'Chat-App', login: { username: 'testperson' }, notes: 'Konto seit 2020\nBackup codes:\nk7m2-qp9x\nt4wd-8nhe\nr2xa-5vbc' },
    { type: 1, name: 'Ohne', login: { username: 'x' }, notes: 'nichts' },
    { type: 2, name: 'Notiz', notes: 'Backup codes:\n1047 2291\n3385 6102\n7741 9023' },
  ] }));
  assert.equal(L.importBackupCount(bw.entries), 2, 'logins only');
  const taken = L.importWithBackup(bw.entries, { today: '2026-12-18' });
  assert.deepEqual(taken.map((e) => e.backup ? e.backup.codes.length : 0), [3, 3, 0, 0]);
  assert.deepEqual([plainObj(taken[0].custom), taken[1].notes, taken[3].notes], [[], 'Konto seit 2020', 'Backup codes:\n1047 2291\n3385 6102\n7741 9023']);
  assert.deepEqual([taken[0].backup.source, taken[0].backup.added], ['import', '2026-12-18']);
  assert.deepEqual(plainObj(L.importWithBackup(bw.entries, { take: false })), plainObj(bw.entries), 'off: as they were');
  const kp = L.parseImport('"Group","Title","Username","Password","URL","Notes"\n"Root/Internet","Beispiel-Cloud","testperson","pw","https://cloud.example.test","Recovery codes\n1047 2291\n3385 6102\n7741 9023"\n');
  assert.equal(kp.source, 'KeePass');
  assert.equal(L.importBackupCount(kp.entries), 1);
  // a file that is no export but backup codes: the import sends it to the backup code dialog
  assert.deepEqual(L.parseImport('Beispiel-Cloud backup codes\n1. 1047 2291\n2. 3385 6102\n3. 7741 9023\n'), { ok: false, code: 'backup_codes' });
  assert.equal(L.parseImport('name,url,username,password,note\nA,https://a.example.test,u,p,\n').ok, true, 'an export stays an export');
});
