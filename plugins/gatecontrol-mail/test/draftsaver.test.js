'use strict';

// ui/draftsaver.js: what is written reaches the draft — slow, failed and lost answers, a change elsewhere, a page that closes. Against a
// small stand-in of server/compose.js (the same rules for rev, saveKey, after and clientKey), in virtual time, also random runs.

const test = require('node:test');
const assert = require('node:assert/strict');
const { draftSaver } = require('../ui/draftsaver');

const err = (code, extra) => Object.assign(new Error(code), { code, extra });

/** Virtual time, a server with drafts, and one window writing; how(n) → { before, after (ms), lose: 'request' | 'answer' }. */
function world({ how = () => ({}), draft = { id: null } } = {}) {
  const w = { now: 0, q: [], drafts: new Map(), next: 1, n: 0, said: [], conflicts: [], hangs: false, state: null, text: draft.subject || '', keys: 0, atts: 0, dead: false };
  w.setTimeout = (f, ms, net) => { const t = { at: w.now + (ms || 0), f, net }; w.q.push(t); return t; };
  w.clearTimeout = (t) => { w.q = w.q.filter((x) => x !== t); };
  const micro = async () => { for (let i = 0; i < 40; i++) await null; };
  w.run = async (ms) => {
    const end = w.now + ms;
    for (;;) {
      await micro();
      w.q.sort((a, b) => a.at - b.at);
      if (!w.q.length || w.q[0].at > end) break;
      const t = w.q.shift();
      w.now = t.at;
      t.f();
    }
    w.now = end;
    await micro();
  };
  const sleep = (ms) => new Promise((r) => { w.setTimeout(r, ms, true); });
  const view = (d) => ({ id: d.id, rev: d.rev, saveKey: d.key, subject: d.subject, attachments: d.atts.map((x) => ({ ...x })) });
  const put = (d, b) => {
    if (b.rev != null && !(b.rev === d.rev || (b.rev + 1 === d.rev && b.after && b.after === d.key))) throw err('conflict', { draft: view(d) });
    Object.assign(d, { subject: b.subject, key: b.saveKey, rev: d.rev + 1 });
    if (b.attachments) {
      const keep = b.attachments.filter((x) => x.id).map((x) => x.id);
      if (b.attachments.some((x) => x.mediaId === 'bad')) throw err('infected', { rev: d.rev });
      const keys = b.attachments.map((x) => x.key).filter(Boolean);
      const more = b.attachments.filter((x) => x.mediaId && !d.atts.some((y) => y.key === x.key));
      d.atts = d.atts.filter((x) => keep.includes(x.id) || keys.includes(x.key)).concat(more.map((x) => ({ id: ++w.atts, name: x.mediaId, key: x.key })));
    }
    return { draft: view(d) };
  };
  const server = (method, path, b) => {
    if (method === 'PUT') {
      const d = w.drafts.get(Number(path.split('/')[1]));
      if (!d) throw err('not_found');
      return put(d, b);
    }
    const had = [...w.drafts.values()].find((d) => d.client === b.clientKey);
    if (had) return { ...(b.after && b.after === had.key ? put(had, { ...b, rev: had.rev }) : { draft: view(had) }), existing: true };
    if ((b.attachments || []).some((x) => x.mediaId === 'bad')) throw err('infected');
    const d = { id: w.next++, rev: 1, key: b.saveKey, client: b.clientKey, subject: b.subject, atts: (b.attachments || []).map((x) => ({ id: ++w.atts, name: x.mediaId, key: x.key })) };
    w.drafts.set(d.id, d);
    return { draft: view(d) };
  };
  const api = async (method, path, body) => {
    const b = JSON.parse(JSON.stringify(body));
    const h = how(w.n++) || {};
    try {
      await sleep(h.before || 5);
      if (h.lose === 'request') throw err('network');
      const r = server(method, path, b);
      await sleep(h.after || 5);
      if (h.lose === 'answer') throw err('network');
      return r;
    } finally { if (w.dead) await new Promise(() => {}); }
  };
  if (draft.id) w.drafts.set(draft.id, { rev: 1, key: null, atts: [], ...draft });
  w.saver = draftSaver({
    draft: draft.id ? view(w.drafts.get(draft.id)) : { id: null, attachments: [] }, api,
    fields: () => ({ subject: w.text }), key: () => 'k' + ++w.keys,
    setTimeout: (f, ms) => w.setTimeout(f, ms), clearTimeout: w.clearTimeout,
    shown: () => {}, state: (s) => { w.state = s; }, unsaved: (on) => { w.hangs = on; }, failed: (e) => w.said.push(e.code), conflict: (now, e) => w.conflicts.push([now, e.code]),
  });
  w.type = (t) => { w.text = t; w.saver.changed(); };
  w.one = () => { assert.equal(w.drafts.size, 1, 'one draft'); return [...w.drafts.values()][0]; };
  return w;
}

test('a new mail: nothing at the server before something is in it, then one draft; merely typing hangs nothing', async () => {
  const w = world();
  await w.run(60000);
  assert.equal(w.drafts.size, 0);
  w.type('Hallo');
  assert.deepEqual([w.state, w.hangs], ['saving', false]);
  await w.run(1000);
  w.type('Hallo Bernd');
  await w.run(2500);
  assert.deepEqual([w.one().subject, w.n, w.state, w.hangs], ['Hallo Bernd', 1, 'saved', false]);
  w.type('Hallo Bernd!');
  await w.run(2500);
  assert.deepEqual([w.one().subject, w.one().rev, w.n], ['Hallo Bernd!', 2, 2]);
});

test('the answers of the first requests are lost: still one draft, with the last text; it hangs until then', async () => {
  const w = world({ how: (n) => (n < 2 ? { lose: 'answer' } : {}) });
  w.type('Eins');
  await w.run(2100);
  assert.deepEqual([w.state, w.hangs, w.drafts.size], ['unsaved', true, 1]);
  w.type('Zwei');
  await w.run(20000);
  assert.deepEqual([w.one().subject, w.state, w.hangs, w.conflicts.length], ['Zwei', 'saved', false, 0]);
});

test('changed elsewhere: said, and nothing goes out until the person says what counts', async () => {
  const w = world({ draft: { id: 7, subject: 'Alt' } });
  Object.assign(w.drafts.get(7), { subject: 'Vom Handy', rev: 2, key: 'handy' });
  w.type('Von hier');
  await w.run(2100);
  assert.deepEqual([w.conflicts.length, w.conflicts[0][0].subject], [1, 'Vom Handy']);
  w.type('Von hier, weiter');
  await w.run(60000);
  assert.deepEqual([w.one().subject, w.n, w.hangs], ['Vom Handy', 1, true]);
  w.saver.mine(w.conflicts[0][0]);
  await w.run(1000);
  assert.deepEqual([w.one().subject, w.one().rev, w.hangs, w.state], ['Von hier, weiter', 3, false, 'saved']);
});

test('the answer of the first save is lost and another device writes on: asked, that text stays until the person says what counts', async () => {
  for (const close of [false, true]) {
    const w = world({ how: (n) => (n === 0 ? { lose: 'answer' } : {}) });
    w.type('Von hier');
    await w.run(2050);
    Object.assign(w.one(), { subject: 'Vom Handy', rev: 2, key: 'handy' });
    w.type('Von hier, weiter');
    if (close) w.saver.last();
    await w.run(60000);
    assert.deepEqual([w.one().subject, w.conflicts.length, w.conflicts[0] && w.conflicts[0][0].subject, w.hangs, w.state], ['Vom Handy', 1, 'Vom Handy', true, 'unsaved'], 'last(): ' + close);
    await assert.rejects(w.saver.save(true), (e) => e.held === true);
    // thrown away now: the draft is known by its key, and seen as one of somebody else
    w.saver.mine(w.conflicts[0][0]);
    await w.run(1000);
    assert.deepEqual([w.one().subject, w.one().rev, w.hangs, w.state], ['Von hier, weiter', 3, false, 'saved'], 'last(): ' + close);
  }
  const w = world({ how: (n) => (n === 0 ? { lose: 'answer' } : {}) });
  w.type('Von hier');
  await w.run(2050);
  Object.assign(w.one(), { subject: 'Vom Handy', rev: 2, key: 'handy' });
  await w.run(60000);
  const at = await w.saver.drop();
  assert.deepEqual([at.id, typeof at.maybe, w.saver.ours({ id: 1, rev: 2, saveKey: 'handy' })], [null, 'string', false]);
});

test('sent or deleted elsewhere: a draft of its own when the person wants it', async () => {
  const w = world({ draft: { id: 7, subject: 'Alt' } });
  w.drafts.delete(7);
  w.type('Mein Text');
  await w.run(2100);
  assert.deepEqual([w.conflicts.map((x) => x[0]), w.drafts.size], [[null], 0]);
  w.saver.mine(null);
  await w.run(1000);
  assert.equal(w.one().subject, 'Mein Text');
});

test('a refused attachment: said, the text is in, and it is not tried for ever', async () => {
  for (const draft of [{ id: null }, { id: 7, subject: 'Alt' }]) {
    const w = world({ draft });
    w.text = 'Mit Anhang';
    w.saver.attach([{ mediaId: 'gut' }]).catch(() => {});
    await w.run(100);
    w.saver.attach([{ mediaId: 'bad' }]).catch(() => {});
    await w.run(60000);
    assert.deepEqual([w.one().subject, w.one().atts.map((x) => x.name), w.said, w.n <= 4], ['Mit Anhang', ['gut'], ['infected'], true]);
    w.type('Weiter');
    await w.run(5000);
    assert.deepEqual([w.one().subject, w.one().atts.map((x) => x.name), w.state], ['Weiter', ['gut'], 'saved']);
  }
});

test('thrown away while the first request is under way: its draft is known, and nothing more goes out', async () => {
  const w = world({ how: () => ({ before: 500, after: 500 }) });
  w.type('Weg damit');
  await w.run(2100);
  let at = null;
  w.saver.drop().then((x) => { at = x; });
  w.type('noch mehr');
  await w.run(60000);
  assert.deepEqual([at, w.n, w.hangs], [{ id: 1, rev: 1, maybe: null }, 1, false]);
});

test('random runs: in the end the last text, every attachment once, one draft; what another device wrote is never written over unseen', async () => {
  let seed = 1;
  const R = (n) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
  for (let run = 0; run < (Number(process.env.RUNS) || 1500); run++) {
    seed = run + 1;
    let calm = false;
    const w = world({
      draft: R(2) ? { id: null } : { id: 50, subject: 'Anfang' },
      how: () => (calm ? {} : { before: 5 + R(3) * 2000, after: 5 + R(3) * 2000, lose: [null, null, null, 'request', 'answer'][R(5)] }),
    });
    let foreign = null;
    const files = [];
    for (let i = 0; i < 8; i++) {
      const a = R(10);
      if (a < 6) w.type('t' + run + '-' + R(4));
      else if (a === 6) { files.push('m' + i); w.saver.attach([{ mediaId: 'm' + i }]).catch(() => {}); } else if (a === 7) w.saver.save(true).catch(() => {});
      else if (a === 8 && R(3) === 0) { const d = [...w.drafts.values()][0]; if (d) { foreign = 'F' + run; Object.assign(d, { subject: foreign, rev: d.rev + 1, key: 'fremd' }); } } else if (a === 9) w.saver.last();
      await w.run([100, 1000, 2600, 7000][R(4)]);
    }
    calm = true;
    await w.run(200000);
    const what = 'run ' + run;
    if (foreign) { assert.equal([...w.drafts.values()][0].subject, foreign, what); continue; }
    assert.equal(w.conflicts.length, 0, what);
    if (!w.saver.touched()) continue;
    assert.deepEqual([w.one().subject, w.state, w.hangs], [w.text, 'saved', false], what);
    assert.deepEqual(w.one().atts.map((x) => x.name).sort(), [...files].sort(), what + ': every attachment once');
  }
});

test('the page closes: what was typed last goes out, also behind a request under way; nothing older comes over it', async () => {
  for (const draft of [{ id: null }, { id: 50, subject: 'Anfang' }]) {
    for (const first of [{ before: 5, after: 3000 }, { before: 3000, after: 5 }, { before: 3000, lose: 'request' }]) {
      for (const at of [500, 2010, 2100]) {
        const w = world({ draft, how: (n) => (n === 0 && at > 2000 ? first : {}) });
        w.type('Erster');
        await w.run(at);
        w.type('Erster und letzter');
        w.saver.last();
        w.dead = true; // the page is gone: no answer reaches it, no timer of it runs
        await w.run(0);
        w.q = w.q.filter((t) => t.net);
        await w.run(60000);
        assert.equal(w.one().subject, 'Erster und letzter', JSON.stringify([draft.id, first, at]));
      }
    }
  }
});
