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
