/* Mail (gatecontrol-mail) — the portal tab (mockups Main, Menue, MenueNeu, Lesen, Schreiben, Ablegen, Konto, Einladung):
 *
 *   menu     Alle Posteingänge, Zum Ablegen, Ausgang, the accounts with their folders; at its foot (since 1.3.0) the
 *            settings on the left, Kontakte and Kalender on the right (an account is added in the settings). Since 1.3.4
 *            the folders as a tree (ui/foldertree.js): an arrow opens or closes a folder's children, a closed parent
 *            counts the unread mail below it; the account row stands for the inbox, so its children are on top
 *   list     Relevant / Sonstige in posteingänge, search, more on scrolling; live reload on the event 'mail' (and of the open
 *            mail whose body was still loading: the event names its messageId). Since 1.13.0 (mockup Mehrfachauswahl,
 *            frame 6) a box per row, Shift-click for a range, „Alle N auswählen“ (the whole folder / tab, also not loaded)
 *            and a bar for the selected mails: archive, delete (asked when „Vor dem Löschen fragen“ is on, always for
 *            good in the trash), move and copy (a folder of the account), read / unread, flag, spam; „Rückgängig“ in
 *            the snackbar
 *   mail     AI bar (Kurz gesagt, Zu tun — into the family calendar —, reply suggestions), attachments (download, "In Drive
 *            speichern" with Drive's suggestion, another folder, "Immer für diesen Absender"), pictures only on request,
 *            the conversation, answer / forward / archive / delete / move to Sonstige
 *   write    from which account, recipients with suggestions, attachments from the device (GC.upload) or from Drive (a copy
 *            or a link), warnings, send with 10 s to undo, send later
 *   accounts add one (password, app password, IMAP, Microsoft by device code), change it, sign in again, remove it;
 *            calendar and contacts of an account on or off; Microsoft without the calendar / contact rights: „Neu anmelden“
 *   areas    since 1.3.0 also Kalender (ui/calendar.js) and Kontakte (ui/contacts.js) — the same menu, its content per
 *            area; the invitation card of a mail comes from ui/calendar.js. Both get this file's helpers (attach(ui)).
 *
 * The plugin API through GC.call (answers JSON, errors { error: { code } }). The mail's HTML (sanitized by GateControl)
 * is shown in a shadow root; its pictures load only when allowed (as data: URLs — the frame has no network of its own).
 * Text only through textContent / attributes, never innerHTML — except the sanitized mail and the editor's own text.
 */
(function () {
  'use strict';

  var CTX = window.MP_CTX || { texts: {}, lang: 'de' };
  var LOCALE = CTX.lang === 'en' ? 'en-GB' : 'de-DE';
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };

  function T(k, p) {
    var s = CTX.texts && CTX.texts[k] != null ? String(CTX.texts[k]) : k;
    if (p) Object.keys(p).forEach(function (x) { s = s.split('{{' + x + '}}').join(String(p[x])); });
    return s;
  }

  var ICONS = {
    inbox: 'M3 13h5l2 3h4l2-3h5|M5 5h14l2 8v6H3v-6z',
    mail: 'M4 6h16v12H4z|M4 7l8 6 8-6',
    pen: 'M4 20h4L19 9l-4-4L4 16z',
    search: 'M11 18a7 7 0 1 0 0-14a7 7 0 1 0 0 14|M21 21l-5-5',
    plus: 'M12 5v14M5 12h14',
    close: 'M6 6l12 12M18 6L6 18',
    back: 'M15 6l-6 6 6 6',
    menu: 'M4 7h16M4 12h16M4 17h16',
    reply: 'M10 9V5l-7 7 7 7v-4c5 0 8 1 11 5-1-6-4-10-11-11',
    replyAll: 'M7 9V5L0 12l7 7v-4|M13 9V5l-7 7 7 7v-4c5 0 8 1 11 5-1-6-4-10-11-11',
    forward: 'M14 9V5l7 7-7 7v-4c-5 0-8 1-11 5 1-6 4-10 11-11',
    archive: 'M3 5h18v4H3z|M5 9v10h14V9|M10 13h4',
    trash: 'M4 7h16|M10 11v6M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3',
    flag: 'M5 21V4h11l-2 4 2 4H5',
    unread: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
    clip: 'M21 12l-8.5 8.5a5 5 0 0 1-7-7L14 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 8',
    spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
    drive: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z',
    folder: 'M3 6h6l2 2h10v11H3z',
    file: 'M6 3h9l4 4v14H6z|M14 3v5h5',
    image: 'M4 5h16v14H4z|M4 16l5-5 4 4 3-3 4 4',
    cal: 'M4 6h16v14H4z|M4 10h16|M8 3v4M16 3v4',
    other: 'M4 6h16|M4 12h10|M4 18h6',
    gear: 'M12 15a3 3 0 1 0 0-6a3 3 0 1 0 0 6|M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2',
    send: 'M3 11l18-8-8 18-2-8z',
    clock: 'M12 21a9 9 0 1 0 0-18a9 9 0 1 0 0 18|M12 7v5l3 3',
    link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1|M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    warn: 'M12 3l10 18H2z|M12 10v4M12 17h.01',
    person: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8|M4 21c0-4 4-6 8-6s8 2 8 6',
    people: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7|M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5|M16 4.5a3.5 3.5 0 0 1 0 6.5|M18 14.5c2.4.6 4 2.4 4 5.5',
    phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
    edit: 'M4 20h4L19 9l-4-4L4 16z|M13 7l4 4',
    pin: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z|M12 11a2 2 0 1 0 0-4a2 2 0 1 0 0 4',
    video: 'M3 7h12v10H3z|M15 10l6-3v10l-6-3',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4z|M10 21h4',
    check: 'M5 12l5 5 9-10',
    left: 'M15 6l-6 6 6 6',
    right: 'M9 6l6 6-6 6',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    upload: 'M12 16V4|M7 9l5-5 5 5|M4 20h16',
    download: 'M12 4v12|M7 11l5 5 5-5|M4 20h16',
    merge: 'M6 4v5a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6|M18 4v5a6 6 0 0 1-6 6',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
    unlink: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-3.5-8.5|M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 3.5 8.5|M4 4l16 16',
    repeat: 'M17 2l3 3-3 3|M4 11V9a4 4 0 0 1 4-4h12|M7 22l-3-3 3-3|M20 13v2a4 4 0 0 1-4 4H4',
    // since 1.13.0 (mockup Mehrfachauswahl)
    minus: 'M6 12h12',
    move: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M10 13h6M13 10l3 3-3 3',
    copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z|M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
    spam: 'M12 3L4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z|M9.5 9.5l5 5M14.5 9.5l-5 5',
    read: 'M3 10.5L12 4l9 6.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M3 10.5l9 6 9-6',
  };
  function icon(name, size) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('width', String(size || 16));
    s.setAttribute('height', String(size || 16));
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.9');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    (ICONS[name] || '').split('|').forEach(function (d) { var p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.appendChild(p); });
    return s;
  }
  function h(tag, o, kids) {
    var n = document.createElement(tag);
    var opts = o || {};
    Object.keys(opts).forEach(function (k) {
      var v = opts[k];
      if (v === undefined || v === null) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = String(v);
      else if (k === 'attrs') Object.keys(v).forEach(function (a) { if (v[a] !== undefined && v[a] !== null && v[a] !== false) n.setAttribute(a, v[a] === true ? '' : String(v[a])); });
      else if (k === 'on') Object.keys(v).forEach(function (e) { n.addEventListener(e, v[e]); });
      else if (k === 'style') n.setAttribute('style', v);
      else if (k === 'hidden' || k === 'disabled' || k === 'checked' || k === 'selected') n[k] = !!v;
      else if (k === 'value' || k === 'type' || k === 'placeholder' || k === 'id' || k === 'title') n[k] = v;
      else n.setAttribute(k, String(v));
    });
    add(n, kids);
    return n;
  }
  function add(n, kids) {
    (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) add(n, c);
      else n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
  }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }
  function btn(label, onClick, o) {
    var x = o || {};
    return h('button', { type: 'button', class: 'dp-btn' + (x.primary ? ' dp-btn-primary' : '') + (x.danger ? ' dp-btn-danger' : '') + (x.small ? ' dp-btn-sm' : '') + (x.cls ? ' ' + x.cls : ''), disabled: x.disabled, on: { click: onClick } },
      [x.icon ? icon(x.icon) : null, label ? h('span', { text: label }) : null]);
  }
  function ibtn(name, label, onClick, cls) {
    return h('button', { type: 'button', class: 'dp-ib' + (cls ? ' ' + cls : ''), attrs: { 'aria-label': label, title: label }, on: { click: onClick } }, icon(name));
  }
  var toastTimer = null;
  function toast(text, kind) {
    var t = $('mp-toast');
    t.textContent = text;
    t.className = 'dp-toast' + (kind === 'error' ? ' is-error' : '');
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, kind === 'error' ? 6000 : 3000);
  }
  var snackTimer = null;
  function snack(text, undoLabel, onUndo, ms) {
    var s = $('mp-snack');
    clear(s);
    add(s, [h('span', { text: text }), undoLabel ? h('button', { type: 'button', class: 'dp-snack-undo', text: undoLabel, on: { click: function () { s.hidden = true; onUndo(); } } }) : null]);
    s.hidden = false;
    if (snackTimer) clearTimeout(snackTimer);
    snackTimer = setTimeout(function () { s.hidden = true; }, ms || 4000);
  }
  function copyText(text) {
    var value = String(text == null ? '' : text);
    var ok = false;
    var ta = h('textarea', { attrs: { readonly: true, 'aria-hidden': 'true', tabindex: '-1', style: 'position:fixed;left:-9999px' } });
    ta.value = value;
    document.body.appendChild(ta);
    try { ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) { toast(T('p.copied')); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(value).then(function () { toast(T('p.copied')); }, function () { toast(T('p.copy_failed'), 'error'); });
    else toast(T('p.copy_failed'), 'error');
  }

  // ── formats ──────────────────────────────────────────────

  function fmtSize(n) {
    var b = Number(n) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1048576) return Math.round(b / 1024) + ' KB';
    if (b < 1073741824) return (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', CTX.lang === 'en' ? '.' : ',') + ' MB';
    return (b / 1073741824).toFixed(1).replace('.', CTX.lang === 'en' ? '.' : ',') + ' GB';
  }
  function fmtTime(ms) {
    var d = new Date(ms);
    var now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
    var y = new Date(now.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return T('p.yesterday');
    if (now - d < 6 * 86400000) return d.toLocaleDateString(LOCALE, { weekday: 'short' });
    return d.toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: d.getFullYear() === now.getFullYear() ? undefined : '2-digit' });
  }
  function fmtFull(ms) { return new Date(ms).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }); }
  function initials(s) {
    var w = String(s || '').replace(/[<>"@].*$/, '').trim().split(/\s+/).filter(Boolean);
    return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }
  function extOf(name) { var i = String(name || '').lastIndexOf('.'); return i > 0 ? String(name).slice(i + 1, i + 5).toUpperCase() : 'FILE'; }

  // ── the API ──────────────────────────────────────────────

  function qs(q) {
    var parts = [];
    Object.keys(q || {}).forEach(function (k) { if (q[k] !== undefined && q[k] !== null && q[k] !== '') parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(q[k])); });
    return parts.length ? '?' + parts.join('&') : '';
  }
  function codeErr(code, extra) { var e = new Error(code); e.code = code; e.extra = extra || null; return e; }
  // the window an answer belongs to (the one that was open when it was asked for, null: none) while that answer is dealt with
  var mine;
  /** The promise of an answer: what is done with it closes the window it was asked for in, never one opened since.
   *  (Behind Promise.all and setTimeout there is no such window: closeDialog() takes the one on top there, as in a click.) */
  function ofWindow(p, win) {
    var then = p.then.bind(p);
    var within = function (f) {
      if (typeof f !== 'function') return f;
      return function (x) {
        var was = mine;
        mine = win;
        try { return f(x); } finally { mine = was; }
      };
    };
    p.then = function (ok, no) { return ofWindow(then(within(ok), within(no)), win); };
    p.catch = function (no) { return p.then(undefined, no); };
    return p;
  }
  function api(method, path, body, query) { return ofWindow(call(method, path, body, query), mine === undefined ? win : mine); }
  function call(method, path, body, query) {
    return window.GC.call(method, path + qs(query), body).then(function (r) { return r; }, function (e) {
      var d = e && e.data;
      var er = d && d.error && typeof d.error === 'object' ? d.error : null;
      throw codeErr((er && er.code) || (e && e.status === 0 ? 'network' : 'failed'), er);
    });
  }
  function errText(e) {
    var code = (e && e.code) || 'failed';
    var k = 'err.' + code;
    var known = !!(CTX.texts && CTX.texts[k]);
    var hint = e && e.extra && e.extra.hint;
    // 1.21.1: a hint in both languages says it all (no_trash, in_trash)
    if (hint && typeof hint === 'object') { hint = (CTX.lang === 'en' ? hint.en : hint.de) || hint.de; if (!known) return hint; }
    var base = known ? T(k) : T('p.err_generic', { code: code });
    return hint ? base + ' ' + hint : base;
  }
  function fail(e) { toast(errText(e), 'error'); }
  function has(f) { return S.features.indexOf(f) >= 0; }

  // ── state ────────────────────────────────────────────────

  var S = {
    me: null, features: [], accounts: [], folders: {}, unread: { all: 0, byAccount: {} }, settings: {},
    view: 'box', box: 'all', folderId: null, tab: 'relevant', q: '', items: [], next: null, counts: {}, loading: false,
    openId: null, open: null, filing: [], outbox: [], drafts: [], expanded: {}, avatars: {},
    ffolds: {}, // since 1.3.4: folder id → its children shown in the menu (this session; ui/foldertree.js)
    area: 'mail', // since 1.3.0: 'mail' | 'calendar' | 'contacts'
    sel: null, // since 1.13.0: the selection of the list (freshSel)
    recent: [], // since 1.13.0: the folders moved or copied to last (this browser)
  };
  var FT = window.MailFolderTree; // ui/foldertree.js
  var CAL = null; // ui/calendar.js (attach below)
  var CON = null; // ui/contacts.js

  function message(title, text) {
    $('mp-app').hidden = true;
    var m = $('mp-msg');
    clear(m);
    add(m, [h('b', { text: title }), text ? h('span', { class: 'dp-muted', text: text }) : null]);
    m.hidden = false;
  }

  function boot() {
    if (!CTX.loggedIn) { message(T('p.login_title'), T('p.login_text')); return; }
    if (!CTX.allowed) { message(T('p.not_allowed_title'), T('p.not_allowed_text')); return; }
    message(T('p.loading'), '');
    loadMe().then(function () {
      // the licence's people (since 1.1.0, like Drive): without a licence or a place only the note
      var lic = S.me.licence;
      if (lic && lic.valid === false) { message(T('p.unlicensed_title'), T('p.unlicensed_text')); return; }
      if (lic && !S.me.seat) { message(T('p.no_seat_title'), T('p.no_seat_text')); return; }
      $('mp-msg').hidden = true;
      $('mp-app').hidden = false;
      live();
      if (!S.accounts.length) { renderNav(); renderEmpty(); openLinked(); return; }
      reloadAll().then(openLinked, openLinked);
    }, function (e) { message(T('p.failed_title'), errText(e)); });
  }

  /**
   * 1.18.0: the tab was opened with a direct link („?open=event/<id>“ — an event tapped in „Notizen & Aufgaben“): the
   * calendar, and the event in the dialog every event opens in. A link to something that is gone says so.
   * „?open=event/new&title=…“ („Mehr Angaben …“ there): the form of a new event, filled in.
   */
  function openLinked() {
    var search = '';
    try { search = window.location.search || ''; } catch (e) { search = ''; }
    var link = window.MailPimLogic.openLink(search);
    if (!link || !CAL || !has('calendar')) return;
    if (link.date) CAL.state.anchor = link.date;
    if (link.create && link.create.date) CAL.state.anchor = link.create.date;
    setArea('calendar');
    // „Mehr Angaben …“ of the quick entry there: the form of a new event, filled in with what it made of the line
    if (link.create) { CAL.newEvent({ prefill: link.create }); return; }
    if (link.eventId) CAL.load().then(function () { CAL.openEvent({ eventId: link.eventId, occurrence: link.occurrence }); }, function () {});
  }

  function loadMe() {
    return api('GET', 'me').then(function (r) {
      S.me = r;
      S.features = r.features || [];
      S.accounts = r.accounts || [];
      S.unread = r.unread || { all: 0, byAccount: {} };
      S.settings = r.settings || {};
      S.limits = r.limits || {};
      loadAvatars();
    });
  }

  // the pictures of the accounts (signed urls of the plugin's media, kept while the picture stays the same)
  function loadAvatars() {
    S.accounts.forEach(function (a) {
      if (!a.avatar) return;
      var have = S.avatars[a.id];
      if (have && have.mediaId === a.avatar.mediaId) return;
      S.avatars[a.id] = { mediaId: a.avatar.mediaId, url: null };
      api('GET', 'accounts/' + a.id + '/avatar').then(function (r) {
        S.avatars[a.id] = { mediaId: a.avatar.mediaId, url: r.url || null };
        if (r.url) renderNav();
      }, function () {});
    });
  }

  function reloadAll() {
    var jobs = [api('GET', 'folders').then(function (r) { S.folders = {}; (r.accounts || []).forEach(function (a) { S.folders[a.accountId] = a.folders || []; }); }, function () {})];
    if (has('drive')) jobs.push(api('GET', 'filing').then(function (r) { S.filing = r.items || []; }, function () { S.filing = []; }));
    jobs.push(api('GET', 'outbox').then(function (r) { S.outbox = r.items || []; }, function () { S.outbox = []; }));
    jobs.push(api('GET', 'drafts').then(function (r) { S.drafts = r.items || []; }, function () {}));
    return Promise.all(jobs).then(function () { renderNav(); return loadList(); });
  }
  /** The drafts again (one was written, sent or thrown away); the list of them too, when it is open. */
  function loadDrafts() {
    return api('GET', 'drafts').then(function (r) {
      S.drafts = r.items || [];
      renderNav();
      if (S.area === 'mail' && S.view === 'drafts') renderDrafts();
    }, function () {});
  }

  var liveTimer = null;
  function live() {
    if (!window.GC || typeof window.GC.on !== 'function') return;
    window.GC.on('event', function (ev) {
      if (!ev) return;
      // since 1.3.0: calendars and contacts (their own areas reload what they show)
      if (ev.type === 'calendar') { if (CAL) CAL.onEvent(ev.data || {}); return; }
      // since 1.9.0: booking requests and answers, the list of resources
      if (ev.type === 'resources') { if (CAL) CAL.onResources(ev.data || {}); return; }
      if (ev.type === 'contacts') { if (CON) CON.onEvent(ev.data || {}); return; }
      if (ev.type !== 'mail') return;
      var d = ev.data || {};
      // the body of the open mail came after the answer: show it now
      if (S.open && S.open.bodyMissing && d.messageId === S.open.id) reloadOpen();
      if (liveTimer) clearTimeout(liveTimer);
      liveTimer = setTimeout(function () {
        loadMe().then(function () { renderNav(); if (S.area === 'mail' && S.view === 'box') loadList(true); }, function () {});
      }, 600);
    });
  }

  function accountOf(id) { for (var i = 0; i < S.accounts.length; i++) if (S.accounts[i].id === id) return S.accounts[i]; return null; }
  function accountLabel(a) { return a ? (a.name ? a.name + ' · ' + a.email : a.email) : ''; }

  // an account as a small circle: its picture at the provider, else the provider's mark (like the Outlook app); the dot: its colour
  var MARKS = {
    outlook: ['O', '#0F6CBD'], m365: ['M', '#0F6CBD'], gmail: ['G', '#EA4335'], gmx: ['GMX', '#1C449B'], webde: ['W', '#F4C400', '#1D1D1F'], tonline: ['T', '#E20074'],
  };
  function accAvatar(a, big) {
    var pic = a.avatar && S.avatars[a.id] && S.avatars[a.id].mediaId === a.avatar.mediaId ? S.avatars[a.id].url : null;
    var mark = MARKS[a.provider] || ['@', a.color];
    var box = h('span', { class: 'mp-acc' + (big ? ' is-big' : '') + (mark[0].length > 2 ? ' is-long' : ''), style: pic ? null : 'background:' + mark[1] + ';color:' + (mark[2] || '#fff') });
    if (pic) box.appendChild(h('img', { attrs: { src: pic, alt: '' } }));
    else box.appendChild(h('span', { text: mark[0], attrs: { 'aria-hidden': 'true' } }));
    box.appendChild(h('span', { class: 'mp-dot', attrs: { style: 'background:' + a.color } }));
    return box;
  }
  // name and address in two lines (the address alone when there is no name)
  function accText(a) {
    return h('span', { class: 'mp-tx mp-two' }, [h('span', { text: a.name || a.email }), a.name ? h('span', { class: 'mp-sub', text: a.email }) : null]);
  }
  function folderOf(id) { var out = null; Object.keys(S.folders).forEach(function (k) { S.folders[k].forEach(function (f) { if (f.id === id) out = f; }); }); return out; }
  function roleName(f) { return f.role ? T('p.role_' + f.role) : f.name; }

  // ── the menu ─────────────────────────────────────────────

  function navRow(ic, label, current, onClick, count, extra) {
    return h('button', { type: 'button', class: 'mp-row' + (extra && extra.sub ? ' is-sub' : '') + (extra && extra.account ? ' is-acc' : ''), attrs: { 'aria-current': current ? 'page' : null }, on: { click: function () { showPane('list'); onClick(); } } },
      [ic, extra && extra.account ? accText(extra.account) : h('span', { class: 'mp-tx', text: label }), extra && extra.warn ? h('span', { class: 'mp-warn', text: '!' , attrs: { title: extra.warn } }) : null,
        count ? h('span', { class: 'mp-count', text: String(count) }) : null,
        // a closed parent: the unread mail below it, quietly
        extra && extra.below ? h('span', { class: 'mp-count is-below', text: (count ? '+' : '') + extra.below, attrs: { title: T('p.folder_below', { count: extra.below }) } }) : null]);
  }

  /** The folders of account `a` in the menu as a tree: an arrow on a parent opens or closes it (the menu stays). */
  function folderRows(nav, a) {
    var tree = FT.build(S.folders[a.id] || [], { liftInbox: true });
    var current = S.box === a.id ? S.folderId : null;
    FT.rows(tree, S.ffolds, current).forEach(function (r) {
      var f = r.folder;
      if (f.role === 'inbox') return;
      var name = roleName(f);
      var row = navRow(icon(f.role === 'sent' ? 'send' : f.role === 'trash' ? 'trash' : f.role === 'archive' ? 'archive' : 'folder'), name, S.folderId === f.id,
        function () { go({ box: a.id, folderId: f.id }); }, f.unread, { sub: true, below: r.unreadBelow });
      if (r.indent) row.style.paddingLeft = (34 + r.indent * 16) + 'px';
      var wrap = h('div', { class: 'mp-frow' }, row);
      if (r.hasKids) {
        var fold = h('button', { type: 'button', class: 'mp-fold' + (r.open ? ' is-open' : ''), attrs: { 'aria-expanded': r.open ? 'true' : 'false', 'aria-label': T(r.open ? 'p.folder_close' : 'p.folder_open', { name: name }), title: T(r.open ? 'p.folder_close' : 'p.folder_open', { name: name }) },
          on: { click: function () { S.ffolds = FT.toggle(tree, S.ffolds, f.id, current); renderNav(); } } }, icon('right', 14));
        fold.style.left = (10 + r.indent * 16) + 'px';
        wrap.appendChild(fold);
      }
      nav.appendChild(wrap);
    });
  }

  function renderNav() {
    var nav = $('mp-nav');
    clear(nav);
    nav.appendChild(h('div', { class: 'mp-nav-title' }, h('span', { text: S.area === 'calendar' ? T('p.c.title') : S.area === 'contacts' ? T('p.k.title') : T('p.title') })));
    var body = h('div', { class: 'mp-nav-body' });
    nav.appendChild(body);
    if (S.area === 'calendar' && CAL) CAL.nav(body);
    else if (S.area === 'contacts' && CON) CON.nav(body);
    else mailNav(body);
    nav.appendChild(navFoot());
  }

  /** The menu's foot (mockup MenueNeu): storage, the settings on the left, Kontakte and Kalender on the right. */
  function navFoot() {
    var foot = h('div', { class: 'mp-foot' });
    if (S.limits && S.limits.quotaBytes) {
      var pct = Math.min(100, Math.round((S.limits.usedBytes || 0) / S.limits.quotaBytes * 100));
      add(foot, [h('span', { class: 'mp-sub', text: T('p.storage', { used: fmtSize(S.limits.usedBytes), max: fmtSize(S.limits.quotaBytes) }) }),
        h('span', { class: 'mp-bar' }, h('span', { style: 'width:' + pct + '%' }))]);
    }
    var areaBtn = function (area, ic, label) {
      var on = S.area === area;
      return h('button', { type: 'button', class: 'mp-ibx' + (on ? ' is-on' : ''), attrs: { 'aria-label': label, title: label, 'aria-pressed': on ? 'true' : 'false' },
        on: { click: function () { setArea(on ? 'mail' : area); } } }, icon(ic, 20));
    };
    foot.appendChild(h('div', { class: 'mp-foot-row' }, [
      h('button', { type: 'button', class: 'mp-ibx', attrs: { 'aria-label': T('p.mail_settings'), title: T('p.settings') }, on: { click: settingsDialog } }, icon('gear', 20)),
      h('span', { style: 'flex:1' }),
      has('contacts') && CON ? areaBtn('contacts', 'person', T('p.k.title')) : null,
      has('calendar') && CAL ? areaBtn('calendar', 'cal', T('p.c.title')) : null,
    ]));
    return foot;
  }

  /** The first row of the calendar's and the contacts' menu: back to the mail. */
  function toMailRow() {
    return h('button', { type: 'button', class: 'mp-row', on: { click: function () { setArea('mail'); } } },
      [icon('inbox'), h('span', { class: 'mp-tx', text: T('p.inboxes') }), S.unread.all ? h('span', { class: 'mp-count', text: String(S.unread.all) }) : null]);
  }

  /** Switch the area: Mail, Kalender, Kontakte. */
  function setArea(area) {
    S.area = area === 'calendar' && CAL && has('calendar') ? 'calendar' : area === 'contacts' && CON && has('contacts') ? 'contacts' : 'mail';
    showPane('list');
    renderNav();
    if (S.area === 'calendar') { CAL.show(); return; }
    if (S.area === 'contacts') { CON.show(); return; }
    if (!S.accounts.length) { renderEmpty(); return; }
    renderList();
    readAgain();
    loadList(true);
  }

  function mailNav(nav) {
    nav.appendChild(navRow(icon('inbox'), T('p.all_inboxes'), S.view === 'box' && S.box === 'all' && !S.folderId, function () { go({ box: 'all', folderId: null }); }, S.unread.all));
    if (has('drive') && S.filing.length) nav.appendChild(navRow(icon('drive'), T('p.filing'), S.view === 'filing', showFiling, S.filing.length));
    if (S.outbox.length) nav.appendChild(navRow(icon('send'), T('p.outbox'), S.view === 'outbox', showOutbox, S.outbox.length));
    if (S.drafts.length || S.view === 'drafts') nav.appendChild(navRow(icon('pen'), T('p.drafts'), S.view === 'drafts', showDrafts, S.drafts.length));
    nav.appendChild(h('div', { class: 'mp-lab', text: T('p.accounts') }));
    S.accounts.forEach(function (a) {
      var bad = a.state === 'auth_failed' ? T('p.state_auth_failed') : a.state === 'unreachable' ? T('p.state_unreachable') : null;
      nav.appendChild(navRow(accAvatar(a), a.name || a.email, S.view === 'box' && S.box === a.id && !S.folderId, function () { S.expanded[a.id] = true; go({ box: a.id, folderId: null }); },
        (S.unread.byAccount || {})[a.id], { warn: bad, account: a }));
      if (S.expanded[a.id] || S.box === a.id) folderRows(nav, a);
    });
  }

  function showPane(p) {
    var app = $('mp-app');
    app.className = 'mp-app' + (S.area !== 'mail' ? ' is-' + S.area : '') + (p === 'nav' ? ' show-nav' : p === 'read' ? ' show-read' : '');
  }

  /** The reading pane as it belongs there: the question to the AI, the open mail, or nothing. */
  function readAgain() { if (AI && AI.showing()) AI.draw(); else if (S.open) renderRead(S.open); else renderReadEmpty(); }

  function go(o) {
    S.area = 'mail';
    S.view = 'box';
    S.box = o.box;
    S.folderId = o.folderId;
    // the folder shown is never hidden in the menu: the folders above it open
    if (o.folderId && o.box !== 'all') S.ffolds = FT.reveal(FT.build(S.folders[o.box] || [], { liftInbox: true }), S.ffolds, o.folderId);
    S.q = ''; F.end(); back = null; if (searchEl) searchEl.value = '';
    AI.end();
    S.tab = 'relevant';
    renderNav();
    loadList();
  }

  // ── the list ─────────────────────────────────────────────

  function scopeIsInbox() { return !S.folderId; }

  // the live search (ui/find.js, the plugin's `searchLive`): what the field holds is looked for while typing
  var F = window.GCMailFind.create({
    ask: function (q) {
      // in the body: what somebody looks for does not belong into an address (logs, a firewall's rules)
      return api('POST', 'search', Object.assign({ sid: F_SID }, q)).then(function (r) { return Object.assign({ ok: true }, r); }, function (e) { return { ok: false, code: (e && e.code) || 'failed' }; });
    },
    draw: function (st) {
      if (!st.on || S.view !== 'search' || S.area !== 'mail') return;
      if (AI.follow(st)) return;
      S.items = st.items; S.next = st.next; S.loading = !st.settled;
      renderList();
    },
  });
  var F_SID = 'p' + Math.random().toString(36).slice(2, 12);
  var back = null; // the list before the search: { box, folderId, tab, items, next, counts, scroll }
  var searchEl = null;
  var searchBox = null;

  function itemsEl() { return $('mp-list').querySelector('.mp-items'); }
  /** The field's text is looked for, or — too short — the list of before is back. */
  function typed(now) {
    var v = searchEl.value;
    var was = S.view === 'search';
    if (!was && S.view === 'box') { var it = itemsEl(); back = { box: S.box, folderId: S.folderId, tab: S.tab, items: S.items, next: S.next, counts: S.counts, scroll: it ? it.scrollTop : 0 }; }
    S.q = v.trim();
    AI.typed();
    if (now ? F.enter(v, { box: S.box }) : F.type(v, { box: S.box })) {
      if (!was) { S.view = 'search'; S.listSeq = (S.listSeq || 0) + 1; S.sel = freshSel(); S.items = []; S.next = null; S.loading = true; renderList(); }
    } else if (was) leaveSearch();
  }
  /** Back to the list of before, where it was. */
  function leaveSearch() {
    F.end();
    S.view = 'box'; S.sel = freshSel();
    AI.end();
    var b = back; back = null;
    if (!b || b.box !== S.box || b.folderId !== S.folderId) { S.folderId = null; loadList(true); return; }
    S.tab = b.tab; S.items = b.items; S.next = b.next; S.counts = b.counts; S.loading = false;
    renderList();
    var it = itemsEl(); if (it) it.scrollTop = b.scroll;
    loadList(true);
  }
  /** What the search is doing, in words — or null. */
  function findNote(st) {
    if (!st.on) return null;
    if (st.error) return T(F.offline() ? 'p.find.offline' : st.error === 'rate_limited' || st.error === 'busy' ? 'p.find.limited' : 'p.find.failed');
    if (st.slow) return T('p.find.slow');
    if (st.busy === 'text') return T('p.find.text');
    if (st.busy === 'far') return T('p.find.far');
    if (st.far === 'partial') return T('p.find.partial');
    if (st.far === 'limited') return T('p.find.far_limited');
    if (st.far === 'done') return T('p.find.far_done');
    return null;
  }
  /** `text` with the words of the search marked — text nodes only. */
  function marked(text) {
    if (S.view !== 'search' || !S.q) return String(text == null ? '' : text);
    return window.GCMailFind.marks(AI.upright(text), AI.terms() || S.q).map(function (x) { return x.hit ? h('mark', { class: 'mp-hit', text: x.text }) : x.text; });
  }

  function loadList(keepOpen) {
    if (S.area !== 'mail') return Promise.resolve();
    if (S.view === 'search' && has('searchLive')) {
      if (!F.state.on || F.state.q !== S.q || F.state.filter.box !== S.box) F.enter(S.q, { box: S.box }); else F.refresh();
      return Promise.resolve();
    }
    S.loading = true;
    var q = S.view === 'search'
      ? api('GET', 'search', null, { q: S.q, box: S.box })
      : api('GET', 'messages', null, { box: S.box, folder: S.folderId, tab: scopeIsInbox() ? S.tab : null, limit: 50 });
    if (!keepOpen) S.sel = freshSel();
    // since 1.13.0: only the answer of the newest request counts (a slow reload after a change never replaces the
    // list the person went to since)
    var seq = S.listSeq = (S.listSeq || 0) + 1;
    return q.then(function (r) {
      if (seq !== S.listSeq) return;
      S.items = r.items || [];
      S.next = r.next || null;
      S.counts = r.counts || {};
      S.loading = false;
      if (S.area !== 'mail') return;
      renderList();
      if (!keepOpen && !S.open) renderReadEmpty();
    }, function (e) { if (seq !== S.listSeq) return; S.loading = false; fail(e); });
  }

  function loadMore() {
    if (!S.next) return;
    if (S.view === 'search' && has('searchLive')) { F.more(); return; }
    var q = S.view === 'search'
      ? api('GET', 'search', null, { q: S.q, box: S.box, cursor: S.next })
      : api('GET', 'messages', null, { box: S.box, folder: S.folderId, tab: scopeIsInbox() ? S.tab : null, before: S.next, limit: 50 });
    q.then(function (r) { S.items = S.items.concat(r.items || []); S.next = r.next || null; renderList(); }, fail);
  }

  function listTitle() {
    if (S.view === 'search') return T('p.search_results');
    if (S.folderId) { var f = folderOf(S.folderId); return f ? roleName(f) : ''; }
    return S.box === 'all' ? T('p.all_inboxes') : T('p.inbox');
  }
  function listSub() {
    if (S.box === 'all') return T(S.accounts.length === 1 ? 'p.sub_all_1' : 'p.sub_all', { n: S.accounts.length, unread: S.unread.all || 0 });
    var a = accountOf(S.box);
    return accountLabel(a) + ' · ' + T('p.sub_unread', { unread: (S.unread.byAccount || {})[S.box] || 0 });
  }

  /** The search field: one for good, the list is drawn anew around it, it is never taken out — the person types on (the caret, a phone's keyboard). */
  function searchField() {
    if (searchEl) return searchEl;
    searchEl = h('input', { type: 'search', placeholder: T('p.search'), attrs: { 'aria-label': T('p.search'), maxlength: '200', autocomplete: 'off', 'aria-describedby': 'mp-find-note' } });
    searchEl.addEventListener('input', function () { if (has('searchLive')) typed(false); });
    searchEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && has('searchLive') && (searchEl.value || S.view === 'search')) { ev.preventDefault(); searchEl.value = ''; typed(false); return; }
      if (ev.key !== 'Enter') return;
      if ((ev.ctrlKey || ev.metaKey) && has('aiSearch')) { ev.preventDefault(); AI.understand(); return; }
      // with the filters of a sentence its words are not looked for as such
      if (has('searchLive')) { if (!AI.on()) typed(true); return; }
      S.q = searchEl.value.trim();
      S.view = S.q ? 'search' : 'box';
      loadList();
    });
    searchBox = h('label', { class: 'mp-search' }, [icon('search'), searchEl, AI.button]);
    return searchEl;
  }

  function renderList() {
    var el = $('mp-list');
    var live = S.view === 'search' && has('searchLive');
    var was = itemsEl();
    var top = was && live ? was.scrollTop : 0;
    searchField();
    // the field, a form of the AI's card or the question beside the list keep the focus
    var busyAt = within(document.activeElement, AI.card) || within(document.activeElement, $('mp-read'));
    var focus = document.activeElement === searchEl;
    if (!focus && searchEl.value !== S.q) searchEl.value = S.q;
    if (searchBox.parentNode === el) Array.prototype.slice.call(el.childNodes).forEach(function (n) { if (n !== searchBox && n !== AI.card) el.removeChild(n); });
    else { clear(el); el.appendChild(searchBox); el.appendChild(AI.card); }
    AI.drawCard();
    el.insertBefore(h('div', { class: 'mp-head' }, [
      ibtn('menu', T('p.menu'), function () { showPane('nav'); }, 'mp-menu-btn'),
      h('div', { class: 'mp-head-tx' }, [h('h2', { text: listTitle() }), h('div', { class: 'mp-sub', text: listSub() })]),
      btn(T('p.new_mail'), function () { compose({}); }, { icon: 'pen', primary: true, small: true }),
    ]), searchBox);
    // said to screen readers too; always there, so that a change is heard
    var note = live ? findNote(F.state) : null;
    var busy = live && (F.state.busy === 'text' || F.state.busy === 'far');
    el.appendChild(h('div', { class: 'mp-find' + (live ? '' : ' is-empty') + (busy ? ' is-busy' : ''), id: 'mp-find-note', attrs: { role: 'status', 'aria-live': 'polite' } }, [
      h('span', { text: note || '' }),
      live && F.state.error ? btn(T('p.find.retry'), function () { F.retry(); }, { small: true }) : null,
    ]));
    if (live) { var askRow = AI.row(); if (askRow) el.appendChild(askRow); }
    if (S.view === 'box' && scopeIsInbox()) {
      var tabBtn = function (id, label) {
        return h('button', { type: 'button', attrs: { role: 'tab', 'aria-selected': S.tab === id ? 'true' : 'false' }, on: { click: function () { S.tab = id; loadList(); } } }, label);
      };
      el.appendChild(h('div', { class: 'mp-tabs', attrs: { role: 'tablist' } }, [
        tabBtn('relevant', T('p.relevant') + (S.counts.relevant ? ' · ' + S.counts.relevant : '')),
        tabBtn('other', T('p.other') + (S.counts.other ? ' · ' + S.counts.other : '')),
      ]));
    }
    if (selCount() > 0) el.appendChild(bulkBar());
    if (!S.items.length) { el.appendChild(h('div', { class: 'mp-items' }, h('div', { class: 'mp-empty', text: S.loading ? T('p.loading') : live ? (F.state.error ? '' : F.state.busy ? T('p.find.going') : T('p.find.none')) : T('p.empty') }))); return; }
    var list = h('div', { class: 'mp-items', attrs: { role: 'list' } });
    var focusEl = null;
    var part = null;
    S.items.forEach(function (m, i) {
      // the hits of a later stage below a line of their own: nothing above moves
      var now = live ? F.state.part.get(m.id) : null;
      if (live && now !== part && now !== 'own') list.appendChild(h('div', { class: 'mp-find-part', text: T(now === 'far' ? 'p.find.part_far' : 'p.find.part_text') }));
      part = now;
      var row = itemRow(m, i);
      list.appendChild(row);
      if (S.sel.focus === m.id) focusEl = row.firstChild;
    });
    el.appendChild(list);
    if (live && top) list.scrollTop = top;
    if (focusEl && !focus && !busyAt) { try { focusEl.focus(); } catch (e) { /* gone */ } }
    if (S.next) el.appendChild(h('div', { style: 'display:flex;justify-content:center' }, btn(T('p.more'), loadMore, { small: true })));
  }

  function within(n, box) { for (var x = n; x; x = x.parentNode) if (x === box) return true; return false; }

  /** A row of the list (since 1.13.0: its box to select it, the rest opens the mail). */
  function itemRow(m, i) {
    var a = accountOf(m.accountId);
    var who = AI.upright(m.from.name || m.from.email);
    var on = isSel(m.id);
    var cb = h('button', { type: 'button', class: 'mp-cb' + (on ? ' is-on' : ''), attrs: { role: 'checkbox', 'aria-checked': on ? 'true' : 'false', 'aria-label': T('p.b.select_row', { subject: AI.upright(m.subject) || T('p.no_subject') }), title: T('p.b.select_row', { subject: AI.upright(m.subject) || T('p.no_subject') }) },
      on: { click: function (ev) { toggleSel(i, !!(ev && ev.shiftKey)); } } }, on ? icon('check', 13) : null);
    return h('div', { class: 'mp-item has-cb' + (m.unread ? ' is-unread' : '') + (S.openId === m.id ? ' is-open' : '') + (on ? ' is-sel' : ''), attrs: { role: 'listitem' } }, [cb, rowOpen(m, i, a, who)]);
  }
  function rowOpen(m, i, a, who) {
    return h('button', { type: 'button', class: 'mp-item-open', on: { click: function (ev) {
      // with a selection: Shift-click adds the range, Ctrl / Cmd-click one more
      if (ev && (ev.shiftKey || ev.ctrlKey || ev.metaKey) && selCount() > 0) { toggleSel(i, !!ev.shiftKey); return; }
      openMessage(m.id);
    } } }, [
      // since 1.20.0: the dot in front only on unread mail (its place kept on read mail), said to screen readers
      h('span', { class: 'mp-u', attrs: m.unread ? { role: 'img', 'aria-label': T('p.unread') } : { 'aria-hidden': 'true' } }),
      h('span', { class: 'mp-av' }, [initials(who), h('span', { class: 'mp-dot', attrs: { style: 'background:' + (a ? a.color : 'var(--muted)') } })]),
      h('span', { class: 'mp-it' }, [
        h('span', { class: 'mp-l1' }, [h('span', { class: 'mp-from' }, marked(who)), m.threadCount > 1 ? h('span', { class: 'mp-count-n', text: String(m.threadCount) }) : null,
          h('span', { class: 'mp-marks' }, [m.hasAttachments ? icon('clip', 13) : null, m.flagged ? h('span', { class: 'is-flag' }, icon('flag', 13)) : null]),
          h('span', { class: 'mp-time', text: fmtTime(m.date) })]),
        h('span', { class: 'mp-subj' }, [m.invite ? h('span', { class: 'mp-tag', text: T('p.c.invitation') }) : null].concat(m.subject ? marked(m.subject) : T('p.no_subject'))),
        S.view === 'search' ? h('span', { class: 'mp-snip' }, marked(m.hit || m.snippet)) : h('span', { class: 'mp-snip', text: m.ai && m.ai.summary ? m.ai.summary : m.snippet }),
      ]),
    ]);
  }

  function renderEmpty() {
    var el = $('mp-list');
    clear(el);
    el.appendChild(h('div', { class: 'mp-card' }, [h('h2', { text: T('p.welcome_title') }), h('p', { class: 'dp-hint', text: T('p.welcome_text') }),
      h('div', { class: 'dp-actions', style: 'justify-content:flex-start' }, btn(T('p.add_account'), addAccount, { primary: true, icon: 'plus' }))]));
    renderReadEmpty();
  }

  function renderReadEmpty() {
    if (AI.showing()) return;
    var el = $('mp-read');
    clear(el);
    el.appendChild(h('div', { class: 'mp-card' }, h('div', { class: 'mp-empty', text: T('p.pick_mail') })));
  }

  // ── reading ──────────────────────────────────────────────

  function openMessage(id) {
    S.openId = id;
    AI.leave();
    renderList();
    api('GET', 'messages/' + id).then(function (m) {
      S.open = m;
      renderRead(m);
      showPane('read');
      if (m.unread) api('POST', 'messages/flags', { ids: [m.id], unread: false }).then(function () { m.unread = false; loadMe().then(renderNav, function () {}); markRead(m.id); }, function () {});
    }, fail);
  }

  function reloadOpen() {
    var id = S.openId;
    api('GET', 'messages/' + id).then(function (m) { if (S.openId !== id) return; S.open = m; renderRead(m); }, function () {});
  }

  function markRead(id) { S.items.forEach(function (x) { if (x.id === id) x.unread = false; }); renderList(); }

  function act(path, body, okText, after) {
    return api('POST', path, body).then(function () { if (okText) toast(okText); if (after) after(); loadMe().then(renderNav, function () {}); loadList(true); }, fail);
  }

  function renderRead(m) {
    if (AI.showing()) return;
    var el = $('mp-read');
    clear(el);
    var a = accountOf(m.accountId);
    var tools = h('div', { class: 'mp-tools' }, [
      ibtn('back', T('p.back'), function () { showPane('list'); }, 'mp-back'),
      btn(T('p.reply'), function () { compose({ mode: 'reply', replyTo: m.id }); }, { icon: 'reply', small: true }),
      btn(T('p.reply_all'), function () { compose({ mode: 'replyAll', replyTo: m.id }); }, { icon: 'replyAll', small: true }),
      btn(T('p.forward'), function () { compose({ mode: 'forward', replyTo: m.id }); }, { icon: 'forward', small: true }),
      ibtn('archive', T('p.archive'), function () { singleDo('archive', m); }),
      ibtn('trash', T('p.delete'), function () { singleDo('delete', m); }),
      // since 1.13.0: move (and copy) one mail
      ibtn('move', T('p.b.move'), function () { singleDo('move', m); }),
      ibtn('unread', T('p.mark_unread'), function () { act('messages/flags', { ids: [m.id], unread: true }, T('p.marked_unread')); }),
      ibtn('flag', m.flagged ? T('p.unflag') : T('p.flag'), function () { act('messages/flags', { ids: [m.id], flagged: !m.flagged }, null, function () { m.flagged = !m.flagged; renderRead(m); }); }, m.flagged ? 'is-on' : ''),
      ibtn('other', m.tab === 'other' ? T('p.to_relevant') : T('p.to_other'), function () { act('messages/tab', { ids: [m.id], tab: m.tab === 'other' ? 'relevant' : 'other' }, T('p.sorted')); }),
    ]);
    var head = h('div', { class: 'mp-card' }, [
      tools,
      h('h2', { text: m.subject || T('p.no_subject') }),
      h('div', { class: 'mp-meta' }, [
        h('span', { class: 'mp-av' }, [initials(m.from.name || m.from.email), h('span', { class: 'mp-dot', attrs: { style: 'background:' + (a ? a.color : 'var(--muted)') } })]),
        h('span', null, [h('b', { text: m.from.name || m.from.email }), ' ', m.from.name ? '<' + m.from.email + '>' : '']),
        // since 1.3.0: the sender as a contact („Kontakt öffnen“ / „Als Kontakt speichern“)
        has('contacts') && CON && m.from.email ? btn(T('p.k.sender'), function () { CON.fromSender(m); }, { small: true, icon: 'person' }) : null,
      ]),
      h('div', { class: 'mp-meta', text: T('p.to_line', { to: (m.to || []).map(function (p) { return p.name || p.email; }).join(', '), account: a ? (a.name || a.email) : '', date: fmtFull(m.date) }) }),
      m.threadCount > 1 ? btn(T('p.thread', { n: m.threadCount }), function () { showThread(m.threadId); }, { small: true }) : null,
    ]);
    el.appendChild(head);
    // since 1.3.0: the invitation card (mockup Einladung) above the AI bar and the text
    if (has('calendar') && CAL) { var inv = CAL.invitationCard(m, S.items.filter(function (x) { return x.id === m.id; })[0] || null); if (inv) el.appendChild(inv); }
    if (has('ai')) el.appendChild(aiBar(m));
    if ((m.attachments || []).some(function (t) { return !t.inline; })) el.appendChild(attachmentsCard(m));
    el.appendChild(bodyCard(m));
  }

  function closeRead() { S.open = null; S.openId = null; renderReadEmpty(); showPane('list'); }

  // ── several mails at once (since 1.13.0, mockup Mehrfachauswahl frame 6) ──

  /** The selection: ids (picked rows) or all (the whole range of the list but except); total: GET messages/ids. */
  function freshSel() { return { ids: {}, all: false, except: {}, total: null, anchor: null, focus: null }; }
  S.sel = freshSel();
  function keysOf(o) { return Object.keys(o).map(Number); }
  function isSel(id) { return S.sel.all ? !S.sel.except[id] : !!S.sel.ids[id]; }
  function selCount() {
    if (S.sel.all) return Math.max(0, (S.sel.total || 0) - keysOf(S.sel.except).length);
    return keysOf(S.sel.ids).length;
  }
  function setSel(id, on) {
    if (S.sel.all) { if (on) delete S.sel.except[id]; else S.sel.except[id] = true; } else if (on) S.sel.ids[id] = true; else delete S.sel.ids[id];
  }
  /** Row i on or off; Shift: the rows from the last one clicked to i take its new state. */
  function toggleSel(i, shift) {
    var m = S.items[i];
    if (!m) return;
    var was = selCount();
    if (shift && S.sel.anchor != null && S.items[S.sel.anchor]) {
      var on = isSel(S.items[S.sel.anchor].id);
      var from = Math.min(S.sel.anchor, i);
      var to = Math.max(S.sel.anchor, i);
      for (var k = from; k <= to; k++) setSel(S.items[k].id, on);
    } else setSel(m.id, !isSel(m.id));
    S.sel.anchor = i;
    S.sel.focus = m.id;
    if (S.sel.all && selCount() === 0) S.sel = freshSel();
    if (!was && selCount() > 0) countRange();
    renderList();
  }
  function clearSel() { S.sel = freshSel(); renderList(); }
  /** How many mails the list's range has (for „Alle N auswählen“). */
  function countRange() {
    if (!has('bulkAll') || S.view !== 'box') return;
    var sel = S.sel;
    api('GET', 'messages/ids', null, rangeQuery()).then(function (r) { if (S.sel !== sel) return; sel.total = r.total; renderList(); }, function () {});
  }
  function rangeQuery() {
    var q = {};
    if (S.folderId) q.folder = S.folderId; else q.box = S.box;
    if (scopeIsInbox()) q.tab = S.tab;
    return q;
  }
  function selectAllRange() {
    var total = S.sel.total;
    S.sel = freshSel();
    S.sel.all = true;
    S.sel.total = total;
    renderList();
  }
  function selectShown() {
    var allShown = S.items.length > 0 && S.items.every(function (m) { return isSel(m.id); });
    if (allShown) { clearSel(); return; }
    var was = selCount();
    S.items.forEach(function (m) { setSel(m.id, true); });
    if (!was) countRange();
    renderList();
  }
  /** The selected rows that are loaded. */
  function selItems() { return S.items.filter(function (m) { return isSel(m.id); }); }
  /** The body of a bulk call for the selection (ids, or all with the range; conversations with threads). */
  function selBody() {
    if (S.sel.all) {
      var b = rangeQuery();
      b.all = true;
      var ex = keysOf(S.sel.except);
      if (ex.length) b.except = ex;
      return b;
    }
    var body = { ids: keysOf(S.sel.ids) };
    // the list shows a conversation as its newest mail: the action takes the whole conversation in that folder
    if (has('threadScope') && S.view === 'box' && S.settings.threads !== false) body.threads = true;
    return body;
  }
  /** A job's answer until it has ended (1.23.0): the state every second, with „120 von 600“ meanwhile. */
  function followJob(r) {
    if (!r.job || r.job.state !== 'running') return Promise.resolve(r);
    if (r.job.total > 1) snack(T('p.b.progress', { done: r.job.done, total: r.job.total }), null, null, 60000);
    return new Promise(function (res) { setTimeout(res, 1000); })
      .then(function () { return api('GET', 'messages/jobs/' + r.job.id); })
      .then(followJob);
  }
  /** One bulk call as a job (≤ 2000 ids) → { count, undo: [tokens], purged, failed: [ids] }. */
  function runBulk(path, base, extra) {
    var body = { job: true };
    Object.keys(base).forEach(function (k) { body[k] = base[k]; });
    Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
    return api('POST', path, body).then(followJob).then(function (r) {
      return { count: r.count != null ? r.count : (r.items || []).length, undo: r.undo && r.undo.token ? [r.undo.token] : [], purged: (r.purged || []).length, failed: (r.partial && r.partial.ids) || [] };
    });
  }
  function nText(key, n, p) { var x = p || {}; x.n = n; return T(n === 1 ? key + '_1' : key, x); }
  /** After a change: the menu's numbers, the list, the open mail; the snackbar with „Rückgängig“ when there is an undo. */
  function afterBulk(key, out, o) {
    var x = o || {};
    if (x.fromSelection) {
      S.sel = freshSel();
      // what did not work stays ticked
      out.failed.forEach(function (id) { S.sel.ids[id] = true; });
    }
    if (x.closeOpen && S.openId && (x.ids ? x.ids.indexOf(S.openId) >= 0 : true)) closeRead();
    loadMe().then(renderNav, function () {});
    loadList(true);
    var text = out.purged && !out.undo.length ? nText('p.b.purged', out.purged) : nText(key, out.count, { where: x.where || '' });
    // another change was faster: the list shows it
    if (!out.count && !out.failed.length) { $('mp-snack').hidden = true; return; }
    if (out.failed.length) { toast(nText('p.b.partial', out.failed.length), 'error'); if (!out.count) { $('mp-snack').hidden = true; return; } }
    if (out.undo.length && has('undo')) snack(text, T('p.b.undo'), function () { undoAll(out.undo); }, 8000);
    else { $('mp-snack').hidden = true; if (!out.failed.length) toast(text); }
  }
  function undoAll(tokens) {
    var lost = 0;
    tokens.reduce(function (p, t) { return p.then(function () { return api('POST', 'messages/undo', { token: t, job: true }).then(followJob).then(function (r) { lost += r.failed || 0; }); }); }, Promise.resolve())
      .then(function () { $('mp-snack').hidden = true; if (lost) toast(nText('p.b.undo_partial', lost), 'error'); else toast(T('p.b.undone')); loadMe().then(renderNav, function () {}); loadList(true); }, fail);
  }
  function inTrashView() { var f = S.folderId ? folderOf(S.folderId) : null; return !!(f && f.role === 'trash'); }
  /** Delete: the trash asks always (for good), else when the person wants to be asked. */
  function confirmDelete(n, purge, go) {
    if (purge) {
      dialog(nText('p.b.confirm_purge', n), [h('p', { class: 'dp-hint', text: T('p.b.confirm_purge_text') }),
        h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.b.purge'), function () { closeDialog(); go(); }, { danger: true, icon: 'trash' })])]);
      return;
    }
    if (!S.settings.confirmDelete) { go(); return; }
    var dont = h('input', { type: 'checkbox' });
    dialog(nText('p.b.confirm_delete', n), [h('p', { class: 'dp-hint', text: T('p.b.confirm_delete_text') }), h('label', { class: 'dp-check' }, [dont, h('span', { text: T('p.b.dont_ask') })]),
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.delete'), function () {
        closeDialog();
        if (dont.checked) api('PUT', 'settings', { confirmDelete: false }).then(function (r) { S.settings = r.settings; }, function () {});
        go();
      }, { danger: true, icon: 'trash' })])]);
  }
  /** The account all selected mails come from, else null (several, or not known). */
  function selAccount() {
    if (S.sel.all) {
      if (S.folderId) { var f = null; Object.keys(S.folders).forEach(function (k) { (S.folders[k] || []).forEach(function (x) { if (x.id === S.folderId) f = Number(k); }); }); return f; }
      if (S.box !== 'all') return S.box;
      return S.accounts.length === 1 ? S.accounts[0].id : null;
    }
    var ids = keysOf(S.sel.ids);
    var accs = {};
    S.items.forEach(function (m) { if (S.sel.ids[m.id]) accs[m.accountId] = true; });
    var list = keysOf(accs);
    return list.length === 1 && ids.length === selItems().length ? list[0] : null;
  }
  function bulkDo(kind) {
    var n = selCount();
    // one change of the selection at a time: its buttons wait meanwhile
    if (!n || S.bulkBusy) return;
    var base = selBody();
    var go = function (path, extra, key, where) {
      S.bulkBusy = true;
      renderList();
      runBulk(path, base, extra).then(function (out) { S.bulkBusy = false; afterBulk(key, out, { fromSelection: true, closeOpen: kind !== 'read' && kind !== 'flag', ids: base.ids, where: where }); },
        function (e) { S.bulkBusy = false; $('mp-snack').hidden = true; renderList(); loadList(true); fail(e); });
    };
    var items = selItems();
    if (kind === 'archive') go('messages/archive', null, 'p.b.archived');
    else if (kind === 'junk') go('messages/junk', null, 'p.b.junked');
    else if (kind === 'read') go('messages/flags', { unread: !items.some(function (m) { return m.unread; }) }, 'p.b.marked');
    else if (kind === 'flag') go('messages/flags', { flagged: items.some(function (m) { return !m.flagged; }) || !items.length }, 'p.b.marked');
    else if (kind === 'delete') { var gone = inTrashView(); confirmDelete(n, gone, function () { go('messages/delete', { purge: gone }, 'p.b.deleted'); }); }
    else if (kind === 'move' || kind === 'copy') {
      var accId = selAccount();
      folderPicker({ mode: kind, accountId: accId, n: n, current: S.folderId || (S.view === 'box' ? inboxOf(accId) : null), onPick: function (mode, f) {
        go(mode === 'copy' ? 'messages/copy' : 'messages/move', { folderId: f.id }, mode === 'copy' ? 'p.b.copied' : 'p.b.moved', roleName(f));
      } });
    }
  }
  /** One mail of the reading pane (archive, delete, move, copy) — with „Rückgängig“ like the selection. */
  function singleDo(kind, m) {
    var base = { ids: [m.id] };
    var go = function (path, extra, key, where) {
      runBulk(path, base, extra).then(function (out) { afterBulk(key, out, { closeOpen: kind !== 'copy', ids: [m.id], where: where }); }, fail);
    };
    var f = folderOf(m.folderId);
    if (kind === 'archive') go('messages/archive', null, 'p.b.archived');
    else if (kind === 'delete') { var inTrash = !!(f && f.role === 'trash'); confirmDelete(1, inTrash, function () { go('messages/delete', { purge: inTrash }, 'p.b.deleted'); }); }
    else folderPicker({ mode: kind, accountId: m.accountId, n: 1, current: m.folderId, onPick: function (mode, to) {
      go(mode === 'copy' ? 'messages/copy' : 'messages/move', { folderId: to.id }, mode === 'copy' ? 'p.b.copied' : 'p.b.moved', roleName(to));
    } });
  }
  function inboxOf(accountId) {
    var out = null;
    (S.folders[accountId] || []).forEach(function (f) { if (f.role === 'inbox') out = f.id; });
    return out;
  }
  function remember(id) {
    S.recent = [id].concat(S.recent.filter(function (x) { return x !== id; })).slice(0, 4);
    try { window.localStorage.setItem('gc-mail.recentFolders', JSON.stringify(S.recent)); } catch (e) { /* this browser keeps nothing */ }
  }
  try { var rec = JSON.parse(window.localStorage.getItem('gc-mail.recentFolders') || '[]'); if (Array.isArray(rec)) S.recent = rec.filter(function (x) { return typeof x === 'number'; }).slice(0, 4); } catch (e) { S.recent = []; }
  /**
   * The folder for a move or a copy (mockup frame 2): Verschieben / Kopieren, a search, the folders used last, the
   * account's folders as a tree; one account only (copying into another account comes later).
   */
  function folderPicker(o) {
    var mode = o.mode === 'copy' && has('copy') ? 'copy' : 'move';
    var q = '';
    var picked = null;
    var listEl = h('div', { class: 'mp-pick mp-fpick', attrs: { role: 'listbox', 'aria-label': T('p.b.pick_folder') } });
    var goBtn = btn(T('p.b.pick_folder'), function () { if (!picked) return; var f = picked; closeDialog(); remember(f.id); o.onPick(mode, f); }, { primary: true, disabled: true });
    var all = o.accountId != null ? (S.folders[o.accountId] || []).filter(function (f) { return f.role !== 'drafts'; }) : [];
    var byId = {};
    all.forEach(function (f) { byId[f.id] = f; });
    var depth = function (f) { var d = 0; var x = f; while (x && x.parentId && byId[x.parentId] && d < 8) { d++; x = byId[x.parentId]; } return d; };
    var seg = null;
    var title = null;
    var label = function () {
      if (title) title.textContent = nText(mode === 'copy' ? 'p.b.pick_copy' : 'p.b.pick_move', o.n);
      var t = picked ? T(mode === 'copy' ? 'p.b.copy_to' : 'p.b.move_to', { where: roleName(picked) }) : T('p.b.pick_folder');
      clear(goBtn);
      goBtn.appendChild(h('span', { text: t }));
      goBtn.disabled = !picked;
    };
    var row = function (f, sub) {
      var here = f.id === o.current;
      var b = h('button', { type: 'button', class: 'mp-frow' + (picked && picked.id === f.id ? ' is-on' : '') + (sub ? ' is-sub' : ''), disabled: here && mode === 'move',
        attrs: { role: 'option', 'aria-selected': picked && picked.id === f.id ? 'true' : 'false', style: sub ? null : 'padding-left:' + (12 + depth(f) * 18) + 'px' },
        on: { click: function () { picked = f; draw(); } } }, [icon(f.role === 'inbox' ? 'inbox' : f.role === 'archive' ? 'archive' : f.role === 'trash' ? 'trash' : f.role === 'junk' ? 'spam' : 'folder'),
        h('span', { class: 'mp-frow-n', text: roleName(f) }), here ? h('em', { text: T('p.b.here') }) : null]);
      return b;
    };
    var draw = function () {
      clear(listEl);
      var shown = all.filter(function (f) { return !q || String(f.name + ' ' + f.path + ' ' + roleName(f)).toLowerCase().indexOf(q) >= 0; });
      if (!q) {
        var rec = S.recent.map(function (id) { return byId[id]; }).filter(function (f) { return f && !(f.id === o.current && mode === 'move'); });
        if (rec.length) {
          listEl.appendChild(h('div', { class: 'mp-lab', text: T('p.b.recent') }));
          rec.forEach(function (f) { listEl.appendChild(row(f, true)); });
          var acc = accountOf(o.accountId);
          listEl.appendChild(h('div', { class: 'mp-lab', text: acc ? accountLabel(acc) : '' }));
        }
      }
      shown.forEach(function (f) { listEl.appendChild(row(f, !!q)); });
      if (!shown.length) listEl.appendChild(h('div', { class: 'mp-empty', text: T('p.b.no_folders') }));
      if (seg) seg.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode ? 'true' : 'false'); });
      label();
    };
    var body = [];
    if (has('copy')) {
      seg = ['move', 'copy'].map(function (md) {
        return h('button', { type: 'button', class: 'mp-seg-b', attrs: { 'data-mode': md, 'aria-pressed': md === mode ? 'true' : 'false' }, on: { click: function () { mode = md; if (picked && picked.id === o.current && mode === 'move') picked = null; draw(); } } }, T(md === 'copy' ? 'p.b.copy' : 'p.b.move'));
      });
      body.push(h('div', { class: 'mp-seg', attrs: { role: 'group' } }, seg));
    }
    if (o.accountId == null) {
      body.push(h('p', { class: 'mp-fnote' }, [icon('warn', 15), h('span', { text: T('p.b.many_accounts') })]));
      body.push(h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog)]));
      title = dialog(nText(mode === 'copy' ? 'p.b.pick_copy' : 'p.b.pick_move', o.n), body).querySelector('h3');
      return;
    }
    var search = h('input', { class: 'dp-input', type: 'search', placeholder: T('p.b.find_folder'), attrs: { 'aria-label': T('p.b.find_folder') } });
    search.addEventListener('input', function () { q = search.value.trim().toLowerCase(); draw(); });
    body.push(h('label', { class: 'mp-search' }, [icon('search'), search]), listEl);
    if (S.accounts.length > 1) body.push(h('p', { class: 'mp-fnote' }, [icon('warn', 15), h('span', { text: T('p.b.one_account') })]));
    body.push(h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), goBtn]));
    title = dialog(nText(mode === 'copy' ? 'p.b.pick_copy' : 'p.b.pick_move', o.n), body).querySelector('h3');
    draw();
  }
  /** The bar above the list while mails are selected (mockup frame 6). */
  function bulkBar() {
    var n = selCount();
    var allShown = S.items.length > 0 && S.items.every(function (m) { return isSel(m.id); });
    var bib = function (ic, label, kind, o) {
      var x = o || {};
      return h('button', { type: 'button', class: 'mp-bib' + (x.danger ? ' is-danger' : ''), disabled: !!S.bulkBusy, attrs: { 'aria-label': label, title: label }, on: { click: function () { bulkDo(kind); } } }, [icon(ic), x.text ? h('em', { text: label }) : null]);
    };
    var items = selItems();
    var unreadAny = items.some(function (m) { return m.unread; });
    var unflagged = items.some(function (m) { return !m.flagged; }) || !items.length;
    var where = listTitle();
    return h('div', { class: 'mp-bulk', attrs: { role: 'toolbar', 'aria-label': T('p.b.bar') } }, [
      h('button', { type: 'button', class: 'mp-cb' + (allShown ? ' is-on' : ' is-part'), attrs: { role: 'checkbox', 'aria-checked': allShown ? 'true' : 'mixed', 'aria-label': T('p.b.select_page'), title: T('p.b.select_page') }, on: { click: selectShown } }, icon(allShown ? 'check' : 'minus', 13)),
      h('b', { class: 'mp-bulk-n', text: S.sel.all ? T('p.b.all_in', { n: n, where: where }) : T('p.b.selected', { n: n }) }),
      !S.sel.all && has('bulkAll') && S.view === 'box' && S.sel.total != null && S.sel.total > n
        ? h('button', { type: 'button', class: 'mp-link', on: { click: selectAllRange } }, T('p.b.select_all', { n: S.sel.total })) : null,
      h('span', { class: 'mp-sp' }),
      bib('archive', T('p.archive'), 'archive', { text: true }),
      bib('trash', T('p.delete'), 'delete', { text: true, danger: true }),
      bib('move', T('p.b.move'), 'move', { text: true }),
      has('copy') ? bib('copy', T('p.b.copy'), 'copy', { text: true }) : null,
      bib(unreadAny ? 'read' : 'mail', unreadAny ? T('p.b.read') : T('p.b.unread'), 'read'),
      bib('flag', unflagged ? T('p.b.flag') : T('p.b.unflag'), 'flag'),
      bib('spam', T('p.b.junk'), 'junk'),
      h('button', { type: 'button', class: 'mp-bib', attrs: { 'aria-label': T('p.b.clear'), title: T('p.b.clear') }, on: { click: clearSel } }, icon('close')),
    ]);
  }

  function showThread(threadId) {
    api('GET', 'threads/' + threadId).then(function (r) {
      var body = (r.items || []).map(function (x) {
        return h('button', { type: 'button', class: 'mp-item', on: { click: function () { closeDialog(); openMessage(x.id); } } }, [
          h('span', { class: 'mp-av', text: initials(x.from.name || x.from.email) }),
          h('span', { class: 'mp-it' }, [h('span', { class: 'mp-l1' }, [h('span', { class: 'mp-from', text: x.from.name || x.from.email }), h('span', { class: 'mp-time', text: fmtFull(x.date) })]),
            h('span', { class: 'mp-snip', text: x.snippet })]),
        ]);
      });
      dialog(T('p.thread_title'), [h('div', { class: 'mp-items' }, body)], { wide: true });
    }, fail);
  }

  // the AI bar: "Kurz gesagt", "Zu tun" as chips, reply suggestions
  function aiBar(m) {
    var box = h('div', { class: 'mp-ai' }, [h('div', { class: 'mp-ai-h' }, [icon('spark'), h('span', { text: T('p.ai_title') })])]);
    var body = h('div', { style: 'display:flex;flex-direction:column;gap:8px' });
    box.appendChild(body);
    var show = function (r) {
      clear(body);
      if (!r || r.status !== 'done') {
        body.appendChild(btn(T('p.ai_run'), function () { body.textContent = T('p.ai_working'); api('POST', 'ai/' + m.id).then(show, function (e) { clear(body); body.appendChild(h('p', { class: 'dp-hint', text: errText(e) })); }); }, { small: true, icon: 'spark' }));
        return;
      }
      if (r.summary) body.appendChild(h('p', { style: 'margin:0', text: r.summary }));
      if (r.todos && r.todos.length) {
        body.appendChild(h('div', { class: 'mp-chips' }, r.todos.map(function (td, i) {
          var label = td.text + (td.amount != null ? ' · ' + td.amount + ' ' + (td.currency || '') : '');
          // 1.11.0: a to-do ticked off (here or in „Notizen & Aufgaben“) is struck through
          return h('button', { type: 'button', class: 'mp-chip', attrs: td.done ? { style: 'text-decoration:line-through;opacity:.65' } : {}, on: { click: function () { todoDialog(m, td, i, function () { api('GET', 'ai/' + m.id).then(show, function () {}); }); } } }, [icon(td.done ? 'check' : (td.kind === 'event' || td.kind === 'deadline' ? 'cal' : 'spark'), 13), label]);
        })));
      }
      if (r.replies && r.replies.length) {
        body.appendChild(h('div', { class: 'mp-sub', text: T('p.ai_replies') }));
        body.appendChild(h('div', { class: 'mp-chips' }, r.replies.map(function (rp) {
          return h('button', { type: 'button', class: 'mp-chip', on: { click: function () { compose({ mode: 'reply', replyTo: m.id, text: rp.text }); } } }, rp.label);
        })));
      }
      if (!r.summary && !(r.todos || []).length && !(r.replies || []).length) body.appendChild(h('p', { class: 'dp-hint', text: T('p.ai_nothing') }));
    };
    api('GET', 'ai/' + m.id).then(show, function () { show(null); });
    return box;
  }

  function todoDialog(m, td, i, changed) {
    var err = h('p', { class: 'dp-err' });
    var acts = [btn(T('p.close'), closeDialog)];
    // 1.11.0: tick it off (or open it again) — the same in „Notizen & Aufgaben“
    acts.push(btn(td.done ? T('p.todo_reopen') : T('p.todo_done'), function () {
      api('POST', 'ai/' + m.id + '/todo/' + i, { action: td.done ? 'open' : 'done' }).then(function () { closeDialog(); if (changed) changed(); }, function (e) { err.textContent = errText(e); });
    }, { icon: td.done ? null : 'check' }));
    // 1.19.0: a to-do is a suggestion — into „Notizen & Aufgaben“ only with this button (or out again)
    if (has('todoTasks')) {
      acts.push(btn(td.taken ? T('p.todo_untake') : T('p.todo_take'), function () {
        api('POST', 'ai/' + m.id + '/todo/' + i, { action: td.taken ? 'untask' : 'task' }).then(function () { closeDialog(); if (!td.taken) toast(T('p.todo_taken')); if (changed) changed(); }, function (e) { err.textContent = errText(e); });
      }, { icon: td.taken ? null : 'check' }));
    }
    if (has('familyCalendar') && td.date) {
      acts.push(btn(T('p.to_family_calendar'), function () {
        api('POST', 'ai/' + m.id + '/todo/' + i, { action: 'family_calendar' }).then(function (r) { closeDialog(); toast(T('p.saved_in', { where: r.where })); }, function (e) { err.textContent = errText(e); });
      }, { primary: true, icon: 'cal' }));
    }
    dialog(td.text, [h('p', { class: 'dp-hint', text: [T('p.todo_' + td.kind), td.date ? new Date(td.date + 'T12:00:00').toLocaleDateString(LOCALE) : '', td.time || ''].filter(Boolean).join(' · ') }), err, h('div', { class: 'dp-actions' }, acts)]);
  }

  // attachments: download, "In Drive speichern" with Drive's suggestion
  function attachmentsCard(m) {
    var card = h('div', { class: 'mp-card' }, [h('div', { class: 'mp-ai-h', style: 'color:var(--text)' }, [icon('clip'), h('span', { text: T('p.attachments') })])]);
    var list = h('div', { class: 'mp-atts' });
    card.appendChild(list);
    var real = m.attachments.filter(function (t) { return !t.inline; });
    real.forEach(function (t) { list.appendChild(attRow(m, t)); });
    if (has('drive') && real.filter(function (t) { return !t.savedTo; }).length > 1) {
      card.appendChild(h('div', { class: 'dp-actions', style: 'justify-content:flex-start' }, btn(T('p.save_all'), function () {
        api('POST', 'messages/' + m.id + '/drive/save-all').then(function (r) { toast(T('p.saved_n', { n: (r.saved || []).length })); openMessage(m.id); }, fail);
      }, { small: true, icon: 'drive' })));
    }
    return card;
  }

  // 1.8.0: GateControl's virus scan on an attachment (`scan`) → { text, cls } of its chip, or null
  function scanChip(s) {
    if (!s) return null;
    var f = s.finding || '?';
    if (s.removed) return { text: T('p.scan_removed'), cls: 'is-crit' };
    if (s.blocked && s.state === 'pending') return { text: T('p.scan_pending'), cls: '' };
    if (s.blocked && s.state === 'infected') return { text: T('p.scan_quarantined', { finding: f }), cls: 'is-crit' };
    if (s.blocked) return { text: T('p.scan_blocked'), cls: 'is-crit' };
    if (s.state === 'infected') return { text: T('p.scan_marked', { finding: f }), cls: 'is-warn' };
    if (s.state === 'unscannable') return { text: T('p.scan_unscannable'), cls: 'is-quiet' };
    return null;
  }
  function scanEl(s) {
    var c = scanChip(s);
    return c ? h('span', { class: 'mp-scan ' + c.cls, text: c.text }) : null;
  }

  function attRow(m, t) {
    var sugg = h('div', { class: 'mp-sugg' });
    var row = h('div', { class: 'mp-att' }, [
      h('span', { class: 'mp-att-ic', text: extOf(t.name) }),
      h('div', { class: 'mp-att-tx' }, [h('b', { text: t.name, attrs: { title: t.name } }), h('span', { class: 'mp-sub', text: fmtSize(t.size) }), scanEl(t.scan), sugg]),
    ]);
    var acts = h('div', { class: 'mp-tools' });
    row.appendChild(acts);
    // held back by the virus scan (or removed): nothing that opens, downloads or files it
    if (t.scan && t.scan.blocked) return row;
    acts.appendChild(btn(T('p.download'), function () {
      // marked as malware, not blocked (the administrator's "Nur markieren"): asked first
      if (t.scan && t.scan.state === 'infected') {
        var e2 = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
        dialog(T('p.scan_title'), [h('p', { class: 'dp-hint', text: T('p.scan_download_anyway', { name: t.name, finding: t.scan.finding || '?' }) }), e2,
          h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.download_anyway'), function () { closeDialog(); download(0); }, { danger: true })])]);
        return;
      }
      download(0);
    }, { small: true }));
    // a large attachment still loading at the provider: 409 busy (reason loading) — asked again a few times
    function download(n) {
      api('GET', 'messages/' + m.id + '/attachments/' + t.id).then(function (r) {
        if (!r.url) { toast(T('p.no_download'), 'error'); return; }
        var link = h('a', { attrs: { href: r.url, download: t.name } });
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }, function (e) {
        // 1.8.0: held back by the virus scan, or removed — shown on the row from now on
        if (e && e.extra && e.extra.scan) { t.scan = e.extra.scan; renderRead(m); }
        if (e && e.code === 'busy' && e.extra && e.extra.reason === 'loading' && n < 12) {
          if (n === 0) toast(T('p.att_loading'));
          setTimeout(function () { download(n + 1); }, Math.min(Math.max(Number(e.extra.retryAfter) || 5, 2), 30) * 1000);
          return;
        }
        fail(e);
      });
    }
    if (!has('drive')) return row;
    if (t.savedTo) { add(sugg, [T('p.in_drive') + ' ', h('b', { text: t.savedTo.where })]); return row; }
    var remember = h('input', { type: 'checkbox' });
    var showSugg = function (s, dup) {
      clear(sugg);
      if (dup) sugg.appendChild(h('span', { text: T('p.duplicate') + ' ' }));
      if (s) add(sugg, [T('p.suggest_as') + ' ', h('b', { text: s.name }), ' ' + T('p.suggest_in') + ' ', h('b', { text: s.where }), s.reason === 'learned' || s.reason === 'rule' ? ' · ' + T('p.reason_' + s.reason) : '']);
      else if (s === null) sugg.appendChild(h('span', { text: T('p.no_suggestion') }));
    };
    if (t.suggestion) showSugg(t.suggestion, false);
    var save = function (folderId) {
      var body = { remember: remember.checked };
      if (folderId) body.folderId = folderId;
      api('POST', 'messages/' + m.id + '/attachments/' + t.id + '/drive/save', body).then(function (r) { t.savedTo = r.savedTo; toast(T('p.saved_in', { where: r.savedTo.where })); renderRead(m); }, fail);
    };
    acts.appendChild(btn(T('p.save_drive'), function () {
      if (t.suggestion) { save(null); return; }
      api('POST', 'messages/' + m.id + '/attachments/' + t.id + '/drive/suggest').then(function (r) {
        t.suggestion = r.suggestion;
        showSugg(r.suggestion, r.duplicate);
        if (r.suggestion) save(null); else drivePicker('folder', function (f) { save(f.id); });
      }, fail);
    }, { small: true, primary: true, icon: 'drive' }));
    acts.appendChild(btn(T('p.other_folder'), function () { drivePicker('folder', function (f) { save(f.id); }); }, { small: true }));
    row.appendChild(h('label', { class: 'dp-check', style: 'flex-basis:100%;font-size:12.5px' }, [remember, h('span', { text: T('p.always_sender', { sender: m.from.name || m.from.email }) })]));
    if (!t.suggestion) {
      api('POST', 'messages/' + m.id + '/attachments/' + t.id + '/drive/suggest').then(function (r) { t.suggestion = r.suggestion; showSugg(r.suggestion, r.duplicate); }, function () {});
    }
    return row;
  }

  /** Sanitized HTML (GateControl's) in a shadow root of `host` → the wrapping element (links and pictures are the caller's). */
  function shadowHtml(host, html, text) {
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var wrap = document.createElement('div');
    if (html) wrap.innerHTML = html; // sanitized by GateControl (gc.mail.sanitize): no script, no handlers
    else wrap.appendChild(h('pre', { style: 'white-space:pre-wrap;font:14px/1.5 system-ui,sans-serif;margin:0', text: text || '' }));
    var style = document.createElement('style');
    style.textContent = ':host{all:initial;display:block;font:14px/1.5 system-ui,sans-serif;color:#111}img{max-width:100%;height:auto}a{color:#0b6bcb}table{max-width:100%}';
    root.appendChild(style);
    root.appendChild(wrap);
    return wrap;
  }

  // the body: sanitized HTML in a shadow root, pictures only when allowed
  function bodyCard(m) {
    var card = h('div', { class: 'mp-card' });
    if (m.bodyMissing) {
      // the provider is slow (a first sync, a large mail): the snippet meanwhile, the body follows (live event)
      card.appendChild(h('div', { class: 'mp-note' }, [icon('mail'), h('span', { text: T('p.body_loading') }), btn(T('p.body_retry'), reloadOpen, { small: true })]));
    }
    if (m.imagesBlocked || m.trackers) {
      var note = h('div', { class: 'mp-note' }, [icon('shield'), h('span', { text: m.imagesBlocked ? T('p.images_blocked', { n: m.trackers || 0 }) : T('p.trackers', { n: m.trackers }) })]);
      if (m.imagesBlocked && has('images')) {
        note.appendChild(btn(T('p.images_once'), function () { api('POST', 'messages/' + m.id + '/images', { allow: 'once' }).then(function (x) { S.open = x; renderRead(x); }, fail); }, { small: true }));
        note.appendChild(btn(T('p.images_sender'), function () { api('POST', 'messages/' + m.id + '/images', { allow: 'sender' }).then(function (x) { S.open = x; renderRead(x); }, fail); }, { small: true }));
      }
      card.appendChild(note);
    }
    var host = h('div', { class: 'mp-body' });
    card.appendChild(host);
    var wrap = shadowHtml(host, m.html, m.text);
    Array.prototype.forEach.call(wrap.querySelectorAll('img'), function (img) {
      var src = img.getAttribute('src') || '';
      if (/^img\//.test(src)) {
        img.removeAttribute('src');
        if (m.imagesBlocked) { img.setAttribute('alt', img.getAttribute('alt') || T('p.image')); return; }
        api('GET', src).then(function (r) { img.setAttribute('src', 'data:' + r.mime + ';base64,' + r.data); }, function () {});
      } else if (/^cid:/i.test(src)) {
        img.removeAttribute('src');
        var cid = src.slice(4).replace(/^<|>$/g, '');
        var att = (m.attachments || []).filter(function (t) { return t.cid === cid; })[0];
        if (att) api('GET', 'cid/' + m.id + '/' + att.id).then(function (r) { if (r.url) img.setAttribute('src', r.url); }, function () {});
      } else if (!/^data:/i.test(src)) img.removeAttribute('src');
    });
    // links: the frame opens no window — show the address to copy
    wrap.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a') : null;
      if (!a) return;
      ev.preventDefault();
      var href = a.getAttribute('href') || '';
      if (!/^(https?:|mailto:)/i.test(href)) return;
      if (/^mailto:/i.test(href)) { compose({ to: [href.slice(7).split('?')[0]] }); return; }
      linkDialog(href);
    });
    return card;
  }

  /** A link the frame cannot open: the address to copy. */
  function linkDialog(href, title) {
    dialog(title || T('p.link_title'), [h('div', { class: 'dp-url' }, [h('span', { text: href }), btn(T('p.copy'), function () { copyText(href); }, { small: true })]), h('p', { class: 'dp-hint', text: T('p.link_hint') })]);
  }

  // ── dialogs ──────────────────────────────────────────────

  var win = null;  // the window on top: { box, o, last: what had the focus before it }
  var under = [];  // the ones below it (o.over): each is there again, as it was, once that one is closed
  /** o: { wide, sub, onClose: closed by the person, over: on top of the window that is open, if one is } → its element */
  function dialog(title, body, o) {
    var x = o || {};
    var back = $('mp-dialog');
    // (an answer from before never takes the place of a window opened since)
    var late = win && mine !== undefined && mine !== win;
    // (clicked twice: the same window from the same place, and nothing was done in it yet — the second one takes its place)
    var twice = late && !win.used && win.from === mine && win.title === title;
    if (win && !twice && (x.over || late)) under.push(win);
    else if (!x.over && !twice) under = [];
    var last = document.activeElement;
    clear(back);
    var box = h('div', { class: 'dp-dialog' + (x.wide ? ' is-wide' : ''), attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } }, [
      h('div', { style: 'display:flex;align-items:flex-start;gap:12px' }, [
        h('div', { style: 'flex:1;min-width:0;display:flex;flex-direction:column;gap:12px' }, [h('h3', { text: title }), x.sub ? h('p', { class: 'dp-dialog-sub', text: x.sub }) : null]),
        ibtn('close', T('p.close'), dismiss),
      ]),
    ].concat(body || []));
    back.appendChild(box);
    back.hidden = false;
    var self = win = { box: box, o: x, last: twice ? win.last : last, title: title, from: mine, used: false };
    ['input', 'change', 'click'].forEach(function (e) { box.addEventListener(e, function () { self.used = true; }); });
    if (mine !== undefined) mine = win; // (what this answer asks for from here on belongs to the new one)
    return box;
  }
  /** Closes the window on top; in what is done with an answer: the one that was open when it was asked for, if it still is. */
  function closeDialog() { closeWindow(mine === undefined ? win : mine); }
  function closeWindow(w) {
    if (!w) return;
    if (w !== win) { under = under.filter(function (x) { return x !== w; }); return; }
    var back = $('mp-dialog');
    clear(back);
    win = under.pop() || null;
    if (win) back.appendChild(win.box); else back.hidden = true;
    if (w.last && w.last.focus) { try { w.last.focus(); } catch (e) { /* gone */ } }
  }
  /** Closed by the person (the cross, Escape). */
  function dismiss() {
    if (win && win.o.onClose && win.o.onClose() === false) return; // (it closes itself, or stays)
    closeDialog();
  }
  /** A question before `go` (the frame has no window.confirm()): `yes` is the button and the title. What is open below stays. */
  function ask(yes, text, go) {
    var no = btn(T('p.cancel'), closeDialog);
    dialog(yes, [h('p', { class: 'dp-hint', text: text }), h('div', { class: 'dp-actions' }, [no, btn(yes, function () { if (w !== win) return; closeDialog(); go(); }, { danger: true })])], { over: true });
    var w = win;
    no.focus();
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    if (!$('mp-dialog').hidden) dismiss();
    else if (S.area === 'mail' && selCount() > 0) clearSel();
  });

  function field(label, input) { return h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: label }), input]); }

  // a Drive folder or file: areas, then folders (Drive's browse through this plugin)
  function drivePicker(mode, onPick) {
    var listEl = h('div', { class: 'mp-pick' });
    var where = h('p', { class: 'dp-hint' });
    var err = h('p', { class: 'dp-err' });
    var stack = [];
    var cur = null;
    var here = btn(T('p.save_here'), function () { if (cur && cur.folder.writable) { closeDialog(); onPick(cur.folder); } }, { primary: true });
    var load = function (q) {
      api('GET', 'drive/browse', null, q).then(function (r) {
        cur = r;
        where.textContent = r.folder.where;
        here.disabled = !r.folder.writable;
        clear(listEl);
        if (stack.length) listEl.appendChild(h('button', { type: 'button', on: { click: function () { stack.pop(); load(stack.length ? stack[stack.length - 1] : q0); } } }, [icon('back'), T('p.up')]));
        (r.items || []).forEach(function (x) {
          if (!x.isDir && mode === 'folder') return;
          listEl.appendChild(h('button', { type: 'button', on: { click: function () {
            if (x.isDir) { var nq = { folder: x.id, dirs: mode === 'folder' ? '1' : '' }; stack.push(nq); load(nq); } else { closeDialog(); onPick(x); }
          } } }, [icon(x.isDir ? 'folder' : 'file'), h('span', { class: 'mp-tx', text: x.name }), x.isDir ? null : h('span', { class: 'mp-sub', text: fmtSize(x.size) })]));
        });
        if (!listEl.firstChild) listEl.appendChild(h('div', { class: 'mp-empty', text: T('p.empty_folder') }));
      }, function (e) { err.textContent = errText(e); });
    };
    var q0 = { dirs: mode === 'folder' ? '1' : '' };
    var areasEl = h('div', { class: 'dp-chips' });
    api('GET', 'drive/areas').then(function (r) {
      (r.areas || []).forEach(function (a) {
        areasEl.appendChild(h('button', { type: 'button', on: { click: function () { stack = []; q0 = { area: a.id, dirs: mode === 'folder' ? '1' : '' }; load(q0); } } }, a.label));
      });
    }, function () {});
    dialog(mode === 'folder' ? T('p.pick_folder') : T('p.pick_file'), [areasEl, where, listEl, err, mode === 'folder' ? h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), here]) : null], { wide: true, over: true });
    load(q0);
  }

  // ── writing ──────────────────────────────────────────────

  function people(text) {
    // (not at a comma within "…" or <…>: "Brandt, Tim" <tim@example.com>)
    return (String(text || '').match(/(?:"[^"]*"|<[^<>]*>|[^,;])+/g) || []).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function personText(p) {
    var name = String(p.name || '').replace(/["<>]/g, '').trim();
    return name ? (/[,;]/.test(name) ? '"' + name + '"' : name) + ' <' + p.email + '>' : p.email;
  }
  function peopleText(list) { return (list || []).map(personText).join(', '); }

  function compose(o) {
    var what = o.mode + ':' + o.replyTo;
    if (o.mode && compose.on === what) return; // (clicked twice: one draft)
    var body = { attachments: [] };
    if (o.mode) { body.mode = o.mode; body.replyTo = o.replyTo; }
    if (o.to) body.to = o.to;
    // a new mail is a draft once something is in it; for an answer the server fills in who gets it and the quote
    if (!o.mode) {
      var a = accountOf(S.box) || S.accounts[0];
      if (!a) return;
      editDraft({ id: null, accountId: a.id, to: (o.to || []).map(function (x) { return typeof x === 'string' ? { name: '', email: x } : x; }), cc: [], bcc: [], subject: '', html: '', attachments: [], warnings: [] }, o.text, true);
      return;
    }
    compose.on = what;
    api('POST', 'drafts', body).then(function (r) { if (compose.on === what) compose.on = null; editDraft(r.draft, o.text, true); }, function (e) { if (compose.on === what) compose.on = null; fail(e); });
  }

  function suggestBox(input) {
    var box = h('div', { class: 'mp-sugglist', hidden: true });
    var timer = null;
    input.addEventListener('input', function () {
      if (timer) clearTimeout(timer);
      var parts = people(input.value);
      var q = /[,;]\s*$/.test(input.value) ? '' : parts[parts.length - 1] || '';
      if (q.length < 2) { box.hidden = true; return; }
      timer = setTimeout(function () {
        api('GET', 'contacts', null, { q: q }).then(function (r) {
          clear(box);
          (r.items || []).forEach(function (c) {
            box.appendChild(h('button', { type: 'button', on: { click: function () {
              parts[parts.length - 1] = personText(c);
              input.value = parts.join(', ') + ', ';
              input.dispatchEvent(new Event('input'));
              box.hidden = true;
              input.focus();
            } } }, (c.name ? c.name + ' · ' : '') + c.email));
          });
          box.hidden = !box.firstChild;
        }, function () { box.hidden = true; });
      }, 250);
    });
    return box;
  }

  /** Addresses as typed; `all`: also what is none yet (the server says so then), else only what can be kept. */
  var MAIL_RE = /^[^\s@<>()"',;:\\[\]]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)+$/; // (server/util.js)
  function isMail(x) { var m = /<([^<>]*)>\s*$/.exec(x); return MAIL_RE.test((m ? m[1] : x).trim()); }
  function peopleOf(text, all) {
    return people(text).filter(function (x) { return all || isMail(x); }).map(function (x) {
      var m = isMail(x) && /^(.*?)<([^<>]*)>\s*$/.exec(x);
      return m ? { name: m[1].replace(/"/g, '').trim(), email: m[2].trim() } : x;
    });
  }
  /** The rest: no address yet, kept as typed. */
  function halfOf(text) { return people(text).filter(function (x) { return !isMail(x); }).join(', '); }
  /** The text of a draft's HTML, in a document of its own: nothing in it is loaded or runs. */
  function plainText(html) {
    var lines = String(html || '').replace(/<br\b[^>]*>|<\/(?:p|div|li|blockquote|h[1-6]|tr)>/gi, '\n');
    var doc = document.implementation && document.implementation.createHTMLDocument ? document.implementation.createHTMLDocument('') : null;
    if (!doc) return lines.replace(/<[^>]*>/g, '').trim();
    doc.body.innerHTML = lines;
    return doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim();
  }
  function draftKey() {
    var out = '';
    while (out.length < 32) out += Math.random().toString(36).slice(2);
    return out.slice(0, 32);
  }
  var openDrafts = []; // the savers of the mails that are being written (one on top of another at most)
  var hanging = [];
  /** GC.unsaved while a saver hangs (not while somebody merely types). */
  function hangs(saver, on) {
    var was = hanging.length > 0;
    hanging = hanging.filter(function (x) { return x !== saver; }).concat(on ? [saver] : []);
    if (was === hanging.length > 0) return;
    if (window.GC && typeof window.GC.unsaved === 'function') { try { window.GC.unsaved(hanging.length > 0); } catch (e) { /* an older GateControl */ } }
  }
  window.addEventListener('beforeunload', function () { openDrafts.forEach(function (x) { x.last(); }); });
  window.addEventListener('pagehide', function () { openDrafts.forEach(function (x) { x.last(); }); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) openDrafts.forEach(function (x) { x.save(false).catch(function () {}); }); });

  function editDraft(d, text, fresh) {
    var from = h('select', { class: 'dp-input' }, S.accounts.map(function (a) { return h('option', { value: String(a.id), selected: a.id === d.accountId, text: accountLabel(a) }); }));
    var line = function (k) { return [peopleText(d[k]), d.partial && d.partial[k]].filter(Boolean).join(', '); };
    var to = h('input', { class: 'dp-input', type: 'text', value: line('to'), attrs: { autocomplete: 'off' } });
    var cc = h('input', { class: 'dp-input', type: 'text', value: line('cc'), attrs: { autocomplete: 'off' } });
    var bcc = h('input', { class: 'dp-input', type: 'text', value: line('bcc'), attrs: { autocomplete: 'off' } });
    var subject = h('input', { class: 'dp-input', type: 'text', value: d.subject || '' });
    var editor = h('div', { class: 'mp-editor', attrs: { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': T('p.text') } });
    editor.innerHTML = d.html || ''; // the person's own draft (the server keeps no script in it)
    // a new draft: the account's signature on top (the server never adds it)
    var acc = accountOf(d.accountId);
    if (fresh && acc && acc.signature) {
      var sg = document.createElement('p');
      sg.appendChild(document.createTextNode('-- '));
      acc.signature.split('\n').forEach(function (l) { sg.appendChild(document.createElement('br')); sg.appendChild(document.createTextNode(l)); });
      editor.insertBefore(sg, editor.firstChild);
      var top = document.createElement('p'); // (with a line of its own: an empty one has no height, and typing starts beside the signature)
      top.appendChild(document.createElement('br'));
      editor.insertBefore(top, editor.firstChild);
    }
    if (text) { var p = document.createElement('p'); p.textContent = text; editor.insertBefore(p, editor.firstChild); }
    var atts = h('div', { class: 'mp-atts' });
    var warns = h('div', { class: 'mp-warns' });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var later = h('input', { class: 'dp-input', type: 'datetime-local', style: 'width:auto' });
    var word = h('span', { class: 'mp-sub mp-dstate', attrs: { role: 'status' } });
    var current = d;
    var strict = false; // sending: every address counts
    var fields = function () {
      return { accountId: Number(from.value), to: peopleOf(to.value, strict), cc: peopleOf(cc.value, strict), bcc: peopleOf(bcc.value, strict), subject: subject.value, html: editor.innerHTML,
        partial: strict ? null : { to: halfOf(to.value), cc: halfOf(cc.value), bcc: halfOf(bcc.value) } };
    };
    var show = function (x) {
      current = x;
      clear(atts);
      x.attachments.forEach(function (t) {
        atts.appendChild(h('div', { class: 'mp-att' }, [h('span', { class: 'mp-att-ic', text: t.as === 'link' ? 'LINK' : extOf(t.name) }),
          h('div', { class: 'mp-att-tx' }, [h('b', { text: t.name }), h('span', { class: 'mp-sub', text: t.as === 'link' ? T('p.as_link') : fmtSize(t.size) }), scanEl(t.scan)]),
          ibtn('close', T('p.remove'), function () {
            saver.detach(t.id).catch(function () {});
          })]));
      });
      clear(warns);
      (x.warnings || []).forEach(function (w) { if (w.kind !== 'partial_address') warns.appendChild(h('p', { text: w.text })); });
    };
    var saver = window.MailDraft.draftSaver({
      draft: d, api: api, fields: fields, key: draftKey, touched: !!text,
      setTimeout: function (f, ms) { return setTimeout(f, ms); }, clearTimeout: function (x) { clearTimeout(x); },
      shown: function (x) { show(x); }, unsaved: function (on) { hangs(saver, on); },
      state: function (x) { word.textContent = T('p.draft_' + x); },
      failed: function (e) { err.textContent = ['network', 'failed', 'offline', 'internal'].indexOf(e.code) >= 0 ? T('p.draft_failed') : errText(e); },
      conflict: function (now, e) { conflicted(now, e); },
    });
    // a mail something is in already stays below this one
    openDrafts = openDrafts.filter(function (x) { return x.touched(); });
    var over = openDrafts.length > 0;
    openDrafts.push(saver);
    var done = false;
    /**
     * The draft there is, or may be (its answer was lost), is deleted. One that was changed elsewhere meanwhile stays; asked: the person
     * wanted it gone, and is told.
     */
    var forget = function (x, asked) {
      var del = function (d) { return api('DELETE', 'drafts/' + d.id, undefined, { rev: d.rev }); };
      var mine = function (d) { if (!saver.ours(d)) throw codeErr('conflict'); return del(d); };
      // (a save whose answer was lost: the rev here is an older one)
      return (x.id ? del(x).catch(function (e) { if (e.code === 'conflict' && e.extra && e.extra.draft) return mine(e.extra.draft); throw e; })
        : api('POST', 'drafts', { clientKey: x.maybe }).then(function (r) { return r.existing ? mine(r.draft) : del(r.draft); })) // (it never arrived: made just now)
        .catch(function (e) {
          if (e.code === 'not_waiting') { toast(T('p.draft_in_outbox'), 'warn'); reloadAll(); return; } // (sent, only the answer was lost)
          if (e.code !== 'not_found' && (asked || e.code !== 'conflict')) toast(T('p.draft_not_deleted'), 'error');
        }).then(loadDrafts);
    };
    var ended = function () {
      done = true;
      openDrafts = openDrafts.filter(function (x) { return x !== saver; });
      hangs(saver, false);
      closeWindow(mail);
      loadDrafts();
    };
    /** Changed elsewhere (`now`: as it is there), or sent or deleted there: nothing is written over it until the person says what counts. */
    var open = null; // the question nobody answered yet: nothing is saved until then, and it is there again when something has to be
    var again = function (e) { if (e && e.held && open) conflicted(open.now, e); };
    var conflicted = function (now, e) {
      if (done || (sending && e && e.code === 'not_waiting')) return;
      open = { now: now };
      var other = now ? h('textarea', { class: 'dp-input', attrs: { rows: '6', readonly: true, 'aria-label': T('p.draft_conflict_title') } }) : null;
      if (now) { other.value = (now.subject ? now.subject + '\n\n' : '') + plainText(now.html); }
      var mine = function () { open = null; closeDialog(); err.textContent = ''; saver.mine(now).catch(function () {}); };
      var alone = function () { open = null; closeDialog(); err.textContent = ''; var had = saver.files(); saver.mine(null).then(function () { toast(T(had ? 'p.draft_both_atts' : 'p.draft_both_done'), had ? 'warn' : undefined); }, function () {}); };
      var theirs = function () {
        closeDialog();
        saver.drop();
        ended();
        if (now) editDraft(now);
      };
      dialog(T(now ? 'p.draft_conflict_title' : 'p.draft_gone_title'), [h('p', { class: 'dp-hint', text: T(now ? 'p.draft_conflict' : asked ? 'p.draft_sent_maybe' : 'p.draft_gone') }), other,
        h('div', { class: 'dp-actions' }, [btn(T(now ? 'p.draft_theirs' : 'p.discard'), theirs, { danger: !now }), now ? btn(T('p.draft_mine'), mine) : null,
          btn(T(now ? 'p.draft_both' : 'p.draft_keep'), alone, { primary: true })])],
      { over: true });
    };
    var addFiles = function (list) { err.textContent = ''; saver.attach(list).catch(function () {}); };
    /** Is there anything in it? (The signature is none, nor is a quote nobody wrote above.) */
    var start = null;
    var empty = function () { return !saver.files() && !to.value.trim() && !cc.value.trim() && !bcc.value.trim() && !subject.value.trim() && (editor.innerHTML === start || (!editor.textContent.trim() && !editor.querySelector('img'))); };
    var closing = false;
    /** The window is closed: what was written stays as a draft, nothing written leaves nothing behind. Not saved: it stays open and says so. */
    var close = function () {
      if (closing || sending) return false;
      if (!saver.touched() || empty()) {
        saver.drop().then(function (x) { if ((x.id || x.maybe) && (fresh || empty())) return forget(x); });
        ended();
        return false;
      }
      closing = true;
      err.textContent = '';
      saver.save(true).then(function () { closing = false; if (done) return; saver.drop(); ended(); toast(T('p.draft_saved')); }, function (e) { closing = false; again(e); });
      return false;
    };
    var discard = function () {
      var go = function () {
        ended();
        saver.drop().then(function (x) { if (x.id || x.maybe) return forget(x, true); });
      };
      if (!saver.touched() && fresh) go(); else ask(T('p.discard_draft'), T('p.discard_q'), go);
    };
    var fileInput = $('mp-file');
    var onFiles = function () {
      var files = Array.prototype.slice.call(fileInput.files || []);
      fileInput.value = '';
      if (!files.length || !window.GC.upload) return;
      Promise.all(files.map(function (f) { return window.GC.upload(f).then(function (r) { return { mediaId: r.mediaId, name: f.name }; }); }))
        // GC.upload rejects with GateControl's answer in e.data (since 1.5.0 read: storage_unavailable, server_full, …)
        .then(addFiles, function (e) { err.textContent = errText({ code: (e && ((e.data && e.data.code) || e.code)) || 'upload_failed' }); });
    };
    fileInput.onchange = onFiles;
    var sending = false, asked = false; // asked: a send had no answer, the mail may have gone out
    var send = function (sendAt) {
      if (sending || closing) return;
      var half = [to, cc, bcc].map(function (x) { return halfOf(x.value); }).filter(Boolean).join(', ');
      if (half) { err.textContent = T('p.no_address', { text: half }); return; }
      sending = strict = true;
      err.textContent = '';
      saver.save(true).then(function () {
        var x = saver.at();
        if (!x.id) throw codeErr('invalid');
        return api('POST', 'drafts/' + x.id + '/send', Object.assign(x.rev ? { rev: x.rev } : {}, sendAt ? { sendAt: sendAt } : {}))
          .then(null, function (e) { if (['network', 'failed', 'internal'].indexOf(e.code) >= 0) asked = true; throw e; });
      }).then(function (r) {
        saver.drop();
        ended();
        if (sendAt) { toast(T('p.planned', { when: fmtFull(r.sendAt) })); reloadAll(); return; }
        snack(T('p.sending'), T('p.undo'), function () {
          api('POST', 'outbox/' + r.outboxId + '/cancel').then(function (c) { api('GET', 'drafts/' + c.draftId).then(function (g) { editDraft(g.draft); }, fail); }, fail);
        }, Math.max(1000, r.undoUntil - Date.now()));
        setTimeout(reloadAll, Math.max(1000, r.undoUntil - Date.now()) + 1500);
      }, function (e) {
        sending = strict = false;
        // (sent the first time already, only the answer was lost)
        if (e.code === 'not_waiting') { saver.drop(); ended(); toast(errText(e)); reloadAll(); return; }
        if (e.code === 'conflict' && e.extra && e.extra.draft && !e.held) { conflicted(e.extra.draft, e); return; }
        again(e);
        if (e.code === 'not_found' && !open) { conflicted(null, e); return; }
        if (!e.held && e.code !== 'not_found') err.textContent = errText(e);
      });
    };
    show(d);
    var rows = [
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.from') }), from]),
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.to') }), h('div', null, [to, suggestBox(to)])]),
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.cc') }), h('div', null, [cc, suggestBox(cc)])]),
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.bcc') }), h('div', null, [bcc, suggestBox(bcc)])]),
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.subject') }), subject]),
      editor, atts,
      h('div', { class: 'mp-tools' }, [
        btn(T('p.from_device'), function () { fileInput.click(); }, { small: true, icon: 'clip' }),
        has('drive') ? btn(T('p.from_drive'), function () {
          drivePicker('file', function (f) {
            if (!(f.size > 20 * 1024 * 1024)) { addFiles([{ driveNodeId: f.id, as: 'copy' }]); return; }
            var add = function (as) { return function () { closeDialog(); addFiles([{ driveNodeId: f.id, as: as }]); }; };
            dialog(f.name, [h('p', { class: 'dp-hint', text: T('p.as_link_q') }), h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.as_copy_do'), add('copy')), btn(T('p.as_link_do'), add('link'), { primary: true })])], { over: true });
          });
        }, { small: true, icon: 'drive' }) : null,
        word,
      ]),
      warns, err,
      h('div', { class: 'dp-actions' }, [
        btn(T('p.discard'), discard, { danger: true }),
        later,
        btn(T('p.send_later'), function () { var t = later.value ? new Date(later.value).getTime() : NaN; if (!isFinite(t)) { later.focus(); return; } send(t); }, { icon: 'clock' }),
        btn(T('p.save_draft'), function () { err.textContent = ''; saver.save(true).then(function (x) { if (x) toast(T('p.draft_saved')); }, again); }),
        btn(T('p.send'), function () { send(null); }, { primary: true, icon: 'send' }),
      ]),
    ];
    [to, cc, bcc, subject, editor].forEach(function (x) { x.addEventListener('input', saver.changed); });
    from.addEventListener('change', saver.changed);
    start = editor.innerHTML;
    if (text) saver.changed();
    dialog(d.subject || T('p.new_mail'), rows, { wide: true, onClose: close, over: over });
    var mail = win;
    (d.to && d.to.length ? editor : to).focus();
  }

  // ── accounts ─────────────────────────────────────────────

  function addAccount() {
    api('GET', 'providers').then(function (list) {
      var grid = h('div', { class: 'mp-providers' }, list.map(function (p) {
        var sub = p.auth === 'microsoft' ? T('p.auth_microsoft') : p.auth === 'app_password' ? T('p.auth_app_password') : p.auth === 'imap' ? 'IMAP' : T('p.auth_password');
        return h('button', { type: 'button', class: 'mp-provider', on: { click: function () { p.auth === 'microsoft' ? microsoftDialog(p) : passwordDialog(p); } } },
          [h('span', { class: 'mp-av', text: initials(p.label) }), h('span', { class: 'mp-it' }, [h('b', { text: p.label }), h('span', { class: 'mp-sub', text: sub })])]);
      }));
      dialog(T('p.add_account'), [grid], { wide: true });
    }, fail);
  }

  function passwordDialog(p) {
    var email = h('input', { class: 'dp-input', type: 'email', attrs: { autocomplete: 'off' } });
    var pass = h('input', { class: 'dp-input', type: 'password', attrs: { autocomplete: 'new-password' } });
    // 1.17.0: sender name and signature suggested from the profile (GET me `suggest`) — the person can change or clear them
    var sg = suggestion();
    var name = h('input', { class: 'dp-input', type: 'text', value: sg.senderName || '' });
    var sig = h('textarea', { class: 'dp-input', attrs: { rows: '2' } });
    sig.value = sg.signature || '';
    var color = h('input', { class: 'dp-input', type: 'color', value: '#46E0A0', style: 'width:64px;padding:2px' });
    var user = h('input', { class: 'dp-input', type: 'text', attrs: { autocomplete: 'off' } });
    var ih = h('input', { class: 'dp-input', type: 'text' }); var ip = h('select', { class: 'dp-input' }, [h('option', { value: '993', text: '993 (TLS)' }), h('option', { value: '143', text: '143 (STARTTLS)' })]);
    var sh = h('input', { class: 'dp-input', type: 'text' }); var sp = h('select', { class: 'dp-input' }, [h('option', { value: '465', text: '465 (TLS)' }), h('option', { value: '587', text: '587 (STARTTLS)' })]);
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var imap = p.id === 'imap';
    var servers = imap ? h('div', { style: 'display:flex;flex-direction:column;gap:10px' }, [field(T('p.username'), user),
      h('div', { class: 'mp-frow' }, [h('span', { text: 'IMAP' }), h('div', { style: 'display:flex;gap:8px' }, [ih, ip])]),
      h('div', { class: 'mp-frow' }, [h('span', { text: 'SMTP' }), h('div', { style: 'display:flex;gap:8px' }, [sh, sp])])]) : null;
    if (imap) {
      email.addEventListener('change', function () {
        if (!email.value || ih.value) return;
        api('POST', 'accounts/discover', { email: email.value }).then(function (r) {
          if (r.imap) { ih.value = r.imap.host; ip.value = String(r.imap.port); }
          if (r.smtp) { sh.value = r.smtp.host; sp.value = String(r.smtp.port); }
          if (r.auth === 'microsoft') err.textContent = T('p.use_microsoft');
        }, function () {});
      });
    }
    var go = function () {
      err.textContent = '';
      var b = { provider: p.id, email: email.value.trim(), password: pass.value, name: name.value.trim(), color: color.value, signature: sig.value };
      if (imap) {
        b.username = user.value.trim() || undefined;
        b.imap = { host: ih.value.trim(), port: Number(ip.value), security: ip.value === '993' ? 'tls' : 'starttls' };
        b.smtp = { host: sh.value.trim(), port: Number(sp.value), security: sp.value === '465' ? 'tls' : 'starttls' };
      }
      connect.disabled = true;
      api('POST', 'accounts', b).then(function () { closeDialog(); toast(T('p.account_added')); loadMe().then(reloadAll); }, function (e) { connect.disabled = false; err.textContent = errText(e); });
    };
    var connect = btn(T('p.connect'), go, { primary: true });
    dialog(T('p.setup', { provider: p.label }), [
      p.hint ? h('div', { class: 'dp-note' }, [icon('warn'), h('span', { text: p.hint[CTX.lang] || p.hint.de })]) : null,
      field(T('p.email'), email), field(p.auth === 'app_password' ? T('p.app_password') : T('p.password'), pass), servers,
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.name_color') }), h('div', { style: 'display:flex;gap:8px' }, [name, color])]),
      field(T('p.signature'), sig), sg.from === 'profile' ? h('p', { class: 'dp-hint', text: T('p.suggest_profile') }) : null,
      h('p', { class: 'dp-hint', text: T('p.password_note') }), err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), connect]),
    ]);
    email.focus();
  }

  /**
   * Microsoft by device code: a new account, or (`again`, an Account) signed in anew — since 1.3.0 for the calendar and
   * contact rights (the scopes of GET me); afterwards still without them → the company must allow them.
   */
  function microsoftDialog(p, again) {
    if (!has('microsoft')) { dialog(p.label, [h('p', { class: 'dp-hint', text: T('p.microsoft_off') })]); return; }
    var box = h('div', { style: 'display:flex;flex-direction:column;gap:12px' }, h('p', { class: 'dp-hint', text: T('p.loading') }));
    var stopped = false;
    var title = again ? T('p.relogin_title', { account: again.email }) : T('p.setup', { provider: p.label });
    var note = again ? T('p.relogin_text', { account: again.email }) : p.hint ? (p.hint[CTX.lang] || p.hint.de) : '';
    dialog(title, [h('p', { class: 'dp-hint', text: note }), box], { onClose: function () { stopped = true; } });
    var start = { kind: p.id === 'm365' ? 'business' : 'personal' };
    if (again) start.accountId = again.id;
    api('POST', 'accounts/microsoft/device', start).then(function (d) {
      clear(box);
      add(box, [h('p', { text: T('p.device_step1') }), h('div', { class: 'dp-url' }, [h('span', { text: d.verificationUri }), btn(T('p.copy'), function () { copyText(d.verificationUri); }, { small: true })]),
        h('p', { text: T('p.device_step2') }), h('div', { class: 'mp-code', text: d.userCode }), btn(T('p.copy_code'), function () { copyText(d.userCode); }, { small: true }),
        h('p', { class: 'dp-hint', text: T('p.device_wait') })]);
      var poll = function () {
        if (stopped || $('mp-dialog').hidden) return;
        api('GET', 'accounts/microsoft/device/' + d.deviceId).then(function (r) {
          if (r.status === 'pending') { setTimeout(poll, d.interval * 1000); return; }
          if (r.status === 'done') {
            closeDialog();
            toast(again ? T('p.relogged') : T('p.account_added'));
            loadMe().then(function () { renderNav(); if (again) afterRelogin(again.id); else reloadAll(); });
            return;
          }
          clear(box); box.appendChild(h('p', { class: 'dp-err', text: T('p.device_' + r.status) }));
        }, function (e) { clear(box); box.appendChild(h('p', { class: 'dp-err', text: errText(e) })); });
      };
      setTimeout(poll, d.interval * 1000);
    }, function (e) { clear(box); box.appendChild(h('p', { class: 'dp-err', text: errText(e) })); });
  }

  /** Signed in anew: the rights are there (the area reloads), or the company has to allow them (its consent link). */
  function afterRelogin(id) {
    var a = accountOf(id);
    if (!a || !(a.missingScopes || []).length) { refreshArea(); return; }
    var url = S.me && S.me.microsoft ? S.me.microsoft.adminConsentUrl : null;
    dialog(T('p.consent_title'), [h('p', { class: 'dp-hint', text: T('p.consent_company', { account: a.email }) }),
      url ? h('div', { class: 'dp-url' }, [h('span', { class: 'mp-mono', text: url }), btn(T('p.copy'), function () { copyText(url); }, { small: true })]) : null,
      h('div', { class: 'dp-actions' }, btn(T('p.close'), closeDialog))]);
  }
  function relogin(a) { microsoftDialog({ id: a.provider, label: a.email, hint: null }, a); }
  function refreshArea() {
    if (S.area === 'calendar' && CAL) CAL.show();
    else if (S.area === 'contacts' && CON) CON.show();
    else reloadAll();
  }

  /**
   * The band „Kalender und Kontakte von <Konto> freigeben“ with „Neu anmelden“ for every Microsoft account without
   * `scope` (Calendars.ReadWrite / Contacts.ReadWrite) — or null.
   */
  function consentBand(scope) {
    var list = S.accounts.filter(function (a) { return (a.missingScopes || []).indexOf(scope) >= 0; });
    if (!list.length) return null;
    return h('div', { class: 'mp-bands' }, list.map(function (a) {
      return h('div', { class: 'dp-note is-warn' }, [icon('warn'), h('span', { style: 'flex:1', text: T('p.consent_band', { account: a.name ? a.name + ' · ' + a.email : a.email }) }),
        btn(T('p.relogin'), function () { relogin(a); }, { small: true })]);
    }));
  }

  function settingsDialog() {
    var threads = h('input', { type: 'checkbox', class: 'dp-sw', checked: S.settings.threads !== false });
    threads.addEventListener('change', function () { api('PUT', 'settings', { threads: threads.checked }).then(function (r) { S.settings = r.settings; loadList(); }, fail); });
    var rows = [h('label', { class: 'dp-check' }, [threads, h('span', { text: T('p.threads') })])];
    // since 1.13.0: what swiping does in the apps (and the quick buttons on the PC), asking before deleting
    if (has('swipeV2')) rows.push.apply(rows, swipeRows());
    // since 1.9.0: the person's free/busy for everybody in GateControl (on unless switched off here or in „Kalender teilen“)
    if (has('freeBusy') && CAL) {
      var fb = h('input', { type: 'checkbox', class: 'dp-sw', attrs: { 'aria-label': T('p.s.fb_all') } });
      fb.disabled = true;
      CAL.load().then(function () { fb.checked = !(CAL.state.prefs && CAL.state.prefs.freeBusy === false); fb.disabled = false; }, function () {});
      fb.addEventListener('change', function () {
        api('PUT', 'calendar/settings', { freeBusy: fb.checked }).then(function (r) { CAL.state.prefs = r.prefs; toast(T('p.saved')); }, function (e) { fb.checked = !fb.checked; fail(e); });
      });
      rows.push(h('label', { class: 'mp-swrow' }, [h('span', { class: 'mp-two', style: 'flex:1;min-width:0' }, [h('span', { text: T('p.s.fb_all') }), h('span', { class: 'mp-sub', text: T('p.s.fb_all_d') })]), fb]));
    }
    rows.push(h('div', { class: 'mp-lab', text: T('p.accounts') }));
    S.accounts.forEach(function (a) {
      rows.push(h('button', { type: 'button', class: 'mp-row is-acc', on: { click: function () { accountDialog(a); } } }, [accAvatar(a, true), accText(a),
        a.state !== 'ok' && a.state !== 'syncing' ? h('span', { class: 'mp-warn', text: T('p.state_' + a.state) }) : null]));
    });
    rows.push(h('div', { class: 'dp-actions', style: 'justify-content:flex-start' }, btn(T('p.add_account'), addAccount, { icon: 'plus', small: true })));
    dialog(T('p.settings'), rows);
  }

  function swipeRows() {
    var sw = S.settings.swipe || { left: S.settings.swipeLeft || 'archive', right: S.settings.swipeRight || 'read' };
    var put = function (body, undoFn) { api('PUT', 'settings', body).then(function (r) { S.settings = r.settings; toast(T('p.saved')); }, function (e) { undoFn(); fail(e); }); };
    var sel = function (side) {
      var cur = sw[side];
      var s = h('select', { class: 'dp-input', attrs: { 'aria-label': T(side === 'left' ? 'p.s.swipe_left' : 'p.s.swipe_right') } },
        ['archive', 'delete', 'read', 'flag', 'move', 'junk', 'none'].map(function (v) { return h('option', { value: v, selected: v === cur, text: T('p.s.sw_' + v) }); }));
      s.addEventListener('change', function () {
        var body = { swipe: {} };
        body.swipe[side] = s.value;
        put(body, function () { s.value = cur; });
        cur = s.value;
      });
      return field(T(side === 'left' ? 'p.s.swipe_left' : 'p.s.swipe_right'), s);
    };
    var ask = h('input', { type: 'checkbox', class: 'dp-sw', checked: !!S.settings.confirmDelete, attrs: { 'aria-label': T('p.s.confirm_delete') } });
    ask.addEventListener('change', function () { put({ confirmDelete: ask.checked }, function () { ask.checked = !ask.checked; }); });
    return [
      h('div', { class: 'mp-lab', text: T('p.s.swipe') }),
      h('div', { class: 'mp-swipe' }, [sel('left'), sel('right')]),
      h('p', { class: 'dp-hint', text: T('p.s.swipe_hint') }),
      h('label', { class: 'mp-swrow' }, [h('span', { class: 'mp-two', style: 'flex:1;min-width:0' }, [h('span', { text: T('p.s.confirm_delete') }), h('span', { class: 'mp-sub', text: T('p.s.confirm_delete_d') })]), ask]),
    ];
  }

  /** 1.17.0: the suggestion of GET me for sender name and signature ({ senderName, signature, from }) — empty on an older plugin. */
  function suggestion() {
    var x = S.me && S.me.suggest;
    return x && typeof x === 'object' ? x : { senderName: '', signature: null, from: 'account' };
  }

  /**
   * 1.17.0: „Aus dem Profil übernehmen“ in the account dialog — only when the profile has a name that differs from the
   * account's or the signature is empty; it fills the fields, saving is still the person's step.
   */
  function suggestRow(name, sig) {
    var sg = suggestion();
    if (sg.from !== 'profile' || !sg.senderName) return null;
    if (name.value.trim() === sg.senderName && (sig.value.trim() || !sg.signature)) return null;
    var row = h('div', { class: 'dp-note' }, [h('span', { style: 'flex:1', text: T('p.suggest_text', { name: sg.senderName }) }),
      btn(T('p.suggest_take'), function () {
        name.value = sg.senderName;
        if (!sig.value.trim() && sg.signature) sig.value = sg.signature;
        row.hidden = true;
      }, { small: true })]);
    return row;
  }

  function accountDialog(a) {
    var name = h('input', { class: 'dp-input', type: 'text', value: a.name || '' });
    var color = h('input', { class: 'dp-input', type: 'color', value: a.color, style: 'width:64px;padding:2px' });
    var sel = function (v, opts) { return h('select', { class: 'dp-input' }, opts.map(function (o) { return h('option', { value: o, selected: o === v, text: T('p.opt_' + o) }); })); };
    var push = sel(a.push, ['off', 'relevant', 'all']);
    var atts = sel(a.attachments, ['off', 'suggest', 'auto']);
    var kind = sel(a.kind, ['personal', 'business']);
    var aiSw = h('input', { type: 'checkbox', class: 'dp-sw', checked: a.ai });
    var sig = h('textarea', { class: 'dp-input', attrs: { rows: '3' } });
    sig.value = a.signature || '';
    var pass = h('input', { class: 'dp-input', type: 'password', attrs: { autocomplete: 'new-password', placeholder: T('p.password_keep') } });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var ms = a.provider === 'outlook' || a.provider === 'm365';
    // since 1.3.0: the account's calendar and contacts (sync on/off, their state; own servers, the iCal address of Gmail)
    var pim = pimSection(a, ms);
    var save = function () {
      err.textContent = '';
      var b = { name: name.value.trim(), color: color.value.toUpperCase(), push: push.value, attachments: atts.value, kind: kind.value, ai: aiSw.checked, signature: sig.value };
      if (!ms && pass.value) b.password = pass.value;
      pim.fill(b);
      api('PATCH', 'accounts/' + a.id, b).then(function () { closeDialog(); toast(T('p.saved')); loadMe().then(renderNav); }, function (e) { err.textContent = errText(e); });
    };
    var remove = function () {
      ask(T('p.remove_account'), T('p.remove_q', { account: accountLabel(a) }), removeNow);
    };
    var removeNow = function () {
      api('DELETE', 'accounts/' + a.id).then(function () { closeDialog(); loadMe().then(function () { S.box = 'all'; S.folderId = null; if (S.accounts.length) reloadAll(); else { renderNav(); renderEmpty(); } }); }, fail);
    };
    dialog(accountLabel(a), [
      a.error ? h('div', { class: 'dp-note is-warn' }, [icon('warn'), h('span', { text: T('p.state_' + a.state) })]) : null,
      h('div', { class: 'mp-frow' }, [h('span', { text: T('p.name_color') }), h('div', { style: 'display:flex;gap:8px' }, [name, color])]),
      field(T('p.push'), push), has('drive') ? field(T('p.attachments_mode'), atts) : null, field(T('p.kind'), kind),
      has('ai') ? h('label', { class: 'dp-check' }, [aiSw, h('span', { text: T('p.ai_account') })]) : null,
      field(T('p.signature'), sig), suggestRow(name, sig), ms ? btn(T('p.relogin'), function () { relogin(a); }, { small: true }) : field(T('p.new_password'), pass),
      pim.el,
      err, h('div', { class: 'dp-actions' }, [btn(T('p.remove_account'), remove, { danger: true }), btn(T('p.cancel'), closeDialog), btn(T('p.save'), save, { primary: true })]),
    ]);
  }

  /** The calendar and contacts part of the account dialog → { el, fill(body) } (nothing without the features). */
  function pimSection(a, ms) {
    var parts = [];
    var sws = {};
    var side = function (what, feature, label) {
      var x = a[what];
      if (!x || !has(feature)) return;
      var sw = h('input', { type: 'checkbox', class: 'dp-sw', checked: x.sync !== false, attrs: { 'aria-label': label } });
      sws[what] = sw;
      var state = x.state === 'consent_required' || x.state === 'none' || x.state === 'off' || x.state === 'ok' || x.state === 'syncing' || x.state === 'auth_failed' || x.state === 'unreachable' ? x.state : 'syncing';
      parts.push(h('div', { class: 'mp-swrow' }, [h('span', { class: 'mp-two', style: 'flex:1;min-width:0' }, [h('span', { text: label }),
        h('span', { class: 'mp-sub', text: T('p.side_' + state) + (x.server && state !== 'off' && state !== 'none' ? ' · ' + x.server : '') + (x.readOnly ? ' · ' + T('p.side_read_only') : '') })]), sw]));
    };
    side('calendar', 'calendar', T('p.sync_calendar'));
    side('contacts', 'contacts', T('p.sync_contacts'));
    if (ms && (a.missingScopes || []).length) parts.push(h('div', { class: 'dp-note is-warn' }, [icon('warn'), h('span', { text: T('p.consent_band', { account: a.email }) })]));
    var inputs = {};
    if (!ms && parts.length) {
      var inp = function (k, type, ph) { inputs[k] = h('input', { class: 'dp-input', type: type, placeholder: ph || '', attrs: { autocomplete: type === 'password' ? 'new-password' : 'off' } }); return inputs[k]; };
      var box = h('div', { class: 'mp-col', hidden: true });
      if (a.provider === 'gmail' || a.provider === 'imap') box.appendChild(field(T('p.ics_url'), inp('icsUrl', 'url', 'https://calendar.google.com/calendar/ical/…/basic.ics')));
      if (a.provider === 'gmail') box.appendChild(h('p', { class: 'dp-hint', text: T('p.ics_hint') }));
      if (a.provider !== 'gmail') {
        box.appendChild(field(T('p.caldav_url'), inp('caldavUrl', 'url', 'https://')));
        box.appendChild(field(T('p.carddav_url'), inp('carddavUrl', 'url', 'https://')));
        box.appendChild(field(T('p.dav_password'), inp('davPassword', 'password', T('p.dav_password_ph'))));
      }
      parts.push(btn(T('p.dav_servers'), function () { box.hidden = !box.hidden; }, { small: true }));
      parts.push(box);
    }
    return {
      el: parts.length ? h('div', { class: 'mp-col' }, [h('div', { class: 'mp-lab', style: 'padding-left:0', text: T('p.pim_title') })].concat(parts)) : null,
      fill: function (b) {
        if (sws.calendar && sws.calendar.checked !== (a.calendar.sync !== false)) b.calendarSync = sws.calendar.checked;
        if (sws.contacts && sws.contacts.checked !== (a.contacts.sync !== false)) b.contactsSync = sws.contacts.checked;
        Object.keys(inputs).forEach(function (k) { var v = inputs[k].value.trim(); if (v) b[k] = v; });
      },
    };
  }

  // ── Zum Ablegen, Ausgang ─────────────────────────────────

  function showFiling() {
    S.view = 'filing'; AI.end();
    renderNav();
    api('GET', 'filing').then(function (r) {
      S.filing = r.items || [];
      var el = $('mp-list');
      clear(el);
      el.appendChild(h('div', { class: 'mp-head' }, [ibtn('menu', T('p.menu'), function () { showPane('nav'); }, 'mp-menu-btn'),
        h('div', { class: 'mp-head-tx' }, [h('h2', { text: T('p.filing') }), h('div', { class: 'mp-sub', text: T('p.filing_sub') })])]));
      if (!S.filing.length) { el.appendChild(h('div', { class: 'mp-items' }, h('div', { class: 'mp-empty', text: T('p.filing_empty') }))); return; }
      var list = h('div', { class: 'mp-atts' });
      S.filing.forEach(function (it) {
        var s = it.suggestion;
        list.appendChild(h('div', { class: 'mp-att' }, [h('span', { class: 'mp-att-ic', text: extOf(it.name) }),
          h('div', { class: 'mp-att-tx' }, [h('b', { text: it.name }), h('span', { class: 'mp-sub', text: (it.from.name || it.from.email) + ' · ' + fmtTime(it.date) }),
            s ? h('span', { class: 'mp-sugg', text: T('p.suggestion_pct', { where: s.where, pct: Math.round((s.confidence || 0) * 100) }) }) : null]),
          h('div', { class: 'mp-tools' }, [
            s ? btn(T('p.file_it'), function () { api('POST', 'filing/' + it.id + '/confirm', {}).then(function (x) { toast(T('p.saved_in', { where: x.savedTo.where })); showFiling(); }, fail); }, { small: true, primary: true }) : null,
            btn(T('p.other_folder'), function () { drivePicker('folder', function (f) { api('POST', 'filing/' + it.id + '/confirm', { folderId: f.id }).then(function (x) { toast(T('p.saved_in', { where: x.savedTo.where })); showFiling(); }, fail); }); }, { small: true }),
            btn(T('p.dont_file'), function () { api('POST', 'filing/' + it.id + '/dismiss').then(showFiling, fail); }, { small: true }),
          ])]));
      });
      el.appendChild(list);
    }, fail);
  }

  function showDrafts() {
    S.view = 'drafts'; AI.end();
    renderNav();
    showPane('list');
    renderDrafts();
    loadDrafts();
  }
  function renderDrafts() {
    var el = $('mp-list');
    clear(el);
    el.appendChild(h('div', { class: 'mp-head' }, [ibtn('menu', T('p.menu'), function () { showPane('nav'); }, 'mp-menu-btn'), h('div', { class: 'mp-head-tx' }, h('h2', { text: T('p.drafts') })),
      btn(T('p.new_mail'), function () { compose({}); }, { icon: 'pen', primary: true, small: true })]));
    var list = h('div', { class: 'mp-atts' });
    var open = function (d) { return function () { api('GET', 'drafts/' + d.id).then(function (r) { editDraft(r.draft); }, function (e) { fail(e); loadDrafts(); }); }; };
    S.drafts.forEach(function (d) {
      var who = d.to.map(function (p) { return p.name || p.email; }).join(', ') + (d.toCount > d.to.length ? ' +' + (d.toCount - d.to.length) : '');
      var a = S.accounts.length > 1 ? accountOf(d.accountId) : null;
      var name = d.subject || T('p.no_subject');
      list.appendChild(h('div', { class: 'mp-att mp-draft' }, [icon('pen'),
        h('button', { type: 'button', class: 'mp-att-tx mp-draft-open', on: { click: open(d) } }, [h('b', { text: name }),
          h('span', { class: 'mp-sub', text: [who ? T('p.to') + ': ' + who : null, d.snippet].filter(Boolean).join(' · ') }),
          h('span', { class: 'mp-sub', text: [fmtTime(d.updatedAt), d.attachments ? T(d.attachments === 1 ? 'p.draft_att_1' : 'p.draft_att_n', { n: d.attachments }) : null, a ? accountLabel(a) : null].filter(Boolean).join(' · ') })]),
        ibtn('trash', T('p.draft_delete') + ': ' + name, function () {
          ask(T('p.draft_delete'), T('p.draft_delete_q', { subject: name }), function () {
            api('DELETE', 'drafts/' + d.id, undefined, { rev: d.rev }).then(loadDrafts, function (e) {
              if (e.code === 'not_waiting') { toast(T('p.draft_in_outbox'), 'warn'); reloadAll(); } else if (e.code !== 'not_found') fail(e);
              loadDrafts();
            });
          });
        })]));
    });
    if (!S.drafts.length) list.appendChild(h('div', { class: 'mp-empty', text: T('p.empty') }));
    el.appendChild(list);
  }

  function showOutbox() {
    S.view = 'outbox'; AI.end();
    renderNav();
    api('GET', 'outbox').then(function (r) {
      S.outbox = r.items || [];
      var el = $('mp-list');
      clear(el);
      el.appendChild(h('div', { class: 'mp-head' }, [ibtn('menu', T('p.menu'), function () { showPane('nav'); }, 'mp-menu-btn'), h('div', { class: 'mp-head-tx' }, h('h2', { text: T('p.outbox') }))]));
      var list = h('div', { class: 'mp-atts' });
      S.outbox.forEach(function (o) {
        list.appendChild(h('div', { class: 'mp-att' }, [icon(o.state === 'failed' ? 'warn' : 'clock'),
          h('div', { class: 'mp-att-tx' }, [h('b', { text: o.subject || T('p.no_subject') }), h('span', { class: 'mp-sub', text: o.state === 'failed' ? (o.error === 'attachment_gone' ? T('p.send_gone') : T('p.send_failed', { code: o.error || '' })) : T('p.planned', { when: fmtFull(o.sendAt) }) })]),
          h('div', { class: 'mp-tools' }, [
            btn(T('p.edit'), function () { api('POST', 'outbox/' + o.id + '/cancel').then(function (c) { api('GET', 'drafts/' + c.draftId).then(function (g) { editDraft(g.draft); showOutbox(); }, fail); }, fail); }, { small: true }),
          ])]));
      });
      if (!S.outbox.length) list.appendChild(h('div', { class: 'mp-empty', text: T('p.empty') }));
      el.appendChild(list);
    }, fail);
  }

  // ── calendar and contacts (since 1.3.0) ─────────────────

  /** A file to keep: GateControl's GC.saveFile, else a download link. */
  function saveFile(b64, mime, name) {
    var bin = atob(b64 || '');
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var blob = new Blob([bytes], { type: mime });
    if (window.GC && typeof window.GC.saveFile === 'function') return window.GC.saveFile(blob, name);
    var link = h('a', { attrs: { href: 'data:' + mime + ';base64,' + b64, download: name } });
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return Promise.resolve();
  }
  /** Open a mail of the list's kind (from the contacts or the calendar). */
  function openMail(id) { setArea('mail'); openMessage(id); }
  /** The mails of an address (the sender view: a search). */
  function mailsOf(address) { S.area = 'mail'; S.box = 'all'; S.folderId = null; S.q = address; S.view = 'search'; AI.end(); showPane('list'); renderNav(); loadList(); }

  var UI = {
    CTX: CTX, LOCALE: LOCALE, S: S, L: window.MailPimLogic, T: T, h: h, add: add, clear: clear, icon: icon, btn: btn, ibtn: ibtn, toast: toast, api: api, errText: errText, fail: fail,
    has: has, dialog: dialog, closeDialog: closeDialog, ask: ask, field: field, accountOf: accountOf, accountLabel: accountLabel, accAvatar: accAvatar, initials: initials,
    fmtTime: fmtTime, fmtFull: fmtFull, copyText: copyText, linkDialog: linkDialog, compose: compose, openMail: openMail, mailsOf: mailsOf, showPane: showPane,
    renderNav: renderNav, toMailRow: toMailRow, setArea: setArea, relogin: relogin, consentBand: consentBand, saveFile: saveFile, suggestBox: suggestBox,
    shadowHtml: shadowHtml, loadMe: loadMe,
    calendar: function () { return CAL; }, contacts: function () { return CON; },
  };
  // since 1.25.0: the AI in the search
  var AI = window.MailSearchAi.attach(Object.assign({}, UI, {
    clear: clear, labelled: field, openMessage: openMessage, readAgain: readAgain, redraw: renderList, find: F,
    field: searchField, box: function () { return S.box; }, startSearch: function () { typed(false); },
  }));
  if (window.MailCalendar) CAL = window.MailCalendar.attach(UI);
  if (window.MailContacts) CON = window.MailContacts.attach(UI);

  boot();
})();
