'use strict';

// Database access helpers (migrations/001_init.sql). Every change runs in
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

/**
 * INSERT INTO <table> (…) VALUES (…) with the row's number: above every one there is, every one that was removed (migration 020) and the
 * seconds since 2020 — after a backup was put in the database does not know what it had given out since.
 */
function add(gc, sql, params) {
  const m = /^INSERT INTO (\w+) \(([\s\S]*?)\)(\s*VALUES \()([\s\S]*)$/.exec(sql);
  if (!m) throw new Error('insert without a table');
  const clock = Math.min(CLOCK_MAX, Math.max(1, Math.floor((Date.now() - START) / 1000) || 1));
  const next = `(SELECT MAX(COALESCE((SELECT MAX(id) FROM ${m[1]}), 0) + 1, COALESCE((SELECT n FROM numbers WHERE name = '${m[1]}'), 0) + 1, ${clock}))`;
  return run(gc, `INSERT INTO ${m[1]} (id, ${m[2]})${m[3]}${next}, ${m[4]}`, params);
}

/** "?,?,?" for n parameters. */
const marks = (n) => new Array(n).fill('?').join(',');

module.exports = { tx, all, one, run, add, marks };
