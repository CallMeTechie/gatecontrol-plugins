'use strict';

// Mail 1.20.3: the one check of stored texts against the mail server (server/recheck.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, settle, ANNA, MARC } = require('./helpers');
const recheck = require('../server/recheck');
const engine = require('../server/engine');

const KEY = recheck.KEY;
const ahead = () => Date.now() + 60000;

/** Anna with mails eins … n (newest last), Marc with one → Anna's rows, newest first */
async function setup(host, c, n = 3, { both = true, files = true } = {}) {
  c.mail.login('anna@gmx.de', 'geheim-123');
  for (let i = 1; i <= n; i++) c.mail.mail('anna@gmx.de', 'INBOX', { from: { address: 'shop@example.com' }, subject: `M${i}`, text: `Text ${i}`, date: Date.now() - (n - i + 1) * 3600000, attachments: files ? [{ filename: `d${i}.pdf`, contentType: 'application/pdf', data: `datei-${i}` }] : [] });
  await c.addGmx(ANNA);
  if (both) {
    c.mail.login('marc@gmx.de', 'geheim-123');
    c.mail.mail('marc@gmx.de', 'INBOX', { from: { address: 'x@example.com' }, subject: 'Marc', text: 'Text Marc' });
    await c.addGmx(MARC);
  }
  await c.tick();
  await c.tick();
  await host.gc.storage.delete(KEY);
  recheck.reset();
  return c.db('SELECT * FROM messages WHERE user_id = ? ORDER BY date DESC', [ANNA.id]);
}
const texts = async (c) => Object.fromEntries((await c.db('SELECT m.subject, b.text FROM messages m JOIN bodies b ON b.message_id = m.id')).map((r) => [r.subject, r.text]));
const state = (host) => host.gc.storage.get(KEY);
async function toEnd(host, now = ahead()) {
  let n = 0;
  while (await recheck.tick(host.gc, now)) assert.ok(++n < 50);
  await settle();
  return n;
}

test('what differs is replaced with all that was made of it, what fits stays; once', () => withMail({}, async (host, c) => {
  const [m3, m2] = await setup(host, c);
  const all = await texts(c);
  assert.equal(all.M2, 'Text 2');
  await c.db("UPDATE bodies SET text = 'etwas anderes' WHERE message_id IN (?, ?)", [m2.id, m3.id]);
  await c.db("UPDATE attachments SET name = 'anders.pdf' WHERE message_id IN (?, ?)", [m2.id, m3.id]);
  for (const m of [m2, m3]) {
    await c.db("INSERT INTO ai_results (message_id, summary, at) VALUES (?, 'x', ?)", [m.id, Date.now()]);
    await c.db("INSERT INTO todo_taken (id, user_id, message_id, auto, at) VALUES (?, ?, ?, 0, ?)", [`todo:${m.id}:x`, ANNA.id, m.id, Date.now()]);
  }
  const [m1] = await c.db("SELECT * FROM messages WHERE subject = 'M1'");
  await c.db("INSERT INTO ai_results (message_id, summary, at) VALUES (?, 'bleibt', ?)", [m1.id, Date.now()]);
  const flags = JSON.stringify([...c.mail.box('anna@gmx.de', 'INBOX').msgs.values()].map((x) => x.flags));
  await toEnd(host);
  assert.deepEqual(await texts(c), all);
  assert.deepEqual((await c.db("SELECT name FROM attachments WHERE message_id = ?", [m3.id])).map((x) => x.name), ['d3.pdf']);
  assert.deepEqual((await c.db('SELECT summary FROM ai_results')).map((x) => x.summary), ['bleibt']);
  assert.equal((await c.db('SELECT 1 FROM todo_taken')).length, 0);
  const st = await state(host);
  assert.deepEqual([st.done, st.n, st.replaced, st.gone], [true, 4, 2, 0]);
  assert.equal(JSON.stringify([...c.mail.box('anna@gmx.de', 'INBOX').msgs.values()].map((x) => x.flags)), flags);
  assert.equal(await recheck.tick(host.gc, ahead()), false);
}));

test('one mail a run, newest first, the accounts in turn; a restart goes on there', () => withMail({}, async (host, c) => {
  await setup(host, c, 3, { files: false });
  const read = [];
  const was = engine.parsedNow;
  engine.parsedNow = async (gc, a, s, x, m) => { read.push(m.subject); return was(gc, a, s, x, m); };
  try {
    for (let i = 1; i <= 4; i++) { await recheck.tick(host.gc, ahead()); recheck.reset(); assert.equal(read.length, i); }
    assert.deepEqual(read, ['M3', 'Marc', 'M2', 'M1']);
    await toEnd(host);
    assert.equal(read.length, 4);
  } finally { engine.parsedNow = was; }
}));

test('a mail with files is told by its structure, nothing of it is loaded; an older mail is left alone', () => withMail({}, async (host, c) => {
  const [m2, m1] = await setup(host, c, 2);
  const read = [];
  const was = engine.parsedNow;
  engine.parsedNow = async (gc, a, s, x, m) => { read.push(m.subject); return was(gc, a, s, x, m); };
  try {
    await toEnd(host);
    assert.deepEqual(read, ['Marc'], 'the one without files');
    read.length = 0;
    // another size or another name: read
    await c.db('UPDATE attachments SET size = 900000 WHERE message_id = ?', [m2.id]);
    await c.db("UPDATE bodies SET text = 'anders' WHERE message_id = ?", [m1.id]);
    await c.db("UPDATE attachments SET name = 'x.pdf' WHERE message_id = ?", [m1.id]);
    await c.db('UPDATE messages SET date = ? WHERE id = ?', [Date.now() - 31 * 86400000, m1.id]);
    await host.gc.storage.delete(KEY);
    await toEnd(host);
    assert.deepEqual(read, ['M2', 'Marc']);
    assert.equal((await c.db('SELECT size FROM attachments WHERE message_id = ?', [m2.id]))[0].size, 7);
    assert.equal((await texts(c)).M1, 'anders');
  } finally { engine.parsedNow = was; }
}));

test('not on the server any more: the text stays, the AI\'s result goes', () => withMail({}, async (host, c) => {
  const [m] = await setup(host, c, 1);
  await c.db("INSERT INTO ai_results (message_id, summary, at) VALUES (?, 'x', ?)", [m.id, Date.now()]);
  c.mail.box('anna@gmx.de', 'INBOX').msgs.clear();
  await toEnd(host);
  assert.equal((await texts(c)).M1, 'Text 1');
  assert.equal((await c.db('SELECT 1 FROM ai_results')).length, 0);
  assert.equal((await state(host)).gone, 1);
}));

test('the server does not answer: the account waits, the other one goes on; the same mail again, five times at most', () => withMail({}, async (host, c) => {
  await setup(host, c, 1, { files: false });
  const was = engine.parsedNow;
  let tries = 0;
  engine.parsedNow = async (gc, a, s, x, m) => { if (m.subject !== 'M1') return was(gc, a, s, x, m); tries++; throw Object.assign(new Error('x'), { code: 'busy' }); };
  try {
    let now = ahead();
    for (let i = 0; i < 6; i++) await recheck.tick(host.gc, now);
    assert.equal(tries, 1);
    assert.equal((await state(host)).n, 1, 'the other account is through');
    for (let i = 0; i < 5; i++) { now += recheck.AGAIN_MS + 1; await recheck.tick(host.gc, now); await recheck.tick(host.gc, now); }
    assert.equal(tries, 5);
    assert.equal((await state(host)).done, true);
    assert.equal((await texts(c)).M1, 'Text 1');
  } finally { engine.parsedNow = was; }
}));

test('only where more than one person uses Mail, only texts stored near the coming of the mail, and none that came later', () => withMail({}, async (host, c) => {
  const [m] = await setup(host, c, 1, { both: false, files: false });
  await c.db("UPDATE bodies SET text = 'anders'");
  await toEnd(host);
  assert.equal((await texts(c)).M1, 'anders');
  await c.addGmx(MARC);
  await host.gc.storage.delete(KEY);
  await c.db('UPDATE bodies SET at = ? WHERE message_id = ?', [m.created_at + 3 * 60000, m.id]);
  await toEnd(host);
  assert.equal((await texts(c)).M1, 'anders', 'opened long after');
  await c.db('UPDATE bodies SET at = ? WHERE message_id = ?', [m.created_at + 1, m.id]);
  await host.gc.storage.delete(KEY);
  await toEnd(host, m.created_at - 1);
  assert.equal((await texts(c)).M1, 'anders', 'from after the update');
  await host.gc.storage.delete(KEY);
  await toEnd(host);
  assert.equal((await texts(c)).M1, 'Text 1');
}));
