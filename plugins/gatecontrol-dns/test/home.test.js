'use strict';

// 1.4.0: single pages at home without the VPN. Which device somebody is on and whose it is, decides GateControl (gc.vpnDns.home,
// its tests/home_pages.test.js); here: who may do what with it, a child's question, „Um Zuordnung bitten“ and its answer.

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { setup, settings, P, ADMIN, MARC, SABINE, LEA, TIM, GAST, BOSS } = require('./helpers');

const PAGE = 'shop.example';
const HOME = { devices: [{ id: 71, name: 'Marcs Handy', userId: 2 }, { id: 72, name: 'Leas Handy', userId: 4 }, { id: 73, name: 'Annas Handy', userId: 1 }, { id: 74, name: 'Tablet', userId: null }], where: { 2: 71, 4: 72, 1: 73, 3: 74 },
  recent: { 71: [{ domain: PAGE }, { domain: 'phish.example', danger: true }] } };
let s;
const start = async (o = {}) => { s = await setup({ config: { pause: { children: false }, ...(o.config || {}) }, vpnDns: { version: 6, home: { ...JSON.parse(JSON.stringify(HOME)), ...(o.home || {}) }, ...(o.vpnDns || {}) }, settings: o.settings }); return s; };
afterEach(async () => { if (s) await s.host.close(); s = null; });
/** An app at home without the VPN: no peer, `home` is what the host finds out about the request. */
const app = async (user, method, p, body, home = true) => { const r = await s.host.request({ method, path: '/' + p, body: body || null, home, user: { ...user, portal: true, loggedIn: true, app: true, peerId: null }, lang: 'de' }); return { http: r.status || 200, ...r.json }; };
const status = (user, home) => app(user, 'GET', 'status', null, home).then((r) => r.home);
const open = () => s.host.vpnDns.home.grants.map((g) => `${g.homeDevice} ${g.domain}`);
const sent = (topic) => s.host.notifications.filter((n) => n.topic === topic);

describe('the own device at home', () => {
  it('recently blocked, allowed, listed, ended; the app sends no device', async () => {
    await start();
    const h = await status(MARC);
    assert.deepEqual([h.state, h.device, h.mode, h.recent, h.choices.map((c) => c.for)], ['ready', { id: 71, name: 'Marcs Handy' }, 'allow', true, [15, 60, 'morning']]);
    assert.deepEqual((await app(MARC, 'GET', 'pages/home-recent')).entries.map((e) => [e.domain, e.can]), [[PAGE, 'allow'], ['phish.example', 'no']]);
    // whatever it names, it is the device it is on
    const r = await app(MARC, 'POST', 'pages/home-allow', { domain: 'https://shop.example\\x', for: 15, homeDevice: 72, peerId: P.leaPhone });
    assert.equal(r.http, 200, JSON.stringify(r));
    assert.deepEqual(open(), ['71 shop.example']);
    assert.ok(Math.abs(r.status.home.running[0].remainingSeconds - 900) < 5);
    assert.equal((await app(LEA, 'POST', 'pages/home-end', { id: r.grant.id })).code, 'not_found');
    assert.deepEqual((await app(MARC, 'POST', 'pages/home-end', { id: r.grant.id })).status.home.running, []);
  });

  it('not at home, a browser, an older GateControl: nothing of it', async () => {
    await start();
    assert.equal(await status(MARC, false), null);
    for (const op of ['allow', 'ask', 'request', 'check']) assert.notEqual((await app(MARC, 'POST', `pages/home-${op}`, { domain: PAGE, for: 15 }, false)).http, 200, op);
    assert.equal((await app(MARC, 'POST', 'pages/home-prove', {}, false)).code, 'not_home');
    assert.deepEqual(open(), []);
    await s.host.close();
    s = await setup({ gatecontrol: '1.423.0' });
    assert.equal(await status(MARC), null);
    assert.equal((await app(MARC, 'POST', 'pages/home-allow', { domain: PAGE, for: 15 })).code, 'unsupported');
    assert.deepEqual((await s.admin('GET', 'live')).homeRequests, []);
  });

  it('what is not ready says what is missing, and the app gets the number to prove it', async () => {
    for (const state of ['prove', 'behind_router', 'gateway_old', 'filter_off']) {
      await start({ home: { where: { 2: state } } });
      const h = await status(MARC);
      assert.deepEqual([h.state, h.device, h.running], [state, null, []]);
      const r = await app(MARC, 'POST', 'pages/home-allow', { domain: PAGE, for: 15 });
      assert.deepEqual([r.http, r.code, r.state], [409, 'home_not_ready', state]);
      if (state === 'prove') assert.deepEqual(Object.keys(await app(MARC, 'POST', 'pages/home-prove')).filter((k) => !['http', 'ok'].includes(k)).sort(), ['nonce', 'seconds', 'tlsSha256', 'urls']);
      if (state === 'gateway_old') assert.equal((await app(MARC, 'POST', 'pages/home-prove')).code, 'gateway_old');
      await s.host.close();
    }
    s = null;
  });

  it('who may: admins only, a VPN profile that forbids it, switched off; dangerous pages', async () => {
    const no = async (user, body = { domain: PAGE, for: 15 }) => { const r = await app(user, 'POST', 'pages/home-allow', body); return [r.http, r.code, r.reason]; };
    await start({ config: { pages: { who: 'admins' } } });
    assert.deepEqual(await no(MARC), [403, 'page_not_allowed', 'admins_only']);
    assert.equal((await no(ADMIN))[0], 200);
    assert.deepEqual(await no(ADMIN, { domain: 'phish.example', for: 15 }), [403, 'page_dangerous', undefined]);
    assert.equal((await no(ADMIN, { domain: 'phish.example', danger: true }))[0], 200);
    await s.host.close();
    await start({ config: { pages: { who: 'profile', profiles: { default: false } } } });
    assert.deepEqual(await no(MARC), [403, 'page_not_allowed', 'profile'], 'switching the VPN off is no way round');
    await s.host.close();
    await start({ settings: { ...settings(), pages: { allow: false } } });
    assert.equal(await status(MARC), null);
    assert.deepEqual((await no(MARC)).slice(0, 2), [409, 'pages_off']);
  });
});

describe('a child at home', () => {
  const asked = async () => { const r = await app(LEA, 'POST', 'pages/home-ask', { domain: PAGE }); assert.equal(r.http, 200, JSON.stringify(r)); return r.ask; };

  it('asks; a parent answers in the app, the portal or the notice; it opens on the device of the child', async () => {
    await start();
    assert.equal((await status(LEA)).mode, 'ask');
    assert.deepEqual([(await app(LEA, 'POST', 'pages/home-allow', { domain: PAGE, for: 15 })).code, open()], ['page_not_allowed', []]);
    const a = await asked();
    assert.deepEqual([a.device, a.state], [{ homeDevice: 72, name: 'Leas Handy' }, 'open']);
    assert.match(sent('page_ask')[0].body, /Leas Handy/);
    assert.deepEqual((await status(LEA)).asks.map((x) => x.id), [a.id]);
    const q = (await app(MARC, 'GET', 'status')).pages.inbox;
    assert.deepEqual(q.map((x) => [x.id, x.name, x.device.name, x.can, x.danger]), [[a.id, 'Lea', 'Leas Handy', 'allow', false]]);
    for (const u of [LEA, TIM, GAST, ADMIN]) assert.equal((await app(u, 'POST', 'pages/answer', { id: a.id, allow: true })).code, 'not_found', u.name);
    const n = sent('page_ask')[0];
    await s.host.notifyAction({ userId: SABINE.id, action: 'page_allow', data: { dns: n.data.dns } });
    assert.deepEqual(open(), ['72 shop.example']);
    assert.equal((await app(MARC, 'POST', 'pages/answer', { id: a.id, allow: true })).code, 'ask_answered');
    assert.equal(sent('page_answer').at(-1).users[0], LEA.id);
  });

  it('the device went to somebody else before the answer: nothing opens', async () => {
    await start();
    const a = await asked();
    s.host.vpnDns.home.devices.find((d) => d.id === 72).userId = TIM.id;
    assert.equal((await app(MARC, 'POST', 'pages/answer', { id: a.id, allow: true })).code, 'not_found');
    assert.deepEqual(open(), []);
  });

  it('the question is there while the protection of the VPN does not run', async () => {
    await start();
    await asked();
    s.host.vpnDnsSet({ service: 'fallback' });
    const p = (await app(MARC, 'GET', 'status')).pages;
    assert.deepEqual([p.mode, p.reason, p.inbox.length, p.inbox[0].can], [null, 'not_filtered', 1, 'allow']);
    assert.equal((await app(GAST, 'GET', 'status')).pages, null);
    assert.equal((await app(MARC, 'POST', 'pages/answer', { id: p.inbox[0].id, allow: true, for: 15 })).http, 200);
    assert.deepEqual(open(), ['72 shop.example']);
  });

  it('dangerous and always blocked: not asked at all; with "admins only" a parent may not answer either', async () => {
    await start({ home: { deny: ['never.example'] } });
    for (const [domain, code] of [['phish.example', 'page_dangerous'], ['never.example', 'page_always_blocked']]) assert.equal((await app(LEA, 'POST', 'pages/home-ask', { domain })).code, code);
    const a = await asked();
    await s.config({ pages: { who: 'admins' } });
    assert.equal((await app(MARC, 'POST', 'pages/answer', { id: a.id, allow: true })).code, 'page_not_allowed');
  });
});

describe('„Um Zuordnung bitten“', () => {
  const ask = () => app(SABINE, 'POST', 'pages/home-request');
  it('asked once, the administrators are told, answered with what was shown', async () => {
    await start();
    assert.equal((await status(SABINE)).state, 'unassigned');
    assert.equal((await ask()).status.home.state, 'requested');
    await ask();
    assert.deepEqual(sent('home_device').flatMap((n) => n.users).sort(), [ADMIN.id, BOSS.id].sort(), 'every administrator, once');
    const [r] = (await s.admin('GET', 'home-requests')).requests;
    assert.deepEqual([r.person.name, r.person.kind], ['Sabine', 'adult']);
    assert.equal((await s.admin('POST', 'home-answer', { id: r.id, allow: true, digest: 'x' })).code, 'home_changed');
    const done = await s.admin('POST', 'home-answer', { id: r.id, allow: true, digest: r.digest });
    assert.deepEqual([done.allowed, done.requests], [true, []]);
    assert.deepEqual(sent('home_device').at(-1).users, [SABINE.id]);
    assert.equal((await status(SABINE)).state, 'ready');
  });

  it('the notices say what it is for: a child asks the parents, nobody else has to', async () => {
    for (const [who, peer, allow] of [[SABINE, 3, /einzelne Seiten erlauben/], [LEA, 4, /(die|deine) Eltern .*nach einzelnen Seiten fragen/]]) {
      await start({ home: { where: { [peer]: 74 } } });
      await app(who, 'POST', 'pages/home-request');
      const [r] = (await s.admin('GET', 'home-requests')).requests;
      await s.admin('POST', 'home-answer', { id: r.id, allow: true, digest: r.digest });
      const all = sent('home_device');
      assert.deepEqual(all.at(-1).users, [who.id]);
      for (const n of [all[0], all.at(-1)]) assert.match(n.body, allow);
      if (who === LEA) for (const n of all) assert.doesNotMatch(n.body, /Seiten erlauben/);
      await s.host.close();
    }
    s = null;
  });

  it('declined, taken back, too often; a child is called one; nobody but administrators sees them', async () => {
    await start({ home: { where: { 3: 74, 4: 74 } } });
    await ask();
    const r = await app(SABINE, 'POST', 'pages/home-withdraw');
    assert.deepEqual([r.withdrawn, r.status.home.state], [true, 'unassigned']);
    await app(LEA, 'POST', 'pages/home-request');
    const [x] = (await s.admin('GET', 'live')).homeRequests;
    assert.equal(x.person.kind, 'child');
    assert.equal((await s.admin('POST', 'home-answer', { id: x.id, allow: false })).allowed, false);
    assert.equal((await status(LEA)).state, 'unassigned');
    s.host.vpnDns.home.limit = true;
    assert.deepEqual([(await ask()).http, (await ask()).code], [429, 'home_limit']);
    for (const p of ['admin/home-requests', 'admin/live']) assert.notEqual((await app(MARC, 'GET', p)).http, 200, p);
    assert.notEqual((await app(MARC, 'POST', 'admin/home-answer', { id: 1, allow: true })).http, 200);
  });
});
