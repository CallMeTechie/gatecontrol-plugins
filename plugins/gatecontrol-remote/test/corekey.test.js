'use strict';

// 1.10 (gc.remote version 11): „GateControl-Schlüssel im Fernzugriff“ — the key of the core as a way to sign in (never in
// the plugin: only the reference gc:server), „Gerätschlüssel“ and „Auf GateControl-Schlüssel umstellen“, „Vor jeder Sitzung
// bestätigen“, the gateways with „Fernwartung per SSH“ as devices (reconcile, the core's ticket, administrators only unless
// shared), „Wartung mit GateControl-Schlüssel“ of a Linux agent (keys, wanted, applied → coreKey.report) and the states
// while the key changes.

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, ADMIN, MARC, SABINE } = require('./helpers');

const AGENT = { id: '901', platform: 'linux', vpnIp: '10.8.0.53' };
const KEY = { alg: 'ssh-ed25519', sha256: 'k9QwJ4nV0kR4o2dQ8m1VZ7mWJkQw6m8bK2a3x5Y7z1A' };
const FP_C = 'SHA256:' + 'C'.repeat(43);
const FP_N = 'SHA256:' + 'N'.repeat(43);
const GWS = [{ peerId: 7, name: 'Keller-Pi', mode: 'auto', platform: 'pi', user: 'gcadmin' }, { peerId: 8, name: 'Ferienhaus', mode: 'manual', platform: 'docker', user: 'root', setup: 'open', canOpen: false }];

async function start(coreKey = {}, x = {}) {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v11: true, candidates: { vpn: { subnet: '10.8.0.0/24' }, peers: [] }, coreKey, ...(x.remote || {}) },
    host: { devices: [{ id: '901', userId: MARC.id, name: 'Werkstatt-PC', platform: 'linux', vpnIp: '10.8.0.53' }] } });
  // the first reconcile runs at the start without being awaited: wait for it (sync joins a run in progress)
  await s.adminReq('POST', 'gateways/sync');
  const app = async (user, dev, method, path, body) => {
    const r = await s.host.request({ method, path, body: body || null, user: { ...user, app: true, portal: true, loggedIn: true, device: dev }, lang: 'de' });
    return { status: r.status || 200, ...r.json };
  };
  return { ...s, app };
}

const sshDevice = () => ({ name: 'NAS', protocol: 'ssh', config: { host: '10.8.0.21', port: 22, ssh_engine: 'term' }, credentials: { username: 'kim', password: 'alt' } });

test('GateControl-Schlüssel: put in with the password once, the device keeps only the reference, the terminal gets gc:server', async () => {
  const { host, adminReq } = await start();
  try {
    const d = (await adminReq('POST', 'devices', sshDevice())).device;
    const f = (await adminReq('GET', 'devices')).features;
    assert.deepEqual([f.coreKey.available, f.coreKey.allowed, f.coreKey.fingerprint, f.gateways], [true, true, FP_C, true]);
    const scan = (await adminReq('POST', 'devices/' + d.id + '/hostkey-scan')).hostKey;
    const ok = await adminReq('POST', 'devices/' + d.id + '/install-key', { username: 'kim', password: 'Geheim-123', account: 'self', confirm: scan.sha256, core: true });
    assert.equal(ok.ok, true, JSON.stringify(ok));
    assert.equal(ok.device.auth, 'core_key');
    assert.equal(ok.device.credential.core, true);
    assert.equal(ok.device.key.core, true);
    assert.equal(ok.device.core.state, 'confirmed');
    assert.ok(host.remote.calls.some((c) => c.op === 'installKey' && c.core === true));
    assert.ok(!JSON.stringify(host.remote.calls).includes('Geheim-123'));
    // the old vault entry (the password) is gone with „Gespeichertes Passwort danach löschen“ (default)
    assert.equal((await host.gc.remote.vault.list()).length, 0);
    // the terminal: the reference, engine term
    const s = await adminReq('POST', 'devices/' + d.id + '/connect', {});
    assert.equal(s.ok, true, JSON.stringify(s));
    const call = host.remote.calls.filter((c) => c.op === 'session').pop();
    assert.equal(call.credential, 'gc:server');
    assert.equal(call.engine, 'term');
    // the key changes: the line is „neuer Schlüssel fehlt“ until the core moved it, „Erneut versuchen“ does it now
    host.remote.core.fingerprints.push(FP_N);
    const l1 = (await adminReq('GET', 'devices')).devices.find((x) => x.id === d.id);
    assert.equal(l1.core.state, 'old');
    assert.equal(l1.core.rotating, true);
    const re = await adminReq('POST', 'devices/' + d.id + '/core-key-retry');
    assert.equal(re.device.core.state, 'confirmed');
    // removed: the line on the device (logged in with the core's key), the reference goes
    const rm = await adminReq('DELETE', 'devices/' + d.id + '/key');
    assert.equal(rm.removedRemote, true);
    assert.equal(rm.device.auth, null);
    assert.equal(host.remote.core.lines.size, 0);
  } finally { await host.close(); }
});

test('GateControl-Schlüssel: only an administrator in a request; not released → core_key_off; the copy way with „Testen“', async () => {
  const { host, adminReq } = await start({ allowed: false });
  try {
    const d = (await adminReq('POST', 'devices', sshDevice())).device;
    const off = await adminReq('POST', 'devices/' + d.id + '/core-key-line', { account: 'kim' });
    assert.equal(off.code, 'core_key_off');
    host.remote.core.allowed = true;
    // GateControl itself refuses an actor that is no administrator in a request
    await assert.rejects(host.gc.remote.coreKey.lineFor({ id: 'dev-' + d.id, host: '10.8.0.21', port: 22 }, { account: 'kim', actorId: MARC.id }), { code: 'ERR_REMOTE_CORE_KEY_FORBIDDEN' });
    const line = await adminReq('POST', 'devices/' + d.id + '/core-key-line', { account: 'kim' });
    assert.equal(line.ok, true, JSON.stringify(line));
    assert.match(line.line, /^from="10\.8\.0\.1",no-agent-forwarding,no-X11-forwarding,no-port-forwarding,no-user-rc ssh-ed25519 \S+ gatecontrol:dev-\d+$/);
    assert.equal(line.device.core.state, 'pending');
    assert.equal(line.device.auth, 'password', 'the password stays until the test');
    const t = await adminReq('POST', 'devices/' + d.id + '/test-key');
    assert.equal(t.result.ok, true, JSON.stringify(t));
    assert.equal(t.device.auth, 'core_key');
    assert.equal(t.device.core.state, 'confirmed');
    assert.ok(host.remote.calls.some((c) => c.op === 'testKey' && c.core === true && c.account === 'kim'));
  } finally { await host.close(); }
});

test('Gerätschlüssel → „Auf GateControl-Schlüssel umstellen“ without a password; a password later replaces the core\'s line', async () => {
  const { host, adminReq } = await start();
  try {
    const d = (await adminReq('POST', 'devices', sshDevice())).device;
    const scan = (await adminReq('POST', 'devices/' + d.id + '/hostkey-scan')).hostKey;
    const dk = await adminReq('POST', 'devices/' + d.id + '/install-key', { username: 'kim', password: 'Geheim-123', account: 'self', confirm: scan.sha256 });
    assert.equal(dk.device.auth, 'gc_key');
    const a = await adminReq('POST', 'devices/' + d.id + '/core-key-adopt');
    assert.equal(a.ok, true, JSON.stringify(a));
    assert.equal(a.result.account, 'kim');
    assert.equal(a.device.auth, 'core_key');
    assert.equal((await host.gc.remote.vault.list()).length, 0, 'the device key is gone from the vault');
    assert.ok((await adminReq('GET', 'sessions/shares')).entries.some((e) => e.type === 'remote_key_installed' && e.details.by === 'adopt'));
    // back to a password on the page: the core's line goes first, then a vault entry of its own
    const back = await adminReq('PUT', 'devices/' + d.id, { credentials: { username: 'kim', password: 'neu' } });
    assert.equal(back.device.auth, 'password');
    assert.ok(host.remote.calls.some((c) => c.op === 'removeKey' && c.core === true));
  } finally { await host.close(); }
});

test('„Vor jeder Sitzung bestätigen“: without confirm: true no session (admin page, portal)', async () => {
  const { host, adminReq, req } = await start();
  try {
    await adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
    const d = (await adminReq('POST', 'devices', { ...sshDevice(), config: { ...sshDevice().config, confirm_session: true }, access: { users: [MARC.id], groups: [] } })).device;
    assert.equal(d.config.confirm_session, true);
    assert.equal((await adminReq('POST', 'devices/' + d.id + '/connect', {})).code, 'confirm_required');
    assert.equal((await adminReq('POST', 'devices/' + d.id + '/connect', { confirm: true })).ok, true);
    const p = (await req(MARC, 'GET', '/overview')).devices.find((x) => x.id === d.id);
    assert.equal(p.confirmSession, true);
    assert.equal((await req(MARC, 'POST', '/devices/' + d.id + '/connect', {})).code, 'confirm_required');
    assert.equal((await req(MARC, 'POST', '/devices/' + d.id + '/connect', { confirm: true })).ok, true);
  } finally { await host.close(); }
});

test('gateways: taken over at the start with a notice, the core\'s ticket, gone when switched off; not in rights, apps or the portal', async () => {
  const { host, adminReq, req, app } = await start({ gateways: GWS });
  try {
    let r = await adminReq('GET', 'devices');
    const gws = r.devices.filter((x) => x.kind === 'gateway');
    assert.deepEqual(gws.map((x) => x.name).sort(), ['Ferienhaus', 'Keller-Pi']);
    assert.deepEqual(r.gatewayNotice && r.gatewayNotice.count, 2);
    const keller = gws.find((x) => x.name === 'Keller-Pi');
    const ferien = gws.find((x) => x.name === 'Ferienhaus');
    assert.equal(keller.auth, 'gateway');
    assert.equal(keller.way, 'gateway');
    assert.equal(keller.gateway.peerId, 7);
    assert.equal(ferien.gateway.setup, 'open');
    assert.equal(JSON.stringify(gws).includes('10.8.'), false, 'no address');
    // the core's terminal: its page asks for the confirmation
    const s = await adminReq('POST', 'devices/' + keller.id + '/connect', {});
    assert.equal(s.ok, true, JSON.stringify(s));
    assert.equal(s.session.confirm, 'page');
    assert.ok(host.remote.calls.some((c) => c.op === 'gatewaySsh.open' && c.peerId === 7 && c.user === ADMIN.id));
    // the core keeps it: no editing, no deleting here
    assert.equal((await adminReq('PUT', 'devices/' + keller.id, { name: 'x' })).code, 'gateway_managed');
    assert.equal((await adminReq('DELETE', 'devices/' + keller.id)).code, 'gateway_managed');
    // not in the permissions matrix, not in the portal or the apps of a person
    assert.ok(!(await adminReq('GET', 'rights')).devices.some((x) => x.id === keller.id));
    assert.ok(!(await req(MARC, 'GET', '/overview')).devices.some((x) => x.id === keller.id));
    assert.equal((await req(MARC, 'POST', '/devices/' + keller.id + '/connect', {})).code, 'no_right');
    // sharing only while GateControl allows it
    assert.equal((await adminReq('PUT', 'devices/' + keller.id + '/access', { users: [MARC.id], groups: [] })).code, 'share_off');
    host.remote.core.share = true;
    await adminReq('POST', 'gateways/sync');
    await adminReq('PUT', 'rights/user/' + MARC.id, { ssh: true });
    const sh = await adminReq('PUT', 'devices/' + keller.id + '/access', { users: [MARC.id], groups: [] });
    assert.equal(sh.ok, true, JSON.stringify(sh));
    const pv = (await req(MARC, 'GET', '/overview')).devices.find((x) => x.id === keller.id);
    assert.equal(pv && pv.gateway, true);
    assert.equal((await req(SABINE, 'GET', '/overview')).devices.some((x) => x.id === keller.id), false, 'only the people named');
    assert.equal((await req(MARC, 'POST', '/devices/' + keller.id + '/connect', {})).ok, true);
    assert.equal((await app(MARC, AGENT, 'GET', '/devices')).devices.some((x) => x.id === keller.id), false, 'never in an app');
    // switched off in GateControl: the hook — the device goes
    host.remote.core.gateways = host.remote.core.gateways.filter((g) => g.peerId !== 7);
    await host.remoteGatewaySsh({ changed: [{ peerId: 7, name: 'Keller-Pi', enabled: false, mode: 'auto', reason: 'switched_off' }] });
    await new Promise((res) => setTimeout(res, 20));
    r = await adminReq('GET', 'devices');
    assert.deepEqual(r.devices.filter((x) => x.kind === 'gateway').map((x) => x.name), ['Ferienhaus']);
    // not allowed any more: every gateway device goes
    host.remote.core.gatewaysAllowed = false;
    await adminReq('POST', 'gateways/sync');
    assert.equal((await adminReq('GET', 'devices')).devices.filter((x) => x.kind === 'gateway').length, 0);
    assert.equal((await adminReq('DELETE', 'gateways/notice')).dismissed, true);
    assert.equal((await adminReq('GET', 'devices')).gatewayNotice, null);
  } finally { await host.close(); }
});

test('Linux agent: „Wartung mit GateControl-Schlüssel“ — wanted lasting, keys of the core, applied → report, credential gc:server', async () => {
  const { host, app, adminReq } = await start();
  try {
    // an agent with the root helper may register with nothing shared yet
    const reg = await app(MARC, AGENT, 'POST', '/host/register', { platform: 'linux', name: 'Werkstatt-PC', appVersion: '1.1.0', os: { id: 'debian' },
      ssh: { offered: false, port: 22, tmux: { available: false }, hostKey: KEY, helper: true, applied: [], accounts: ['wartung', 'anna', 'root'] } });
    assert.equal(reg.ok, true, JSON.stringify(reg));
    assert.deepEqual(reg.host.ssh.wanted, { on: false });
    assert.equal(reg.host.ssh.keyMode, 'device');
    const id = reg.host.deviceId;
    let d = (await adminReq('GET', 'devices/' + id)).device;
    assert.deepEqual(d.agentSsh.accounts, ['wartung', 'anna'], 'never root');
    assert.equal((await adminReq('PUT', 'devices/' + id + '/agent-ssh', { on: true, account: 'root' })).code, 'invalid');
    assert.equal((await adminReq('PUT', 'devices/' + id + '/agent-ssh', { on: true, account: 'gast' })).code, 'account_not_allowed');
    const on = await adminReq('PUT', 'devices/' + id + '/agent-ssh', { on: true, account: 'wartung' });
    assert.equal(on.ok, true, JSON.stringify(on));
    assert.equal(on.device.agentSsh.on, true);
    // the next heartbeat: the core's key, the switch
    let hb = await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { offered: false, port: 22, helper: true, applied: [], accounts: ['wartung', 'anna'] } });
    assert.equal(hb.ok, true, JSON.stringify(hb));
    assert.equal(hb.ssh.keyMode, 'core');
    assert.deepEqual(hb.ssh.wanted, { on: true, account: 'wartung' });
    assert.equal(hb.ssh.from, '10.8.0.1');
    assert.equal(hb.ssh.keys.length, 1);
    assert.match(hb.ssh.keys[0], /^ssh-ed25519 [A-Za-z0-9+/=]+$/);
    assert.equal(hb.ssh.publicKey, null);
    // the agent put the line in: offered / user follow, applied goes to the core, the device signs in with gc:server
    hb = await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { offered: true, user: 'wartung', port: 22, helper: true, applied: [FP_C], accounts: ['wartung', 'anna'], keyMode: 'core', from: '10.8.0.1' } });
    assert.equal(hb.ok, true, JSON.stringify(hb));
    const rep = host.remote.calls.filter((c) => c.op === 'coreKey.report').pop();
    assert.deepEqual([rep.account, rep.applied, rep.helper, rep.target.host], ['wartung', [FP_C], true, '10.8.0.53']);
    d = (await adminReq('GET', 'devices/' + id)).device;
    assert.equal(d.auth, 'core_key');
    assert.equal(d.host.ssh.offered, true);
    assert.equal(d.host.ssh.user, 'wartung');
    assert.equal(d.core.state, 'confirmed');
    // the same report again within 10 minutes: not sent twice
    const n = host.remote.calls.filter((c) => c.op === 'coreKey.report').length;
    await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { offered: true, user: 'wartung', port: 22, helper: true, applied: [FP_C], accounts: ['wartung', 'anna'] } });
    assert.equal(host.remote.calls.filter((c) => c.op === 'coreKey.report').length, n);
    // the key changes: the heartbeat brings both keys, the agent counts as „wartet“ until it reports the new one
    host.remote.core.fingerprints.push(FP_N);
    hb = await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { offered: true, user: 'wartung', port: 22, helper: true, applied: [FP_C], accounts: ['wartung', 'anna'] } });
    assert.equal(hb.ssh.keys.length, 2);
    // not released any more: wanted off, no keys — the agent takes the line out
    host.remote.core.allowed = false;
    hb = await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { offered: true, user: 'wartung', port: 22, helper: true, applied: [FP_C, FP_N], accounts: ['wartung'] } });
    assert.deepEqual(hb.ssh.wanted, { on: false });
    assert.deepEqual(hb.ssh.keys, []);
    host.remote.core.allowed = true;
    // switched off here: the agent removed the line — applied [] takes the entry and the reference out
    await adminReq('PUT', 'devices/' + id + '/agent-ssh', { on: false });
    hb = await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { offered: false, port: 22, helper: true, applied: [], accounts: ['wartung'] } });
    assert.deepEqual(hb.ssh.wanted, { on: false });
    d = (await adminReq('GET', 'devices/' + id)).device;
    assert.equal(d.host.ssh.offered, false);
    assert.notEqual(d.auth, 'core_key');
    assert.ok(host.remote.calls.some((c) => c.op === 'coreKey.report' && c.applied.length === 0));
    assert.ok((await adminReq('GET', 'sessions/shares')).entries.some((e) => e.type === 'remote_agent_ssh_changed' && e.details.on === true && e.details.account === 'wartung'));
  } finally { await host.close(); }
});

test('Linux agent without the root helper: the switch says „Agent-Update nötig“, the device key as before', async () => {
  const { host, app, adminReq } = await start();
  try {
    const reg = await app(MARC, AGENT, 'POST', '/host/register', { platform: 'linux', name: 'Alt', appVersion: '1.0.0', os: { id: 'debian' },
      ssh: { offered: true, user: 'pi', port: 22, tmux: { available: false }, hostKey: KEY } });
    assert.equal(reg.ok, true, JSON.stringify(reg));
    assert.match(reg.host.ssh.publicKey, /^ssh-ed25519 /);
    assert.equal((await adminReq('PUT', 'devices/' + reg.host.deviceId + '/agent-ssh', { on: true, account: 'pi' })).code, 'agent_update');
    const hb = await app(MARC, AGENT, 'POST', '/host/state', { platform: 'linux', ssh: { tmux: { available: false } } });
    assert.equal(hb.ssh, undefined, 'an older agent gets the answer of 1.9');
  } finally { await host.close(); }
});

test('an older GateControl (version 10): no core key, no gateways — everything as before', async () => {
  const s = await setup({ gatecontrol: '1.288.0', remote: { v10: true, coreKey: { gateways: GWS } } });
  try {
    const r = await s.adminReq('GET', 'devices');
    assert.equal(r.features.coreKey.available, false);
    assert.equal(r.features.gateways, false);
    assert.equal(r.devices.filter((x) => x.kind === 'gateway').length, 0);
    const d = (await s.adminReq('POST', 'devices', sshDevice())).device;
    assert.equal((await s.adminReq('POST', 'devices/' + d.id + '/core-key-line', { account: 'kim' })).code, 'offline');
  } finally { await s.host.close(); }
});
