'use strict';

// "Diese Seite eine Stunde erlauben" at home without the VPN (1.4.0, gc.vpnDns.home of gc.vpnDns version 6). The DNS
// filter is the one of the gateway, and GateControl alone knows which device somebody is on: the gateway has seen it
// (`prove`) and an administrator has said whose it is. Nothing a request says about a device counts.
//
//   status().home = null (not offered, in the VPN, not at home, a browser) | { state, device, mode, reason, recent, choices, danger, running, asks }
//     state: gateway_old | filter_off | prove | behind_router | unassigned | requested | ready
//   POST pages/home-prove     → { nonce, urls, tlsSha256, seconds }   the app sends the number to the gateway in its home network
//   GET  pages/home-recent    → { entries }                            like pages/recent, for the device the person is on
//   POST pages/home-check     { domain }               → { page }
//   POST pages/home-allow     { domain, for, danger? } → { grant, status }
//   POST pages/home-end       { id }                   → { ended, status }
//   POST pages/home-ask       { domain }               → { ask, status }   a child; the parents answer with pages/answer
//   POST pages/home-request   → { requested, status }    „Um Zuordnung bitten“; pages/home-withdraw takes it back
//   GET  admin/home-requests  → { requests }             POST admin/home-answer { id, allow, digest } → { allowed, requests }

const rights = require('./rights');
const notices = require('./notices');
const { fail, host, posInt } = require('./util');

const api = (gc) => (gc.vpnDns && gc.vpnDns.version >= 6 && gc.vpnDns.home ? gc.vpnDns.home : null);
const pages = () => require('./pages');

/** What may this person do on their own device at home? Like may() of pages.js. */
function may(c) {
  const no = (reason) => ({ mode: null, reason });
  if (c.actor.role === 'admin') return { mode: 'allow', reason: null };
  if (c.cfg.pages.who === 'admins') return no('admins_only');
  if (rights.isMinor(c.fam, c.actor.id)) return c.cfg.pages.ask ? { mode: 'ask', reason: null } : no('children');
  // a VPN profile that forbids it is not got round by switching the VPN off
  if (c.cfg.pages.who === 'profile' && c.mine.some((d) => c.cfg.pages.profiles[d.profileId] === false)) return no('profile');
  return { mode: 'allow', reason: null };
}

async function need(gc) {
  const h = api(gc);
  if (!h) throw fail('unsupported');
  if (!pages().onOf(gc, await host(() => gc.vpnDns.get())).allow) throw fail('pages_off');
  return h;
}

/** The device the person is on, proven and theirs. */
async function ready(h, req) {
  const w = await host(() => h.where(req));
  if (w.state !== 'ready') throw fail('home_not_ready', { state: w.state });
  return w.device;
}

const canOf = (p, mode, admin) => {
  if (p.danger === null || p.danger === undefined) return 'wait';
  if (p.danger) return admin ? 'danger' : 'no';
  if (p.denied && !admin) return 'no';
  return mode || 'no';
};
const runningView = (user) => (g) => ({
  id: g.id, domain: g.domain, device: g.device, since: g.since, until: g.until, remainingSeconds: Math.max(0, Math.round((Date.parse(g.until) - Date.now()) / 1000)),
  danger: g.danger, by: g.by, byMe: !!(g.by && g.by.userId === user.id),
});

/** For status(): only an app that is at home without the VPN gets more than null. */
async function view(gc, c, user, settings, req) {
  const h = api(gc);
  if (!h || !settings || !pages().onOf(gc, settings).allow || !req || !req.homeRef) return null;
  let w;
  try { w = await h.where(req); } catch (e) { gc.log.debug('home device not known', (e && e.code) || 'error'); return null; }
  if (w.state === 'off' || w.state === 'away') return null;
  const m = may(c);
  const base = { state: w.state, device: null, mode: m.mode, reason: m.reason, recent: false, choices: pages().choices(c.actor, c.cfg), danger: c.actor.role === 'admin', running: [], asks: [] };
  if (w.state !== 'ready') return base;
  const [grants, asks] = await Promise.all([host(() => h.grants({ homeDevice: w.device.id })), pages().readAsks(gc)]);
  return {
    ...base, device: { id: w.device.id, name: w.device.name }, recent: pages().onOf(gc, settings).recent,
    running: grants.map(runningView(user)),
    asks: asks.list.filter((a) => a.userId === user.id && a.home === w.device.id).map((a) => pages().askView(a, [])),
  };
}

async function recent(gc, user, c, req) {
  const h = await need(gc);
  const d = await ready(h, req);
  const m = may(c);
  const list = await host(() => h.recent(req));
  const asked = new Map((await pages().readAsks(gc)).list.filter((a) => a.userId === user.id && a.home === d.id).map((a) => [a.domain, a]));
  return {
    device: { id: d.id, name: d.name },
    entries: list.map((e) => ({ domain: e.domain, agoSeconds: e.agoSeconds, list: e.list, danger: e.danger === true, can: canOf(e, m.mode, c.actor.role === 'admin'), asked: asked.has(e.domain) ? asked.get(e.domain).state : null })),
  };
}

async function checked(gc, c, req, b) {
  const h = await need(gc);
  const d = await ready(h, req);
  const m = may(c);
  const p = await host(() => h.checkPage(pages().nameOf(b.domain), d.id, req));
  return { d, m, p, can: canOf(p, m.mode, c.actor.role === 'admin') };
}
async function check(gc, c, req, b) {
  const { d, p, can } = await checked(gc, c, req, b);
  return { page: { domain: p.domain, blocked: p.action === 'block', reason: p.reason, list: p.list, danger: p.danger === true, alwaysBlocked: p.denied, can, device: { id: d.id, name: d.name } } };
}

async function allow(gc, user, c, req, b) {
  const h = await need(gc);
  const d = await ready(h, req);
  const m = may(c);
  if (m.mode !== 'allow') throw fail('page_not_allowed', { reason: m.mode === 'ask' ? 'ask' : m.reason });
  const danger = b.danger === true;
  const end = danger ? { minutes: pages().DANGER_MINUTES } : pages().endOf(b.for, c.actor, c.cfg);
  return { grant: await host(() => h.grant({ homeDevice: d.id, domain: pages().nameOf(b.domain), ...end, ...(danger ? { danger: true } : {}) }, req, { actor: user.id })) };
}

/** Somebody's own, and a parent's for a child: GateControl ends nothing else. */
async function end(gc, user, b) {
  const h = await need(gc);
  if (!posInt(b.id) || !(await host(() => h.endGrant({ id: posInt(b.id) }, { actor: user.id })))) throw fail('not_found');
  return { ended: true };
}

async function ask(gc, t, user, c, req, b) {
  const { d, m, p } = await checked(gc, c, req, b);
  if (m.mode !== 'ask') throw fail('page_not_allowed', { reason: m.mode === 'allow' ? 'allow' : m.reason });
  return pages().askParents(gc, t, user, c, p, { home: d.id, deviceName: d.name });
}

async function request(gc, t, user, req) {
  const r = await host(async () => (await need(gc)).request(req));
  if (r.fresh) await notices.deviceAsked(gc, t, { id: r.id, name: user.name, child: (await minorsOf(gc)).includes(user.id) });
  return { requested: true };
}
async function withdraw(gc, req) { return { withdrawn: (await host(async () => (await need(gc)).withdraw(req))) > 0 }; }

// ─── The administrator ─────────────────────────────────────────────────

const minorsOf = async (gc) => [...new Set((await rights.families(gc)).flatMap((f) => f.children))];

async function requests(gc, user) {
  const h = api(gc);
  return h ? host(async () => h.requests({ minors: await minorsOf(gc) }, { actor: user.id })) : [];
}
async function answer(gc, t, user, b) {
  const h = await need(gc);
  if (typeof b.allow !== 'boolean' || !posInt(b.id)) throw fail('invalid', { detail: 'allow' });
  const r = await host(async () => h.answer({ id: posInt(b.id), allow: b.allow, digest: typeof b.digest === 'string' ? b.digest : '' }, { minors: await minorsOf(gc) }, { actor: user.id }));
  await notices.deviceAnswered(gc, t, { userId: r.userId, yes: r.allowed, by: user.name, child: (await minorsOf(gc)).includes(r.userId) });
  return { allowed: r.allowed, requests: await requests(gc, user) };
}

/** pages/home-<op> → { body, status? } (status: answer with the new status as well), null: there is no such call. */
async function route(req, gc, t, user, c, op, m, b) {
  if (op === 'recent') return m === 'GET' ? { body: await recent(gc, user, c, req) } : null;
  if (m !== 'POST') return null;
  if (op === 'prove') return { body: await host(async () => (await need(gc)).prove(req)) };
  if (op === 'check') return { body: await check(gc, c, req, b) };
  const fn = { allow: () => allow(gc, user, c, req, b), end: () => end(gc, user, b), ask: () => ask(gc, t, user, c, req, b), request: () => request(gc, t, user, req), withdraw: () => withdraw(gc, req) };
  return Object.hasOwn(fn, op) ? { body: await fn[op](), status: true } : null;
}

module.exports = { api, may, view, route, requests, answer };
