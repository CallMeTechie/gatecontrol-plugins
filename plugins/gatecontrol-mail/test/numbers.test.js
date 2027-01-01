'use strict';

// Mail 1.20.2: a number is given once (server/store.js add, migration 019), what a mail had goes with it, and the one-time tidying
// (server/tidy.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withMail, settle, DIR, ANNA } = require('./helpers');
const store = require('../server/store');
const mailstore = require('../server/mailstore');
const tidy = require('../server/tidy');

const sql = fs.readFileSync(path.join(DIR, 'migrations', '019_numbers.sql'), 'utf8');
const TABLES = [...sql.matchAll(/CREATE TRIGGER (\w+)_number /g)].map((m) => m[1]);
const now = () => Math.floor((Date.now() - Date.UTC(2020, 0, 1)) / 1000);

test('every table with numbers of its own takes them from store.add', () => {
  const files = fs.readdirSync(path.join(DIR, 'server')).filter((f) => f.endsWith('.js'));
  const src = files.map((f) => fs.readFileSync(path.join(DIR, 'server', f), 'utf8')).join('\n');
  assert.ok(TABLES.length >= 19);
  for (const t of TABLES) {
    const all = src.match(new RegExp(`INSERT (OR \\w+ )?INTO ${t}\\b`, 'g')) || [];
    const added = src.match(new RegExp(`store\\.add\\(gc, [\`']INSERT INTO ${t} \\(`, 'g')) || [];
    assert.ok(all.length > 0 && all.length === added.length, `${t}: ${added.length} of ${all.length}`);
  }
});

test('a number that was removed is not given again; a clock far off makes no longer one', () => withMail({}, async (host, c) => {
  const gc = host.gc;
  const group = async () => Number((await store.add(gc, 'INSERT INTO card_groups (user_id, name, color, created_at) VALUES (?, ?, ?, ?)', [ANNA.id, 'A', null, 1])).lastInsertRowid);
  const at = now();
  const first = await group();
  assert.ok(first >= at && first <= at + 5);
  await c.db('DELETE FROM card_groups WHERE id = ?', [first]);
  const second = await group();
  assert.ok(second > first);
  // above the highest there is and the highest that went, whatever the clock says
  const real = Date.now;
  try {
    Date.now = () => Date.UTC(1990, 0, 1);
    assert.equal(await group(), second + 1);
    await c.db('DELETE FROM card_groups');
    assert.equal(await group(), second + 2);
    Date.now = () => Date.UTC(2300, 0, 1);
    assert.equal(await group(), 2000000000);
  } finally { Date.now = real; }
}));

/** Anna's two mails with everything kept about them → rows, newest first */
async function two(host, c) {
  c.mail.login('anna@gmx.de', 'geheim-123');
  for (const n of ['eins', 'zwei']) c.mail.mail('anna@gmx.de', 'INBOX', { from: { address: 'shop@example.com' }, subject: n, text: `Text ${n}`, attachments: [{ filename: `${n}.pdf`, contentType: 'application/pdf', data: n }] });
  await c.addGmx(ANNA);
  await c.tick();
  const rows = await c.db('SELECT * FROM messages ORDER BY id');
  for (const m of rows) {
    await c.db('INSERT INTO ai_results (message_id, summary, at) VALUES (?, ?, ?)', [m.id, `Kurz ${m.subject}`, m.created_at + 1]);
    await c.db('INSERT INTO image_once (message_id, at) VALUES (?, ?)', [m.id, m.created_at + 1]);
    await c.db('INSERT INTO todo_done (id, user_id, message_id, at) VALUES (?, ?, ?, ?)', [`todo:${m.id}:x`, ANNA.id, m.id, m.created_at + 1]);
    await c.db('INSERT INTO todo_taken (id, user_id, message_id, auto, at) VALUES (?, ?, ?, 0, ?)', [`todo:${m.id}:x`, ANNA.id, m.id, m.created_at + 1]);
    await c.db("INSERT INTO invitations (user_id, kind, message_id, method, uid, ics, created_at) VALUES (?, 'mail', ?, 'request', 'u', '', ?)", [ANNA.id, m.id, m.created_at + 1]);
  }
  return rows;
}
const KEPT = ['bodies', 'ai_results', 'image_once', 'todo_done', 'todo_taken', 'attachments'];
const count = async (c, id) => Object.fromEntries(await Promise.all([...KEPT, 'invitations'].map(async (t) => [t, (await c.db(`SELECT COUNT(*) AS n FROM ${t} WHERE message_id = ?`, [id]))[0].n])));
const ALL = { bodies: 1, ai_results: 1, image_once: 1, todo_done: 1, todo_taken: 1, attachments: 1, invitations: 1 };
const NONE = Object.fromEntries(Object.keys(ALL).map((k) => [k, 0]));

test('what a mail had goes with it, whoever removes it; the other one keeps all', () => withMail({}, async (host, c) => {
  const [a, b] = await two(host, c);
  assert.deepEqual(await count(c, a.id), ALL);
  await c.db('DELETE FROM messages WHERE id = ?', [a.id]);
  assert.deepEqual(await count(c, a.id), { ...NONE, attachments: 1 }, 'its files go in mailstore.remove');
  assert.deepEqual(await count(c, b.id), ALL);
  await mailstore.remove(host.gc, [b.id]);
  assert.deepEqual(await count(c, b.id), NONE);
  assert.equal((await c.db('SELECT COUNT(*) AS n FROM invitations'))[0].n, 2, 'an invitation stays with its event');
}));

test('the tidying: what is older than its mail goes once and is read again on opening; what fits stays', () => withMail({}, async (host, c) => {
  const [a, b] = await two(host, c);
  const [file] = await c.db('SELECT media_id FROM attachments WHERE message_id = ?', [a.id]);
  // as if the mail had come after all that is kept under its number
  await c.db('UPDATE messages SET created_at = created_at + 60000, snippet = ? WHERE id = ?', ['falsch', a.id]);
  await c.db("UPDATE bodies SET text = 'falsch' WHERE message_id = ?", [a.id]);
  await c.db('INSERT INTO bodies (message_id, text, bytes, at, used_at) VALUES (999, ?, 1, 1, 1)', ['ohne Mail']);
  await c.db("INSERT INTO attachments (id, message_id, name, mime) VALUES (999, 999, 'x', 'x/y')");
  await host.gc.storage.delete(tidy.KEY);
  assert.equal(await tidy.tick(host.gc), true);
  assert.deepEqual(await count(c, a.id), NONE);
  assert.deepEqual(await count(c, b.id), ALL);
  assert.deepEqual(await count(c, 999), NONE);
  if (file.media_id) assert.equal(await host.gc.media.info(file.media_id).catch(() => null), null);
  const r = (await c.as(ANNA)('GET', `messages/${a.id}`)).json;
  await settle();
  assert.match(JSON.stringify(r), /Text eins/);
  assert.match(JSON.stringify(r), /eins\.pdf/);
  assert.equal((await c.db('SELECT snippet FROM messages WHERE id = ?', [a.id]))[0].snippet, 'Text eins');
  assert.equal(await tidy.tick(host.gc), false, 'once');
}));

test('the tidying goes on where a run stopped', () => withMail({}, async (host, c) => {
  await two(host, c);
  await host.gc.storage.delete(tidy.KEY);
  assert.equal(await tidy.tick(host.gc, () => 0), true);
  assert.deepEqual({ ...(await host.gc.storage.get(tidy.KEY)), n: 0 }, { part: 'texts', from: 0, n: 0 });
  await tidy.tick(host.gc);
  assert.equal((await host.gc.storage.get(tidy.KEY)).done, true);
}));
