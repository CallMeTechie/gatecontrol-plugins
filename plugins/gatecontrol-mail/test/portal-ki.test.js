'use strict';

// Die KI in der Suche der Weboberfläche (ui/searchai.js) im kleinen DOM. Festgehalten wird:
//   * nichts geht beim Tippen oder mit Enter an die KI, nur mit den beiden Knöpfen; Filter ändern kostet nichts
//   * vor dem Senden steht da, welche Mails an wen gehen; wechselt der Empfänger, geht nichts hinaus
//   * unter jedem Satz der Antwort steht das Zitat mit Name, Adresse und Datum, ohne Zeichen, die die Schreibrichtung umdrehen
//   * Entf auf einem Filter löscht keine Mail
// Dazu was eine Frage gekostet hat (server/aicosts.js): nur gemessene Beträge.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withMail, app, ANNA } = require('./helpers');
const ui = require('../server/ui');
const { t } = require('../server/text');
const { createWindow } = require('./fake-dom');

const tick = () => new Promise((r) => setTimeout(r, 3));
async function until(what, fn, n = 2500) { for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); } throw new Error('timed out waiting for ' + what); }
const TO = [{ name: 'Beispiel-KI', local: false }];
const TURNED = /[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;

const FILTERS = { words: [{ any: ['Vertrag'] }], from: [], attachments: false, unread: false, flagged: false };
const ANSWER = { found: true, answer: [{ text: 'Er endet \u202e2027 <b>bald</b>.', source: 1, quote: 'Mindestlaufzeit 24 Monate' }] };

/** The portal of Anna with three mails; fn(page, host, c). */
const withPortal = (ai, fn) => withMail({ ai: { configured: true, recipients: TO, extract: async (q) => (q.task === 'mail_search' ? FILTERS : ANSWER), ...ai } }, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  const mail = (o) => c.mail.mail('anna@gmx.de', 'INBOX', o);
  mail({ from: { name: 'Deine \u202eknaB', address: 'kunden@internet.example' }, subject: 'Vertrag \u202ekcirt', text: 'Mindestlaufzeit 24 Monate ab 11.03.2025.', date: Date.now() - 86400000 });
  mail({ from: { name: 'Werbung', address: 'news@tarif.example' }, subject: 'Vertrag wechseln', text: 'Jetzt wechseln', date: Date.now() - 2 * 86400000 });
  mail({ from: { name: 'Verein', address: 'info@verein.example' }, subject: 'Sommerfest', text: 'Komm vorbei' });
  await c.admin('PUT', 'admin/settings', { ai: { sort: false } });
  await c.addGmx(ANNA);
  for (let i = 0; i < 3; i++) await c.tick();
  await c.db("UPDATE messages SET tab = CASE WHEN subject = 'Vertrag wechseln' THEN 'other' ELSE 'relevant' END");
  const calls = [];
  const gc = {
    async call(method, p, body) {
      const [route, qs] = String(p).split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      calls.push({ method, path: route, query, body });
      const r = await host.request({ method, path: route, body: body === undefined ? null : body, query, user: app(ANNA), lang: 'de' });
      if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
      return r.json;
    },
    on() {}, upload: async () => ({}), saveFile: async () => {},
  };
  const f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true }, allowed: true }, t), gc);
  f.window.Uint8Array = Uint8Array;
  f.run();
  const $ = (id) => f.document.getElementById(id);
  const page = {
    toast: () => $('mp-toast').textContent,
    calls, list: () => $('mp-list'), read: () => $('mp-read'),
    all: (cls) => [...$('mp-list').querySelectorAll('.' + cls), ...$('mp-read').querySelectorAll('.' + cls)],
    one: (cls) => page.all(cls)[0] || null,
    of: (end) => calls.filter((x) => x.path === end),
    async search(v) {
      const field = $('mp-list').all().find((x) => x.localName === 'input' && x.type === 'search');
      field.value = v;
      field.dispatchEvent({ type: 'input' });
      await until('hits for ' + v, () => page.one('mp-ask-go') || page.list().textContent.includes('Nichts gefunden'));
      return field;
    },
  };
  try {
    await until('the inbox', () => page.list().textContent.includes('Sommerfest'));
    await fn(page, host, c);
  } finally { f.stop(); }
});

test('„Mit KI“: erst der Knopf fragt, hinaus gehen Satz und Datum; Filter ändern fragt nicht noch einmal; Entf nimmt nur den Filter weg', () => withPortal({}, async (p, host) => {
  const field = await p.search('der vertrag vom internet');
  field.dispatchEvent({ type: 'keydown', key: 'Enter' });
  await until('the whole search', () => p.calls.some((x) => x.path === 'search' && x.body.stage === 'far'));
  assert.equal(host.aiRequests.length, 0, 'not while typing, not with Enter');
  p.one('mp-ki-go').click();
  await until('the chip', () => p.one('mp-ki-chip') && p.all('mp-item').length === 2);
  assert.deepEqual(Object.keys(p.of('search/understand')[0].body).sort(), ['q', 'today']);
  assert.match(p.one('mp-ki-card').textContent, /Vertrag.*An Beispiel-KI ging nur dein Satz, keine Mail/);
  const f = () => JSON.parse(JSON.stringify(p.of('search').filter((x) => x.body.f).pop().body.f)); // (this realm's objects)
  assert.deepEqual(f(), { words: [['Vertrag']], from: [] });
  // one chip more, changed by the person
  p.one('mp-ki-add').click();
  p.all('mp-ki-add').find((x) => x.textContent === 'Von').click();
  const input = p.one('mp-ki-edit').querySelector('input');
  input.value = 'Internet, Bank';
  p.one('mp-ki-edit').dispatchEvent({ type: 'keydown', key: 'Enter' });
  await until('the new filter', () => f().from.length === 2);
  assert.equal(p.all('mp-ki-chip').length, 2);
  // a mail is ticked, the delete key pressed on a chip
  await until('hits', () => p.all('mp-cb').length);
  p.all('mp-cb')[0].click();
  p.all('mp-ki-chip')[1].dispatchEvent({ type: 'keydown', key: 'Delete' });
  await until('one filter less', () => p.all('mp-ki-chip').length === 1);
  assert.equal(p.calls.some((x) => /messages\/(delete|move|archive)/.test(x.path)), false);
  assert.equal(host.aiRequests.length, 1);
  // the last one gone: the words as they stand
  p.one('mp-ki-chip').querySelector('.mp-ki-x').click();
  await until('the plain search', () => !p.one('mp-ki-card') && p.of('search').pop().body.q === 'der vertrag vom internet');
}));

test('„Antwort aus den Treffern“: Empfänger und Mails stehen vorher da, Werbung ist abgewählt; unter dem Satz Zitat, Name, Adresse und Datum', () => withPortal({}, async (p, host) => {
  await p.search('vertrag');
  p.one('mp-ask-go').click();
  assert.deepEqual(p.one('mp-ask-list').querySelectorAll('input').map((x) => x.checked), [true, false]);
  assert.match(p.one('mp-ask-warn').textContent, /gehen an Beispiel-KI/);
  assert.doesNotMatch(p.read().textContent, TURNED);
  const send = () => p.one('mp-ask-send');
  assert.equal(send().disabled, true, 'without a question');
  const field = p.one('mp-ask-in');
  field.value = 'Wann endet er?';
  field.dispatchEvent({ type: 'input' });
  field.dispatchEvent({ type: 'keydown', key: 'Enter' });
  assert.equal(send().textContent, '1 Mail senden und fragen');
  await tick();
  assert.equal(host.aiRequests.length, 0);
  // another provider since the page was drawn: nothing goes out, the page says who it is now
  host.ai.recipients = [{ name: 'Andere-KI', local: false }];
  send().click();
  await until('the note', () => p.one('mp-ask-note'));
  assert.equal(host.aiRequests.length, 0);
  assert.match(p.one('mp-ask-note').textContent, /Es wurde nichts gesendet/);
  assert.match(p.one('mp-ask-warn').textContent, /gehen an Andere-KI/);
  send().click();
  const claim = await until('the answer', () => p.one('mp-ask-claim'));
  const body = p.of('search/answer').pop().body;
  assert.deepEqual([body.ids.length, body.to], [1, host.ai.recipients]);
  assert.equal(claim.querySelector('.mp-ask-text').textContent, 'Er endet 2027 <b>bald</b>.');
  assert.match(claim.querySelector('.mp-ask-quote').textContent, /^Mindestlaufzeit 24 Monate/);
  assert.match(claim.querySelector('.mp-ask-by').textContent, /^Deine knaB \(kunden@internet\.example\), \d{1,2}\. \p{L}+ \d{4}$/u);
  assert.match(p.one('mp-ask-careful').textContent, /Die KI kann sich irren/);
  assert.doesNotMatch(p.read().textContent + p.list().textContent, TURNED);
  // other words: a question of their own, also while the old answer is still open
  await p.search('sommerfest');
  await until('the other hit', () => p.list().textContent.includes('Sommerfest') && p.one('mp-ask-go'));
  assert.equal(p.one('mp-ask-go').textContent, 'Antwort aus den Treffern');
  p.one('mp-ask-go').click();
  assert.match(p.one('mp-ask-list').textContent, /Verein/);
  assert.equal(p.one('mp-ask-claim'), null);
}));

test('die KI zu Hause: nirgends ein Anbieter draußen; ausgeschaltet gibt es keinen Knopf', () => withPortal({ recipients: [{ name: null, local: true }] }, async (p, host, c) => {
  await p.search('vertrag');
  p.one('mp-ask-go').click();
  assert.match(p.read().textContent, /Die KI läuft bei dir zu Hause, die Mails bleiben im Haus/);
  assert.doesNotMatch(p.read().textContent, /Anbieter/);
  await c.admin('PUT', 'admin/settings', { ai: { search: false } });
  p.one('mp-ask-in').value = 'Wann endet er?';
  p.one('mp-ask-in').dispatchEvent({ type: 'input' });
  p.one('mp-ask-send').click();
  await until('no button any more', () => !p.one('mp-ask-go') && !p.one('mp-ask-in') && p.one('mp-ki-go').hidden);
  assert.equal(host.aiRequests.length, 0);
  assert.match(p.toast(), /Es wurde nichts gesendet/, 'the question is gone, and why');
}));

test('feste Regel: Zitat, Name und Datum sind nie eingeklappt, gekürzt oder nur beim Überfahren da', () => {
  const css = fs.readFileSync(path.join(__dirname, '../ui/portal.css'), 'utf8');
  const rules = css.match(/[^{}]*\.mp-ask-(?:claims?|text|src|quote|by|careful)\b[^{}]*\{[^}]*\}/g);
  assert.ok(rules.length > 5);
  for (const r of rules) assert.doesNotMatch(r, /display:none|visibility|opacity|ellipsis|line-clamp|max-height|overflow:hidden|nowrap/, r);
  const src = fs.readFileSync(path.join(__dirname, '../ui/searchai.js'), 'utf8');
  for (const s of ['text: upright(s.text)', "class: 'mp-ask-quote', text: upright(s.quote)", 'name: whose(m.from)']) assert.ok(src.includes(s), s);
});

test('Kosten je Frage: erst keine Zahl, dann die gemessene Spanne, bei anderem Modell von vorn — ohne Person, Zeit oder Inhalt', () => {
  const ai = { configured: true, costCents: 1.25, model: 'eins', extract: async () => FILTERS };
  return withMail({ ai }, async (host, c) => {
    await c.addGmx(ANNA);
    const costs = async () => (await c.admin('GET', 'admin/settings')).json.ai.costs;
    const ask = async (q) => { assert.equal((await c.as(ANNA)('POST', 'search/understand', { q })).status, 200); await tick(); };
    assert.deepEqual(await costs(), { search: null, answer: null });
    await ask('rechnung eins');
    host.ai.costCents = 3.4;
    await ask('rechnung zwei');
    assert.deepEqual(await costs(), { search: { n: 2, min: 1.25, max: 3.4 }, answer: null });
    assert.deepEqual(Object.keys((await host.gc.storage.get('aiCosts')).search).sort(), ['cents', 'model']);
    ai.model = 'zwei';
    host.ai.costCents = 0;
    await ask('rechnung drei');
    assert.deepEqual((await costs()).search, { n: 1, min: 0, max: 0 });
  });
});
