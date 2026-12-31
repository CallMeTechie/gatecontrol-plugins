'use strict';

// „Regel hat nicht geklappt“ (1.32.0, server/rulefail.js): a failed step of a rule → one notification to the rule's
// owner with the reason; none for a condition that was not met or when nothing was to do; the same reason not again
// until the step worked or a day went by, but every failed locking; not lost when GateControl does not take the notification.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withFamily, ADMIN, ANNA, MARC, LENA, MIN, HOUR } = require('./helpers');

const SK = 'gatecontrol-skoda';
const SH = 'gatecontrol-smarthome';
const SPIN = 'Škoda hat die gespeicherte S-PIN abgelehnt – bitte die S-PIN im Konto neu eingeben.';
const SPIN_FIRST = 'Škoda hat den Befehl abgelehnt (HTTP 412) – bitte die S-PIN im Konto prüfen und neu eingeben.';

/** world.car / world.hall: the answer of the hook ('throw': it throws), else ok. */
function plugins(world) {
  const answer = (x) => { if (x === 'throw') throw new Error('boom'); return x || { ok: true, message: 'gesendet' }; };
  const owner = (viewer, list) => ([ANNA.id, ADMIN.id].includes(viewer.id) ? list : []);
  return [
    { plugin: SK, pluginName: 'Fahrzeuge',
      quickActions: (v) => owner(v, [{ id: 'lock:1', title: 'Schloss', kind: 'toggle', state: 'off', verbs: { on: 'Verriegeln', off: 'Entriegeln' }, targets: true, device: { id: 'v:1', title: 'Elroq' } }]),
      runQuickAction: () => answer(world.car) },
    { plugin: SH, pluginName: 'Smart Home',
      quickActions: (v) => owner(v, [{ id: 'light:hall', title: 'Flurlicht', kind: 'toggle', state: world.light || 'on', verbs: { on: 'Einschalten', off: 'Ausschalten' } }]),
      runQuickAction: () => answer(world.hall) },
  ];
}
const LOCK = { type: 'quick_action', plugin: SK, id: 'lock:1', title: 'Elroq – Schloss', state: 'on' };
const UNLOCK = { ...LOCK, state: 'off' };
const LIGHT = { type: 'quick_action', plugin: SH, id: 'light:hall', title: 'Flurlicht', state: 'off' };

/** Anna's rule: Marc leaves → actions. leave() sets it off again (20 minutes later, past the throttle). */
async function setup(host, { as, clock }, actions, extra = {}) {
  await as(MARC)('PUT', '/presence/consent', { share: true });
  const made = await as(ANNA)('POST', '/presence/rules', { name: 'Marc geht', trigger: 'person_away', userId: MARC.id, actions, ...extra });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const leave = async () => {
    const from = host.notifications.length;
    clock.add(10 * MIN);
    assert.equal((await as(MARC)('POST', '/presence', { home: true })).status, 200);
    clock.add(10 * MIN);
    assert.equal((await as(MARC)('POST', '/presence', { home: false })).status, 200);
    return host.notifications.slice(from).filter((n) => n.topic === 'rule_failed');
  };
  return { id: made.json.rule.id, leave };
}
const run = (world, actions, fn, o = {}) => withFamily({ settings: { mod_presence: true, ...(o.settings || {}) }, actions: plugins(world), notifyFail: o.notifyFail }, async (host, ctx) => fn(await setup(host, ctx, actions, o.rule), host, ctx));

test('locking fails: the owner gets one notification with the other plugin\'s reason, a way to the log, and no name in the title', () =>
  run({ car: { ok: false, message: SPIN } }, [LOCK], async ({ id, leave }, host) => {
    const sent = await leave();
    assert.equal(sent.length, 1);
    const n = sent[0];
    assert.deepEqual([n.users, n.title, n.body], [[ANNA.id], 'Eine Regel hat nicht geklappt', `Marc geht\nVerriegeln: ${SPIN}`]);
    assert.deepEqual([n.priority, n.collapseKey, n.ttl], ['high', `rulefail:${id}`, 86400]);
    assert.deepEqual(n.data.familie, { type: 'presence_rule', ruleId: id, trigger: 'person_away', userId: null, failed: true });
    assert.deepEqual(n.data.actions, [{ type: 'open_portal', id: 'log', label: 'Protokoll öffnen', target: '/portal#plg-gatecontrol-familie' }]);
  }));

test('locking a car or a door: every failed run is told, one notification per run, the later one replaces the one before', () =>
  run({ car: { ok: false, message: SPIN }, hall: { ok: false, message: 'Lampe nicht erreichbar' } }, [LOCK, LIGHT, LOCK], async ({ id, leave }) => {
    const first = await leave();
    const second = await leave();
    assert.deepEqual([first.length, second.length], [1, 1]);
    assert.equal(first[0].body, `Marc geht\nVerriegeln: ${SPIN}\nFlurlicht – Ausschalten: Lampe nicht erreichbar`);
    assert.equal(second[0].body, `Marc geht\nVerriegeln: ${SPIN}`, 'the lamp only once');
    assert.deepEqual([first[0].collapseKey, second[0].collapseKey], [`rulefail:${id}`, `rulefail:${id}`]);
  }));

test('which steps lock: the car, the buttons and the switch of Tür & Kamera — not unlocking or opening', () => {
  const { isLocking } = require('../server/rulefail');
  const qa = (plugin, id, state = null) => isLocking({ type: 'quick_action', plugin, id, state });
  const DOOR = 'gatecontrol-door';
  assert.deepEqual([qa(SK, 'lock:1', 'on'), qa(DOOR, '3:lock'), qa(DOOR, '3:toggle', 'on')], [true, true, true]);
  assert.deepEqual([qa(SK, 'lock:1', 'off'), qa(DOOR, '3:unlock'), qa(DOOR, '3:open'), qa(DOOR, '3:toggle', 'off'), qa(SK, 'climate:1', 'on'), qa(SH, 'light:hall', 'off')],
    [false, false, false, false, false, false]);
});

test('any other step (unlocking too): the same reason once until it works again; another reason at once; the two S-PIN messages are one reason', () => {
  const world = { car: { ok: false, message: SPIN_FIRST } };
  return run(world, [UNLOCK], async ({ leave }) => {
    assert.equal((await leave()).length, 1);
    world.car = { ok: false, message: SPIN };
    assert.equal((await leave()).length, 0, 'still the S-PIN');
    world.car = { ok: false, message: 'Störung in der Škoda-Cloud (HTTP 502) – bitte später noch einmal.' };
    assert.match((await leave())[0].body, /HTTP 502/);
    world.car = { ok: false, message: 'Störung in der Škoda-Cloud (HTTP 503) – bitte später noch einmal.' };
    assert.equal((await leave()).length, 0, 'another number is no other reason');
    world.car = null;
    assert.equal((await leave()).length, 0, 'it worked');
    world.car = { ok: false, message: SPIN };
    assert.equal((await leave()).length, 1, 'worked in between: told again');
  });
});

test('the same reason again after a day, also with the hourly purge in between', () =>
  run({ car: { ok: false, message: SPIN } }, [UNLOCK], async ({ leave }, host, { clock }) => {
    assert.equal((await leave()).length, 1);
    clock.add(20 * HOUR);
    await host.tick();
    assert.equal((await leave()).length, 0);
    clock.add(4 * HOUR);
    assert.equal((await leave()).length, 1);
  }));

test('two failed steps are one notification; later only the new one; codes become sentences', () => {
  const world = { car: { ok: false }, hall: 'throw' };
  return run(world, [UNLOCK, LIGHT], async ({ leave }) => {
    const [n, ...more] = await leave();
    assert.equal(more.length, 0);
    assert.equal(n.body, 'Marc geht\nEntriegeln: Das hat nicht funktioniert. Einen Grund gibt es dazu nicht.\nFlurlicht – Ausschalten: Das zuständige Plugin hatte einen Fehler oder läuft nicht.');
    world.hall = { ok: false, message: 'Lampe nicht erreichbar' };
    const next = await leave();
    assert.deepEqual(next.map((x) => [x.body, x.priority]), [['Marc geht\nFlurlicht – Ausschalten: Lampe nicht erreichbar', 'normal']]);
  });
});

test('no notification: everything worked, nothing to do (unchanged), a condition not met, a message only for the one who left', async () => {
  await run({ light: 'off', hall: 'throw' }, [LOCK, LIGHT], async ({ leave }, host, { as }) => {
    assert.equal((await leave()).length, 0);
    assert.equal((await as(ANNA)('GET', '/presence/log')).json.log[0].results[1].unchanged, true);
  });
  await run({ car: { ok: false } }, [LOCK], async ({ id, leave }, host, { as }) => {
    await host.gc.db.run('UPDATE presence_rules SET conditions_json = ? WHERE id = ?', [JSON.stringify({ device: [{ actionId: `${SH}/light:hall`, field: 'value', op: '<', value: 5, label: 'x' }] }), id]);
    assert.equal((await leave()).length, 0);
    assert.equal((await as(ANNA)('GET', '/presence/log')).json.log[0].skipped, true);
  });
  await run({}, [{ type: 'notify', to: [MARC.id] }], async ({ leave }, host, { as }) => {
    assert.equal((await leave()).length, 0);
    assert.equal((await as(ANNA)('GET', '/presence/log')).json.log[0].results[0].error, 'no_recipients');
  });
});

test('the rule\'s own notification still goes out, next to the one about the failure', () =>
  run({ car: { ok: false, message: SPIN } }, [LOCK, { type: 'notify', to: [ANNA.id], text: 'Marc ist weg' }], async ({ leave }, host) => {
    const from = host.notifications.length;
    assert.equal((await leave()).length, 1);
    assert.deepEqual(host.notifications.slice(from).map((n) => [n.topic, n.users]), [['presence', [ANNA.id]], ['rule_failed', [ANNA.id]]]);
  }));

test('GateControl does not take the notification: the next run tells it', () => {
  let down = true;
  return run({ car: { ok: false, message: SPIN } }, [LOCK], async ({ leave }) => {
    assert.equal((await leave()).length, 0);
    down = false;
    assert.equal((await leave()).length, 1);
  }, { notifyFail: () => (down ? 'ERR_RATE_LIMIT' : null) });
});

test('English; every text in both languages', () => {
  const { TEXTS } = require('../server/push');
  const keys = (l) => Object.keys(TEXTS[l]).filter((k) => k.startsWith('rulefail.')).sort();
  assert.ok(keys('de').length > 20);
  assert.deepEqual(keys('de'), keys('en'));
  return run({ car: { ok: false } }, [LOCK], async ({ leave }) => {
    const [n] = await leave();
    assert.deepEqual([n.title, n.data.actions[0].label], ['A rule did not work', 'Open the log']);
    assert.match(n.body, /: That did not work\. No reason was given\.$/);
  }, { settings: { notify_lang: 'en' } });
});

test('a rule without a name: its trigger says which one', () =>
  run({ car: { ok: false, message: SPIN } }, [LOCK], async ({ leave }) => {
    assert.equal((await leave())[0].body, `Person geht weg\nVerriegeln: ${SPIN}`);
  }, { rule: { name: '' } }));

test('only the owner is told, not the other parent or the children', () =>
  run({ car: { ok: false } }, [LOCK], async ({ leave }) => {
    const users = (await leave()).flatMap((n) => n.users);
    assert.deepEqual(users, [ANNA.id]);
    assert.ok(!users.includes(MARC.id) && !users.includes(LENA.id));
  }));
