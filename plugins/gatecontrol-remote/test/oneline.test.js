'use strict';

// 1.11: the one line of GateControl (gc.remote version 12), the account of its own, „Ohne Code“ with the administrator's code,
// the agent on its way to the GateControl key (neutral first, then the reason), the lock, the list that keeps up.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { setup, ADMIN, MARC, SABINE } = require('./helpers');
const enroll = require('../server/enroll');
const store = require('../server/store');

const AGENT = { id: '901', platform: 'linux', vpnIp: '10.8.0.53' };
const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };
const FP_C = 'SHA256:' + 'C'.repeat(43);
const FP_D = 'SHA256:' + 'D'.repeat(43); // the key of the device
const ssh = (x = {}) => ({ offered: true, user: 'gcwartung', port: 22, tmux: { available: true, version: '3.5a' }, hostKey: KEY, helper: true, applied: [], accounts: ['gcwartung'], ...x });
const REG = (x = {}) => ({ platform: 'linux', name: 'appserver', appVersion: '1.2.0', os: { id: 'debian' }, ssh: ssh(x) });

async function start(remote = {}, owner = ADMIN) {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v12: true, candidates: { vpn: { subnet: '10.8.0.0/24' }, peers: [] }, ...remote },
    host: { devices: [{ id: '901', userId: owner.id, name: 'appserver', platform: 'linux', vpnIp: '10.8.0.53' }] } });
  const app = async (user, method, p, body) => {
    const r = await s.host.request({ method, path: p, body: body || null, user: { ...user, app: true, portal: true, loggedIn: true, device: AGENT }, lang: 'de' });
    return { status: r.status || 200, ...r.json };
  };
  const device = async (id) => (await s.adminReq('GET', 'devices/' + id)).device;
  // the plugin's clock: move what it stored into the past
  const age = async (id, ms) => {
    const row = await store.one(s.host.gc, 'SELECT config FROM devices WHERE id = ?', [id]);
    const c = JSON.parse(row.config);
    c.agent_ssh.at = new Date(Date.parse(c.agent_ssh.at) - ms).toISOString();
    if (c.agent_report_sent && c.agent_report_sent.since) c.agent_report_sent.since -= ms;
    await store.run(s.host.gc, 'UPDATE devices SET config = ? WHERE id = ?', [JSON.stringify(c), id]);
  };
  return { ...s, app, device, age };
}

test('the one line: from GateControl, with the options; the single steps stay', async () => {
  const { host, adminReq } = await start();
  try {
    assert.equal((await adminReq('GET', 'devices')).features.oneLine, true);
    const e = (await adminReq('POST', 'enroll', { name: 'appserver', ssh: { own: true, tmux: true, install: true }, open: true })).enrollment;
    assert.deepEqual(e.options.ssh, { user: 'gcwartung', own: true, tmux: true, install: true });
    assert.deepEqual(e.oneLine, { wget: `wget -qO- https://gate.example.test/agent.sh | GC_CODE=${e.code} sh -s -- --name appserver --open`,
      curl: `curl -fsSL https://gate.example.test/agent.sh | GC_CODE=${e.code} sh -s -- --name appserver --open` });
    assert.match(e.command, /ssh account create gcwartung/);
    const u = (await adminReq('PUT', 'enroll/' + e.ticket, { ssh: { user: 'kim', tmux: false }, open: false })).enrollment;
    assert.match(u.oneLine.wget, / --user kim --name appserver --no-tmux$/);
    // an account name the agent does not take: only the steps
    assert.equal((await adminReq('PUT', 'enroll/' + e.ticket, { ssh: { user: 'kim.b' } })).enrollment.oneLine, null);
    host.remoteEnrollRedeem(e.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
    assert.equal((await adminReq('GET', 'enroll/' + e.ticket)).enrollment.oneLine, null, 'gone with the code');
  } finally { await host.close(); }
});

test('without an https address there is no line, the steps as before', async () => {
  const { host, adminReq } = await start({ serverUrl: 'http://gate.example.test' });
  try {
    const e = (await adminReq('POST', 'enroll', { name: 'pi', ssh: { own: true } })).enrollment;
    assert.equal(e.oneLine, null);
    assert.match(e.command, /\| sudo gatecontrol-agent enroll .* --code-stdin /);
  } finally { await host.close(); }
});

test('the single steps are one command: a password question of sudo cannot swallow the rest', () => {
  const c = enroll.command('https://gate.example.test', '7F3A-91C2-0B5D-E448', "Kim's PC", { ssh: { user: 'gcwartung', own: true, tmux: true, install: true }, desktop: false, open: true });
  assert.match(c, /^printf '%s\\n' 7F3A-91C2-0B5D-E448 \| sudo /, 'the code is no argument of a program: not in the process list, not in the log of sudo');
  // a sudo that reads everything waiting on the terminal, an agent that only notes what it was asked
  const r = spawnSync('sh', { encoding: 'utf8', input: 'sudo() { cat >/dev/null; echo "$*"; }\nsleep() { :; }\n' + c + '\n' });
  assert.deepEqual(r.stdout.trim().split('\n'), ["gatecontrol-agent enroll https://gate.example.test --code-stdin --name Kim's PC", 'gatecontrol-agent ssh account create gcwartung',
    'gatecontrol-agent share ssh --as gcwartung --tmux --install-tmux', 'gatecontrol-agent share open'], r.stderr);
});

test('„Ohne Code für Berechtigte“ chosen with the own code counts from the sign-in on', async () => {
  for (const [body, want] of [[{ open: true }, 'open'], [{ open: false }, 'code'], [{ open: true, ownerId: MARC.id }, 'code']]) {
    const owner = body.ownerId ? MARC : ADMIN;
    const { host, adminReq, app, device } = await start({}, owner);
    try {
      const e = (await adminReq('POST', 'enroll', { name: 'appserver', ssh: { own: true }, ...body })).enrollment;
      host.remoteEnrollRedeem(e.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
      const r = await app(owner, 'POST', '/host/register', REG());
      assert.equal(r.host.shareMode, want, JSON.stringify([body, r]));
      const id = r.host.deviceId;
      assert.equal((await device(id)).host.connect, want);
      if (want === 'open') {
        // the lock: allowing again does not switch „Ohne Code“ on, signing in again neither — only the device does
        await adminReq('POST', 'devices/' + id + '/allow-open', { allowOpen: false });
        await adminReq('POST', 'devices/' + id + '/allow-open', { allowOpen: true });
        await app(owner, 'POST', '/host/register', REG());
        assert.equal((await device(id)).host.connect, 'code');
        await app(owner, 'PUT', '/host/share', { shareMode: 'open' });
        assert.equal((await device(id)).host.connect, 'open');
      }
    } finally { await host.close(); }
  }
});

test('switched to the GateControl key: „wird umgestellt“ first, then in force — or the reason', async () => {
  const { host, adminReq, app, device, age } = await start();
  try {
    const reg = await app(ADMIN, 'POST', '/host/register', REG({ applied: [FP_D], keyMode: 'device' }));
    const id = reg.host.deviceId;
    const beat = (x) => app(ADMIN, 'POST', '/host/state', { platform: 'linux', ssh: ssh(x) });
    await adminReq('PUT', 'devices/' + id + '/agent-ssh', { on: true, account: 'gcwartung' });
    assert.equal((await device(id)).core.state, 'switching');
    // the next heartbeat still reports the key of the device: GateControl says „missing“, the page does not
    await beat({ applied: [FP_D], keyMode: 'device' });
    assert.equal((await host.gc.remote.coreKey.info()).lines[0].state, 'missing');
    assert.equal((await device(id)).core.state, 'switching');
    assert.equal((await adminReq('GET', 'devices')).devices.find((d) => d.id === id).core.state, 'switching');
    // nothing happens: the reason, and every heartbeat asks again (no 10 minutes of silence)
    await age(id, 240000);
    const n = host.remote.calls.filter((c) => c.op === 'coreKey.report').length;
    await beat({ applied: [FP_D], keyMode: 'device' });
    assert.equal(host.remote.calls.filter((c) => c.op === 'coreKey.report').length, n + 1);
    assert.equal((await device(id)).core.state, 'stuck');
    // the helper's own error comes first
    await beat({ applied: [FP_D], keyMode: 'device', error: 'authorized_keys_failed' });
    assert.deepEqual([(await device(id)).core.state, (await device(id)).core.error], ['error', 'authorized_keys_failed']);
    // the line is in: at once
    await beat({ applied: [FP_C], keyMode: 'core' });
    const d = await device(id);
    assert.deepEqual([d.core.state, d.auth], ['confirmed', 'core_key']);
    // switched off and the line gone: nothing is missing
    await adminReq('PUT', 'devices/' + id + '/agent-ssh', { on: false });
    await beat({ offered: false, user: '', applied: [] });
    assert.equal((await device(id)).core, null);
  } finally { await host.close(); }
});

test('the pages: every state has a text, the list keeps up with the devices, no device without a way to connect', () => {
  const texts = require('../server/texts.json');
  for (const s of ['switching', 'stuck', 'agent_offline', 'error', 'missing', 'old', 'offline', 'line_present']) {
    for (const l of ['de', 'en']) { assert.ok(texts[l]['core.st.' + s], s); assert.ok(texts[l]['core.note.' + s], s); }
  }
  const js = fs.readFileSync(path.join(__dirname, '..', 'ui', 'devices.js'), 'utf8');
  assert.match(js, /window\.GC\.on\('event', function \(ev\) \{ if \(ev && ev\.type === 'devices'\) refreshSoon\(/);
  assert.match(js, /A\.code = \{ icon: 'code'/);
});

test('the agent reports without its tunnel: „VPN nicht verbunden“, no „Verbinden“ — an older agent says nothing', async () => {
  const { host, adminReq, app, device } = await start();
  try {
    const reg = await app(ADMIN, 'POST', '/host/register', { ...REG(), vpn: { connected: false, problem: 'dns' } });
    const id = reg.host.deviceId;
    await app(ADMIN, 'PUT', '/host/share', { shareMode: 'open' });
    let v = (await device(id)).host;
    assert.deepEqual([v.online, v.vpn.down, v.vpn.problem], [true, true, 'dns']);
    assert.equal((await adminReq('POST', 'devices/' + id + '/connect', {})).code, 'vpn_down');
    const beat = (vpn) => app(ADMIN, 'POST', '/host/state', { platform: 'linux', ssh: ssh(), ...(vpn === undefined ? {} : { vpn }) });
    const events = () => (host.events ? host.events.length : 0);
    const n = events();
    await beat({ connected: true, lastHandshake: '2026-12-29T19:00:00Z' });
    v = (await device(id)).host.vpn;
    assert.deepEqual(v, { connected: true, down: false, problem: null, lastHandshake: '2026-12-29T19:00:00.000Z' });
    if (host.events) assert.ok(events() > n, 'the list hears of it');
    assert.notEqual((await adminReq('POST', 'devices/' + id + '/connect', {})).code, 'vpn_down');
    await beat({ connected: false, problem: 'connecting' });
    assert.equal((await device(id)).host.vpn.down, false, 'just set up');
    await beat({ connected: false, problem: '<b>x</b>', lastHandshake: 'x' });
    assert.deepEqual((await device(id)).host.vpn, { connected: false, down: true, problem: 'interface', lastHandshake: null });
    await beat();
    assert.equal((await device(id)).host.vpn, null);
  } finally { await host.close(); }
});

test('no answer is not „the name does not resolve“', () => {
  const { fromHost } = require('../server/util');
  const texts = require('../server/texts.json');
  const e = (message) => fromHost(Object.assign(new Error(message), { code: 'ERR_REMOTE_UNREACHABLE' })).code;
  assert.equal(e('the target could not be reached'), 'unreachable');
  assert.equal(e('the host name does not resolve'), 'name_unresolved');
  assert.doesNotMatch(texts.de['error.unreachable'], /auflösen/);
  assert.match(texts.de['error.name_unresolved'], /auflösen/);
  for (const p of ['dns', 'interface', 'no_handshake']) for (const l of ['de', 'en']) assert.ok(texts[l]['vpn.note.' + p]);
});

test('„Ohne Code“ with the sign-in only by the choice of the very administrator the device belongs to', async () => {
  const BOSS2 = { ...SABINE, role: 'admin' };
  const put = (host, user, ticket, body) => host.request({ method: 'PUT', path: '/admin/enroll/' + ticket, body, user, lang: 'de' }).then((r) => ({ status: r.status || 200, ...r.json }));
  const run = async (first, change, { redeemFirst = false, before = async () => {} } = {}) => {
    const s = await start();
    try {
      const e = (await s.adminReq('POST', 'enroll', { name: 'appserver', ssh: { own: true }, open: first })).enrollment;
      assert.equal('openBy' in e.options, false, 'who chose it is nobody\'s business on the page');
      if (redeemFirst) s.host.remoteEnrollRedeem(e.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
      const answers = [];
      for (const [user, body] of change) answers.push(await put(s.host, user, e.ticket, body));
      if (!redeemFirst) s.host.remoteEnrollRedeem(e.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
      await before(s);
      const r = await s.app(ADMIN, 'POST', '/host/register', REG());
      const log = (await s.adminReq('GET', 'sessions/shares')).entries;
      return { mode: r.host.shareMode, answers, log };
    } finally { await s.host.close(); }
  };
  // the line belongs to whom made it: another administrator changes nothing in it, neither before the owner copies it nor after
  let r = await run(false, [[BOSS2, { open: true, ssh: { user: 'kim' } }], [ADMIN, { name: 'server' }]]);
  assert.deepEqual([r.answers[0].status, r.answers[0].code], [403, 'forbidden']);
  assert.deepEqual([r.answers[1].status, r.answers[1].enrollment.oneLine.wget.split(' -- ')[1]], [200, '--name server'], 'the line of the owner is as chosen');
  assert.equal(r.mode, 'code');
  assert.equal(r.log.some((x) => x.type === 'remote_enroll_changed'), false);
  r = await run(true, [[BOSS2, { open: false }]]);
  assert.deepEqual([r.answers[0].code, r.mode], ['forbidden', 'open']);
  // the owner's own choice counts, and the log names who made it
  r = await run(false, [[ADMIN, { open: true }]]);
  assert.equal(r.mode, 'open');
  assert.equal(r.log.find((x) => x.type === 'remote_share_changed').userId, ADMIN.id);
  const changed = r.log.find((x) => x.type === 'remote_enroll_changed');
  assert.deepEqual([changed.userId, changed.details.open], [ADMIN.id, true]);
  // after the code was redeemed nothing changes any more
  r = await run(false, [[ADMIN, { open: true }]], { redeemFirst: true });
  assert.deepEqual([r.answers[0].status, r.answers[0].code, r.mode], [400, 'invalid', 'code']);
});

test('a device that says „code“ itself stays with it', async () => {
  const { host, adminReq, app } = await start();
  try {
    const e = (await adminReq('POST', 'enroll', { name: 'appserver', ssh: { own: true }, open: true })).enrollment;
    host.remoteEnrollRedeem(e.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
    assert.equal((await app(ADMIN, 'POST', '/host/register', { ...REG(), shareMode: 'code' })).host.shareMode, 'code');
    await app(ADMIN, 'PUT', '/host/share', { shareMode: 'open' });
    assert.equal((await app(ADMIN, 'POST', '/host/register', { ...REG(), shareMode: 'code' })).host.shareMode, 'code');
  } finally { await host.close(); }
});

test('a tunnel that comes and goes does not make every open page load the list again and again', async (t) => {
  const { host, app } = await start();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await app(ADMIN, 'POST', '/host/register', { ...REG(), vpn: { connected: true } });
    const n = host.events.length;
    for (let i = 0; i < 50; i++) await app(ADMIN, 'POST', '/host/state', { platform: 'linux', ssh: ssh(), vpn: { connected: i % 2 === 1, problem: 'dns' } });
    const more = host.events.length - n;
    assert.equal(more, 1, 'the first change at once');
    t.mock.timers.tick(15000);
    await new Promise((r) => setImmediate(r));
    assert.equal(host.events.length - n, 2, 'the last state once at the end');
    t.mock.timers.reset();
  } finally { await host.close(); }
  const js = fs.readFileSync(path.join(__dirname, '..', 'ui', 'devices.js'), 'utf8');
  assert.match(js, /Math\.max\(400, LIVE_GAP_MS - \(Date\.now\(\) - S\.loadedAt\)\)/);
  // the hints of a card in the portal: one of them, the first that fits
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'ui', 'portal.js'), 'utf8'), /host_rdp_off'\);\n    else if \(d\.vpnDown\)/);
});
