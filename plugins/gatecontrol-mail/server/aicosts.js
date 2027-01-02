'use strict';

// What the AI of the search has cost here, for the administrator's switches („Die letzten 12 Fragen kosteten je 1,2 bis 3,4 Cent“):
// the prices of the providers are not known to Mail, and a guess would be a made-up number. GateControl works out the cost of every
// answer (usage.costCents); the last KEEP of each kind are kept — the amount and which model, never who asked what or when.
// Another provider or model begins anew: what the one before cost says nothing about it.

const KEY = 'aiCosts';
const KEEP = 20;
const KINDS = ['search', 'answer'];

const clean = (v) => {
  const x = v && typeof v === 'object' ? v : {};
  return { model: typeof x.model === 'string' ? x.model : '', cents: (Array.isArray(x.cents) ? x.cents : []).filter((c) => typeof c === 'number' && Number.isFinite(c) && c >= 0).slice(-KEEP) };
};

async function load(gc) {
  let raw = null;
  try { raw = await gc.storage.get(KEY); } catch { raw = null; }
  return Object.fromEntries(KINDS.map((k) => [k, clean(raw && raw[k])]));
}

let line = Promise.resolve(); // one after the other: answers side by side do not overwrite each other

/** The cost of an answer `r` of gc.ai.extract; never fails the answer. */
function add(gc, kind, r) {
  const cents = r && r.usage && r.usage.costCents;
  if (typeof cents !== 'number' || !Number.isFinite(cents) || cents < 0) return line;
  const model = `${r.provider || ''}|${r.model || ''}`;
  line = line.then(async () => {
    const all = await load(gc);
    const was = all[kind].model === model ? all[kind].cents : [];
    all[kind] = { model, cents: [...was, cents].slice(-KEEP) };
    await gc.storage.set(KEY, all);
  }).catch(() => {});
  return line;
}

/** → { search, answer }: { n, min, max } (cents), or null: nothing asked yet. */
async function view(gc) {
  const all = await load(gc);
  return Object.fromEntries(KINDS.map((k) => { const c = all[k].cents; return [k, c.length ? { n: c.length, min: Math.min(...c), max: Math.max(...c) } : null]; }));
}

module.exports = { add, view, KEEP };
