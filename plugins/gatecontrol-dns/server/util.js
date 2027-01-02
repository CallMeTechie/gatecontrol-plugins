'use strict';

// Small shared helpers: API errors, input checks, the host's error codes.

// API error code → HTTP status (README "App-API")
const STATUS = {
  invalid: 400,
  invalid_domain: 400,
  forbidden: 403,
  not_allowed: 403,
  forever_not_allowed: 403,
  too_long: 403,
  not_found: 404,
  name_taken: 409,
  home_name_taken: 409,
  home_invalid: 400,
  limit: 409,
  pages_off: 409,
  home_not_ready: 409,
  not_home: 409,
  gateway_old: 409,
  home_limit: 429,
  home_changed: 409,
  page_suffix: 400,
  page_dangerous: 403,
  page_always_blocked: 403,
  page_not_allowed: 403,
  page_too_long: 403,
  page_limit: 409,
  no_parents: 409,
  ask_denied_today: 409,
  ask_limit: 429,
  ask_answered: 409,
  ask_expired: 409,
  log_off: 409,
  not_filtering: 409,
  not_paused: 409,
  off: 409,
  no_device: 409,
  unsupported: 501,
  unavailable: 503,
  internal: 500,
};

/** An API error: throw fail('not_allowed', { reason: 'profile' }). */
function fail(code, extra) {
  return Object.assign(new Error(code), { code, extra: extra || null });
}

const isKnown = (e) => !!(e && typeof e.code === 'string' && STATUS[e.code] && e.code !== 'internal');

const posInt = (v) => {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d{1,12}$/.test(v) ? Number(v) : NaN);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Single-line text without control characters, at most `max` characters; '' for a non-string. */
function clip(v, max) {
  if (typeof v !== 'string') return '';
  let out = '';
  for (const ch of v) { const c = ch.codePointAt(0); out += c < 32 || c === 127 ? ' ' : ch; }
  return out.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** gc.vpnDns errors → this plugin's codes (the host's message names the field of an invalid input) */
const HOST = {
  ERR_INVALID: 'invalid', ERR_NOT_FOUND: 'not_found', ERR_FORBIDDEN: 'forbidden', ERR_NOT_PERSON: 'forbidden', ERR_NOT_ADMIN: 'forbidden',
  ERR_PAGES_OFF: 'pages_off', ERR_PAGE_SUFFIX: 'page_suffix', ERR_PAGE_DANGER: 'page_dangerous', ERR_PAGE_DENIED: 'page_always_blocked', ERR_PAGE_LIMIT: 'page_limit',
  ERR_NOT_HOME: 'not_home', ERR_NOT_IN_REQUEST: 'not_home', ERR_GATEWAY_OLD: 'gateway_old', ERR_LIMIT: 'home_limit', ERR_CHANGED: 'home_changed',
  ERR_UNAVAILABLE: 'unavailable', ERR_LOG_OFF: 'log_off', ERR_NOT_FILTERING: 'not_filtering', ERR_VPN_DNS_DENIED: 'unsupported', ERR_UNKNOWN_API: 'unsupported',
};

function fromHost(e) {
  if (isKnown(e)) return e;
  const code = e && HOST[e.code];
  if (!code) return e;
  const msg = clip(String((e && e.message) || ''), 200);
  if (code === 'invalid') {
    if (/is no domain|no domain|^a domain like/.test(msg)) return fail('invalid_domain', { detail: msg });
    // a profile the home network is to get, but the name is taken there (profiles[i].home: …)
    if (/^profiles\[\d+\]\.home: a profile with this name exists/.test(msg)) return fail('home_name_taken', { detail: msg });
    if (/a profile with this name exists/.test(msg)) return fail('name_taken', { detail: msg });
    if (/^profiles\[\d+\]\.home\b/.test(msg)) return fail('home_invalid', { detail: msg });
    return fail('invalid', { detail: msg });
  }
  return fail(code);
}

/** Run a gc.vpnDns call, turning the host's errors into API errors. */
async function host(fn) {
  try { return await fn(); } catch (e) { throw fromHost(e); }
}

/** "12,3" — one decimal; 0 for no queries */
const percent = (blocked, queries) => (queries > 0 ? Math.round((blocked / queries) * 1000) / 10 : 0);

module.exports = { STATUS, fail, isKnown, posInt, clip, fromHost, host, percent };
