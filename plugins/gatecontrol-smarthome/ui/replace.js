/* Gateway ersetzen (since 1.26.0, server/replace.js): the banner of the main page and the dialog — 1 the new gateway,
   2 what moves, 3 pairing anew (the move stays open, also for days), 4 finish. window.SH_REPLACE for ui/admin.js.
   Since 1.27.0, where GateControl offers it (≥ 1.354.0): step 1 connects a GateControl gateway with one click, step 3
   shows the time left of pairing and what turned up, and searches lamps nearby over Touchlink. */
(function () {
  'use strict';
  var S = window.SH, T = S.T, $ = S.$, el = S.el;
  var hooks = { reload: function () { return Promise.resolve(); }, connect: function () {} };
  var st = { page: 0, old: null, places: [], preview: null, rep: null, timer: null, last: null, busy: false,
    joinUntil: 0, tick: null, tl: null, tlTimer: null, tlSince: 0, connTimer: null };
  var bannerAct = null;

  function warn(e) { S.toast((e && e.message) || T('common.error'), 'error'); }
  function pill(text, tone) { return el('span', { class: 'sh-pill' + (tone ? ' is-' + tone : ''), text: text }); }
  function devicesText(n) { return n === 1 ? T('replace.devices_one') : T('replace.devices', { n: n }); }
  function row(title, sub, right) {
    return el('li', { class: 'sh-gw-row' }, [el('span', { class: 'sh-gw-text' }, [el('strong', { text: title }), sub ? el('span', { class: 'sh-sub', text: sub }) : null]), right || null]);
  }
  function showError(e) { var n = $('#sh-r-error'); n.textContent = (e && e.message) || T('common.error'); n.hidden = false; }

  // ─── Banner ───────────────────────────────────

  function renderBanner(r) {
    var box = $('#sh-replace');
    var list = (r && r.active) || [];
    var open = list.filter(function (a) { return a.state === 'open'; })[0];
    var late = list.filter(function (a) { return a.state === 'done'; })[0];
    var s = r && r.suggestion;
    bannerAct = null;
    if (open) {
      $('#sh-replace-text').textContent = T('replace.banner.open', { moved: open.moved, total: open.total, old: open.old.name, new: open.new.name });
      $('#sh-replace-go').textContent = T('replace.banner.continue');
      bannerAct = function () { resume(open.id); };
    } else if (s) {
      $('#sh-replace-text').textContent = T('replace.banner.suggest', { old: s.old.name, days: s.days, new: s.new.name });
      $('#sh-replace-go').textContent = T('replace.banner.replace');
      bannerAct = function () { start(s.old.key, s.new.key); };
    } else if (late) {
      $('#sh-replace-text').textContent = late.waiting === 1 ? T('replace.banner.late_one', { old: late.old.name }) : T('replace.banner.late', { n: late.waiting, old: late.old.name });
      $('#sh-replace-go').textContent = T('replace.banner.view');
      bannerAct = function () { resume(late.id); };
    }
    box.hidden = !bannerAct;
  }
  function refresh() {
    return S.api('GET', 'replace').then(function (r) { st.last = r; renderBanner(r); return r; }, function () { $('#sh-replace').hidden = true; return null; });
  }
  $('#sh-replace-go').addEventListener('click', function () { if (bannerAct) bannerAct(); });

  // ─── Dialog ───────────────────────────────────

  function stopPoll() { if (st.timer) { clearTimeout(st.timer); st.timer = null; } }
  function show(page) {
    st.page = page;
    [1, 2, 3, 4].forEach(function (i) { $('#sh-r-p' + i).hidden = i !== page; });
    $('#sh-r-error').hidden = true;
    var undo = $('#sh-r-undo'), cancel = $('#sh-r-cancel'), next = $('#sh-r-next');
    undo.hidden = true; next.hidden = false; next.disabled = false; next.className = 'btn btn-primary';
    if (page === 1) { cancel.textContent = T('common.cancel'); next.textContent = T('replace.next'); $('#sh-r-title').textContent = T('replace.title', { name: st.old.name }); }
    if (page === 2) { cancel.textContent = T('replace.back'); next.textContent = T('replace.start'); $('#sh-r-title').textContent = T('replace.title', { name: st.old.name }); }
    if (page === 3) {
      var done = st.rep && st.rep.state !== 'open';
      undo.hidden = !(st.rep && st.rep.can.undo);
      cancel.textContent = done ? T('common.close') : T('replace.later');
      next.textContent = T('replace.finish'); next.className = 'btn';
      next.hidden = done;
    }
    if (page === 4) { cancel.textContent = T('replace.back'); next.textContent = T('replace.finish_go'); $('#sh-r-title').textContent = T('replace.finish_title'); }
  }

  /** Step 1: the new gateway (`want`: the one the banner proposed). */
  function start(oldKey, want) {
    stopPoll();
    // a move of this gateway is open: go on with it
    var open = st.last && (st.last.active || []).filter(function (a) { return a.state === 'open' && a.old.key === oldKey; })[0];
    if (open) return resume(open.id);
    st.tl = null; st.joinUntil = 0; stopTl();
    $('#sh-r-tl').hidden = true;
    return candidates(oldKey, want).then(function () {
      show(1);
      S.openModal('sh-replace-modal', 'input[name="sh-r-place"]:checked');
    }, warn);
  }

  /** GateControl gateways to connect with one click (r.connect; null: GateControl does not offer it). */
  function renderConnect(list) {
    var box = $('#sh-r-connect');
    var host = S.clear($('#sh-r-connect-list'));
    var items = Array.isArray(list) ? list : [];
    box.hidden = !items.length;
    $('#sh-r-oneclick').textContent = T(items.length ? 'replace.oneclick_here' : 'replace.oneclick');
    items.forEach(function (g) {
      var running = g.connect && g.connect.state === 'running';
      var btn = el('button', { type: 'button', class: 'btn btn-sm btn-primary', text: T('replace.connect_go'), disabled: running,
        'aria-label': T('replace.connect_go') + ': ' + g.name, on: { click: function () { connectGateway(g, btn, sub); } } });
      var sub = el('span', { class: 'sh-sub', text: running ? T('replace.connect_running') : T('replace.connect_sub') });
      host.appendChild(el('li', { class: 'sh-gw-row' }, [el('span', { class: 'sh-gw-text' }, [el('strong', { text: g.name }), sub]),
        el('span', { class: 'sh-gw-acts' }, [pill(g.online ? T('replace.online') : T('replace.offline'), g.online ? 'good' : 'warn'), btn])]));
      if (running) waitConnect(g, btn, sub);
    });
  }
  function connectFailed(c, btn, sub) {
    btn.disabled = false; sub.textContent = T('replace.connect_sub');
    var key = 'replace.connect.err.' + ((c && c.code) || 'failed');
    showError({ message: T(key) === key ? T('replace.connect.err.failed') : T(key) });
  }
  function connectDone(c, btn, sub) {
    if (c && c.state === 'done') {
      S.toast(T('replace.connected', { name: c.name }), 'good');
      return hooks.reload().then(function () { return candidates(st.old.key, c.place); }).then(function () { show(1); }, warn);
    }
    if (c && c.state === 'running') return waitConnect({ id: Number(btn.getAttribute('data-gw')) }, btn, sub);
    return connectFailed(c, btn, sub);
  }
  function waitConnect(g, btn, sub) {
    btn.setAttribute('data-gw', String(g.id));
    clearTimeout(st.connTimer);
    st.connTimer = setTimeout(function () {
      if ($('#sh-replace-modal').hidden || st.page !== 1) return;
      S.api('GET', 'replace/connect?gateway=' + Number(g.id)).then(function (r) { connectDone(r.connect, btn, sub); }, function (e) { btn.disabled = false; showError(e); });
    }, 3000);
  }
  function connectGateway(g, btn, sub) {
    $('#sh-r-error').hidden = true;
    btn.disabled = true; btn.setAttribute('data-gw', String(g.id));
    sub.textContent = T('replace.connect_running');
    S.api('POST', 'replace/connect', { gateway: g.id }).then(function (r) { connectDone(r.connect, btn, sub); }, function (e) {
      btn.disabled = false; sub.textContent = T('replace.connect_sub'); showError(e);
    });
  }

  /** The places of step 1 (anew after a gateway was connected: `want` is then chosen). */
  function candidates(oldKey, want) {
    return S.api('GET', 'replace/candidates?old=' + encodeURIComponent(oldKey)).then(function (r) {
      st.old = r.old; st.places = r.places || []; st.rep = null; st.preview = null;
      var host = S.clear($('#sh-r-places'));
      var pick = want || (st.places.filter(function (p) { return p.fresh && p.online; })[0] || st.places[0] || {}).key;
      if (!st.places.length) host.appendChild(el('p', { class: 'sh-sub', text: T('replace.none') }));
      st.places.forEach(function (p) {
        var input = el('input', { type: 'radio', name: 'sh-r-place', value: p.key });
        if (p.key === pick) input.checked = true;
        var right = el('span', { class: 'sh-gw-acts' }, [p.fresh ? pill(T('replace.fresh'), 'info') : null, pill(p.online ? T('replace.online') : T('replace.offline'), p.online ? 'good' : 'warn')]);
        host.appendChild(el('label', { class: 'sh-opt' }, [input, el('span', { class: 'sh-opt-text' }, [el('strong', { text: p.name }),
          el('span', { class: 'sh-sub', text: T('replace.kind.' + p.kind) + ' · ' + devicesText(p.devices) })]), right]));
      });
      if (st.old.kind === 'deconz' || st.places.length) {
        host.appendChild(el('label', { class: 'sh-opt' }, [el('input', { type: 'radio', name: 'sh-r-place', value: 'other' }), el('span', { class: 'sh-opt-text' }, [
          el('strong', { text: T('replace.other') }), el('span', { class: 'sh-sub', text: T('replace.other_sub') })])]));
      }
      if (!$('input[name="sh-r-place"]:checked') && $('input[name="sh-r-place"]')) $('input[name="sh-r-place"]').checked = true;
      renderConnect(r.connect);
    });
  }

  /** Step 2: what moves, what not. */
  function renderPreview(p) {
    var host = S.clear($('#sh-r-what'));
    host.appendChild(row(devicesText(p.devices), T('replace.row.devices_sub', { lights: p.lights, sensors: p.sensors }), pill(T('replace.pill.move'), 'good')));
    host.appendChild(row(T('replace.row.chains', { n: p.chains, rooms: p.heating_rooms }), T('replace.row.chains_sub'), pill(T('replace.pill.move'), 'good')));
    if (p.groups) host.appendChild(row(T('replace.row.groups', { n: p.groups }), T(p.new.kind === 'deconz' ? 'replace.row.groups_deconz' : 'replace.row.groups_z2m'), pill(T('replace.pill.new'), 'info')));
    if (p.old.kind === 'deconz') {
      host.appendChild(row(T('replace.row.scenes'), T('replace.row.scenes_sub', { n: p.scenes }) + (p.cross ? ' ' + T('replace.row.scenes_cross') : ''), pill(T('replace.pill.lost'), 'warn')));
    }
  }

  /** Step 3: the move (open until it is finished; later the devices that still wait). */
  function renderRep(v) {
    st.rep = v;
    $('#sh-r-title').textContent = v.state === 'open' ? T('replace.progress', { moved: v.moved, total: v.total }) : T('replace.done_title');
    var open = v.state === 'open';
    $('#sh-r-join').hidden = !v.can.join;
    $('#sh-r-touchlink').hidden = !v.can.touchlink;
    var z = $('#sh-r-join-z2m');
    z.hidden = v.can.join; z.textContent = T('replace.join_z2m', { name: v.new.name });
    if (!v.can.touchlink) { $('#sh-r-tl').hidden = true; stopTl(); }
    var until = v.join && v.join.until ? Date.parse(v.join.until) : 0;
    if (until > st.joinUntil || !open) st.joinUntil = open ? until : 0;
    countdown();
    renderFound(open ? v.found : null);
    $('#sh-r-open-note').hidden = !open;
    var lead = $('#sh-r-done-lead');
    lead.hidden = open; lead.textContent = T('replace.done_lead', { new: v.new.name });
    var host = S.clear($('#sh-r-devices'));
    var list = v.devices.filter(function (d) { return open ? d.status !== 'removed' : d.status === 'waiting'; });
    // as the draft: the moved ones first, then those that wait
    list.sort(function (a, b) { return (a.status === b.status) ? 0 : (a.status === 'moved' ? -1 : 1); });
    list.forEach(function (d) {
      var sub;
      if (d.status === 'moved') sub = T('replace.item.moved');
      else if (d.hint === 'lamp') sub = T(v.can.touchlink ? 'replace.item.lamp_tl' : 'replace.item.lamp');
      else if (d.hint === 'sensor') sub = T('replace.item.sensor');
      else sub = T('replace.item.other');
      host.appendChild(row(d.name, sub, pill(T(d.status === 'moved' ? 'replace.pill.moved' : 'replace.pill.waiting'), d.status === 'moved' ? 'good' : null)));
    });
    var parts = [];
    if (v.groups.length) parts.push(T('replace.summary.groups', { done: v.groups.filter(function (g) { return g.status === 'moved'; }).length, n: v.groups.length }));
    if (v.rules.length) parts.push(T('replace.summary.chains', { done: v.rules.filter(function (g) { return g.status === 'moved'; }).length, n: v.rules.length }));
    var sum = $('#sh-r-summary');
    sum.hidden = !parts.length || !open; sum.textContent = parts.join(' · ');
    var failed = S.clear($('#sh-r-failed'));
    v.rules.filter(function (x) { return x.status === 'failed'; }).forEach(function (x) {
      failed.appendChild(el('p', { class: 'sh-sub is-warn', text: T('replace.failed', { name: x.name, reason: T('replace.failed.' + (x.reason || 'chains')) }) }));
    });
  }
  // ─── Pairing: the time left, what turned up ─────

  function mmss(ms) { var t = Math.max(0, Math.ceil(ms / 1000)); var m = Math.floor(t / 60), x = t % 60; return m + ':' + (x < 10 ? '0' : '') + x; }
  function countdown() {
    clearTimeout(st.tick); st.tick = null;
    var left = st.joinUntil - Date.now();
    var n = $('#sh-r-join-left');
    n.hidden = left <= 0 || st.page !== 3;
    if (left <= 0) return;
    n.textContent = T('replace.join_left', { time: mmss(left) });
    st.tick = setTimeout(countdown, 1000);
  }
  function renderFound(list) {
    var items = Array.isArray(list) ? list : [];
    $('#sh-r-found-box').hidden = !items.length;
    var host = S.clear($('#sh-r-found'));
    items.forEach(function (d) {
      var sub, tone = null;
      if (d.status === 'moved') { sub = T('replace.found.moved', { name: d.match || d.name }); tone = 'good'; }
      else if (d.status === 'pairing') sub = d.match ? T('replace.found.pairing_match', { name: d.match }) : T('replace.found.pairing');
      else { sub = T('replace.found.new'); tone = 'info'; }
      host.appendChild(row(d.name, sub, pill(T(d.status === 'moved' ? 'replace.pill.moved' : (d.status === 'pairing' ? 'replace.pill.pairing' : 'replace.pill.new_device')), tone)));
    });
  }

  // ─── Touchlink: search, show, blink, reset ─────

  function stopTl() { if (st.tlTimer) { clearTimeout(st.tlTimer); st.tlTimer = null; } }
  function renderTl(r) {
    st.tl = r;
    var box = $('#sh-r-tl'); box.hidden = false;
    var stateN = $('#sh-r-tl-state');
    var host = S.clear($('#sh-r-tl-list'));
    var scanning = r.state === 'scanning' || r.pending;
    var hits = r.results || [];
    if (scanning) stateN.textContent = T('replace.tl.scanning');
    else if (r.error) stateN.textContent = T('replace.tl.failed');
    else if (!hits.length) stateN.textContent = T('replace.tl.none') + ' ' + T('replace.tl.hint');
    else stateN.textContent = (hits.length === 1 ? T('replace.tl.found_one') : T('replace.tl.found', { n: hits.length })) + (r.own ? ' ' + T('replace.tl.own', { n: r.own }) : '');
    if (scanning) return;
    hits.forEach(function (h) {
      var title = h.match || h.name || [h.manufacturer, h.model].filter(Boolean).join(' ') || h.ieee;
      var sub = [h.match ? [h.manufacturer, h.model].filter(Boolean).join(' ') : null, h.signal ? T('replace.tl.signal.' + h.signal) : null, h.ieee].filter(Boolean).join(' · ');
      var blink = el('button', { type: 'button', class: 'btn btn-sm', text: T('replace.tl.identify'), 'aria-label': T('replace.tl.identify') + ': ' + title,
        on: { click: function () { tlAction('identify', h, blink); } } });
      var reset = el('button', { type: 'button', class: 'btn btn-sm btn-primary', text: T('replace.tl.reset'), 'aria-label': T('replace.tl.reset') + ': ' + title,
        on: { click: function () { tlAction('reset', h, reset); } } });
      host.appendChild(row(title, sub, el('span', { class: 'sh-gw-acts' }, [h.match ? pill(T('replace.tl.old'), 'info') : null, blink, reset])));
    });
  }
  function tlPoll() {
    stopTl();
    if (!st.rep || st.page !== 3 || $('#sh-replace-modal').hidden) return;
    st.tlTimer = setTimeout(function () {
      S.api('GET', 'replace/' + st.rep.id + '/touchlink').then(function (r) {
        // the search needs a moment to start; zigbee2mqtt up to 2 minutes
        var young = Date.now() - st.tlSince < 4000;
        renderTl({ state: r.state, results: r.results, own: r.own, error: r.error, pending: young && r.state !== 'scanning' });
        if ((r.state === 'scanning' || young) && Date.now() - st.tlSince < 150000) tlPoll();
      }, function (e) { renderTl({ state: 'idle', results: [], error: true }); showError(e); });
    }, 2500);
  }
  function tlAction(action, h, btn) {
    var v = st.rep; if (!v) return;
    var go = function () {
      btn.disabled = true;
      return S.api('POST', 'replace/' + v.id + '/touchlink/' + action, { ieee: h.ieee }).then(function (r) {
        if (action === 'identify') { S.toast(T('replace.tl.identified'), 'good'); return; }
        S.toast(T('replace.tl.reset_done'), 'good');
        if (r && r.until) { st.joinUntil = Math.max(st.joinUntil, Date.parse(r.until)); countdown(); }
      }, showError).then(function () { btn.disabled = false; poll(); });
    };
    if (action === 'identify') return go();
    stopPoll();
    return S.confirm(T('replace.touchlink_confirm'), T('replace.touchlink_go'), false).then(function (ok) { return ok ? go() : poll(); });
  }

  function poll() {
    stopPoll();
    if (st.page !== 3 || !st.rep || $('#sh-replace-modal').hidden) return;
    st.timer = setTimeout(function () {
      S.api('GET', 'replace/' + st.rep.id).then(function (r) { if (st.page === 3) { renderRep(r.replacement); show(3); } poll(); }, function () { poll(); });
    }, 5000);
  }
  function resume(id) {
    stopAll();
    st.tl = null; st.joinUntil = 0;
    $('#sh-r-tl').hidden = true;
    return S.api('GET', 'replace/' + Number(id)).then(function (r) {
      st.old = r.replacement.old;
      renderRep(r.replacement);
      show(3);
      S.openModal('sh-replace-modal', '#sh-r-cancel');
      poll();
    }, warn);
  }

  /** Step 4: what happens to the devices that did not come. */
  function renderFinish(v) {
    var left = v.devices.filter(function (d) { return d.status === 'waiting'; });
    $('#sh-r-f-lead').textContent = left.length ? T('replace.finish_lead', { moved: v.moved, total: v.total, n: left.length }) : T('replace.finish_all', { total: v.total });
    var host = S.clear($('#sh-r-f-list'));
    left.forEach(function (d) { host.appendChild(row(d.name, T('replace.finish_last_seen'))); });
    $('#sh-r-f-rest').hidden = !left.length;
    $('input[name="sh-r-rest"][value="keep"]').checked = true;
    $('#sh-r-f-note').textContent = T(v.old.kind === 'deconz' ? 'replace.finish_note_deconz' : 'replace.finish_note_z2m', { old: v.old.name });
  }

  function stopAll() { stopPoll(); stopTl(); clearTimeout(st.tick); st.tick = null; clearTimeout(st.connTimer); }
  function leave() { stopAll(); S.closeModal('sh-replace-modal'); }
  function after(msg, select) { leave(); S.toast(msg, 'good'); return hooks.reload(select).then(refresh); }

  $('#sh-r-cancel').addEventListener('click', function () {
    if (st.page === 2) return show(1);
    if (st.page === 4) { show(3); return poll(); }
    leave();
    if (st.page === 3) refresh();
  });
  $('#sh-r-next').addEventListener('click', function () {
    if (st.busy) return;
    var btn = $('#sh-r-next');
    var done = function () { st.busy = false; btn.disabled = false; };
    if (st.page === 1) {
      var c = $('input[name="sh-r-place"]:checked');
      if (!c) return;
      if (c.value === 'other') { leave(); hooks.connect(); return; }
      st.busy = true; btn.disabled = true;
      S.api('GET', 'replace/preview?old=' + encodeURIComponent(st.old.key) + '&new=' + encodeURIComponent(c.value)).then(function (r) {
        st.preview = r.preview; renderPreview(r.preview); show(2);
      }, showError).then(done);
      return;
    }
    if (st.page === 2) {
      st.busy = true; btn.disabled = true;
      S.api('POST', 'replace', { old: st.preview.old.key, new: st.preview.new.key }).then(function (r) {
        S.toast(T('replace.started'), 'good');
        renderRep(r.replacement); show(3); poll(); refresh();
      }, showError).then(done);
      return;
    }
    if (st.page === 3) { stopPoll(); renderFinish(st.rep); show(4); return; }
    if (st.page === 4) {
      var rest = ($('input[name="sh-r-rest"]:checked') || {}).value || 'keep';
      st.busy = true; btn.disabled = true;
      var nw = st.rep.new;
      S.api('POST', 'replace/' + st.rep.id + '/finish', { rest: rest }).then(function () {
        return after(T('replace.finished'), nw.kind === 'deconz' ? 'd:' + nw.key.slice(2) : 'b:' + nw.key.slice(2));
      }, showError).then(done);
    }
  });
  $('#sh-r-undo').addEventListener('click', function () {
    var v = st.rep; if (!v) return;
    stopPoll();
    S.confirm(T('replace.undo_confirm', { old: v.old.name }), T('replace.undo'), true).then(function (ok) {
      if (!ok) return poll();
      return S.api('POST', 'replace/' + v.id + '/undo').then(function () { return after(T('replace.undone')); }, function (e) { showError(e); poll(); });
    });
  });
  $('#sh-r-join').addEventListener('click', function () {
    var v = st.rep; if (!v) return;
    var btn = $('#sh-r-join'); btn.disabled = true;
    S.api('POST', 'replace/' + v.id + '/join').then(function (r) {
      S.toast(T('replace.joined'), 'good');
      if (r && r.until) { st.joinUntil = Date.parse(r.until); countdown(); }
    }, warn).then(function () { btn.disabled = false; });
  });
  $('#sh-r-touchlink').addEventListener('click', function () {
    var v = st.rep; if (!v) return;
    var btn = $('#sh-r-touchlink'); btn.disabled = true;
    $('#sh-r-error').hidden = true;
    S.api('POST', 'replace/' + v.id + '/touchlink').then(function () {
      st.tlSince = Date.now();
      renderTl({ state: 'scanning', results: [] });
      tlPoll();
    }, showError).then(function () { btn.disabled = false; });
  });
  $('#sh-replace-modal').addEventListener('sh:close', stopAll);

  window.SH_REPLACE = {
    /** hooks: reload(sourceKey) → Promise (the page's gateways anew), connect() (the dialog "Phoscon verbinden") */
    init: function (h) { Object.keys(h || {}).forEach(function (k) { hooks[k] = h[k]; }); },
    refresh: refresh,
    open: start,
    resume: resume,
  };
}());
