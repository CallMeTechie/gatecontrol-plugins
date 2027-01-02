'use strict';

// 1.24.1: a folder never hangs — more than 500 changes at once on a server with CONDSTORE (gc.mail refuses more than 500 mails in one
// call), one unusable mail among many, thousands of new ones; the log says what was wrong, without any data. A mail server that refuses
// a move: nothing counts as moved. A slow one: fewer mails per command, and the command may take its time.

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../server/engine');
const jobs = require('../server/jobs');
const { withMail, ANNA, FakeMail, hostError } = require('./helpers');

const USER = 'anna@gmx.de';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Anna's account; change(session, op) wraps what gc.mail gives; fn(c, x) — x.sync(role): that folder synced, x.rows(role): its mails here. */
async function setup(fn, { condstore = true, inbox = 0, change = null } = {}) {
  const world = new FakeMail();
  const handler = world.handler.bind(world);
  if (change) world.handler = () => { const h = handler(); const imap = h.imap; h.imap = async (...a) => change(await imap(...a), world); return h; };
  await withMail({ world }, async (host, c) => {
    world.login(USER, 'geheim-123', { condstore });
    const put = (box, n, name) => { for (let i = 0; i < n; i++) world.mail(USER, box, { subject: `${name} ${i}`, text: 'x', date: Date.now() - (i + 1) * 60000, messageId: `<${name}-${i}@example.com>` }); };
    put('INBOX', inbox, 'Eingang');
    put('Papierkorb', 1, 'Alt');
    await c.addGmx(ANNA);
    for (let i = 0; i < 12 && (await c.db('SELECT COUNT(*) AS n FROM messages'))[0].n < inbox + 1; i++) await c.tick();
    const folder = async (role) => (await c.db('SELECT * FROM folders WHERE role = ?', [role]))[0];
    const account = async () => (await c.db('SELECT * FROM accounts'))[0];
    await fn(c, {
      world, host, put, folder, box: (p) => world.box(USER, p),
      sync: async (role) => engine.syncOne(host.gc, await account(), await folder(role)),
      rows: async (role) => c.db('SELECT * FROM messages WHERE folder_id = ? ORDER BY uid', [(await folder(role)).id]),
      post: async (p, b) => { const r = await c.as(ANNA)('POST', `messages/${p}`, b); return { status: r.status, ...r.json }; },
      ids: async () => (await c.as(ANNA)('GET', 'messages/ids', null, { box: 'all' })).json.ids,
      warned: (re) => host.logs.filter((l) => l.level === 'warn' && re.test(l.message)),
    });
  });
}

test('more than 500 changes at once: new mail and flags come in parts, the folder goes on (CONDSTORE or not)', async () => {
  for (const condstore of [true, false]) {
    await setup(async (c, { put, box, sync, rows, folder, warned }) => {
      put('Papierkorb', 1200, 'Viele');
      await sync('trash');
      assert.equal((await rows('trash')).length, 1201);
      const f = await folder('trash');
      assert.equal(f.uid_next, 1202);
      if (condstore) assert.equal(f.modseq, String(box('Papierkorb').modseq));
      // 700 read and 30 flagged in another program
      let n = 0;
      for (const m of [...box('Papierkorb').msgs.values()].reverse()) { if (n >= 700) break; m.flags.push('\\Seen'); if (n < 30) m.flags.push('\\Flagged'); if (condstore) m.modseq = ++box('Papierkorb').modseq; n++; }
      await sync('trash');
      const now = await rows('trash');
      // without CONDSTORE the newest 500 are looked at
      assert.deepEqual([now.filter((m) => !m.unread).length, now.filter((m) => m.flagged).length, now.length], [condstore ? 700 : 500, 30, 1201]);
      assert.equal(warned(/folder sync failed/).length, 0);
    }, { condstore });
  }
});

test('a mail of another age that changed on the server makes no empty mail here', () => setup(async (c, { box, sync, rows }) => {
  const b = box('Papierkorb');
  const [m] = await rows('trash');
  await c.db('DELETE FROM messages WHERE id = ?', [m.id]);
  b.msgs.get(m.uid).modseq = ++b.modseq;
  await sync('trash');
  assert.equal((await rows('trash')).length, 0);
}));

test('one unusable mail among 600: the others come, the log says what was wrong without its data, and it is not asked for again', async () => {
  let asked = 0;
  await setup(async (c, { put, box, sync, rows, warned, folder }) => {
    put('Papierkorb', 600, 'Viele');
    box('Papierkorb').msgs.get(77).bad = true;            // gc.mail or the server refuses it
    box('Papierkorb').msgs.get(300).envelope = null;      // … or it comes without what every mail has
    Object.defineProperty(box('Papierkorb').msgs.get(301), 'headers', { enumerable: true, get() { return { get list() { return 1; } }; } });
    await sync('trash');
    const got = await rows('trash');
    assert.ok(got.length >= 599 && !got.some((m) => m.uid === 77), String(got.length));
    const w = warned(/mails left out of a folder/);
    assert.equal(w.length, 1);
    assert.match(w[0].message, /folder \d+ \(trash\) 1 ERR_INVALID: invalid uid/);
    assert.ok(!/Viele|example|anna/i.test(w[0].message));
    const before = asked;
    await sync('trash');
    assert.equal(asked, before);
    assert.equal((await folder('trash')).uid_next, 602);
  }, { change: (s, world) => {
    const f = s.fetch;
    s.fetch = async (range, o) => {
      const list = await f(range, o);
      if (o.envelope && list.some((x) => (world.box(USER, 'Papierkorb').msgs.get(x.uid) || {}).bad && x.envelope && /Viele/.test(x.envelope.subject))) { asked++; throw hostError('ERR_INVALID', 'invalid uid'); }
      return list;
    };
    return s;
  } });
});

test('every mail refused: not the mails’ fault — the folder fails with the reason, nothing is skipped', async () => {
  let all = false;
  await setup(async (c, { put, sync, folder }) => {
    put('Papierkorb', 60, 'Viele');
    all = true;
    const was = (await folder('trash')).uid_next;
    await assert.rejects(sync('trash'));
    assert.equal((await folder('trash')).uid_next, was);
    all = false;
    await sync('trash');
    assert.equal((await folder('trash')).uid_next, 62);
  }, { change: (s) => { const f = s.fetch; s.fetch = async (r, o) => { if (all && o.envelope) throw hostError('ERR_INVALID', 'invalid range'); return f(r, o); }; return s; } });
});

test('the server refuses the move (a full mailbox): nothing counts as moved, the mails stay in the list and are named; delete for good and undo alike', async () => {
  let no = false;
  await setup(async (c, { post, ids, box, warned }) => {
    const all = await ids();
    no = true;
    for (const [p, b] of [['delete', { ids: all }], ['archive', { ids: all }]]) {
      const r = await post(p, b);
      assert.deepEqual([r.status, r.count, r.partial.code, r.partial.ids.length, r.undo], [200, 0, 'refused', 30, null], p);
    }
    assert.deepEqual([(await ids()).length, box('INBOX').msgs.size], [30, 30]);
    assert.match(warned(/mail change incomplete/)[0].message, /delete: 0 done, 30 not refused/);
    no = false;
    const d = await post('delete', { ids: all });
    assert.equal(d.count, 30);
    no = true;
    assert.deepEqual([(await post('undo', { token: d.undo.token })).restored, box('Papierkorb').msgs.size], [0, 31]);
    const g = await post('delete', { ids: all, purge: true });
    assert.deepEqual([g.count, g.purged, g.partial.code, box('Papierkorb').msgs.size], [0, [], 'refused', 31]);
  }, { inbox: 30, change: (s) => {
    const { move, expunge } = s;
    s.move = async (...a) => (no ? { uidMap: null } : move(...a));
    s.expunge = async (...a) => (no ? false : expunge(...a));
    return s;
  } });
});

test('a slow server: fewer mails per command as it needs more time, more again when it is quick; a move may take longer than other commands', async () => {
  const was = { ...jobs.limits };
  const ms = { callMs: engine.limits.callMs, moveMs: engine.limits.moveMs };
  let each = 4;
  const sizes = [];
  try {
    await setup(async (c, { post, ids, box, world }) => {
      Object.assign(jobs.limits, { partMs: 60 });
      engine.limits.callMs = 60;
      const all = await ids();
      const r = await post('delete', { ids: all.slice(0, 150) });
      assert.deepEqual([r.count, r.partial], [150, undefined]);
      assert.equal(sizes[0], 25, 'takes 100 ms, more than callMs');
      assert.ok(sizes.slice(1, -1).every((n) => n >= 5 && n <= 16), String(sizes));
      each = 0;
      jobs.limits.partMs = 20000;
      sizes.length = 0;
      await post('delete', { ids: all.slice(150) });
      assert.ok(Math.max(...sizes) > 30, String(sizes));
      assert.equal(box('INBOX').msgs.size, 0);
      assert.ok(world);
      engine.limits.callMs = ms.callMs;
    }, { inbox: 290, change: (s) => { const { move } = s; s.move = async (range, to) => { sizes.push(range.length); await sleep(each * range.length); return move(range, to); }; return s; } });
  } finally { Object.assign(jobs.limits, was); Object.assign(engine.limits, ms); }
});

test('uids of ten digits: the checks after a broken connection and for the undo keep to gc.mail’s limits', async () => {
  let cut = true;
  const was = jobs.limits.first;
  jobs.limits.first = 200;
  try {
    await setup(async (c, { post, ids, box, put, sync }) => {
      box('INBOX').uidNext = 4000000000;
      box('Papierkorb').uidNext = 4100000000;
      put('INBOX', 190, 'Hoch');
      await sync('inbox');
      const all = await ids();
      const r = await post('delete', { ids: all });
      assert.deepEqual([r.count, r.partial, box('INBOX').msgs.size], [190, undefined, 0]);
      assert.equal((await post('undo', { token: r.undo.token })).restored, 190);
    }, { change: (s) => { const { move } = s; s.move = async (...a) => { const r = await move(...a); if (cut) { cut = false; throw hostError('ERR_MAIL_NET', 'gone'); } return r; }; return s; } });
  } finally { jobs.limits.first = was; }
});

const imap = require('../server/imap');
/** The clock of the sync `ms` ahead while fn runs. */
async function later(ms, fn) { const was = imap.clock.now; imap.clock.now = () => was() + ms; try { return await fn(); } finally { imap.clock.now = was; } }

test('a server that refuses for a while: no mail is left out for that, the others come, the next sync brings the rest; only after four tries over half an hour one is', async () => {
  let left = 0;
  let never = 0;
  const no = () => Object.assign(hostError('ERR_MAIL_PROTOCOL', 'NO'), { serverText: '[UNAVAILABLE] Ordner von anna@gmx.de' });
  await setup(async (c, { put, sync, rows, folder, warned, box }) => {
    for (const [n, k] of [[1, 1], [10, 9], [700, 3]]) {
      const had = (await rows('trash')).length;
      put('Papierkorb', n, `Neu${n}`);
      left = k;
      await sync('trash').catch(() => {});
      left = 0;
      await sync('trash');
      assert.equal((await rows('trash')).length - had, n, `${n} new, refused ${k} times`);
      assert.equal((await folder('trash')).uid_next, box('Papierkorb').uidNext);
    }
    // flags: refused once, the changes come with the next sync
    for (const m of box('Papierkorb').msgs.values()) { m.flags.push('\\Seen'); m.modseq = ++box('Papierkorb').modseq; }
    left = 30;
    await sync('trash').catch(() => {});
    left = 0;
    await sync('trash');
    assert.equal((await rows('trash')).filter((m) => m.unread).length, 0);

    // one that never can be read, newer ones behind it
    const had = (await rows('trash')).length;
    never = box('Papierkorb').uidNext;
    put('Papierkorb', 3, 'Nie');
    await sync('trash');
    assert.deepEqual([(await rows('trash')).length - had, (await folder('trash')).uid_next], [2, never]);
    for (let i = 0; i < 5; i++) await sync('trash');
    assert.equal(warned(/left out/).length, 0, 'many tries at once are no reason');
    await later(31 * 60000, () => sync('trash'));
    assert.deepEqual([(await rows('trash')).length - had, (await folder('trash')).uid_next, warned(/mails left out/).length], [2, never + 3, 1]);
    for (const l of warned(/mails (left out|of a folder)/)) assert.ok(!/anna|UNAVAILABLE|Ordner/.test(l.message), l.message);
  }, { change: (s) => {
    const f = s.fetch;
    s.fetch = async (r, o) => { const list = await f(r, o); if ((left > 0 && left--) || (never && o.envelope && list.some((x) => x.uid === never))) throw no(); return list; };
    return s;
  } });
});

test('the first sync, a mail refused for a while: it comes with the next one', async () => {
  let no = 260;
  await setup(async (c, { rows, sync, folder }) => {
    no = 0;
    await sync('inbox');
    await sync('inbox');
    assert.equal((await rows('inbox')).length, 400);
    assert.equal((await folder('inbox')).low_uid, 0);
  }, { inbox: 400, change: (s) => { const f = s.fetch; s.fetch = async (r, o) => { const list = await f(r, o); if (no && o.envelope && list.some((x) => x.uid === no)) throw hostError('ERR_MAIL_PROTOCOL', 'NO'); return list; }; return s; } });
});

test('the server refuses the search (gc.mail: nothing found): no mail goes here, none is skipped, no move counts', async () => {
  let off = false;
  let move = false;
  await setup(async (c, { put, sync, rows, folder, post, box, ids }) => {
    put('Papierkorb', 20, 'Da');
    await sync('trash');
    put('Papierkorb', 3, 'Neu');
    const f = await folder('trash');
    off = true;
    await assert.rejects(sync('trash'));
    assert.deepEqual([(await rows('trash')).length, (await folder('trash')).uid_next], [21, f.uid_next]);
    move = true;
    const all = await ids();
    const r = await post('delete', { ids: all });
    assert.deepEqual([r.count, r.partial.ids.length, box('INBOX').msgs.size, (await ids()).length], [0, 5, 5, 5]);
    off = false;
    move = false;
    await sync('trash');
    assert.equal((await rows('trash')).length, 24);
    // really emptied elsewhere
    box('Papierkorb').msgs.clear();
    await sync('trash');
    assert.equal((await rows('trash')).length, 0);
  }, { inbox: 5, change: (s) => { const { search, move: mv } = s; s.search = async (q) => (off ? [] : search(q)); s.move = async (...a) => (move ? { uidMap: null } : mv(...a)); return s; } });
});
