'use strict';

// Pinnwand and Packlisten in the real hub (server/boardsync.js) with more notes than one run reads: what is left is read by the next
// runs, what is new or deleted meanwhile comes at once, and nothing starts over.

const test = require('node:test');
const assert = require('node:assert/strict');
const { ANNA, TIM, MIN } = require('./helpers');
const { linked } = require('./linked');
const boardsync = require('../server/boardsync');
const config = require('../server/config');
const members = require('../server/members');
const tz = require('../server/tz');

const DAY = 24 * 60 * MIN;
const LISTS = 70; // one to a page; a run reads 30
const long = Array.from({ length: 90 }, (_, k) => '- [ ] ' + `${k} `.padEnd(78, 'x')).join('\n');

const many = (fn) => linked({}, async (x) => {
  boardsync.state.noTimer = true;
  const sync = async (opts = {}) => {
    const cfg = await config.load(x.famHost.gc);
    return boardsync.sync(x.famHost.gc, await members.load(x.famHost.gc, tz.localDate(Date.now(), cfg.tz)), cfg, Date.now(), opts);
  };
  const titles = async () => (await x.fam(ANNA)('GET', '/board')).json.checklists.map((c) => c.title);
  await x.fam(ANNA)('POST', '/board/checklists', { title: 'Klein', items: ['a'] });
  await sync();
  const nb = (await x.hubHost().gc.db.query("SELECT id FROM notebooks WHERE bound_key = 'packlisten'")).rows[0].id;
  x.clock.add(MIN);
  const ids = [];
  for (let i = 0; i < LISTS; i++) { ids.push((await x.hub(ANNA)('POST', 'notes', { notebookId: nb, title: `Liste ${i}`, body: long })).json.note.id); x.clock.add(1000); }
  x.clock.add(MIN);
  try { await fn({ x, sync, titles, ids, nb, add: async (title) => (await x.hub(ANNA)('POST', 'notes', { notebookId: nb, title, body: '- [ ] neu' })).json.note.id }); } finally { boardsync.stop(); }
});

for (const first of ['changes since the last pull', 'the first pull of everything']) {
  test(`${first} is more than one run reads: the rest comes with the next runs, new and deleted ones at once`, () => many(async ({ x, sync, titles, ids, add }) => {
    if (/first/.test(first)) Object.assign(boardsync.state.st, { since: {}, rest: {}, fullAt: 0, pulledAt: 0 });
    const a = await sync({ pull: true });
    assert.equal(a.error, undefined);
    assert.equal((await titles()).length, 30 + 1, 'the newest');
    // meanwhile: one deleted that is here already, one that is not yet, a new one
    await x.hub(ANNA)('DELETE', `notes/${ids[65]}`);
    await x.hub(ANNA)('DELETE', `notes/${ids[3]}`);
    await add('Neu');
    x.clock.add(MIN);
    await sync(); // the background run goes on by itself, without being told
    let t = await titles();
    assert.deepEqual([t.includes('Neu'), t.includes('Liste 65')], [true, false]);
    assert.ok(t.length > 50, String(t.length));
    // (the state is as after a restart)
    boardsync.state.st = null;
    x.clock.add(MIN);
    await sync();
    t = await titles();
    assert.deepEqual(t.slice().sort(), ['Klein', 'Neu', ...Array.from({ length: LISTS }, (_, i) => `Liste ${i}`).filter((y) => !['Liste 65', 'Liste 3'].includes(y))].sort());
    x.clock.add(MIN);
    const quiet = await sync({ pull: true });
    assert.deepEqual([quiet.calls, quiet.pulled], [2, 0], 'done: nothing is read again');
  }));
}

test('more than one run reads, and changes in Familie at the same time: both get through', () => many(async ({ x, sync, titles, ids }) => {
  await sync({ pull: true });
  // the calls of a run are limited: changes of Familie take most of them
  for (let i = 0; i < 45; i++) await x.famHost.gc.db.run('INSERT INTO board_notes (text, color, pinned, author_id, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)', [`n${i}`, 'yellow', TIM.id, Date.now(), Date.now()]);
  for (let i = 0; i < 5; i++) { x.clock.add(MIN); assert.equal((await sync()).error, undefined); }
  assert.equal((await titles()).length, LISTS + 1);
  assert.equal((await x.hub(ANNA)('GET', `notes/${ids[0]}`)).status, 200);
  assert.equal((await x.hubHost().gc.db.query("SELECT COUNT(*) AS n FROM notes WHERE body LIKE 'n%' AND deleted_at IS NULL")).rows[0].n, 45);
  // the daily pull of everything does not remove what it did not get to
  x.clock.add(DAY);
  for (let i = 0; i < 4; i++) { await sync(); x.clock.add(MIN); }
  assert.equal((await titles()).length, LISTS + 1);
}));

// ─── the move ────────────────────────────

const ITEMS = 200;
const text = (i, k) => `${i}-${k} `.padEnd(80, 'ä');
/** `n` packing lists as long as they get, in Familie, whose hub knows nothing yet; fn({ x, sync, inFamilie, inHub }) */
const moving = (n, fn) => linked({}, async (x) => {
  boardsync.state.noTimer = true;
  const db = x.famHost.gc.db;
  const sync = async (opts = {}) => {
    const cfg = await config.load(x.famHost.gc);
    return boardsync.sync(x.famHost.gc, await members.load(x.famHost.gc, tz.localDate(Date.now(), cfg.tz)), cfg, Date.now(), opts);
  };
  for (let i = 0; i < n; i++) {
    const id = Number((await db.run('INSERT INTO checklists (title, created_by, created_at, updated_at) VALUES (?, ?, ?, ?)', [`Liste ${i}`, ANNA.id, Date.now(), Date.now()])).lastInsertRowid);
    for (let k = 0; k < ITEMS; k++) await db.run('INSERT INTO checklist_items (checklist_id, text, done, sort, created_at) VALUES (?, ?, ?, ?, ?)', [id, text(i, k), k % 2, k, Date.now()]);
  }
  await x.fam(TIM)('POST', '/board/notes', { text: 'Fußball fällt aus' });
  const sorted = (l) => l.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const inFamilie = async () => sorted((await x.fam(ANNA)('GET', '/board')).json.checklists.map((c) => [c.title, c.items.map((y) => [y.text, !!y.done])]));
  const inHub = async () => sorted((await x.hubHost().gc.db.query("SELECT n.title, n.body FROM notes n JOIN notebooks b ON b.id = n.notebook_id WHERE b.bound_key = 'packlisten' AND n.deleted_at IS NULL")).rows
    .map((r) => [r.title, r.body.split('\n').filter((l) => /^- \[/.test(l)).map((l) => [l.slice(6), l[3] !== ' '])]));
  try { await fn({ x, sync, inFamilie, inHub }); } finally { boardsync.stop(); }
});

test('many long packing lists move to the hub, in calls it takes', () => moving(36, async ({ x, sync, inFamilie, inHub }) => {
  const was = await inFamilie();
  const sizes = [];
  x.onCall = (c) => { if (c.name === 'notes_import') sizes.push(Buffer.byteLength(JSON.stringify(c.payload))); };
  const r = await sync();
  assert.deepEqual([r.error, r.migrated], [undefined, true]);
  assert.ok(sizes.length > 2 && Math.max(...sizes) <= 300 * 1024, JSON.stringify(sizes));
  assert.deepEqual(await inHub(), was);
  for (let i = 0; i < 3; i++) { x.clock.add(MIN); assert.equal((await sync()).error, undefined); }
  assert.deepEqual(await inFamilie(), was);
  assert.deepEqual(await inHub(), was);
  // both ways afterwards, also at the end of a long list
  const c = (await x.fam(ANNA)('GET', '/board')).json.checklists.find((l) => l.title === 'Liste 7');
  assert.equal((await x.fam(ANNA)('PATCH', `/board/checklists/${c.id}/items/${c.items[198].id}`, { done: true })).status, 200);
  await sync();
  assert.deepEqual((await inHub()).find((l) => l[0] === 'Liste 7')[1][198], [text(7, 198), true]);
  assert.equal((await x.famHost.gc.db.query('SELECT COUNT(*) AS n FROM checklist_items WHERE checklist_id = ? AND hub_item IS NULL', [c.id])).rows[0].n, 0);
  const db = x.hubHost().gc.db;
  const note = (await db.query("SELECT id FROM notes WHERE title = 'Liste 8'")).rows[0];
  const edit = async (from, to) => { const now = (await db.query('SELECT body FROM notes WHERE id = ?', [note.id])).rows[0]; assert.equal((await x.hub(ANNA)('PATCH', `notes/${note.id}`, { body: now.body.replace(from, to) })).status, 200); };
  x.clock.add(MIN);
  await edit(text(8, 199), 'ganz neu');
  // … and once more while Familie fetches the parts: then it comes with the next pull
  let once = true;
  x.onCall = async (q) => { if (once && q.name === 'notes_list' && q.payload.id === note.id) { once = false; x.clock.add(1000); await edit(text(8, 0), 'vorn neu'); } };
  const seen8 = async () => (await inFamilie()).find((l) => l[0] === 'Liste 8')[1];
  await sync({ pull: true });
  assert.equal(once, false);
  assert.deepEqual(await seen8(), was.find((l) => l[0] === 'Liste 8')[1], 'never half of it');
  await sync({ pull: true });
  const l8 = await seen8();
  assert.deepEqual([l8.length, l8[0][0], l8[199][0]], [ITEMS, 'vorn neu', 'ganz neu']);
}));

test('the move breaks off in the middle: Familie keeps its board and works on, and the next try takes it as it is by then', () => moving(24, async ({ x, sync, inFamilie, inHub }) => {
  let calls = 0;
  x.onCall = (c) => { if (c.name === 'notes_import' && ++calls === 3) throw Object.assign(new Error('away'), { code: 'ERR_SERVICE_UNAVAILABLE' }); };
  assert.ok((await sync()).error);
  const me = x.fam(ANNA);
  let b = (await me('GET', '/board')).json;
  assert.deepEqual([b.home.home, b.checklists.length, b.notes.length], ['familie', 24, 1]);
  assert.ok((await inHub()).length > 0, 'some are there already');
  // Familie is what counts meanwhile: changed, deleted, new
  x.clock.add(MIN);
  const of = (t) => b.checklists.find((c) => c.title === t);
  assert.equal((await me('PATCH', `/board/checklists/${of('Liste 0').id}/items/${of('Liste 0').items[0].id}`, { done: true })).status, 200);
  assert.equal((await me('DELETE', `/board/checklists/${of('Liste 1').id}`)).status, 200);
  assert.equal((await me('POST', '/board/checklists', { title: 'Neu', items: ['Pass'] })).status, 200);
  assert.equal((await me('PATCH', `/board/notes/${b.notes[0].id}`, { text: 'Fußball findet statt' })).status, 200);
  const want = await inFamilie();
  x.clock.add(MIN);
  assert.equal((await sync()).error, undefined);
  for (let i = 0; i < 3; i++) { x.clock.add(MIN); assert.equal((await sync({ pull: true })).error, undefined); }
  assert.deepEqual((await inFamilie()).map((l) => l[0]), want.map((l) => l[0]));
  assert.deepEqual(await inFamilie(), want);
  assert.deepEqual(await inHub(), want);
  b = (await me('GET', '/board')).json;
  assert.deepEqual([b.home.home, b.notes.map((n) => n.text)], ['notizen', ['Fußball findet statt']]);
}));

test('the move breaks off and the hub is a fresh one by then: everything moves, nothing is lost in Familie', () => moving(24, async ({ x, sync, inFamilie, inHub }) => {
  let calls = 0;
  const was = await inFamilie();
  x.onCall = (c) => { if (c.name === 'notes_import' && ++calls === 3) throw Object.assign(new Error('away'), { code: 'ERR_SERVICE_UNAVAILABLE' }); };
  assert.ok((await sync()).error);
  await x.freshHub();
  for (let i = 0; i < 4; i++) { x.clock.add(MIN); assert.equal((await sync({ pull: true })).error, undefined); }
  assert.deepEqual(await inFamilie(), was);
  assert.deepEqual(await inHub(), was);
}));

const lost = () => { throw Object.assign(new Error('answer lost'), { code: 'ERR_SERVICE_FAILED' }); };
const trash = async (x) => (await x.hubHost().gc.db.query('SELECT title FROM notes WHERE deleted_at IS NOT NULL ORDER BY id')).rows.map((r) => r.title);

test('the move: an answer is lost, and Familie deletes, changes or keeps what the hub has already: Familie is what counts', () => moving(4, async ({ x, sync, inFamilie, inHub }) => {
  x.onAnswer = (c) => { if (c.name === 'notes_import' && c.payload.key === 'packlisten') { x.onAnswer = null; lost(); } };
  assert.ok((await sync()).error);
  const me = x.fam(ANNA);
  const b = (await me('GET', '/board')).json;
  assert.deepEqual([b.home.home, (await inHub()).length], ['familie', 4]);
  const of = (t) => b.checklists.find((c) => c.title === t);
  x.clock.add(MIN);
  await me('DELETE', `/board/checklists/${of('Liste 1').id}`);
  await me('PATCH', `/board/checklists/${of('Liste 2').id}/items/${of('Liste 2').items[0].id}`, { done: true });
  const want = await inFamilie();
  for (let i = 0; i < 3; i++) { x.clock.add(MIN); assert.equal((await sync({ pull: true })).error, undefined); }
  assert.deepEqual((await inFamilie()).map((l) => l[0]), ['Liste 0', 'Liste 2', 'Liste 3']);
  assert.deepEqual(await inFamilie(), want);
  assert.deepEqual(await inHub(), want);
  assert.deepEqual(await trash(x), ['Liste 1']);
}));

test('the move: nothing of a call arrived, and Familie deletes a list: the hub never hears of it', () => moving(3, async ({ x, sync, inFamilie, inHub }) => {
  x.onCall = (c) => { if (c.name === 'notes_import' && c.payload.key === 'packlisten') { x.onCall = null; lost(); } };
  assert.ok((await sync()).error);
  const b = (await x.fam(ANNA)('GET', '/board')).json;
  await x.fam(ANNA)('DELETE', `/board/checklists/${b.checklists.find((c) => c.title === 'Liste 1').id}`);
  for (let i = 0; i < 2; i++) { x.clock.add(MIN); assert.equal((await sync({ pull: true })).error, undefined); }
  assert.deepEqual([(await inFamilie()).map((l) => l[0]), (await inHub()).map((l) => l[0]), await trash(x)], [['Liste 0', 'Liste 2'], ['Liste 0', 'Liste 2'], []]);
}));

test('the move is not done, and somebody deletes in the hub what is there already: Familie keeps it, and it is in the hub again', () => moving(14, async ({ x, sync, inFamilie, inHub }) => {
  const was = await inFamilie();
  let calls = 0;
  x.onCall = (c) => { if (c.name === 'notes_import' && ++calls === 3) lost(); };
  assert.ok((await sync()).error);
  const note = (await x.hubHost().gc.db.query("SELECT id FROM notes WHERE title = 'Liste 0'")).rows[0];
  assert.equal((await x.hub(ANNA)('DELETE', `notes/${note.id}`)).status, 200);
  for (let i = 0; i < 3; i++) { x.clock.add(MIN); assert.equal((await sync({ pull: true })).error, undefined); }
  assert.deepEqual(await inFamilie(), was);
  assert.deepEqual(await inHub(), was);
}));

test('the move breaks off, lists go in Familie, and the hub is a fresh one that counts anew: no list is taken for another', () => moving(24, async ({ x, sync, inFamilie, inHub }) => {
  let calls = 0;
  x.onCall = (c) => { if (c.name === 'notes_import' && ++calls === 3) lost(); };
  assert.ok((await sync()).error);
  const b = (await x.fam(ANNA)('GET', '/board')).json;
  for (const t of ['Liste 0', 'Liste 3']) await x.fam(ANNA)('DELETE', `/board/checklists/${b.checklists.find((c) => c.title === t).id}`);
  const want = await inFamilie();
  await x.freshHub();
  for (let i = 0; i < 3; i++) { x.clock.add(MIN); assert.equal((await sync({ pull: true })).error, undefined); }
  assert.deepEqual(await inFamilie(), want);
  assert.deepEqual(await inHub(), want);
}));
