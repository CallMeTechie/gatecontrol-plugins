'use strict';

// Die Live-Suche in der Weboberfläche (ui/portal.js, ui/find.js) im kleinen DOM: tippen sucht, das Feld bleibt, die Fundstelle ist
// Text, Esc bringt die Liste von vorher samt Rollposition zurück, der Hinweis beim Anbieter.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, app, ANNA } = require('./helpers');
const ui = require('../server/ui');
const { t } = require('../server/text');
const { createWindow } = require('./fake-dom');

const tick = () => new Promise((r) => setTimeout(r, 3));
async function until(what, fn, n = 2500) { for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); } throw new Error('timed out waiting for ' + what); }
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));

test('tippen sucht, ohne Enter: das Feld bleibt dasselbe, Treffer mit Fundstelle als Text, dann Texte und Anbieter darunter; Esc bringt die Liste zurück', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  const from = { name: 'Tim <b>', address: 'tim@example.com' };
  c.mail.mail('anna@gmx.de', 'INBOX', { from, subject: 'Überweisung <img src=x>', text: 'kurz' });
  c.mail.mail('anna@gmx.de', 'INBOX', { from, subject: 'Hallo', text: `${'Blabla blabla. '.repeat(40)} deine UBERWEISUNG kam an` });
  c.mail.mail('anna@gmx.de', 'INBOX', { from, subject: 'Anderes', text: 'nichts' });
  c.mail.mail('anna@gmx.de', 'INBOX', { from, subject: 'Überweisung alt', text: 'x', date: Date.now() - 600 * 86400000 });
  await c.addGmx(ANNA);
  for (let i = 0; i < 3; i++) await c.tick();
  const calls = [];
  const gc = {
    async call(method, p, body) {
      const [path, qs] = String(p).split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      if (path === 'search') { assert.deepEqual([method, qs], ['POST', undefined], 'never in the address'); calls.push(body); }
      const r = await host.request({ method, path, body: body === undefined ? null : body, query, user: app(ANNA), lang: 'de' });
      if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
      return r.json;
    },
    on() {}, upload: async () => ({}), saveFile: async () => {},
  };
  const f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true }, allowed: true }, t), gc);
  f.window.Uint8Array = Uint8Array;
  f.run();
  try {
    const list = () => f.document.getElementById('mp-list');
    const text = () => textOf(list());
    const input = () => list().all().find((x) => x.localName === 'input' && x.type === 'search');
    await until('the inbox', () => text().includes('Anderes'));
    const field = input();
    field.focus();
    list().querySelector('.mp-items').scrollTop = 77;
    for (const v of ['ub', 'ube', 'uberw']) { field.value = v; field.dispatchEvent({ type: 'input' }); await tick(); }
    await until('the hit', () => text().includes('Überweisung <img src=x>') && !text().includes('Anderes'));
    assert.deepEqual(calls.filter((q) => q.stage === 'quick').map((q) => q.q), ['uberw'], 'one request for three letters');
    assert.equal(calls.some((q) => q.stage === 'far'), false, 'the providers are not asked yet');
    assert.ok(input() === field && f.document.activeElement === field, 'the same field, still in it');
    await until('the later stages', () => text().includes('Überweisung alt'));
    assert.deepEqual([...new Set(calls.map((q) => q.stage))], ['quick', 'text', 'far']);
    const all = text();
    assert.ok(all.indexOf('<img src=x>') < all.indexOf('Im Text der Mail') && all.indexOf('Im Text der Mail') < all.indexOf('Hallo') && all.indexOf('Hallo') < all.indexOf('Beim Mailanbieter gefunden'), all);
    assert.ok(all.includes('deine UBERWEISUNG kam an'), 'the place in the text');
    const hits = list().all().filter((x) => x.localName === 'mark').map(textOf);
    assert.ok(hits.includes('Überw') && hits.includes('UBERW'));
    assert.equal(list().all().some((x) => x.localName === 'img' || x.localName === 'b'), false, 'never HTML');
    // Esc: the list of before
    field.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {} });
    await until('the inbox again', () => text().includes('Anderes'));
    assert.deepEqual([field.value, list().querySelector('.mp-items').scrollTop], ['', 77]);
  } finally { f.stop(); }
}));
