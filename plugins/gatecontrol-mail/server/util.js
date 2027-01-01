'use strict';

// Small shared helpers: API errors (code → HTTP status), input checks, addresses, text.

const STATUS = {
  invalid: 400,
  login_required: 403,
  forbidden: 403,
  not_allowed: 403,
  // the licence's people (seats.js, like Drive)
  no_seat: 403,
  not_licensed: 403,
  seat_limit: 409,
  seat_kind: 409,
  limit: 403,
  not_found: 404,
  exists: 409,
  auth_failed: 409,
  imap_disabled: 409,
  unreachable: 409,
  tls: 409,
  ai_off: 409,
  ai_unavailable: 409,
  familie_unavailable: 409,
  drive_unavailable: 409,
  no_folder: 409,
  // 1.20.4: deleting without a trash folder; an app without `purge` names only mail that is in the trash already
  no_trash: 409,
  in_trash: 409,
  // 1.23.0: a change to more mails than one call may take; a job stopped before it got to a mail
  too_many: 413,
  stopped: 409,
  too_many_jobs: 429,
  not_waiting: 409,
  microsoft_off: 409,
  attachments_unsupported: 409,
  images_off: 409,
  images_blocked: 403,
  links_disabled: 409,
  too_large: 413,
  // 1.13.0: an undo token older than two minutes (undo.js)
  undo_expired: 410,
  rate_limited: 429,
  busy: 409,
  // the live search (live.js): the person typed on, a newer request of the same window took the place of this one
  superseded: 409,
  // aisearch.js: no filter came out of the sentence
  nothing_understood: 409,
  // aianswer.js: the AI provider is another one than the person was shown — nothing was sent
  recipients_changed: 409,
  // calendars and contacts (1.2.0)
  feature_off: 403,
  read_only: 409,
  conflict: 409,
  consent_required: 409,
  dav_unavailable: 409,
  not_supported: 409,
  send_failed: 409,
  invitation_outdated: 409,
  invalid_ics: 400,
  invalid_vcard: 400,
  // Speicherorte (1.5.0, storage.js): GateControl has no room for a new file right now — 409 like busy (5xx: "offline")
  storage_unavailable: 409,
  server_full: 409,
  // 1.8.0: GateControl's virus scan (scan.js) — a file held back (malware, still being checked, not checkable), an
  // attachment GateControl removed at once, a draft that carries a held-back attachment, an upload with malware
  quarantined: 423,
  scan_pending: 423,
  scan_blocked: 423,
  attachment_removed: 410,
  attachment_blocked: 409,
  attachment_gone: 409,
  infected: 422,
  // 1.9.0: resources (resources.js) — the resource is booked then, a rule is broken, another approver decided first,
  // the person may not book it
  resource_busy: 409,
  rule_violation: 409,
  already_decided: 409,
  not_bookable: 403,
  // 1.17.3: GateControl does not take a file of this type (media.types of Mail or of Drive) — never a 500 any more
  unsupported_type: 415,
  internal: 500,
};

/** An API error: throw fail('auth_failed', { hint }). */
function fail(code, extra) {
  return Object.assign(new Error(code), { code, extra: extra || null });
}

const isKnown = (e) => !!(e && typeof e.code === 'string' && STATUS[e.code] && e.code !== 'internal');

/** A positive integer from a number or a decimal string, else null. */
const posInt = (v) => {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : NaN);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Single-line text: control characters removed, whitespace collapsed; '' when not a string. */
function line(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\0-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** `s` cut to `max` characters (with … when cut). */
function clip(s, max) {
  const t = String(s == null ? '' : s);
  return t.length > max ? t.slice(0, Math.max(0, max - 1)).trimEnd() + '…' : t;
}

const EMAIL_RE = /^[^\s@<>()"',;:\\[\]]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)+$/;

/** A mail address (lower case domain kept as written for the local part … all lower case is fine for mail) or null. */
function email(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length <= 254 && EMAIL_RE.test(s) ? s.toLowerCase() : null;
}

/** { name, address|email } | "Name <a@b>" | "a@b" → { name, email } or null. */
function person(v) {
  if (v == null) return null;
  if (typeof v === 'string') {
    const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(v);
    const e = email(m ? m[2] : v);
    return e ? { name: m ? line(m[1]).slice(0, 120) : '', email: e } : null;
  }
  if (typeof v !== 'object') return null;
  const e = email(v.email != null ? v.email : v.address);
  return e ? { name: line(v.name || '').slice(0, 120), email: e } : null;
}

/** A list of people (≤ max) or throws invalid; `field` names it. */
function people(v, field, max = 100) {
  if (v == null || v === '') return [];
  const list = Array.isArray(v) ? v : (typeof v === 'string' ? v.split(/[,;]/) : null);
  if (!list || list.length > max) throw fail('invalid', { field });
  const out = [];
  for (const x of list) {
    if (typeof x === 'string' && !x.trim()) continue;
    const p = person(x);
    if (!p) throw fail('invalid', { field });
    if (!out.some((o) => o.email === p.email)) out.push(p);
  }
  return out;
}

/** JSON of a column, or `dflt`. */
function parse(s, dflt) {
  if (s == null || s === '') return dflt;
  try { return JSON.parse(s); } catch { return dflt; }
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Plain text of (sanitized) HTML: blocks to line breaks, tags out, entities decoded. */
function htmlText(html) {
  return String(html == null ? '' : html)
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, e) => {
      if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
      return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : all;
    })
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A short preview (≤ 160) of a text: quotes and signatures dropped, one line. */
function snippet(text) {
  const lines = String(text || '').split('\n').filter((l) => !/^\s*>/.test(l));
  const cut = lines.findIndex((l) => /^-- ?$/.test(l) || /^(Am|On) .{4,120}(schrieb|wrote).*:$/.test(l.trim()));
  return clip(line((cut >= 0 ? lines.slice(0, cut) : lines).join(' ')), 160);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Plain text → simple HTML paragraphs. */
function textHtml(text) {
  return String(text || '').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}

const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const PALETTE = ['#F5B544', '#79B8FF', '#FF8080', '#46E0A0', '#B79CFF', '#FF9F5A', '#5FD4E8', '#E58FD0'];

const MONTH = 30 * 86400000;
const DAY = 86400000;

/** UTF-8 bytes of a string. */
const bytesOf = (s) => (s == null ? 0 : Buffer.byteLength(String(s), 'utf8'));

// ─── 1.17.3: the type an attachment is stored with ─
//
// GateControl stores a file Mail fetches (gc.media.fetch — Microsoft) only with a type of Mail's media.types
// (plugin.json), never one of GateControl's deny list (HTML, XML, JSON, SVG …, whatever is declared): another type is
// refused with ERR_MEDIA_TYPE. Mail's own types, the deny list as GateControl has it (manifest.js MIME_DENY_RE).
const MEDIA_TYPES = require('../plugin.json').media.types;
const MIME_RE = /^[a-z][a-z0-9-]{0,30}\/[a-z0-9][a-z0-9.+_-]{0,99}$/;
const MIME_DENY_RE = /^(?:text\/(?:html|xml|css|javascript|ecmascript|x-javascript)|application\/(?:xhtml\+xml|xml|javascript|x-javascript|ecmascript|json|x-www-form-urlencoded)|image\/svg\+xml)$|\+(?:xml|json)$/;
const OCTET = 'application/octet-stream';
// the usual endings of attachments that come without a usable type ("unknown/unknown", "binary", none)
const BY_EXT = {
  pdf: 'application/pdf', zip: 'application/zip', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet', rtf: 'application/rtf', '7z': 'application/x-7z-compressed', gz: 'application/gzip',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', tif: 'image/tiff', tiff: 'image/tiff',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', mov: 'video/quicktime',
  txt: 'text/plain', csv: 'text/csv', ics: 'text/calendar', vcf: 'text/vcard',
};

/** May GateControl store a file of base type `m` for Mail? (declared — listed or its family — and not denied) */
function storable(m) {
  if (!MIME_RE.test(m) || MIME_DENY_RE.test(m)) return false;
  return MEDIA_TYPES.includes(m) || MEDIA_TYPES.includes(m.split('/')[0] + '/*');
}

/**
 * The type attachment `name` / `mime` is stored with: its own (base type, lower case, without parameters such as
 * "; name=…") when GateControl takes it for Mail, else the one of its ending, else application/octet-stream (a
 * download — HTML or XML never opens as a page). Before 1.17.3 the given type went as it was: ERR_MEDIA_TYPE, a 500.
 */
function storeType(name, mime) {
  const base = String(mime || '').split(';')[0].trim().toLowerCase();
  if (base && storable(base)) return base;
  const ext = /\.([a-z0-9]{1,5})$/i.exec(String(name || '').trim());
  const byExt = ext && BY_EXT[ext[1].toLowerCase()];
  return byExt && storable(byExt) ? byExt : OCTET;
}

module.exports = {
  STATUS, fail, isKnown, posInt, line, clip, email, person, people, parse, htmlText, snippet, esc, textHtml, bytesOf,
  COLOR_RE, PALETTE, MONTH, DAY, EMAIL_RE, storeType, OCTET,
};
