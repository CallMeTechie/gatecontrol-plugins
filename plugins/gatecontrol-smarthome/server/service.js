'use strict';

// Gateways and devices (port of GateControl's src/services/smarthome/index.js):
// connect (acquire an API key), test, sync resources, control.

const store = require('./store');
const alerts = require('./alerts');
const { createClient, briFromDeconz, validApiKey, codeError } = require('./deconz');

async function clientForGateway(gc, gw) {
  if (!gw) throw codeError('SMARTHOME_GATEWAY_NOT_FOUND', 'gateway not found');
  if (gw.target_index == null) throw codeError('SMARTHOME_NO_TARGET', 'gateway has no access target');
  const apiKey = await store.apiKeyOf(gc, gw.id);
  if (!apiKey) throw codeError('SMARTHOME_NO_API_KEY', 'gateway has no api key');
  return createClient(gc, { index: gw.target_index, apiKey });
}

function capsFromLight(light) {
  const s = light.state || {};
  let color = 'none';
  if ('xy' in s) color = 'xy';
  else if ('hue' in s || 'sat' in s) color = 'hs';
  else if ('ct' in s) color = 'ct';
  const caps = { on: 'on' in s, bri: 'bri' in s, color };
  // extended colour lights also have a colour temperature
  if (color !== 'ct' && 'ct' in s) caps.ct = true;
  return caps;
}

/**
 * deCONZ hue (0–65535) and saturation (0–254) → CIE xy, for lights that
 * only take xy. Full brightness HSV → sRGB (gamma removed) → XYZ (wide gamut
 * D65, as the Hue and deCONZ docs use) → xy; the light clips to its own gamut.
 */
function xyFromHueSat(hue, sat) {
  const h = (((Number(hue) % 65536) + 65536) % 65536) / 65536 * 6;
  const sv = Math.max(0, Math.min(254, Number(sat))) / 254;
  const i = Math.floor(h);
  const f = h - i;
  const p = 1 - sv;
  const q = 1 - sv * f;
  const t = 1 - sv * (1 - f);
  const [r, g, b] = [[1, t, p], [q, 1, p], [p, 1, t], [p, q, 1], [t, p, 1], [1, p, q]][i % 6];
  const lin = (c) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const X = R * 0.664511 + G * 0.154324 + B * 0.162028;
  const Y = R * 0.283881 + G * 0.668433 + B * 0.047685;
  const Z = R * 0.000088 + G * 0.072310 + B * 0.986039;
  const sum = X + Y + Z;
  if (!(sum > 0)) return [0.3227, 0.329];
  return [Math.round((X / sum) * 10000) / 10000, Math.round((Y / sum) * 10000) / 10000];
}

function sensorReading(sensor) {
  const s = sensor.state || {};
  const out = readingOf(s);
  // since 1.13.0 the battery too (config.battery %, state.lowbattery): the badge of the apps, the symbol on the page
  const cfg = sensor.config || {};
  if (typeof cfg.battery === 'number' && Number.isFinite(cfg.battery)) out.battery = Math.max(0, Math.min(100, Math.round(cfg.battery)));
  if (s.lowbattery === true) out.lowbattery = true;
  return out;
}

function readingOf(s) {
  if ('presence' in s) return { type: 'presence', value: s.presence };
  if ('open' in s) return { type: 'open', value: s.open };
  if ('water' in s) return { type: 'water', value: s.water };
  if ('temperature' in s) return { type: 'temperature', value: s.temperature / 100 };
  if ('humidity' in s) return { type: 'humidity', value: s.humidity / 100 };
  if ('lightlevel' in s) return { type: 'lightlevel', value: s.lux != null ? s.lux : s.lightlevel };
  if ('buttonevent' in s) return { type: 'button', value: s.buttonevent };
  return { type: 'unknown', value: null };
}

// Normalised live state cached on each resource (bri 0-100).
function lightStateOf(light) {
  const s = light.state || {};
  const st = { on: !!s.on, reachable: s.reachable !== false };
  if ('bri' in s) st.bri = briFromDeconz(s.bri);
  return st;
}
function groupStateOf(group) {
  const s = group.state || {};
  return { on: !!s.any_on };
}

// deCONZ /lights also carries plugs and the virtual "Configuration tool" (null = skip).
function lightKind(light) {
  if ((light.type || '') === 'Configuration tool') return null;
  return /plug/i.test(light.type || '') ? 'plug' : 'light';
}

// deCONZ /sensors mixes sensors, button remotes (ZHASwitch), thermostats (ZHAThermostat, since 1.14.0 controllable)
// and virtuals (null = skip).
function sensorKind(sensor) {
  const t = sensor.type || '';
  if (t.startsWith('CLIP') || t === 'Daylight') return null;
  if (/^ZHAThermostat$/i.test(t)) return 'thermostat';
  return /switch/i.test(t) ? 'switch' : 'sensor';
}

const DECONZ_MODES = ['off', 'heat', 'auto'];
const numOr = (v, f) => (typeof v === 'number' && Number.isFinite(v) ? v : f);

/**
 * A deCONZ thermostat (ZHAThermostat, since 1.14.0) as a resource like the zigbee2mqtt ones: capabilities { reading,
 * setpoint { min, max, step }, modes (when it has config.mode), preset (config.preset — Tuya and others: boost and
 * manual), schedule (config.schedule_on) }, state { type 'temperature', value (measured), setpoint (config.heatsetpoint),
 * mode, heating (state.on), valve (%), battery, lowbattery, preset, schedule_on, reachable }.
 */
function thermostatOf(sensor) {
  const s = sensor.state || {};
  const cfg = sensor.config || {};
  const caps = { reading: 'temperature', setpoint: { min: 5, max: 30, step: 0.5 } };
  if (typeof cfg.mode === 'string') caps.modes = DECONZ_MODES.slice();
  if (typeof cfg.preset === 'string') caps.preset = true;
  if (typeof cfg.schedule_on === 'boolean') caps.schedule = true;
  const st = { type: 'temperature', value: typeof s.temperature === 'number' ? s.temperature / 100 : null, reachable: cfg.reachable !== false };
  if (typeof cfg.heatsetpoint === 'number' && Number.isFinite(cfg.heatsetpoint)) st.setpoint = Math.round(cfg.heatsetpoint / 10) / 10;
  if (typeof cfg.mode === 'string') st.mode = String(cfg.mode).toLowerCase().slice(0, 16);
  if (typeof s.on === 'boolean') st.heating = s.on && cfg.mode !== 'off';
  // deCONZ reports the valve 0–100 on most thermostats, 0–255 on some: above 100 it is the raw byte
  if (typeof s.valve === 'number' && Number.isFinite(s.valve)) st.valve = Math.max(0, Math.min(100, Math.round(s.valve > 100 ? s.valve / 2.55 : s.valve)));
  if (typeof cfg.battery === 'number' && Number.isFinite(cfg.battery)) st.battery = Math.max(0, Math.min(100, Math.round(cfg.battery)));
  if (s.lowbattery === true) st.lowbattery = true;
  if (typeof cfg.preset === 'string') st.preset = cfg.preset.slice(0, 16);
  if (typeof cfg.schedule_on === 'boolean') st.schedule_on = cfg.schedule_on;
  if (typeof s.lastupdated === 'string') st.lastupdated = s.lastupdated.slice(0, 40);
  return { caps, state: st };
}

/** A command for a deCONZ thermostat → its config body: heatsetpoint (1/100 °C), mode, preset, schedule_on. */
function thermostatConfig(resource, raw) {
  const caps = resource.capabilities || {};
  const sp = caps.setpoint || { min: 5, max: 30, step: 0.5 };
  const body = {};
  const set = numOr(raw.setpoint, null);
  if (set != null) body.heatsetpoint = Math.round(Math.max(sp.min, Math.min(sp.max, Math.round(set / sp.step) * sp.step)) * 100);
  if (typeof raw.mode === 'string' && (caps.modes || []).includes(raw.mode)) body.mode = raw.mode;
  if (caps.preset && ['boost', 'manual'].includes(raw.preset)) body.preset = raw.preset;
  if (caps.schedule && typeof raw.schedule_on === 'boolean') body.schedule_on = raw.schedule_on;
  return body;
}

function entries(obj) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) ? Object.entries(obj) : [];
}

/**
 * Connect a gateway: the given API key, or a new one from the gateway
 * (the administrator pressed "Authenticate app" in Phoscon before).
 */
async function connectGateway(gc, { name, target_index, apiKey }) {
  let key = apiKey || null;
  if (key && !validApiKey(key)) throw codeError('SMARTHOME_INVALID_KEY', 'invalid api key');
  if (!key) key = (await createClient(gc, { index: target_index }).acquireApiKey()).apiKey;
  return store.createGateway(gc, { name, target_index, apiKey: key, enabled: true });
}

/** Errors worth a second try right after "Im Smart Home einbinden": the new route may not be on the gateway yet. */
function transient(e) {
  const c = String((e && e.code) || '');
  return c === 'DECONZ_UNREACHABLE' || c === 'DECONZ_BAD_RESPONSE' || /^DECONZ_HTTP_/.test(c);
}

/** Does this key still open the gateway behind target `index`? (a full config answer; an error answer or a refusal: no) */
async function keyWorks(gc, index, apiKey) {
  try {
    const c = await createClient(gc, { index, apiKey, timeoutMs: 8000 }).getConfig();
    return !!c && typeof c === 'object' && !Array.isArray(c);
  } catch { return false; }
}

/**
 * "Im Smart Home einbinden" on a GateControl gateway (hook connectFromGateway, GateControl ≥ 1.351.0): GateControl
 * assigned the route to deCONZ on that gateway as target `index` and unlocked deCONZ for 60 s. Fetch the API key
 * right away and create the gateway named like the GateControl gateway — or, when a gateway already uses this
 * target, keep it (and its name) and only renew its key when the old one no longer works. Then a first sync.
 * Throws codeError (DECONZ_LINK_BUTTON_NOT_PRESSED, DECONZ_UNREACHABLE, SMARTHOME_NO_TARGET …).
 * @returns {Promise<{gateway:{id,name,created}, counts:object}>}
 */
async function connectFromGateway(gc, { index, name }, opts = {}) {
  if (!Number.isInteger(index) || index < 0 || index >= 32) throw codeError('INVALID', 'invalid target index');
  const label = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 100) || 'Gateway';
  const tries = Number.isInteger(opts.tries) ? opts.tries : 4;
  const wait = opts.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const existing = (await store.listGateways(gc)).find((g) => g.target_index === index) || null;
  let key = null;
  if (existing) {
    const old = await store.apiKeyOf(gc, existing.id);
    if (old && await keyWorks(gc, index, old)) key = old;
  }
  let fresh = null;
  for (let i = 0; !key && !fresh; i++) {
    try {
      fresh = (await createClient(gc, { index, timeoutMs: 8000 }).acquireApiKey()).apiKey;
    } catch (e) {
      if (!transient(e) || i + 1 >= tries) throw e;
      await wait(3000);
    }
  }
  let gw;
  let created = false;
  if (existing) {
    const patch = { enabled: true };
    if (fresh) patch.apiKey = fresh;
    gw = await store.updateGateway(gc, existing.id, patch);
  } else {
    gw = await store.createGateway(gc, { name: label, target_index: index, apiKey: fresh, enabled: true });
    created = true;
  }
  let counts = {};
  try { counts = (await syncGateway(gc, gw.id)).counts || {}; } catch (e) { gc.log.warn('first sync after connecting failed', (e && (e.code || e.message)) || e); }
  gc.log.info(`gateway "${gw.name}" ${created ? 'connected' : 'updated'} from GateControl (target #${index + 1})${fresh ? ', new API key' : ''}`);
  return { gateway: { id: gw.id, name: gw.name, created }, counts };
}

// deCONZ sensor state keys that mean "alarm" (ZHAWater, ZHAFire, ZHACarbonMonoxide, ZHAAlarm).
const ALARM_KEYS = [['water', 'water'], ['fire', 'smoke'], ['carbonmonoxide', 'co'], ['alarm', 'alarm']];

/**
 * What the notifications need of one deCONZ sensor (raw /sensors entry):
 * alarm (true/false/null = no alarm sensor) and its kind, contact open,
 * battery (config.battery %, state.lowbattery), thermostat heating.
 */
function sensorObservation(id, sensor) {
  const s = (sensor && sensor.state) || {};
  const cfg = (sensor && sensor.config) || {};
  let alarm = null;
  let alarmKind = null;
  for (const [key, kind] of ALARM_KEYS) {
    if (!(key in s)) continue;
    if (s[key] === true) { alarm = true; alarmKind = kind; break; }
    if (alarm == null) { alarm = false; alarmKind = kind; }
  }
  const type = String((sensor && sensor.type) || '');
  const thermostat = /thermostat/i.test(type);
  return {
    id: String(id),
    uniqueid: (sensor && sensor.uniqueid) || null,
    name: String((sensor && sensor.name) || id),
    type,
    alarm,
    alarmKind,
    open: typeof s.open === 'boolean' ? s.open : null,
    battery: typeof cfg.battery === 'number' && Number.isFinite(cfg.battery) ? cfg.battery : null,
    lowBattery: s.lowbattery === true,
    thermostat,
    heating: thermostat ? (cfg.mode != null ? String(cfg.mode).toLowerCase() !== 'off' : s.on === true) && cfg.on !== false : null,
  };
}

async function syncGateway(gc, gatewayId) {
  const { counts } = await syncGatewayFull(gc, gatewayId);
  return { counts };
}

/** Sync one gateway → { counts, reachable (any request answered), sensors: [sensorObservation] }. */
async function syncGatewayFull(gc, gatewayId) {
  const gw = await store.getGateway(gc, gatewayId);
  const client = await clientForGateway(gc, gw);
  const counts = { lights: 0, plugs: 0, groups: 0, scenes: 0, sensors: 0, switches: 0, thermostats: 0 };
  const seen = [];
  const observed = [];
  let answered = 0;
  // reachable = the gateway answered at all (an HTTP error or a bad body is an answer, too)
  const fetchOk = async (fn) => {
    try {
      const v = await fn();
      answered++;
      return v;
    } catch (e) {
      if (e && /^DECONZ_(HTTP_[1-9]|BAD_RESPONSE)/.test(String(e.code))) answered++;
      throw e;
    }
  };

  // fetched first, written in one transaction: one commit for a sync instead of one per changed resource
  // (unchanged resources are not written at all, store.upsertResource)
  const sections = [];
  // the lamps' fixed ids (uniqueid): a group keeps which lamps it has (capabilities.members, since 1.26.0) — what
  // "Gateway ersetzen" needs to make it anew on another gateway once the old one is gone
  const lightUid = new Map();
  try {
    const items = [];
    for (const [id, l] of entries(await fetchOk(client.getLights))) {
      if (l && typeof l.uniqueid === 'string' && l.uniqueid) lightUid.set(String(id), l.uniqueid.slice(0, 64));
      const kind = lightKind(l);
      if (!kind) continue;
      items.push({ gateway_id: gw.id, deconz_id: id, deconz_type: 'lights', uniqueid: l.uniqueid || null, kind, name: l.name, capabilities: capsFromLight(l), state: lightStateOf(l), seen: `lights:${id}`, count: kind === 'plug' ? 'plugs' : 'lights' });
    }
    sections.push(items);
  } catch { /* best effort */ }

  try {
    const items = [];
    for (const [id, g] of entries(await fetchOk(client.getGroups))) {
      const caps = { on: true, bri: true, color: 'hs' };
      const members = (Array.isArray(g.lights) ? g.lights : []).map((x) => lightUid.get(String(x))).filter(Boolean).slice(0, 64);
      if (members.length) caps.members = members;
      items.push({ gateway_id: gw.id, deconz_id: id, deconz_type: 'groups', kind: 'group', name: g.name, capabilities: caps, state: groupStateOf(g), seen: `groups:${id}`, count: 'groups' });
      for (const sc of (Array.isArray(g.scenes) ? g.scenes : [])) {
        const sceneKey = `${id}/${sc.id}`;
        items.push({ gateway_id: gw.id, deconz_id: sceneKey, deconz_type: 'scenes', kind: 'scene', name: `${g.name} · ${sc.name}`, capabilities: { group_id: id, scene_id: sc.id }, seen: `scenes:${sceneKey}`, count: 'scenes' });
      }
    }
    sections.push(items);
  } catch { /* best effort */ }

  try {
    const items = [];
    for (const [id, s] of entries(await fetchOk(client.getSensors))) {
      const kind = sensorKind(s);
      if (!kind) continue;
      if (kind === 'thermostat') {
        const th = thermostatOf(s);
        items.push({ gateway_id: gw.id, deconz_id: id, deconz_type: 'sensors', uniqueid: s.uniqueid || null, kind, name: s.name, capabilities: th.caps, state: th.state, seen: `sensors:${id}`, count: 'thermostats' });
        observed.push(sensorObservation(id, s));
        continue;
      }
      const rd = sensorReading(s);
      items.push({ gateway_id: gw.id, deconz_id: id, deconz_type: 'sensors', uniqueid: s.uniqueid || null, kind, name: s.name, capabilities: { reading: rd.type }, state: rd, seen: `sensors:${id}`, count: kind === 'switch' ? 'switches' : 'sensors' });
      if (kind === 'sensor') observed.push(sensorObservation(id, s));
    }
    sections.push(items);
  } catch { /* best effort */ }

  if (sections.some((x) => x.length)) {
    await store.tx(gc, async () => {
      for (const items of sections) {
        try {
          for (const { seen: key, count, ...it } of items) {
            await store.upsertResource(gc, it);
            seen.push(key);
            counts[count]++;
          }
        } catch { /* best effort: the rest of this section stays as it was */ }
      }
      if (seen.length) await store.markMissing(gc, gw.id, seen);
    });
  }
  // answered with its lists (since 1.26.0 also an empty new gateway: "Gateway ersetzen" needs to know it is there)
  if (seen.length || sections.length) await store.touchGateway(gc, gw.id);
  return { counts, reachable: answered > 0, sensors: observed };
}

function validatePatch(resource, raw) {
  const caps = resource.capabilities || {};
  const patch = {};
  if ('on' in raw) patch.on = Boolean(raw.on);
  if ('bri' in raw && caps.bri) { const b = Number(raw.bri); if (Number.isFinite(b)) patch.bri = Math.max(0, Math.min(100, b)); }
  const num = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  if ((caps.color === 'ct' || caps.ct) && num(raw.ct)) patch.ct = Math.round(Math.max(153, Math.min(500, Number(raw.ct))));
  const hasHs = num(raw.hue) || num(raw.sat);
  if (caps.color === 'hs' && hasHs) {
    if (num(raw.hue)) patch.hue = Math.round(Math.max(0, Math.min(65535, Number(raw.hue))));
    if (num(raw.sat)) patch.sat = Math.round(Math.max(0, Math.min(254, Number(raw.sat))));
  }
  if (caps.color === 'xy') {
    if (Array.isArray(raw.xy) && raw.xy.length === 2 && raw.xy.every(num)) patch.xy = raw.xy.map((n) => Math.max(0, Math.min(1, Number(n))));
    // the colour presets send hue/sat: lights that only take xy get it converted
    else if (hasHs) patch.xy = xyFromHueSat(num(raw.hue) ? raw.hue : 0, num(raw.sat) ? raw.sat : 254);
  }
  if (patch.ct != null && (patch.xy || patch.hue != null || patch.sat != null)) delete patch.ct; // one colour mode per call
  return patch;
}

/** Control a resource; the cached state follows what was sent (the next sync corrects it). */
async function setResourceState(gc, resourceId, raw) {
  const resource = await store.getResource(gc, resourceId);
  if (!resource) throw codeError('SMARTHOME_RESOURCE_NOT_FOUND', `resource ${resourceId} not found`);
  if (resource.deconz_type === 'z2m') {
    // a zigbee2mqtt device through a GateControl gateway (server/zigbee.js)
    if (resource.kind === 'sensor' || resource.kind === 'switch') throw codeError('SMARTHOME_NOT_CONTROLLABLE', `resource ${resourceId} is not controllable`);
    return require('./zigbee').setState(gc, resource, raw);
  }
  if (resource.deconz_type === 'vgroup') {
    // a group of the plugin (since 1.26.0, server/vgroup.js): each of its lamps
    if (!resource.enabled) throw codeError('SMARTHOME_RESOURCE_NOT_FOUND', `resource ${resourceId} not found`);
    return require('./vgroup').setState(gc, resource, validatePatch(resource, raw && typeof raw === 'object' ? raw : {}));
  }
  if (resource.deconz_type === 'moved') throw codeError('SMARTHOME_NOT_CONTROLLABLE', `resource ${resourceId} waits for its new gateway`);
  if (resource.deconz_type === 'edge') {
    // a Shelly / Tasmota device through a GateControl gateway (server/edge.js)
    if (resource.kind === 'sensor') throw codeError('SMARTHOME_NOT_CONTROLLABLE', `resource ${resourceId} is not controllable`);
    return require('./edge').setState(gc, resource, raw);
  }
  const client = await clientForGateway(gc, await store.getGateway(gc, resource.gateway_id));
  if (resource.kind === 'scene') {
    const [groupId, sceneId] = String(resource.deconz_id).split('/');
    return client.recallScene(groupId, sceneId);
  }
  if (resource.kind === 'thermostat' && resource.deconz_type === 'sensors') {
    // a deCONZ thermostat (since 1.14.0): its config; the cached state follows (the next sync brings the real one)
    const body = thermostatConfig(resource, raw && typeof raw === 'object' ? raw : {});
    if (!Object.keys(body).length) throw codeError('SMARTHOME_INVALID_PATCH', 'nothing to set');
    const out = await client.setSensorConfig(resource.deconz_id, body);
    const st = { ...(resource.state || {}) };
    if ('heatsetpoint' in body) st.setpoint = body.heatsetpoint / 100;
    if ('mode' in body) st.mode = body.mode;
    if ('preset' in body) st.preset = body.preset;
    if ('schedule_on' in body) st.schedule_on = body.schedule_on;
    await gc.db.run("UPDATE resources SET state_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(st), resource.id]);
    return out;
  }
  if (resource.kind === 'sensor' || resource.kind === 'switch' || resource.kind === 'thermostat') throw codeError('SMARTHOME_NOT_CONTROLLABLE', `resource ${resourceId} is not controllable`);
  const patch = validatePatch(resource, raw && typeof raw === 'object' ? raw : {});
  const out = resource.kind === 'group' ? await client.setGroupState(resource.deconz_id, patch) : await client.setLightState(resource.deconz_id, patch);
  const st = { ...(resource.state || {}) };
  if ('on' in patch) st.on = patch.on;
  if ('bri' in patch) st.bri = Math.round(patch.bri);
  await gc.db.run("UPDATE resources SET state_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(st), resource.id]);
  return out;
}

const MAC_RE = /^([0-9a-f]{2}:){7}[0-9a-f]{2}/i;

/**
 * "In Smart Home benennen": a name for a light, a sensor (every resource of the same Zigbee device, as Phoscon
 * does) or a Bluetooth sensor of a GateControl gateway. deCONZ keeps its names; a Bluetooth sensor's name stays here.
 */
async function renameResource(gc, resourceId, name) {
  const resource = await store.getResource(gc, resourceId);
  if (!resource) throw codeError('SMARTHOME_RESOURCE_NOT_FOUND', `resource ${resourceId} not found`);
  if (resource.deconz_type === 'ble') { await require('./radio').rename(gc, resource, name); return { renamed: 1 }; }
  if (resource.deconz_type === 'z2m') { await require('./zigbee').rename(gc, resource, name); return { renamed: 1 }; }
  if (resource.deconz_type !== 'lights' && resource.deconz_type !== 'sensors') throw codeError('SMARTHOME_NOT_RENAMABLE', `resource ${resourceId} cannot be renamed here`);
  const client = await clientForGateway(gc, await store.getGateway(gc, resource.gateway_id));
  const mac = MAC_RE.exec(String(resource.uniqueid || ''));
  const all = mac
    ? (await store.listResources(gc, resource.gateway_id)).filter((r) => (r.deconz_type === 'lights' || r.deconz_type === 'sensors') && String(r.uniqueid || '').toLowerCase().startsWith(mac[0].toLowerCase()))
    : [resource];
  for (const r of all) {
    if (r.deconz_type === 'lights') await client.renameLight(r.deconz_id, name);
    else await client.renameSensor(r.deconz_id, name);
    await gc.db.run("UPDATE resources SET name = ?, updated_at = datetime('now') WHERE id = ?", [name, r.id]);
  }
  return { renamed: all.length };
}

/** "?focus=zigbee:<device MAC>" / "ble:<sensor MAC>" of the page (GateControl's deep link) → where it is, or null. */
async function findFocus(gc, focus) {
  const m = /^(zigbee|ble):([0-9a-f:]{17,23})$/.exec(String(focus || '').toLowerCase());
  if (!m) return null;
  const rows = (await gc.db.query('SELECT id, gateway_id, deconz_type, uniqueid, capabilities_json FROM resources WHERE uniqueid LIKE ? AND enabled = 1 ORDER BY id', [m[2] + '%'])).rows;
  const hit = rows.find((r) => (m[1] === 'ble' ? r.deconz_type === 'ble' : (r.deconz_type === 'lights' || r.deconz_type === 'sensors' || r.deconz_type === 'z2m')));
  if (!hit) return null;
  if (hit.deconz_type === 'ble' || hit.deconz_type === 'z2m') {
    const caps = store.parseJson(hit.capabilities_json) || {};
    return Number.isInteger(caps.gateway_id) ? { source: 'b:' + caps.gateway_id, resource_id: hit.id } : null;
  }
  return { source: 'd:' + hit.gateway_id, resource_id: hit.id };
}

/** Reachability probe — "unreachable" is a result, not an error. */
async function testGateway(gc, gatewayId) {
  const gw = await store.getGateway(gc, gatewayId);
  if (!gw) throw codeError('SMARTHOME_GATEWAY_NOT_FOUND', 'gateway not found');
  if (gw.target_index == null) throw codeError('SMARTHOME_NO_TARGET', 'gateway has no access target');
  const target = await targetLabel(gc, gw.target_index);
  try {
    const client = createClient(gc, { index: gw.target_index, apiKey: await store.apiKeyOf(gc, gw.id) });
    const config = (await client.getConfig()) || {};
    return { reachable: true, target, config: { name: config.name, swversion: config.swversion, apiversion: config.apiversion } };
  } catch (err) {
    return { reachable: false, target, code: err.code || 'DECONZ_UNREACHABLE' };
  }
}

/** Assigned gateway targets: [{ index, label }]. */
async function gatewayTargets(gc) {
  try {
    const t = (await gc.net.targets()).find((x) => x.id === 'gateway');
    return t ? t.assigned : [];
  } catch { return []; }
}

async function targetLabel(gc, index) {
  const t = (await gatewayTargets(gc)).find((a) => a.index === index);
  return t ? t.label : null;
}

/** Background sync of every enabled gateway (best effort), then the notifications. */
async function syncAll(gc) {
  const results = [];
  for (const gw of await store.listGateways(gc)) {
    if (!gw.enabled) continue;
    try {
      const r = await syncGatewayFull(gc, gw.id);
      results.push({ gateway: { id: gw.id, name: gw.name }, reachable: r.reachable, sensors: r.sensors });
    } catch (e) {
      // no access target / api key: a setup matter, not "unreachable"
      gc.log.debug('gateway sync failed', gw.id, e.code || e.message);
    }
  }
  await alerts.check(gc, results).catch(() => {});
}

module.exports = {
  xyFromHueSat,
  connectGateway, connectFromGateway, syncGateway, syncGatewayFull, setResourceState, renameResource, findFocus, testGateway, gatewayTargets, targetLabel, syncAll, clientForGateway,
  capsFromLight, sensorReading, sensorObservation, lightKind, sensorKind, validatePatch, thermostatOf, thermostatConfig,
};
