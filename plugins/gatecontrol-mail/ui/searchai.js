/* Mail (gatecontrol-mail) — the AI in the search of the portal tab (since 1.25.0, feature `aiSearch`; the Windows app has the same):
 *
 *   „Mit KI“                 the sentence in the field → filters, as chips a person changes or takes away (ui/findai.js)
 *   „Antwort aus den Treffern“   a question about mails the person ticks; shown in the reading pane
 *
 * window.MailSearchAi.attach(ui) → { button, card, row, … } for ui/portal.js. Fixed rules:
 *   * nothing goes to the AI on its own: not while typing, not with Enter — only from the two buttons (or Ctrl+Enter)
 *   * before mails go out the page says which and to whom; the server gets that receiver too and refuses another one
 *   * each sentence of an answer has its quote with the name, the address and the date of its mail right below it, always in view
 *     and as a whole — never folded, cut or only on hover: a mail may bring the AI to prove a false sentence with a true quote
 *   * texts of mails and of the AI are text nodes without marks that turn the order of writing around
 *   * the delete key on a chip takes the chip away, never a mail
 */
(function () {
  'use strict';

  var MA = window.GCMailFindAi;
  // marks nobody sees: they turn the order of a text around or hide something in it
  var TURNED = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
  function upright(s) { return String(s === null || s === undefined ? '' : s).replace(TURNED, ''); }

  /**
   * @param {object} ui portal.js's helpers, and:
   *   field()          the search field
   *   find             the live search (ui/find.js)
   *   box()            the account of the list ('all' or an id)
   *   startSearch()    the field's words are looked for (when the list is still shown)
   *   redraw()         the list anew · readAgain() the reading pane as it was before the question
   */
  function attach(ui) {
    var S = ui.S; var T = ui.T; var h = ui.h; var icon = ui.icon; var btn = ui.btn;

    function inSearch() { return S.area === 'mail' && S.view === 'search'; }
    function chars(s) { return Array.from(String(s).trim()).length; }
    function today() { var d = new Date(); var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
    function dayText(ms) { return new Date(ms).toLocaleDateString(ui.LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }); }
    function dayOf(day) { var x = day.split('-').map(Number); return dayText(new Date(x[0], x[1] - 1, x[2]).getTime()); }
    function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
    function narrow() { return !!(window.matchMedia && window.matchMedia('(max-width:1000px)').matches); }
    function nText(key, n, p) { var x = p || {}; x.n = n; return T(n === 1 ? key + '_1' : key, x); }

    /** The receivers by name; the one at home and one without a name in words — nobody is left out. */
    function names(w) { return w.names.map(function (n) { return n ? upright(n) : T(n === null ? 'p.ki.home' : 'p.ki.other'); }).join(T('p.ki.or')); }

    /** An AI that takes its time (at home) answers { pending }: fetched until it is there, or nobody waits any more. */
    function fetched(path, body, waited) {
      var until = Date.now() + 10 * 60000;
      var lost = 0;
      var next = function (r) {
        if (!r || !r.pending) return r;
        if (!waited()) return null;
        if (Date.now() > until) throw Object.assign(new Error('ai_unavailable'), { code: 'ai_unavailable' });
        return wait(1000).then(function () { return ui.api('GET', 'search/ai/' + r.pending); }).then(function (x) { lost = 0; return x; }, function (e) {
          if (e && e.code === 'network' && ++lost <= 5) return wait(2000).then(function () { return r; });
          // handed out once: what got lost on the way cannot be fetched again — that is not a mail that is gone
          throw e && e.code === 'not_found' ? Object.assign(new Error('ai_unavailable'), { code: 'ai_unavailable' }) : e;
        }).then(next);
      };
      return ui.api('POST', path, body).then(next);
    }

    // ── „Mit KI“ ────────────────────────────────────────────

    var ki = null;       // { q, filters, recipients, relaxed: the sender words left out | null, edit: chip id | null, adding }
    var kiBusy = null;   // the sentence on its way
    var kiNote = null;   // why there are no filters (a text key)
    var known = {};      // day + sentence → answer: the same sentence costs once (this visit)

    var button = h('button', { type: 'button', class: 'mp-ki-go', hidden: true, title: T('p.ki.hint'), on: { click: function (ev) { ev.preventDefault(); understand(); } } }, [icon('spark', 14), h('span', { text: T('p.ki.go') })]);
    // stays in the page while the list is drawn anew around it: what is typed in a chip's form is not lost
    var card = h('div', { class: 'mp-ki' });
    var drawn = '';

    function drawButton() {
      button.hidden = !ui.has('aiSearch') || chars(ui.field().value) < 3;
      button.disabled = !!kiBusy;
    }

    function reason(e) {
      var code = e && e.code;
      if (code === 'ai_unavailable' && e.extra && e.extra.reason === 'budget') return 'p.ki.budget';
      if (code === 'rate_limited') return 'p.ki.hour';
      if (code === 'nothing_understood') return 'p.ki.nothing';
      if (code === 'busy') return 'p.ask.busy';
      return 'p.ki.down';
    }

    /** The sentence in the field → filters. */
    function understand() {
      var q = ui.field().value.trim();
      if (!ui.has('aiSearch') || kiBusy || chars(q) < 3) return;
      if (!inSearch()) ui.startSearch();
      var key = today() + ' ' + q;
      kiNote = null;
      var p = known[key] ? Promise.resolve(known[key]) : null;
      if (!p) {
        kiBusy = q;
        ui.redraw();
        p = fetched('search/understand', { q: q, today: today() }, function () { return true; }).then(function (r) { known[key] = r; return r; });
      }
      p.then(function (r) { kiBusy = null; return r; }, function (e) { kiBusy = null; return { failed: e }; }).then(function (r) {
        drawButton();
        // typed on, or gone from the search meanwhile: the answer belongs to another sentence
        if (!inSearch() || ui.field().value.trim() !== q) { if (inSearch()) ui.redraw(); return; }
        if (r.failed) { kiNote = reason(r.failed); ui.redraw(); return; }
        ki = { q: q, filters: MA.copy(r.filters), recipients: r.recipients, relaxed: null, edit: null, adding: false };
        run();
        toField();
      });
    }

    function filter() { return Object.assign({ box: ui.box() }, MA.query(ki.filters)); }
    /** The filters as the API takes them: the choice as JSON, the marks as 1. */
    function wire(q) {
      var out = {};
      Object.keys(q).forEach(function (k) { out[k] = k === 'f' ? JSON.stringify(q.f) : q[k] === true ? 1 : q[k]; });
      return out;
    }
    /** On a phone the field would bring up the keyboard over the hits. */
    function toField() { if (!narrow()) ui.field().focus(); }
    function run() { ui.find.chosen(ki.q, filter()); }

    function change(id, value) {
      ki.filters = MA.change(ki.filters, id, value);
      ki.edit = null; ki.adding = false;
      if (MA.empty(ki.filters)) { reset(); return; }
      run();
      toField();
    }

    /** „Zurücksetzen“: the words as they stand are looked for. */
    function reset() {
      ki = null; kiNote = null;
      ui.find.chosen(ui.field().value, { box: ui.box() });
      toField();
    }

    /** Other words: the filters of the sentence are over. */
    function typed() { ki = null; kiNote = null; drawButton(); }

    /**
     * After every change of the live search, before the list is drawn → true: it runs once more. The sender was a guess of the AI:
     * nothing found → without it, and the card says so.
     */
    function follow(st) {
      var key = JSON.stringify([st.q, st.filter]);
      // other words: the question belonged to the hits of before (one that is open stays until it is left)
      if (ask && ask.key !== key) { if (showing) ask.stale = true; else ask = null; }
      if (ki && st.done && !st.items.length && !st.error && !ki.relaxed && MA.relaxed(ki.filters)) {
        ki.relaxed = ki.filters.from;
        ki.filters = MA.relaxed(ki.filters);
        run();
        return true;
      }
      return false;
    }

    function listText(l) { return upright(l.join(', ')); }
    function timeText(v) {
      if (v.after && v.before) return v.after === v.before ? dayOf(v.after) : T('p.ki.time_both', { after: dayOf(v.after), before: dayOf(v.before) });
      return v.after ? T('p.ki.time_after', { day: dayOf(v.after) }) : T('p.ki.time_before', { day: dayOf(v.before) });
    }
    function gotIt() {
      var w = MA.who(ki.recipients);
      return w.kind === 'home' ? T('p.ki.only_home') : w.kind === 'unknown' ? T('p.ki.only') : T('p.ki.only_named', { who: names(w) });
    }

    function edit(id) {
      ki.edit = ki.edit === id ? null : id; ki.adding = false;
      drawCard();
      var i = card.querySelector('input');
      if (i) { i.focus(); if (i.type === 'text') i.select(); }
    }

    /** The card below the field: the filters as chips and who got the sentence; or that the AI works, or why it could not. */
    function drawCard() {
      drawButton();
      var on = inSearch() && ui.has('aiSearch');
      var working = on && kiBusy && kiBusy === ui.field().value.trim();
      var now = JSON.stringify(!on ? null : working ? 'busy' : kiNote || ki);
      if (now === drawn) return;
      drawn = now;
      ui.clear(card);
      if (working) { card.appendChild(h('div', { class: 'mp-find is-busy', attrs: { role: 'status' } }, h('span', { text: T('p.ki.working') }))); return; }
      if (on && kiNote) { card.appendChild(h('div', { class: 'dp-note mp-ki-note', attrs: { role: 'status' } }, [icon('spark', 15), h('span', { text: T(kiNote) })])); return; }
      if (!on || !ki) return;
      var chips = h('div', { class: 'mp-ki-chips' });
      MA.chips(ki.filters).forEach(function (c) {
        var named = c.kind === 'words' || c.kind === 'from' || c.kind === 'time';
        var text = c.kind === 'time' ? timeText(c.value) : named ? listText(c.value) : T('p.ki.' + c.kind);
        chips.appendChild(h('span', { class: 'mp-ki-chip' + (ki.edit === c.id ? ' is-on' : ''), on: { keydown: function (ev) {
          if (ev.key !== 'Delete' || ev.repeat) return;
          ev.preventDefault(); ev.stopPropagation();
          change(c.id);
        } } }, [
          named ? h('button', { type: 'button', class: 'mp-ki-val', title: T('p.ki.change'), attrs: { 'aria-expanded': ki.edit === c.id ? 'true' : 'false' }, on: { click: function () { edit(c.id); } } }, [h('span', { class: 'mp-ki-kind', text: T('p.ki.' + c.kind) }), h('span', { text: text })])
            : h('span', { class: 'mp-ki-val', text: text }),
          h('button', { type: 'button', class: 'mp-ki-x', title: T('p.ki.remove', { what: text }), attrs: { 'aria-label': T('p.ki.remove', { what: text }) }, on: { click: function () { change(c.id); } } }, icon('close', 14)),
        ]));
      });
      var more = MA.missing(ki.filters);
      if (more.length) chips.appendChild(h('button', { type: 'button', class: 'mp-ki-add', attrs: { 'aria-expanded': ki.adding ? 'true' : 'false' }, text: T('p.ki.add'), on: { click: function () { ki.adding = !ki.adding; ki.edit = null; drawCard(); } } }));
      var choice = ki.adding ? h('div', { class: 'mp-ki-chips', attrs: { role: 'group', 'aria-label': T('p.ki.add') } }, more.map(function (k) {
        return h('button', { type: 'button', class: 'mp-ki-add', text: T('p.ki.' + k), on: { click: function () { if (k === 'words') edit('words:new'); else if (k === 'from' || k === 'time') edit(k); else change(k, true); } } });
      })) : null;
      card.appendChild(h('div', { class: 'mp-ki-card', attrs: { role: 'group', 'aria-label': T('p.ki.title') } }, [
        h('div', { class: 'mp-ki-h' }, [icon('spark', 14), h('span', { text: T('p.ki.title') }), h('button', { type: 'button', class: 'mp-ki-reset', text: T('p.ki.reset'), on: { click: reset } })]),
        chips, choice, ki.edit ? form(ki.edit) : null,
        ki.relaxed ? h('p', { class: 'dp-hint', text: T('p.ki.relaxed', { from: listText(ki.relaxed) }) }) : null,
        h('p', { class: 'dp-hint', text: gotIt() }),
      ]));
    }

    /** One chip's form: words (one of them is enough) or the two days. Enter takes it, Esc leaves it. */
    function form(id) {
      var now = MA.chips(ki.filters).filter(function (c) { return c.id === id; })[0] || null;
      var take; var fields;
      if (id === 'time') {
        var days = ['after', 'before'].map(function (k) { return h('input', { type: 'date', class: 'dp-input', value: (now && now.value[k]) || '' }); });
        fields = [ui.labelled(T('p.ki.first'), days[0]), ui.labelled(T('p.ki.last'), days[1])];
        take = function () { var a = days[0].value || null; var b = days[1].value || null; change(id, a || b ? { after: a, before: b } : null); };
      } else {
        var input = h('input', { type: 'text', class: 'dp-input', value: now ? now.value.join(', ') : '', placeholder: T('p.ki.words_hint'), attrs: { maxlength: '400', spellcheck: 'false', 'aria-label': T(id === 'from' ? 'p.ki.from' : 'p.ki.words') } });
        fields = [input];
        take = function () { change(id, MA.parts(input.value)); };
      }
      return h('div', { class: 'mp-ki-edit', on: { keydown: function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); take(); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); ki.edit = null; drawCard(); toField(); }
      } } }, fields.concat(btn(T('p.ki.take'), function () { take(); }, { small: true })));
    }

    // ── „Antwort aus den Treffern“ ──────────────────────────

    // { key: the search it belongs to, question, picks: [{ m, on, ok }], state: 'form' | 'busy' | 'done', note, result, sent, to, stale }
    var ask = null;
    var showing = false;    // the question stands in the reading pane
    var SHOWN = 10;

    function max() { return ui.has('aiSearch') && S.me && S.me.aiSearch ? S.me.aiSearch.answerMax || 0 : 0; }
    function allowed(m) { return S.me.aiSearch.accounts.indexOf(m.accountId) >= 0; }

    /** The button above the hits: a new question, or back to the one that is there. */
    function row() {
      var st = ui.find.state;
      if (!max() || !inSearch() || !st.settled || st.error || !S.items.length) return null;
      return h('div', { class: 'mp-ask-row' }, btn(T(ask && !ask.stale && ask.state !== 'form' ? 'p.ask.back' : 'p.ask.open'), open, { small: true, icon: 'spark', cls: 'mp-ask-go' }));
    }

    function open() {
      // the words have changed since: a question about the hits of now
      if (ask && ask.stale) ask = null;
      if (!ask) {
        var n = 0;
        var q = ui.field().value.trim();
        ask = {
          key: JSON.stringify([ui.find.state.q, ui.find.state.filter]), question: q.indexOf('?') >= 0 ? q.slice(0, 300) : '', state: 'form', note: null, result: null, sent: [], to: null, stale: false,
          // the first hits, without advertising and newsletters (Sonstige); nothing of an account the AI may not read
          picks: S.items.slice(0, SHOWN).map(function (m) { var ok = allowed(m); var on = ok && m.tab !== 'other' && n < max(); if (on) n++; return { m: m, ok: ok, on: on }; }),
        };
      }
      showing = true;
      draw();
      ui.showPane('read');
      // on a phone the keyboard would hide the mails that go out
      focus(narrow() ? 'h2' : '.mp-ask-in');
    }
    function focus(what) {
      var el = document.getElementById('mp-read');
      var n = el.querySelector(what) || el.querySelector('h2');
      if (n) n.focus();
    }
    function leave() {
      showing = false;
      if (ask && ask.stale) ask = null;
    }
    function close() { leave(); ui.readAgain(); ui.showPane('list'); ui.redraw(); toField(); }

    function askReason(e) {
      var code = e && e.code;
      if (code === 'recipients_changed') return 'p.ask.changed';
      if (code === 'ai_unavailable' && e.extra && e.extra.reason === 'budget') return 'p.ask.budget';
      if (code === 'rate_limited') return 'p.ask.hour';
      if (code === 'busy') return 'p.ask.busy';
      if (code === 'ai_off') return 'p.ask.off';
      if (code === 'not_found') return 'p.ask.gone';
      if (code === 'unreachable') return 'p.ask.no_text';
      return 'p.ask.down';
    }

    /** Sends the ticked mails — only from the button that says so, with the receivers shown above it. */
    function send() {
      var A = ask;
      var picks = A.picks.filter(function (p) { return p.on; });
      if (A.state !== 'form' || !picks.length || chars(A.question) < 3) return;
      A.state = 'busy'; A.note = null; A.result = null; A.sent = picks.map(function (p) { return p.m; });
      draw();
      fetched('search/answer', { question: A.question.trim(), ids: A.sent.map(function (m) { return m.id; }), to: A.to, today: today() }, function () { return ask === A; }).then(function (r) {
        if (ask !== A) return null;
        A.state = 'done'; A.result = r;
        return null;
      }, function (e) {
        if (ask !== A) return null;
        A.state = 'form'; A.note = askReason(e);
        // another provider, a switch turned: what the form says must be true again
        return e && (e.code === 'recipients_changed' || e.code === 'ai_off') ? ui.loadMe().then(null, function () {}) : null;
      }).then(function () {
        if (ask !== A) return;
        if (!max()) { end(); ui.redraw(); return; }
        A.picks.forEach(function (p) { p.ok = allowed(p.m); p.on = p.on && p.ok; });
        if (showing && S.area === 'mail') {
          // heard and in view — unless the person writes elsewhere by now
          var at = document.activeElement;
          var free = !at || at === document.body;
          draw();
          if (free) focus('h2');
        }
        if (inSearch()) ui.redraw();
      });
    }

    /** The question in the reading pane. */
    function draw() {
      var A = ask;
      var el = document.getElementById('mp-read');
      ui.clear(el);
      var head = h('div', { class: 'mp-ask-head' }, [ui.ibtn('back', T('p.back'), close), h('h2', { text: T('p.ask.open'), attrs: { tabindex: '-1' } })]);
      if (A.state === 'done') { answer(el, head, A); return; }
      // what stands on the page is what send() tells the server: another receiver gets nothing
      if (A.state === 'form') A.to = S.me.aiSearch.recipients;
      var w = MA.who(A.to);
      var busy = A.state === 'busy';
      var input = h('input', { type: 'text', class: 'dp-input mp-ask-in', value: A.question, placeholder: T('p.ask.placeholder'), disabled: busy, attrs: { maxlength: '300', 'aria-label': T('p.ask.question') } });
      var label = h('span');
      var go = h('button', { type: 'button', class: 'dp-btn dp-btn-primary mp-ask-send', on: { click: send } }, label);
      var boxes = [];
      var count = function () { return A.picks.filter(function (p) { return p.on; }).length; };
      var update = function () {
        var n = count();
        label.textContent = n ? nText(w.kind === 'home' ? 'p.ask.go_home' : 'p.ask.go', n) : T('p.ask.go_none');
        go.disabled = busy || !n || chars(A.question) < 3;
        boxes.forEach(function (c, i) { var p = A.picks[i]; c.disabled = busy || !p.ok || (!p.on && n >= max()); });
      };
      input.addEventListener('input', function () { A.question = input.value; update(); });
      var list = h('div', { class: 'mp-ask-list', attrs: { role: 'group', 'aria-label': T(w.kind === 'home' ? 'p.ask.which_home' : 'p.ask.which') } }, A.picks.map(function (p) {
        var c = h('input', { type: 'checkbox', checked: p.on });
        c.addEventListener('change', function () { p.on = c.checked; update(); });
        boxes.push(c);
        return h('label', { class: 'mp-ask-mail' + (p.ok ? '' : ' is-off') }, [c, h('span', { class: 'mp-ask-tx' }, [h('span', { text: upright(p.m.from.name || p.m.from.email) }),
          h('span', { class: 'mp-sub', text: p.ok ? upright(p.m.subject) || T('p.no_subject') : T('p.ask.excluded') })]), h('span', { class: 'mp-sub mp-ask-day', text: ui.fmtTime(p.m.date) })]);
      }));
      el.appendChild(h('div', { class: 'mp-card' }, [
        head, input,
        A.note ? h('div', { class: 'dp-note is-warn mp-ask-note', attrs: { role: 'alert' } }, [icon('warn', 15), h('span', { text: T(A.note) })]) : null,
        h('div', { class: 'mp-ask-h', text: T(w.kind === 'home' ? 'p.ask.which_home' : 'p.ask.which') }), list,
        h('div', { class: 'dp-note mp-ask-warn' }, [icon('shield', 17), h('span', { text: w.kind === 'home' ? T('p.ask.warn_home') : w.kind === 'named' ? T('p.ask.warn_named', { who: names(w) }) : T('p.ask.warn') })]),
        busy ? h('div', { class: 'mp-find is-busy', attrs: { role: 'status' } }, h('span', { text: nText('p.ask.working', count()) })) : null,
        h('div', { class: 'dp-actions' }, go),
      ]));
      update();
    }

    /** Anyone can call themselves „Deine Bank“: the address stands beside the name. */
    function whose(f) { var name = upright(f.name || f.email); var mail = upright(f.email); return mail && mail !== name ? name + ' (' + mail + ')' : name; }

    /** The answer: plain text, each sentence with the place in its mail right below it; only the mails can be clicked. */
    function answer(el, head, A) {
      var r = A.result;
      var sources = {};
      (r.answer || []).forEach(function (s) { sources[s.source] = true; });
      el.appendChild(h('div', { class: 'mp-card' }, [head,
        h('div', { class: 'mp-ask-q' }, [h('p', { class: 'mp-ask-said', text: A.question }), btn(T('p.ask.again'), function () { A.state = 'form'; A.note = null; draw(); focus('.mp-ask-in'); if (inSearch()) ui.redraw(); }, { small: true })])]));
      el.appendChild(h('div', { class: 'mp-card mp-ask-card' }, [
        h('div', { class: 'mp-ai-h' }, [icon('spark'), h('span', { text: T('p.ask.answer') })]),
        r.answer ? h('ul', { class: 'mp-ask-claims' }, r.answer.map(function (s) {
          var m = A.sent.filter(function (x) { return x.id === s.source; })[0];
          return h('li', { class: 'mp-ask-claim' }, [
            h('p', { class: 'mp-ask-text', text: upright(s.text) }),
            h('button', { type: 'button', class: 'mp-ask-src', title: T('p.ask.open_mail'), on: { click: function () { ui.openMessage(s.source); } } }, [
              h('q', { class: 'mp-ask-quote', text: upright(s.quote) }),
              h('span', { class: 'mp-ask-by', text: m ? T('p.ask.by', { name: whose(m.from), date: dayText(m.date) }) : '' }),
              h('span', { class: 'mp-ask-by', text: (m && upright(m.subject)) || T('p.no_subject') }),
            ]),
          ]);
        })) : h('p', { class: 'mp-ask-text', text: T('p.ask.none') }),
        r.answer && r.dropped ? h('p', { class: 'dp-hint', text: T('p.ask.dropped') }) : null,
        h('p', { class: 'dp-hint mp-ask-careful', text: T(r.answer ? 'p.ask.careful' : 'p.ask.none_hint') }),
      ]));
      el.appendChild(h('p', { class: 'dp-hint', text: nText(MA.who(r.recipients).kind === 'home' ? 'p.ask.sent_home' : 'p.ask.sent', r.sent) + (r.answer ? ' ' + T('p.ask.used', { n: Object.keys(sources).length }) : '') }));
    }

    /** The search is left: its filters and its question go with it. */
    function end() {
      ki = null; kiNote = null; ask = null;
      if (showing) { showing = false; if (S.area === 'mail') ui.readAgain(); }
      drawButton();
    }

    return {
      button: button, card: card, drawCard: drawCard, row: row, understand: understand, typed: typed, follow: follow, wire: wire, end: end, draw: draw, leave: leave, upright: upright,
      on: function () { return !!ki; },
      showing: function () { return showing; },
      /** The texts to mark in the hits, or null: the words of the field. */
      terms: function () { return ki ? MA.terms(ki.filters) : null; },
    };
  }

  window.MailSearchAi = { attach: attach };
})();
