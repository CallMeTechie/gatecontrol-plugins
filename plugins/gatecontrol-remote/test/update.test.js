'use strict';

// 1.17: updates of the Linux agent — what it reports, the button (an order is only „look now“), „Automatisch aktualisieren“, the one
// line for agents that are too old, who may press it, and that an order is carried out once and not days later.

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, ADMIN, MARC } = require('./helpers');
const updates = require('../server/update');
const store = require('../server/store');
const texts = require('../server/texts.json');

const AGENT = { id: '901', platform: 'linux', vpnIp: '10.8.0.53' };
const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };
const ssh = { offered: true, user: 'gcwartung', port: 22, tmux: { available: true, version: '3.5a' }, hostKey: KEY, helper: true, applied: [], accounts: ['gcwartung'] };
const body = (v, update) => ({ platform: 'linux', name: 'werkstatt', appVersion: v, os: { id: 'debian' }, ssh, ...(update ? { update } : {}) });
const can = (x = {}) => ({ can: true, latest: '1.8.0', looked: '2027-01-02T03:04:05Z', ...x });
const run = (x = {}) => ({ run: 'r1', at: new Date().toISOString(), state: 'run', step: 'load', from: '1.7.0', to: '1.8.0', ...x });

async function start(remote = { v17: true }) {
  const s = await setup({ gatecontrol: '1.288.0', remote: { candidates: { vpn: { subnet: '10.8.0.0/24' }, peers: [] }, ...remote },
    host: { devices: [{ id: '901', userId: MARC.id, name: 'werkstatt', platform: 'linux', vpnIp: '10.8.0.53' }] } });
  const app = async (method, path, b) => {
    const r = await s.host.request({ method, path, body: b || null, user: { ...MARC, app: true, portal: true, loggedIn: true, device: AGENT }, lang: 'de' });
    return { status: r.status || 200, ...r.json };
  };
  const reg = (v, u) => app('POST', '/host/register', body(v, u));
  const beat = (v, u) => app('POST', '/host/state', { ...body(v, u), online: true });
  const view = async (id) => (await s.adminReq('GET', 'devices/' + id)).device.agentUpdate;
  const post = (id, what) => s.adminReq('POST', 'devices/' + id + '/agent-update', { what });
  const logs = async () => (await store.all(s.host.gc, "SELECT type, user_id, details FROM share_log WHERE type LIKE 'remote_agent_upd%' ORDER BY id")).map((r) => [r.type, r.user_id, JSON.parse(r.details)]);
  return { ...s, app, reg, beat, view, post, logs };
}

test('versions', () => {
  for (const [a, b, want] of [['1.8.0', '1.7.9', true], ['1.10.0', '1.9.0', true], ['1.8.0', '1.8.0', false], ['1.7.0', '1.8.0', false], ['1.8', '1.7.0', false], ['2.0.0', null, false], ['2.0.0', '1.0.0-dev', false]]) assert.equal(updates.newer(a, b), want, `${a} ${b}`);
});

test('the button: an order with no content, carried out once, the steps, the end, and who did it', async () => {
  const t = await start();
  try {
    const r = await t.reg('1.7.0', can());
    assert.deepEqual(r.host.update, { auto: false, busy: false });
    const id = r.host.deviceId;
    let v = await t.view(id);
    assert.deepEqual([v.version, v.latest, v.available, v.can, v.auto, v.state, v.line], ['1.7.0', '1.8.0', true, true, false, null, null]);

    v = (await t.post(id, 'install')).device.agentUpdate;
    assert.equal(v.state, 'asked');
    await t.post(id, 'install'); // pressed twice
    const a = (await t.beat('1.7.0', can())).update;
    assert.match(a.ask, /^[A-Za-z0-9_-]{16}$/);
    assert.deepEqual(Object.keys(a).sort(), ['ask', 'auto', 'busy'], 'nothing that says what to install');
    // it arrived: not once more
    assert.equal((await t.beat('1.7.0', can({ ask: a.ask, run: run() }))).update.ask, undefined);
    v = await t.view(id);
    assert.deepEqual([v.state, v.run.step, v.run.to], ['run', 'load', '1.8.0']);
    await t.post(id, 'install'); // while it runs: nothing
    assert.equal((await t.beat('1.7.0', can({ ask: a.ask, run: run({ step: 'install' }) }))).update.ask, undefined);
    // the new version registers: at once the page knows it
    await t.reg('1.8.0', can({ ask: a.ask, run: run({ step: 'start' }) }));
    assert.equal((await t.view(id)).version, '1.8.0');
    await t.beat('1.8.0', can({ ask: a.ask, run: run({ step: 'start', state: 'done' }) }));
    await t.beat('1.8.0', can({ ask: a.ask, run: run({ step: 'start', state: 'done' }) }));
    v = await t.view(id);
    assert.deepEqual([v.state, v.available], ['done', false]);
    assert.deepEqual(await t.logs(), [['remote_agent_update_asked', ADMIN.id, { from: '1.7.0' }], ['remote_agent_updated', ADMIN.id, { from: '1.7.0', to: '1.8.0' }]]);
  } finally { await t.host.close(); }
});

test('a failure: the reason, where the computer stands, and the log', async () => {
  const t = await start();
  try {
    const id = (await t.reg('1.7.0', can())).host.deviceId;
    await t.beat('1.7.0', can({ run: run({ state: 'fail', step: 'look', code: 'space', path: '/var/lib/x', freeMb: 12, needMb: 100 }) }));
    let v = await t.view(id);
    assert.deepEqual([v.state, v.run.code, v.run.path, v.run.freeMb, v.run.needMb, v.available], ['fail', 'space', '/var/lib/x', 12, 100, true]);
    await t.beat('1.7.0', can({ run: run({ run: 'r2', state: 'fail', step: 'back', code: 'start', back: true }) }));
    v = await t.view(id);
    assert.deepEqual([v.run.code, v.run.back], ['start', true]);
    // (not asked for here: nobody is named)
    assert.deepEqual((await t.logs()).map((l) => [l[0], l[1], l[2].code]), [['remote_agent_update_failed', null, 'space'], ['remote_agent_update_failed', null, 'start']]);
    // what the computer says is text, not trusted
    await t.beat('1.7.0', { can: 'yes', latest: '<b>9</b>', ask: '../x', run: { state: 'fail', code: '<script>', path: '/x<y', from: 'a', step: 'evil', freeMb: 'many' } });
    v = await t.view(id);
    assert.deepEqual([v.can, v.run.code, v.run.path, v.run.from, v.run.step, v.run.freeMb], [false, 'internal', null, null, 'look', null]);
    // every reason has words
    for (const c of ['offline', 'release', 'signature', 'no_way_back', 'space', 'read_only', 'not_packaged', 'not_release', 'busy', 'interrupted', 'install', 'start', 'link', 'back', 'off', 'too_often', 'stopped', 'internal']) assert.ok(texts.de['up.e.' + c] && texts.en['up.e.' + c], c);
  } finally { await t.host.close(); }
});

test('an order nobody fetched expires', async () => {
  const t = await start();
  try {
    const id = (await t.reg('1.7.0', can())).host.deviceId;
    await t.post(id, 'install');
    const row = await store.one(t.host.gc, 'SELECT config FROM devices WHERE id = ?', [id]);
    const c = JSON.parse(row.config);
    c.agent_update_want.ask.at -= updates.ORDER_MS + 1000;
    await store.run(t.host.gc, 'UPDATE devices SET config = ? WHERE id = ?', [JSON.stringify(c), id]);
    assert.equal((await t.beat('1.7.0', can())).update.ask, undefined);
    const v = await t.view(id);
    assert.deepEqual([v.state, v.missed], [null, true]);
    await store.run(t.host.gc, 'UPDATE devices SET last_seen = 1 WHERE id = ?', [id]);
    assert.equal((await t.post(id, 'install')).code, 'agent_offline');
  } finally { await t.host.close(); }
});

test('„Nach Update sehen“ installs nothing; automatic updates are off until somebody switches them on', async () => {
  const t = await start();
  try {
    const id = (await t.reg('1.8.0', can())).host.deviceId;
    await t.post(id, 'look');
    const a = (await t.beat('1.8.0', can())).update;
    assert.ok(a.look && !a.ask);
    assert.equal((await t.view(id)).looking, true);
    await t.beat('1.8.0', can({ look: a.look, latest: '1.8.1' }));
    const v = await t.view(id);
    assert.deepEqual([v.looking, v.latest, v.available, v.auto], [false, '1.8.1', true, false]);
    assert.equal((await t.adminReq('PUT', 'devices/' + id + '/agent-update', { auto: 'yes' })).code, 'invalid');
    await t.adminReq('PUT', 'devices/' + id + '/agent-update', { auto: true });
    assert.equal((await t.beat('1.8.0', can({ look: a.look }))).update.auto, true);
    // somebody is connected: the agent hears of it
    await store.run(t.host.gc, "INSERT INTO sessions (id, device_id, device_name, started_at, status) VALUES (1000000001, ?, 'x', 1, 'active')", [id]);
    assert.equal((await t.beat('1.8.0', can({ look: a.look }))).update.busy, true);
  } finally { await t.host.close(); }
});

test('an agent that is too old: the one line of GateControl instead of the button', async () => {
  const t = await start({ v17: true, agentVersion: '1.7.0' });
  try {
    const r = await t.reg('1.5.0');
    assert.equal(r.host.update, undefined, 'an older agent hears nothing of it');
    const v = await t.view(r.host.deviceId);
    assert.deepEqual([v.version, v.latest, v.available, v.can, v.line.wget], ['1.5.0', '1.7.0', true, false, 'wget -qO- https://gate.example.test/agent.sh | sh']);
    assert.equal((await t.post(r.host.deviceId, 'install')).code, 'agent_update');
    assert.equal((await t.adminReq('PUT', 'devices/' + r.host.deviceId + '/agent-update', { auto: true })).code, 'agent_update');
    // the portal shows the line to people who may share their own devices
    assert.equal((await t.req(MARC, 'GET', '/overview')).agentLine, 'wget -qO- https://gate.example.test/agent.sh | sh');
    assert.equal((await t.app('GET', '/overview')).agentLine, undefined);
  } finally { await t.host.close(); }
  // an older GateControl knows no line
  const o = await start({ v16: true });
  try {
    const v = await o.view((await o.reg('1.5.0')).host.deviceId);
    assert.deepEqual([v.latest, v.available, v.line], [null, false, null]);
  } finally { await o.host.close(); }
});

test('switched off at the computer: no order, and the command for there', async () => {
  const t = await start();
  try {
    const id = (await t.reg('1.7.0', can({ can: false, off: true }))).host.deviceId;
    const v = await t.view(id);
    assert.deepEqual([v.can, v.off, v.available, v.line], [false, true, true, null]);
    assert.equal((await t.post(id, 'install')).code, 'agent_update_off');
  } finally { await t.host.close(); }
});

test('only administrators', async () => {
  const t = await start();
  try {
    const id = (await t.reg('1.7.0', can())).host.deviceId;
    for (const [m, b] of [['POST', { what: 'install' }], ['PUT', { auto: true }]]) {
      const r = await t.req(MARC, m, '/admin/devices/' + id + '/agent-update', b);
      assert.ok(r.status === 403 || r.status === 404, String(r.status));
    }
    assert.equal((await t.beat('1.7.0', can())).update.ask, undefined);
  } finally { await t.host.close(); }
});
