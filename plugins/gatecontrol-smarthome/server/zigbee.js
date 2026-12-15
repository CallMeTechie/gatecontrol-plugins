'use strict';

// Zigbee devices of zigbee2mqtt through a GateControl gateway (GateControl with the radio follow-ups: gc.radio.zigbee
// and gc.radio.command, permissions.radio). On a gateway with "zigbee2mqtt" chosen in GateControl (Gateway › Funk),
// every device paired there comes here — pairing in GateControl is the step that lets a device in, as with deCONZ.
// gc.radio.zigbee() → { gateways: [{ id, name }], devices: [{ id: 'z2m:<ieee hex>', gatewayId, gateway, ieee, name,
// model, vendor, kind, caps, values, battery, online, seenAt }] }. Without gc.radio.zigbee (an older GateControl)
// nothing happens.
//
// Each device is one resource like the Bluetooth sensors: gateway_id 0, deconz_type 'z2m', deconz_id '<id>', uniqueid
// the IEEE address ("00:17:88:…", so "In Smart Home benennen" finds it), kind light | plug | cover | sensor | switch
// (a button), capabilities { source: 'z2m', gateway_id, gateway, model, vendor, bri, ct, color, position, power,
// reading, named }, state as for the other sources ({ reachable, on, bri } / { reachable, pos, moving, on } / the
// sensor reading). A device missing from the complete list of its gateway, or of a gateway switched back to deCONZ,
// is switched off here (enabled 0) — its owners stay, it comes back when it is there again.
// Switching goes through gc.radio.command(id, { on, bri, ct, hue, sat, cover, pos }); the gateway sends it to
// zigbee2mqtt and the next report (≤ 5 s) brings the real state.
//
// 1.10.0 — with a GateControl and a gateway that report it (older ones: nothing of this appears, all as before):
//   several channels  caps.channels ['l1', 'l2', …] (a 2- or 3-gang switch: state_l1, state_l2 …) → one resource
//                     PER CHANNEL, deconz_id '<id>/<channel>', capabilities.channel / channel_no, each with its own
//                     name, area and owners; values.ch { l1: true, … }; switched with { on, channel }. The resource
//                     the device had before (its first channel only) becomes channel 1 and keeps its owners.
//   thermostats       kind 'climate' → a resource of kind 'thermostat': capabilities.setpoint { min, max, step } and
//                     modes [off | heat | auto …], state { type 'temperature', value (measured), setpoint, mode,
//                     heating, valve }; set with { setpoint } / { mode }
//   OTA updates       caps.ota → capabilities.ota, state.ota { state: idle | available | updating | scheduled,
//                     progress, installed, latest, checked, error }; ota(…, 'check' | 'update') asks zigbee2mqtt
//                     (gc.radio.command(id, { ota })). On a device with channels the first one carries it.
//
// 1.19.0 — preset, boost and window of a zigbee2mqtt thermostat (GateControl gateway 1.47.0, capability
// `z2m-thermostat-ext`): only for a gateway that names it (gc.radio.zigbee().gateways[].capabilities or .features) and
// only what the device's caps name — else everything stays as in 1.18.0:
//   caps.boost        → capabilities.boost (the heating boosts with the device's own boost, not 30 °C); state.boost
//   caps.boostTime    → capabilities.boost_time { min, max, step, unit } (the heating sets the length when the unit is
//                       s or min); set with { boost, boost_time }
//   caps.windowOpen / caps.windowDetection → capabilities.window_open; state.window_open (values.window_open) counts
//                       in the heating like a window contact of the room
//   caps.presets      → capabilities.presets; state.preset (the device's own preset — shown, never set by the plan)

const store = require('./store');
const { sensorState } = require('./radio');
const { codeError } = require('./deconz');

const Z2M_TYPE = 'z2m';
const ID_RE = /^z2m:[0-9a-f]{16}$/;
const IEEE_RE = /^([0-9a-f]{2}:){7}[0-9a-f]{2}$/;
const NAME_MAX = 60;
const SYNC_MS = 15 * 1000;
const KINDS = { light: 'light', plug: 'plug', cover: 'cover', sensor: 'sensor', remote: 'switch', climate: 'thermostat' };
// what one output of a device with several may stand for (chosen on the page; it changes the symbol, the words and the
// quick action — never the device)
const CHANNEL_KINDS = new Set(['light', 'plug', 'relay']);
const CH_RE = /^[a-z0-9_]{1,8}$/;
const MAX_CHANNELS = 8;
const MODES = ['off', 'heat', 'auto', 'cool', 'fan_only', 'dry'];
const OTA_STATES = ['idle', 'available', 'updating', 'scheduled'];
const OTA_ERRORS = ['check_failed', 'update_failed'];
// the gateway reports preset, boost and window of its zigbee2mqtt thermostats (GateControl gateway 1.47.0)
const EXT = 'z2m-thermostat-ext';
const PRESET_RE = /^[a-z0-9_]{1,24}$/;
const MAX_PRESETS = 16;
const UNIT_RE = /^[A-Za-z]{1,8}$/;

const mem = { at: 0 };

const available = (gc) => !!(gc.radio && typeof gc.radio.zigbee === 'function' && typeof gc.radio.command === 'function');
const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\0-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** The channels of a device with several switched outputs (a 2-gang switch …): ['l1', 'l2'] — or null. */
function channelsOf(d) {
  const list = d && d.caps && Array.isArray(d.caps.channels) ? d.caps.channels : null;
  if (!list || (d.kind !== 'plug' && d.kind !== 'light')) return null;
  const out = [...new Set(list.filter((x) => typeof x === 'string' && CH_RE.test(x)))].slice(0, MAX_CHANNELS);
  return out.length >= 2 ? out : null;
}

/** values.ota of a device → what the page shows, or null. */
function otaOf(v) {
  const o = v && v.ota && typeof v.ota === 'object' ? v.ota : null;
  if (!o) return null;
  const out = { state: OTA_STATES.includes(o.state) ? o.state : 'idle' };
  if (finite(o.progress) != null && out.state === 'updating') out.progress = Math.max(0, Math.min(100, Math.round(o.progress)));
  for (const k of ['installed', 'latest']) {
    if (finite(o[k]) != null) out[k] = String(o[k]);
    else if (typeof o[k] === 'string' && /^[\w.+-]{1,32}$/.test(o[k])) out[k] = o[k];
  }
  if (typeof o.checked === 'string' && Number.isFinite(Date.parse(o.checked))) out.checked = o.checked.slice(0, 40);
  if (OTA_ERRORS.includes(o.error)) out.error = o.error;
  return out;
}

/** A thermostat's limits from caps.setpoint { min, max, step } (5–30 °C in half degrees when the device says nothing). */
function setpointCaps(c) {
  const s = c && c.setpoint && typeof c.setpoint === 'object' ? c.setpoint : {};
  let min = finite(s.min);
  let max = finite(s.max);
  if (min == null || min < 0 || min > 40) min = 5;
  if (max == null || max <= min || max > 50) max = Math.max(30, min + 1);
  const step = finite(s.step) != null && s.step >= 0.1 && s.step <= 5 ? s.step : 0.5;
  return { min, max, step };
}

/** The ids of the gateways that report `z2m-thermostat-ext` (capabilities or features of gc.radio.zigbee().gateways). */
function extGateways(out) {
  const ids = new Set();
  for (const g of (out && Array.isArray(out.gateways) ? out.gateways : []).slice(0, 64)) {
    if (!g || !Number.isInteger(g.id)) continue;
    const named = [g.capabilities, g.features].some((l) => Array.isArray(l) && l.includes(EXT));
    if (named) ids.add(g.id);
  }
  return ids;
}

/** caps.boostTime { min, max, step, unit? } → { min, max, step, unit } or null. */
function boostTimeOf(b) {
  if (!b || typeof b !== 'object') return null;
  const min = finite(b.min);
  const max = finite(b.max);
  const step = finite(b.step);
  if (min == null || max == null || min < 0 || max <= min || max > 86400) return null;
  return { min, max, step: step != null && step > 0 ? step : 1, unit: typeof b.unit === 'string' && UNIT_RE.test(b.unit) ? b.unit : null };
}

/** Preset, boost and window of a thermostat (only with `ext`, only what its caps name) → into caps and state. */
function thermoExt(c, v, caps, state) {
  if (Array.isArray(c.presets)) {
    const presets = [...new Set(c.presets.filter((x) => typeof x === 'string' && PRESET_RE.test(x)))].slice(0, MAX_PRESETS);
    if (presets.length) caps.presets = presets;
  }
  if (typeof v.preset === 'string' && PRESET_RE.test(v.preset)) state.preset = v.preset;
  if (c.boost === true) {
    caps.boost = true;
    const bt = boostTimeOf(c.boostTime);
    if (bt) caps.boost_time = bt;
    if (typeof v.boost === 'boolean') state.boost = v.boost;
  }
  if (c.windowOpen === true || c.windowDetection === true) {
    caps.window_open = true;
    if (typeof v.window_open === 'boolean') state.window_open = v.window_open;
  }
}

/**
 * The resource view of one device: { kind, capabilities, state }. With `channel` { id, no, first } it is the view of
 * one switched output of a device with several (channelsOf). `ext`: its gateway reports z2m-thermostat-ext (1.19.0).
 */
function resourceOf(d, prev, channel, ext = false) {
  let kind = KINDS[d.kind] || null;
  if (!kind) return null;
  // one output of several: the kind chosen here (since 1.13.0 — light, plug or switch) stays over every report
  const chosen = channel && prev && prev.capabilities && CHANNEL_KINDS.has(prev.capabilities.kind_set) ? prev.capabilities.kind_set : null;
  if (chosen) kind = chosen;
  const c = d.caps && typeof d.caps === 'object' ? d.caps : {};
  const v = d.values && typeof d.values === 'object' ? d.values : {};
  const caps = { source: Z2M_TYPE, gateway_id: Number.isInteger(d.gatewayId) ? d.gatewayId : null, gateway: cleanText(d.gateway, 80) || null,
    model: cleanText(d.model, 60) || null, vendor: cleanText(d.vendor, 60) || null, named: !!(prev && prev.capabilities && prev.capabilities.named) };
  const reachable = d.online !== false;
  let state;
  if (channel) {
    // one output of several: on/off only (brightness and colour are per device in zigbee2mqtt's first channel)
    caps.channel = channel.id;
    caps.channel_no = channel.no;
    caps.bri = false; // on / off only, whatever kind it stands for
    if (chosen) caps.kind_set = chosen;
    const on = v.ch && typeof v.ch === 'object' ? v.ch[channel.id] : undefined;
    state = { reachable, on: on === true };
  } else if (kind === 'thermostat') {
    caps.reading = 'temperature';
    caps.setpoint = setpointCaps(c);
    const modes = Array.isArray(c.modes) ? [...new Set(c.modes.filter((m) => MODES.includes(m)))] : [];
    if (modes.length) caps.modes = modes;
    state = { reachable, type: 'temperature', value: finite(v.temperature) };
    if (finite(v.setpoint) != null) state.setpoint = v.setpoint;
    if (MODES.includes(v.mode)) state.mode = v.mode;
    if (typeof v.heating === 'boolean') state.heating = v.heating;
    if (finite(v.valve) != null) state.valve = Math.max(0, Math.min(100, Math.round(v.valve)));
    // since 1.19.0: the device's own boost, its window and its preset — only from a gateway with z2m-thermostat-ext
    // (the heating boosts with it and counts window_open like a contact); without it as in 1.18.0
    if (ext) thermoExt(c, v, caps, state);
  } else if (kind === 'light' || kind === 'plug') {
    if (c.bri === true && kind === 'light') caps.bri = true;
    if (c.ct === true && kind === 'light') caps.ct = true;
    if (kind === 'light' && (c.color === 'xy' || c.color === 'hs')) caps.color = c.color;
    if (c.power === true) caps.power = true;
    state = { reachable, on: v.on === true };
    if (caps.bri && finite(v.bri) != null) state.bri = Math.round(v.bri);
    if (finite(v.power) != null) state.power = v.power;
  } else if (kind === 'cover') {
    if (c.position === true) caps.position = true;
    caps.cover = 'shutter';
    const pos = finite(v.pos);
    state = { reachable, pos, moving: null, on: pos != null ? pos > 0 : !!(prev && prev.state && prev.state.on) };
  } else if (kind === 'sensor') {
    const s = sensorState({ values: v, online: d.online === true || d.online == null, seenAt: d.seenAt });
    caps.reading = s.reading;
    state = s.state;
  } else {
    state = { reachable };
    if (typeof v.action === 'string') state.action = v.action.slice(0, 32);
  }
  if (finite(v.battery) != null && kind !== 'sensor') state.battery = Math.round(v.battery);
  if (typeof d.seenAt === 'string') state.lastupdated = d.seenAt.slice(0, 40);
  if (c.ota === true && (!channel || channel.first)) {
    caps.ota = true;
    const ota = otaOf(v);
    if (ota) state.ota = ota;
  }
  return { kind, caps, state };
}

/** The resources a device stands for: [{ key (deconz_id), channel | null }] — one, or one per channel. */
function partsOf(d) {
  const channels = channelsOf(d);
  if (!channels) return [{ key: d.id, channel: null }];
  return channels.map((id, i) => ({ key: `${d.id}/${id}`, channel: { id, no: i + 1, first: i === 0 } }));
}

async function resources(gc) {
  const rows = (await gc.db.query("SELECT * FROM resources WHERE gateway_id = 0 AND deconz_type = 'z2m' ORDER BY name")).rows;
  return rows.map((r) => ({ ...r, capabilities: store.parseJson(r.capabilities_json) || {}, state: store.parseJson(r.state_json) || {}, capabilities_json: undefined, state_json: undefined }));
}

/** Mirror gc.radio.zigbee() into the resources (every 15 s from tick, and on demand). → { devices } */
async function sync(gc, { force = false } = {}) {
  if (!available(gc)) return { available: false, devices: 0 };
  if (!force && Date.now() - mem.at < SYNC_MS) return { available: true, skipped: true };
  mem.at = Date.now();
  let out;
  try { out = await gc.radio.zigbee(); } catch (e) { gc.log.debug('radio zigbee failed', (e && (e.code || e.message)) || e); return { available: true, devices: 0, error: true }; }
  const list = out && Array.isArray(out.devices) ? out.devices : [];
  const seen = new Set();
  const devices = new Set();
  const have = new Map((await resources(gc)).map((r) => [r.deconz_id, r]));
  const ext = extGateways(out);
  for (const d of list.slice(0, 512)) {
    if (!d || typeof d.id !== 'string' || !ID_RE.test(d.id) || typeof d.ieee !== 'string' || !IEEE_RE.test(d.ieee) || devices.has(d.id)) continue;
    if (!KINDS[d.kind]) continue;
    devices.add(d.id);
    const parts = partsOf(d);
    // the device as it was until now (one resource for its first channel) becomes channel 1 — and the other way
    // round when the channels are gone again (an older gateway): the row, its name, area and owners stay
    const first = parts[0];
    if (!have.has(first.key)) {
      const old = first.channel ? have.get(d.id) : [...have.values()].find((x) => x.deconz_id.startsWith(d.id + '/') && x.capabilities.channel_no === 1);
      if (old) {
        await gc.db.run("UPDATE resources SET deconz_id = ?, updated_at = datetime('now') WHERE id = ?", [first.key, old.id]);
        have.delete(old.deconz_id);
        have.set(first.key, { ...old, deconz_id: first.key });
      }
    }
    for (const part of parts) await upsertPart(gc, d, part, have.get(part.key), seen, ext.has(d.gatewayId));
  }
  // gone from its gateway's complete list, or the gateway runs deCONZ again: off here, owners stay
  for (const [id, r] of have) {
    if (seen.has(id) || !r.enabled) continue;
    await gc.db.run("UPDATE resources SET enabled = 0, updated_at = datetime('now') WHERE id = ?", [r.id]);
  }
  // the plugin's groups follow their lamps (since 1.26.0)
  await require('./vgroup').refresh(gc).catch(() => null);
  return { available: true, devices: devices.size, resources: seen.size };
}

/** One resource of a device (the device itself, or one of its channels): insert, or update when something changed. */
async function upsertPart(gc, d, part, prev, seen, ext) {
  const r = resourceOf(d, prev, part.channel, ext);
  if (!r) return;
  seen.add(part.key);
  const base = cleanText(d.name, NAME_MAX) || d.ieee;
  const name = r.caps.named && prev ? prev.name : (part.channel ? `${base.slice(0, NAME_MAX - 3)} ${part.channel.no}` : base);
  const caps = JSON.stringify(r.caps);
  const state = JSON.stringify(r.state);
  if (prev) {
    // every 15 s the same list: only a device whose values changed is written
    if (prev.kind === r.kind && prev.name === name && JSON.stringify(prev.capabilities) === caps && JSON.stringify(prev.state) === state && prev.enabled) return;
    await gc.db.run("UPDATE resources SET kind = ?, name = ?, capabilities_json = ?, state_json = ?, enabled = 1, updated_at = datetime('now') WHERE id = ?",
      [r.kind, name, caps, state, prev.id]);
    return;
  }
  await gc.db.run(`INSERT INTO resources (gateway_id, deconz_id, deconz_type, uniqueid, kind, name, capabilities_json, state_json)
    VALUES (0, ?, ?, ?, ?, ?, ?, ?)`, [part.key, Z2M_TYPE, d.ieee, r.kind, name, caps, state]);
}

/** The device id of a resource ('z2m:<ieee hex>' — a channel's deconz_id carries '/<channel>' behind it). */
const deviceIdOf = (resource) => String(resource.deconz_id).split('/')[0];

function commandError(e) {
  const code = (e && e.code) || 'error';
  if (code === 'ERR_NOT_FOUND') return codeError('SMARTHOME_RESOURCE_NOT_FOUND');
  if (code === 'ERR_INVALID') return codeError('SMARTHOME_INVALID_PATCH');
  return codeError('SMARTHOME_RADIO_UNREACHABLE', code);
}

/** The resources of one GateControl gateway (or all). */
async function list(gc, gatewayId) {
  await sync(gc);
  return (await resources(gc)).filter((r) => gatewayId == null || r.capabilities.gateway_id === Number(gatewayId));
}

/** Switch a device: the patch of the page or the portal → gc.radio.command; the cached state follows. */
async function setState(gc, resource, raw) {
  if (!available(gc)) throw codeError('SMARTHOME_RADIO_UNAVAILABLE');
  const p = raw && typeof raw === 'object' ? raw : {};
  const caps = resource.capabilities || {};
  const set = {};
  if (resource.kind === 'cover') {
    if (['open', 'close', 'stop'].includes(p.cover)) set.cover = p.cover;
    else if (caps.position && finite(p.pos) != null) set.pos = Math.max(0, Math.min(100, Math.round(p.pos)));
  } else if (resource.kind === 'thermostat') {
    const sp = caps.setpoint || setpointCaps(null);
    if (finite(p.setpoint) != null) set.setpoint = Math.round(Math.max(sp.min, Math.min(sp.max, Math.round(p.setpoint / sp.step) * sp.step)) * 10) / 10;
    if (typeof p.mode === 'string' && (caps.modes || []).includes(p.mode)) set.mode = p.mode;
    if (typeof p.boost === 'boolean' && caps.boost) set.boost = p.boost;
    // since 1.19.0: the length of the device's own boost (its unit), within its limits
    const bt = caps.boost_time;
    if (bt && finite(p.boost_time) != null && set.boost === true) {
      set.boost_time = Math.round(Math.max(bt.min, Math.min(bt.max, Math.round(p.boost_time / bt.step) * bt.step)) * 100) / 100;
    }
  } else if (caps.channel) {
    // one output of a device with several: on/off, addressed by its channel
    if ('on' in p) { set.on = Boolean(p.on); set.channel = caps.channel; }
  } else if (resource.kind === 'light' || resource.kind === 'plug') {
    if ('on' in p) set.on = Boolean(p.on);
    if (caps.bri && finite(p.bri) != null) set.bri = Math.max(0, Math.min(100, p.bri));
    if (caps.ct && finite(p.ct) != null) set.ct = Math.round(Math.max(153, Math.min(500, p.ct)));
    if (caps.color && (finite(p.hue) != null || finite(p.sat) != null)) {
      if (finite(p.hue) != null) set.hue = Math.round(Math.max(0, Math.min(65535, p.hue)));
      if (finite(p.sat) != null) set.sat = Math.round(Math.max(0, Math.min(254, p.sat)));
      delete set.ct;
    }
  }
  if (!Object.keys(set).length) throw codeError('SMARTHOME_INVALID_PATCH');
  try {
    await gc.radio.command(deviceIdOf(resource), set);
  } catch (e) {
    throw commandError(e);
  }
  const st = { ...(resource.state || {}) };
  if ('on' in set) st.on = set.on;
  if ('setpoint' in set) st.setpoint = set.setpoint;
  if ('mode' in set) st.mode = set.mode;
  if ('boost' in set) st.boost = set.boost;
  if ('bri' in set) { st.bri = Math.round(set.bri); if (set.bri > 0) st.on = true; }
  if (set.cover === 'open' || set.cover === 'close') st.moving = set.cover === 'open' ? 'opening' : 'closing';
  if (set.cover === 'stop') st.moving = null;
  if ('pos' in set) st.moving = set.pos > (st.pos == null ? -1 : st.pos) ? 'opening' : 'closing';
  await gc.db.run("UPDATE resources SET state_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(st), resource.id]);
  return { ok: true };
}

/** A name given here stays (zigbee2mqtt's friendly name only until then). */
async function rename(gc, resource, name) {
  const caps = { ...(resource.capabilities || {}), named: true };
  await gc.db.run("UPDATE resources SET name = ?, capabilities_json = ?, updated_at = datetime('now') WHERE id = ?", [name, JSON.stringify(caps), resource.id]);
}

/**
 * The kind of one output of a device with several (since 1.13.0): light, plug or switch ('relay') — kept as
 * capabilities.kind_set, so the next report keeps it. Only for such an output (capabilities.channel).
 */
async function setKind(gc, resource, kind) {
  if (!resource || resource.deconz_type !== Z2M_TYPE || !(resource.capabilities && resource.capabilities.channel)) throw codeError('SMARTHOME_NOT_CONTROLLABLE');
  if (!CHANNEL_KINDS.has(kind)) throw codeError('INVALID');
  const caps = { ...resource.capabilities, kind_set: kind };
  await gc.db.run("UPDATE resources SET kind = ?, capabilities_json = ?, updated_at = datetime('now') WHERE id = ?", [kind, JSON.stringify(caps), resource.id]);
  return { kind };
}

/**
 * A firmware update over the air: 'check' asks zigbee2mqtt whether there is one, 'update' starts it (it takes
 * 10–60 minutes; the device keeps working, a battery device has to be awake). The answer comes with the reports.
 */
async function ota(gc, resource, action) {
  if (!available(gc)) throw codeError('SMARTHOME_RADIO_UNAVAILABLE');
  if (action !== 'check' && action !== 'update') throw codeError('INVALID');
  if (!resource || resource.deconz_type !== Z2M_TYPE || !(resource.capabilities && resource.capabilities.ota)) throw codeError('SMARTHOME_NOT_CONTROLLABLE');
  try {
    await gc.radio.command(deviceIdOf(resource), { ota: action });
  } catch (e) {
    throw commandError(e);
  }
  if (action === 'update') {
    const st = { ...(resource.state || {}), ota: { ...((resource.state && resource.state.ota) || {}), state: 'updating', progress: 0 } };
    delete st.ota.error;
    await gc.db.run("UPDATE resources SET state_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(st), resource.id]);
  }
  return { ok: true, action };
}

module.exports = { Z2M_TYPE, CHANNEL_KINDS, EXT, available, sync, list, setState, rename, setKind, ota, resourceOf, channelsOf, extGateways, _mem: mem };
