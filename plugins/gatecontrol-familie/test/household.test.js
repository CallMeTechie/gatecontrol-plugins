'use strict';

// 1.31.0 — a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0: user.household, kiosk,
// not signed in) is the family's wall: me / wall / dates / rides / tasks / shopping to read, tasks done and shopping
// items — without being a member and also while the module „Wand-Tablet“ is off; never locating, SOS, places,
// presence rules, the emergency card or editing dates. plugin.json app.household says the same to GateControl.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withFamily, ANNA } = require('./helpers');

const HH = { id: 90, name: 'Wohnzimmer-TV', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true };

test('a household device reads the wall, the dates and the shopping list and adds / checks items', () => withFamily({}, async (host, { as, call }) => {
  const tv = (m, p, b, q) => call(HH, m, p, b, q);
  await as(ANNA)('POST', '/shopping/ops', { ops: [{ op: 'list_add', id: 'list-0000-0001', name: 'REWE' }, { op: 'item_add', id: 'item-0000-0001', listId: 'list-0000-0001', text: 'Milch' }] });
  await as(ANNA)('POST', '/dates', { title: 'Elternabend', date: '2026-10-14', time: '19:00', remindDays: 0 });
  let r = await tv('GET', '/shopping');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.json.items.some((i) => i.text === 'Milch'));
  r = await tv('POST', '/shopping/ops', { ops: [{ op: 'item_add', id: 'item-0000-0002', listId: 'list-0000-0001', text: 'Brot' }, { op: 'item_check', id: 'item-0000-0001', checked: true }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // only item_add / item_check, like the wall
  r = await tv('POST', '/shopping/ops', { ops: [{ op: 'list_remove', id: 'list-0000-0001' }] });
  assert.ok(r.json.rejected && r.json.rejected.length === 1, JSON.stringify(r.json));
  r = await tv('GET', '/dates', null, { from: '2026-10-01', to: '2026-10-31' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.json.events.some((d) => d.title === 'Elternabend'));
  r = await tv('GET', '/me');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.me.role, 'wall');
  // the family never sees it as a member
  assert.ok(!(await as(ANNA)('GET', '/me')).json.members.some((m) => m.userId === HH.id));
}));

test('a household device never locates, never sees the emergency card, never edits dates or rules', () => withFamily({}, async (host, { call }) => {
  for (const [m, p, b] of [['GET', '/overview'], ['GET', '/locate'], ['GET', '/emergency'], ['POST', '/dates', { title: 'X', date: '2026-10-14' }],
    ['GET', '/places'], ['GET', '/presence/rules'], ['POST', '/presence', { home: true }], ['POST', '/sos', {}]]) {
    const r = await call(HH, m, p, b || null);
    assert.equal(r.status, 403, `${m} ${p}: ${JSON.stringify(r.json)}`);
  }
}));

test('a person\'s kiosk device without a wall membership is still no member; plugin.json app.household = the wall\'s rights', async () => {
  await withFamily({}, async (host, { call }) => {
    const notTv = { ...HH, household: false };
    assert.equal((await call(notTv, 'GET', '/shopping')).json.code, 'not_member');
  });
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(m.version, '1.31.0');
  assert.deepEqual(m.app.household.api, [['GET', 'me'], ['GET', 'wall'], ['GET', 'dates'], ['GET', 'rides'], ['GET', 'tasks'], ['GET', 'shopping'],
    ['POST', 'tasks/*/done'], ['POST', 'shopping/ops']]);
  assert.equal(m.app.household.push, undefined, 'no family pushes on the TV');
});
