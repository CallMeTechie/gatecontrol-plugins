'use strict';

// Groups of the plugin (since 1.26.0, "Gateway ersetzen" to zigbee2mqtt): a deCONZ group lived on the old gateway; on a
// GateControl gateway with zigbee2mqtt it stays a group here. One resource like the radio ones: gateway_id 0,
// deconz_type 'vgroup', deconz_id 'g<row id>', kind 'group', capabilities { source: 'group', gateway_id, gateway,
// resources: [resource ids of its lamps], on, bri, color }, state { reachable, on, bri } (from its lamps). Switching it
// switches each lamp through the plugin (as the page does); owners, areas, the portal and the chains as for any group.

const VGROUP_TYPE = 'vgroup';
const MAX = 64;

function parse(s) {
  if (typeof s !== 'string' || !s) return {};
  try { const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

const idsOf = (caps) => (caps && Array.isArray(caps.resources) ? caps.resources.filter((x) => Number.isSafeInteger(x) && x > 0).slice(0, MAX) : []);

/** The plugin's groups (all, or those of one GateControl gateway). */
async function list(gc, gatewayId) {
  const rows = (await gc.db.query("SELECT * FROM resources WHERE gateway_id = 0 AND deconz_type = 'vgroup' ORDER BY name")).rows;
  return rows.map((r) => ({ ...r, capabilities: parse(r.capabilities_json), state: parse(r.state_json), capabilities_json: undefined, state_json: undefined }))
    .filter((r) => gatewayId == null || r.capabilities.gateway_id === Number(gatewayId));
}

/** Switch a group: each of its lamps (a lamp that does not answer does not stop the others). */
async function setState(gc, resource, raw) {
  const service = require('./service');
  let done = 0;
  let last = null;
  for (const id of idsOf(resource.capabilities)) {
    const row = (await gc.db.get('SELECT deconz_type, enabled FROM resources WHERE id = ?', [id])).row;
    if (!row || !row.enabled || row.deconz_type === VGROUP_TYPE) continue;
    try { await service.setResourceState(gc, id, raw); done++; } catch (e) { last = e; }
  }
  if (!done && last) throw last;
  const st = { ...(resource.state || {}) };
  if (raw && typeof raw.on === 'boolean') st.on = raw.on;
  if (raw && typeof raw.bri === 'number' && Number.isFinite(raw.bri)) st.bri = Math.max(0, Math.min(100, Math.round(raw.bri)));
  await gc.db.run("UPDATE resources SET state_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(st), resource.id]);
  return { switched: done };
}

/** Its state from its lamps (after a sync of zigbee2mqtt): on when one is on, reachable when one answers. */
async function refresh(gc) {
  for (const g of await list(gc)) {
    const ids = idsOf(g.capabilities);
    if (!ids.length) continue;
    const lamps = (await gc.db.query(`SELECT state_json, enabled FROM resources WHERE id IN (${ids.map(() => '?').join(',')})`, ids)).rows
      .filter((r) => r.enabled).map((r) => parse(r.state_json));
    const on = lamps.filter((s) => s.on === true);
    const st = { reachable: lamps.some((s) => s.reachable !== false), on: on.length > 0 };
    const bri = on.map((s) => s.bri).filter((b) => typeof b === 'number' && Number.isFinite(b));
    if (bri.length) st.bri = Math.round(bri.reduce((a, b) => a + b, 0) / bri.length);
    if (JSON.stringify(st) !== JSON.stringify(g.state)) await gc.db.run("UPDATE resources SET state_json = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(st), g.id]);
  }
}

module.exports = { VGROUP_TYPE, list, setState, refresh, idsOf };
