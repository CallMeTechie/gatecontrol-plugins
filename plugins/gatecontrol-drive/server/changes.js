'use strict';

// The change log for devices: GET changes?since=<seq>&limit= → the changes in the areas the viewer reads, each with
// the node as it is now (null once purged). A new device starts with since=0 or with `latest` of GET me.
// After every request that changed something the readers of those areas get the live event 'changed'
// { areas, seq } (gc.events) and fetch at once.

const crypto = require('node:crypto');
const store = require('./store');
const areas = require('./areas');
const nodes = require('./nodes');

const PAGE_MAX = 1000;

async function latest(gc) {
  const r = await store.one(gc, 'SELECT COALESCE(MAX(seq), 0) AS s FROM changes');
  return r.s;
}

/**
 * Was a device that stands at `seq` ahead of a backup that was put in since? What it saw then may be gone again, and the log does not say
 * so: it has to compare everything anew. A device at or below the backup's last number has missed nothing. Above every number that was
 * ever given out (not only those still in the log) it is from before a backup as well.
 */
const ahead = async (gc, seq) => seq > 0 && !!(await store.one(gc, `SELECT 1 AS x WHERE EXISTS (SELECT 1 FROM changes_gaps WHERE lo < ? AND hi >= ?)
  OR ? > COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'changes'), 0)`, [seq, seq, seq]));

/** → { changes: [{ seq, op, areaId, nodeId, at, by, device, node }], next, more, reset? } */
async function since(ctx, q) {
  const from = Math.max(0, Number(q && q.since) || 0);
  const limit = Math.min(PAGE_MAX, Math.max(1, Number(q && q.limit) || 500));
  const ids = (await ctx.visible()).map((x) => x.area.id);
  const reset = (await ahead(ctx.gc, from)) ? { reset: true } : {};
  // read before the rows: a change that comes in between is not skipped. With `reset` the device goes back to the log's last number, so it is
  // told once (and one that does not know `reset` gets the changes from there on)
  const last = await latest(ctx.gc);
  const end = reset.reset ? last : Math.max(from, last);
  if (!ids.length) return { changes: [], next: reset.reset ? end : from, more: false, ...reset };
  const rows = await store.all(ctx.gc, `SELECT * FROM changes WHERE area_id IN (${store.marks(ids.length)}) AND seq > ? ORDER BY seq LIMIT ?`, [...ids, from, limit + 1]);
  const page = rows.slice(0, limit);
  const out = [];
  for (const c of page) {
    const n = await nodes.row(ctx.gc, c.node_id);
    // a node that moved to another area: its old area sees it as deleted
    // (and a note from before this entry was made is about another one)
    const node = n && n.area_id === c.area_id && n.created_at <= c.at ? nodes.view(n) : null;
    out.push({ seq: c.seq, op: c.op, areaId: c.area_id, nodeId: c.node_id, at: new Date(c.at).toISOString(), by: c.by, device: c.device, node });
  }
  // placeholders of "Nur auf diesem Gerät" (since 1.32.0): `local` on the node (op 'local' when it changed)
  await require('./vaultlocal').attach(ctx, out.map((x) => x.node).filter(Boolean), q && q.deviceId);
  return { changes: out, next: page.length ? page[page.length - 1].seq : end, more: rows.length > limit, ...reset };
}

const SECRET = 'restored.secret';
/**
 * For apps that do not read the log: a word that is another one after every backup that was put in, and stays the same otherwise (null:
 * never one). It says nothing else, above all not when: made of the gaps, with a secret of this Drive.
 */
async function restored(gc) {
  const gaps = await store.all(gc, 'SELECT lo, hi FROM changes_gaps ORDER BY rowid');
  if (!gaps.length) return null;
  let secret = await gc.storage.get(SECRET);
  if (typeof secret !== 'string') {
    // two requests at once: the first one's counts for both
    making ||= (async () => { const s = crypto.randomBytes(32).toString('hex'); await gc.storage.set(SECRET, s); return s; })().finally(() => { making = null; });
    secret = await making;
  }
  return crypto.createHmac('sha256', secret).update(JSON.stringify(gaps)).digest('hex').slice(0, 16);
}
let making = null;

/** The live event to the readers of the areas `ids` (best effort; never fails the request). */
async function announce(gc, ids, settings) {
  if (!ids || !ids.size || typeof (gc.events && gc.events.emit) !== 'function') return;
  const seq = await latest(gc);
  const byUser = new Map();
  for (const id of ids) {
    const a = await areas.row(gc, id);
    if (!a) continue;
    for (const u of await areas.readers(gc, a, settings)) {
      if (!byUser.has(u)) byUser.set(u, new Set());
      byUser.get(u).add(id);
    }
  }
  // one event per set of areas (usually one)
  const groups = new Map();
  for (const [u, set] of byUser) {
    const key = [...set].sort().join(',');
    if (!groups.has(key)) groups.set(key, { areas: [...set].sort(), users: [] });
    groups.get(key).users.push(u);
  }
  for (const g of groups.values()) {
    try { await gc.events.emit({ users: g.users, type: 'changed', data: { areas: g.areas, seq } }); } catch (e) { gc.log.warn('event failed', (e && e.code) || 'error'); }
  }
}

module.exports = { restored, since, latest, announce };
