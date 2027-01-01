'use strict';

// Microsoft accounts through Microsoft Graph (gc.http.fetch, microsoft.js): the folders, a delta query per folder (the
// posteingang every minute, the rest every 15 minutes — engine.js), bodies and attachments on demand, flags, moves and
// sending through Graph. The delta round's nextLink is kept until it ends (a long first sync goes on in the next run),
// then its deltaLink.
//
// Files go along through GateControl ≥ 1.217.0 (gc.http.fetch with bodyMedia — the host streams the plugin's media file,
// the plugin never holds the bytes): a Graph draft, every file < 3 MB as fileAttachment with contentBytes (the host puts
// the file in base64 where gc.http.MEDIA_BASE64 stands), larger ones through an upload session in pieces of < 4 MB, then
// send. Older hosts: files only as links (compose.js refuses the rest with attachments_unsupported).

const store = require('./store');
const mailstore = require('./mailstore');
const ms = require('./microsoft');
const { fail, line, storeType, OCTET } = require('./util');

const WELL_KNOWN = { inbox: 'inbox', sentitems: 'sent', drafts: 'drafts', archive: 'archive', junkemail: 'junk', deleteditems: 'trash' };
const SELECT = 'id,internetMessageId,conversationId,subject,bodyPreview,from,toRecipients,ccRecipients,bccRecipients,replyTo,receivedDateTime,isRead,flag,hasAttachments,inferenceClassification';
const PAGE = 50;
const PAGES = 10;
const { FOLDERS_MAX } = mailstore;
const FOLDER_LEVELS = 10;            // levels of folders (each level costs a request per folder with children)
const FOLDER_PAGE = 100;
const FOLDER_SELECT = 'id,displayName,parentFolderId,childFolderCount,totalItemCount,unreadItemCount';
const SMALL_MAX = 3 * 1024 * 1024;   // below: one POST with contentBytes; from here: an upload session (Graph: 3 MB … 150 MB)
const PIECE = 9 * 320 * 1024;        // bytes per PUT of an upload session (Graph: keep each under 4 MB)
const PIECES_MAX = 200;
const UPLOAD_TIMEOUT = 120000;
const UPLOAD_URL_RE = /^https:\/\/outlook\.office(365)?\.com\//;
const SYNCED_WRITE_MS = 60 * 60000;  // 1.13.1: „synced“ of a folder whose round brought nothing is written at most this often
const synced = new Map();            // folder id → its last sync that was not written (this process)

const person = (r) => (r && r.emailAddress ? { name: r.emailAddress.name || '', email: r.emailAddress.address || '' } : null);
const people = (l) => (Array.isArray(l) ? l.map(person).filter(Boolean) : []);

/** A Graph message → mailstore header. */
function headerOf(x) {
  return {
    remoteId: x.id, messageId: x.internetMessageId || null, conv: x.conversationId || null, refs: [],
    date: Date.parse(x.receivedDateTime) || Date.now(), from: person(x.from), to: people(x.toRecipients), cc: people(x.ccRecipients),
    bcc: people(x.bccRecipients), replyTo: people(x.replyTo), subject: x.subject || '', snippet: x.bodyPreview || '',
    unread: x.isRead === false, flagged: !!(x.flag && x.flag.flagStatus === 'flagged'), answered: false, hasAtt: x.hasAttachments === true,
    size: 0, inference: x.inferenceClassification === 'other' ? 'other' : null,
  };
}

/** A Graph message of an event type (@odata.type) → its invite kind, else null. */
function eventKind(x) {
  const t = String((x && x['@odata.type']) || '');
  if (!/eventMessage/i.test(t)) return null;
  if (/Response/i.test(t)) return 'reply';
  if (/Request/i.test(t)) return 'request';
  return /cancel/i.test(String(x.subject || '')) ? 'cancel' : 'request';
}

async function get(gc, a, path, extra) {
  const r = await ms.graph(gc, a, 'GET', path, undefined, extra);
  if (r.status === 404) return null;
  if (r.status >= 400) throw fail('unreachable', { reason: ms.graphError(r) });
  return r.json || {};
}

/**
 * The folders of account `a` (and the roles of the well-known ones). → rows. timeoutMs (1.13.1): per request of a sync;
 * a request without any answer ends the listing (before, each of the six well-known folders waited for its own limit).
 */
async function syncFolders(gc, a, timeoutMs) {
  const roles = new Map();
  const wellKnown = [];
  const extra = timeoutMs ? { timeoutMs } : undefined;
  for (const [wk, role] of Object.entries(WELL_KNOWN)) {
    try {
      const x = await get(gc, a, `/me/mailFolders/${wk}?$select=${FOLDER_SELECT}`, extra);
      if (x && x.id) { roles.set(x.id, role); wellKnown.push(x); }
    } catch (e) { if (e.code === 'auth_failed' || e.code === 'busy' || (e.extra && e.extra.net)) throw e; }
  }
  const found = [];
  // level by level (the shallow ones first, should the mailbox hold more than FOLDERS_MAX), a request at a time (the
  // line has one of Graph's four requests per mailbox — engine.js), children only of folders that have some
  // (childFolderCount). parent: the parent's id at Microsoft (parentFolderId; a display name may hold "/").
  let level = [{ url: `/me/mailFolders?$select=${FOLDER_SELECT}&$top=${FOLDER_PAGE}`, path: '', id: null, count: 0 }];
  let over = 0;          // folders Microsoft counts beyond FOLDERS_MAX (with `unknown`: pages not asked for, more)
  let unknown = false;
  let deep = 0;          // folders below FOLDER_LEVELS
  const full = () => found.length >= FOLDERS_MAX;
  for (let depth = 1; level.length; depth++) {
    const below = [];
    for (const at of level) {
      if (full()) { over += at.count; continue; }
      let next = at.url;
      while (next) {
        const page = await get(gc, a, next, extra);
        if (!page) break;
        for (const x of page.value || []) {
          const kids = Number(x.childFolderCount) > 0 ? Number(x.childFolderCount) : 0;
          if (full()) { over += 1 + kids; continue; }
          const name = line(x.displayName || '') || x.id;
          const p = at.path ? `${at.path}/${name}` : name;
          found.push({ id: x.id, name, path: p, parent: x.parentFolderId || at.id, role: roles.get(x.id) || null, total: x.totalItemCount, unread: x.unreadItemCount });
          if (!kids) continue;
          if (depth < FOLDER_LEVELS) below.push({ url: `/me/mailFolders/${encodeURIComponent(x.id)}/childFolders?$select=${FOLDER_SELECT}&$top=${FOLDER_PAGE}`, path: p, id: x.id, count: kids });
          else deep += kids;
        }
        next = page['@odata.nextLink'] || null;
        if (next && full()) { unknown = true; next = null; }
      }
    }
    level = below;
  }
  // the well-known ones are there even beyond FOLDERS_MAX (IMAP ranks them first, too)
  const seen = new Set(found.map((x) => x.id));
  for (const x of wellKnown) {
    if (seen.has(x.id)) continue;
    const name = line(x.displayName || '') || x.id;
    found.push({ id: x.id, name, path: name, parent: x.parentFolderId || null, role: roles.get(x.id), total: x.totalItemCount, unread: x.unreadItemCount });
  }
  // more than fits: a hint in the log (once per change, not every run), no error. Beyond FOLDERS_MAX it is not clear
  // which folders are gone at Microsoft and which only stay out: the ones known from before stay (with their mail).
  const capped = over > 0 || unknown;
  mailstore.folderHint(gc, a.id, found.length, capped ? `${over}${unknown ? '+' : ''}` : 0, deep);
  const rows = await store.all(gc, 'SELECT * FROM folders WHERE account_id = ?', [a.id]);
  for (const x of found) {
    const have = rows.find((r) => r.remote_id === x.id);
    if (have) {
      // as stored already (the usual folder list) → no write (1.12.1)
      if (have.path === x.path && have.name === x.name && (have.role ?? null) === (x.role ?? null) && have.remote_total === (x.total || 0) && have.remote_unread === (x.unread || 0)) continue;
      await store.run(gc, 'UPDATE folders SET path = ?, name = ?, role = ?, remote_total = ?, remote_unread = ? WHERE id = ?', [x.path, x.name, x.role, x.total || 0, x.unread || 0, have.id]);
    } else {
      await store.add(gc, 'INSERT INTO folders (account_id, path, name, delim, role, remote_id, remote_total, remote_unread) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [a.id, x.path, x.name, '/', x.role, x.id, x.total || 0, x.unread || 0]).catch(() => null);
    }
  }
  const ids = new Set(found.map((x) => x.id));
  for (const r of rows) {
    if (ids.has(r.remote_id) || capped) continue;
    const gone = (await store.all(gc, 'SELECT id FROM messages WHERE folder_id = ?', [r.id])).map((x) => x.id);
    await mailstore.remove(gc, gone);
    await store.run(gc, 'DELETE FROM folders WHERE id = ?', [r.id]);
  }
  // parents by Microsoft's ids (the top folders' parent is the mailbox's root, which is no folder here)
  const now2 = await store.all(gc, 'SELECT id, remote_id, parent_id FROM folders WHERE account_id = ?', [a.id]);
  const byRemote = new Map(now2.map((r) => [r.remote_id, r.id]));
  const parentOf = new Map(found.map((x) => [x.id, x.parent]));
  for (const r of now2) {
    if (!parentOf.has(r.remote_id)) continue;   // known from before, beyond FOLDERS_MAX this time: stays as it is
    const parent = byRemote.get(parentOf.get(r.remote_id)) || null;
    const pid = parent !== r.id ? parent : null;
    if ((r.parent_id || null) !== pid) await store.run(gc, 'UPDATE folders SET parent_id = ? WHERE id = ?', [pid, r.id]);
  }
  return store.all(gc, 'SELECT * FROM folders WHERE account_id = ?', [a.id]);
}

/**
 * One delta run of folder `f` → { created, changed, more }. o: { since, arrival, pages (at most this many pages, default
 * PAGES) } — `more`: the round has pages left (its nextLink is kept for the next run).
 */
async function syncFolder(gc, a, f, o) {
  const now = Date.now();
  const out = { created: [], changed: false };
  let url = f.delta;
  if (!url) {
    const filter = o.since ? `&$filter=${encodeURIComponent(`receivedDateTime ge ${new Date(o.since).toISOString()}`)}` : '';
    url = `/me/mailFolders/${encodeURIComponent(f.remote_id)}/messages/delta?$select=${SELECT}${filter}`;
  }
  const first = !f.synced_at;
  let pages = 0;
  let done = false;
  let touched = false;
  const most = o.pages || PAGES;
  while (url && pages < most) {
    const r = await ms.graph(gc, a, 'GET', url, undefined, { headers: { prefer: `odata.maxpagesize=${PAGE}` }, ...(o.timeoutMs ? { timeoutMs: o.timeoutMs } : {}) });
    if (r.status === 410 || (r.status === 400 && /sync/i.test(ms.graphError(r)))) {
      // the delta token ran out: start over
      await store.run(gc, 'UPDATE folders SET delta = NULL WHERE id = ?', [f.id]);
      f.delta = null;
      return syncFolder(gc, a, f, o);
    }
    if (r.status === 404) throw fail('not_found');
    if (r.status >= 400) throw fail('unreachable', { reason: ms.graphError(r) });
    const j = r.json || {};
    if ((j.value || []).length) touched = true;
    for (const x of j.value || []) {
      if (x['@removed']) {
        const gone = await store.one(gc, 'SELECT id FROM messages WHERE folder_id = ? AND remote_id = ?', [f.id, x.id]);
        if (gone) { await mailstore.remove(gc, [gone.id]); out.changed = true; }
        continue;
      }
      const res = await mailstore.upsert(gc, a, f, headerOf(x), { arrival: o.arrival && !first, now });
      // an invitation (1.2.0): the event follows with the body (invites.fromGraph)
      const ev = eventKind(x);
      if (ev && res.created) await store.run(gc, 'UPDATE messages SET invite = ? WHERE id = ?', [ev, res.id]);
      if (res.created) out.created.push(res.id);
      if (res.changed) out.changed = true;
    }
    pages++;
    if (j['@odata.deltaLink']) { url = j['@odata.deltaLink']; done = true; break; }
    url = j['@odata.nextLink'] || null;
  }
  // 1.13.1: a round that brought nothing (the usual one, per folder every 15 minutes) writes nothing — the deltaLink of
  // before asks for the same changes as the new one, `complete` is as stored; „synced“ is kept in memory (syncedAt)
  // and written once it is older than SYNCED_WRITE_MS. Anything that came or went, a first round, pages left: written.
  // `complete`: without a retention once a delta round is through; with one as older() found it (1.17.2: before, 0 at
  // every sync with a retention)
  const complete = o.since ? (f.complete ? 1 : 0) : (done ? 1 : 0);
  const idle = done && pages === 1 && !touched && /deltatoken/i.test(f.delta || '') && !!f.synced_at && f.complete === complete && now - f.synced_at < SYNCED_WRITE_MS;
  if (idle) synced.set(f.id, now);
  else {
    await store.run(gc, 'UPDATE folders SET delta = ?, synced_at = ?, complete = ? WHERE id = ?', [url, done || f.synced_at ? now : null, complete, f.id]);
    synced.delete(f.id);
  }
  if (out.created.length) out.changed = true;
  out.more = !done && !!url;
  return out;
}

/**
 * The newest `count` messages of folder `f` (the first sync of a posteingang: the list is there at once, the delta round
 * follows in steps — Graph's delta has no order) → { created, changed }.
 */
async function latest(gc, a, f, count, since, timeoutMs) {
  const filter = since ? `&$filter=${encodeURIComponent(`receivedDateTime ge ${new Date(since).toISOString()}`)}` : '';
  const j = await get(gc, a, `/me/mailFolders/${encodeURIComponent(f.remote_id)}/messages?$select=${SELECT}${filter}&$orderby=receivedDateTime desc&$top=${count}`, timeoutMs ? { timeoutMs } : undefined);
  const now = Date.now();
  const created = [];
  for (const x of (j && j.value) || []) {
    const r = await mailstore.upsert(gc, a, f, headerOf(x), { arrival: false, now });
    if (r.created) created.push(r.id);
  }
  return { created, changed: created.length > 0 };
}

/** Older messages of folder `f` than `before` (beyond the retention) → created ids. */
async function older(gc, a, f, before, count) {
  // 1.17.1: below the oldest mail here — a list with a filter or conversations asks below its last row, which can be
  // far newer: Microsoft answered with mails known already, nothing new came and the folder counted as complete
  const low = await store.one(gc, 'SELECT date FROM messages WHERE folder_id = ? ORDER BY date ASC, id ASC LIMIT 1', [f.id]);
  const at = Math.min(before, low ? low.date : before, 8.64e15);
  const filter = encodeURIComponent(`receivedDateTime lt ${new Date(at).toISOString()}`);
  const j = await get(gc, a, `/me/mailFolders/${encodeURIComponent(f.remote_id)}/messages?$select=${SELECT}&$filter=${filter}&$orderby=receivedDateTime desc&$top=${count}`);
  const created = [];
  for (const x of (j && j.value) || []) {
    const r = await mailstore.upsert(gc, a, f, headerOf(x), { arrival: false });
    if (r.created) created.push(r.id);
  }
  if (!created.length) await store.run(gc, 'UPDATE folders SET complete = 1 WHERE id = ?', [f.id]);
  return created;
}

/** Body and attachments of message row `m` → { html, text, attachments, headers } like gc.mail's parsed mail. */
async function message(gc, a, m) {
  const x = await get(gc, a, `/me/messages/${encodeURIComponent(m.remote_id)}?$select=body,internetMessageHeaders,hasAttachments`, { headers: { prefer: 'outlook.body-content-type="html"' } });
  if (!x) throw fail('not_found');
  const headers = {};
  for (const h of x.internetMessageHeaders || []) if (h && h.name) headers[String(h.name).toLowerCase()] = h.value;
  let attachments = [];
  if (x.hasAttachments || /cid:/i.test((x.body && x.body.content) || '')) {
    const list = await get(gc, a, `/me/messages/${encodeURIComponent(m.remote_id)}/attachments?$select=id,name,contentType,size,isInline`);
    attachments = ((list && list.value) || []).filter((t) => t['@odata.type'] !== '#microsoft.graph.itemAttachment' || true).map((t) => ({
      remoteId: t.id, filename: t.name, contentType: t.contentType, size: t.size, inline: t.isInline === true, contentId: t.contentId || null,
    }));
  }
  const html = x.body && x.body.contentType === 'html' ? x.body.content : null;
  const text = x.body && x.body.contentType !== 'html' ? x.body.content : null;
  return { html, text, attachments, headers };
}

/**
 * An attachment into the plugin's media (gc.media.fetch with the token) → { mediaId, bytes, mime, name }. 1.17.3: with
 * a type GateControl takes for Mail (util.storeType — its own, the one of its ending or application/octet-stream);
 * refused all the same (ERR_MEDIA_TYPE: a GateControl with another list) once more as application/octet-stream, then
 * 415 unsupported_type. Before, Graph's contentType went as it was (message/rfc822, text/html, application/json …):
 * ERR_MEDIA_TYPE, a 500 for the attachment and for „In Drive speichern“.
 */
async function download(gc, a, m, att, maxBytes) {
  const p = `/me/messages/${encodeURIComponent(m.remote_id)}/attachments/${encodeURIComponent(att.remote_id)}/$value`;
  const mime = storeType(att.name, att.mime);
  try {
    return await mediaFetch(gc, a, p, { name: att.name, mime, maxBytes, timeoutMs: 60000 });
  } catch (e) {
    if (!(e && e.code === 'ERR_MEDIA_TYPE')) throw e;
    if (mime === OCTET) throw fail('unsupported_type');
  }
  try {
    return await mediaFetch(gc, a, p, { name: att.name, mime: OCTET, maxBytes, timeoutMs: 60000 });
  } catch (e) {
    throw e && e.code === 'ERR_MEDIA_TYPE' ? fail('unsupported_type') : e;
  }
}

/** A Graph file (`path` below v1.0) into the plugin's media with the account's token → gc.media.fetch's answer. */
async function mediaFetch(gc, a, path, opts) {
  let stale = null;
  for (let attempt = 0; ; attempt++) {
    const token = await ms.accessToken(gc, a, attempt > 0, stale);
    stale = token;
    try {
      return await gc.media.fetch(`${ms.GRAPH}${path}`, { headers: { authorization: `Bearer ${token}` }, ...opts });
    } catch (e) {
      // 401: the token once more (renewed — or the one someone else renewed meanwhile), then auth_failed
      if (e && e.code === 'ERR_HTTP' && e.status === 401) { if (attempt === 0) continue; throw Object.assign(fail('auth_failed'), { auth: true }); }
      if (e && e.code === 'ERR_HTTP' && (e.status === 429 || e.status === 503)) throw fail('busy', { retryAfter: 30 });
      if (e && e.code === 'ERR_HTTP' && e.status === 404) throw fail('not_found');
      throw e;
    }
  }
}

// ─── many changes at once ($batch) ──────────────

const BATCH = 20;                    // Graph: at most 20 requests in one batch; it hands Outlook four of them at a time (its limit per mailbox)
const TRIES = 6;                     // throttled this often in a row without one going through: given up
const WAIT_MAX_S = 300;
const timing = { sleep: (ms2) => new Promise((r) => { const t = setTimeout(r, ms2); if (t.unref) t.unref(); }) };

const retryAfterOf = (h) => { const k = Object.keys(h || {}).find((x) => x.toLowerCase() === 'retry-after'); return k ? Number(h[k]) || 0 : 0; };

/**
 * req(item) → { method, path, body? } for each of `items`, in batches, one after the other → { results, error }: per item { ok, json }
 * or { ok: false, code, status, unsure }, null for those not asked because of `error` (the account or the connection). What Microsoft
 * throttles (429) is asked again after Retry-After. Without an answer (the connection, 502 … 504) nobody knows whether it was done:
 * asked again and marked `unsure` — with `once` (a copy: again would make two) it has failed.
 */
async function many(gc, a, items, req, { once = false, halt = () => false } = {}) {
  const results = new Array(items.length).fill(null);
  const unsure = new Set();
  const lost = new Map();
  let todo = items.map((_x, i) => i);
  let size = BATCH;
  let tries = 0;
  const again = (i) => {
    unsure.add(i);
    lost.set(i, (lost.get(i) || 0) + 1);
    if (once || lost.get(i) > 2) { results[i] = { ok: false, code: 'unreachable', unsure: true }; return false; }
    return true;
  };
  while (todo.length) {
    if (halt()) return { results, error: null };
    const now = todo.slice(0, size);
    const rest = todo.slice(size);
    const next = [];
    let wait = 0;
    let through = 0;
    let r = null;
    try {
      r = await ms.graph(gc, a, 'POST', '/$batch', { requests: now.map((i) => { const q = req(items[i]); return { id: String(i), method: q.method, url: q.path, ...(q.body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: q.body } : {}) }; }) });
    } catch (e) {
      if (e && e.code === 'busy') {
        wait = (e.extra && e.extra.retryAfter) || 10;
        for (const i of now) if (e.status === 429 || again(i)) next.push(i);
      } else if (e && e.extra && e.extra.net) {
        wait = 2;
        for (const i of now) if (again(i)) next.push(i);
      } else return { results, error: e };
    }
    if (r) {
      if (r.status >= 400) return { results, error: fail('unreachable', { reason: ms.graphError(r) }) };
      const got = new Map(((r.json && r.json.responses) || []).map((x) => [String(x.id), x]));
      for (const i of now) {
        const x = got.get(String(i));
        const st = x ? Number(x.status) : 0;
        if (st >= 200 && st < 300) { results[i] = { ok: true, json: x.body && typeof x.body === 'object' ? x.body : null }; through++; } else if (st === 401) return { results, error: Object.assign(fail('auth_failed'), { auth: true }) };
        else if (st === 429) { next.push(i); wait = Math.max(wait, retryAfterOf(x.headers) || 10); } else if (!st || st === 502 || st === 503 || st === 504) { if (again(i)) { next.push(i); wait = Math.max(wait, retryAfterOf(x && x.headers) || 2); } } else {
          results[i] = { ok: false, status: st, code: st === 404 ? 'not_found' : 'unreachable', reason: ms.graphError({ status: st, json: x.body }), unsure: unsure.has(i) };
          through++;
        }
      }
    }
    tries = through ? 0 : tries + 1;
    todo = [...next, ...rest];
    if (!next.length) continue;
    if (wait > WAIT_MAX_S || tries >= TRIES) return { results, error: fail('busy', { retryAfter: wait }) };
    size = Math.max(4, Math.floor(size / 2));
    await timing.sleep(wait * 1000);
  }
  return { results, error: null };
}

const at = (m) => `/me/messages/${encodeURIComponent(m.remote_id)}`;

/** Change `body` of message rows → { results, error } (a mail that is gone: fine). */
async function patchMany(gc, a, rows, body, o) {
  const r = await many(gc, a, rows, (m) => ({ method: 'PATCH', path: at(m), body }), o);
  r.results = r.results.map((x) => (x && x.status === 404 ? { ok: true, json: null } : x));
  return r;
}

/**
 * Move rows ({ remote_id, message_id }) to folder row `to` → { results, error }, each ok one with its new Graph id (`id`). A move whose
 * answer was lost and that finds nothing to move any more was done: the mail is looked for in `to` by its Message-ID.
 */
async function moveMany(gc, a, rows, to, o) {
  const r = await many(gc, a, rows, (m) => ({ method: 'POST', path: `${at(m)}/move`, body: { destinationId: to.remote_id } }), o);
  for (let i = 0; i < rows.length; i++) {
    const x = r.results[i];
    if (!x) continue;
    if (x.ok) { x.id = (x.json && x.json.id) || null; continue; }
    if (!x.unsure || x.status !== 404 || !rows[i].message_id) continue;
    const mid = `<${String(rows[i].message_id).replace(/^<|>$/g, '')}>`.replace(/'/g, "''");
    const f = await get(gc, a, `/me/mailFolders/${encodeURIComponent(to.remote_id)}/messages?$filter=${encodeURIComponent(`internetMessageId eq '${mid}'`)}&$select=id&$top=2`).catch(() => null);
    if (f && Array.isArray(f.value) && f.value.length === 1) r.results[i] = { ok: true, json: null, id: f.value[0].id };
  }
  return r;
}

/** 1.13.0: copy rows into folder row `to` → { results, error }, each ok one with the copy's Graph id (`id`); never asked twice. */
async function copyMany(gc, a, rows, to, o) {
  const r = await many(gc, a, rows, (m) => ({ method: 'POST', path: `${at(m)}/copy`, body: { destinationId: to.remote_id } }), { ...o, once: true });
  for (const x of r.results) if (x && x.ok) x.id = (x.json && x.json.id) || null;
  return r;
}

async function destroyMany(gc, a, rows, o) {
  const r = await many(gc, a, rows, (m) => ({ method: 'DELETE', path: at(m) }), o);
  r.results = r.results.map((x) => (x && x.status === 404 ? { ok: true, json: null } : x));
  return r;
}

/** Search the mailbox (beyond the retention) → Graph messages (≤ 25). */
async function search(gc, a, q) {
  const j = await get(gc, a, `/me/messages?$select=${SELECT},parentFolderId&$search=${encodeURIComponent(`"${String(q).replace(/"/g, '')}"`)}&$top=25`);
  return (j && j.value) || [];
}

const recip = (l) => (l || []).map((p) => ({ emailAddress: { address: p.email, ...(p.name ? { name: p.name } : {}) } }));

/** Can this GateControl send media files as a request body (gc.http.fetch bodyMedia, ≥ 1.217.0)? */
const canAttach = (gc) => !!(gc && gc.http && typeof gc.http.MEDIA_BASE64 === 'string');

/** Does a draft with `mode` on `original` go out as Graph's own reply / forward of account `a`? */
const ownReply = (a, mode, original) => !!(mode && original && original.remote_id && original.account_id === a.id);

/** The start of the first range Graph still expects (nextExpectedRanges: ['2097152-'] …) → a number or null. */
function nextStart(j) {
  const r = j && (j.nextExpectedRanges || j.NextExpectedRanges);
  const m = Array.isArray(r) && r.length ? /^(\d+)/.exec(String(r[0])) : null;
  return m ? Number(m[1]) : null;
}

/** File `f` ({ mediaId, filename, contentType }) onto Graph message `id` — streamed by GateControl. */
async function attach(gc, a, id, f) {
  const info = await gc.media.info(f.mediaId);
  if (!info) throw fail('not_found', { field: 'attachments' });
  const name = f.filename || info.name || 'Datei';
  const contentType = f.contentType || info.mime || 'application/octet-stream';
  const base = `/me/messages/${encodeURIComponent(id)}/attachments`;
  if (info.bytes < SMALL_MAX) {
    const r = await ms.graph(gc, a, 'POST', base, { '@odata.type': '#microsoft.graph.fileAttachment', name, contentType, contentBytes: gc.http.MEDIA_BASE64 },
      { bodyMedia: { mediaId: f.mediaId }, timeoutMs: UPLOAD_TIMEOUT });
    if (r.status >= 400) throw fail(r.status === 413 ? 'too_large' : 'unreachable', { reason: ms.graphError(r) });
    return;
  }
  const s = await ms.graph(gc, a, 'POST', `${base}/createUploadSession`, { AttachmentItem: { attachmentType: 'file', name, size: info.bytes, contentType } });
  const url = s.json && s.json.uploadUrl;
  if (s.status >= 400 || typeof url !== 'string' || !UPLOAD_URL_RE.test(url)) throw fail(s.status === 413 ? 'too_large' : 'unreachable', { reason: ms.graphError(s) });
  let start = nextStart(s.json) || 0;
  for (let i = 0; i < PIECES_MAX && start < info.bytes; i++) {
    const end = Math.min(info.bytes, start + PIECE) - 1;
    let r;
    try {
      // the upload URL carries its own authorization: no Bearer token here
      r = await gc.http.fetch(url, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, bodyMedia: { mediaId: f.mediaId, start, end }, timeoutMs: UPLOAD_TIMEOUT });
    } catch (e) {
      throw fail('unreachable', { reason: (e && e.code) || 'network' });
    }
    if (r.status === 201) return;
    if (r.status === 429 || r.status === 503) throw fail('busy', { retryAfter: Number((r.headers || {})['retry-after']) || 30 });
    if (r.status !== 200) throw fail('unreachable', { reason: `upload_${r.status}` });
    let j = null;
    try { j = typeof r.body === 'string' ? JSON.parse(r.body || '{}') : r.body; } catch { j = null; }
    const next = nextStart(j);
    if (next == null) return; // nothing more expected
    start = next > start ? next : end + 1;
  }
  if (start < info.bytes) throw fail('unreachable', { reason: 'upload_incomplete' });
}

/**
 * Graph's own forward carries every attachment of the original: the ones the person took out of the draft go again.
 * keep: [{ name, size }] of the original's attachments that stay.
 */
async function pruneForward(gc, a, id, keep) {
  const j = await get(gc, a, `/me/messages/${encodeURIComponent(id)}/attachments?$select=id,name,size,isInline`);
  const left = [...keep];
  for (const t of (j && j.value) || []) {
    if (t.isInline) continue;
    let i = left.findIndex((k) => k.name === t.name && Number(k.size) === Number(t.size));
    if (i < 0) i = left.findIndex((k) => k.name === t.name);
    if (i >= 0) { left.splice(i, 1); continue; }
    const r = await ms.graph(gc, a, 'DELETE', `/me/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(t.id)}`);
    if (r.status >= 400 && r.status !== 404) throw fail('unreachable', { reason: ms.graphError(r) });
  }
}

/** A Graph draft that did not go out is removed again (best effort). */
async function discard(gc, a, id) {
  try { await ms.graph(gc, a, 'DELETE', `/me/messages/${encodeURIComponent(id)}`); } catch { /* stays in Entwürfe */ }
}

/**
 * Send a draft through Graph: an answer or forward of a Graph message of this account as Graph's own reply (threading,
 * the forwarded attachments stay — those taken out go), anything else as a new message. d.files: [{ mediaId, filename,
 * contentType }] go along as attachments (GateControl ≥ 1.217.0, `canAttach`); d.keep: the original's attachments that
 * stay in a forward (null: all). Without files and own reply: one sendMail.
 */
async function send(gc, a, d, original) {
  const message = { subject: d.subject, body: { contentType: 'HTML', content: d.html }, toRecipients: recip(d.to), ccRecipients: recip(d.cc), bccRecipients: recip(d.bcc) };
  const files = canAttach(gc) ? (d.files || []) : [];
  const own = ownReply(a, d.mode, original);
  if (!own && !files.length) {
    const r = await ms.graph(gc, a, 'POST', '/me/sendMail', { message, saveToSentItems: true });
    if (r.status >= 400) throw fail(r.status === 400 ? 'invalid' : 'unreachable', { reason: ms.graphError(r) });
    return { messageId: null };
  }
  let id;
  if (own) {
    const action = d.mode === 'forward' ? 'createForward' : d.mode === 'replyAll' ? 'createReplyAll' : 'createReply';
    const c = await ms.graph(gc, a, 'POST', `/me/messages/${encodeURIComponent(original.remote_id)}/${action}`, {});
    if (c.status >= 400 || !c.json || !c.json.id) throw fail('unreachable', { reason: ms.graphError(c) });
    id = c.json.id;
  } else {
    const c = await ms.graph(gc, a, 'POST', '/me/messages', message);
    if (c.status >= 400 || !c.json || !c.json.id) throw fail(c.status === 400 ? 'invalid' : 'unreachable', { reason: ms.graphError(c) });
    id = c.json.id;
  }
  try {
    if (own) {
      const u = await ms.graph(gc, a, 'PATCH', `/me/messages/${encodeURIComponent(id)}`, message);
      if (u.status >= 400) throw fail('unreachable', { reason: ms.graphError(u) });
      if (d.mode === 'forward' && Array.isArray(d.keep)) await pruneForward(gc, a, id, d.keep);
    }
    for (const f of files) await attach(gc, a, id, f);
  } catch (e) {
    await discard(gc, a, id);
    throw e;
  }
  const s = await ms.graph(gc, a, 'POST', `/me/messages/${encodeURIComponent(id)}/send`, {});
  if (s.status >= 400) {
    await discard(gc, a, id);
    throw fail('unreachable', { reason: ms.graphError(s) });
  }
  return { messageId: null };
}

/** GET /me → { email, name } of a freshly signed-in account. */
/**
 * The account's picture: the metadata of the 96×96 one, else of the original (Microsoft 365 / outlook.com) → { path,
 * mime, etag } | null (404: none — many Microsoft 365 accounts have none).
 */
async function photo(gc, a) {
  for (const path of ['/me/photos/96x96', '/me/photo']) {
    const x = await get(gc, a, path);
    if (!x) continue;
    return { path: `${path}/$value`, mime: String(x['@odata.mediaContentType'] || 'image/jpeg').toLowerCase(), etag: x['@odata.mediaEtag'] ? String(x['@odata.mediaEtag']).slice(0, 200) : null };
  }
  return null;
}

async function me(gc, a) {
  const x = await get(gc, a, '/me?$select=displayName,mail,userPrincipalName');
  return { email: String((x && (x.mail || x.userPrincipalName)) || '').toLowerCase(), name: (x && x.displayName) || '' };
}

/** 1.13.1: the last sync of folder `id` this process did not write (0: none). */
const syncedAt = (id) => synced.get(id) || 0;

module.exports = { syncedAt, forgetSynced: () => synced.clear(), eventKind, syncFolders, syncFolder, latest, older, message, download, mediaFetch, photo, timing, patchMany, moveMany, copyMany, destroyMany, search, send, me, headerOf, canAttach, ownReply, WELL_KNOWN, SMALL_MAX, PIECE };
