'use strict';

// gatecontrol-familie — "Familie": the family in the GateControl app (own tab,
// permissions.app + ui.app), the portal (own tab) and three admin pages.
//
//   member API (app, portal, plugin API) — see server/api.js
//   admin API  admin/* (administrators on the admin pages)  — see server/admin.js
//
// Modules (page "Funktionen", settings mod_*): shopping, tasks, stars, dates,
// locate, arrival_sos, places, rides, emergency, wall; 1.2.0 allowance,
// wishes, expenses, board, meals, presence — a module that is off answers 403
// module_off, sends nothing and keeps its data.
//
// Background (every minute): task, date and ride reminders, open rides,
// the 14th-birthday hint, expiry of locate requests, pocket money payouts
// (07:00 on the payout day), the grace time of the presence rule "all away"
// (quick actions of other plugins through gc.actions, permissions.actions,
// GateControl ≥ 1.166.0), retention (coordinates 7 days, log rows and place
// rule events 90 days,
// shopping tombstones and rides 30 days, expired pinboard notes, meals 90 days).
//
// The portal tab of a member with the role 'wall' is the wall view (a fixed
// tablet, module wall) — see server/wall.js. Wall members are the plugin's
// kiosk users (1.1.1, permissions.kiosk): reconciled on start, kept in step
// on every role change — see server/kiosk.js.
//
// Messenger (1.6.0, optional): the group „Familie“ in gatecontrol-messenger kept
// in step with the members, and the rule action „Messenger-Nachricht senden“ —
// GateControl ≥ 1.177.0 services (permissions.services), see server/messenger.js.
// Without the messenger nothing changes.
//
// 1.8.0: services for the Messenger (plugin.json services.provides — list_add,
// calendar_add, calendar_upsert, calendar_remove, places; server/services.js) and
// the place in the messenger status (set_place_status, server/messenger.js).
//
// 1.9.0: rules and reminders (module rules, server/rules.js — the trigger 'schedule' in the
// background run, device and calendar conditions, reminders with facts and buttons whose presses
// come back through the hook notifyAction, GateControl ≥ 1.181.0 — server/reminders.js), a
// shopping list asked of a person and tasks from a chat with cards in the Messenger, the quick
// actions of those cards (hooks quickActions / runQuickAction, server/quick.js) and the service
// family_roles.
//
// 1.12.0: the rule trigger 'school_change' („Stunde fällt aus“) — the Schule plugin calls the service
// rule_event (server/school.js, server/services.js); rules/options asks it for its students.
//
// 1.13.0: the Schule plugin again — an early end of a school day (service school_day_end) asks the
// driver and the parents of the pickup, with buttons „Auf … verschieben“ / „Wer kann?“
// (server/schoolend.js); the wall tablet shows „Schule heute“ / „Schule morgen“ (service school_day
// of the Schule plugin, cached 10 minutes per date — server/school.js, server/wall.js).
//
// 1.14.0: Wi-Fi on the wall — the Vault plugin's „Freigabe auf Wandtablet“ sends its running wall shares
// (service wall_wifi), the wall shows a card with the network, the QR code and the password behind a tap
// (server/wifi.js, server/wall.js, ui/wall.js).
//
// 1.15.0: the family as a GateControl group (GateControl ≥ 1.200.0, permissions.groups "manage"): gc.groups.ensure
// with key 'family', kind 'family' — parents as parent, children as child, never a wall tablet — at start, after
// every member change and when it differs (server/groups.js); hook groupsChanged. Older GateControl: nothing changes,
// the service family_roles stays for older callers.
//
// 1.17.0: presence over the home network (GateControl ≥ 1.230.0, permissions.homePresence) — the phone in the home Wi-Fi as
// a second source next to the app: gc.homeNetwork.presence.on at start, list() compared every minute (server/homewifi.js),
// both sources combined in server/presence.js. Older GateControl: no gc.homeNetwork, the app stays the only source.
//
// 1.18.0: „Internet zu Hause“ (GateControl ≥ 1.231.0, permissions.homeInternet → gc.homeNetwork.internet) — parents pause
// the internet of a child at home or give it more time today; the child is told (server/internet.js). Older GateControl:
// the portal card stays hidden, the API answers available: false / 409 unavailable.
//
// 1.20.0: „Internet zu Hause“ in rules — the action „Internet pausieren“ / „fortsetzen“ as the rule's owner (GateControl ≥
// 1.259.0: gc.homeNetwork.internet takes { actor }), a pause / extra time that ran out is told to the child (the tick),
// where the child is and who / which rule set a pause in GET internet.
//
// 1.19.0: „Notizen & Aufgaben“ (gatecontrol-notizen, optional): tasks, shopping lists and open reminders as its items
// (pushed when they change — todo_changed; services todo_items / todo_complete, server/notizen.js) and Pinnwand and
// Packlisten moved into the hub's notebooks (notes_bind / notes_import / note_save / note_delete / notes_list, the hub
// calls notes_changed back — server/boardsync.js); Familie keeps showing them. Without the hub nothing changes.
//
// 1.26.0: the user profile (GateControl ≥ 1.280.0, permissions.profile ["birthday"]) — a parent's birthday comes from the
// person's profile, children's stay with the parents; Familie takes the profile's value over once when its own is empty
// (server/profile.js). Hooks profileChanged (read a changed birthday again) and myData (the person's part of „Meine
// Daten“: role, birthday, her own emergency card). Older GateControl: no gc.profile, everything as before.

const ui = require('./ui');
const api = require('./api');
const admin = require('./admin');
const config = require('./config');
const members = require('./members');
const store = require('./store');
const tz = require('./tz');
const push = require('./push');
const shopping = require('./shopping');
const tasks = require('./tasks');
const dates = require('./dates');
const locate = require('./locate');
const safety = require('./safety');
const places = require('./places');
const ruleplaces = require('./ruleplaces');
const rides = require('./rides');
const notices = require('./notices');
const kiosk = require('./kiosk');
const allowance = require('./allowance');
const board = require('./board');
const meals = require('./meals');
const presence = require('./presence');
const messenger = require('./messenger');
const services = require('./services');
const rules = require('./rules');
const reminders = require('./reminders');
const rulefail = require('./rulefail');
const later = require('./laterresults');
const quick = require('./quick');
const school = require('./school');
const schoolend = require('./schoolend');
const wifi = require('./wifi');
const groups = require('./groups');
const homewifi = require('./homewifi');
const internet = require('./internet');
const notizen = require('./notizen');
const boardsync = require('./boardsync');
const shopsync = require('./shopsync');
const tasksync = require('./tasksync');
const emergency = require('./emergency');
const profile = require('./profile');
const texts = require('./texts.json');
const { STATUS, isKnown, iso } = require('./util');

function t(lang, key, params) {
  const l = lang === 'en' ? 'en' : 'de';
  let s = (texts[l] && texts[l][key]) || texts.de[key] || key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{{${k}}}`).join(String(v));
  return s;
}

function errorResponse(e, lang) {
  const code = isKnown(e) ? e.code : 'internal';
  const json = { ok: false, code, error: t(lang, 'error.' + code) };
  if (e && e.extra) for (const [k, v] of Object.entries(e.extra)) if (!(k in json)) json[k] = v;
  return { status: STATUS[code], json };
}

const state = { ticking: false, lastPurge: 0 };
/** The family and the settings as they are now (for runs that start later, server/shopsync.js). */
const famNow = (gc) => async () => {
  const cfg = await config.load(gc);
  return { cfg, fam: await members.load(gc, tz.localDate(Date.now(), cfg.tz)) };
};
// 1.19.0: the parts of the API whose changes are items of „Notizen & Aufgaben“ (server/notizen.js)
const TODO_PARTS = ['tasks', 'shopping', 'rules'];
const PURGE_EVERY_MS = 3600000;

/** The viewer's member row ({ role }) when the account exists, else null. */
async function memberRow(gc, user) {
  if (!user || !Number.isSafeInteger(user.id)) return null;
  const row = await store.one(gc, 'SELECT user_id, role FROM members WHERE user_id = ?', [user.id]);
  if (!row) return null;
  const users = await members.usersById(gc);
  return users.has(user.id) ? row : null;
}

/**
 * Is there something for this viewer? Members: at least one module on. A wall
 * tablet: the module wall on, and never in the app (no app tab, no pushes).
 */
async function visibleFor(gc, user, { app = false } = {}) {
  const row = await memberRow(gc, user);
  if (!row) return false;
  const cfg = await config.load(gc);
  if (row.role === 'wall') return !app && cfg.modules.wall;
  return config.FAMILY_MODULES.some((m) => cfg.modules[m]);
}

/** Background steps; each in its own transaction, pushes after the commit. */
async function background(gc, now) {
  const cfg = await config.load(gc);
  const today = tz.localDate(now, cfg.tz);
  const fam = await members.load(gc, today);
  const pushes = [];
  const step = async (name, fn) => {
    try { await store.tx(gc, fn); } catch (e) { gc.log.warn('background step failed', name, (e && e.code) || (e && e.message) || 'error'); }
  };
  // a request left pending while the module was switched off ends as well
  // 1.24.0: do the tasks live in the hub, and is it there? (asks nobody) — then the hub reminds of them, not Familie
  await tasksync.where(gc);
  await step('locate', () => locate.expire(gc, fam, cfg, now, cfg.modules.locate ? pushes : []));
  if (cfg.modules.tasks) await step('tasks', () => tasks.remind(gc, fam, cfg, now, pushes));
  if (cfg.modules.dates) await step('dates', () => dates.remind(gc, fam, cfg, now, pushes));
  if (cfg.modules.rides) await step('rides', () => rides.remind(gc, fam, cfg, now, pushes));
  if (cfg.modules.locate) await step('age14', () => members.ageHints(gc, fam, cfg, now, pushes));
  if (cfg.modules.allowance) await step('allowance', () => allowance.payout(gc, fam, cfg, now, pushes));
  if (cfg.modules.board) await step('board', () => board.purge(gc, now));
  // 1.17.0: the Wi-Fi source — what the hook may have missed (GateControl ≥ 1.230.0; own transaction, after it the rules)
  if (cfg.modules.presence) {
    try { await homewifi.sync(gc, fam, cfg, now); } catch (e) { gc.log.warn('background step failed', 'home_presence', (e && (e.code || e.message)) || 'error'); }
  }
  if (cfg.modules.rules) {
    // the grace time of "all away" (module presence) and the trigger 'schedule' (1.9.0); snoozed reminders
    const runs = [];
    if (cfg.modules.presence) await step('presence', () => presence.tick(gc, fam, cfg, now, runs));
    await step('vacation', () => rules.vacationTick(gc, cfg, now));
    await step('schedule', () => rules.scheduleTick(gc, fam, cfg, now, runs));
    if (runs.length) {
      try { await presence.execute(gc, fam, cfg, now, runs, pushes); } catch (e) { gc.log.warn('background step failed', 'presence_run', (e && e.code) || (e && e.message) || 'error'); }
    }
    try { await reminders.tick(gc, fam, cfg, now, pushes); } catch (e) { gc.log.warn('background step failed', 'reminders', (e && e.code) || (e && e.message) || 'error'); }
  }
  // 1.20.0: a pause / extra time of „Internet zu Hause“ that ran out by itself — the child is told (own transaction)
  try { await internet.tick(gc, fam, cfg, now, pushes); } catch (e) { gc.log.warn('background step failed', 'internet', (e && (e.code || e.message)) || 'error'); }
  if (now - state.lastPurge >= PURGE_EVERY_MS) {
    state.lastPurge = now;
    await step('purge', async () => {
      await locate.purge(gc, now);
      await safety.purge(gc, now);
      await shopping.purge(gc, now);
      await places.purge(gc, now);
      // 1.30.0: linked rule places („Meine Orte“) no rule uses any more
      await ruleplaces.tidy(gc);
      await tasks.purge(gc, cfg, now);
      await dates.purge(gc, cfg, now);
      await rides.purge(gc, cfg, now);
      await notices.purge(gc, now);
      await meals.purge(gc, cfg, now);
      await presence.purge(gc, now);
      await reminders.purge(gc, now);
      await rulefail.purge(gc, now);
      await school.purge(gc, now);
      await schoolend.purge(gc, now);
      await wifi.purge(gc, now);
      await internet.purge(gc, now);
    });
  }
  await push.flush(gc, pushes);
  try { await later.tick(gc, now); } catch (e) { gc.log.warn('background step failed', 'results', (e && (e.code || e.message)) || 'error'); }
  // 1.15.0: the GateControl group „Familie“ (GateControl ≥ 1.200.0) — when it differs, after a start, every 6 h
  try { await groups.tick(gc, fam, cfg, now); } catch (e) { gc.log.warn('background step failed', 'group', (e && (e.code || e.message)) || 'error'); }
  // the messenger group, last (outside any transaction: a service call may take a while)
  await messenger.tick(gc, fam, cfg, now);
  // 1.19.0: „Notizen & Aufgaben“ — Pinnwand and Packlisten in step with the hub, then the to-dos (both never throw)
  await boardsync.sync(gc, fam, cfg, now);
  // 1.21.0: the shopping lists, once they moved there (never throws; without the move nothing runs)
  await shopsync.sync(gc, fam, cfg, now);
  // 1.24.0: the tasks and place reminders, once they moved there (never throws; without the move nothing runs)
  await tasksync.sync(gc, fam, cfg, now);
  await notizen.source.tick(gc, now);
}

module.exports = {
  async start(gc) {
    push.reset();
    messenger.reset();
    groups.reset();
    school.reset();
    later.reset();
    profile.forget();
    boardsync.reset();
    shopsync.reset();
    tasksync.reset();
    notizen.source.reset();
    state.lastPurge = 0;
    // 1.21.0: have the shopping lists moved (read once; asks nobody)?
    await shopsync.load(gc);
    // 1.24.0: have the tasks moved (read once; asks nobody)?
    await tasksync.load(gc);
    // 1.19.0: is „Notizen & Aufgaben“ there (asks nobody)?
    await notizen.source.available(gc);
    // 1.17.0: GateControl's presence over the home network (≥ 1.230.0 with permissions.homePresence; never fails the start)
    homewifi.start(gc);
    try {
      const cfg = await config.load(gc);
      const k = await kiosk.reconcile(gc, tz.localDate(Date.now(), cfg.tz));
      if (k.allowed.length || k.removed.length) gc.log.info('kiosk users reconciled', k.allowed.length, k.removed.length);
    } catch (e) {
      gc.log.warn('kiosk reconcile failed', (e && e.code) || (e && e.message) || 'error');
    }
    // 1.15.0: the GateControl group „Familie“ at once (GateControl ≥ 1.200.0; never fails the start)
    try {
      const cfg = await config.load(gc);
      await groups.tick(gc, await members.load(gc, tz.localDate(Date.now(), cfg.tz)), cfg, Date.now());
    } catch (e) {
      gc.log.warn('family group failed', (e && e.code) || (e && e.message) || 'error');
    }
    gc.log.info('familie started', gc.plugin.version);
  },

  async request(req, gc) {
    const lang = req && req.lang;
    try {
      const seg = String(req.path || '/').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
      if (!seg.length) return errorResponse({ code: 'not_found' }, lang);
      const cfg = await config.load(gc);
      const now = Date.now();
      if (seg[0] === 'admin') {
        // admin pages only: an administrator in GateControl's admin UI, never a portal or app caller
        if (!req.user || req.user.portal || req.user.app || req.user.role !== 'admin') return errorResponse({ code: 'forbidden' }, lang);
        const out = { status: 200, json: { ok: true, ...(await admin.route(req, gc, seg, cfg, now)) } };
        // 1.19.0: members or modules changed — „Notizen & Aufgaben“ gets the difference in a few seconds
        if (String(req.method || 'GET').toUpperCase() !== 'GET') { notizen.source.soon(gc); shopsync.soon(gc, famNow(gc)); tasksync.soon(gc, famNow(gc)); }
        return out;
      }
      const out = await api.route(req, gc, seg, cfg, now);
      // 1.19.0: a task, a shopping list or a reminder changed — „Notizen & Aufgaben“ gets the difference in a few seconds
      if (String(req.method || 'GET').toUpperCase() !== 'GET' && TODO_PARTS.includes(seg[0])) notizen.source.soon(gc);
      // 1.21.0: a shopping list changed (also from the meal plan) — to „Notizen & Aufgaben“ in a second, once the lists live there
      if (String(req.method || 'GET').toUpperCase() !== 'GET') shopsync.soon(gc, famNow(gc));
      // 1.24.0: a task or a place reminder changed — to „Notizen & Aufgaben“ in a second, once they live there
      if (String(req.method || 'GET').toUpperCase() !== 'GET' && ['tasks', 'places'].includes(seg[0])) tasksync.soon(gc, famNow(gc));
      return out;
    } catch (e) {
      if (!isKnown(e)) gc.log.warn('request failed', req && req.method, String((req && req.path) || '').split('/').slice(0, 3).join('/'), (e && (e.code || e.message)) || 'error');
      return errorResponse(e, lang);
    }
  },

  async render(view, gc) {
    const v = view || {};
    if (v.view === 'portal' && !v.section) {
      // a wall tablet's portal tab is the wall view
      const row = await memberRow(gc, v.user).catch(() => null);
      if (row && row.role === 'wall') return { html: ui.render({ ...v, wall: true }, t) };
    }
    return { html: ui.render(v, t) };
  },

  /** The portal tab "Familie": members with at least one module on; a wall tablet with the module wall on. */
  async portalVisible({ user, section } = {}, gc) {
    if (section) return false;
    return visibleFor(gc, user);
  },

  /**
   * The app tab (ui.app): members only, with at least one module on — never a wall tablet.
   * Called as appVisible(user) or appVisible({ user, lang }) — both are accepted.
   */
  async appVisible(arg, gc) {
    const user = arg && typeof arg === 'object' && arg.user && typeof arg.user === 'object' ? arg.user : arg;
    return visibleFor(gc, user, { app: true });
  },

  /** Services for the Messenger (services.provides, GateControl ≥ 1.177.0) — server/services.js. */
  async service(call, gc) {
    // 1.19.0: „Notizen & Aufgaben“ (only gatecontrol-notizen): todo_items / todo_complete, notes_changed
    const hub = await notizen.source.service(gc, call);
    if (hub !== undefined) return hub;
    if (call && call.name === 'notes_changed') {
      return boardsync.changed(gc, call, async () => {
        const c = await config.load(gc);
        return { cfg: c, fam: await members.load(gc, tz.localDate(Date.now(), c.tz)) };
      });
    }
    // 1.21.0: the shopping lists in the hub — it changed something, or „Ich gehe einkaufen“ / „Kannst du …?“ pressed there
    if (call && call.name === 'shopping_changed') return shopsync.changed(gc, call, famNow(gc));
    if (call && call.name === 'shopping_action') return shopsync.action(gc, call, famNow(gc), Date.now());
    // 1.24.0: the tasks in the hub — something changed there (a task, something ticked off: the stars)
    if (call && call.name === 'tasks_changed') return tasksync.changed(gc, call, famNow(gc));
    const cfg = await config.load(gc);
    const out = await services.handle(gc, cfg, call);
    shopsync.soon(gc, famNow(gc));
    return out;
  },

  async stop() {
    notizen.source.stop();
    boardsync.stop();
    shopsync.stop();
    tasksync.stop();
  },

  /**
   * 1.9.0 (GateControl ≥ 1.181.0): a button of type 'callback' on one of our notifications was pressed —
   * snooze / done of a reminder, another plugin's quick action (server/reminders.js); 1.13.0: „Auf … verschieben“ /
   * „Wer kann?“ of an early end of school (server/schoolend.js). Errors are only logged.
   */
  async notifyAction(args, gc) {
    try {
      const cfg = await config.load(gc);
      const d = args && args.data && args.data.familie;
      if (d && d.type === schoolend.TYPE) return await schoolend.onAction(gc, cfg, args, Date.now());
      return await reminders.onAction(gc, cfg, args, Date.now());
    } catch (e) {
      gc.log.warn('notify action failed', (e && (e.code || e.message)) || 'error');
      return { ok: false, error: 'failed' };
    }
  },

  /** 1.9.0: the buttons of our cards in the Messenger — open requests of the viewer only (server/quick.js). */
  /** 1.33.0: how a rule's action ended that was only under way (GateControl ≥ 1.391.0) — into the rule's log, no notification. */
  async actionResult(args, gc) {
    await later.onResult(gc, args, Date.now());
  },

  async quickActions(args, gc) {
    return quick.list(gc, await config.load(gc), args, Date.now());
  },

  async runQuickAction(args, gc) {
    const out = await quick.run(gc, await config.load(gc), args, Date.now());
    shopsync.soon(gc, famNow(gc));
    tasksync.soon(gc, famNow(gc));
    return out;
  },

  /**
   * 1.15.0 (GateControl ≥ 1.200.0, permissions.groups): our group „Familie“ archived or deleted in GateControl → ensured
   * again by the next background run (server/groups.js). Other groups do not concern Familie.
   */
  async groupsChanged(arg, gc) {
    try { await groups.changed(gc, arg && arg.changes); } catch (e) { gc.log.warn('groupsChanged failed', (e && (e.code || e.message)) || 'error'); }
  },

  /**
   * 1.26.0 (GateControl ≥ 1.280.0, the user profile): { userId, fields } — never a value. A changed birthday is read
   * again (server/profile.js); names come from gc.users on every load anyway.
   */
  async profileChanged(arg, gc) {
    const userId = arg && Number.isSafeInteger(arg.userId) ? arg.userId : null;
    const fields = arg && Array.isArray(arg.fields) ? arg.fields : [];
    if (userId && fields.includes('birthday')) profile.forget(userId);
  },

  /**
   * 1.30.0 (GateControl ≥ 1.298.0, permissions.places): „Meine Orte“ changed — { userId, ids, deleted }, never a value.
   * Place reminders and linked rule places at those profile places take the new point (server/profileplaces.js); the
   * hub learns moved reminders. Never throws.
   */
  async placesChanged(arg, gc) {
    try {
      const r = await require('./profileplaces').changed(gc, arg);
      if (r.reminders) tasksync.soon(gc, famNow(gc));
      return r;
    } catch (e) { gc.log.warn('placesChanged failed', (e && (e.code || e.message)) || 'error'); return null; }
  },

  /**
   * 1.26.0 — "Meine Daten herunterladen" (GateControl ≥ 1.280.0): the person's part of Familie — her role, the
   * birthday as Familie keeps it and her own emergency card (only hers; the person downloads it herself). null for
   * somebody who is no member.
   */
  async myData(arg, gc) {
    const userId = arg && Number.isSafeInteger(arg.userId) ? arg.userId : null;
    if (!userId) return null;
    const row = await store.one(gc, 'SELECT role, birthdate, birthdate_profile, locate_mode, star_goal, created_at FROM members WHERE user_id = ?', [userId]);
    if (!row) return null;
    const role = members.ROLES.includes(row.role) ? row.role : 'parent';
    const out = { role, memberSince: iso(row.created_at) };
    if (role !== 'wall') {
      out.birthdate = row.birthdate || null;
      out.birthdateFrom = row.birthdate ? (row.birthdate_profile === 1 ? 'profile' : 'family') : null;
      out.emergencyCard = await emergency.ownCard(gc, userId);
    }
    if (role === 'child') { out.locateMode = row.locate_mode; out.starGoal = row.star_goal; }
    return out;
  },

  async tick(gc) {
    if (state.ticking) return;
    state.ticking = true;
    try { await background(gc, Date.now()); } finally { state.ticking = false; }
  },

  _state: state,
  _background: background,
};
