'use strict';

// 1.20.4 „Löschen legt in den Papierkorb“ (server/trash.js): what lies in the trash goes for good only when the person chose it there —
// `purge: true`, or (apps without the field) listed in the trash and there for two minutes. Two parts of one selection with their
// conversations, the button pressed again, two calls at the same time, an old list: never for good. No trash folder: known names,
// the folders read again, else refused (no_trash) and nothing happens. Undo of a copy takes the copy only.

const test = require('node:test');
const assert = require('node:assert/strict');
const trash = require('../server/trash');
const { withMail, settle, ANNA, MARC } = require('./helpers');

const USER = 'anna@gmx.de';
const size = (c, p) => c.mail.box(USER, p).msgs.size;
const subjects = (c, p) => [...c.mail.box(USER, p).msgs.values()].map((m) => m.envelope.subject).sort();

/** `convs` conversations of `per` mails each in Anna's posteingang (the folders of login option `login`). */
async function setup(c, { convs = 3, per = 1, login = {}, rounds = 1 } = {}) {
  c.mail.login(USER, 'geheim-123', login);
  const now = Date.now();
  for (let i = 0; i < convs; i++) {
    for (let k = 0; k < per; k++) {
      c.mail.mail(USER, 'INBOX', { subject: `M${i}-${k}`, text: 'x', date: now - (i * 50 + k + 10) * 60000, messageId: `<m${i}-${k}@example.com>`, inReplyTo: k ? `<m${i}-0@example.com>` : null });
    }
  }
  const acc = await c.addGmx(ANNA);
  for (let i = 0; i < rounds; i++) await c.tick();
  const fs = (await c.as(ANNA)('GET', 'folders')).json.accounts.find((x) => x.accountId === acc.id).folders;
  const folder = (role) => fs.find((f) => f.role === role);
  const ids = async (q) => (await c.as(ANNA)('GET', 'messages/ids', null, q || { box: String(acc.id) })).json.ids;
  const del = async (b) => { const r = await c.as(ANNA)('POST', 'messages/delete', b); return { status: r.status, ...r.json }; };
  return { acc, fs, folder, ids, del };
}

/** The clock of trash.js `ms` ahead while fn runs. */
async function later(ms, fn) {
  const was = trash.clock.now;
  trash.clock.now = () => was() + ms;
  try { return await fn(); } finally { trash.clock.now = was; }
}

test('a selection in parts of 500 with its conversations: the second part names mail the first one moved — all of it is in the trash', () => withMail({}, async (host, c) => {
  const { ids, del } = await setup(c, { convs: 34, per: 18, rounds: 6 });
  const all = await ids();
  assert.equal(all.length, 612);
  const a = await del({ ids: all.slice(0, 500), threads: true });
  assert.ok(a.count > 500, 'the conversations go along');
  const b = await del({ ids: all.slice(500), threads: true });
  assert.deepEqual([a.status, b.status, a.purged, b.purged], [200, 200, [], []]);
  assert.ok(b.kept.length > 0);
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [0, 612]);
  // both undos bring everything back
  for (const r of [a, b]) if (r.undo) assert.equal((await c.as(ANNA)('POST', 'messages/undo', { token: r.undo.token })).json.failed, 0);
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [612, 0]);
}));

test('pressed again — right after, hours later, at the same time, while another device looks at the trash: never for good', () => withMail({}, async (host, c) => {
  const { ids, del, folder } = await setup(c, { convs: 4 });
  const all = await ids();
  // at the same time: the second call waits in the account's line and finds the mail moved
  const two = await Promise.all([del({ ids: all.slice(0, 2) }), del({ ids: all.slice(0, 2) })]);
  assert.deepEqual(two.map((r) => [r.status, r.purged]), [[200, []], [200, []]]);
  assert.equal((await del({ ids: all.slice(0, 2) })).status, 200);
  await later(5 * 3600000, async () => assert.deepEqual((await del({ ids: all.slice(0, 2) })).purged, []));
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [2, 2]);
  assert.equal((await c.list(ANNA, { box: 'all' })).items.length, 2);
  // the trash open somewhere else, the old list here: refused with words, nothing happens
  await c.list(ANNA, { folder: String(folder('trash').id) });
  const r = await del({ ids: all.slice(0, 2) });
  assert.deepEqual([r.status, r.error.code], [409, 'just_trashed']);
  assert.match(r.error.hint.de, /zwei Minuten/);
  assert.match(r.error.hint.en, /two minutes/);
  assert.equal(size(c, 'Papierkorb'), 2);
}));

test('without `purge`: for good only what was listed in the trash after it came there, two minutes later; the whole conversation shown as one row', () => withMail({}, async (host, c) => {
  const { ids, del, folder, fs } = await setup(c, { convs: 2, per: 3 });
  const all = await ids();
  const bin = { folder: String(folder('trash').id) };
  await c.list(ANNA, bin);
  await del({ ids: all });
  await later(3 * 60000, async () => {
    assert.deepEqual((await del({ ids: all })).purged, [], 'the trash was listed before they came');
    const rows = (await c.list(ANNA, bin)).items;
    assert.equal(rows.length, 2, 'one row per conversation');
    // someone else sees nothing of it and deletes nothing
    assert.equal((await c.as(MARC)('POST', 'messages/delete', { ids: [rows[0].id] })).status, 404);
    const r = await del({ ids: [rows[0].id], threads: true });
    assert.equal(r.purged.length, 3);
    assert.equal(r.undo, null);
    assert.equal(size(c, 'Papierkorb'), 3);
    // back in the posteingang and deleted again: the list of before does not count any more
    const rest = await ids(bin);
    const inbox = fs.find((f) => f.role === 'inbox').id;
    await c.as(ANNA)('POST', 'messages/move', { ids: rest, folderId: inbox });
    await del({ ids: rest });
    assert.deepEqual((await del({ ids: rest })).purged, []);
    assert.equal(size(c, 'Papierkorb'), 3);
  });
}));

test('moving into the trash counts like deleting; spam and mail put there elsewhere; „Papierkorb leeren“ (all with the trash folder)', () => withMail({}, async (host, c) => {
  const { ids, del, folder } = await setup(c, { convs: 3 });
  const all = await ids();
  await c.as(ANNA)('POST', 'messages/move', { ids: [all[0]], folderId: folder('trash').id });
  assert.deepEqual((await del({ ids: [all[0]] })).purged, []);
  await c.as(ANNA)('POST', 'messages/junk', { ids: [all[1]] });
  const s = await del({ ids: [all[1]] });
  assert.deepEqual([s.purged, s.undo.count], [[], 1]);
  assert.deepEqual([size(c, 'Spam'), size(c, 'Papierkorb')], [0, 2]);
  const r = await del({ all: true, folder: folder('trash').id });
  assert.equal(r.purged.length, 2);
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [1, 0]);
}));

test('`purge`: true takes only what lies in the trash, false never anything; the feature says so', () => withMail({}, async (host, c) => {
  const { ids, del } = await setup(c, { convs: 3 });
  const all = await ids();
  assert.ok((await c.as(ANNA)('GET', 'me')).json.features.includes('purge'));
  await del({ ids: all.slice(0, 2), purge: false });
  assert.deepEqual((await del({ ids: all.slice(0, 2), purge: false })).purged, []);
  const r = await del({ ids: [all[0], all[2]], purge: true });
  assert.deepEqual([r.purged, r.ids, r.count, r.undo], [[all[0]], [all[0]], 1, null]);
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [1, 1]);
  const bad = await del({ ids: [all[2]], purge: 'yes' });
  assert.deepEqual([bad.status, bad.error.field], [400, 'purge']);
}));

test('no trash folder: refused before anything happens, also for the mail of the other accounts; then the person makes one', () => withMail({}, async (host, c) => {
  const { ids, del, acc } = await setup(c, { convs: 2, login: { folders: { Gesendet: '\\Sent', Kunden: null } } });
  c.mail.login('anna2@web.de', 'geheim-123');
  c.mail.mail('anna2@web.de', 'INBOX', { subject: 'Web', text: 'x' });
  await c.addGmx(ANNA, { email: 'anna2@web.de' });
  await c.tick();
  const all = await ids({ box: 'all' });
  assert.equal(all.length, 3);
  for (const body of [{ ids: all }, { ids: all, purge: true }]) {
    const r = await del(body);
    assert.deepEqual([r.status, r.error.code, r.error.accountId], [409, 'no_trash', acc.id]);
    assert.match(r.error.hint.de, /keinen Papierkorb/);
  }
  assert.deepEqual([size(c, 'INBOX'), c.mail.box('anna2@web.de', 'INBOX').msgs.size, c.mail.box('anna2@web.de', 'Papierkorb').msgs.size], [2, 1, 0]);
  // a folder made meanwhile is found at once
  c.mail.logins.get(USER).boxes.set('INBOX.Trash', { ...c.mail.box(USER, 'Kunden'), path: 'INBOX.Trash', msgs: new Map() });
  const ok = await del({ ids: all });
  assert.deepEqual([ok.status, ok.purged, ok.undo.count], [200, [], 3]);
  assert.deepEqual([size(c, 'INBOX'), size(c, 'INBOX.Trash')], [0, 2]);
}));

test('the trash by its name where the server marks none; the marked one wins whatever the order', async () => {
  for (const name of ['Trash', 'Papierkorb', 'Deleted Items', 'Deleted Messages', 'Deleted', 'Gelöschte Objekte', 'Gelöschte Elemente', 'Geloeschte Objekte', 'Gelo\u0308schte Elemente', 'INBOX/Trash']) {
    await withMail({}, async (host, c) => {
      const { folder } = await setup(c, { convs: 1, login: { folders: { Gesendet: '\\Sent', [name]: null } } });
      assert.ok(folder('trash'), name);
    });
  }
  await withMail({}, async (host, c) => {
    const { ids, del } = await setup(c, { convs: 1, login: { folders: { 'Projekt/Deleted': null, Muell: '\\Trash' } } });
    await del({ ids: await ids() });
    assert.deepEqual([size(c, 'Projekt/Deleted'), size(c, 'Muell')], [0, 1]);
  });
});

test('undo of a copy without new UIDs takes the copy, not the same mail moved there afterwards', () => withMail({}, async (host, c) => {
  const { ids, folder } = await setup(c, { convs: 1 });
  c.mail.noUidPlus = true;
  const [id] = await ids();
  const cp = (await c.as(ANNA)('POST', 'messages/copy', { ids: [id], folderId: folder('archive').id })).json;
  await c.as(ANNA)('POST', 'messages/move', { ids: [id], folderId: folder('archive').id });
  assert.equal(size(c, 'Archiv'), 2);
  assert.equal((await c.as(ANNA)('POST', 'messages/undo', { token: cp.undo.token })).json.restored, 1);
  assert.deepEqual(subjects(c, 'Archiv'), ['M0-0']);
}));
