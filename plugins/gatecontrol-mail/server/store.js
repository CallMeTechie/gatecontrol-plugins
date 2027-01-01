'use strict';

// Database access helpers (migrations/001_init.sql) — as in Drive. Every change runs in
// one transaction at a time (BEGIN … COMMIT over the host's single
// connection to the plugin database), serialised in this process — the
// request handlers and the background run never interleave their writes.

let chain = Promise.resolve();

/** Run fn inside a transaction; never nest. */
function tx(gc, fn) {
  const run = async () => {
    await gc.db.exec('BEGIN');
    try {
      const out = await fn();
      await gc.db.exec('COMMIT');
      return out;
    } catch (e) {
      await gc.db.exec('ROLLBACK').catch(() => {});
      throw e;
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

/** Rows of a query (the host answers { rows }). */
async function all(gc, sql, params) {
  const r = await gc.db.query(sql, params || []);
  return (r && r.rows) || [];
}

/** One row or null (the host answers { row }). */
async function one(gc, sql, params) {
  const r = await gc.db.get(sql, params || []);
  return (r && r.row) || null;
}

/** { changes, lastInsertRowid } */
function run(gc, sql, params) {
  return gc.db.run(sql, params || []);
}

const START = Date.UTC(2020, 0, 1);
const CLOCK_MAX = 2000000000; // no clock makes a number of more than 31 bits
const clock = () => Math.min(CLOCK_MAX, Math.max(1, Math.floor((Date.now() - START) / 1000) || 1));

/**
 * INSERT INTO <table> (…) VALUES (…) | SELECT … with the row's number: above every one there is, every one that went (migration 019) and
 * the seconds since 2020 — after a backup was put in the database does not know what it had given out since. Every row with a number of
 * its own goes in here.
 */
function add(gc, sql, params) {
  const m = /^INSERT INTO (\w+) \(([\s\S]*?)\)(\s*)(VALUES \(|SELECT )([\s\S]*)$/.exec(sql);
  if (!m) throw new Error('insert without a table');
  const next = `(SELECT MAX(COALESCE((SELECT MAX(id) FROM ${m[1]}), 0) + 1, COALESCE((SELECT n FROM numbers WHERE name = '${m[1]}'), 0) + 1, ${clock()}))`;
  return run(gc, `INSERT INTO ${m[1]} (id, ${m[2]})${m[3]}${m[4]}${next}, ${m[5]}`, params);
}

/** "?,?,?" for n parameters. */
const marks = (n) => new Array(n).fill('?').join(',');

// GateControl's database worker takes at most 100 parameters a statement: lists of ids go in parts of CHUNK
const CHUNK = 90;
/** `list` in parts of at most `n`. */
function chunks(list, n = CHUNK) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

module.exports = { tx, all, one, run, add, marks, chunks, CHUNK };
