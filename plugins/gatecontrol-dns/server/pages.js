'use strict';

// "Diese Seite eine Stunde erlauben" (1.3.0): one blocked page opened for one device for a while, the rest of the
// protection stays on. GateControl does the work and keeps the fixed rules (gc.vpnDns version 5: no endings, dangerous
// pages only by an administrator for an own device, pauses and times stronger); who may open what for whom is decided here.
//
//   adults     open pages for their own devices (config pages.who: 'adults' | 'admins' | 'profile')
//   children   (role child in the family group, under 18) ask their parents; the parents get a notice with the one page
//              asked for and allow or refuse it, whoever answers first
//   parents    open pages for their children, administrators for everybody
//
//   GET  pages/recent?peerId            → { entries: [{ domain, agoSeconds, list, can }] } — only the viewer's own device
//                                         (GateControl refuses everybody else); can: 'allow' | 'ask' | 'danger' | 'no' | 'wait'
//   POST pages/check  { domain, peerId? }                     → { page: { domain, blocked, reason, list, can } }
//   POST pages/allow  { domain, peerId?, for, danger? }       → { grant, status }     for: 15 | 60 | 'morning'
//   POST pages/end    { id }                                  → { ended, status }
//   POST pages/ask    { domain, peerId? }                     → { ask, status }
//   POST pages/answer { id, allow, for? }                     → { ask, status }
//
// What a child asked is kept until the end of the day (gc.settings 'dns.asks'): the limit per day and "not again today"
// need it. Nobody but the child and the parents ever gets it from this API; administrators see numbers only.

const rights = require('./rights');
const config = require('./config');
const notices = require('./notices');
const { fail, host, posInt } = require('./util');

const KEY = 'dns.asks';
const ASK_MS = 2 * 3600000;
const ASKS_PER_DAY = 10;
const MORNING_HOUR = 7;
const MORNING_FROM_HOUR = 4;   // before 4 o'clock "morgen 7 Uhr" is the morning of this night
const DANGER_MINUTES = 15;
const TIMES = ['schedule', 'schedule_category', 'paused'];

/** Does this GateControl offer it and has the administrator left it on? → { allow, recent } */
function onOf(gc, settings) {
  const p = gc.vpnDns && gc.vpnDns.version >= 5 && typeof gc.vpnDns.grant === 'function' && settings && settings.pages;
  return { allow: !!(p && p.allow), recent: !!(p && p.allow && p.recent) };
}

function morning(now = Date.now()) {
  const d = new Date(now);
  const day = d.getHours() < MORNING_FROM_HOUR ? 0 : 1;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, MORNING_HOUR).getTime();
}

/** The durations a person may pick: 15, 60, 'morning' — up to the longest the administrator allows. */
function choices(actor, cfg, now = Date.now()) {
  const all = [{ for: 15, minutes: 15 }, { for: 60, minutes: 60 }, { for: 'morning', until: new Date(morning(now)).toISOString() }];
  if (actor.role === 'admin' || cfg.pages.longest === 'morning') return all;
  return all.filter((x) => x.minutes && x.minutes <= cfg.pages.longest);
}

/** { minutes } | { until } for gc.vpnDns.grant, from `for` of the body. */
function endOf(v, actor, cfg, now = Date.now()) {
  const c = choices(actor, cfg, now).find((x) => x.for === v);
  if (!c) throw fail(config.PAGE_LONGEST.includes(v) ? 'page_too_long' : 'invalid', { detail: 'for' });
  return c.minutes ? { minutes: c.minutes } : { until: c.until };
}

/**
 * What may the viewer do for a device? { mode: 'allow' | 'ask' | null, reason }
 * reason: 'admins_only' | 'profile' | 'children' | 'not_yours' | 'not_filtered'
 */
function may(actor, d, cfg, fam) {
  const no = (reason) => ({ mode: null, reason });
  if (!d || d.type !== 'peer') return no('not_yours');
  const owner = d.user;
  const own = !!owner && owner.id === actor.id;
  // first whose it is: nobody learns anything about a device that is none of their business
  if (actor.role !== 'admin' && (!owner || owner.role === 'admin' || (!own && !rights.parentOfChild(fam, actor.id, owner.id)))) return no('not_yours');
  if (d.state !== 'filtered') return no('not_filtered');
  if (actor.role === 'admin') return { mode: 'allow', reason: null };
  if (cfg.pages.who === 'admins') return no('admins_only');
  if (own && rights.isMinor(fam, actor.id)) return cfg.pages.ask ? { mode: 'ask', reason: null } : no('children');
  if (own && cfg.pages.who === 'profile' && cfg.pages.profiles[d.profileId] === false) return no('profile');
  return { mode: 'allow', reason: null };
}

/** What somebody typed or pasted: 'https://www.shop.example/x?y' → 'www.shop.example' (GateControl checks the name). */
function nameOf(v) {
  const s = typeof v === 'string' ? v.trim().slice(0, 2000) : '';
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/\\?#\s]*@)?([^/\\:?#@\s]+)/i.exec(s);
  if (!m) throw fail('invalid_domain');
  return m[1];
}

// ─── What children asked ───────────────────────────────────────────────

let queue = Promise.resolve();
/** One change of the list at a time: two answers at the same moment must not both count. */
function locked(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

async function readAsks(gc, now = Date.now()) {
  let v = null;
  try { v = await gc.settings.get(KEY); } catch { v = null; }
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const list = v && Array.isArray(v.list) ? v.list : [];
  return {
    next: v && Number.isSafeInteger(v.next) ? v.next : 1,
    list: list.filter((a) => a && Number.isSafeInteger(a.id)).map((a) => (a.state === 'open' && a.expiresAt <= now ? { ...a, state: 'expired' } : a)).filter((a) => a.state === 'open' || dayOf(a.at) === dayOf(now)),
  };
}
const writeAsks = (gc, v) => gc.settings.set(KEY, v);

/** Forget what is over, also when nobody looks (the background run). */
const sweep = (gc) => locked(async () => {
  const before = await gc.settings.get(KEY).catch(() => null);
  if (!before) return;
  const now = await readAsks(gc);
  if (JSON.stringify(now) !== JSON.stringify(before)) await writeAsks(gc, now);
});

/** The same page, or one below or above it. */
const related = (a, b) => a === b || a.endsWith('.' + b) || b.endsWith('.' + a);

function askView(a, devices, names) {
  const d = a.home ? null : devices.find((x) => x.peerId === a.peerId);
  return {
    id: a.id, domain: a.domain, list: a.list || null, state: a.state, at: new Date(a.at).toISOString(), expiresAt: new Date(a.expiresAt).toISOString(),
    device: a.home ? { homeDevice: a.home, name: a.deviceName || null } : (d ? { peerId: d.peerId, name: d.name } : null), userId: a.userId, name: a.name || (names && names.get(a.userId)) || (d && d.user ? d.user.name : null),
    by: a.by || null, until: a.until || null,
  };
}

// ─── The API ───────────────────────────────────────────────────────────

/** The device a request is about: `peerId`, else the asking device, else the only one of the person. */
function deviceOf(c, user, b) {
  if (b && b.peerId !== undefined && b.peerId !== null && b.peerId !== '') {
    const id = posInt(b.peerId);
    const d = id && c.devices.find((x) => x.peerId === id && x.type === 'peer');
    if (!d) throw fail('not_found');
    return d;
  }
  if (c.own) return c.own;
  const mine = c.mine.filter((d) => d.state === 'filtered');
  if (mine.length === 1) return mine[0];
  throw fail(mine.length ? 'invalid' : 'no_device', mine.length ? { detail: 'peerId' } : null);
}

/** Somebody else's device answers like one that is not there. */
function need(c, d) {
  const m = may(c.actor, d, c.cfg, c.fam);
  if (m.reason === 'not_yours') throw fail('not_found');
  return m;
}

async function begin(gc, c) {
  const settings = await host(() => gc.vpnDns.get());
  if (c.st.state === 'off' || c.st.state === 'starting') throw fail('off');
  if (c.st.state !== 'filtering') throw fail('not_filtering');
  if (!onOf(gc, settings).allow) throw fail('pages_off');
  return settings;
}

const canOf = (danger, mode, admin, own) => {
  if (danger === null || danger === undefined) return 'wait';
  if (danger) return admin && own ? 'danger' : 'no';
  return mode || 'no';
};

async function checked(gc, c, user, b) {
  const d = deviceOf(c, user, b);
  const m = need(c, d);
  const p = await host(() => gc.vpnDns.checkPage(nameOf(b && b.domain), { peerId: d.peerId }));
  const admin = c.actor.role === 'admin';
  const own = !!d.user && d.user.id === user.id;
  return { d, m, p, can: p.denied && !p.danger && !admin ? 'no' : canOf(p.danger, m.mode, admin, own) };
}

/** An open question as the parents see it: the page may have become dangerous or always blocked since it was asked. */
async function question(gc, c, a, req) {
  let can = 'wait';
  try {
    const p = a.home ? await gc.vpnDns.home.checkPage(a.domain, a.home, req) : await gc.vpnDns.checkPage(a.domain, { peerId: a.peerId });
    can = p.danger === null ? 'wait' : (p.danger ? 'danger' : (p.denied && c.actor.role !== 'admin' ? 'no' : 'allow'));
  } catch { /* not to be told right now: nothing is offered */ }
  // nobody opens a dangerous page for somebody else, not even an administrator
  return { ...askView(a, c.devices), danger: can === 'danger', can: can === 'danger' ? 'no' : can };
}

/** For status(): null when it is not offered here (an older GateControl, switched off). */
async function view(gc, c, user, settings, req) {
  const on = onOf(gc, settings);
  if (!on.allow) return null;
  const all = (await readAsks(gc)).list;
  const atHome = all.filter((a) => a.home && a.state === 'open' && rights.parentOfChild(c.fam, user.id, a.userId));
  // while the protection of the VPN does not run, only what a child asked at home is left
  if (c.st.state !== 'filtering') {
    return atHome.length ? { mode: null, reason: 'not_filtered', recent: false, choices: choices(c.actor, c.cfg), danger: false, running: [], asks: [], inbox: await Promise.all(atHome.map((a) => question(gc, c, a, req))), children: [] } : null;
  }
  const own = (c.own ? [c.own] : c.mine).filter((d) => d.state === 'filtered');
  const ms = own.map((d) => may(c.actor, d, c.cfg, c.fam));
  const m = ms.find((x) => x.mode) || ms[0] || { mode: null, reason: c.mine.length ? 'not_filtered' : 'no_device' };
  const kids = c.devices.filter((d) => d.type === 'peer' && d.state === 'filtered' && d.user && rights.parentOfChild(c.fam, user.id, d.user.id) && may(c.actor, d, c.cfg, c.fam).mode);
  const grants = await host(() => gc.vpnDns.grants());
  const running = (ids) => grants.filter((g) => ids.has(g.peerId)).map((g) => ({
    id: g.id, domain: g.domain, peerId: g.peerId, device: g.device, since: g.since, until: g.until, remainingSeconds: Math.max(0, Math.round((Date.parse(g.until) - Date.now()) / 1000)),
    danger: g.danger, by: g.by, byMe: !!(g.by && g.by.userId === user.id),
  }));
  const asks = all.filter((a) => !a.home);
  const children = new Map();
  for (const d of kids) {
    if (!children.has(d.user.id)) children.set(d.user.id, { userId: d.user.id, name: d.user.name, devices: [], running: [] });
    children.get(d.user.id).devices.push({ peerId: d.peerId, name: d.name });
  }
  for (const k of children.values()) k.running = running(new Set(k.devices.map((d) => d.peerId)));
  return {
    mode: m.mode, reason: m.reason, recent: on.recent && own.length > 0, choices: choices(c.actor, c.cfg), danger: c.actor.role === 'admin',
    running: running(new Set((c.own ? [c.own] : c.mine).map((d) => d.peerId))),
    asks: asks.filter((a) => a.userId === user.id).map((a) => askView(a, c.devices)),
    inbox: await Promise.all([...asks.filter((a) => a.state === 'open' && children.has(a.userId)), ...atHome].sort((a, b) => a.at - b.at).map((a) => question(gc, c, a, req))),
    children: [...children.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function recent(gc, user, c, query) {
  const settings = await begin(gc, c);
  if (!onOf(gc, settings).recent) throw fail('pages_off');
  const d = deviceOf(c, user, query);
  if (!d.user || d.user.id !== user.id) throw fail('not_found');
  const m = need(c, d);
  const list = await host(() => gc.vpnDns.recent({ peerId: d.peerId }));
  const asked = new Map((await readAsks(gc)).list.filter((a) => a.userId === user.id && a.peerId === d.peerId).map((a) => [a.domain, a]));
  return {
    device: { peerId: d.peerId, name: d.name },
    entries: list.map((e) => ({ domain: e.domain, agoSeconds: e.agoSeconds, list: e.list, danger: e.danger === true, can: canOf(e.danger, m.mode, c.actor.role === 'admin', true), asked: asked.has(e.domain) ? asked.get(e.domain).state : null })),
  };
}

async function check(gc, user, c, b) {
  await begin(gc, c);
  const { d, p, can } = await checked(gc, c, user, b);
  return { page: { domain: p.domain, blocked: p.action === 'block', reason: p.reason, list: p.list, danger: p.danger === true, alwaysBlocked: p.denied, can, device: { peerId: d.peerId, name: d.name } } };
}

async function allow(gc, user, c, b) {
  await begin(gc, c);
  const d = deviceOf(c, user, b);
  const m = need(c, d);
  if (m.mode !== 'allow') throw fail('page_not_allowed', { reason: m.mode === 'ask' ? 'ask' : m.reason });
  const danger = b.danger === true;
  const end = danger ? { minutes: DANGER_MINUTES } : endOf(b.for, c.actor, c.cfg);
  return { grant: await host(() => gc.vpnDns.grant({ peerId: d.peerId, domain: nameOf(b.domain), ...end, ...(danger ? { danger: true } : {}) }, { actor: user.id })) };
}

async function end(gc, user, c, b) {
  const g = (await host(() => gc.vpnDns.grants())).find((x) => x.id === posInt(b.id));
  const d = g && c.devices.find((x) => x.peerId === g.peerId);
  const mine = !!(d && d.user && d.user.id === user.id);
  if (!d || !(c.actor.role === 'admin' || mine || (d.user && rights.parentOfChild(c.fam, user.id, d.user.id)))) throw fail('not_found');
  return { ended: (await host(() => gc.vpnDns.endGrant({ id: g.id }, { actor: user.id }))) > 0 };
}

async function ask(gc, t, user, c, b) {
  await begin(gc, c);
  const { d, m, p } = await checked(gc, c, user, b);
  if (m.mode !== 'ask') throw fail('page_not_allowed', { reason: m.mode === 'allow' ? 'allow' : m.reason });
  return askParents(gc, t, user, c, p, { peerId: d.peerId, deviceName: d.name });
}

/** at: { peerId } of a VPN device or { home } of one in the home network, and its name */
async function askParents(gc, t, user, c, p, at) {
  if (p.danger === null) throw fail('unavailable');
  if (p.danger) throw fail('page_dangerous');
  if (p.denied) throw fail('page_always_blocked');
  const parents = rights.parentsOf(c.fam, user.id);
  if (!parents.length) throw fail('no_parents');
  const now = Date.now();
  const r = await locked(async () => {
    const all = await readAsks(gc, now);
    const mine = all.list.filter((a) => a.userId === user.id);
    const open = mine.find((a) => a.state === 'open' && a.peerId === at.peerId && a.home === at.home && a.domain === p.domain);
    if (open) return { a: open, fresh: false };
    if (mine.some((a) => a.state === 'denied' && related(a.domain, p.domain))) throw fail('ask_denied_today');
    if (mine.filter((a) => dayOf(a.at) === dayOf(now)).length >= ASKS_PER_DAY) throw fail('ask_limit', { n: ASKS_PER_DAY });
    const a = { id: all.next, userId: user.id, ...(at.home ? { home: at.home, deviceName: at.deviceName, name: user.name } : { peerId: at.peerId }), domain: p.domain, list: p.list || null, at: now, expiresAt: now + ASK_MS, state: 'open' };
    await writeAsks(gc, { next: all.next + 1, list: [...all.list, a] });
    return { a, fresh: true };
  });
  if (r.fresh) await notices.asked(gc, t, r.a, { child: user.name || '–', device: at.deviceName || '–', parents });
  return { ask: askView(r.a, c.devices) };
}

/** A parent (or an administrator) answers. The first answer counts. */
async function answer(gc, t, user, c, b) {
  const id = posInt(b.id);
  if (typeof b.allow !== 'boolean') throw fail('invalid', { detail: 'allow' });
  let stronger = null;
  const a = await locked(async () => {
    const all = await readAsks(gc);
    const x = all.list.find((y) => y.id === id);
    if (!x || !rights.parentOfChild(c.fam, user.id, x.userId)) throw fail('not_found');
    if (x.state !== 'open') throw fail(x.state === 'expired' ? 'ask_expired' : 'ask_answered', { name: x.by ? x.by.name : '–' });
    const by = { userId: user.id, name: user.name };
    let done;
    if (b.allow && x.home) {
      if (!gc.vpnDns.home || !onOf(gc, await host(() => gc.vpnDns.get())).allow) throw fail('pages_off');
      if (c.cfg.pages.who === 'admins' && c.actor.role !== 'admin') throw fail('page_not_allowed', { reason: 'admins_only' });
      // the device must still be the child's: it is this child's page the parent says yes to
      const g = await host(() => gc.vpnDns.home.grant({ homeDevice: x.home, userId: x.userId, domain: x.domain, ...endOf(b.for === undefined ? 60 : b.for, c.actor, c.cfg) }, null, { actor: user.id }));
      stronger = TIMES.includes(g.stronger) ? g.stronger : null;
      done = { ...x, state: 'allowed', by, until: g.until };
    } else if (b.allow) {
      await begin(gc, c);
      const d = c.devices.find((y) => y.peerId === x.peerId);
      if (!d || !d.user || d.user.id !== x.userId) throw fail('not_found');
      const m = may(c.actor, d, c.cfg, c.fam);
      if (m.mode !== 'allow') throw fail('page_not_allowed', { reason: m.reason });
      const g = await host(() => gc.vpnDns.grant({ peerId: x.peerId, domain: x.domain, ...endOf(b.for === undefined ? 60 : b.for, c.actor, c.cfg) }, { actor: user.id }));
      stronger = TIMES.includes(g.stronger) ? g.stronger : null;
      done = { ...x, state: 'allowed', by, until: g.until };
    } else done = { ...x, state: 'denied', by };
    await writeAsks(gc, { ...all, list: all.list.map((y) => (y.id === id ? done : y)) });
    return done;
  });
  await notices.answered(gc, t, a, { stronger });
  return { ask: askView(a, c.devices), stronger };
}

/** Settings page: who has how many pages open — never which. */
async function summary(gc) {
  if (!gc.vpnDns || !(gc.vpnDns.version >= 5)) return null;
  const [grants, devices] = await Promise.all([host(() => gc.vpnDns.grants()), host(() => gc.vpnDns.devices())]);
  const by = new Map();
  for (const g of grants) {
    const d = devices.find((x) => x.peerId === g.peerId);
    if (!by.has(g.peerId)) by.set(g.peerId, { peerId: g.peerId, device: g.device, person: d && d.user ? d.user.name : null, count: 0, until: g.until, by: null });
    const x = by.get(g.peerId);
    x.count++;
    if (g.until > x.until) x.until = g.until;
    if (g.by && (!d || !d.user || g.by.userId !== d.user.id)) x.by = g.by.name;
  }
  return [...by.values()];
}

module.exports = { askParents, askView, endOf, DANGER_MINUTES, onOf, morning, choices, may, nameOf, view, recent, check, allow, end, ask, answer, summary, sweep, readAsks, KEY, ASKS_PER_DAY, ASK_MS };
