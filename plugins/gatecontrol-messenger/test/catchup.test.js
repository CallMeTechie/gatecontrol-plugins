'use strict';

// What clients ask for with „everything since“ (GET conversations?since=, messages?changedSince=): a change that is stamped with the
// very time of an answer, or that started before it and was stored after it, comes with the next look — and nothing counts twice.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withHost, ANNA, MARC, SEC } = require('./helpers');
const store = require('../server/store');

/** fn()'s writes wait until go() — as on a slow disk, or behind another write */
function held(fn) {
  const real = store.tx;
  let go;
  const gate = new Promise((r) => { go = r; });
  let reached;
  const waiting = new Promise((r) => { reached = r; });
  store.tx = async (gc, f) => { store.tx = real; reached(); await gate; return real(gc, f); };
  const done = fn();
  return { waiting, finish: () => { go(); return done; }, restore: () => { store.tx = real; } };
}
const list = async (c, since) => (await c.as(MARC)('GET', 'conversations', null, since ? { since } : {})).json;
const msgs = async (c, id, q) => (await c.as(MARC)('GET', `conversations/${id}/messages`, null, q)).json;

test('a change with the time of the answer itself comes with the next look', async () => {
  await withHost({}, async (host, c) => {
    const d = await c.direct(ANNA, MARC);
    const m = await c.send(ANNA, d.id, { text: 'eins' });
    c.clock.add(60 * SEC);
    const [l, p] = [await list(c), await msgs(c, d.id, {})];
    await c.as(ANNA)('PATCH', `messages/${m.id}`, { text: 'eins!' }); // the same millisecond
    c.clock.add(SEC);
    assert.deepEqual([(await list(c, l.serverTime)).conversations.map((x) => x.id), (await msgs(c, d.id, { changedSince: p.serverTime })).messages.map((x) => x.text)], [[d.id], ['eins!']]);
  });
});

test('a change that started before the answer and was stored after it comes with the next look', async () => {
  await withHost({}, async (host, c) => {
    const d = await c.direct(ANNA, MARC);
    const m = await c.send(ANNA, d.id, { text: 'eins' });
    c.clock.add(60 * SEC);
    const h = held(() => c.as(ANNA)('PATCH', `messages/${m.id}`, { text: 'eins!' }));
    try {
      await h.waiting;
      c.clock.add(2 * SEC);
      const [l, p] = [await list(c), await msgs(c, d.id, {})];
      assert.equal(p.messages[0].text, 'eins');
      assert.equal((await h.finish()).status, 200);
      c.clock.add(SEC);
      assert.deepEqual([(await list(c, l.serverTime)).conversations.map((x) => x.id), (await msgs(c, d.id, { changedSince: p.serverTime })).messages.map((x) => x.text)], [[d.id], ['eins!']]);
    } finally { h.restore(); }
  });
});

test('looking again counts nothing twice: unread, events, notifications, what was removed', async () => {
  await withHost({}, async (host, c) => {
    const d = await c.direct(ANNA, MARC);
    for (let i = 0; i < 3; i++) await c.send(ANNA, d.id, { text: `n${i}` });
    await c.as(MARC)('GET', 'conversations', null, {});
    c.resetEvents();
    const pushes = c.pushes().length;
    const t = (await list(c)).serverTime;
    for (let i = 0; i < 3; i++) {
      c.clock.add(SEC);
      const l = await list(c, t);
      const p = await msgs(c, d.id, { changedSince: t });
      assert.deepEqual([l.conversations.map((x) => [x.id, x.unread]), l.removed, p.messages.length, new Set(p.messages.map((m) => m.id)).size, p.hasMore], [[[d.id, 3]], [], 3, 3, false]);
    }
    assert.deepEqual([c.events().length, c.pushes().length], [0, pushes]);
    c.clock.add(20 * SEC);
    assert.deepEqual([(await list(c, (await list(c)).serverTime)).conversations, (await msgs(c, d.id, { changedSince: new Date(Date.now()).toISOString() })).messages], [[], []], 'quiet: nothing');
  });
});

test('more changes than a page shortly before: not „more to come“, so nothing is loaded anew; real ones still say so', async () => {
  await withHost({}, async (host, c) => {
    const d = await c.direct(ANNA, MARC);
    const t0 = new Date(Date.now() - 1).toISOString();
    for (let i = 0; i < 8; i++) await c.send(ANNA, d.id, { text: `n${i}` });
    let p = await msgs(c, d.id, { changedSince: t0, limit: '5' });
    assert.deepEqual([p.messages.length, p.hasMore], [5, true]);
    p = await msgs(c, d.id, { changedSince: new Date(Date.now()).toISOString(), limit: '5' });
    assert.deepEqual([p.messages.map((m) => m.text), p.hasMore], [['n3', 'n4', 'n5', 'n6', 'n7'], false]);
  });
});
