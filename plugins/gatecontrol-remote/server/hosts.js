'use strict';

// Windows PCs that register themselves (stage 2, "Remote Desktop erlauben" in the GateControl app for Windows).
// The app calls the plugin's app API with its token: GateControl hands the owner as req.user and the app
// installation as req.user.device = { id, platform, vpnIp } (gc.remote version 2). A PC becomes a device of the
// kind `host`: owner = the person, reached at its VPN address on 3389, open to the owner and the administrators
// until the owner shares it (PUT host/access). Standard is "nur mit Code" — a helper redeems the code the PC
// shows and the person at the PC confirms (server/support.js); "Ohne Code für Berechtigte" (share mode `open`)
// lets people with the right and access connect directly, unless an administrator locked it for this PC.
//
//   POST   host/register   { name, edition, rdp: { available, enabled, port }, osUser, appVersion, shareMode? }
//   POST   host/state      { rdp: { enabled }, osUser, online }   the heartbeat (every 60 s and on every change)
//   PUT    host/share      { shareMode: 'code' | 'open' }
//   DELETE host            the switch is off: "abgemeldet", sessions end, the code is gone
//   POST   host/code       a new code (server/codes.js)
//   GET    host/access / PUT host/access { users, groups }   who may see the PC (people and groups only)
//   POST   host/requests/<id> { decision, mode? }   the answer to a helper's request (server/support.js)
//   GET    host/firewall / POST host/firewall        the firewall per session (server/support.js)
//
// 1.3 (stage 5): a phone (GateControl app for Android, "Bildschirm freigeben") registers the same way with
// { platform: 'android', name, appVersion, screen: { view, control }, shareMode? } — a device of the kind `host`, platform
// android, protocol `screen`, no VPN address needed (the phone reaches GateControl's relay itself). Codes, requests and
// "ohne Code" work as for a PC, but the phone always asks its person (and Android asks again); an allowed request gives
// the phone the sending side of a ticket of gc.remote.screen (server/support.js). POST host/screen/<id>/end: the phone
// ended a request before the picture ran (Android's question declined, stopped, failed).
//
// 1.4 (stage 6): screen.control of host/register and host/state says whether this app can carry input out (the GitHub
// build of the Android app with its accessibility service; the Google Play build only shows the screen). Only then may a
// helper ask for "Ansehen und steuern" — and the person at the phone decides for every request (server/support.js).
//
// 1.5 (stage 7): a PC has two switches in its app — "Remote Desktop erlauben" (rdp.offered; missing = on, apps before 1.5)
// and "Bildschirm teilen" (screen: { view, control }, GateControl's relay like a phone, also on Windows Home). One device
// per app installation: protocol `rdp` while Remote Desktop is offered (the screen besides it when shared), else `screen`.
// Windows Home with "Bildschirm teilen" is a device now (protocol screen); without it, home_edition as before.

// 1.6 (stage 4): a Linux computer registers through the agent gatecontrol-agent with
// { platform: 'linux', name, appVersion, os, ssh: { offered, user, port, tmux: { available, version }, hostKey: { alg, sha256 } },
//   desktop: { offered, kind, protocol, port, ready, session }, shareMode? } — a device of the kind `host`, platform linux, at its
// VPN address. Protocol `ssh` while SSH is shared (GateControl's terminal, tmux), else the desktop's rdp / vnc. The plugin makes
// one SSH key per device in GateControl's vault (gc.remote.vault.generate) and hands the public half to the agent, which puts it
// into the account's authorized_keys (valid only from the hub address); the host key the agent reports is pinned in GateControl
// (gc.remote.hostKeys.pin), so the first connection is checked too. Codes and requests as for a PC (kind ssh | desktop).

// 1.8 (gc.remote version 9): an administrator made the code on the admin page (server/enroll.js). With „Mit Agent verbinden“
// the ticket names a device made by hand: the agent's first host/register takes it over — same id, name, rights, history
// and tmux name; way and login change to the agent (adopt). Another host key than the one pinned for the old device: two
// devices for now, the administrator decides (enroll.decide).

// 1.10 (gc.remote version 11): „Wartung mit GateControl-Schlüssel“ — an agent with the root helper (gatecontrol-linux-agent
// with gatecontrol-agent-ssh.path) writes the line of the core's key itself. The answers of host/register and host/state
// carry ssh: { keys, keyMode, from, wanted: { on, account } } — `wanted` always, as the lasting state of the switch on the
// admin page ({ on: false } without an account while it is off or not set); the heartbeat reports ssh.applied (the
// fingerprints in authorized_keys), ssh.helper, ssh.accounts (released at the computer: sudo gatecontrol-agent ssh allow),
// ssh.error, ssh.from, ssh.keyMode, and offered / user follow what is in force there. The plugin passes `applied` on to the
// core (gc.remote.coreKey.report) and takes the reference 'gc:server' as the device's credential once the core confirms it.
// An agent without the helper keeps the key of the device (1.6).

const store = require('./store');
const devices = require('./devices');
const updates = require('./update');
const rights = require('./rights');
const log = require('./log');
const { fail, fromHost, clip, posInt, iso } = require('./util');

const EDITIONS = ['pro', 'enterprise', 'education', 'home'];
const RDP_PORT = 3389;
const DEVICE_RE = /^[1-9]\d{0,14}$/;
// 1.6: Linux
const LINUX_USER_RE = /^[a-z_][a-z0-9_.-]{0,31}$/;
const HOST_KEY_ALGS = ['ssh-ed25519', 'ecdsa-sha2-nistp256', 'ecdsa-sha2-nistp384', 'ecdsa-sha2-nistp521', 'ssh-rsa'];
const SHA256_RE = /^[A-Za-z0-9+/]{43}$/;
const DESKTOP_KINDS = ['krdp', 'gnome-remote-desktop', 'wayvnc', 'xrdp', 'x11vnc'];
const OS_RE = /^[a-z0-9._-]{1,40}$/;
// 1.10: what the agent reports about GateControl's line
const FP_RE = /^SHA256:[A-Za-z0-9+/]{43}$/;
const ERR_RE = /^[a-z_]{1,40}$/;
const REPORT_EVERY_MS = 600000;

/** The app installation of the request → { id, platform, vpnIp } (the app API only). */
function appDevice(req) {
  const u = req && req.user;
  const d = u && u.device;
  if (!u || u.app !== true || !d || typeof d.id !== 'string' || !DEVICE_RE.test(d.id)) throw fail('no_device');
  return { id: d.id, platform: d.platform || null, vpnIp: typeof d.vpnIp === 'string' && d.vpnIp ? d.vpnIp : null };
}

async function byToken(gc, tokenDeviceId) {
  return devices.fromRow(await store.one(gc, "SELECT * FROM devices WHERE kind = 'host' AND token_device_id = ?", [String(tokenDeviceId)]));
}

/** The PC of this app installation, registered by this person. */
async function mine(gc, user, dev) {
  const d = await byToken(gc, dev.id);
  if (!d || d.host.owner !== user.id) throw fail('not_found');
  return d;
}

/** "the device list changed" to the apps and portal tabs (only ids; who may see which device is checked when they load). */
async function changed(gc, ids) {
  if (!gc.events || typeof gc.events.emit !== 'function') return;
  try {
    const users = ((await gc.users.list()) || []).map((u) => u.id).slice(0, 500);
    if (users.length) await gc.events.emit({ users, type: 'devices', data: { changed: ids.slice(0, 50) } });
  } catch { /* nobody listens */ }
}

function stateOf(d) {
  if (!d.host.registered) return 'off';
  // 1.6: a Linux device is ready with SSH or a listening desktop server
  if (devices.isLinux(d)) return devices.sshOffered(d) || (d.host.desktop && d.host.desktop.ready) ? 'ready' : 'desktop_off';
  // 1.5: a PC that only shares its screen (Windows Home, or Remote Desktop off in the app) is ready with it
  if (!devices.isPhone(d) && devices.screenOffered(d) && !devices.rdpOffered(d)) return 'ready';
  if (d.host.rdpAvailable === false) return 'home_edition';
  if (d.host.rdpEnabled === false) return 'rdp_off';
  return 'ready';
}

function hostAnswer(d) {
  return { deviceId: d.id, platform: d.host.platform, shareMode: d.host.shareMode, allowOpen: d.host.allowOpen, state: stateOf(d),
    // 1.5: what a PC offers now
    ...(d.host.platform === 'windows' ? { screen: { view: d.host.screenView, control: d.host.screenControl }, rdp: { offered: devices.rdpOffered(d) } } : {}) };
}

/** 1.10: the GateControl SSH key of the core for agents (gc.remote version 11). */
const coreV11 = (gc) => !!(gc.remote && gc.remote.version >= 11 && gc.remote.coreKey && typeof gc.remote.coreKey.agentKeys === 'function');

/**
 * The ssh part of the answers to host/register and host/state: the public half of the device's key and where it is valid
 * from (1.6) — or, 1.10, with „Wartung mit GateControl-Schlüssel“ set on the admin page, the core's key(s) (two while the
 * key changes), keyMode 'core' and the switch as `wanted` (off while the core's key is not released: the agent takes its
 * line out). `wanted` goes always, so the agent knows the switch as a lasting state.
 */
async function sshAnswer(gc, d) {
  const a = { offered: devices.sshOffered(d), user: d.host.sshUser, publicKey: null, from: null };
  const wish = d.config.agent_ssh && typeof d.config.agent_ssh === 'object' ? d.config.agent_ssh : null;
  if (wish && coreV11(gc)) {
    let k = null;
    try { k = await gc.remote.coreKey.agentKeys(); } catch (e) { gc.log.debug('agent keys failed', (e && e.code) || 'error'); }
    const keys = k && k.allowed === true && Array.isArray(k.keys) ? k.keys.filter((x) => typeof x === 'string' && /^ssh-ed25519 [A-Za-z0-9+/=]{20,200}$/.test(x)).slice(0, 2) : [];
    a.keys = keys;
    a.keyMode = 'core';
    a.from = keys.length && Array.isArray(k.from) && typeof k.from[0] === 'string' ? k.from[0] : null;
    a.wanted = wish.on === true && keys.length && wish.account ? { on: true, account: wish.account } : { on: false };
    return a;
  }
  if (a.offered && d.credential && d.credential !== devices.CORE_REF) {
    try { const v = await gc.remote.vault.info(d.credential); a.publicKey = (v && v.publicKey) || null; } catch { a.publicKey = null; }
    try { a.from = typeof gc.remote.hubAddress === 'function' ? await gc.remote.hubAddress() : null; } catch { a.from = null; }
  }
  if (coreV11(gc)) { a.keyMode = 'device'; a.wanted = { on: false }; }
  return a;
}

/** 1.6: the answer of host/register to the agent — the public half of GateControl's SSH key and where it is valid from. */
async function linuxAnswer(gc, d) {
  const a = hostAnswer(d);
  a.ssh = await sshAnswer(gc, d);
  // 1.17: whether somebody wants an update (server/update.js)
  const up = await updates.answer(gc, d);
  if (up) a.update = up;
  a.desktop = d.host.desktop ? { offered: true, protocol: d.host.desktop.protocol, port: d.host.desktop.port } : { offered: false };
  return a;
}

/**
 * 1.10: what an agent with the root helper reports about GateControl's line → { helper, applied, accounts, error, keyMode,
 * from } — null for an older agent (none of the fields).
 */
function agentSshOf(b) {
  const ssh = b && b.ssh && typeof b.ssh === 'object' ? b.ssh : null;
  if (!ssh || (ssh.helper === undefined && ssh.applied === undefined && ssh.accounts === undefined)) return null;
  const list = (v, re, max) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && re.test(x)))].slice(0, max) : []);
  return {
    helper: ssh.helper === true, applied: list(ssh.applied, FP_RE, 2), accounts: list(ssh.accounts, LINUX_USER_RE, 32).filter((x) => x !== 'root'),
    error: typeof ssh.error === 'string' && ERR_RE.test(ssh.error) ? ssh.error : null, keyMode: ssh.keyMode === 'core' || ssh.keyMode === 'device' ? ssh.keyMode : null,
    from: typeof ssh.from === 'string' && /^[0-9.]{7,15}$/.test(ssh.from) ? ssh.from : null,
  };
}

/**
 * 1.10: pass what the agent put in on to the core (gc.remote.coreKey.report) — when it changed, else every 10 minutes —
 * and take the reference 'gc:server' as the credential once the core confirms it (the device's own key goes then).
 */
async function reportCore(gc, d, rep, now) {
  if (!rep || !d.config.agent_ssh || !coreV11(gc) || typeof gc.remote.coreKey.report !== 'function') return d;
  const account = d.host.sshUser || (d.config.agent_ssh && d.config.agent_ssh.account) || null;
  const sent = d.config.agent_report_sent || null;
  const sig = JSON.stringify([rep.applied, account, rep.helper, rep.error]);
  // (1.11: a line that is not in force yet is reported with every heartbeat, so the state never lags behind by 10 minutes)
  if (sent && sent.sig === sig && sent.state === 'confirmed' && now - (sent.at || 0) < REPORT_EVERY_MS) return d;
  if (!rep.applied.length && !(sent && sent.n)) return d;
  if (rep.applied.length && (!account || account === 'root' || !LINUX_USER_RE.test(account))) return d;
  let r;
  try {
    r = await gc.remote.coreKey.report(devices.targetOf(d), { deviceId: String(d.id), account: account || 'none', applied: rep.applied, helper: rep.helper, ...(rep.error ? { error: rep.error } : {}) });
  } catch (e) { gc.log.info('core key report failed', (e && e.code) || 'error'); return d; }
  const credential = r && r.credential === devices.CORE_REF ? devices.CORE_REF : null;
  const old = d.credential && d.credential !== devices.CORE_REF ? d.credential : null;
  const state = r && typeof r.state === 'string' ? r.state : null;
  // since when the line is not in force (server/admin.js agentCoreState)
  const since = state === 'confirmed' || state === 'removed' ? null : ((sent && sent.since) || now);
  const config = devices.configChange(d.config, { ...d.config, agent_report_sent: { sig, at: now, n: rep.applied.length, state, since } });
  const next = credential || (d.credential === devices.CORE_REF ? null : d.credential);
  await store.run(gc, `UPDATE devices SET credential = ?, credential_unreadable = 0, config = ${config.sql}, way = way + ? WHERE id = ?`, [next, ...config.params, next === d.credential ? 0 : 1, d.id]);
  // the line of the device's own key was replaced (same marker gatecontrol-agent:<id>): its vault entry is useless now
  if (credential && old) { try { await gc.remote.vault.remove(old); } catch (e) { gc.log.debug('vault entry not removed', (e && e.code) || 'error'); } }
  if (credential !== (d.credential === devices.CORE_REF ? devices.CORE_REF : null) || state !== ((sent && sent.state) || null)) await changed(gc, [d.id]);
  return devices.get(gc, d.id);
}

/**
 * 1.10: „Wartung mit GateControl-Schlüssel“ on the admin page — { on, account }. On only for an agent with the root helper,
 * an account released at the computer (never root) and while the core's key is released. Lasting: the agent gets it with
 * every answer (wanted).
 */
async function setAgentSsh(gc, user, id, b, now = Date.now()) {
  if (!coreV11(gc)) throw fail('offline');
  const d = await devices.need(gc, id);
  if (!devices.isLinux(d)) throw fail('invalid', { field: 'kind' });
  const x = b && typeof b === 'object' ? b : {};
  if (typeof x.on !== 'boolean') throw fail('invalid', { field: 'on' });
  const rep = d.config.agent_report || null;
  let account = null;
  if (x.on) {
    if (!rep || !rep.helper) throw fail('agent_update');
    account = typeof x.account === 'string' ? x.account.trim() : '';
    if (!LINUX_USER_RE.test(account) || account === 'root') throw fail('invalid', { field: 'account' });
    if (!(rep.accounts || []).includes(account)) throw fail('account_not_allowed', { account });
    let k = null;
    try { k = await gc.remote.coreKey.agentKeys(); } catch (e) { throw fromHost(e); }
    if (!k || k.allowed !== true) throw fail('core_key_off');
  }
  const prev = d.config.agent_ssh || null;
  const config = devices.configChange(d.config, { ...d.config, agent_ssh: { on: x.on, account: x.on ? account : (prev && prev.account) || null, by: user.id, at: iso(now) } });
  await store.run(gc, `UPDATE devices SET config = ${config.sql}, updated_at = ? WHERE id = ?`, [...config.params, now, d.id]);
  await log.write(gc, 'remote_agent_ssh_changed', { device: d, userId: user.id, details: { on: x.on, account: x.on ? account : null } }, now);
  await changed(gc, [d.id]);
  return devices.get(gc, d.id);
}

// A tunnel that comes and goes: every event makes the open pages load their list. The first change is told at once, what follows
// within this time together at its end — so the pages always end up with the last state.
const VPN_NEWS_MS = 15000;
const vpnToldOf = new WeakMap(); // gc → device id → { at, timer }
function vpnNews(gc, id, now) {
  if (!vpnToldOf.has(gc)) vpnToldOf.set(gc, new Map());
  const told = vpnToldOf.get(gc);
  const t = told.get(id);
  if (!t || now - t.at >= VPN_NEWS_MS) {
    if (told.size > 5000) told.clear();
    told.set(id, { at: now, timer: null });
    return true;
  }
  if (!t.timer) {
    t.timer = setTimeout(() => { t.timer = null; t.at = Date.now(); changed(gc, [id]).catch(() => {}); }, VPN_NEWS_MS - (now - t.at));
    if (t.timer.unref) t.timer.unref();
  }
  return false;
}

const VPN_PROBLEMS = ['dns', 'interface', 'connecting', 'no_handshake'];

/** 1.11: whether the agent's tunnel stands → { connected, problem, lastHandshake } — null for an agent that does not say. */
function agentVpnOf(b) {
  const v = b && b.vpn && typeof b.vpn === 'object' ? b.vpn : null;
  if (!v || typeof v.connected !== 'boolean') return null;
  const at = typeof v.lastHandshake === 'string' && v.lastHandshake.length <= 40 ? Date.parse(v.lastHandshake) : NaN;
  return { connected: v.connected, problem: v.connected ? null : (VPN_PROBLEMS.includes(v.problem) ? v.problem : 'interface'), lastHandshake: Number.isFinite(at) ? iso(at) : null };
}

/** 1.6: what a Linux agent reports → the columns (checked). */
function linuxOf(b) {
  const ssh = b.ssh && typeof b.ssh === 'object' ? b.ssh : {};
  const desk = b.desktop && typeof b.desktop === 'object' ? b.desktop : {};
  const offered = ssh.offered === true;
  if (offered && (typeof ssh.user !== 'string' || !LINUX_USER_RE.test(ssh.user) || ssh.user === 'root')) throw fail('invalid', { field: 'ssh.user' });
  if (ssh.port != null && Number(ssh.port) !== 22) throw fail('invalid', { field: 'ssh.port' });
  let hostKey = null;
  if (ssh.hostKey != null) {
    const k = ssh.hostKey;
    if (!k || typeof k !== 'object' || !HOST_KEY_ALGS.includes(k.alg) || typeof k.sha256 !== 'string' || !SHA256_RE.test(k.sha256)) throw fail('host_key_invalid');
    hostKey = { alg: k.alg, sha256: k.sha256 };
  }
  const tm = ssh.tmux && typeof ssh.tmux === 'object' && ssh.tmux.available === true ? (clip(ssh.tmux.version, 16) || '?') : null;
  let desktop = null;
  if (desk.offered === true) {
    if (!DESKTOP_KINDS.includes(desk.kind) || (desk.protocol !== 'rdp' && desk.protocol !== 'vnc')) throw fail('invalid', { field: 'desktop' });
    const port = Number(desk.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 22) throw fail('invalid', { field: 'desktop.port' });
    desktop = { kind: desk.kind, protocol: desk.protocol, port, ready: desk.ready === true };
  }
  const os = b.os && typeof b.os === 'object' && typeof b.os.id === 'string' && OS_RE.test(b.os.id) ? b.os.id : null;
  return { offered, user: offered ? ssh.user : null, hostKey, tmux: tm, desktop, os };
}

/** 1.6: pin the host key the agent reported in GateControl (the first time and when it changed). */
async function pinHostKey(gc, d, key, userId, now) {
  if (!key || !gc.remote.hostKeys) return;
  const before = d.host.hostKey;
  if (before && before.sha256 === key.sha256 && before.alg === key.alg) return;
  try {
    await gc.remote.hostKeys.pin({ targetId: 'dev-' + d.id, alg: key.alg, sha256: key.sha256 });
  } catch (e) { gc.log.warn('host key not pinned', (e && e.code) || 'error'); return; }
  await store.run(gc, 'UPDATE devices SET host_key_alg = ?, host_key_sha256 = ? WHERE id = ?', [key.alg, key.sha256, d.id]);
  if (before) await log.write(gc, 'remote_host_key_changed', { device: d, userId, details: { source: 'agent', alg: key.alg } }, now);
}

/** 1.6: GateControl's SSH key of a Linux device — made in the core's vault for a new device or a new account. */
async function sshKeyFor(gc, d, user, prevUser) {
  if (!gc.remote.vault || typeof gc.remote.vault.generate !== 'function') throw fail('key_unavailable');
  if (d.credential && prevUser === user && d.credential !== devices.CORE_REF) return d.credential;
  // 1.10: a device that was on the core's key gets a key of its own again (never generated into the reference)
  if (d.credential === devices.CORE_REF) d = { ...d, credential: null };
  let k;
  try { k = await gc.remote.vault.generate({ kind: 'ed25519', label: d.name.slice(0, 60), username: user, ...(d.credential ? { handle: d.credential } : {}) }); } catch (e) { throw fromHost(e); }
  await store.run(gc, 'UPDATE devices SET credential = ?, credential_unreadable = 0, way = way + 1 WHERE id = ?', [k.handle, d.id]);
  return k.handle;
}

/** host/register of a Linux device (1.6, the agent). */
async function registerLinux(gc, req, now = Date.now()) {
  const user = req.user;
  const dev = appDevice(req);
  const b = bodyOf(req);
  if (!dev.vpnIp) throw fail('no_vpn');
  const x = linuxOf(b);
  // 1.10: an agent with the root helper may register with nothing shared yet — the switch on the admin page turns SSH on
  const rep = agentSshOf(b);
  const vpn = agentVpnOf(b);
  if (!x.offered && !x.desktop && !rep) throw fail('invalid', { field: 'ssh' });
  const name = clip(b.name, 100) || 'Linux';
  // 1.11: a device that names „code“ means it
  const shareMode = b.shareMode === 'open' || b.shareMode === 'code' ? b.shareMode : (b.shareMode == null ? null : undefined);
  if (shareMode === undefined) throw fail('invalid', { field: 'shareMode' });
  const protocol = x.offered || !x.desktop ? 'ssh' : x.desktop.protocol;
  const port = x.offered || !x.desktop ? 22 : x.desktop.port;
  let d = await byToken(gc, dev.id);
  if (d && d.host.platform !== 'linux') throw fail('invalid', { field: 'platform' });
  const first = !d || !d.host.registered;
  const cols = [x.offered ? 1 : 0, x.user, x.tmux, x.desktop ? x.desktop.kind : null, x.desktop ? x.desktop.protocol : null, x.desktop ? x.desktop.port : null,
    x.desktop && x.desktop.ready ? 1 : 0, x.os, clip(b.appVersion, 40) || null];
  await store.tx(gc, async () => {
    if (!d) {
      const id = await devices.nextId(gc);
      const config = { ...devices.DEFAULTS, host: dev.vpnIp, port, access_mode: 'internal', browser_enabled: true, health_check_enabled: false, credential_mode: 'full',
        ssh_engine: 'term', tmux_enabled: x.tmux != null, ...(vpn ? { agent_vpn: vpn } : {}) };
      await store.run(gc, `INSERT INTO devices (id, name, protocol, enabled, source, config, kind, owner_user_id, token_device_id, platform, share_mode, allow_open, registered,
        last_seen, created_at, updated_at, ssh_offered, ssh_user, tmux_version, desktop_kind, desktop_protocol, desktop_port, desktop_ready, os_id, app_version)
        VALUES (?, ?, ?, 1, 'app', ?, 'host', ?, ?, 'linux', ?, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, name, protocol, JSON.stringify(config), user.id, dev.id, shareMode || 'code', now, now, now, ...cols]);
      await store.run(gc, "INSERT INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [id, user.id]);
      return;
    }
    if (d.host.owner !== user.id) {
      await store.run(gc, 'DELETE FROM device_access WHERE device_id = ?', [d.id]);
      await store.run(gc, "INSERT INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [d.id, user.id]);
      await store.run(gc, 'DELETE FROM codes WHERE device_id = ?', [d.id]);
    }
    const config = devices.configChange(d.config, { ...d.config, host: dev.vpnIp, port, access_mode: 'internal', tmux_enabled: x.tmux != null, agent_vpn: vpn });
    await store.run(gc, `UPDATE devices SET name = ?, protocol = ?, config = ${config.sql}, owner_user_id = ?, share_mode = COALESCE(?, share_mode), registered = 1, last_seen = ?, updated_at = ?,
      ssh_offered = ?, ssh_user = ?, tmux_version = ?, desktop_kind = ?, desktop_protocol = ?, desktop_port = ?, desktop_ready = ?, os_id = ?, app_version = ? WHERE id = ?`,
    [d.host.owner === user.id ? d.name : name, protocol, ...config.params, user.id, shareMode, now, now, ...cols, d.id]);
  });
  const before = d;
  d = await byToken(gc, dev.id);
  // a share went off: what ran over it ends
  if (before && before.host.registered) {
    const support = require('./support');
    if (devices.sshOffered(before) && !x.offered) await support.endKind(gc, d, 'ssh', 'switched_off', now);
    if (before.host.desktop && !x.desktop) await support.endKind(gc, d, 'desktop', 'switched_off', now);
  }
  if (x.offered && !(d.config.agent_ssh && coreV11(gc))) {
    // the key of the device: a new one only for a new device or another account (1.10: not with the core's key)
    await sshKeyFor(gc, d, x.user, before ? before.host.sshUser : null);
    d = await byToken(gc, dev.id);
  }
  if (rep) {
    const config = devices.configChange(d.config, { ...d.config, agent_report: { ...rep, at: now } });
    await store.run(gc, `UPDATE devices SET config = ${config.sql} WHERE id = ?`, [...config.params, d.id]);
    d = await reportCore(gc, await byToken(gc, dev.id), rep, now);
  }
  await pinHostKey(gc, d, x.hostKey, user.id, now);
  d = await byToken(gc, dev.id);
  if (await updates.noted(gc, d, updates.reportOf(b), now)) d = await byToken(gc, dev.id);
  if (d.host.shareMode === 'open' && !d.host.allowOpen) {
    await store.run(gc, "UPDATE devices SET share_mode = 'code' WHERE id = ?", [d.id]);
    d = await byToken(gc, dev.id);
  }
  // 1.8: the code of an administrator — „Mit Agent verbinden“ takes the device made by hand over
  if (!before) d = await afterEnroll(gc, d, dev, user, x, now, shareMode === 'code');
  if (first) await log.write(gc, 'remote_host_registered', { device: d, userId: user.id, details: { platform: 'linux', ssh: x.offered, ...(x.desktop ? { desktop: x.desktop.kind } : {}) } }, now);
  await changed(gc, [d.id]);
  return { host: await linuxAnswer(gc, d), codeRequired: devices.connectMode(d) !== 'open' };
}

/** 1.8: the pinned host key of a device (GateControl's) → { alg, sha256 } | null */
async function pinnedOf(gc, d) {
  if (!gc.remote.hostKeys || typeof gc.remote.hostKeys.list !== 'function') return null;
  try {
    const p = ((await gc.remote.hostKeys.list()) || []).find((k) => k.targetId === 'dev-' + d.id);
    return p ? { alg: p.alg, sha256: p.sha256 } : null;
  } catch { return null; }
}

/** 1.8: a new Linux device of a ticket of the admin page → the device it is now (the old one when taken over). */
async function afterEnroll(gc, d, dev, user, x, now, strict = false) {
  const enroll = require('./enroll');
  let en = null;
  try { en = await enroll.forToken(gc, dev.id, user.id, now); } catch (e) { gc.log.debug('enrollment lookup failed', (e && e.code) || 'error'); }
  if (!en) return d;
  // 1.11: „Ohne Code für Berechtigte“ was chosen by the administrator the device belongs to, with a code of their own: it counts
  // from the sign-in on, not only once the last command on the computer got through. A lock (allow_open) and a device that says
  // „code“ itself win.
  if (!strict && d.host.allowOpen && d.host.shareMode !== 'open' && await enroll.opensOwn(gc, en)) {
    await store.run(gc, "UPDATE devices SET share_mode = 'open' WHERE id = ?", [d.id]);
    await log.write(gc, 'remote_share_changed', { device: d, userId: en.owner_user_id, details: { shareMode: 'open', by: 'enroll' } }, now);
    d = await devices.get(gc, d.id);
  }
  const old = en.adopt_device_id ? await devices.get(gc, en.adopt_device_id) : null;
  if (!old || old.kind !== 'target') { await enroll.settle(gc, en.ticket, d.id, null, now); return d; }
  const pinned = await pinnedOf(gc, old);
  if (pinned && x.hostKey && (pinned.sha256 !== x.hostKey.sha256 || pinned.alg !== x.hostKey.alg)) {
    // another host key: not merged on its own (a reinstall, another computer with the same name, the wrong device)
    await enroll.settle(gc, en.ticket, d.id, { pinned, agent: { alg: x.hostKey.alg, sha256: x.hostKey.sha256 } }, now);
    return d;
  }
  await adopt(gc, old, d, user.id, now);
  await enroll.settle(gc, en.ticket, old.id, null, now);
  return devices.get(gc, old.id);
}

// the columns of a device of an app or the agent (migrations 002, 005–007)
const HOST_COLS = ['kind', 'owner_user_id', 'token_device_id', 'platform', 'edition', 'rdp_available', 'rdp_enabled', 'share_mode', 'allow_open', 'registered', 'last_seen',
  'os_user', 'app_version', 'screen_control', 'screen_view', 'rdp_offered', 'ssh_offered', 'ssh_user', 'tmux_version', 'host_key_alg', 'host_key_sha256',
  'desktop_kind', 'desktop_protocol', 'desktop_port', 'desktop_ready', 'os_id'];

/**
 * 1.8: the Linux device `fresh` of the agent takes the device `old` made by hand over: one device with the old id, name,
 * rights, history, tmux name and settings; the way (the agent's VPN address), the login (GateControl's key of the agent)
 * and the host key are the agent's. The old password goes from the vault, the old listener of a gateway goes; the old
 * settings stay in config.agent_previous.
 */
async function adopt(gc, old, fresh, userId, now = Date.now()) {
  const nr = await store.one(gc, 'SELECT * FROM devices WHERE id = ?', [fresh.id]);
  if (!nr) throw fail('not_found');
  const prev = { ...old.config };
  delete prev.agent_previous;
  const config = { ...old.config, host: fresh.config.host, port: fresh.config.port, access_mode: 'internal', external_hostname: null, external_port: null,
    gateway_peer_id: null, gateway_pool_id: null, gateway_listen_port: null, ssh_engine: 'term', tmux_enabled: !!fresh.config.tmux_enabled, health_check_enabled: false,
    agent_previous: { at: iso(now), by: userId || null, protocol: old.protocol, config: prev } };
  // (what the old entry knew of an agent is not true of this one)
  for (const k of ['agent_update', 'agent_update_want']) { if (fresh.config[k]) config[k] = fresh.config[k]; else delete config[k]; }
  delete config.key;
  delete config.last_auth_failed;
  if (old.listener) { try { await gc.remote.listener.remove(old.listener); } catch (e) { gc.log.warn('listener not removed', (e && e.code) || 'error'); } }
  if (old.credential && old.credential !== fresh.credential) { try { await gc.remote.vault.remove(old.credential); } catch (e) { gc.log.debug('vault entry not removed', (e && e.code) || 'error'); } }
  const access = (await devices.accessLists(gc)).get(old.id) || devices.emptyAccess();
  await store.tx(gc, async () => {
    await store.run(gc, 'DELETE FROM device_access WHERE device_id = ?', [fresh.id]);
    await store.run(gc, 'DELETE FROM codes WHERE device_id = ?', [fresh.id]);
    await store.run(gc, 'DELETE FROM devices WHERE id = ?', [fresh.id]);
    await store.run(gc, `UPDATE devices SET ${HOST_COLS.map((k) => k + ' = ?').join(', ')}, protocol = ?, config = ?, credential = ?, credential_unreadable = 0, listener = NULL,
      listener_error = NULL, updated_at = ?, way = way + 1 WHERE id = ?`, [...HOST_COLS.map((k) => (nr[k] === undefined ? null : nr[k])), nr.protocol, JSON.stringify(config), nr.credential || null, now, old.id]);
    await store.run(gc, 'UPDATE sessions SET device_id = ? WHERE device_id = ?', [old.id, fresh.id]);
    await store.run(gc, 'UPDATE tickets SET device_id = ? WHERE device_id = ?', [old.id, fresh.id]);
    // a device shared with some people: its new owner keeps seeing it
    if ((access.users.length || access.groups.length) && !access.users.includes(nr.owner_user_id)) {
      await store.run(gc, "INSERT OR IGNORE INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [old.id, nr.owner_user_id]);
    }
  });
  if (gc.remote.hostKeys) {
    const k = fresh.host && fresh.host.hostKey;
    if (k) { try { await gc.remote.hostKeys.pin({ targetId: 'dev-' + old.id, alg: k.alg, sha256: k.sha256 }); } catch (e) { gc.log.warn('host key not pinned', (e && e.code) || 'error'); } }
    try { await gc.remote.hostKeys.remove('dev-' + fresh.id); } catch { /* none */ }
  }
  const d = await devices.get(gc, old.id);
  await log.write(gc, 'remote_agent_adopted', { device: d, userId, details: { from: fresh.id, protocol: old.protocol } }, now);
  await changed(gc, [old.id, fresh.id]);
  return d;
}

function bodyOf(req) { return req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}; }

/** host/register — create or update the PC (or, 1.3, the phone) of this app installation. */
async function register(gc, req, now = Date.now()) {
  const user = req.user;
  const dev = appDevice(req);
  const b = bodyOf(req);
  if (!(await rights.of(gc, user)).share) throw fail('no_share_right');
  if (b.platform === 'android') return registerPhone(gc, req, now);
  if (b.platform === 'linux') return registerLinux(gc, req, now);
  const edition = typeof b.edition === 'string' ? b.edition.toLowerCase() : '';
  if (!EDITIONS.includes(edition)) throw fail('invalid', { field: 'edition' });
  const rdp = b.rdp && typeof b.rdp === 'object' ? b.rdp : {};
  if (rdp.port != null && Number(rdp.port) !== RDP_PORT) throw fail('invalid', { field: 'rdp.port' });
  // 1.5: "Bildschirm teilen" (GateControl's relay) and whether "Remote Desktop erlauben" is on
  const scr = pcScreenOf(gc, b);
  let rdpOffered = rdp.offered !== false && rdp.available !== false;
  // Windows Home cannot offer Remote Desktop: without "Bildschirm teilen" no device, the app shows the hint
  if (edition === 'home') {
    if (!scr.view) throw fail(scr.asked ? 'screen_unavailable' : 'home_edition');
    rdpOffered = false;
  }
  if (!rdpOffered && !scr.view) throw fail(scr.asked ? 'screen_unavailable' : 'invalid', { field: 'screen' });
  // Remote Desktop needs the PC's VPN address; the screen goes out to GateControl's relay
  if (rdpOffered && !dev.vpnIp) throw fail('no_vpn');
  const protocol = rdpOffered ? 'rdp' : 'screen';
  const name = clip(b.name, 100) || 'Windows-PC';
  const shareMode = b.shareMode === 'open' ? 'open' : (b.shareMode === 'code' || b.shareMode == null ? null : undefined);
  if (shareMode === undefined) throw fail('invalid', { field: 'shareMode' });
  const fields = [rdp.available === false || edition === 'home' ? 0 : 1, rdp.enabled === true ? 1 : 0, clip(b.osUser, 100) || null, clip(b.appVersion, 40) || null];
  const screenCols = [scr.view ? 1 : 0, scr.control ? 1 : 0, rdpOffered ? 1 : 0];
  let d = await byToken(gc, dev.id);
  if (devices.isPhone(d)) throw fail('invalid', { field: 'platform' });
  const first = !d || !d.host.registered;
  await store.tx(gc, async () => {
    if (!d) {
      const id = await devices.nextId(gc);
      const config = { ...devices.DEFAULTS, host: dev.vpnIp || '', port: rdpOffered ? RDP_PORT : 0, access_mode: 'internal', browser_enabled: true, health_check_enabled: false, credential_mode: 'none' };
      await store.run(gc, `INSERT INTO devices (id, name, protocol, enabled, source, config, kind, owner_user_id, token_device_id, platform, edition,
        rdp_available, rdp_enabled, os_user, app_version, share_mode, allow_open, registered, last_seen, created_at, updated_at, screen_view, screen_control, rdp_offered)
        VALUES (?, ?, ?, 1, 'app', ?, 'host', ?, ?, 'windows', ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?)`,
      [id, name, protocol, JSON.stringify(config), user.id, dev.id, edition, ...fields, shareMode || 'code', now, now, now, ...screenCols]);
      // a new PC: only its owner (and the administrators) see it until the owner shares it
      await store.run(gc, "INSERT INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [id, user.id]);
      return;
    }
    const config = devices.configChange(d.config, { ...d.config, host: dev.vpnIp || d.config.host || '', port: rdpOffered ? RDP_PORT : (d.config.port || 0), access_mode: 'internal' });
    // the same app installation, another owner (a token is a person's): the PC starts over, private
    if (d.host.owner !== user.id) {
      await store.run(gc, 'DELETE FROM device_access WHERE device_id = ?', [d.id]);
      await store.run(gc, "INSERT INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [d.id, user.id]);
      await store.run(gc, 'DELETE FROM codes WHERE device_id = ?', [d.id]);
    }
    await store.run(gc, `UPDATE devices SET name = ?, protocol = ?, config = ${config.sql}, owner_user_id = ?, edition = ?, rdp_available = ?, rdp_enabled = ?, os_user = ?, app_version = ?,
      share_mode = COALESCE(?, share_mode), registered = 1, last_seen = ?, updated_at = ?, screen_view = ?, screen_control = ?, rdp_offered = ? WHERE id = ?`,
    [d.host.owner === user.id ? d.name : name, protocol, ...config.params, user.id, edition, ...fields, shareMode, now, now, ...screenCols, d.id]);
  });
  // a switch went off: what ran over it ends (Remote Desktop: its rules; the screen: its relay)
  if (d && d.host.registered) {
    const support = require('./support');
    if (d.host.screenView && !scr.view) await support.endKind(gc, d, 'screen', 'switched_off', now);
    if (devices.rdpOffered(d) && !rdpOffered) await support.endKind(gc, d, 'rdp', 'switched_off', now);
  }
  d = await byToken(gc, dev.id);
  if (d.host.shareMode === 'open' && !d.host.allowOpen) {
    await store.run(gc, "UPDATE devices SET share_mode = 'code' WHERE id = ?", [d.id]);
    d = await byToken(gc, dev.id);
  }
  if (first) await log.write(gc, 'remote_host_registered', { device: d, userId: user.id, details: { edition, ...(scr.view ? { screen: true } : {}), ...(rdpOffered ? {} : { rdp: false }) } }, now);
  await changed(gc, [d.id]);
  return { host: hostAnswer(d), codeRequired: devices.connectMode(d) !== 'open' };
}

/**
 * 1.5: "Bildschirm teilen" of a PC → { view, control, asked } — only with GateControl's relay (gc.remote.screen); asked: the
 * app wanted it (without the relay the answer says so: screen_unavailable when nothing else is left).
 */
function pcScreenOf(gc, b) {
  const s = b && b.screen && typeof b.screen === 'object' ? b.screen : null;
  const asked = !!(s && s.view === true);
  const relay = !!(gc.remote && typeof gc.remote.screen === 'function');
  return { view: asked && relay, control: asked && relay && s.control === true, asked };
}

/**
 * host/register of a phone (1.3): "Bildschirm freigeben" is on. Needs GateControl's relay (gc.remote.screen,
 * version 4); nothing of the network of the phone is stored.
 */
async function registerPhone(gc, req, now = Date.now()) {
  const user = req.user;
  const dev = appDevice(req);
  const b = bodyOf(req);
  if (!gc.remote || typeof gc.remote.screen !== 'function') throw fail('screen_unavailable');
  const name = clip(b.name, 100) || 'Android';
  const shareMode = b.shareMode === 'open' ? 'open' : (b.shareMode === 'code' || b.shareMode == null ? null : undefined);
  if (shareMode === undefined) throw fail('invalid', { field: 'shareMode' });
  const appVersion = clip(b.appVersion, 40) || null;
  const control = screenControlOf(b);
  let d = await byToken(gc, dev.id);
  if (d && d.host.platform !== 'android') throw fail('invalid', { field: 'platform' });
  const first = !d || !d.host.registered;
  await store.tx(gc, async () => {
    if (!d) {
      const id = await devices.nextId(gc);
      const config = { ...devices.DEFAULTS, host: '', port: 0, access_mode: 'internal', browser_enabled: true, health_check_enabled: false, credential_mode: 'none' };
      await store.run(gc, `INSERT INTO devices (id, name, protocol, enabled, source, config, kind, owner_user_id, token_device_id, platform, edition,
        rdp_available, rdp_enabled, os_user, app_version, share_mode, allow_open, registered, last_seen, created_at, updated_at, screen_control)
        VALUES (?, ?, 'screen', 1, 'app', ?, 'host', ?, ?, 'android', NULL, NULL, NULL, NULL, ?, ?, 1, 1, ?, ?, ?, ?)`,
      [id, name, JSON.stringify(config), user.id, dev.id, appVersion, shareMode || 'code', now, now, now, control ? 1 : 0]);
      // a new phone: only its owner (and the administrators) see it until the owner shares it
      await store.run(gc, "INSERT INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [id, user.id]);
      return;
    }
    if (d.host.owner !== user.id) {
      await store.run(gc, 'DELETE FROM device_access WHERE device_id = ?', [d.id]);
      await store.run(gc, "INSERT INTO device_access (device_id, kind, principal_id) VALUES (?, 'user', ?)", [d.id, user.id]);
      await store.run(gc, 'DELETE FROM codes WHERE device_id = ?', [d.id]);
    }
    await store.run(gc, `UPDATE devices SET name = ?, owner_user_id = ?, app_version = ?, share_mode = COALESCE(?, share_mode), registered = 1, last_seen = ?,
      updated_at = ?, screen_control = ? WHERE id = ?`, [d.host.owner === user.id ? d.name : name, user.id, appVersion, shareMode, now, now, control ? 1 : 0, d.id]);
  });
  d = await byToken(gc, dev.id);
  if (d.host.shareMode === 'open' && !d.host.allowOpen) {
    await store.run(gc, "UPDATE devices SET share_mode = 'code' WHERE id = ?", [d.id]);
    d = await byToken(gc, dev.id);
  }
  if (first) await log.write(gc, 'remote_host_registered', { device: d, userId: user.id, details: { platform: 'android' } }, now);
  await changed(gc, [d.id]);
  return { host: hostAnswer(d), codeRequired: devices.connectMode(d) !== 'open' };
}

/** 1.4: { screen: { control: true } } — this app can carry input out (anything else: only watching). */
function screenControlOf(b) {
  return !!(b && b.screen && typeof b.screen === 'object' && b.screen.control === true);
}

/** host/state — the heartbeat → { shareMode, allowOpen, pending } */
async function heartbeat(gc, req, support, now = Date.now()) {
  const dev = appDevice(req);
  const d = await mine(gc, req.user, dev);
  if (!d.host.registered) throw fail('not_found');
  const b = bodyOf(req);
  if (devices.isLinux(d)) return heartbeatLinux(gc, req, d, dev, b, support, now);
  const rdpOn = b.rdp && typeof b.rdp === 'object' && typeof b.rdp.enabled === 'boolean' ? (b.rdp.enabled ? 1 : 0) : null;
  const osUser = b.osUser === undefined ? undefined : (clip(b.osUser, 100) || null);
  const wasOnline = d.host.online;
  // 1.4: a phone may say again whether its app can be controlled (an update from the Play build to the APK)
  const control = devices.isPhone(d) && b.screen && typeof b.screen === 'object' && typeof b.screen.control === 'boolean' ? (b.screen.control ? 1 : 0) : null;
  await store.run(gc, `UPDATE devices SET rdp_enabled = COALESCE(?, rdp_enabled), os_user = ${osUser === undefined ? 'os_user' : '?'}, last_seen = ?,
    config = ?, screen_control = COALESCE(?, screen_control) WHERE id = ?`, [rdpOn, ...(osUser === undefined ? [] : [osUser]), now,
    JSON.stringify(dev.vpnIp && !devices.isPhone(d) ? { ...d.config, host: dev.vpnIp } : d.config), control, d.id]);
  if (!wasOnline || (rdpOn != null && (rdpOn === 1) !== (d.host.rdpEnabled === true)) || (dev.vpnIp && !devices.isPhone(d) && dev.vpnIp !== d.config.host)
    || (control != null && (control === 1) !== d.host.screenControl)) await changed(gc, [d.id]);
  return { shareMode: d.host.shareMode, allowOpen: d.host.allowOpen, pending: await support.pendingFor(gc, d, now) };
}

/**
 * 1.6: the heartbeat of a Linux agent — tmux, the desktop server listening, the host key (pinned again when it changed),
 * the VPN address. Sharing more or less goes through host/register (the agent registers again).
 */
async function heartbeatLinux(gc, req, d, dev, b, support, now) {
  // 1.10: an agent with the root helper reports what is in force (the switch here or `share ssh` there: the last change
  // wins at the agent) — offered / user follow it; an older agent changes them only by registering again
  const rep = agentSshOf(b);
  const vpn = agentVpnOf(b);
  const vpnChanged = JSON.stringify([vpn && vpn.connected, vpn && vpn.problem]) !== JSON.stringify([d.config.agent_vpn && d.config.agent_vpn.connected, d.config.agent_vpn && d.config.agent_vpn.problem].map((v) => (v === undefined ? null : v)));
  let offered = d.host.sshOffered;
  let sshUser = d.host.sshUser;
  if (rep && b.ssh && typeof b.ssh.offered === 'boolean') {
    const u = typeof b.ssh.user === 'string' ? b.ssh.user : '';
    if (!b.ssh.offered) offered = false;
    else if (LINUX_USER_RE.test(u) && u !== 'root') { offered = true; sshUser = u; }
  }
  let x;
  try { x = linuxOf({ ...b, ssh: { ...(b.ssh || {}), offered, user: sshUser }, desktop: d.host.desktop ? { ...d.host.desktop, ...(b.desktop || {}), offered: true, kind: d.host.desktop.kind, protocol: d.host.desktop.protocol, port: d.host.desktop.port } : { offered: false } }); } catch (e) {
    if (e && e.code === 'host_key_invalid') throw e;
    x = null;
  }
  const tmux = x ? x.tmux : (d.host.tmuxVersion || null);
  const ready = x && x.desktop ? (x.desktop.ready ? 1 : 0) : (d.host.desktop && d.host.desktop.ready ? 1 : 0);
  const host = dev.vpnIp || d.config.host;
  const sshChanged = offered !== d.host.sshOffered || (offered && sshUser !== d.host.sshUser);
  const protocol = offered ? 'ssh' : (d.host.desktop ? d.host.desktop.protocol : d.protocol);
  const config = devices.configChange(d.config, { ...d.config, host, tmux_enabled: tmux != null, agent_vpn: vpn, ...(offered && !d.host.desktop ? { port: 22 } : {}), ...(rep ? { agent_report: { ...rep, at: now } } : {}) });
  await store.run(gc, `UPDATE devices SET last_seen = ?, tmux_version = ?, desktop_ready = ?, config = ${config.sql}, ssh_offered = ?, ssh_user = ?, protocol = ? WHERE id = ?`,
    [now, tmux, ready, ...config.params, offered ? 1 : 0, offered ? sshUser : d.host.sshUser, protocol, d.id]);
  if (x && x.hostKey) await pinHostKey(gc, d, x.hostKey, req.user.id, now);
  let d2 = await devices.get(gc, d.id);
  if (sshChanged) {
    // switched off at the computer or here: what ran over SSH ends; switched on with the device's key: its key
    if (d.host.sshOffered && !offered) await require('./support').endKind(gc, d2, 'ssh', 'switched_off', now);
    if (offered && !(d2.config.agent_ssh && coreV11(gc))) { await sshKeyFor(gc, d2, sshUser, d.host.sshUser); d2 = await devices.get(gc, d.id); }
  }
  if (rep) d2 = await reportCore(gc, d2, rep, now);
  const upNews = await updates.noted(gc, d2, updates.reportOf(b), now);
  if (upNews) d2 = await devices.get(gc, d.id);
  const up = await updates.answer(gc, d2, now);
  if (upNews || sshChanged || (vpnChanged && vpnNews(gc, d.id, now)) || !d.host.online || (d.host.desktop && (ready === 1) !== d.host.desktop.ready) || host !== d.config.host || (tmux != null) !== d.host.tmux) await changed(gc, [d.id]);
  return { shareMode: d.host.shareMode, allowOpen: d.host.allowOpen, pending: await support.pendingFor(gc, d2, now), ...(rep || d2.config.agent_ssh ? { ssh: await sshAnswer(gc, d2) } : {}), ...(up ? { update: up } : {}) };
}

/** host/share — "Ohne Code für Berechtigte" on or off. */
async function share(gc, req, now = Date.now()) {
  const dev = appDevice(req);
  const d = await mine(gc, req.user, dev);
  const mode = bodyOf(req).shareMode;
  if (mode !== 'code' && mode !== 'open') throw fail('invalid', { field: 'shareMode' });
  if (mode === 'open' && !d.host.allowOpen) throw fail('not_allowed');
  if (mode !== d.host.shareMode) {
    await store.run(gc, 'UPDATE devices SET share_mode = ?, updated_at = ? WHERE id = ?', [mode, now, d.id]);
    await log.write(gc, 'remote_share_changed', { device: d, userId: req.user.id, details: { shareMode: mode } }, now);
    await changed(gc, [d.id]);
  }
  return { shareMode: mode };
}

/** DELETE host — the switch is off: the PC stays in the list as "abgemeldet", its sessions end, its code goes. */
async function unregister(gc, req, support, now = Date.now()) {
  const dev = appDevice(req);
  const d = await mine(gc, req.user, dev);
  await retire(gc, d, support, 'switched_off', now);
  await log.write(gc, 'remote_host_removed', { device: d, userId: req.user.id }, now);
  await changed(gc, [d.id]);
  return { removed: true };
}

/** End everything of a PC (switched off, deleted by an administrator). */
async function retire(gc, d, support, reason, now = Date.now()) {
  await store.run(gc, "UPDATE devices SET registered = 0, share_mode = 'code', updated_at = ? WHERE id = ?", [now, d.id]);
  await store.run(gc, 'DELETE FROM codes WHERE device_id = ?', [d.id]);
  await support.endAll(gc, d, reason, now);
}

/** GET / PUT host/access — the owner decides who sees the PC (people and groups; never tokens). */
async function access(gc, req) {
  const dev = appDevice(req);
  const d = await mine(gc, req.user, dev);
  if (String(req.method || 'GET').toUpperCase() === 'PUT') {
    const b = bodyOf(req);
    if (!Array.isArray(b.users) || !Array.isArray(b.groups)) throw fail('invalid');
    const users = [];
    for (const id of [...new Set(b.users.map(posInt).filter(Boolean))].slice(0, 200)) {
      let u = null;
      try { u = await gc.users.get(id); } catch { u = null; }
      if (u) users.push(id);
    }
    if (!users.includes(req.user.id)) users.unshift(req.user.id);
    const groups = [...new Set(b.groups.map(posInt).filter(Boolean))].slice(0, 50);
    await store.tx(gc, async () => devices.setAccess(gc, d.id, { users, groups, tokens: [] }));
    await changed(gc, [d.id]);
  }
  const a = (await devices.accessLists(gc)).get(d.id) || devices.emptyAccess();
  return { access: { users: a.users, groups: a.groups } };
}

/** An administrator locks or allows "Ohne Code" for a PC (the admin page). */
async function setAllowOpen(gc, id, allow, now = Date.now()) {
  const d = await devices.need(gc, id);
  if (d.kind !== 'host') throw fail('invalid');
  if (typeof allow !== 'boolean') throw fail('invalid', { field: 'allowOpen' });
  await store.run(gc, `UPDATE devices SET allow_open = ?, share_mode = CASE WHEN ? = 0 THEN 'code' ELSE share_mode END, updated_at = ? WHERE id = ?`,
    [allow ? 1 : 0, allow ? 1 : 0, now, d.id]);
  if (!allow && d.host.shareMode === 'open') await log.write(gc, 'remote_share_changed', { device: d, details: { shareMode: 'code', by: 'admin' } }, now);
  await changed(gc, [d.id]);
}

module.exports = { setAgentSsh, agentSshOf, sshAnswer, reportCore, adopt, pinnedOf, appDevice, byToken, mine, register, registerLinux, linuxOf, heartbeat, share, unregister, retire, access, setAllowOpen, changed, stateOf, EDITIONS, RDP_PORT };
