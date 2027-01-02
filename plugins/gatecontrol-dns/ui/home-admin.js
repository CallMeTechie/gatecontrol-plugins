/* „Um Zuordnung bitten“ (1.4.0): somebody says that a device of the home network is theirs, an administrator decides. What the
   gateway has seen stands apart from what the device only says about itself, and what changes comes from GateControl, worked
   out from the real rules. window.DNH.cards(requests, h) → the cards; h: { daysText, answer(button, request, allow) }. */
(function () {
  'use strict';
  var D = window.DN;
  var T = D.T, el = D.el, icon = D.icon, btn = D.btn;
  // the ticks „gehört jetzt …“ and „kein Router“, only for exactly what was shown: '<id> <what>' → digest
  var ticked = {};

  function kind(p) { return T(p.kind === 'child' ? 'hd.child' : 'hd.adult'); }
  function line(label, value, mono) { return el('div', { class: 'hd-r' }, [el('span', { text: label }), el('b', { class: mono ? 'mono' : '', text: value })]); }
  function box(title, kids, cls) { return el('div', { class: 'hd-b ' + (cls || '') }, [el('h3', { text: title })].concat(kids)); }
  function timeText(x, h) {
    var all = x.what === 'all' || x.block === 'all';
    return T(all ? 'hd.time_all' : 'hd.time_some', { days: h.daysText(x.days), from: x.from, to: x.to, what: all ? '' : (x.what ? D.categoryName(x.what) : (x.categories || []).map(D.categoryName).join(', ')) });
  }
  function timesText(list, h) { var first = list.slice(0, 4).map(function (x) { return timeText(x, h); }); return first.join('; ') + (list.length > 4 ? ' ' + T('hd.more', { n: list.length - 4 }) : ''); }

  function one(r, h) {
    var was = r.seen.owner, name = r.person.name, f = r.filter;
    // what somebody has to say yes to first; then the careful button is the one that stands out
    var asks = [].concat(r.maybeRouter ? [['router', T('hd.no_router')]] : [], was ? [['owner', T('hd.confirm', { name: name, was: was.name })]] : []);
    function ok() { return asks.every(function (a) { return ticked[r.id + ' ' + a[0]] === r.digest; }); }
    var notes = [];
    if (was) {
      notes.push(D.banner('warn', 'warn', T('hd.was_title', { name: was.name, kind: kind(was) }), [
        !f.on ? null : (r.freed.length ? T('hd.was_times', { name: name, times: timesText(r.freed, h) }) : (f.same ? null : T('hd.was_rules', { name: name, was: was.name }))),
        r.running ? T('hd.was_running') : null].filter(Boolean).join(' ')));
    } else if (r.freed.length) notes.push(D.banner('warn', 'clock', T('hd.freed_title'), T('hd.was_times', { name: name, times: timesText(r.freed, h) })));
    if (r.maybeRouter) notes.push(D.banner('warn', 'warn', T('hd.router_title'), T('hd.router_text', { name: name })));
    var yes = btn(T('hd.assign', { name: name }), asks.length ? '' : 'btn-primary', function (ev) { h.answer(ev.currentTarget, r, true); });
    yes.disabled = !ok();
    var no = btn(was ? T('hd.keep', { name: was.name }) : T('hd.decline'), asks.length ? 'btn-primary' : '', function (ev) { h.answer(ev.currentTarget, r, false); });
    var ticks = asks.map(function (a) {
      var key = r.id + ' ' + a[0];
      var box1 = el('input', { type: 'checkbox', checked: ticked[key] === r.digest, on: { change: function () { if (box1.checked) ticked[key] = r.digest; else delete ticked[key]; yes.disabled = !ok(); } } });
      return el('label', { class: 'chk' }, [box1, el('span', { text: a[1] })]);
    });
    return el('section', { class: 'card hd-card', 'data-request': r.id }, [
      el('h2', { class: 'card-title' }, [el('span', { class: 'ic' }, [icon('users', 's16')]), T('hd.title', { name: name })]),
      el('p', { class: 's-hint', text: T(r.person.kind === 'child' ? 'hd.asks_child' : 'hd.asks', { name: name, kind: kind(r.person), when: D.when(r.at) }) }),
    ].concat(notes, [
      el('div', { class: 'hd-g' }, [
        box(T('hd.seen'), [line(T('hd.home'), r.seen.home || '–'), line(T('hd.mac'), r.seen.mac, true), line(T('hd.since'), r.seen.since ? new Date(r.seen.since).toLocaleDateString(D.LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : '–'),
          line(T('hd.owner'), was ? was.name + ' (' + kind(was) + ')' : T(r.seen.guest ? 'hd.guest' : 'hd.nobody'))]),
        box(T('hd.claimed'), [line(T('hd.name'), r.claimed.name || T('hd.unknown')), line(T('hd.vendor'), r.claimed.vendor || T('hd.unknown')), el('p', { class: 's-hint', text: T('hd.claimed_hint') })], 'claim'),
      ]),
      box(T('hd.after'), [line(T('hd.person'), name + ' (' + kind(r.person) + ')')].concat(f.on ? [
        line(T('hd.profile'), T(f.same ? 'hd.same' : 'hd.changed', { x: f.after.name, was: f.before.name })),
        line(T('hd.times'), (function () { var t = f.after.schedules.length ? timesText(f.after.schedules, h) : T('hd.no_times'); return f.same ? T('hd.same', { x: t }) : t; })()),
      ] : [el('p', { class: 's-hint', text: T('hd.filter_off') })])),
      el('p', { class: 's-hint', text: (r.maybeRouter ? '' : T('hd.router_hint') + ' ') + T('hd.doubt', { name: name }) }),
    ], ticks, [el('div', { class: 'btns hd-f' }, [no, yes])]));
  }
  window.DNH = { cards: function (list, h) { return (list || []).map(function (r) { return one(r, h); }); } };
})();
