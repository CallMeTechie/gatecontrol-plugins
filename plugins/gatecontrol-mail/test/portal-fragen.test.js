'use strict';

// The questions before something is deleted (ui/portal.js ask(), ui/admin.js ask()): windows of the page itself — the frame of a
// plugin is sandboxed, window.confirm() shows nothing there and answers no. What was open below is there again after „Abbrechen“.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withMail, app, ANNA, ADMIN, fakeDrive } = require('./helpers');
const ui = require('../server/ui');
const { t } = require('../server/text');
const { createWindow } = require('./fake-dom');

const tick = () => new Promise((r) => setTimeout(r, 3));
async function until(what, fn, n = 2500) {
  for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await tick(); }
  throw new Error('timed out waiting for ' + what);
}
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));

function page(host, view, user, edit = (m, p, r) => r) {
  const calls = [];
  const net = { hold: null };
  const gc = {
    async call(method, p, body) {
      const [pth, qs] = String(p).split('?');
      calls.push({ method, path: pth, body: body === undefined ? null : JSON.parse(JSON.stringify(body)) });
      if (net.hold) await net.hold(method, pth);
      const r = await host.request({ method, path: pth, body: body === undefined ? null : body, query: Object.fromEntries(new URLSearchParams(qs || '')), user, lang: 'de' });
      if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
      return edit(method, pth, r.json);
    },
    on() {},
    upload: async () => ({ mediaId: 'x' }),
  };
  const f = createWindow(ui.render(view, t), gc);
  f.window.confirm = () => false;
  f.run();
  const doc = f.document;
  const all = (root) => (root || doc.body).all();
  const button = (text, root) => all(root).filter((x) => x.localName === 'button' && textOf(x).trim() === text).pop();
  const label = (text) => all().filter((x) => x.getAttribute('aria-label') === text).pop();
  const dlg = () => doc.getElementById('mp-dialog');
  return { f, doc, all, net, calls, button, label, dlg, text: (id) => textOf(doc.getElementById(id)), gone: (m, p) => calls.some((x) => x.method === m && x.path === p), stop: () => f.stop() };
}
const portal = (host, edit) => page(host, { view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true }, allowed: true }, app(ANNA), edit);
const click = (x, what) => { assert.ok(x, 'no ' + (what || 'element')); x.click(); };

test('nothing in the pages asks with a window of the browser', () => {
  const dir = path.join(__dirname, '..', 'ui');
  for (const f of fs.readdirSync(dir).filter((x) => /\.js$/.test(x))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /\bwindow\s*\.\s*(confirm|alert|prompt)\b|(^|[^\w.$])(confirm|alert|prompt)\s*\(/m, f);
  }
});

test('remove an account, a calendar, a group, a contact: „Abbrechen“ leaves it and what was open, then it goes', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  const acc = await c.addGmx(ANNA);
  const accountId = (await c.as(ANNA)('GET', 'me')).json.accounts[0].id;
  assert.ok(acc);
  const cal = (await c.as(ANNA)('POST', 'calendars', { name: 'Verein' })).json.calendar;
  await c.as(ANNA)('GET', 'addressbooks');
  const card = (await c.as(ANNA)('POST', 'cards', { name: { given: 'Bernd', family: 'Brandt' }, emails: [{ value: 'bernd@example.com' }] })).json.card;
  const group = (await c.as(ANNA)('POST', 'groups', { name: 'Kegeln' })).json.group;
  const p = portal(host);
  /** The question `yes` is up: cancelled (also with Escape) it is gone and nothing went out; then answered. */
  const asked = async (yes, re, open, method, pth) => {
    for (const how of ['Abbrechen', 'Escape']) {
      await open();
      assert.match(textOf(p.dlg()), re);
      assert.equal(p.dlg().hidden, false);
      if (how === 'Escape') p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' }); else click(p.button('Abbrechen', p.dlg()));
      assert.doesNotMatch(textOf(p.dlg()), re);
      assert.equal(p.gone(method, pth), false);
    }
    await open();
    click(p.button(yes, p.dlg()));
    await until('gone', () => p.gone(method, pth));
  };
  try {
    // a calendar, from its own window: what is typed there stays
    click(await until('the foot', () => p.label('Kalender')));
    click(await until('the menu of the calendar', () => p.all().find((x) => /Verein/.test(x.getAttribute('aria-label') || '') && x.localName === 'button')));
    const name = await until('its name', () => p.all(p.dlg()).find((x) => x.localName === 'input' && x.value === 'Verein'));
    name.value = 'Verein neu';
    await asked('Kalender löschen', /Kalender „Verein“ mit allen Terminen löschen\?/, async () => {
      assert.equal(p.all(p.dlg()).find((x) => x === name), name, 'the window is there as it was');
      assert.equal(name.value, 'Verein neu');
      click(p.button('Kalender löschen', p.dlg()));
    }, 'DELETE', 'calendars/' + cal.id);
    await until('closed', () => p.dlg().hidden);
    // a contact
    click(p.label('Kontakte'));
    click(await until('the contact', () => p.all().find((x) => x.localName === 'button' && x.className.includes('mk-row') && textOf(x).includes('Bernd Brandt'))));
    await asked('Kontakt löschen', /Kontakt „.*Brandt.*“ löschen\?/, async () => click(await until('the bin', () => p.all(p.doc.getElementById('mp-read')).find((x) => x.getAttribute('aria-label') === 'Kontakt löschen'))), 'DELETE', 'cards/' + card.id);
    await until('closed', () => p.dlg().hidden);
    // a group, from its window
    click(p.all().find((x) => x.getAttribute('role') === 'tab' && textOf(x).startsWith('Gruppen')));
    await until('the group', () => {
      const g = p.all(p.doc.getElementById('mp-list')).find((x) => x.localName === 'button' && textOf(x).includes('Kegeln'));
      if (g && !p.label('Gruppe bearbeiten')) g.click();
      return p.label('Gruppe bearbeiten');
    });
    click(p.label('Gruppe bearbeiten'));
    await asked('Gruppe löschen', /Gruppe „Kegeln“ löschen\?/, async () => click(p.button('Gruppe löschen', p.dlg())), 'DELETE', 'groups/' + group.id);
    await until('closed', () => p.dlg().hidden);
    // an account
    click(p.all().find((x) => x.getAttribute('title') === 'Einstellungen'));
    click(await until('the account', () => p.all().find((x) => x.localName === 'button' && /is-acc/.test(x.className))));
    await until('its window', () => p.button('Konto entfernen', p.dlg()));
    await asked('Konto entfernen', /aus Mail entfernen\? Die Mails beim Anbieter bleiben\./, async () => click(p.button('Konto entfernen', p.dlg())), 'DELETE', 'accounts/' + accountId);
  } finally { p.stop(); }
}));

test('a file from Drive for a new mail: the mail is there again with the file; a large one as a copy or a link', () => {
  const drive = fakeDrive();
  return withMail({ gatecontrol: '1.219.0', drive }, async (host, c) => {
    await c.addGmx(ANNA);
    const p = portal(host, (method, pth, r) => (pth === 'drive/browse' ? { ...r, items: [...r.items, { id: 10, name: 'Film.mp4', isDir: false, size: 30 * 1024 * 1024, mime: 'video/mp4' }] } : r));
    try {
      click(await until('„Neue Mail“', () => p.button('Neue Mail')));
      const subject = await until('the subject', () => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text')[3]);
      subject.value = 'Unterlagen';
      const fromDrive = () => p.all(p.dlg()).find((x) => x.localName === 'button' && /Drive/.test(textOf(x)));
      const pick = async (file) => {
        click(await until('from Drive', fromDrive));
        click(await until('the file', () => p.all(p.dlg()).find((x) => x.localName === 'button' && textOf(x).includes(file))));
      };
      const atts = () => p.calls.filter((x) => /^drafts/.test(x.path) && x.body && (x.body.attachments || []).some((y) => y.driveNodeId)).map((x) => { const { key, ...rest } = x.body.attachments.at(-1); assert.ok(key); return rest; });
      await pick('Angebot.pdf');
      await until('attached', () => p.all(p.dlg()).some((x) => x.className === 'mp-att'));
      assert.deepEqual([subject.value, p.all(p.dlg()).includes(subject)], ['Unterlagen', true], 'the mail is still open');
      assert.deepEqual(atts(), [{ driveNodeId: 9, as: 'copy' }]);
      await pick('Film.mp4');
      assert.match(textOf(p.dlg()), /Die Datei ist groß/);
      click(p.button('Abbrechen', p.dlg()));
      assert.deepEqual([atts().length, p.all(p.dlg()).includes(subject)], [1, true]);
      await pick('Film.mp4');
      click(p.button('Als Link', p.dlg()));
      await until('the link', () => atts().length === 2);
      assert.deepEqual(atts().at(-1), { driveNodeId: 10, as: 'link' });
      await until('shown', () => p.all(p.dlg()).filter((x) => x.className === 'mp-att').length === 2);
    } finally { p.stop(); }
  });
});

test('an answer that comes late closes the window it was asked for in, never one opened since; confirmed twice, it goes out once', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  await c.as(ANNA)('GET', 'addressbooks');
  await c.as(ANNA)('POST', 'cards', { name: { given: 'Bernd', family: 'Brandt' }, emails: [{ value: 'bernd@example.com' }] });
  const p = portal(host);
  /** The next request like this waits → go() */
  const hold = (m, re) => {
    let go;
    const gate = new Promise((ok) => { go = ok; });
    p.net.hold = (method, pth) => (method === m && re.test(pth) ? gate : null);
    return () => { go(); p.net.hold = null; };
  };
  const settle = async () => { for (let i = 0; i < 15; i++) await tick(); };
  const inputs = () => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text');
  const fromDrive = () => p.all(p.dlg()).find((x) => x.localName === 'button' && /Drive/.test(textOf(x)));
  try {
    // a contact deleted, and a mail begun before the answer
    click(await until('the foot', () => p.label('Kontakte')));
    click(await until('the contact', () => p.all().find((x) => x.localName === 'button' && x.className.includes('mk-row') && textOf(x).includes('Bernd Brandt'))));
    click(await until('the bin', () => p.all(p.doc.getElementById('mp-read')).find((x) => x.getAttribute('aria-label') === 'Kontakt löschen')));
    let go = hold('DELETE', /^cards\//);
    const yes = p.button('Kontakt löschen', p.dlg());
    click(yes);
    yes.click();
    click(p.all(p.doc.getElementById('mp-read')).find((x) => x.localName === 'button' && textOf(x).trim() === 'Mail'));
    const subject = await until('the new mail', () => inputs()[3]);
    subject.value = 'Nicht verlieren';
    go();
    await until('deleted', () => /gelöscht/i.test(p.text('mp-toast')));
    await settle();
    assert.equal(p.calls.filter((x) => x.method === 'DELETE' && /^cards/.test(x.path)).length, 1);
    assert.deepEqual([p.dlg().hidden, inputs()[3] === subject, subject.value], [false, true, 'Nicht verlieren']);
    // sent, and the files of Drive opened before the answer: the mail that went is not there again
    inputs()[0].value = 'bernd@example.com';
    go = hold('POST', /\/send$/);
    click(p.button('Senden', p.dlg()));
    await settle();
    click(fromDrive());
    await settle();
    go();
    await until('sent', () => p.calls.some((x) => /\/send$/.test(x.path)));
    await settle();
    assert.match(textOf(p.dlg()), /Meine Dateien/);
    p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(p.dlg().hidden, true);
  } finally { p.stop(); }
}));

test('clicked twice: one window and one draft; one in which something was done already is not replaced', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  const cal = (await c.as(ANNA)('POST', 'calendars', { name: 'Verein' })).json.calendar;
  const at = new Date();
  at.setHours(10, 0, 0, 0);
  const made = await c.as(ANNA)('POST', 'events', { calendarId: cal.id, title: 'Training', allDay: false, start: at.getTime(), end: at.getTime() + 3600000, timeZone: 'Europe/Berlin' });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const p = portal(host);
  const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
  const escape = () => p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  try {
    const neu = await until('the button', () => p.button('Neue Mail'));
    neu.click();
    neu.click();
    await until('the mail', () => !p.dlg().hidden);
    await settle();
    escape();
    assert.equal(p.dlg().hidden, true);
    await settle();
    assert.equal(p.calls.filter((x) => x.method === 'POST' && x.path === 'drafts').length, 0, 'nothing in it: no draft');
    click(await until('the foot', () => p.label('Kalender')));
    const event = await until('the event', () => p.all().find((x) => x.localName === 'button' && /Training/.test(textOf(x))));
    event.click();
    event.click();
    await until('the window', () => !p.dlg().hidden);
    await settle();
    assert.equal(p.calls.filter((x) => x.method === 'GET' && /^events\/\d/.test(x.path)).length, 2);
    escape();
    assert.equal(p.dlg().hidden, true, 'one window');
    // something done in the first before the second answer: both are there
    let go;
    const gate = new Promise((ok) => { go = ok; });
    let n = 0;
    p.net.hold = () => (++n > 1 ? gate : null);
    event.click();
    event.click();
    await until('the window', () => !p.dlg().hidden);
    const first = p.dlg().childNodes[0];
    first.dispatchEvent({ type: 'input', target: first });
    go();
    p.net.hold = null;
    await settle();
    assert.notEqual(p.dlg().childNodes[0], first);
    escape();
    assert.equal(p.dlg().childNodes[0], first, 'still there');
  } finally { p.stop(); }
}));

test('the plugin\'s page: „Ressource löschen“ asks in a window of the page', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  const { resource } = (await c.admin('POST', 'admin/resources', { name: 'Beamer', kind: 'device' })).json;
  const p = page(host, { view: 'page', page: 'resources', lang: 'de' }, ADMIN);
  try {
    click(await until('the resource', () => p.all().find((x) => x.localName === 'button' && textOf(x).includes('Beamer'))));
    const del = () => p.button('Ressource löschen', p.doc.getElementById('ma-page'));
    const box = () => p.doc.getElementById('ma-ask');
    click(await until('delete', del));
    assert.match(textOf(box()), /„Beamer“ löschen\? Kommende Buchungen werden abgesagt\./);
    click(p.button('Abbrechen', box()));
    assert.ok(!box());
    click(del());
    p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.ok(!box());
    assert.equal(p.gone('DELETE', 'admin/resources/' + resource.id), false);
    click(del());
    click(p.button('Ressource löschen', box()));
    await until('gone', () => p.gone('DELETE', 'admin/resources/' + resource.id));
    assert.ok(!box());
  } finally { p.stop(); }
}));

test('1.26.0 a mail begun is a draft by itself: closed it is kept and listed, opened again it goes on; offline the window stays; thrown away it is gone', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const p = portal(host);
  const told = [];
  p.f.window.GC.unsaved = (x) => told.push(x);
  const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
  const escape = () => p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  const list = async () => (await anna('GET', 'drafts')).json.items;
  const field = (n) => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text')[n];
  const type = (x, v) => { x.value = v; x.dispatchEvent({ type: 'input' }); };
  const row = (re) => p.all().find((x) => x.localName === 'button' && re.test(textOf(x)));
  try {
    click(await until('the button', () => p.button('Neue Mail')));
    type(await until('the subject', () => field(3)), 'Sommerfest');
    type(field(0), 'bernd@example.com, Cla');
    escape();
    await until('closed', () => p.dlg().hidden);
    const [d] = await list();
    assert.deepEqual([d.subject, d.to.map((x) => x.email)], ['Sommerfest', ['bernd@example.com']]);
    click(await until('the line in the menu', () => row(/^Entwürfe/)));
    click(await until('the draft', () => p.all().find((x) => x.className === 'mp-att-tx mp-draft-open')));
    assert.equal((await until('the subject', () => field(3))).value, 'Sommerfest');
    assert.equal(field(0).value, 'bernd@example.com, Cla');
    // no answer from the server: the window stays, with the text
    p.net.hold = async (m, pth) => { if (m === 'PUT' && /^drafts/.test(pth)) throw Object.assign(new Error('x'), { status: 0 }); };
    type(field(3), 'Sommerfest im Park');
    escape();
    await until('said', () => /noch nicht gespeichert/.test(textOf(p.dlg())));
    assert.deepEqual([p.dlg().hidden, field(3).value, told.at(-1)], [false, 'Sommerfest im Park', true]);
    p.net.hold = null;
    escape();
    await until('closed', () => p.dlg().hidden);
    assert.deepEqual([(await list()).map((x) => x.subject), told.at(-1)], [['Sommerfest im Park'], false]);
    // changed elsewhere meanwhile: asked, closed without an answer nothing is written, asked again
    click(await until('the draft', () => p.all().find((x) => x.className === 'mp-att-tx mp-draft-open')));
    await until('the subject', () => field(3));
    await anna('PUT', 'drafts/' + d.id, { subject: 'Vom Handy' });
    type(field(3), 'Von hier');
    escape();
    await until('asked', () => /Anderswo geändert/.test(textOf(p.dlg())));
    escape();
    assert.equal(field(3).value, 'Von hier');
    escape();
    await until('asked again', () => /Anderswo geändert/.test(textOf(p.dlg())));
    assert.equal((await list())[0].subject, 'Vom Handy');
    click(p.button('Beide behalten', p.dlg()));
    await until('both', async () => (await list()).length === 2);
    assert.deepEqual((await list()).map((x) => x.subject).sort(), ['Vom Handy', 'Von hier']);
    await anna('DELETE', 'drafts/' + d.id);
    // thrown away: asked first
    click(p.button('Verwerfen', p.dlg()));
    assert.equal((await list()).length, 1);
    click(p.button('Entwurf verwerfen', p.dlg()));
    await until('gone', async () => !(await list()).length);
    await settle();
    assert.equal(p.dlg().hidden, true);
  } finally { p.stop(); }
}));

test('1.26.1 emptied here and written on elsewhere: closed the draft stays; unchanged it goes', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const p = portal(host);
  const list = async () => (await anna('GET', 'drafts')).json.items;
  const field = (n) => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text')[n];
  const type = (x, v) => { x.value = v; x.dispatchEvent({ type: 'input' }); };
  const escape = () => p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  const settle = async () => { for (let i = 0; i < 30; i++) await tick(); };
  // begun here, saved, then emptied again (saved too)
  const emptied = async () => {
    click(p.button('Neue Mail'));
    type(await until('the subject', () => field(3)), 'Kurz');
    let d = null;
    escape();
    await until('saved', async () => { d = (await list()).find((x) => x.subject === 'Kurz'); return d; });
    await settle();
    click(await until('the draft', () => p.all().find((x) => x.className === 'mp-att-tx mp-draft-open' && /Kurz/.test(textOf(x)))));
    type(await until('the subject again', () => (field(3) && field(3).value === 'Kurz' ? field(3) : null)), '');
    return d;
  };
  try {
    click(await until('the button', () => p.button('Neue Mail')));
    type(await until('the subject', () => field(3)), 'Anlass');
    escape();
    await until('saved', async () => (await list()).length === 1);
    await settle();
    click(await until('the menu', () => p.all().find((x) => x.localName === 'button' && /^Entwürfe/.test(textOf(x)))));
    const d = await emptied();
    await anna('PUT', 'drafts/' + d.id, { subject: 'Vom Handy' });
    escape();
    await settle();
    assert.deepEqual((await list()).map((x) => x.subject).sort(), ['Anlass', 'Vom Handy']);
    const e = await emptied();
    escape();
    await until('gone', async () => (await anna('GET', 'drafts/' + e.id)).status === 404);
    assert.deepEqual((await list()).map((x) => x.subject).sort(), ['Anlass', 'Vom Handy']);
  } finally { p.stop(); }
}));

test('1.26.1 the first save never arrived: emptied and closed, or thrown away, nothing is left behind', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  const p = portal(host);
  const count = async () => (await require('../server/store').all(host.gc, 'SELECT id FROM drafts')).length;
  const field = (n) => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text')[n];
  const type = (x, v) => { x.value = v; x.dispatchEvent({ type: 'input' }); };
  try {
    await until('the button', () => p.button('Neue Mail'));
    for (const how of ['closed', 'thrown away']) {
      let asked = 0;
      click(p.button('Neue Mail'));
      type(await until('the subject', () => field(3)), 'Weg');
      p.net.hold = async (m, pth) => { if (m === 'POST' && pth === 'drafts') { asked++; throw Object.assign(new Error('x'), { status: 0 }); } };
      click(p.button('Als Entwurf', p.dlg()));
      await until('said', () => /noch nicht gespeichert/.test(textOf(p.dlg())));
      p.net.hold = null;
      assert.deepEqual([asked, await count()], [1, 0]);
      const made = [];
      const { call } = p.f.window.GC;
      p.f.window.GC.call = async (m, pth, b) => { const r = await call(m, pth, b); made.push(m + ' ' + pth.replace(/\d+/g, 'N')); return r; };
      if (how === 'closed') { type(field(3), ''); p.doc.dispatchEvent({ type: 'keydown', key: 'Escape' }); } else { click(p.button('Verwerfen', p.dlg())); click(p.button('Entwurf verwerfen', p.dlg())); }
      await until(how, () => made.some((x) => /^DELETE drafts/.test(x)));
      p.f.window.GC.call = call;
      assert.equal(await count(), 0, how);
      assert.ok(!/ließ sich nicht löschen/.test(textOf(p.doc.body)), how);
    }
  } finally { p.stop(); }
}));

test('1.26.2 the answer of the first save is lost: written on elsewhere it is asked; sent and thrown away the mail stays in the outbox, and that is said', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const lose = { re: null };
  const p = page(host, { view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true }, allowed: true }, app(ANNA), (m, pth, r) => {
    if (!lose.re || !lose.re.test(m + ' ' + pth)) return r;
    lose.re = null;
    throw Object.assign(new Error('x'), { status: 0 });
  });
  const list = async () => (await anna('GET', 'drafts')).json.items;
  const field = (n) => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text')[n];
  const type = (x, v) => { x.value = v; x.dispatchEvent({ type: 'input' }); };
  try {
    click(await until('the button', () => p.button('Neue Mail')));
    lose.re = /^POST drafts$/;
    type(await until('the subject', () => field(3)), 'Von hier');
    click(p.button('Als Entwurf', p.dlg()));
    await until('said', () => /noch nicht gespeichert/.test(textOf(p.dlg())));
    const [d] = await list();
    await anna('PUT', 'drafts/' + d.id, { subject: 'Vom Handy', rev: d.rev });
    click(p.button('Als Entwurf', p.dlg()));
    await until('asked', () => /Anderswo geändert/.test(textOf(p.dlg())));
    assert.deepEqual((await list()).map((x) => x.subject), ['Vom Handy']);
    click(p.button('Beide behalten', p.dlg()));
    await until('both', async () => (await list()).length === 2);
    assert.deepEqual((await list()).map((x) => x.subject).sort(), ['Vom Handy', 'Von hier']);
    // sent, the answer is lost, thrown away
    type(field(0), 'bernd@example.com');
    click(p.button('Als Entwurf', p.dlg()));
    await until('saved', async () => (await list()).some((x) => x.to.length));
    lose.re = /\/send$/;
    click(p.button('Senden', p.dlg()));
    await until('no answer', () => !lose.re);
    for (let i = 0; i < 10; i++) await tick();
    click(p.button('Verwerfen', p.dlg()));
    click(p.button('Entwurf verwerfen', p.dlg()));
    await until('said', () => /liegt im Postausgang und wurde nicht gelöscht/.test(textOf(p.doc.body)));
    assert.deepEqual((await anna('GET', 'outbox')).json.items.map((x) => [x.subject, x.state]), [['Von hier', 'waiting']]);
  } finally { p.stop(); }
}));

test('1.26.0 answers that are lost: what is thrown away is gone also then, and a mail that went out is said to have', () => withMail({ gatecontrol: '1.219.0' }, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const lose = { re: null, after: null };
  const p = page(host, { view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true }, allowed: true }, app(ANNA), (m, pth, r) => {
    if (!lose.re || !lose.re.test(m + ' ' + pth)) return r;
    lose.re = null;
    throw Object.assign(new Error('x'), { status: 0 });
  });
  const list = async () => (await anna('GET', 'drafts')).json.items;
  const field = (n) => p.all(p.dlg()).filter((x) => x.localName === 'input' && x.type === 'text')[n];
  const type = (x, v) => { x.value = v; x.dispatchEvent({ type: 'input' }); };
  try {
    click(await until('the button', () => p.button('Neue Mail')));
    lose.re = /^POST drafts$/;
    type(await until('the subject', () => field(3)), 'Weg damit');
    click(p.button('Als Entwurf', p.dlg()));
    await until('said', () => /noch nicht gespeichert/.test(textOf(p.dlg())));
    assert.equal((await list()).length, 1);
    click(p.button('Verwerfen', p.dlg()));
    click(p.button('Entwurf verwerfen', p.dlg()));
    await until('gone', async () => !(await list()).length);
    // a name with a comma, and a send whose answer was lost while the mail went out
    click(p.button('Neue Mail'));
    type(await until('the subject', () => field(3)), 'Angebot');
    type(field(0), 'Brandt, Tim <tim@example.com>');
    click(p.button('Senden', p.dlg()));
    assert.match(textOf(p.dlg()), /„Brandt“ ist keine vollständige Adresse/);
    type(field(0), '"Brandt, Tim" <tim@example.com>');
    click(p.button('Als Entwurf', p.dlg()));
    await until('saved', async () => (await list()).length === 1);
    const d = (await list())[0];
    assert.deepEqual(d.to, [{ name: 'Brandt, Tim', email: 'tim@example.com' }]);
    lose.re = /\/send$/;
    click(p.button('Senden', p.dlg()));
    await until('no answer', () => !lose.re);
    await host.gc.db.run("UPDATE outbox SET send_at = 0 WHERE state = 'waiting'");
    await host.tick();
    await until('went out', () => c.mail.sent.length === 1);
    for (let i = 0; i < 10; i++) await tick();
    click(p.button('Senden', p.dlg()));
    await until('said', () => /wahrscheinlich schon gesendet/.test(textOf(p.dlg())));
    click(p.button('Verwerfen', p.dlg()));
    assert.equal(p.dlg().hidden, true);
    assert.equal(c.mail.sent.length, 1);
  } finally { p.stop(); }
}));
