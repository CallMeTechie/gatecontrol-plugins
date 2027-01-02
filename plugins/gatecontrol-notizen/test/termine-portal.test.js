'use strict';

// 1.9.0 — „Termin“ in the portal tab (ui/portal.js) in a small DOM (fake-dom.js) against the plugin with a stand-in of
// Mail: the switch „Aufgabe | Termin“ of the quick entry, the question „Als Termin anlegen?“ (never switched by itself),
// the chips of an event (day, time, the place from „im …“ or offered from the title, the calendar, the reminder), Enter
// saves it in the calendar; without a calendar the reason and „Als Aufgabe mit Datum speichern“; the rows of events on
// „Mein Tag“ (no check box, a tap opens the event in Mail) and „Termine aus dem Kalender“ in the settings.

const test = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../server/ui');
const { createWindow } = require('./fake-dom');
const { withHost, fakeSource, ANNA, clock, T0, PLUGINS } = require('./helpers');
const { MAIL, eventItem, fakeMail } = require('./termine-helpers');

const tick = () => new Promise((r) => setTimeout(r, 3));
async function until(what, fn, n = 2000) {
  for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); }
  throw new Error('timed out waiting for ' + what);
}
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));

function portal(host, user) {
  const calls = [];
  const opened = [];
  const told = [];
  const net = { before: null, after: null };
  const gc = {
    async call(method, p, body) {
      const [pth, qs] = String(p).split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      calls.push({ method, path: pth, query, body: body === undefined ? null : JSON.parse(JSON.stringify(body)) });
      if (net.before) await net.before(method, pth);
      const r = await host.request({ method, path: pth, body: body === undefined ? null : body, query, user: { ...user, portal: true, loggedIn: true }, lang: 'de' });
      if (net.after) await net.after(method, pth);
      if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
      return r.json;
    },
    unsaved: (x) => told.push(x),
    on() {},
    upload: async () => ({ mediaId: 'x' }),
    keys: { get: async () => null, put: async () => true },
    openPortal: async (o) => { opened.push(o); return { ok: true }; },
  };
  const f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: user.id, loggedIn: true } }), gc);
  f.window.navigator = { userAgent: 'test' };
  f.window.document.createElement('template');
  f.run();
  const doc = f.document;
  const all = () => doc.body.all();
  const byText = (tag, text, root) => (root || doc.body).all().filter((x) => x.localName === tag && textOf(x).trim() === text).pop();
  const quick = () => doc.getElementById('na-quick');
  const box = () => quick().parentNode.parentNode;
  const type = (v) => { quick().value = v; quick().dispatchEvent({ type: 'input' }); };
  return { f, doc, calls, opened, told, net, all, byText, quick, box, type, chips: () => textOf(box()), text: (id) => textOf(doc.getElementById(id)), stop: () => f.stop() };
}
const sourcesWith = (mail) => PLUGINS.map((p) => (p === MAIL && mail ? mail : fakeSource(p)));

test('portal: the quick entry as „Termin“ — the question, the chips, the place, the calendar, the reminder; Enter saves it in the calendar', async () => {
  const { m, source } = fakeMail();
  const h = await withHost({ sources: sourcesWith(source) });
  let p;
  try {
    p = portal(h.host, ANNA);
    await until('the page', () => p.quick());
    // nothing typed: no switch (the head stays as it was)
    assert.doesNotMatch(p.chips(), /Termin/);
    // a date and a time: the page asks — and stays a task until the person says so
    p.type('Freitag 4. Dezember 14 Uhr Fashion Outlet Zweibrücken');
    assert.match(p.chips(), /Das sieht wie ein Termin aus/);
    assert.match(p.chips(), /Erinnerung 14:00/, 'still the chips of a task');
    assert.equal(p.byText('button', 'Aufgabe', p.box()).getAttribute('aria-pressed'), 'true');
    p.byText('button', 'Als Termin anlegen', p.box()).click();
    await until('the calendars', () => /Kalender: Privat/.test(p.chips()));
    assert.equal(p.byText('button', 'Termin', p.box()).getAttribute('aria-pressed'), 'true');
    assert.match(p.chips(), /Fr\. 4\. Dez\./);
    assert.match(p.chips(), /14:00–15:00/);
    assert.match(p.chips(), /Ort: Fashion Outlet Zweibrücken\?/, 'the title offered as the place');
    assert.match(p.chips(), /15 Min\. vorher/);
    assert.match(p.chips(), /Titel: „Fashion Outlet Zweibrücken“/);
    assert.doesNotMatch(p.chips(), /Das sieht wie ein Termin aus|Erinnerung 14:00/);
    // one tap takes the title as the place; the chip opens the text field („Ort des Termins“)
    p.byText('button', 'Ort: Fashion Outlet Zweibrücken?', p.box()).click();
    assert.match(p.chips(), /Ort: Fashion Outlet Zweibrücken(?!\?)/);
    p.byText('button', 'Ort: Fashion Outlet Zweibrücken', p.box()).click();
    await until('the dialog', () => /Ort des Termins/.test(p.text('na-dialog')) && /keine Standort-Abfrage/.test(p.text('na-dialog')));
    const f = p.all().find((x) => x.localName === 'input' && x.getAttribute('aria-label') === 'Ort oder Adresse');
    assert.equal(f.value, 'Fashion Outlet Zweibrücken');
    f.value = 'Outlet, Halle 2';
    p.byText('button', 'Übernehmen').click();
    assert.match(p.chips(), /Ort: Outlet, Halle 2/);
    // another calendar, another reminder
    p.byText('button', 'Kalender: Privat', p.box()).click();
    await until('the menu', () => /Firma/.test(p.text('na-pop')) && !/Feiertage|Aufgaben|Familie/.test(p.text('na-pop')));
    p.byText('button', 'Firma').click();
    assert.match(p.chips(), /Kalender: Firma/);
    p.byText('button', '15 Min. vorher', p.box()).click();
    await until('the menu', () => /Wie im Kalender eingestellt/.test(p.text('na-pop')) && /Keine Erinnerung/.test(p.text('na-pop')));
    p.byText('button', '1 Stunde vorher').click();
    assert.match(p.chips(), /1 Stunde vorher/);
    // „Mehr Angaben …“: Mail's own form of a new event, filled in with all of it (nothing saved here)
    p.byText('button', 'Mehr Angaben …', p.box()).click();
    assert.deepEqual(JSON.parse(JSON.stringify(p.opened.at(-1))), { plugin: MAIL, query: { open: 'event/new', title: 'Fashion Outlet Zweibrücken', date: '2026-12-04', time: '14:00-15:00', loc: 'Outlet, Halle 2', cal: '8', rem: '60' } });
    assert.equal(m.events.size, 0);
    // Enter: one event in Mail, nothing in the task list
    p.quick().dispatchEvent({ type: 'keydown', key: 'Enter' });
    await until('saved', () => m.events.size === 1 && p.quick().value === '');
    const ev = [...m.events.values()][0];
    assert.deepEqual([ev.title, ev.allDay, ev.start, ev.end - ev.start, ev.location, ev.calendarId, ev.reminder], ['Fashion Outlet Zweibrücken', false, Date.parse('2026-12-04T13:00:00Z'), 3600000, 'Outlet, Halle 2', 8, 60]);
    assert.match(ev.key, /^event:[0-9a-f-]{8,}/);
    assert.equal(p.calls.filter((c) => c.method === 'POST' && c.path === 'tasks').length, 0);
    assert.match(p.text('na-toast'), /Termin gespeichert/);
    // no time, a place word: all day, the place out of the title, the all-day reminder of the calendar — the default calendar is not sent
    p.type('Freitag 4. Dezember Einkaufen im Fashion Outlet Zweibrücken');
    p.byText('button', 'Termin', p.box()).click();
    assert.match(p.chips(), /Ganztägig/);
    assert.match(p.chips(), /Ort: Fashion Outlet Zweibrücken(?!\?)/);
    assert.match(p.chips(), /Vortag, 18 Uhr/);
    assert.match(p.chips(), /Titel: „Einkaufen“/);
    p.byText('button', 'Mehr Angaben …', p.box()).click();
    assert.deepEqual(JSON.parse(JSON.stringify(p.opened.at(-1).query)), { open: 'event/new', title: 'Einkaufen', date: '2026-12-04', loc: 'Fashion Outlet Zweibrücken', cal: '7', rem: '360' });
    p.quick().dispatchEvent({ type: 'keydown', key: 'Enter' });
    await until('saved', () => m.events.size === 2);
    const b = m.calls.filter((c) => c.name === 'calendar_add').at(-1).payload;
    assert.deepEqual([b.title, b.allDay, b.startsAt, b.location, 'calendarId' in b, 'reminder' in b], ['Einkaufen', true, '2026-12-04', 'Fashion Outlet Zweibrücken', false, false]);
    // „Aufgabe lassen“: no more question for this line, Enter makes the task
    p.type('morgen 9 Uhr Reifen wechseln');
    p.byText('button', 'Aufgabe lassen', p.box()).click();
    assert.doesNotMatch(p.chips(), /Das sieht wie ein Termin aus/);
    p.quick().dispatchEvent({ type: 'keydown', key: 'Enter' });
    await until('the task', () => p.calls.some((c) => c.method === 'POST' && c.path === 'tasks' && c.body.text === 'morgen 9 Uhr Reifen wechseln'));
    assert.equal(m.events.size, 2);
    // a line without a date is no question
    p.type('Milch kaufen');
    assert.doesNotMatch(p.chips(), /Das sieht wie ein Termin aus/);
    assert.match(p.chips(), /Aufgabe/);
  } finally { if (p) p.stop(); await h.close(); clock.set(T0); }
});

test('portal: „Termin“ without a calendar — the switch stays, the reason, „Als Aufgabe mit Datum speichern“', async () => {
  // no Mail with the calendar services at all
  let h = await withHost({});
  let p;
  try {
    p = portal(h.host, ANNA);
    await until('the page', () => p.quick());
    p.type('Freitag 4. Dezember 14 Uhr Fashion Outlet Zweibrücken');
    p.byText('button', 'Termin', p.box()).click();
    await until('the note', () => /Kein Kalender vorhanden/.test(p.chips()));
    assert.match(p.chips(), /Termine brauchen den Kalender aus dem Plugin „Mail“/);
    // Enter does nothing here; the button makes the task with its date and time
    p.quick().dispatchEvent({ type: 'keydown', key: 'Enter' });
    await tick();
    assert.equal(p.calls.filter((c) => c.method === 'POST' && (c.path === 'tasks' || c.path === 'events')).length, 0);
    p.byText('button', 'Als Aufgabe mit Datum speichern', p.box()).click();
    const find = async () => (await h.ok(ANNA, 'GET', 'views/planned')).sections.flatMap((s) => s.items).find((x) => x.title === 'Fashion Outlet Zweibrücken');
    const t = await until('the task', find);
    assert.deepEqual([t.type, t.due], ['task', { date: '2026-12-04', time: '14:00' }]);
  } finally { if (p) p.stop(); await h.close(); clock.set(T0); }
  // Mail is there, but the calendar is off for the person
  const { m, source } = fakeMail();
  m.reason = 'not_allowed';
  h = await withHost({ sources: sourcesWith(source) });
  try {
    p = portal(h.host, ANNA);
    await until('the page', () => p.quick());
    p.type('Samstag Flohmarkt');
    p.byText('button', 'Termin', p.box()).click();
    await until('the note', () => /Der Kalender ist für dich nicht eingeschaltet/.test(p.chips()));
  } finally { if (p) p.stop(); await h.close(); clock.set(T0); }
});

test('portal: events on „Mein Tag“ — the calendar\'s sign instead of a check box, place and calendar, a tap opens the event in Mail; „Termine aus dem Kalender“', async () => {
  const { source } = fakeMail();
  const h = await withHost({ sources: sourcesWith(source) });
  let p;
  try {
    await h.ok(ANNA, 'POST', 'tasks', { title: 'Paket abholen', due: { date: '2026-11-08' } });
    await h.push(MAIL, { upsert: [
      eventItem('ev:1', { title: 'Zahnarzt', due: '2026-11-08T16:30:00+01:00', end: '2026-11-08T17:15:00+01:00', location: 'Praxis am Markt', eventId: 1 }),
      eventItem('ev:3', { title: 'Fashion Outlet Zweibrücken', due: '2026-11-13T14:00:00+01:00', end: '2026-11-13T15:00:00+01:00', location: 'Fashion Outlet Zweibrücken', eventId: 3 }),
      eventItem('ov:familie:f1:2026-11-15', { title: 'Geburtstag Oma', due: '2026-11-15', cal: 'overlay:familie' }),
      eventItem('ev:7', { title: 'Buß- und Bettag', due: '2026-11-18', eventId: 7, cal: 'cal:9' }),
    ] });
    p = portal(h.host, ANNA);
    await until('the list', () => /Zahnarzt/.test(p.text('na-main')) && /Geburtstag Oma/.test(p.text('na-main')));
    const rows = () => p.all().filter((x) => /^na-item/.test(x.className));
    const row = (t) => rows().find((x) => textOf(x).includes(t));
    const z = row('Zahnarzt');
    assert.match(z.className, /is-event/);
    assert.ok(z.all().some((x) => x.className === 'na-ev-ic') && !z.all().some((x) => /na-ck\b/.test(x.className)), 'no check box');
    assert.match(textOf(z), /Praxis am Markt/);
    assert.match(textOf(z), /bis 17:15/);
    assert.match(textOf(z), /Privat/);
    assert.match(textOf(z), /16:30/);
    assert.doesNotMatch(textOf(z), /Mail/);
    assert.match(textOf(row('Geburtstag Oma')), /ganztägig.*Familie/);
    assert.equal(row('Buß- und Bettag'), undefined, 'a subscribed calendar is off');
    assert.ok(row('Paket abholen').all().some((x) => /na-ck\b/.test(x.className)), 'a task keeps its box');
    // a tap: Mail's own view of the event, not the side panel
    z.dispatchEvent({ type: 'click' });
    row('Geburtstag Oma').dispatchEvent({ type: 'click' });
    assert.deepEqual(JSON.parse(JSON.stringify(p.opened)), [{ plugin: MAIL, query: { open: 'event/1' } }, { plugin: MAIL, query: { open: 'calendar/2026-11-15' } }]);
    assert.equal(p.calls.filter((c) => /^items\//.test(c.path)).length, 0);
    // the settings: a switch per calendar; the subscribed one on, the family calendar off
    p.all().find((x) => x.localName === 'button' && x.getAttribute('aria-label') === 'Einstellungen').click();
    await until('the card', () => /Termine aus dem Kalender/.test(p.text('na-main')) && /Feiertage/.test(p.text('na-main')));
    const card = p.doc.getElementById('na-ev-cals');
    const sw = (name) => card.all().find((x) => x.localName === 'input' && x.getAttribute('aria-label') === name);
    assert.deepEqual(['Privat', 'Firma', 'Feiertage', 'Aufgaben', 'Familie'].map((n) => sw(n).checked), [true, true, false, false, true]);
    assert.match(textOf(card), /Standard für neue Termine/);
    assert.match(textOf(card), /abonniert/);
    assert.match(textOf(card), /stehen schon als Aufgabe da/);
    // the calendars of Mail are not listed a second time as groups of the source „Mail“
    assert.doesNotMatch(p.text('na-main'), /Privat \(\d+\)/);
    sw('Feiertage').checked = true;
    sw('Feiertage').dispatchEvent({ type: 'change' });
    sw('Familie').checked = false;
    sw('Familie').dispatchEvent({ type: 'change' });
    await until('saved', async () => { const g = (await h.ok(ANNA, 'GET', 'prefs')).prefs.groups; return g[`${MAIL}|cal:9`] === 'show' && g[`${MAIL}|overlay:familie`] === 'hide'; });
    const md = await h.ok(ANNA, 'GET', 'views/myday');
    assert.deepEqual(md.sections.find((s) => s.id === 'upcoming').items.map((x) => x.title), ['Fashion Outlet Zweibrücken', 'Buß- und Bettag']);
  } finally { if (p) p.stop(); await h.close(); clock.set(T0); }
});

test('portal: another plugin\'s page is opened once the note one wrote is saved; not saved: this page stays and says so', async () => {
  const { source } = fakeMail();
  const h = await withHost({ sources: sourcesWith(source) });
  let p;
  try {
    const { note } = await h.ok(ANNA, 'POST', 'notes', { title: 'Merkzettel', body: 'Anfang', area: 'private' });
    await h.push(MAIL, { upsert: [eventItem('ev:1', { title: 'Zahnarzt', due: '2026-11-08T16:30:00+01:00', end: '2026-11-08T17:15:00+01:00', eventId: 1 })] });
    p = portal(h.host, ANNA);
    const nav = (re) => p.doc.getElementById('na-nav').all().find((x) => x.localName === 'button' && re.test(textOf(x).trim()));
    const event = () => p.all().find((x) => /^na-item/.test(x.className) && textOf(x).includes('Zahnarzt'));
    const body = async () => (await h.ok(ANNA, 'GET', 'notes/' + note.id)).note.body;
    await until('the list', event);
    /** The note written, „Mein Tag“ at once, and a tap on the event; its PATCH waits for `gate`. */
    const write = async (text, gate) => {
      p.net.before = (method, pth) => (method === 'PATCH' && /^notes\//.test(pth) ? gate : null);
      nav(/^Alle Notizen/).click();
      (await until('the note', () => p.all().find((x) => (x.className || '').split(' ')[0] === 'na-nc'))).click();
      const ta = () => p.all().find((x) => x.localName === 'textarea' && /na-editor/.test(x.className));
      await until('the note is there', () => ta() || p.byText('button', 'Bearbeiten'));
      if (!ta()) p.byText('button', 'Bearbeiten').click();
      await until('the editor', ta);
      ta().value = text;
      ta().dispatchEvent({ type: 'input', target: ta() });
      nav(/^Mein Tag/).click();
      (await until('the event', event)).dispatchEvent({ type: 'click' });
      await tick();
    };
    let go;
    await write('Noch unterwegs', new Promise((ok) => { go = ok; }));
    assert.deepEqual(p.opened, [], 'not before the note is saved');
    go();
    await until('opened', () => p.opened.length === 1);
    assert.equal(await body(), 'Noch unterwegs');
    const dlg = () => p.doc.getElementById('na-dialog');
    const shown = () => (dlg().hidden ? null : dlg().all().filter((x) => x.localName === 'textarea').map((x) => x.value));
    const fails = (code, status) => { const e = Promise.reject(Object.assign(new Error(code), status ? { status, data: { ok: false, code } } : { code, status })); e.catch(() => {}); return e; };
    // not saved: this page stays, with the text to copy; then thrown away
    await write('Scheitert', fails('network', 0));
    assert.deepEqual(await until('the text', shown), ['Merkzettel\n\nScheitert']);
    p.byText('button', 'Hier bleiben', dlg()).click();
    assert.equal(p.opened.length, 1);
    event().dispatchEvent({ type: 'click' });
    await until('asked again', shown);
    p.byText('button', 'Verwerfen und wechseln', dlg()).click();
    await until('opened', () => p.opened.length === 2);
    assert.equal(await body(), 'Noch unterwegs');
    // nothing hangs any more
    p.net.before = null;
    event().dispatchEvent({ type: 'click' });
    assert.equal(p.opened.length, 3);
    // may not write here any more; and deleted elsewhere
    for (const [code, status] of [['forbidden', 403], ['not_found', 404]]) {
      await write('Zu spät ' + code, fails(code, status));
      assert.deepEqual(await until('the text', shown), ['Merkzettel\n\nZu spät ' + code]);
      const n = p.opened.length;
      p.byText('button', 'Verwerfen und wechseln', dlg()).click();
      await until('opened', () => p.opened.length === n + 1);
    }
  } finally { if (p) p.stop(); await h.close(); }
});

test('portal: what happens while this page still saves before another one is opened: looked at too, and opened once', async () => {
  const { source } = fakeMail();
  const h = await withHost({ sources: sourcesWith(source) });
  let p;
  try {
    await h.ok(ANNA, 'POST', 'notes', { title: 'Zwei', body: 'Anfang', area: 'private' });
    await h.ok(ANNA, 'POST', 'notes', { title: 'Eins', body: 'Anfang', area: 'private' });
    await h.push(MAIL, { upsert: [eventItem('ev:1', { title: 'Zahnarzt', due: '2026-11-08T16:30:00+01:00', end: '2026-11-08T17:15:00+01:00', eventId: 1 })] });
    p = portal(h.host, ANNA);
    const nav = (re) => p.doc.getElementById('na-nav').all().find((x) => x.localName === 'button' && re.test(textOf(x).trim()));
    const event = () => p.all().find((x) => /^na-item/.test(x.className) && textOf(x).includes('Zahnarzt'));
    const tap = async () => { (await until('the event', event)).dispatchEvent({ type: 'click' }); await tick(); };
    const dlg = () => p.doc.getElementById('na-dialog');
    const shown = () => (dlg().hidden ? null : dlg().all().filter((x) => x.localName === 'textarea').map((x) => x.value));
    /** The note `title` written and left for „Mein Tag“; its PATCH ends as `gate` does. */
    const write = async (title, text, gate) => {
      p.net.before = (method, pth) => (method === 'PATCH' && /^notes\//.test(pth) ? gate : null);
      nav(/^Alle Notizen/).click();
      (await until('the note', () => p.all().find((x) => (x.className || '').split(' ')[0] === 'na-nc' && textOf(x).startsWith(title)))).click();
      const ta = () => p.all().find((x) => x.localName === 'textarea' && /na-editor/.test(x.className));
      await until('the tools', () => ta() || p.byText('button', 'Bearbeiten'));
      if (!ta()) p.byText('button', 'Bearbeiten').click();
      await until('the editor', ta);
      ta().value = text;
      ta().dispatchEvent({ type: 'input', target: ta() });
      nav(/^Mein Tag/).click();
      await until('the event', event);
      await tick();
    };
    const fails = (code, status) => { const e = Promise.reject(Object.assign(new Error(code), status ? { status, data: { ok: false, code } } : { code, status })); e.catch(() => {}); return e; };
    let go;
    await until('the list', event);
    // tapped three times while it saves: said, and opened once
    await write('Eins', 'Erster', new Promise((ok) => { go = ok; }));
    await tap();
    assert.equal(textOf(p.doc.getElementById('na-toast')), 'Wird noch gespeichert …');
    await tap();
    await tap();
    go();
    await until('opened', () => p.opened.length);
    for (let i = 0; i < 10; i++) await tick();
    assert.equal(p.opened.length, 1);
    // another note written meanwhile, and that one fails
    await write('Eins', 'Zweiter', new Promise((ok) => { go = ok; }));
    await tap();
    await write('Zwei', 'Nicht verlieren', fails('network', 0));
    go();
    assert.deepEqual(await until('the text', shown), ['Zwei\n\nNicht verlieren']);
    assert.equal(p.opened.length, 1);
    p.byText('button', 'Verwerfen und wechseln', dlg()).click();
    await until('opened', () => p.opened.length === 2);
    // the note was gone before the tap: its text is shown once more, to be copied
    await write('Eins', 'Schon weg', fails('not_found', 404));
    await until('said', () => /nicht gespeichert/.test(textOf(p.doc.getElementById('na-toast'))));
    await tap();
    assert.deepEqual(await until('the text', shown), ['Eins\n\nSchon weg']);
    p.byText('button', 'Hier bleiben', dlg()).click();
    await tap();
    await until('opened', () => p.opened.length === 3);
  } finally { if (p) p.stop(); await h.close(); }
});

test('portal: a task changed just before is saved first; failed: its text is shown, the person stays or throws it away', async () => {
  const { source } = fakeMail();
  const h = await withHost({ sources: sourcesWith(source) });
  let p;
  try {
    const { task } = await h.ok(ANNA, 'POST', 'tasks', { title: 'Paket abholen', due: { date: '2026-11-08' } });
    await h.push(MAIL, { upsert: [eventItem('ev:1', { title: 'Zahnarzt', due: '2026-11-08T16:30:00+01:00', end: '2026-11-08T17:15:00+01:00', eventId: 1 })] });
    p = portal(h.host, ANNA);
    const row = (t) => p.all().find((x) => /^na-item/.test(x.className) && textOf(x).includes(t));
    const note = async () => (await h.ok(ANNA, 'GET', 'tasks/' + task.id)).task.note;
    (await until('the task', () => row('Paket abholen'))).dispatchEvent({ type: 'click' });
    const field = () => p.all().find((x) => x.localName === 'textarea' && x.getAttribute('aria-label') === 'Notiz');
    for (const fails of [false, true]) {
      const ta = await until('the field', field);
      let go;
      const gate = new Promise((ok, no) => { go = () => (fails ? no(Object.assign(new Error('network'), { code: 'network', status: 0 })) : ok()); });
      p.net.before = (method, pth) => (method === 'PATCH' && /^tasks\//.test(pth) ? gate : null);
      ta.value = fails ? 'Zweiter' : 'Abholnummer 7';
      ta.dispatchEvent({ type: 'change', target: ta });
      row('Zahnarzt').dispatchEvent({ type: 'click' });
      await tick();
      const n = p.opened.length;
      go();
      if (!fails) { await until('opened', () => p.opened.length === n + 1); assert.equal(await note(), 'Abholnummer 7'); continue; }
      await tick();
      await tick();
      const dlg = () => p.doc.getElementById('na-dialog');
      await until('asked', () => !dlg().hidden);
      assert.match(textOf(dlg()), /Der Text einer Aufgabe ist noch nicht gespeichert/);
      assert.equal(dlg().all().find((x) => x.localName === 'textarea').value, 'Zweiter');
      assert.deepEqual([p.opened.length, p.told.at(-1)], [n, true]);
      p.byText('button', 'Hier bleiben', dlg()).click();
      assert.equal(field().value, 'Zweiter');
      row('Zahnarzt').dispatchEvent({ type: 'click' });
      await until('asked again', () => !dlg().hidden);
      p.byText('button', 'Verwerfen und wechseln', dlg()).click();
      assert.deepEqual([p.opened.length, p.told.at(-1)], [n + 1, false]);
      await until('as it is there', () => field().value === 'Abholnummer 7');
    }
  } finally { if (p) p.stop(); await h.close(); }
});

/** A task open in the portal → fn({ p, h, task, ta, type, leave, note, dlg, button }). */
async function taskOpen(fn) {
  const h = await withHost();
  let p;
  try {
    const { task } = await h.ok(ANNA, 'POST', 'tasks', { title: 'Paket abholen', note: 'Anfang', myDay: true });
    p = portal(h.host, ANNA);
    const row = () => p.all().find((x) => /^na-item/.test(x.className) && textOf(x).includes('Paket abholen'));
    (await until('the task', row)).dispatchEvent({ type: 'click' });
    const ta = () => p.all().find((x) => x.localName === 'textarea' && x.getAttribute('aria-label') === 'Notiz' && x.getAttribute('readonly') === null);
    const dlg = () => p.doc.getElementById('na-dialog');
    await until('the field', ta);
    await fn({
      p, h, task, ta, dlg, row,
      type: (v) => { ta().value = v; ta().dispatchEvent({ type: 'input' }); },
      leave: () => ta().dispatchEvent({ type: 'change' }),
      note: async () => (await h.ok(ANNA, 'GET', 'tasks/' + task.id)).task.note,
      button: (t) => p.byText('button', t, dlg()),
    });
  } finally { if (p) p.stop(); await h.close(); }
}
const gone = () => Object.assign(new Error('network'), { status: 0 });
const isPatch = (m, pth) => m === 'PATCH' && /^tasks\//.test(pth);

test('portal: the note of a task as the page closes — what is typed goes out at once, also behind a request under way; merely typing asks nothing', () => taskOpen(async ({ p, type, leave, note }) => {
  type('Gleich weg');
  assert.deepEqual(p.told, []);
  p.f.window.dispatch('beforeunload');
  await until('there', async () => (await note()) === 'Gleich weg');
  await new Promise((r) => setTimeout(r, 1200));
  let go;
  let first = true;
  const gate = new Promise((ok) => { go = ok; });
  p.net.after = (m, pth) => { if (isPatch(m, pth) && first) { first = false; return gate; } return null; };
  type('Erster');
  leave();
  await until('there', async () => (await note()) === 'Erster');
  type('Erster und letzter');
  p.f.window.dispatch('beforeunload');
  await until('there', async () => (await note()) === 'Erster und letzter');
  go();
  await new Promise((r) => setTimeout(r, 1300)); // (the page stayed: nothing older over it, nobody is asked)
  assert.equal(await note(), 'Erster und letzter');
  assert.deepEqual([p.told.at(-1) || false, p.doc.getElementById('na-dialog').hidden], [false, true]);
}));

test('portal: the note of a task that could not be saved stays in the field, GateControl asks, and it is tried again', () => taskOpen(async ({ p, type, leave, note, ta, row }) => {
  let down = true;
  p.net.before = async (m, pth) => { if (isPatch(m, pth) && down) throw gone(); };
  type('Ohne Netz');
  leave();
  await until('told', () => p.told.at(-1) === true);
  // closed and opened again: the text is still there
  p.all().filter((x) => x.localName === 'button' && x.getAttribute('aria-label') === 'Schließen').pop().click();
  row().dispatchEvent({ type: 'click' });
  assert.equal((await until('the field', ta)).value, 'Ohne Netz');
  down = false;
  leave();
  await until('there', async () => (await note()) === 'Ohne Netz');
  await until('told', () => p.told.at(-1) === false);
  // the answer was lost: our own text is no conflict
  let lose = true;
  p.net.after = async (m, pth) => { if (isPatch(m, pth) && lose) { lose = false; throw gone(); } };
  type('Kam an');
  leave();
  await until('told', () => p.told.at(-1) === true);
  type('Kam an, und weiter');
  leave();
  await until('there', async () => (await note()) === 'Kam an, und weiter');
  await until('told', () => p.told.at(-1) === false);
  assert.equal(p.doc.getElementById('na-dialog').hidden, true);
}));

test('portal: the note of a task changed elsewhere meanwhile: asked, nothing written over unseen; a task that is gone: the text can be copied', () => taskOpen(async ({ p, h, task, type, leave, note, ta, dlg, button }) => {
  for (const mine of [true, false]) {
    type('Von hier ' + mine);
    await h.ok(ANNA, 'PATCH', 'tasks/' + task.id, { note: 'Vom Handy ' + mine });
    leave();
    await until('asked', () => !dlg().hidden);
    assert.equal(dlg().all().find((x) => x.localName === 'textarea').value, 'Vom Handy ' + mine);
    assert.equal(await note(), 'Vom Handy ' + mine);
    button(mine ? 'Meinen Text behalten' : 'Den anderen nehmen').click();
    const want = mine ? 'Von hier true' : 'Vom Handy false';
    await until('there', async () => (await note()) === want && ta() && ta().value === want);
    await until('told', () => p.told.at(-1) === false);
  }
  type('Zu spät');
  await h.ok(ANNA, 'DELETE', 'tasks/' + task.id);
  leave();
  await until('shown', () => !dlg().hidden);
  assert.match(textOf(dlg()), /Dein Text wurde nicht gespeichert/);
  assert.equal(dlg().all().find((x) => x.localName === 'textarea').value, 'Zu spät');
  assert.equal(p.told.at(-1) || false, false);
}));

test('portal: typed on in the field after it was saved (another tab, back again): nobody else changed it, nobody is asked', () => taskOpen(async ({ p, type, note, ta, leave }) => {
  p.doc.activeElement = ta();
  type('Eins');
  Object.defineProperty(p.doc, 'hidden', { value: true, configurable: true });
  p.doc._bubble({ type: 'visibilitychange' });
  await until('there', async () => (await note()) === 'Eins');
  Object.defineProperty(p.doc, 'hidden', { value: false, configurable: true });
  await new Promise((r) => setTimeout(r, 30));
  type('Eins und zwei');
  leave();
  await until('there', async () => (await note()) === 'Eins und zwei');
  assert.equal(p.doc.getElementById('na-dialog').hidden, true);
}));

test('portal: a task deleted while its text hangs: nothing is asked about it any more', () => taskOpen(async ({ p, type, leave }) => {
  let go;
  const gate = new Promise((ok) => { go = ok; });
  p.net.before = (m, pth) => (isPatch(m, pth) ? gate : null);
  type('Hängt');
  leave();
  await tick();
  p.byText('button', 'Löschen').click();
  await until('deleted', () => /Gelöscht/i.test(textOf(p.doc.getElementById('na-toast'))));
  await new Promise((r) => setTimeout(r, 5300));
  assert.equal(p.told.at(-1) || false, false);
  go();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(p.told.at(-1) || false, false);
}));

test('portal: the page closes while the change before is still under way, arrives later or never: the last text counts', async () => {
  for (const how of ['slow', 'after the last one', 'never']) {
    await taskOpen(async ({ p, type, leave, note }) => {
      let first = true;
      let go;
      const gate = new Promise((ok, no) => { go = how === 'never' ? () => no(gone()) : ok; });
      p.net.before = (m, pth) => { if (isPatch(m, pth) && first) { first = false; return gate; } return null; };
      type('Erster');
      leave();
      await tick();
      type('Erster und letzter');
      if (how === 'slow') go();
      p.f.window.dispatch('beforeunload');
      await until('there', async () => (await note()) === 'Erster und letzter');
      go();
      await new Promise((r) => setTimeout(r, 1300));
      assert.equal(await note(), 'Erster und letzter', how);
      assert.equal(p.doc.getElementById('na-dialog').hidden, true, how);
    });
  }
});

test('PATCH tasks/<id> with `after`: behind the one before, at once or instead of it; a change of somebody else stays a conflict', async () => {
  const h = await withHost();
  try {
    for (let i = 0; i < 10; i++) {
      const { task } = await h.ok(ANNA, 'POST', 'tasks', { title: 'x', note: 'Alt' });
      const a = { note: 'Erster', base: { note: 'Alt' } };
      const b = { note: 'Letzter', base: { note: 'Alt' }, after: { note: ['Erster'] } };
      const r = await Promise.all((i % 2 ? [b, a] : [a, b]).map((x) => h.call(ANNA, 'PATCH', 'tasks/' + task.id, x)));
      assert.deepEqual(r.map((x) => x.status), i % 2 ? [200, 409] : [200, 200]);
      assert.equal((await h.ok(ANNA, 'GET', 'tasks/' + task.id)).task.note, 'Letzter');
      await h.ok(ANNA, 'PATCH', 'tasks/' + task.id, { note: 'Von jemand anderem' });
      assert.equal((await h.call(ANNA, 'PATCH', 'tasks/' + task.id, b)).status, 409);
      for (const after of ['x', { note: 'x' }, { note: [5] }, { note: Array(6).fill('x') }]) assert.equal((await h.call(ANNA, 'PATCH', 'tasks/' + task.id, { ...b, after })).status, 400);
    }
  } finally { await h.close(); }
});

test('portal: the same text sent again and again keeps the ones before it known: the last text still goes in as the page closes', () => taskOpen(async ({ p, type, leave, note }) => {
  let lose = 'answer';
  p.net.before = async (m, pth) => { if (isPatch(m, pth) && lose === 'request') throw gone(); };
  p.net.after = async (m, pth) => { if (isPatch(m, pth) && lose === 'answer') throw gone(); };
  const sent = () => p.calls.filter((x) => isPatch(x.method, x.path)).length;
  type('Kam an');
  leave();
  await until('there', async () => (await note()) === 'Kam an');
  await until('told', () => p.told.at(-1) === true);
  lose = 'request';
  type('Kommt nicht an');
  for (let i = 0; i < 7; i++) { const n = sent(); leave(); await until('sent', () => sent() > n); await new Promise((r) => setTimeout(r, 10)); }
  lose = null;
  type('Zuletzt');
  p.f.window.dispatch('beforeunload');
  const last = p.calls.filter((x) => isPatch(x.method, x.path)).pop();
  assert.deepEqual(last.body.after.note, ['Kam an', 'Kommt nicht an']);
  await until('there', async () => (await note()) === 'Zuletzt');
}));
