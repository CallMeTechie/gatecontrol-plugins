'use strict';

// Writing: drafts (reply / reply all / forward filled in by the server), attachments from the device, a mail and Drive,
// warnings, the outbox with undo and planned sending, SMTP with the copy into "Gesendet", contacts.

const test = require('node:test');
const assert = require('node:assert/strict');
const { withMail, settle, ANNA, MARC } = require('./helpers');
const { fakeDrive } = require('./helpers');

async function due(host) {
  await host.gc.db.run("UPDATE outbox SET send_at = 0 WHERE state = 'waiting'");
  await host.tick();
  await settle();
}

test('reply all: recipients without the own address, Re:, the quote; send after the undo time with In-Reply-To; answered', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', {
    from: { name: 'Tim Brandt', address: 'tim@example.com' }, to: [{ address: 'anna@gmx.de' }, { name: 'Sabine', address: 'sabine@example.com' }],
    cc: [{ address: 'chef@example.com' }], subject: 'Angebot Kunde Müller', text: 'Kannst du bis Freitag die Preise prüfen?', messageId: '<orig@example.com>',
  });
  const acc = await c.addGmx(ANNA, { body: {} });
  await c.as(ANNA)('PATCH', `accounts/${acc.id}`, { signature: 'Viele Grüße\nAnna' });
  await c.tick();
  const [m] = (await c.list(ANNA, {})).items;
  const d = (await c.as(ANNA)('POST', 'drafts', { mode: 'replyAll', replyTo: m.id })).json.draft;
  assert.deepEqual(d.to.map((p) => p.email), ['tim@example.com', 'sabine@example.com']);
  assert.deepEqual(d.cc.map((p) => p.email), ['chef@example.com']);
  assert.equal(d.subject, 'Re: Angebot Kunde Müller');
  assert.equal(d.accountId, acc.id);
  assert.ok(!d.html.includes('Viele Grüße'), 'the signature is the clients\'');
  assert.match(d.html, /<blockquote>.*Kannst du bis Freitag/s);
  assert.deepEqual(d.warnings, []);
  const put = (await c.as(ANNA)('PUT', `drafts/${d.id}`, { html: '<p onmouseover="x()">Mach ich!</p><script>bad()</script>' + d.html })).json.draft;
  assert.ok(!/onmouseover|script/.test(put.html));
  const s = (await c.as(ANNA)('POST', `drafts/${d.id}/send`, {})).json;
  assert.ok(s.undoUntil - Date.now() > 8000 && s.sendAt >= s.undoUntil);
  assert.deepEqual((await c.as(ANNA)('GET', 'outbox')).json.items.map((o) => [o.id, o.state]), [[s.outboxId, 'waiting']]);
  // undo: back to the draft
  assert.deepEqual((await c.as(ANNA)('POST', `outbox/${s.outboxId}/cancel`)).json, { draftId: d.id });
  assert.equal(c.mail.sent.length, 0);
  const s2 = (await c.as(ANNA)('POST', `drafts/${d.id}/send`, {})).json;
  await host.tick();
  assert.equal(c.mail.sent.length, 0, 'not before the undo time');
  await due(host);
  assert.equal(c.mail.sent.length, 1);
  const sent = c.mail.sent[0];
  assert.deepEqual([sent.host, sent.port, sent.security, sent.auth.user], ['mail.gmx.net', 465, 'tls', 'anna@gmx.de']);
  assert.equal(sent.message.inReplyTo, '<orig@example.com>');
  assert.deepEqual(sent.message.references, ['<orig@example.com>']);
  assert.deepEqual(sent.message.from, { name: 'Anna', address: 'anna@gmx.de' });
  assert.match(sent.message.text, /Mach ich!/);
  // the copy in "Gesendet", the original answered, the draft and outbox entry gone
  assert.equal(c.mail.appended.length, 1);
  assert.deepEqual([c.mail.appended[0].path, c.mail.appended[0].flags], ['Gesendet', ['\\Seen']]);
  assert.ok([...c.mail.box('anna@gmx.de', 'INBOX').msgs.values()][0].flags.includes('\\Answered'));
  assert.deepEqual((await c.as(ANNA)('GET', 'outbox')).json.items, []);
  assert.equal((await c.as(ANNA)('GET', `drafts/${d.id}`)).status, 404);
  assert.equal((await c.as(ANNA)('POST', `outbox/${s2.outboxId}/cancel`)).status, 404);
  // the recipients are contacts now
  const ct = (await c.as(ANNA)('GET', 'contacts', null, { q: 'sab' })).json.items;
  assert.deepEqual(ct.map((x) => [x.email, x.source]), [['sabine@example.com', 'recent']]);
}));

test('forward with the attachments of the mail, a file from the device, Drive as copy and link; warnings; too large → link', () => withMail({ driveOpts: { fileSize: 30 * 1024 * 1024 } }, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { address: 'shop@example.com' }, subject: 'Beleg', text: 'anbei', attachments: [{ filename: 'Beleg.pdf', contentType: 'application/pdf', data: '%PDF-beleg' }] });
  await c.addGmx(ANNA);
  await c.tick();
  const [m] = (await c.list(ANNA, {})).items;
  const up = await host.upload({ id: ANNA.id }, Buffer.from('foto'), 'image/jpeg');
  const d = (await c.as(ANNA)('POST', 'drafts', { mode: 'forward', replyTo: m.id, to: ['bo@web.de'] })).json.draft;
  assert.equal(d.subject, 'Fwd: Beleg');
  assert.deepEqual(d.attachments.map((x) => [x.name, x.as]), [['Beleg.pdf', 'copy']]);
  // + a photo from the device, + a Drive file that is too large for GMX (20 MB) → a link, + a link with a password
  const d2 = (await c.as(ANNA)('PUT', `drafts/${d.id}`, { subject: '', html: '<p>Hier das Passwort: geheim123</p>', attachments: [...d.attachments.map((x) => ({ id: x.id })),
    { mediaId: up.body.mediaId }, { driveNodeId: 42, as: 'copy' }, { driveNodeId: 43, as: 'link', expiresDays: 7, password: '4711' }] })).json.draft;
  assert.deepEqual(d2.attachments.map((x) => [x.name, x.as]), [['Beleg.pdf', 'copy'], ['Datei', 'copy'], ['Datei-42.pdf', 'link'], ['Drive', 'link']]);
  assert.deepEqual(d2.warnings.map((w) => w.kind).sort(), ['no_subject', 'password', 'too_large']);
  assert.ok(c.drive.calls.some((x) => x.name === 'give_file' && x.payload.nodeId === 42));
  assert.ok(c.drive.calls.some((x) => x.name === 'share_link' && x.payload.nodeId === 42), 'too large: switched to a link');
  assert.deepEqual(c.drive.calls.find((x) => x.name === 'share_link' && x.payload.nodeId === 43).payload, { nodeId: 43, expiresDays: 7, password: '4711' });
  // someone else's upload is refused
  const other = await host.upload({ id: MARC.id }, Buffer.from('x'), 'image/jpeg');
  assert.equal((await c.as(ANNA)('PUT', `drafts/${d.id}`, { attachments: [{ mediaId: other.body.mediaId }] })).json.error.code, 'invalid');
  // files from the device beyond the provider's limit: 413
  const big = await host.upload({ id: ANNA.id }, Buffer.from('x'), 'application/pdf', { bytes: 21 * 1024 * 1024 });
  assert.deepEqual([(await c.as(ANNA)('PUT', `drafts/${d.id}`, { attachments: [{ mediaId: big.body.mediaId }] })).status], [413]);
  const s = (await c.as(ANNA)('POST', `drafts/${d.id}/send`, { sendAt: Date.now() + 3600000 })).json;
  assert.ok(s.sendAt > Date.now() + 3500000);
  await host.tick();
  assert.equal(c.mail.sent.length, 0, 'planned for later');
  await due(host);
  const msg = c.mail.sent[0].message;
  assert.deepEqual(c.mail.sent[0].files.map((f) => [f.filename, f.data]), [['Beleg.pdf', '%PDF-beleg'], ['Datei', 'foto']]);
  assert.match(msg.html, /https:\/\/gc\.example\.com\/s\/link42/);
  assert.match(msg.html, /https:\/\/gc\.example\.com\/s\/link43/);
  assert.equal(msg.inReplyTo, undefined, 'a forward is no answer');
}));

test('a refused send: failed with a push (mail_failed); invalid drafts; another person\'s draft', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  const d = (await c.as(ANNA)('POST', 'drafts', { to: ['bo@web.de'], subject: 'Hallo', html: '<p>x</p>' })).json.draft;
  assert.equal((await c.as(ANNA)('POST', 'drafts', { to: ['kein-mail'] })).json.error.code, 'invalid');
  assert.equal((await c.as(MARC)('GET', `drafts/${d.id}`)).status, 404);
  const empty = (await c.as(ANNA)('POST', 'drafts', {})).json.draft;
  assert.equal((await c.as(ANNA)('POST', `drafts/${empty.id}/send`, {})).json.error.code, 'invalid', 'no recipient');
  c.mail.logins.get('anna@gmx.de').pass = 'geändert';
  const s = (await c.as(ANNA)('POST', `drafts/${d.id}/send`, {})).json;
  await due(host);
  const o = (await c.as(ANNA)('GET', 'outbox')).json.items[0];
  assert.deepEqual([o.id, o.state, o.error], [s.outboxId, 'failed', 'auth_failed']);
  const p = host.notifications.find((n) => n.topic === 'mail_failed');
  assert.deepEqual(p.data.mail, { outboxId: s.outboxId });
  // 1.19.2: a refused SMTP sign-in fails the send only — the account (IMAP) keeps its state
  assert.notEqual((await c.as(ANNA)('GET', 'me')).json.accounts[0].state, 'auth_failed');
  // edit and send again: the failed entry is replaced
  assert.equal((await c.as(ANNA)('POST', `outbox/${s.outboxId}/cancel`)).json.draftId, d.id);
  assert.deepEqual((await c.as(ANNA)('DELETE', `drafts/${d.id}`)).json, { ok: true });
}));

test('the service new_draft (Drive: "Per Mail senden"): a draft with the handed-over files', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  const up = await host.upload({ id: ANNA.id }, Buffer.from('%PDF'), 'application/pdf');
  const r = await host.callService('new_draft', { caller: 'gatecontrol-drive', user: { id: ANNA.id, name: 'Anna', role: 'user' }, payload: { files: [{ mediaId: up.body.mediaId, name: 'Vertrag.pdf' }], subject: 'Vertrag' } });
  assert.equal(r.ok, true);
  const d = (await c.as(ANNA)('GET', `drafts/${r.draftId}`)).json.draft;
  assert.deepEqual([d.subject, d.attachments.map((x) => x.name)], ['Vertrag', ['Vertrag.pdf']]);
  assert.equal((await host.callService('new_draft', { caller: 'gatecontrol-drive', user: null, payload: {} })).ok, false);
}));

test('1.26.0 the list of drafts: the person\'s own with something in them; nothing of the outbox, no untouched answer, no empty one', () => withMail({}, async (host, c) => {
  const acc = await c.addGmx(ANNA, { body: { signature: 'Anna Berg\nTel. 0151 00000000' } });
  await c.addGmx(MARC);
  const anna = c.as(ANNA);
  const made = async (b, as = anna) => (await as('POST', 'drafts', b)).json.draft;
  const ids = async (as = anna) => (await as('GET', 'drafts')).json.items.map((x) => x.id);
  const one = await made({ to: 'bernd@example.com, clara@example.com', subject: 'Angebot', html: '<p>Guten <b>Tag</b>,</p><p>anbei</p>' });
  await made({});
  await made({ html: '<p></p><p>-- <br>Anna Berg<br>Tel. 0151 00000000</p>' });
  const text = await made({ html: '<p>Nur Text</p><p>-- <br>Anna Berg<br>Tel. 0151 00000000</p>' });
  const marc = await made({ subject: 'Von Marc' }, c.as(MARC));
  const r = (await anna('GET', 'drafts')).json.items;
  assert.deepEqual(r.map((x) => x.id).sort(), [one.id, text.id].sort());
  const x = r.find((y) => y.id === one.id);
  assert.deepEqual([x.rev, x.accountId, x.to.map((y) => y.email), x.toCount, x.subject, x.snippet, x.attachments, x.mode], [1, acc.id, ['bernd@example.com', 'clara@example.com'], 2, 'Angebot', 'Guten Tag, anbei', 0, null]);
  assert.equal(r.find((y) => y.id === text.id).snippet.startsWith('Nur Text'), true);
  assert.deepEqual(await ids(c.as(MARC)), [marc.id]);
  for (const [m, p, b] of [['GET', 'drafts/' + marc.id], ['PUT', 'drafts/' + marc.id, { subject: 'x' }], ['DELETE', 'drafts/' + marc.id], ['POST', `drafts/${marc.id}/send`, {}]]) assert.equal((await anna(m, p, b)).status, 404, m);
  // sent: it is in the outbox, taken back it is listed again
  const { outboxId } = (await anna('POST', `drafts/${one.id}/send`, {})).json;
  assert.deepEqual(await ids(), [text.id]);
  await anna('POST', `outbox/${outboxId}/cancel`);
  assert.deepEqual((await ids()).sort(), [one.id, text.id].sort());
  // the account goes: its drafts too
  await anna('DELETE', 'accounts/' + acc.id);
  assert.deepEqual(await ids(), []);
}));

test('1.26.0 two places with the same draft: a change on an older state is a conflict with the draft as it is; the own one whose answer was lost is none', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const K = (n) => 'schluessel-nummer-' + n;
  const d = (await anna('POST', 'drafts', { subject: 'Eins', clientKey: K(0), saveKey: K(1) })).json.draft;
  assert.deepEqual([d.rev, d.saveKey], [1, K(1)]);
  // made once, whatever is asked; what comes right behind it goes in
  const again = (await anna('POST', 'drafts', { subject: 'Eins', clientKey: K(0), saveKey: K(1) })).json;
  assert.deepEqual([again.existing, again.draft.id, again.draft.rev], [true, d.id, 1]);
  const behind = (await anna('POST', 'drafts', { subject: 'Eins und mehr', clientKey: K(0), saveKey: K(2), after: K(1) })).json.draft;
  assert.deepEqual([behind.id, behind.subject, behind.rev], [d.id, 'Eins und mehr', 2]);
  assert.equal((await anna('GET', 'drafts')).json.items.length, 1);
  // the phone changes it, then this one on the older state
  const phone = (await anna('PUT', 'drafts/' + d.id, { subject: 'Vom Handy', rev: 2, saveKey: K(3) })).json.draft;
  assert.equal(phone.rev, 3);
  const late = await anna('PUT', 'drafts/' + d.id, { subject: 'Älter', rev: 2, saveKey: K(4) });
  assert.deepEqual([late.status, late.json.error.code, late.json.error.draft.subject, late.json.error.draft.rev, late.json.error.draft.saveKey], [409, 'conflict', 'Vom Handy', 3, K(3)]);
  // right behind the change under way, and never over another one
  assert.equal((await anna('PUT', 'drafts/' + d.id, { subject: 'Dahinter', rev: 2, after: K(3), saveKey: K(5) })).json.draft.rev, 4);
  assert.equal((await anna('PUT', 'drafts/' + d.id, { subject: 'x', rev: 3, after: K(3) })).status, 409);
  // both at once: one goes in
  const both = await Promise.all([1, 2].map((n) => anna('PUT', 'drafts/' + d.id, { subject: 'Zugleich ' + n, rev: 4 })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  // an older app without rev: as before, and it counts
  assert.equal((await anna('PUT', 'drafts/' + d.id, { subject: 'Alte App', to: 'bernd@example.com' })).json.draft.rev, 6);
  // what goes out is what was seen
  assert.equal((await anna('POST', `drafts/${d.id}/send`, { rev: 5 })).json.error.code, 'conflict');
  assert.equal((await anna('POST', `drafts/${d.id}/send`, { rev: 6 })).status, 200);
  for (const b of [{ rev: 'x' }, { saveKey: 'kurz' }, { saveKey: 5 }]) assert.equal((await anna('PUT', 'drafts/' + d.id, b)).status, b.rev ? 409 : 409, 'waits in the outbox');
}));

test('1.26.1 deleted in the state the app knows: one changed since stays; without rev as before', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const d = (await anna('POST', 'drafts', { subject: 'Eins' })).json.draft;
  await anna('PUT', 'drafts/' + d.id, { subject: 'Vom Handy' });
  const late = await anna('DELETE', 'drafts/' + d.id, null, { rev: '1' });
  assert.deepEqual([late.status, late.json.error.code, late.json.error.draft.subject], [409, 'conflict', 'Vom Handy']);
  assert.equal((await anna('DELETE', 'drafts/' + d.id, null, { rev: 'x' })).json.error.code, 'invalid');
  assert.equal((await anna('DELETE', 'drafts/' + d.id, null, { rev: '2' })).status, 200);
  assert.equal((await anna('GET', 'drafts/' + d.id)).status, 404);
  const e = (await anna('POST', 'drafts', { subject: 'Alte App' })).json.draft;
  assert.equal((await anna('DELETE', 'drafts/' + e.id)).status, 200);
}));

test('1.26.2 deleted with rev while it waits in the outbox: both stay; taken back it goes, a failed one goes along, without rev as before', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const make = async () => { const d = (await anna('POST', 'drafts', { subject: 'Plan', to: [{ email: 'bernd@example.com' }] })).json.draft; return [d, (await anna('POST', `drafts/${d.id}/send`, { rev: d.rev, sendAt: Date.now() + 3600000 })).json.outboxId]; };
  const out = async () => (await anna('GET', 'outbox')).json.items.map((x) => x.draftId);
  const [d, o] = await make();
  for (const state of ['waiting', 'sending']) {
    await host.gc.db.run('UPDATE outbox SET state = ?', [state]);
    for (const rev of [String(d.rev), '9']) {
      const no = await anna('DELETE', 'drafts/' + d.id, null, { rev });
      assert.deepEqual([no.status, no.json.error.code], [409, 'not_waiting']);
    }
    assert.deepEqual([await out(), (await anna('GET', 'drafts/' + d.id)).status], [[d.id], 200]);
  }
  await host.gc.db.run("UPDATE outbox SET state = 'waiting'");
  assert.equal((await anna('POST', `outbox/${o}/cancel`)).json.draftId, d.id);
  assert.equal((await anna('GET', 'drafts/' + d.id)).json.draft.rev, d.rev);
  assert.equal((await anna('DELETE', 'drafts/' + d.id, null, { rev: String(d.rev) })).status, 200);
  const [f] = await make();
  await host.gc.db.run("UPDATE outbox SET state = 'failed'");
  assert.equal((await anna('DELETE', 'drafts/' + f.id, null, { rev: String(f.rev) })).status, 200);
  const [old] = await make();
  assert.equal((await anna('DELETE', 'drafts/' + old.id)).status, 200);
  assert.deepEqual(await out(), []);
}));

test('1.26.0 an answer: listed once somebody wrote in it, its tie to the mail stays; a refused attachment keeps the text and says the rev', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { name: 'Tim', address: 'tim@example.com' }, subject: 'Frage', text: 'Geht das?', messageId: '<frage@example.com>' });
  await c.addGmx(ANNA);
  await c.tick();
  const [m] = (await c.list(ANNA, {})).items;
  const anna = c.as(ANNA);
  const d = (await anna('POST', 'drafts', { mode: 'reply', replyTo: m.id })).json.draft;
  assert.deepEqual([d.rev, d.mode, (await anna('GET', 'drafts')).json.items.length], [1, 'reply', 0]);
  const put = (await anna('PUT', 'drafts/' + d.id, { html: '<p>Ja, gern.</p>' + d.html, rev: 1 })).json.draft;
  const [x] = (await anna('GET', 'drafts')).json.items;
  assert.deepEqual([x.id, x.rev, x.mode, x.subject, x.snippet.startsWith('Ja, gern.')], [d.id, 2, 'reply', 'Re: Frage', true]);
  const bad = await anna('PUT', 'drafts/' + d.id, { subject: 'Re: Frage!', rev: put.rev, attachments: [{ mediaId: 'f'.repeat(32) }] });
  assert.notEqual(bad.status, 200);
  assert.equal(bad.json.error.rev, 3, JSON.stringify(bad.json));
  const now = (await anna('GET', 'drafts/' + d.id)).json.draft;
  assert.deepEqual([now.subject, now.rev, now.attachments], ['Re: Frage!', 3, []]);
  await anna('POST', `drafts/${d.id}/send`, { rev: 3 });
  await due(host);
  assert.equal(c.mail.sent[0].message.inReplyTo, '<frage@example.com>');
  assert.deepEqual((await anna('GET', 'drafts')).json.items, []);
}));

test('1.26.0 an attachment asked for twice is there once, also when both come at the same time', () => withMail({ gatecontrol: '1.219.0', drive: fakeDrive() }, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const key = 'anhang-nummer-0001';
  const attachments = [{ driveNodeId: 9, as: 'copy', key }];
  const d = (await anna('POST', 'drafts', { subject: 'Mit Datei', clientKey: 'entwurf-nummer-001', attachments })).json.draft;
  assert.deepEqual(d.attachments.map((x) => x.key), [key]);
  const two = { driveNodeId: 9, as: 'copy', key: 'anhang-nummer-0002' };
  const r = await Promise.all([0, 1].map(() => anna('PUT', 'drafts/' + d.id, { attachments: [{ id: d.attachments[0].id }, two] })));
  assert.deepEqual(r.map((x) => x.status), [200, 200]);
  const again = (await anna('PUT', 'drafts/' + d.id, { attachments: [...attachments, two] })).json.draft;
  assert.deepEqual(again.attachments.map((x) => x.key), [key, two.key]);
  assert.equal(again.attachments[0].id, d.attachments[0].id);
  assert.equal((await anna('GET', 'drafts')).json.items[0].attachments, 2);
  const both = await Promise.all([0, 1].map(() => anna('POST', 'drafts', { subject: 'Zugleich', clientKey: 'entwurf-nummer-002', attachments: [{ driveNodeId: 9, as: 'copy', key }] })));
  assert.equal(new Set(both.map((x) => x.json.draft.id)).size, 1);
  assert.deepEqual(both.map((x) => x.json.draft.attachments.length), [1, 1]);
}));

test('1.26.2 the page\'s saver (ui/draftsaver.js) when answers are lost: every file once, a draft thrown away is the own one, an answer without its mail', () => withMail({ gatecontrol: '1.219.0', drive: fakeDrive() }, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { address: 'bernd@example.com' }, to: [{ address: 'anna@gmx.de' }], subject: 'Frage', text: 'Wann?', messageId: '<frage@example.com>' });
  const acc = await c.addGmx(ANNA, { body: {} });
  await c.tick();
  const anna = c.as(ANNA);
  const { draftSaver } = require('../ui/draftsaver');
  let n = 0;
  const open = (draft) => {
    const w = { text: draft.subject || '', lose: 0, said: [], conflicts: [] };
    w.saver = draftSaver({
      draft, touched: !draft.id, fields: () => ({ accountId: acc.id, subject: w.text, html: '<p>x</p>' }), key: () => 'schluessel-nummer-' + ++n,
      api: async (m, p, b) => {
        const r = await anna(m, p, JSON.parse(JSON.stringify(b)));
        if (w.lose && w.lose--) throw Object.assign(new Error('x'), { code: 'network' });
        if (r.status >= 400) throw Object.assign(new Error('x'), { code: r.json.error.code, extra: r.json.error });
        return r.json;
      },
      setTimeout: () => 0, clearTimeout: () => {}, shown: () => {}, state: () => {}, unsaved: () => {}, failed: (e) => w.said.push(e.code), conflict: (now) => w.conflicts.push(now),
    });
    return w;
  };
  const draft = async (w) => (await anna('GET', 'drafts/' + w.saver.at().id)).json.draft;
  // a file with the first save, and with a later one: the answer is lost, asked again it is there once
  const w = open({ id: null });
  w.text = 'Mit Datei';
  w.lose = 1;
  await assert.rejects(w.saver.attach([{ driveNodeId: 9, as: 'copy' }]));
  await w.saver.save(true);
  w.lose = 1;
  await assert.rejects(w.saver.attach([{ driveNodeId: 9, as: 'copy' }]));
  w.text = 'Mit zwei Dateien';
  await w.saver.save(true);
  let d = await draft(w);
  assert.deepEqual([d.subject, d.attachments.length, w.said, w.conflicts.length], ['Mit zwei Dateien', 2, ['network', 'network'], 0]);
  // thrown away after a lost answer: the rev is an older one, the draft is known as the own one; another device's is not
  w.lose = 1;
  w.text = 'Noch weiter';
  await assert.rejects(w.saver.save(true));
  const at = await w.saver.drop();
  const no = await anna('DELETE', 'drafts/' + at.id, null, { rev: String(at.rev) });
  assert.deepEqual([no.status, w.saver.ours(no.json.error.draft)], [409, true]);
  await anna('PUT', 'drafts/' + at.id, { subject: 'Vom Handy' });
  d = (await anna('GET', 'drafts/' + at.id)).json.draft;
  assert.equal(w.saver.ours(d), false);
  // an answer: draft and mail are deleted elsewhere, kept it is a draft of its own
  const [m] = (await c.list(ANNA, {})).items;
  const a = open((await anna('POST', 'drafts', { mode: 'reply', replyTo: m.id })).json.draft);
  a.text = 'Re: Frage';
  await anna('DELETE', 'drafts/' + a.saver.at().id);
  await host.gc.db.run('DELETE FROM messages WHERE id = ?', [m.id]);
  a.saver.changed();
  a.text = 'Re: Frage, weiter';
  await assert.rejects(a.saver.save(true));
  assert.deepEqual(a.conflicts, [null]);
  await a.saver.mine(null);
  d = await draft(a);
  assert.deepEqual([d.subject, d.mode, a.said], ['Re: Frage, weiter', null, []]);
}));

test('1.26.0 what is no address yet is kept as typed, said, and goes nowhere', () => withMail({}, async (host, c) => {
  await c.addGmx(ANNA);
  const anna = c.as(ANNA);
  const d = (await anna('POST', 'drafts', { partial: { to: 'Cla', bcc: ' ' } })).json.draft;
  assert.deepEqual([d.partial, d.warnings.filter((w) => w.kind === 'partial_address').length], [{ to: 'Cla', cc: '', bcc: '' }, 1]);
  assert.equal((await anna('GET', 'drafts')).json.items.length, 1);
  // an app that does not know it leaves it; gone with null
  assert.equal((await anna('PUT', 'drafts/' + d.id, { to: ['clara@example.com'], subject: 'x' })).json.draft.partial.to, 'Cla');
  assert.deepEqual((await anna('PUT', 'drafts/' + d.id, { partial: null })).json.draft.partial, { to: '', cc: '', bcc: '' });
  for (const partial of ['Cla', { to: 5 }, { to: 'x'.repeat(2001) }]) assert.equal((await anna('PUT', 'drafts/' + d.id, { partial })).json.error.code, 'invalid');
}));

test('1.26.0 sent and changed at the same time: what goes out is what the sender saw; a file still on its way is in or the send waits for it', () => {
  const drive = fakeDrive();
  const give = drive.service;
  let gate = null;
  drive.service = async (x) => { if (gate && x.name === 'give_file') await gate; return give(x); };
  return withMail({ gatecontrol: '1.219.0', drive }, async (host, c) => {
    await c.addGmx(ANNA);
    const anna = c.as(ANNA);
    for (let i = 0; i < 6; i++) {
      const d = (await anna('POST', 'drafts', { subject: 'Alt', to: ['bernd@example.com'] })).json.draft;
      const jobs = [() => anna('PUT', 'drafts/' + d.id, { rev: 1, subject: 'Neu' }), () => anna('POST', `drafts/${d.id}/send`, { rev: 1 })];
      const r = await Promise.all((i % 2 ? jobs.reverse() : jobs).map((f) => f()));
      assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
    }
    for (const how of ['send', 'delete', 'look']) {
      const d = (await anna('POST', 'drafts', { subject: 'Mit Datei', to: ['bernd@example.com'] })).json.draft;
      let go;
      gate = new Promise((ok) => { go = ok; });
      const put = anna('PUT', 'drafts/' + d.id, { rev: 1, attachments: [{ driveNodeId: 9, as: 'copy' }] });
      await settle();
      const then = how === 'send' ? anna('POST', `drafts/${d.id}/send`, { rev: 1 }) : how === 'delete' ? anna('DELETE', 'drafts/' + d.id) : anna('GET', 'drafts/' + d.id);
      await settle();
      go();
      gate = null;
      assert.equal((await put).status, 200, how);
      const r = await then;
      assert.equal(r.status, how === 'send' ? 409 : 200, how);
      if (how === 'look') assert.equal(r.json.draft.attachments.length, 1);
    }
  });
});

test('1.26.0 an answer made with its own text is listed at once; no event handler stays, and the text of an address is not touched', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { name: 'Brandt, Tim', address: 'tim@example.com' }, subject: 'Frage', text: 'Geht das?' });
  await c.addGmx(ANNA);
  await c.tick();
  const [m] = (await c.list(ANNA, {})).items;
  const d = (await c.as(ANNA)('POST', 'drafts', { mode: 'reply', replyTo: m.id, html: '<p>Ja</p><img/onerror=a() src="x"onload=b()><a href="https://example.com/online=1" title="onlinekurs = neu">x</a>' })).json.draft;
  assert.equal(d.html, '<p>Ja</p><img src="x"><a href="https://example.com/online=1" title="onlinekurs = neu">x</a>');
  assert.deepEqual((await c.as(ANNA)('GET', 'drafts')).json.items.map((x) => x.id), [d.id]);
}));

test('1.26.0 a draft saved by an older version is cleaned when it is read; the quote of an answer too', () => withMail({}, async (host, c) => {
  c.mail.login('anna@gmx.de', 'geheim-123');
  c.mail.mail('anna@gmx.de', 'INBOX', { from: { name: 'Tim', address: 'tim@example.com' }, subject: 'Frage', text: 'x', html: '<p>Geht das?</p><svg><set to=x /></svg>' });
  await c.addGmx(ANNA);
  await c.tick();
  const anna = c.as(ANNA);
  const [m] = (await c.list(ANNA, {})).items;
  const reply = (await anna('POST', 'drafts', { mode: 'reply', replyTo: m.id })).json.draft;
  assert.match(reply.html, /Geht das\?/);
  assert.ok(!/<svg|<set/.test(reply.html));
  const d = (await anna('POST', 'drafts', { subject: 'Alt' })).json.draft;
  await host.gc.db.run('UPDATE drafts SET html = ? WHERE id = ?', ['<p>Text online=ja</p><svg><set to=x /></svg>', d.id]);
  assert.equal((await anna('GET', 'drafts/' + d.id)).json.draft.html, '<p>Text online=ja</p>');
}));
