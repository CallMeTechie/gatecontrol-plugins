'use strict';

// 1.19.0 — the AI's „Zu tun“ is a suggestion: nothing goes to „Notizen & Aufgaben“ (gatecontrol-notizen) until the person
// takes it over in the mail (POST ai/<id>/todo/<n> { action: 'task' | 'untask' }, the button „Als Aufgabe übernehmen“ in
// the portal, feature todoTasks); advertising and newsletters give no to-dos (List-Unsubscribe, List-Id, Precedence bulk,
// Sonstige by the AI, words of offers in the subject or the to-do); the to-dos made automatically before the update stay
// (migrations/017_todo_taken.sql, notizen.adoptLegacy, todo_taken.auto = 1).

process.env.TZ = 'Europe/Berlin';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withMail, app, ANNA } = require('./helpers');
const { fakeHub, checkItem, pullAll } = require('../../../tools/testing/notizen-hub');
const notizen = require('../server/notizen');
const classify = require('../server/classify');
const ui = require('../server/ui');
const { t } = require('../server/text');
const { createWindow } = require('./fake-dom');

const DAY = 86400000;
const PROMO = 'BLACK26-Rabatt (bis zu 15 %) nur noch bis Montag 23:59 nutzen';

/** The AI: two to-dos for every mail, the third one an offer of a shop. */
function ai() {
  return {
    extract: async (req) => {
      if (req.task === 'mail_sort') return { tab: 'relevant' };
      return {
        summary: null,
        todos: [{ kind: 'deadline', text: 'Unterlagen bis 04.12. schicken', date: '2026-12-04', time: null },
          { kind: 'task', text: 'Termin bestätigen', date: null },
          { kind: 'deadline', text: PROMO, date: '2026-11-30', time: '23:59' }],
        replies: [],
      };
    },
  };
}

async function mails(c, list) {
  c.mail.login('anna@gmx.de', 'geheim-123');
  for (const m of list) c.mail.mail('anna@gmx.de', 'INBOX', { text: 'Hallo, '.repeat(20), ...m });
  const acc = await c.addGmx(ANNA);
  await c.tick();
  const items = (await c.list(ANNA, { tab: 'all' })).items;
  return { acc, by: (subject) => items.find((x) => x.subject === subject) };
}

const todos = (items) => items.filter((x) => x.id.startsWith('todo:'));

test('a suggestion only: nothing in „Notizen & Aufgaben“ until taken over; out again; the feature todoTasks', () => withMail({ ai: ai(), services: [fakeHub()] }, async (host, c) => {
  notizen.source.state.noTimer = true;
  const { by } = await mails(c, [{ from: { name: 'Praxis', address: 'praxis@example.com' }, subject: 'Ihre Unterlagen' }]);
  const m = by('Ihre Unterlagen');
  assert.ok((await c.as(ANNA)('GET', 'me')).json.features.includes('todoTasks'));
  // the apps ask the AI on opening a mail: the to-dos are there — in the mail only
  const r = (await c.as(ANNA)('POST', `ai/${m.id}`)).json;
  assert.deepEqual(r.todos.map((x) => [x.text, x.taken, x.done]), [['Unterlagen bis 04.12. schicken', false, false], ['Termin bestätigen', false, false]], 'the offer of a shop is left out');
  assert.deepEqual(todos((await pullAll(host, ANNA)).items), [], 'nothing taken over: nothing in the overview');
  // „Als Aufgabe übernehmen“
  const took = (await c.as(ANNA)('POST', `ai/${m.id}/todo/0`, { action: 'task' })).json.todo;
  assert.deepEqual([took.text, took.taken, took.done], ['Unterlagen bis 04.12. schicken', true, false]);
  let items = todos((await pullAll(host, ANNA)).items);
  assert.deepEqual(items.map((x) => [x.id, x.title, x.due]), [[`todo:${m.id}:${took.key}`, 'Unterlagen bis 04.12. schicken', '2026-12-04']]);
  for (const x of items) assert.equal(checkItem(x, 'gatecontrol-mail'), null);
  assert.deepEqual((await c.as(ANNA)('GET', `ai/${m.id}`)).json.todos.map((x) => x.taken), [true, false]);
  // ticked off in the hub: done in Mail too; a new AI run keeps both
  await host.callService('todo_complete', { caller: 'gatecontrol-notizen', user: ANNA, payload: { v: 1, id: items[0].id, done: true } });
  await c.as(ANNA)('POST', `ai/${m.id}`, { again: true });
  assert.deepEqual((await c.as(ANNA)('GET', `ai/${m.id}`)).json.todos.map((x) => [x.taken, x.done]), [[true, true], [false, false]]);
  // out again
  assert.equal((await c.as(ANNA)('POST', `ai/${m.id}/todo/0`, { action: 'untask' })).json.todo.taken, false);
  assert.deepEqual(todos((await pullAll(host, ANNA)).items), []);
  // the push: only what was taken over goes out
  await c.as(ANNA)('POST', `ai/${m.id}/todo/1`, { action: 'task' });
  await notizen.source.flush(host.gc, Date.now(), { force: true });
  items = todos((await pullAll(host, ANNA)).items);
  assert.deepEqual(items.map((x) => x.title), ['Termin bestätigen']);
  assert.equal((await c.as(ANNA)('POST', `ai/${m.id}/todo/9`, { action: 'task' })).json.error.code, 'not_found');
}));

test('without the hub: no todoTasks', () => withMail({ ai: ai() }, async (host, c) => {
  await mails(c, []);
  const f = (await c.as(ANNA)('GET', 'me')).json.features;
  assert.ok(f.includes('ai') && !f.includes('todoTasks'));
}));

test('advertising and newsletters give no to-dos: List-Unsubscribe, List-Id, Precedence bulk, words of an offer; the AI is told', () => withMail({ ai: ai(), services: [fakeHub()] }, async (host, c) => {
  notizen.source.state.noTimer = true;
  const { by } = await mails(c, [
    { from: { name: 'Modehaus', address: 'service@mode.example' }, subject: 'Neue Kollektion', headers: { 'list-unsubscribe': '<https://mode.example/abmelden>, <mailto:ab@mode.example>' } },
    { from: { name: 'Verein', address: 'vorstand@verein.example' }, subject: 'Rundbrief', headers: { precedence: 'bulk' } },
    { from: { name: 'Elektromarkt', address: 'kontakt@elektro.example' }, subject: 'Infos', headers: { 'list-id': '<infos.elektro.example>' } },
    { from: { name: 'Outlet', address: 'kontakt@outlet-shop.example' }, subject: 'Black Week: bis zu 15 % Rabatt' },
    { from: { name: 'Tim', address: 'tim@example.com' }, subject: 'Kurze Frage' },
  ]);
  for (const s of ['Neue Kollektion', 'Rundbrief', 'Infos', 'Black Week: bis zu 15 % Rabatt']) {
    const r = (await c.as(ANNA)('POST', `ai/${by(s).id}`)).json;
    assert.equal(r.status, 'done');
    assert.deepEqual(r.todos, [], s);
  }
  // a mail of a person: its own to-dos, never the offer
  assert.deepEqual((await c.as(ANNA)('POST', `ai/${by('Kurze Frage').id}`)).json.todos.map((x) => x.text), ['Unterlagen bis 04.12. schicken', 'Termin bestätigen']);
  assert.match(host.aiRequests.find((x) => x.task === 'mail_assist').instructions, /No todos from advertising/);
  assert.deepEqual(todos((await pullAll(host, ANNA)).items), []);
}));

test('promo / promoText: offers and newsletters — not an invoice with a discount for early payment, not a quote', () => {
  for (const s of [PROMO, 'Fashion Outlet Zweibrücken', 'Sale endet Sonntag', 'Gutscheincode einlösen', 'Black Friday', '-20% auf alles', 'Top Deals der Woche'])
    assert.ok(classify.promoText(s), s);
  for (const s of ['Rechnung bis 28.11. bezahlen', '2 % Skonto bis 10.12.', 'Angebot vom Maler prüfen', 'Elternabend am 3.12.', 'Ideal für dich', 'Zinsen 2-3 % prüfen', 'Termin bestätigen'])
    assert.ok(!classify.promoText(s), s);
  assert.equal(classify.promo({ bulk: 1 }), true);
  assert.equal(classify.promo({ unsub_json: '{"url":"https://x.example"}' }), true);
  assert.equal(classify.promo({ list_id: '<x>' }), true);
  assert.equal(classify.promo({ tab: 'other', tab_by: 'ai', subject: 'Hallo' }), true);
  assert.equal(classify.promo({ tab: 'other', tab_by: 'rule', subject: 'Ihre Rechnung' }), false, 'a no-reply sender sends invoices');
  assert.equal(classify.promo({ tab: 'relevant', tab_by: 'rule', subject: 'Ihre Rechnung' }), false);
});

test('the update: to-dos made automatically before stay in the overview (auto), nothing goes unasked; retention', () => withMail({ ai: ai(), services: [fakeHub()] }, async (host, c) => {
  notizen.source.state.noTimer = true;
  const { by } = await mails(c, [
    { from: { name: 'Shop', address: 'news@shop.example' }, subject: 'Angebote der Woche' },
    { from: { name: 'Tim', address: 'tim@example.com' }, subject: 'Alt' },
  ]);
  const db = host.gc.db;
  const now = Date.now();
  // as 1.18.0 left them: AI results with to-dos (the offer too), nothing taken over
  const old = [{ kind: 'deadline', text: PROMO, date: '2026-11-30', time: '23:59' }, { kind: 'event', text: 'Fashion Outlet Zweibrücken', date: '2026-12-04' }];
  await db.run('INSERT INTO ai_results (message_id, summary, todos_json, replies_json, at) VALUES (?, NULL, ?, \'[]\', ?)', [by('Angebote der Woche').id, JSON.stringify(old), now - DAY]);
  await db.run('INSERT INTO ai_results (message_id, summary, todos_json, replies_json, at) VALUES (?, NULL, ?, \'[]\', ?)', [by('Alt').id, JSON.stringify([{ kind: 'task', text: 'Alte Aufgabe' }]), now - 40 * DAY]);
  // the migration's statement on these mails, then the start
  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '017_todo_taken.sql'), 'utf8');
  await db.exec(sql.slice(sql.indexOf('INSERT INTO todo_legacy')));
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM todo_legacy')).rows[0].n, 2);
  assert.equal(await notizen.adoptLegacy(host.gc), 2);
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM todo_legacy')).rows[0].n, 0);
  const taken = (await db.query('SELECT id, auto FROM todo_taken ORDER BY id')).rows;
  assert.equal(taken.length, 3);
  assert.ok(taken.every((x) => x.auto === 1), 'marked: made automatically');
  // in the overview as before (the one older than 30 days not, as before); in the mail: taken over
  const items = todos((await pullAll(host, ANNA)).items);
  assert.deepEqual(items.map((x) => x.title).sort(), ['Fashion Outlet Zweibrücken', PROMO].sort());
  assert.deepEqual((await c.as(ANNA)('GET', `ai/${by('Angebote der Woche').id}`)).json.todos.map((x) => x.taken), [true, true]);
  // once only
  assert.equal(await notizen.adoptLegacy(host.gc), 0);
  // the person takes one out in the mail
  await c.as(ANNA)('POST', `ai/${by('Angebote der Woche').id}/todo/0`, { action: 'untask' });
  assert.deepEqual(todos((await pullAll(host, ANNA)).items).map((x) => x.title), ['Fashion Outlet Zweibrücken']);
  // retention: made before the update and older than 30 days — gone from the table; one taken over stays
  await notizen.purge(host.gc, now);
  assert.deepEqual((await db.query('SELECT id FROM todo_taken')).rows.map((x) => x.id), [`todo:${by('Angebote der Woche').id}:${notizen.keyOf(old[1])}`]);
  await notizen.purge(host.gc, now + 31 * DAY);
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM todo_taken')).rows[0].n, 0);
}));

test('1.19.1: of the to-dos made automatically, those from advertising go — from todo_taken and the hub; the own and the others stay; once', async () => {
  const hub = fakeHub();
  await withMail({ ai: ai(), services: [hub] }, async (host, c) => {
    notizen.source.state.noTimer = true;
    const { by } = await mails(c, [
      { from: { name: 'Modehaus', address: 'service@mode.example' }, subject: 'Neue Kollektion', headers: { 'list-unsubscribe': '<https://mode.example/abmelden>' } },
      { from: { name: 'Tim', address: 'tim@example.com' }, subject: 'Rückfrage' },
    ]);
    const db = host.gc.db;
    const now = Date.now();
    const news = by('Neue Kollektion');
    const tim = by('Rückfrage');
    // as 1.18.0 left them: the newsletter's to-do sounds harmless, the person's mail has an offer among its to-dos
    const fromNews = [{ kind: 'deadline', text: 'Lieferung am 05.12. annehmen', date: '2026-12-05' }];
    const fromTim = [{ kind: 'deadline', text: PROMO, date: '2026-11-30', time: '23:59' }, { kind: 'deadline', text: 'Rechnung bis 10.12. bezahlen', date: '2026-12-10' },
      { kind: 'task', text: 'Gutschein für Oma einlösen' }];
    const put = (id, list) => db.run('INSERT INTO ai_results (message_id, summary, todos_json, replies_json, at) VALUES (?, NULL, ?, \'[]\', ?)', [id, JSON.stringify(list), now - DAY]);
    await put(news.id, fromNews);
    await put(tim.id, fromTim);
    const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '017_todo_taken.sql'), 'utf8');
    await db.exec(sql.slice(sql.indexOf('INSERT INTO todo_legacy')));
    await host.gc.storage.delete('todo_promo_dropped'); // the start of the test host ran it on empty tables
    assert.equal(await notizen.adoptLegacy(host.gc), 2);
    // the person took the coupon over in the mail themself (auto = 0) — it stays although it sounds like an offer
    await c.as(ANNA)('POST', `ai/${tim.id}/todo/2`, { action: 'task' });
    await notizen.source.flush(host.gc, Date.now(), { force: true });
    const inHub = () => [...hub.items.values()].filter((x) => x.id.startsWith('todo:')).map((x) => x.title).sort();
    assert.deepEqual(inHub(), ['Gutschein für Oma einlösen', 'Lieferung am 05.12. annehmen', 'Rechnung bis 10.12. bezahlen', PROMO].sort());
    // the start of 1.19.1
    assert.equal(await notizen.dropPromo(host.gc), 2);
    assert.deepEqual((await db.query('SELECT id, auto FROM todo_taken ORDER BY id')).rows.map((x) => [x.id, x.auto]).sort(),
      [[`todo:${tim.id}:${notizen.keyOf(fromTim[1])}`, 1], [`todo:${tim.id}:${notizen.keyOf(fromTim[2])}`, 0]].sort());
    const f = await notizen.source.flush(host.gc, Date.now(), { force: true });
    assert.equal(f.removed, 2);
    assert.deepEqual(inHub(), ['Gutschein für Oma einlösen', 'Rechnung bis 10.12. bezahlen']);
    assert.deepEqual(todos((await pullAll(host, ANNA)).items).map((x) => x.title).sort(), ['Gutschein für Oma einlösen', 'Rechnung bis 10.12. bezahlen']);
    // in the mail: a suggestion again (not taken), still there to take over by hand
    assert.deepEqual((await c.as(ANNA)('GET', `ai/${tim.id}`)).json.todos.map((x) => x.taken), [false, true, true]);
    // idempotent and once: a second start removes nothing, not even an automatic one from advertising entered later
    assert.equal(await notizen.dropPromo(host.gc), 0);
    await db.run('INSERT INTO todo_taken (id, user_id, message_id, auto, at) VALUES (?, ?, ?, 1, ?)', [`todo:${news.id}:${notizen.keyOf(fromNews[0])}`, ANNA.id, news.id, now]);
    assert.equal(await notizen.dropPromo(host.gc), 0);
    // while the takeover of the update is not through (todo_legacy), it runs again on the next start
    await db.run('INSERT INTO todo_legacy (message_id, user_id) VALUES (?, ?)', [news.id, ANNA.id]);
    await host.gc.storage.delete('todo_promo_dropped');
    assert.equal(await notizen.dropPromo(host.gc), 1);
    assert.equal(await notizen.dropPromo(host.gc), 0);
    assert.equal(await host.gc.storage.get('todo_promo_dropped'), null);
  });
});

// ─── the portal: „Als Aufgabe übernehmen“ in the dialog of a to-do ─────────────

const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));
const tick = () => new Promise((r) => setTimeout(r, 3));
async function until(what, fn, n = 2500) {
  for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); }
  throw new Error('timed out waiting for ' + what);
}

test('portal: the dialog of a to-do takes it over with one click, and out again', () => withMail({ ai: ai(), services: [fakeHub()], gatecontrol: '1.219.0' }, async (host, c) => {
  notizen.source.state.noTimer = true;
  const { by } = await mails(c, [{ from: { name: 'Praxis', address: 'praxis@example.com' }, subject: 'Ihre Unterlagen' }]);
  const m = by('Ihre Unterlagen');
  await c.as(ANNA)('POST', `ai/${m.id}`);
  const calls = [];
  const gc = {
    async call(method, p, body) {
      const [pth, qs] = String(p).split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      calls.push({ method, path: pth, body: body === undefined ? null : JSON.parse(JSON.stringify(body)) });
      const r = await host.request({ method, path: pth, body: body === undefined ? null : body, query, user: app(ANNA), lang: 'de' });
      if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
      return r.json;
    },
    on() {},
  };
  const f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true }, allowed: true }, t), gc);
  f.window.confirm = () => false; // (what a sandboxed frame answers, without asking)
  f.run();
  const doc = f.document;
  try {
    const item = await until('the mail', () => doc.body.all().find((x) => x.localName === 'button' && x.className.includes('mp-item') && textOf(x).includes('Ihre Unterlagen')));
    item.click();
    const chip = await until('the to-do', () => doc.body.all().find((x) => x.localName === 'button' && x.className === 'mp-chip' && textOf(x).includes('Termin bestätigen')));
    chip.click();
    const take = await until('the button', () => doc.body.all().find((x) => x.localName === 'button' && textOf(x).trim() === 'Als Aufgabe übernehmen'));
    take.click();
    const at = await until('taken over', () => calls.findIndex((x) => x.method === 'POST' && x.path === `ai/${m.id}/todo/1` && x.body && x.body.action === 'task') + 1);
    await until('the to-dos anew', () => calls.slice(at).some((x) => x.method === 'GET' && x.path === `ai/${m.id}`));
    await until('drawn anew', () => !doc.body.all().some((x) => x.id === 'mp-dialog' && textOf(x).includes('Als Aufgabe übernehmen')));
    for (let i = 0; i < 20; i++) await tick();
    await until('in the overview', async () => todos((await pullAll(host, ANNA)).items).length === 1);
    // the dialog again: „Aus den Aufgaben nehmen“
    const chip2 = await until('the to-do again', () => doc.body.all().filter((x) => x.localName === 'button' && x.className === 'mp-chip' && textOf(x).includes('Termin bestätigen')).pop());
    chip2.click();
    const out = await until('the other button', () => doc.body.all().find((x) => x.localName === 'button' && textOf(x).trim() === 'Aus den Aufgaben nehmen'));
    out.click();
    await until('out again', () => calls.some((x) => x.body && x.body.action === 'untask'));
    await until('not in the overview', async () => todos((await pullAll(host, ANNA)).items).length === 0);
  } finally { f.stop(); }
}));
