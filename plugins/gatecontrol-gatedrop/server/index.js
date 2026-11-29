'use strict';

// gatecontrol-gatedrop — "GateDrop": sharing like Quick Share through one's own GateControl server.
// Files (1–20 per send, ≤ 2 GB each), a text (≤ 20 000 characters) or a link go to
//   people        as a message of the sender in the Messenger (service send_file; without it a push),
//   own devices   directly on the same Wi-Fi when possible (contract C: tickets, keys, candidates brokered
//                 here, the bytes never pass the server), otherwise through the server (push + download),
//   others' devices  the same, for devices whose owner opened them for everyone (GET/PUT device, since 1.2.0),
//   NAS folders   through the Synology plugin (services list_drop_folders, save_file),
//   own Drive     through the Drive plugin (services list_areas, save_file; since 1.3.0),
//   outsiders     as a public link of GateControl (gc.publicLinks: expiry, optional PIN).
// Received files stay on the server as long as an administrator set (retention.js, default 7 days; since 1.5.0 shorter
// once picked up). Links and NAS: administrators and Familie's
// parents (service family_roles); people and own devices: every account, never a kiosk device.
//
//   app API   /api/v1/client/plugins/gatecontrol-gatedrop/api/…   (the device token's owner, user.device)
//   portal    /api/v1/portal/plugins/gatecontrol-gatedrop/api/…   (the same routes; also under portal/…)
//     GET targets · GET/PUT device · PUT presence · POST sends · GET sends/<id> · POST sends/<id>/items · POST sends/<id>/opened
//     GET transfers/<id> · POST transfers/<id>/result · GET pending · GET inbox?kind= · GET items/<mediaId>
//     DELETE links/<token>
//   admin     admin/overview · admin/sends · DELETE admin/sends/<id> · PUT admin/retention · GET/POST admin/cleanup
//             (administrators in the admin UI only, since 1.5.0 the list of sends and the retention)
// The full contract (bodies, answers, codes, pushes) is in README.md "App-API".
//
// Needs GateControl ≥ 1.193.0 (media up to 2 GB, gc.devices, gc.notify devices/silent, gc.media.handOver,
// gc.publicLinks).

const ui = require('./ui');
const store = require('./store');
const people = require('./people');
const presence = require('./presence');
const access = require('./access');
const sends = require('./sends');
const transfers = require('./transfers');
const admin = require('./admin');
const jobs = require('./jobs');
const bg = require('./bg');
const net = require('./net');
const retention = require('./retention');
const seen = require('./seen');
const scanq = require('./scanq');
const { t } = require('./text');
const { STATUS, fail, isKnown, iso, DEVICE_RE } = require('./util');

const ID = 'gatecontrol-gatedrop';

function errorResponse(e, lang) {
  const code = isKnown(e) ? e.code : 'internal';
  // since 1.4.0 the virus scan's refusals name the file (`name`) or carry its state (`scan`)
  const x = isKnown(e) && e.extra ? e.extra : null;
  return { status: STATUS[code], json: { ok: false, code, error: t(lang, 'error.' + code), ...(x && x.name ? { name: x.name } : {}), ...(x && x.scan ? { scan: x.scan } : {}) } };
}

/** A person who may share: a signed-in portal viewer or an app user — never a kiosk device, never the admin UI. */
function refusal(user) {
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) return 'forbidden';
  if (user.portal !== true && user.app !== true) return 'forbidden';
  if (user.kiosk === true) return 'forbidden';
  if (user.loggedIn !== true) return 'login_required';
  return null;
}

const isHousehold = (user) => !!user && user.household === true && user.app === true && Number.isSafeInteger(user.id) && user.id > 0;

/** What a household device may call: receive only (its device, presence, what waits, its inbox, files, transfers). */
function householdRoute(m, seg) {
  const [a, , c] = seg;
  const n = seg.length;
  if (m === 'GET') return (n === 1 && ['device', 'pending', 'inbox'].includes(a)) || (n === 2 && (a === 'items' || a === 'transfers'));
  if (m === 'PUT' || m === 'POST') {
    return (n === 1 && a === 'presence') || (n === 3 && a === 'transfers' && c === 'result') || (n === 3 && a === 'sends' && c === 'opened');
  }
  return false;
}

async function context(gc, user, lang, now) {
  const users = await people.users(gc);
  const u = users.get(user.id);
  const deviceId = user.app === true && user.device && typeof user.device.id === 'string' && DEVICE_RE.test(user.device.id) ? user.device.id : null;
  return {
    gc, viewer: user.id, user: u || { id: user.id, name: user.name || null, role: user.role }, deviceId, deviceName: null,
    lang: lang === 'en' ? 'en' : 'de', now, portal: user.app !== true, users,
  };
}

/** GET targets — what this person can send to right now (see README). */
async function targets(ctx) {
  const { gc } = ctx;
  const share = await people.canShare(gc, ctx.user, ctx.now);
  const kiosk = await people.kioskIds(gc);
  const list = [...ctx.users.values()].filter((u) => u.id !== ctx.viewer && !kiosk.has(u.id))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'))
    .map((u) => ({ id: u.id, name: u.name, avatar: u.avatarUrl || null, initials: u.initials || null, colorHex: u.colorHex || null, kind: 'user' }));
  const r = await people.roles(gc, ctx.now);
  if (r && [...r.parents, ...r.children].includes(ctx.viewer)) list.unshift({ id: 'family', name: t(ctx.lang, 'family'), avatar: null, initials: null, colorHex: null, kind: 'family' });
  const me = ctx.deviceId ? await presence.get(gc, ctx.deviceId, ctx.viewer, ctx.now) : null;
  const devices = [];
  // since 1.5.0 only app installations that use GateDrop (seen.js): an app without it would never fetch a send; since
  // 1.6.0 also only an app whose platform has GateDrop (people.hasGateDrop) — never the Linux agent, a gateway or a script
  const known = await seen.of(gc, ctx.viewer);
  for (const d of await people.devicesOf(gc, ctx.viewer)) {
    if (d.id === ctx.deviceId || !known.has(d.id) || !people.hasGateDrop(d)) continue;
    const p = await presence.plan(gc, me, d, ctx.viewer, ctx.now);
    devices.push({ id: d.id, name: d.name, platform: d.platform, online: d.online, direct: p.direct === true, ...(p.direct ? { mode: p.mode } : {}) });
  }
  // other people's devices that are open for everyone (their owner's GET/PUT device)
  const peopleDevices = [];
  for (const d of await access.openDevices(gc, ctx.viewer, ctx.users, kiosk)) {
    if (!people.hasGateDrop(d)) continue; // since 1.6.0: only apps with GateDrop (as for one's own)
    const p = await presence.plan(gc, me, d, d.owner.id, ctx.now);
    peopleDevices.push({ id: d.id, name: d.name, platform: d.platform, online: d.online, direct: p.direct === true, ...(p.direct ? { mode: p.mode } : {}), owner: d.owner });
  }
  const nas = share ? await people.folders(gc, ctx.now) : [];
  const enabled = await people.linksEnabled(gc, ctx.viewer, ctx.now);
  let usage = null;
  try { usage = await gc.media.usage(); } catch { usage = null; }
  const keep = await retention.get(gc);
  return {
    me: { id: ctx.viewer, name: ctx.user.name, canLink: share, canNas: share, deviceId: ctx.deviceId, receiveFrom: ctx.deviceId ? await access.modeOf(gc, ctx.deviceId, ctx.viewer) : null },
    people: list, devices, peopleDevices, nas, links: { enabled },
    drive: await people.drive(gc, ctx.viewer, ctx.now),
    messenger: await people.available(gc, people.MESSENGER, 'send_file'),
    limits: {
      maxItems: sends.LIMITS.items, maxBytes: usage ? usage.maxBytes : sends.LIMITS.maxBytes, types: usage ? usage.types : [], textMax: sends.LIMITS.textMax,
      noteMax: sends.LIMITS.noteMax, retentionDays: keep.unpickedDays, linkExpires: ['1h', '1d', '7d', 'once'],
      // since 1.5.0: the administrator's retention — days after the pick-up (0 = at once) and for what is not picked up
      retention: { afterPickupDays: keep.afterDays, unpickedDays: keep.unpickedDays },
      directPort: net.DEFAULT_PORT, presenceEveryS: presence.REPORT_EVERY_S, ticketS: transfers.TICKET_MS / 1000,
    },
    storage: usage ? { bytes: usage.bytes, quota: usage.quota } : null,
    serverTime: iso(ctx.now),
  };
}

const ok = (body) => ({ status: 200, json: { ok: true, ...body } });

/** The admin page's routes (admin.js; the caller checked the administrator). */
async function adminRoute(gc, req, seg, now) {
  const m = String(req.method || 'GET').toUpperCase();
  const [, a, b] = seg;
  if (a === 'overview' && seg.length === 2 && m === 'GET') return ok(await admin.overview(gc, req.user, now));
  if (a === 'sends' && seg.length === 2 && m === 'GET') return ok(await admin.list(gc, req.query, now));
  if (a === 'sends' && seg.length === 3 && m === 'DELETE') return ok(await admin.removeOne(gc, b, now));
  if (a === 'retention' && seg.length === 2 && (m === 'PUT' || m === 'POST')) return ok({ retention: await retention.set(gc, req.body, now) });
  if (a === 'cleanup' && seg.length === 2 && m === 'GET') return ok(await admin.cleanupInfo(gc, req.query, now));
  if (a === 'cleanup' && seg.length === 2 && m === 'POST') return ok(await admin.cleanup(gc, req.body, now));
  throw fail('not_found');
}

async function route(ctx, req, seg) {
  const m = String(req.method || 'GET').toUpperCase();
  const [a, b, c] = seg;
  if (a === 'targets' && seg.length === 1 && m === 'GET') return ok(await targets(ctx));
  if (a === 'presence' && seg.length === 1 && (m === 'PUT' || m === 'POST')) return ok({ presence: await presence.put(ctx, req.body) });
  if (a === 'device' && seg.length === 1 && m === 'GET') return ok({ device: await access.get(ctx) });
  if (a === 'device' && seg.length === 1 && (m === 'PUT' || m === 'POST')) return ok({ device: await access.put(ctx, req.body) });
  if (a === 'sends') {
    if (seg.length === 1 && m === 'POST') {
      if (ctx.deviceId) {
        const d = (await people.devicesOf(ctx.gc, ctx.viewer)).find((x) => x.id === ctx.deviceId);
        ctx.deviceName = d ? d.name : null;
      }
      return ok(await sends.create(ctx, req.body));
    }
    if (seg.length === 2 && m === 'GET') return ok({ send: await sends.get(ctx, b) });
    if (seg.length === 3 && c === 'items' && m === 'POST') return ok(await sends.addItems(ctx, b, req.body));
    if (seg.length === 3 && c === 'opened' && m === 'POST') return ok({ send: await sends.opened(ctx, b) });
  }
  if (a === 'transfers' && seg.length >= 2) {
    if (!ctx.deviceId) throw fail('no_device');
    if (seg.length === 2 && m === 'GET') return ok({ transfer: await transfers.get(ctx, b) });
    if (seg.length === 3 && c === 'result' && m === 'POST') {
      ctx.senderName = ctx.user.name;
      const r = await transfers.result(ctx, b, req.body);
      const d = r.delivery;
      return ok({ transfer: r.transfer, delivery: { id: d.id, kind: d.kind, target: d.target, status: d.status, via: d.via || null, error: d.error || null, at: iso(d.at), pickedAt: iso(d.picked_at) }, fallback: r.fallback, ...(r.missing ? { missing: r.missing } : {}) });
    }
  }
  if (a === 'pending' && seg.length === 1 && m === 'GET') return ok(await sends.pending(ctx));
  if (a === 'inbox' && seg.length === 1 && m === 'GET') return ok(await sends.inbox(ctx, req.query));
  if (a === 'items' && seg.length === 2 && m === 'GET') return ok(await sends.itemInfo(ctx, b, ID));
  if (a === 'links' && seg.length === 2 && m === 'DELETE') return ok(await sends.endLink(ctx, b));
  throw fail('not_found');
}

module.exports = {
  async start(gc) {
    people.reset();
    retention.reset();
    seen.reset();
    jobs.state.ticking = false;
    gc.log.info('gatedrop started', gc.plugin.version);
  },

  async request(req, gc) {
    const lang = req && req.lang;
    try {
      let seg = String(req.path || '/').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
      if (!seg.length) throw fail('not_found');
      const now = Date.now();
      if (seg[0] === 'admin') {
        // administrators in the admin UI only — never the portal, an app, a kiosk device
        if (!req.user || req.user.portal || req.user.app || req.user.kiosk || req.user.role !== 'admin') throw fail('forbidden');
        return await adminRoute(gc, req, seg, now);
      }
      if (seg[0] === 'portal' && seg.length > 1) seg = seg.slice(1); // the same routes under portal/…
      // 1.8.0: a household device (GateControl TV without a person, GateControl ≥ 1.329.0) only receives: open for
      // everyone (people send to it like to a device opened for them), never sends, no people, no links
      const hh = isHousehold(req.user);
      if (hh) {
        if (!householdRoute(String(req.method || 'GET').toUpperCase(), seg)) throw fail('forbidden');
        await access.household(gc, req.user, now);
      }
      const no = hh ? null : refusal(req.user);
      if (no) {
        if (req.user && req.user.kiosk === true && Number.isSafeInteger(req.user.id)) await people.markKiosk(gc, req.user.id, now);
        throw fail(no);
      }
      const ctx = await context(gc, req.user, lang, now);
      if (!hh && !ctx.users.has(ctx.viewer)) throw fail('forbidden');
      if (!hh) await people.touch(gc, req.user, lang, now);
      if (ctx.deviceId) await seen.mark(gc, ctx.deviceId, ctx.viewer, now);
      return await route(ctx, req, seg);
    } catch (e) {
      if (!isKnown(e)) gc.log.warn('request failed', req && req.method, String((req && req.path) || '').split('/').slice(0, 2).join('/'), (e && (e.code || e.message)) || 'error');
      return errorResponse(e, lang);
    }
  },

  async render(view) {
    return { html: ui.render(view || {}, t) };
  },

  /** The portal tab "GateDrop": every signed-in account — not a kiosk device (a wall tablet is no person). */
  async portalVisible({ user, section } = {}, gc) {
    if (section) return false;
    if (user && user.kiosk === true && Number.isSafeInteger(user.id)) {
      try { await people.markKiosk(gc, user.id); } catch { /* shown or not, nothing else depends on it */ }
      return false;
    }
    return !!user;
  },

  /**
   * Who may read a file (the apps' GET …/media/<id>): the sender and the recipients of its send until it expires;
   * a file not (yet) part of a send: its uploader.
   */
  async mediaAccess({ user, mediaId, owner } = {}, gc) {
    // 1.8.0: a household device (kiosk: true as well) reads what was sent to it
    if (!user || !Number.isSafeInteger(user.id) || (user.kiosk === true && !isHousehold(user))) return false;
    const now = Date.now();
    const known = await store.one(gc, 'SELECT 1 AS x FROM items WHERE media_id = ?', [mediaId]);
    if (!known) return owner != null && owner === user.id;
    return !!(await sends.fileAccess({ gc, viewer: user.id, now }, mediaId));
  },

  /**
   * GateControl's public link route (hook publicLinkEvent { token, event, file, zip, downloads }): a download, a lock after
   * 5 wrong PINs → the owner is told (topic link); the expiry → the link delivery is expired.
   */
  async publicLinkEvent(arg, gc) {
    const token = arg && typeof arg.token === 'string' ? arg.token : null;
    const ev = arg && arg.event;
    const l = token ? await store.one(gc, 'SELECT * FROM links WHERE token = ?', [token]) : null;
    if (!l) return;
    const now = Date.now();
    const lang = await people.langOf(gc, l.user_id);
    const title = l.title || 'GateDrop';
    const push = async (key, body) => {
      try {
        await gc.notify({ topic: 'link', title: t(lang, key, { title }), body, users: [l.user_id], collapseKey: `gatedrop-link:${token}`, data: { gatedrop: { link: token, send: l.send_id } } });
      } catch (e) { gc.log.warn('link push failed', (e && e.code) || 'error'); }
    };
    if (ev === 'download') {
      // GateControl passes the count of all files (the ZIP counts one of each)
      const n = Number.isSafeInteger(arg.downloads) && arg.downloads > 0 ? arg.downloads : l.downloads + 1;
      await store.run(gc, 'UPDATE links SET downloads = ? WHERE token = ?', [n, token]);
      await retention.touch(gc, l.send_id); // a send of links only: its first download is its pick-up
      await push('link.downloaded', t(lang, 'link.downloaded_body', { n }));
    } else if (ev === 'locked') {
      await store.run(gc, 'UPDATE links SET locked = 1 WHERE token = ?', [token]);
      await push('link.locked', t(lang, 'link.locked_body'));
    } else if (ev === 'expired') {
      await store.run(gc, "UPDATE deliveries SET status = 'expired', at = ? WHERE send_id = ? AND kind = 'link' AND target = ? AND status = 'delivered'", [now, l.send_id, token]);
      await retention.touch(gc, l.send_id);
    }
  },

  /**
   * GateControl's virus scan changed a file after its upload answered (a re-check with new signatures, an administrator
   * released or deleted it — scan.js): the item's state; a deleted file stays held back. Since 1.4.1 the deliveries
   * that wait for this result (retry.js) are tried again after the answer.
   */
  async mediaScanned(arg, gc) {
    // since 1.6.0 queued and written in batches, one transaction each, only what changes; the waiting deliveries are
    // tried again once their batch is written (scanq.js)
    await scanq.scanned(gc, arg);
  },

  async stop() {
    // results of the virus scan still queued: one more try (scanq.js)
    try { await scanq.flush({ once: true }); } catch { /* best effort */ }
  },

  async tick(gc) {
    return jobs.tick(gc, Date.now());
  },

  /** Tests: wait for the work after an answer (NAS and Drive uploads). */
  _idle: () => bg.idle(),
};
