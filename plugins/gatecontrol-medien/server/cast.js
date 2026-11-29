'use strict';

// "Auf TV/PC abspielen" (question 38 a): the phone (controller) and the TV/PC (receiver) of the same person exchange
// the cast messages of the cast contract version 1 (cast.play, cast.cmd, cast.state) through the plugin instead of
// GateDrop texts. The plugin only checks and forwards: both devices belong to the asking person, the person has the
// right "Medien", a cast.play names a source of the plugin the person sees, no secrets, size and rate limits.
//
// Transport to exactly one device:
//   * the target's push stream is open (gc.devices.list online) → a realtime event `media.cast` to the person's open
//     apps (gc.events.emit: ephemeral, 600 per minute, ~instant); every app but the addressed one ignores it (`to`);
//   * a cast.play, a cast.cmd "stop" and anything to a device that is not online → also/only a silent signal push
//     (topic media_signal, kind 'media.cast'), which a device that is offline gets when it connects (the receiver
//     drops a cast.play older than 120 s, contract 3.3). The 600 silent pushes per hour and plugin are the scarce
//     resource, so the frequent messages (state, commands) go as events while the target is online.
// The receiver de-duplicates by session + seq (a message may arrive on both ways).

const crypto = require('node:crypto');
const store = require('./store');
const sources = require('./sources');
const rights = require('./rights');
const devices = require('./devices');
const { fail, str, deviceIdOf, sourceIdOf } = require('./util');

const SESSION_RE = /^[A-Za-z0-9_-]{8,40}$/;
const TYPES = ['cast.play', 'cast.cmd', 'cast.state'];
const CMDS = ['play', 'pause', 'seek', 'seekBy', 'audio', 'subtitle', 'volume', 'stop', 'status'];
const MAX_BYTES = 3000;
const PER_MINUTE = 60;
const PER_HOUR = 600;
const SECRET_KEY = /token|password|passwort|secret|apikey|api_key|accesstoken|authorization/i;

// Receivers: GateControl TV and GateControl Pro for Windows (1.4.1: only Pro plays media; the Community client has no
// media player, a cast to it would only end in "no answer"). gc.devices.list reports clientType 'pro' | 'community' |
// 'android-tv' | null — a Windows device whose edition the host does not know (yet) is no target.
const isReceiver = (d) => d.clientType === 'android-tv' || (d.platform === 'windows' && d.clientType === 'pro');

/** cast.cmd "volume" (1.4.1): volume an integer 0–100 and/or muted a boolean, at least one of them. */
function checkVolume(body) {
  const hasVol = body.volume !== undefined;
  const hasMute = body.muted !== undefined;
  if (!hasVol && !hasMute) throw fail('invalid', { field: 'volume' });
  if (hasVol && !(Number.isInteger(body.volume) && body.volume >= 0 && body.volume <= 100)) throw fail('invalid', { field: 'volume' });
  if (hasMute && typeof body.muted !== 'boolean') throw fail('invalid', { field: 'muted' });
}

function hasSecretKey(v, depth = 0) {
  if (depth > 6 || v == null || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.some((x) => hasSecretKey(x, depth + 1));
  return Object.keys(v).some((k) => SECRET_KEY.test(k) || hasSecretKey(v[k], depth + 1));
}

async function own(gc, user) {
  const list = await devices.listOf(gc, user.id);
  if (list == null) throw fail('internal');
  return list;
}

// 1.7.0: household devices (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0) — every person may cast to
// them; the TV answers (cast.state) the device that started the session. Their owner is the household account, whose
// id the plugin learns from the first request of such a TV (HOUSEHOLD_KEY).
const HOUSEHOLD_KEY = 'household.userId';
const SESSION_MS = 12 * 3600 * 1000;
const isHousehold = (user) => !!user && user.household === true && user.app === true;

async function rememberHousehold(gc, user) {
  if (!isHousehold(user) || !Number.isSafeInteger(user.id)) return;
  try { if ((await gc.storage.get(HOUSEHOLD_KEY)) !== user.id) await gc.storage.set(HOUSEHOLD_KEY, user.id); } catch { /* best-effort */ }
}

async function householdId(gc) {
  let id = null;
  try { id = await gc.storage.get(HOUSEHOLD_KEY); } catch { id = null; }
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** The household's receivers (TVs) — [] before one ever asked. */
async function householdReceivers(gc) {
  const id = await householdId(gc);
  if (!id) return [];
  return ((await devices.listOf(gc, id)) || []).filter(isReceiver).map((d) => ({ ...d, householdId: id }));
}

async function needCast(gc, user, cfg) {
  if (!cfg.cast) throw fail('forbidden');
  if (!(await rights.mediaOf(gc, user)).media) throw fail('no_access');
}

/** GET v1/cast/targets — the person's TVs (GateControl TV) and PCs (GateControl Pro for Windows), online first. */
async function targets(gc, req, cfg) {
  await needCast(gc, req.user, cfg);
  const me = req.user.device && deviceIdOf(req.user.device.id);
  await rememberHousehold(gc, req.user);
  const mine = await own(gc, req.user);
  const seen = new Set(mine.map((d) => String(d.id)));
  const list = [...mine, ...(isHousehold(req.user) ? [] : (await householdReceivers(gc)).filter((d) => !seen.has(String(d.id))))]
    .filter((d) => deviceIdOf(d.id) && deviceIdOf(d.id) !== me && isReceiver(d));
  list.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || String(a.name).localeCompare(String(b.name)));
  return { v: 1, deviceId: me || null, devices: list.map((d) => ({ id: String(d.id), name: d.name || null, kind: d.clientType === 'android-tv' ? 'tv' : 'pc', clientType: d.clientType || null, online: !!d.online, lastSeen: d.lastSeen || null })) };
}

/** Check a message of the cast contract (section 2); cast.play carries source: { id } of the plugin. */
async function checkBody(gc, user, session, body, cfg) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('invalid', { field: 'body' });
  if (body.v !== 1 || !TYPES.includes(body.type) || body.session !== session) throw fail('invalid', { field: 'body' });
  if (!Number.isSafeInteger(body.seq) || body.seq < 0 || !Number.isSafeInteger(body.at) || body.at < 0) throw fail('invalid', { field: 'body' });
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BYTES) throw fail('too_large');
  if (hasSecretKey(body)) throw fail('invalid', { field: 'body', reason: 'secret' });
  if (body.type === 'cast.cmd' && !CMDS.includes(body.cmd)) throw fail('invalid', { field: 'cmd' });
  if (body.type === 'cast.cmd' && body.cmd === 'volume') checkVolume(body);
  if (body.type === 'cast.play') {
    const sid = sourceIdOf(body.source && body.source.id);
    const src = sid ? await sources.get(gc, sid) : null;
    if (!src || !src.enabled || !(await rights.sourceAccess(gc, user, src, cfg)).allowed) throw fail('no_access');
    if (!body.item || typeof body.item !== 'object' || !str(body.item.id, 200)) throw fail('invalid', { field: 'item' });
  }
}

/** Forward one message to exactly one other device of the same person. */
async function send(gc, user, session, to, body, cfg, now) {
  const from = user.device && deviceIdOf(user.device.id);
  if (!from) throw fail('no_device');
  if (!SESSION_RE.test(String(session || ''))) throw fail('invalid', { field: 'session' });
  const target = deviceIdOf(to);
  if (!target || target === from) throw fail('invalid', { field: 'to' });
  await needCast(gc, user, cfg);
  await rememberHousehold(gc, user);
  const list = await own(gc, user);
  // whose device the target is: the person's own, a household TV (1.7.0), or — from a household TV — the device that
  // started this session
  let t = list.find((d) => String(d.id) === target);
  let owner = user.id;
  const sessionKey = 'cast:s:' + session;
  if (!t && !isHousehold(user)) {
    t = (await householdReceivers(gc)).find((d) => String(d.id) === target);
    if (t) owner = t.householdId;
  }
  if (!t && isHousehold(user)) {
    let rec = null;
    try { rec = await gc.storage.get(sessionKey); } catch { rec = null; }
    if (rec && rec.from === target && rec.tv === from && now - rec.at < SESSION_MS && Number.isSafeInteger(rec.userId)) {
      t = ((await devices.listOf(gc, rec.userId)) || []).find((d) => String(d.id) === target);
      if (t) owner = rec.userId;
    }
  }
  if (!t) throw fail('no_access');
  await checkBody(gc, user, session, body, cfg);
  if (!(await store.hit(gc, 'cast:m:' + from, PER_MINUTE, 60000, now)) || !(await store.hit(gc, 'cast:h:' + from, PER_HOUR, 3600000, now))) throw fail('rate_limited');
  // a person casting to a household TV: the TV may answer this device for this session
  if (owner !== user.id && !isHousehold(user)) {
    try { await gc.storage.set(sessionKey, { userId: user.id, from, tv: target, at: now }); } catch { /* best-effort */ }
  }
  const me = list.find((d) => String(d.id) === from);
  const data = { kind: 'media.cast', from, fromName: (me && me.name) || null, to: target, session, body };
  const via = [];
  if (t.online && gc.events && typeof gc.events.emit === 'function') {
    try {
      const r = await gc.events.emit({ users: [owner], type: 'media.cast', data });
      if (r && r.delivered > 0) via.push('event');
    } catch (e) { gc.log.debug('cast event not sent', (e && e.code) || 'error'); }
  }
  const pushToo = body.type === 'cast.play' || (body.type === 'cast.cmd' && body.cmd === 'stop') || !via.length;
  if (pushToo && (await devices.signal(gc, owner, [target], data))) via.push('push');
  if (!via.length) throw fail('rate_limited', { reason: 'not_delivered' });
  return { v: 1, via, online: !!t.online };
}

/** POST v1/cast/{session}/message { to, body } */
async function message(gc, req, session, cfg, now) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  return send(gc, req.user, session, b.to, b.body, cfg, now);
}

/** POST v1/handoff { to, sourceId, item, positionMs?, audio?, subtitle?, session? } — a cast.play built by the plugin. */
async function handoff(gc, req, cfg, now) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const session = SESSION_RE.test(String(b.session || '')) ? b.session : crypto.randomBytes(12).toString('hex');
  const item = b.item && typeof b.item === 'object' ? b.item : (b.itemId ? { id: b.itemId } : null);
  const body = { v: 1, session, seq: 0, at: now, type: 'cast.play', source: { id: b.sourceId }, item,
    ...(Number.isSafeInteger(b.positionMs) && b.positionMs >= 0 ? { positionMs: b.positionMs } : {}),
    ...(Number.isSafeInteger(b.audio) ? { audio: b.audio } : {}), ...(Number.isSafeInteger(b.subtitle) ? { subtitle: b.subtitle } : {}),
    ...(str(b.from, 60) ? { from: str(b.from, 60) } : {}) };
  const r = await send(gc, req.user, session, b.to, body, cfg, now);
  return { ...r, session };
}

module.exports = { targets, message, handoff, send, isReceiver, rememberHousehold, householdId, HOUSEHOLD_KEY, MAX_BYTES };
