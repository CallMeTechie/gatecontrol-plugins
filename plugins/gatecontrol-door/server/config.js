'use strict';

// The plugin's own settings (admin page "Einstellungen"), stored as one JSON
// value under the plugin key 'door.config' (gc.settings.set keeps undeclared
// keys of the plugin's own). Secrets are separate (gc.settings.setSecret).

const tz = require('./tz');
const { fail, bool, intIn, posInt } = require('./util');

const KEY = 'door.config';
const DEFAULTS = Object.freeze({
  timezone: '',          // IANA zone for time windows and the night check; '' = the server's zone
  notifyLang: 'de',      // language of the push texts
  mediaDays: 7,          // pictures are kept 1–30 days
  ring: true,            // Ring polling on/off (the connection stays)
  motionGapMin: 5,       // at most one motion push per camera in this many minutes (1–60)
  nukiLogImport: true,   // import keypad / manual operations from the Nuki Web log
  familyChat: true,      // 1.3.0: a ring as a card in the Messenger's family chat (server/chat.js; only when the messenger is there)
  // 1.12.0: household devices (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0 — server/rights.js household):
  householdLevel: 'open',  // their right on every lock: 'none' | 'view' | 'lock' | 'open' (the front door without signing in)
  householdCameras: true,  // they see every camera (Ring and home network) and get the doorbell
  // 1.13.0: the locks householdLevel applies to — null: every lock (also ones added later; the default, as before 1.13.0),
  // else the ids chosen one by one in the settings; the others they only see (householdCameras on) or not at all
  householdLocks: null,
});
const HOUSEHOLD_LOCKS_MAX = 200;
const HOUSEHOLD_LEVELS = Object.freeze(['none', 'view', 'lock', 'open']);
const HISTORY_DAYS = 90;

function normalise(v) {
  const c = { ...DEFAULTS };
  if (v && typeof v === 'object') {
    if (typeof v.timezone === 'string' && tz.valid(v.timezone)) c.timezone = v.timezone;
    if (v.notifyLang === 'en' || v.notifyLang === 'de') c.notifyLang = v.notifyLang;
    if (Number.isInteger(v.mediaDays) && v.mediaDays >= 1 && v.mediaDays <= 30) c.mediaDays = v.mediaDays;
    if (typeof v.ring === 'boolean') c.ring = v.ring;
    if (Number.isInteger(v.motionGapMin) && v.motionGapMin >= 1 && v.motionGapMin <= 60) c.motionGapMin = v.motionGapMin;
    if (typeof v.nukiLogImport === 'boolean') c.nukiLogImport = v.nukiLogImport;
    if (typeof v.familyChat === 'boolean') c.familyChat = v.familyChat;
    if (HOUSEHOLD_LEVELS.includes(v.householdLevel)) c.householdLevel = v.householdLevel;
    if (typeof v.householdCameras === 'boolean') c.householdCameras = v.householdCameras;
    const ids = lockIds(v.householdLocks);
    if (ids) c.householdLocks = ids;
  }
  return c;
}

/** householdLocks from storage or the admin page → [lock id] (sorted, each once), or null (not a list of ids). */
function lockIds(v) {
  if (!Array.isArray(v) || v.length > HOUSEHOLD_LOCKS_MAX) return null;
  const out = v.map((x) => posInt(x));
  if (out.some((x) => !x)) return null;
  return [...new Set(out)].sort((a, b) => a - b);
}

async function load(gc) {
  let v = null;
  try { v = await gc.settings.get(KEY); } catch { v = null; }
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  return normalise(v);
}

/** Validate a change from the admin page (only the given keys) and store it. */
async function update(gc, body) {
  const cur = await load(gc);
  const b = body && typeof body === 'object' ? body : {};
  const next = { ...cur };
  if (b.timezone !== undefined) {
    if (typeof b.timezone !== 'string' || !tz.valid(b.timezone.trim())) throw fail('invalid', { field: 'timezone' });
    next.timezone = b.timezone.trim();
  }
  if (b.notifyLang !== undefined) {
    if (b.notifyLang !== 'de' && b.notifyLang !== 'en') throw fail('invalid', { field: 'notifyLang' });
    next.notifyLang = b.notifyLang;
  }
  if (b.mediaDays !== undefined) next.mediaDays = intIn(b.mediaDays, 1, 30);
  if (b.motionGapMin !== undefined) next.motionGapMin = intIn(b.motionGapMin, 1, 60);
  if (b.ring !== undefined) next.ring = bool(b.ring);
  if (b.nukiLogImport !== undefined) next.nukiLogImport = bool(b.nukiLogImport);
  if (b.familyChat !== undefined) next.familyChat = bool(b.familyChat);
  if (b.householdLevel !== undefined) {
    if (!HOUSEHOLD_LEVELS.includes(b.householdLevel)) throw fail('invalid', { field: 'householdLevel' });
    next.householdLevel = b.householdLevel;
  }
  if (b.householdCameras !== undefined) next.householdCameras = bool(b.householdCameras);
  if (b.householdLocks !== undefined) {
    // null: every lock again; else the ids (a lock that is gone later simply drops out — rights.js household)
    if (b.householdLocks === null) next.householdLocks = null;
    else {
      const ids = lockIds(b.householdLocks);
      if (!ids) throw fail('invalid', { field: 'householdLocks' });
      next.householdLocks = ids;
    }
  }
  await gc.settings.set(KEY, next);
  return next;
}

module.exports = { KEY, DEFAULTS, HISTORY_DAYS, HOUSEHOLD_LEVELS, load, update, normalise };
