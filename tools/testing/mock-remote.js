'use strict';

// GateControl 1.281.0 for the mock host (tools/testing/mock-host.js): gc.remote version 1 — "Fernzugriff"
// (src/services/remote/, hostApi.js remoteCall, the child bootstrap's makeRemote; docs/plugins.md "Remote access").
// Opt-in: opts.gatecontrol ≥ '1.281.0' or opts.remote; only a plugin with permissions.remote: true has gc.remote (an
// older GateControl ignores the key — no gc.remote; a value other than a boolean is an invalid manifest).
//
//   createHost(dir, { remote: {
//     gateways: [{ peerId, name, online }], pools: [{ poolId, name }],   // gateway peers the host knows
//     l4: [{ peerId | poolId, host, port, listenPort }],                    // L4 routes that exist already (old RDP routes)
//     probe: (target) => ({ online, responseTime }),                       // default: online, 5 ms
//     limits: { global: 10, perUser: 2, perTarget: 2 },                     // config.guac
//     resolve: { 'pc.example': '10.8.0.20' },                               // host names (anything else: ERR_REMOTE_UNREACHABLE)
//   } })
//
// Like the host:
//   session({ user, target, protocol, mode?, record?, credential?, options?, ttlS? }) → { ref, url, expiresAt, mode, protocol }
//     an enabled person (ERR_NOT_FOUND), the plugin licensed (host.license.licensed, ERR_REMOTE_UNLICENSED), the target
//     rules (ERR_INVALID; loopback, link-local, unspecified, multicast, broadcast, reserved and the hub address 10.8.0.1 →
//     ERR_REMOTE_NOT_ALLOWED; a gateway target without listener → ERR_REMOTE_LISTENER_REQUIRED; an unknown listener →
//     ERR_NOT_FOUND), protocol rdp|vnc|ssh|telnet, mode view|control, record: true → ERR_REMOTE_RECORDING_UNAVAILABLE,
//     a credential handle of this plugin (ERR_REMOTE_CREDENTIAL_NOT_FOUND, ERR_REMOTE_CREDENTIAL_UNREADABLE), options of
//     the old rdp_routes only (anything else ERR_INVALID), ttlS 30 … 600, the limits (ERR_REMOTE_LIMIT, counted from the
//     open tunnels)
//   end({ ref } | { sessionId }) → { ended }   sessions({ active, targetId, limit }) → rows newest first
//   vault.put/remove/info/list — metadata only, never a value; ≤ 5000 entries (ERR_REMOTE_LIMIT)
//   probe(target) → { online, responseTime, via }   wake(target) → { sent, via } (once per 10 s and MAC: ERR_REMOTE_RATE_LIMITED)
//   listener({ key, gateway, host, port, listenPort }) → { key, routeId, listenPort, gateway, lanHost, lanPort, enabled, shared }
//     (an L4 route of opts.remote.l4 with exactly this target is reused: shared; a port of another listener →
//     ERR_REMOTE_PORT_IN_USE; an unknown gateway peer → ERR_NOT_FOUND), listener.remove(key), listeners()
//   recordings.available() → { available: false, reason: 'not_yet' }, list → [], stream → ERR_REMOTE_RECORDING_UNAVAILABLE
//   on('session', fn) — the hook remoteSession
// GateControl after 1.281.0 (the server part of Fernzugriff 1.0; opt-in opts.gatecontrol ≥ '1.283.0' or opts.remote.gateways):
//   gc.remote.gateways() → { gateways: [{ peerId, name, online }], pools: [{ poolId, name }] }, and `server: { connectHost }`
//   in the payload of the hook clientFacade (opts.remote.connectHost, default 'gc.example.test').
// GateControl with gc.remote version 2 (stage 2, the Windows switch; opt-in opts.gatecontrol ≥ '1.284.0' or opts.remote.v2):
//   gc.remote.version 2, gc.remote.hubAddress() → '10.8.0.1', `from` (the hub address; null for a listener target) in the
//   answer of session, gc.remote.peerAddress(userId, deviceId) → the device's `vpnIp` of opts.devices (null without) —
//   only for a device of that person and only while a request of that person is in flight (ERR_REMOTE_NOT_ALLOWED), and
//   the facade ops wake / statusAdmin / statusAll pass through host.clientFacade like the others.
// GateControl with gc.remote version 3 (stage 3, SSH terminal and recordings; opt-in opts.gatecontrol ≥ '1.285.0' or
// opts.remote.v3):
//   session({ …, engine: guac|term, record, options.tmux: { attach | create } }) → { …, engine, record } — engine term for
//     ssh only and with a credential that has a username and a password or key (ERR_REMOTE_CREDENTIAL_REQUIRED), tmux names
//     ^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$ (ERR_INVALID), record only while recordings.available() allows the engine
//     (ERR_REMOTE_RECORDING_UNAVAILABLE)
//   vault.generate({ kind: 'ed25519', label, username, handle }) → metadata + publicKey ('ssh-ed25519 AAAA… <label>')
//   tmux.list(target, { credential }) → opts.remote.tmux[target.id]: an array, or 'unavailable' | 'unpinned' | 'mismatch'
//     (ERR_REMOTE_TMUX_UNAVAILABLE / _HOST_KEY_UNPINNED / _HOST_KEY_MISMATCH); default []
//   hostKeys.pin / list / remove (in memory: host.remote.hostKeys)
//   recordings.available() → opts.remote.recordings (default { available: true, reason: null, engines: { term: true, guac: true },
//     usedBytes: 0, maxBytes: 10 GiB, days: 30 }); a ticket with record: true leaves a recording when its tunnel closes;
//     list({ targetId, userId, limit }), stream(id, { user }) → { ref, url, expiresAt, format } (ERR_INVALID without user),
//     remove(id) → { removed }
//   host.remoteOpen(ref, { via, hostKey }) → start with engine, via, record, recordingId (and hostKey for a terminal);
//   host.remoteView(ref) — the person opened a playback ticket: event phase recording_viewed
// GateControl with gc.remote version 4 (stage 5, the screen relay of the phones; opt-in opts.gatecontrol ≥ '1.286.0' or
// opts.remote.v4):
//   screen({ viewer, sender: { user, device }, target: { id, name }, mode?, record?, ttlS? }) → { ref, url, expiresAt, senderRef,
//     senderExpiresAt, mode: 'view', protocol: 'screen', engine: 'screen', record: false } — an enabled viewer (ERR_NOT_FOUND),
//     sender.device an app device of sender.user (opts.devices; ERR_REMOTE_NOT_ALLOWED), mode view only and no recording
//     (ERR_INVALID / ERR_REMOTE_RECORDING_UNAVAILABLE); end({ ref }) takes either ref
//   host.remoteScreenStart(ref, { via })    both sides of the relay are there → { sessionId }, event phase start (engine screen)
//   host.remoteScreenEnd(ref, reason)       the relay ends (sender / viewer → end, anything else → abort; without a row
//                                           before both met: abort with sessionId null)
// GateControl with gc.remote version 5 (stage 6, controlling the phone; opt-in opts.gatecontrol ≥ '1.287.0' or opts.remote.v5):
//   screen({ …, mode: 'view' | 'control' }) — the ticket keeps the mode asked for (anything else ERR_INVALID)
//   host.remoteScreenMode(ref, reason)      the phone went down to view (the relay): event phase mode, mode view, reason
// GateControl with gc.remote version 6 (stage 7, a Windows PC as sender with mouse and keyboard; opt-in opts.gatecontrol
// ≥ '1.288.0' or opts.remote.v6): only the version number — the relay's frames are GateControl's, not the plugin's
// GateControl with gc.remote version 7 (the new „Gerät hinzufügen“; opt-in opts.remote.v7 — the release is pinned by the
// coordinator): gc.remote.version 7,
//   candidates({ user }) → opts.remote.candidates ({ vpn, peers, gateways, routes }; a device of a gateway may carry `mac`
//     for wake by watch — it never leaves the mock) without the MACs — only for an enabled administrator (opts.users role
//     admin) whose request is in flight (ERR_REMOTE_NOT_ALLOWED, ERR_INVALID without user)
//   scan(target, ports) → { via, address, results } from opts.remote.scan(target, ports) (default: every port closed);
//     1…8 ports (ERR_INVALID), a listener target ERR_INVALID, a gateway of opts.remote.gateways with online: false →
//     ERR_REMOTE_GATEWAY_OFFLINE
//   listener({ …, listenPort: 'auto' }) → the first free port from 40000 (the same key and target keep theirs), auto: true
//   wake(target with watch: 'nw-<id>', { user }) → the MAC of that device of opts.remote.candidates (administrator in a request)
// GateControl with gc.remote version 9 (versions 8 and 9 in one step: the SSH key set up once with a password, closing
// tmux sessions and windows, enrollment codes for the Linux agent; opt-in opts.remote.v9 — implies v7):
//   hostKeys.scan(target) → { alg, sha256, pinned, matches? } without a login (opts.remote.hostKeyOf(target) → { alg, sha256 }
//     or { error: 'ERR_REMOTE_UNREACHABLE' }; default a fixed ssh-ed25519 key per target id)
//   installKey(target, { credential, login: { username, password }, account: 'self' | 'root', sudoPassword?, hostKey?: { confirm },
//     restrictFrom, replaceOwnKey?, keepPassword? }) → { ok, steps: [{ id, state, ms, detail }], account, user, path, from, fingerprint,
//     hostKey, publicKey, line, credential, attemptsLeft, error?: { code, step } } — host key first (pinned and different: host_key_mismatch; not pinned without
//     confirm: host_key_unpinned; confirm of another key: host_key_rejected), then opts.remote.installKey(target, x) → an error
//     code (auth_failed, password_auth_off, sudo_password, …) or nothing; at most 5 attempts per target in 10 minutes
//     (rate_limited, also counted by testKey). The password is never recorded (state.calls has no login). Success:
//     GateControl's key in the credential (generated, or the one it made before; an own key only with replaceOwnKey, else
//     the error own_key), the password cleared unless keepPassword: true, the host key pinned (source confirmed).
//   testKey(target, { credential }) → { ok, steps, attemptsLeft, error? } (opts.remote.testKey(target) → an error code or nothing)
//   removeKey(target, { credential }) → { removedRemote: true, found, path } | { removedRemote: false, reason }
//     (opts.remote.removeKeyOffline: true → reason unreachable)
//   tmux.list(target, { credential, windows: true }) → each session with id '$n' and windows: [{ id, index, name, active,
//     panes, command }] and windowCount (the fixture's `win`, default one bash window); tmux.kill(target, { credential, session:
//     { id, name, created }, window?: { id, index } }) → { killed: 'session' | 'window', session, window, sessionEnded }
//     (ERR_REMOTE_TMUX_GONE, ERR_REMOTE_TMUX_CHANGED;
//     ids only ^\$\d{1,6}$ / ^@\d{1,6}$)
//   enrollment.create({ actorId, userId?, name? }) → { ticket: 'ce_<32 hex>', code, expiresAt, url } (actor an administrator:
//     else ERR_REMOTE_FORBIDDEN; a disabled person ERR_REMOTE_USER_DISABLED; opts.users[].noClient ERR_REMOTE_NO_CLIENT_ACCESS),
//     status(ticket) → { state, peerId, peerName, vpnIp, handshakeAt, tokenDeviceId, platform, expiresAt }, revoke(ticket) →
//     { revoked, state }; host.remoteEnrollRedeem(ticket, { tokenDeviceId, peerId,
//     peerName, vpnIp, platform }) and host.remoteEnrollHandshake(ticket) for tests
// The session page and the old app API for tests:
//   host.remoteOpen(ref)                    the person opens the page: a tunnel opens → { sessionId }, event phase start
//   host.remoteClose(sessionId, reason)     the tunnel ends (normal → end, heartbeat … → abort)
//   host.clientFacade(op, { id, query, body, user, ip })  the core's middleware: { status, body } as the app gets it
//     (credential keys removed, credentials_e2ee from the vault only with query.ecdhPublicKey — else 400 ecdh_required —,
//     { guac } → { ok, token, wsPath, ttl }; a plugin answer { handled: false } → { handled: false })
//   host.remote = { tickets, live, vault, listeners, wakes, calls }   host.remoteVaultSeed(entry, source) (a handle as legacy.js makes it)

const crypto = require('node:crypto');
const net = require('node:net');

const PROTOCOLS = ['rdp', 'vnc', 'ssh', 'telnet'];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const HOST_RE = /^[A-Za-z0-9.-]{1,253}$/;
const MAC_RE = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/;
const HANDLE_RE = /^rv_[0-9a-f]{32}$/;
const HUB = '10.8.0.1';
// GateControl with gc.remote version 10 (opt-in opts.remote.v10 — implies v9): gc.remote.version 10, session options.keyboard_layout
//   (one of KEYBOARD_LAYOUTS; an older version refuses the unknown option with ERR_INVALID like GateControl)
// GateControl with gc.remote version 13 (opt-in opts.remote.v13 — implies v12): end({ ref | sessionId | user and / or target, reason? })
//   → { ended: <closed connections>, tickets } — sessionId takes the ticket too; reason ended_by_plugin | access_revoked |
//   device_blocked (the last two: event phase abort). The event of an end names no ticket (ref: null), as GateControl sends it.
// GateControl with gc.remote version 14 (opt-in opts.remote.v14 — implies v13): gatewaySsh.end({ ref, reason? }) → { ended, tickets }
//   for the tickets of gatewaySsh.open; the event of an end names its ticket.
// GateControl with gc.remote version 12 (opt-in opts.remote.v12 — implies v11): enrollment.installer, the one line for a Linux computer
// GateControl with gc.remote version 11 (opt-in opts.remote.v11 — implies v10): „GateControl-Schlüssel im Fernzugriff“
//   (src/services/gatewaySsh/coreKey.js, forPlugin.js, remote/keySetup.js). opts.remote.coreKey = { allowed (default true),
//   rotating (default false: one key; true: two), share (default false), gatewaysAllowed (default true), gateways: [{ peerId,
//   name, mode, platform, user, online, setup, canOpen }], adopt(target) / update(target) → an error code or nothing }.
//   The reference 'gc:server' as a credential: session (engine term only; a registered line of this target in state ok and
//   a pinned host key — else ERR_REMOTE_CORE_KEY_NOT_INSTALLED / _HOST_UNPINNED / _OFF), tmux.*, testKey, removeKey.
//   installKey(target, { coreKey: true, actorId, … }) — an administrator in a request (ERR_REMOTE_CORE_KEY_FORBIDDEN), the
//   line registered, answer credential 'gc:server'; coreKey.info / lineFor / adopt / update / agentKeys / report / forget,
//   gatewaySsh.list / open (the person of a request; an administrator, or while share is on anybody the plugin names),
//   on('gatewaySsh' | 'coreKey'); host.remote.core (the state: lines, fingerprints, gateways …),
//   host.remoteGatewaySsh(ev) / host.remoteCoreKey(ev) fire the hooks.
// GateControl with gc.remote version 15 (opt-in opts.remote.v15 — implies v14): session({ engine: 'files', files: { mode, sudo? } }) — ssh
//   only, no mode and no record —, files beside engine term; end({ files: true, user?, target?, reason? }): the files go (a ticket of
//   engine files with them), a terminal stays. File areas take no place of the limits. host.remoteFilesOpen(ref): the area opens → row
// GateControl with gc.remote version 17 (opt-in opts.remote.v17 — implies v16): enrollment.agent() — the version /agent.sh installs, one line
// GateControl with gc.remote version 16 (opt-in opts.remote.v16 — implies v15): session({ …, device }) — engine term or files, an app
//   device of `user` (opts.devices; ERR_REMOTE_NOT_ALLOWED): the ticket is this app's (host.remote.tickets.get(ref).device)

const TMUX_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const REC_RE = /^rr_[0-9a-f]{32}$/;
const OPTION_RULES = {
  browser_clipboard: 'bool', color_depth: [8, 16, 24, 32], nla_enabled: 'bool', network_profile: ['lan', 'broadband', 'modem', 'auto'],
  disable_wallpaper: 'bool', disable_themes: 'bool', disable_animations: 'bool', redirect_printers: 'bool', rdp_disable_audio: 'bool',
  resolution_mode: ['fullscreen', 'fixed', 'dynamic'], resolution_width: 'dim', resolution_height: 'dim', domain: 'text',
};
const KEYBOARD_LAYOUTS = ['en-us-qwerty', 'en-gb-qwerty', 'de-de-qwertz', 'de-ch-qwertz', 'fr-fr-azerty', 'fr-be-azerty', 'fr-ch-qwertz', 'it-it-qwerty',
  'es-es-qwerty', 'pt-br-qwerty', 'sv-se-qwerty', 'da-dk-qwerty', 'no-no-qwerty', 'hu-hu-qwertz', 'cs-cz-qwertz', 'pl-pl-qwerty', 'ja-jp-qwerty', 'tr-tr-qwerty'];

/** The address classes the host refuses (ipaddr.js ranges, as targets.js). */
function blocked(ip) {
  if (ip === HUB) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 127 || a === 0 || (a === 169 && b === 254) || a >= 224 || ip === '255.255.255.255';
  }
  const l = ip.toLowerCase();
  return l === '::1' || l === '::' || l.startsWith('fe80:') || l.startsWith('ff');
}

function install({ opts, perms, atLeast, enabledUser, hostError, license, personCtx, deviceList }) {
  const o = opts.remote && typeof opts.remote === 'object' ? opts.remote : null;
  const host = !!o || atLeast(281);
  if (host && perms.remote != null && typeof perms.remote !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.remote: invalid');
  const on = host && perms.remote === true;
  const next = !!(o && (o.gateways || o.pools || o.connectHost)) || atLeast(283);
  const v2 = !!(o && o.v2) || atLeast(284);
  const v3 = !!(o && o.v3) || atLeast(285);
  const v17 = !!(o && o.v17);
  const v16 = v17 || !!(o && o.v16);
  const v15 = v16 || !!(o && o.v15);
  const v14 = v15 || !!(o && o.v14);
  const v13 = v14 || !!(o && o.v13);
  const v12 = v13 || !!(o && o.v12);
  const v11 = v12 || !!(o && o.v11);
  const v10 = v11 || !!(o && o.v10);
  const v9 = v10 || !!(o && o.v9);
  const v7 = v9 || !!(o && o.v7);
  const v6 = v7 || !!(o && o.v6) || atLeast(288);
  const v5 = v6 || !!(o && o.v5) || atLeast(287);
  const v4 = v5 || !!(o && o.v4) || atLeast(286);
  const state = { tickets: new Map(), live: new Map(), rows: [], vault: new Map(), listeners: new Map(), wakes: new Map(), calls: [], handlers: [], seq: 0, routeSeq: 500,
    hostKeys: new Map(), recordings: [], plays: new Map(), senderRefs: new Map(), installs: new Map(), tmux: new Map(), enrollments: new Map() };
  const ck = (o && o.coreKey) || {};
  // v11: the GateControl SSH key of the core — public data only; the lines this plugin registered (targetId → line)
  state.core = {
    allowed: ck.allowed !== false, share: ck.share === true, gatewaysAllowed: ck.gatewaysAllowed !== false,
    fingerprints: ck.rotating ? ['SHA256:' + 'C'.repeat(43), 'SHA256:' + 'N'.repeat(43)] : ['SHA256:' + 'C'.repeat(43)],
    lines: new Map(), gateways: (ck.gateways || []).map((g) => ({ mode: 'auto', platform: 'pi', user: 'gcadmin', online: true, setup: 'ok', canOpen: true, keyState: 'confirmed', lastSession: null, ...g })),
    gwHandlers: [], coreHandlers: [], files: ck.files === true, // v15: „Dateien auf Gateways erlauben“
  };
  const recAvail = () => (v3 ? { available: true, reason: null, engines: { term: true, guac: true }, usedBytes: 0, maxBytes: 10 * 1024 ** 3, days: 30, ...((o && o.recordings) || {}) }
    : { available: false, reason: 'not_yet' });
  const cfg = { gateways: (o && o.gateways) || [], pools: (o && o.pools) || [], l4: (o && o.l4) || [], limits: { global: 10, perUser: 2, perTarget: 2, ...((o && o.limits) || {}) } };
  const need = () => { if (perms.remote !== true) throw hostError('ERR_REMOTE_DENIED', 'this plugin has no remote permission'); };
  const iso = (ms) => new Date(ms).toISOString();

  function portOf(v, what) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw hostError('ERR_INVALID', `${what}: 1…65535`);
    return n;
  }
  function normalise(t) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) throw hostError('ERR_INVALID', 'target required');
    const id = t.id == null ? null : String(t.id);
    if (!id || !ID_RE.test(id)) throw hostError('ERR_INVALID', 'target.id: 1…64 of A-Z a-z 0-9 . _ : -');
    const out = { id, name: t.name == null ? null : String(t.name).slice(0, 120) };
    if (t.listener != null) {
      if (typeof t.listener !== 'string' || !KEY_RE.test(t.listener)) throw hostError('ERR_INVALID', 'target.listener: a listener key');
      out.listener = t.listener;
    } else {
      if (typeof t.host !== 'string' || !t.host.trim() || t.host.length > 253) throw hostError('ERR_INVALID', 'target.host required');
      out.host = t.host.trim();
      out.port = portOf(t.port, 'target.port');
    }
    if (t.gateway != null) {
      const pid = Number(t.gateway && t.gateway.peerId);
      if (!Number.isSafeInteger(pid) || pid <= 0) throw hostError('ERR_INVALID', 'target.gateway.peerId');
      out.gatewayPeerId = pid;
    }
    if (t.mac != null) {
      if (typeof t.mac !== 'string' || !MAC_RE.test(t.mac.trim())) throw hostError('ERR_INVALID', 'target.mac: AA:BB:CC:DD:EE:FF');
      out.mac = t.mac.trim();
    }
    return out;
  }
  function resolve(h) {
    if (net.isIP(h)) { if (blocked(h)) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'this address may not be used as a remote target'); return h; }
    if (!HOST_RE.test(h)) throw hostError('ERR_INVALID', 'invalid host');
    const ip = o && o.resolve && o.resolve[h];
    if (!ip) throw hostError('ERR_REMOTE_UNREACHABLE', 'the host name does not resolve');
    if (blocked(ip)) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'this host name points to an address that may not be used');
    return ip;
  }
  function endpoint(t) {
    if (t.listener) {
      const l = state.listeners.get(t.listener);
      if (!l) throw hostError('ERR_NOT_FOUND', 'no such listener of this plugin');
      return { host: HUB, port: l.listenPort, listener: l };
    }
    if (t.gatewayPeerId) return { host: null, port: t.port, gatewayPeerId: t.gatewayPeerId };
    return { host: resolve(t.host), port: t.port };
  }
  /** gc.remote version 7: an enabled administrator whose request is in flight (candidates, wake by watch). */
  function adminInRequest(user) {
    const uid = Number(user);
    if (!Number.isSafeInteger(uid) || uid <= 0) throw hostError('ERR_INVALID', 'user: a user id');
    if (!personCtx || !personCtx.has(uid)) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'only in a request of this administrator');
    const u = (Array.isArray(opts.users) ? opts.users : []).find((x) => x.id === uid);
    if (!u || u.role !== 'admin' || u.enabled === false) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'only for an administrator');
    return uid;
  }
  function watchDevice(ref) {
    for (const g of ((o && o.candidates && o.candidates.gateways) || [])) for (const d of (g.devices || [])) if (d.ref === ref) return { g, d };
    return null;
  }
  function cleanOptions(x) {
    const out = {};
    if (x == null) return out;
    if (typeof x !== 'object' || Array.isArray(x)) throw hostError('ERR_INVALID', 'options: an object');
    for (const [k, v] of Object.entries(x)) {
      if (k === 'tmux' && v3) continue;
      const rule = k === 'keyboard_layout' && v10 ? KEYBOARD_LAYOUTS : OPTION_RULES[k];
      if (!rule) throw hostError('ERR_INVALID', `options.${k}: unknown`);
      if (v == null) continue;
      if (rule === 'bool') { if (typeof v !== 'boolean') throw hostError('ERR_INVALID', `options.${k}: true or false`); out[k] = v; } else if (rule === 'dim') {
        if (!Number.isInteger(v) || v < 1 || v > 7680) throw hostError('ERR_INVALID', `options.${k}: 1…7680`);
        out[k] = v;
      } else if (rule === 'text') { if (typeof v !== 'string' || v.length > 256) throw hostError('ERR_INVALID', `options.${k}: ≤ 256 characters`); out[k] = v; } else if (!rule.includes(v)) throw hostError('ERR_INVALID', `options.${k}: one of ${rule.join(', ')}`);
      else out[k] = v;
    }
    return out;
  }
  const meta = (e) => ({ handle: e.handle, kind: e.secret.privateKey ? 'ssh_key' : (e.secret.password ? 'password' : 'username'), label: e.label,
    has: Object.fromEntries(['username', 'password', 'domain', 'privateKey', 'passphrase'].map((k) => [k, !!e.secret[k]])), readable: e.readable !== false,
    ...(v3 ? { publicKey: e.publicKey || null } : {}), createdAt: iso(e.createdAt), updatedAt: iso(e.updatedAt) });
  function vaultPut(entry, source) {
    const x = entry && typeof entry === 'object' ? entry : {};
    const fields = ['username', 'password', 'domain', 'privateKey', 'passphrase'];
    for (const k of fields) if (x[k] != null && (typeof x[k] !== 'string' || x[k].length > (k === 'privateKey' ? 16384 : 1024))) throw hostError('ERR_INVALID', `${k}: text`);
    let e = null;
    if (x.handle != null) {
      if (typeof x.handle !== 'string' || !state.vault.has(x.handle)) throw hostError('ERR_NOT_FOUND', 'no such vault entry');
      e = state.vault.get(x.handle);
    } else if (source) e = [...state.vault.values()].find((v) => v.source === source) || null;
    const now = Date.now();
    if (!e) {
      if (state.vault.size >= 5000) throw hostError('ERR_REMOTE_LIMIT', 'at most 5000 vault entries');
      e = { handle: 'rv_' + crypto.randomBytes(16).toString('hex'), secret: {}, label: null, source: source || null, createdAt: now, updatedAt: now, readable: true };
      state.vault.set(e.handle, e);
    }
    for (const k of fields) if (x[k] !== undefined) { if (x[k] === null || x[k] === '') delete e.secret[k]; else e.secret[k] = x[k]; }
    if (x.privateKey !== undefined) e.publicKey = null;
    if (x.label !== undefined) e.label = x.label == null ? null : String(x.label).slice(0, 120);
    e.updatedAt = now;
    e.readable = true;
    return meta(e);
  }
  const ticketView = (t) => ({ ref: t.ref, url: '/remote/session/' + t.ref, expiresAt: iso(t.openBy), mode: t.mode, protocol: t.protocol,
    ...(v2 ? { from: t.target.listener ? null : HUB } : {}), ...(v3 ? { engine: t.engine, record: t.record } : {}) });
  const rowView = (r) => ({ id: r.id, targetId: r.targetId, targetName: r.targetName, userId: r.userId, protocol: r.protocol, mode: r.mode, record: !!r.record,
    ...(v3 ? { engine: r.engine, via: r.via, recordingId: r.recordingId || null } : {}),
    status: r.endedAt ? 'ended' : 'active', startedAt: iso(r.startedAt), endedAt: r.endedAt ? iso(r.endedAt) : null, durationSeconds: r.durationSeconds == null ? null : r.durationSeconds, endReason: r.endReason || null });
  const openOf = (pred) => state.rows.filter((r) => !r.endedAt && r.engine !== 'files' && pred(r)).length;

  async function emit(ev) {
    for (const fn of state.handlers.slice()) { try { await fn(Object.freeze({ ...ev })); } catch { /* the host only logs */ } }
  }

  const api = {
    'remote.session': async (a) => {
      need();
      const uid = Number(a.user);
      if (!Number.isSafeInteger(uid) || uid <= 0) throw hostError('ERR_INVALID', 'user: a user id');
      if (!enabledUser(uid)) throw hostError('ERR_NOT_FOUND', 'no such enabled person');
      if (!license.licensed) throw hostError('ERR_REMOTE_UNLICENSED', 'the plugin has no valid licence');
      const t = normalise(a.target);
      if (!t.listener && t.gatewayPeerId) throw hostError('ERR_REMOTE_LISTENER_REQUIRED', 'a LAN target of a gateway needs a listener');
      const ep = endpoint(t);
      if (!PROTOCOLS.includes(a.protocol)) throw hostError('ERR_INVALID', 'protocol: rdp, vnc, ssh or telnet');
      const files = a.files == null ? null : a.files;
      if (files !== null && (!v15 || typeof files !== 'object' || Object.keys(files).some((k) => k !== 'mode' && k !== 'sudo') || !['view', 'control'].includes(files.mode)
        || (files.sudo != null && typeof files.sudo !== 'boolean') || !['term', 'files'].includes(a.engine))) throw hostError('ERR_INVALID', 'files: { mode, sudo? }');
      if (a.engine === 'files' && (!files || a.mode != null || a.record === true)) throw hostError('ERR_INVALID', 'engine files: files { mode, sudo? }, no mode, no record');
      const mode = a.engine === 'files' ? files.mode : a.mode == null ? 'control' : a.mode;
      if (mode !== 'view' && mode !== 'control') throw hostError('ERR_INVALID', 'mode: view or control');
      const engine = a.engine == null || !v3 ? 'guac' : a.engine;
      if (engine !== 'guac' && engine !== 'term' && !(v15 && engine === 'files')) throw hostError('ERR_INVALID', 'engine: guac or term');
      const term = engine === 'term' || engine === 'files';
      const device = a.device == null ? null : String(a.device);
      if (device !== null) {
        if (!v16 || !term || !/^[1-9]\d{0,14}$/.test(device)) throw hostError('ERR_INVALID', 'device: an app device id, engine term or files only');
        const dev = deviceList ? deviceList().find((d) => d.id === device) : null;
        if (!dev || dev.userId !== uid) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'device is no app device of user');
      }
      if (term && a.protocol !== 'ssh') throw hostError('ERR_INVALID', 'engine term: protocol ssh only');
      if (a.record != null && typeof a.record !== 'boolean') throw hostError('ERR_INVALID', 'record: true or false');
      if (a.record === true) {
        const av = recAvail();
        if (!av.available || (engine === 'guac' && !av.engines.guac)) throw hostError('ERR_REMOTE_RECORDING_UNAVAILABLE', av.reason || 'guacd_no_drive');
      }
      const credential = a.credential == null ? null : String(a.credential);
      if (v11 && credential === CORE) {
        // the GateControl SSH key of the core: the terminal only, a registered line, a pinned host key
        if (!term) throw hostError('ERR_INVALID', 'credential gc:server: engine term only');
        coreAdmit(t);
      } else if (credential != null) {
        const e = HANDLE_RE.test(credential) ? state.vault.get(credential) : null;
        if (!e) throw hostError('ERR_REMOTE_CREDENTIAL_NOT_FOUND', 'no such vault entry of this plugin');
        if (e.readable === false) throw hostError('ERR_REMOTE_CREDENTIAL_UNREADABLE', 'the vault entry cannot be read');
        if (term && !(e.secret.username && (e.secret.password || e.secret.privateKey))) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'username and a password or key');
      } else if (term) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'the terminal needs a vault entry');
      let tmux = null;
      if (v3 && a.options && a.options.tmux != null) {
        const x = a.options.tmux;
        const k = x && typeof x === 'object' ? Object.keys(x) : [];
        if (!term || k.length !== 1 || (k[0] !== 'attach' && k[0] !== 'create') || typeof x[k[0]] !== 'string' || !TMUX_RE.test(x[k[0]])) throw hostError('ERR_INVALID', 'options.tmux');
        tmux = { [k[0]]: x[k[0]] };
      }
      const options = cleanOptions(a.options);
      const ttl = a.ttlS == null ? 120 : Number(a.ttlS);
      if (!Number.isInteger(ttl) || ttl < 30 || ttl > 600) throw hostError('ERR_INVALID', 'ttlS: 30…600');
      if (engine !== 'files') if (openOf(() => true) >= cfg.limits.global || openOf((r) => r.userId === uid) >= cfg.limits.perUser || openOf((r) => r.targetId === t.id) >= cfg.limits.perTarget) {
        throw hostError('ERR_REMOTE_LIMIT', 'too many open sessions');
      }
      const ref = crypto.randomBytes(32).toString('base64url').slice(0, 43);
      const tk = { ref, userId: uid, target: t, endpoint: ep, protocol: a.protocol, mode, credential, options, engine, files, device, record: a.record === true, tmux, openBy: Date.now() + ttl * 1000, opened: false };
      state.tickets.set(ref, tk);
      state.calls.push({ op: 'session', ref, user: uid, target: t, protocol: a.protocol, mode, credential, options, engine, record: a.record === true, tmux });
      return ticketView(tk);
    },
    'remote.end': async (a) => {
      need();
      if (v13) {
        const reason = a.reason == null ? 'ended_by_plugin' : a.reason;
        if (!['ended_by_plugin', 'access_revoked', 'device_blocked'].includes(reason)) throw hostError('ERR_INVALID', 'reason');
        const row = a.sessionId == null ? null : state.rows.find((x) => x.id === Number(a.sessionId) && !x.endedAt);
        const ref = a.ref != null ? (state.tickets.has(a.ref) ? a.ref : (state.senderRefs.get(a.ref) || a.ref)) : (row ? row.ref : null);
        if (a.files != null) {
          if (!v15 || a.files !== true || a.ref != null || a.sessionId != null) throw hostError('ERR_INVALID', 'files: true, with user and / or target');
          const list = [...state.tickets.values()].filter((t) => !t.core && t.files && (a.user == null || t.userId === a.user) && (a.target == null || t.target.id === a.target));
          let n = 0;
          for (const t of list) {
            t.files = null;
            if (t.engine === 'files') state.tickets.delete(t.ref);
            state.calls.push({ op: 'end_files', ref: t.ref, reason });
            for (const x of state.rows) if (x.ref === t.ref && x.engine === 'files' && !x.endedAt) { await closeRow(x, reason); n++; }
          }
          return { ended: n, tickets: list.length };
        }
        if (a.ref == null && a.sessionId == null && a.user == null && a.target == null) throw hostError('ERR_INVALID', 'ref, sessionId, user or target');
        const one = a.ref != null || a.sessionId != null;
        const hits = [...state.tickets.values()].filter((t) => !t.core && (one ? t.ref === ref : (a.user == null || t.userId === a.user) && (a.target == null || t.target.id === a.target)));
        let ended = 0;
        for (const t of hits) {
          state.tickets.delete(t.ref);
          if (t.senderRef) state.senderRefs.delete(t.senderRef);
          state.calls.push({ op: 'end', ref: t.ref, reason });
          for (const r of state.rows) if (r.ref === t.ref && !r.endedAt) { await closeRow(r, reason); ended++; }
        }
        return { ended, tickets: hits.length };
      }
      if (a.ref != null) {
        const ref = state.tickets.has(a.ref) ? a.ref : (state.senderRefs.get(a.ref) || a.ref);
        const t = state.tickets.get(ref);
        if (!t) return { ended: false };
        state.tickets.delete(ref);
        if (t.senderRef) state.senderRefs.delete(t.senderRef);
        state.calls.push({ op: 'end', ref });
        for (const r of state.rows) if (r.ref === ref && !r.endedAt) await closeRow(r, 'ended_by_plugin');
        return { ended: true };
      }
      if (a.sessionId != null) {
        const r = state.rows.find((x) => x.id === Number(a.sessionId) && !x.endedAt);
        if (!r) return { ended: false };
        await closeRow(r, 'ended_by_plugin');
        return { ended: true };
      }
      throw hostError('ERR_INVALID', 'ref or sessionId');
    },
    'remote.sessions': async (a) => {
      need();
      const lim = Math.min(500, Number.isInteger(a.limit) && a.limit > 0 ? a.limit : 100);
      return state.rows.filter((r) => (a.active ? !r.endedAt : true) && (a.targetId ? r.targetId === a.targetId : true)).slice().reverse().slice(0, lim).map(rowView);
    },
    'remote.vault.put': async (a) => { need(); return vaultPut(a.entry, null); },
    'remote.vault.remove': async (a) => { need(); if (typeof a.handle !== 'string' || !HANDLE_RE.test(a.handle)) throw hostError('ERR_INVALID', 'invalid handle'); return { removed: state.vault.delete(a.handle) }; },
    'remote.vault.info': async (a) => { need(); if (typeof a.handle !== 'string' || !HANDLE_RE.test(a.handle)) throw hostError('ERR_INVALID', 'invalid handle'); const e = state.vault.get(a.handle); return e ? meta(e) : null; },
    'remote.vault.list': async () => { need(); return [...state.vault.values()].map(meta); },
    'remote.probe': async (a) => {
      need();
      const t = normalise(a.target);
      const ep = endpoint(t);
      const via = ep.listener || ep.gatewayPeerId ? 'gateway' : 'direct';
      const r = o && typeof o.probe === 'function' ? (await o.probe(t)) || {} : { online: true, responseTime: 5 };
      state.calls.push({ op: 'probe', target: t });
      return { online: !!r.online, responseTime: r.responseTime == null ? null : r.responseTime, via };
    },
    'remote.wake': async (a) => {
      need();
      const t = normalise(a.target);
      if (!t.mac && v7 && a.target && a.target.watch != null) {
        const m = typeof a.target.watch === 'string' ? /^nw-([1-9][0-9]*)$/.exec(a.target.watch) : null;
        if (!m) throw hostError('ERR_INVALID', 'target.watch: nw-<id>');
        adminInRequest(a.user);
        const hit = watchDevice(a.target.watch);
        if (!hit) throw hostError('ERR_NOT_FOUND', 'no such device of the network watch');
        if (!hit.d.mac || hit.d.wake === false) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'this device cannot be woken');
        t.mac = hit.d.mac;
        t.gatewayPeerId = hit.g.peerId;
      }
      if (!t.mac) throw hostError('ERR_INVALID', 'target.mac required');
      const k = t.mac.toLowerCase();
      const now = Date.now();
      if (now - (state.wakes.get(k) || 0) < 10000) throw hostError('ERR_REMOTE_RATE_LIMITED', 'wake-up sent a moment ago');
      state.wakes.set(k, now);
      if (t.listener && !state.listeners.has(t.listener)) throw hostError('ERR_NOT_FOUND', 'no such listener of this plugin');
      state.calls.push({ op: 'wake', target: t });
      return { sent: true, via: t.listener || t.gatewayPeerId ? 'gateway' : 'server' };
    },
    'remote.listener': async (a) => {
      need();
      const x = a.target && typeof a.target === 'object' ? a.target : {};
      if (typeof x.key !== 'string' || !KEY_RE.test(x.key)) throw hostError('ERR_INVALID', 'key: a-z 0-9 . _ - (≤ 64)');
      const g = x.gateway && typeof x.gateway === 'object' ? x.gateway : {};
      const peerId = g.peerId == null ? null : Number(g.peerId);
      const poolId = g.poolId == null ? null : Number(g.poolId);
      if (!((Number.isSafeInteger(peerId) && peerId > 0) || (Number.isSafeInteger(poolId) && poolId > 0))) throw hostError('ERR_INVALID', 'gateway: { peerId } or { poolId }');
      if (typeof x.host !== 'string' || !x.host.trim()) throw hostError('ERR_INVALID', 'host required');
      const port = portOf(x.port, 'port');
      const auto = v7 && x.listenPort === 'auto';
      let listenPort = auto ? null : (x.listenPort == null ? port : portOf(x.listenPort, 'listenPort'));
      if (peerId && cfg.gateways.length && !cfg.gateways.some((gw) => gw.peerId === peerId)) throw hostError('ERR_NOT_FOUND', 'gateway not found');
      if (auto) {
        const mine = state.listeners.get(x.key);
        if (mine && mine.lanHost === x.host.trim() && mine.lanPort === port && (peerId ? mine.peerId === peerId : mine.poolId === poolId)) listenPort = mine.listenPort;
        const old = cfg.l4.find((r) => r.host === x.host.trim() && r.port === port && (peerId ? r.peerId === peerId : r.poolId === poolId));
        if (!listenPort && old) listenPort = old.listenPort || old.port;
        const used = new Set([...[...state.listeners.entries()].filter(([k]) => k !== x.key).map(([, l]) => l.listenPort), ...cfg.l4.map((r) => r.listenPort || r.port)]);
        for (let p = 40000; !listenPort && p <= 40999; p++) if (!used.has(p)) listenPort = p;
        if (!listenPort) throw hostError('ERR_REMOTE_PORT_IN_USE', 'no free port left in the range');
      }
      const same = (r) => r.host === x.host.trim() && r.port === port && r.listenPort === listenPort && (peerId ? r.peerId === peerId : r.poolId === poolId);
      const shared = cfg.l4.find((r) => same({ peerId: r.peerId || null, poolId: r.poolId || null, host: r.host, port: r.port, listenPort: r.listenPort || r.port }));
      for (const [k, l] of state.listeners) if (k !== x.key && l.listenPort === listenPort) throw hostError('ERR_REMOTE_PORT_IN_USE', 'this port is in use');
      if (!shared && cfg.l4.some((r) => (r.listenPort || r.port) === listenPort)) throw hostError('ERR_REMOTE_PORT_IN_USE', 'this port is in use');
      const l = { key: x.key, routeId: ++state.routeSeq, listenPort, gateway: peerId ? { peerId } : { poolId }, lanHost: x.host.trim(), lanPort: port, enabled: true, shared: !!shared, peerId, poolId };
      state.listeners.set(x.key, l);
      state.calls.push({ op: 'listener', key: x.key, shared: !!shared });
      const { peerId: _p, poolId: _q, ...view } = l;
      return auto ? { ...view, auto: true } : view;
    },
    'remote.listener.remove': async (a) => {
      need();
      if (typeof a.key !== 'string' || !KEY_RE.test(a.key)) throw hostError('ERR_INVALID', 'invalid key');
      return { removed: state.listeners.delete(a.key) };
    },
    'remote.listeners': async () => { need(); return [...state.listeners.values()].map(({ peerId, poolId, ...v }) => v); },
    'remote.recordings.available': async () => { need(); return recAvail(); },
    'remote.recordings.list': async (a) => {
      need();
      const lim = Math.min(500, Number.isInteger(a.limit) && a.limit > 0 ? a.limit : 100);
      return state.recordings.filter((r) => (a.targetId == null || r.targetId === String(a.targetId)) && (a.userId == null || r.userId === Number(a.userId))).slice().reverse().slice(0, lim).map((r) => ({ ...r }));
    },
    'remote.recordings.stream': async (a) => {
      need();
      if (!v3) throw hostError('ERR_REMOTE_RECORDING_UNAVAILABLE', 'recording comes with a later stage');
      if (typeof a.id !== 'string' || !REC_RE.test(a.id)) throw hostError('ERR_INVALID', 'invalid recording id');
      const r = state.recordings.find((x) => x.id === a.id);
      if (!r) throw hostError('ERR_NOT_FOUND', 'no such recording');
      const uid = Number(a.user);
      if (!Number.isSafeInteger(uid) || uid <= 0 || !enabledUser(uid)) throw hostError('ERR_INVALID', 'user: a user id');
      const ref = crypto.randomBytes(32).toString('base64url').slice(0, 43);
      state.plays.set(ref, { ref, recordingId: r.id, targetId: r.targetId, userId: uid });
      state.calls.push({ op: 'stream', id: r.id, user: uid });
      return { ref, url: '/remote/session/' + ref, expiresAt: iso(Date.now() + 60000), format: r.format };
    },
    'remote.recordings.remove': async (a) => {
      need();
      if (typeof a.id !== 'string' || !REC_RE.test(a.id)) throw hostError('ERR_INVALID', 'invalid recording id');
      const i = state.recordings.findIndex((x) => x.id === a.id);
      if (i < 0) return { removed: false };
      state.recordings.splice(i, 1);
      return { removed: true };
    },
    'remote.vault.generate': async (a) => {
      need();
      if (a.kind != null && a.kind !== 'ed25519') throw hostError('ERR_INVALID', 'kind: ed25519');
      const m = vaultPut({ privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nmock\n-----END OPENSSH PRIVATE KEY-----\n', passphrase: null, ...(a.username ? { username: a.username } : {}), ...(a.label !== undefined ? { label: a.label } : {}), ...(a.handle != null ? { handle: a.handle } : {}) }, null);
      const e = state.vault.get(m.handle);
      if (a.comment != null && (typeof a.comment !== 'string' || a.comment.length > 80 || !/^[\x20-\x7e]+$/.test(a.comment))) throw hostError('ERR_INVALID', 'comment: printable ASCII, at most 80');
      e.publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + crypto.randomBytes(24).toString('base64').replace(/=/g, '') + ' ' + (v9 && a.comment ? a.comment : (a.label || 'gatecontrol'));
      return { ...meta(e), fingerprint: { alg: 'ssh-ed25519', sha256: crypto.randomBytes(32).toString('base64').replace(/=+$/, '') } };
    },
    'remote.tmux.list': async (a) => {
      need();
      const t = normalise(a.target);
      endpoint(t);
      const e = a.credential == null ? null : state.vault.get(String(a.credential));
      if (v11 && a.credential === CORE) coreAdmit(t);
      else if (!e || !e.secret.username) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'a vault entry with the username');
      state.calls.push({ op: 'tmux.list', target: t });
      const v = o && o.tmux ? o.tmux[t.id] : undefined;
      if (v === 'unavailable') throw hostError('ERR_REMOTE_TMUX_UNAVAILABLE', 'tmux is not installed');
      if (v === 'unpinned') throw hostError('ERR_REMOTE_HOST_KEY_UNPINNED', 'no host key pinned');
      if (v === 'mismatch') throw hostError('ERR_REMOTE_HOST_KEY_MISMATCH', 'the host key changed');
      if (v9) return tmuxOf(t.id).map((x) => tmuxView(x, a.windows === true));
      return (Array.isArray(v) ? v : []).map((x) => ({ attachable: TMUX_RE.test(x.name), windows: 1, attached: 0, created: null, activity: null, ...x }));
    },
    'remote.hostKeys.pin': async (a) => {
      need();
      if (typeof a.targetId !== 'string' || !ID_RE.test(a.targetId)) throw hostError('ERR_INVALID', 'targetId');
      const sha = String(a.sha256 || '').replace(/^SHA256:/, '');
      if (!/^[A-Za-z0-9+/]{43}$/.test(sha) || !/^[a-z0-9@._-]{3,64}$/i.test(String(a.alg || ''))) throw hostError('ERR_INVALID', 'alg / sha256');
      const p = { targetId: a.targetId, alg: a.alg, sha256: sha, source: 'plugin', pinnedBy: null, pinnedAt: iso(Date.now()) };
      state.hostKeys.set(a.targetId, p);
      return { ...p };
    },
    'remote.hostKeys.list': async () => { need(); return [...state.hostKeys.values()].map((p) => ({ ...p })); },
    'remote.hostKeys.remove': async (a) => { need(); if (typeof a.targetId !== 'string' || !ID_RE.test(a.targetId)) throw hostError('ERR_INVALID', 'targetId'); return { removed: state.hostKeys.delete(a.targetId) }; },
    'remote.screen': async (a) => {
      need();
      if (!v4) throw hostError('ERR_UNKNOWN_API', 'unknown host API');
      const uid = Number(a.viewer);
      if (!Number.isSafeInteger(uid) || uid <= 0) throw hostError('ERR_INVALID', 'viewer: a user id');
      if (!enabledUser(uid)) throw hostError('ERR_NOT_FOUND', 'no such enabled person');
      if (!license.licensed) throw hostError('ERR_REMOTE_UNLICENSED', 'the plugin has no valid licence');
      const s = a.sender && typeof a.sender === 'object' ? a.sender : {};
      const owner = Number(s.user);
      if (!Number.isSafeInteger(owner) || owner <= 0 || !enabledUser(owner)) throw hostError('ERR_NOT_FOUND', 'no such enabled person');
      const did = s.device == null ? '' : String(s.device);
      if (!/^[1-9]\d{0,14}$/.test(did)) throw hostError('ERR_INVALID', 'sender.device: an app device id');
      const dev = deviceList ? deviceList().find((d) => d.id === did) : null;
      if (!dev || dev.userId !== owner) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'sender.device is no app device of sender.user');
      const mode = a.mode == null ? 'view' : a.mode;
      if (!(mode === 'view' || (v5 && mode === 'control'))) throw hostError('ERR_INVALID', v5 ? 'mode: view or control' : 'mode: view');
      if (a.record === true) throw hostError('ERR_REMOTE_RECORDING_UNAVAILABLE', 'a screen session is not recorded');
      const tg = a.target && typeof a.target === 'object' ? a.target : {};
      const tid = tg.id == null ? '' : String(tg.id);
      if (!ID_RE.test(tid)) throw hostError('ERR_INVALID', 'target.id');
      const ttlS = a.ttlS == null ? 120 : Number(a.ttlS);
      if (!Number.isInteger(ttlS) || ttlS < 30 || ttlS > 600) throw hostError('ERR_INVALID', 'ttlS: 30…600');
      const ref = crypto.randomBytes(32).toString('base64url').slice(0, 43);
      const senderRef = crypto.randomBytes(32).toString('base64url').slice(0, 43);
      state.tickets.set(ref, { ref, senderRef, userId: uid, sender: { userId: owner, deviceId: did }, target: { id: tid, name: tg.name == null ? null : String(tg.name).slice(0, 100) },
        protocol: 'screen', engine: 'screen', mode, record: false, openBy: Date.now() + ttlS * 1000 });
      state.senderRefs.set(senderRef, ref);
      state.calls.push({ op: 'screen', viewer: uid, sender: { user: owner, device: did }, target: tid, mode });
      const exp = iso(Date.now() + ttlS * 1000);
      return { ref, url: '/remote/session/' + ref, expiresAt: exp, senderRef, senderExpiresAt: exp, mode, protocol: 'screen', engine: 'screen', record: false };
    },
    'remote.hubAddress': async () => { need(); return HUB; },
    'remote.peerAddress': async (a) => {
      need();
      const uid = Number(a.userId);
      if (!Number.isSafeInteger(uid) || uid <= 0) throw hostError('ERR_INVALID', 'userId required');
      const did = a.deviceId == null ? '' : String(a.deviceId);
      if (!/^[1-9]\d{0,14}$/.test(did)) throw hostError('ERR_INVALID', 'deviceId required');
      if (!personCtx || !personCtx.has(uid)) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'only in a request of this person');
      const raw = (Array.isArray(opts.devices) ? opts.devices : []).find((d) => String(d.id) === did);
      const dev = deviceList ? deviceList().find((d) => d.id === did) : null;
      if (!dev || dev.userId !== uid) throw hostError('ERR_REMOTE_NOT_ALLOWED', 'not an app device of this person');
      state.calls.push({ op: 'peerAddress', userId: uid, deviceId: did });
      return (raw && raw.vpnIp) || null;
    },
    ...(v7 ? {
      'remote.candidates': async (a) => {
        need();
        adminInRequest(a.user);
        state.calls.push({ op: 'candidates', user: Number(a.user) });
        const c = (o && o.candidates) || {};
        const strip = (d) => { const { mac: _m, ...v } = d; return { ...v, wake: d.wake != null ? !!d.wake : !!d.mac }; };
        return {
          vpn: { subnet: '10.8.0.0/24', hub: HUB, zone: 'vpn.example.test', ...(c.vpn || {}) },
          peers: (c.peers || []).map((p) => ({ dnsName: null, app: null, twin: null, ...p })),
          gateways: (c.gateways || []).map((g) => ({ offlineSince: null, pool: null, subnets: [], watch: { enabled: true, portscan: true, scannedAt: null }, ...g, devices: (g.devices || []).map(strip) })),
          routes: (c.routes || []).map((r) => ({ ...r })),
        };
      },
      'remote.scan': async (a) => {
        need();
        const x = a.target && typeof a.target === 'object' ? a.target : null;
        if (!x || x.listener != null) throw hostError('ERR_INVALID', 'scan: a target with host');
        const ports = Array.isArray(a.ports) ? a.ports : [];
        if (!ports.length || ports.length > 8 || ports.some((p) => !Number.isInteger(p) || p < 1 || p > 65535)) throw hostError('ERR_INVALID', 'ports: 1…8 ports');
        const t = normalise({ ...x, port: ports[0] });
        if (t.gatewayPeerId) {
          const gw = cfg.gateways.find((g) => g.peerId === t.gatewayPeerId);
          if (cfg.gateways.length && !gw) throw hostError('ERR_NOT_FOUND', 'gateway not found');
          if (gw && gw.online === false) throw hostError('ERR_REMOTE_GATEWAY_OFFLINE', 'the gateway is offline');
        }
        const address = t.gatewayPeerId ? null : resolve(t.host);
        state.calls.push({ op: 'scan', target: t, ports: ports.slice() });
        const got = o && typeof o.scan === 'function' ? (await o.scan(t, ports)) || {} : {};
        const results = ports.map((port) => ({ port, open: false, responseTime: null, service: null, ...((got.results || []).find((r) => r.port === port) || {}) }));
        return { via: t.gatewayPeerId ? 'gateway' : 'direct', address, results };
      },
    } : {}),
    ...(v9 ? {
      'remote.hostKeys.scan': async (a) => {
        need();
        const t = normalise(a.target);
        endpoint(t);
        const k = hostKeyOf(t);
        const p = state.hostKeys.get(t.id);
        state.calls.push({ op: 'hostKeys.scan', target: t });
        return { alg: k.alg, sha256: k.sha256, pinned: !!p, ...(p ? { matches: p.sha256 === k.sha256 && p.alg === k.alg } : {}) };
      },
      'remote.installKey': async (a) => {
        need();
        const t = normalise(a.target);
        endpoint(t);
        const x = a && typeof a === 'object' ? a : {};
        const login = x.login && typeof x.login === 'object' ? x.login : {};
        if (typeof login.username !== 'string' || !login.username || login.username.length > 256 || typeof login.password !== 'string' || !login.password || login.password.length > 1024) throw hostError('ERR_INVALID', 'login: { username, password }');
        if (x.account != null && x.account !== 'self' && x.account !== 'root') throw hostError('ERR_INVALID', 'account: self or root');
        if (x.sudoPassword != null && (typeof x.sudoPassword !== 'string' || x.sudoPassword.length > 1024)) throw hostError('ERR_INVALID', 'sudoPassword');
        for (const k of ['restrictFrom', 'replaceOwnKey', 'keepPassword']) if (x[k] != null && typeof x[k] !== 'boolean') throw hostError('ERR_INVALID', k + ': true or false');
        let e = null;
        if (x.credential != null) {
          e = HANDLE_RE.test(String(x.credential)) ? state.vault.get(String(x.credential)) : null;
          if (!e) throw hostError('ERR_REMOTE_CREDENTIAL_NOT_FOUND', 'no such vault entry of this plugin');
        }
        const account = x.account === 'root' ? 'root' : 'self';
        if (v11 && x.coreKey === true) return coreInstall(t, x, login, account);
        state.calls.push({ op: 'installKey', target: t, account, restrictFrom: x.restrictFrom !== false, keepPassword: x.keepPassword === true, sudo: x.sudoPassword != null, confirm: !!(x.hostKey && x.hostKey.confirm) });
        const steps = [];
        const fail2 = (code, step) => {
          for (const id of ['connect', 'hostkey', 'install', 'test']) if (!steps.some((s) => s.id === id)) steps.push({ id, state: id === step ? 'fail' : 'skip', ms: 0, detail: null });
          return { ok: false, steps, account: account === 'root' ? 'root' : login.username, path: null, from: [], fingerprint: null, attemptsLeft: left, error: { code, step } };
        };
        const left0 = rateTake(t.id);
        if (left0 < 0) { const left = 0; steps.length = 0; for (const id of ['connect', 'hostkey', 'install', 'test']) steps.push({ id, state: 'skip', ms: 0, detail: null }); return { ok: false, steps, attemptsLeft: left, error: { code: 'rate_limited', step: null } }; }
        const left = left0;
        const now = Date.now();
        const k = hostKeyOf(t);
        const pin = state.hostKeys.get(t.id);
        steps.push({ id: 'connect', state: 'done', ms: 400, detail: 'OpenSSH 9.6' });
        if (pin && (pin.sha256 !== k.sha256 || pin.alg !== k.alg)) return fail2('host_key_mismatch', 'hostkey');
        if (!pin) {
          const c = x.hostKey && typeof x.hostKey === 'object' ? String(x.hostKey.confirm || '').replace(/^SHA256:/, '') : '';
          if (!c) return fail2('host_key_unpinned', 'hostkey');
          if (c !== k.sha256) return fail2('host_key_rejected', 'hostkey');
        }
        const scripted = o && typeof o.installKey === 'function' ? await o.installKey(t, { account, username: login.username, sudo: x.sudoPassword != null, restrictFrom: x.restrictFrom }) : null;
        // the copy way: GateControl's key goes into the vault, the line comes back (the password stays)
        const copyWay = (code, step) => {
          const h0 = e ? e.handle : vaultPut({ username: login.username, label: t.name || t.id }, null).handle;
          const ent = state.vault.get(h0);
          if (!ent.publicKey) { ent.secret.privateKey = '-----BEGIN OPENSSH PRIVATE KEY-----\nmock\n-----END OPENSSH PRIVATE KEY-----\n'; ent.publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + crypto.randomBytes(24).toString('base64').replace(/=/g, '') + ' gatecontrol:' + t.id; }
          const r0 = fail2(code, step);
          return { ...r0, publicKey: ent.publicKey, line: 'from="' + (t.listener ? '192.168.2.10' : HUB) + '",no-agent-forwarding,no-X11-forwarding,no-port-forwarding ' + ent.publicKey, credential: h0, fromGuessed: true };
        };
        if (scripted === 'password_auth_off') { steps.length = 0; return copyWay(scripted, 'connect'); }
        if (scripted && ['auth_failed', 'unreachable', 'timeout'].includes(scripted)) { steps.length = 0; return fail2(scripted, 'connect'); }
        steps.push({ id: 'hostkey', state: 'done', ms: 10, detail: pin ? 'pinned' : 'confirmed' });
        if (scripted === 'not_posix') return copyWay(scripted, 'install');
        if (scripted && ['sudo_password', 'sudo_denied', 'write_failed'].includes(scripted)) return fail2(scripted, 'install');
        if (e && e.secret.privateKey && !e.publicKey && x.replaceOwnKey !== true) return fail2('own_key', 'install');
        steps.push({ id: 'install', state: 'done', ms: 200, detail: null });
        if (scripted === 'key_test_failed') return fail2('key_test_failed', 'test');
        steps.push({ id: 'test', state: 'done', ms: 500, detail: null });
        const user = account === 'root' ? 'root' : login.username;
        let handle = e ? e.handle : null;
        if (!e || !e.publicKey) {
          const m = vaultPut({ privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nmock\n-----END OPENSSH PRIVATE KEY-----\n', passphrase: null, username: user, label: 'gatecontrol:' + t.id, ...(handle ? { handle } : {}) }, null);
          handle = m.handle;
          state.vault.get(handle).publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + crypto.randomBytes(24).toString('base64').replace(/=/g, '') + ' gatecontrol:' + t.id;
          state.vault.get(handle).keyFp = crypto.randomBytes(32).toString('base64').replace(/=+$/, '');
        } else vaultPut({ handle, username: user }, null);
        if (x.keepPassword !== true) vaultPut({ handle, password: null }, null);
        if (!pin) state.hostKeys.set(t.id, { targetId: t.id, alg: k.alg, sha256: k.sha256, source: 'confirmed', pinnedBy: null, pinnedAt: iso(now) });
        const from = x.restrictFrom !== false ? (t.listener ? ['192.168.2.10'] : [HUB]) : [];
        const pub = state.vault.get(handle).publicKey;
        return { ok: true, steps, account, user, path: user === 'root' ? '/root/.ssh/authorized_keys' : '/home/' + user + '/.ssh/authorized_keys', from,
          fingerprint: { alg: 'ssh-ed25519', sha256: state.vault.get(handle).keyFp || 'K'.repeat(43) }, hostKey: { alg: k.alg, sha256: k.sha256 }, publicKey: pub,
          line: (from.length ? 'from="' + from.join(',') + '",' : '') + 'no-agent-forwarding,no-X11-forwarding,no-port-forwarding ' + pub, credential: handle, attemptsLeft: left };
      },
      'remote.testKey': async (a) => {
        need();
        const t = normalise(a.target);
        endpoint(t);
        if (v11 && a.credential === CORE) {
          coreAllowed();
          const l = core.lines.get(t.id);
          if (!l || l.kind !== 'target' || l.key !== tkey(t)) throw hostError('ERR_REMOTE_CORE_KEY_NOT_INSTALLED', 'lineFor or installKey first');
          const left0 = rateTake(t.id);
          if (left0 < 0) return { ok: false, steps: [], attemptsLeft: 0, credential: CORE, error: { code: 'rate_limited', step: null } };
          state.calls.push({ op: 'testKey', target: t, core: true, account: a.account || l.account });
          const code0 = o && typeof o.testKey === 'function' ? await o.testKey(t) : null;
          const steps0 = [{ id: 'connect', state: code0 ? 'fail' : 'done', ms: 300, detail: null }, { id: 'hostkey', state: code0 ? 'skip' : 'done', ms: 5, detail: null }];
          if (code0) return { ok: false, steps: steps0, attemptsLeft: left0, credential: CORE, error: { code: code0, step: 'connect' } };
          Object.assign(l, { state: 'ok', applied: core.fingerprints.slice(), account: a.account || l.account, error: null });
          if (!state.hostKeys.has(t.id)) { const k0 = hostKeyOf(t); state.hostKeys.set(t.id, { targetId: t.id, alg: k0.alg, sha256: k0.sha256, source: 'trust', pinnedBy: null, pinnedAt: iso(Date.now()) }); }
          return { ok: true, steps: steps0, attemptsLeft: left0, credential: CORE, keys: 'all' };
        }
        const e = a.credential == null ? null : state.vault.get(String(a.credential));
        if (!e || !e.secret.privateKey) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'a vault entry with a key');
        const left = rateTake(t.id);
        if (left < 0) return { ok: false, steps: [], attemptsLeft: 0, error: { code: 'rate_limited', step: null } };
        state.calls.push({ op: 'testKey', target: t });
        const code = o && typeof o.testKey === 'function' ? await o.testKey(t) : null;
        const steps = [{ id: 'connect', state: code ? 'fail' : 'done', ms: 300, detail: null }, { id: 'hostkey', state: code ? 'skip' : 'done', ms: 5, detail: null }];
        return code ? { ok: false, steps, attemptsLeft: left, error: { code, step: 'connect' } } : { ok: true, steps, attemptsLeft: left };
      },
      'remote.removeKey': async (a) => {
        need();
        const t = normalise(a.target);
        endpoint(t);
        if (v11 && a.credential === CORE) {
          const l = core.lines.get(t.id);
          state.calls.push({ op: 'removeKey', target: t, core: true });
          if (!l) return { removedRemote: false, reason: 'not_installed' };
          if (o && o.removeKeyOffline) { l.state = 'line_present'; l.error = 'unreachable'; return { removedRemote: false, reason: 'unreachable' }; }
          core.lines.delete(t.id);
          return { removedRemote: true, found: true, path: '/home/' + (l.account || 'user') + '/.ssh/authorized_keys' };
        }
        const e = a.credential == null ? null : state.vault.get(String(a.credential));
        if (!e || !e.secret.privateKey) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'a vault entry with a key');
        state.calls.push({ op: 'removeKey', target: t });
        if (o && o.removeKeyOffline) return { removedRemote: false, reason: 'unreachable' };
        return { removedRemote: true, found: true, path: '/home/' + (e.secret.username || 'user') + '/.ssh/authorized_keys' };
      },
      'remote.tmux.kill': async (a) => {
        need();
        const t = normalise(a.target);
        endpoint(t);
        const e = a.credential == null ? null : state.vault.get(String(a.credential));
        if (v11 && a.credential === CORE) coreAdmit(t);
        else if (!e || !e.secret.username) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'a vault entry with the username');
        const v = o && o.tmux ? o.tmux[t.id] : undefined;
        if (v === 'unpinned') throw hostError('ERR_REMOTE_HOST_KEY_UNPINNED', 'no host key pinned');
        if (v === 'mismatch') throw hostError('ERR_REMOTE_HOST_KEY_MISMATCH', 'the host key changed');
        const sx = a.session && typeof a.session === 'object' ? a.session : {};
        if (typeof sx.id !== 'string' || !/^\$\d{1,6}$/.test(sx.id)) throw hostError('ERR_INVALID', 'session.id: $<n>');
        const wx = a.window == null ? null : a.window;
        if (wx && (typeof wx.id !== 'string' || !/^@\d{1,6}$/.test(wx.id))) throw hostError('ERR_INVALID', 'window.id: @<n>');
        const list = tmuxOf(t.id);
        const i = list.findIndex((x) => x.id === sx.id);
        if (i < 0) throw hostError('ERR_REMOTE_TMUX_GONE', 'no such session');
        if ((sx.name != null && list[i].name !== sx.name) || (sx.created != null && list[i].created !== sx.created)) throw hostError('ERR_REMOTE_TMUX_CHANGED', 'another session has this id now');
        state.calls.push({ op: 'tmux.kill', target: t, session: sx.id, window: wx ? wx.id : null });
        if (wx) {
          const w = list[i].win.findIndex((y) => y.id === wx.id);
          if (w < 0) throw hostError('ERR_REMOTE_TMUX_GONE', 'no such window');
          list[i].win.splice(w, 1);
          if (list[i].win.length) return { killed: 'window', session: sx.id, window: wx.id, sessionEnded: false };
        }
        list.splice(i, 1);
        return { killed: wx ? 'window' : 'session', session: sx.id, window: wx ? wx.id : null, sessionEnded: true };
      },
      'remote.enrollment.create': async (a) => {
        need();
        const actor = (Array.isArray(opts.users) ? opts.users : []).find((u) => u.id === Number(a.actorId));
        if (!actor || actor.role !== 'admin' || actor.enabled === false || !personCtx || !personCtx.has(actor.id)) throw hostError('ERR_REMOTE_FORBIDDEN', 'only an administrator, in a request of his');
        const uid = a.userId == null ? actor.id : Number(a.userId);
        const u = (Array.isArray(opts.users) ? opts.users : []).find((x) => x.id === uid);
        if (!u) throw hostError('ERR_NOT_FOUND', 'no such person');
        if (u.enabled === false) throw hostError('ERR_REMOTE_USER_DISABLED', 'the account is disabled');
        if (u.noClient) throw hostError('ERR_REMOTE_NO_CLIENT_ACCESS', 'the role has no client access');
        if (a.name != null && (typeof a.name !== 'string' || a.name.length > 100)) throw hostError('ERR_INVALID', 'name: at most 100 characters');
        const name = typeof a.name === 'string' ? a.name.trim() : '';
        const ticket = 'ce_' + crypto.randomBytes(16).toString('hex');
        const hex = crypto.randomBytes(8).toString('hex').toUpperCase();
        const code = [0, 4, 8, 12].map((i) => hex.slice(i, i + 4)).join('-');
        const expiresAt = iso(Date.now() + 600000);
        state.enrollments.set(ticket, { ticket, code, userId: uid, name, expiresAt, state: 'waiting', peerId: null, peerName: null, vpnIp: null, handshakeAt: null, tokenDeviceId: null, platform: null });
        state.calls.push({ op: 'enrollment.create', actor: actor.id, user: uid, name });
        return { ticket, code, expiresAt, url: (o && o.serverUrl) || 'https://gate.example.test' };
      },
      'remote.enrollment.status': async (a) => {
        need();
        const e = state.enrollments.get(String(a.ticket));
        if (!e) throw hostError('ERR_NOT_FOUND', 'no such ticket');
        if (e.state === 'waiting' && Date.parse(e.expiresAt) < Date.now()) e.state = 'expired';
        const { ticket: _t, code: _c, userId: _u, name: _n, ...v } = e;
        return { ...v };
      },
      'remote.enrollment.revoke': async (a) => {
        need();
        const e = state.enrollments.get(String(a.ticket));
        if (!e) throw hostError('ERR_NOT_FOUND', 'no such ticket');
        if (e.state === 'waiting') e.state = 'revoked';
        return { revoked: e.state === 'revoked', state: e.state };
      },
      // v17: the agent /agent.sh installs, and the line without a code — null without an https address
      'remote.enrollment.agent': async () => {
        need();
        if (!v17) throw hostError('ERR_UNKNOWN_API', 'unknown host API');
        const url = ((o && o.serverUrl) || 'https://gate.example.test') + '/agent.sh';
        return url.startsWith('https://') ? { version: (o && o.agentVersion) || '1.7.0', url, wget: `wget -qO- ${url} | sh`, curl: `curl -fsSL ${url} | sh` } : null;
      },
      // v12: the one line (GateControl services/remote/agentScript) — null without an https address
      'remote.enrollment.installer': async (a) => {
        need();
        if (!v12) throw hostError('ERR_UNKNOWN_API', 'unknown host API');
        const base = (o && o.serverUrl) || 'https://gate.example.test';
        if (!base.startsWith('https://')) return null;
        if (!/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(String(a.code)) || (a.ssh === false && a.desktop !== true)) throw hostError('ERR_INVALID', 'code');
        if (a.account != null && (!/^[a-z_][a-z0-9_-]{0,31}$/.test(a.account) || a.account === 'root')) throw hostError('ERR_INVALID', 'account');
        const word = (s) => (/^[A-Za-z0-9._:/@%+=,-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'");
        const args = [...(a.ssh !== false && a.account && a.account !== 'gcwartung' ? ['--user', a.account] : []), ...(a.name ? ['--name', word(a.name)] : []),
          ...(a.ssh === false ? ['--no-ssh'] : (a.tmux === false ? ['--no-tmux'] : [])), ...(a.desktop === true ? ['--desktop'] : []), ...(a.open === true ? ['--open'] : [])];
        const url = base + '/agent.sh';
        const run = [`| GC_CODE=${a.code} sh -s --`, ...args].join(' ');
        return { url, wget: `wget -qO- ${url} ${run}`, curl: `curl -fsSL ${url} ${run}` };
      },
    } : {}),
    'remote.gateways': async () => { need(); return { gateways: cfg.gateways.map((g) => ({ peerId: g.peerId, name: g.name, online: g.online !== false })), pools: cfg.pools.map((p) => ({ poolId: p.poolId, name: p.name })) }; },
  };

  // ─── v11: the GateControl SSH key of the core and the gateways with „Fernwartung per SSH“ ───
  const CORE = 'gc:server';
  const FP_RE = /^SHA256:[A-Za-z0-9+/]{43}$/;
  const USER_RE = /^[A-Za-z0-9._][A-Za-z0-9._@-]{0,63}\$?$/;
  const core = state.core;
  const coreKeyOf = (fp) => 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + crypto.createHash('sha256').update('core:' + fp).digest('base64').replace(/=+$/, '').slice(0, 43);
  const tkey = (t) => [t.listener || null, t.host || null, t.port || null, t.gatewayPeerId || null].join('|');
  function coreAllowed() { if (!core.allowed) throw hostError('ERR_REMOTE_CORE_KEY_OFF', 'the GateControl SSH key is not released'); }
  function coreAdmin(actorId) {
    const uid = Number(actorId);
    const u = (Array.isArray(opts.users) ? opts.users : []).find((x) => x.id === uid);
    if (!u || u.role !== 'admin' || u.enabled === false || !personCtx || !personCtx.has(uid)) throw hostError('ERR_REMOTE_CORE_KEY_FORBIDDEN', 'only an administrator in a request');
  }
  function coreGuard(t, ep) {
    if (ep && ep.host && cfg.gateways.some((g) => g.vpnIp === ep.host)) throw hostError('ERR_REMOTE_CORE_KEY_GATEWAY', 'a gateway opens through gatewaySsh.open');
    if (!t.listener && ep && ep.host === HUB) throw hostError('ERR_REMOTE_CORE_KEY_GATEWAY', 'not the server itself');
  }
  function lineView(l) {
    let st = l.state;
    if (st === 'ok') st = core.fingerprints.every((f) => l.applied.includes(f)) ? 'confirmed' : (l.kind === 'agent' && l.helper ? 'waiting' : (l.applied.some((f) => core.fingerprints.includes(f)) ? 'old' : 'missing'));
    return { targetId: l.targetId, kind: l.kind, state: st, account: l.account, keys: l.applied.map((f) => (f === core.fingerprints[core.fingerprints.length - 1] && core.fingerprints.length > 1 ? 'next' : (core.fingerprints.includes(f) ? 'current' : 'old'))), error: l.error || null };
  }
  /** v11: may the core's key go to this target now (session, tmux)? */
  function coreAdmit(t) {
    coreAllowed();
    const l = core.lines.get(t.id);
    if (!l || l.state !== 'ok' || l.key !== tkey(t) || !l.applied.some((f) => core.fingerprints.includes(f))) throw hostError('ERR_REMOTE_CORE_KEY_NOT_INSTALLED', 'the GateControl SSH key is not put in on this target');
    if (!state.hostKeys.has(t.id)) throw hostError('ERR_REMOTE_CORE_KEY_HOST_UNPINNED', 'the host key of this target is not pinned yet');
    return l;
  }
  const coreLines = (t, from) => core.fingerprints.map((f) => (from.length ? 'from="' + from.join(',') + '",' : '') + 'no-agent-forwarding,no-X11-forwarding,no-port-forwarding,no-user-rc ' + coreKeyOf(f) + ' gatecontrol:' + t.id);
  if (v11) {
    Object.assign(api, {
      'remote.coreKey.info': async () => { need(); return { allowed: core.allowed, fingerprint: core.fingerprints[0], next: core.fingerprints[1] || null, rotating: core.fingerprints.length > 1, reference: CORE, lines: [...core.lines.values()].map(lineView) }; },
      'remote.coreKey.lineFor': async (a) => {
        need(); coreAllowed(); coreAdmin(a.actorId);
        const t = normalise(a.target);
        const ep = endpoint(t);
        coreGuard(t, ep);
        if (typeof a.account !== 'string' || !USER_RE.test(a.account)) throw hostError('ERR_INVALID', 'account');
        const from = a.restrictFrom === false ? [] : (t.listener ? ['192.168.2.10'] : [HUB]);
        core.lines.set(t.id, { targetId: t.id, kind: 'target', account: a.account, key: tkey(t), applied: [], state: 'pending', helper: false, error: null });
        state.calls.push({ op: 'coreKey.lineFor', target: t, account: a.account });
        const lines = coreLines(t, from);
        return { lines, line: lines.join('\n'), from, comment: 'gatecontrol:' + t.id, fingerprints: core.fingerprints.slice(), account: a.account, credential: CORE };
      },
      'remote.coreKey.adopt': async (a) => {
        need(); coreAllowed(); coreAdmin(a.actorId);
        const t = normalise(a.target);
        coreGuard(t, endpoint(t));
        const e = a.credential == null ? null : state.vault.get(String(a.credential));
        if (!e || !e.secret.privateKey) throw hostError('ERR_REMOTE_CREDENTIAL_REQUIRED', 'a vault entry with a key');
        const account = a.account || e.secret.username;
        state.calls.push({ op: 'coreKey.adopt', target: t, account });
        const code = typeof ck.adopt === 'function' ? await ck.adopt(t) : null;
        if (code) return { ok: false, credential: null, error: { code } };
        core.lines.set(t.id, { targetId: t.id, kind: a.kind === 'agent' ? 'agent' : 'target', account, key: tkey(t), applied: core.fingerprints.slice(), state: 'ok', helper: false, error: null });
        return { ok: true, credential: CORE, account, from: t.listener ? ['192.168.2.10'] : [HUB], fingerprints: core.fingerprints.slice(), replaced: 1 };
      },
      'remote.coreKey.update': async (a) => {
        need(); coreAllowed();
        const t = normalise(a.target);
        const l = core.lines.get(t.id);
        if (!l || l.state === 'pending' || l.key !== tkey(t)) throw hostError('ERR_REMOTE_CORE_KEY_NOT_INSTALLED', 'no line for this target');
        state.calls.push({ op: 'coreKey.update', target: t });
        const code = typeof ck.update === 'function' ? await ck.update(t) : null;
        if (code) { l.state = code === 'unreachable' ? 'offline' : 'missing'; l.error = code; } else { l.state = 'ok'; l.applied = core.fingerprints.slice(); l.error = null; }
        return lineView(l);
      },
      'remote.coreKey.agentKeys': async () => {
        need();
        return core.allowed ? { allowed: true, keys: core.fingerprints.map(coreKeyOf), fingerprints: core.fingerprints.slice(), from: [HUB], rotating: core.fingerprints.length > 1 }
          : { allowed: false, keys: [], fingerprints: [], from: [], rotating: false };
      },
      'remote.coreKey.report': async (a) => {
        need();
        const t = normalise(a.target);
        if (t.listener || t.gatewayPeerId) throw hostError('ERR_INVALID', 'an agent is reached directly');
        coreGuard(t, endpoint(t));
        if (typeof a.deviceId !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(a.deviceId)) throw hostError('ERR_INVALID', 'deviceId');
        const applied = Array.isArray(a.applied) ? a.applied.filter((x) => typeof x === 'string' && FP_RE.test(x)).slice(0, 2) : null;
        if (!applied) throw hostError('ERR_INVALID', 'applied');
        state.calls.push({ op: 'coreKey.report', target: t, account: a.account, applied: applied.slice(), helper: a.helper === true, error: a.error || null });
        if (!applied.length) { core.lines.delete(t.id); return { state: 'removed', credential: null }; }
        if (typeof a.account !== 'string' || !USER_RE.test(a.account) || a.account === 'root') throw hostError('ERR_INVALID', 'account, never root');
        const ok = applied.some((f) => core.fingerprints.includes(f));
        const l = { targetId: t.id, kind: 'agent', account: a.account, key: tkey(t), applied, state: ok ? 'ok' : (a.error ? 'error' : 'missing'), helper: a.helper === true, error: a.error || (ok ? null : 'old_key') };
        core.lines.set(t.id, l);
        return { state: lineView(l).state, credential: ok && core.allowed ? CORE : null };
      },
      'remote.coreKey.forget': async (a) => { need(); return { removed: core.lines.delete(String(a.targetId)) }; },
      'remote.gatewaySsh.list': async () => {
        need();
        const allowed = core.gatewaysAllowed;
        return { allowed, share: core.share, gateways: allowed ? core.gateways.map((g) => ({ ...g })) : [] };
      },
      'remote.gatewaySsh.end': async (a) => {
        need();
        const reason = a.reason == null ? 'ended_by_plugin' : a.reason;
        if (typeof a.ref !== 'string' || !['ended_by_plugin', 'access_revoked', 'device_blocked'].includes(reason)) throw hostError('ERR_INVALID', 'ref, reason');
        const t = state.tickets.get(a.ref);
        if (!t || !t.core) return { ended: 0, tickets: 0 };
        if (v15 && a.files === true) {
          if (!t.files) return { ended: 0, tickets: 0 };
          t.files = null;
          state.calls.push({ op: 'gatewaySsh.end', ref: a.ref, reason, files: true });
          return { ended: 0, tickets: 1 };
        }
        state.tickets.delete(a.ref);
        state.calls.push({ op: 'gatewaySsh.end', ref: a.ref, reason });
        return { ended: t.opened ? 1 : 0, tickets: 1 };
      },
      'remote.gatewaySsh.open': async (a) => {
        need();
        const uid = Number(a.user);
        if (!Number.isSafeInteger(uid) || uid <= 0) throw hostError('ERR_INVALID', 'user');
        const u = (Array.isArray(opts.users) ? opts.users : []).find((x) => x.id === uid);
        if (!u || u.enabled === false || !personCtx || !personCtx.has(uid)) throw hostError('ERR_REMOTE_FORBIDDEN', 'only for the person of a request in flight');
        if (u.role !== 'admin' && !core.share) throw hostError('ERR_REMOTE_FORBIDDEN', 'administrators only');
        const g = core.gateways.find((x) => x.peerId === Number(a.peerId));
        if (!g || !core.gatewaysAllowed) throw hostError('ERR_NOT_FOUND', 'no such gateway');
        if (!g.canOpen) throw hostError('ERR_REMOTE_NOT_CAPABLE', 'not set up');
        // v15: files { mode, sudo? }, none while the core does not allow files on gateways (core.files)
        if (a.files != null && (!v15 || typeof a.files !== 'object' || !['view', 'control'].includes(a.files.mode))) throw hostError('ERR_INVALID', 'files');
        const files = v15 && a.files && core.files ? { mode: a.files.mode, sudo: a.files.sudo === true } : null;
        const ref = crypto.randomBytes(32).toString('base64url').slice(0, 43);
        state.calls.push({ op: 'gatewaySsh.open', peerId: g.peerId, user: uid, record: a.record });
        state.tickets.set(ref, { ref, userId: uid, target: { id: 'gw-' + g.peerId, name: g.name }, protocol: 'ssh', mode: 'control', engine: 'term', record: a.record !== false, core: true, files, openBy: Date.now() + 120000, opened: false });
        return { ref, url: '/remote/session/' + ref, expiresAt: iso(Date.now() + 120000), record: a.record !== false, recordAvailable: true, confirm: 'page', ...(v15 ? { files } : {}) };
      },
    });
  }
  /** v11: installKey { coreKey: true } — the core's line(s), registered; no vault entry. */
  async function coreInstall(t, x, login, account) {
    coreAllowed();
    coreAdmin(x.actorId);
    coreGuard(t, endpoint(t));
    state.calls.push({ op: 'installKey', target: t, account, core: true, restrictFrom: x.restrictFrom !== false, sudo: x.sudoPassword != null, confirm: !!(x.hostKey && x.hostKey.confirm) });
    const steps = [];
    const left = rateTake(t.id);
    const fail2 = (code, step) => {
      for (const id of ['connect', 'hostkey', 'install', 'test']) if (!steps.some((s) => s.id === id)) steps.push({ id, state: id === step ? 'fail' : 'skip', ms: 0, detail: null });
      return { ok: false, steps, account: account === 'root' ? 'root' : login.username, path: null, from: [], fingerprint: null, attemptsLeft: Math.max(0, left), error: { code, step } };
    };
    if (left < 0) return fail2('rate_limited', null);
    const k = hostKeyOf(t);
    const pin = state.hostKeys.get(t.id);
    steps.push({ id: 'connect', state: 'done', ms: 400, detail: 'OpenSSH 9.6' });
    if (pin && (pin.sha256 !== k.sha256 || pin.alg !== k.alg)) return fail2('host_key_mismatch', 'hostkey');
    if (!pin) {
      const c = x.hostKey && typeof x.hostKey === 'object' ? String(x.hostKey.confirm || '').replace(/^SHA256:/, '') : '';
      if (!c) return fail2('host_key_unpinned', 'hostkey');
      if (c !== k.sha256) return fail2('host_key_rejected', 'hostkey');
    }
    const scripted = o && typeof o.installKey === 'function' ? await o.installKey(t, { account, username: login.username, sudo: x.sudoPassword != null, restrictFrom: x.restrictFrom, core: true }) : null;
    if (scripted && ['auth_failed', 'unreachable', 'timeout', 'password_auth_off'].includes(scripted)) { steps.length = 0; return fail2(scripted, 'connect'); }
    steps.push({ id: 'hostkey', state: 'done', ms: 10, detail: pin ? 'pinned' : 'confirmed' });
    if (scripted && ['sudo_password', 'sudo_denied', 'write_failed', 'not_posix'].includes(scripted)) return fail2(scripted, 'install');
    steps.push({ id: 'install', state: 'done', ms: 200, detail: null });
    steps.push({ id: 'test', state: 'done', ms: 500, detail: null });
    if (!pin) state.hostKeys.set(t.id, { targetId: t.id, alg: k.alg, sha256: k.sha256, source: 'trust', pinnedBy: null, pinnedAt: iso(Date.now()) });
    const user = account === 'root' ? 'root' : login.username;
    core.lines.set(t.id, { targetId: t.id, kind: 'target', account: user, key: tkey(t), applied: core.fingerprints.slice(), state: 'ok', helper: false, error: null });
    const from = x.restrictFrom !== false ? (t.listener ? ['192.168.2.10'] : [HUB]) : [];
    const lines = coreLines(t, from);
    return { ok: true, steps, account, user, path: user === 'root' ? '/root/.ssh/authorized_keys' : '/home/' + user + '/.ssh/authorized_keys', from,
      fingerprint: { alg: 'ssh-ed25519', sha256: core.fingerprints[core.fingerprints.length - 1].slice(7) }, hostKey: { alg: k.alg, sha256: k.sha256 }, publicKey: coreKeyOf(core.fingerprints[0]),
      line: lines.join('\n'), lines, credential: CORE, attemptsLeft: left };
  }
  /** v11: fire the hooks gatewaySshChanged / coreKeyChanged */
  async function fireCore(list, ev) { for (const fn of list.slice()) { try { await fn(Object.freeze({ ...ev })); } catch { /* the host only logs */ } } }

  /** v9: the host key of a target as a scan would see it */
  function hostKeyOf(t) {
    const x = o && typeof o.hostKeyOf === 'function' ? o.hostKeyOf(t) : null;
    if (x && x.error) throw hostError(x.error, 'scan failed');
    if (x) return { alg: x.alg || 'ssh-ed25519', sha256: String(x.sha256).replace(/^SHA256:/, '') };
    return { alg: 'ssh-ed25519', sha256: crypto.createHash('sha256').update('hostkey:' + t.id).digest('base64').replace(/=+$/, '') };
  }
  /** v9: the tmux sessions of a target (a copy of opts.remote.tmux that tmux.kill changes) */
  function tmuxOf(id) {
    if (!state.tmux.has(id)) {
      const v = o && o.tmux ? o.tmux[id] : undefined;
      state.tmux.set(id, (Array.isArray(v) ? v : []).map((x, i) => ({ attached: 0, created: null, activity: null, id: '$' + (i + 1), ...x,
        win: (x.win || [{ name: 'bash', command: 'bash' }]).map((w, j) => ({ id: '@' + (i * 10 + j + 1), index: j, active: j === 0, panes: 1, ...w })) })));
    }
    return state.tmux.get(id);
  }
  function tmuxView(x, windows) {
    const { win, ...v } = x;
    return windows ? { attachable: TMUX_RE.test(x.name), ...v, windows: win.map((w) => ({ ...w })), windowCount: win.length } : { attachable: TMUX_RE.test(x.name), ...v, windows: win.length };
  }
  /** v9: an attempt of installKey / testKey for a target → the attempts left after it, -1 when none is left (5 in 10 minutes) */
  function rateTake(id) {
    const now = Date.now();
    const tries = (state.installs.get(id) || []).filter((ts) => now - ts < 600000);
    if (tries.length >= 5) { state.installs.set(id, tries); return -1; }
    tries.push(now);
    state.installs.set(id, tries);
    return 5 - tries.length;
  }

  async function closeRow(r, reason) {
    const now = Date.now();
    r.endedAt = now;
    r.durationSeconds = Math.max(0, Math.round((now - r.startedAt) / 1000));
    r.endReason = reason;
    const phase = ['normal', 'ended_by_plugin', 'sender', 'viewer'].includes(reason) ? 'end' : 'abort';
    if (r.recordingId) {
      state.recordings.push({ id: r.recordingId, sessionId: r.id, targetId: r.targetId, userId: r.userId, protocol: r.protocol, format: r.engine === 'term' ? 'asciicast' : 'guac',
        status: 'ready', bytes: 4096, durationSeconds: r.durationSeconds, startedAt: iso(r.startedAt), endedAt: iso(now), createdAt: iso(now) });
    }
    await emit({ phase, sessionId: r.id, ref: v13 && !v14 ? null : r.ref, targetId: r.targetId, userId: r.userId, protocol: r.protocol, mode: r.mode, record: !!r.record,
      ...(v3 ? { engine: r.engine, via: r.via, recordingId: r.recordingId || null } : {}), startedAt: iso(r.startedAt), reason, durationSeconds: r.durationSeconds, endedAt: iso(now) });
  }

  function gcPart(call) {
    const listener = (x) => call('remote.listener', { target: x && typeof x === 'object' ? x : {} });
    listener.remove = (key) => call('remote.listener.remove', { key });
    const ob = (x) => (x && typeof x === 'object' ? x : {});
    return Object.freeze({
      version: v17 ? 17 : v16 ? 16 : v15 ? 15 : v14 ? 14 : v13 ? 13 : v12 ? 12 : v11 ? 11 : v10 ? 10 : v9 ? 9 : v7 ? 7 : v6 ? 6 : (v5 ? 5 : (v4 ? 4 : (v3 ? 3 : (v2 ? 2 : 1)))),
      ...(v4 ? { screen: (x) => call('remote.screen', ob(x)) } : {}),
      session: (x) => call('remote.session', ob(x)),
      end: (x) => call('remote.end', ob(x)),
      sessions: (x) => call('remote.sessions', ob(x)),
      vault: Object.freeze({
        put: (entry) => call('remote.vault.put', { entry: ob(entry) }),
        remove: (handle) => call('remote.vault.remove', { handle }),
        info: (handle) => call('remote.vault.info', { handle }),
        list: () => call('remote.vault.list', {}),
        ...(v3 ? { generate: (x) => call('remote.vault.generate', ob(x)) } : {}),
      }),
      ...(v3 ? {
        tmux: Object.freeze({ list: (target, x) => call('remote.tmux.list', { ...ob(x), target: ob(target) }),
          ...(v9 ? { kill: (target, x) => call('remote.tmux.kill', { ...ob(x), target: ob(target) }) } : {}) }),
        hostKeys: Object.freeze({ pin: (x) => call('remote.hostKeys.pin', ob(x)), list: () => call('remote.hostKeys.list', {}), remove: (targetId) => call('remote.hostKeys.remove', { targetId }),
          ...(v9 ? { scan: (target) => call('remote.hostKeys.scan', { target: ob(target) }) } : {}) }),
      } : {}),
      ...(v9 ? {
        installKey: (target, x) => call('remote.installKey', { ...ob(x), target: ob(target) }),
        testKey: (target, x) => call('remote.testKey', { ...ob(x), target: ob(target) }),
        removeKey: (target, x) => call('remote.removeKey', { ...ob(x), target: ob(target) }),
        ...(v11 ? {
          coreKey: Object.freeze({
            info: () => call('remote.coreKey.info', {}),
            lineFor: (target, x) => call('remote.coreKey.lineFor', { ...ob(x), target: ob(target) }),
            adopt: (target, x) => call('remote.coreKey.adopt', { ...ob(x), target: ob(target) }),
            update: (target) => call('remote.coreKey.update', { target: ob(target) }),
            agentKeys: () => call('remote.coreKey.agentKeys', {}),
            report: (target, x) => call('remote.coreKey.report', { ...ob(x), target: ob(target) }),
            forget: (targetId) => call('remote.coreKey.forget', { targetId }),
          }),
          gatewaySsh: Object.freeze({
            list: () => call('remote.gatewaySsh.list', {}),
            open: (x) => call('remote.gatewaySsh.open', ob(x)),
            ...(v14 ? { end: (x) => call('remote.gatewaySsh.end', ob(x)) } : {}),
          }),
        } : {}),
        enrollment: Object.freeze({
          create: (x) => call('remote.enrollment.create', ob(x)),
          status: (ticket) => call('remote.enrollment.status', { ticket }),
          revoke: (ticket) => call('remote.enrollment.revoke', { ticket }),
          ...(v12 ? { installer: (x) => call('remote.enrollment.installer', ob(x)) } : {}),
          ...(v17 ? { agent: () => call('remote.enrollment.agent', {}) } : {}),
        }),
      } : {}),
      probe: (target) => call('remote.probe', { target: ob(target) }),
      wake: (target, x) => call('remote.wake', { target: ob(target), ...(v7 && x && x.user != null ? { user: x.user } : {}) }),
      ...(v7 ? { candidates: (x) => call('remote.candidates', ob(x)), scan: (target, ports) => call('remote.scan', { target: ob(target), ports: Array.isArray(ports) ? ports : [] }) } : {}),
      listener: Object.freeze(listener),
      listeners: () => call('remote.listeners', {}),
      recordings: Object.freeze({
        available: () => call('remote.recordings.available', {}),
        list: (x) => call('remote.recordings.list', ob(x)),
        stream: (id, x) => call('remote.recordings.stream', { ...ob(x), id }),
        remove: (id) => call('remote.recordings.remove', { id }),
      }),
      ...(next ? { gateways: () => call('remote.gateways', {}) } : {}),
      ...(v2 ? { hubAddress: () => call('remote.hubAddress', {}), peerAddress: (userId, deviceId) => call('remote.peerAddress', { userId, deviceId }) } : {}),
      on: (name, handler) => {
        const list = name === 'session' ? state.handlers : (v11 && name === 'gatewaySsh' ? core.gwHandlers : (v11 && name === 'coreKey' ? core.coreHandlers : null));
        if (!list || typeof handler !== 'function') throw new TypeError("gc.remote.on('session', handler)");
        list.push(handler);
        return () => { const i = list.indexOf(handler); if (i >= 0) list.splice(i, 1); };
      },
    });
  }

  /** The person opens the session page: a tunnel → { sessionId } (event phase start). */
  async function open(ref, x = {}) {
    const t = state.tickets.get(ref);
    if (!t) throw new Error('mock host: no such ticket');
    if (!t.opened && Date.now() > t.openBy) throw new Error('mock host: ticket expired');
    t.opened = true;
    const r = { id: ++state.seq, ref, targetId: t.target.id, targetName: t.target.name, userId: t.userId, protocol: t.protocol, mode: x.files ? t.files.mode : t.mode, startedAt: Date.now(), endedAt: null,
      engine: x.files ? 'files' : (t.engine || 'guac'), via: x.via === 'app' ? 'app' : 'browser', record: !!t.record, recordingId: t.record ? 'rr_' + crypto.randomBytes(16).toString('hex') : null };
    state.rows.push(r);
    await emit({ phase: 'start', sessionId: r.id, ref, targetId: r.targetId, userId: r.userId, protocol: r.protocol, mode: r.mode, record: r.record,
      ...(v3 ? { engine: r.engine, via: r.via, recordingId: r.recordingId, ...(r.engine === 'term' ? { hostKey: x.hostKey || { alg: 'ssh-ed25519', sha256: 'A'.repeat(43) } } : {}) } : {}), startedAt: iso(r.startedAt) });
    return { sessionId: r.id, recordingId: r.recordingId };
  }
  /** v3: the person opened a playback ticket → event phase recording_viewed. */
  async function view(ref) {
    const p = state.plays.get(ref);
    if (!p) throw new Error('mock host: no such playback ticket');
    state.plays.delete(ref);
    await emit({ phase: 'recording_viewed', recordingId: p.recordingId, targetId: p.targetId, userId: p.userId, at: iso(Date.now()) });
  }
  /** v3: a terminal that never got ready (e.g. host_key_mismatch) — only the abort event, as the core sends it. */
  async function abortTerm(ref, reason) {
    const t = state.tickets.get(ref);
    if (!t) throw new Error('mock host: no such ticket');
    await emit({ phase: 'abort', sessionId: ++state.seq, ref, targetId: t.target.id, userId: t.userId, protocol: t.protocol, mode: t.mode, record: false,
      engine: t.engine, via: 'browser', recordingId: null, startedAt: iso(Date.now()), reason, durationSeconds: 0, endedAt: iso(Date.now()) });
  }
  /** v4: both sides of a screen relay are there → { sessionId } (event phase start, engine screen). */
  async function screenStart(ref, x = {}) {
    const t = state.tickets.get(ref);
    if (!t || t.engine !== 'screen') throw new Error('mock host: no such screen ticket');
    const r = { id: ++state.seq, ref, targetId: t.target.id, targetName: t.target.name, userId: t.userId, protocol: 'screen', mode: t.mode, startedAt: Date.now(), endedAt: null,
      engine: 'screen', via: x.via === 'app' ? 'app' : 'browser', record: false, recordingId: null };
    state.rows.push(r);
    await emit({ phase: 'start', sessionId: r.id, ref, targetId: r.targetId, userId: r.userId, protocol: 'screen', mode: r.mode, record: false, engine: 'screen', via: r.via, recordingId: null, startedAt: iso(r.startedAt) });
    return { sessionId: r.id };
  }
  /** v5: the phone went down to view (for good) → event phase mode. */
  async function screenMode(ref, reason = 'sender') {
    if (!v5) throw new Error('mock host: gc.remote version 5 needed');
    const t = state.tickets.get(ref);
    if (!t || t.engine !== 'screen') throw new Error('mock host: no such screen ticket');
    t.mode = 'view';
    const r = state.rows.find((x) => x.ref === ref && !x.endedAt);
    if (r) r.mode = 'view';
    await emit({ phase: 'mode', sessionId: r ? r.id : null, ref, targetId: t.target.id, userId: t.userId, protocol: 'screen', mode: 'view', record: false, engine: 'screen',
      via: r ? r.via : null, recordingId: null, startedAt: r ? iso(r.startedAt) : null, reason });
  }
  /** v4: the relay of a screen ticket ends (sender / viewer → end, anything else → abort; no row → abort without sessionId). */
  async function screenEnd(ref, reason = 'sender') {
    const t = state.tickets.get(ref);
    if (t) { state.tickets.delete(ref); state.senderRefs.delete(t.senderRef); }
    const r = state.rows.find((x) => x.ref === ref && !x.endedAt);
    if (r) { await closeRow(r, reason); return; }
    if (!t) throw new Error('mock host: no such screen ticket');
    await emit({ phase: 'abort', sessionId: null, ref, targetId: t.target.id, userId: t.userId, protocol: 'screen', mode: t.mode, record: false, engine: 'screen', via: null,
      recordingId: null, startedAt: null, reason, durationSeconds: 0, endedAt: iso(Date.now()) });
  }
  async function close(sessionId, reason = 'normal') {
    const r = state.rows.find((x) => x.id === sessionId && !x.endedAt);
    if (!r) throw new Error('mock host: no such open tunnel');
    await closeRow(r, reason);
  }

  /** The core's facade middleware (src/services/remote/facade.js) around the plugin's hook. */
  async function facade(hook, op, x = {}) {
    const query = {};
    for (const [k, v] of Object.entries(x.query || {})) if (k !== 'ecdhPublicKey' && k !== 'publicKey') query[k] = v;
    const u = x.user || {};
    const payload = {
      op, id: x.id == null ? null : String(x.id), query, body: x.body || null,
      user: { id: u.id || null, tokenId: u.tokenId || null, peerId: u.peerId || null, scopes: u.scopes || ['client', 'client:rdp'], platform: u.platform || null, selfIp: u.selfIp || null },
      ip: x.ip || null,
      ...(next ? { server: { connectHost: (o && o.connectHost) || 'gc.example.test' } } : {}),
    };
    const answer = await hook('clientFacade', payload);
    if (!answer || typeof answer !== 'object' || answer.handled === false) return { handled: false };
    if (answer.guac) {
      try {
        const tk = await api['remote.session']({ user: u.id, ...answer.guac });
        return { status: 200, body: { ok: true, token: 'tok_' + tk.ref.slice(0, 10), wsPath: '/api/v1/remote/guac-tunnel', ttl: 60 }, ticket: tk.ref };
      } catch (e) {
        return { status: e.code === 'ERR_REMOTE_LIMIT' ? 429 : (e.code === 'ERR_REMOTE_UNLICENSED' ? 403 : 409), body: { ok: false, error: e.code } };
      }
    }
    const status = Number.isInteger(answer.status) ? answer.status : 200;
    const body = JSON.parse(JSON.stringify(answer.body || { ok: status < 400 }));
    const KEYS = ['username', 'password', 'username_encrypted', 'password_encrypted', 'credentials', 'credentials_e2ee'];
    if (body.connection) for (const k of KEYS) delete body.connection[k];
    for (const k of KEYS) delete body[k];
    if (answer.credential != null && status < 300) {
      if (!x.query || !x.query.ecdhPublicKey) return { status: 400, body: { ok: false, error: 'ecdh_required' } };
      const e = state.vault.get(answer.credential.handle);
      if (!e || e.readable === false) return { status: 409, body: { ok: false, error: 'credentials_invalid' } };
      const want = Array.isArray(answer.credential.fields) ? answer.credential.fields : ['username', 'password', 'domain'];
      const plain = { username: want.includes('username') ? e.secret.username || null : null, password: want.includes('password') ? e.secret.password || null : null, domain: want.includes('domain') ? e.secret.domain || null : null };
      // stands for ecdhEncrypt(json, key): the test can read what an app would decrypt
      const sealed = { sealedFor: x.query.ecdhPublicKey, data: Buffer.from(JSON.stringify(plain)).toString('base64') };
      if (body.connection) body.connection.credentials_e2ee = sealed; else body.credentials_e2ee = sealed;
    }
    return { status, body };
  }

  /** v9: the agent redeemed the code of a ticket / its first WireGuard handshake */
  /** GateControl itself makes the code of a plan (hook assistantAction): the plugin only gets the ticket → { ticket, code } */
  function enrollIssue(userId, name) {
    const ticket = 'ce_' + crypto.randomBytes(16).toString('hex');
    const hex = crypto.randomBytes(8).toString('hex').toUpperCase();
    const code = [0, 4, 8, 12].map((i) => hex.slice(i, i + 4)).join('-');
    state.enrollments.set(ticket, { ticket, code, userId, name, expiresAt: iso(Date.now() + 600000), state: 'waiting', peerId: null, peerName: null, vpnIp: null, handshakeAt: null, tokenDeviceId: null, platform: null });
    return { ticket, code };
  }
  function enrollExpire(ticket) { const e = state.enrollments.get(ticket); if (e) e.expiresAt = iso(Date.now() - 1); }
  function enrollRedeem(ticket, x = {}) {
    const e = state.enrollments.get(ticket);
    if (!e) throw new Error('mock host: no such ticket');
    Object.assign(e, { state: 'redeemed', tokenDeviceId: String(x.tokenDeviceId || '999'), peerId: x.peerId || 55, peerName: x.peerName || e.name, vpnIp: x.vpnIp || '10.8.0.53', platform: x.platform || 'linux' });
  }
  function enrollHandshake(ticket) {
    const e = state.enrollments.get(ticket);
    if (!e) throw new Error('mock host: no such ticket');
    e.handshakeAt = iso(Date.now());
  }

  return { on, v2, v3, v4, v5, v9, v10, v11, fireGatewaySsh: (ev) => fireCore(core.gwHandlers, ev), fireCoreKey: (ev) => fireCore(core.coreHandlers, ev), api, gcPart, enrollIssue, enrollExpire, enrollRedeem, enrollHandshake, state, open, close, view, abortTerm, screenStart, screenEnd, screenMode, facade, vaultSeed: (entry, source) => vaultPut(entry, source), setUnreadable: (h) => { const e = state.vault.get(h); if (e) e.readable = false; } };
}

module.exports = { install };
