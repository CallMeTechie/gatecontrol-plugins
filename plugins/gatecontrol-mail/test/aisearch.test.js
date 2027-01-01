'use strict';

// „Mit KI“ in der Suche, Stufe 1 (server/aisearch.js): ein Satz wird zu Suchfiltern.
//   * An die KI gehen nur der Satz, das Datum und die Sprache — nie eine Mail, eine Adresse oder ein Kontoname. Die Oberfläche sagt
//     „An die KI ging nur dein Satz, keine Mail“: dieser Test hält fest, dass das stimmt.
//   * Die Antwort wird geprüft, Unbrauchbares fällt weg. Die Suche mit den Filtern läuft ohne KI.
//   * Schalter, ausgenommene Konten, Grenze je Person (auch bei gleichzeitigen Anfragen), Monatslimit.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, ANNA, MARC, hostError } = require('./helpers');
const aisearch = require('../server/aisearch');


const SATZ = 'Rechnung vom Stromanbieter aus dem Sommer mit Anhang';
const GOOD = { words: [{ any: ['Rechnung', 'Abrechnung'] }], from: ['Strom', 'Stadtwerke'], after: '2026-06-01', before: '2026-08-31', attachments: true, unread: false, flagged: false };
const opts = (o = {}) => ({ configured: true, extract: async () => GOOD, ...o });
const ask = (c, q = SATZ, extra = {}, user = ANNA) => c.as(user)('POST', 'search/understand', { q, ...extra });
const today = () => new Date().toISOString().slice(0, 10);

test('an die KI geht nur der Satz: keine Mail, keine Adresse, kein Kontoname, auch nicht nach der Suche mit den Filtern', () => withMail({ ai: opts() }, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { name: 'Stadtwerke Geheimstadt', address: 'service@stadtwerke.example' }, subject: 'Ihre Abrechnung GEHEIMBETREFF', text: 'GEHEIMTEXT '.repeat(100) });
  await c.addGmx(ANNA, { name: 'GEHEIMKONTO' });
  await c.tick();
  await c.admin('PUT', 'admin/settings', { ai: { sort: false } });
  host.aiRequests.length = 0;
  const r = await ask(c, SATZ, { today: today() });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.filters, { words: [['Rechnung', 'Abrechnung']], from: ['Strom', 'Stadtwerke'], after: '2026-06-01', before: '2026-08-31', attachments: true, unread: false, flagged: false });
  const f = JSON.stringify({ words: r.json.filters.words, from: r.json.filters.from });
  for (const stage of ['quick', 'text', 'far']) assert.equal((await c.as(ANNA)('GET', 'search', null, { stage, f })).status, 200);
  assert.equal(host.aiRequests.length, 1, 'one request, the search itself asks nothing');
  const sent = host.aiRequests[0];
  assert.deepEqual(sent.input, [{ type: 'text', label: 'Today', text: today() }, { type: 'text', label: 'Language', text: 'de' }, { type: 'text', label: 'Sentence', text: SATZ }], 'exactly this');
  assert.doesNotMatch(JSON.stringify(sent), /GEHEIM|gmx|stadtwerke\.example|anna/i);
  assert.equal(sent.user, ANNA.id);
}));

test('die Filter in der Suche: eines von mehreren Wörtern genügt, der Absender darf auch im Betreff stehen — mit und ohne Volltextindex', async () => {
  for (const index of [false, true]) {
    await withMail({}, async (host, c) => {
      c.mail.login('anna@gmx.de', 'geheim-123');
      const add = (name, subject, text) => c.mail.mail('anna@gmx.de', 'INBOX', { from: { name, address: 'post@firma.example' }, subject, text });
      add('Stadtwerke Süd', 'Ihre Abrechnung', 'x');
      add('Kundenservice', 'Stromrechnung Juli', 'x');
      add('Maler Kurz', 'Rechnung', 'Streicht auch Strommasten');
      add('Stadtwerke Süd', 'Störung', 'x');
      add('Stadtwerke Süd', 'Hallo', `${'Blabla. '.repeat(60)} Ihre Rechnung`);
      if (index) await c.admin('PUT', 'admin/settings', { search: { fulltext: true } });
      await c.addGmx(ANNA);
      for (let i = 0; i < 3; i++) await c.tick();
      const f = JSON.stringify({ words: [['Rechnung', 'Abrechnung']], from: ['Strom', 'Stadtwerke'] });
      const find = async (stage, x) => { const r = await c.as(ANNA)('GET', 'search', null, { stage, f, ...x }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.items.map((m) => m.subject); };
      assert.deepEqual([...new Set([...await find('quick'), ...await find('text')])].sort(), ['Hallo', 'Ihre Abrechnung', 'Stromrechnung Juli']);
      assert.deepEqual((await find('far')).filter((s) => s === 'Rechnung' || s === 'Störung'), [], 'the sender holds for the servers\' hits too');
      for (const bad of ['x', '[]', '{"words":"a"}', '{"words":[["a",1]]}', '{}', `{"words":${JSON.stringify(Array(9).fill(['ab']))}}`]) assert.equal((await c.as(ANNA)('GET', 'search', null, { stage: 'quick', f: bad })).status, 400, bad);
      // a mark or a period alone is a search too; many spellings stay within a statement
      assert.equal((await c.as(ANNA)('GET', 'search', null, { stage: 'quick', f: '{}', unread: '1' })).status, 200);
      const wide = JSON.stringify({ words: Array(8).fill(0).map((_, i) => Array(8).fill(0).map((__, k) => `äußerungsüberzug${i}${k}`)), from: Array(8).fill(0).map((_, i) => `größe${i}`) });
      for (const stage of ['quick', 'text', 'far']) assert.equal((await c.as(ANNA)('GET', 'search', null, { stage, f: wide, from: 'x', after: '1', before: '9', unread: '1' })).status, 200);
    });
  }
});

test('zwanzig Konten und viele Absenderwörter: jede Stufe bleibt unter den Parametern einer Anweisung, und jeder Treffer der Mailserver kommt an', () => withMail({}, async (host, c) => {
  const first = await c.addGmx(ANNA);
  await c.tick();
  const [f] = await c.db("SELECT * FROM folders WHERE account_id = ? AND role = 'inbox'", [first.id]);
  for (let i = 0; i < 19; i++) await host.gc.db.run('INSERT INTO accounts (id, user_id, provider, email, name, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [first.id + 1000 + i, ANNA.id, 'imap', `a${i}@example.com`, 'x', '#FFFFFF', 1]);
  const ids = [];
  for (let i = 0; i < 70; i++) ids.push(Number((await host.gc.db.run("INSERT INTO messages (user_id, account_id, folder_id, uid, date, from_name, subject, created_at) VALUES (?, ?, ?, ?, ?, 'Größe Süßöl', 'Rechnung', 1)", [ANNA.id, first.id, f.id, 7000 + i, 1000 + i])).lastInsertRowid));
  const engine = require('../server/engine');
  const real = engine.remoteSearch;
  try {
    engine.remoteSearch = async (gc, acc, q) => { if (acc.id === first.id) q.found.push(...ids); return q.found; };
    const q = { f: JSON.stringify({ words: [['Rechnung']], from: ['Größe', 'Süßöl', 'Äußeröß', 'Fußüber', 'Grüßöl', 'Maßüber', 'Straßöl', 'Flüßäu'] }), from: '', after: '1', before: '99999', unread: '1' };
    for (const index of [false, true]) {
      if (index) await c.admin('PUT', 'admin/settings', { search: { fulltext: true } });
      for (const stage of ['quick', 'text', 'far']) {
        const r = await c.as(ANNA)('GET', 'search', null, { stage, ...q });
        assert.equal(r.status, 200, `${stage}: ${JSON.stringify(r.json)}`);
        if (stage === 'far') assert.equal(r.json.items.length, 70);
      }
    }
  } finally { engine.remoteSearch = real; }
}));

test('der neue Schalter: ab Werk an, aber aus, wo die KI in Mail vor dem Update ausgeschaltet war', () => withMail({ ai: opts() }, async (host, c) => {
  const config = require('../server/config');
  await c.addGmx(ANNA);
  const has = async () => (await c.as(ANNA)('GET', 'me')).json.features.includes('aiSearch');
  // the settings as a version before 1.22.0 kept them
  const stored = async (ai) => { await host.gc.storage.set('admin', { ai }); config.reset(); return [(await c.admin('GET', 'admin/settings')).json.settings.ai.search, await has()]; };
  assert.deepEqual(await stored({ bar: false, sort: false, autoFile: true, blockBusiness: false }), [false, false], 'switched off stays off');
  assert.equal((await ask(c)).json.error.code, 'ai_off');
  assert.deepEqual(await stored({ bar: true, sort: true, autoFile: true, blockBusiness: false }), [true, true]);
  assert.deepEqual(await stored({ bar: false, sort: true }), [true, true]);
  // from now on it is the administrator's own choice
  await stored({ bar: false, sort: false });
  await c.admin('PUT', 'admin/settings', { ai: { search: true } });
  config.reset();
  assert.equal(await has(), true);
  assert.equal(host.aiRequests.filter((x) => x.task === 'mail_search').length, 0);
}));

test('die Antwort der KI wird geprüft: Unbrauchbares fällt weg, nichts Brauchbares ist ein eigener Fehler', () => {
  const f = aisearch.filtersOf({ words: [{ any: ['  "Rech\nnung" ', 'RECH NUNG', 'a', 5, 'x'.repeat(41)] }, { any: [] }, null, { any: ['b1'] }, { any: ['b2'] }, { any: ['b3'] }, { any: ['b4'] }], from: 'x', after: '2026-02-30', before: '2026-13-01', attachments: 'ja', unread: 1, flagged: true, sql: 'x' });
  assert.deepEqual(f, { words: [['Rech nung'], ['b1'], ['b2'], ['b3']], from: [], after: null, before: null, attachments: false, unread: false, flagged: true });
  assert.deepEqual([aisearch.filtersOf({ after: '2026-08-01', before: '2026-07-01' }).after, aisearch.filtersOf({ after: '2026-07-01' }).after], [null, '2026-07-01']);
  assert.deepEqual(aisearch.filtersOf(null).words, []);
});

test('Schalter, ausgenommene Konten, kein KI-Dienst: kein „Mit KI“, und die normale Suche geht weiter', () => withMail({ ai: opts() }, async (host, c) => {
  const has = async (user = ANNA) => (await c.as(user)('GET', 'me')).json.features.includes('aiSearch');
  assert.equal(await has(), false, 'no account yet');
  const acc = await c.addGmx(ANNA);
  assert.equal(await has(), true);
  const refused = async (code) => { const r = await ask(c); assert.deepEqual([r.status, r.json.error.code], [409, code]); assert.equal(await has(), false); assert.equal((await c.as(ANNA)('GET', 'search', null, { stage: 'quick', q: 'rechnung' })).status, 200); };
  await c.admin('PUT', 'admin/settings', { ai: { search: false } });
  await refused('ai_off');
  await c.admin('PUT', 'admin/settings', { ai: { search: true, blockBusiness: true } });
  await c.as(ANNA)('PATCH', `accounts/${acc.id}`, { kind: 'business' });
  await refused('ai_off');
  await c.as(ANNA)('PATCH', `accounts/${acc.id}`, { kind: 'personal', ai: false });
  await refused('ai_off');
  await c.as(ANNA)('PATCH', `accounts/${acc.id}`, { ai: true });
  host.ai.configured = false;
  await refused('ai_unavailable');
  assert.equal(host.aiRequests.filter((x) => x.task === 'mail_search').length, 0);
}));

test('Grenzen: je Person, auch bei gleichzeitigen Anfragen; derselbe Satz zugleich nur einmal; Monatslimit; schlechte Eingaben', () => {
  let slow = 0;
  return withMail({ ai: opts({ perHour: 1000, extract: async (r) => { const q = r.input[2].text; if (slow) await new Promise((x) => { setTimeout(x, slow); }); if (q === 'leer bitte') return { words: [], from: [], attachments: false, unread: false, flagged: false }; return GOOD; } }) }, async (host, c) => {
    await c.addGmx(ANNA);
    await c.addGmx(MARC);
    const count = () => host.aiRequests.filter((x) => x.task === 'mail_search').length;
    for (const q of ['', 'ab', 'x'.repeat(301), null, { a: 1 }]) assert.equal((await ask(c, q)).status, 400);
    assert.equal(count(), 0);
    slow = 60;
    const two = await Promise.all([ask(c), ask(c), ask(c, 'etwas anderes')]);
    assert.deepEqual(two.map((r) => r.status), [200, 200, 409]);
    assert.equal(two[2].json.error.code, 'busy');
    assert.equal(count(), 1);
    slow = 0;
    assert.equal((await ask(c, 'leer bitte')).json.error.code, 'nothing_understood');
    const rest = [];
    for (let i = 0; i < 25; i++) rest.push((await ask(c, `Satz Nummer ${i}`)).status);
    assert.deepEqual([rest.filter((s) => s === 200).length, rest.filter((s) => s === 429).length], [aisearch.PER_HOUR - 2, 25 - (aisearch.PER_HOUR - 2)]);
    assert.equal(count(), aisearch.PER_HOUR);
    assert.equal((await ask(c, SATZ, {}, MARC)).status, 200, 'another person has their own');
    host.ai.budgetLeftCents = 0;
    const r = await ask(c, 'noch ein Satz', {}, MARC);
    assert.deepEqual([r.status, r.json.error.code, r.json.error.reason], [409, 'ai_unavailable', 'budget']);
    // a made-up day is not passed on
    host.ai.budgetLeftCents = 100;
    await ask(c, 'mit falschem Tag', { today: '1999-01-01' }, MARC);
    assert.equal(host.aiRequests.at(-1).input[0].text, today());
  });
});

test('wer den Satz bekommt: so genau, wie GateControl es sagt', async () => {
  const of = (status) => aisearch.recipients({ ai: { status } });
  assert.deepEqual(await of(async () => ({ recipients: [{ name: 'Beispiel KI', local: false }, { name: null, local: true }] })), [{ name: 'Beispiel KI', local: false }, { name: null, local: true }]);
  assert.equal(await of(async () => ({ available: true })), null, 'an older GateControl');
  assert.equal(await of(async () => { throw hostError('x'); }), null);
});
