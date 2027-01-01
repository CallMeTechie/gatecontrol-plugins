/* „Diese Seite eine Stunde erlauben“ in the portal tab (1.3.0): what was last blocked on an own device, opening one page for
   a while, a child's question and the parents' answer. Everything that may be done comes from the server (status.pages,
   `can` of an entry); this file only draws it. window.DNP.mount({ change(promise), status() }) → render(). */
(function () {
  'use strict';
  var D = window.DN;
  var T = D.T, $ = D.$, el = D.el, icon = D.icon, btn = D.btn, tag = D.tag;
  var REFRESH_MS = 10000;
  var hooks = null;
  var ui = { peerId: null, recent: null, loading: false, fresh: false, draft: '', longs: {}, kid: null };

  function head(ic, title, end) { return el('h2', { class: 'card-title' }, [el('span', { class: 'ic' }, [icon(ic, 's16')]), title, end || null]); }
  function hint(text) { return el('p', { class: 's-hint', text: text }); }
  function listName(id) { return id ? D.listName(id) : '–'; }
  function ago(s) { var n = Math.floor(s / 60); return n < 1 ? T('pg.now') : (n === 1 ? T('pg.ago_one') : T('pg.ago', { n: n })); }
  function left(until) {
    var n = Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / 60000));
    return n === 1 ? T('pg.left_one') : (n < 100 ? T('pg.left', { n: n }) : T('pg.left_h', { h: Math.floor(n / 60), n: n % 60 }));
  }
  function forLabel(c) { return c.for === 'morning' ? T(new Date(c.until).getDate() === new Date().getDate() ? 'pg.for_today' : 'pg.for_morning') : T('pg.for_' + c.for); }
  function row(title, sub, end) { return el('div', { class: 'rw' }, [el('div', { class: 't' }, [el('b', { class: 'mono pg-d', text: title }), el('small', { text: sub })]), end ? el('div', { class: 'btns' }, end) : null]); }
  function select(list, value, label, onChange) {
    var s = el('select', { class: 'inp pg-sel', 'aria-label': label, on: { change: function () { onChange(s.value); } } }, list.map(function (x) { return el('option', { value: String(x.value), text: x.label, selected: String(x.value) === String(value) }); }));
    return s;
  }
  function longs(pages) { return pages.choices.map(function (c) { return { value: c.for, label: forLabel(c) }; }); }
  function forValue(v) { return v === 'morning' ? v : Number(v); }
  function defaultFor(pages) { return pages.choices.some(function (c) { return c.for === 60; }) ? 60 : pages.choices[0].for; }
  function own() { return hooks.status().devices.filter(function (d) { return d.state === 'filtered'; }); }

  // ─── What was last blocked ───
  function load() {
    var st = hooks.status();
    if (!st || !st.pages || !st.pages.recent || !st.pages.mode || ui.loading) return;
    var list = own();
    if (!list.length) return;
    if (!list.some(function (d) { return d.peerId === ui.peerId; })) ui.peerId = list[0].peerId;
    var id = ui.peerId;
    ui.loading = true;
    D.api('GET', 'pages/recent?peerId=' + id).then(function (r) { if (id === ui.peerId) ui.recent = r.entries; }, function () { if (id === ui.peerId) ui.recent = null; })
      .then(function () { ui.loading = false; if (id !== ui.peerId) load(); else renderList(); });
  }

  function done(r, path) {
    ui.fresh = !!r.grant;
    if (r.grant && r.grant.stronger) D.toast(T('pg.stronger'), 'warn');
    if (path === 'pages/ask') D.toast(T('pg.sent'));
    if (path === 'pages/answer' && r.stronger) D.toast(T('pg.stronger'), 'warn');
    render();
    load();
  }
  function act(b, path, body) { return hooks.change(b, path, body).then(function (r) { if (r) done(r, path); return r; }); }

  function dangerDialog(domain, peerId) {
    var admin = hooks.status().pages.danger;
    var known = el('input', { type: 'checkbox', on: { change: function () { go.disabled = !known.checked; } } });
    var go = btn(T('pg.danger_go'), 'btn-danger', function () { act(go, 'pages/allow', { domain: domain, peerId: peerId, danger: true }).then(function (r) { if (r) m.close(); }); });
    go.disabled = true;
    var m = D.modal({
      title: T('pg.danger_title'), small: true,
      body: [D.banner('crit', 'warn', domain, T('pg.danger_text')), el('p', { text: T(admin ? 'pg.danger_admin' : 'pg.danger_no') }), admin ? el('label', { class: 'chk' }, [known, el('span', { text: T('pg.danger_known') })]) : null].filter(Boolean),
      foot: admin ? [go, btn(T('pg.danger_keep'), 'btn-primary', function () { m.close(); })] : [btn(T('pg.understood'), 'btn-primary', function () { m.close(); })],
    });
  }

  function confirmDialog(domain, peerId, can, note, device) {
    var pages = hooks.status().pages;
    var f = defaultFor(pages);
    var ask = can === 'ask';
    var go = btn(T(ask ? 'pg.ask_send' : 'pg.allow'), 'btn-primary', function () {
      act(go, ask ? 'pages/ask' : 'pages/allow', ask ? { domain: domain, peerId: peerId } : { domain: domain, peerId: peerId, for: f }).then(function (r) { if (r) m.close(); });
    });
    var m = D.modal({
      title: T(ask ? 'pg.confirm_ask' : 'pg.confirm_title'), small: true,
      body: [
        el('div', { class: 'pg-box' }, [el('b', { class: 'mono pg-d', text: domain }), el('small', { text: T('pg.below') })]),
        device ? el('p', { text: T('pg.device') + ': ' + device }) : null,
        note ? D.banner('info', 'info', note) : null,
        ask ? null : el('div', { class: 'fg' }, [el('span', { class: 'lbl', text: T('pg.how_long') }), select(longs(pages), f, T('pg.how_long'), function (v) { f = forValue(v); })]),
        el('p', { class: 's-hint', text: T(ask ? 'pg.hint_ask' : 'pg.only_device') }),
      ].filter(Boolean),
      foot: [btn(T('common.cancel'), 'btn-ghost', function () { m.close(); }), go],
    });
  }

  function open(domain, peerId, can, note, device) { if (can === 'danger' || can === 'no') dangerDialog(domain, peerId); else confirmDialog(domain, peerId, can, note, device); }

  /** Only the host of a pasted address is sent: the rest may carry a code or a password. */
  function hostOf(v) { var m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/\\?#\s]*@)?([^/\\:?#@\s]+)/i.exec(v.trim()); return m ? m[1] : ''; }

  /** „Adresse eingeben“: the server says first what it is about. */
  function enter(peerId, label) {
    var inp = el('input', { class: 'inp mono pg-in', type: 'text', placeholder: label, 'aria-label': label, autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', maxlength: '2000' });
    var go = btn(T('pg.check'), '', function () { check(); });
    function check() {
      if (!inp.value.trim()) { inp.focus(); return; }
      go.disabled = true;
      D.api('POST', 'pages/check', { domain: hostOf(inp.value), peerId: peerId() }).then(function (r) {
        var p = r.page;
        if (p.can === 'wait') D.toast(T('error.unavailable'), 'error');
        else if (p.can === 'no' && !p.danger) D.toast(T(p.alwaysBlocked ? 'error.page_always_blocked' : 'error.page_not_allowed'), 'error');
        else open(p.domain, p.device.peerId, p.can, p.blocked || p.danger ? null : T('pg.not_blocked'), p.device.name);
      }).catch(D.warn).then(function () { go.disabled = false; });
    }
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); check(); } });
    return el('div', { class: 'btns' }, [inp, go]);
  }

  function renderList() {
    var st = hooks.status();
    var pg = st.pages;
    var c = $('#dn-pages');
    // somebody is typing: leave the card alone
    if (c.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.value) return;
    D.clear(c);
    c.hidden = !pg || (!pg.mode && pg.reason !== 'profile' && pg.reason !== 'children');
    if (c.hidden) return;
    var list = own();
    if (!list.some(function (d) { return d.peerId === ui.peerId; })) ui.peerId = list.length ? list[0].peerId : null;
    var pick = list.length > 1 && pg.mode ? el('span', { class: 'sp pg-dev' }, [el('span', { class: 's-hint', text: T('pg.device') }), select(list.map(function (d) { return { value: d.peerId, label: d.name }; }), ui.peerId, T('pg.device'), function (v) { ui.peerId = Number(v); ui.recent = null; renderList(); load(); })]) : null;
    c.appendChild(head('search', T('pg.title'), pick));
    if (!pg.mode) { c.appendChild(D.banner('', 'lock', D.TO('pgr.' + pg.reason, ''))); return; }
    if (pg.mode === 'ask') c.appendChild(hint(T('pg.hint_ask')));
    c.appendChild(hint(T(pg.recent ? 'pg.hint' : 'pg.hint_typed')));
    if (pg.recent && ui.recent) {
      c.appendChild(ui.recent.length ? el('div', { class: 'rows' }, ui.recent.map(function (e) {
        var b;
        if (!e.danger && isOpen(e.domain, ui.peerId)) b = [tag(T('pg.state_allowed'), 'good')];
        else if (e.asked === 'open') b = [tag(T('pg.state_open'), 'warn')];
        else if (e.danger) b = [tag(T('pg.dangerous'), 'crit'), btn(T(e.can === 'danger' ? 'pg.anyway' : 'pg.why'), 'btn-sm', function () { open(e.domain, ui.peerId, e.can); })];
        else b = e.can === 'allow' || e.can === 'ask' ? [btn(T(e.can === 'ask' ? 'pg.ask' : 'pg.allow'), 'btn-sm', function () { open(e.domain, ui.peerId, e.can); })] : null;
        return row(e.domain, ago(e.agoSeconds) + ' · ' + listName(e.list), b);
      })) : hint(T('pg.none')));
    }
    c.appendChild(enter(function () { return ui.peerId; }, T(pg.recent ? 'pg.enter' : 'pg.enter_only')));
  }

  /** Is the page (or one above it) open on this device already? */
  function isOpen(domain, peerId) {
    return hooks.status().pages.running.some(function (g) { return g.peerId === peerId && (domain === g.domain || domain.slice(-g.domain.length - 1) === '.' + g.domain); });
  }

  function runningRow(g, showBy) {
    return el('div', { class: 'rw' }, [
      el('div', { class: 't' }, [el('b', { class: 'mono pg-d', text: g.domain }), el('small', { text: T('pg.row', { device: g.device, time: D.clock(g.until) }) + (showBy && g.by && !g.byMe ? ' · ' + T('pg.by', { name: g.by.name }) : '') })]),
      el('div', { class: 'btns' }, [g.danger ? tag(T('pg.dangerous'), 'crit') : null, el('b', { class: 'num pg-left', 'data-left': g.until, text: left(g.until) }), btn(T('pg.end'), 'btn-sm', function (ev) { act(ev.currentTarget, 'pages/end', { id: g.id }); })]),
    ]);
  }

  function renderRunning(pg) {
    var c = D.clear($('#dn-running'));
    c.hidden = !pg || !pg.running.length;
    if (c.hidden) { ui.fresh = false; return; }
    c.appendChild(head('check', T('pg.running')));
    c.appendChild(hint(T('pg.running_hint')));
    c.appendChild(el('div', { class: 'rows' }, pg.running.map(function (g) { return runningRow(g, true); })));
    if (ui.fresh) c.appendChild(D.banner('info', 'clock', T('pg.reload_title'), T('pg.reload')));
  }

  function renderAsks(pg) {
    var c = D.clear($('#dn-asks'));
    c.hidden = !pg || !pg.asks.length;
    if (c.hidden) return;
    var tone = { open: 'warn', allowed: 'good', denied: 'crit', expired: 'grey' };
    c.appendChild(head('bell', T('pg.asks')));
    c.appendChild(el('div', { class: 'rows' }, pg.asks.slice().reverse().map(function (a) {
      return row(a.domain, T('pg.asked', { time: D.clock(a.at) }) + (a.device ? ' · ' + a.device.name : ''), [tag(T('pg.state_' + a.state), tone[a.state])]);
    })));
    c.appendChild(hint(T('pg.asks_hint')));
  }

  function renderInbox(pg) {
    var c = D.clear($('#dn-inbox'));
    c.hidden = !pg || !pg.inbox.length;
    if (c.hidden) return;
    pg.inbox.forEach(function (a) {
      // what was picked stays while the list is drawn again
      var f = pg.choices.some(function (x) { return x.for === ui.longs[a.id]; }) ? ui.longs[a.id] : defaultFor(pg);
      c.appendChild(el('section', { class: 'card' }, [
        head('bell', T('pg.inbox', { name: a.name }), tag(T('pg.open'), 'warn')),
        el('div', { class: 'rows' }, [row(a.domain, T('pg.inbox_row', { time: D.clock(a.at), device: a.device ? a.device.name : '–' }) + (a.list ? ' · ' + T('pg.blocked_by', { list: listName(a.list) }) : ''), a.danger ? [tag(T('pg.dangerous'), 'crit')] : null)]),
        a.danger ? D.banner('crit', 'warn', T('pg.danger_title'), T('pg.inbox_danger')) : (a.can === 'allow' ? null : hint(T(a.can === 'wait' ? 'pg.wait' : 'error.page_always_blocked'))),
        el('div', { class: 'btns' }, [
          a.can !== 'allow' ? null : select(longs(pg), f, T('pg.how_long'), function (v) { f = ui.longs[a.id] = forValue(v); }),
          a.can !== 'allow' ? null : btn(T('pg.allow'), 'btn-primary', function (ev) { act(ev.currentTarget, 'pages/answer', { id: a.id, allow: true, for: f }); }, 'check'),
          btn(T('pg.deny'), '', function (ev) { act(ev.currentTarget, 'pages/answer', { id: a.id, allow: false }); }),
        ]),
        hint(T('pg.inbox_hint', { name: a.name })),
      ]));
    });
  }

  function renderChildren(pg) {
    var c = $('#dn-children');
    if (c.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.value) return;
    D.clear(c);
    c.hidden = !pg || !pg.children.length;
    if (c.hidden) return;
    var devices = [];
    pg.children.forEach(function (k) { k.devices.forEach(function (d) { devices.push({ value: d.peerId, label: k.name + ' · ' + d.name }); }); });
    if (!devices.some(function (d) { return d.value === ui.kid; })) ui.kid = devices[0].value;
    c.appendChild(head('users', T('pg.children'), devices.length > 1 ? el('span', { class: 'sp pg-dev' }, [select(devices, ui.kid, T('pg.device'), function (v) { ui.kid = Number(v); })]) : el('span', { class: 's-hint sp', text: devices[0].label })));
    c.appendChild(hint(T('pg.children_hint')));
    var run = [];
    pg.children.forEach(function (k) { run = run.concat(k.running); });
    if (run.length) c.appendChild(el('div', { class: 'rows' }, run.map(function (g) { return runningRow(g, true); })));
    c.appendChild(enter(function () { return ui.kid; }, T('pg.enter_only')));
  }

  function render() {
    var st = hooks.status();
    var pg = st && st.pages;
    renderInbox(pg);
    renderRunning(pg);
    renderAsks(pg);
    renderList();
    renderChildren(pg);
  }

  window.DNP = {
    mount: function (h) {
      hooks = h;
      setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
      setInterval(function () {
        var nodes = document.querySelectorAll('[data-left]');
        for (var i = 0; i < nodes.length; i++) nodes[i].textContent = left(nodes[i].getAttribute('data-left'));
      }, 5000);
      return { render: render, load: load };
    },
  };
})();
