'use strict';

// Failures that show only later (server/incidents.js, 1.7.0) → one notification per incident, to the person
// who gave the command, for a rule and a signed-out account to the owners. Fake Škoda cloud, fake clock.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withHost, asAdmin, asPortal, connected, fx, VIN, ADMIN, ADA, BOB } = require('./helpers');
const incidents = require('../server/incidents');
const service = require('../server/service');
const control = require('../server/control');
const texts = require('../server/texts.json');
const manifest = require('../plugin.json');

const MIN = 60000;
const SPIN = '4711';
const REFUSED = { status: 403, body: { errorCode: 'SPIN_INVALID', message: `The S-PIN ${VIN} is not valid.` } };
const settle = () => new Promise((r) => setTimeout(r, 60));
const until = async (fn, what) => { for (let i = 0; i < 200; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('timeout: ' + what); };

/** A connected car of Ada and Bob, a clock (clock.add(ms)) and the vehicle's lock as Škoda reports it (car.lock). */
function scene(o, fn) {
  return (t) => withHost(o, async (host, cloud) => {
    const saved = JSON.parse(JSON.stringify(fx.status));
    const real = Date.now;
    const clock = { off: 0, add(ms) { this.off += ms; }, now: () => real() + clock.off };
    t.mock.method(Date, 'now', clock.now);
    const car = { lock(locked, at = clock.now()) { fx.status.overall.locked = locked ? 'YES' : 'NO'; fx.status.carCapturedTimestamp = new Date(at).toISOString(); } };
    try {
      car.lock(false);
      const { accountId, vehicleId } = await connected(host, cloud);
      await asAdmin(host, 'PUT', `/vehicles/${vehicleId}/owners`, { user_ids: [ADA.id, BOB.id] });
      await asAdmin(host, 'PUT', `/accounts/${accountId}/spin`, { spin: SPIN });
      const command = async (user, action, args = {}) => asPortal(host, user, 'POST', `/portal/vehicles/${vehicleId}/command`, { action, args });
      const sync = () => asAdmin(host, 'POST', `/accounts/${accountId}/sync`);
      const restart = async () => { await host.stop(); await host.start(); };
      const told = () => host.notifications.filter((n) => ['command_failed', 'spin_rejected', 'account_signed_out'].includes(n.topic));
      await fn({ host, cloud, clock, car, accountId, vehicleId, command, sync, restart, told, id: `lock:${vehicleId}` });
      // never in a notification or a log line, whatever the scene did
      const out = JSON.stringify([told(), host.logs]);
      for (const [what, x] of [['S-PIN', SPIN], ['VIN', VIN], ['token', cloud.access], ['refresh token', cloud.refresh], ['password', cloud.password], ['email', cloud.email], ['position', '51.0']]) {
        if (x) assert.ok(!out.includes(x), `${what} in a notification or the log`);
      }
    } finally {
      host.plugin._setQuickActionBudgetForTest(null);
      Object.assign(fx.status, saved);
    }
  });
}

/** Keep the account busy, so a quick action is answered "on its way"; → release(). */
function hold(accountId) {
  let release;
  service.withAccountLock(accountId, () => new Promise((r) => { release = r; }));
  return () => release();
}

test('the vehicle still reports the old state after the command: one notification to the person who gave it, also after a restart and a second report', scene({}, async ({ clock, car, command, sync, restart, told, cloud }) => {
  assert.equal((await command(ADA, 'lock')).status, 200);
  await sync();
  assert.deepEqual(told(), [], 'the old state right after the command says nothing');
  await restart();
  clock.add(3 * MIN);
  car.lock(false); // reported 3 minutes after the command
  await sync();
  assert.equal(told().length, 1);
  const n = told()[0];
  assert.deepEqual([n.topic, n.users, n.title, n.priority], ['command_failed', [ADA.id], 'Befehl ans Auto hat nicht geklappt', 'high']);
  assert.equal(n.body, 'Elroq: „Verriegeln“ hat nicht geklappt. Das Auto meldet: nicht verriegelt. Prüfe, ob alle Türen zu sind, und versuch es noch einmal.');
  // the same report again, a restart, the ticks after it: nothing more
  await sync();
  await restart();
  clock.add(20 * MIN);
  await sync();
  assert.equal(told().length, 1);
  assert.equal(cloud.commands.filter((c) => c.path.includes('vehicle-access')).length, 1, 'never sent again');
}));

test('confirmed by the vehicle: nothing is sent, also when it is unlocked again later', scene({}, async ({ clock, car, command, sync, told, host }) => {
  await command(ADA, 'lock');
  clock.add(1 * MIN);
  car.lock(true);
  await sync();
  clock.add(4 * MIN);
  car.lock(false);
  await sync();
  clock.add(20 * MIN);
  await host.tick();
  assert.deepEqual(told(), []);
}));

test('no answer from the vehicle: one extra read, then "not confirmed" — never "failed" or "done"', scene({}, async ({ clock, command, told, host, cloud }) => {
  const garage = () => cloud.calls.filter((c) => /\/api\/v2\/garage\?/.test(c.url)).length;
  await host.tick(); // the poll of this interval
  await command(BOB, 'lock');
  clock.add(5 * MIN);
  const n = garage();
  await host.tick();
  assert.equal(garage(), n + 1, 'read once more');
  await host.tick();
  assert.equal(garage(), n + 1, 'only once');
  assert.deepEqual(told(), []);
  clock.add(6 * MIN);
  await host.tick();
  await host.tick();
  assert.equal(told().length, 1);
  assert.deepEqual([told()[0].users, told()[0].title, told()[0].body], [[BOB.id], 'Befehl ans Auto nicht bestätigt',
    'Elroq: Ob „Verriegeln“ geklappt hat, ist nicht bekannt. Bitte sieh am Auto oder in der MySkoda-App nach.']);
}));

test('a report outside the time in which it can belong to the command is "not confirmed", not "failed"', scene({}, async ({ clock, car, command, sync, told, host }) => {
  await command(ADA, 'lock');
  clock.add(30 * MIN);
  car.lock(false);
  await sync();
  assert.deepEqual(told(), []);
  await host.tick();
  assert.equal(told()[0].title, 'Befehl ans Auto nicht bestätigt');
  // GateControl was off for hours: nobody needs it any more
  await command(ADA, 'lock');
  clock.add(5 * 60 * MIN);
  await host.tick();
  assert.equal(told().length, 1);
}));

test('a second command for the same switch replaces the open one', scene({}, async ({ clock, command, told, host }) => {
  await command(ADA, 'lock');
  clock.add(1 * MIN);
  await command(BOB, 'unlock');
  clock.add(11 * MIN);
  await host.tick();
  // the vehicle reports "unlocked": Bob's command is confirmed, Ada's was replaced
  assert.deepEqual(told(), []);
}));

test('rights: who may no longer see the vehicle is not told, an administrator is', scene({}, async ({ clock, car, command, sync, told, host, vehicleId }) => {
  await command(BOB, 'lock');
  await asAdmin(host, 'PUT', `/vehicles/${vehicleId}/owners`, { user_ids: [ADA.id] });
  clock.add(3 * MIN);
  car.lock(false);
  await sync();
  assert.deepEqual(told(), [], 'neither Bob (no owner any more) nor Ada (not her command)');
  await asAdmin(host, 'POST', `/vehicles/${vehicleId}/command`, { action: 'lock', args: {} });
  clock.add(3 * MIN);
  car.lock(false);
  await sync();
  assert.deepEqual(told().map((n) => n.users), [[ADMIN.id]]);
}));

test('refused after "on its way": the person is told once; for a rule the owners are', scene({}, async ({ host, cloud, accountId, id, told, clock }) => {
  host.plugin._setQuickActionBudgetForTest(30);
  cloud.fail['/start-window-heating'] = { status: 422, body: { message: `no ${VIN} for ${cloud.email} at 51.01234, 7.01234` } };
  const wid = id.replace('lock', 'windowheat');
  let release = hold(accountId);
  assert.equal((await host.runQuickAction(ADA, wid)).body.ok, true);
  release();
  await until(() => told().length === 1, 'told');
  assert.deepEqual([told()[0].topic, told()[0].users, told()[0].priority], ['command_failed', [ADA.id], 'normal']);
  assert.equal(told()[0].body, 'Elroq: „Scheibenheizung einschalten“ hat nicht geklappt. Škoda hat den Befehl abgelehnt. Prüfe in der MySkoda-App, ob das Auto erreichbar ist, und versuch es dann noch einmal.');
  clock.add(15 * MIN);
  await host.tick();
  assert.equal(told().length, 1);

  release = hold(accountId);
  const user = { ...ADA, portal: true, loggedIn: true, automation: true };
  await host.plugin.runQuickAction({ user, lang: 'de', id: wid, automation: true, via: 'gatecontrol-familie' }, host.gc);
  release();
  await until(() => told().length === 2, 'owners told');
  assert.deepEqual(told()[1].users, [ADA.id, BOB.id]);
}));

test('a request to Škoda that got no answer is "not confirmed"; a restart while the command waits too', scene({}, async ({ host, accountId, id, told, clock, restart }) => {
  host.plugin._setQuickActionBudgetForTest(30);
  const run = control.COMMANDS.unlock.run;
  try {
    control.COMMANDS.unlock.run = async () => { throw Object.assign(new Error('timeout'), { code: 'ERR_TIMEOUT' }); };
    const release = hold(accountId);
    await host.plugin.runQuickAction({ user: { ...ADA, loggedIn: true }, lang: 'de', id, target: 'off' }, host.gc);
    release();
    await until(() => told().length === 1, 'told');
    assert.equal(told()[0].title, 'Befehl ans Auto nicht bestätigt');
  } finally { control.COMMANDS.unlock.run = run; }
  hold(accountId); // never released: GateControl stops before the command went out
  await host.plugin.runQuickAction({ user: { ...ADA, loggedIn: true }, lang: 'de', id, target: 'on' }, host.gc);
  await restart();
  clock.add(11 * MIN);
  await host.tick();
  assert.equal(told().length, 2);
  assert.match(told()[1].body, /Ob „Verriegeln“ geklappt hat, ist nicht bekannt/);
}));

test('refused S-PIN: one notification to the person, no second try, a new S-PIN is a new incident', scene({}, async ({ host, cloud, accountId, command, told, restart, clock }) => {
  const sent = () => cloud.calls.filter((c) => c.url.includes('/vehicle-access/')).length;
  cloud.fail['/vehicle-access/'] = REFUSED;
  assert.equal((await command(ADA, 'lock')).status, 502);
  await until(() => told().length === 1, 'told');
  const n = told()[0];
  assert.deepEqual([n.topic, n.users, n.title], ['spin_rejected', [ADA.id], 'Škoda hat die S-PIN abgelehnt']);
  assert.equal(n.body, 'Elroq: „Verriegeln“ hat nicht geklappt. Ver- und Entriegeln ist gesperrt, bis ein Administrator auf der Seite „Fahrzeuge“ die richtige S-PIN eingibt.');
  await command(ADA, 'lock');
  await command(BOB, 'unlock');
  await restart();
  clock.add(20 * MIN);
  await host.tick();
  assert.equal(told().length, 1);
  assert.equal(sent(), 1, 'the refused S-PIN went out once');
  await asAdmin(host, 'PUT', `/accounts/${accountId}/spin`, { spin: '9876' });
  await command(BOB, 'lock');
  await until(() => told().length === 2, 'the new S-PIN');
  assert.deepEqual(told()[1].users, [BOB.id]);
}));

test('refused S-PIN in a rule: the owners — without the rule\'s owner when Familie tells them; late: everybody, once', scene({}, async ({ host, cloud, accountId, id, told }) => {
  cloud.fail['/vehicle-access/'] = REFUSED;
  const rule = (via) => host.plugin.runQuickAction({ user: { ...ADA, loggedIn: true, automation: true }, lang: 'de', id, target: 'on', automation: true, via }, host.gc);
  assert.equal((await rule('gatecontrol-familie')).ok, false);
  await until(() => told().length === 1, 'Bob');
  assert.deepEqual(told()[0].users, [BOB.id]);
  await asAdmin(host, 'PUT', `/accounts/${accountId}/spin`, { spin: '9876' });
  assert.equal((await rule('gatecontrol-messenger')).ok, false);
  await until(() => told().length === 2, 'both');
  assert.deepEqual(told()[1].users, [ADA.id, BOB.id]);
  // two locks wait behind each other: the first is refused, the second never sent — one notification for Ada
  await asAdmin(host, 'PUT', `/accounts/${accountId}/spin`, { spin: '8765' });
  host.plugin._setQuickActionBudgetForTest(30);
  const release = hold(accountId);
  assert.equal((await rule('gatecontrol-familie')).ok, true);
  await host.plugin.runQuickAction({ user: { ...ADA, loggedIn: true }, lang: 'de', id, target: 'off' }, host.gc);
  release();
  await until(() => told().length === 3, 'late');
  await settle();
  assert.equal(told().length, 3);
  assert.deepEqual([told()[2].topic, told()[2].users], ['spin_rejected', [ADA.id, BOB.id]]);
}));

test('signed-out account: the owners once, until a sync works again', scene({}, async ({ host, cloud, accountId, sync, restart, told, clock }) => {
  const good = cloud.password;
  const expire = async () => { await host.gc.settings.setSecret(`acc.${accountId}.access`, null); };
  cloud.password = 'changed-at-skoda';
  await expire();
  await sync();
  assert.equal(told().length, 1);
  const n = told()[0];
  assert.deepEqual([n.topic, n.users, n.title], ['account_signed_out', [ADA.id, BOB.id], 'Škoda-Konto ist abgemeldet']);
  assert.equal(n.body, texts.de['note.signed_out_login']);
  await restart();
  clock.add(60 * MIN);
  await host.tick();
  await asAdmin(host, 'PUT', `/accounts/${accountId}`, { password: 'wrong-again' });
  await sync();
  assert.equal(told().length, 1, 'still the same incident');
  cloud.password = good;
  await asAdmin(host, 'PUT', `/accounts/${accountId}`, { password: good });
  assert.equal((await sync()).json.result.ok, true);
  assert.equal(told().length, 1);
  cloud.terms = true;
  await expire();
  await sync();
  assert.equal(told().length, 2, 'signed out again');
  assert.equal(told()[1].body, texts.de['note.signed_out_terms']);
}));

test('signed-out account without an owner: the administrators; a new account with a wrong password: nobody', () => withHost({}, async (host, cloud) => {
  const { accountId } = await connected(host, cloud);
  await host.gc.settings.setSecret(`acc.${accountId}.access`, null);
  cloud.password = 'x1';
  await asAdmin(host, 'POST', `/accounts/${accountId}/sync`);
  assert.deepEqual(host.notifications.map((n) => [n.topic, n.users]), [['account_signed_out', [ADMIN.id]]]);
  const r = await asAdmin(host, 'POST', '/accounts', { email: 'bob@example.com', password: 'nope' });
  await asAdmin(host, 'POST', `/accounts/${r.json.account.id}/sync`);
  assert.equal(host.notifications.length, 1);
}));

test('texts: every notification exists in German and English; without a name never the VIN; topics on by default', () => {
  const gc = { plugin: { id: 'gatecontrol-skoda' } };
  const v = { id: 1, vin: VIN, name: VIN, model: null };
  for (const lang of ['de', 'en']) {
    for (const [action, c] of Object.entries(control.COMMANDS)) {
      if (!c.expects) continue;
      const [kind, want] = c.expects;
      for (const outcome of ['refused', 'server', 'busy', 'session', 'spin', 'state', 'unknown', 'unconfirmed']) {
        const n = incidents.toNotification(gc, { type: 'command', vehicle_id: 1, action, kind, want, outcome }, v, [2], lang);
        assert.ok(!/note\.|\{\{/.test(n.title + n.body) && !(n.title + n.body).includes(VIN), `${lang} ${action} ${outcome}: ${n.body}`);
        assert.ok(n.title.length <= 120 && n.body.length <= 1000);
      }
    }
    for (const outcome of ['login', 'terms', 'flow']) assert.ok(!incidents.toNotification(gc, { type: 'signed_out', account_id: 1, outcome }, null, [2], lang).body.startsWith('note.'));
  }
  for (const id of ['command_failed', 'spin_rejected', 'account_signed_out']) assert.equal(manifest.notifyTopics.find((x) => x.id === id).default, true);
});

// ─── 1.8.0: the result for the log of a rule ─────

const ruleRun = (host, id, runId, target = 'on') => host.plugin.runQuickAction({ user: { ...ADA, loggedIn: true, automation: true }, lang: 'de', id, target, automation: true, via: 'gatecontrol-familie', runId }, host.gc);
const RUN = (n) => String(n).repeat(32);

test('a rule\'s command is under way, and how it ended is reported once: confirmed, failed with the reason, unknown, replaced', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, restart, id, told, command }) => {
  const reports = () => host.actionReports.map((x) => [x.runId, x.result, x.message]);
  const step = async (n) => { const r = await ruleRun(host, id, RUN(n)); assert.deepEqual([r.ok, r.pending], [true, true]); };
  await step(1);
  clock.add(1 * MIN);
  car.lock(true);
  await sync();
  assert.deepEqual(reports(), [[RUN(1), 'ok', null]]);
  car.lock(false);
  await step(2);
  await restart();
  clock.add(3 * MIN);
  car.lock(false);
  await sync();
  await sync();
  assert.deepEqual(reports().slice(1), [[RUN(2), 'failed', 'Das Auto meldet: nicht verriegelt.']]);
  assert.deepEqual(told().map((n) => n.users), [[ADA.id, BOB.id]], 'the owners are told as before');
  await step(3);
  clock.add(11 * MIN);
  await host.tick();
  assert.deepEqual(reports()[2], [RUN(3), 'unknown', null]);
  await step(4);
  clock.add(16 * MIN); // the limit of five locks in 15 minutes
  await command(BOB, 'unlock');
  await until(() => reports().length === 4, 'the replaced one');
  assert.deepEqual([reports()[3][0], reports()[3][1]], [RUN(4), 'unknown']);
  clock.add(20 * MIN);
  await host.tick();
  assert.equal(reports().length, 4);
  for (const n of [1, 2, 3, 4]) assert.ok(!JSON.stringify([host.logs, told()]).includes(RUN(n)), 'no runId outside');
}));

test('a rule\'s command refused late: reported with the reason, also a refused S-PIN; refused at once: no pending, no report', scene({ gatecontrol: '1.391.0' }, async ({ host, cloud, accountId, id }) => {
  host.plugin._setQuickActionBudgetForTest(30);
  cloud.fail['/stop-window-heating'] = 422;
  let release = hold(accountId);
  assert.equal((await ruleRun(host, id.replace('lock', 'windowheat'), RUN(1), 'off')).pending, true);
  release();
  await until(() => host.actionReports.length === 1, 'refused');
  assert.deepEqual([host.actionReports[0].result, host.actionReports[0].message], ['failed', 'Škoda hat den Befehl abgelehnt.']);
  cloud.fail['/vehicle-access/'] = REFUSED;
  release = hold(accountId);
  await ruleRun(host, id, RUN(2));
  release();
  await until(() => host.actionReports.length === 2, 'the S-PIN');
  assert.deepEqual([host.actionReports[1].result, host.actionReports[1].message], ['failed', 'Škoda hat die gespeicherte S-PIN abgelehnt.']);
  const r = await ruleRun(host, id, RUN(3));
  assert.deepEqual([r.ok, 'pending' in r], [false, false]);
  await settle();
  assert.equal(host.actionReports.length, 2);
}));

test('an older GateControl or a person\'s tap: no pending', scene({}, async ({ host, id }) => {
  assert.ok(!('pending' in await ruleRun(host, id, RUN(1))));
  assert.ok(!('pending' in await ruleRun(host, id, undefined)));
}));

// A report from before the command says nothing about it (1.8.0).

test('the car reported the wanted state before the command: not confirmed by it; the other state afterwards is a failure', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id, told }) => {
  car.lock(true);
  clock.add(20 * MIN);
  await sync();
  assert.equal((await ruleRun(host, id, RUN(1))).pending, true);
  clock.add(1 * MIN);
  await sync();
  assert.deepEqual(host.actionReports, [], 'the old "locked" is no answer');
  clock.add(2 * MIN);
  car.lock(false);
  await sync();
  assert.deepEqual(host.actionReports.map((x) => [x.result, x.message]), [['failed', 'Das Auto meldet: nicht verriegelt.']]);
  assert.deepEqual(told().map((n) => [n.topic, n.users]), [['command_failed', [ADA.id, BOB.id]]]);
}));

test('nothing new until the end: unknown in the log; locking is told also when the car was locked already, with words of its own', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id, told }) => {
  const end = async (n) => {
    assert.equal((await ruleRun(host, id, RUN(n))).pending, true);
    clock.add(1 * MIN);
    await sync();
    assert.equal(host.actionReports.length, n - 1, 'still open');
    clock.add(10 * MIN);
    await host.tick();
    await host.tick();
    assert.deepEqual([host.actionReports.length, host.actionReports[n - 1].result], [n, 'unknown']);
    clock.add(13 * 60 * MIN); // past AGAIN_MS
  };
  // it was locked already
  car.lock(true);
  clock.add(20 * MIN);
  await sync();
  await end(1);
  assert.equal(told().length, 1);
  assert.deepEqual([told()[0].title, told()[0].users, told()[0].priority], ['Befehl ans Auto nicht bestätigt', [ADA.id, BOB.id], 'high']);
  assert.equal(told()[0].body, 'Elroq: Das Auto hat „Verriegeln“ nicht bestätigt. Laut letzter Meldung ist es verriegelt, die ist aber älter als der Befehl. Bitte sieh nach, ob es wirklich zu ist.');
  assert.doesNotMatch(told()[0].title + told()[0].body, /geklappt|fehlgeschlagen/);
  // locked, but the report has no time
  delete fx.status.carCapturedTimestamp;
  const health = fx.health.capturedAt;
  try {
    // a fresh health report is no report about the lock
    fx.health.capturedAt = new Date(clock.now() + 2 * MIN).toISOString();
    await sync();
    await end(2);
    assert.equal(told().length, 2);
    // the lock unknown
    delete fx.status.overall.locked;
    await sync();
    await end(3);
    assert.equal(told().length, 3);
    assert.match(told()[2].body, /ist nicht bekannt/);
  } finally { fx.health.capturedAt = health; }
}));

test('everything but locking: quiet when the last known state was the wanted one; a vehicle that is gone as well', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, id, told, command, vehicleId }) => {
  // reported unlocked and climate off long before
  clock.add(20 * MIN);
  for (const [n, run] of [[1, () => ruleRun(host, id, RUN(1), 'off')], [2, () => ruleRun(host, id.replace('lock', 'climate'), RUN(2), 'off')]]) {
    await run();
    clock.add(11 * MIN);
    await host.tick();
    assert.deepEqual([host.actionReports.length, host.actionReports[n - 1].result], [n, 'unknown']);
  }
  await command(ADA, 'unlock');
  clock.add(11 * MIN);
  await host.tick();
  await ruleRun(host, id, RUN(3));
  await host.gc.db.run('DELETE FROM vehicles WHERE id = ?', [vehicleId]);
  clock.add(11 * MIN);
  await host.tick();
  assert.equal(host.actionReports[2].result, 'unknown');
  assert.deepEqual(told(), []);
}));

test('a rule that locks again and again: one notification while the car was last known as locked, again after a confirmed lock or 12 hours; every time while it was open; a person each time', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id, told, command, restart }) => {
  car.lock(true);
  clock.add(20 * MIN);
  await sync();
  let n = 0;
  const hex = () => String(n += 1).padStart(32, '0');
  const unheard = async () => { await ruleRun(host, id, hex()); clock.add(11 * MIN); await host.tick(); await host.tick(); clock.add(10 * MIN); };
  for (let i = 0; i < 6; i++) await unheard();
  await restart();
  await unheard();
  assert.equal(told().length, 1);
  assert.deepEqual(host.actionReports.map((x) => x.result), Array(7).fill('unknown'), 'the log has every run');
  // a person's own command is theirs: told once each
  for (let i = 1; i <= 2; i++) {
    await command(BOB, 'lock');
    clock.add(11 * MIN);
    await host.tick();
    await host.tick();
    assert.equal(told().length, 1 + i);
    assert.deepEqual(told().at(-1).users, [BOB.id]);
    clock.add(10 * MIN);
  }
  await unheard();
  assert.equal(told().length, 3);
  // confirmed in between: news again
  await ruleRun(host, id, hex());
  clock.add(1 * MIN);
  car.lock(true);
  await sync();
  assert.equal(host.actionReports.at(-1).result, 'ok');
  clock.add(20 * MIN);
  await unheard();
  assert.equal(told().length, 4);
  await unheard();
  assert.equal(told().length, 4);
  clock.add(12 * 60 * MIN);
  await unheard();
  assert.equal(told().length, 5, 'after 12 hours');
  // last known as open: every run, each replaces the one before
  car.lock(false);
  await sync();
  clock.add(20 * MIN);
  for (let i = 1; i <= 3; i++) {
    await unheard();
    assert.equal(told().length, 5 + i);
  }
  for (const x of told().slice(5)) assert.match(x.body, /ist nicht bekannt/);
  assert.equal(new Set(told().map((x) => x.collapseKey)).size, 1);
}));

test('the vehicle\'s clock a little behind still counts as after the command', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id }) => {
  await ruleRun(host, id, RUN(1));
  car.lock(true, clock.now() - incidents.CLOCK_MS + 5000);
  clock.add(1 * MIN);
  await sync();
  assert.deepEqual(host.actionReports.map((x) => x.result), ['ok']);
}));

test('the vehicle or its account is gone: unknown, never ok, and nobody is told', scene({ gatecontrol: '1.391.0' }, async ({ host, cloud, clock, car, sync, id, vehicleId, accountId, told }) => {
  await ruleRun(host, id, RUN(1));
  cloud.garage.vehicles = [];
  await host.gc.db.run('DELETE FROM vehicles WHERE id = ?', [vehicleId]);
  clock.add(1 * MIN);
  await sync();
  assert.deepEqual(host.actionReports.map((x) => x.result), ['unknown']);
  cloud.garage.vehicles = JSON.parse(JSON.stringify(fx.garage.vehicles));
  car.lock(false);
  await sync();
  const again = (await asAdmin(host, 'GET', '/')).json.vehicles[0].id;
  await asAdmin(host, 'PUT', `/vehicles/${again}/owners`, { user_ids: [ADA.id] });
  await ruleRun(host, `lock:${again}`, RUN(2));
  assert.equal((await asAdmin(host, 'DELETE', `/accounts/${accountId}`)).status, 200);
  assert.deepEqual(host.actionReports.map((x) => [x.runId, x.result]).slice(1), [[RUN(2), 'unknown']]);
  assert.deepEqual(told(), []);
}));

test('the wanted state reported long after the command: unknown, somebody may have done it by hand', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id, told }) => {
  await ruleRun(host, id, RUN(1));
  clock.add(60 * MIN);
  car.lock(true);
  await sync(); // before the tick
  assert.deepEqual(host.actionReports, []);
  await host.tick();
  assert.deepEqual(host.actionReports.map((x) => x.result), ['unknown']);
  assert.deepEqual(told().map((n) => n.title), ['Befehl ans Auto nicht bestätigt']);
}));

test('an unconfirmed lock nobody heard of does not hold back the next notification', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id, told, vehicleId }) => {
  car.lock(true);
  clock.add(20 * MIN);
  await sync();
  await ruleRun(host, id, RUN(1));
  await asAdmin(host, 'PUT', `/vehicles/${vehicleId}/owners`, { user_ids: [] });
  clock.add(11 * MIN);
  await host.tick();
  assert.deepEqual(told(), [], 'no owner');
  await asAdmin(host, 'PUT', `/vehicles/${vehicleId}/owners`, { user_ids: [ADA.id] });
  await ruleRun(host, id, RUN(2));
  clock.add(11 * MIN);
  await host.tick();
  assert.deepEqual(told().map((n) => n.users), [[ADA.id]]);
}));

test('an unconfirmed lock too old to be told (GateControl was off) does not hold back the next notification', scene({ gatecontrol: '1.391.0' }, async ({ host, clock, car, sync, id, told, restart }) => {
  car.lock(true);
  clock.add(20 * MIN);
  await sync();
  await ruleRun(host, id, RUN(1));
  clock.add(incidents.STALE_MS + 60 * MIN);
  await restart();
  await host.tick();
  assert.deepEqual(told(), [], 'nobody needs it any more');
  await ruleRun(host, id, RUN(2));
  clock.add(11 * MIN);
  await host.tick();
  assert.deepEqual(told().map((n) => [n.title, n.users]), [['Befehl ans Auto nicht bestätigt', [ADA.id, BOB.id]]]);
  // this one was told: now the pause counts
  clock.add(10 * MIN);
  await ruleRun(host, id, RUN(3));
  clock.add(11 * MIN);
  await host.tick();
  assert.equal(told().length, 1);
}));
