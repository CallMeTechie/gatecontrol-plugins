'use strict';

// Mail 1.20.1: a draft takes along the attachments of the mail it was written from, and says when one is not there any more
// (server/originals.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, settle, ANNA, MARC } = require('./helpers');
const mailstore = require('../server/mailstore');
const engine = require('../server/engine');

const pdf = (name, data) => [{ filename: name, contentType: 'application/pdf', data }];
const IN = 'INBOX';

/** Anna's forward of her newest mail, planned for later → { m, d, s }. */
async function planned(host, c, { mode = 'forward', send = true } = {}) {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', IN, { from: { address: 'shop@example.com' }, subject: 'Beleg', text: 'anbei', messageId: '<beleg@example.com>', attachments: pdf('Beleg.pdf', 'beleg-1') });
  await c.addGmx(ANNA);
  await c.tick();
  const [m] = (await c.list(ANNA, {})).items;
  const d = (await c.as(ANNA)('POST', 'drafts', { mode, replyTo: m.id, to: ['bo@web.de'], ...(mode === 'forward' ? {} : { attachments: [{ messageId: m.id, attachmentId: (await c.db('SELECT id FROM attachments'))[0].id }] }) })).json.draft;
  assert.deepEqual(d.attachments.map((x) => x.name), ['Beleg.pdf']);
  if (send) assert.equal((await c.as(ANNA)('POST', `drafts/${d.id}/send`, { sendAt: Date.now() + 3600000 })).status, 200);
  return { m, d };
}
/** Fetch Anna's inbox now. */
async function fetchNow(host, c) {
  const [a] = await c.db("SELECT * FROM accounts WHERE email = 'anna@gmx.de'");
  await engine.syncInbox(host.gc, a);
  await settle();
}
/** The mail goes from the server and from here; then `user` gets another one. */
async function another(host, c, m, user, mail) {
  c.mail.box('anna@gmx.de', IN).msgs.clear();
  await mailstore.remove(host.gc, [m.id]);
  const addr = `${user.name.toLowerCase()}@gmx.de`;
  if (!c.mail.logins.has(addr)) c.mail.login(addr, 'geheim-123');
  c.mail.mail(addr, IN, { from: { address: 'bank@example.com' }, subject: 'Auszug', text: 'x', ...mail });
  if (user === ANNA) await fetchNow(host, c); else await c.addGmx(user);
  await c.tick();
  const [got] = (await c.list(user, {})).items;
  assert.equal(got && got.subject, 'Auszug');
}
async function due(host, c) {
  await c.db('UPDATE outbox SET send_at = 1');
  await host.tick();
  await settle();
}
const sentFiles = (c) => c.mail.sent.map((x) => x.files.map((f) => [f.filename, f.data]));

async function stopped(host, c, d) {
  assert.equal(c.mail.sent.length, 0, 'nothing went out');
  const [o] = (await c.as(ANNA)('GET', 'outbox')).json.items;
  assert.deepEqual([o.state, o.error], ['failed', 'attachment_gone']);
  const n = host.notifications.filter((x) => x.topic === 'mail_failed');
  assert.equal(n.length, 1);
  assert.match(n[0].body, /Beleg\.pdf/);
  const back = (await c.as(ANNA)('GET', `drafts/${d.id}`)).json.draft;
  assert.deepEqual(back.attachments.map((x) => x.name), ['Beleg.pdf'], 'the draft stays');
  assert.ok(back.warnings.some((w) => w.kind === 'attachment_gone' && /Beleg\.pdf/.test(w.text)));
  const again = await c.as(ANNA)('POST', `drafts/${d.id}/send`, {});
  assert.deepEqual([again.status, again.json.error.code], [409, 'attachment_gone']);
  // without it the mail goes
  assert.equal((await c.as(ANNA)('PUT', `drafts/${d.id}`, { attachments: [] })).status, 200);
  assert.equal((await c.as(ANNA)('POST', `drafts/${d.id}/send`, {})).status, 200);
  await due(host, c);
  assert.deepEqual(sentFiles(c), [[]]);
}

test('a planned forward whose mail is gone: it stops with a notification, the draft stays (another person has mail too)', () => withMail({}, async (host, c) => {
  const { m, d } = await planned(host, c);
  await another(host, c, m, MARC, { attachments: pdf('Auszug.pdf', 'auszug-1') });
  await due(host, c);
  await stopped(host, c, d);
}));

test('the same with a newer mail of one\'s own, its attachment of the same name', () => withMail({}, async (host, c) => {
  const { m, d } = await planned(host, c);
  await another(host, c, m, ANNA, { messageId: '<neu@example.com>', attachments: pdf('Beleg.pdf', 'beleg-2') });
  await due(host, c);
  await stopped(host, c, d);
}));

test('a draft from before 1.20.1: a later mail is never taken; its own mail still is', () => withMail({}, async (host, c) => {
  const { m, d } = await planned(host, c);
  await c.db('UPDATE drafts SET reply_ref = NULL');
  await c.db('UPDATE draft_atts SET src_ref = NULL');
  await new Promise((r) => setTimeout(r, 5));
  await another(host, c, m, ANNA, { messageId: '<neu@example.com>', attachments: pdf('Beleg.pdf', 'beleg-2') });
  await due(host, c);
  await stopped(host, c, d);
}));
test('a draft from before 1.20.1 goes with its attachment', () => withMail({}, async (host, c) => {
  await planned(host, c);
  await c.db('UPDATE drafts SET reply_ref = NULL');
  await c.db('UPDATE draft_atts SET src_ref = NULL');
  await due(host, c);
  assert.deepEqual(sentFiles(c), [[['Beleg.pdf', 'beleg-1']]]);
}));

test('the mail came back under another number (moved on another device): the attachment goes along', () => withMail({}, async (host, c) => {
  const { m } = await planned(host, c);
  c.mail.mail('anna@gmx.de', IN, { from: { address: 'x@example.com' }, subject: 'Dazwischen', text: 'x' });
  const box = c.mail.box('anna@gmx.de', IN);
  const same = [...box.msgs.values()].find((x) => x.envelope.messageId === '<beleg@example.com>');
  box.msgs.delete(same.uid);
  await mailstore.remove(host.gc, [m.id]);
  await fetchNow(host, c);
  const nu = box.uidNext++;
  box.msgs.set(nu, { ...same, uid: nu });
  await fetchNow(host, c);
  const now = (await c.list(ANNA, {})).items.find((x) => x.subject === 'Beleg');
  assert.ok(now && now.id !== m.id);
  await due(host, c);
  assert.deepEqual(sentFiles(c), [[['Beleg.pdf', 'beleg-1']]]);
}));

test('„beantwortet“ is set at the mail that was answered only', () => withMail({}, async (host, c) => {
  const { m, d } = await planned(host, c, { mode: 'reply', send: false });
  await c.as(ANNA)('PUT', `drafts/${d.id}`, { attachments: [] });
  await c.as(ANNA)('POST', `drafts/${d.id}/send`, { sendAt: Date.now() + 3600000 });
  await another(host, c, m, MARC, {});
  await due(host, c);
  assert.equal(c.mail.sent.length, 1);
  assert.equal(c.mail.sent[0].message.inReplyTo, '<beleg@example.com>');
  assert.deepEqual((await c.db('SELECT answered FROM messages')).map((x) => x.answered), [0]);
  assert.ok([...c.mail.box('marc@gmx.de', IN).msgs.values()].every((x) => !x.flags.includes('\\Answered')));
}));
