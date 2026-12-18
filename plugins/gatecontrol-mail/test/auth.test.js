'use strict';

// 1.19.2: refused sign-ins of IMAP accounts. The first refusal only waits and tries again, the second one (at least
// AUTH_CONFIRM_MS later) marks the account auth_failed — logged once, with the server's response code in the error code;
// an auth_failed account is tried again after 15 minutes, 1 hour and then every 6 hours and is ok again by itself when
// the sign-in works. A temporary refusal ([UNAVAILABLE], THROTTLED, …) and GateControl's storage that does not answer
// are never auth_failed; a refused SMTP sign-in fails the send only (compose.test.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, ANNA } = require('./helpers');
const engine = require('../server/engine');
const secrets = require('../server/secrets');

const MIN = 60000;
const HOUR = 60 * MIN;
const ADDR = 'anna@gmx.de';

const accountOf = async (c, id) => (await c.as(ANNA)('GET', 'me')).json.accounts.find((a) => a.id === id);

/**
 * fn(ctx) with the engine's clock in the test's hand: ctx = { acc, x, later(ms), run() } — run() is a background run
 * that opens a new session (the old one counts as lost) once the account's pause is over.
 */
function withClock(fn) {
  return withMail({}, async (host, c) => {
    const acc = await c.addGmx(ANNA);
    await c.tick();
    assert.equal((await accountOf(c, acc.id)).state, 'ok');
    const keep = engine.clock.now;
    let t = Date.now();
    engine.clock.now = () => t;
    const x = engine.stateOf(acc.id);
    const run = async () => {
      x.s = null;
      x.openPath = null;
      x.retryAt = 0;
      await c.tick();
    };
    try {
      await fn(host, c, { acc, x, later: (ms) => { t += ms; }, run, logins: () => c.mail.imapLogins || 0 });
    } finally {
      engine.clock.now = keep;
    }
  });
}

test('IMAP: a first refused sign-in only waits; refused again ≥ 5 minutes later → auth_failed, logged once', () => withClock(async (host, c, { acc, x, later, run, logins }) => {
  c.mail.logins.get(ADDR).pass = 'geändert';
  await run();
  let a = await accountOf(c, acc.id);
  assert.notEqual(a.state, 'auth_failed', 'one refusal is no wrong password yet');
  assert.equal(a.error, null);
  assert.equal(x.authFails, 1);
  assert.ok(x.retryAt >= Date.now() + engine.AUTH_RECHECK_MS - 5000, 'the background run tries again after AUTH_RECHECK_MS');
  assert.ok(host.logs.some((l) => /sign-in refused, trying again/.test(l.message)));
  // the account waits: a background run in between does not sign in
  const n = logins();
  await c.tick();
  assert.equal(logins(), n);
  // a refusal right after the first does not count
  later(2 * MIN);
  await run();
  assert.notEqual((await accountOf(c, acc.id)).state, 'auth_failed');
  // refused again later: auth_failed — once in the log, with the account, never the address or the server's words
  later(9 * MIN);
  await run();
  a = await accountOf(c, acc.id);
  assert.equal(a.state, 'auth_failed');
  assert.equal(a.error.code, 'auth');
  const warned = host.logs.filter((l) => /account sign-in refused$|account sign-in refused /.test(l.message) && !/trying again/.test(l.message));
  assert.equal(warned.length, 1);
  assert.match(warned[0].message, new RegExp(`account ${acc.id} \\(IMAP gmx\\)`));
  assert.doesNotMatch(warned[0].message, /anna@|authentication failed|geändert|geheim/);
}));

test('auth_failed: tried again after 15 minutes, 1 hour, then every 6 hours — ok again by itself when the sign-in works', () => withClock(async (host, c, { acc, x, later, run, logins }) => {
  c.mail.logins.get(ADDR).pass = 'geändert';
  await run();
  later(engine.AUTH_RECHECK_MS);
  await run();
  assert.equal((await accountOf(c, acc.id)).state, 'auth_failed');
  const tried = (n0) => logins() - n0;
  // not before 15 minutes
  let n = logins();
  later(14 * MIN);
  await run();
  assert.equal(tried(n), 0, 'no try before 15 minutes');
  later(2 * MIN);
  await run();
  assert.equal(tried(n), 1, 'tried after 15 minutes');
  assert.equal((await accountOf(c, acc.id)).state, 'auth_failed', 'still refused');
  // then after an hour
  n = logins();
  later(30 * MIN);
  await run();
  assert.equal(tried(n), 0);
  later(31 * MIN);
  await run();
  assert.equal(tried(n), 1, 'tried after an hour');
  // then every 6 hours
  n = logins();
  later(5 * HOUR);
  await run();
  assert.equal(tried(n), 0);
  later(HOUR + MIN);
  await run();
  assert.equal(tried(n), 1, 'tried after 6 hours');
  n = logins();
  later(6 * HOUR + MIN);
  await run();
  assert.equal(tried(n), 1, 'and again 6 hours later');
  assert.equal(host.logs.filter((l) => /account sign-in refused/.test(l.message) && !/trying again/.test(l.message)).length, 1, 'logged once, not at every try');
  // the provider takes the password again (nobody entered it anew): the next try makes the account ok
  c.mail.logins.get(ADDR).pass = 'geheim-123';
  later(6 * HOUR + MIN);
  await run();
  const a = await accountOf(c, acc.id);
  assert.deepEqual([a.state, a.error], ['ok', null]);
  assert.ok(host.logs.some((l) => /account signed in again/.test(l.message)));
  assert.deepEqual([x.authFails, x.authTry, x.authNextAt], [0, 0, 0]);
}));

test('auth_failed from before (a restart, the update): tried again by the next background run when its time is over', () => withMail({}, async (host, c) => {
  const acc = await c.addGmx(ANNA);
  await c.tick();
  // marked two days ago (1.19.1 left it so for good) — the session and the engine's memory gone (a restart)
  await host.gc.db.run("UPDATE accounts SET state = 'auth_failed', error_code = 'auth', error_at = ? WHERE id = ?", [Date.now() - 2 * 24 * HOUR, acc.id]);
  await engine.forget(acc.id);
  await c.tick();
  assert.deepEqual([(await accountOf(c, acc.id)).state, (await accountOf(c, acc.id)).error], ['ok', null]);
  // marked just now: the first try after 15 minutes
  await host.gc.db.run("UPDATE accounts SET state = 'auth_failed', error_code = 'auth', error_at = ? WHERE id = ?", [Date.now(), acc.id]);
  await engine.forget(acc.id);
  const n = c.mail.imapLogins;
  await c.tick();
  assert.equal(c.mail.imapLogins, n, 'not at once');
  assert.equal((await accountOf(c, acc.id)).state, 'auth_failed');
}));

test('the server\'s response code: in the error code (a code the apps accept), the log — never its words', () => withClock(async (host, c, { acc, later, run }) => {
  c.mail.logins.get(ADDR).refuse = { serverText: '[AUTHENTICATIONFAILED] Invalid credentials (Failure)' };
  await run();
  later(engine.AUTH_RECHECK_MS);
  await run();
  const a = await accountOf(c, acc.id);
  assert.equal(a.state, 'auth_failed');
  assert.equal(a.error.code, 'auth.AUTHENTICATIONFAILED');
  // gatecontrol-client-core accepts /^[A-Za-z0-9_.-]{1,60}$/ as an error code
  assert.match(a.error.code, /^[A-Za-z0-9_.-]{1,60}$/);
  const line = host.logs.find((l) => /account sign-in refused/.test(l.message) && !/trying again/.test(l.message));
  assert.match(line.message, /AUTHENTICATIONFAILED/);
  assert.doesNotMatch(line.message, /Invalid credentials/);
  // the field of a newer GateControl wins over the words
  assert.equal(engine.responseCodeOf({ code: 'ERR_MAIL_AUTH', serverText: 'whatever', responseCode: 'auth-x y' }), 'AUTH-XY');
}));

test('a temporary refusal ([UNAVAILABLE], [LIMIT], THROTTLED, SMTP 4xx, the field of a newer GateControl) → unreachable, never auth_failed', () => withClock(async (host, c, { acc, later, run }) => {
  const refusals = [
    { serverText: 'NO [UNAVAILABLE] Maintenance, try later' },
    { serverText: 'a1 NO [LIMIT] Too many connections' },
    { serverText: 'Login THROTTLED, slow down' },
    { serverText: 'please wait', responseCode: 'INUSE' },
    { serverText: 'x', extra: null, serverCode: 'SERVERBUG' },
  ];
  for (const r of refusals) {
    c.mail.logins.get(ADDR).refuse = r;
    later(engine.AUTH_RECHECK_MS);
    await run();
    const a = await accountOf(c, acc.id);
    assert.deepEqual([a.state, a.error && a.error.code], ['unreachable', 'temporary'], JSON.stringify(r));
  }
  delete c.mail.logins.get(ADDR).refuse;
  later(HOUR);
  await run();
  assert.equal((await accountOf(c, acc.id)).state, 'ok');
}));

test('GateControl\'s storage that does not answer: no password missing — unreachable (storage), never auth_failed', async () => {
  // secrets.get itself: a key that is not there → null; a read that fails → unreachable { reason: storage }
  assert.equal(await secrets.get({ settings: { get: async () => null } }, 7), null);
  assert.deepEqual(await secrets.get({ settings: { get: async () => '{"password":"p"}' } }, 7), { password: 'p' });
  await assert.rejects(secrets.get({ settings: { get: async () => { throw Object.assign(new Error('timeout'), { code: 'ERR_TIMEOUT' }); } } }, 7),
    (e) => e.code === 'unreachable' && e.extra.reason === 'storage');
  await withClock(async (host, c, { acc, later, run }) => {
    const real = secrets.get;
    secrets.get = (gc, id) => real({ settings: { get: async () => { throw Object.assign(new Error('storage worker timeout'), { code: 'ERR_TIMEOUT' }); } } }, id);
    try {
      for (let i = 0; i < 3; i++) {
        later(engine.AUTH_RECHECK_MS);
        await run();
        const a = await accountOf(c, acc.id);
        assert.deepEqual([a.state, a.error && a.error.code], ['unreachable', 'storage']);
      }
    } finally { secrets.get = real; }
    later(HOUR);
    await run();
    assert.equal((await accountOf(c, acc.id)).state, 'ok');
  });
});

test('engine.responseCodeOf and smtpError: the code from the field or the words; SMTP refusals leave the account alone', () => {
  const rc = engine.responseCodeOf;
  assert.equal(rc(null), null);
  assert.equal(rc({ serverText: 'authentication failed' }), null);
  assert.equal(rc({ serverText: 'NO [UNAVAILABLE] later' }), 'UNAVAILABLE');
  assert.equal(rc({ serverText: '[ALERT] something' }), 'ALERT');
  assert.equal(rc({ serverText: '454 4.7.0 Temporary authentication failure' }), '454');
  assert.equal(rc({ serverText: '535-5.7.8 Username and Password not accepted' }), '535');
  assert.equal(rc({ responseCode: 454 }), '454');
  assert.equal(rc({ extra: { responseCode: 'limit' } }), 'LIMIT');
  const se = engine.smtpError;
  assert.deepEqual([se({ code: 'ERR_MAIL_AUTH', serverText: '535 5.7.8 nope' }).code, se({ code: 'ERR_MAIL_AUTH', serverText: '535 5.7.8 nope' }).extra.server], ['auth_failed', 'smtp']);
  assert.equal(se({ code: 'ERR_MAIL_AUTH', serverText: '454 4.7.0 Temporary authentication failure' }).code, 'unreachable');
  assert.equal(se({ code: 'ERR_MAIL_NET' }).code, 'unreachable');
  assert.equal(se({ code: 'ERR_MAIL_LIMIT' }).code, 'busy');
  const rej = { code: 'ERR_MAIL_REJECTED' };
  assert.equal(se(rej), rej);
});
