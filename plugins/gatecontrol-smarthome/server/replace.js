'use strict';

// "Gateway ersetzen" (since 1.26.0): a defective or exchanged Zigbee gateway hands everything over to a new one —
// deCONZ ↔ deCONZ, deCONZ ↔ zigbee2mqtt in both directions (migrations/008_replace.sql).
//
//   place      'd:<gateways.id>' (a deCONZ gateway of this plugin) | 'z:<GateControl gateway id>' (its zigbee2mqtt)
//   start      what moves is noted: every light / sensor with a Zigbee id (IEEE: deCONZ uniqueid "<ieee>-<ep>…",
//              zigbee2mqtt `ieee`), the deCONZ groups (with their lamps, capabilities.members) and the chains of the old
//              place. Scenes and Phoscon's own rules lived only in the old deCONZ: they are named, they do not move.
//   step       (every background run, and when the dialog asks) a device that turned up at the new place with a known
//              IEEE is paired with its old entry (pairUp) and the OLD ROW TAKES THE NEW IDENTITY (adopt): its id stays,
//              so name, owners, area, kind ("Art" of an output), the chains and the heating keep pointing at it. The
//              fresh row of the new place goes (its owners join). A deCONZ group is made anew at the new deCONZ once
//              its lamps are there (with zigbee2mqtt it becomes a group of the plugin, server/vgroup.js). A chain moves
//              once its devices are there: a deCONZ rule to the new deCONZ, everything else as a chain on the server.
//   finish     the devices that did not turn up: kept as "nicht erreichbar" (they still move later) or removed (with
//              their owners and out of the chains); the old deCONZ gateway leaves the plugin.
//   undo       until finished: every row back as it was (old_json).
// Only administrators reach it (the admin API); every step is in the plugin's log.
//
// Since 1.27.0, with a GateControl that offers the administrator's radio actions to plugins (gc.radio.pair & co.,
// GateControl 1.354.0 — feature test, without them the dialog stays as before): the dialog connects a new GateControl
// gateway with one click ("Im Smart Home einbinden", gc.radio.connectSmarthome), starts pairing on a zigbee2mqtt
// gateway too (with the time left and the devices that joined last), and searches lamps nearby over Touchlink (the
// gateway's capability radio-touchlink), shows them and resets one. Every call names the administrator of the request.

const store = require('./store');
const service = require('./service');
const vgroup = require('./vgroup');
const { codeError } = require('./deconz');

const DAY = 24 * 60 * 60 * 1000;
// the page proposes the exchange when a gateway has not answered for over two days and there is a new Zigbee gateway
const UNREACHABLE_MS = 2 * DAY;
// a new gateway counts as there when it answered within the last hour
const ONLINE_MS = 60 * 60 * 1000;
// a chain that could not be put on the new deCONZ is tried again at most every 10 minutes
const RETRY_MS = 10 * 60 * 1000;
const IEEE_RE = /^([0-9a-f]{2}:){7}[0-9a-f]{2}/i;
const PLACE_RE = /^([dz]):([1-9][0-9]{0,9})$/;
const DEVICE_TYPES = ['lights', 'sensors', 'z2m'];
const CHANNEL_KINDS = new Set(['light', 'plug', 'relay']);
// devices that may stand for each other across the two Zigbee services
const CLASS = { light: 'switch', plug: 'switch', relay: 'switch', cover: 'cover', thermostat: 'thermostat', sensor: 'sensor', switch: 'button' };

function invalid(detail) { return Object.assign(codeError('SMARTHOME_REPLACE_INVALID', `replace: ${detail}`), { detail }); }
const parse = (s) => store.parseJson(s);
const nowIso = () => new Date().toISOString();

/** 'd:5' → { key, kind: 'deconz', id: 5 } | 'z:7' → { key, kind: 'z2m', id: 7 } | null. */
function parsePlace(key) {
  const m = PLACE_RE.exec(String(key || ''));
  return m ? { key: `${m[1]}:${Number(m[2])}`, kind: m[1] === 'd' ? 'deconz' : 'z2m', id: Number(m[2]) } : null;
}

/** The Zigbee id of a uniqueid ("00:17:88:01:00:bd:c7:b9-0b" → "00:17:88:01:00:bd:c7:b9") or null. */
function ieeeOf(uniqueid) {
  const m = IEEE_RE.exec(String(uniqueid || ''));
  return m ? m[0].toLowerCase() : null;
}

/** sqlite's datetime('now') ("YYYY-MM-DD HH:MM:SS", UTC) or an ISO time → ms, or null. */
function msOf(v) {
  if (typeof v !== 'string' || !v) return null;
  const s = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v) ? v.replace(' ', 'T') + 'Z' : v;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

const rowOf = (r) => (r ? { ...r, capabilities: parse(r.capabilities_json), state: parse(r.state_json) } : null);

// ─── Places ─────────────────────────────────────

/** gc.radio.zigbee().gateways (GateControl gateways with zigbee2mqtt) — [] without. */
async function z2mGateways(gc) {
  if (!(gc.radio && typeof gc.radio.zigbee === 'function')) return [];
  try {
    const out = await gc.radio.zigbee();
    return out && Array.isArray(out.gateways) ? out.gateways.filter((g) => g && Number.isInteger(g.id)) : [];
  } catch { return []; }
}

/** Every Zigbee place: [{ key, kind, id, name, lastSeen (ms | null), since (ms | null: there since), devices }]. */
async function places(gc) {
  const out = [];
  const gws = (await gc.db.query('SELECT id, name, enabled, last_seen_at, created_at FROM gateways ORDER BY id')).rows;
  const counts = new Map((await gc.db.query("SELECT gateway_id, COUNT(*) AS n FROM resources WHERE deconz_type IN ('lights', 'sensors') AND enabled = 1 GROUP BY gateway_id")).rows.map((r) => [r.gateway_id, r.n]));
  for (const g of gws) out.push({ key: `d:${g.id}`, kind: 'deconz', id: g.id, name: g.name, enabled: !!g.enabled, lastSeen: msOf(g.last_seen_at), since: msOf(g.created_at), devices: counts.get(g.id) || 0 });
  const z = await z2mGateways(gc);
  if (z.length) {
    const rows = (await gc.db.query("SELECT capabilities_json, created_at, enabled FROM resources WHERE gateway_id = 0 AND deconz_type = 'z2m'")).rows;
    for (const g of z) {
      const mine = rows.filter((r) => parse(r.capabilities_json).gateway_id === g.id);
      const first = mine.map((r) => msOf(r.created_at)).filter((x) => x != null).sort((a, b) => a - b)[0];
      out.push({ key: `z:${g.id}`, kind: 'z2m', id: g.id, name: String(g.name || g.id).slice(0, 100), enabled: true, lastSeen: msOf(g.reportedAt), since: first == null ? null : first,
        devices: mine.filter((r) => r.enabled).length, capabilities: Array.isArray(g.capabilities) ? g.capabilities : [] });
    }
  }
  return out;
}

async function placeOf(gc, key) {
  const p = parsePlace(key);
  if (!p) return null;
  return (await places(gc)).find((x) => x.key === p.key) || null;
}

/** The device rows of a place (lights and sensors of a deCONZ gateway, the zigbee2mqtt devices of a gateway). */
async function deviceRows(gc, place, { onlyEnabled = false } = {}) {
  let rows;
  if (place.kind === 'deconz') rows = (await gc.db.query("SELECT * FROM resources WHERE gateway_id = ? AND deconz_type IN ('lights', 'sensors') ORDER BY id", [place.id])).rows;
  else rows = (await gc.db.query("SELECT * FROM resources WHERE gateway_id = 0 AND deconz_type = 'z2m' ORDER BY id")).rows.filter((r) => parse(r.capabilities_json).gateway_id === place.id);
  return rows.map(rowOf).filter((r) => !onlyEnabled || r.enabled);
}

// ─── The proposal (banner) ──────────────────────

/**
 * Pure: is there a gateway to replace? `list` = places(): an old one has not answered for over two days (it answered
 * once), a new one answered within the last hour and is there only since the old one went silent (connected after it,
 * or its first device came after it). `busy`: places already in a replacement. → { old, new, days } | null.
 */
function suggestion(list, busy = new Set(), now = Date.now()) {
  const olds = list.filter((p) => p.enabled && p.lastSeen != null && now - p.lastSeen > UNREACHABLE_MS && !busy.has(p.key))
    .sort((a, b) => a.lastSeen - b.lastSeen);
  for (const old of olds) {
    const fresh = list.filter((p) => p.key !== old.key && !busy.has(p.key) && p.lastSeen != null && now - p.lastSeen <= ONLINE_MS
      && (p.since == null || p.since > old.lastSeen));
    if (fresh.length) {
      const nw = fresh.sort((a, b) => (b.since || now) - (a.since || now))[0];
      return { old: { key: old.key, name: old.name }, new: { key: nw.key, name: nw.name, kind: nw.kind }, days: Math.floor((now - old.lastSeen) / DAY) };
    }
  }
  return null;
}

async function busyPlaces(gc) {
  const rows = (await gc.db.query("SELECT old_place, new_place, state FROM replacements WHERE state IN ('open', 'done')")).rows;
  const out = new Set();
  for (const r of rows) { out.add(r.new_place); out.add(r.old_place); }
  return out;
}

// ─── Pairing ────────────────────────────────────

/** The order of the resources of one device: the endpoint of deCONZ ("…-0b"), the channel of zigbee2mqtt. */
function rankOf(r) {
  const c = r.capabilities || {};
  if (Number.isInteger(c.channel_no)) return c.channel_no;
  const m = /-([0-9a-f]{2})(?:-|$)/i.exec(String(r.uniqueid || ''));
  return m ? parseInt(m[1], 16) : 0;
}
const readingOf = (r) => (r.capabilities && r.capabilities.reading) || (r.state && r.state.type) || null;

/**
 * Pure: old entries ↔ resources that turned up at the new place → [[old, new]]. Only the same IEEE; first the same
 * uniqueid (deCONZ ↔ deCONZ), then the same kind (a sensor: the same reading), then the same class (a light may come
 * back as a plug); within a device in the order of endpoints / channels. Each side at most once.
 */
function pairUp(olds, news) {
  const pairs = [];
  const usedO = new Set();
  const usedN = new Set();
  const ie = (r) => r.ieee || ieeeOf(r.uniqueid);
  const byRank = (a, b) => rankOf(a) - rankOf(b) || a.id - b.id;
  const pass = (fit) => {
    for (const o of [...olds].sort(byRank)) {
      if (usedO.has(o.id) || !ie(o)) continue;
      const n = news.filter((x) => !usedN.has(x.id) && ie(x) === ie(o) && fit(o, x)).sort(byRank)[0];
      if (n) { pairs.push([o, n]); usedO.add(o.id); usedN.add(n.id); }
    }
  };
  pass((o, n) => !!o.uniqueid && !!n.uniqueid && String(o.uniqueid).toLowerCase() === String(n.uniqueid).toLowerCase());
  pass((o, n) => o.kind === n.kind && (o.kind !== 'sensor' || readingOf(o) === readingOf(n)));
  pass((o, n) => !!CLASS[o.kind] && CLASS[o.kind] === CLASS[n.kind]);
  return pairs;
}

// ─── References ─────────────────────────────────

/** Every resourceId `from` in a definition → `to` (null: the entry goes). → [definition, changed]. */
function swapRef(def, from, to) {
  let changed = false;
  const walk = (v) => {
    if (Array.isArray(v)) {
      const out = [];
      for (const x of v) {
        if (to == null && x && typeof x === 'object' && !Array.isArray(x) && Number(x.resourceId) === from) { changed = true; continue; }
        const w = walk(x);
        // a group of triggers ("alle davon") that is empty now goes too
        if (to == null && w && typeof w === 'object' && w.kind === 'all' && Array.isArray(w.parts) && !w.parts.length) { changed = true; continue; }
        out.push(w);
      }
      return out;
    }
    if (!v || typeof v !== 'object') return v;
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === 'resourceId' && Number(x) === from && to != null) { o[k] = to; changed = true; } else o[k] = walk(x);
    }
    return o;
  };
  const out = walk(def);
  return [out, changed];
}

/** Chains and heating: what pointed at resource `from` points at `to` (null: it is taken out). In a transaction. */
async function moveRefs(gc, from, to) {
  for (const r of (await gc.db.query("SELECT id, definition_json FROM rules WHERE definition_json LIKE '%resourceId%'")).rows) {
    const [def, changed] = swapRef(parse(r.definition_json), from, to);
    if (changed) await gc.db.run("UPDATE rules SET definition_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(def), r.id]);
  }
  const own = (await gc.db.get('SELECT id FROM heat_rooms WHERE room_key = ?', [`t:${from}`])).row;
  if (own) {
    const there = to == null ? null : (await gc.db.get('SELECT id FROM heat_rooms WHERE room_key = ?', [`t:${to}`])).row;
    if (to == null || there) await gc.db.run('DELETE FROM heat_rooms WHERE id = ?', [own.id]);
    else await gc.db.run("UPDATE heat_rooms SET room_key = ?, updated_at = datetime('now') WHERE id = ?", [`t:${to}`, own.id]);
  }
  for (const r of (await gc.db.query('SELECT id, members_json FROM heat_rooms WHERE members_json IS NOT NULL')).rows) {
    let m;
    try { m = JSON.parse(r.members_json); } catch { continue; }
    if (!Array.isArray(m) || !m.includes(from)) continue;
    const next = [...new Set(m.map((x) => (x === from ? to : x)).filter((x) => x != null))];
    await gc.db.run('UPDATE heat_rooms SET members_json = ? WHERE id = ?', [JSON.stringify(next), r.id]);
  }
  const off = (await gc.db.get('SELECT temp_offset FROM heat_thermostats WHERE resource_id = ?', [from])).row;
  if (off) {
    await gc.db.run('DELETE FROM heat_thermostats WHERE resource_id = ?', [from]);
    if (to != null) await gc.db.run('INSERT OR IGNORE INTO heat_thermostats (resource_id, temp_offset) VALUES (?, ?)', [to, off.temp_offset]);
  }
}

/** Row `take` goes; its owners and references join row `keep`. In a transaction. */
async function absorb(gc, keep, take) {
  for (const o of (await gc.db.query('SELECT user_id FROM resource_owners WHERE resource_id = ?', [take])).rows) {
    await gc.db.run('INSERT OR IGNORE INTO resource_owners (resource_id, user_id) VALUES (?, ?)', [keep, o.user_id]);
  }
  await gc.db.run('DELETE FROM resource_owners WHERE resource_id = ?', [take]);
  await moveRefs(gc, take, keep);
  await gc.db.run('DELETE FROM resources WHERE id = ?', [take]);
}

/** A resource with its owners, out of the chains and the heating. In a transaction. */
async function dropResource(gc, id) {
  await gc.db.run('DELETE FROM resource_owners WHERE resource_id = ?', [id]);
  await moveRefs(gc, id, null);
  await gc.db.run('DELETE FROM resources WHERE id = ?', [id]);
}

// ─── Start ──────────────────────────────────────

const logOf = (gc) => (msg) => gc.log.info(`Gateway ersetzen: ${msg}`);

/** The chains of the old place: a deCONZ gateway's rules; a gateway's chains that use its zigbee2mqtt devices. */
async function rulesOf(gc, place, ids) {
  if (place.kind === 'deconz') return (await gc.db.query("SELECT * FROM rules WHERE source = 'deconz' AND gateway_id = ? ORDER BY id", [place.id])).rows;
  const edgerules = require('./edgerules');
  return (await gc.db.query("SELECT * FROM rules WHERE source = 'edge' AND gateway_id = ? ORDER BY id", [place.id])).rows
    .filter((r) => edgerules.refsOf(parse(r.definition_json)).resources.some((x) => ids.has(Number(x))));
}

/** What moves, what not (the overview before the start). */
async function preview(gc, oldKey, newKey) {
  const old = await placeOf(gc, oldKey);
  const nw = await placeOf(gc, newKey);
  if (!old || !nw) throw codeError('SMARTHOME_REPLACE_PLACE', 'unknown place');
  if (old.key === nw.key) throw invalid('same_place');
  const devs = (await deviceRows(gc, old)).filter((r) => ieeeOf(r.uniqueid));
  const ids = new Set(devs.map((r) => r.id));
  const byIeee = new Map();
  for (const r of devs) if (!byIeee.has(ieeeOf(r.uniqueid))) byIeee.set(ieeeOf(r.uniqueid), r);
  const first = [...byIeee.values()];
  const lights = first.filter((r) => CLASS[r.kind] === 'switch' || r.kind === 'cover').length;
  const groups = old.kind === 'deconz' ? (await gc.db.query("SELECT COUNT(*) AS n FROM resources WHERE gateway_id = ? AND deconz_type = 'groups'", [old.id])).rows[0].n : 0;
  const scenes = old.kind === 'deconz' ? (await gc.db.query("SELECT COUNT(*) AS n FROM resources WHERE gateway_id = ? AND deconz_type = 'scenes'", [old.id])).rows[0].n : 0;
  const own = await rulesOf(gc, old, ids);
  const edgerules = require('./edgerules');
  const others = (await gc.db.query("SELECT id, definition_json FROM rules WHERE source = 'server'")).rows
    .filter((r) => edgerules.refsOf(parse(r.definition_json)).resources.some((x) => ids.has(Number(x))));
  const thermostats = devs.filter((r) => r.kind === 'thermostat');
  const rooms = new Set(thermostats.map((r) => (r.area ? `a:${r.area}` : `t:${r.id}`)));
  return {
    old: { key: old.key, name: old.name, kind: old.kind }, new: { key: nw.key, name: nw.name, kind: nw.kind },
    devices: first.length, lights, sensors: first.length - lights, chains: own.length + others.length, heating_rooms: rooms.size,
    groups, scenes, cross: old.kind !== nw.kind,
  };
}

async function start(gc, oldKey, newKey, userId) {
  const p = await preview(gc, oldKey, newKey);
  const open = (await gc.db.query("SELECT old_place, new_place FROM replacements WHERE state = 'open'")).rows;
  if (open.some((r) => r.old_place === p.old.key || r.new_place === p.old.key || r.old_place === p.new.key)) throw codeError('SMARTHOME_REPLACE_BUSY', 'a replacement of this place is open');
  const old = parsePlace(p.old.key);
  const devs = (await deviceRows(gc, old)).filter((r) => ieeeOf(r.uniqueid));
  const ids = new Set(devs.map((r) => r.id));
  const rows = await rulesOf(gc, old, ids);
  const groups = old.kind === 'deconz' ? (await gc.db.query("SELECT * FROM resources WHERE gateway_id = ? AND deconz_type = 'groups' ORDER BY id", [old.id])).rows : [];
  const id = await store.tx(gc, async () => {
    const rid = Number((await gc.db.run('INSERT INTO replacements (old_place, old_name, new_place, new_name, started_by) VALUES (?, ?, ?, ?, ?)',
      [p.old.key, p.old.name, p.new.key, p.new.name, Number.isInteger(userId) ? userId : null])).lastInsertRowid);
    const add = (type, ref, ieee, row) => gc.db.run('INSERT INTO replacement_items (replacement_id, type, ref_id, ieee, old_json) VALUES (?, ?, ?, ?, ?)',
      [rid, type, ref, ieee, JSON.stringify(row)]);
    for (const r of devs) {
      const { capabilities, state, ...raw } = r;
      await add('device', r.id, ieeeOf(r.uniqueid), raw);
    }
    for (const g of groups) await add('group', g.id, null, g);
    for (const r of rows) await add('rule', r.id, null, r);
    return rid;
  });
  logOf(gc)(`#${id} „${p.old.name}“ → „${p.new.name}“ gestartet (${p.devices} Geräte, ${groups.length} Gruppen, ${rows.length} Ketten)`);
  await step(gc, { only: id });
  return view(gc, id);
}

// ─── Step ───────────────────────────────────────

async function itemsOf(gc, rid, type) {
  return (await gc.db.query('SELECT * FROM replacement_items WHERE replacement_id = ? AND type = ? ORDER BY id', [rid, type])).rows.map((i) => ({ ...i, old: parse(i.old_json), noteObj: parse(i.note) }));
}

async function setItem(gc, itemId, status, note) {
  await gc.db.run("UPDATE replacement_items SET status = ?, note = ?, done_at = CASE WHEN ? = 'waiting' THEN done_at ELSE datetime('now') END WHERE id = ?",
    [status, note == null ? null : JSON.stringify(note), status, itemId]);
}

/** Old row `o` takes the identity of the fresh row `n` of the new place (see the head). */
async function adopt(gc, rep, item, o, n) {
  const nw = parsePlace(rep.new_place);
  const caps = { ...(n.capabilities || {}) };
  let kind = n.kind;
  if (nw.kind === 'z2m') {
    caps.named = true; // the name of the old entry stays over every report of zigbee2mqtt
    if (caps.channel && CHANNEL_KINDS.has(o.kind)) { caps.kind_set = o.kind; kind = o.kind; }
  }
  await store.tx(gc, async () => {
    await absorb(gc, o.id, n.id);
    await gc.db.run(`UPDATE resources SET gateway_id = ?, deconz_id = ?, deconz_type = ?, uniqueid = ?, kind = ?, capabilities_json = ?, state_json = ?, enabled = 1,
      edge_device_id = NULL, updated_at = datetime('now') WHERE id = ?`, [n.gateway_id, n.deconz_id, n.deconz_type, n.uniqueid, kind, JSON.stringify(caps), JSON.stringify(n.state || {}), o.id]);
    await setItem(gc, item.id, 'moved', { to: `${n.deconz_type}:${n.deconz_id}` });
  });
  // deCONZ keeps the names: the old one goes to the new deCONZ, else the next sync would bring the new name back
  if (nw.kind === 'deconz' && o.name && o.name !== n.name && (n.deconz_type === 'lights' || n.deconz_type === 'sensors')) {
    try {
      const client = await service.clientForGateway(gc, await store.getGateway(gc, nw.id));
      if (n.deconz_type === 'lights') await client.renameLight(n.deconz_id, String(o.name).slice(0, 32));
      else await client.renameSensor(n.deconz_id, String(o.name).slice(0, 32));
    } catch (e) { gc.log.debug('replace: name not set in deCONZ', (e && (e.code || e.message)) || e); }
  }
  logOf(gc)(`#${rep.id} „${o.name || o.id}“ ist am neuen Gateway („${rep.new_name}“)`);
}

async function stepDevices(gc, rep) {
  const nw = parsePlace(rep.new_place);
  const items = (await itemsOf(gc, rep.id, 'device')).filter((i) => i.status === 'waiting');
  if (!items.length) return 0;
  const taken = new Set((await gc.db.query("SELECT ref_id FROM replacement_items WHERE type = 'device' AND status = 'moved'")).rows.map((r) => r.ref_id));
  const news = (await deviceRows(gc, nw, { onlyEnabled: true })).filter((r) => !taken.has(r.id) && ieeeOf(r.uniqueid));
  const olds = [];
  for (const i of items) {
    const row = rowOf((await gc.db.get('SELECT * FROM resources WHERE id = ?', [i.ref_id])).row);
    if (!row) { await setItem(gc, i.id, 'removed', { gone: true }); continue; }
    olds.push({ ...row, ieee: i.ieee, item: i });
  }
  let moved = 0;
  for (const [o, n] of pairUp(olds, news)) {
    try { await adopt(gc, rep, o.item, o, n); moved++; } catch (e) { gc.log.warn('replace: device not moved', o.id, (e && (e.code || e.message)) || e); }
  }
  return moved;
}

/** A deCONZ group anew at the new place once its lamps are there (`force`: with those that are). */
async function stepGroups(gc, rep, force = false) {
  const nw = parsePlace(rep.new_place);
  const groups = (await itemsOf(gc, rep.id, 'group')).filter((i) => i.status === 'waiting');
  if (!groups.length) return 0;
  const devs = await itemsOf(gc, rep.id, 'device');
  let made = 0;
  for (const g of groups) {
    const row = rowOf((await gc.db.get('SELECT * FROM resources WHERE id = ?', [g.ref_id])).row);
    if (!row) { await setItem(gc, g.id, 'removed', { gone: true }); continue; }
    const members = Array.isArray(g.old && parse(g.old.capabilities_json).members) ? parse(g.old.capabilities_json).members.map((x) => String(x).toLowerCase()) : [];
    const mine = devs.filter((d) => d.old && members.includes(String(d.old.uniqueid || '').toLowerCase()));
    const there = mine.filter((d) => d.status === 'moved');
    if (!force && (!mine.length || there.length < mine.length)) continue;
    const lamps = [];
    for (const d of there) {
      const r = rowOf((await gc.db.get('SELECT * FROM resources WHERE id = ?', [d.ref_id])).row);
      if (r && r.enabled) lamps.push(r);
    }
    try {
      if (nw.kind === 'deconz') {
        const client = await service.clientForGateway(gc, await store.getGateway(gc, nw.id));
        const gid = await client.createGroup(String(row.name || 'Gruppe').slice(0, 32));
        if (!gid) throw codeError('DECONZ_BAD_RESPONSE', 'no group id');
        const ids = lamps.filter((r) => r.deconz_type === 'lights').map((r) => r.deconz_id);
        if (ids.length) await client.setGroupLights(gid, ids);
        const caps = { on: true, bri: true, color: 'hs' };
        const uids = lamps.map((r) => r.uniqueid).filter(Boolean);
        if (uids.length) caps.members = uids;
        await store.tx(gc, async () => {
          const holder = (await gc.db.get("SELECT id FROM resources WHERE gateway_id = ? AND deconz_type = 'groups' AND deconz_id = ? AND id <> ?", [nw.id, String(gid), row.id])).row;
          if (holder) await absorb(gc, row.id, holder.id);
          await gc.db.run("UPDATE resources SET gateway_id = ?, deconz_id = ?, capabilities_json = ?, enabled = 1, updated_at = datetime('now') WHERE id = ?", [nw.id, String(gid), JSON.stringify(caps), row.id]);
          await setItem(gc, g.id, 'moved', { group: String(gid), lamps: ids.length });
        });
      } else {
        const zg = (await z2mGateways(gc)).find((x) => x.id === nw.id);
        const caps = { source: 'group', gateway_id: nw.id, gateway: String((zg && zg.name) || rep.new_name).slice(0, 80), resources: lamps.map((r) => r.id), on: true, bri: true, color: 'hs' };
        await store.tx(gc, async () => {
          await gc.db.run("UPDATE resources SET gateway_id = 0, deconz_type = ?, deconz_id = ?, uniqueid = NULL, capabilities_json = ?, state_json = ?, enabled = 1, updated_at = datetime('now') WHERE id = ?",
            [vgroup.VGROUP_TYPE, `g${row.id}`, JSON.stringify(caps), JSON.stringify({ reachable: true, on: false }), row.id]);
          await setItem(gc, g.id, 'moved', { group: 'plugin', lamps: lamps.length });
        });
      }
      made++;
      logOf(gc)(`#${rep.id} Gruppe „${row.name}“ am neuen Gateway angelegt (${lamps.length} Lampen)`);
    } catch (e) {
      gc.log.warn('replace: group not made', row.id, (e && (e.code || e.message)) || e);
    }
  }
  return made;
}

/** A chain once its devices are there (`force`: now): a deCONZ rule to the new deCONZ, else a chain on the server. */
async function stepRules(gc, rep, force = false, now = Date.now()) {
  const rules = require('./rules');
  const edgerules = require('./edgerules');
  const nw = parsePlace(rep.new_place);
  const old = parsePlace(rep.old_place);
  const items = (await itemsOf(gc, rep.id, 'rule')).filter((i) => i.status === 'waiting');
  if (!items.length) return 0;
  const devs = (await gc.db.query("SELECT ref_id, status FROM replacement_items WHERE replacement_id = ? AND type IN ('device', 'group')", [rep.id])).rows;
  const status = new Map(devs.map((d) => [d.ref_id, d.status]));
  let moved = 0;
  let server = false;
  for (const i of items) {
    const row = (await gc.db.get('SELECT * FROM rules WHERE id = ?', [i.ref_id])).row;
    if (!row) { await setItem(gc, i.id, 'removed', { gone: true }); continue; }
    const def = parse(row.definition_json);
    const refs = edgerules.refsOf(def).resources.map(Number);
    const ready = refs.every((x) => !status.has(x) || status.get(x) === 'moved');
    if (!ready && !force) continue;
    const tried = msOf(i.noteObj && i.noteObj.tried);
    if (!force && tried != null && now - tried < RETRY_MS) continue;
    if (nw.kind === 'deconz' && row.source === 'deconz') {
      // onto the new deCONZ: its objects anew there (those of the old gateway stay with it)
      const was = i.old && i.old.enabled ? 1 : 0;
      await gc.db.run('UPDATE rules SET gateway_id = ?, deconz_rule_id = NULL, deconz_schedule_id = NULL, deconz_clip_sensor_id = NULL WHERE id = ?', [nw.id, row.id]);
      try {
        await rules.update(gc, row.id, row.name, def);
        await gc.db.run('UPDATE rules SET enabled = ? WHERE id = ?', [was, row.id]);
        await setItem(gc, i.id, 'moved', { to: 'deconz' });
        moved++;
        logOf(gc)(`#${rep.id} Kette „${row.name}“ läuft jetzt am neuen Gateway`);
      } catch (e) {
        await setItem(gc, i.id, 'waiting', { tried: nowIso(), code: String((e && e.code) || 'error').slice(0, 60) });
      }
      continue;
    }
    // everything else: a chain on the server (version 2), the place of any device
    const v2 = edgerules.toV2(def);
    const r2 = edgerules.refsOf(v2);
    if (r2.devices.length || r2.chains.length) { await setItem(gc, i.id, 'failed', { reason: r2.devices.length ? 'buttons' : 'chains' }); continue; }
    try {
      await edgerules.check(gc, 0, row.id, v2);
    } catch (e) {
      if (!force && e && e.code !== 'SMARTHOME_RULE_LOOP' && e.code !== 'SMARTHOME_EDGE_RULE_LIMIT') { await setItem(gc, i.id, 'waiting', { tried: nowIso(), code: String(e.code || 'error').slice(0, 60) }); continue; }
      if (e && (e.code === 'SMARTHOME_RULE_LOOP' || e.code === 'SMARTHOME_EDGE_RULE_LIMIT')) { await setItem(gc, i.id, 'failed', { reason: e.code === 'SMARTHOME_RULE_LOOP' ? 'loop' : 'limit' }); continue; }
      // finished with devices that did not come: the chain goes to the server all the same (the page names the missing device)
    }
    await gc.db.run(`UPDATE rules SET source = 'server', gateway_id = 0, name = ?, definition_json = ?, deconz_rule_id = NULL, deconz_schedule_id = NULL, deconz_clip_sensor_id = NULL,
      stopped_at = NULL, stopped_reason = NULL, updated_at = datetime('now') WHERE id = ?`, [String(row.name).slice(0, 40), JSON.stringify(v2), row.id]);
    await setItem(gc, i.id, 'moved', { to: 'server' });
    if (row.source === 'edge') { try { await require('./edge').configureGateway(gc, old.id); } catch { /* the gateway may be gone */ } }
    server = true;
    moved++;
    logOf(gc)(`#${rep.id} Kette „${row.name}“ läuft jetzt am Server`);
  }
  if (server) await require('./serverchains').reload(gc).catch(() => null);
  return moved;
}

/** One step of every replacement that waits for something (or only `only`). */
async function step(gc, { only = null, now = Date.now() } = {}) {
  const reps = (await gc.db.query("SELECT * FROM replacements WHERE state IN ('open', 'done') ORDER BY id")).rows.filter((r) => only == null || r.id === only);
  let moved = 0;
  for (const rep of reps) {
    const waiting = (await gc.db.get("SELECT COUNT(*) AS n FROM replacement_items WHERE replacement_id = ? AND status = 'waiting'", [rep.id])).row.n;
    if (!waiting) continue;
    const d = await stepDevices(gc, rep);
    moved += d;
    await stepGroups(gc, rep);
    await stepRules(gc, rep, false, now);
    if (d) await require('./serverchains').reload(gc).catch(() => null);
  }
  return moved;
}

/** Background run: only when something waits. */
async function tick(gc) {
  const n = (await gc.db.get("SELECT COUNT(*) AS n FROM replacement_items i JOIN replacements r ON r.id = i.replacement_id WHERE i.status = 'waiting' AND r.state IN ('open', 'done')")).row.n;
  if (!n) return 0;
  return step(gc);
}

/** The new place's devices read now (the dialog asks): a sync of the new deCONZ, or of zigbee2mqtt. */
async function refreshNew(gc, rep) {
  const nw = parsePlace(rep.new_place);
  try {
    if (nw.kind === 'deconz') await service.syncGateway(gc, nw.id);
    else await require('./zigbee').sync(gc, { force: true });
  } catch (e) { gc.log.debug('replace: new place not read', (e && (e.code || e.message)) || e); }
}

// ─── Finish, undo ───────────────────────────────

async function getRep(gc, id) {
  const rep = (await gc.db.get('SELECT * FROM replacements WHERE id = ?', [Number(id)])).row;
  if (!rep) throw codeError('SMARTHOME_REPLACE_NOT_FOUND', 'replacement not found');
  return rep;
}

async function finish(gc, id, rest = 'keep') {
  if (rest !== 'keep' && rest !== 'remove') throw invalid('rest');
  const rep = await getRep(gc, id);
  if (rep.state !== 'open') throw codeError('SMARTHOME_REPLACE_STATE', 'replacement is not open');
  await refreshNew(gc, rep);
  await step(gc, { only: rep.id });
  await stepGroups(gc, rep, true);
  const old = parsePlace(rep.old_place);
  const left = (await itemsOf(gc, rep.id, 'device')).filter((i) => i.status === 'waiting');
  for (const i of left) {
    const row = (await gc.db.get('SELECT id FROM resources WHERE id = ?', [i.ref_id])).row;
    if (!row) { await setItem(gc, i.id, 'removed', { gone: true }); continue; }
    if (rest === 'remove') {
      await store.tx(gc, async () => { await dropResource(gc, row.id); await setItem(gc, i.id, 'removed', null); });
    } else if (old.kind === 'deconz') {
      // kept as "nicht erreichbar": off, out of the old gateway (which goes) — it still moves when it turns up
      await gc.db.run("UPDATE resources SET gateway_id = 0, deconz_type = 'moved', deconz_id = ?, enabled = 0, updated_at = datetime('now') WHERE id = ?", [`r${row.id}`, row.id]);
    }
  }
  await stepRules(gc, rep, true);
  if (old.kind === 'deconz' && await store.getGateway(gc, old.id)) await store.removeGateway(gc, old.id);
  await gc.db.run("UPDATE replacements SET state = 'done', rest = ?, finished_at = datetime('now') WHERE id = ?", [rest, rep.id]);
  logOf(gc)(`#${rep.id} abgeschlossen – „${rep.old_name}“ ${old.kind === 'deconz' ? 'entfernt' : 'abgelöst'}, ${left.length} Geräte nicht umgezogen (${rest === 'keep' ? 'behalten' : 'entfernt'})`);
  return view(gc, rep.id);
}

async function undo(gc, id) {
  const rep = await getRep(gc, id);
  if (rep.state !== 'open') throw codeError('SMARTHOME_REPLACE_STATE', 'replacement is not open');
  const nw = parsePlace(rep.new_place);
  let client = null;
  if (nw.kind === 'deconz') { try { client = await service.clientForGateway(gc, await store.getGateway(gc, nw.id)); } catch { client = null; } }
  // the chains first (their objects on the new deCONZ go), then the groups, then the devices
  for (const i of (await itemsOf(gc, rep.id, 'rule')).filter((x) => x.status === 'moved')) {
    const cur = (await gc.db.get('SELECT * FROM rules WHERE id = ?', [i.ref_id])).row;
    if (!cur) continue;
    if (client && cur.source === 'deconz') {
      for (const [m, did] of [['deleteRule', cur.deconz_rule_id], ['deleteSchedule', cur.deconz_schedule_id], ['deleteClipSensor', cur.deconz_clip_sensor_id]]) {
        if (did) { try { await client[m](did); } catch { /* best effort */ } }
      }
    }
    const o = i.old;
    await gc.db.run(`UPDATE rules SET gateway_id = ?, source = ?, name = ?, enabled = ?, definition_json = ?, deconz_rule_id = ?, deconz_schedule_id = ?, deconz_clip_sensor_id = ?,
      updated_at = datetime('now') WHERE id = ?`, [o.gateway_id, o.source, o.name, o.enabled ? 1 : 0, o.definition_json, o.deconz_rule_id || null, o.deconz_schedule_id || null, o.deconz_clip_sensor_id || null, cur.id]);
    await setItem(gc, i.id, 'waiting', null);
  }
  for (const i of (await itemsOf(gc, rep.id, 'group')).filter((x) => x.status === 'moved')) {
    const cur = (await gc.db.get('SELECT * FROM resources WHERE id = ?', [i.ref_id])).row;
    if (!cur) continue;
    if (client && cur.deconz_type === 'groups') { try { await client.deleteGroup(cur.deconz_id); } catch { /* best effort */ } }
    await restoreRow(gc, i.old, cur.id);
    await setItem(gc, i.id, 'waiting', null);
  }
  for (const i of (await itemsOf(gc, rep.id, 'device')).filter((x) => x.status === 'moved')) {
    const cur = (await gc.db.get('SELECT id FROM resources WHERE id = ?', [i.ref_id])).row;
    if (!cur) continue;
    await restoreRow(gc, i.old, cur.id);
    await setItem(gc, i.id, 'waiting', null);
  }
  await gc.db.run("UPDATE replacements SET state = 'undone', finished_at = datetime('now') WHERE id = ?", [rep.id]);
  await require('./serverchains').reload(gc).catch(() => null);
  if (parsePlace(rep.old_place).kind === 'z2m') { try { await require('./edge').configureGateway(gc, parsePlace(rep.old_place).id); } catch { /* the gateway may be gone */ } }
  await refreshNew(gc, rep);
  logOf(gc)(`#${rep.id} rückgängig gemacht – alles wieder bei „${rep.old_name}“`);
  return view(gc, rep.id);
}

/** A row back as it was (its place and identity); a row that took that place meanwhile joins it. */
async function restoreRow(gc, o, id) {
  await store.tx(gc, async () => {
    const holder = (await gc.db.get('SELECT id FROM resources WHERE gateway_id = ? AND deconz_type = ? AND deconz_id = ? AND id <> ?', [o.gateway_id, o.deconz_type, String(o.deconz_id), id])).row;
    if (holder) await absorb(gc, id, holder.id);
    await gc.db.run(`UPDATE resources SET gateway_id = ?, deconz_id = ?, deconz_type = ?, uniqueid = ?, kind = ?, capabilities_json = ?, state_json = ?, enabled = ?,
      updated_at = datetime('now') WHERE id = ?`, [o.gateway_id, String(o.deconz_id), o.deconz_type, o.uniqueid || null, o.kind, o.capabilities_json || null, o.state_json || null, o.enabled ? 1 : 0, id]);
  });
}

// ─── Views ──────────────────────────────────────

// ─── GateControl's radio actions (GateControl ≥ 1.354.0) ─────

const PAIR_SECONDS = 180;
// what pairing was started per replacement: { until (ms) } — the dialog shows the time left
const joins = new Map();
// "Im Smart Home einbinden" per GateControl gateway: { state: 'running' | 'done' | 'failed', place?, name?, code?, at }
const connects = new Map();
// a connect is answered within connectWaitMs; longer (the key from deCONZ, up to a minute) the dialog asks again
const tune = { connectWaitMs: 20000 };

/** Does this GateControl offer the administrator's radio actions to plugins (feature test)? */
function radioActions(gc) {
  return !!(gc.radio && typeof gc.radio.pair === 'function' && typeof gc.radio.gateways === 'function');
}

/** gc.radio.gateways() of the administrator `actorId` — [] without the actions, without him or when it fails. */
async function radioGateways(gc, actorId) {
  if (!radioActions(gc) || !Number.isInteger(actorId)) return [];
  try {
    const out = await gc.radio.gateways({ actorId });
    return out && Array.isArray(out.gateways) ? out.gateways.filter((g) => g && Number.isInteger(g.id)) : [];
  } catch (e) {
    gc.log.debug('replace: radio gateways not read', (e && (e.code || e.message)) || e);
    return [];
  }
}

/**
 * The GateControl gateway behind a place: zigbee2mqtt — the gateway itself; deCONZ — the one whose deCONZ route has
 * this plugin gateway's access target (smarthome.index). → its entry of gc.radio.gateways() or null.
 */
async function gatewayOfPlace(gc, place, actorId, list = null) {
  const gws = list || await radioGateways(gc, actorId);
  if (place.kind === 'z2m') return gws.find((g) => g.id === place.id) || null;
  const own = await store.getGateway(gc, place.id);
  if (!own || !Number.isInteger(own.target_index)) return null;
  return gws.find((g) => g.smarthome && g.smarthome.index === own.target_index) || null;
}

/** What the dialog can start at the new place: { join: 'deconz' | 'gateway' | null, touchlink, gatewayId }. */
async function actionsOf(gc, rep, actorId, list = null) {
  const nw = parsePlace(rep.new_place);
  const g = radioActions(gc) ? await gatewayOfPlace(gc, nw, actorId, list) : null;
  let join = null;
  if (nw.kind === 'deconz') join = 'deconz';
  else if (g) join = 'gateway';
  const touchlink = !!(g && g.touchlink === true && typeof gc.radio.touchlinkScan === 'function');
  return { join, touchlink, gatewayId: g ? g.id : null };
}

/** The gateway for Touchlink at the new place, or SMARTHOME_REPLACE_TOUCHLINK. */
async function touchlinkGateway(gc, rep, actorId) {
  const a = await actionsOf(gc, rep, actorId);
  if (!a.touchlink) throw codeError('SMARTHOME_REPLACE_TOUCHLINK', 'touchlink not available');
  return a.gatewayId;
}

/** A host error of gc.radio → a code of the plugin (the dialog names the reason). */
function radioError(e, code) {
  const reason = e && typeof e.reason === 'string' ? e.reason : null;
  if (e && e.code === 'ERR_FORBIDDEN') return codeError('FORBIDDEN', 'forbidden');
  return Object.assign(codeError(code, (e && (e.code || e.message)) || 'failed'), { reason: reason || (e && e.code === 'ERR_GATEWAY_UNREACHABLE' ? 'gateway_unreachable' : null) });
}

function hintOf(kind) {
  if (kind === 'light' || kind === 'plug' || kind === 'relay') return 'lamp';
  if (kind === 'sensor' || kind === 'switch' || kind === 'thermostat') return 'sensor';
  return 'other';
}

async function view(gc, id, { actorId = null } = {}) {
  const rep = await getRep(gc, id);
  const devs = await itemsOf(gc, rep.id, 'device');
  const byIeee = new Map();
  for (const i of devs) {
    const key = i.ieee || `#${i.ref_id}`;
    const cur = (await gc.db.get('SELECT name, area FROM resources WHERE id = ?', [i.ref_id])).row;
    const d = byIeee.get(key) || { id: i.ref_id, name: (cur && cur.name) || i.old.name || '', area: (cur && cur.area) || null, kind: i.old.kind, status: 'waiting', hint: hintOf(i.old.kind) };
    if (i.status === 'moved') d.status = 'moved';
    else if (i.status === 'removed' && d.status !== 'moved') d.status = 'removed';
    // a light first: the device's main part names it
    if (CLASS[i.old.kind] === 'switch' && CLASS[d.kind] !== 'switch') { d.kind = i.old.kind; d.hint = hintOf(i.old.kind); }
    byIeee.set(key, d);
  }
  const devices = [...byIeee.values()].sort((a, b) => (a.status === b.status ? String(a.name).localeCompare(String(b.name)) : (a.status === 'moved' ? 1 : -1)));
  const named = async (items, table) => {
    const out = [];
    for (const i of items) {
      const cur = (await gc.db.get(`SELECT name FROM ${table} WHERE id = ?`, [i.ref_id])).row;
      out.push({ id: i.ref_id, name: (cur && cur.name) || i.old.name || '', status: i.status, reason: (i.noteObj && i.noteObj.reason) || null });
    }
    return out;
  };
  const nw = parsePlace(rep.new_place);
  const old = parsePlace(rep.old_place);
  const acts = await actionsOf(gc, rep, actorId);
  const j = joins.get(rep.id);
  return {
    id: rep.id, state: rep.state, rest: rep.rest || null, started_at: rep.started_at, finished_at: rep.finished_at || null,
    old: { key: rep.old_place, name: rep.old_name, kind: old.kind }, new: { key: rep.new_place, name: rep.new_name, kind: nw.kind },
    devices, moved: devices.filter((d) => d.status === 'moved').length, total: devices.filter((d) => d.status !== 'removed').length,
    groups: await named(await itemsOf(gc, rep.id, 'group'), 'resources'),
    rules: await named(await itemsOf(gc, rep.id, 'rule'), 'rules'),
    // pairing running: until when (ISO), and what turned up meanwhile
    join: j && j.until > Date.now() ? { until: new Date(j.until).toISOString() } : null,
    found: await foundOf(gc, rep, devs, j),
    can: { join: !!acts.join, touchlink: acts.touchlink, undo: rep.state === 'open', finish: rep.state === 'open' },
  };
}

/**
 * The devices that turned up at the new place since the last pairing (or the start), newest first, at most 20 —
 * matched to the old entries by the IEEE id: moved (with the old name), new (no old entry with this IEEE) or
 * pairing (GateControl saw it join, the plugin does not know it yet). `j.recent`: gc.radio.pairState().recent.
 */
async function foundOf(gc, rep, devs, j) {
  const since = Math.max(msOf(rep.started_at) || 0, j ? j.since : 0) - 60 * 1000;
  const byIeee = new Map();
  for (const i of devs) if (i.ieee && !byIeee.has(i.ieee)) byIeee.set(i.ieee, i);
  const out = new Map();
  for (const i of devs) {
    if (i.status !== 'moved' || !i.ieee || out.has(i.ieee) || (msOf(i.done_at) || 0) < since) continue;
    const cur = (await gc.db.get('SELECT name FROM resources WHERE id = ?', [i.ref_id])).row;
    out.set(i.ieee, { ieee: i.ieee, name: (cur && cur.name) || i.old.name || '', status: 'moved', match: i.old.name || null, at: msOf(i.done_at) });
  }
  const nw = parsePlace(rep.new_place);
  const taken = new Set((await gc.db.query("SELECT ref_id FROM replacement_items WHERE type = 'device' AND status = 'moved'")).rows.map((r) => r.ref_id));
  for (const r of await deviceRows(gc, nw, { onlyEnabled: true })) {
    const ieee = ieeeOf(r.uniqueid);
    if (!ieee || out.has(ieee) || taken.has(r.id) || (msOf(r.created_at) || 0) < since) continue;
    const o = byIeee.get(ieee);
    out.set(ieee, { ieee, name: r.name || ieee, status: o && o.status === 'waiting' ? 'pairing' : 'new', match: o ? o.old.name || null : null, at: msOf(r.created_at) });
  }
  for (const d of (j && Array.isArray(j.recent) ? j.recent : [])) {
    const ieee = String(d.ieee || '').toLowerCase();
    if (!IEEE_RE.test(ieee) || out.has(ieee)) continue;
    const at = msOf(d.at) || 0;
    if (at < since) continue;
    const o = byIeee.get(ieee);
    out.set(ieee, { ieee, name: String(d.name || d.model || ieee).slice(0, 60), status: 'pairing', match: o ? o.old.name || null : null, at });
  }
  return [...out.values()].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 20).map(({ at, ...x }) => x);
}

/** The page's banner: the proposal, the open replacements and those still waiting for devices after the end. */
async function status(gc, now = Date.now()) {
  const list = await places(gc);
  const active = [];
  for (const r of (await gc.db.query("SELECT id, state FROM replacements WHERE state IN ('open', 'done') ORDER BY id")).rows) {
    const waiting = (await gc.db.get("SELECT COUNT(*) AS n FROM replacement_items WHERE replacement_id = ? AND type = 'device' AND status = 'waiting'", [r.id])).row.n;
    if (r.state === 'done' && !waiting) continue;
    const v = await view(gc, r.id);
    active.push({ id: v.id, state: v.state, old: v.old, new: v.new, moved: v.moved, total: v.total, waiting: v.total - v.moved });
  }
  return { suggestion: suggestion(list, await busyPlaces(gc), now), active };
}

/** The new places to choose from (step 1): every other Zigbee place, the newest first. */
async function candidates(gc, oldKey, now = Date.now(), actorId = null) {
  const old = parsePlace(oldKey);
  if (!old) throw codeError('SMARTHOME_REPLACE_PLACE', 'unknown place');
  const open = (await gc.db.query("SELECT old_place, new_place FROM replacements WHERE state = 'open'")).rows;
  const blocked = new Set(open.flatMap((r) => [r.old_place, r.new_place]));
  const list = await places(gc);
  const me = list.find((p) => p.key === old.key);
  if (!me) throw codeError('SMARTHOME_REPLACE_PLACE', 'unknown place');
  return {
    old: { key: me.key, name: me.name, kind: me.kind },
    places: list.filter((p) => p.key !== old.key && !blocked.has(p.key)).map((p) => ({
      key: p.key, name: p.name, kind: p.kind, devices: p.devices, online: p.lastSeen != null && now - p.lastSeen <= ONLINE_MS,
      fresh: me.lastSeen != null && p.since != null && p.since > me.lastSeen,
    })).sort((a, b) => (b.fresh - a.fresh) || (b.online - a.online) || a.name.localeCompare(b.name)),
    // GateControl gateways with deCONZ to connect with one click (GateControl ≥ 1.354.0; null: not offered)
    connect: radioActions(gc) && typeof gc.radio.connectSmarthome === 'function' ? await connectable(gc, actorId) : null,
  };
}

/**
 * "Anlernen starten": the new deCONZ lets devices in for `seconds` (its REST API); a zigbee2mqtt gateway through
 * GateControl (gc.radio.pair, GateControl ≥ 1.354.0 — before: in GateControl, Gateway › Funk). → { ok, seconds, until }
 */
async function permitJoin(gc, id, seconds = PAIR_SECONDS, actorId = null) {
  const rep = await getRep(gc, id);
  const nw = parsePlace(rep.new_place);
  const a = await actionsOf(gc, rep, actorId);
  if (!a.join) throw codeError('SMARTHOME_REPLACE_JOIN', 'pairing of zigbee2mqtt is started in GateControl');
  let until = Date.now() + seconds * 1000;
  if (a.join === 'deconz') {
    const client = await service.clientForGateway(gc, await store.getGateway(gc, nw.id));
    await client.permitJoin(seconds);
  } else {
    try {
      const r = await gc.radio.pair(a.gatewayId, { actorId, seconds });
      const t = r && msOf(r.permitUntil);
      if (t) until = t;
    } catch (e) { throw radioError(e, 'SMARTHOME_REPLACE_JOIN'); }
  }
  joins.set(rep.id, { until, since: Date.now(), gatewayId: a.gatewayId, recent: [] });
  logOf(gc)(`#${rep.id} Anlernen am neuen Gateway für ${seconds} s gestartet`);
  return { ok: true, seconds, until: new Date(until).toISOString() };
}

/** While pairing runs: the time left and the devices that joined last, from GateControl (when it offers them). */
async function pairState(gc, rep, actorId) {
  const j = joins.get(rep.id);
  if (!j || !Number.isInteger(j.gatewayId) || !radioActions(gc) || typeof gc.radio.pairState !== 'function') return;
  if (j.until + 2 * 60 * 1000 < Date.now()) return;
  try {
    const s = await gc.radio.pairState(j.gatewayId, { actorId });
    if (s && Array.isArray(s.recent)) j.recent = s.recent.slice(0, 20);
    const t = s && msOf(s.permitUntil);
    if (t) j.until = t;
  } catch (e) { gc.log.debug('replace: pairing state not read', (e && (e.code || e.message)) || e); }
}

/** "Lampen in der Nähe suchen" (Touchlink, ≈ 15 s, zigbee2mqtt up to 2 min): only where the gateway can. */
async function touchlink(gc, id, actorId = null) {
  const rep = await getRep(gc, id);
  const gid = await touchlinkGateway(gc, rep, actorId);
  try { await gc.radio.touchlinkScan(gid, { actorId }); } catch (e) { throw radioError(e, 'SMARTHOME_REPLACE_TOUCHLINK'); }
  logOf(gc)(`#${rep.id} Touchlink-Suche am neuen Gateway gestartet`);
  return { ok: true };
}

/** The state and hits of the last search; a lamp of the old gateway is named (`match`, by its IEEE id). */
async function touchlinkResult(gc, id, actorId = null) {
  const rep = await getRep(gc, id);
  const gid = await touchlinkGateway(gc, rep, actorId);
  let r;
  try { r = await gc.radio.touchlinkResult(gid, { actorId }); } catch (e) { throw radioError(e, 'SMARTHOME_REPLACE_TOUCHLINK'); }
  const names = new Map();
  for (const i of await itemsOf(gc, rep.id, 'device')) if (i.ieee && !names.has(i.ieee)) names.set(i.ieee, i.old.name || null);
  const x = r && typeof r === 'object' ? r : {};
  const str = (v, n = 48) => (typeof v === 'string' && v ? v.slice(0, n) : null);
  return {
    ok: true,
    state: ['idle', 'scanning', 'identifying', 'resetting'].includes(x.state) ? x.state : 'idle',
    scannedAt: str(x.scannedAt, 40),
    own: Number.isInteger(x.own) ? x.own : 0,
    error: x.error && typeof x.error.code === 'string' ? str(x.error.code, 40) : null,
    results: (Array.isArray(x.results) ? x.results : []).filter((h) => h && typeof h.ieee === 'string' && IEEE_RE.test(h.ieee)).slice(0, 16).map((h) => ({
      ieee: h.ieee.toLowerCase(), signal: ['strong', 'medium', 'weak'].includes(h.signal) ? h.signal : null,
      manufacturer: str(h.manufacturer), model: str(h.model), name: str(h.name), match: names.get(h.ieee.toLowerCase()) || null,
    })),
  };
}

/** "Blinken lassen" / "Zurücksetzen" of a lamp of the last search (reset: the gateway opens the network 60 s itself). */
async function touchlinkAction(gc, id, action, ieee, actorId = null) {
  if (action !== 'identify' && action !== 'reset') throw invalid('action');
  const m = String(ieee || '').trim().toLowerCase();
  if (!/^([0-9a-f]{2}:){7}[0-9a-f]{2}$/.test(m)) throw invalid('ieee');
  const rep = await getRep(gc, id);
  const gid = await touchlinkGateway(gc, rep, actorId);
  const item = (await itemsOf(gc, rep.id, 'device')).find((i) => i.ieee === m);
  try {
    if (action === 'identify') await gc.radio.touchlinkIdentify(gid, m, { actorId });
    else await gc.radio.touchlinkReset(gid, m, { actorId, ...(item && item.old.name ? { name: String(item.old.name).slice(0, 60) } : {}) });
  } catch (e) { throw radioError(e, 'SMARTHOME_REPLACE_TOUCHLINK'); }
  if (action === 'reset') {
    // the gateway lets the lamp in for 60 s itself: the dialog shows it like pairing
    const j = joins.get(rep.id);
    const until = Math.max(j ? j.until : 0, Date.now() + 60 * 1000);
    joins.set(rep.id, { until, since: j && j.until > Date.now() ? j.since : Date.now(), gatewayId: gid, recent: j ? j.recent : [] });
    logOf(gc)(`#${rep.id} Lampe ${m}${item && item.old.name ? ` („${item.old.name}“)` : ''} per Touchlink zurückgesetzt`);
  }
  return { ok: true, ...(action === 'reset' ? { until: new Date(joins.get(rep.id).until).toISOString() } : {}) };
}

// ─── "Im Smart Home einbinden" from the dialog (step 1) ───

/** GateControl gateways with deCONZ that are not in the plugin yet (gc.radio.gateways smarthome.offer). */
async function connectable(gc, actorId) {
  if (!radioActions(gc) || typeof gc.radio.connectSmarthome !== 'function') return [];
  return (await radioGateways(gc, actorId)).filter((g) => g.smarthome && g.smarthome.offer === true && g.stack === 'deconz')
    .map((g) => ({ id: g.id, name: String(g.name || g.id).slice(0, 100), online: g.online === true, connect: connects.get(g.id) ? connectView(connects.get(g.id)) : null }));
}

function connectView(c) {
  return { state: c.state, ...(c.place ? { place: c.place, name: c.name } : {}), ...(c.code ? { code: c.code } : {}) };
}

/**
 * "Im Smart Home einbinden" of GateControl gateway `gatewayId` (gc.radio.connectSmarthome: route, access target, deCONZ
 * unlocked; then GateControl calls this plugin's hook connectFromGateway). Answers within tune.connectWaitMs; while it
 * still runs { state: 'running' } — the dialog asks connectState() again. Done: the new place 'd:<id>'.
 */
async function connect(gc, gatewayId, actorId) {
  if (!radioActions(gc) || typeof gc.radio.connectSmarthome !== 'function') throw codeError('SMARTHOME_REPLACE_CONNECT', 'not offered by GateControl');
  if (!Number.isInteger(gatewayId) || gatewayId <= 0) throw invalid('gateway');
  const cur = connects.get(gatewayId);
  if (!cur || cur.state !== 'running') {
    const c = { state: 'running', at: Date.now() };
    connects.set(gatewayId, c);
    c.promise = gc.radio.connectSmarthome(gatewayId, { actorId }).then((r) => {
      const g = r && r.smarthome && r.smarthome.gateway;
      if (r && r.smarthome && r.smarthome.state === 'connected' && g && Number.isInteger(g.id)) {
        Object.assign(c, { state: 'done', place: `d:${g.id}`, name: String(g.name || '').slice(0, 100) });
        logOf(gc)(`GateControl-Gateway #${gatewayId} als „${c.name}“ eingebunden`);
      } else Object.assign(c, { state: 'failed', code: 'manual' });
    }, (e) => {
      const reason = e && typeof e.reason === 'string' && /^[a-z0-9_]{1,40}$/.test(e.reason) ? e.reason : null;
      Object.assign(c, { state: 'failed', code: e && e.code === 'ERR_FORBIDDEN' ? 'forbidden' : (reason || 'failed') });
      gc.log.warn('replace: connecting the gateway failed', gatewayId, (e && (e.code || e.message)) || e);
    });
  }
  const c = connects.get(gatewayId);
  let timer = null;
  await Promise.race([c.promise, new Promise((r) => { timer = setTimeout(r, tune.connectWaitMs); })]);
  clearTimeout(timer);
  return connectView(c);
}

/** The state of a connect started before (null: none). */
function connectState(gatewayId) {
  const c = connects.get(gatewayId);
  return c ? connectView(c) : null;
}

module.exports = {
  UNREACHABLE_MS, ONLINE_MS, parsePlace, ieeeOf, msOf, suggestion, pairUp, swapRef, places, preview, start, step, tick, finish, undo, view, status,
  candidates, permitJoin, pairState, touchlink, touchlinkResult, touchlinkAction, refreshNew, getRep, connectable, connect, connectState, radioActions,
  _joins: joins, _connects: connects, _tune: tune,
};
