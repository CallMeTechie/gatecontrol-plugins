'use strict';

// Zigbee-Diagnose (since 1.29.0) — the Smart Home part of GateControl's tab "Funk" › "Zigbee-Diagnose" (GateControl
// docs/feature-zigbee-diagnose.md, gateway 1.67.0 with the capability radio-diag):
//
//   hook      zigbeeDiag({ gatewayId, devices: [{ mac, name }] }) — GateControl asks (≤ 3 s, best effort) for the names and
//             rooms of a gateway's Zigbee devices and for chains that should move to deCONZ:
//             → { devices: [{ mac, name, room }], hints: [{ code: 'server_chain', chain: { id, name }, path }] }
//             devices: deCONZ resources by the IEEE of their uniqueid ("<ieee>-<ep>…"), zigbee2mqtt resources of that
//             GateControl gateway (capabilities.gateway_id); the room is the area ("Bereich") of the device's resources,
//             for a lamp without one the deCONZ group it is the only member of. hints: enabled chains on the server whose
//             trigger is a device of a deCONZ gateway that serves these devices (it sees them only every polling interval).
//   move      „Auf deCONZ verlegen": a chain on the server whose devices all hang on the same deCONZ gateway and whose
//             parts deCONZ can do (one trigger: motion / contact / water / temperature; NUR WENN at most one fixed time
//             window; DANN switching steps, before one single step at most one wait in whole minutes) becomes a deCONZ rule
//             of that gateway (rules.create, as the builder makes it) — then the chain on the server goes (rules.remove).
//             moveInfo() says whether and why not (the list and the editor show it), move() does it.
//   timeline  „Was ist passiert?" per chain: the gateway's events of the chain's Zigbee devices (gc.radio.events, GateControl
//             ≥ 1.359.0 — feature test; only for an administrator whose request is in flight, the last 48 hours) together
//             with the chain's protocol (rule_runs) — trigger received → rule / chain ran → device answered, with times,
//             what is missing and long silences of the triggering devices. Nothing of it is stored here.

const store = require('./store');
const edgerules = require('./edgerules');
const { codeError } = require('./deconz');

const MAC_RE = /^([0-9a-f]{2}:){7}[0-9a-f]{2}$/;
const UID_RE = /^([0-9a-f]{2}:){7}[0-9a-f]{2}/i;
const Z2M_RE = /^z2m:([0-9a-f]{16})(?:\/|$)/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DECONZ_TYPES = new Set(['lights', 'sensors', 'groups', 'scenes']);
// what a deCONZ rule can do (translate.js): the event triggers and the thresholds a chain on the server may have
const MOVE_TRIGGERS = { motion: ['detected', 'ended'], contact: ['open', 'closed'], water: ['wet', 'dry'] };
const MOVE_ACTION_KINDS = new Set(['light', 'plug', 'group', 'scene']);
const MAX_HINTS = 16;
const MAX_DEVICES = 32;            // gc.radio.events takes up to 32 devices per call
const HOURS = 48;                  // the gateway keeps 48 hours
const ACK_MS = 5000;               // a lamp that does not report within 5 s: "keine Rückmeldung"
const RULE_MS = 10000;             // deCONZ's rule counter: the gateway asks 2 s after a trigger (lasttriggered in seconds)
const GAP_MS = 2 * 3600 * 1000;    // a triggering device silent for over 2 hours: marked
const MERGE_MS = 1500;             // one press / one motion: reports of the same device closer than this are one
const MAX_EPISODES = 30;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);

/** An IEEE address in any of the usual spellings (deCONZ uniqueid with endpoint, 0x…, aa:bb:…) → aa:bb:…:hh or null. */
function macOf(v) {
  if (typeof v !== 'string') return null;
  let s = v.trim().toLowerCase();
  if (/^0x[0-9a-f]{16}$/.test(s)) s = s.slice(2).match(/../g).join(':');
  const m = UID_RE.exec(s);
  return m && MAC_RE.test(m[0].toLowerCase()) ? m[0].toLowerCase() : null;
}

/** The Zigbee address of a resource (a deCONZ light / sensor, a zigbee2mqtt device) or null. */
function macOfResource(r) {
  if (!r) return null;
  if (r.deconz_type === 'lights' || r.deconz_type === 'sensors') return macOf(r.uniqueid);
  if (r.deconz_type === 'z2m') {
    const m = Z2M_RE.exec(String(r.deconz_id || ''));
    return m ? m[1].match(/../g).join(':') : null;
  }
  return null;
}

const isDeconz = (r) => !!r && DECONZ_TYPES.has(r.deconz_type) && Number(r.gateway_id) > 0;

/** The resource ids a definition (version 1 or 2) triggers on, and those it switches. */
function partsOf(def) {
  const d = isObj(def) ? def : {};
  const triggers = [];
  const actions = [];
  const trig = (t) => {
    if (!isObj(t)) return;
    if (t.kind === 'all') arr(t.parts).forEach(trig);
    else if (t.resourceId != null) triggers.push({ id: Number(t.resourceId), t });
  };
  arr(d.triggers).forEach(trig);
  arr(d.actions).forEach((a) => { if (isObj(a) && a.resourceId != null) actions.push(Number(a.resourceId)); });
  arr(d.steps).forEach((s) => { if (isObj(s) && s.kind === 'action' && s.resourceId != null) actions.push(Number(s.resourceId)); });
  return { triggers, actions: [...new Set(actions)] };
}

// ─── hook zigbeeDiag ──────────────────────────────────────────────────

/** Rooms: the area of a device's resources; a lamp without one → the deCONZ group it is the only member of. */
function roomOf(list, groupOf) {
  for (const r of list) if (typeof r.area === 'string' && r.area.trim()) return r.area.trim().slice(0, 40);
  for (const r of list) {
    if (r.deconz_type !== 'lights') continue;
    const g = groupOf.get(`${r.gateway_id}:${String(r.uniqueid || '').slice(0, 64)}`);
    if (g) return g.slice(0, 40);
  }
  return null;
}

/** The name GateControl should show: a lamp's, else the first sensor's with a name. */
function nameOf(list) {
  const order = ['light', 'plug', 'relay', 'cover', 'thermostat', 'sensor', 'switch'];
  const sorted = list.filter((r) => typeof r.name === 'string' && r.name.trim())
    .sort((a, b) => (order.indexOf(a.kind) + 1 || 99) - (order.indexOf(b.kind) + 1 || 99) || a.id - b.id);
  return sorted.length ? sorted[0].name.trim().slice(0, 48) : null;
}

/**
 * The hook zigbeeDiag: names and rooms of the gateway's devices, and the chains on the server with a trigger of the
 * deCONZ gateway(s) these devices belong to.
 */
async function hook(gc, payload) {
  const p = isObj(payload) ? payload : {};
  const gatewayId = Number(p.gatewayId);
  const want = new Set(arr(p.devices).slice(0, 512).map((d) => macOf(isObj(d) ? d.mac : d)).filter(Boolean));
  const out = { devices: [], hints: [] };
  if (!want.size) return out;
  const all = (await store.listResources(gc)).filter((r) => r.enabled);
  // a lamp → the groups it is in (members are uniqueids); only a single group counts as its room
  const groupsOf = new Map();
  for (const g of all) {
    if (g.deconz_type !== 'groups' || !g.capabilities || !Array.isArray(g.capabilities.members) || !g.name) continue;
    for (const uid of g.capabilities.members) {
      const k = `${g.gateway_id}:${String(uid).slice(0, 64)}`;
      if (!groupsOf.has(k)) groupsOf.set(k, []);
      groupsOf.get(k).push(g.name);
    }
  }
  const groupOf = new Map([...groupsOf].filter(([, v]) => v.length === 1).map(([k, v]) => [k, v[0]]));
  const byMac = new Map();
  const deconzGws = new Set();
  for (const r of all) {
    const mac = macOfResource(r);
    if (!mac || !want.has(mac)) continue;
    if (r.deconz_type === 'z2m' && Number(r.capabilities && r.capabilities.gateway_id) !== gatewayId) continue;
    if (isDeconz(r)) deconzGws.add(Number(r.gateway_id));
    if (!byMac.has(mac)) byMac.set(mac, []);
    byMac.get(mac).push(r);
  }
  for (const [mac, list] of byMac) {
    const name = nameOf(list);
    const room = roomOf(list, groupOf);
    if (name || room) out.devices.push({ mac, ...(name ? { name } : {}), ...(room ? { room } : {}) });
  }
  if (deconzGws.size) {
    const byId = new Map(all.map((r) => [r.id, r]));
    const rows = (await gc.db.query("SELECT id, name, enabled, definition_json FROM rules WHERE source = 'server' AND enabled = 1 ORDER BY id")).rows;
    for (const row of rows) {
      if (out.hints.length >= MAX_HINTS) break;
      const parts = partsOf(store.parseJson(row.definition_json));
      if (!parts.triggers.some((x) => { const r = byId.get(x.id); return isDeconz(r) && deconzGws.has(Number(r.gateway_id)); })) continue;
      out.hints.push({ code: 'server_chain', chain: { id: String(row.id), name: String(row.name || '').slice(0, 60) || `#${row.id}` }, path: `#chain:${row.id}` });
    }
  }
  return out;
}

// ─── „Auf deCONZ verlegen" ────────────────────────────────────────────

/**
 * Can this chain on the server run on deCONZ? → { deconz: bool (a trigger of deCONZ), gatewayId, ok, reason, definition }.
 * reason: devices (not all on one deCONZ) | trigger (deCONZ cannot do it) | triggers (more than one) | conditions | steps |
 * quick (released for the apps) | used (another chain starts it) | invalid.
 */
function analyseMove(row, byId, usedBy = new Set()) {
  const def = isObj(row && row.definition) ? row.definition : {};
  const parts = partsOf(def);
  const res = (id) => byId.get(Number(id)) || null;
  const deconzTrigger = parts.triggers.find((x) => isDeconz(res(x.id)));
  const out = { deconz: !!deconzTrigger, gatewayId: deconzTrigger ? Number(res(deconzTrigger.id).gateway_id) : null, ok: false, reason: null, definition: null };
  if (!out.deconz) return out;
  const no = (reason) => Object.assign(out, { reason });
  const gw = out.gatewayId;
  const refs = edgerules.refsOf(def);
  if (refs.devices.length || refs.chains.length) return no('steps');
  if (!refs.resources.every((id) => { const r = res(id); return isDeconz(r) && Number(r.gateway_id) === gw; })) return no('devices');
  if (Array.isArray(row.quick_users) && row.quick_users.length) return no('quick');
  if (usedBy.has(Number(row.id))) return no('used');
  const triggers = arr(def.triggers);
  if (triggers.length !== 1) return no(triggers.some((t) => isObj(t) && t.kind === 'manual') ? 'trigger' : 'triggers');
  const t = triggers[0];
  let trigger;
  if (!isObj(t) || t.for != null) return no('trigger');
  if (MOVE_TRIGGERS[t.kind] && MOVE_TRIGGERS[t.kind].includes(t.event)) trigger = { kind: t.kind, resourceId: Number(t.resourceId), event: t.event };
  else if (t.kind === 'temperature' && (t.op === 'lt' || t.op === 'gt') && Number.isFinite(Number(t.value))) trigger = { kind: 'temperature', resourceId: Number(t.resourceId), op: t.op, value: Number(t.value) };
  else return no('trigger');
  const list = isObj(def.conditions) ? arr(def.conditions.list) : [];
  let timeWindow = null;
  if (list.length > 1) return no('conditions');
  if (list.length === 1) {
    const c = list[0];
    if (!isObj(c) || c.kind !== 'time' || !TIME_RE.test(c.from) || !TIME_RE.test(c.to)) return no('conditions');
    timeWindow = { from: c.from, to: c.to };
  }
  const steps = arr(def.steps);
  const waits = steps.filter((s) => isObj(s) && s.kind === 'wait');
  const acts = steps.filter((s) => isObj(s) && s.kind === 'action');
  if (!acts.length || waits.length + acts.length !== steps.length) return no('steps');
  let delay = null;
  if (waits.length) {
    const w = waits[0];
    if (waits.length > 1 || steps[0] !== w || acts.length !== 1 || w.until != null || !Number.isInteger(w.seconds) || w.seconds % 60 || w.seconds < 60 || w.seconds > 86400) return no('steps');
    delay = { minutes: w.seconds / 60, onRetrigger: ({ restart: 'reset', ignore: 'ignore', cancel: 'cancel' })[def.retrigger] || 'reset' };
    // cancel: deCONZ needs a trigger that switches back (motion, contact, water)
    if (delay.onRetrigger === 'cancel' && !MOVE_TRIGGERS[trigger.kind]) return no('steps');
  }
  const actions = [];
  for (const s of acts) {
    const r = res(s.resourceId);
    if (!r || !MOVE_ACTION_KINDS.has(r.kind)) return no('steps');
    if (r.kind === 'scene') { actions.push({ kind: 'scene', resourceId: r.id }); continue; }
    const set = isObj(s.set) ? s.set : {};
    const keys = Object.keys(set);
    if (!keys.length || keys.some((k) => k !== 'on' && k !== 'bri')) return no('steps');
    if ('on' in set && typeof set.on !== 'boolean') return no('steps');
    if ('bri' in set && (r.kind === 'plug' || !(Number(set.bri) >= 1 && Number(set.bri) <= 100) || !(r.capabilities && r.capabilities.bri))) return no('steps');
    actions.push({ kind: r.kind, resourceId: r.id, set: { ...('on' in set ? { on: set.on } : {}), ...('bri' in set ? { bri: Number(set.bri) } : {}) } });
  }
  out.definition = { triggers: [trigger], actions, ...(timeWindow ? { timeWindow } : {}), ...(delay ? { delay } : {}) };
  out.ok = true;
  return out;
}

/** The chains on the server another one starts ("Andere Kette starten"): they stay where they are. */
async function startedByOthers(gc) {
  const used = new Set();
  for (const row of (await gc.db.query("SELECT definition_json FROM rules WHERE source = 'server'")).rows) {
    for (const id of edgerules.refsOf(store.parseJson(row.definition_json)).chains) used.add(Number(id));
  }
  return used;
}

/** The list of the chains on the server: each with deconz { gateway: { id, name }, movable, reason } when a trigger is of deCONZ. */
async function annotate(gc, list) {
  if (!Array.isArray(list) || !list.length) return list;
  const byId = new Map((await store.listResources(gc)).map((r) => [r.id, r]));
  const gws = new Map((await store.listGateways(gc)).map((g) => [g.id, g]));
  const used = await startedByOthers(gc);
  for (const r of list) {
    const a = analyseMove(r, byId, used);
    if (!a.deconz) continue;
    const g = gws.get(a.gatewayId);
    r.deconz = { gateway: { id: a.gatewayId, name: g ? g.name : `#${a.gatewayId}` }, movable: a.ok, reason: a.reason };
  }
  return list;
}

/** A deCONZ rule's name has at most 20 characters (rules.checkName). */
function shortName(name) {
  const s = String(name || '').replace(/\s+/g, ' ').trim();
  return s.length <= 20 ? s : s.slice(0, 19).trimEnd() + '…';
}

/**
 * „Auf deCONZ verlegen": the chain becomes a deCONZ rule of its gateway (enabled as before), then the chain on the server
 * goes. Throws SMARTHOME_RULE_NOT_FOUND, SMARTHOME_RULE_INVALID (detail move_<reason>) or what deCONZ answered (the chain
 * then stays on the server).
 */
async function move(gc, id) {
  const rules = require('./rules');
  const row = await rules.get(gc, id);
  if (!row || row.source !== 'server') throw codeError('SMARTHOME_RULE_NOT_FOUND', 'rule not found');
  const byId = new Map((await store.listResources(gc)).map((r) => [r.id, r]));
  const a = analyseMove(row, byId, await startedByOthers(gc));
  if (!a.ok) throw Object.assign(codeError('SMARTHOME_RULE_INVALID', 'cannot move'), { detail: `move_${a.reason || 'none'}` });
  const created = await rules.create(gc, a.gatewayId, shortName(row.name), a.definition, 'deconz');
  if (!row.enabled) await rules.setEnabled(gc, created.id, false);
  await rules.remove(gc, row.id);
  gc.log.info(`chain #${row.id} "${row.name}" moved from the server to deCONZ gateway #${a.gatewayId} (rule #${created.id})`);
  return rules.get(gc, created.id);
}

// ─── „Was ist passiert?" ──────────────────────────────────────────────

/** Does this GateControl hand out the gateway's Zigbee events (gc.radio.events, 1.359.0)? */
function available(gc) {
  return !!(gc && gc.radio && typeof gc.radio.events === 'function');
}

/** gc.radio.gateways() of the administrator (deCONZ gateway of the plugin → GateControl gateway by its access target). */
async function radioGateways(gc, actorId) {
  if (!(gc.radio && typeof gc.radio.gateways === 'function')) return [];
  try {
    const out = await gc.radio.gateways({ actorId });
    return out && Array.isArray(out.gateways) ? out.gateways.filter((g) => g && Number.isInteger(g.id)) : [];
  } catch { return []; }
}

const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };

/** The lamps of a group / a scene's group (their uniqueids → resources of that deCONZ gateway). */
function membersOf(r, all) {
  if (r.deconz_type !== 'groups' && r.deconz_type !== 'scenes') return [r];
  const gid = r.deconz_type === 'scenes' ? String((r.capabilities && r.capabilities.group_id) || String(r.deconz_id).split('/')[0]) : String(r.deconz_id);
  const group = all.find((x) => x.deconz_type === 'groups' && x.gateway_id === r.gateway_id && String(x.deconz_id) === gid);
  const uids = new Set(arr(group && group.capabilities && group.capabilities.members).map(String));
  return all.filter((x) => x.deconz_type === 'lights' && x.gateway_id === r.gateway_id && uids.has(String(x.uniqueid)));
}

/** Does a trigger event's value fit what the chain waits for? (unknown kinds: any report of the device counts) */
function fits(t, value) {
  if (!isObj(t) || !isObj(value)) return true;
  const want = { motion: ['presence', 'detected'], contact: ['open', 'open'], water: ['water', 'wet'] }[t.kind];
  if (want && typeof value[want[0]] === 'boolean') return value[want[0]] === (t.event === want[1]);
  return true;
}

/** Seconds a chain waits before it switches (version 1: delay; version 2: the waits before the first switching step). */
function waitOf(def) {
  const d = isObj(def) ? def : {};
  if (d.version !== 2) return isObj(d.delay) && Number.isInteger(d.delay.minutes) ? d.delay.minutes * 60 : 0;
  let s = 0;
  for (const x of arr(d.steps)) {
    if (!isObj(x)) continue;
    if (x.kind === 'action') break;
    if (x.kind === 'wait' && Number.isInteger(x.seconds)) s += x.seconds;
  }
  return s;
}

function hostCode(e) {
  const c = e && e.code;
  if (c === 'ERR_GATEWAY_UNREACHABLE') return 'offline';
  if (c === 'ERR_RADIO_NOT_RUNNING' && e.reason === 'gateway_unsupported') return 'old';
  if (c === 'ERR_RADIO_NOT_RUNNING') return 'not_running';
  if (c === 'ERR_FORBIDDEN') return 'forbidden';
  return 'failed';
}

/**
 * The timeline of one chain: { available, zigbee, place, hours, interval, gateways, devices, episodes, gaps }.
 *   devices   [{ mac, name, role: trigger | action, last }] (last: the newest report in the 48 hours, any kind)
 *   episodes  newest first: { at, verdict, late?, items: [{ t, k, mac?, value?, ms?, result?, reason?, last? }] }
 *             k: trigger | rule | run | state | cmd | noack | unreach | pending
 *             verdict: ok | late | noack | unreach | norule | norun | cond | pending | sent
 *   gaps      [{ mac, from, to }] a triggering device silent for over 2 hours
 */
async function timeline(gc, id, { actorId, now = Date.now(), interval = 30 } = {}) {
  const rules = require('./rules');
  const row = await rules.get(gc, id);
  if (!row) throw codeError('SMARTHOME_RULE_NOT_FOUND', 'rule not found');
  const out = { available: available(gc), zigbee: false, place: row.source, hours: HOURS, interval, gateways: [], devices: [], episodes: [], gaps: [] };
  const all = await store.listResources(gc);
  const byId = new Map(all.map((r) => [r.id, r]));
  const parts = partsOf(row.definition);
  // the devices: mac → { mac, name, role, gw (plugin deCONZ gateway) | z2m (GateControl gateway) }
  const devs = new Map();
  const add = (r, role, t) => {
    const mac = macOfResource(r);
    if (!mac) return;
    const d = devs.get(mac) || { mac, name: r.name || mac, role, deconz: isDeconz(r) ? Number(r.gateway_id) : null, gcId: r.deconz_type === 'z2m' ? Number(r.capabilities && r.capabilities.gateway_id) || null : null, triggers: [] };
    if (role === 'trigger') { d.role = 'trigger'; if (t) d.triggers.push(t); }
    devs.set(mac, d);
  };
  for (const x of parts.triggers) { const r = byId.get(x.id); if (r) add(r, 'trigger', x.t); }
  for (const id2 of parts.actions) { const r = byId.get(id2); if (r) for (const m of membersOf(r, all)) add(m, 'action'); }
  if (!devs.size || !out.available) {
    out.zigbee = devs.size > 0;
    out.devices = [...devs.values()].map((d) => ({ mac: d.mac, name: d.name, role: d.role, last: null }));
    return out;
  }
  out.zigbee = true;
  // GateControl gateways: zigbee2mqtt knows its own; a deCONZ gateway of the plugin → the one whose route has its target
  const needMap = [...devs.values()].some((d) => d.deconz != null);
  const rg = needMap ? await radioGateways(gc, actorId) : [];
  const own = needMap ? new Map((await store.listGateways(gc)).map((g) => [g.id, g])) : new Map();
  for (const d of devs.values()) {
    if (d.deconz == null) continue;
    const g = own.get(d.deconz);
    const hit = g && Number.isInteger(g.target_index) ? rg.find((x) => x.smarthome && x.smarthome.index === g.target_index) : null;
    d.gcId = hit ? hit.id : null;
  }
  const since = new Date(now - HOURS * 3600 * 1000).toISOString();
  const events = [];
  const byGw = new Map();
  for (const d of devs.values()) {
    const k = d.gcId == null ? 'none' : d.gcId;
    if (!byGw.has(k)) byGw.set(k, []);
    byGw.get(k).push(d);
  }
  const ruleIds = new Set([row.deconz_rule_id].filter(Boolean).map(String));
  for (const [gid, list] of byGw) {
    if (gid === 'none') { out.gateways.push({ id: null, name: null, online: null, error: 'unknown', devices: list.map((d) => d.mac) }); continue; }
    const entry = { id: gid, name: null, online: null, error: null, devices: list.map((d) => d.mac) };
    out.gateways.push(entry);
    try {
      const r = await gc.radio.events(gid, { actorId, since, ieee: list.slice(0, MAX_DEVICES).map((d) => d.mac), limit: 500 });
      if (r && r.gateway) Object.assign(entry, { name: r.gateway.name || null, online: r.gateway.online === true });
      for (const e of arr(r && r.events)) events.push(e);
      // deCONZ's rule counter has no device: asked separately (only for a rule of this deCONZ)
      if (ruleIds.size && row.source === 'deconz') {
        const r2 = await gc.radio.events(gid, { actorId, since, limit: 2000 });
        for (const e of arr(r2 && r2.events)) if (e && e.kind === 'rule' && ruleIds.has(String(e.rule))) events.push(e);
      }
    } catch (e) {
      entry.error = hostCode(e);
    }
  }
  const evs = events.map((e) => ({ ...e, at: ms(e.t), mac: macOf(e.ieee) })).filter((e) => e.at != null).sort((a, b) => a.at - b.at);
  const runs = row.source === 'deconz' ? [] : (await gc.db.query('SELECT started_at, finished_at, result, reason FROM rule_runs WHERE rule_id = ? AND started_at >= ? ORDER BY started_at', [row.id, since])).rows
    .map((r) => ({ at: ms(r.started_at), end: ms(r.finished_at), result: r.result, reason: r.reason || null })).filter((r) => r.at != null);
  for (const d of devs.values()) {
    const mine = evs.filter((e) => e.mac === d.mac);
    out.devices.push({ mac: d.mac, name: d.name, role: d.role, last: mine.length ? new Date(mine[mine.length - 1].at).toISOString() : null });
  }
  const iso = (t) => new Date(t).toISOString();
  const wait = waitOf(row.definition) * 1000;
  const late = row.source === 'server' ? Math.max(30, Number(interval) || 30) * 1000 + 15000 : 15000;
  const usedRuns = new Set();
  const usedRules = new Set();
  const starts = [];
  // trigger reports of the triggering devices that fit what the chain waits for (one press / motion = one, within 1.5 s)
  for (const d of devs.values()) {
    if (d.role !== 'trigger') continue;
    let prev = null;
    for (const e of evs) {
      if (e.mac !== d.mac) continue;
      if (prev != null && e.at - prev > GAP_MS) out.gaps.push({ mac: d.mac, from: iso(prev), to: iso(e.at) });
      prev = e.at;
    }
    if (prev != null && now - prev > GAP_MS) out.gaps.push({ mac: d.mac, from: iso(prev), to: null });
    let last = -Infinity;
    for (const e of evs) {
      if (e.mac !== d.mac || e.kind !== 'trigger') continue;
      if (d.triggers.length && !d.triggers.some((t) => fits(t, e.value))) continue;
      if (e.at - last < MERGE_MS) continue;
      last = e.at;
      starts.push({ at: e.at, mac: d.mac, value: e.value });
    }
  }
  starts.sort((a, b) => a.at - b.at);
  // only deCONZ reports a lamp's state (WebSocket); zigbee2mqtt shows the command the gateway sent, no answer
  const actionMacs = [...devs.values()].filter((d) => d.role === 'action' && d.deconz != null).map((d) => d.mac);
  const z2mMacs = [...devs.values()].filter((d) => d.role === 'action' && d.deconz == null).map((d) => d.mac);
  const episodes = [];
  const reaction = (from, items) => {
    // the lamps: the first report of each switched device after the chain switched (a group: the first lamp answers)
    const due = from + wait;
    if (due + ACK_MS > now && (actionMacs.length || z2mMacs.length)) { items.push({ t: iso(due), k: 'pending' }); return 'pending'; }
    for (const mac of z2mMacs) {
      const cmd = evs.find((e) => e.mac === mac && e.kind === 'cmd' && e.at >= from - 1000 && e.at <= due + ACK_MS);
      if (cmd) items.push({ t: cmd.t, k: 'cmd', mac, value: cmd.value, ms: cmd.at - items[0].at0 });
    }
    if (!actionMacs.length) return 'sent';
    let answered = 0;
    let unreach = false;
    const isGroup = parts.actions.some((x) => { const r = byId.get(x); return r && (r.deconz_type === 'groups' || r.deconz_type === 'scenes'); });
    for (const mac of actionMacs) {
      const st = evs.find((e) => e.mac === mac && e.kind === 'state' && e.at >= due - 1000 && e.at <= due + ACK_MS);
      if (st) { answered++; items.push({ t: st.t, k: 'state', mac, value: st.value, ms: st.at - items[0].at0 }); if (isGroup) break; continue; }
      const down = evs.find((e) => e.mac === mac && e.kind === 'reach' && e.value === false && e.at <= due + ACK_MS && e.at >= due - 6 * 3600 * 1000
        && !evs.some((u) => u.mac === mac && u.kind === 'reach' && u.value === true && u.at > e.at && u.at <= due + ACK_MS));
      if (down) { unreach = true; items.push({ t: down.t, k: 'unreach', mac }); continue; }
      if (!isGroup) {
        const before = evs.filter((e) => e.mac === mac && e.at < due).pop();
        items.push({ t: iso(due + ACK_MS), k: 'noack', mac, last: before ? before.t : null });
      }
    }
    if (isGroup && !answered && !unreach) {
      const before = evs.filter((e) => actionMacs.includes(e.mac) && e.at < due).pop();
      items.push({ t: iso(due + ACK_MS), k: 'noack', mac: actionMacs[0], group: true, last: before ? before.t : null });
    }
    if (answered && (isGroup || answered === actionMacs.length)) return 'ok';
    return unreach ? 'unreach' : 'noack';
  };
  for (const s of starts) {
    const items = [{ t: iso(s.at), k: 'trigger', mac: s.mac, value: s.value, at0: s.at }];
    let verdict;
    let isLate = false;
    if (row.source === 'deconz') {
      const r = evs.find((e) => e.kind === 'rule' && !usedRules.has(e) && e.at >= Math.floor(s.at / 1000) * 1000 - 1000 && e.at <= s.at + RULE_MS);
      if (r) { usedRules.add(r); items.push({ t: r.t, k: 'rule', value: r.value, ms: Math.max(0, r.at - s.at) }); verdict = reaction(Math.max(r.at, s.at), items); } else if (!ruleIds.size) verdict = reaction(s.at, items); else verdict = 'norule';
    } else {
      const run = runs.find((x) => !usedRuns.has(x) && x.at >= s.at - 1000 && x.at <= s.at + late);
      if (run) {
        usedRuns.add(run);
        items.push({ t: iso(run.at), k: 'run', result: run.result, reason: run.reason, ms: Math.max(0, run.at - s.at) });
        isLate = run.at - s.at > 5000;
        if (run.result === 'skip') verdict = 'cond';
        else if (run.result === 'cancel' || run.result === 'stopped' || run.result === 'error') verdict = run.result === 'cancel' ? 'cond' : 'norun';
        else verdict = reaction(run.at, items);
      } else verdict = s.at + late > now ? 'pending' : 'norun';
    }
    if (isLate && verdict === 'ok') verdict = 'late';
    episodes.push({ at: iso(s.at), verdict, ...(isLate ? { late: true } : {}), items });
  }
  // runs / rules without a trigger report of the gateway (time, sun, "Von Hand", a threshold — or a report that got lost)
  for (const run of runs) {
    if (usedRuns.has(run)) continue;
    const items = [{ t: iso(run.at), k: 'run', result: run.result, reason: run.reason, at0: run.at }];
    const verdict = run.result === 'skip' || run.result === 'cancel' ? 'cond' : (run.result === 'stopped' || run.result === 'error' ? 'norun' : reaction(run.at, items));
    episodes.push({ at: iso(run.at), verdict, notrigger: true, items });
  }
  for (const r of evs) {
    if (r.kind !== 'rule' || usedRules.has(r)) continue;
    const items = [{ t: r.t, k: 'rule', value: r.value, at0: r.at }];
    episodes.push({ at: r.t, verdict: reaction(r.at, items), notrigger: true, items });
  }
  for (const e of episodes) for (const x of e.items) delete x.at0;
  episodes.sort((a, b) => ms(b.at) - ms(a.at));
  out.episodes = episodes.slice(0, MAX_EPISODES);
  out.more = episodes.length > MAX_EPISODES;
  return out;
}

module.exports = { hook, analyseMove, annotate, move, timeline, available, macOf, macOfResource, partsOf, shortName, waitOf, fits, HOURS };
