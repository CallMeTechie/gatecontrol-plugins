'use strict';

// 1.12: the step of the KI-Assistent (server/assistant.js, plugin.json assistantActions).

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, ADMIN } = require('./helpers');
const store = require('../server/store');
const manifest = require('../plugin.json');

const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };
const AGENT = { id: '901', platform: 'linux', vpnIp: '10.8.0.53' };
const params = { name: 'webserver', account: 'gcwartung', open: false };

async function start(remote = {}) {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v12: true, ...remote }, host: { devices: [{ id: '901', userId: ADMIN.id, name: 'webserver', platform: 'linux', vpnIp: '10.8.0.53' }] } });
  const act = (call, x = {}) => s.host.assistantAction({ action: 'linux_device', call, params, user: call === 'begin' ? { id: ADMIN.id, ownerId: ADMIN.id, name: ADMIN.name, role: 'admin' } : null, lang: 'de', ...x });
  const register = (ssh) => s.host.request({ method: 'POST', path: 'host/register', user: { ...ADMIN, app: true, portal: true, loggedIn: true, device: AGENT }, lang: 'de',
    body: { platform: 'linux', name: 'webserver', appVersion: '1.1.1', os: { id: 'debian' }, ssh: { offered: true, user: 'gcwartung', port: 22, hostKey: KEY, helper: true, applied: [], accounts: ['gcwartung'], ...ssh } } });
  return { ...s, act, register };
}

test('from the code to the device: only with its account it counts as signed in', async () => {
  const { host, act, register, adminReq } = await start();
  try {
    assert.deepEqual(await act('prepare'), { ok: true });
    const c = await act('begin');
    assert.deepEqual(Object.keys(c).sort(), ['code', 'ticket']);
    assert.match(c.code, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'waiting' });
    host.remoteEnrollRedeem(c.ticket, { tokenDeviceId: '901', vpnIp: '10.8.0.53' });
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'waiting' });
    // the agent signs in once before it shares
    assert.equal(((await register({ offered: false, user: undefined, accounts: [] })).status || 200), 200);
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'waiting' });
    await register({});
    assert.deepEqual(await act('state', { ticket: c.ticket }), { state: 'registered', device: { name: 'webserver', account: 'gcwartung', os: 'debian', tokenDeviceId: '901' } });
    assert.deepEqual(await act('prepare', { params: { ...params, name: 'WebServer' } }), { ok: false, code: 'name_taken' });
    await act('end', { ticket: c.ticket, reason: 'undone' });
    const d = (await adminReq('GET', 'devices')).devices.find((x) => x.name === 'webserver');
    assert.ok(d, 'kept');
    assert.equal((await store.one(host.gc, 'SELECT enabled FROM devices WHERE id = ?', [d.id])).enabled, 0);
    assert.deepEqual(await act('end', { ticket: c.ticket, reason: 'undone' }), {}, 'twice is no error');
  } finally { await host.close(); }
});

test('without a code only as the choice of the owner themselves; an existing account as named', async () => {
  const { host, act } = await start();
  try {
    const options = async (x) => { const c = await act('begin', x); return JSON.parse((await store.one(host.gc, 'SELECT options FROM enrollments WHERE ticket = ?', [c.ticket])).options); };
    assert.equal((await options({})).open, false);
    assert.equal((await options({ params: { ...params, open: true } })).open, true);
    assert.equal((await options({ params: { ...params, open: true }, user: { id: ADMIN.id, ownerId: 2, name: 'x', role: 'admin' } })).open, false, 'another administrator fetched the command');
    assert.deepEqual((await options({ params: { ...params, account: 'alex' } })).ssh, { user: 'alex', tmux: true, install: true });
    await assert.rejects(act('begin', { params: { ...params, account: 'root' } }));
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
