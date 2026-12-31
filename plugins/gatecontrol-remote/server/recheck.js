'use strict';

// 1.13: what runs ends when it would not be allowed any more (gc.remote version 13, docs "Access withdrawn" of GateControl).
//
// GateControl itself ends the sessions of a person, a login, an app token or a VPN device that lost its access. What this
// plugin decides — rights, shares, devices, groups, "Ohne Code", the SSH share of a Linux agent — it checks here again:
// after every change (admin.js, api.js, assistant.js, hook groupsChanged) and once per background run. Nobody can ask for
// it from outside: it only runs behind requests that passed the plugin's own checks, and it only ever takes away.
//
// A session is measured by what allowed it (tickets.basis), never by more:
//   right  the right of the protocol and the access of the device          (connect.open)
//   open   the same, and "Ohne Code" still on and not locked                (api.connectHost)
//   code   a person at the device allowed this very request: neither the access list nor "Ohne Code" matter, only that the
//          helper may still ask at all (support.mayAsk)                     (support.connectRequest, screens, firewall rules)
//   app    the old app API                                                  (facade.js)
//   gateway  the terminal of a gateway, opened here (1.13.1, version 14): who may use it (gateways.js) — the ticket is the
//          core's, which watches its own switches („Gateways im Fernzugriff freigeben“, the gateway, the key) itself
// Things that pass by themselves (offline, maintenance, limits) end nothing. When something cannot be read — the groups of
// GateControl, the database —, nothing ends either: the next run looks again.
//
// 1.14 (gc.remote version 15): the files of an SSH device (files.js). A ticket made with more than the person has now — the
// main switch off, the right gone, „Lesen und ändern“ → „Nur lesen“, sudo gone, the device no longer one with files (in the
// browser; since 1.16 in an app, where „Im Browser verbinden“ does not count), a new address or login of it — loses them at once with every transfer; a
// terminal beside them goes on.
//
// Not here: mstsc connections of the apps to devices made by hand do not run through GateControl.

const crypto = require('node:crypto');
const store = require('./store');
const devices = require('./devices');
const rights = require('./rights');
const files = require('./files');
const config = require('./config');

// a ticket can connect for 8 hours after it was opened (GateControl); what is open longer keeps its row
const TICKET_MS = 8 * 3600000 + 15 * 60000;
const WAIT_MS = 5 * 60000;
const REVOKED = 'access_revoked';
const BLOCKED = 'device_blocked';

const support = () => require('./support');

/** The arguments of gc.remote.end; the reason only for a GateControl that takes it, and only one the page can explain. */
function endArgs(gc, x, reason) {
  return gc.remote.version >= 13 && (reason === REVOKED || reason === BLOCKED) ? { ...x, reason } : x;
}

async function end(gc, t, reason) {
  const via = t.basis === 'gateway' ? gc.remote.gatewaySsh : gc.remote;
  try {
    const r = await via.end(endArgs(gc, { ref: t.ref }, reason));
    return r && (r.ended === true || r.ended > 0) ? 1 : 0;
  } catch (e) {
    gc.log.warn('session not ended', (e && e.code) || 'error');
    return -1;
  }
}

/** What the checks read, once per run. `strict`: unknown groups throw instead of counting as none. */
function reader(gc) {
  let list = null;
  let lists = null;
  let cfg = null;
  const users = new Map();
  return {
    async device(id) { if (!list) list = new Map((await devices.all(gc, { gateways: true })).map((d) => [d.id, d])); return list.get(id) || null; },
    async access(id) { if (!lists) lists = await devices.accessLists(gc); return lists.get(id) || devices.emptyAccess(); },
    async cfg() { if (!cfg) cfg = await config.load(gc, { strict: true }); return cfg; },
    async user(id) { if (!users.has(id)) users.set(id, (await gc.users.get(id)) || null); return users.get(id); },
  };
}

async function mayUse(gc, read, user, d, o = {}) {
  return rights.mayUse(gc, user, d, await read.access(d.id), { ...o, strict: true });
}

async function mayAsk(gc, read, user, d) {
  const r = await rights.of(gc, user, { strict: true });
  return r.support || mayUse(gc, read, user, d, { rights: r });
}

/** Why may this ticket not go on? → null | access_revoked | device_blocked */
async function whyTicket(gc, read, t) {
  // an older GateControl lets no plugin end a ticket of the core
  if (t.basis === 'gateway' && !(gc.remote.version >= 14)) return null;
  const d = await read.device(t.device_id);
  if (!d || !d.enabled) return BLOCKED;
  // opened in the browser, and „Im Browser verbinden“ is off now; an app's terminal needs no such switch
  if (t.via === 'browser' && t.basis !== 'gateway' && !d.config.browser_enabled) return REVOKED;
  const user = await read.user(t.user_id);
  if (!user) return REVOKED;
  if (d.kind === 'host' && (t.basis === 'open' || t.basis === 'code')) {
    if (!d.host.registered) return REVOKED;
    // SSH of a Linux device: still shared, and still the account the session runs in
    if (t.ssh_user && (!devices.sshOffered(d) || d.host.sshUser !== t.ssh_user)) return REVOKED;
  }
  if (t.basis === 'gateway') return (await require('./gateways').mayUse(gc, user, d, await read.access(d.id), { share: true, strict: true })) ? null : REVOKED;
  if (t.basis === 'code') return (await mayAsk(gc, read, user, d)) ? null : REVOKED;
  if (t.basis === 'open' && devices.connectMode(d) !== 'open') return REVOKED;
  if (t.basis === 'app' && t.token_id == null) {
    // the token is not known: a device shared with tokens only cannot be judged
    const a = await read.access(d.id);
    if (!a.users.length && !a.groups.length && a.tokens.length) return null;
  }
  return (await mayUse(gc, read, user, d, { tokenId: t.token_id })) ? null : REVOKED;
}

/** A ticket that may go on, but not with the files it was made with → true */
async function withoutFiles(gc, read, t) {
  if (!t.files) return false;
  // the device: still one to open files at, and still the address and login they were opened with. (A gateway is the core's.)
  if (t.basis !== 'gateway') {
    const d = await read.device(t.device_id);
    if (!files.fits(gc, d, t.via === 'app' ? 'app' : 'browser') || d.way !== t.way) return true;
  }
  const user = await read.user(t.user_id);
  if (!user) return true;
  const cfg = await read.cfg();
  return files.less(t, files.allowed(gc, cfg, await rights.of(gc, user, { strict: true })));
}

const FILES = 'files';
const judge = async (gc, read, t) => (await whyTicket(gc, read, t)) || ((await withoutFiles(gc, read, t)) ? FILES : null);

/** End what judge() found: the ticket, or only its files. A row stays when GateControl did not answer. */
async function stopTicket(gc, t, why) {
  if (why !== FILES || t.files_only) {
    if (await end(gc, t, why === FILES ? REVOKED : why) >= 0) await store.run(gc, 'DELETE FROM tickets WHERE ref = ?', [t.ref]);
    return;
  }
  // GateControl takes the files of this person at this device (a page with only files goes with them)
  try {
    if (t.basis === 'gateway') await gc.remote.gatewaySsh.end({ ref: t.ref, files: true, reason: REVOKED });
    else await gc.remote.end({ files: true, user: t.user_id, target: 'dev-' + t.device_id, reason: REVOKED });
  } catch (e) { gc.log.warn('files not ended', (e && e.code) || 'error'); return; }
  await store.run(gc, 'UPDATE tickets SET files = NULL, files_sudo = 0 WHERE ref = ?', [t.ref]);
  t.files = null;
}

/** A request the device was asked for (waiting, or allowed and not used up; a screen: while it runs). */
async function whyRequest(gc, read, r) {
  const d = await read.device(r.device_id);
  if (!d || !d.enabled) return BLOCKED;
  if (!d.host || !d.host.registered) return REVOKED;
  if (r.kind === 'screen' && !devices.screenOffered(d)) return REVOKED;
  // the app can no longer be operated. (The person's "Nur ansehen" comes over the relay, the request is "view" then.)
  // GateControl offers a plugin no way down to view, so the session ends; a new request may watch.
  if (r.kind === 'screen' && r.state === 'allowed' && r.mode === 'control' && !devices.screenCanControl(gc, d)) return REVOKED;
  const user = await read.user(r.helper_user_id);
  return user && (await mayAsk(gc, read, user, d)) ? null : REVOKED;
}

/** A firewall rule: the desktop session of a helper on a PC or Linux device. */
async function whyRule(gc, read, f) {
  const d = await read.device(f.device_id);
  if (!d || !d.enabled) return BLOCKED;
  if (!d.host || !d.host.registered) return REVOKED;
  if (f.helper_user_id == null) return null;
  const user = await read.user(f.helper_user_id);
  if (!user) return REVOKED;
  if (f.request_id) return (await mayAsk(gc, read, user, d)) ? null : REVOKED;
  if (devices.connectMode(d) !== 'open') return REVOKED;
  // a desktop: measured by its own protocol too — SSH that the owner shares later makes the device an SSH device, but not this session
  const desktop = { ...d, protocol: devices.isLinux(d) && d.host.desktop ? d.host.desktop.protocol : 'rdp' };
  const o = { tokenId: f.helper_token_id };
  return (await mayUse(gc, read, user, desktop, o)) || (await mayUse(gc, read, user, d, o)) ? null : REVOKED;
}

/** Remember a ticket of gc.remote.session. */
async function add(gc, { ref, deviceId, userId, basis, sshUser = null, tokenId = null, files: area = null, filesOnly = false, via = null, way = 0 }, now = Date.now()) {
  const row = { ref, device_id: deviceId, user_id: userId, basis, ssh_user: sshUser, token_id: tokenId, created_at: now, files: area ? area.mode : null, files_sudo: area && area.sudo ? 1 : 0, files_only: filesOnly ? 1 : 0, via, way };
  await store.run(gc, 'INSERT OR REPLACE INTO tickets (ref, device_id, user_id, basis, ssh_user, token_id, created_at, files, files_sudo, files_only, via, way) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [ref, deviceId, userId, basis, sshUser, tokenId, now, row.files, row.files_sudo, row.files_only, via, way]);
  return row;
}

/**
 * A ticket that was just made: is it still allowed? (Something may have changed while GateControl made it — a run in between
 * could not know it yet.) → null, or why it was ended again.
 */
async function admit(gc, row) {
  let why = null;
  try { why = await judge(gc, reader(gc), row); } catch { return null; }
  if (!why) return null;
  if (why === FILES && !row.files_only) { await stopTicket(gc, row, why); return null; }
  await end(gc, row, why === FILES ? REVOKED : why);
  await store.run(gc, 'DELETE FROM tickets WHERE ref = ?', [row.ref]);
  return why;
}

/** The old app API: GateControl makes the ticket itself after the answer — its session names it (started). */
async function expect(gc, { deviceId, userId, tokenId }) {
  await add(gc, { ref: 'wait:' + crypto.randomBytes(12).toString('base64url'), deviceId, userId, basis: 'app', tokenId });
}

/** GateControl's event start of a session whose ticket this plugin did not make. */
async function started(gc, ev, deviceId, now = Date.now()) {
  if (!deviceId || typeof ev.ref !== 'string' || !Number.isSafeInteger(ev.userId) || ev.protocol === 'screen') return;
  const id = await store.tx(gc, async () => {
    if (await store.one(gc, 'SELECT ref FROM tickets WHERE ref = ?', [ev.ref])) return null;
    const w = await store.one(gc, "SELECT ref, token_id FROM tickets WHERE ref LIKE 'wait:%' AND device_id = ? AND user_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1", [deviceId, ev.userId, now - WAIT_MS]);
    if (w) await store.run(gc, 'DELETE FROM tickets WHERE ref = ?', [w.ref]);
    // a firewall rule has its own check
    if (!w && await store.one(gc, 'SELECT session_key FROM firewall WHERE ref = ?', [ev.ref])) return null;
    return add(gc, { ref: ev.ref, deviceId, userId: ev.userId, basis: 'app', tokenId: w ? w.token_id : null }, now);
  });
  if (id) await admit(gc, id);
}

/** Each row for itself: what cannot be judged now stays. */
async function each(gc, rows, why, stop) {
  let n = 0;
  for (const row of rows) {
    try {
      const reason = await why(row);
      if (reason) { await stop(row, reason); n++; }
    } catch (e) { gc.log.warn('session not checked', (e && (e.code || e.message)) || 'error'); }
  }
  return n;
}

/**
 * Check what runs (o.userId / o.deviceId: only theirs) and end what is no longer allowed → how many. Never throws: the
 * change it follows is done.
 */
async function run(gc, o = {}, now = Date.now()) {
  try {
    if (!gc.remote) return 0;
    const only = (user, device = 'device_id') => {
      const w = [];
      const p = [];
      if (o.userId != null) { w.push(`${user} = ?`); p.push(o.userId); }
      if (o.deviceId != null) { w.push(`${device} = ?`); p.push(o.deviceId); }
      return { sql: w.map((x) => ' AND ' + x).join(''), p };
    };
    const [a, b] = [only('user_id'), only('helper_user_id')];
    const tickets = await store.all(gc, "SELECT * FROM tickets WHERE ref NOT LIKE 'wait:%'" + a.sql, a.p);
    const requests = await store.all(gc, "SELECT * FROM requests WHERE state IN ('waiting', 'allowed') AND (connected_at IS NULL OR screen_ref IS NOT NULL)" + b.sql, b.p);
    const rules = await store.all(gc, "SELECT * FROM firewall WHERE state != 'closed'" + b.sql, b.p);
    if (!tickets.length && !requests.length && !rules.length) return 0;
    const read = reader(gc);
    let n = await each(gc, tickets, (t) => judge(gc, read, t), (t, why) => stopTicket(gc, t, why));
    n += await each(gc, requests, (r) => whyRequest(gc, read, r), async (r, why) => support().revoke(gc, r, why, now));
    n += await each(gc, rules, (f) => whyRule(gc, read, f), async (f, why) => support().close(gc, f.session_key, why, now));
    if (n) gc.log.info('sessions no longer allowed ended', n);
    return n;
  } catch (e) {
    gc.log.warn('recheck failed', (e && (e.code || e.message)) || 'error');
    return 0;
  }
}

/** Rows of tickets that are over: too old to connect again and nothing open through them. */
async function sweep(gc, now = Date.now()) {
  await store.run(gc, "DELETE FROM tickets WHERE ref LIKE 'wait:%' AND created_at < ?", [now - WAIT_MS]);
  await store.run(gc, "DELETE FROM tickets WHERE created_at < ? AND ref NOT IN (SELECT ref FROM sessions WHERE status = 'active' AND ref IS NOT NULL)", [now - TICKET_MS]);
  // a screen whose end nobody told (the plugin was stopped)
  await store.run(gc, "UPDATE requests SET state = 'ended' WHERE state = 'allowed' AND screen_ref IS NOT NULL AND decided_at < ? AND screen_ref NOT IN (SELECT ref FROM sessions WHERE status = 'active' AND ref IS NOT NULL)", [now - TICKET_MS]);
}

module.exports = { run, add, admit, expect, started, sweep, endArgs, REVOKED, BLOCKED };
