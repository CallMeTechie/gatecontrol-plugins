'use strict';

// 1.20.4 „Löschen legt in den Papierkorb“: what lies in the trash goes for good only when the call says the person chose it there
// (`purge: true`, or the whole trash folder as the range). Two parts of one selection with their conversations, the button pressed
// again, two calls at the same time, an old list: never. Which folder is the trash (and any other role), none: refused (no_trash)
// and nothing happens. Undo of a copy takes the copy only, or nothing.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, ANNA } = require('./helpers');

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

test('an app without `purge`: mail in the trash stays there — pressed again, at the same time, with the trash open elsewhere; it says what to do', () => withMail({}, async (host, c) => {
  const { ids, del, folder } = await setup(c, { convs: 4 });
  const all = await ids();
  // at the same time: the second call waits in the account's line and finds the mail moved
  const two = await Promise.all([del({ ids: all.slice(0, 2) }), del({ ids: all.slice(0, 2) })]);
  assert.ok(two.every((r) => r.status === 200 && !r.purged.length));
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [2, 2]);
  const bin = { folder: String(folder('trash').id) };
  await c.list(ANNA, bin);
  await ids(bin);
  const r = await del({ ids: all.slice(0, 2), threads: true });
  assert.deepEqual([r.status, r.error.code], [409, 'in_trash']);
  assert.match(r.error.hint.de, /App aktualisieren/);
  assert.match(r.error.hint.en, /update the app/);
  // together with others: those go into the trash, the rest stays there
  const mixed = await del({ ids: all.slice(0, 3) });
  assert.deepEqual([mixed.status, mixed.purged, mixed.kept.length, mixed.undo.count], [200, [], 2, 1]);
  assert.deepEqual([size(c, 'INBOX'), size(c, 'Papierkorb')], [1, 3]);
  // moved there by hand, taken out and put back by „Rückgängig“: the same
  const inbox = folder('inbox').id;
  const out = (await c.as(ANNA)('POST', 'messages/move', { ids: [all[0]], folderId: inbox })).json;
  await c.as(ANNA)('POST', 'messages/undo', { token: out.undo.token });
  assert.equal((await del({ ids: [all[0]] })).status, 409);
  assert.equal(size(c, 'Papierkorb'), 3);
}));

test('the whole trash folder as the range is emptied; spam goes into the trash first', () => withMail({}, async (host, c) => {
  const { ids, del, folder } = await setup(c, { convs: 3 });
  const all = await ids();
  await c.as(ANNA)('POST', 'messages/junk', { ids: [all[1]] });
  const s = await del({ ids: [all[1]] });
  assert.deepEqual([s.purged, s.undo.count, size(c, 'Spam'), size(c, 'Papierkorb')], [[], 1, 0, 1]);
  await c.as(ANNA)('POST', 'messages/move', { ids: [all[0]], folderId: folder('trash').id });
  assert.deepEqual((await del({ all: true, folder: folder('trash').id, purge: false })).purged, []);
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

/** The roles Anna's folders get: { role: path } — `login`: the folders in the order the server lists them. */
async function rolesOf(folders, { guess = {} } = {}) {
  return withMail({}, async (host, c) => {
    c.mail.login(USER, 'geheim-123', { folders });
    for (const [p, use] of Object.entries(guess)) c.mail.box(USER, p).guess = use;
    await c.addGmx(ANNA);
    await c.tick();
    const rows = await c.db('SELECT path, role FROM folders WHERE role IS NOT NULL');
    return Object.fromEntries(rows.map((r) => [r.role, r.path]));
  });
}

test('which folder is the trash: the server\'s mark, then a usual name on top or right below INBOX, then a rarer one; never a subfolder, never one of two', async () => {
  const S = { Gesendet: '\\Sent' };
  for (const name of ['Trash', 'Papierkorb', 'Deleted Items', 'Deleted Messages', 'Deleted', 'Gelöschte Objekte', 'Gelöschte Nachrichten', 'Gelo\u0308schte Elemente', 'INBOX/Trash']) assert.equal((await rolesOf({ ...S, [name]: null })).trash, name);
  for (const [folders, want] of [
    [{ 'Deleted Messages': null, Trash: null }, 'Trash'],
    [{ 'Projekte/Deleted': null, Trash: null }, 'Trash'],
    [{ 'Kunden/Gelöscht': null, Papierkorb: null }, 'Papierkorb'],
    [{ 'Kunden/Gelöscht': null }, undefined],
    [{ 'Alt/Papierkorb': null }, undefined],
    [{ Trash: null, Papierkorb: null }, undefined],
    [{ Trash: null, Muell: '\\Trash' }, 'Muell'],
    [{ Trash: null, '[Gmail]/Bin': '\\Trash' }, '[Gmail]/Bin'],
    [{ A: '\\Trash', B: '\\Trash', Trash: null }, undefined],
  ]) assert.equal((await rolesOf({ ...S, ...folders })).trash, want, JSON.stringify(folders));
  // what gc.mail guesses by the name on a server without marks (a language not in the lists) counts on top only
  assert.equal((await rolesOf({ Corbeille: null }, { guess: { Corbeille: '\\Trash' } })).trash, 'Corbeille');
  assert.equal((await rolesOf({ 'Projekte/Deleted': null }, { guess: { 'Projekte/Deleted': '\\Trash' } })).trash, undefined);
  // the other roles alike
  const r = await rolesOf({ 'Alt/Sent': null, Gesendet: null, 'Alt/Spam': null, Archiv: null, Archive: null, Drafts: null, Entwurf: '\\Drafts' });
  assert.deepEqual([r.sent, r.junk, r.archive, r.drafts], ['Gesendet', undefined, undefined, 'Entwurf']);
  // 1.20.5 „Gesendet“: the first of several equal ones, also further down — the server's mark before both
  assert.equal((await rolesOf({ Sent: null, Gesendet: null })).sent, 'Sent');
  assert.equal((await rolesOf({ 'Mail/Sent': null })).sent, 'Mail/Sent');
  assert.equal((await rolesOf({ 'Mail/Sent': null, Raus: '\\Sent' })).sent, 'Raus');
});

test('a second folder of the same name kind comes later: the one in use stays the trash', () => withMail({}, async (host, c) => {
  const { ids, del, folder } = await setup(c, { convs: 2, login: { folders: { Papierkorb: null } } });
  const was = folder('trash').id;
  const boxes = c.mail.logins.get(USER).boxes;
  const more = new Map([...boxes].map(([k, v]) => [k, v]));
  boxes.clear();
  boxes.set('Trash', { ...more.get('Papierkorb'), path: 'Trash', msgs: new Map() });
  for (const [k, v] of more) boxes.set(k, v);
  await c.db('UPDATE folders SET role = NULL WHERE id <> ? AND role = ?', [was, 'trash']);
  const engine = require('../server/engine');
  const [a] = await c.db('SELECT * FROM accounts');
  await engine.relist(host.gc, a);
  await del({ ids: await ids() });
  assert.deepEqual([size(c, 'Papierkorb'), size(c, 'Trash')], [2, 0]);
}));

test('undo of a copy: the copy goes, never the original — what is not certain stays and counts as failed', async () => {
  for (const noUid of [false, true]) {
    await withMail({}, async (host, c) => {
      const { ids, folder } = await setup(c, { convs: 1 });
      c.mail.noUidPlus = noUid;
      const [id] = await ids();
      const archive = folder('archive').id;
      const post = async (p, b) => (await c.as(ANNA)('POST', `messages/${p}`, b)).json;
      const copies = async () => post('copy', { ids: [id], folderId: archive });
      // the copy alone
      let cp = await copies();
      assert.deepEqual([(await post('undo', { token: cp.undo.token })).restored, size(c, 'INBOX'), size(c, 'Archiv')], [1, 1, 0]);
      // the copy removed elsewhere, the original moved there
      cp = await copies();
      c.mail.box(USER, 'Archiv').msgs.clear();
      const mv = await post('move', { ids: [id], folderId: archive });
      let u = await post('undo', { token: cp.undo.token });
      assert.deepEqual([u.restored, u.failed, size(c, 'INBOX'), size(c, 'Archiv')], [0, 1, 0, 1], `without UIDs: ${noUid}`);
      await post('undo', { token: mv.undo.token });
      // copied, then the original moved there too: two of them
      const [now] = await ids();
      cp = await post('copy', { ids: [now], folderId: archive });
      await post('move', { ids: [now], folderId: archive });
      u = await post('undo', { token: cp.undo.token });
      assert.ok(size(c, 'Archiv') >= 1);
      assert.deepEqual([u.restored, u.failed], noUid ? [0, 1] : [1, 0]);
    });
  }
});

test('1.20.5: several folders may be the trash: the refusal names them', () => withMail({}, async (host, c) => {
  const { ids, del } = await setup(c, { convs: 1, login: { folders: { Trash: null, Papierkorb: null } } });
  const r = await del({ ids: await ids() });
  assert.deepEqual([r.status, r.error.code, size(c, 'INBOX')], [409, 'no_trash', 1]);
  assert.match(r.error.hint.de, /Trash, Papierkorb/);
  assert.equal(r.error.message, r.error.hint.de);
}));

test('1.20.5: the copy of a sent mail: the folder in use stays „Gesendet“; none: the person hears it, once a day', () => withMail({}, async (host, c) => {
  const { acc } = await setup(c, { convs: 0, login: { folders: { 'Alt/Gesendet': null } } });
  const engine = require('../server/engine');
  const relist = async () => engine.relist(host.gc, (await c.db('SELECT * FROM accounts'))[0]);
  const sent = async () => (await c.db("SELECT path FROM folders WHERE role = 'sent'")).map((r) => r.path);
  const boxes = c.mail.logins.get(USER).boxes;
  const send = async (subject) => {
    const d = (await c.as(ANNA)('POST', 'drafts', { accountId: acc.id, to: [{ email: 'tim@example.com' }], subject, html: '<p>x</p>' })).json;
    const id = (d.draft || d).id;
    const r = await c.as(ANNA)('POST', `drafts/${id}/send`, {});
    assert.equal(r.status, 200, JSON.stringify(r.json));
    await c.db('UPDATE outbox SET send_at = 1');
    await c.tick();
  };
  // another one on top comes later: the one in use stays, the copy lands there
  boxes.set('Sent', { ...boxes.get('Alt/Gesendet'), path: 'Sent', msgs: new Map() });
  await relist();
  assert.deepEqual(await sent(), ['Alt/Gesendet']);
  await send('Eins');
  assert.deepEqual(c.mail.appended.map((x) => x.path), ['Alt/Gesendet']);
  // none any more
  boxes.delete('Sent');
  boxes.delete('Alt/Gesendet');
  await relist();
  const told = () => host.notifications.filter((n) => /Gesendet/.test(n.title));
  await send('Zwei');
  await send('Drei');
  assert.equal(c.mail.sent.length, 3, 'all are out');
  assert.equal(told().length, 1);
  assert.match(told()[0].body, /Zwei/);
}));
