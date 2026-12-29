'use strict';

// 1.12: the step of the KI-Assistent (server/assistant.js, plugin.json assistantActions).

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, ADMIN } = require('./helpers');
const store = require('../server/store');
const enroll = require('../server/enroll');
const manifest = require('../plugin.json');

const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };
const params = { name: 'webserver', account: 'gcwartung', open: false };

async function start(remote = {}) {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v12: true, ...remote }, host: { devices: ['901', '902'].map((id, i) => ({ id, userId: ADMIN.id, name: 'webserver', platform: 'linux', vpnIp: '10.8.0.5' + (3 + i) })) } });
  const act = (call, x = {}) => s.host.assistantAction({ action: 'linux_device', call, params, user: call === 'begin' ? { id: ADMIN.id, ownerId: ADMIN.id, name: ADMIN.name, role: 'admin' } : null, lang: 'de', ...x });
  /** GateControl makes the code, the plugin gets the ticket. */
  const begin = async (x = {}) => { const c = s.host.remoteEnrollIssue(ADMIN.id, (x.params || params).name); assert.deepEqual(await act('begin', { ticket: c.ticket, ...x }), { ok: true }); return c; };
  const register = async (ssh, x = {}, id = '901') => { const r = await s.host.request({ method: 'POST', path: 'host/register', user: { ...ADMIN, app: true, portal: true, loggedIn: true, device: { id, platform: 'linux', vpnIp: id === '901' ? '10.8.0.53' : '10.8.0.54' } }, lang: 'de',
    body: { platform: 'linux', name: 'webserver', appVersion: '1.1.1', os: { id: 'debian' }, ssh: { offered: true, user: 'gcwartung', port: 22, hostKey: KEY, helper: true, applied: [], accounts: ['gcwartung'], ...ssh }, ...x } }); assert.equal(r.status || 200, 200); };
  return { ...s, act, begin, register };
}

test('from the code to the device: only with its account it counts as signed in, and the mode is said', async () => {
  const { host, act, begin, register, adminReq } = await start();
  try {
    assert.deepEqual(await act('prepare'), { ok: true });
    const c = await begin();
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'waiting' });
    host.remoteEnrollRedeem(c.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'waiting' });
    // the agent signs in once before it shares
    await register({ offered: false, user: undefined, accounts: [] });
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'waiting' });
    await register({});
    const device = { name: 'webserver', account: 'gcwartung', os: 'debian', tokenDeviceId: '901', open: false };
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'registered', device });
    // P7: an old „ohne Code“ of the computer is said, not hidden
    await register({}, { shareMode: 'open' });
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'registered', device: { ...device, open: true } });
    assert.deepEqual(await act('prepare', { params: { ...params, name: 'WebServer' } }), { ok: false, code: 'name_taken' });
    await act('end', { ticket: c.ticket, reason: 'undone', device: { tokenDeviceId: '901' } });
    const d = (await adminReq('GET', 'devices')).devices.find((x) => x.name === 'webserver');
    assert.ok(d, 'kept');
    assert.equal((await store.one(host.gc, 'SELECT enabled FROM devices WHERE id = ?', [d.id])).enabled, 0);
    assert.deepEqual(await act('end', { ticket: c.ticket, reason: 'undone' }), {}, 'twice is no error');
  } finally { await host.close(); }
});

test('P3: neither the database nor the page has the code or the command; the page cannot change it', async () => {
  const { host, begin, adminReq } = await start();
  try {
    const c = await begin();
    const row = await store.one(host.gc, 'SELECT * FROM enrollments WHERE ticket = ?', [c.ticket]);
    assert.ok(row && row.code === null && !JSON.stringify(row).includes(c.code));
    const e = (await adminReq('GET', 'enroll')).enrollments.find((x) => x.ticket === c.ticket);
    assert.deepEqual([e.plan, e.state, e.code, e.command, e.oneLine], [true, 'waiting', null, null, null]);
    assert.ok(!JSON.stringify(await adminReq('GET', 'enroll/' + c.ticket)).includes(c.code));
    const say = async (method, body, path = 'enroll/' + c.ticket) => { const r = await host.request({ method, path: 'admin/' + path, body: body || null, user: ADMIN, lang: 'de' }); return [r.status, r.json && r.json.code]; };
    for (const x of [['PUT', { open: true }], ['PUT', { ssh: { user: 'alex' } }], ['DELETE'], ['POST', { name: 'x', ssh: { own: true }, replaces: c.ticket }, 'enroll']]) assert.deepEqual(await say(...x), [409, 'plan_managed'], JSON.stringify(x));
    assert.equal(JSON.parse((await store.one(host.gc, 'SELECT options FROM enrollments WHERE ticket = ?', [c.ticket])).options).open, false);
    assert.equal((await host.gc.remote.enrollment.status(c.ticket)).state, 'waiting', 'still the one of the plan');
  } finally { await host.close(); }
});

test('P6: after it was locked the same name is free for a new plan; switched on again it is taken', async () => {
  const { host, act, begin, register } = await start();
  try {
    const c = await begin();
    host.remoteEnrollRedeem(c.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
    await register({});
    await act('state', { ticket: c.ticket });
    await act('end', { ticket: c.ticket, reason: 'canceled' });
    assert.deepEqual(await act('prepare'), { ok: true });
    await store.run(host.gc, 'UPDATE devices SET enabled = 1');
    assert.deepEqual(await act('prepare'), { ok: false, code: 'name_taken' });
    // one an administrator switched off themselves keeps its name
    await store.run(host.gc, "UPDATE devices SET enabled = 0, config = json_remove(config, '$.assistant_closed')");
    assert.deepEqual(await act('prepare'), { ok: false, code: 'name_taken' });
  } finally { await host.close(); }
});

test('P1: taken back a day later, the row of the code is gone here as well: the device is switched off', async () => {
  const { host, act, begin, register } = await start();
  try {
    const c = await begin();
    host.remoteEnrollRedeem(c.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
    await register({});
    await register({}, { name: 'anderer' }, '902');
    await store.run(host.gc, 'DELETE FROM enrollments');
    await act('end', { ticket: c.ticket, reason: 'undone', device: { tokenDeviceId: '901' } });
    assert.deepEqual((await store.all(host.gc, 'SELECT token_device_id AS t, enabled FROM devices ORDER BY t')).map((x) => [x.t, x.enabled]), [['901', 0], ['902', 1]]);
  } finally { await host.close(); }
});

test('Q2: used in the last seconds, swept before the agent reported: still followed, by hand as well', async () => {
  for (const byHand of [false, true]) {
    const { host, act, begin, register, adminReq } = await start();
    try {
      const ticket = byHand ? (await adminReq('POST', 'enroll', { name: 'webserver', ssh: { own: true } })).enrollment.ticket : (await begin()).ticket;
      host.remoteEnrollRedeem(ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
      await store.run(host.gc, 'UPDATE enrollments SET expires_at = ?', [Date.now() - 1000]);
      await enroll.sweep(host.gc);
      const row = await store.one(host.gc, 'SELECT state, code FROM enrollments');
      assert.deepEqual([row.state, row.code], ['redeemed', null], String(byHand));
      await register({});
      if (byHand) assert.equal((await adminReq('GET', 'enroll/' + ticket)).enrollment.state, 'registered');
      else assert.equal((await act('state', { ticket })).state, 'registered');
    } finally { await host.close(); }
  }
});

test('Q2: being used while it runs out: GateControl says it still waits, so it does; unused it expires', async () => {
  const { host, begin } = await start();
  try {
    const c = await begin();
    await store.run(host.gc, 'UPDATE enrollments SET expires_at = ?', [Date.now() - 1000]);
    const state = async () => { await enroll.sweep(host.gc); return (await store.one(host.gc, 'SELECT state FROM enrollments')).state; };
    assert.equal(await state(), 'waiting');
    await host.gc.remote.enrollment.revoke(c.ticket);
    const d = await begin({ params: { ...params, name: 'zwei' } });
    host.remoteEnrollExpire(d.ticket);
    await store.run(host.gc, 'UPDATE enrollments SET expires_at = ?', [Date.now() - 1000]);
    await enroll.sweep(host.gc);
    assert.deepEqual((await store.all(host.gc, 'SELECT ticket, state FROM enrollments')).map((x) => [x.ticket === d.ticket, x.state]).filter((x) => x[1] !== 'revoked'), [[true, 'expired']]);
  } finally { await host.close(); }
});

test('without a code only as the choice of the owner; an existing account as named; no ticket, no step', async () => {
  const { host, act, begin } = await start();
  try {
    const options = async (x) => { const c = await begin(x); return JSON.parse((await store.one(host.gc, 'SELECT options FROM enrollments WHERE ticket = ?', [c.ticket])).options); };
    assert.equal((await options({})).open, false);
    assert.deepEqual([(await options({ params: { ...params, open: true } })).open, (await options({ params: { ...params, open: true } })).openBy], [true, ADMIN.id]);
    assert.equal((await options({ params: { ...params, open: true }, user: { id: ADMIN.id, ownerId: 2, name: 'x', role: 'admin' } })).open, false);
    assert.deepEqual((await options({ params: { ...params, account: 'alex' } })).ssh, { user: 'alex', tmux: true, install: true });
    const c = host.remoteEnrollIssue(ADMIN.id, 'x');
    await assert.rejects(act('begin', { ticket: c.ticket, params: { ...params, account: 'root' } }));
    await assert.rejects(act('begin'));
    await assert.rejects(act('begin', { ticket: 'ce_' + '0'.repeat(32) }), 'one GateControl does not know');
  } finally { await host.close(); }
});

test('an older GateControl, an unknown call or action', async () => {
  const { host, act } = await start({ v12: false, v9: true });
  try {
    assert.deepEqual(await act('prepare'), { ok: false, code: 'too_old' });
    await assert.rejects(act('run'));
    await assert.rejects(act('prepare', { action: 'other' }));
  } finally { await host.close(); }
});

test('every code it answers with has a sentence in the package', () => {
  const a = manifest.assistantActions[0];
  for (const k of ['name_taken', 'too_old']) assert.ok(a.errors[k].de && a.errors[k].en);
});
