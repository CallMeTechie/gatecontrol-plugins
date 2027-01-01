'use strict';

// Who may suspend the protection for whom, and for how long (entscheidungen: everybody for their own devices;
// administrators and parents also for others — parents only for members of their family, never for an
// administrator; "bis ich wieder einschalte" for users only when the administrator offers it; a longest duration;
// with "je Profil" the profile of the device decides for its owner).
//
// Children of the family (role child, under 18) may not suspend for themselves since 1.3.0, unless the administrator allows it
// (pause.children, with who 'all'): it would switch off the whole protection and their times. Who is 18 or older says the
// Familie plugin (service family_roles); without an answer a child stays a child.
//
// GateControl itself only keeps two rules (for all devices: an administrator; for an administrator's devices: an
// administrator or that person) — everything else is decided here, before gc.vpnDns.pause / resume is called.
//
// "Parent" is not a GateControl role: the Familie plugin mirrors the family as a person group of kind 'family' with
// the roles parent / child (gc.groups, permissions.groups: "read"). Without such a group there are no parents.

const DURATIONS = [5, 30, 60, 240];
const ADMIN_MAX_MINUTES = 7 * 24 * 60; // GateControl's own limit

const cache = { at: 0, fam: null };
const CACHE_MS = 30000;
const grown = { at: 0, ids: [] };
const GROWN_MS = 10 * 60000;

/** The children of the family who are 18 or older — asked from Familie at most every ten minutes. */
async function adults(gc, now) {
  if (now - grown.at < GROWN_MS) return grown.ids;
  grown.at = now;
  try {
    const r = gc.services ? await gc.services.call({ plugin: 'gatecontrol-familie', service: 'family_roles', payload: {} }) : null;
    grown.ids = r && r.ok && Array.isArray(r.adults) ? r.adults.filter(Number.isSafeInteger) : [];
  } catch { grown.ids = []; }
  return grown.ids;
}

/** The families: [{ id, name, parents: [userId], children: [userId] (under 18), members: [userId] }] — read from GateControl's groups, cached 30 s. */
async function families(gc, now = Date.now()) {
  if (cache.fam && now - cache.at < CACHE_MS) return cache.fam;
  const out = [];
  try {
    if (gc.groups) {
      for (const g of (await gc.groups.list({ kind: 'family' })) || []) {
        if (g.archived) continue;
        const members = ((await gc.groups.members(g.id)) || []).filter((m) => m.enabled !== false);
        const old = members.some((m) => m.role === 'child') ? await adults(gc, now) : [];
        out.push({
          id: g.id, name: g.name, parents: members.filter((m) => m.role === 'parent').map((m) => m.userId), members: members.map((m) => m.userId),
          children: members.filter((m) => m.role === 'child' && !old.includes(m.userId)).map((m) => m.userId),
        });
      }
    }
  } catch (e) { gc.log.debug('family groups not read', (e && e.code) || 'error'); }
  cache.fam = out;
  cache.at = now;
  return out;
}

function reset() { cache.fam = null; cache.at = 0; grown.at = 0; }

/** A child under 18 in any family. */
const isMinor = (fam, userId) => fam.some((f) => f.children.includes(userId));
/** Is `actorId` a parent of the child `userId`? Not of another parent. */
const parentOfChild = (fam, actorId, userId) => actorId !== userId && fam.some((f) => f.parents.includes(actorId) && f.children.includes(userId));
const parentsOf = (fam, userId) => [...new Set(fam.filter((f) => f.children.includes(userId)).flatMap((f) => f.parents))].filter((id) => id !== userId);

/** Is `actorId` a parent in a family `userId` belongs to? (never oneself) */
const parentOf = (fam, actorId, userId) => actorId !== userId && fam.some((f) => f.parents.includes(actorId) && f.members.includes(userId));
/** The people a parent may decide for: the other members of their families. */
function familyOf(fam, actorId) {
  const out = new Set();
  for (const f of fam) if (f.parents.includes(actorId)) for (const u of f.members) if (u !== actorId) out.add(u);
  return [...out];
}
const isParent = (fam, userId) => fam.some((f) => f.parents.includes(userId) && f.members.length > 1);

/** The durations and the end a person may pick. */
function limits(actor, cfg) {
  if (actor.role === 'admin') return { durations: DURATIONS.slice(), maxMinutes: ADMIN_MAX_MINUTES, forever: true };
  return { durations: DURATIONS.filter((m) => m <= cfg.pause.maxMinutes), maxMinutes: cfg.pause.maxMinutes, forever: cfg.pause.forever === true };
}

/**
 * May `actor` ({ id, role }) suspend (or switch back on) for the target?
 *   target { scope: 'all' } | { scope: 'peer' | 'user', owner: { id, role } | null, profileIds: [the profiles of the devices it is about] }
 * → { ok: true, limits } | { ok: false, reason: 'admins_only' | 'profile' | 'children' | 'admin_target' | 'not_yours' }
 */
function may(actor, target, cfg, fam) {
  if (actor.role === 'admin') return { ok: true, limits: limits(actor, cfg) };
  if (target.scope === 'all') return { ok: false, reason: 'admins_only' };
  const owner = target.owner;
  if (!owner) return { ok: false, reason: 'not_yours' };               // a device without a person: administrators only
  if (cfg.pause.who === 'admins') return { ok: false, reason: 'admins_only' };
  if (owner.id === actor.id) {
    if (cfg.pause.who === 'profile' && (target.profileIds || []).some((id) => cfg.pause.profiles[id] === false)) return { ok: false, reason: 'profile' };
    if (cfg.pause.who === 'all' && !cfg.pause.children && isMinor(fam, actor.id)) return { ok: false, reason: 'children' };
    return { ok: true, limits: limits(actor, cfg) };
  }
  if (owner.role === 'admin') return { ok: false, reason: 'admin_target' };   // never for an administrator
  if (parentOf(fam, actor.id, owner.id)) return { ok: true, limits: limits(actor, cfg) };
  return { ok: false, reason: 'not_yours' };
}

/**
 * The end of a suspension from the request body: { minutes } | { forever: true } | { extend: minutes } (from the end of
 * the running one, else from now) → what gc.vpnDns.pause takes. Throws { code, extra } via `fail`.
 */
function endOf(body, lim, running, fail, now = Date.now()) {
  const b = body && typeof body === 'object' ? body : {};
  if (b.forever === true) {
    if (!lim.forever) throw fail('forever_not_allowed');
    return { forever: true };
  }
  const int = (v) => (Number.isInteger(v) && v >= 1 && v <= ADMIN_MAX_MINUTES ? v : null);
  if (b.extend !== undefined) {
    const add = int(b.extend);
    if (!add) throw fail('invalid', { detail: 'extend' });
    if (running && running.openEnd) throw fail('invalid', { detail: 'extend' });
    const from = running && running.until ? Math.max(now, Date.parse(running.until)) : now;
    const until = from + add * 60000;
    if (until - now > lim.maxMinutes * 60000 + 1000) throw fail('too_long', { maxMinutes: lim.maxMinutes });
    return { until: new Date(until).toISOString() };
  }
  const minutes = int(b.minutes);
  if (!minutes) throw fail('invalid', { detail: 'minutes' });
  if (minutes > lim.maxMinutes) throw fail('too_long', { maxMinutes: lim.maxMinutes });
  return { minutes };
}

module.exports = { families, reset, isMinor, parentOfChild, parentsOf, parentOf, familyOf, isParent, limits, may, endOf, DURATIONS, ADMIN_MAX_MINUTES };
