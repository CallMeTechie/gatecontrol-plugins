'use strict';

// gatecontrol-remote — "Fernzugriff": the former Remote Desktops of GateControl
// as a shop plugin. GateControl keeps the transport (guacd, the tunnels, the
// session page, the key vault, the gateways' L4 ports, wake-on-LAN — gc.remote
// version 1); the plugin owns the devices, the rights, the history and the pages.
//
//   person API (portal tab, profile section)   — server/api.js
//   admin API  admin/* (admin pages)           — server/admin.js
//   devices with every setting                 — server/devices.js
//   rights per person and group, access lists  — server/rights.js
//   sessions (browser and apps)                — server/connect.js, server/history.js
//   the take-over of the built-in data         — server/legacy.js (hook legacyImport)
//   the old app API /api/v1/client/rdp*        — server/facade.js (hook clientFacade)
//   Windows PCs of the app (1.1, stage 2)      — server/hosts.js, codes.js, support.js, log.js
//                                                (gc.remote version 2: GateControl after 1.283.0)
//   SSH in GateControl's terminal with tmux,   — server/connect.js, server/recordings.js
//   recordings (1.2, stage 3)                    (gc.remote version 3; older GateControl: SSH over Guacamole, no recordings)
//   what runs ends when it is not allowed      — server/recheck.js (1.13; gc.remote version 13)
//   any more: rights, shares, devices, groups
//   the files of an SSH device (1.14)           — server/files.js, connect.js (gc.remote version 15)
//   GateControl's SSH key set up with a        — server/keys.js, server/enroll.js, connect.js (tmux), hosts.js (adopt)
//   password, closing tmux sessions, codes for   (gc.remote version 9; older GateControl: „SSH-Schlüssel erzeugen“, the way
//   the Linux agent (1.8)                         through „Benutzer › Gerät hinzufügen“)
//   a step of the KI-Assistent (1.12)           — server/assistant.js (hook assistantAction)
//   the GateControl SSH key of the core, the     — server/keys.js (core), server/gateways.js, hosts.js (agent: wanted,
//   gateways with „Fernwartung per SSH“ (1.10)     applied → coreKey.report) (gc.remote version 11)
//
// Background (every 60 s): the device checks (every `checkMinutes`), sessions of
// apps that stopped reporting, requests and firewall rules that ran out, the
// retention of the history, of the sharing protocol and (1.2) of the recordings (hourly).

const ui = require('./ui');
const api = require('./api');
const admin = require('./admin');
const config = require('./config');
const rights = require('./rights');
const history = require('./history');
const connect = require('./connect');
const legacy = require('./legacy');
const facade = require('./facade');
const support = require('./support');
const codes = require('./codes');
const log = require('./log');
const recordings = require('./recordings');
const keys = require('./keys');
const enroll = require('./enroll');
const assistant = require('./assistant');
const gateways = require('./gateways');
const recheck = require('./recheck');
const texts = require('./texts.json');
const { STATUS, isKnown } = require('./util');

function t(lang, key, params) {
  const l = lang === 'en' ? 'en' : 'de';
  let s = (texts[l] && texts[l][key]) || texts.de[key] || key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{{${k}}}`).join(String(v));
  return s;
}

function errorResponse(e, lang) {
  const code = isKnown(e) ? e.code : 'internal';
  const params = { ...((e && e.extra) || {}) };
  const json = { ok: false, code, error: t(lang, 'error.' + code, params) };
  if (e && e.extra) for (const [k, v] of Object.entries(e.extra)) if (!(k in json)) json[k] = v;
  return { status: STATUS[code], json };
}

const state = { ticking: false, lastCheck: 0, lastPurge: 0, lastReconcile: 0, lastGateways: 0, off: null, offGw: null, offCore: null, gwStart: null };
// 1.13: the admin routes after which what runs is checked again (rights, devices with their shares, codes that merge devices)
const CHECKED = ['devices', 'rights', 'enroll', 'settings'];
const changes = (req) => String(req.method || 'GET').toUpperCase() !== 'GET';
const PURGE_EVERY_MS = 3600000;
const RECONCILE_EVERY_MS = 300000;

async function background(gc, now) {
  if (!gc.remote) return;
  const cfg = await config.load(gc);
  if (now - state.lastCheck >= cfg.checkMinutes * 60000) {
    state.lastCheck = now;
    try {
      const changed = await connect.probeAll(gc, now);
      if (changed.length && gc.events && typeof gc.events.emit === 'function') {
        // the portal tabs reload their list (who may see which device is checked there, the event names only ids)
        try {
          const users = ((await gc.users.list()) || []).map((u) => u.id).slice(0, 500);
          if (users.length) await gc.events.emit({ users, type: 'devices', data: { changed: changed.slice(0, 50).map((c) => c.id) } });
        } catch { /* nobody listens */ }
      }
    } catch (e) { gc.log.warn('device check failed', (e && e.code) || (e && e.message) || 'error'); }
  }
  try { await history.sweep(gc, now); } catch (e) { gc.log.warn('session sweep failed', (e && e.code) || 'error'); }
  // 1.13: the net below the checks after every change
  await recheck.run(gc, {}, now);
  try { await recheck.sweep(gc, now); } catch (e) { gc.log.warn('ticket sweep failed', (e && e.code) || 'error'); }
  try { await support.sweep(gc, now); } catch (e) { gc.log.warn('firewall sweep failed', (e && e.code) || 'error'); }
  if (now - state.lastReconcile >= RECONCILE_EVERY_MS) {
    state.lastReconcile = now;
    try { await history.reconcile(gc, now); } catch (e) { gc.log.debug('reconcile failed', (e && e.code) || 'error'); }
  }
  if (now - state.lastPurge >= PURGE_EVERY_MS) {
    state.lastPurge = now;
    try { await history.purge(gc, cfg.historyDays, now); } catch (e) { gc.log.warn('purge failed', (e && e.code) || 'error'); }
    try { await log.purge(gc, cfg.historyDays, now); await codes.purge(gc, now); } catch (e) { gc.log.warn('purge failed', (e && e.code) || 'error'); }
    try { await recordings.purge(gc, cfg.recordingDays, now); } catch (e) { gc.log.warn('recording purge failed', (e && e.code) || 'error'); }
  }
  // 1.8: codes for the agent that ran out, placeholders older than a day
  try { await enroll.sweep(gc, now); } catch (e) { gc.log.debug('enrollment sweep failed', (e && e.code) || 'error'); }
  // 1.10: the gateways with „Fernwartung per SSH“ every 5 minutes (and on the hooks, see start)
  if (gateways.v11(gc) && now - state.lastGateways >= RECONCILE_EVERY_MS) {
    state.lastGateways = now;
    try { await gateways.reconcile(gc, now); } catch (e) { gc.log.debug('gateway reconcile failed', (e && e.code) || 'error'); }
  }
}

module.exports = {
  async start(gc) {
    rights.reset();
    codes.reset();
    keys.reset();
    gateways.reset();
    state.lastCheck = 0;
    state.lastGateways = 0;
    state.lastPurge = 0;
    state.lastReconcile = 0;
    if (!gc.remote || !(gc.remote.version >= 1)) {
      gc.log.warn('gc.remote is missing — GateControl 1.281.0 or newer is needed');
      return;
    }
    if (state.off) { try { state.off(); } catch { /* gone */ } }
    state.off = gc.remote.on('session', async (x) => {
      let ev = x;
      try { ev = await history.withRef(gc, x); } catch (e) { gc.log.debug('session event without its ticket', (e && e.code) || 'error'); }
      try { await history.onEvent(gc, ev); } catch (e) { gc.log.warn('session event not recorded', (e && e.code) || 'error'); }
      // the firewall rule of a PC closes with its browser session
      try { await support.onSession(gc, ev); } catch (e) { gc.log.warn('firewall not closed', (e && e.code) || 'error'); }
      if (ev && ev.phase === 'start') { try { await recheck.started(gc, ev, history.devIdOf(ev.targetId)); } catch (e) { gc.log.warn('session not noted', (e && e.code) || 'error'); } }
    });
    if (!(gc.remote.version >= 2)) gc.log.info('gc.remote version 1: Windows PCs of the app need a newer GateControl');
    if (!(gc.remote.version >= 3)) gc.log.info('gc.remote version ' + gc.remote.version + ': the SSH terminal and recordings need a newer GateControl');
    if (!(gc.remote.version >= 4)) gc.log.info('gc.remote version ' + gc.remote.version + ': the screen of phones needs a newer GateControl');
    if (!(gc.remote.version >= 9)) gc.log.info('gc.remote version ' + gc.remote.version + ': setting up the SSH key, closing tmux sessions and agent codes need a newer GateControl');
    // 1.10: the gateways with „Fernwartung per SSH“ and the GateControl SSH key of the core (gc.remote version 11)
    for (const k of ['offGw', 'offCore']) if (state[k]) { try { state[k](); } catch { /* gone */ } state[k] = null; }
    if (gateways.v11(gc)) {
      const sync = () => gateways.reconcile(gc).catch((e) => gc.log.debug('gateway reconcile failed', (e && e.code) || 'error'));
      state.offGw = gc.remote.on('gatewaySsh', () => sync());
      state.offCore = gc.remote.on('coreKey', () => sync());
      state.lastGateways = Date.now();
      // the first run takes the gateways over that have the switch on already (never awaited: the start stays quick)
      state.gwStart = sync();
    } else gc.log.info('gc.remote version ' + gc.remote.version + ': the GateControl SSH key and the gateways in Fernzugriff need a newer GateControl');
    gc.log.info('remote started', gc.plugin.version);
  },

  async stop() {
    for (const k of ['off', 'offGw', 'offCore']) if (state[k]) { try { state[k](); } catch { /* gone */ } state[k] = null; }
  },

  async request(req, gc) {
    const lang = req && req.lang === 'en' ? 'en' : 'de';
    try {
      const seg = String(req.path || '/').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
      if (!seg.length) return errorResponse({ code: 'not_found' }, lang);
      if (!gc.remote) return errorResponse({ code: 'offline' }, lang);
      const cfg = await config.load(gc);
      if (seg[0] === 'admin') {
        // admin pages only: an administrator in GateControl's admin UI, never a portal or app caller
        if (!req.user || req.user.portal || req.user.app || req.user.automation || req.user.role !== 'admin') return errorResponse({ code: 'forbidden' }, lang);
        const out = await admin.route(req, gc, seg, cfg);
        if (changes(req) && CHECKED.includes(seg[1])) await recheck.run(gc);
        return { status: 200, json: { ok: true, ...out } };
      }
      const out = await api.route(req, gc, seg, cfg);
      // the device of an app or agent: what it shares, with whom, "Ohne Code", signed off
      if (seg[0] === 'host' && changes(req) && seg.length <= 2 && [undefined, 'register', 'state', 'share', 'access'].includes(seg[1])) await recheck.run(gc);
      return { status: 200, json: { ok: true, ...out } };
    } catch (e) {
      if (!isKnown(e)) gc.log.warn('request failed', req && req.method, String((req && req.path) || '').split('/').slice(0, 3).join('/'), (e && (e.code || e.message)) || 'error');
      return errorResponse(e, lang);
    }
  },

  async render(view, gc) {
    return { html: ui.render(view || {}, t) };
  },

  /** The portal tab and the profile section: people with a right to RDP / VNC, SSH or support codes (the profile section: everybody signed in). */
  async portalVisible({ user, section } = {}, gc) {
    if (section === 'rights') return !!(user && Number.isSafeInteger(user.id));
    if (section) return false;
    return api.visibleFor(gc, user);
  },

  /** Hook groupsChanged (1.13): somebody left a group, a group went — with it its rights and shares. */
  async groupsChanged(_changes, gc) {
    rights.reset();
    await recheck.run(gc);
  },

  /** Hook legacyImport: the built-in Remote Desktops (dataset "remote"). */
  async legacyImport(snapshot, gc) {
    return legacy.importSnapshot(snapshot, gc);
  },

  /** Hook clientFacade: the old app API /api/v1/client/rdp* after the take-over. */
  async clientFacade(payload, gc) {
    try {
      return await facade.handle(payload, gc, await config.load(gc));
    } catch (e) {
      gc.log.warn('facade failed', payload && payload.op, (e && (e.code || e.message)) || 'error');
      return { status: 500, body: { ok: false, error: 'internal' } };
    }
  },

  /** Hook assistantAction (1.12): the step „In den Fernzugriff aufnehmen“ of a plan of the KI-Assistent. */
  async assistantAction(payload, gc) {
    return assistant.handle(payload, gc);
  },

  async tick(gc) {
    if (state.ticking) return;
    state.ticking = true;
    try { await background(gc, Date.now()); } finally { state.ticking = false; }
  },

  _state: state,
  _background: background,
  _t: t,
};
