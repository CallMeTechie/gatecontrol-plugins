'use strict';

// 1.3.0 „Diese Seite eine Stunde erlauben“: who may open a page for whom, a child's question and the parents' answer, what
// nobody else gets to see, and children who may not suspend for themselves any more. The fixed rules (endings, dangerous
// pages, pauses and times) are GateControl's; the mock follows services/vpnDnsPages.js.

const { describe, it, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { setup, settings, P, ADMIN, MARC, SABINE, LEA, TIM, GAST, BOSS, FAMILY, BUERO } = require('./helpers');
const plugin = require('../server/index');
const rights = require('../server/rights');
const pages = require('../server/pages');

const PAGE = 'shop.example';
const noTimes = () => { const x = settings(); x.profiles[1].schedules = []; return x; };
const start = (o = {}) => setup({ settings: noTimes(), config: { pause: { children: false } }, ...o });
const roles = (adults) => [{ plugin: 'gatecontrol-familie', provides: ['family_roles'], service: () => ({ ok: true, parents: [2, 3], children: [4, 5], adults }) }];

let s;
afterEach(async () => { mock.timers.reset(); if (s) await s.host.close(); s = null; });
const code = (r) => [r.http, r.code];
const sent = (topic) => s.host.notifications.filter((n) => n.topic === topic);
const press = (userId, n, action) => s.host.notifyAction({ userId, action, data: { dns: n.data.dns } });
const ask = (domain = PAGE, user = LEA, peer = P.leaPhone) => s.app(user, peer, 'POST', 'pages/ask', { domain });

describe('adults', () => {
  it('a device of somebody else answers like none at all, filtered or not; the own one says why', async () => {
    s = await start();
    for (const [user, own] of [[GAST, P.guest], [LEA, P.leaPhone], [SABINE, null]]) {
      for (const peerId of [P.marcWork, P.marcPhone, P.boss, P.gateway, 999]) {
        for (const [op, b] of [['check', {}], ['allow', { for: 15 }], ['ask', {}]]) {
          const r = await s.app(user, own, 'POST', `pages/${op}`, { domain: PAGE, peerId, ...b });
          assert.deepEqual([...code(r), r.page, r.reason], [404, 'not_found', undefined, undefined], `${user.name} ${op} ${peerId}`);
        }
        assert.deepEqual(code(await s.portal(user, 'GET', 'pages/recent', null, { peerId })), [404, 'not_found'], `${user.name} recent ${peerId}`);
      }
    }
    const mine = await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, peerId: P.marcWork, for: 15 });
    assert.deepEqual([mine.code, mine.reason], ['page_not_allowed', 'not_filtered']);
  });

  it('the page is the one a browser would open, however the address is written', async () => {
    s = await start();
    for (const domain of ['https://shop.example/x', 'shop.example\\geheim', 'https://shop.example\\@andere.example', 'https://shop.example?x=@andere.example', 'https://ich:geheim@shop.example:8443/x']) {
      assert.equal((await s.app(MARC, P.marcPhone, 'POST', 'pages/check', { domain })).page.domain, 'shop.example', domain);
    }
  });

  it('open a page for the own device; it is listed with its end and can be ended', async () => {
    s = await start();
    const r = await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: 'https://Shop.Example/kasse?x=1', for: 60 });
    assert.equal(r.http, 200, JSON.stringify(r));
    assert.deepEqual(s.grants(), [`${P.marcPhone} ${PAGE}`]);
    const p = r.status.pages;
    assert.deepEqual([p.mode, p.recent, p.running.length, p.running[0].domain, p.running[0].byMe], ['allow', true, 1, PAGE, true]);
    assert.ok(Math.abs(p.running[0].remainingSeconds - 3600) < 5);
    assert.deepEqual((await s.app(MARC, P.officePc, 'GET', 'status')).pages.running, [], 'not on the other device');
    const e = await s.app(MARC, P.marcPhone, 'POST', 'pages/end', { id: p.running[0].id });
    assert.deepEqual([e.ended, e.status.pages.running], [true, []]);
    assert.deepEqual(code(await s.app(MARC, P.marcPhone, 'POST', 'pages/end', { id: p.running[0].id })), [404, 'not_found']);
  });

  it('15 minutes, until tomorrow 7 o’clock, nothing else — and not longer than the administrator allows', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 3, 16, 12).getTime() });
    s = await start();
    let r = await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, for: 'morning' });
    assert.equal(r.grant.until, new Date(2026, 10, 4, 7).toISOString());
    for (const f of [30, 0, '60', null, undefined, 'forever', 100000]) assert.deepEqual(code(await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, for: f })), [400, 'invalid'], String(f));
    await s.config({ pages: { longest: 15 } });
    r = await s.app(MARC, P.marcPhone, 'GET', 'status');
    assert.deepEqual(r.pages.choices.map((c) => c.for), [15]);
    assert.deepEqual(code(await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 })), [403, 'page_too_long']);
    assert.equal((await s.app(ADMIN, P.annaPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 })).http, 200, 'an administrator');
    mock.timers.setTime(new Date(2026, 10, 4, 1, 30).getTime());
    assert.equal(pages.morning(), new Date(2026, 10, 4, 7).getTime(), 'at night: the coming morning');
  });

  it('„Nur Admins“, „Je Profil“, switched off, an older GateControl, the filter down', async () => {
    s = await start();
    const go = () => s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 });
    await s.config({ pages: { who: 'admins' } });
    let r = await go();
    assert.deepEqual([...code(r), r.reason, r.error], [403, 'page_not_allowed', 'admins_only', 'Einzelne Seiten erlauben dürfen hier nur Admins.']);
    assert.deepEqual([(await s.app(MARC, P.marcPhone, 'GET', 'status')).pages.mode, (await s.app(MARC, P.marcPhone, 'GET', 'status')).pages.children], [null, []]);
    await s.config({ pages: { who: 'profile', profiles: { default: false } } });
    assert.equal((await go()).reason, 'profile');
    await s.config({ pages: { who: 'adults' } });
    await s.admin('PUT', 'settings', { pages: { allow: false } });
    assert.deepEqual(code(await go()), [409, 'pages_off']);
    assert.equal((await s.app(MARC, P.marcPhone, 'GET', 'status')).pages, null);
    await s.admin('PUT', 'settings', { pages: { allow: true } });
    await s.host.vpnDnsEvent({ type: 'fallback' });
    assert.deepEqual(code(await go()), [409, 'not_filtering']);
    await s.host.close();
    s = await start({ gatecontrol: '1.300.0' });
    r = await s.app(MARC, P.marcPhone, 'GET', 'status');
    assert.deepEqual([r.http, r.pages, r.state], [200, null, 'active']);
    assert.deepEqual(code(await go()), [409, 'pages_off']);
  });

  it('dangerous, always blocked, an ending: refused with a reason in words; nothing is opened', async () => {
    s = await start();
    for (const [domain, c] of [['phish.example', 'page_dangerous'], ['a.malware.example', 'page_dangerous'], ['temu.com', 'page_always_blocked'], ['co.uk', 'page_suffix'], ['', 'invalid_domain'], ['a b', 'invalid']]) {
      const r = await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain, for: 60, danger: domain === 'phish.example' });
      assert.ok(r.http >= 400 && (r.code === c || r.code === 'invalid_domain'), `${domain}: ${JSON.stringify(r)}`);
      assert.ok(r.error.length > 10);
    }
    assert.deepEqual(s.grants(), []);
    const k = async (user, peer, domain) => (await s.app(user, peer, 'POST', 'pages/check', { domain })).page.can;
    assert.deepEqual([await k(MARC, P.marcPhone, 'phish.example'), await k(ADMIN, P.annaPhone, 'phish.example'), await k(MARC, P.marcPhone, 'temu.com'), await k(ADMIN, P.annaPhone, 'temu.com'), await k(LEA, P.leaPhone, PAGE), await k(LEA, P.leaPhone, 'phish.example')],
      ['no', 'danger', 'no', 'allow', 'ask', 'no']);
    const r = await s.app(ADMIN, P.annaPhone, 'POST', 'pages/allow', { domain: 'phish.example', danger: true });
    assert.ok(Math.abs(Date.parse(r.grant.until) - Date.now() - 15 * 60000) < 5000);
    assert.deepEqual(code(await s.app(ADMIN, P.annaPhone, 'POST', 'pages/allow', { domain: 'phish.example', for: 15 })), [403, 'page_dangerous'], 'not without saying so');
    assert.deepEqual(code(await s.portal(ADMIN, 'POST', 'pages/allow', { domain: 'phish.example', peerId: P.leaPhone, danger: true })), [403, 'page_dangerous'], 'not for somebody else');
    s.host.vpnDns.dangerUnknown = true;
    assert.equal(await k(MARC, P.marcPhone, PAGE), 'wait');
    assert.deepEqual(code(await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 })), [503, 'unavailable']);
  });
});

describe('whose device', () => {
  it('nobody opens, ends or sees anything of somebody else; a parent does for the children, not for the other parent', async () => {
    s = await start({ vpnDns: { recent: { [P.leaPhone]: [{ domain: 'geheim.example' }], [P.marcPhone]: [{ domain: PAGE }] } } });
    const allow = (user, peerId) => s.portal(user, 'POST', 'pages/allow', { domain: PAGE, peerId, for: 60 });
    for (const [u, peer] of [[GAST, P.leaPhone], [GAST, P.marcPhone], [SABINE, P.marcPhone], [MARC, P.annaPhone], [LEA, P.timTablet], [LEA, P.marcPhone], [MARC, P.gateway], [MARC, 999]]) assert.deepEqual(code(await allow(u, peer)), [404, 'not_found'], `${u.name} ${peer}`);
    assert.equal((await allow(MARC, P.leaPhone)).http, 200);
    assert.equal((await allow(ADMIN, P.timTablet)).http, 200);
    const st = await s.portal(SABINE, 'GET', 'status');
    assert.deepEqual(st.pages.children.map((k) => [k.name, k.running.map((g) => [g.domain, g.by.name])]), [['Lea', [[PAGE, 'Marc']]], ['Tim', [[PAGE, 'Anna']]]]);
    assert.deepEqual((await s.app(LEA, P.leaPhone, 'GET', 'status')).pages.running.map((g) => g.by.name), ['Marc'], 'the child sees it');
    const id = st.pages.children[0].running[0].id;
    for (const u of [GAST, TIM]) assert.deepEqual(code(await s.portal(u, 'POST', 'pages/end', { id })), [404, 'not_found']);
    assert.equal((await s.portal(SABINE, 'POST', 'pages/end', { id })).ended, true);
    // what was last blocked: the person alone — no parent, no administrator
    for (const u of [MARC, SABINE, ADMIN, BOSS, TIM, GAST]) assert.deepEqual(code(await s.portal(u, 'GET', 'pages/recent', null, { peerId: P.leaPhone })), [404, 'not_found'], u.name);
    const r = await s.portal(LEA, 'GET', 'pages/recent', null, { peerId: P.leaPhone });
    assert.deepEqual(r.entries.map((e) => [e.domain, e.can]), [['geheim.example', 'ask']]);
    for (const u of [MARC, ADMIN]) for (const p of ['status', 'people']) assert.ok(!JSON.stringify(await s.portal(u, 'GET', p)).includes('geheim'));
  });

  it('the settings page: who has how many pages open, never which; the administrator ends them', async () => {
    s = await start();
    await s.app(MARC, P.marcPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 });
    await s.portal(SABINE, 'POST', 'pages/allow', { domain: PAGE, peerId: P.leaPhone, for: 15 });
    const all = await s.admin('GET', 'all');
    assert.deepEqual(all.pages.map((x) => [x.person, x.device, x.count, x.by]), [['Marc', 'Marcs Handy', 1, null], ['Lea', 'Leas Handy', 1, 'Sabine']]);
    assert.ok(!JSON.stringify(all.pages).includes('shop') && !JSON.stringify((await s.admin('GET', 'live')).pages).includes('shop'));
    assert.deepEqual((await s.admin('POST', 'pages/end', { peerId: P.marcPhone })).pages.map((x) => x.person), ['Lea']);
    assert.deepEqual(code(await s.admin('POST', 'pages/end', {})), [400, 'invalid']);
  });

  it('several devices and none named: it is asked which one', async () => {
    s = await start();
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/allow', { domain: PAGE, for: 60 })), [400, 'invalid']);
    assert.equal((await s.portal(SABINE, 'POST', 'pages/allow', { domain: PAGE, for: 60 })).code, 'no_device');
    assert.equal((await s.portal(GAST, 'POST', 'pages/allow', { domain: PAGE, for: 60 })).http, 200);
  });
});

describe('a child asks', () => {
  it('the parents get the one page with two buttons; the first answer counts; the child is told', async () => {
    s = await start();
    assert.deepEqual(code(await s.app(LEA, P.leaPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 })), [403, 'page_not_allowed']);
    const r = await ask();
    assert.deepEqual([r.http, r.ask.state, r.status.pages.mode, r.status.pages.asks.length], [200, 'open', 'ask', 1], JSON.stringify(r));
    const n = sent('page_ask');
    assert.equal(n.length, 1);
    assert.deepEqual(n[0].users, [MARC.id, SABINE.id]);
    assert.ok(n[0].title.includes('Lea') && n[0].body.includes(PAGE));
    assert.deepEqual(n[0].data.actions.map((a) => a.id || a.type), ['page_allow', 'page_deny', 'open']);
    assert.deepEqual((await s.portal(SABINE, 'GET', 'status')).pages.inbox.map((a) => [a.name, a.domain, a.device.name]), [['Lea', PAGE, 'Leas Handy']]);
    assert.deepEqual((await s.portal(ADMIN, 'GET', 'status')).pages.inbox, [], 'an administrator who is no parent');

    await Promise.all([press(MARC.id, n[0], 'page_allow'), press(SABINE.id, n[0], 'page_deny')]);
    assert.deepEqual(s.grants(), [`${P.leaPhone} ${PAGE}`]);
    const told = sent('page_answer');
    assert.deepEqual(told.map((x) => x.users).sort(), [[SABINE.id], [LEA.id]].sort(), 'the child, and the parent who was too late');
    assert.ok(told.find((x) => x.users[0] === LEA.id).title.includes('Marc'));
    assert.ok(told.find((x) => x.users[0] === SABINE.id).body.includes('Marc'));
    assert.deepEqual((await s.app(LEA, P.leaPhone, 'GET', 'status')).pages.asks.map((a) => [a.state, a.by.name]), [['allowed', 'Marc']]);
    assert.ok(Math.abs(Date.parse(s.host.vpnDns.grants[0].until ? new Date(s.host.vpnDns.grants[0].until).toISOString() : 0) - Date.now() - 3600000) < 5000);
  });

  it('a page that became dangerous after the question: shown as such, nobody can allow it; an unknown list is not named', async () => {
    s = await start({ vpnDns: { test: () => ({ action: 'allow', reason: 'default' }) } });
    const id = (await ask()).ask.id;
    assert.equal(sent('page_ask')[0].body, `${PAGE} · Leas Handy`);
    const inbox = async (u) => (await s.portal(u, 'GET', 'status')).pages.inbox.map((a) => [a.can, a.danger, a.list]);
    assert.deepEqual(await inbox(MARC), [['allow', false, null]]);
    s.host.vpnDns.dangerUnknown = true;
    assert.deepEqual(await inbox(MARC), [['wait', false, null]]);
    s.host.vpnDns.dangerUnknown = false;
    s.host.vpnDns.dangerous = [PAGE];
    assert.deepEqual(await inbox(MARC), [['no', true, null]]);
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/answer', { id, allow: true })), [403, 'page_dangerous']);
    await press(MARC.id, sent('page_ask')[0], 'page_allow');
    assert.ok(/gefährlich/.test(sent('page_answer')[0].body));
    assert.deepEqual(s.grants(), []);
    assert.equal((await s.portal(MARC, 'POST', 'pages/answer', { id, allow: false })).ask.state, 'denied');
  });

  it('only a parent answers, also by a forged button; nothing by a wrong id', async () => {
    s = await start();
    const id = (await ask()).ask.id;
    for (const u of [LEA, TIM, GAST, ADMIN]) assert.deepEqual(code(await s.portal(u, 'POST', 'pages/answer', { id, allow: true })), [404, 'not_found'], u.name);
    for (const u of [LEA, TIM, GAST]) await press(u.id, { data: { dns: { ask: id } } }, 'page_allow');
    await press(MARC.id, { data: { dns: { ask: 99 } } }, 'page_allow');
    await press(MARC.id, { data: { dns: { ask: id } } }, 'something');
    await s.host.notifyAction({ userId: MARC.id, action: 'page_allow', data: {} });
    assert.deepEqual(s.grants(), []);
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/answer', { id })), [400, 'invalid']);
    assert.equal((await s.portal(MARC, 'POST', 'pages/answer', { id, allow: true, for: 15 })).ask.state, 'allowed');
    assert.deepEqual(code(await s.portal(SABINE, 'POST', 'pages/answer', { id, allow: false })), [409, 'ask_answered']);
  });

  it('the same question twice is one; after a No not again today, also not for a page below it; ten a day', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 3, 15).getTime() });
    s = await start();
    const [a, b] = await Promise.all([ask(), ask('SHOP.example.')]);
    assert.equal(a.ask.id, b.ask.id);
    assert.equal(sent('page_ask').length, 1);
    await s.portal(SABINE, 'POST', 'pages/answer', { id: a.ask.id, allow: false });
    for (const d of [PAGE, 'www.' + PAGE]) assert.deepEqual(code(await ask(d)), [409, 'ask_denied_today'], d);
    assert.equal((await ask(PAGE, TIM, P.timTablet)).http, 200, 'the brother may ask');
    for (let i = 1; i < 10; i++) assert.equal((await ask(`s${i}.example`)).http, 200, String(i));
    assert.deepEqual(code(await ask('s10.example')), [429, 'ask_limit']);
    mock.timers.setTime(new Date(2026, 10, 4, 8).getTime());
    assert.equal((await ask()).http, 200, 'the next day');
  });

  it('nobody answers: after two hours the question is over, and it is not kept longer than the day', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 3, 15).getTime() });
    s = await start();
    const id = (await ask()).ask.id;
    mock.timers.tick(2 * 3600000);
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/answer', { id, allow: true })), [409, 'ask_expired']);
    assert.equal((await s.app(LEA, P.leaPhone, 'GET', 'status')).pages.asks[0].state, 'expired');
    mock.timers.setTime(new Date(2026, 10, 4, 0, 5).getTime());
    await s.host.tick();
    assert.ok(!JSON.stringify(await s.host.gc.settings.get(pages.KEY)).includes(PAGE));
  });

  it('dangerous and always blocked pages cannot be asked for; without parents there is nobody to ask', async () => {
    s = await start();
    assert.deepEqual(code(await ask('phish.example')), [403, 'page_dangerous']);
    assert.deepEqual(code(await ask('roblox.com')), [403, 'page_always_blocked']);
    assert.deepEqual(code(await ask(PAGE, MARC, P.marcPhone)), [403, 'page_not_allowed'], 'an adult needs no answer');
    assert.equal(sent('page_ask').length, 0);
    await s.config({ pages: { ask: false } });
    assert.equal((await ask()).reason, 'children');
    await s.host.close();
    s = await start({ groups: [{ ...FAMILY, members: FAMILY.members.filter((m) => m.role === 'child') }, BUERO] });
    assert.deepEqual(code(await ask()), [409, 'no_parents']);
  });

  it('the device changed hands, the protection went off before the answer: nothing is opened, the question stays', async () => {
    s = await start();
    const id = (await ask()).ask.id;
    await s.host.vpnDnsEvent({ type: 'fallback' });
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/answer', { id, allow: true })), [409, 'not_filtering']);
    await s.host.vpnDnsEvent({ type: 'restored' });
    s.host.vpnDns.peers.find((p) => p.id === P.leaPhone).userId = GAST.id;
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/answer', { id, allow: true })), [404, 'not_found']);
    assert.deepEqual(s.grants(), []);
  });

  it('a blocked time holds on: the answer says so', async () => {
    const all = settings();
    all.profiles[1].schedules = [{ days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '24:00', block: 'all' }];
    s = await start({ settings: all, vpnDns: { test: ({ profile }) => (profile.id === 'pkinder01' ? { action: 'block', reason: 'schedule' } : null) } });
    const id = (await ask()).ask.id;
    const r = await s.portal(MARC, 'POST', 'pages/answer', { id, allow: true });
    assert.equal(r.stronger, 'schedule');
    assert.ok(/gesperrte Zeit/.test(sent('page_answer')[0].body));
  });
});

describe('children and suspending', () => {
  const LEGACY = { setupDone: true, pause: { who: 'all', maxMinutes: 60, forever: false, profiles: {} } };
  const suspend = (user, peer) => s.app(user, peer, 'POST', 'pause', { minutes: 60 });

  it('a child may not any more, neither by another device nor through the portal; parents may for the child', async () => {
    s = await start();
    let r = await suspend(LEA, P.leaPhone);
    assert.deepEqual([...code(r), r.reason], [403, 'not_allowed', 'children']);
    for (const b of [{ minutes: 5, userId: LEA.id }, { minutes: 5, peerId: P.leaPhone }, { minutes: 5, peerId: P.timTablet }]) assert.equal((await s.portal(LEA, 'POST', 'pause', b)).http, 403);
    assert.equal((await s.app(LEA, P.leaPhone, 'GET', 'status')).may.pause, false);
    assert.equal((await suspend(MARC, P.marcPhone)).http, 200);
    r = await s.portal(MARC, 'POST', 'pause', { minutes: 5, userId: LEA.id });
    assert.equal(r.http, 200);
    assert.equal((await s.app(LEA, P.leaPhone, 'POST', 'resume', {})).http, 200, 'switching back on always');
  });

  it('after the update: what runs goes on, the administrators are told once, the switch takes it back', async () => {
    s = await setup({ settings: noTimes(), rawConfig: LEGACY });
    assert.deepEqual(sent('news').map((n) => n.users), [[ADMIN.id, BOSS.id]]);
    assert.equal((await s.admin('GET', 'all')).childrenNotice, true);
    await s.host.tick(); await s.host.tick();
    assert.equal(sent('news').length, 1);
    await s.config({ notify: { weekly: true } });
    assert.equal((await s.admin('GET', 'all')).childrenNotice, true, 'another setting does not hide it');
    assert.equal((await suspend(LEA, P.leaPhone)).http, 403);
    const r = await s.admin('POST', 'children-notice', { allow: true });
    assert.deepEqual([r.config.pause.children, r.childrenNotice], [true, false]);
    assert.equal((await suspend(LEA, P.leaPhone)).http, 200);
    assert.equal((await s.admin('GET', 'all')).childrenNotice, false);
  });

  it('a suspension a child started before the update is not ended', async () => {
    s = await setup({ settings: noTimes() });
    await suspend(LEA, P.leaPhone);
    await s.config({ pause: { children: false } });
    assert.equal((await s.app(LEA, P.leaPhone, 'GET', 'status')).state, 'paused');
    assert.equal((await s.app(LEA, P.leaPhone, 'POST', 'pause', { extend: 30 })).http, 403, 'but not made longer');
  });

  it('„Nur Admins“ and „Je Profil“ stay as they are, without a notice; nor on a new server or without children', async () => {
    for (const who of ['admins', 'profile']) {
      s = await setup({ settings: noTimes(), rawConfig: { ...LEGACY, pause: { ...LEGACY.pause, who } } });
      assert.equal((await s.admin('GET', 'all')).childrenNotice, false, who);
      assert.equal((await suspend(LEA, P.leaPhone)).http, who === 'profile' ? 200 : 403, who);
      assert.equal(sent('news').length, 0);
      await s.host.close();
    }
    s = await setup({ settings: null, rawConfig: null });
    assert.equal((await s.admin('GET', 'all')).childrenNotice, false);
    await s.host.close();
    s = await setup({ settings: noTimes(), rawConfig: LEGACY, groups: [BUERO] });
    assert.equal(sent('news').length, 0);
  });

  it('18 or older: like an adult; when Familie does not answer, a child stays a child', async () => {
    s = await start({ host: { services: roles([LEA.id]) } });
    rights.reset();
    assert.equal((await s.app(LEA, P.leaPhone, 'POST', 'pages/allow', { domain: PAGE, for: 60 })).http, 200);
    assert.equal((await suspend(LEA, P.leaPhone)).http, 200);
    assert.equal((await s.app(TIM, P.timTablet, 'GET', 'status')).pages.mode, 'ask');
    assert.deepEqual(code(await s.portal(MARC, 'POST', 'pages/allow', { domain: PAGE, peerId: P.leaPhone, for: 60 })), [404, 'not_found'], 'no parent decides for a grown-up');
    await s.host.close();
    s = await start({ host: { services: [{ plugin: 'gatecontrol-familie', provides: ['family_roles'], service: () => { throw new Error('down'); } }] } });
    assert.equal((await s.app(LEA, P.leaPhone, 'GET', 'status')).pages.mode, 'ask');
  });
});

it('the hook never throws', async () => {
  s = await start();
  for (const x of [undefined, {}, { userId: 99, action: 'page_allow', data: { dns: { ask: 1 } } }, { userId: 2, action: 'page_allow', data: { dns: { ask: 'x' } } }]) await assert.doesNotReject(plugin.notifyAction(x, s.host.gc));
});
