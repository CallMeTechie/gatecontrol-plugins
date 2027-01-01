'use strict';

// Every entry of the tree has a number (nodes.id), every team folder one in its id. A number is given once: what was removed for good
// keeps it, so that a link, an app or another plugin that still knows the number never means something else (since 1.37.2).
//
// The next number of an entry is the highest of: the highest there is + 1, the highest that was ever removed + 1 (meta node_seq,
// written before rows go), and the seconds since 2020. The last one holds after a backup was put in as well: the database then does not
// know what it had given out since. Every INSERT INTO nodes and every DELETE FROM nodes is here.

const store = require('./store');
const people = require('./people');
const { t } = require('./text');

const START = Date.UTC(2020, 0, 1);
// the apps would take more, but no clock makes a number of more than 31 bits
const CLOCK_MAX = 2000000000;

const clock = () => Math.min(CLOCK_MAX, Math.max(1, Math.floor((Date.now() - START) / 1000) || 1));

const keep = (gc, key, n) => store.run(gc, `INSERT INTO meta (key, value) VALUES (?, ?)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE CAST(excluded.value AS INTEGER) > CAST(meta.value AS INTEGER)`, [key, String(n)]);

/** A new entry from its columns → its number. One statement: two at once never get the same. */
async function addNode(gc, values) {
  const cols = Object.keys(values);
  const r = await store.run(gc, `INSERT INTO nodes (id, ${cols.join(', ')}) VALUES ((SELECT MAX(
      COALESCE((SELECT MAX(id) FROM nodes), 0) + 1,
      COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'node_seq'), 0) + 1, ?)), ${store.marks(cols.length)})`,
  [clock(), ...cols.map((c) => (values[c] === undefined ? null : values[c]))]);
  return Number(r.lastInsertRowid);
}

/** Inside a transaction: the rows of entries `ids` go for good. */
async function dropNodes(gc, ids) {
  if (!ids.length) return;
  const top = await store.one(gc, 'SELECT MAX(id) AS id FROM nodes');
  if (top && top.id) await keep(gc, 'node_seq', top.id);
  for (const part of store.chunks(ids)) await store.run(gc, `DELETE FROM nodes WHERE id IN (${store.marks(part.length)})`, part);
}

const teamOf = (id) => Number(String(id).slice(5)) || 0;

/** The number of a new team folder: like an entry's. On a storage target there may be folders of numbers nobody here knows of. */
async function nextTeam(gc) {
  const r = await store.one(gc, `SELECT MAX(COALESCE((SELECT MAX(CAST(substr(id, 6) AS INTEGER)) FROM areas WHERE kind = 'team'), 0),
    COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'team_seq'), 0)) AS n`);
  return Math.max(((r && r.n) || 0) + 1, clock());
}

/** Inside a transaction: team folder `id` is about to go. */
const keepTeam = (gc, id) => keep(gc, 'team_seq', teamOf(id));

/** What is kept about an entry that is gone has its number with a minus: shown as no number. */
const shown = (id) => (id > 0 ? id : null);

/**
 * Once, at the first start (or with the background run, when a link could not be ended): numbers from before may have been given twice. What is older than the entry it names belongs to another
 * one and lets go of the number; a link that is older than the team folder it leads to ends. → { links, other, ended }
 */
async function tidy(gc, now) {
  if (await store.one(gc, "SELECT 1 AS x FROM meta WHERE key = 'numbers_since'")) return null;
  const older = (id, at) => `${id} > 0 AND EXISTS (SELECT 1 FROM nodes n WHERE n.id = ${id} AND n.created_at > ${at})`;
  const ended = await require('./links').endBefore(gc, now);
  const out = await store.tx(gc, async () => {
    const n = async (sql) => Number((await store.run(gc, sql)).changes) || 0;
    const links = await n(`UPDATE links SET node_id = -node_id WHERE ${older('links.node_id', 'links.created_at')}`);
    const more = await n(`UPDATE link_nodes SET node_id = -node_id WHERE ${older('link_nodes.node_id', '(SELECT l.created_at FROM links l WHERE l.token = link_nodes.token)')}`);
    const wipes = await n(`UPDATE wipe_entries SET node_id = -node_id WHERE ${older('wipe_entries.node_id', '(SELECT w.created_at FROM wipes w WHERE w.id = wipe_entries.wipe_id)')}`);
    const log = await n(`UPDATE guard_log SET node_id = -node_id WHERE ${older('guard_log.node_id', 'guard_log.at')}`);
    if (ended != null) await store.run(gc, "INSERT OR IGNORE INTO meta (key, value) VALUES ('numbers_since', ?)", [String(now)]);
    return { links, other: more + wipes + log, ended: ended || 0 };
  });
  if (!out.links && !out.other && !out.ended) return out;
  gc.log.info(`numbers: ${out.links} links and ${out.other} other notes let go of a number, ${out.ended} links ended`);
  if (out.ended) await tell(gc, out.ended);
  return out;
}

/** The administrators: so many links were ended. */
async function tell(gc, n) {
  const admins = [...(await people.users(gc)).values()].filter((u) => u.role === 'admin');
  for (const lang of ['de', 'en']) {
    const to = admins.filter((u) => (u.lang === 'en' ? 'en' : 'de') === lang).map((u) => u.id);
    if (!to.length) continue;
    try {
      await gc.notify({ topic: 'links_ended', users: to, collapseKey: 'drive-links-ended', title: t(lang, 'links_ended.title'), body: t(lang, n === 1 ? 'links_ended.body_one' : 'links_ended.body', { n }) });
    } catch (e) { gc.log.warn('note about links failed', (e && e.code) || 'error'); }
  }
}

module.exports = { addNode, dropNodes, nextTeam, keepTeam, shown, tidy, clock };
