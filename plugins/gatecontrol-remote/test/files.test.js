'use strict';

// 1.14 (gc.remote version 15): the files of an SSH device. Off after the update, for administrators too; the main switch, the
// right (off | view | control) and „Darf sudo in Dateien“ per person and group; what is taken away ends at once.

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, rdpDevice, ADMIN, MARC, SABINE, LEA, TIM, BUERO } = require('./helpers');

const PI = { id: '901', platform: 'linux', vpnIp: '10.8.0.71' };
const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };

async function start({ remote = { v15: true }, on = true } = {}) {
  const s = await setup({ gatecontrol: '1.288.0', remote, host: { devices: [{ id: '901', userId: LEA.id, name: 'Lea Pi', platform: 'linux', vpnIp: '10.8.0.71' }] } });
  const calls = (op) => s.host.remote.calls.filter((c) => c.op === op);
  const ssh = async (x = {}) => {
    const r = await s.adminReq('POST', 'devices', { name: x.name || 'srv', protocol: 'ssh', config: { host: '10.8.0.50', port: 22, browser_enabled: true, ssh_engine: 'term', tmux_enabled: true, ...x.config }, credentials: { username: 'ops', password: 'x' } });
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.device.id;
  };
  const may = (user, b) => s.adminReq('PUT', 'rights/user/' + user.id, b);
  const files = (user, id, b = {}) => (user === ADMIN ? s.adminReq('POST', `devices/${id}/files`, b) : s.req(user, 'POST', `/devices/${id}/files`, b));
  const connect = (user, id) => (user === ADMIN ? s.adminReq('POST', `devices/${id}/connect`, {}) : s.req(user, 'POST', `/devices/${id}/connect`, {}));
  const ticket = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return s.host.remote.tickets.get(r.session.ref); };
  const has = (ref) => s.host.remote.tickets.has(ref);
  const switchTo = (v) => s.adminReq('PUT', 'settings', { files: v });
  if (on) assert.equal((await switchTo(true)).settings.files, true);
  return { ...s, calls, ssh, may, files, connect, ticket, has, switchTo };
}
const run = (name, fn, o) => test(name, async () => { const s = await start(o); try { await fn(s); } finally { await s.host.stop(); } });

run('after the update nobody has files — administrators neither', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control', filesSudo: true });
  for (const u of [ADMIN, MARC]) {
    const r = await s.files(u, id);
    assert.deepEqual([r.status, r.code], [409, 'files_off'], u.name);
    assert.equal(s.ticket(await s.connect(u, id)).files, null, 'a terminal has none beside it');
  }
  assert.equal((await s.adminReq('GET', 'devices')).devices[0].files, false);
  assert.equal((await s.req(MARC, 'GET', '/overview')).devices[0].files, undefined);
  assert.deepEqual((await s.adminReq('GET', 'rights')).files, { available: true, on: false });
}, { on: false });

run('switched on: administrators all, everybody else what they were given on top of „SSH nutzen“', async (s) => {
  const id = await s.ssh();
  assert.deepEqual(s.ticket(await s.files(ADMIN, id)).files, { mode: 'control', sudo: true });
  await s.may(MARC, { ssh: true });
  assert.equal((await s.files(MARC, id)).code, 'no_right');
  assert.equal(s.ticket(await s.connect(MARC, id)).files, null);
  await s.may(MARC, { files: 'view' });
  const t = s.ticket(await s.files(MARC, id));
  assert.deepEqual([t.engine, t.files, t.record, t.tmux], ['files', { mode: 'view', sudo: false }, false, { create: 'gc-srv' }]);
  const beside = s.ticket(await s.connect(MARC, id));
  assert.deepEqual([beside.engine, beside.mode, beside.files], ['term', 'control', { mode: 'view', sudo: false }]);
  assert.deepEqual((await s.req(MARC, 'GET', '/overview')).devices[0].files, { mode: 'view', sudo: false });
  await s.may(MARC, { files: 'control', filesSudo: true });
  assert.deepEqual(s.ticket(await s.files(MARC, id)).files, { mode: 'control', sudo: true });
  // no SSH, no files; no access to the device, no files
  await s.may(MARC, { ssh: false });
  assert.equal((await s.files(MARC, id)).code, 'no_right');
  await s.may(MARC, { ssh: true });
  await s.adminReq('PUT', `devices/${id}/access`, { users: [SABINE.id], groups: [] });
  assert.equal((await s.files(MARC, id)).code, 'no_right');
});

run('groups: the most of them, the own entry before', async (s) => {
  const id = await s.ssh();
  await s.adminReq('PUT', 'rights/group/' + BUERO, { ssh: true, files: 'view', filesSudo: true });
  assert.deepEqual(s.ticket(await s.files(MARC, id)).files, { mode: 'view', sudo: true });
  await s.may(MARC, { files: 'control', filesSudo: false });
  assert.deepEqual(s.ticket(await s.files(MARC, id)).files, { mode: 'control', sudo: false });
  await s.may(SABINE, { files: 'off' });
  assert.equal((await s.files(SABINE, id)).code, 'no_right');
  const m = await s.adminReq('GET', 'rights');
  const p = (u) => m.people.find((x) => x.id === u.id);
  assert.deepEqual([p(MARC).set.files, p(MARC).effective.files, p(MARC).effective.filesSudo, p(MARC).source.files], ['control', 'control', false, 'person']);
  assert.deepEqual([p(TIM).effective.files, p(TIM).source.files], ['off', 'default']);
  await s.may(MARC, { files: null, filesSudo: null });
  assert.equal(s.ticket(await s.files(MARC, id)).files.mode, 'view');
  for (const bad of [{ files: 'all' }, { files: true }, { filesSudo: 'yes' }]) assert.equal((await s.may(MARC, bad)).code, 'invalid', JSON.stringify(bad));
  assert.equal((await s.switchTo('yes')).code, 'invalid');
});

run('taken away: the files end at once, a terminal beside them stays; more than before ends nothing', async (s) => {
  const id = await s.ssh();
  for (const u of [MARC, SABINE]) await s.may(u, { ssh: true, files: 'control', filesSudo: true });
  const open = async (u) => ({ term: (await s.connect(u, id)).session.ref, page: (await s.files(u, id)).session.ref });
  const other = await open(SABINE);
  // what changes → must the files of Marc end?
  for (const [name, change, back] of [
    ['„Lesen und ändern“ → „Nur lesen“', { files: 'view' }, { files: 'control' }],
    ['sudo gone', { filesSudo: false }, { filesSudo: true }],
    ['off', { files: 'off' }, { files: 'control' }],
  ]) {
    const a = await open(MARC);
    const { sessionId } = await s.host.remoteOpen(a.term, { files: true });
    await s.may(MARC, change);
    assert.equal(s.has(a.page), false, name);
    assert.equal(s.has(a.term), true, name);
    assert.equal(s.host.remote.tickets.get(a.term).files, null, name);
    const h = (await s.adminReq('GET', 'sessions')).sessions.find((x) => x.hostSessionId === sessionId);
    assert.deepEqual([h.engine, h.status, h.endReason], ['files', 'ended', 'access_revoked'], name);
    await s.may(MARC, back);
  }
  await s.may(MARC, { files: 'view', filesSudo: false });
  const b = await open(MARC);
  await s.may(MARC, { files: 'control', filesSudo: true });
  assert.ok(s.has(b.page) && s.host.remote.tickets.get(b.term).files, 'more: nothing ends');
  assert.ok(s.has(other.page) && s.host.remote.tickets.get(other.term).files, 'somebody else\'s stay');
  await s.may(MARC, { ssh: false });
  assert.ok(!s.has(b.page) && !s.has(b.term), 'without „SSH nutzen“ everything');
});

run('the main switch off: every file area, administrators\' too; terminals stay', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  const refs = [(await s.files(MARC, id)).session.ref, (await s.files(ADMIN, id)).session.ref];
  const term = (await s.connect(MARC, id)).session.ref;
  await s.switchTo(false);
  assert.deepEqual(refs.map(s.has), [false, false]);
  assert.equal(s.has(term), true);
  assert.equal(s.host.remote.tickets.get(term).files, null);
  assert.equal((await s.files(ADMIN, id)).code, 'files_off');
  // other settings do not touch it
  await s.switchTo(true);
  const again = (await s.files(MARC, id)).session.ref;
  await s.adminReq('PUT', 'settings', { checkMinutes: 6 });
  assert.equal(s.has(again), true);
});

run('settings that cannot be read end nothing', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  const ref = (await s.files(MARC, id)).session.ref;
  const recheck = require('../server/recheck');
  const gc = s.host.gc;
  const broken = Object.create(gc, { settings: { value: { get: async () => { throw new Error('later'); } } } });
  await recheck.run(broken);
  assert.equal(s.has(ref), true);
});

run('only where there is something to open: not RDP, not Guacamole, not an app; „Vor jeder Sitzung bestätigen“ asks', async (s) => {
  const rdp = (await s.adminReq('POST', 'devices', rdpDevice())).device.id;
  const guac = await s.ssh({ name: 'alt', config: { ssh_engine: 'guac' } });
  const ask = await s.ssh({ name: 'frag', config: { confirm_session: true } });
  for (const id of [rdp, guac]) assert.equal((await s.files(ADMIN, id)).code, 'no_right');
  const list = (await s.adminReq('GET', 'devices')).devices;
  assert.deepEqual([rdp, guac, ask].map((id) => list.find((d) => d.id === id).files), [false, false, true]);
  assert.equal((await s.files(ADMIN, ask)).code, 'confirm_required');
  assert.equal((await s.files(ADMIN, ask, { confirm: true })).ok, true);
  const app = await s.host.request({ method: 'POST', path: `/devices/${ask}/files`, body: { confirm: true }, user: { ...MARC, app: true, portal: true, loggedIn: true, device: { id: '1', platform: 'android' } }, lang: 'de' });
  assert.equal(app.json.code, 'invalid');
});

run('file areas take no place of the limits for terminals', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  await s.adminReq('PUT', 'settings', { maxPerUser: 1 });
  const a = (await s.files(MARC, id)).session.ref;
  await s.host.remoteOpen(a, { files: true });
  const t = await s.connect(MARC, id);
  assert.equal(t.ok, true);
  await s.host.remoteOpen(t.session.ref);
  assert.equal((await s.files(MARC, id)).ok, true);
  assert.equal((await s.connect(MARC, id)).code, 'limit');
});

run('a Linux device of the agent: „ohne Code“ only', async (s) => {
  const app = async (method, path, body) => { const r = await s.host.request({ method, path, body: body || null, user: { ...LEA, app: true, portal: true, loggedIn: true, device: PI }, lang: 'de' }); return { status: r.status || 200, ...r.json }; };
  const reg = (shareMode) => app('POST', '/host/register', { platform: 'linux', name: 'pi', appVersion: '1.2.0', shareMode, os: { id: 'debian' },
    ssh: { offered: true, user: 'kim', port: 22, tmux: { available: true, version: '3.5a' }, hostKey: KEY }, desktop: { offered: false } });
  assert.equal((await reg('open')).ok, true);
  const d = (await s.adminReq('GET', 'devices')).devices.find((x) => x.kind === 'host');
  await s.adminReq('POST', `devices/${d.id}/allow-open`, { allowOpen: true });
  await s.may(MARC, { ssh: true, files: 'view' });
  await s.adminReq('PUT', `devices/${d.id}/access`, { users: [MARC.id], groups: [] });
  const ok = await s.files(MARC, d.id);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  await s.adminReq('POST', `devices/${d.id}/allow-open`, { allowOpen: false });
  assert.equal(s.has(ok.session.ref), false, 'locked: gone');
  assert.equal((await s.files(MARC, d.id)).code, 'code_required');
});

run('an older GateControl: nothing of it is offered', async (s) => {
  const id = await s.ssh();
  assert.deepEqual((await s.adminReq('GET', 'rights')).files, { available: false, on: false });
  assert.equal((await s.adminReq('GET', 'devices')).devices[0].files, false);
  assert.equal((await s.files(ADMIN, id)).code, 'files_off');
  assert.equal((await s.connect(ADMIN, id)).ok, true);
}, { remote: { v13: true }, on: false });

run('gateways: beside the terminal, with the same rights, and only while GateControl allows it; only the files are taken away', async (s) => {
  await s.adminReq('POST', 'gateways/sync', {});
  const g = (await s.adminReq('GET', 'devices')).devices.find((d) => d.kind === 'gateway');
  assert.ok(g);
  assert.equal(g.files, false, 'no button of its own');
  const open = async (user) => s.ticket(await s.connect(user, g.id));
  assert.equal((await open(ADMIN)).files, null, 'GateControl does not allow it');
  s.host.remote.core.files = true;
  assert.deepEqual((await open(ADMIN)).files, { mode: 'control', sudo: true });
  // somebody the gateway is shared with: what they may
  await s.adminReq('PUT', `devices/${g.id}/access`, { users: [MARC.id], groups: [] });
  await s.may(MARC, { ssh: true });
  assert.equal((await open(MARC)).files, null);
  await s.may(MARC, { files: 'view' });
  const t = await open(MARC);
  assert.deepEqual(t.files, { mode: 'view', sudo: false });
  await s.may(MARC, { files: 'off' });
  assert.equal(t.files, null);
  assert.ok(s.has(t.ref), 'the terminal stays');
  // the main switch
  const a = await open(ADMIN);
  assert.ok(a.files);
  await s.switchTo(false);
  assert.equal(a.files, null);
  assert.ok(s.has(a.ref));
}, { remote: { v15: true, coreKey: { share: true, gateways: [{ peerId: 7, name: 'Keller-Pi' }] } } });
