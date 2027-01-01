'use strict';

// Devices — the targets of the former Remote Desktops with every setting
// (admin page "Geräte"). A device keeps its settings as one JSON value named
// like the columns of GateControl's rdp_routes, so a taken-over target
// connects exactly as before and the old app API (facade.js) answers in the
// old shape. Passwords and keys stay in GateControl's vault (gc.remote.vault):
// the plugin keeps the handle only.
//
// How a device is reached (access_mode):
//   internal / both   directly at host:port (a VPN address or the server's LAN)
//   external          at external_hostname:external_port (a public port forward)
//   gateway           through a home gateway: an L4 listener of the plugin
//                     (gc.remote.listener, key route-<id> / dev-<id>) that the
//                     gateway passes on to host:port in its home network.
//
// Since 1.1 a device is of a kind: `target` (made on the admin page or taken
// over) or `host` — a Windows PC the GateControl app registered with the switch
// "Remote Desktop erlauben" (server/hosts.js): its owner, the app installation,
// the state the app reports and how it is shared ("nur mit Code" / "ohne Code").
//
// 1.10 (gc.remote version 11): `credential` may be the reference 'gc:server' — the GateControl SSH key of the core
// („GateControl-Schlüssel“, server/corekey.js); the plugin never holds that key. A third kind `gateway` (source core) is
// a gateway with „Fernwartung per SSH“ (server/gateways.js): no address, no credential, opened through the core.

const store = require('./store');
const { fail, fromHost, clip, multiline, bool, iso, posInt } = require('./util');
const maintenance = require('./maintenance');

const PROTOCOLS = ['rdp', 'vnc', 'ssh', 'telnet'];
const DEFAULT_PORT = { rdp: 3389, vnc: 5900, ssh: 22, telnet: 23 };
const ACCESS_MODES = ['internal', 'external', 'both', 'gateway'];
const MAC_RE = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/;
const HOST_RE = /^[A-Za-z0-9.:_-]{1,253}$/;
// a tmux session name as GateControl's terminal accepts it (no ".", ":", quotes or spaces)
const TMUX_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const RECORDING = ['off', 'optional', 'always'];
const FIRST_OWN_ID = 100000;
// 1.10: the reference of the GateControl SSH key of the core (gc.remote version 11) — never a vault handle (those have no ":")
const CORE_REF = 'gc:server';
// a host without a heartbeat for three minutes (three missed host/state) is offline
const HOST_OFFLINE_MS = 180000;
const PHONE_OFFLINE_MS = 20 * 60000; // 1.3: a phone with the switch on — its app reports at least every 15 minutes

// field → rule. 'bool', 'text:<max>', 'lines:<max>', 'port', 'int:<min>:<max>', 'id', [enum], 'tags', 'mac', 'host'
// the keymaps of guacd 1.6 that GateControl (gc.remote version 10) takes as options.keyboard_layout
const KEYBOARD_LAYOUTS = Object.freeze(['en-us-qwerty', 'en-gb-qwerty', 'de-de-qwertz', 'de-ch-qwertz', 'fr-fr-azerty', 'fr-be-azerty', 'fr-ch-qwertz', 'it-it-qwerty', 'es-es-qwerty', 'pt-br-qwerty', 'sv-se-qwerty', 'da-dk-qwerty', 'no-no-qwerty', 'hu-hu-qwertz', 'cs-cz-qwertz', 'pl-pl-qwerty', 'ja-jp-qwerty', 'tr-tr-qwerty']);

const FIELDS = Object.freeze({
  description: 'lines:500',
  host: 'host',
  port: 'port',
  access_mode: ACCESS_MODES,
  external_hostname: 'host',
  external_port: 'port',
  gateway_host: 'host',            // a Microsoft Remote Desktop Gateway (RD Gateway) for the apps
  gateway_port: 'port',
  gateway_peer_id: 'id',
  gateway_pool_id: 'id',
  gateway_listen_port: 'port',
  credential_mode: ['none', 'user_only', 'full'],
  domain: 'text:256',
  resolution_mode: ['fullscreen', 'fixed', 'dynamic'],
  resolution_width: 'int:1:7680',
  resolution_height: 'int:1:7680',
  multi_monitor: 'bool',
  color_depth: [8, 15, 16, 24, 32],
  redirect_clipboard: 'bool',
  redirect_printers: 'bool',
  redirect_drives: 'bool',
  redirect_usb: 'bool',
  redirect_smartcard: 'bool',
  audio_mode: ['local', 'remote', 'off'],
  network_profile: ['lan', 'broadband', 'modem', 'auto'],
  nla_enabled: 'bool',
  disable_wallpaper: 'bool',
  disable_themes: 'bool',
  disable_animations: 'bool',
  bandwidth_limit: 'int:0:10000000',
  session_timeout: 'int:0:100000',
  admin_session: 'bool',
  remote_app: 'text:256',
  start_program: 'text:512',
  wol_enabled: 'bool',
  wol_mac_address: 'mac',
  maintenance_enabled: 'bool',
  maintenance_schedule: 'lines:1000',
  credential_rotation_enabled: 'bool',
  credential_rotation_days: 'int:1:3650',
  tags: 'tags',
  notes: 'lines:2000',
  health_check_enabled: 'bool',
  browser_enabled: 'bool',
  browser_clipboard: 'bool',
  rdp_disable_audio: 'bool',
  // 1.2 (gc.remote version 3): SSH in GateControl's own terminal with tmux, recordings
  ssh_engine: ['term', 'guac'],    // term: the terminal of GateControl (xterm.js / the apps' native one) · guac: Guacamole as before
  tmux_enabled: 'bool',            // the terminal runs `tmux new -A -s <name>`: the session survives a lost connection
  tmux_name: 'tmux',               // default: gc-<short name of the device>
  recording: ['off', 'optional', 'always'],
  // 1.9.1 (gc.remote version 10): the keyboard layout of the PC (guacd server-layout); auto: the language of the browser
  keyboard_layout: ['auto', ...KEYBOARD_LAYOUTS],
  // 1.10: „Vor jeder Sitzung bestätigen“ — the page asks once more before every session of this device (default off)
  confirm_session: 'bool',
});

// kept from the take-over and given back to the old apps, but not changed on the page in version 1
const KEPT = ['gateway_l4_route_id', 'credential_rotation_last', 'sharing_enabled', 'sharing_mode', 'sharing_require_consent', 'screenshot_enabled',
  'browser_enable_sftp', 'sftp_host', 'sftp_port', 'sftp_username', 'sftp_disable_download', 'sftp_disable_upload', 'browser_enable_audio', 'audio_servername'];

const BOOLS = Object.keys(FIELDS).filter((k) => FIELDS[k] === 'bool').concat(['sharing_enabled', 'sharing_require_consent', 'screenshot_enabled',
  'browser_enable_sftp', 'sftp_disable_download', 'sftp_disable_upload', 'browser_enable_audio']);

const DEFAULTS = Object.freeze({
  description: null, host: '', port: 3389, access_mode: 'internal', external_hostname: null, external_port: null,
  gateway_host: null, gateway_port: null, gateway_peer_id: null, gateway_pool_id: null, gateway_listen_port: null,
  credential_mode: 'full', domain: null, resolution_mode: 'fullscreen', resolution_width: null, resolution_height: null,
  multi_monitor: false, color_depth: 32, redirect_clipboard: true, redirect_printers: false, redirect_drives: false, redirect_usb: false,
  redirect_smartcard: false, audio_mode: 'local', network_profile: 'auto', nla_enabled: true, disable_wallpaper: false, disable_themes: false,
  disable_animations: false, bandwidth_limit: null, session_timeout: null, admin_session: false, remote_app: null, start_program: null,
  wol_enabled: false, wol_mac_address: null, maintenance_enabled: false, maintenance_schedule: null, credential_rotation_enabled: false,
  credential_rotation_days: null, credential_rotation_last: null, tags: [], notes: null, health_check_enabled: true, browser_enabled: false,
  browser_clipboard: false, rdp_disable_audio: false,
  ssh_engine: 'term', tmux_enabled: true, tmux_name: null, recording: 'off', keyboard_layout: 'auto', confirm_session: false,
});

function parseJson(s, fb) { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : fb; } catch { return fb; } }

/** One field of a patch, checked → the value to store (null clears). */
function checkField(k, v) {
  const rule = FIELDS[k];
  if (v === null || v === '') return rule === 'bool' ? false : (rule === 'tags' ? [] : null);
  if (rule === 'bool') { if (typeof v !== 'boolean') throw fail('invalid', { field: k }); return v; }
  if (Array.isArray(rule)) { if (!rule.includes(v)) throw fail('invalid', { field: k }); return v; }
  if (rule === 'port') { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 65535) throw fail('invalid', { field: k }); return n; }
  if (rule === 'id') { const n = posInt(v); if (!n) throw fail('invalid', { field: k }); return n; }
  if (rule === 'mac') { const s = String(v).trim(); if (!MAC_RE.test(s)) throw fail('invalid', { field: k }); return s.toUpperCase().replace(/-/g, ':'); }
  if (rule === 'host') { const s = String(v).trim(); if (!HOST_RE.test(s)) throw fail('invalid', { field: k }); return s; }
  if (rule === 'tmux') { const s = String(v).trim(); if (!TMUX_RE.test(s)) throw fail('invalid', { field: k }); return s; }
  if (rule === 'tags') {
    if (!Array.isArray(v) || v.length > 20) throw fail('invalid', { field: k });
    return [...new Set(v.map((x) => clip(x, 40)).filter(Boolean))];
  }
  const [kind, a, b] = rule.split(':');
  if (kind === 'int') { const n = Number(v); if (!Number.isInteger(n) || n < +a || n > +b) throw fail('invalid', { field: k }); return n; }
  if (kind === 'text') { if (typeof v !== 'string') throw fail('invalid', { field: k }); return clip(v, +a) || null; }
  if (kind === 'lines') { if (typeof v !== 'string') throw fail('invalid', { field: k }); return multiline(v, +a) || null; }
  throw fail('invalid', { field: k });
}

/** Rules across fields (the ones of rdp_routes' validation). */
function checkWhole(d) {
  const c = d.config;
  if (!d.name) throw fail('invalid', { field: 'name' });
  // a device that only shares its screen has no address: it connects to GateControl's relay itself
  if (!c.host && !(d.kind === 'host' && d.protocol === 'screen')) throw fail('invalid', { field: 'host' });
  if (c.access_mode === 'gateway' && !c.gateway_peer_id && !c.gateway_pool_id) throw fail('invalid', { field: 'gateway_peer_id' });
  if ((c.access_mode === 'external' || c.access_mode === 'both') && !c.external_hostname) throw fail('invalid', { field: 'external_hostname' });
  if (c.wol_enabled && (d.protocol === 'ssh' || d.protocol === 'telnet')) throw fail('invalid', { field: 'wol_enabled' });
  if (c.wol_enabled && !c.wol_mac_address) throw fail('invalid', { field: 'wol_mac_address' });
  if (c.maintenance_enabled) {
    const p = maintenance.parse(c.maintenance_schedule);
    if (!p.windows.length || p.errors.length) throw fail('invalid', { field: 'maintenance_schedule', lines: p.errors.slice(0, 5) });
  }
  if (c.resolution_mode === 'fixed' && (!c.resolution_width || !c.resolution_height)) throw fail('invalid', { field: 'resolution_width' });
}

/** The state of a registered PC (kind host) — null for a target. */
function hostOf(r, now = Date.now()) {
  if (r.kind !== 'host') return null;
  const registered = bool(r.registered);
  // a phone (1.3) reports less often than a PC: Android lets an app in the background wake up rarely
  const offlineMs = r.platform === 'android' ? PHONE_OFFLINE_MS : HOST_OFFLINE_MS;
  const online = registered && Number.isFinite(r.last_seen) && now - r.last_seen < offlineMs;
  return {
    owner: r.owner_user_id || null, tokenDeviceId: r.token_device_id || null, platform: r.platform || 'windows', edition: r.edition || null,
    rdpAvailable: r.rdp_available == null ? null : bool(r.rdp_available), rdpEnabled: r.rdp_enabled == null ? null : bool(r.rdp_enabled),
    shareMode: r.share_mode === 'open' ? 'open' : 'code', allowOpen: r.allow_open == null ? true : bool(r.allow_open), registered, online,
    lastSeen: r.last_seen || null, osUser: r.os_user || null, appVersion: r.app_version || null,
    // 1.4: the app of a phone can carry input out (GitHub build); whether the person allows it is asked every time
    screenControl: r.screen_control === 1,
    // 1.5: a PC — "Bildschirm teilen" on (a phone always shares its screen), "Remote Desktop erlauben" on (NULL: apps before 1.5)
    screenView: r.platform === 'android' ? true : r.screen_view === 1,
    rdpOffered: r.platform === 'android' || r.platform === 'linux' ? false : r.rdp_offered !== 0,
    // 1.6: a Linux device (the agent): SSH with GateControl's key, tmux, the host key, the desktop server it found
    ...(r.platform === 'linux' ? {
      sshOffered: r.ssh_offered === 1, sshUser: r.ssh_user || null, tmux: r.tmux_version != null, tmuxVersion: r.tmux_version || null,
      hostKey: r.host_key_sha256 ? { alg: r.host_key_alg || null, sha256: r.host_key_sha256 } : null,
      desktop: r.desktop_protocol ? { kind: r.desktop_kind || null, protocol: r.desktop_protocol, port: r.desktop_port || null, ready: r.desktop_ready === 1 } : null,
      osId: r.os_id || null,
    } : {}),
  };
}

/** 1.6: a Linux device of the agent. */
function isLinux(d) {
  return !!(d && d.host && d.host.platform === 'linux');
}

/** 1.6: does this Linux device share SSH / a desktop now? */
function sshOffered(d) {
  return isLinux(d) && d.host.registered && d.host.sshOffered === true;
}
function desktopOffered(d) {
  return isLinux(d) && d.host.registered && !!d.host.desktop;
}

/** A phone that shares its screen (1.3, GateControl's relay) — not a PC with Remote Desktop. */
function isPhone(d) {
  return !!(d && d.host && d.host.platform === 'android');
}

/**
 * 1.4: may a helper ask this phone for "Ansehen und steuern"? Its app can carry input out (screen.control of
 * host/register — the GitHub build) and GateControl's relay knows control (gc.remote version 5). The person at the
 * phone still decides for every request.
 */
function phoneCanControl(gc, d) {
  return isPhone(d) && screenCanControl(gc, d);
}

/** 1.5: does this device share its screen now — a phone, or a PC with "Bildschirm teilen" on? */
function screenOffered(d) {
  return !!(d && d.host && d.host.registered && d.host.screenView === true && (isPhone(d) || d.host.platform === 'windows'));
}

/** 1.5: does this PC offer Remote Desktop ("Remote Desktop erlauben" on, an edition that can)? */
function rdpOffered(d) {
  return !!(d && d.host && !isPhone(d) && !isLinux(d) && d.protocol === 'rdp' && d.host.rdpOffered !== false && d.host.rdpAvailable !== false);
}

/**
 * 1.4/1.5: may a helper ask for "Ansehen und steuern" of the screen? Its app can carry input out (screen.control — the
 * GitHub build of the phone app, the Windows app) and GateControl's relay knows control (gc.remote version 5). The person
 * at the device still decides for every request.
 */
function screenCanControl(gc, d) {
  return screenOffered(d) && d.host.screenControl === true && !!(gc && gc.remote && gc.remote.version >= 5);
}

/** How a person connects to a PC now: 'open' (no code, no question) only when the owner switched it on and the admin allows it. */
function connectMode(d) {
  if (!d || !d.host) return null;
  return d.host.shareMode === 'open' && d.host.allowOpen ? 'open' : 'code';
}

/**
 * 1.11: the agent reports over the public address, so it is „online“ even while its tunnel is missing (`vpn` of its report,
 * gatecontrol-agent 1.1.1; an older one says nothing → null). A tunnel that was just set up is no trouble yet.
 */
function vpnOf(d) {
  const v = isLinux(d) ? d.config.agent_vpn : null;
  return v && typeof v === 'object' ? { connected: v.connected === true, down: v.connected !== true && v.problem !== 'connecting', problem: v.problem || null, lastHandshake: v.lastHandshake || null } : null;
}
const vpnDown = (d) => !!(d.host.online && (vpnOf(d) || {}).down);

/** Can a session reach the PC at all (switch on, Remote Desktop on in Windows or 1.5 the screen shared, the app reports)? */
function hostReady(d) {
  if (isLinux(d)) return !!(d.host.registered && d.host.online && !vpnDown(d) && (sshOffered(d) || (desktopOffered(d) && d.host.desktop.ready)));
  return !!(d && d.host && d.host.registered && (d.host.rdpEnabled !== false || screenOffered(d)) && d.host.online);
}

/** What was read: write() stores only what differs from it (somebody else may have saved meanwhile). */
const READ = Symbol('read');
const COLUMNS = { name: 'name', protocol: 'protocol', enabled: 'enabled', source: 'source', credential: 'credential', sftpCredential: 'sftp_credential',
  credentialUnreadable: 'credential_unreadable', listener: 'listener', listenerError: 'listener_error' };
const plain = (d) => ({ ...Object.fromEntries(Object.keys(COLUMNS).map((k) => [k, typeof d[k] === 'boolean' ? (d[k] ? 1 : 0) : (d[k] || null)])),
  config: Object.fromEntries(Object.entries(d.config).filter(([, v]) => v !== undefined).map(([k, v]) => [k, JSON.stringify(v)])) });

/**
 * SQL that changes only these settings of the config as it stands in the database now: { sql, params }, to be used as
 * "config = <sql>". before / next: whole configs. Two changes at the same time both stay.
 */
function configChange(before, next) {
  const [a, b] = [before, next].map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined).map(([k, v]) => [k, JSON.stringify(v)])));
  let sql = "CASE WHEN json_valid(config) THEN config ELSE '{}' END";
  const params = [];
  const path = (k) => '$."' + k + '"';
  // a few at a time: SQLite limits the arguments of a function
  const set = Object.keys(b).filter((k) => a[k] !== b[k]);
  for (let i = 0; i < set.length; i += 20) {
    const part = set.slice(i, i + 20);
    sql = `json_set(${sql}${', ?, json(?)'.repeat(part.length)})`;
    for (const k of part) params.push(path(k), b[k]);
  }
  for (const k of Object.keys(a)) if (!(k in b)) { sql = `json_remove(${sql}, ?)`; params.push(path(k)); }
  return { sql, params, keys: set.concat(Object.keys(a).filter((k) => !(k in b))) };
}

function fromRow(r) {
  if (!r) return null;
  const host = hostOf(r);
  const config = { ...DEFAULTS, ...parseJson(r.config, {}) };
  for (const k of BOOLS) if (k in config) config[k] = bool(config[k]);
  if (!Array.isArray(config.tags)) config.tags = [];
  const d = {
    id: r.id, name: r.name, protocol: PROTOCOLS.includes(r.protocol) || (host && r.protocol === 'screen') ? r.protocol : 'rdp', enabled: bool(r.enabled), source: r.source,
    config, credential: r.credential || null, sftpCredential: r.sftp_credential || null, credentialUnreadable: bool(r.credential_unreadable),
    listener: r.listener || null, listenerError: r.listener_error || null, kind: host ? 'host' : (r.kind === 'gateway' ? 'gateway' : 'target'), host,
    // 1.10: a gateway with „Fernwartung per SSH“ — what GateControl reported last (gc.remote.gatewaySsh.list)
    corePeerId: r.core_peer_id || null, gateway: r.kind === 'gateway' ? gatewayOf(config) : null,
    // a PC: online is what its app reports (3389 is closed between sessions, a check would always fail)
    status: host ? { online: host.online, responseTime: null, lastCheck: host.lastSeen }
      : (r.kind === 'gateway' ? { online: config.gw && typeof config.gw.online === 'boolean' ? config.gw.online : null, responseTime: null, lastCheck: r.last_check || null }
        : { online: r.online == null ? null : bool(r.online), responseTime: r.response_time == null ? null : r.response_time, lastCheck: r.last_check || null }),
    createdAt: r.created_at, updatedAt: r.updated_at,
    // 1.14: counts new addresses and logins (recheck.js)
    way: r.way || 0,
  };
  d[READ] = plain(d);
  return d;
}

/** 1.10: the state of a gateway device as GateControl reported it (config.gw). */
function gatewayOf(config) {
  const g = config && config.gw && typeof config.gw === 'object' ? config.gw : {};
  return { mode: g.mode || null, platform: g.platform || null, user: g.user || null, online: typeof g.online === 'boolean' ? g.online : null, setup: g.setup || 'ok',
    canOpen: g.canOpen === true, keyState: g.keyState || null, lastSession: g.lastSession || null };
}

async function get(gc, id) {
  const n = posInt(id);
  if (!n) return null;
  return fromRow(await store.one(gc, 'SELECT * FROM devices WHERE id = ?', [n]));
}

async function need(gc, id) {
  const d = await get(gc, id);
  if (!d) throw fail('not_found');
  return d;
}

/** Every device — 1.10: without the gateways of GateControl (kind gateway) unless o.gateways (only the admin list wants them). */
async function all(gc, o = {}) {
  const where = o.gateways ? '' : "WHERE kind != 'gateway' ";
  return (await store.all(gc, `SELECT * FROM devices ${where}ORDER BY name COLLATE NOCASE, id`)).map(fromRow);
}

/** The access lists of all devices: Map id → { users, groups, tokens } */
async function accessLists(gc) {
  const out = new Map();
  for (const r of await store.all(gc, 'SELECT device_id, kind, principal_id FROM device_access ORDER BY principal_id')) {
    if (!out.has(r.device_id)) out.set(r.device_id, { users: [], groups: [], tokens: [] });
    const e = out.get(r.device_id);
    (r.kind === 'user' ? e.users : r.kind === 'group' ? e.groups : e.tokens).push(r.principal_id);
  }
  return out;
}

const emptyAccess = () => ({ users: [], groups: [], tokens: [] });

/** How an SSH device connects: 'term' (GateControl's terminal, gc.remote version 3) or 'guac'; null for other protocols. */
function engineOf(d, gc) {
  if (!d || d.protocol !== 'ssh') return null;
  const v3 = !gc || !!(gc.remote && gc.remote.version >= 3);
  return d.config.ssh_engine === 'term' && v3 ? 'term' : 'guac';
}

/** The tmux session of a device in the terminal: its own name or gc-<short name>; null with tmux off or another engine. */
function tmuxOf(d) {
  if (!d || d.protocol !== 'ssh' || d.config.ssh_engine !== 'term' || !d.config.tmux_enabled) return null;
  if (d.config.tmux_name && TMUX_RE.test(d.config.tmux_name)) return d.config.tmux_name;
  const slug = String(d.name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 29);
  return 'gc-' + (slug || String(d.id));
}

/** Where gc.remote reaches the device: { id, name, host, port } | { id, name, listener } (+ mac) */
function targetOf(d) {
  const c = d.config;
  const t = { id: 'dev-' + d.id, name: d.name.slice(0, 120) };
  if (c.access_mode === 'gateway') t.listener = d.listener || listenerKey(d);
  else if (c.access_mode === 'external') { t.host = c.external_hostname; t.port = c.external_port || c.port; } else { t.host = c.host; t.port = c.port; }
  if (c.wol_enabled && c.wol_mac_address) t.mac = c.wol_mac_address;
  return t;
}

/** A taken-over gateway target keeps the key of its route (the L4 port is reused). */
function listenerKey(d) {
  return d.listener || (d.source === 'import' ? 'route-' + d.id : 'dev-' + d.id);
}

/** The vault metadata of every handle → Map handle → metadata */
async function vaultInfo(gc) {
  const m = new Map();
  try { for (const v of (await gc.remote.vault.list()) || []) m.set(v.handle, v); } catch (e) { gc.log.debug('vault list failed', (e && e.code) || 'error'); }
  return m;
}

function credentialView(d, vault) {
  // 1.10: the GateControl SSH key of the core — a reference, nothing in the plugin's vault
  if (d.credential === CORE_REF) return { set: true, core: true, has: { username: true, password: false, domain: false, privateKey: true, passphrase: false }, readable: true, updatedAt: null };
  const v = d.credential ? vault.get(d.credential) : null;
  const has = v ? v.has : { username: false, password: false, domain: false, privateKey: false, passphrase: false };
  return { set: !!v, has, readable: v ? v.readable !== false && !d.credentialUnreadable : !d.credentialUnreadable, updatedAt: v ? v.updatedAt : null };
}

function rotationDue(d, now = Date.now()) {
  const c = d.config;
  if (!c.credential_rotation_enabled || !c.credential_rotation_days) return false;
  const last = Date.parse(c.credential_rotation_last || '') || d.createdAt;
  return now - last >= c.credential_rotation_days * 86400000;
}

/**
 * 1.8: how the device is reached, in one word for the cards, the table and the filter: home (through a home gateway), vpn
 * (a VPN address or a PC / phone of the app), agent (a Linux device of the agent), net (a public port forward or the
 * internet), server (the server's own network). `net` = { subnet, peers } of gc.remote.candidates when known.
 */
function wayKind(d, net) {
  // 1.10: a gateway of GateControl („Fernwartung per SSH“)
  if (d.kind === 'gateway') return 'gateway';
  if (d.host) return d.host.platform === 'linux' ? 'agent' : 'vpn';
  const c = d.config;
  if (c.access_mode === 'gateway') return 'home';
  if (c.access_mode === 'external' || c.access_mode === 'both') return 'net';
  const way = require('./way');
  const h = String(c.host || '');
  if (net && ((net.peers && net.peers.has(h)) || (net.subnet && way.inCidr(h, net.subnet)))) return 'vpn';
  if (!net && /^10\.8\.\d{1,3}\.\d{1,3}$/.test(h)) return 'vpn';
  return way.isPrivate(h) ? 'server' : 'net';
}

/**
 * 1.8: how GateControl signs in: password | gc_key (GateControl's key, made here or set up with the password) | own_key
 * (a private key pasted) | agent (a Linux device: the agent's key) | code (a PC or phone: only with code or „ohne Code“) |
 * failed (the last terminal login was refused, after the key was set up) | null (nothing stored).
 */
function authKind(d, vault) {
  if (d.kind === 'gateway') return 'gateway';
  // 1.10: the GateControl SSH key of the core (a device made here or a Linux device of the agent)
  if (d.host) return d.host.platform === 'linux' ? (d.credential === CORE_REF ? 'core_key' : 'agent') : 'code';
  const f = d.config.last_auth_failed;
  const keyAt = d.config.key && Date.parse(d.config.key.installedAt || '');
  if (f && f.at && !(keyAt && keyAt >= Date.parse(f.at))) return 'failed';
  if (d.credential === CORE_REF) return 'core_key';
  const v = d.credential && vault ? vault.get(d.credential) : null;
  if (!v) return null;
  if (v.has && v.has.privateKey) return v.publicKey ? 'gc_key' : 'own_key';
  if (v.has && v.has.password) return 'password';
  return null;
}

/** A device for the admin page: every setting, never a secret. 1.8: way, auth, the last refused login, GateControl's key set up. */
function adminView(d, access, vault, now = Date.now(), net = null) {
  const a = access || emptyAccess();
  const f = d.config.last_auth_failed;
  return {
    way: wayKind(d, net), auth: authKind(d, vault), lastAuthFailed: f && f.at ? { at: f.at, userId: f.userId || null, username: f.username || null } : null,
    key: d.config.key ? { ...d.config.key } : null,
    id: d.id, name: d.name, protocol: d.protocol, enabled: d.enabled, source: d.source, config: d.config,
    credential: credentialView(d, vault), access: { users: a.users, groups: a.groups, tokens: a.tokens, open: !a.users.length && !a.groups.length && !a.tokens.length },
    listener: d.listener, listenerError: d.listenerError, status: { ...d.status, lastCheck: iso(d.status.lastCheck) },
    maintenance: maintenance.inWindow(d.config, new Date(now)), rotationDue: rotationDue(d, now),
    kind: d.kind, host: d.host ? hostView(d) : null, gateway: d.gateway ? { ...d.gateway, peerId: d.corePeerId } : null,
    createdAt: iso(d.createdAt), updatedAt: iso(d.updatedAt),
  };
}

/** The state of a PC for the pages (never the app's token). */
function hostView(d) {
  const h = d.host;
  return { owner: h.owner, platform: h.platform, edition: h.edition, rdpAvailable: h.rdpAvailable, rdpEnabled: h.rdpEnabled, shareMode: h.shareMode, allowOpen: h.allowOpen,
    connect: connectMode(d), registered: h.registered, online: h.online, lastSeen: iso(h.lastSeen), osUser: h.osUser, appVersion: h.appVersion,
    ...(h.platform === 'android' ? { screenControl: h.screenControl } : {}),
    // 1.5: the two switches of a PC
    ...(h.platform === 'windows' ? { screenView: h.screenView, screenControl: h.screenControl, rdpOffered: h.rdpOffered } : {}),
    // 1.6: a Linux device
    ...(h.platform === 'linux' ? { ssh: { offered: h.sshOffered, user: h.sshUser, tmux: h.tmux, tmuxVersion: h.tmuxVersion }, hostKey: h.hostKey, desktop: h.desktop, osId: h.osId, vpn: vpnOf(d) } : {}) };
}

const START = Date.UTC(2020, 0, 1);
const CLOCK_MAX = 1000000000; // whatever the clock says: the Linux agent takes numbers up to 2^30
// the last one given out: several devices made at once are not stored yet when the next one asks
const given = new WeakMap(); // gc.db → number
/**
 * The next id of a device made in the plugin (≥ 100000, never one of GateControl's rdp_routes) — given once (1.16.1): above every one
 * there is, every one that was removed (migration 013) and the seconds since 2020. The last one holds after a backup was put in, too:
 * then the database does not know what it had given out since.
 */
async function nextId(gc) {
  const r = await store.one(gc, "SELECT MAX(COALESCE((SELECT MAX(id) FROM devices), 0), COALESCE((SELECT n FROM numbers WHERE name = 'devices'), 0)) AS m");
  const id = Math.max(((r && r.m) || 0) + 1, (given.get(gc.db) || 0) + 1, FIRST_OWN_ID, Math.min(CLOCK_MAX, Math.floor((Date.now() - START) / 1000) || 0));
  given.set(gc.db, id);
  return id;
}

/** Apply a patch from the admin page onto a device (new: d = null) → the device to store. */
function applyPatch(d, b) {
  // 1.7: a new device connects in the browser unless the page says otherwise (an old one keeps its value)
  const next = d ? { ...d, config: { ...d.config } } : { id: null, name: '', protocol: 'rdp', enabled: true, source: 'plugin', config: { ...DEFAULTS, browser_enabled: true }, credential: null };
  if (b.name !== undefined) next.name = clip(b.name, 100);
  if (b.protocol !== undefined) {
    if (!PROTOCOLS.includes(b.protocol)) throw fail('invalid', { field: 'protocol' });
    if (!d && (!b.config || b.config.port === undefined)) next.config.port = DEFAULT_PORT[b.protocol];
    next.protocol = b.protocol;
  }
  if (b.enabled !== undefined) { if (typeof b.enabled !== 'boolean') throw fail('invalid', { field: 'enabled' }); next.enabled = b.enabled; if (b.enabled) delete next.config.assistant_closed; }
  const c = b.config && typeof b.config === 'object' && !Array.isArray(b.config) ? b.config : {};
  for (const [k, v] of Object.entries(c)) {
    if (!(k in FIELDS)) throw fail('invalid', { field: k });
    next.config[k] = checkField(k, v);
  }
  // a gateway or a failover pool of gateways, never both
  if (next.config.gateway_peer_id && next.config.gateway_pool_id) throw fail('invalid', { field: 'gateway_pool_id' });
  checkWhole(next);
  return next;
}

/** Credentials of the page: { username, password, privateKey, passphrase } — undefined keeps, '' clears. */
function credentialPatch(b, domain) {
  const x = b && typeof b === 'object' ? b : null;
  if (!x) return null;
  const out = {};
  for (const k of ['username', 'password', 'privateKey', 'passphrase']) {
    if (x[k] === undefined) continue;
    if (x[k] !== null && typeof x[k] !== 'string') throw fail('invalid', { field: 'credentials.' + k });
    const max = k === 'privateKey' ? 16384 : 1024;
    if (typeof x[k] === 'string' && x[k].length > max) throw fail('invalid', { field: 'credentials.' + k });
    out[k] = x[k] === '' ? null : x[k];
  }
  out.domain = domain || null;
  return out;
}

/**
 * The listener of a gateway device is made / changed / removed with the device. 1.7: without a port on the server
 * GateControl with gc.remote version 7 picks one itself (listenPort 'auto', internal only); older ones take the port
 * of the device as before.
 */
async function syncListener(gc, d, before) {
  const c = d.config;
  if (c.access_mode === 'gateway') {
    const key = listenerKey(d);
    const auto = !c.gateway_listen_port && !!(gc.remote && gc.remote.version >= 7);
    try {
      const l = await gc.remote.listener({ key, gateway: c.gateway_pool_id ? { poolId: c.gateway_pool_id } : { peerId: c.gateway_peer_id }, host: c.host, port: c.port, listenPort: c.gateway_listen_port || (auto ? 'auto' : c.port) });
      return { listener: l.key, error: null, listenPort: l.listenPort };
    } catch (e) {
      const err = fromHost(e, 'listener_failed');
      if (e && e.suggestedPort) err.extra = { ...(err.extra || {}), suggestedPort: e.suggestedPort };
      throw err;
    }
  }
  if (before && before.listener) {
    try { await gc.remote.listener.remove(before.listener); } catch (e) { gc.log.warn('listener not removed', (e && e.code) || 'error'); }
  }
  return { listener: null, error: null };
}

// a change of one of them leads somewhere else
const WAY = ['host', 'port', 'access_mode', 'external_hostname', 'external_port', 'gateway_peer_id', 'gateway_pool_id', 'gateway_listen_port'];

/**
 * Store a device. One that was read: only what changed since, on what stands there now — an older state never comes back
 * with it. login: the login behind the same vault entry is a new one. replace: a device with this id may be there
 * and becomes this one (legacy.js only).
 */
async function write(gc, d, now = Date.now(), { login = false, replace = false } = {}) {
  const was = d[READ];
  if (was) {
    const is = plain(d);
    const config = configChange(Object.fromEntries(Object.entries(was.config).map(([k, v]) => [k, JSON.parse(v)])), d.config);
    const cols = Object.keys(COLUMNS).filter((k) => was[k] !== is[k]);
    const way = login || was.credential !== is.credential || config.keys.some((k) => WAY.includes(k));
    await store.run(gc, `UPDATE devices SET ${cols.map((k) => COLUMNS[k] + ' = ?, ').join('')}${config.keys.length ? `config = ${config.sql}, ` : ''}${way ? 'way = way + 1, ' : ''}updated_at = ? WHERE id = ?`,
      [...cols.map((k) => is[k]), ...(config.keys.length ? config.params : []), now, d.id]);
    return;
  }
  await store.run(gc, `INSERT INTO devices (id, name, protocol, enabled, source, config, credential, sftp_credential, credential_unreadable, listener, listener_error, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)${replace ? `
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, protocol = excluded.protocol, enabled = excluded.enabled, source = excluded.source, config = excluded.config,
      credential = excluded.credential, sftp_credential = excluded.sftp_credential, credential_unreadable = excluded.credential_unreadable,
      listener = excluded.listener, listener_error = excluded.listener_error, updated_at = excluded.updated_at` : ''}`,
  [d.id, d.name, d.protocol, d.enabled ? 1 : 0, d.source || 'plugin', JSON.stringify(d.config), d.credential || null, d.sftpCredential || null,
    d.credentialUnreadable ? 1 : 0, d.listener || null, d.listenerError || null, d.createdAt || now, now]);
}

/** Who may reach the device: { users: [ids], groups: [ids], tokens?: [ids] } (tokens stay unless given). Inside store.tx: two
 *  lists stored at the same time must not mix. */
async function setAccess(gc, id, a) {
  const users = Array.isArray(a.users) ? [...new Set(a.users.map(posInt).filter(Boolean))].slice(0, 2000) : null;
  const groups = Array.isArray(a.groups) ? [...new Set(a.groups.map(posInt).filter(Boolean))].slice(0, 500) : null;
  const tokens = Array.isArray(a.tokens) ? [...new Set(a.tokens.map(posInt).filter(Boolean))].slice(0, 2000) : null;
  for (const [kind, list] of [['user', users], ['group', groups], ['token', tokens]]) {
    if (!list) continue;
    await store.run(gc, 'DELETE FROM device_access WHERE device_id = ? AND kind = ?', [id, kind]);
    for (const p of list) await store.run(gc, 'INSERT OR IGNORE INTO device_access (device_id, kind, principal_id) VALUES (?, ?, ?)', [id, kind, p]);
  }
}

// the way to a device of an app or agent comes from it
const REPORTED = ['host', 'port', 'access_mode', 'external_hostname', 'external_port', 'gateway_peer_id', 'gateway_pool_id', 'gateway_listen_port', 'wol_enabled', 'wol_mac_address'];
function withoutReported(b) {
  const out = { ...b };
  delete out.protocol;
  if (b.config && typeof b.config === 'object' && !Array.isArray(b.config)) out.config = Object.fromEntries(Object.entries(b.config).filter(([k]) => !REPORTED.includes(k)));
  return out;
}

/** Create or change a device from the admin page → the admin view. */
async function save(gc, id, b, now = Date.now()) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw fail('invalid');
  const before = id ? await need(gc, id) : null;
  // 1.10: a gateway of GateControl is kept by the core (name, way, key); only who may use it changes here (access)
  if (before && before.kind === 'gateway') throw fail('gateway_managed');
  // what the app or agent reports is not the page's to change (nor to check: a phone has no address, port or protocol of the list)
  const next = before && before.kind === 'host' ? applyPatch(before, withoutReported(b)) : applyPatch(before, b);
  if (before && before.kind === 'host') {
    // a PC: where it is reached comes from its app (host/register), never from the page; a phone stays a screen (1.3);
    // 1.6: a Linux device keeps what its agent offers
    next.protocol = before.protocol === 'screen' || isLinux(before) ? before.protocol : 'rdp';
    for (const k of REPORTED) next.config[k] = before.config[k];
  }
  if (!before) { next.id = await nextId(gc); next.createdAt = now; }
  // credentials → the vault (a handle per device)
  const cred = credentialPatch(b.credentials, next.config.domain);
  // 1.10: a device on the GateControl SSH key that gets a password or a key of its own: the core's line goes first
  // (logged in with the core's key; same comment gatecontrol:dev-<id>), then a vault entry of its own
  const fromCore = next.credential === CORE_REF && before && before.kind === 'target' && cred && Object.keys(cred).some((k) => k !== 'domain' && cred[k] != null);
  if (fromCore) {
    try { await gc.remote.removeKey(targetOf(before), { credential: CORE_REF }); } catch (e) { gc.log.info('core key line not removed', (e && e.code) || 'error'); }
    next.credential = null;
    if (next.config.key) delete next.config.key;
  }
  if (next.credential === CORE_REF) {
    // the core's key stays: nothing for the vault (clearing the fields does not touch it)
  } else if (cred && Object.keys(cred).some((k) => k !== 'domain')) {
    try {
      const v = await gc.remote.vault.put({ ...cred, label: next.name.slice(0, 120), ...(next.credential ? { handle: next.credential } : {}) });
      next.credential = v.handle;
      next.credentialUnreadable = v.readable === false;
    } catch (e) { throw fromHost(e); }
  } else if (next.credential && next.credential !== CORE_REF && before && before.config.domain !== next.config.domain) {
    try { await gc.remote.vault.put({ handle: next.credential, domain: next.config.domain || null }); } catch (e) { gc.log.debug('domain not stored in the vault', (e && e.code) || 'error'); }
  }
  const l = await syncListener(gc, next, before);
  next.listener = l.listener;
  next.listenerError = null;
  if (l.listenPort && next.config.access_mode === 'gateway' && !next.config.gateway_listen_port) next.config.gateway_listen_port = l.listenPort;
  await store.tx(gc, async () => {
    // the domain alone is no new login
    await write(gc, next, now, { login: !!cred && Object.keys(cred).some((k) => k !== 'domain') });
    if (b.access) await setAccess(gc, next.id, b.access);
  });
  return next.id;
}

/** Delete a device: its listener, its vault entries and its access lists go; the history stays. */
async function remove(gc, id) {
  const d = await need(gc, id);
  if (d.kind === 'gateway') throw fail('gateway_managed');
  if (d.listener) { try { await gc.remote.listener.remove(d.listener); } catch (e) { gc.log.warn('listener not removed', (e && e.code) || 'error'); } }
  // 1.10: the line of the GateControl SSH key goes with the device (logged in with the core's key); not reachable: the core
  // keeps it as „Zeile noch vorhanden“ in its list (Einstellungen › Fernwartung)
  if (d.credential === CORE_REF && d.kind === 'target') {
    try { await gc.remote.removeKey(targetOf(d), { credential: CORE_REF }); } catch (e) { gc.log.info('core key line not removed', (e && e.code) || 'error'); }
  }
  for (const h of [d.credential, d.sftpCredential]) {
    if (!h || h === CORE_REF) continue;
    try { await gc.remote.vault.remove(h); } catch (e) { gc.log.debug('vault entry not removed', (e && e.code) || 'error'); }
  }
  await store.tx(gc, async () => {
    await store.run(gc, 'DELETE FROM device_access WHERE device_id = ?', [d.id]);
    await store.run(gc, 'DELETE FROM codes WHERE device_id = ?', [d.id]);
    await store.run(gc, 'DELETE FROM devices WHERE id = ?', [d.id]);
  });
  if (gc.remote.hostKeys) { try { await gc.remote.hostKeys.remove('dev-' + d.id); } catch { /* none */ } }
  return { removed: true };
}

/** Mark the credentials as renewed today (rotation reminder). */
async function rotated(gc, id, now = Date.now()) {
  const d = await need(gc, id);
  d.config.credential_rotation_last = new Date(now).toISOString();
  await write(gc, d, now);
}

async function setStatus(gc, id, s, now = Date.now()) {
  await store.run(gc, 'UPDATE devices SET online = ?, response_time = ?, last_check = ? WHERE id = ?',
    [s.online == null ? null : (s.online ? 1 : 0), Number.isFinite(s.responseTime) ? Math.round(s.responseTime) : null, now, id]);
}

module.exports = { KEYBOARD_LAYOUTS, CORE_REF, gatewayOf,
  PROTOCOLS, DEFAULT_PORT, ACCESS_MODES, FIELDS, KEPT, BOOLS, DEFAULTS, FIRST_OWN_ID, HOST_OFFLINE_MS, TMUX_RE, RECORDING, engineOf, tmuxOf,
  hostOf, hostView, connectMode, hostReady, vpnOf, vpnDown, isPhone, isLinux, sshOffered, desktopOffered, phoneCanControl, screenOffered, rdpOffered, screenCanControl, PHONE_OFFLINE_MS,
  get, need, all, accessLists, emptyAccess, targetOf, listenerKey, vaultInfo, credentialView, adminView, rotationDue, wayKind, authKind,
  applyPatch, checkField, save, remove, rotated, setStatus, setAccess, write, configChange, fromRow, nextId,
};
