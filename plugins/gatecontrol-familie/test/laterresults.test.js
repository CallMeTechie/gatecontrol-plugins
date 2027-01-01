'use strict';

// Results that come later (1.33.0, server/laterresults.js, GateControl ≥ 1.389.0): a step that is under way stands in the
// rule's log as such and gets its end when the other plugin reports it. Only the log changes, and no runId gets out.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { withFamily, ANNA, MARC, MIN, HOUR } = require('./helpers');
const texts = require('../server/texts.json');

const SK = 'gatecontrol-skoda';
const LOCK = { type: 'quick_action', plugin: SK, id: 'lock:1', title: 'Elroq – Schloss', state: 'on' };
const CLIMATE = { type: 'quick_action', plugin: SK, id: 'climate:1', title: 'Elroq – Klimatisierung', state: 'off' };
const WHY = 'Das Auto meldet: nicht verriegelt.';

/** Anna's rule (Marc leaves → actions); world.answer: what the car plugin answers, world.during(runId): called before it does. */
function run(world, actions, fn, o = {}) {
  const car = {
    plugin: SK, pluginName: 'Fahrzeuge',
    quickActions: (v) => (v.id === ANNA.id ? ['lock', 'climate'].map((k) => ({ id: `${k}:1`, title: k, kind: 'toggle', state: k === 'lock' ? 'off' : 'on', verbs: { on: 'Verriegeln', off: 'Ausschalten' }, targets: true })) : []),
    runQuickAction: async (v, id, lang, x) => { if (world.during) await world.during(x.runId); return world.answer || { ok: true, pending: true, message: 'Elroq wird verriegelt' }; },
  };
  return withFamily({ settings: { mod_presence: true }, actions: [car], gatecontrol: '1.389.0', ...o }, async (host, { as, clock }) => {
    await as(MARC)('PUT', '/presence/consent', { share: true });
    assert.equal((await as(ANNA)('POST', '/presence/rules', { name: 'Marc geht', trigger: 'person_away', userId: MARC.id, actions })).status, 200);
    const leave = async () => {
      clock.add(10 * MIN);
      await as(MARC)('POST', '/presence', { home: true });
      clock.add(10 * MIN);
      await as(MARC)('POST', '/presence', { home: false });
    };
    const view = async () => { const r = (await as(ANNA)('GET', '/presence/rules')).json; return { entry: r.log[0], rule: r.rules[0], all: JSON.stringify(r) }; };
    const ids = async () => (await host.gc.db.query('SELECT run_id FROM rule_results ORDER BY id')).rows.map((x) => x.run_id);
    const result = (runId, res, message = null) => host.plugin.actionResult({ runId, plugin: SK, id: 'lock:1', userId: ANNA.id, result: res, message, at: new Date(clock.now ? clock.now() : Date.now()).toISOString() }, host.gc);
    const told = () => host.notifications.filter((n) => n.topic === 'rule_failed').length;
    await fn({ host, clock, leave, view, ids, result, told, as });
  });
}

test('under way, then failed with the reason: in the log only, no notification, no runId outside', () => run({}, [LOCK, CLIMATE], async ({ leave, view, ids, result, told, host }) => {
  await leave();
  let v = await view();
  assert.deepEqual([v.entry.open, v.rule.lastResult.open, v.entry.results.map((x) => x.pending)], ['pending', 'pending', [true, true]]);
  const [a, b] = await ids();
  assert.ok(!v.all.includes(a) && !v.all.includes('runId') && !host.logs.some((l) => l.message.includes(a)));
  await result(b, 'ok');
  assert.equal((await view()).entry.open, 'pending', 'the other one is still under way');
  await result(a, 'failed', WHY);
  v = await view();
  assert.deepEqual([v.entry.ok, v.entry.open, v.rule.lastResult.ok], [false, null, false]);
  assert.deepEqual(v.entry.results.map((x) => [x.ok, x.pending, x.message, x.error]), [[false, undefined, WHY, 'failed'], [true, undefined, null, null]]);
  assert.ok(Date.parse(v.entry.results[0].endedAt));
  assert.equal(told(), 0, 'Fahrzeuge tells the people itself');
  // a second time, and one nobody knows (the rule is gone): nothing happens, no error
  await result(a, 'ok');
  await result('f'.repeat(32), 'failed', 'x');
  for (const bad of [null, {}, { runId: 7, result: 'ok' }, { runId: a, result: 'done' }]) await host.plugin.actionResult(bad, host.gc);
  assert.deepEqual((await view()).entry, v.entry);
}));

test('a result before the log is written is not lost', () => {
  const world = {};
  return run(world, [LOCK], async ({ leave, view, result, ids }) => {
    world.during = (runId) => result(runId, 'failed', WHY);
    await leave();
    assert.equal((await view()).entry.results[0].message, WHY);
    assert.deepEqual(await ids(), []);
  });
});

test('nothing comes: „nicht bestätigt“ after two hours, also after a restart and without a runId — never done or failed', async () => {
  for (const openRuns of [undefined, false]) {
    await run({}, [LOCK], async ({ leave, view, clock, host, told, ids }) => {
      await leave();
      assert.deepEqual((await ids()).map(Boolean), [openRuns !== false]);
      await host.stop();
      await host.start();
      clock.add(HOUR);
      await host.tick();
      assert.equal((await view()).entry.open, 'pending');
      clock.add(HOUR + 6 * MIN);
      await host.tick();
      const v = await view();
      assert.deepEqual([v.entry.ok, v.entry.open, v.entry.results[0].error, v.rule.lastResult.open], [false, 'unconfirmed', 'unconfirmed', 'unconfirmed']);
      assert.deepEqual([told(), (await ids()).length], [0, 0]);
    }, { openRuns });
  }
});

test('a deleted rule: its late result ends quietly', () => run({}, [LOCK], async ({ leave, view, ids, result, as }) => {
  await leave();
  const [a] = await ids();
  const { rule } = await view();
  assert.equal((await as(ANNA)('DELETE', `/presence/rules/${rule.id}`)).status, 200);
  await result(a, 'failed', WHY);
  assert.deepEqual(await ids(), []);
}));

test('a step under way does not count as working for „Regel hat nicht geklappt“; its late success does', () => {
  const no = { ok: false, message: 'Störung' };
  const world = { answer: no };
  return run(world, [{ ...LOCK, state: 'off' }], async ({ leave, told, ids, result }) => {
    await leave();
    assert.equal(told(), 1);
    world.answer = null;
    await leave();
    world.answer = no;
    await leave();
    assert.equal(told(), 1, 'the same reason, nothing worked in between');
    world.answer = null;
    await leave();
    await result((await ids()).pop(), 'ok');
    world.answer = no;
    await leave();
    assert.equal(told(), 2);
  });
});

test('without the interface (older GateControl) everything stays as it was', () => run({}, [LOCK], async ({ leave, view }) => {
  await leave();
  const { entry } = await view();
  assert.deepEqual([entry.ok, entry.open, entry.results[0].pending, entry.results[0].message], [true, null, undefined, 'Elroq wird verriegelt']);
}, { gatecontrol: '1.388.0' }));

test('the log on the page: the plugin\'s text is set as text, never as HTML', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'ui', 'rules.js'), 'utf8');
  const el = (tag, attrs, kids) => ({ tag, attrs: attrs || {}, kids: [].concat(kids || []).filter(Boolean), appendChild(k) { this.kids.push(k); } });
  const T = (k, p) => Object.entries(p || {}).reduce((s, [a, b]) => s.split(`{{${a}}}`).join(b), texts.de.ui && texts.de.ui[k] ? texts.de.ui[k] : (texts.de[k] || k));
  const A = { el, T, clear: (b) => { b.kids = []; }, when: () => '18:32', svg: () => null, CTX: { lang: 'de' } };
  const window = { FA: A };
  const ctx = vm.createContext({ window, document: { addEventListener() {} }, setTimeout, Date, JSON, Object, Array, String, Number, Math });
  vm.runInContext(src, ctx);
  const ui = A.rules;
  const cell = (r, x = {}) => { const box = el('div'); ui.log(box, { members: [], log: [{ at: 'x', ruleName: 'R', trigger: 'schedule', ok: r.ok, results: [{ type: 'quick_action', title: 'Elroq', verb: null, ...r }], ...x }] }); const all = []; (function walk(n) { if (n && n.attrs) { all.push(n); n.kids.forEach(walk); } }(box)); const td = all.filter((n) => n.tag === 'td').pop(); return [td.attrs.class, td.attrs.text, Object.keys(td.attrs).sort().join()]; };
  const only = 'class,text';
  assert.deepEqual(cell({ ok: true, pending: true, message: 'wird verriegelt' }, { open: 'pending' }), ['fa-sub', 'Elroq → unterwegs', only]);
  assert.deepEqual(cell({ ok: true, endedAt: 'x', message: null }), ['fa-ok', 'Elroq → erledigt (18:32)', only]);
  assert.deepEqual(cell({ ok: false, error: 'failed', endedAt: 'x', message: '<b>x</b>' }), ['fa-bad', 'Elroq → fehlgeschlagen: <b>x</b> (18:32)', only]);
  assert.deepEqual(cell({ ok: false, error: 'unconfirmed', endedAt: 'x', message: null }, { open: 'unconfirmed' }), ['fa-sub', 'Elroq → nicht bestätigt (18:32)', only]);
  assert.deepEqual(cell({ ok: false, error: 'failed', message: 'S-PIN abgelehnt' }), ['fa-bad', 'Elroq → S-PIN abgelehnt', only]);
});
