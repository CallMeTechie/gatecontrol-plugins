'use strict';

// 1.14 (gc.remote version 15): the files of an SSH device. Off after the update, for administrators too; the main switch, the
// right (off | view | control) and „Darf sudo in Dateien“ per person and group; what is taken away ends at once.

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, rdpDevice, ADMIN, MARC, SABINE, LEA, TIM, BUERO } = require('./helpers');

const PI = { id: '901', platform: 'linux', vpnIp: '10.8.0.71' };
const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };

const PC = { id: '950', platform: 'windows', vpnIp: '10.8.0.72' };

async function start({ remote = { v15: true }, on = true } = {}) {
  const s = await setup({ gatecontrol: '1.288.0', remote, host: { devices: [{ id: '901', userId: LEA.id, name: 'Lea Pi', platform: 'linux', vpnIp: '10.8.0.71' },
    { id: '950', userId: MARC.id, name: 'Marc PC', platform: 'windows', vpnIp: '10.8.0.72' }] } });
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
  const app = async (method, p, body, user = MARC, device = PC) => { const r = await s.host.request({ method, path: p, body: body || null, user: { ...user, app: true, portal: true, loggedIn: true, ...(device ? { device } : {}) }, lang: 'de' }); return { status: r.status || 200, ...r.json }; };
  if (on) assert.equal((await switchTo(true)).settings.files, true);
  return { ...s, calls, ssh, may, files, connect, ticket, has, switchTo, app };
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

run('only where there is something to open: not RDP, not Guacamole, not an app of an older GateControl; „Vor jeder Sitzung bestätigen“ asks', async (s) => {
  const rdp = (await s.adminReq('POST', 'devices', rdpDevice())).device.id;
  const guac = await s.ssh({ name: 'alt', config: { ssh_engine: 'guac' } });
  const ask = await s.ssh({ name: 'frag', config: { confirm_session: true } });
  for (const id of [rdp, guac]) assert.equal((await s.files(ADMIN, id)).code, 'no_right');
  const list = (await s.adminReq('GET', 'devices')).devices;
  assert.deepEqual([rdp, guac, ask].map((id) => list.find((d) => d.id === id).files), [false, false, true]);
  assert.equal((await s.files(ADMIN, ask)).code, 'confirm_required');
  assert.equal((await s.files(ADMIN, ask, { confirm: true })).ok, true);
  const app = await s.host.request({ method: 'POST', path: `/devices/${ask}/files`, body: { confirm: true }, user: { ...MARC, app: true, portal: true, loggedIn: true, device: { id: '1', platform: 'android' } }, lang: 'de' });
  assert.equal(app.json.ok, false);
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

run('two changes at the same time: neither brings back what the other took away', async (s) => {
  const id = await s.ssh();
  const [recheck, devices, store] = ['recheck', 'devices', 'store'].map((m) => require('../server/' + m));
  const gc = s.host.gc;
  const back = {};
  const lost = (what, yes) => { if (yes) back[what] = (back[what] || 0) + 1; };
  const device = async () => (await s.adminReq('GET', 'devices/' + id)).device;
  for (let i = 0; i < 10; i++) {
    const both = (a, b) => Promise.all(i % 2 ? [a(), b()] : [b(), a()]);
    await s.may(MARC, { ssh: true, files: 'control', filesSudo: true });
    await both(() => s.may(MARC, { ssh: false }), () => s.may(MARC, { files: 'view' }));
    const set = (await s.adminReq('GET', 'rights')).people.find((x) => x.id === MARC.id).set;
    lost('right', set.ssh !== false || set.files !== 'view' || set.filesSudo !== true);
    await s.switchTo(true);
    await both(() => s.switchTo(false), () => s.adminReq('PUT', 'settings', { checkMinutes: 5 + i }));
    const { settings } = await s.adminReq('GET', 'settings');
    lost('switch', settings.files || settings.checkMinutes !== 5 + i);
    // the device: off, and its name; a setting off, and another one
    await s.adminReq('PUT', 'devices/' + id, { enabled: true, name: 'alt', config: { browser_enabled: true, notes: null } });
    await both(() => s.adminReq('PUT', 'devices/' + id, { enabled: false, config: { browser_enabled: false } }), () => s.adminReq('PUT', 'devices/' + id, { name: 'neu', config: { notes: 'x' } }));
    const d = await device();
    lost('device', d.enabled || d.config.browser_enabled || d.name !== 'neu' || d.config.notes !== 'x');
    // an older state of the device that is stored later (a key set up, the terminal's first start)
    await s.adminReq('PUT', 'devices/' + id, { enabled: true });
    const old = await devices.need(gc, id);
    await s.adminReq('PUT', 'devices/' + id, { enabled: false, config: { recording: 'always' } });
    old.config.term_tested_at = 'x';
    await devices.write(gc, old);
    const e = await devices.need(gc, id);
    lost('older state', e.enabled || e.config.recording !== 'always' || e.config.term_tested_at !== 'x');
    await s.adminReq('PUT', 'devices/' + id, { config: { recording: 'off' } });
    // the lists are whole: one of them, never both together
    await both(() => s.adminReq('PUT', `devices/${id}/access`, { users: [MARC.id], groups: [] }), () => s.adminReq('PUT', `devices/${id}/access`, { users: [SABINE.id], groups: [] }));
    lost('access', (await store.all(gc, "SELECT * FROM device_access WHERE device_id = ? AND kind = 'user'", [id])).length !== 1);
  }
  await recheck.run(gc);
  assert.deepEqual(back, {});
});

run('settings that cannot be read are not replaced by the defaults', async (s) => {
  const config = require('../server/config');
  let stored = 0;
  const gc = Object.create(s.host.gc, { settings: { value: { get: async () => { throw new Error('later'); }, set: async () => { stored++; } } } });
  await assert.rejects(config.save(gc, { checkMinutes: 7 }));
  assert.equal(stored, 0);
  assert.equal((await config.save(s.host.gc, { checkMinutes: 7 })).files, true, 'the next change works');
});

run('the device changes: its files end when they could not be opened so any more, the terminal only without the browser', async (s) => {
  await s.may(MARC, { ssh: true, files: 'control' });
  const app = { ...MARC, app: true, portal: true, loggedIn: true, device: { id: '1', platform: 'android' } };
  for (const [name, patch, term, page] of [
    ['Guacamole', { config: { ssh_engine: 'guac' } }, true, false],
    ['not in the browser', { config: { browser_enabled: false } }, false, false],
    ['another address', { config: { host: '10.8.0.99' } }, true, false],
    ['another port', { config: { port: 2222 } }, true, false],
    ['another login', { credentials: { username: 'neu', password: 'y' } }, true, false],
    ['another password', { credentials: { password: 'z' } }, true, false],
    ['another name', { name: 'anders', config: { notes: 'x', host: '10.8.0.50' } }, true, true],
  ]) {
    const id = await s.ssh({ name: 'g-' + name });
    const refs = [(await s.connect(MARC, id)).session.ref, (await s.files(MARC, id)).session.ref, (await s.files(ADMIN, id)).session.ref];
    const own = (await s.host.request({ method: 'POST', path: `/devices/${id}/connect`, body: { via: 'app' }, user: app, lang: 'de' })).json.session.ref;
    const r = await s.adminReq('PUT', 'devices/' + id, patch);
    assert.equal(r.ok, true, name + JSON.stringify(r));
    assert.deepEqual(refs.map(s.has), [term, page, page], name);
    if (term) assert.equal(!!s.host.remote.tickets.get(refs[0]).files, page, name + ', beside the terminal');
    assert.equal(s.has(own), true, name + ', an app');
  }
});

run('a new address while the files open: they do not stay', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  const connect = require('../server/connect');
  const devices = require('../server/devices');
  const cfg = await require('../server/config').load(s.host.gc);
  let ref = null;
  let last = 90;
  const { gc } = s.host;
  const remote = Object.create(gc.remote, { session: { value: async (x) => { const t = await gc.remote.session(x); ref = t.ref; await devices.save(gc, id, { config: { host: '10.8.0.' + last++ } }); return t; } } });
  const between = Object.create(gc, { remote: { value: remote } });
  await assert.rejects(connect.open(between, MARC, id, cfg, { files: true }), (e) => e.code === 'no_right');
  assert.equal(s.has(ref), false);
  // beside a terminal: it opens, and the answer names no files that are gone already
  const r = await connect.open(between, MARC, id, cfg, {});
  assert.equal(s.has(r.ref), true);
  assert.equal(r.files, undefined);
  assert.equal(s.host.remote.tickets.get(r.ref).files, null);
});

run('an app is an app, whether it says so or not: no files beside its terminal', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  const user = { ...MARC, app: true, portal: true, loggedIn: true, device: { id: '1', platform: 'android' } };
  for (const body of [{}, { via: 'app' }, { via: 'browser' }]) {
    const r = (await s.host.request({ method: 'POST', path: `/devices/${id}/connect`, body, user, lang: 'de' })).json;
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual([r.session.files, s.host.remote.tickets.get(r.session.ref).files], [undefined, null], JSON.stringify(body));
  }
  assert.equal((await s.req(MARC, 'POST', `/devices/${id}/connect`, { via: 'app' })).code, 'invalid', 'a browser is none');
});

run('configChange: only what differs, whatever stands there meanwhile; many settings, values of every kind, one that goes', async (s) => {
  const id = await s.ssh();
  const devices = require('../server/devices');
  const store = require('../server/store');
  const { gc } = s.host;
  const before = (await devices.need(gc, id)).config;
  const many = Object.fromEntries(Array.from({ length: 45 }, (_, i) => ['k' + i, i]));
  const next = { ...before, ...many, host: 'x"\'y', tags: ['a', 'ü'], gw: { online: false }, notes: null };
  delete next.port;
  await store.run(gc, "UPDATE devices SET config = json_set(config, '$.browser_enabled', json('false')) WHERE id = ?", [id]);
  const c = devices.configChange(before, next);
  await store.run(gc, `UPDATE devices SET config = ${c.sql} WHERE id = ?`, [...c.params, id]);
  const stored = JSON.parse((await store.one(gc, 'SELECT config FROM devices WHERE id = ?', [id])).config);
  assert.deepEqual([stored.browser_enabled, stored.host, stored.tags, stored.gw, stored.k0, stored.k44, 'port' in stored], [false, 'x"\'y', ['a', 'ü'], { online: false }, 0, 44, false]);
  assert.equal(devices.configChange(before, { ...before }).keys.length, 0);
});

// ─── 1.16 (gc.remote version 16): in the apps ───
const V16 = { remote: { v16: true } };
const inApp = async (s) => (await s.app('GET', '/devices')).devices;

run('apps: the same switch and the same rights; the ticket is this app\'s alone', async (s) => {
  const id = await s.ssh({ config: { browser_enabled: false } }); // „Im Browser verbinden“ does not matter in an app
  assert.equal((await s.app('POST', `/devices/${id}/files`)).code, 'no_right');
  await s.may(MARC, { ssh: true });
  assert.equal((await inApp(s))[0].files, undefined);
  assert.equal((await s.app('POST', `/devices/${id}/files`)).code, 'no_right');
  await s.may(MARC, { files: 'view' });
  assert.deepEqual((await inApp(s))[0].files, { mode: 'view', sudo: false });
  const r = await s.app('POST', `/devices/${id}/files`);
  const t = s.ticket(r);
  assert.deepEqual([t.engine, t.files, t.device, r.session.engine, r.session.files], ['files', { mode: 'view', sudo: false }, PC.id, 'files', { mode: 'view', sudo: false }]);
  await s.may(MARC, { files: 'control', filesSudo: true });
  assert.deepEqual((await inApp(s))[0].files, { mode: 'control', sudo: true });
  await s.adminReq('PUT', `devices/${id}/access`, { users: [SABINE.id], groups: [] });
  assert.equal((await s.app('POST', `/devices/${id}/files`)).code, 'no_right');
  await s.adminReq('PUT', `devices/${id}/access`, { users: [MARC.id], groups: [] });
  await s.switchTo(false);
  assert.equal((await inApp(s))[0].files, undefined);
  assert.equal((await s.app('POST', `/devices/${id}/files`)).code, 'files_off');
  assert.equal((await s.req(MARC, 'POST', `/devices/${id}/files`)).code, 'no_browser', 'the browser still needs its switch');
}, V16);

run('apps: beside a terminal only when the app asks; an old app notices nothing', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  for (const body of [{}, { via: 'app' }, { via: 'app', files: false }, { via: 'app', files: 'yes' }]) {
    const r = await s.app('POST', `/devices/${id}/connect`, body);
    const t = s.ticket(r);
    assert.deepEqual([r.session.files, t.files, t.device], [undefined, null, null], JSON.stringify(body));
  }
  const r = await s.app('POST', `/devices/${id}/connect`, { via: 'app', files: true });
  const t = s.ticket(r);
  assert.deepEqual([r.session.engine, r.session.files, t.files, t.device], ['term', { mode: 'control', sudo: false }, { mode: 'control', sudo: false }, PC.id]);
  // no right: the terminal opens all the same
  await s.may(MARC, { files: 'off' });
  const none = await s.app('POST', `/devices/${id}/connect`, { via: 'app', files: true });
  assert.deepEqual([none.ok, none.session.files, s.ticket(none).files], [true, undefined, null]);
  // a browser is not told apart by what it says
  await s.may(MARC, { files: 'control' });
  assert.equal(s.ticket(await s.req(MARC, 'POST', `/devices/${id}/connect`, { files: true })).device, null);
}, V16);

run('apps: what is taken away ends at once; „Im Browser verbinden“ off ends only the browser', async (s) => {
  const id = await s.ssh();
  const open = async () => ({ page: (await s.app('POST', `/devices/${id}/files`)).session.ref, term: (await s.app('POST', `/devices/${id}/connect`, { files: true })).session.ref });
  const back = () => s.may(MARC, { ssh: true, files: 'control', filesSudo: true });
  await back();
  for (const [name, change] of [
    ['only to look', () => s.may(MARC, { files: 'view' })], ['sudo gone', () => s.may(MARC, { filesSudo: false })], ['off', () => s.may(MARC, { files: 'off' })],
    ['the switch', async () => { await s.switchTo(false); await s.switchTo(true); }],
    ['another address', () => s.adminReq('PUT', 'devices/' + id, { config: { host: '10.8.0.98' } })],
    ['Guacamole', async () => { await s.adminReq('PUT', 'devices/' + id, { config: { ssh_engine: 'guac' } }); await s.adminReq('PUT', 'devices/' + id, { config: { ssh_engine: 'term' } }); }],
  ]) {
    const a = await open();
    await change();
    assert.deepEqual([s.has(a.page), s.has(a.term), s.host.remote.tickets.get(a.term).files], [false, true, null], name);
    await back();
  }
  const a = await open();
  const web = (await s.files(MARC, id)).session.ref;
  await s.adminReq('PUT', 'devices/' + id, { config: { browser_enabled: false } });
  assert.deepEqual([s.has(web), s.has(a.page), s.has(a.term), !!s.host.remote.tickets.get(a.term).files], [false, true, true, true]);
  await s.adminReq('PUT', 'devices/' + id, { enabled: false });
  assert.deepEqual([s.has(a.page), s.has(a.term)], [false, false]);
}, V16);

run('apps: asked before each session, never a gateway, never without knowing the app', async (s) => {
  const ask = await s.ssh({ config: { confirm_session: true } });
  await s.may(MARC, { ssh: true, files: 'control' });
  assert.equal((await inApp(s)).find((d) => d.id === ask).confirmSession, true);
  assert.equal((await s.app('POST', `/devices/${ask}/files`)).code, 'confirm_required');
  assert.equal((await s.app('POST', `/devices/${ask}/files`, { confirm: 'yes' })).code, 'confirm_required');
  assert.equal((await s.app('POST', `/devices/${ask}/files`, { confirm: true })).ok, true);
  for (const [user, device] of [[MARC, null], [{ ...MARC, shared: true }, PC]]) {
    assert.equal((await s.app('GET', '/devices', null, user, device)).devices.find((d) => d.id === ask).files, undefined);
    assert.equal((await s.app('POST', `/devices/${ask}/files`, { confirm: true }, user, device)).code, 'no_right');
  }
  // an app of somebody else, named by nobody but GateControl: it refuses
  assert.equal((await s.app('POST', `/devices/${ask}/files`, { confirm: true }, MARC, PI)).code, 'not_allowed');
  await s.adminReq('POST', 'gateways/sync', {});
  const g = (await s.adminReq('GET', 'devices')).devices.find((d) => d.kind === 'gateway');
  await s.adminReq('PUT', `devices/${g.id}/access`, { users: [MARC.id], groups: [] });
  assert.ok(!(await inApp(s)).some((d) => d.id === g.id));
  assert.equal((await s.app('POST', `/devices/${g.id}/files`, { confirm: true })).ok, false);
  assert.equal((await s.app('POST', `/devices/${g.id}/connect`, { files: true })).ok, false);
}, { remote: { v16: true, coreKey: { share: true, files: true, gateways: [{ peerId: 7, name: 'Keller-Pi' }] } } });

run('apps with an older GateControl: no files are offered, a terminal opens as ever', async (s) => {
  const id = await s.ssh();
  await s.may(MARC, { ssh: true, files: 'control' });
  assert.equal((await inApp(s))[0].files, undefined);
  assert.equal((await s.app('POST', `/devices/${id}/files`)).code, 'files_off');
  const r = await s.app('POST', `/devices/${id}/connect`, { files: true });
  assert.deepEqual([r.ok, r.session.files, s.ticket(r).files], [true, undefined, null]);
});

run('apps: a Linux device of the agent „ohne Code“, alone and beside its terminal', async (s) => {
  const lea = (method, p, body) => s.app(method, p, body, LEA, PI);
  await lea('POST', '/host/register', { platform: 'linux', name: 'pi', appVersion: '1.2.0', shareMode: 'open', os: { id: 'debian' },
    ssh: { offered: true, user: 'kim', port: 22, tmux: { available: true, version: '3.5a' }, hostKey: KEY }, desktop: { offered: false } });
  const d = (await s.adminReq('GET', 'devices')).devices.find((x) => x.kind === 'host');
  await s.adminReq('POST', `devices/${d.id}/allow-open`, { allowOpen: true });
  await s.may(MARC, { ssh: true, files: 'view' });
  await s.adminReq('PUT', `devices/${d.id}/access`, { users: [MARC.id], groups: [] });
  const refs = [s.ticket(await s.app('POST', `/devices/${d.id}/files`)), s.ticket(await s.app('POST', `/devices/${d.id}/connect`, { kind: 'ssh', files: true }))];
  assert.deepEqual(refs.map((t) => [t.files, t.device]), [[{ mode: 'view', sudo: false }, PC.id], [{ mode: 'view', sudo: false }, PC.id]]);
  await s.adminReq('POST', `devices/${d.id}/allow-open`, { allowOpen: false });
  assert.deepEqual(refs.map((t) => s.has(t.ref)), [false, false]);
  assert.equal((await s.app('POST', `/devices/${d.id}/files`)).code, 'code_required');
}, V16);
