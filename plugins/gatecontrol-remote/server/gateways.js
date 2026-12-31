'use strict';

// 1.10 (gc.remote version 11): gateways with „Fernwartung per SSH“ as devices of the kind `gateway` (source core).
// GateControl keeps everything that matters — the key, the address, the pinned host key, the confirmation before every
// session, one session per gateway and person, the recording, the activity log —; the plugin lists them, decides who
// sees them and asks the core for a ticket (gc.remote.gatewaySsh.open). Never an address, never a credential here.
//
//   reconcile   gatewaySsh.list() → the devices: new ones made, names and states updated, the ones no longer listed
//               removed (switched off, deleted, disabled, not allowed, key revoked). At the start, every 5 minutes and on
//               the hooks gatewaySshChanged / coreKeyChanged. The first run takes the gateways over that exist already
//               and leaves a notice for the devices page („3 Gateways übernommen“).
//   open        „Terminal öffnen …“ → the core's ticket; the session page of the core asks for the confirmation.
//   access      administrators only by default; people or groups only while GateControl allows it („Gateways im
//               Fernzugriff freigeben“, gatewaySsh.list().share) — and then only those named, never „everybody“.
//
// Gateways are not in the apps, not in the old app API and not in the permissions matrix; in the portal only for the
// people named while sharing is allowed (browser only — the confirmation needs the core's page).

const store = require('./store');
const devices = require('./devices');
const rights = require('./rights');
const recheck = require('./recheck');
const files = require('./files');
const config = require('./config');
const { fail, fromHost, clip, posInt } = require('./util');

const NOTICE_KEY = 'remote.gateways.notice';
const SEEN_KEY = 'remote.gateways.seen';
const MODES = ['auto', 'manual', 'update'];
const SETUPS = ['ok', 'open', 'update'];
const SHARE_TTL_MS = 30000;

const v11 = (gc) => !!(gc.remote && gc.remote.version >= 11 && gc.remote.gatewaySsh && typeof gc.remote.gatewaySsh.list === 'function');

const cache = { share: null, at: 0 };
let running = null;

function reset() { cache.share = null; cache.at = 0; running = null; }

/** One gateway of gatewaySsh.list(), checked → { peerId, name, gw } | null */
function clean(g) {
  if (!g || typeof g !== 'object') return null;
  const peerId = posInt(g.peerId);
  if (!peerId) return null;
  const ls = g.lastSession && typeof g.lastSession === 'object' ? g.lastSession : null;
  return {
    peerId, name: clip(g.name, 100) || 'Gateway ' + peerId,
    gw: {
      mode: MODES.includes(g.mode) ? g.mode : null, platform: typeof g.platform === 'string' ? clip(g.platform, 40) || null : null, user: typeof g.user === 'string' ? clip(g.user, 64) || null : null,
      online: typeof g.online === 'boolean' ? g.online : null, setup: SETUPS.includes(g.setup) ? g.setup : 'ok', canOpen: g.canOpen === true,
      keyState: typeof g.keyState === 'string' && /^[a-z_]{1,30}$/.test(g.keyState) ? g.keyState : null,
      lastSession: ls ? { startedAt: typeof ls.startedAt === 'string' ? ls.startedAt.slice(0, 40) : null, endedAt: typeof ls.endedAt === 'string' ? ls.endedAt.slice(0, 40) : null, active: ls.active === true } : null,
    },
  };
}

async function settingsGet(gc, key) {
  try { const v = await gc.settings.get(key); return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; }
}
async function settingsSet(gc, key, v) {
  try { await gc.settings.set(key, v); } catch (e) { gc.log.debug('setting not stored', (e && e.code) || 'error'); }
}

/** "the device list changed" to the portal tabs (ids only). */
async function emitChanged(gc, ids) {
  if (!ids.length || !gc.events || typeof gc.events.emit !== 'function') return;
  try {
    const users = ((await gc.users.list()) || []).map((u) => u.id).slice(0, 500);
    if (users.length) await gc.events.emit({ users, type: 'devices', data: { changed: ids.slice(0, 50) } });
  } catch { /* nobody listens */ }
}

/**
 * Reconcile the gateway devices with gatewaySsh.list() → { added, removed, updated, share } (null without version 11 or when
 * the list failed — nothing is removed then). One run at a time.
 */
function reconcile(gc, now = Date.now()) {
  if (!v11(gc)) return Promise.resolve(null);
  if (running) return running;
  running = run(gc, now).finally(() => { running = null; });
  return running;
}

async function run(gc, now) {
  let r;
  try { r = await gc.remote.gatewaySsh.list(); } catch (e) { gc.log.debug('gateway list failed', (e && e.code) || 'error'); return null; }
  const share = !!(r && r.share === true);
  cache.share = share;
  cache.at = now;
  const list = r && r.allowed === true && Array.isArray(r.gateways) ? r.gateways.map(clean).filter(Boolean) : [];
  const rows = await store.all(gc, "SELECT * FROM devices WHERE kind = 'gateway'");
  const byPeer = new Map(rows.map((x) => [x.core_peer_id, x]));
  const seen = await settingsGet(gc, SEEN_KEY);
  const added = [];
  const updated = [];
  const removed = [];
  for (const g of list) {
    const row = byPeer.get(g.peerId);
    byPeer.delete(g.peerId);
    if (row) {
      const d = devices.fromRow(row);
      const config = devices.configChange(d.config, { ...d.config, gw: g.gw });
      if (d.name !== g.name || JSON.stringify(d.config.gw || null) !== JSON.stringify(g.gw)) {
        await store.run(gc, `UPDATE devices SET name = ?, config = ${config.sql}, last_check = ?, updated_at = ? WHERE id = ?`, [g.name, ...config.params, now, now, d.id]);
        updated.push(d.id);
      }
      continue;
    }
    const config = { ...devices.DEFAULTS, host: '', port: 22, access_mode: 'internal', health_check_enabled: false, browser_enabled: true, ssh_engine: 'term', tmux_enabled: false,
      recording: 'off', gw: g.gw };
    await store.tx(gc, async () => {
      const id = await devices.nextId(gc);
      await store.run(gc, `INSERT INTO devices (id, name, protocol, enabled, source, config, kind, core_peer_id, last_check, created_at, updated_at)
        VALUES (?, ?, 'ssh', 1, 'core', ?, 'gateway', ?, ?, ?, ?)`, [id, g.name, JSON.stringify(config), g.peerId, now, now, now]);
      added.push(id);
    });
  }
  // switched off, deleted, disabled, not allowed any more, key revoked: the device goes (its notes too — the history stays)
  for (const row of byPeer.values()) {
    await store.tx(gc, async () => {
      await store.run(gc, 'DELETE FROM device_access WHERE device_id = ?', [row.id]);
      await store.run(gc, 'DELETE FROM devices WHERE id = ?', [row.id]);
    });
    removed.push(row.id);
  }
  // the first run of this version takes the gateways over that have the switch on already — the page says so once
  if (!seen) {
    await settingsSet(gc, SEEN_KEY, { at: now });
    if (added.length) await settingsSet(gc, NOTICE_KEY, { count: added.length, at: now });
  }
  if (added.length || removed.length || updated.length) await emitChanged(gc, [...added, ...removed, ...updated]);
  return { added, removed, updated, share };
}

/** „Gateways im Fernzugriff freigeben“ of GateControl now (the last list, at most 30 s old). */
async function shareAllowed(gc, now = Date.now()) {
  if (!v11(gc)) return false;
  if (cache.share != null && now - cache.at < SHARE_TTL_MS) return cache.share;
  try {
    const r = await gc.remote.gatewaySsh.list();
    cache.share = !!(r && r.share === true);
    cache.at = now;
  } catch { return false; }
  return cache.share;
}

/** May this person use the gateway device? Administrators always; others only named (person or group) while sharing is allowed. */
async function mayUse(gc, user, d, access, o = {}) {
  if (!d || d.kind !== 'gateway' || !d.enabled || !user || !Number.isSafeInteger(user.id)) return false;
  if (user.role === 'admin') return true;
  const a = access || devices.emptyAccess();
  if (!a.users.length && !a.groups.length) return false;
  if (!(o.share != null ? o.share : await shareAllowed(gc))) return false;
  return rights.mayUse(gc, user, d, a, o);
}

/** The gateways a person sees in the portal (never in an app): named and shared only. */
async function forPortal(gc, user, { app = false } = {}) {
  if (app || !v11(gc)) return [];
  const share = await shareAllowed(gc);
  if (!share) return [];
  const lists = await devices.accessLists(gc);
  const out = [];
  for (const row of await store.all(gc, "SELECT * FROM devices WHERE kind = 'gateway' ORDER BY name COLLATE NOCASE, id")) {
    const d = devices.fromRow(row);
    if (await mayUse(gc, user, d, lists.get(d.id) || devices.emptyAccess(), { share })) out.push(d);
  }
  return out;
}

/** „Terminal öffnen …“ → a ticket of the core: { ref, expiresAt, protocol, engine, mode, recording, tmux, confirm, device } */
async function open(gc, user, id, { admin = false, via = 'browser', record } = {}) {
  if (!v11(gc) || typeof gc.remote.gatewaySsh.open !== 'function') throw fail('offline');
  const d = await devices.need(gc, id);
  if (d.kind !== 'gateway' || !d.corePeerId) throw fail('invalid', { field: 'kind' });
  // the confirmation is the core's page: never an app
  if (via !== 'browser') throw fail('no_browser');
  if (record != null && typeof record !== 'boolean') throw fail('invalid', { field: 'record' });
  if (!admin) {
    const access = (await devices.accessLists(gc)).get(d.id) || devices.emptyAccess();
    if (!(await mayUse(gc, user, d, access))) throw fail('no_right');
  }
  // 1.14: files beside it — what this person may (files.js); GateControl has a switch of its own for gateways
  const area = files.v15(gc) ? files.allowed(gc, await config.load(gc), await rights.of(gc, user)) : null;
  let t;
  try { t = await gc.remote.gatewaySsh.open({ peerId: d.corePeerId, user: user.id, ...(area ? { files: area } : {}), ...(typeof record === 'boolean' ? { record } : {}) }); } catch (e) { throw fromHost(e); }
  // 1.13.1: it ends when the person may not use the gateway any more (recheck.js)
  const row = await recheck.add(gc, { ref: t.ref, deviceId: d.id, userId: user.id, basis: 'gateway', files: t.files || null });
  if (await recheck.admit(gc, row)) throw fail('no_right');
  return { ref: t.ref, expiresAt: t.expiresAt, protocol: 'ssh', engine: 'term', mode: 'control', recording: !!t.record, recordAvailable: t.recordAvailable === true, tmux: null,
    confirm: 'page', device: { id: d.id, name: d.name } };
}

/** Who may use a gateway: people and groups — only while GateControl allows sharing; clearing always works. */
async function setAccess(gc, id, b) {
  const d = await devices.need(gc, id);
  if (d.kind !== 'gateway') throw fail('invalid', { field: 'kind' });
  const users = Array.isArray(b.users) ? b.users : [];
  const groups = Array.isArray(b.groups) ? b.groups : [];
  if ((users.length || groups.length) && !(await shareAllowed(gc, 0))) throw fail('share_off');
  await store.tx(gc, async () => devices.setAccess(gc, d.id, { users, groups, tokens: [] }));
}

/** The notice of the first run („3 Gateways übernommen“) until an administrator closes it. */
async function notice(gc) {
  const n = await settingsGet(gc, NOTICE_KEY);
  return n && Number.isInteger(n.count) && n.count > 0 ? { count: n.count, at: new Date(n.at || 0).toISOString() } : null;
}
async function dismiss(gc) {
  await settingsSet(gc, NOTICE_KEY, null);
  return { dismissed: true };
}

module.exports = { v11, reconcile, shareAllowed, mayUse, forPortal, open, setAccess, notice, dismiss, reset, clean };
