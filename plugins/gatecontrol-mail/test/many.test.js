'use strict';

// 1.23.0: changes to very many mails are a job (server/jobs.js): part by part, the answer within GateControl's 30 s with what is done by
// then, the state at GET messages/jobs/<id>; before the background work of the account; Microsoft in batches ($batch: at most 20, 429
// with Retry-After, single failures, lost answers). Nothing counts as done that the server did not take, nothing is done twice, the undo
// is for all of it.

const test = require('node:test');
const assert = require('node:assert/strict');
const graph = require('../server/graph');
const jobs = require('../server/jobs');
const engine = require('../server/engine');
const { withMail, settle, ANNA, MARC, FakeMail, hostError } = require('./helpers');

const USER = 'anna@gmx.de';
const CLIENT = { microsoft: { registration: 'custom', customClientId: '11111111-2222-3333-4444-555555555555' } };
const PKCE = { code: 'CODE-OK', codeVerifier: 'v'.repeat(43), redirectUri: 'msauth://com.gatecontrol.client/abc%3D' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** With changed limits of jobs.js / a recorded sleep of graph.js while fn runs. */
async function withLimits(o, fn) {
  const was = { ...jobs.limits };
  const nap = graph.timing.sleep;
  const waits = [];
  Object.assign(jobs.limits, { pauseMs: 1 }, o);
  graph.timing.sleep = async (ms) => { waits.push(ms); };
  try { return await fn(waits); } finally { Object.assign(jobs.limits, was); graph.timing.sleep = nap; }
}

/** A Microsoft mailbox with `n` mails in the posteingang. w.hook(method, path) → an answer instead of the fake's, or null. */
function outlook(n) {
  const jwt = (c) => `x.${Buffer.from(JSON.stringify(c)).toString('base64url')}.y`;
  const json = (status, body, headers = {}) => ({ status, headers, body: body === null ? '' : JSON.stringify(body) });
  const F = ['inbox', 'sentitems', 'drafts', 'archive', 'junkemail', 'deleteditems'];
  const w = { msgs: new Map(), seq: 0, batches: [], latency: 0, atOnce: 0, most: 0, hook: null, lose: null };
  for (let i = 0; i < n; i++) {
    const id = `g${++w.seq}`;
    w.msgs.set(id, { id, folder: 'F-inbox', internetMessageId: `<m${i}@o>`, conversationId: `c${i}`, subject: `M${i}`, bodyPreview: 'x', from: { emailAddress: { address: 'a@example.com' } }, toRecipients: [],
      receivedDateTime: new Date(Date.now() - (i + 1) * 60000).toISOString(), isRead: false, flag: { flagStatus: 'notFlagged' }, hasAttachments: false });
  }
  w.in = (f) => [...w.msgs.values()].filter((m) => m.folder === f);
  w.fetch = async (url, o) => {
    const u = new URL(url);
    if (u.host === 'login.microsoftonline.com') return json(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 3600, id_token: jwt({ email: 'anna@outlook.com', tid: '9188040d-6c67-4c5b-b112-36a304b66dad', name: 'Anna' }) });
    const p = u.pathname.replace('/v1.0', '');
    const wk = /^\/me\/mailFolders\/(\w+)$/.exec(p);
    if (wk && F.includes(wk[1])) return json(200, { id: `F-${wk[1]}` });
    if (p === '/me/mailFolders') return json(200, { value: F.map((x) => ({ id: `F-${x}`, displayName: x, childFolderCount: 0, totalItemCount: 1, unreadItemCount: 0 })) });
    const l = /^\/me\/mailFolders\/([^/]+)\/messages(\/delta)?$/.exec(p);
    if (l) {
      const mid = /internetMessageId eq '([^']+)'/.exec(u.searchParams.get('$filter') || '');
      const list = w.in(l[1]).filter((m) => !mid || m.internetMessageId === mid[1]);
      return json(200, { value: list, ...(l[2] ? { '@odata.deltaLink': `https://graph.microsoft.com/v1.0${p}?$deltatoken=t` } : {}) });
    }
    const one = /^\/me\/messages\/([^/]+)(?:\/(move|copy))?$/.exec(p);
    if (!one || o.method === 'GET') return json(200, { body: { contentType: 'text', content: 'x' }, internetMessageHeaders: [] });
    w.atOnce++;
    w.most = Math.max(w.most, w.atOnce);
    if (w.latency) await sleep(w.latency);
    w.atOnce--;
    const own = w.hook && w.hook(o.method, one[1], one[2]);
    if (own) return json(own.status, { error: { code: own.code || 'x' } }, own.headers);
    const m = w.msgs.get(one[1]);
    if (!m) return json(404, { error: { code: 'ErrorItemNotFound' } });
    if (one[2]) {
      const id = `g${++w.seq}`;
      if (one[2] === 'move') w.msgs.delete(m.id);
      w.msgs.set(id, { ...m, id, folder: o.json.destinationId });
      return json(201, { id });
    }
    if (o.method === 'DELETE') { w.msgs.delete(m.id); return json(204, null); }
    Object.assign(m, o.json);
    return json(200, { id: m.id });
  };
  // a batch is counted; w.lose: the answer of the next one is lost after it was done ('after') or never reached Microsoft ('before')
  w.fetch.batch = null;
  const inner = w.fetch;
  w.outer = { lost: null };
  w.start = async (c) => {
    const acc = (await c.as(ANNA)('POST', 'accounts/microsoft', PKCE)).json.account;
    await settle(200);
    await c.tick();
    const { ids } = (await c.as(ANNA)('GET', 'messages/ids', null, { box: String(acc.id) })).json;
    assert.equal(ids.length, n);
    return { acc, ids };
  };
  w.inner = inner;
  return w;
}
const withOutlook = (w, fn) => {
  w.fetch.batch = async (url, o) => {
    w.batches.push(o.json.requests);
    if (!w.lose) return null;
    const how = w.lose;
    w.lose = null;
    if (how === 'after') for (const q of o.json.requests) await w.inner(`https://graph.microsoft.com/v1.0${q.url}`, { ...o, method: q.method, json: q.body });
    throw hostError('ERR_TIMEOUT', 'host call timed out');
  };
  return withMail({ fetch: w.fetch, settings: CLIENT }, fn);
};

const post = async (c, p, b) => { const r = await c.as(ANNA)('POST', `messages/${p}`, b); return { status: r.status, ...r.json }; };
/** The job's state until it has ended. */
async function ended(c, id) {
  for (let i = 0; i < 400; i++) {
    const r = (await c.as(ANNA)('GET', `messages/jobs/${id}`)).json;
    if (r.job.state !== 'running') return r;
    await sleep(10);
  }
  throw new Error('the job does not end');
}

test('Microsoft: 130 mails in 7 batches of 20, four at a time; flags, archive, for good alike; one undo for all', () => withLimits({}, async () => {
  const w = outlook(130);
  await withOutlook(w, async (host, c) => {
    const { ids } = await w.start(c);
    const r = await post(c, 'delete', { ids, purge: false });
    assert.deepEqual([r.count, r.ids.length, r.undo.count, r.partial, r.job], [130, 130, 130, undefined, undefined]);
    assert.equal(w.batches.length, 7);
    assert.ok(w.batches.every((b) => b.length <= 20 && b.every((q) => q.headers['Content-Type'] === 'application/json')));
    assert.ok(w.most <= 4);
    assert.equal(w.in('F-deleteditems').length, 130);
    const u = await post(c, 'undo', { token: r.undo.token });
    assert.deepEqual([u.restored, u.failed, w.in('F-inbox').length], [130, 0, 130]);
    assert.equal((await post(c, 'flags', { ids, unread: false })).count, 130);
    assert.ok(w.in('F-inbox').every((m) => m.isRead));
    await post(c, 'delete', { ids, purge: false });
    assert.equal((await post(c, 'delete', { ids, purge: true })).purged.length, 130);
    assert.equal(w.msgs.size, 0);
  });
}));

test('a slow server: the answer comes in time with what is done, the job goes on; the undo is for all; another person sees nothing of it', () => withLimits({ answerMs: 150, quickMs: 40 }, async () => {
  const w = outlook(200);
  await withOutlook(w, async (host, c) => {
    const { ids } = await w.start(c);
    w.latency = 10;
    // an app of before: the count is what is done so far
    const r = await post(c, 'archive', { ids });
    assert.equal(r.job.state, 'running');
    assert.ok(r.count > 0 && r.count < 200 && r.ids.length === r.count, String(r.count));
    assert.equal((await c.as(MARC)('GET', `messages/jobs/${r.job.id}`)).status, 404);
    assert.deepEqual((await c.as(ANNA)('GET', 'messages/jobs')).json.jobs.map((j) => j.id), [r.job.id]);
    const e = await ended(c, r.job.id);
    assert.deepEqual([e.job.state, e.job.total, e.job.done, e.job.failed, e.count, e.undo.count, e.undo.token], ['done', 200, 200, 0, 200, 200, r.undo.token]);
    assert.ok(e.undo.expiresAt > Date.now() + 100000);
    assert.equal(w.in('F-archive').length, 200);
    const u = await post(c, 'undo', { token: r.undo.token, job: true });
    const back = await ended(c, u.job.id);
    assert.deepEqual([back.restored, back.failed, w.in('F-inbox').length], [200, 0, 200]);
    // with `job: true` more than 500 ids are taken, and the state is always there
    w.latency = 0;
    const q = await post(c, 'archive', { ids, job: true });
    assert.equal((await ended(c, q.job.id)).job.done, 200);
  });
}));

test('throttled: single ones are asked again after Retry-After, nothing twice; given up when it does not end', () => withLimits({}, async (waits) => {
  const w = outlook(60);
  await withOutlook(w, async (host, c) => {
    const { ids } = await w.start(c);
    const seen = new Map();
    w.hook = (_m, id) => { const n = (seen.get(id) || 0) + 1; seen.set(id, n); return Number(id.slice(1)) % 3 === 0 && n === 1 ? { status: 429, code: 'ApplicationThrottled', headers: { 'Retry-After': '7' } } : null; };
    const r = await post(c, 'delete', { ids });
    assert.deepEqual([r.count, r.undo.count, w.in('F-deleteditems').length, w.msgs.size], [60, 60, 60, 60]);
    assert.ok(waits.length && waits.every((x) => x === 7000), String(waits));
    await post(c, 'undo', { token: r.undo.token });
    // from the 21st on Microsoft lets nothing through any more
    let n = 0;
    w.hook = () => (++n > 20 ? { status: 429, headers: { 'retry-after': '5' } } : null);
    const p = await post(c, 'delete', { ids });
    assert.deepEqual([p.status, p.count, p.undo.count, p.partial.code, p.partial.ids.length], [200, 20, 20, 'busy', 40]);
    assert.deepEqual([w.in('F-deleteditems').length, w.in('F-inbox').length], [20, 40]);
    w.hook = null;
    assert.equal((await post(c, 'undo', { token: p.undo.token })).restored, 20);
  });
}));

test('single failures stay where they are and are named; a lost answer: looked up, not done twice; a copy is never asked again', () => withLimits({}, async () => {
  const w = outlook(30);
  await withOutlook(w, async (host, c) => {
    const { acc, ids } = await w.start(c);
    const bad = new Set([...w.msgs.keys()].slice(3, 6));
    w.hook = (_m, id) => (bad.has(id) ? { status: 400, code: 'ErrorCorrupt' } : null);
    const r = await post(c, 'delete', { ids });
    assert.deepEqual([r.count, r.partial.ids.length, r.undo.count], [27, 3, 27]);
    assert.ok(r.partial.ids.every((id) => !r.ids.includes(id)));
    assert.deepEqual((await c.list(ANNA, { box: String(acc.id) })).items.map((m) => m.id).sort(), [...r.partial.ids].sort(), 'still in the list');
    w.hook = null;
    await post(c, 'undo', { token: r.undo.token });
    // the first batch was done, its answer never came
    w.lose = 'after';
    const l = await post(c, 'delete', { ids });
    assert.deepEqual([l.count, l.partial, w.in('F-deleteditems').length, w.msgs.size], [30, undefined, 30, 30]);
    assert.equal((await post(c, 'undo', { token: l.undo.token })).restored, 30);
    w.lose = 'before';
    const b = await post(c, 'delete', { ids });
    assert.deepEqual([b.count, w.in('F-deleteditems').length], [30, 30]);
    await post(c, 'undo', { token: b.undo.token });
    const archive = (await c.as(ANNA)('GET', 'folders')).json.accounts[0].folders.find((f) => f.role === 'archive').id;
    w.lose = 'after';
    const k = await post(c, 'copy', { ids, folderId: archive });
    assert.deepEqual([k.count, k.partial.ids.length, w.in('F-archive').length], [10, 20, 30], 'copied once, though 20 answers were lost');
  });
}));

/** Anna's GMX account with `convs` conversations of `per` mails; ops: { move(n) } before each MOVE. */
async function gmx(fn, { convs, per = 1, ops = {} }) {
  // parts of 100 whatever the time (test/sync.test.js has the pace)
  const was = { ...jobs.limits };
  Object.assign(jobs.limits, { first: 100, least: 100, most: 100 });
  const world = new FakeMail();
  const handler = world.handler.bind(world);
  const calls = [];
  world.handler = () => {
    const h = handler();
    const imap = h.imap;
    h.imap = async (...a) => {
      const s = await imap(...a);
      const mv = s.move;
      s.move = async (range, to) => { calls.push(range.length); if (ops.move) await ops.move(calls.length, () => mv(range, to)); return mv(range, to); };
      return s;
    };
    return h;
  };
  await withMail({ world }, async (host, c) => {
    world.login(USER, 'geheim-123');
    const now = Date.now();
    for (let i = 0; i < convs; i++) for (let k = 0; k < per; k++) world.mail(USER, 'INBOX', { from: { name: 'Dienst für Meldungen', address: 'meldung@example.com' }, subject: `[beispiel/projekt] Lauf fehlgeschlagen: Prüfung ${i}`, text: 'Der Lauf ist fehlgeschlagen. '.repeat(8), date: now - (i * 30 + k + 1) * 60000, messageId: `<t${i}-${k}@x>`, inReplyTo: k ? `<t${i}-0@x>` : null });
    const acc = await c.addGmx(ANNA);
    for (let i = 0; i < 30 && (await c.db('SELECT COUNT(*) AS n FROM messages'))[0].n < convs * per; i++) await c.tick();
    const { ids } = (await c.as(ANNA)('GET', 'messages/ids', null, { box: String(acc.id) })).json;
    c.gc = host.gc;
    try { await fn(c, { acc, ids, calls, host, size: (p) => world.box(USER, p).msgs.size, world }); } finally { Object.assign(jobs.limits, { first: was.first, least: was.least, most: was.most }); }
  });
}

test('conversations beyond 2000 mails go along; the answer stays below 1 MB', () => gmx(async (c, { size, calls }) => {
  // one mail of each conversation, as the list shows them
  const ids = (await c.db('SELECT MAX(id) AS id FROM messages GROUP BY thread_id')).map((x) => x.id);
  const r = await post(c, 'delete', { ids, threads: true, job: true });
  const e = await ended(c, r.job.id);
  assert.deepEqual([e.job.done, e.undo.count, size('INBOX'), size('Papierkorb')], [2100, 2100, 0, 2100]);
  assert.ok(JSON.stringify(e).length < 1024 * 1024, String(JSON.stringify(e).length));
  assert.ok(calls.every((n) => n <= 100));
  const u = await post(c, 'undo', { token: e.undo.token, job: true });
  assert.equal((await ended(c, u.job.id)).restored, 2100);
  assert.equal(size('INBOX'), 2100);
}, { convs: 100, per: 21 }));

test('IMAP: a lost connection is tried once more; for good: the rest stays, named, in the list — and can be taken back', () => withLimits({}, async () => {
  let fails = new Set([2]);
  await gmx(async (c, { acc, ids, size }) => {
    const r = await post(c, 'delete', { ids });
    assert.deepEqual([r.count, r.partial, size('Papierkorb')], [300, undefined, 300]);
    await post(c, 'undo', { token: r.undo.token });
    fails = null;
    const p = await post(c, 'archive', { ids });
    assert.deepEqual([p.status, p.count, p.undo.count, p.partial.code, p.partial.ids.length], [200, 100, 100, 'unreachable', 200]);
    assert.deepEqual([size('Archiv'), size('INBOX')], [100, 200]);
    assert.deepEqual((await c.as(ANNA)('GET', 'messages/ids', null, { box: String(acc.id) })).json.ids.sort(), [...p.partial.ids].sort());
  }, { convs: 300, ops: { move: async (n) => { if (fails ? fails.has(n) : n > 8) throw hostError('ERR_MAIL_NET', 'gone'); } } });
}));

test('stopped, and undone while it runs: it ends after its part, what was moved comes back, the rest never went', () => withLimits({ quickMs: 30 }, async () => {
  await gmx(async (c, { ids, size }) => {
    const r = await post(c, 'delete', { ids, job: true });
    assert.equal(r.job.state, 'running');
    await sleep(60);
    const token = (await c.as(ANNA)('GET', `messages/jobs/${r.job.id}`)).json.undo.token;
    const u = await ended(c, (await post(c, 'undo', { token, job: true })).job.id);
    assert.equal(u.failed, 0);
    assert.deepEqual([size('INBOX'), size('Papierkorb')], [500, 0]);
    const s = await post(c, 'archive', { ids, job: true });
    assert.equal((await c.as(ANNA)('POST', `messages/jobs/${s.job.id}/stop`, {})).json.ok, true);
    const e = await ended(c, s.job.id);
    assert.equal(e.job.state, 'stopped');
    assert.deepEqual([e.partial.code, e.job.done + e.job.failed, size('Archiv')], ['stopped', 500, e.job.done]);
  }, { convs: 500, ops: { move: () => sleep(40) } });
}));

test('the background work of the account waits behind the job, other work of the person goes in between', () => gmx(async (c, { ids, calls, acc, host }) => {
  const order = [];
  const [a] = await c.db('SELECT * FROM accounts WHERE id = ?', [acc.id]);
  const p = post(c, 'delete', { ids }).then((r) => { order.push('job'); return r; });
  while (!calls.length) await sleep(2);
  const sync = engine.run(host.gc, a, async () => { order.push('sync'); });
  const mine = engine.run(host.gc, a, async () => { order.push('person'); }, { prio: true });
  await Promise.all([p, sync, mine]);
  assert.equal(order[0], 'person');
  assert.ok(order.includes('sync'));
  assert.equal(calls.length, 3);
  assert.ok(order.indexOf('sync') > order.indexOf('person'));
}, { convs: 300, ops: { move: () => sleep(20) } }));

test('the undo counts what is really back: a mail deleted for good meanwhile is not', () => gmx(async (c, { ids, size, world }) => {
  for (const noUid of [false, true]) {
    world.noUidPlus = noUid;
    const now = (await c.as(ANNA)('GET', 'messages/ids', null, { box: 'all' })).json.ids;
    const r = await post(c, 'delete', { ids: now.slice(0, 5) });
    assert.equal(r.undo.count, 5);
    const box = world.box(USER, 'Papierkorb').msgs;
    for (const uid of [...box.keys()].slice(0, 2)) box.delete(uid);
    const u = await post(c, 'undo', { token: r.undo.token });
    assert.deepEqual([u.restored, u.failed, size('Papierkorb')], [3, 2, 0], `without UIDs: ${noUid}`);
  }
  assert.equal(size('INBOX'), ids.length - 4);
  // purged in an app, then „Rückgängig“ on another device
  world.noUidPlus = false;
  const now = (await c.as(ANNA)('GET', 'messages/ids', null, { box: 'all' })).json.ids.slice(0, 2);
  const d = await post(c, 'delete', { ids: now });
  await post(c, 'delete', { ids: now, purge: true });
  const u = await post(c, 'undo', { token: d.undo.token });
  assert.deepEqual([u.restored || 0, size('Papierkorb')], [0, 0], JSON.stringify(u.error || {}));
  // one the server has lost is not counted among what can be taken back
  const two = (await c.as(ANNA)('GET', 'messages/ids', null, { box: 'all' })).json.ids.slice(0, 2);
  const [{ uid }] = await c.db('SELECT uid FROM messages WHERE id = ?', [two[0]]);
  world.box(USER, 'INBOX').msgs.delete(uid);
  assert.equal((await post(c, 'delete', { ids: two })).undo.count, 1);
}, { convs: 20 }));

test('a server without MOVE: the connection breaks between copy and delete — no second copy; after the delete: done, and back again', () => withLimits({}, async () => {
  let how = 'copied';
  let once = false;
  let w = null;
  await gmx(async (c, { ids, size, world }) => {
    w = world;
    once = true;
    const r = await post(c, 'delete', { ids });
    assert.deepEqual([r.count, r.partial.ids.length, size('INBOX'), size('Papierkorb')], [0, 20, 20, 20], 'copied once, the originals stay and are named');
    world.box(USER, 'Papierkorb').msgs.clear();
    for (const noUid of [false, true]) {
      world.noUidPlus = noUid;
      const now = (await c.as(ANNA)('GET', 'messages/ids', null, { box: 'all' })).json.ids;
      how = 'moved';
      once = true;
      const m = await post(c, 'delete', { ids: now });
      assert.deepEqual([m.count, m.partial, size('INBOX'), size('Papierkorb')], [20, undefined, 0, 20]);
      // the undo breaks between copy and delete: nothing twice, asked again neither
      how = 'copied';
      once = true;
      await post(c, 'undo', { token: m.undo.token });
      await post(c, 'undo', { token: m.undo.token });
      assert.deepEqual([size('INBOX'), size('Papierkorb')], [20, 20]);
      world.box(USER, 'Papierkorb').msgs.clear();
      await c.tick();
      await engine.syncInbox(c.gc, (await c.db('SELECT * FROM accounts'))[0]);
    }
  }, { convs: 20, ops: { move: async (_n, doIt) => {
    if (!once) return;
    once = false;
    const { INBOX, Papierkorb } = Object.fromEntries(['INBOX', 'Papierkorb'].map((k) => [k, w.box(USER, k)]));
    const keep = how === 'copied' ? [new Map(INBOX.msgs), new Map(Papierkorb.msgs)] : null;
    await doIt();
    if (keep) { const [a, b] = keep; for (const [k, v] of a) INBOX.msgs.set(k, v); for (const [k, v] of b) Papierkorb.msgs.set(k, v); }
    throw hostError('ERR_MAIL_NET', 'gone');
  } } });
}));

test('done is only what was done: the trash lost its role meanwhile, another change was faster; at most ten jobs of a person at a time', () => gmx(async (c, { ids, size, calls }) => {
  const a = ids.slice(0, 30);
  await post(c, 'delete', { ids: a });
  const [f] = await c.db("SELECT id FROM folders WHERE role = 'trash'");
  const first = post(c, 'archive', { ids: ids.slice(30) });
  while (calls.length < 2) await sleep(2);
  const gone = post(c, 'delete', { ids: a, purge: true });
  const late = post(c, 'archive', { ids: ids.slice(30) });
  await sleep(5);
  await c.db('UPDATE folders SET role = NULL WHERE id = ?', [f.id]);
  const g = await gone;
  assert.deepEqual([g.count, g.purged, g.partial.code, size('Papierkorb')], [0, [], 'no_trash', 30]);
  assert.equal((await first).count, 30);
  const l = await late;
  assert.deepEqual([l.count, l.skipped.length, l.undo], [0, 30, null]);
  await c.db("UPDATE folders SET role = 'trash' WHERE id = ?", [f.id]);

  // the eleventh is refused, an undo then keeps its token
  const d = await post(c, 'delete', { ids: ids.slice(30, 31) });
  const many = ids.slice(31, 41).map((id) => post(c, 'junk', { ids: [id] }));
  await sleep(10);
  const no = await post(c, 'junk', { ids: [ids[41]] });
  assert.deepEqual([no.status, no.error.code], [429, 'too_many_jobs']);
  assert.match(no.error.hint.de, /Warte/);
  assert.equal((await post(c, 'undo', { token: d.undo.token })).status, 429);
  assert.ok((await Promise.all(many)).every((r) => r.count === 1));
  assert.equal((await post(c, 'undo', { token: d.undo.token })).restored, 1);
}, { convs: 60, ops: { move: () => sleep(40) } }));
