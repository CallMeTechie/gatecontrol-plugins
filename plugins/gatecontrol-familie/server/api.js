'use strict';

// The family API for the app and the portal (and any member through the
// plugin API). Paths relative to the plugin's /api/:
//
//   GET  me · overview
//   GET  shopping[?since=]       POST shopping/ops            POST shopping/lists/<id>/going
//   GET  tasks   POST tasks      GET|PATCH|DELETE tasks/<id>  POST tasks/<id>/done · /snooze
//   GET  dates?from=&to=         POST dates                   PATCH|DELETE dates/<id>
//   POST locate/<childUserId>    GET locate/requests[?childId=&limit=]   GET locate/requests/<id>
//   POST locate/requests/<id>/answer · /decline · /fail
//   POST arrival                 POST sos   POST sos/<id>/ack   GET sos[?limit=]   GET sos/<id>
//   GET  places  POST places     PATCH|DELETE places/<id>     POST places/<id>/consent · /triggered
//   GET  rides?from=&to=         POST rides    GET|PATCH|DELETE rides/<id>[?series=1]
//   POST rides/<id>/take · /release · /decline · /driver · /ask
//   GET  emergency               PUT emergency/members/<userId>   PUT emergency/contacts
//   GET  wall                    (the wall tablet's view, server/wall.js)
//   1.2.0:
//   GET  allowance               POST allowance/<childId>/bookings   DELETE allowance/<childId>/bookings/<id>
//   PUT  allowance/<childId>/rule   POST allowance/<childId>/convert   POST allowance/requests/<id>/approve · /decline
//   GET  wishes   POST wishes    PATCH|DELETE wishes/<id>     POST wishes/<id>/reserve · /unreserve
//   GET  expenses?month=         POST expenses   PATCH|DELETE expenses/<id>   POST expenses/settle · /unsettle
//   GET  board · board/notes · board/checklists[/<id>] · board/templates   (+ POST / PATCH / DELETE, see server/board.js)
//   GET  meals?week=             PUT|DELETE meals/<date>/<slot>   POST meals/<date>/<slot>/to-shopping
//   GET  presence   POST presence   PUT presence/consent   GET presence/actions · presence/log
//   GET|POST presence/rules      PATCH|DELETE presence/rules/<id>
//   1.5.0: GET presence/watch    POST presence/places/<id>/event   GET|POST presence/places   PATCH|DELETE presence/places/<id>
//   1.17.0 (server/homewifi.js, GateControl ≥ 1.230.0): GET presence/wifi   PUT presence/wifi   PUT presence/wifi/devices/<id>
//   1.9.0 (server/rules.js, server/shopping.js, server/tasks.js):
//   GET|POST rules               PATCH|DELETE rules/<id>      POST rules/<id>/test · rules/test   GET rules/options
//   POST shopping/lists/<id>/assign                           POST tasks/quick
//   1.18.0 (server/internet.js, GateControl ≥ 1.231.0): GET internet   POST internet/<childId>/pause · /resume · /extend
//   1.23.0 (server/linked.js, Messenger ≥ 1.13.0 with bridges): GET messengers   PUT messengers/<childId>
//   1.20.0: rules take the action { type: 'internet', op: 'pause' | 'resume', userId, minutes | until } (GateControl ≥
//   1.259.0; rules/options → internet); GET internet: presence and pausedBy.rule per child, serverTime, timezone
//
// Every response is { ok: true, … } or { ok: false, code, error }. Callers
// that are no member get 403 not_member, a switched-off module 403
// module_off. App callers (req.user.app) and portal viewers after a real
// login may change things; a portal viewer recognised only by device trust
// (loggedIn false) may read the everyday parts — never positions, SOS,
// place reminders or the emergency card — and change nothing (403
// login_required). A kiosk device (req.user.kiosk, GateControl ≥ 1.165.0 —
// a paired wall tablet) counts as signed in. A wall tablet (role 'wall') only
// gets what server/wall.js allows (403 forbidden otherwise). 1.31.0: a household
// device (req.user.household, a GateControl TV that belongs to nobody) is such a
// wall — without being a member, also while the module wall is off.
//
// Member objects (1.3.0, GateControl ≥ 1.168.0) — me and members of GET me,
// GET presence, overview.presence.members, the wall's members — carry the
// face of the GateControl account: avatarUrl (/avatars/<id>.<ext> | null),
// color (favourite colour key), colorHex, initials, and presence: 'home' |
// 'away' | 'unknown' | null (null = not shared, module presence off, or a
// viewer recognised only by device trust) — the colour of the avatar ring.

const store = require('./store');
const tz = require('./tz');
const push = require('./push');
const members = require('./members');
const shopping = require('./shopping');
const shopsync = require('./shopsync');
const tasksync = require('./tasksync');
const tasks = require('./tasks');
const dates = require('./dates');
const locate = require('./locate');
const safety = require('./safety');
const places = require('./places');
const rides = require('./rides');
const emergency = require('./emergency');
const wall = require('./wall');
const allowance = require('./allowance');
const wishes = require('./wishes');
const expenses = require('./expenses');
const board = require('./board');
const meals = require('./meals');
const presence = require('./presence');
const ruleplaces = require('./ruleplaces');
const messenger = require('./messenger');
const rules = require('./rules');
const homewifi = require('./homewifi');
const internet = require('./internet');
const linked = require('./linked');
const { fail, posInt, iso } = require('./util');

/** A portal viewer recognised only by device trust: no real login and no paired kiosk device. */
function trustOnly(user) {
  return !!user && user.portal === true && user.loggedIn !== true && user.kiosk !== true;
}

/** GET me */
async function me(gc, r) {
  const rings = await presence.rings(gc, r.fam, r.cfg, r.trustOnly);
  return {
    me: members.meView(r.me, rings),
    modules: { ...r.cfg.modules },
    // 1.21.0: `shoppingHome` — GET shopping and the overview say where the shopping lists live (home), GET|POST shopping/move
    // 1.24.0: `tasksHome` — GET tasks, GET places and the overview say where the tasks and place reminders live (home),
    // GET|POST tasks/move; a place has `home` and `moved`
    features: ['shoppingHome', 'tasksHome'],
    members: r.fam.list.map((m) => members.memberView(r.me, m, r.cfg, rings)),
    serverTime: iso(r.now),
  };
}

/** GET overview: the cards of the family start screen; a module that is off is null. */
async function overview(gc, r) {
  const mod = r.cfg.modules;
  const out = { shopping: null, tasks: null, stars: null, dates: null, locate: null, rides: null };
  // 1.21.0: home — where the lists live ('notizen' after the move, with the hub there; the numbers here stay right)
  if (mod.shopping) out.shopping = { lists: await shopping.summary(gc), going: await shopping.goingNow(gc, r.now), home: await shopsync.where(gc) };
  // 1.24.0: home — where the tasks live ('notizen' after the move, with the hub there; the list here stays right)
  if (mod.tasks) out.tasks = { ...(await tasks.mine(gc, r)), home: await tasksync.where(gc) };
  if (mod.tasks && mod.stars && r.me.role === 'child') {
    const s = await tasks.starsOf(gc, r.fam, r.cfg, r.today);
    out.stars = { week: s.week[r.me.userId] || 0, goal: s.goal[r.me.userId] || r.me.starGoal };
  }
  if (mod.dates) out.dates = { next: await dates.next(gc, r) };
  if (mod.locate && !r.trustOnly) out.locate = { last: await locate.last(gc, r) };
  if (mod.rides) out.rides = await rides.overview(gc, r);
  // addition: the latest "Bin angekommen" per member (24 h)
  out.arrivals = mod.arrival_sos ? await safety.recentArrivals(gc, r.now) : null;
  // 1.2.0 (null when the module is off; expenses: parents only)
  out.allowance = mod.allowance ? await allowance.overview(gc, r) : null;
  out.wishes = mod.wishes ? await wishes.overview(gc, r) : null;
  out.expenses = mod.expenses ? await expenses.overview(gc, r) : null;
  out.board = mod.board ? await board.overview(gc, r) : null;
  out.meals = mod.meals ? await meals.today(gc, r) : null;
  out.presence = mod.presence && !r.trustOnly ? await presence.overview(gc, r) : null;
  out.serverTime = iso(r.now);
  return out;
}

const WALL_OPS = ['item_add', 'item_check'];
const parentsOnly = (r) => { if (r.me.role !== 'parent') throw fail('parents_only'); };

/**
 * Resolve the handler for a request → { handler: async () => result, write } or throws not_found.
 */
function dispatch(gc, r, seg, method) {
  const [a, b, c, d] = seg;
  const n = seg.length;
  const mod = r.cfg.modules;
  const need = (m) => { if (!mod[m]) throw fail('module_off'); };
  const sensitive = () => { if (r.trustOnly) throw fail('login_required'); };
  const GET = method === 'GET';
  const POST = method === 'POST';
  const PATCH = method === 'PATCH' || method === 'PUT';
  const DELETE = method === 'DELETE';

  if (a === 'me' && n === 1 && GET) return () => me(gc, r);
  if (a === 'overview' && n === 1 && GET) return () => overview(gc, r);

  if (a === 'shopping') {
    need('shopping');
    if (n === 1 && GET) return async () => ({ ...(await shopping.get(gc, r.query, r.now)), home: await shopsync.where(gc) });
    // 1.21.0: the move to „Notizen & Aufgaben“ (parents): what would move, the move, the way back (server/shopsync.js) —
    // no transaction around the calls to the hub
    if (n === 2 && b === 'move' && GET) { parentsOnly(r); return () => shopsync.preview(gc, r.now); }
    if (n === 2 && b === 'move' && POST) {
      parentsOnly(r);
      return readOnly(async () => (r.body.back === true ? shopsync.back(gc, r.fam, r.cfg, r.now) : shopsync.move(gc, r.fam, r.cfg, r.now, r.me.userId)));
    }
    if (n === 2 && b === 'ops' && POST) return () => shopping.applyOps(gc, r.body, { id: r.me.userId }, r.now, r.me.role === 'wall' ? { only: WALL_OPS } : null);
    if (n === 4 && b === 'lists' && d === 'going' && POST) return () => shopping.going(gc, r, c);
    // 1.9.0: ask a person to do the shopping (the card / push goes out after the commit)
    if (n === 4 && b === 'lists' && d === 'assign' && POST) { notWall(r); return () => shopping.assign(gc, r, c); }
  }

  if (a === 'tasks') {
    need('tasks');
    if (n === 1 && GET) return async () => ({ ...(await tasks.get(gc, r)), home: await tasksync.where(gc) });
    // 1.24.0: the move to „Notizen & Aufgaben“ (parents): what would move, the move, the way back (server/tasksync.js) —
    // no transaction around the calls to the hub
    if (n === 2 && b === 'move' && GET) { parentsOnly(r); return readOnly(() => tasksync.preview(gc, r.fam, r.cfg, r.now)); }
    if (n === 2 && b === 'move' && POST) {
      parentsOnly(r);
      return readOnly(async () => (r.body.back === true ? tasksync.back(gc, r.fam, r.cfg, r.now) : tasksync.move(gc, r.fam, r.cfg, r.now, r.me.userId)));
    }
    if (n === 1 && POST) { parentsOnly(r); return async () => ({ task: await tasks.create(gc, r) }); }
    // 1.9.0: a task from a chat (any member; the card goes into the chat after the commit)
    if (n === 2 && b === 'quick' && POST) { notWall(r); return () => tasks.quick(gc, r); }
    const id = posInt(b);
    if (n >= 2 && !id) throw fail('not_found');
    if (n === 2 && GET) return async () => ({ task: await tasks.one(gc, r, id) });
    if (n === 2 && PATCH) { parentsOnly(r); return async () => ({ task: await tasks.update(gc, r, id) }); }
    if (n === 2 && DELETE) { parentsOnly(r); return async () => { await tasks.remove(gc, id, r.now); return {}; }; }
    if (n === 3 && c === 'done' && POST) return () => tasks.done(gc, r, id);
    if (n === 3 && c === 'snooze' && POST) return () => tasks.snooze(gc, r, id);
  }

  if (a === 'dates') {
    need('dates');
    if (n === 1 && GET) return () => dates.get(gc, r);
    if (n === 1 && POST) return async () => ({ event: await dates.create(gc, r) });
    if (n === 2 && PATCH) return async () => ({ event: await dates.update(gc, r, b) });
    if (n === 2 && DELETE) return async () => { await dates.remove(gc, b); return {}; };
  }

  if (a === 'locate') {
    need('locate');
    sensitive();
    if (b === 'requests') {
      if (n === 2 && GET) return () => locate.list(gc, r);
      if (n === 3 && GET) return () => locate.one(gc, r, c);
      if (n === 4 && POST && d === 'answer') return () => locate.answer(gc, r, c);
      if (n === 4 && POST && d === 'decline') return () => locate.decline(gc, r, c);
      if (n === 4 && POST && d === 'fail') return () => locate.failRequest(gc, r, c);
    } else if (n === 2 && POST) return () => locate.request(gc, r, b);
  }

  if (a === 'arrival' && n === 1 && POST) { need('arrival_sos'); return () => safety.arrival(gc, r); }

  if (a === 'sos') {
    need('arrival_sos');
    sensitive();
    if (n === 1 && POST) return () => safety.sos(gc, r);
    if (n === 1 && GET) return () => safety.list(gc, r);
    if (n === 2 && GET) return () => safety.one(gc, r, b);
    if (n === 3 && c === 'ack' && POST) return () => safety.ack(gc, r, b);
  }

  if (a === 'places') {
    need('places');
    sensitive();
    if (n === 1 && GET) return async () => ({ ...(await places.list(gc, r)), home: await tasksync.where(gc) });
    if (n === 1 && POST) return () => places.create(gc, r);
    if (n === 2 && PATCH) return () => places.update(gc, r, b);
    if (n === 2 && DELETE) return () => places.remove(gc, r, b);
    if (n === 3 && c === 'consent' && POST) return () => places.consent(gc, r, b);
    if (n === 3 && c === 'triggered' && POST) return () => places.triggered(gc, r, b);
  }

  if (a === 'rides') {
    need('rides');
    if (n === 1 && GET) return () => rides.list(gc, r);
    if (n === 1 && POST) return () => rides.create(gc, r);
    if (n === 2 && GET) return () => rides.one(gc, r, b);
    if (n === 2 && PATCH) { parentsOnly(r); return () => rides.update(gc, r, b); }
    if (n === 2 && DELETE) return () => rides.remove(gc, r, b);
    if (n === 3 && POST) {
      if (c === 'take') return () => rides.take(gc, r, b);
      if (c === 'release') return () => rides.release(gc, r, b);
      if (c === 'decline') return () => rides.decline(gc, r, b);
      if (c === 'driver') { parentsOnly(r); return () => rides.setDriver(gc, r, b); }
      if (c === 'ask') return () => rides.ask(gc, r, b);
    }
  }

  if (a === 'emergency') {
    need('emergency');
    sensitive();
    if (n === 1 && GET) return () => emergency.get(gc, r);
    if (n === 3 && b === 'members' && PATCH) return () => emergency.putMember(gc, r, c);
    if (n === 2 && b === 'contacts' && PATCH) return () => emergency.putContacts(gc, r);
  }

  if (a === 'wall' && n === 1 && GET) return () => wall.view(gc, r);

  if (a === 'allowance') {
    need('allowance');
    if (n === 1 && GET) return () => allowance.get(gc, r);
    if (b === 'requests') {
      if (n === 4 && POST && (d === 'approve' || d === 'decline')) return () => allowance.decide(gc, r, c, d === 'approve');
    } else {
      if (n === 3 && c === 'bookings' && POST) return () => allowance.book(gc, r, b);
      if (n === 4 && c === 'bookings' && DELETE) return () => allowance.unbook(gc, r, b, d);
      if (n === 3 && c === 'rule' && PATCH) return () => allowance.putRule(gc, r, b);
      if (n === 3 && c === 'convert' && POST) return () => allowance.convert(gc, r, b);
    }
  }

  if (a === 'wishes') {
    need('wishes');
    if (n === 1 && GET) return () => wishes.get(gc, r);
    if (n === 1 && POST) return () => wishes.create(gc, r);
    if (n === 2 && PATCH) return () => wishes.update(gc, r, b);
    if (n === 2 && DELETE) return () => wishes.remove(gc, r, b);
    if (n === 3 && POST && c === 'reserve') return () => wishes.reserve(gc, r, b);
    if (n === 3 && POST && c === 'unreserve') return () => wishes.unreserve(gc, r, b);
  }

  if (a === 'expenses') {
    need('expenses');
    parentsOnly(r);
    if (n === 1 && GET) return () => expenses.get(gc, r);
    if (n === 1 && POST) return () => expenses.create(gc, r);
    if (n === 2 && b === 'settle' && POST) return () => expenses.markSettled(gc, r);
    if (n === 2 && b === 'unsettle' && POST) return () => expenses.unsettle(gc, r);
    if (n === 2 && PATCH) return () => expenses.update(gc, r, b);
    if (n === 2 && DELETE) return () => expenses.remove(gc, r, b);
  }

  if (a === 'board') {
    need('board');
    const h = board.route(gc, r, seg.slice(1), method);
    if (h) return h;
  }

  if (a === 'meals') {
    need('meals');
    if (n === 1 && GET) return () => meals.get(gc, r);
    if (n === 3 && PATCH) return () => meals.put(gc, r, b, c);
    if (n === 3 && DELETE) return () => meals.remove(gc, r, b, c);
    if (n === 4 && d === 'to-shopping' && POST) return () => meals.toShopping(gc, r, b, c);
  }

  if (a === 'presence') {
    need('presence');
    sensitive();
    const ctx = () => ({ fam: r.fam, cfg: r.cfg, now: r.now, ownerId: r.me.userId, lang: r.lang });
    if (n === 1 && GET) return () => presence.get(gc, r);
    if (n === 1 && POST) return () => presence.report(gc, r);
    if (n === 2 && b === 'consent' && PATCH) return () => presence.consent(gc, r);
    if (n === 2 && b === 'actions' && GET) return () => presence.actions(gc, r.me.userId, r.lang);
    if (n === 2 && b === 'log' && GET) { parentsOnly(r); return async () => ({ log: await presence.log(gc) }); }
    // 1.17.0: presence over the home network — only one's own consent and devices (GateControl checks the person too);
    // no transaction around the calls to GateControl (homewifi.js writes in its own)
    if (b === 'wifi') {
      if (n === 2 && GET) return () => homewifi.view(gc, r);
      if (n === 2 && PATCH) return readOnly(() => homewifi.setConsent(gc, r));
      if (n === 4 && c === 'devices' && PATCH) return readOnly(() => homewifi.setCounts(gc, r, d));
    }
    // 1.5.0: the phone's watch list and its events (any member), the rule places (parents)
    if (n === 2 && b === 'watch' && GET) return () => presence.watch(gc, r.me.userId);
    if (b === 'places') {
      if (n === 4 && d === 'event' && POST) return () => presence.placeEvent(gc, r, c);
      parentsOnly(r);
      if (n === 2 && GET) return () => ruleplaces.list(gc, ctx());
      if (n === 2 && POST) return () => ruleplaces.create(gc, ctx(), r.body);
      if (n === 3 && PATCH) return () => ruleplaces.update(gc, ctx(), c, r.body);
      if (n === 3 && DELETE) return () => ruleplaces.remove(gc, c);
    }
    if (b === 'rules') {
      parentsOnly(r);
      if (n === 2 && GET) return () => presence.listRules(gc, ctx());
      if (n === 2 && POST) return () => presence.createRule(gc, ctx(), r.body);
      if (n === 3 && PATCH) return () => presence.updateRule(gc, ctx(), c, r.body);
      if (n === 3 && DELETE) return () => presence.removeRule(gc, c, ctx());
    }
  }
  if (a === 'internet') {
    // 1.18.0: „Internet zu Hause“ — parents for their minor children (a child reads its own); no module of its own, it is
    // there when GateControl offers it. No transaction around the calls to GateControl (internet.js writes in its own).
    sensitive();
    notWall(r);
    if (n === 1 && GET) return () => internet.view(gc, r);
    if (n === 3 && POST && internet.OPS.includes(c)) return readOnly(() => internet.act(gc, r, b, c));
  }
  if (a === 'messengers') {
    // 1.23.0: „Andere Messenger“ — parents allow a child to link its own account at another messenger (the bridges
    // of the Messenger plugin, server/linked.js); no module of its own, there when the Messenger offers it. Nothing
    // is written here: the switches live in the Messenger.
    sensitive();
    notWall(r);
    if (n === 1 && GET) return () => linked.view(gc, r);
    if (n === 2 && PATCH) return readOnly(() => linked.set(gc, r, b, r.body));
  }
  if (a === 'rules') {
    // 1.9.0: rules and reminders (module rules; presence triggers need the module presence as well)
    need('rules');
    sensitive();
    notWall(r);
    const ctx = { fam: r.fam, cfg: r.cfg, now: r.now, lang: r.lang, me: r.me, userId: r.me.userId, admin: false };
    if (n === 1 && GET) return () => rules.list(gc, ctx);
    if (n === 1 && POST) return () => rules.create(gc, ctx, r.body);
    if (n === 2 && b === 'options' && GET) return () => rules.options(gc, ctx);
    if (n === 2 && b === 'test' && POST) return readOnly(() => rules.testBody(gc, ctx, r.body));
    // 1.11.0: the holiday mode (parents; before "rules/<id>") and one's own open reminder from the app
    if (n === 2 && b === 'vacation' && PATCH) return () => rules.setVacation(gc, ctx, r.body);
    if (n === 4 && b === 'open' && POST) return () => rules.openAction(gc, ctx, c, d, r.body);
    if (n === 2 && PATCH) return () => rules.update(gc, ctx, b, r.body);
    if (n === 2 && DELETE) return () => rules.remove(gc, ctx, b);
    if (n === 3 && c === 'test' && POST) return readOnly(() => rules.test(gc, ctx, b));
  }
  throw fail('not_found');
}

/** A POST that changes nothing (the dry run) or writes in its own transactions: none around the calls to other plugins / GateControl. */
function readOnly(fn) {
  fn.readOnly = true;
  return fn;
}

const notWall = (r) => { if (r.me.role === 'wall') throw fail('forbidden'); };

/** The API for members (app, portal, plugin API). */
async function route(req, gc, seg, cfg, now) {
  const user = req.user;
  if (!user || !Number.isSafeInteger(user.id)) throw fail('forbidden');
  const today = tz.localDate(now, cfg.tz);
  // 1.26.0: the parents' birthdays from the profile as this person may see them
  const fam = await members.load(gc, today, { viewer: user.id });
  // 1.31.0: a household device (a GateControl TV that belongs to nobody, GateControl ≥ 1.329.0) is the family's wall —
  // exactly the wall's rights (server/wall.js allowed), also while the module „Wand-Tablet“ is off
  const m = fam.byId.get(user.id) || fam.walls.get(user.id) || (user.household === true && user.app === true ? members.householdMember(user) : null);
  if (!m) throw fail('not_member');
  const method = String(req.method || 'GET').toUpperCase();
  const write = method !== 'GET';
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const r = { req, cfg, now, today, fam, me: m, user, body, query: req.query || {}, trustOnly: trustOnly(user), pushes: [], runs: [], placeStatus: [], after: [], lang: req.lang === 'en' ? 'en' : 'de' };
  if (m.household === true) { if (!wall.allowed(method, seg)) throw fail('forbidden'); } else if (m.role === 'wall') wall.guard(r, method, seg);
  const handler = dispatch(gc, r, seg, method);
  if (write && r.trustOnly) throw fail('login_required');
  const out = write && !handler.readOnly ? await store.tx(gc, handler) : await handler();
  // presence rules that fired: quick actions and notifications after the commit
  if (r.runs.length) await presence.execute(gc, r.fam, r.cfg, r.now, r.runs, r.pushes);
  if (r.pushes.length) await push.flush(gc, r.pushes);
  // 1.8.0: where people are, for the messenger status (never throws)
  if (r.placeStatus.length) await messenger.placeStatus(gc, r.fam, r.now, r.placeStatus);
  // 1.9.0: cards into the Messenger (shopping list asked of someone, „Ich gehe einkaufen“, a task from a chat) — never throws
  for (const job of r.after || []) {
    try { Object.assign(out, await job()); } catch (e) { gc.log.warn('after commit failed', (e && (e.code || e.message)) || 'error'); }
  }
  return { status: 200, json: { ok: true, ...out } };
}

module.exports = { route, me, overview, trustOnly };
