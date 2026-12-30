'use strict';

// 1.13 (gc.remote version 13): what runs ends when it would not be allowed any more — a right, a share, the device, a group,
// "Ohne Code", the SSH share of a Linux agent. Every session is measured by what allowed it: one allowed at the device with
// a code does not end because of the access list. Other people's sessions stay.

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, rdpDevice, ADMIN, MARC, SABINE, LEA, TIM, BUERO } = require('./helpers');
const store = require('../server/store');
const support = require('../server/support');

support.TIMING.waitMs = 1500;
support.TIMING.pollMs = 10;

const PI = { id: '901', platform: 'linux', vpnIp: '10.8.0.71' };
const PC = { id: '902', platform: 'windows', vpnIp: '10.8.0.72' };
const PHONE = { id: '903', platform: 'android', vpnIp: null };
const LAPTOP = { id: '904', platform: 'windows', vpnIp: '10.8.0.74' };
const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };
const LINUX = (ssh = {}) => ({ platform: 'linux', name: 'pi', appVersion: '1.2.0', shareMode: 'open', os: { id: 'debian' },
  ssh: { offered: true, user: 'kim', port: 22, tmux: { available: true, version: '3.5a' }, hostKey: KEY, helper: true, applied: [], accounts: ['kim'], ...ssh }, desktop: { offered: true, kind: 'wayvnc', protocol: 'vnc', port: 5900, ready: true } });

async function start() {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v13: true }, host: { devices: [
    { id: '901', userId: LEA.id, name: 'Lea Pi', platform: 'linux', vpnIp: '10.8.0.71' }, { id: '902', userId: LEA.id, name: 'Lea PC', platform: 'windows', vpnIp: '10.8.0.72' },
    { id: '903', userId: LEA.id, name: 'Lea Handy', platform: 'android', vpnIp: null }, { id: '904', userId: MARC.id, name: 'Marc Laptop', platform: 'windows', vpnIp: '10.8.0.74' }] } });
  const app = async (user, dev, method, path, body) => {
    const r = await s.host.request({ method, path, body: body || null, user: { ...user, app: true, portal: true, loggedIn: true, device: dev }, lang: 'de' });
    return { status: r.status || 200, ...r.json };
  };
  const tickets = () => s.host.remote.tickets;
  const ended = (ref) => s.host.remote.calls.find((c) => c.op === 'end' && c.ref === ref);
  /** An SSH device made by hand and Marc's and Sabine's right to use it. */
  const ssh = async (access) => {
    const r = await s.adminReq('POST', 'devices', { name: 'srv', protocol: 'ssh', config: { host: '10.8.0.50', port: 22, browser_enabled: true, ssh_engine: 'term', tmux_enabled: true }, credentials: { username: 'ops', password: 'x' }, ...(access ? { access } : {}) });
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.device.id;
  };
  const open = async (user, id, how) => {
    const r = how === 'admin' ? await s.adminReq('POST', `devices/${id}/connect`, {}) : await s.req(user, 'POST', `/devices/${id}/connect`, {});
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.session.ref;
  };
  const gone = (ref, reason) => { assert.equal(tickets().has(ref), false, 'the ticket goes'); assert.equal(ended(ref).reason, reason); };
  const stays = (ref) => assert.equal(tickets().has(ref), true, 'stays');
  return { ...s, app, tickets, ended, ssh, open, gone, stays };
}
const run = (name, fn) => test(name, async () => { const s = await start(); try { await fn(s); } finally { await s.host.stop(); } });

run('a right taken away: the person\'s terminal and an unused ticket end, somebody else\'s stays', async (s) => {
  const id = await s.ssh();
  for (const u of [MARC, SABINE]) await s.adminReq('PUT', 'rights/user/' + u.id, { ssh: true });
  const [mine, unused, other] = [await s.open(MARC, id), await s.open(MARC, id), await s.open(SABINE, id)];
  const { sessionId } = await s.host.remoteOpen(mine);
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { rdp: true });
  s.stays(mine); // another right: nothing
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: false });
  s.gone(mine, 'access_revoked');
  s.gone(unused, 'access_revoked');
  s.stays(other);
  const h = (await s.adminReq('GET', 'sessions')).sessions.find((x) => x.hostSessionId === sessionId);
  assert.deepEqual([h.status, h.endReason], ['ended', 'access_revoked']);
});

run('the access list and the device: off and deleted', async (s) => {
  for (const u of [MARC, SABINE]) await s.adminReq('PUT', 'rights/user/' + u.id, { ssh: true });
  const id = await s.ssh();
  const [marc, sabine, admin] = [await s.open(MARC, id), await s.open(SABINE, id), await s.open(ADMIN, id, 'admin')];
  await s.adminReq('PUT', `devices/${id}/access`, { users: [SABINE.id], groups: [] });
  s.gone(marc, 'access_revoked');
  s.stays(sabine);
  s.stays(admin);
  await s.adminReq('PUT', 'devices/' + id, { name: 'srv 2' });
  s.stays(sabine);
  await s.adminReq('POST', `devices/${id}/toggle`);
  s.gone(sabine, 'device_blocked');
  s.gone(admin, 'device_blocked');
  const two = await s.ssh();
  const t = await s.open(SABINE, two);
  await s.adminReq('DELETE', 'devices/' + two);
  s.gone(t, 'device_blocked');
});

run('groups: left (hook groupsChanged), the right of the group taken, unknown groups end nothing', async (s) => {
  const id = await s.ssh({ users: [], groups: [BUERO] });
  await s.adminReq('PUT', 'rights/group/' + BUERO, { ssh: true });
  const [marc, sabine] = [await s.open(MARC, id), await s.open(SABINE, id)];
  // GateControl cannot say who is in which group for a moment
  require('../server/rights').reset();
  const list = s.host.gc.groups.list;
  const broken = { ...s.host.gc, groups: { ...s.host.gc.groups, list: async () => { throw Object.assign(new Error('x'), { code: 'ERR_TIMEOUT' }); } } };
  assert.equal(typeof list, 'function');
  assert.equal(await require('../server/recheck').run(broken), 0);
  s.stays(marc);
  s.host.editGroups.removeMember(BUERO, MARC.id);
  await s.host.groupsChanged();
  s.gone(marc, 'access_revoked');
  s.stays(sabine);
  await s.adminReq('PUT', 'rights/group/' + BUERO, { ssh: null });
  s.gone(sabine, 'access_revoked');
});

run('a Linux device "Ohne Code": locked, only with a code, SSH no longer shared, another account, signed off', async (s) => {
  const reg = async (x) => (await s.app(LEA, PI, 'POST', '/host/register', LINUX(x))).host.deviceId;
  const id = await reg();
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
  await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id, MARC.id], groups: [] });
  for (const [name, act] of [
    ['locked', () => s.adminReq('POST', `devices/${id}/allow-open`, { allowOpen: false })],
    ['code', () => s.app(LEA, PI, 'PUT', '/host/share', { shareMode: 'code' })],
    ['not shared (heartbeat)', () => s.app(LEA, PI, 'POST', '/host/state', { platform: 'linux', ssh: { ...LINUX().ssh, offered: false, user: '' } })],
    ['not shared (registered again)', () => s.app(LEA, PI, 'POST', '/host/register', LINUX({ offered: false, user: '' }))],
    ['another account', () => s.app(LEA, PI, 'POST', '/host/register', LINUX({ user: 'tom' }))],
    ['the owner shares it with nobody', () => s.app(LEA, PI, 'PUT', '/host/access', { users: [], groups: [] })],
    ['signed off', () => s.app(LEA, PI, 'DELETE', '/host')],
  ]) {
    await s.adminReq('POST', `devices/${id}/allow-open`, { allowOpen: true });
    await reg();
    await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id, MARC.id], groups: [] });
    const ref = await s.open(MARC, id);
    await s.app(LEA, PI, 'POST', '/host/state', { platform: 'linux', ssh: LINUX().ssh });
    s.stays(ref);
    const r = await act();
    assert.equal(r.ok, true, name + JSON.stringify(r));
    assert.equal(s.tickets().has(ref), false, name);
    assert.equal(s.ended(ref).reason, 'access_revoked', name);
  }
});

run('allowed at the device with a code: the access list, "Ohne Code" and the lock do not end it, the right to ask does', async (s) => {
  const id = (await s.app(LEA, PI, 'POST', '/host/register', LINUX())).host.deviceId;
  await s.adminReq('PUT', 'rights/user/' + TIM.id, { support: true, ssh: true });
  await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id, TIM.id], groups: [] });
  const { code } = await s.app(LEA, PI, 'POST', '/host/code');
  const q = await s.req(TIM, 'POST', '/code/redeem', { code, via: 'browser', kind: 'ssh' });
  await s.app(LEA, PI, 'POST', '/host/requests/' + q.request.id, { decision: 'allow' });
  const c = await s.req(TIM, 'POST', `/requests/${q.request.id}/connect`, {});
  assert.equal(c.ok, true, JSON.stringify(c));
  await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id], groups: [] });
  await s.adminReq('PUT', 'rights/user/' + TIM.id, { ssh: false });
  await s.app(LEA, PI, 'PUT', '/host/share', { shareMode: 'code' });
  await s.adminReq('POST', `devices/${id}/allow-open`, { allowOpen: false });
  await s.host.tick();
  s.stays(c.session.ref);
  await s.adminReq('PUT', 'rights/user/' + TIM.id, { support: false });
  s.gone(c.session.ref, 'access_revoked');
});

run('a shared screen: the helper loses the right, the phone hears it; a waiting and an unused request go too', async (s) => {
  const id = (await s.app(LEA, PHONE, 'POST', '/host/register', { platform: 'android', name: 'Pixel', appVersion: '1', screen: { view: true, control: true } })).host.deviceId;
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { support: true });
  const signals = (type) => s.host.notifications.filter((n) => n.data && n.data.type === type);
  const ask = async () => {
    const { code } = await s.app(LEA, PHONE, 'POST', '/host/code');
    const r = await s.req(MARC, 'POST', '/code/redeem', { code, mode: 'control', via: 'browser' });
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.request.id;
  };
  const rq = await ask();
  await s.app(LEA, PHONE, 'POST', '/host/requests/' + rq, { decision: 'allow', mode: 'control' });
  const ref = (await s.req(MARC, 'POST', `/requests/${rq}/connect`, {})).session.ref;
  await s.host.remoteScreenStart(ref, { via: 'browser' });
  const waiting = await ask();
  await s.adminReq('PUT', 'devices/' + id + '/access', { users: [LEA.id], groups: [] });
  s.stays(ref);
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { support: false });
  s.gone(ref, 'access_revoked');
  assert.deepEqual(signals('remote.screen.end').map((n) => [n.data.requestId, n.data.reason]), [[rq, 'access_revoked']]);
  assert.deepEqual(signals('remote.request.cancel').map((n) => n.data.requestId), [waiting]);
  assert.equal((await s.app(LEA, PHONE, 'POST', '/host/requests/' + waiting, { decision: 'allow' })).code, 'request_expired');
  assert.equal((await s.adminReq('GET', 'sessions/shares')).entries.filter((e) => e.type === 'remote_screen_ended').length, 1, 'once in the protocol');
});

run('a phone is switched off and renamed like any device; its app no longer to be operated ends a session that controls', async (s) => {
  const reg = (control) => s.app(LEA, PHONE, 'POST', '/host/register', { platform: 'android', name: 'Pixel', appVersion: '1', screen: { view: true, control } });
  const id = (await reg(true)).host.deviceId;
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { support: true });
  const watch = async (mode) => {
    const { code } = await s.app(LEA, PHONE, 'POST', '/host/code');
    const rq = (await s.req(MARC, 'POST', '/code/redeem', { code, mode: 'control', via: 'browser' })).request.id;
    await s.app(LEA, PHONE, 'POST', '/host/requests/' + rq, { decision: 'allow', mode });
    const ref = (await s.req(MARC, 'POST', `/requests/${rq}/connect`, {})).session.ref;
    await s.host.remoteScreenStart(ref, { via: 'browser' });
    return ref;
  };
  // as the page sends it: every field of the editor
  const dev = (await s.adminReq('GET', 'devices/' + id)).device;
  const named = await s.adminReq('PUT', 'devices/' + id, { name: 'Leas Handy', protocol: 'screen', enabled: true, config: { host: '', port: 0, notes: 'blau' } });
  assert.equal(named.ok, true, JSON.stringify(named));
  assert.deepEqual([named.device.name, named.device.protocol, named.device.config.notes, named.device.config.host], ['Leas Handy', 'screen', 'blau', dev.config.host]);
  let [ctl, view] = [await watch('control'), null];
  await reg(false);
  s.gone(ctl, 'access_revoked');
  await reg(true);
  view = await watch('view');
  await reg(false);
  s.stays(view);
  await reg(true);
  await s.host.remoteScreenEnd(view, 'viewer');
  ctl = await watch('control');
  await s.host.remoteScreenMode(ctl, 'service_off');
  await reg(false);
  s.stays(ctl); // the phone went down to view itself
  const off = await s.adminReq('POST', `devices/${id}/toggle`);
  assert.equal(off.ok, true, JSON.stringify(off));
  assert.equal(off.device.enabled, false);
  s.gone(ctl, 'device_blocked');
  // a device made by hand still needs an address
  assert.equal((await s.adminReq('POST', 'devices', { name: 'x', protocol: 'ssh', config: { port: 22 } })).code, 'invalid');
});

run('the desktop of a Linux device goes on when its owner shares SSH as well', async (s) => {
  const desk = () => ({ ...LINUX({ offered: false, user: '' }) });
  const id = (await s.app(LEA, PI, 'POST', '/host/register', desk())).host.deviceId;
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { rdp: true });
  await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id, MARC.id], groups: [] });
  const p = s.req(MARC, 'POST', `/devices/${id}/connect`, {});
  let row = null;
  for (let i = 0; i < 100 && !row; i++) { row = await store.one(s.host.gc, "SELECT session_key FROM firewall WHERE state = 'pending'"); await new Promise((r) => setTimeout(r, 10)); }
  await s.app(LEA, PI, 'POST', '/host/firewall', { sessionKey: row.session_key, state: 'open' });
  const ref = (await p).session.ref;
  await s.app(LEA, PI, 'POST', '/host/register', LINUX());
  await s.host.tick();
  s.stays(ref);
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { rdp: false });
  s.gone(ref, 'access_revoked');
});

const GATEWAYS = [{ peerId: 7, name: 'Keller-Pi', mode: 'auto', platform: 'pi', user: 'gcadmin' }, { peerId: 8, name: 'Ferienhaus', mode: 'manual', platform: 'docker', user: 'root', setup: 'open', canOpen: false }];

test('1.13.1: the terminal of a gateway ends with its share, its right and the group; the administrator\'s stays', async () => {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v14: true, coreKey: { gateways: GATEWAYS } } });
  try {
    await s.adminReq('POST', 'gateways/sync', {}); // joins the run of the start
    s.host.remote.core.share = true;
    await s.adminReq('POST', 'gateways/sync', {});
    const g = (await s.adminReq('GET', 'devices')).devices.find((d) => d.kind === 'gateway' && d.name === 'Keller-Pi');
    const tickets = s.host.remote.tickets;
    const reason = (ref) => (s.host.remote.calls.find((c) => c.op === 'gatewaySsh.end' && c.ref === ref) || {}).reason;
    const open = async (u) => { const r = await s.req(u, 'POST', `/devices/${g.id}/connect`, {}); assert.equal(r.ok, true, JSON.stringify(r)); return r.session.ref; };
    const access = (users, groups) => s.adminReq('PUT', `devices/${g.id}/access`, { users, groups });
    await access([MARC.id], [BUERO]);
    for (const u of [MARC, SABINE]) await s.adminReq('PUT', 'rights/user/' + u.id, { ssh: true });
    const admin = (await s.adminReq('POST', `devices/${g.id}/connect`, {})).session.ref;
    let [marc, sabine] = [await open(MARC), await open(SABINE)];
    await s.host.tick();
    assert.ok(tickets.has(marc) && tickets.has(sabine));
    // left the group: Sabine; Marc is named himself
    s.host.editGroups.removeMember(BUERO, SABINE.id);
    s.host.editGroups.removeMember(BUERO, MARC.id);
    await s.host.groupsChanged();
    assert.deepEqual([tickets.has(marc), tickets.has(sabine), reason(sabine)], [true, false, 'access_revoked']);
    await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: false });
    assert.deepEqual([tickets.has(marc), reason(marc)], [false, 'access_revoked']);
    await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
    marc = await open(MARC);
    // whether sharing is allowed at all is the core's: when it cannot be asked, nothing ends here
    s.host.remote.core.share = false;
    require('../server/gateways').reset();
    await s.host.tick();
    assert.ok(tickets.has(marc));
    s.host.remote.core.share = true;
    await access([], []);
    assert.deepEqual([tickets.has(marc), reason(marc)], [false, 'access_revoked']);
    assert.ok(tickets.has(admin));
  } finally { await s.host.stop(); }
});

test('a GateControl before version 14: a gateway terminal cannot be ended from here, everything else works', async () => {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v13: true, coreKey: { gateways: GATEWAYS } } });
  try {
    await s.adminReq('POST', 'gateways/sync', {});
    s.host.remote.core.share = true;
    await s.adminReq('POST', 'gateways/sync', {});
    const g = (await s.adminReq('GET', 'devices')).devices.find((d) => d.kind === 'gateway' && d.name === 'Keller-Pi');
    await s.adminReq('PUT', `devices/${g.id}/access`, { users: [MARC.id], groups: [] });
    await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
    const { ref } = (await s.req(MARC, 'POST', `/devices/${g.id}/connect`, {})).session;
    const r = await s.adminReq('PUT', `devices/${g.id}/access`, { users: [], groups: [] });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(s.host.remote.tickets.has(ref));
  } finally { await s.host.stop(); }
});

test('groups asked before a change and answered after it are not kept', async () => {
  const rights = require('../server/rights');
  let answer;
  const gc = (list) => ({ groups: { list }, log: { debug() {} } });
  rights.reset();
  const slow = rights.groupsOf(gc(() => new Promise((r) => { answer = r; })), 2);
  await new Promise((r) => setImmediate(r));
  rights.reset();
  answer([{ id: 10 }]);
  await slow;
  assert.deepEqual(await rights.groupsOf(gc(async () => []), 2), []);
  rights.reset();
});

run('Remote Desktop on a PC "Ohne Code": the firewall closes, browser and app', async (s) => {
  const id = (await s.app(LEA, PC, 'POST', '/host/register', { name: 'PC', edition: 'pro', rdp: { available: true, enabled: true, port: 3389 }, shareMode: 'open' })).host.deviceId;
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { rdp: true });
  await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id, MARC.id], groups: [] });
  const last = (type) => s.host.notifications.filter((n) => n.data && n.data.type === type).slice(-1)[0];
  const opens = async (p) => {
    let key = null;
    const before = last('remote.firewall.open');
    for (let i = 0; i < 100 && !key; i++) { const n = last('remote.firewall.open'); if (n && n !== before) key = n.data.sessionKey; else await new Promise((r) => setTimeout(r, 10)); }
    await s.app(LEA, PC, 'POST', '/host/firewall', { sessionKey: key, state: 'open' });
    const r = await p;
    assert.equal(r.ok, true, JSON.stringify(r));
    return { r, key };
  };
  const web = await opens(s.req(MARC, 'POST', `/devices/${id}/connect`, {}));
  const native = await opens(s.app(MARC, LAPTOP, 'POST', `/devices/${id}/connect`, {}));
  await s.adminReq('PUT', `devices/${id}/access`, { users: [LEA.id], groups: [] });
  s.gone(web.r.session.ref, 'access_revoked');
  const closed = s.host.notifications.filter((n) => n.data && n.data.type === 'remote.firewall.close').map((n) => n.data.sessionKey);
  assert.deepEqual(closed.sort(), [web.key, native.key].sort());
  assert.deepEqual((await s.app(LEA, PC, 'GET', '/host/firewall')).open, []);
});

run('the end of a browser session closes the firewall of the PC (GateControl names the ticket only at the start)', async (s) => {
  const id = (await s.app(LEA, PC, 'POST', '/host/register', { name: 'PC', edition: 'pro', rdp: { available: true, enabled: true, port: 3389 }, shareMode: 'open' })).host.deviceId;
  await s.adminReq('PUT', 'rights/user/' + LEA.id, { rdp: true });
  const q = s.req(LEA, 'POST', `/devices/${id}/connect`, {});
  let n = null;
  for (let i = 0; i < 100 && !n; i++) { n = s.host.notifications.find((x) => x.data && x.data.type === 'remote.firewall.open'); await new Promise((r) => setTimeout(r, 10)); }
  await s.app(LEA, PC, 'POST', '/host/firewall', { sessionKey: n.data.sessionKey, state: 'open' });
  const ref = (await q).session.ref;
  const { sessionId } = await s.host.remoteOpen(ref);
  await s.host.remoteClose(sessionId, 'normal');
  assert.ok(s.host.notifications.some((x) => x.data && x.data.type === 'remote.firewall.close' && x.data.sessionKey === n.data.sessionKey));
});

run('the background run is the net; rows of tickets that are over go', async (s) => {
  const id = await s.ssh();
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
  const ref = await s.open(MARC, id);
  await s.host.gc.db.run('UPDATE rights SET ssh = 0', []); // behind the back of the plugin
  require('../server/rights').reset();
  await s.host.tick();
  s.gone(ref, 'access_revoked');
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
  const [old, running] = [await s.open(MARC, id), await s.open(MARC, id)];
  await s.host.remoteOpen(running);
  const recheck = require('../server/recheck');
  await recheck.sweep(s.host.gc, Date.now() + 9 * 3600000);
  assert.deepEqual((await store.all(s.host.gc, 'SELECT ref FROM tickets')).map((r) => r.ref), [running], 'what is open longer than 8 hours keeps its row');
  void old;
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: false });
  s.gone(running, 'access_revoked');
});

run('a change while the ticket is made: it does not come out', async (s) => {
  const id = await s.ssh();
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
  const recheck = require('../server/recheck');
  const add = recheck.add;
  recheck.add = async (gc, x) => { recheck.add = add; await gc.db.run('UPDATE rights SET ssh = 0', []); require('../server/rights').reset(); return add(gc, x); };
  try {
    assert.equal((await s.req(MARC, 'POST', `/devices/${id}/connect`, {})).code, 'no_right');
  } finally { recheck.add = add; }
  assert.equal(s.tickets().size, 0);
});

run('the old app API: the ticket GateControl makes is known from its start, also for a device shared with a token', async (s) => {
  const make = async (access) => (await s.adminReq('POST', 'devices', { ...rdpDevice(), access })).device.id;
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { rdp: true });
  const id = await make({ users: [MARC.id], groups: [] });
  const start = async (device) => {
    const r = await s.host.clientFacade('browserSession', { id: device, user: { id: MARC.id, tokenId: 77 } });
    assert.equal(r.body.ok, true, JSON.stringify(r));
    await s.host.remoteOpen(r.ticket);
    return { ref: r.ticket };
  };
  const t = await start(id);
  const row = (await store.all(s.host.gc, 'SELECT * FROM tickets')).find((x) => x.ref === t.ref);
  assert.deepEqual([row.basis, row.token_id, row.user_id], ['app', 77, MARC.id]);
  const shared = await make({ users: [], groups: [], tokens: [77] });
  const byToken = await start(shared);
  await s.host.tick();
  s.stays(t.ref);
  s.stays(byToken.ref);
  await s.adminReq('PUT', `devices/${shared}/access`, { users: [], groups: [], tokens: [78] });
  s.gone(byToken.ref, 'access_revoked');
  await s.adminReq('PUT', 'rights/user/' + MARC.id, { rdp: false });
  s.gone(t.ref, 'access_revoked');
});

run('K13: a device the KI-Assistent switched off counts as locked until somebody switches it on', async (s) => {
  const id = (await s.app(LEA, PI, 'POST', '/host/register', LINUX())).host.deviceId;
  await s.host.gc.db.run("UPDATE devices SET enabled = 0, config = json_set(config, '$.assistant_closed', 1) WHERE id = ?", [id]);
  const get = async () => (await s.adminReq('GET', 'devices/' + id)).device;
  assert.equal((await get()).config.assistant_closed, 1);
  await s.adminReq('POST', `devices/${id}/toggle`);
  await s.adminReq('POST', `devices/${id}/toggle`);
  assert.deepEqual([(await get()).enabled, (await get()).config.assistant_closed], [false, undefined], 'switched off by hand is "aus"');
  const t = require('../server/texts.json');
  assert.deepEqual([t.de['state.locked'], t.en['state.locked']], ['gesperrt', 'locked']);
  for (const l of ['de', 'en']) for (const k of ['access_revoked', 'device_blocked', 'signed_out']) assert.ok(t[l]['ses.reason.' + k], l + k);
});
