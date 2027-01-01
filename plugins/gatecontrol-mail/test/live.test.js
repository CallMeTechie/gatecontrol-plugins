'use strict';

// Die Live-Suche (server/live.js, server/words.js): GET search?stage=quick|text|far&sid=…
//   * quick nur aus dem eigenen Bestand und schnell, text die Texte dazu, far erst danach die Mailserver
//   * alle Wörter, in beliebiger Reihenfolge, auch das unfertige letzte; Umlaute und Groß/Klein egal
//   * überholte Anfragen enden (409 superseded), je Person läuft eine; die Suche bei den Anbietern ist begrenzt
//   * mit und ohne Volltextindex dieselben Mails; nur die eigenen

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, ANNA, MARC } = require('./helpers');
const words = require('../server/words');
const live = require('../server/live');
const cost = require('../../../tools/testing/sql-cost');

const DAY = 86400000;
let uid = 9000;
async function put(db, f, o) {
  const r = await db.run(`INSERT INTO messages (user_id, account_id, folder_id, uid, date, from_name, from_email, to_json, subject, snippet, unread, flagged, has_att, tab, body_state, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'relevant', ?, ?)`, [f.user_id, f.account_id, f.id, uid++, o.date || Date.now() - uid * 1000, o.fromName || 'Tim', o.from || 'tim@example.com',
    JSON.stringify([{ name: '', email: 'anna@gmx.de' }]), o.subject || '', o.snippet || '', o.unread ? 1 : 0, o.flagged ? 1 : 0, o.att ? 1 : 0, o.text == null ? 'none' : 'stored', Date.now()]);
  const id = Number(r.lastInsertRowid);
  if (o.text != null) await db.run('INSERT INTO bodies (message_id, html, text, bytes, at, used_at) VALUES (?, ?, ?, ?, ?, ?)', [id, null, o.text, o.text.length, Date.now(), Date.now()]);
  return id;
}
const folderOf = async (c, role = 'inbox', email = 'anna@gmx.de') => (await c.db('SELECT f.id, f.account_id, a.user_id FROM folders f JOIN accounts a ON a.id = f.account_id WHERE f.role = ? AND a.email = ?', [role, email]))[0];
const ask = (c, stage, q, extra, user = ANNA) => c.as(user)('GET', 'search', null, { stage, q, sid: 'w1', ...(extra || {}) });
async function find(c, stage, q, extra, user) {
  const r = await ask(c, stage, q, extra, user);
  assert.equal(r.status, 200, `${stage} ${q}: ${JSON.stringify(r.json)}`);
  return r.json;
}
const subj = (r) => r.items.map((m) => m.subject);
const switchOn = (c) => c.admin('PUT', 'admin/settings', { search: { fulltext: true } });

test('Wörter: Umlaute, ae/oe/ue, ß, Groß/Klein, Anführungszeichen; Sonderzeichen sind Text', () => {
  const hit = (q, text) => words.split(q).every((w) => words.regexOf(words.formsOf(w)).test(text));
  for (const q of ['Müller', 'MÜLLER', 'muller', 'mueller', 'müll', 'mu']) assert.ok(hit(q, 'Frau Müller'), q);
  assert.ok(hit('müller', 'joerg.mueller@example.com'));
  assert.ok(!hit('mueller', 'Frau Muller'), 'ein geschriebenes ue ist kein einfaches u');
  assert.ok(hit('strasse', 'Gartenstraße') && hit('straße', 'GARTENSTRASSE'));
  assert.ok(!hit('haus', 'heis hits'));
  assert.deepEqual(words.split('Rechnung  "zwei Worte" rechnung offen"'), ['rechnung', 'zwei worte', 'offen']);
  assert.deepEqual(words.split('„Guten Tag“ x'), ['guten tag', 'x']);
  for (const q of ['a.b', '(x', '[a-z]', 'x*y', '50%', 'a_b', '\\d', '^a', 'a|b', '😀']) { assert.ok(hit(q, `vor ${q} nach`), q); assert.ok(!hit(q, 'zzz'), q); }
  assert.ok(words.phrasesOf(words.formsOf('unausgeglichenauauauauau')[0]).length <= words.PHRASES_MAX);
  assert.equal(words.excerpt(`${'vorher '.repeat(30)}die Überweisung\nkommt ${'danach '.repeat(40)}`, [words.regexOf(words.formsOf('uberw'))]).includes('die Überweisung kommt'), true);
  assert.equal(words.excerpt('nichts', [/x/]), null);
  assert.equal(words.excerpt('die \u202eRech\u200bnung', [/rechnung/i]), 'die Rechnung');
});

for (const index of [false, true]) {
  test(`Stufen ${index ? 'mit' : 'ohne'} Volltextindex: alle Wörter in beliebiger Reihenfolge und verschiedenen Feldern, Filter, nur eigene Mails, Fundstelle`, () => withMail({}, async (host, c) => {
    c.mail.login('anna@gmx.de', 'geheim-123');
    if (index) await switchOn(c);
    await c.addGmx(ANNA);
    await c.addGmx(MARC);
    await c.tick();
    const db = host.gc.db;
    const f = await folderOf(c);
    await put(db, f, { subject: 'Stromrechnung Oktober', fromName: 'Stadtwerke Müller', text: 'Zahlbar bald', unread: true, att: true });
    await put(db, f, { subject: 'Kaffee', fromName: 'Oma', snippet: 'am Sonntag', text: `${'Blabla. '.repeat(60)}Die RECHNUNG von Müller liegt bei. ${'Ende. '.repeat(40)}`, flagged: true });
    await put(db, f, { subject: 'Rechnung <b>fett</b>', text: 'ohne Absender' });
    await put(db, await folderOf(c, 'trash'), { subject: 'Rechnung Müller alt', text: '' });
    await put(db, await folderOf(c, 'inbox', 'marc@gmx.de'), { subject: 'Rechnung Müller Marc', text: 'Rechnung Müller' });
    /** quick, then text when it says so: what the person sees in the end */
    const both = async (q, extra) => { const a = await find(c, 'quick', q, extra); const b = a.more ? await find(c, 'text', q, extra) : { items: [] }; return [...subj(a), ...subj(b).filter((s) => !subj(a).includes(s))].sort(); };
    for (const q of ['müller rechn', 'rechn müller', 'MUELLER rechnung', 'muller rechnung', 'rechnung mü']) assert.deepEqual(await both(q), ['Kaffee', 'Stromrechnung Oktober'], q);
    assert.deepEqual(await both('müller rechn', { unread: '1' }), ['Stromrechnung Oktober']);
    assert.deepEqual(await both('müller rechn', { attachments: '1' }), ['Stromrechnung Oktober']);
    assert.deepEqual(await both('müller rechn', { flagged: '1' }), ['Kaffee']);
    assert.deepEqual(await both('müller rechn', { box: String(f.account_id) }), ['Kaffee', 'Stromrechnung Oktober']);
    assert.deepEqual(await both('"von müller"'), ['Kaffee']);
    assert.deepEqual(await both('zebra'), []);
    const quick = await find(c, 'quick', 'müller rechn');
    assert.deepEqual(subj(quick), index ? ['Stromrechnung Oktober', 'Kaffee'] : ['Stromrechnung Oktober'], 'ohne Index zuerst nur die Felder der Liste');
    if (!index) { assert.equal(quick.more, 'text'); assert.deepEqual(subj(await find(c, 'text', 'müller rechn')), ['Kaffee'], 'nichts doppelt'); }
    const kaffee = [...quick.items, ...(await find(c, 'text', 'müller rechn')).items].find((m) => m.subject === 'Kaffee');
    assert.match(kaffee.hit, /RECHNUNG von Müller/, 'die Stelle im Text');
    assert.equal(quick.items[0].hit, undefined, 'nur wenn die Zeile es nicht selbst zeigt');
    // the keys of the recipients' JSON are no text of the mail
    for (const q of ['email', 'name', 'mail']) assert.deepEqual(subj(await find(c, 'quick', q)), [], q);
    assert.equal((await find(c, 'quick', 'anna@')).items.length, 3, 'the recipient');
    // another person's account, bad input
    assert.equal((await find(c, 'quick', 'rechnung', { box: String((await folderOf(c, 'inbox', 'marc@gmx.de')).account_id) })).items.length, 0);
    for (const bad of [{ q: 'a' }, { q: '' }, { stage: 'x' }, { sid: 'a b' }, { box: 'x' }, { cursor: '!!' }]) assert.equal((await ask(c, 'quick', 'rechnung', bad)).status, 400, JSON.stringify(bad));
    assert.deepEqual(subj(await find(c, 'quick', '""')), []);
    for (const q of ['* OR *', 'a"b', "x' OR 1=1 --", '%%', '__', 'NEAR(a b)', '{subject} : x']) for (const st of ['quick', 'text']) await find(c, st, q);
  }));
}

test('weite Strecken gehen in Schritten: dieselben Mails, in Reihenfolge, ohne Lücke — auch wenn die Zeit zwischendurch um ist', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  await c.tick();
  const f = await folderOf(c);
  const want = { quick: [], text: [] };
  for (let i = 0; i < 260; i++) {
    const kind = i % 3 === 0 ? 'quick' : i % 3 === 1 ? 'text' : null;
    // some at the very same time
    const id = await put(host.gc.db, f, { date: 1700000000000 - Math.floor(i / 4) * 1000, subject: kind === 'quick' ? 'Zebra' : 'x', text: kind ? 'ein Zebra' : 'nichts' });
    if (kind) want[kind].push({ id, date: 1700000000000 - Math.floor(i / 4) * 1000 });
  }
  const old = { ...live.limits };
  try {
    Object.assign(live.limits, { stepHead: 7, stepText: 7 });
    for (const budget of [5000, -1]) for (const stage of ['quick', 'text']) {
      live.limits.budgetMs = budget;
      const got = [];
      let cursor;
      // out of time at once (-1): a page per step, the cursor goes on
      for (let n = 0; n < 60; n++) { const r = await find(c, stage, 'zebra', { cursor }); got.push(...r.items.map((m) => m.id)); cursor = r.next; if (!cursor) break; }
      assert.deepEqual(got, want[stage].sort((a, b) => b.date - a.date || b.id - a.id).map((x) => x.id), stage);
    }
  } finally { Object.assign(live.limits, old); }
}));

test('nur die neueste Anfrage zählt: überholte enden mit superseded, es läuft eine je Person, ein zweites Gerät stört nicht', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  await c.tick();
  const f = await folderOf(c);
  await put(host.gc.db, f, { subject: 'Rechnung' });
  const r = await Promise.all([...['re', 'rec', 'rech', 'rechn', 'rechnu'].map((q) => ask(c, 'quick', q)), ask(c, 'quick', 'rechnung', { sid: 'handy' })]);
  assert.deepEqual(r.map((x) => x.status), [409, 409, 409, 409, 200, 200]);
  assert.ok(r.slice(0, 4).every((x) => x.json.error.code === 'superseded'));
  assert.deepEqual(subj(r[4].json), ['Rechnung']);
  // nothing is left behind
  assert.equal((await ask(c, 'quick', 're')).status, 200);
}));

test('die Anbieter: erst mit der Stufe far, ältere Mail kommt dazu, ein stummes Konto wird genannt, die Zahl der Suchen ist begrenzt', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { address: 'amt@example.com' }, subject: 'Steuer 2023', text: 'Belege vom Amt', date: Date.now() - 600 * DAY });
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { address: 'amt@example.com' }, subject: 'Steuer 2022', text: 'anderes', date: Date.now() - 900 * DAY });
  await c.addGmx(ANNA);
  await c.tick();
  for (const st of ['quick', 'text']) assert.deepEqual(subj(await find(c, st, 'steuer belege')), []);
  assert.equal((await c.db("SELECT COUNT(*) AS n FROM messages WHERE subject LIKE 'Steuer%'"))[0].n, 0, 'nothing was asked there');
  const far = await find(c, 'far', 'belege steuer');
  // its text is not here yet: the server's word counts
  assert.deepEqual([subj(far), far.far], [['Steuer 2023'], 'done']);
  assert.deepEqual(subj(await find(c, 'far', 'steuer', { attachments: '1' })), [], 'the filters hold there too');
  const old = { ...live.limits };
  try {
    const engine = require('../server/engine');
    const real = engine.remoteSearch;
    try {
      engine.remoteSearch = async () => { throw Object.assign(new Error('x'), { code: 'unreachable' }); };
      assert.equal((await find(c, 'far', 'steuer')).far, 'partial');
      live.limits.farMs = 20;
      engine.remoteSearch = () => new Promise((r) => { setTimeout(r, 300, []); });
      assert.equal((await find(c, 'far', 'steuer')).far, 'partial');
      // typed on while the servers are asked: the next folder is not opened any more; the same words again change nothing
      live.limits.farMs = 2000;
      let stale = null;
      engine.remoteSearch = async (gc, a, q) => { await new Promise((r) => { setTimeout(r, 150); }); stale = q.stale(); return []; };
      for (const [next, gone] of [['steuer', false], ['steuerb', true]]) {
        const far1 = ask(c, 'far', 'steuer');
        await new Promise((r) => { setTimeout(r, 40); });
        await find(c, 'quick', next);
        assert.deepEqual([(await far1).status, stale], [gone ? 409 : 200, gone], next);
      }
    } finally { engine.remoteSearch = real; }
    live.limits.farMax = 0;
    const r = await find(c, 'far', 'steuer');
    assert.deepEqual([r.items, r.far], [[], 'limited']);
  } finally { Object.assign(live.limits, old); }
}));

test('ist die Zeit für die Anbieter um, hört die Suche dort auf und gibt das Postfach frei', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { subject: 'Steuer Belege Amt', text: 'x' });
  await c.addGmx(ANNA);
  await c.tick();
  const imap = require('../server/imap');
  const real = imap.searchWords;
  const old = { ...live.limits };
  const folders = [];
  let words = 0;
  try {
    live.limits.farMs = 100;
    // a slow provider: every question takes its time
    imap.searchWords = (s, f, list, q) => {
      folders.push(f.role);
      return real({ open: (...a) => s.open(...a), search: async (x) => { words++; await new Promise((r) => { setTimeout(r, 150); }); return s.search(x); } }, f, list, q);
    };
    const t0 = Date.now();
    assert.equal((await find(c, 'far', 'steuer belege amt')).far, 'partial');
    const id = (await c.list(ANNA, { tab: 'all' })).items[0].id;
    assert.equal((await c.as(ANNA)('POST', 'messages/flags', { ids: [id], flagged: true })).status, 200);
    const ms = Date.now() - t0;
    await new Promise((r) => { setTimeout(r, 500); });
    assert.deepEqual([folders.length, words], [1, 1], `one question, no second word, no second folder (${ms} ms)`);
  } finally { imap.searchWords = real; Object.assign(live.limits, old); }
}));

test('der Server liest beim Tippen keine Texte, und die App erfährt von der Live-Suche', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  await c.tick();
  assert.ok((await c.as(ANNA)('GET', 'me')).json.features.includes('searchLive'));
  const f = await folderOf(c);
  for (let i = 0; i < 30; i++) await put(host.gc.db, f, { subject: 'Hallo', text: 'Rechnung' });
  const rec = await cost.record(() => find(c, 'quick', 'rechnung'));
  assert.equal(rec.count(/JOIN bodies/), 0);
  assert.ok(cost.indexes(rec).includes('messages_user'));
}));

test('POST search: dieselbe Suche, was gesucht wird steht im Body statt in der Adresse', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  await c.tick();
  assert.ok((await c.as(ANNA)('GET', 'me')).json.features.includes('searchPost'));
  const f = await folderOf(c);
  const db = host.gc.db;
  await put(db, f, { subject: "Rechnung von O'Brien" });
  await put(db, f, { subject: 'Angebot' });
  const post = async (b) => { const r = await c.as(ANNA)('POST', 'search', { stage: 'quick', sid: 'w1', ...b }); return [r.status, (r.json.items || []).map((m) => m.subject)]; };
  assert.deepEqual(await post({ q: "o'brien" }), [200, ["Rechnung von O'Brien"]]);
  assert.deepEqual(await post({ f: { words: [['Angebot', 'Rechnung']], from: [] }, box: 'all', unread: false }), [200, (await find(c, 'quick', '', { f: JSON.stringify({ words: [['Angebot', 'Rechnung']], from: [] }) })).items.map((m) => m.subject)]);
  for (const bad of [{}, { q: 'x' }, { q: ['ab'] }, { f: [] }, { f: 7 }]) assert.equal((await post(bad))[0], 400, JSON.stringify(bad));
}));
