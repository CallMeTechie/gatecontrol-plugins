'use strict';

// The plugin's own settings — what GateControl's DNS protection (gc.vpnDns) does not keep: who may suspend the
// protection in the apps and for how long, who sees the query log, the notices. One JSON value under the plugin key
// 'dns.config' (gc.settings.set keeps undeclared keys of the plugin's own); 'dns.state' holds what the background
// run remembers (the week of the last report).

const { fail } = require('./util');

const KEY = 'dns.config';
const STATE_KEY = 'dns.state';
const MAX_MINUTES = [5, 30, 60, 240];
const PAGE_LONGEST = [15, 60, 'morning'];
const DEFAULTS = Object.freeze({
  setupDone: false,          // the set-up dialog was finished or put off ("Später")
  pause: Object.freeze({
    who: 'all',              // who may suspend in the apps: 'admins' | 'all' | 'profile' (per profile, see `profiles`)
    maxMinutes: 60,          // the longest duration for users (5 | 30 | 60 | 240)
    forever: false,          // "Bis ich wieder einschalte" also for users
    profiles: Object.freeze({}), // profile id → false: members of this profile may not suspend (only with who 'profile')
    children: false,         // 1.3.0: with who 'all', may children of the family suspend for themselves? (until then they could)
  }),
  // 1.3.0: a single page for a while. who: 'adults' (children ask) | 'admins' | 'profile'; longest: 15 | 60 | 'morning';
  // ask: children may ask their parents. On/off and "zuletzt gesperrt" are GateControl's own settings (pages.allow / recent)
  pages: Object.freeze({ who: 'adults', longest: 'morning', ask: true, profiles: Object.freeze({}) }),
  logView: 'admins',         // who sees the query log: 'admins' | 'own' (users see their own devices in the portal)
  // outage: administrators; outageUsers: also the people whose VPN devices are filtered ("Filter ausgefallen")
  notify: Object.freeze({ outage: true, outageUsers: false, weekly: false }),
});
const ID_RE = /^[a-z0-9_-]{1,32}$/;

function normalise(v) {
  const r = v && typeof v === 'object' ? v : {};
  const p = r.pause && typeof r.pause === 'object' ? r.pause : {};
  const n = r.notify && typeof r.notify === 'object' ? r.notify : {};
  const g = r.pages && typeof r.pages === 'object' ? r.pages : {};
  const locked = (v2) => {
    const out = {};
    if (v2 && typeof v2 === 'object') for (const [id, on] of Object.entries(v2)) if (ID_RE.test(id) && on === false) out[id] = false;
    return out;
  };
  return {
    setupDone: r.setupDone === true,
    pause: {
      who: ['admins', 'all', 'profile'].includes(p.who) ? p.who : DEFAULTS.pause.who,
      maxMinutes: MAX_MINUTES.includes(p.maxMinutes) ? p.maxMinutes : DEFAULTS.pause.maxMinutes,
      forever: p.forever === true,
      profiles: locked(p.profiles),
      children: p.children === true,
    },
    pages: {
      who: ['adults', 'admins', 'profile'].includes(g.who) ? g.who : DEFAULTS.pages.who,
      longest: PAGE_LONGEST.includes(g.longest) ? g.longest : DEFAULTS.pages.longest,
      ask: g.ask !== false,
      profiles: locked(g.profiles),
    },
    logView: r.logView === 'own' ? 'own' : 'admins',
    notify: { outage: n.outage !== false, outageUsers: n.outageUsers === true, weekly: n.weekly === true },
  };
}

async function read(gc, key) {
  let v = null;
  try { v = await gc.settings.get(key); } catch { v = null; }
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  return v;
}

const load = async (gc) => normalise(await read(gc, KEY));

/** { <profile id>: true | false } from the settings page: only what is locked is kept. */
function setProfiles(target, x, detail) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw fail('invalid', { detail });
  for (const [id, on] of Object.entries(x)) {
    if (!ID_RE.test(id) || typeof on !== 'boolean') throw fail('invalid', { detail });
    if (on) delete target[id]; else target[id] = false;
  }
}

/** A change from the settings page: only known keys, each checked. */
async function save(gc, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw fail('invalid');
  const next = await load(gc);
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'setupDone') { if (typeof v !== 'boolean') throw fail('invalid', { detail: k }); next.setupDone = v; } else if (k === 'logView') {
      if (v !== 'admins' && v !== 'own') throw fail('invalid', { detail: k });
      next.logView = v;
    } else if (k === 'pause') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail('invalid', { detail: k });
      for (const [f, x] of Object.entries(v)) {
        if (f === 'who') { if (!['admins', 'all', 'profile'].includes(x)) throw fail('invalid', { detail: 'pause.who' }); next.pause.who = x; } else if (f === 'maxMinutes') {
          if (!MAX_MINUTES.includes(x)) throw fail('invalid', { detail: 'pause.maxMinutes' });
          next.pause.maxMinutes = x;
        } else if (f === 'forever' || f === 'children') { if (typeof x !== 'boolean') throw fail('invalid', { detail: 'pause.' + f }); next.pause[f] = x; } else if (f === 'profiles') {
          setProfiles(next.pause.profiles, x, 'pause.profiles');
        } else throw fail('invalid', { detail: 'pause.' + f });
      }
    } else if (k === 'pages') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail('invalid', { detail: k });
      for (const [f, x] of Object.entries(v)) {
        if (f === 'profiles') { setProfiles(next.pages.profiles, x, 'pages.profiles'); continue; }
        if (!(f === 'who' ? ['adults', 'admins', 'profile'].includes(x) : (f === 'longest' ? PAGE_LONGEST.includes(x) : f === 'ask' && typeof x === 'boolean'))) throw fail('invalid', { detail: 'pages.' + f });
        next.pages[f] = x;
      }
    } else if (k === 'notify') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail('invalid', { detail: k });
      for (const [f, x] of Object.entries(v)) {
        if (!['outage', 'outageUsers', 'weekly'].includes(f) || typeof x !== 'boolean') throw fail('invalid', { detail: 'notify.' + f });
        next.notify[f] = x;
      }
    } else throw fail('invalid', { detail: k });
  }
  await gc.settings.set(KEY, next);
  return next;
}

/** Forget the switches of profiles that are gone. */
async function prune(gc, profileIds) {
  const cur = await load(gc);
  let gone = 0;
  for (const m of [cur.pause.profiles, cur.pages.profiles]) for (const id of Object.keys(m)) if (!profileIds.includes(id)) { delete m[id]; gone++; }
  if (!gone) return cur;
  await gc.settings.set(KEY, cur);
  return cur;
}

async function loadState(gc) {
  const v = await read(gc, STATE_KEY);
  return v && typeof v === 'object' ? v : {};
}
const saveState = (gc, s) => gc.settings.set(STATE_KEY, s);

/** Was it ever decided whether children may suspend (stored by 1.3.0 or newer)? */
async function childrenDecided(gc) {
  const r = await read(gc, KEY);
  return !!(r && r.pause && typeof r.pause.children === 'boolean');
}

module.exports = { load, save, childrenDecided, PAGE_LONGEST, prune, normalise, loadState, saveState, DEFAULTS, KEY, STATE_KEY, MAX_MINUTES };
