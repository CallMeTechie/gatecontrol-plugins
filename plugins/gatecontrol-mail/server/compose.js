'use strict';

// Writing (C2 "Schreiben"): drafts with attachments from the device, from a mail (forward) or from Drive (a copy or a
// link), the warnings, the outbox (sent 10 s after "Senden" — undo until then — or at the planned time) and sending:
// IMAP accounts through GateControl's SMTP (gc.mail.smtp.send) with a copy into "Gesendet" (not Gmail: it keeps one
// itself), Microsoft accounts through Graph (graph.js — every file along with GateControl ≥ 1.217.0, which streams the
// plugin's media to Graph; on older hosts files only as links: the plugin never holds the bytes Graph wants inline).
// Contacts for the suggestions.

const store = require('./store');
const providers = require('./providers');
const engine = require('./engine');
const graph = require('./graph');
const messages = require('./messages');
const mailstore = require('./mailstore');
const drive = require('./drive');
const push = require('./push');
const { t } = require('./text');
const secrets = require('./secrets');
const storage = require('./storage');
const scan = require('./scan');
const originals = require('./originals');
const { fail, posInt, people, parse, clip, line, esc, textHtml, htmlText } = require('./util');
const { scrub } = require('./scrub'); // a draft's HTML is the person's own text and quotes: its pictures stay as they are

const MEDIA_RE = /^[0-9a-f]{32}$/;

const UNDO_MS = 10000;
const TIMER_MS = 120000;
const SEND_AHEAD_MAX = 366 * 86400000;
const HTML_MAX = 2 * 1024 * 1024;
const ATTS_MAX = 50;
const RETRIES = 3;
const STORAGE_WAIT_MS = 5 * 60000; // since 1.5.0: a file of a storage target that fails, no room at GateControl (storage.js)

const timers = new Map();

async function own(gc, userId, id) {
  const d = posInt(id) ? await store.one(gc, 'SELECT * FROM drafts WHERE id = ? AND user_id = ?', [posInt(id), userId]) : null;
  if (!d) throw fail('not_found');
  return d;
}

async function accountOf(gc, userId, id) {
  const a = posInt(id) ? await store.one(gc, 'SELECT * FROM accounts WHERE id = ? AND user_id = ?', [posInt(id), userId]) : null;
  if (!a) throw fail('not_found', { field: 'accountId' });
  return a;
}

const prefixed = (subject, p) => (new RegExp(`^\\s*(${p}|re|aw|fwd?|wg)\\s*:`, 'i').test(subject) && p !== 'Fwd' ? subject : (p === 'Fwd' && /^\s*(fwd?|wg)\s*:/i.test(subject) ? subject : `${p}: ${subject}`));

/** The quote of the original below an answer / forward. */
function quoteOf(lang, m, full, mode) {
  const when = new Date(m.date).toLocaleString(lang === 'en' ? 'en-GB' : 'de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' });
  const from = m.from_name ? `${m.from_name} <${m.from_email}>` : m.from_email;
  const body = full.html || textHtml(full.text || '');
  if (mode === 'forward') {
    const to = parse(m.to_json, []).map((p) => p.email).join(', ');
    return `<p>${esc(t(lang, 'compose.fwd_head'))}<br>${esc(t(lang, 'compose.from'))}: ${esc(from)}<br>${esc(t(lang, 'compose.date'))}: ${esc(when)}<br>`
      + `${esc(t(lang, 'compose.subject'))}: ${esc(m.subject)}<br>${esc(t(lang, 'compose.to'))}: ${esc(to)}</p>${body}`;
  }
  return `<p>${esc(t(lang, 'compose.wrote', { when, who: from }))}</p><blockquote>${body}</blockquote>`;
}

/** The original's body for a quote: its external pictures as they were (the stored copy has gc-img:<n>). */
async function originalBody(gc, m) {
  const b = await store.one(gc, 'SELECT html, text, images_json FROM bodies WHERE message_id = ?', [m.id]);
  if (!b) return { html: null, text: m.snippet || '' };
  const images = parse(b.images_json, []);
  const html = b.html ? b.html.replace(/gc-img:(\d{1,4})/g, (all, n) => (images[Number(n)] ? esc(images[Number(n)]) : '')) : null;
  return { html, text: b.text || '' };
}

/** The person's own addresses (never a recipient of "Allen antworten"). */
async function ownAddresses(gc, userId) {
  return new Set((await store.all(gc, 'SELECT email FROM accounts WHERE user_id = ?', [userId])).map((r) => r.email));
}

/** The draft row's attachments → the API's list. */
/**
 * The draft's attachments with the virus scan's state (1.8.0, scan.js): of an attachment of a mail its copy's, of a file of
 * the device or Drive its own. A held-back one cannot be sent (409 attachment_blocked).
 */
async function attRows(gc, draftId) {
  return store.all(gc, `SELECT x.*, t.scan_state AS src_state, t.scan_blocked AS src_blocked, t.scan_finding AS src_finding FROM draft_atts x
    LEFT JOIN attachments t ON x.kind = 'message' AND t.id = x.src_att AND t.message_id = x.src_message AND t.name = x.name
      AND EXISTS (SELECT 1 FROM messages m JOIN drafts d ON d.id = x.draft_id WHERE m.id = t.message_id AND m.user_id = d.user_id)
    WHERE x.draft_id = ? ORDER BY x.id`, [draftId]);
}
/** The first attachment of a mail that is not there any more (1.20.1, originals.js), or null. */
async function missing(gc, d) {
  for (const x of await store.all(gc, "SELECT * FROM draft_atts WHERE draft_id = ? AND kind = 'message' ORDER BY id", [d.id])) {
    // (a mail that came back without its attachments yet: the send reads them)
    let bare = false;
    if (!(await originals.source(gc, d, x, () => { bare = true; })) && !bare) return x;
  }
  return null;
}
const attScan = (x) => (x.as_link ? null : scan.ofRow(x.kind === 'message' ? { scan_state: x.src_state, scan_blocked: x.src_blocked, scan_finding: x.src_finding } : x));
/** A held-back attachment that cannot go (a check still running may end before the mail goes). */
const blockedAtt = (x) => { const s = attScan(x); return !!(s && s.blocked && !(s.state === 'pending' && !s.removed)); };

async function attsOf(gc, draftId) {
  return (await attRows(gc, draftId)).map((x) => ({
    id: x.id, name: x.name, size: x.size, mime: x.mime, as: x.as_link ? 'link' : 'copy', ...(x.as_link ? { url: x.url } : {}),
    ...(attScan(x) ? { scan: attScan(x) } : {}), ...(x.att_key ? { key: x.att_key } : {}),
  }));
}

/**
 * Can Graph send attachment `x` of draft `d`? Every one with GateControl ≥ 1.217.0 (graph.canAttach); on older hosts a
 * link, or an attachment of the mail it forwards (Graph's own forward).
 */
const graphOk = (gc, d, x) => graph.canAttach(gc) || !!x.as_link || (x.kind === 'message' && d.mode === 'forward' && x.src_message === d.reply_msg);

/** A Microsoft account on a host that cannot send files to Graph (older than 1.217.0): Drive copies always as links. */
const linksOnly = (gc, a) => engine.isGraph(a) && !graph.canAttach(gc);

/** Warnings of a draft: no subject, a password, too large (switched to links), files Microsoft cannot send (older hosts). */
async function warnings(gc, lang, d, a) {
  const out = [];
  const atts = await store.all(gc, 'SELECT * FROM draft_atts WHERE draft_id = ?', [d.id]);
  if (!String(d.subject || '').trim()) out.push({ kind: 'no_subject', text: t(lang, 'warn.no_subject') });
  const half = Object.values(parse(d.partial_json, {})).join(', ');
  if (half) out.push({ kind: 'partial_address', text: t(lang, 'warn.partial_address', { text: half }) });
  if (atts.some((x) => x.has_password)) out.push({ kind: 'password', text: t(lang, 'warn.link_password') });
  else if (/\b(passwor[dt]|kennwort|pin)\s*[:=]\s*\S{3,}/i.test(htmlText(d.html || ''))) out.push({ kind: 'password', text: t(lang, 'warn.password') });
  if (atts.some((x) => x.auto_link)) out.push({ kind: 'too_large', text: t(lang, linksOnly(gc, a) ? 'warn.graph_links' : 'warn.too_large') });
  if (engine.isGraph(a) && atts.some((x) => !graphOk(gc, d, x))) out.push({ kind: 'too_large', text: t(lang, 'warn.graph_files') });
  // 1.8.0: an attachment GateControl's virus scan holds back — remove it before sending
  if ((await attRows(gc, d.id)).some(blockedAtt)) out.push({ kind: 'attachment_blocked', text: t(lang, 'warn.attachment_blocked') });
  const gone = await missing(gc, d);
  if (gone) out.push({ kind: 'attachment_gone', text: t(lang, 'warn.attachment_gone', { name: gone.name }) });
  return out;
}

async function view(gc, lang, d) {
  const a = await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [d.account_id]);
  return {
    id: d.id, accountId: d.account_id, to: parse(d.to_json, []), cc: parse(d.cc_json, []), bcc: parse(d.bcc_json, []), subject: d.subject, html: scrub(d.html), // (also one saved by an older version)
    attachments: await attsOf(gc, d.id), warnings: a ? await warnings(gc, lang, d, a) : [],
    partial: { to: '', cc: '', bcc: '', ...parse(d.partial_json, {}) },
    rev: d.rev, saveKey: d.save_key || null, mode: d.mode || null, replyTo: d.reply_msg || null, updatedAt: d.updated_at,
  };
}

const KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;
/** A key an app made (`saveKey`, `clientKey`, `after`), or null. */
function keyOf(v, field) {
  if (v == null) return null;
  if (typeof v !== 'string' || !KEY_RE.test(v)) throw fail('invalid', { field });
  return v;
}

/** `partial`: what is no address yet, as typed → its column (nothing in it: null; not sent: as it was). */
function partialOf(v, was) {
  if (v === undefined) return was;
  if (v !== null && typeof v !== 'object') throw fail('invalid', { field: 'partial' });
  const out = {};
  for (const k of ['to', 'cc', 'bcc']) {
    const s = v && v[k];
    if (s != null && (typeof s !== 'string' || s.length > 2000)) throw fail('invalid', { field: 'partial' });
    if (s && line(s).trim()) out[k] = line(s).trim();
  }
  return Object.keys(out).length ? JSON.stringify(out) : null;
}

/**
 * Whether body `b` was made on the draft as it is: no `rev` (older apps: as before), its rev, or the one before it when the last
 * change is the one the app still had under way (`after`: that one's saveKey).
 */
const follows = (d, b) => b.rev == null || b.rev === d.rev || (b.rev + 1 === d.rev && b.after != null && b.after === d.save_key);

/** Add attachment `x` (one of the Att forms) to draft `d`. */
async function addAtt(gc, ctx, d, a, x) {
  if (!x || typeof x !== 'object') throw fail('invalid', { field: 'attachments' });
  if (x.mediaId != null) {
    // a file the device uploaded (PUT …/media): the person's own, not yet used
    if (typeof x.mediaId !== 'string' || !MEDIA_RE.test(x.mediaId)) throw fail('invalid', { field: 'attachments' });
    const info = await gc.media.info(x.mediaId);
    if (!info || info.owner !== ctx.userId || info.claimed) throw fail('invalid', { field: 'attachments', reason: 'media' });
    // 1.8.0: GateControl's virus scan — a file in quarantine is not attached (422 infected), nor one blocked as not checkable
    const sc = scan.norm(info.scan);
    if (sc && sc.blocked && sc.state !== 'pending') throw fail(sc.state === 'infected' ? 'infected' : 'scan_blocked', { name: x.name || info.name || null, finding: sc.finding });
    await gc.media.claim(x.mediaId);
    const row = await store.add(gc, 'INSERT INTO draft_atts (draft_id, kind, media_id, name, mime, size, scan_state, scan_blocked, scan_finding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [d.id, 'media', x.mediaId, clip(line(x.name || info.name || '') || 'Datei', 200), info.mime, info.bytes, ...scan.cols(sc)]);
    return row;
  }
  if (x.messageId != null) {
    const { m, t: att } = await messages.attachmentRow(gc, ctx.userId, x.messageId, x.attachmentId);
    const row = await store.add(gc, 'INSERT INTO draft_atts (draft_id, kind, name, mime, size, src_message, src_att, src_ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [d.id, 'message', att.name, att.mime, att.size, m.id, att.id, originals.noteOf(m, att)]);
    return row;
  }
  if (x.driveNodeId != null) {
    const node = posInt(x.driveNodeId);
    if (!node) throw fail('invalid', { field: 'attachments' });
    const as = x.as === 'link' ? 'link' : 'copy';
    if (as === 'link') {
      const days = x.expiresDays == null ? 14 : Number(x.expiresDays);
      const link = await drive.shareLink(gc, ctx.userId, node, days, x.password);
      const row = await store.add(gc, 'INSERT INTO draft_atts (draft_id, kind, name, mime, size, as_link, url, drive_node, link_days, has_password) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)',
        [d.id, 'drive', clip(line(x.name || '') || link.name || 'Drive', 200), 'text/uri-list', 0, link.url, node, days, x.password ? 1 : 0]);
      return row;
    }
    const f = await drive.giveFile(gc, ctx.userId, node);
    await gc.media.claim(f.mediaId);
    // the hand-over kept the virus scan's state of the Drive file (Drive refuses a held-back one: quarantined, …)
    const fi = await gc.media.info(f.mediaId).catch(() => null);
    const row = await store.add(gc, 'INSERT INTO draft_atts (draft_id, kind, media_id, name, mime, size, drive_node, scan_state, scan_blocked, scan_finding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [d.id, 'drive', f.mediaId, f.name, f.mime, f.size, node, ...scan.cols(scan.norm(fi && fi.scan))]);
    return row;
  }
  if (x.id != null) return; // an attachment of this draft that stays (handled by the caller)
  throw fail('invalid', { field: 'attachments' });
}

/**
 * Too large for the provider (or a Microsoft account on a host older than 1.217.0): copies from Drive become links
 * (auto_link); files from the device or a mail cannot → 413 too_large.
 */
async function fit(gc, ctx, d, a, staying = () => true) {
  const atts = (await store.all(gc, 'SELECT * FROM draft_atts WHERE draft_id = ? AND as_link = 0', [d.id])).filter(staying);
  const limit = providers.maxBytes(a.provider);
  let total = atts.reduce((s, x) => s + (Number(x.size) || 0), 0) + Buffer.byteLength(d.html || '');
  const graphAcc = linksOnly(gc, a);
  for (const x of atts.filter((y) => y.kind === 'drive' && y.drive_node).sort((p, q) => q.size - p.size)) {
    if (!graphAcc && total * 1.37 <= limit) break;
    const link = await drive.shareLink(gc, ctx.userId, x.drive_node, 14, null).catch(() => null);
    if (!link) continue;
    if (x.media_id) { try { await gc.media.delete(x.media_id); } catch { /* gone */ } }
    await store.run(gc, "UPDATE draft_atts SET as_link = 1, url = ?, media_id = NULL, mime = 'text/uri-list', auto_link = 1, link_days = 14 WHERE id = ?", [link.url, x.id]);
    total -= Number(x.size) || 0;
  }
  if (!graphAcc && total * 1.37 > limit) throw fail('too_large', { max: limit });
}

// one request at a time per draft (and per draft to be made): files from Drive take a while, a second request must not add them again
const turns = new Map();
function inTurn(key, fn) {
  const p = (turns.get(key) || Promise.resolve()).then(fn, fn);
  const end = p.then(() => {}, () => {}).then(() => { if (turns.get(key) === end) turns.delete(key); });
  turns.set(key, end);
  return p;
}

/** The error for a draft somebody changed meanwhile: 409 conflict with the draft as it is, or not_found. */
async function changed(gc, ctx, id) {
  const now = await store.one(gc, 'SELECT * FROM drafts WHERE id = ? AND user_id = ?', [id, ctx.userId]);
  return now ? fail('conflict', { draft: await view(gc, ctx.lang, now) }) : fail('not_found');
}

/** Fill a draft row from body `b` (POST and PUT). */
async function fill(gc, ctx, d, b, creating) {
  const a = await accountOf(gc, ctx.userId, b.accountId != null ? b.accountId : d.account_id);
  const to = b.to !== undefined ? people(b.to, 'to') : parse(d.to_json, []);
  const cc = b.cc !== undefined ? people(b.cc, 'cc') : parse(d.cc_json, []);
  const bcc = b.bcc !== undefined ? people(b.bcc, 'bcc') : parse(d.bcc_json, []);
  if (b.subject !== undefined && typeof b.subject !== 'string') throw fail('invalid', { field: 'subject' });
  if (b.html !== undefined && (typeof b.html !== 'string' || b.html.length > HTML_MAX)) throw fail('invalid', { field: 'html' });
  // the draft's HTML is the person's own text (and quotes of sanitized mail): scripts, frames and event handlers never stay
  const html = b.html !== undefined ? scrub(b.html) : d.html;
  const subject = b.subject !== undefined ? clip(line(b.subject), 500) : d.subject;
  const partial = partialOf(b.partial, d.partial_json);
  // one statement: of two changes made on the same rev only one goes in
  const done = await store.run(gc, 'UPDATE drafts SET account_id = ?, to_json = ?, cc_json = ?, bcc_json = ?, subject = ?, html = ?, partial_json = ?, updated_at = ?, save_key = ?, rev = rev + ? WHERE id = ? AND (? IS NULL OR rev = ?)',
    [a.id, JSON.stringify(to), JSON.stringify(cc), JSON.stringify(bcc), subject, html, partial, Date.now(), keyOf(b.saveKey, 'saveKey'), creating ? 0 : 1, d.id, b.rev == null && !creating ? null : d.rev, d.rev]);
  if (!done.changes) throw await changed(gc, ctx, d.id);
  const before = new Set((await store.all(gc, 'SELECT id FROM draft_atts WHERE draft_id = ?', [d.id])).map((x) => x.id));
  let keep = null;
  try {
    if (b.attachments !== undefined) {
      if (!Array.isArray(b.attachments) || b.attachments.length > ATTS_MAX) throw fail('invalid', { field: 'attachments' });
      keep = new Set(b.attachments.filter((x) => x && x.id != null).map((x) => posInt(x.id)));
      for (const x of b.attachments) {
        const key = x && x.id == null ? keyOf(x.key, 'attachments') : null;
        const had = key && await store.one(gc, 'SELECT id FROM draft_atts WHERE draft_id = ? AND att_key = ?', [d.id, key]);
        if (had) { keep.add(had.id); continue; } // (asked for again: its answer was lost)
        const r = await addAtt(gc, ctx, d, a, x);
        if (key && r) await store.run(gc, 'UPDATE draft_atts SET att_key = ? WHERE id = ?', [key, Number(r.lastInsertRowid)]);
      }
    }
    // the size counts what stays
    const staying = keep ? (x) => !before.has(x.id) || keep.has(x.id) : () => true;
    await fit(gc, ctx, await store.one(gc, 'SELECT * FROM drafts WHERE id = ?', [d.id]), a, staying);
  } catch (e) {
    // a refused attachment: what this call added goes again, the draft keeps its attachments
    for (const x of await store.all(gc, 'SELECT * FROM draft_atts WHERE draft_id = ?', [d.id])) {
      if (before.has(x.id)) continue;
      if (x.media_id && x.kind !== 'message') { try { await gc.media.delete(x.media_id); } catch { /* gone */ } }
      await store.run(gc, 'DELETE FROM draft_atts WHERE id = ?', [x.id]);
    }
    // (the text is in: the app goes on from there)
    if (!creating && e && e.extra !== undefined) e.extra = { ...e.extra, rev: (await store.one(gc, 'SELECT rev FROM drafts WHERE id = ?', [d.id]) || {}).rev };
    throw e;
  }
  if (keep && !creating) {
    for (const x of await store.all(gc, 'SELECT * FROM draft_atts WHERE draft_id = ?', [d.id])) {
      if (!before.has(x.id) || keep.has(x.id)) continue;
      if (x.media_id && x.kind !== 'message') { try { await gc.media.delete(x.media_id); } catch { /* gone */ } }
      await store.run(gc, 'DELETE FROM draft_atts WHERE id = ?', [x.id]);
    }
  }
  return store.one(gc, 'SELECT * FROM drafts WHERE id = ?', [d.id]);
}

/** POST drafts { accountId, to, cc, bcc, subject, html, replyTo?, mode?, attachments } → { draft } */
async function create(gc, ctx, b) {
  const key = b && typeof b === 'object' ? keyOf(b.clientKey, 'clientKey') : null;
  return key ? inTurn(`c${ctx.userId}:${key}`, () => make(gc, ctx, b)) : make(gc, ctx, b);
}

async function make(gc, ctx, b) {
  const body = b && typeof b === 'object' ? { ...b } : {};
  const clientKey = keyOf(body.clientKey, 'clientKey');
  // asked again (the answer was lost): the draft is there already. What a page sends right behind its first request goes in
  const twice = async () => {
    const d = clientKey && await store.one(gc, 'SELECT * FROM drafts WHERE user_id = ? AND client_key = ?', [ctx.userId, clientKey]);
    if (!d) return null;
    if (body.after != null && body.after === d.save_key) return { ...(await update(gc, ctx, d.id, { ...body, rev: d.rev })), existing: true };
    return { draft: await view(gc, ctx.lang, d), existing: true };
  };
  const there = await twice();
  if (there) return there;
  let original = null;
  const mode = body.mode == null ? null : String(body.mode);
  if (mode && !['reply', 'replyAll', 'forward'].includes(mode)) throw fail('invalid', { field: 'mode' });
  if (body.replyTo != null) original = await messages.own(gc, ctx.userId, body.replyTo);
  if (mode && !original) throw fail('invalid', { field: 'replyTo' });
  // an answer always goes out of the account the mail came to
  if (original && mode !== 'forward') body.accountId = original.account_id;
  if (original && body.accountId == null) body.accountId = original.account_id;
  if (body.accountId == null) {
    const first = await store.one(gc, 'SELECT id FROM accounts WHERE user_id = ? ORDER BY id LIMIT 1', [ctx.userId]);
    if (!first) throw fail('not_found', { field: 'accountId' });
    body.accountId = first.id;
  }
  const a = await accountOf(gc, ctx.userId, body.accountId);
  const filled = body.html === undefined; // an answer with a text of its own is no mere template (rev 1: GET drafts leaves those out)
  if (original && mode) {
    await messages.full(gc, original); // the body from the server when it is not here
    const full = await originalBody(gc, original);
    const mine = await ownAddresses(gc, ctx.userId);
    if (body.to === undefined && mode !== 'forward') {
      const replyTo = parse(original.reply_to_json, []);
      const first = replyTo.length ? replyTo : [{ name: original.from_name, email: original.from_email }];
      let to = first.filter((p) => p.email && !mine.has(p.email));
      if (!to.length) to = first;
      let cc = [];
      if (mode === 'replyAll') {
        to = [...to, ...parse(original.to_json, []).filter((p) => !mine.has(p.email) && !to.some((x) => x.email === p.email))];
        cc = parse(original.cc_json, []).filter((p) => !mine.has(p.email) && !to.some((x) => x.email === p.email));
      }
      body.to = to;
      if (body.cc === undefined) body.cc = cc;
    }
    if (body.subject === undefined) body.subject = prefixed(original.subject || '', mode === 'forward' ? 'Fwd' : 'Re');
    // the signature is the clients' (they put it on top of new mail, answers and forwards)
    if (body.html === undefined) body.html = `<p></p>${quoteOf(ctx.lang, original, full, mode)}`;
    if (mode === 'forward' && body.attachments === undefined) {
      body.attachments = (await store.all(gc, 'SELECT id FROM attachments WHERE message_id = ? AND inline = 0', [original.id])).map((x) => ({ messageId: original.id, attachmentId: x.id }));
    }
  }
  const now = Date.now();
  const refs = original ? [...String(original.refs || '').split(/\s+/).filter(Boolean), original.message_id].filter(Boolean).slice(-20).join(' ') : null;
  let r;
  try {
    r = await store.add(gc, 'INSERT INTO drafts (rev, client_key, save_key, user_id, account_id, subject, html, reply_msg, reply_ref, mode, in_reply_to, refs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [mode && !filled ? 2 : 1, clientKey, keyOf(body.saveKey, 'saveKey'), ctx.userId, a.id, '', '', original ? original.id : null, original ? originals.noteOf(original) : null, mode, original && mode !== 'forward' ? original.message_id : null, mode !== 'forward' ? refs : null, now, now]);
  } catch (e) {
    const d = await twice(); // (both at once)
    if (d) return d;
    throw e;
  }
  const d = await store.one(gc, 'SELECT * FROM drafts WHERE id = ?', [Number(r.lastInsertRowid)]);
  try {
    return { draft: await view(gc, ctx.lang, await fill(gc, ctx, d, body, true)) };
  } catch (e) {
    await drop(gc, d.id);
    throw e;
  }
}

/** PUT drafts/<id> */
function update(gc, ctx, id, b) { return inTurn('d' + Number(id), () => change(gc, ctx, id, b)); }
async function change(gc, ctx, id, b) {
  const d = await own(gc, ctx.userId, id);
  if (await store.one(gc, "SELECT 1 AS x FROM outbox WHERE draft_id = ? AND state IN ('waiting', 'sending')", [d.id])) throw fail('not_waiting');
  const body = b && typeof b === 'object' ? b : {};
  if (body.rev != null && !posInt(body.rev)) throw fail('invalid', { field: 'rev' });
  if (!follows(d, body)) throw await changed(gc, ctx, d.id);
  return { draft: await view(gc, ctx.lang, await fill(gc, ctx, d, body, false)) };
}

const LIST_MAX = 200;
const HEAD = 6000; // characters of the HTML looked at for the line in the list

/** Is the text only what an app puts there by itself: nothing, or the account's signature? */
function onlySignature(text, signature) {
  const flat = (s) => String(s || '').replace(/^\s*--\s*/, '').replace(/\s+/g, ' ').trim();
  const s = flat(text);
  return s === '' || s === flat(signature);
}

/**
 * GET drafts → { items: [{ id, rev, accountId, to (≤ 3), toCount, subject, snippet (≤ 160), attachments (how many), mode, updatedAt }] }, the last
 * changed first (≤ 200): the person's own, of accounts they have. Not listed: what waits in the outbox (GET outbox), a draft
 * without any content, and an answer the server filled in that nobody wrote in.
 */
async function list(gc, ctx) {
  const rows = await store.all(gc, `SELECT d.id, d.rev, d.account_id, d.to_json, d.cc_json, d.bcc_json, d.partial_json, d.subject, substr(d.html, 1, ${HEAD}) AS head, length(d.html) AS size, d.mode, d.updated_at,
      a.signature, (SELECT COUNT(*) FROM draft_atts x WHERE x.draft_id = d.id) AS atts
    FROM drafts d JOIN accounts a ON a.id = d.account_id AND a.user_id = d.user_id
    WHERE d.user_id = ? AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.draft_id = d.id) AND NOT (d.mode IS NOT NULL AND d.rev = 1)
    ORDER BY d.updated_at DESC, d.id DESC LIMIT ${LIST_MAX * 2}`, [ctx.userId]);
  const items = [];
  for (const d of rows) {
    if (items.length >= LIST_MAX) break;
    const to = [...parse(d.to_json, []), ...parse(d.cc_json, []), ...parse(d.bcc_json, [])];
    const text = htmlText(d.head);
    if (!to.length && !d.partial_json && !d.subject && !d.atts && d.size <= HEAD && !/<img\b/i.test(d.head) && onlySignature(text, d.signature)) continue;
    items.push({
      id: d.id, rev: d.rev, accountId: d.account_id, to: to.slice(0, 3), toCount: to.length, subject: d.subject, snippet: clip(onlySignature(text, d.signature) ? '' : text.replace(/\s+/g, ' ').trim(), 160),
      attachments: d.atts, mode: d.mode || null, updatedAt: d.updated_at,
    });
  }
  return { items };
}

/** (In turn: never half a change, the text already in and its files still on the way.) */
function get(gc, ctx, id) { return inTurn('d' + Number(id), () => getNow(gc, ctx, id)); }
async function getNow(gc, ctx, id) {
  return { draft: await view(gc, ctx.lang, await own(gc, ctx.userId, id)) };
}

/** A draft and its own files go. */
async function drop(gc, id) {
  for (const x of await store.all(gc, "SELECT media_id FROM draft_atts WHERE draft_id = ? AND media_id IS NOT NULL AND kind <> 'message'", [id])) {
    try { await gc.media.delete(x.media_id); } catch { /* gone */ }
  }
  await store.run(gc, 'DELETE FROM draft_atts WHERE draft_id = ?', [id]);
  await store.run(gc, 'DELETE FROM drafts WHERE id = ?', [id]);
}

/** DELETE drafts/<id>?rev= — since 1.26.1 with `rev`: only as the app knows it, one changed since stays (409 conflict { draft }); since 1.26.2 one that waits in the outbox too (409 not_waiting): POST outbox/<id>/cancel takes it back. */
function remove(gc, ctx, id, rev) { return inTurn('d' + Number(id), () => removeNow(gc, ctx, id, rev)); }
async function removeNow(gc, ctx, id, rev) {
  const d = await own(gc, ctx.userId, id);
  if (rev != null && rev !== '') {
    if (!posInt(rev)) throw fail('invalid', { field: 'rev' });
    if (await store.one(gc, "SELECT 1 AS x FROM outbox WHERE draft_id = ? AND state IN ('waiting', 'sending')", [d.id])) throw fail('not_waiting');
    if (posInt(rev) !== d.rev) throw await changed(gc, ctx, d.id);
  }
  await store.run(gc, "DELETE FROM outbox WHERE draft_id = ? AND state IN ('waiting', 'failed')", [d.id]);
  await drop(gc, d.id);
  return { ok: true };
}

// ─── the outbox ─────────────────────────────────

/** POST drafts/<id>/send { sendAt? } → { outboxId, undoUntil, sendAt } */
function send(gc, ctx, id, b) { return inTurn('d' + Number(id), () => sendNow(gc, ctx, id, b)); }
async function sendNow(gc, ctx, id, b) {
  const d = await own(gc, ctx.userId, id);
  // 1.26.0: `rev` says which state the person saw: another one does not go out unseen
  if (b && b.rev != null && b.rev !== d.rev) throw await changed(gc, ctx, d.id);
  const to = [...parse(d.to_json, []), ...parse(d.cc_json, []), ...parse(d.bcc_json, [])];
  if (!to.length) throw fail('invalid', { field: 'to' });
  const now = Date.now();
  let at = now + UNDO_MS;
  if (b && b.sendAt != null) {
    const s = Number(b.sendAt);
    if (!Number.isSafeInteger(s) || s > now + SEND_AHEAD_MAX) throw fail('invalid', { field: 'sendAt' });
    at = Math.max(at, s);
  }
  const a = await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [d.account_id]);
  if (engine.isGraph(a) && (await store.all(gc, 'SELECT * FROM draft_atts WHERE draft_id = ?', [d.id])).some((x) => !graphOk(gc, d, x))) throw fail('attachments_unsupported');
  // 1.8.0: an attachment GateControl's virus scan holds back does not go — 409 attachment_blocked { attachmentId, name, scan }
  await refuseBlocked(gc, d);
  // 1.20.1: nor does a mail go without an attachment it had — 409 attachment_gone { attachmentId, name }
  const gone = await missing(gc, d);
  if (gone) throw fail('attachment_gone', { attachmentId: gone.id, name: gone.name });
  await store.run(gc, "DELETE FROM outbox WHERE draft_id = ? AND state = 'failed'", [d.id]);
  if (await store.one(gc, 'SELECT 1 AS x FROM outbox WHERE draft_id = ?', [d.id])) throw fail('not_waiting');
  const r = await store.add(gc, 'INSERT INTO outbox (draft_id, user_id, account_id, subject, send_at, undo_until, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [d.id, ctx.userId, d.account_id, d.subject, at, now + UNDO_MS, now]);
  const outboxId = Number(r.lastInsertRowid);
  schedule(gc, outboxId, at);
  return { outboxId, undoUntil: now + UNDO_MS, sendAt: at };
}

/** The draft's own files asked again (a later check may have blocked them); a held-back attachment → 409 attachment_blocked. */
async function refuseBlocked(gc, d) {
  for (const x of await attRows(gc, d.id)) {
    if (x.media_id && x.kind !== 'message' && !x.as_link) {
      const info = await gc.media.info(x.media_id).catch(() => null);
      const sc = scan.norm(info && info.scan);
      if (sc) {
        await store.run(gc, 'UPDATE draft_atts SET scan_state = ?, scan_blocked = ?, scan_finding = ? WHERE id = ?', [...scan.cols(sc), x.id]);
        Object.assign(x, { scan_state: sc.state, scan_blocked: sc.blocked ? 1 : 0, scan_finding: sc.finding });
      }
    }
    if (blockedAtt(x)) throw fail('attachment_blocked', { attachmentId: x.id, name: x.name, scan: attScan(x) });
  }
}

/** POST outbox/<id>/cancel → { draftId } */
async function cancel(gc, ctx, id) {
  const o = posInt(id) ? await store.one(gc, 'SELECT * FROM outbox WHERE id = ? AND user_id = ?', [posInt(id), ctx.userId]) : null;
  if (!o) throw fail('not_found');
  if (o.state === 'sending') throw fail('not_waiting');
  await store.run(gc, 'DELETE FROM outbox WHERE id = ?', [o.id]);
  const tm = timers.get(o.id);
  if (tm) { clearTimeout(tm); timers.delete(o.id); }
  return { draftId: o.draft_id };
}

/** GET outbox */
async function outbox(gc, ctx) {
  const rows = await store.all(gc, 'SELECT * FROM outbox WHERE user_id = ? ORDER BY send_at', [ctx.userId]);
  return { items: rows.map((o) => ({ id: o.id, draftId: o.draft_id, accountId: o.account_id, subject: o.subject, sendAt: o.send_at, state: o.state, ...(o.error ? { error: o.error } : {}) })) };
}

function schedule(gc, id, at) {
  const wait = at - Date.now();
  if (wait > TIMER_MS) return; // the background run takes it
  if (timers.has(id)) clearTimeout(timers.get(id));
  const tm = setTimeout(() => { timers.delete(id); sendOne(gc, id).catch(() => {}); }, Math.max(0, wait));
  if (tm.unref) tm.unref();
  timers.set(id, tm);
}

/** The account of mail row `m`, one of the person of draft `d`. */
const accountFor = (gc, d, m) => store.one(gc, 'SELECT * FROM accounts WHERE id = ? AND user_id = ?', [m.account_id, d.user_id]);

/**
 * The draft's message for gc.mail.smtp.send / graph.send (attachments as media of the plugin; links into the text).
 * skip(x): attachments that do not go as files (the ones Graph's own forward carries itself).
 */
async function messageOf(gc, d, a, skip = () => false) {
  const atts = await store.all(gc, 'SELECT * FROM draft_atts WHERE draft_id = ? ORDER BY id', [d.id]);
  const files = [];
  for (const x of atts.filter((y) => !y.as_link && !skip(y))) {
    let mediaId = x.media_id;
    if (x.kind === 'message') {
      const src = await originals.source(gc, d, x, async (m) => { await engine.loadBody(gc, await accountFor(gc, d, m), m); });
      const acc = src ? await accountFor(gc, d, src.m) : null;
      if (!acc) throw fail('attachment_gone', { attachmentId: x.id, name: x.name });
      const { m, att } = src;
      let got;
      try { got = await engine.attachment(gc, acc, m, att); } catch (e) {
        if (e && e.code === 'attachment_removed') throw fail('attachment_blocked', { attachmentId: x.id, name: x.name });
        if (e && e.code === 'not_found') throw fail('attachment_gone', { attachmentId: x.id, name: x.name });
        throw e;
      }
      sendable(got.scan, x);
      mediaId = got.mediaId;
    } else if (mediaId) {
      const info = await gc.media.info(mediaId).catch(() => null);
      sendable(scan.norm(info && info.scan), x);
    }
    if (mediaId) files.push({ mediaId, filename: x.name, contentType: x.mime });
  }
  const links = atts.filter((y) => y.as_link && y.url);
  const linkHtml = links.length ? `<p>${links.map((l) => `<a href="${esc(l.url)}">${esc(l.name)}</a>`).join('<br>')}</p>` : '';
  const html = (d.html || '') + linkHtml;
  return {
    from: { name: a.name || '', address: a.email }, to: parse(d.to_json, []).map((p) => ({ name: p.name, address: p.email })),
    cc: parse(d.cc_json, []).map((p) => ({ name: p.name, address: p.email })), bcc: parse(d.bcc_json, []).map((p) => ({ name: p.name, address: p.email })),
    subject: d.subject || '', html, text: htmlText(html),
    ...(d.in_reply_to ? { inReplyTo: d.in_reply_to } : {}), ...(d.refs ? { references: d.refs.split(/\s+/).filter(Boolean) } : {}),
    attachments: files,
  };
}

/**
 * 1.8.0: a file GateControl's virus scan holds back is never sent (GateControl would refuse it anyway): still being
 * checked → scan_pending (the outbox tries again), else attachment_blocked (the person removes it).
 */
function sendable(s, x) {
  if (!s || !s.blocked) return;
  if (s.state === 'pending' && !s.removed) throw fail('scan_pending');
  throw fail('attachment_blocked', { attachmentId: x.id, name: x.name });
}

/** The files of a message (messageOf) may be read now — else 409 storage_unavailable (the outbox tries again, storage.js). */
async function filesReadable(gc, files) {
  if (!(await storage.readable(gc, files.map((f) => f.mediaId)))) throw fail('storage_unavailable');
}

/** A folder its server numbered anew (imap.js openSame): read it again, the next try finds the mail there. */
async function readAgain(gc, folderId) {
  const f = await store.one(gc, 'SELECT * FROM folders WHERE id = ?', [folderId]);
  const a = f ? await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [f.account_id]) : null;
  if (a) engine.syncOne(gc, a, f).catch(() => {});
}

/** Send outbox entry `id` now. */
async function sendOne(gc, id) {
  const o = await store.one(gc, "SELECT * FROM outbox WHERE id = ? AND state = 'waiting'", [id]);
  if (!o || o.send_at > Date.now() + 1000) return false;
  const claimed = await store.run(gc, "UPDATE outbox SET state = 'sending', attempts = attempts + 1 WHERE id = ? AND state = 'waiting'", [id]);
  if (!claimed.changes) return false;
  const d = await store.one(gc, 'SELECT * FROM drafts WHERE id = ?', [o.draft_id]);
  const a = await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [o.account_id]);
  if (!d || !a || d.user_id !== o.user_id || a.user_id !== o.user_id) { await store.run(gc, 'DELETE FROM outbox WHERE id = ?', [id]); return false; }
  try {
    const original = await originals.original(gc, d);
    if (engine.isGraph(a)) {
      // Graph's own forward carries the original's attachments: those stay out of the files, the others it drops (keep)
      const own = graph.ownReply(a, d.mode, original) && d.mode === 'forward';
      const rows = own ? await store.all(gc, "SELECT * FROM draft_atts WHERE draft_id = ? AND kind = 'message' ORDER BY id", [d.id]) : [];
      const carried = new Set();
      for (const x of rows) {
        const src = await originals.source(gc, d, x, async (m) => { await engine.loadBody(gc, await accountFor(gc, d, m), m); });
        if (src && src.m.id === original.id) carried.add(x.id);
      }
      const fromOriginal = (x) => carried.has(x.id);
      // older hosts: no files at all (send refused them already, links go in the text)
      const msg = await messageOf(gc, d, a, (x) => fromOriginal(x) || !graph.canAttach(gc));
      await filesReadable(gc, msg.attachments);
      const keep = own ? rows.filter(fromOriginal).map((x) => ({ name: x.name, size: x.size })) : null;
      await engine.withAccount(gc, a, () => graph.send(gc, a, {
        mode: d.mode, subject: d.subject, html: msg.html, to: parse(d.to_json, []), cc: parse(d.cc_json, []), bcc: parse(d.bcc_json, []), files: msg.attachments, keep,
      }, original));
    } else {
      const cred = await secrets.get(gc, a.id);
      if (!cred || !cred.password) throw Object.assign(fail('auth_failed'), { auth: true });
      const message = await messageOf(gc, d, a);
      await filesReadable(gc, message.attachments);
      let res;
      try {
        res = await gc.mail.smtp.send({ host: a.smtp_host, port: a.smtp_port, security: a.smtp_security, auth: { user: a.username || a.email, pass: cred.password }, message, appendCopy: a.provider !== 'gmail' });
      } catch (e) {
        // since 1.5.0 (media.areas): GateControl refuses the copy for „Gesendet“ (no room for a new file) only after the
        // server took the mail — it is out, only that copy is missing; sending again would send it twice
        const full = storage.refusal(e);
        // 1.19.2: the send failed — the account's state (IMAP) stays as it is
        if (!full) throw engine.smtpError(e);
        gc.log.warn('copy to sent failed', a.id, full);
        res = null;
      }
      if (res && res.raw && res.raw.mediaId) {
        try { await engine.appendSent(gc, a, res.raw.mediaId); } catch (e) {
          gc.log.warn('copy to sent failed', a.id, (e && (e.code || e.message)) || 'error');
          // 1.20.5: no folder „Gesendet“ — the person hears it (once a day per account); the mail is out
          if (e && e.code === 'no_folder') await push.noSent(gc, d.user_id, a, d.subject);
        }
        try { await gc.media.delete(res.raw.mediaId); } catch { /* gone */ }
      }
    }
    if (original && d.mode !== 'forward') {
      const acc = await store.one(gc, 'SELECT * FROM accounts WHERE id = ?', [original.account_id]);
      try { await engine.setFlags(gc, acc, [original], { answered: true }); } catch { /* the flag only */ }
    }
    const now = Date.now();
    for (const p of [...parse(d.to_json, []), ...parse(d.cc_json, []), ...parse(d.bcc_json, [])]) await mailstore.contact(gc, d.user_id, p, 'sent', now);
    await store.run(gc, 'DELETE FROM outbox WHERE id = ?', [id]);
    await drop(gc, d.id);
    await push.changed(gc, d.user_id, a.id, null);
    // the sent folder shows it after the next sync
    engine.syncInbox(gc, a).catch(() => {});
    return true;
  } catch (e) {
    const code = (e && e.code) || 'failed';
    // 1.8.0: an attachment still being checked by the virus scan waits like a storage target that fails
    const later = code === 'storage_unavailable' || code === 'server_full' || code === 'scan_pending';
    const retry = (code === 'unreachable' || code === 'busy' || later) && o.attempts + 1 < RETRIES;
    if (e && e.extra && e.extra.reason === 'renumbered') await readAgain(gc, e.extra.folderId);
    if (retry) {
      const at = Date.now() + (later ? STORAGE_WAIT_MS : 60000);
      await store.run(gc, "UPDATE outbox SET state = 'waiting', send_at = ?, error = ? WHERE id = ?", [at, code, id]);
      schedule(gc, id, at);
    } else {
      const err = code === 'ERR_MAIL_REJECTED' ? 'rejected' : code;
      await store.run(gc, "UPDATE outbox SET state = 'failed', error = ? WHERE id = ?", [String(err).slice(0, 60), id]);
      await push.sendFailed(gc, d.user_id, id, d.subject, code === 'attachment_gone' ? { name: (e.extra && e.extra.name) || '' } : null);
      await push.changed(gc, d.user_id, a.id, null);
    }
    gc.log.warn('send failed', id, code);
    return false;
  }
}

/** The background run: every due entry (timers are lost with a restart). */
async function due(gc, now, skipUsers = new Set()) {
  // an entry stuck in "sending" (the process ended meanwhile) is tried again
  await store.run(gc, "UPDATE outbox SET state = 'waiting' WHERE state = 'sending' AND send_at < ?", [now - 10 * 60000]);
  const rows = (await store.all(gc, "SELECT id, user_id FROM outbox WHERE state = 'waiting' AND send_at <= ? ORDER BY send_at LIMIT 20", [now + 1000]))
    .filter((r) => !skipUsers.has(r.user_id)); // switched off (seats.js): their outbox waits
  for (const r of rows) await sendOne(gc, r.id);
  for (const r of await store.all(gc, "SELECT id, send_at FROM outbox WHERE state = 'waiting' AND send_at > ? AND send_at <= ?", [now + 1000, now + TIMER_MS])) schedule(gc, r.id, r.send_at);
  return rows.length;
}

function stop() {
  for (const tm of timers.values()) clearTimeout(tm);
  timers.clear();
}

// ─── contacts ───────────────────────────────────

/**
 * GET contacts?q= → { items: [{ name, email, source, contactId?, photo?, groupId?, members? }] } (≤ 10). Since 1.2.0 the
 * person's own contacts come first (source 'contact', every address on its own), then their groups (source 'group',
 * email null, members ≤ 50 — older apps drop entries without an address), the GateControl people, the recent addresses.
 * Without q as before: the recent addresses.
 */
async function contacts(gc, ctx, q) {
  const text = String(q || '').trim().toLowerCase().slice(0, 100);
  const mine = await ownAddresses(gc, ctx.userId);
  const own = [];
  const groups = [];
  if (text) {
    try {
      const r = await require('./cards').suggest(gc, ctx.userId, text, 10);
      for (const c of r.contacts) if (!mine.has(c.email)) own.push(c);
      groups.push(...r.groups);
    } catch { /* the addresses only */ }
  }
  const out = [];
  // people of this GateControl with a Mail account
  if (text) {
    let users = [];
    try { users = await gc.users.list(); } catch { users = []; }
    const names = new Map(users.map((u) => [u.id, u.name]));
    const rows = await store.all(gc, 'SELECT user_id, email, MIN(id) AS id FROM accounts WHERE user_id <> ? GROUP BY user_id', [ctx.userId]);
    for (const r of rows) {
      const name = names.get(r.user_id) || '';
      if (!names.has(r.user_id)) continue;
      if (name.toLowerCase().includes(text) || r.email.includes(text)) out.push({ name, email: r.email, source: 'person' });
    }
  }
  const like = `%${text.replace(/[%_\\]/g, (c) => '\\' + c)}%`;
  const rows = await store.all(gc, `SELECT email, name FROM contacts WHERE user_id = ? AND (? = '' OR email LIKE ? ESCAPE '\\' OR LOWER(name) LIKE ? ESCAPE '\\')
    ORDER BY sent DESC, last_at DESC LIMIT 30`, [ctx.userId, text, like, like]);
  for (const r of rows) {
    if (mine.has(r.email) || out.some((x) => x.email === r.email)) continue;
    out.push({ name: r.name || '', email: r.email, source: 'recent' });
  }
  const seen = new Set(own.map((c) => c.email));
  const rest = out.filter((x) => !seen.has(x.email));
  return { items: [...own, ...groups, ...rest].slice(0, 10) };
}

/** Service new_draft (Drive: "Per Mail senden"): { files: [{ mediaId, name? }], subject? } handed over → { ok, draftId } */
async function serviceDraft(gc, user, payload) {
  if (!user || !Number.isSafeInteger(user.id)) return { ok: false, code: 'invalid' };
  const p = payload && typeof payload === 'object' ? payload : {};
  const files = Array.isArray(p.files) ? p.files.slice(0, 20) : [];
  try {
    const r = await create(gc, { userId: user.id, lang: p.lang === 'en' ? 'en' : 'de', userName: user.name }, {
      subject: typeof p.subject === 'string' ? p.subject : '', attachments: files.map((f) => ({ mediaId: f && f.mediaId, name: f && f.name })),
    });
    return { ok: true, draftId: r.draft.id };
  } catch (e) {
    return { ok: false, code: (e && typeof e.code === 'string' && e.code) || 'failed' };
  }
}

module.exports = { create, update, get, list, remove, send, cancel, outbox, due, sendOne, contacts, serviceDraft, stop, prefixed };
