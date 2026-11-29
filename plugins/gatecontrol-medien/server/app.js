'use strict';

// App API v1 (/api/v1/client/plugins/gatecontrol-medien/api/v1/…): the GateControl apps on phones, TVs and PCs.
// The contract for the apps is in the plugin README ("App-API v1"). Every answer carries v: 1; new fields come
// without a new version, the apps ignore unknown ones.

const crypto = require('node:crypto');
const store = require('./store');
const jf = require('./jellyfin');
const sources = require('./sources');
const rights = require('./rights');
const mapping = require('./mapping');
const devices = require('./devices');
const log = require('./log');
const cast = require('./cast');
const convert = require('./convert');
const { fail, str, deviceIdOf, slotOf, sourceIdOf, iso } = require('./util');

const PAIR_PER_HOUR = 10;
const CODE_RE = /^[A-Za-z0-9]{4,16}$/;

/** The asking device (permissions.devices: req.user.device) or null. */
const deviceOf = (user) => (user && user.device && deviceIdOf(user.device.id)) || null;
function needDevice(user) {
  const d = deviceOf(user);
  if (!d) throw fail('no_device');
  return d;
}

// ─── 1.8.0: a person signed in on a household TV ("Am TV anmelden", GateControl ≥ 1.330.0) ───
// The TV then asks with the person as viewer (user.shared: true; user.device the TV, a device of the household
// account). Jellyfin switches to the person: their Jellyfin user (libraries, "Weiterschauen", progress) through a
// sign-in of its own on that TV — the slot "<tv>~<person>" (util.slotOf) with its own Jellyfin DeviceId, so the
// household's sign-in of the TV stays as it is. Without a mapping for the person (or without the right "Medien" or the
// source) the TV keeps the household's Jellyfin user (`personProblem`). NAS shares and the casts stay the household's.
// The slot ends as soon as the TV asks as the household again (devices.endSlots), in the reconcile after the longest
// sign-in, and when the person loses the right or the mapping.

/** A person signed in on a household device (never the household itself, never a person's own device). */
const isShared = (user) => !!user && user.shared === true && user.household !== true && user.app === true && Number.isSafeInteger(user.id) && !!deviceOf(user);
const isHouseholdViewer = (user) => !!user && user.household === true && user.app === true;

/** The household as viewer of the TV a person is signed in on (as the TV asks without the person); null: not known yet. */
async function householdViewer(gc, user) {
  const id = await cast.householdId(gc);
  if (!id || id === user.id) return null;
  return { id, name: 'Fernseher (Haushalt)', role: 'user', portal: true, loggedIn: false, app: true, kiosk: true, household: true, ...(user.device ? { device: user.device } : {}) };
}

/** Does `user` see the enabled source `src` (the right "Medien" and the source's access)? */
async function sees(gc, user, src, cfg) {
  return !!(user && src && src.enabled && (await rights.mediaOf(gc, user)).media && (await rights.sourceAccess(gc, user, src, cfg)).allowed);
}

/**
 * Whose Jellyfin sign-in a request of this device for the Jellyfin source `src` is: { viewer, key (pairings.device_id),
 * personal, personProblem }. A device of its own or a household TV without a person: the device itself. A person on a
 * household TV: their slot when they see the source and are linked with a Jellyfin user, else the household's
 * (personProblem no_mapping | no_access) when the household sees it.
 */
async function seatOf(gc, user, src, cfg, hh) {
  const tv = deviceOf(user);
  if (!isShared(user)) return { viewer: user, key: tv, personal: false, personProblem: null };
  const mine = await sees(gc, user, src, cfg);
  const m = mine ? await mapping.of(gc, src.id, user.id) : null;
  if (mine && m && m.jf_user_id) return { viewer: user, key: slotOf(tv, user.id), personal: true, personProblem: null };
  const house = hh === undefined ? await householdViewer(gc, user) : hh;
  if (house && (await sees(gc, house, src, cfg))) return { viewer: house, key: tv, personal: false, personProblem: mine ? 'no_mapping' : 'no_access' };
  return { viewer: user, key: slotOf(tv, user.id), personal: true, personProblem: null };
}

/** The viewer for NAS shares, casts and the rest: the household on a household TV a person is signed in on. */
async function houseOr(gc, user) {
  return isShared(user) ? ((await householdViewer(gc, user)) || user) : user;
}

async function needMedia(gc, user) {
  if (!(await rights.mediaOf(gc, user)).media) throw fail('no_access');
}

/** A source the person sees now (else no_access; unknown → not_found). */
async function visibleSource(gc, user, id, cfg) {
  const src = await sources.get(gc, sourceIdOf(id));
  if (!src) throw fail('not_found');
  if (!src.enabled) throw fail('no_access');
  await needMedia(gc, user);
  if (!(await rights.sourceAccess(gc, user, src, cfg)).allowed) throw fail('no_access');
  return src;
}

async function jellyfinEntry(gc, user, src, deviceId, cfg, deviceName, targets, seat = null) {
  const st = src.status || {};
  const m = await mapping.of(gc, src.id, user.id);
  const linked = m && m.jf_user_id ? { id: m.jf_user_id, name: m.jf_user_name } : null;
  let device = null;
  let paired = false;
  // 1.8.0: a person on a household TV signs in to Jellyfin with a DeviceId of their own there (the slot)
  const key = seat ? seat.key : deviceId;
  if (key) {
    const name = seat && seat.personal ? `${str(deviceName, 40) || 'TV'} · ${str(user.name, 30)}` : (deviceName || user.name);
    device = { id: await devices.jellyfinDeviceId(gc, src.id, key), name: devices.jellyfinDeviceName(name) };
    const p = await store.one(gc, 'SELECT state, jf_user_id FROM pairings WHERE device_id = ? AND source_id = ?', [key, src.id]);
    paired = !!(p && linked && p.jf_user_id === linked.id);
  }
  return {
    id: src.id, kind: 'jellyfin', name: src.name,
    serverId: sources.serverIdOf(src), version: st.version || null,
    address: src.config.address,
    home: { address: src.config.address },
    away: sources.awayOf(src, cfg, targets),
    user: linked, problem: linked ? (st.quickConnect === false ? 'quick_connect_off' : null) : 'no_mapping',
    device, paired,
    quickConnect: st.quickConnect == null ? null : st.quickConnect,
    downloads: src.config.downloads !== false, alwaysOriginal: src.config.alwaysOriginal === true,
    // 1.8.0: the person's own Jellyfin user on a household TV; personProblem: the household's stays (why: no_mapping | no_access)
    ...(seat && seat.personal ? { personal: true } : {}),
    ...(seat && seat.personProblem ? { personProblem: seat.personProblem } : {}),
  };
}

function shareEntry(src, cfg, targets) {
  const c = src.config;
  return {
    id: src.id, kind: 'share', name: src.name, folder: sources.folder(src),
    smb: c.smb ? { address: c.smb.address } : null,
    webdav: c.webdav ? { address: c.webdav.address, certSha256: c.webdav.certSha256 || null } : null,
    user: c.user, secretRev: src.secretRev,
    away: sources.awayOf(src, cfg, targets),
  };
}

/**
 * How a device tells "zu Hause" from "unterwegs": probes over the local network (never through the VPN), at least one
 * per visible source (sources.probesOf) — unique ones (jellyfin, tls) first, then tcp. At most 20.
 */
function homeProbes(list) {
  const all = [];
  for (const s of list) all.push(...sources.probesOf(s));
  return [...all.filter((p) => p.unique), ...all.filter((p) => !p.unique)].slice(0, 20);
}

/**
 * A person on a household TV (1.8.0): the Jellyfin sources the person or the household sees (each with its seat), the
 * NAS shares of the household. → { media, all, seats }
 */
async function sharedView(gc, user, cfg) {
  const hh = await householdViewer(gc, user);
  const list = await sources.list(gc);
  const mine = await rights.visibleSources(gc, user, list, cfg);
  const house = hh ? await rights.visibleSources(gc, hh, list, cfg) : [];
  const shares = hh ? house : mine;
  const all = [];
  const seats = new Map();
  for (const s of list) {
    if (s.kind === 'jellyfin') {
      if (!mine.includes(s) && !house.includes(s)) continue;
      seats.set(s.id, await seatOf(gc, user, s, cfg, hh));
      all.push(s);
    } else if (shares.includes(s)) all.push(s);
  }
  const media = (await rights.mediaOf(gc, user)).media || (!!hh && (await rights.mediaOf(gc, hh)).media);
  return { media, all, seats, hh };
}

async function list(gc, req, cfg, now) {
  const user = req.user;
  const deviceId = deviceOf(user);
  const shared = isShared(user) ? await sharedView(gc, user, cfg) : null;
  const media = shared ? shared.media : (await rights.mediaOf(gc, user)).media;
  const all = shared ? shared.all : (media ? await rights.visibleSources(gc, user, await sources.list(gc), cfg) : []);
  let deviceName = null;
  if (deviceId && all.some((s) => s.kind === 'jellyfin')) {
    deviceName = await devices.deviceName(gc, deviceId);
    const owner = shared && shared.hh ? shared.hh.id : user.id;
    if (!deviceName) { const d = ((await devices.listOf(gc, owner)) || []).find((x) => String(x.id) === deviceId); deviceName = d ? str(d.name, 60) : null; }
  }
  // away addresses of sources saved before 1.3.0 come from their route (only when one lacks a saved address)
  const targets = all.some((s) => !(s.config && s.config.away && s.config.away.address)) ? await sources.targetsOf(gc) : null;
  const out = [];
  for (const s of all) {
    if (s.kind !== 'jellyfin') { out.push(shareEntry(s, cfg, targets)); continue; }
    const seat = shared ? shared.seats.get(s.id) : null;
    out.push(await jellyfinEntry(gc, seat ? seat.viewer : user, s, deviceId, cfg, deviceName, targets, seat));
  }
  const body = {
    // this device's own ID (1.4.0): the ID of cast/targets `devices[].id` and of `to`/`from` in cast messages — null without a device
    deviceId,
    media, maxOfflineDays: cfg.maxOfflineDays, offlineHintDays: cfg.offlineHintDays,
    network: { rule: 'home_direct_away_vpn', vpnRequiredAway: out.some((s) => s.away.mode === 'vpn'), home: { probes: homeProbes(all) } },
    cast: { enabled: cfg.cast && media },
    sources: out,
  };
  const rev = 'r' + crypto.createHash('sha256').update(JSON.stringify(body)).digest('base64url').slice(0, 12);
  if (deviceId) await devices.rememberContact(gc, shared ? shared.hh : user, now);
  if (req.query && req.query.since === rev) return { v: 1, rev, unchanged: true, at: iso(now) };
  return { v: 1, rev, at: iso(now), ...body };
}

async function secret(gc, req, id, cfg, now) {
  const deviceId = needDevice(req.user);
  const src = await visibleSource(gc, req.user, id, cfg);
  if (src.kind !== 'share') throw fail('not_found');
  const pw = await sources.password(gc, src);
  if (!pw) throw fail('not_configured');
  const name = (await devices.deviceName(gc, deviceId)) || deviceId;
  await store.run(gc, `INSERT INTO deliveries (device_id, source_id, user_id, secret_rev, device_name, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(device_id, source_id) DO UPDATE SET user_id = excluded.user_id, secret_rev = excluded.secret_rev, device_name = excluded.device_name, at = excluded.at`,
  [deviceId, src.id, req.user.id, src.secretRev, name, now]);
  await devices.rememberContact(gc, req.user, now);
  await log.add(gc, 'secret', `Zugang zu ${src.name} (NAS) an ${name} (${req.user.name}) ausgeliefert`, { userId: req.user.id, deviceId, sourceId: src.id }, now);
  return { v: 1, user: src.config.user, password: pw, rev: src.secretRev };
}

/**
 * Pairing: the device started Quick Connect itself (with the DeviceId of v1/sources) and hands over the code; the
 * plugin confirms it for the linked user with the API key and checks that the confirmed request is this device's.
 */
/** The Jellyfin source of a pairing request and whose sign-in it is (seatOf; 1.8.0). */
async function pairTarget(gc, user, id, cfg) {
  if (isShared(user)) {
    const src = await sources.get(gc, sourceIdOf(id));
    if (!src) throw fail('not_found');
    if (src.kind !== 'jellyfin') throw fail('invalid', { field: 'sourceId' });
    const seat = await seatOf(gc, user, src, cfg);
    await visibleSource(gc, seat.viewer, src.id, cfg);
    return { src, seat };
  }
  const src = await visibleSource(gc, user, id, cfg);
  return { src, seat: { viewer: user, key: deviceOf(user), personal: false } };
}

async function pair(gc, req, cfg, now) {
  const deviceId = needDevice(req.user);
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const { src, seat } = await pairTarget(gc, req.user, b.sourceId, cfg);
  if (src.kind !== 'jellyfin') throw fail('invalid', { field: 'sourceId' });
  const viewer = seat.viewer;
  const code = typeof b.code === 'string' ? b.code.trim() : '';
  if (!CODE_RE.test(code)) throw fail('code_invalid');
  if (!(await store.hit(gc, 'pair:' + deviceId, PAIR_PER_HOUR, 3600000, now))) throw fail('rate_limited');
  const m = await mapping.of(gc, src.id, viewer.id);
  if (!m || !m.jf_user_id) throw fail('no_mapping');
  const key = await sources.apiKey(gc, src);
  if (!key) throw fail('not_configured');
  const index = src.config.targetIndex || 0;
  const u = await jf.user(gc, index, key, m.jf_user_id);
  if (!u) { await mapping.clear(gc, src, viewer.id); throw fail('no_mapping'); }
  if (u.admin) throw fail('admin_user');
  if (u.disabled) throw fail('user_disabled');
  const jfDeviceId = await devices.jellyfinDeviceId(gc, src.id, seat.key);
  await jf.authorize(gc, index, key, code, u.id);
  // the confirmed request must be this device's: Jellyfin made a device with exactly our DeviceId for that user
  const d = await jf.device(gc, index, key, jfDeviceId).catch(() => null);
  if (!d || d.userId !== u.id) {
    await log.add(gc, 'warn', `Anmeldung von ${(await devices.deviceName(gc, deviceId)) || deviceId} bei ${src.name} abgelehnt: der Code gehörte zu einem anderen Gerät`, { userId: viewer.id, deviceId, sourceId: src.id }, now);
    throw fail('device_mismatch');
  }
  const tvName = (await devices.deviceName(gc, deviceId)) || null;
  const name = seat.personal ? `${tvName || deviceId} · ${str(viewer.name, 40)}` : tvName;
  await store.run(gc, `INSERT INTO pairings (device_id, source_id, user_id, jf_device_id, jf_user_id, jf_user_name, state, device_name, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'authorized', ?, ?, ?)
    ON CONFLICT(device_id, source_id) DO UPDATE SET user_id = excluded.user_id, jf_device_id = excluded.jf_device_id, jf_user_id = excluded.jf_user_id,
    jf_user_name = excluded.jf_user_name, state = 'authorized', device_name = excluded.device_name, updated_at = excluded.updated_at`,
  [seat.key, src.id, viewer.id, jfDeviceId, u.id, u.name, name, now, now]);
  await devices.rememberContact(gc, viewer, now);
  await log.add(gc, 'pair', `${name || deviceId} bei Jellyfin (${src.name}) als ${u.name} angemeldet` + (seat.personal ? ' (am Fernseher angemeldet)' : ''), { userId: viewer.id, deviceId, sourceId: src.id }, now);
  return { v: 1, userId: u.id, userName: u.name, deviceId: jfDeviceId };
}

async function paired(gc, req, cfg, now) {
  needDevice(req.user);
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const { src, seat } = await pairTarget(gc, req.user, b.sourceId, cfg);
  const p = await store.one(gc, 'SELECT * FROM pairings WHERE device_id = ? AND source_id = ?', [seat.key, src.id]);
  if (!p) throw fail('not_found');
  if (b.jellyfinDeviceId != null && b.jellyfinDeviceId !== p.jf_device_id) throw fail('device_mismatch');
  await store.run(gc, "UPDATE pairings SET state = 'paired', updated_at = ? WHERE device_id = ? AND source_id = ?", [now, seat.key, src.id]);
  return { v: 1 };
}

/** The app signs out of Jellyfin ("Medien zurücksetzen", app signed out): the plugin deletes the device there. */
async function unpair(gc, req, now) {
  const deviceId = needDevice(req.user);
  const sid = req.query && req.query.sourceId ? sourceIdOf(req.query.sourceId) : null;
  if (req.query && req.query.sourceId && !sid) throw fail('invalid', { field: 'sourceId' });
  // a person on a household TV (1.8.0): their own sign-in there (the household's stays)
  const key = isShared(req.user) ? slotOf(deviceId, req.user.id) : deviceId;
  const own = await store.all(gc, 'SELECT source_id FROM pairings WHERE device_id = ? AND user_id = ?', [key, req.user.id]);
  const ids = own.map((r) => r.source_id).filter((x) => !sid || x === sid);
  if (ids.length) await devices.revoke(gc, key, { sourceIds: ids, reason: 'app', push: false, sharesToo: false }, now);
  return { v: 1, sources: ids };
}

async function shareChecked(gc, req, id, cfg, now) {
  const deviceId = needDevice(req.user);
  const src = await visibleSource(gc, req.user, id, cfg);
  if (src.kind !== 'share') throw fail('not_found');
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (b.protocol !== 'smb' || typeof b.ok !== 'boolean') throw fail('invalid');
  const r = await store.run(gc, 'UPDATE deliveries SET smb_ok = ?, smb_problem = ?, smb_at = ? WHERE device_id = ? AND source_id = ?',
    [b.ok ? 1 : 0, b.ok ? null : (str(b.problem, 120) || 'failed'), now, deviceId, src.id]);
  if (!r || !r.changes) throw fail('not_found');
  return { v: 1 };
}

/** The device's way to a source (home / away) — shown on the devices tab, e.g. "NAS durch den Tunnel nicht erreichbar". */
async function report(gc, req, id, cfg, now) {
  const deviceId = needDevice(req.user);
  const s0 = isShared(req.user) ? await sources.get(gc, sourceIdOf(id)) : null;
  const viewer = s0 && s0.kind === 'jellyfin' ? (await seatOf(gc, req.user, s0, cfg)).viewer : await houseOr(gc, req.user);
  const src = await visibleSource(gc, viewer, id, cfg);
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (!['home', 'away'].includes(b.way) || typeof b.ok !== 'boolean') throw fail('invalid');
  await store.run(gc, `INSERT INTO reports (device_id, source_id, way, ok, problem, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(device_id, source_id, way) DO UPDATE SET ok = excluded.ok, problem = excluded.problem, at = excluded.at`,
  [deviceId, src.id, b.way, b.ok ? 1 : 0, b.ok ? null : (str(b.problem, 160) || 'failed'), now]);
  return { v: 1 };
}

async function route(req, gc, seg, cfg, now = Date.now()) {
  const user = req.user;
  if (!user || !user.app || !Number.isSafeInteger(user.id)) throw fail('forbidden');
  // 1.7.0: a household device (GateControl TV without a person): its id for the casts of the people (cast.js)
  await cast.rememberHousehold(gc, user);
  // 1.8.0: the TV asks as the household again (signed out, also automatically): the persons' Jellyfin sign-ins there end
  if (isHouseholdViewer(user) && deviceOf(user)) await devices.endSlots(gc, deviceOf(user), 'signed_out', now);
  const m = String(req.method || 'GET').toUpperCase();
  const [, a, b, c, d] = seg;
  // NAS shares, casts: a person on a household TV uses them as the household (1.8.0)
  const asHouse = async () => (isShared(user) ? { ...req, user: await houseOr(gc, user) } : req);
  if (a === 'sources' && !b && m === 'GET') return list(gc, req, cfg, now);
  if (a === 'sources' && b && c === 'secret' && m === 'GET') return secret(gc, await asHouse(), b, cfg, now);
  if (a === 'sources' && b && c === 'report' && m === 'POST') return report(gc, req, b, cfg, now);
  if (a === 'jellyfin' && b === 'pair' && m === 'POST') return pair(gc, req, cfg, now);
  if (a === 'jellyfin' && b === 'paired' && m === 'POST') return paired(gc, req, cfg, now);
  if (a === 'jellyfin' && b === 'device' && m === 'DELETE') return unpair(gc, req, now);
  if (a === 'shares' && b && c === 'checked' && m === 'POST') return shareChecked(gc, await asHouse(), b, cfg, now);
  if (a === 'cast' && b === 'targets' && !c && m === 'GET') return personOrHouse(gc, req, (r) => cast.targets(gc, r, cfg));
  if (a === 'cast' && b && c === 'message' && !d && m === 'POST') return personOrHouse(gc, req, (r) => cast.message(gc, r, b, cfg, now));
  if (a === 'handoff' && !b && m === 'POST') return personOrHouse(gc, req, (r) => cast.handoff(gc, r, cfg, now));
  if (a === 'convert' && b === 'status' && !c && m === 'GET') return personOrHouse(gc, req, (r) => convert.status(gc, r, cfg));
  if (a === 'convert' && b === 'request' && !c && m === 'POST') return personOrHouse(gc, req, (r) => convert.request(gc, r, cfg));
  throw fail('not_found');
}

/**
 * A person on a household TV (1.8.0): as the person (their own devices, their sources); refused (no_access: not
 * their device, no right) → as the household, e.g. the TV answering a cast of another person's phone.
 */
async function personOrHouse(gc, req, run) {
  if (!isShared(req.user)) return run(req);
  try {
    return await run(req);
  } catch (e) {
    if (!e || e.code !== 'no_access') throw e;
    const hh = await householdViewer(gc, req.user);
    if (!hh) throw e;
    return run({ ...req, user: hh });
  }
}

module.exports = { route, list, deviceOf, visibleSource, homeProbes, isShared, seatOf };
