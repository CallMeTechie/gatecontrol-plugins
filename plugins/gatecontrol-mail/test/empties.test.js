'use strict';

// 1.25.1 (server/empties.js): the empty entries of before 1.24.1 — made of a change of flags for a mail not stored here — become the mails
// they stand for, once after the update; real mails, however bare, and the mail server stay as they are.

const test = require('node:test');
const assert = require('node:assert/strict');
const empties = require('../server/empties');
const { withMail, ANNA, DAY } = require('./helpers');

const USER = 'anna@gmx.de';

async function setup(c) {
  c.mail.login(USER, 'geheim-123');
  const now = Date.now();
  c.mail.mail(USER, 'INBOX', { subject: 'Da', text: 'x', date: now - DAY });
  c.mail.mail(USER, 'INBOX', { subject: 'Verdeckt', text: 'x', date: now - 2 * DAY, flags: ['\\Seen'] });
  c.mail.mail(USER, 'INBOX', { subject: 'Weg', text: 'x', date: now - 3 * DAY });
  c.mail.mail(USER, 'INBOX', { subject: 'Uralt', text: 'x', date: now - 4000 * DAY });
  const bare = c.mail.mail(USER, 'INBOX', { subject: '', text: '', date: now - 5 * DAY, size: 90, messageId: ' ' });
  bare.envelope.from = [];
  const acc = await c.addGmx(ANNA);
  await c.tick();
  const hide = async (subject) => {
    const uid = [...c.mail.box(USER, 'INBOX').msgs.values()].find((m) => m.envelope.subject === subject).uid;
    const [f] = await c.db("SELECT id FROM folders WHERE role = 'inbox'");
    await c.db('DELETE FROM messages WHERE folder_id = ? AND uid = ?', [f.id, uid]);
    const at = now - 1000;
    await c.db('INSERT INTO messages (user_id, account_id, folder_id, uid, date, created_at, unread) VALUES (?, ?, ?, ?, ?, ?, 0)', [ANNA.id, acc.id, f.id, uid, at, at]);
    return uid;
  };
  return { acc, hide, rows: () => c.db('SELECT * FROM messages ORDER BY uid') };
}

test('an empty entry becomes its mail, one that is gone or too old goes, a bare real mail stays; once', () => withMail({}, async (host, c) => {
  const { hide, rows } = await setup(c);
  const bare = (await rows()).filter((m) => m.subject === '');
  assert.equal(bare.length, 1);
  await hide('Verdeckt');
  await hide('Uralt');
  const gone = await hide('Weg');
  c.mail.box(USER, 'INBOX').msgs.delete(gone);
  const size = c.mail.box(USER, 'INBOX').msgs.size;
  await host.gc.storage.delete(empties.KEY);
  assert.equal(await empties.tick(host.gc, Date.now()), true);
  const now = await rows();
  assert.ok(!now.some(empties.isEmpty));
  const back = now.find((m) => m.subject === 'Verdeckt');
  assert.deepEqual([back.unread, back.from_email, back.size > 0], [0, 'absender@example.com', true]);
  assert.ok(!now.some((m) => m.uid === gone || m.subject === 'Uralt'));
  assert.equal(now.find((m) => m.id === bare[0].id).uid, bare[0].uid);
  assert.equal(c.mail.box(USER, 'INBOX').msgs.size, size, 'nothing changed on the server');
  assert.equal(await empties.tick(host.gc, Date.now()), false, 'once');
  assert.ok(!host.logs.some((l) => /Verdeckt|anna@/.test(l.message)));
}));

test('an account that cannot be reached: tried again an hour later, nothing is lost', () => withMail({}, async (host, c) => {
  const { hide, rows, acc } = await setup(c);
  await hide('Verdeckt');
  await host.gc.storage.delete(empties.KEY);
  await c.db("UPDATE accounts SET state = 'auth_failed' WHERE id = ?", [acc.id]);
  const t = Date.now();
  await empties.tick(host.gc, t);
  assert.equal((await rows()).filter(empties.isEmpty).length, 1);
  await c.db("UPDATE accounts SET state = 'ok' WHERE id = ?", [acc.id]);
  assert.equal(await empties.tick(host.gc, t + 60000), false);
  assert.equal(await empties.tick(host.gc, t + 61 * 60000), true);
  assert.ok((await rows()).some((m) => m.subject === 'Verdeckt') && !(await rows()).some(empties.isEmpty));
}));
