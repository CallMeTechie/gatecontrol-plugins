/* Drive (gatecontrol-drive) — the portal tab "Drive" (mockup "Portal – Dateien & Freigabe").
 *
 * The areas (my files, the family, the children's folders, team folders) on the left, the folder as tiles or a list
 * (with GateControl's previews — pictures, and HEIC photos and videos whose device sent one), breadcrumbs, search; upload with the button or by dropping files and folders (GC.upload, then uploads/commit — a
 * name that exists asks: a new version, keep both, or skip); a preview for pictures, videos and sound (the signed
 * media URL — every other type downloads); new folder, rename, move (also into another area), versions, trash;
 * sharing with people without an account (links v2: view, view + download, upload into a folder; 1 / 7 / 30 days or
 * without an end; an optional PIN; the log); "Geteilte Links" and "Papierkorb" as pages. Live: the event 'changed'
 * (GC.on) reloads the folder shown when its area changed.
 * Since 1.5.0: "Geräte" as a page (my PCs and phones that back up or sync folders, their folders and last backup,
 * "Gerät vergessen"); a file deleted on such a device shows "wird am … gelöscht" and can be kept ("Behalten"); empty
 * files upload without GC.upload (uploads/commit { size: 0 }).
 * Since 1.6.0: a direct link opens its node (`drive=<id>` in the frame's address — GateControl passes the portal's
 * parameter on to the frame; a folder opens, a file opens its folder and shows itself), "Direktlink kopieren" (GET me
 * links); "Ordner hochladen" (<input webkitdirectory>) besides dropping folders — sub folders are made, empty ones too,
 * with the overall progress; the ransomware protection: a banner while a device of mine is stopped ("Rückgängig
 * machen", "War ich – freigeben", the changes), for administrators the page "Vorfälle" with everyone's (live: 'guard').
 *
 * Since 1.7.0: "Fotos" (a timeline by month with previews, "Vor einem Jahr", choosing several to put them into an
 * album), "Alben" (make, rename, cover, the photo frame of the wall tablet, remove photos, delete), "Speicher" (space
 * per area — an administrator: every area and person —, the largest files, duplicates to keep or put into the trash,
 * old versions cleaned up by those who may), "Zeitreise" for a folder (a preview, then back to a time; the result can be
 * undone) and the date a photo was taken on upload (EXIF of a JPEG, else the file's date).
 *
 * Since 1.8.0 (only while GET me features say so): "Dokument-Infos" in a file's actions (AI for documents — what the AI
 * suggests: rename / move with one click, the deadlines with a reminder; "KI für Dokumente" on or off per area in the
 * folder's tools), the page "Fristen", and "Importieren" (connect Google Drive or OneDrive, browse, pick files and
 * folders, a Drive folder as the target; the jobs with their progress, live: 'import').
 * Since 1.12.0: several files and folders at once (ui/bulk.js — the checkboxes, the green bar, the right-click menu,
 * Strg+X / C / V, dragging onto a folder, "Ziel wählen", one question for the same names, the jobs with their progress
 * and "Rückgängig"; in the photos Strg / Umschalt and "Alle" / "Keine" per month).
 * Since 1.9.0: vault folders, end-to-end encrypted (ui/vault.js with ui/vaultcrypto.js: names decrypted here, files
 * encrypted before GC.upload and decrypted after GC.mediaBytes, the device key in GC.keys — GateControl ≥ 1.211.0);
 * "Im Browser bearbeiten" for documents while an office server is set up (POST nodes/<id>/office, GC.openTab).
 *
 * Since 1.14.0 (AI in Drive, ui/ki.js — only while GET me features say so): "Dateien | Fragen" at the search (a question
 * asked with Enter, the answer card with its sources), the page "Fristen" by month with "In den Familienkalender",
 * "In Dokument umwandeln" for pictures and PDF scans ("Scan prüfen": Word, Excel, PDF), and on "Fotos" the search by
 * what is on them (the words the phones recognised, the chips "+ Meer").
 * Since 1.16.0 (places and people, ui/places.js — only while GET me features say so): on "Fotos" the search with marks
 * (a person, a place) and suggestions, the result by day with its district and the place's map; "Karte" and "Personen"
 * below "Fotos" in the menu (a person, "Wer ist das?"), "Orte und Personen" in the Drive settings.
 * Since 1.18.0 (feature overview, ui/overview.js): "Übersicht | Dateien | Fotos" at the top; the overview is the start
 * (a direct link opens its node instead). "Fotos" shows only the photos: the chips (with the count to check) and,
 * above, "Karte" and "Personen" — no memories and no band any more (they are in the overview).
 *
 * The frame is sandboxed (opaque origin, no storage, no network of its own): everything goes through GC.call /
 * GC.upload. Server and user text only ever goes into textContent or attributes — never innerHTML.
 */
(function () {
  'use strict';

  var CTX = window.DP_CTX || { texts: {}, lang: 'de' };
  var LOCALE = CTX.lang === 'en' ? 'en-GB' : 'de-DE';
  var NS = 'http://www.w3.org/2000/svg';
  var PAGE = 200;
  var LIVE_DELAY_MS = 400;

  // ── texts ────────────────────────────────────────────────

  function T(k, p) {
    var s = CTX.texts && CTX.texts[k] != null ? String(CTX.texts[k]) : k;
    if (p) Object.keys(p).forEach(function (x) { s = s.split('{{' + x + '}}').join(String(p[x])); });
    return s;
  }
  function P(k, n, p) { return T(k + (n === 1 ? '.one' : '.other'), Object.assign({ count: n }, p || {})); }

  // ── DOM helpers (text only through textContent / attributes) ──

  var ICONS = {
    cloud: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    file: 'M6 3h8l4 4v14H6z|M14 3v4h4',
    image: 'M4 5h16v14H4z|M4 16l5-5 4 4 2-2 5 5|M15 9h.01',
    video: 'M3 6h13v12H3z|M16 10l5-3v10l-5-3',
    audio: 'M9 18V5l11-2v13|M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0|M20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14|M20 20l-3.5-3.5',
    upload: 'M12 16V4|M7 9l5-5 5 5|M4 16v4h16v-4',
    plus: 'M12 5v14M5 12h14',
    more: 'M12 6h.01M12 12h.01M12 18h.01',
    grid: 'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
    list: 'M8 6h12M8 12h12M8 18h12|M4 6h.01M4 12h.01M4 18h.01',
    share: 'M18 8a3 3 0 1 0 0-6a3 3 0 1 0 0 6|M6 15a3 3 0 1 0 0-6a3 3 0 1 0 0 6|M18 22a3 3 0 1 0 0-6a3 3 0 1 0 0 6|M8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1|M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    trash: 'M4 7h16|M10 11v6M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3',
    history: 'M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5|M12 7v5l3 3',
    edit: 'M4 20h4L19 9l-4-4L4 16z|M14 6l4 4',
    move: 'M5 12h14|M13 6l6 6-6 6',
    download: 'M12 4v12|M7 11l5 5 5-5|M4 20h16',
    eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z|M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
    copy: 'M9 9h11v11H9z|M5 15H4V4h11v1',
    close: 'M6 6l12 12M18 6L6 18',
    info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18|M12 11v5M12 8h.01',
    restore: 'M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5',
    up: 'M12 19V5|M5 12l7-7 7 7',
    device: 'M3 5h18v11H3z|M8 20h8|M12 16v4',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z|M12 8v5M12 16h.01',
    folderUp: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M12 16v-6|M9 13l3-3 3 3',
    photos: 'M4 6h16v13H4z|M4 15l4-4 4 4 3-3 5 5|M15 10h.01',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4z|M12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
    album: 'M5 4h12a2 2 0 0 1 2 2v14l-4-3-4 3-4-3-4 3V6a2 2 0 0 1 2-2z',
    storage: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z|M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6|M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18|M12 7v5l3 2',
    check: 'M5 12l5 5 9-10',
    frame: 'M3 4h18v14H3z|M7 21h10|M7 14l3-3 3 3 2-2 3 3',
    spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z|M19 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
    bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z|M10 20a2 2 0 0 0 4 0',
    cloudIn: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z|M12 9v6|M9.5 12.5L12 15l2.5-2.5',
    lock: 'M5 11h14v10H5z|M8 11V8a4 4 0 0 1 8 0v3',
    key: 'M7 14a4 4 0 1 0 0-8a4 4 0 1 0 0 8|M10.5 11.5L20 21|M16 17l2-2|M18 19l2-2',
    office: 'M6 3h8l4 4v14H6z|M14 3v4h4|M9 13h6M9 17h4',
    // the menu (since 1.11.0)
    person: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8|M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6',
    people: 'M9 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7|M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5|M17 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5|M17 14.5c2.2.2 3.8 2 4.5 4.5',
    child: 'M2 9l10-5 10 5-10 5z|M6 11v5c2 2 10 2 12 0v-5',
    chevRight: 'M9 6l6 6-6 6',
    // the viewer of pictures and videos (since 1.21.0)
    chevLeft: 'M15 6l-6 6 6 6',
    zoomIn: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14|M20 20l-3.5-3.5|M11 8v6M8 11h6',
    zoomOut: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14|M20 20l-3.5-3.5|M8 11h6',
    expand: 'M4 9V4h5|M20 9V4h-5|M4 15v5h5|M20 15v5h-5',
    chevDown: 'M6 9l6 6 6-6',
    menu: 'M4 6h16M4 12h16M4 18h16',
    // work photos apart (since 1.13.0): the review mark, the bag of a work photo, home (private)
    help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7v.5|M12 17.5v.5',
    bag: 'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z|M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
    home: 'M3 11l9-7 9 7|M5 10v10h14V10',
    folderPlus: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M12 10v6M9 13h6',
    // AI in Drive (since 1.14.0): the family calendar
    calendar: 'M4 6h16v14H4z|M4 10h16|M8 3v4M16 3v4',
    // the overview (since 1.18.0): Mail's attachments to file
    mail: 'M4 6h16v12H4z|M4 7l8 6 8-6',
    // places and people (since 1.16.0)
    pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z|M12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
    gear: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z|M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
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
    (ICONS[name] || '').split('|').forEach(function (d) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    });
    return s;
  }

  /** h('div', { class, text, attrs: {}, on: {}, hidden, value, type, … }, [children]) */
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
  var $ = function (id) { return document.getElementById(id); };

  function btn(label, onClick, o) {
    var x = o || {};
    return h('button', { type: 'button', class: 'dp-btn' + (x.primary ? ' dp-btn-primary' : '') + (x.danger ? ' dp-btn-danger' : '') + (x.small ? ' dp-btn-sm' : ''), disabled: x.disabled, on: { click: onClick }, attrs: x.attrs },
      [x.icon ? icon(x.icon) : null, h('span', { text: label })]);
  }
  function ibtn(name, label, onClick, o) {
    var x = o || {};
    return h('button', { type: 'button', class: 'dp-ib' + (x.cls ? ' ' + x.cls : '') + (x.on ? ' is-on' : ''), on: { click: onClick }, attrs: { 'aria-label': label, title: label, 'aria-pressed': x.pressed == null ? null : String(!!x.pressed) } }, icon(name, x.size || 18));
  }

  var toastTimer = null;
  function toast(text, kind) {
    var t = $('dp-toast');
    t.textContent = text;
    t.className = 'dp-toast' + (kind === 'error' ? ' is-error' : '');
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, kind === 'error' ? 6000 : 3000);
  }

  /** Copies text: a hidden text area + execCommand (works in a sandboxed frame during the click), then navigator.clipboard. */
  function copyText(text) {
    var value = String(text == null ? '' : text);
    var ok = false;
    var ta = h('textarea', { class: 'dp-clip', attrs: { readonly: true, 'aria-hidden': 'true', tabindex: '-1' } });
    ta.value = value;
    document.body.appendChild(ta);
    try { ta.select(); ta.setSelectionRange(0, value.length); ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) { toast(T('p.copied')); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(function () { toast(T('p.copied')); }, function () { toast(T('p.copy_failed'), 'error'); });
      return;
    }
    toast(T('p.copy_failed'), 'error');
  }

  // ── formats ──────────────────────────────────────────────

  function fmtSize(n) {
    var b = Number(n) || 0;
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var i = 0;
    while (b >= 1024 && i < units.length - 1) { b /= 1024; i++; }
    var digits = i === 0 || b >= 100 ? 0 : 1;
    return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(b) + ' ' + units[i];
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return T('p.today_at', { time: d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) });
    return d.toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  }
  function fmtDay(iso) {
    var d = iso ? new Date(iso) : null;
    return d && !isNaN(d.getTime()) ? d.toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  }
  /** "Auf „PC“ gelöscht – kommt am … in den Papierkorb." of a marked node (since 1.5.0). */
  function markText(n) {
    return n.deletedOnDevice ? T('p.marked_on', { device: n.deletedOnDevice, date: fmtDay(n.deleteAt) }) : T('p.marked_plain', { date: fmtDay(n.deleteAt) });
  }
  /** The quiet note on a tile or row of a marked node. */
  function markOf(n) {
    if (n.local) return localOf(n);
    if (!n.deleteAt) return null;
    return h('span', { class: 'dp-mark', text: T('p.marked', { date: fmtDay(n.deleteAt) }), attrs: { title: markText(n) } });
  }
  // "Nur auf diesem Gerät" (since 1.32.0, Drive's `local` on a vault folder): it lies on one device only — the server
  // has a placeholder; shown greyed with the device's name, it does not open here (only the apps take a folder there)
  function localHeld(n) { return !!(n && n.local && n.local.state && n.local.state !== 'moving'); }
  function localDevice(n) { return (n.local && n.local.deviceName) || T('p.local_other'); }
  function localOf(n) {
    return h('span', { class: 'dp-mark dp-local', text: T(n.local.state === 'moving' ? 'p.local_moving' : 'p.local_badge', { device: localDevice(n) }) });
  }
  function localNote(n) {
    dialog(T('p.local_title'), [h('p', { class: 'dp-hint', text: T('p.local_note', { device: localDevice(n), date: fmtDay(n.local.since) }) }),
      h('div', { class: 'dp-actions' }, [btn(T('p.close'), closeDialog)])]);
  }
  // the virus scan of GateControl (since 1.19.0): `scan { state, blocked, finding }` on a file node — only while the host
  // checks files. `blocked` decides: no preview, no download, no office, no sharing.
  function scanBlocked(n) { return !!(n && n.scan && n.scan.blocked); }
  function scanReason(s) {
    var k = 'p.scan_reason_' + String((s && s.finding) || '');
    return CTX.texts && CTX.texts[k] ? T(k) : T('p.scan_reason_error');
  }
  /** → { label, note, cls } of a file's state, or null (clean, not checked, nothing to say). */
  function scanInfo(n) {
    var s = n && !n.isDir && n.scan;
    if (!s) return null;
    var finding = s.finding || T('p.scan_unknown');
    if (s.blocked && s.state === 'pending') return { label: T('p.scan_pending'), note: T('p.scan_note_pending'), cls: 'is-pending' };
    if (s.blocked && s.state === 'infected') return { label: T('p.scan_quarantined'), note: T('p.scan_note_quarantined', { finding: finding }), cls: 'is-blocked' };
    if (s.blocked) return { label: T('p.scan_blocked'), note: T('p.scan_note_blocked', { reason: scanReason(s) }), cls: 'is-blocked' };
    if (s.state === 'infected') return { label: T('p.scan_marked'), note: T('p.scan_note_marked', { finding: finding }), cls: 'is-warn' };
    if (s.state === 'unscannable') return { label: T('p.scan_unscannable'), note: T('p.scan_note_unscannable', { reason: scanReason(s) }), cls: 'is-quiet' };
    return null;
  }
  /** The chip on a tile or row. */
  function scanOf(n) {
    if (V && V.isOdd(n)) return h('span', { class: 'dp-scan is-warn' }, [icon('info', 12), h('span', { text: T('p.v.odd_badge') })]);
    var x = scanInfo(n);
    return x ? h('span', { class: 'dp-scan ' + x.cls, text: x.label, attrs: { title: x.note } }) : null;
  }
  /** The note in a file's menu and preview. */
  function scanNote(n) {
    var x = scanInfo(n);
    if (!x) return null;
    return h('div', { class: 'dp-note' + (x.cls === 'is-quiet' || x.cls === 'is-pending' ? '' : ' is-warn') }, [icon('shield'), h('span', { text: x.note })]);
  }
  function personName(id) {
    if (id == null) return '';
    var p = S.people.get(id);
    return p ? p : '';
  }
  /** folder | image | video | audio | pdf | doc */
  function kindOf(n) {
    if (n.isDir) return 'folder';
    var m = String(n.mime || '');
    if (/^image\//.test(m)) return 'image';
    if (/^video\//.test(m)) return 'video';
    if (/^audio\//.test(m)) return 'audio';
    if (m === 'application/pdf') return 'pdf';
    return 'doc';
  }
  function extOf(name) {
    var i = String(name).lastIndexOf('.');
    return i > 0 && name.length - i <= 6 ? name.slice(i + 1).toUpperCase() : '';
  }
  var KIND_ICON = { folder: 'folder', image: 'image', video: 'video', audio: 'audio', pdf: 'file', doc: 'file' };

  // ── API ──────────────────────────────────────────────────

  function codeErr(code, extra) { var e = new Error(code); e.code = code; e.extra = extra || null; return e; }
  function qs(q) {
    if (!q) return '';
    var parts = Object.keys(q).filter(function (k) { return q[k] != null && q[k] !== ''; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(String(q[k])); });
    return parts.length ? '?' + parts.join('&') : '';
  }
  function api(method, path, body, query) {
    if (!window.GC || typeof window.GC.call !== 'function') return Promise.reject(codeErr('network'));
    return window.GC.call(method, path + qs(query), body).then(function (r) {
      if (!r || r.ok !== true) throw codeErr((r && typeof r.code === 'string' && r.code) || 'failed', r);
      return r;
    }, function (e) {
      var d = e && e.data;
      throw codeErr((d && typeof d.code === 'string' && d.code) || (e && typeof e.code === 'string' && e.code) || (e && e.status === 0 ? 'network' : 'failed'), d || null);
    });
  }
  function errText(e) {
    var code = (e && e.code) || 'failed';
    if (e && e.extra && e.extra.reason === 'vault_device') return T('p.v.device_removed');
    if (e && e.extra && typeof e.extra.error === 'string' && e.extra.error) return e.extra.error;
    var k = 'err.' + code;
    return CTX.texts && CTX.texts[k] ? T(k) : T('err.generic', { code: code });
  }
  function fail(e) { toast(errText(e), 'error'); }

  // ── state ────────────────────────────────────────────────

  var S = {
    me: null,
    areas: [],            // from GET me / GET areas
    storage: new Map(),   // area id → storage
    people: new Map(),    // user id → name
    page: 'files',        // overview (since 1.18.0) · files · trash · links · search · devices · photos · …
    media: 'all',         // the search's "Alle · Fotos · Videos" (since 1.25.0, feature mediaFilter)
    areaId: null,
    folder: null,         // the node shown (GET nodes/<id>) with crumbs and role
    items: [],
    total: 0,
    next: null,
    view: 'grid',
    sort: 'name',
    order: 'asc',
    q: '',
    meSettings: null,
    meDevices: 0,         // my devices that use Drive (GET me devices): "also on all my devices" when deleting
    linksEnabled: true,
    seq: 0,               // guards against an older answer arriving last
    uploads: [],
    uploading: false,
    conflictAll: null,    // 'version' | 'rename' | 'skip' — the choice "for all" of this batch
    links: null,          // GET me links { node, drive } (since 1.6.0) or null
    incidents: [],        // the open incidents of the ransomware protection the banner shows (mine; an admin: everyone's)
    admin: false,         // GET me me.admin: the page "Vorfälle" with everyone's incidents
    features: [],         // GET me features (since 1.8.0: docAi, cloudImport only while GateControl offers them)
    // the menu's folder tree (since 1.11.0): open folders (id → area id) and their folders (id → [{ id, name, hasDirs }])
    tree: { open: {}, kids: {} },
    navOpen: false,       // the menu at phone width
    // the Drive settings of this tab (since 1.11.0; the frame has no storage — they last while the tab is open):
    // vaults lock after lockMinutes without use (0: never) and when the tab is left (lockHidden)
    prefs: { lockMinutes: 3, lockHidden: true, cameraFirst: false },
  };

  function areaOf(id) { for (var i = 0; i < S.areas.length; i++) if (S.areas[i].id === id) return S.areas[i]; return null; }
  /** The name a person sees: a vault's node decrypted (ui/vault.js), else its name. */
  function nm(n) { return n && n.encrypted && V ? V.nameOf(n) : (n ? n.name : ''); }
  function canWrite() { return !!(S.folder && (S.folder.role === 'write' || S.folder.role === 'manage')); }

  // ── screens ──────────────────────────────────────────────

  function message(title, text) {
    var m = $('dp-msg');
    clear(m);
    add(m, [icon('cloud', 34), h('b', { text: title }), text ? h('span', { class: 'dp-muted', text: text }) : null]);
    m.hidden = false;
    $('dp-app').hidden = true;
  }

  function boot() {
    if (!CTX.loggedIn) { message(T('p.login_title'), T('p.login_text')); return; }
    message(T('p.loading'), '');
    api('GET', 'me').then(function (r) {
      S.me = r.me;
      S.meSettings = r.settings || null;
      S.meDevices = r.devices || 0;
      (r.people || []).forEach(function (p) { S.people.set(p.id, p.name); });
      if (!r.licence || !r.licence.valid) { message(T('p.unlicensed_title'), T('p.unlicensed_text')); return; }
      if (!r.me || !r.me.seat) { message(T('p.noseat_title'), T('p.noseat_text')); return; }
      S.areas = r.areas || [];
      S.links = r.links || null;
      S.admin = !!r.me.admin;
      S.incidents = (r.incidents || []).slice();
      S.features = Array.isArray(r.features) ? r.features : [];
      $('dp-msg').hidden = true;
      $('dp-app').hidden = false;
      // the menu opens my files' folders
      var mineArea = areaOf('mine:' + r.me.id);
      if (mineArea) S.tree.open[mineArea.rootId] = mineArea.id;
      setupChrome();
      renderGuard();
      if (S.admin) loadIncidents();
      var first = areaOf('mine:' + r.me.id) || S.areas[0];
      var want = wanted();
      // back from connecting a cloud drive (drive=import, GateControl adds cloud=connected | cloud=error&cloudError=<code>)
      if (want === 'import' && has('cloudImport')) { var back = function () { showImport(cloudReturn()); }; if (first) openFolder(first.id, first.rootId, back); else back(); }
      else if (want && want !== 'import') openTarget(want, first);
      // the overview is the start (since 1.18.0)
      else if (O && has('overview')) O.show();
      else if (first) openFolder(first.id, first.rootId);
      loadStorage();
      if (mineArea) loadTree(mineArea.rootId);
      // the vaults of the menu
      if (V) V.load().then(renderNav, function () { /* the menu shows none */ });
      // my running jobs (several at once, since 1.12.0): their cards
      if (B && has('bulk')) B.load();
      live();
    }, function (e) { message(T('p.failed_title'), errText(e)); });
  }

  function setupChrome() {
    var si = $('dp-search-ic');
    clear(si);
    si.appendChild(icon('search'));
    var q = $('dp-q');
    var timer = null;
    q.addEventListener('input', function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        var v = q.value.trim();
        // a question (since 1.14.0, "Fragen" or a "?" at the end): asked with Enter, not while typing
        if (K && K.isQuestion(v)) K.typed(v);
        else if (v.length >= 2) search(v);
        // with "Fotos" or "Videos" chosen (since 1.25.0) an empty field lists the newest of them
        else if (!v && S.page === 'search' && S.media && S.media !== 'all' && has('mediaFilter')) search('');
        else if (S.page === 'search' || S.page === 'ask') home();
      }, 300);
    });
    q.addEventListener('keydown', function (ev) {
      var v = q.value.trim();
      if (ev.key === 'Enter' && K && K.isQuestion(v)) { if (timer) clearTimeout(timer); K.ask(v); }
    });
    $('dp-file').addEventListener('change', function (ev) {
      var files = [].slice.call((ev.target && ev.target.files) || []);
      ev.target.value = '';
      if (files.length) enqueue(files.map(function (f) { return { file: f, dirs: [] }; }));
    });
    // "Ordner hochladen": every file with its path below the chosen folder (webkitRelativePath "Fotos/2026/a.jpg")
    $('dp-dir').addEventListener('change', function (ev) {
      var files = [].slice.call((ev.target && ev.target.files) || []);
      ev.target.value = '';
      var list = files.map(function (f) {
        var parts = String(f.webkitRelativePath || f.name).split('/').filter(Boolean);
        parts.pop();
        return { file: f, dirs: parts };
      });
      if (list.length) enqueue(list);
    });
    setupDrop();
    // the menu's button at phone width
    var tg = $('dp-navtoggle');
    clear(tg);
    tg.appendChild(icon('menu', 20));
    tg.addEventListener('click', toggleNav);
    // what is done in this tab keeps open vaults open; after a while without it they lock (ui/vault.js)
    ['pointerdown', 'keydown', 'wheel', 'touchstart', 'click'].forEach(function (t) { document.addEventListener(t, function () { if (V) V.touch(); }); });
  }

  function loadStorage() {
    api('GET', 'areas').then(function (r) {
      (r.areas || []).forEach(function (a) { S.storage.set(a.id, a.storage || null); });
      renderNav();
    }, function () { /* the meter stays empty */ });
  }

  // ── navigation (since 1.11.0: the menu with the folder tree) ──
  //
  // "Drive", my name and seat; "Persönlich" (my files) and "Gemeinsam" (the family, the children's folders, team folders),
  // each area with its folders as a tree (the arrow opens and closes — loaded when opened, GET children?dirs=1 with
  // hasDirs; the name opens the folder; the folder shown is marked); "Tresore" (only here — never among the files);
  // below a row of icons (trash, storage, devices, shared links, deadlines, import, incidents, settings). At phone
  // width the menu folds away behind its button.

  function renderNav() {
    var nav = $('dp-nav');
    clear(nav);
    var seat = S.me && S.me.seat ? T('p.seat_' + S.me.seat) : '';
    nav.appendChild(h('div', { class: 'dp-nav-head' }, [
      h('b', { class: 'dp-nav-title', text: T('p.drive') }),
      h('div', { class: 'dp-nav-me' }, [h('span', { class: 'dp-avatar', text: initial(S.me && S.me.name), attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'dp-nav-tx' }, [h('span', { class: 'dp-name', text: (S.me && S.me.name) || '' }), seat ? h('span', { class: 'dp-meta', text: seat }) : null])]),
    ]));
    navRow(nav, 'photos', T('p.photos'), S.page === 'photos', function () { if (PL) PL.setMarks([], null); showPhotos(); });
    // "Karte" and "Personen" (since 1.16.0)
    if (PL) PL.navRows(nav, navGo);
    navRow(nav, 'album', T('p.albums'), S.page === 'albums' || S.page === 'album', showAlbums);
    var mine = S.areas.filter(function (a) { return a.kind === 'mine'; });
    var shared = S.areas.filter(function (a) { return a.kind !== 'mine'; });
    if (mine.length) {
      nav.appendChild(h('div', { class: 'dp-nav-lab', text: T('p.group_personal') }));
      nav.appendChild(h('div', { class: 'dp-tree', attrs: { role: 'tree', 'aria-label': T('p.group_personal') } }, mine.map(function (a) { return areaTree(a); })));
    }
    if (shared.length) {
      nav.appendChild(h('div', { class: 'dp-nav-lab', text: T('p.group_shared') }));
      nav.appendChild(h('div', { class: 'dp-tree', attrs: { role: 'tree', 'aria-label': T('p.group_shared') } }, shared.map(function (a) { return areaTree(a); })));
    }
    // the vaults (only here — the lists of files, the search and the pickers never show them)
    if (V) {
      var vaults = V.list();
      nav.appendChild(h('div', { class: 'dp-nav-lab', text: T('p.group_vaults') }));
      if (!vaults.length) nav.appendChild(h('p', { class: 'dp-hint dp-nav-none', text: T('p.vaults_none') }));
      vaults.forEach(function (v) {
        var a = areaOf(v.areaId);
        var cur = S.page === 'files' && S.folder && S.folder.encrypted && S.folder.vaultId === v.id;
        // a right click (or the context menu key) opens the menu of the vault (since 1.35.0: "Tresor löschen …")
        nav.appendChild(h('div', { class: 'dp-tree-row is-area' + (cur ? ' is-sel' : ''), on: { contextmenu: function (ev) { ev.preventDefault(); V.menu(v.id); } } }, [
          h('span', { class: 'dp-chev-sp' }),
          h('button', { type: 'button', class: 'dp-pick', attrs: { 'aria-current': cur ? 'page' : null }, on: { click: function () { $('dp-q').value = ''; navGo(); openFolder(v.areaId, v.nodeId); } } }, [
            h('span', { class: 'dp-area-ic is-vault' }, icon('lock')),
            h('span', { class: 'dp-nav-tx' }, [h('span', { class: 'dp-name', text: v.name || T('p.v.locked_name') }),
              h('span', { class: 'dp-meta', text: vaultScope(a) + ' · ' + T(v.unlocked ? 'p.v.state_open' : 'p.v.state_locked') })]),
          ]),
        ]));
      });
    }
    // the row of icons
    var bar = h('div', { class: 'dp-iconbar', attrs: { role: 'toolbar', 'aria-label': T('p.more_pages') } });
    var ib = function (ic, label, page, fn) {
      bar.appendChild(h('button', { type: 'button', class: 'dp-ib' + (page ? ' is-on' : ''), attrs: { 'aria-label': label, title: label, 'aria-current': page ? 'page' : null }, on: { click: function () { navGo(); fn(); } } }, icon(ic, 18)));
    };
    ib('trash', T('p.trash'), S.page === 'trash', showTrash);
    ib('storage', T('p.storage'), S.page === 'storage', function () { showStorage(); });
    ib('device', T('p.devices'), S.page === 'devices', showDevices);
    ib('link', T('p.links'), S.page === 'links', showLinks);
    if (has('docAi')) ib('bell', T('p.deadlines'), S.page === 'deadlines', showDeadlines);
    if (has('cloudImport')) ib('cloudIn', T('p.import'), S.page === 'import', function () { showImport(); });
    if (S.admin) ib('shield', T('p.guard_incidents'), S.page === 'incidents', showIncidents);
    ib('gear', T('p.settings_title'), S.page === 'settings', showSettings);
    nav.appendChild(bar);
    // dragging onto a folder of the tree (since 1.12.0)
    if (B && has('bulk')) nav.appendChild(B.navHint());
    var a = areaOf(S.areaId);
    var st = a ? S.storage.get(a.id) : null;
    if (a && st && S.page === 'files') {
      var pct = st.quota ? Math.min(100, Math.round((st.bytes / st.quota) * 100)) : 0;
      nav.appendChild(h('div', { class: 'dp-store' }, [
        h('span', { text: a.label + (st.target && st.target.label ? ' · ' + st.target.label : '') }),
        st.quota ? h('div', { class: 'dp-meter', attrs: { role: 'img', 'aria-label': T('p.used_of', { used: fmtSize(st.bytes), quota: fmtSize(st.quota) }) } }, h('span', { attrs: { style: 'width:' + pct + '%' } })) : null,
        h('span', { text: st.quota ? T('p.used_of', { used: fmtSize(st.bytes), quota: fmtSize(st.quota) }) : T('p.used', { used: fmtSize(st.bytes) }) }),
      ]));
    }
    var tg = $('dp-navtoggle');
    if (tg) tg.setAttribute('aria-expanded', String(!!S.navOpen));
    nav.className = 'dp-nav' + (S.navOpen ? ' is-open' : '');
  }

  function initial(name) { var s = String(name || '').trim(); return s ? s.charAt(0).toUpperCase() : '?'; }

  /** A row of the menu that opens a page (Fotos, Alben). */
  function navRow(nav, ic, label, cur, fn) {
    nav.appendChild(h('button', { type: 'button', class: 'dp-nav-page', attrs: { 'aria-current': cur ? 'page' : null }, on: { click: function () { navGo(); fn(); } } }, [icon(ic), h('span', { text: label })]));
  }

  /** At phone width the menu closes once something was chosen. */
  function navGo() { if (S.navOpen) { S.navOpen = false; var n = $('dp-nav'); if (n) n.className = 'dp-nav'; var t = $('dp-navtoggle'); if (t) t.setAttribute('aria-expanded', 'false'); } }
  function toggleNav() { S.navOpen = !S.navOpen; renderNav(); }

  /** Who a vault is for, by its area: private, the family, a team, a child's folder. */
  function vaultScope(a) {
    if (!a) return '';
    if (a.kind === 'mine') return T('p.v.scope_mine');
    if (a.kind === 'family') return T('p.v.scope_family');
    if (a.kind === 'team') return T('p.v.scope_team', { name: a.label });
    return a.label;
  }

  var AREA_ICON = { mine: 'person', family: 'people', child: 'child', team: 'people' };

  /** An area with its folder tree. */
  function areaTree(a) {
    var box = h('div', { attrs: { role: 'none' } });
    box.appendChild(treeRow(a, { id: a.rootId, name: a.label, areaId: a.id, hasDirs: true }, 0));
    return box;
  }

  /** One row of the tree (and, when open, the rows below it). `depth` 0: the area itself. */
  function treeRow(a, n, depth) {
    var open = !!S.tree.open[n.id];
    var kids = S.tree.kids[n.id];
    // the arrow: as long as the folder may have folders (hasDirs; unknown until loaded)
    var arrow = kids ? kids.length > 0 : n.hasDirs !== false;
    var cur = S.page === 'files' && S.folder && !S.folder.encrypted && S.folder.id === n.id;
    var name = depth === 0 ? a.label : n.name;
    var row = h('div', { class: 'dp-tree-row' + (depth === 0 ? ' is-area' : '') + (cur ? ' is-sel' : ''), attrs: { role: 'treeitem', 'aria-expanded': arrow ? String(open) : null, 'aria-level': String(depth + 1), 'data-tree': String(n.id) } }, [
      depth > 0 ? h('span', { class: 'dp-indent', attrs: { style: 'width:' + (depth * 16) + 'px' } }) : null,
      arrow ? h('button', { type: 'button', class: 'dp-chev', attrs: { 'aria-label': T(open ? 'p.tree_close' : 'p.tree_open', { name: name }), 'aria-expanded': String(open) }, on: { click: function () { toggleTree(a, n); } } }, icon(open ? 'chevDown' : 'chevRight', 16))
        : h('span', { class: 'dp-chev-sp' }),
      h('button', { type: 'button', class: 'dp-pick', attrs: { 'aria-current': cur ? 'page' : null }, on: { click: function () { $('dp-q').value = ''; navGo(); openFolder(a.id, n.id); } } }, depth === 0
        ? [h('span', { class: 'dp-area-ic is-' + a.kind }, icon(AREA_ICON[a.kind] || 'folder')),
          h('span', { class: 'dp-nav-tx' }, [h('span', { class: 'dp-name', text: name }), a.role === 'read' ? h('span', { class: 'dp-meta', text: T('p.read_only') }) : null])]
        : [icon('folder'), h('span', { class: 'dp-name', text: name, attrs: { title: name } })]),
    ]);
    // a folder of the tree takes what is dragged onto it (since 1.12.0)
    if (B && has('bulk')) B.dropTarget(row, { id: n.id, areaId: a.id, label: name, vaultId: null });
    if (!open) return row;
    var group = h('div', { attrs: { role: 'group' } });
    if (!kids) group.appendChild(h('p', { class: 'dp-hint dp-tree-wait', text: T('p.loading'), attrs: { style: 'padding-left:' + ((depth + 1) * 16 + 34) + 'px' } }));
    else kids.forEach(function (k) { group.appendChild(treeRow(a, k, depth + 1)); });
    return h('div', { attrs: { role: 'none' } }, [row, group]);
  }

  /** The arrow: open (load the folders) or close. Open ones stay open in this tab. */
  function toggleTree(a, n) {
    if (S.tree.open[n.id]) { delete S.tree.open[n.id]; renderNav(); return; }
    S.tree.open[n.id] = a.id;
    renderNav();
    if (!S.tree.kids[n.id]) loadTree(n.id);
  }

  /** The folders of `id` (no vaults; hasDirs for the arrows) → into the tree. */
  function loadTree(id) {
    return api('GET', 'nodes/' + id + '/children', null, { dirs: 1, limit: 1000 }).then(function (r) {
      S.tree.kids[id] = (r.items || []).filter(function (x) { return x.isDir && !x.encrypted; })
        .map(function (x) { return { id: x.id, name: x.name, areaId: x.areaId, hasDirs: x.hasDirs !== false }; });
      renderNav();
    }, function (e) {
      // gone or no longer readable: closed again
      delete S.tree.open[id];
      delete S.tree.kids[id];
      renderNav();
      if (e && e.code !== 'not_found') fail(e);
    });
  }

  /** The folders shown open in the tree of `areaIds` again (something changed there; the old rows stay until then). */
  function refreshTree(areaIds) {
    Object.keys(S.tree.kids).forEach(function (id) { if (!S.tree.open[id]) delete S.tree.kids[id]; });
    Object.keys(S.tree.open).forEach(function (id) {
      if (!areaIds || areaIds.indexOf(S.tree.open[id]) >= 0) loadTree(Number(id));
    });
  }

  // live: many changes in a row (an upload of a folder) load the menu once
  var menuTimer = null;
  var menuAreas = [];
  function scheduleMenu(areaIds) {
    areaIds.forEach(function (x) { if (menuAreas.indexOf(x) < 0) menuAreas.push(x); });
    if (menuTimer) clearTimeout(menuTimer);
    menuTimer = setTimeout(function () {
      var list = menuAreas;
      menuTimer = null;
      menuAreas = [];
      refreshTree(list);
      if (V) V.load().then(renderNav, function () { /* later */ });
    }, 1000);
  }

  /** The folder shown: the folders above it open in the tree, so it can be marked there. */
  function revealInTree(folder) {
    if (!folder || folder.encrypted) return;
    var a = areaOf(folder.areaId);
    if (!a) return;
    (folder.crumbs || []).forEach(function (c) {
      if (S.tree.open[c.id]) return;
      S.tree.open[c.id] = a.id;
      if (!S.tree.kids[c.id]) loadTree(c.id);
    });
  }

  function renderCrumbs() {
    var c = $('dp-crumbs');
    clear(c);
    renderPages();
    // the overview has the switch above (since 1.18.0)
    if (S.page === 'overview') return;
    // „Erinnerungen“ (› a collection, since 1.26.0)
    if (M && M.crumbs(c)) return;
    if (S.page !== 'files' || !S.folder) {
      c.appendChild(h('button', { type: 'button', attrs: { 'aria-current': 'page' }, text: PL && PL.crumb(S.page) ? PL.crumb(S.page) : S.page === 'settings' ? T('p.settings_title') : S.page === 'import' ? T('p.import') : S.page === 'deadlines' ? T('p.deadlines') : S.page === 'trash' ? T('p.trash') : S.page === 'links' ? T('p.links') : S.page === 'devices' ? T('p.devices')
        : S.page === 'incidents' ? T('p.guard_incidents') : S.page === 'photos' ? T('p.photos') : S.page === 'albums' ? T('p.albums')
          : S.page === 'album' ? (S.album ? S.album.name : T('p.albums')) : S.page === 'storage' ? T('p.storage') : S.page === 'ask' ? T('p.k.ask_title') : T('p.results', { q: S.q }) }));
      return;
    }
    var a = areaOf(S.areaId);
    var parts = S.folder.crumbs.concat([{ id: S.folder.id, name: S.folder.name }]);
    parts.forEach(function (x, i) {
      if (i) c.appendChild(h('span', { class: 'dp-sep', text: '›', attrs: { 'aria-hidden': 'true' } }));
      // in a vault: the decrypted names (an opaque one not decrypted yet: the placeholder)
      var label = i === 0 ? (a ? a.label : '') : (V && S.folder.encrypted ? (V.cached(x.id) || (/^[0-9a-f]{32}$/.test(x.name) ? T('p.v.locked_name') : x.name)) : x.name);
      var last = i === parts.length - 1;
      c.appendChild(h('button', { type: 'button', text: label, attrs: { 'aria-current': last ? 'page' : null }, on: { click: last ? null : function () { openFolder(S.areaId, x.id); } } }));
    });
  }

  // ── "Übersicht | Dateien | Fotos" (since 1.18.0) ─────────

  var FILE_PAGES = ['files', 'search', 'ask', 'trash'];
  var PHOTO_PAGES = ['photos', 'albums', 'album', 'map', 'people', 'person', 'memories', 'memory'];

  /** The switch at the top: the page shown is pressed (other pages — settings, storage, … — none). */
  function renderPages() {
    var box = $('dp-pages');
    if (!box) return;
    clear(box);
    if (!(O && has('overview'))) { box.hidden = true; return; }
    box.hidden = false;
    var cur = S.page === 'overview' ? 'overview' : FILE_PAGES.indexOf(S.page) >= 0 ? 'files' : PHOTO_PAGES.indexOf(S.page) >= 0 ? 'photos' : null;
    [['overview', 'p.ov.title', function () { O.show(); }], ['files', 'p.files', showFiles], ['photos', 'p.photos', function () { if (PL) PL.setMarks([], null); showPhotos(); }]].forEach(function (x) {
      box.appendChild(h('button', { type: 'button', class: 'dp-page', text: T(x[1]), attrs: { 'aria-pressed': String(cur === x[0]), 'aria-current': cur === x[0] ? 'page' : null },
        on: { click: function () { $('dp-q').value = ''; navGo(); x[2](); } } }));
    });
  }

  /** "Dateien": the folder shown last, else the top of my files. */
  function showFiles() {
    if (S.folder && S.areaId) return openFolder(S.areaId, S.folder.id);
    var first = areaOf('mine:' + (S.me && S.me.id)) || S.areas[0];
    if (first) return openFolder(first.id, first.rootId);
    renderAll();
    return Promise.resolve();
  }

  /** Back from a search: the folder shown last, else the overview. */
  function home() {
    if (S.folder && S.areaId) return openFolder(S.areaId, S.folder.id);
    if (O && has('overview')) return O.show();
    return showFiles();
  }

  var SORT_OPTIONS = [['name:asc', 'p.sort_name'], ['updated:desc', 'p.sort_new'], ['size:desc', 'p.sort_size']];
  function sortSelect(onChange, cls) {
    var sel = h('select', { class: 'dp-input' + (cls ? ' ' + cls : ''), attrs: { 'aria-label': T('p.sort') }, on: { change: function (ev) { var v = ev.target.value.split(':'); S.sort = v[0]; S.order = v[1]; onChange(); } } },
      SORT_OPTIONS.map(function (o) { return h('option', { value: o[0], text: T(o[1]), selected: o[0] === S.sort + ':' + S.order }); }));
    sel.style.width = 'auto';
    return sel;
  }

  function renderTools() {
    var t = $('dp-tools');
    clear(t);
    // "Fotos" (since 1.18.0): "Karte" and "Personen" up here
    if (S.page === 'photos' && PL && has('overview')) {
      if (has('photoPlaces')) t.appendChild(ibtn('pin', T('p.pp.map_nav'), function () { PL.showMap(); }));
      if (has('photoPeople')) t.appendChild(ibtn('people', T('p.pp.people'), function () { PL.showPeople(); }));
      return;
    }
    if (S.page !== 'files') return;
    t.appendChild(ibtn('grid', T('p.view_grid'), function () { S.view = 'grid'; renderMain(); renderTools(); }, { pressed: S.view === 'grid' }));
    t.appendChild(ibtn('list', T('p.view_list'), function () { S.view = 'list'; renderMain(); renderTools(); }, { pressed: S.view === 'list' }));
    t.appendChild(sortSelect(reload, 'dp-btn-sm'));
    var vault = S.folder && S.folder.encrypted;
    // the menu ⋯ of the vault (since 1.35.0): lock, "Tresor löschen …" — also while it is locked here
    if (vault && V) { var vid = S.folder.vaultId; t.appendChild(ibtn('more', T('p.v.menu'), function () { V.menu(vid); })); }
    // a vault this browser cannot open: nothing to do here but the lock screen
    if (vault && !(V && V.keysOf(S.folder.vaultId))) return;
    // (AI for documents per area: in the Drive settings since 1.11.0)
    if (canWrite()) {
      t.appendChild(btn(T('p.tt'), function () { timeTravel(S.folder); }, { icon: 'clock' }));
      // "Neu" (since 1.11.0): a folder, files, a folder from the computer, a vault (it goes into the top folder of the area chosen)
      t.appendChild(btn(T('p.new'), newMenu, { icon: 'plus' }));
      t.appendChild(btn(T('p.upload'), function () { $('dp-file').click(); }, { icon: 'upload', primary: true }));
    }
  }

  /** The menu "Neu": Neuer Ordner, Dateien hochladen, Ordner hochladen — a line — Neuer Tresor (it shows in the menu, not here). */
  function newMenu() {
    var vault = S.folder && S.folder.encrypted;
    var items = [];
    var item = function (ic, label, hint, fn, cls) {
      items.push(h('button', { type: 'button', class: cls || '', on: { click: function () { closeDialog(); fn(); } } }, [icon(ic),
        hint ? h('span', { class: 'dp-menu-tx' }, [h('span', { text: label }), h('span', { class: 'dp-meta', text: hint })]) : h('span', { text: label })]));
    };
    item('folderPlus', T('p.new_folder'), null, vault ? function () { V.newFolder(S.folder); } : newFolder);
    item('upload', T('p.upload_files'), vault ? T('p.v.upload_hint') : null, function () { $('dp-file').click(); });
    if (!vault) item('folderUp', T('p.upload_folder'), null, function () { $('dp-dir').click(); });
    if (V) {
      items.push(h('hr', { class: 'dp-menu-sep' }));
      item('lock', T('p.v.new'), T('p.v.new_hint'), function () { V.create(S.folder); }, 'is-vault');
    }
    dialog(T('p.new'), [h('div', { class: 'dp-menu' }, items)], { sub: T('p.new_in', { name: S.folder.parentId == null ? (areaOf(S.areaId) || {}).label || '' : nm(S.folder) }) });
  }

  // ── a folder ─────────────────────────────────────────────

  function openFolder(areaId, folderId, then) {
    if (!areaId || !folderId) return;
    var seq = ++S.seq;
    if (B && S.page !== 'files') B.reset();
    S.page = 'files';
    S.areaId = areaId;
    return Promise.all([
      api('GET', 'nodes/' + folderId),
      api('GET', 'nodes/' + folderId + '/children', null, { sort: S.sort, order: S.order, limit: PAGE, thumbs: 1 }),
    ]).then(function (r) {
      // a vault's folder (or vault folders in it): unlock and decrypt the names first
      return (V ? V.prepare(r[0].node, r[1].items || []) : Promise.resolve()).then(function () { return r; });
    }).then(function (r) {
      if (seq !== S.seq) return;
      if (B && (S.page !== 'files' || !S.folder || S.folder.id !== r[0].node.id)) B.reset();
      S.folder = r[0].node;
      S.items = r[1].items || [];
      S.total = r[1].total || 0;
      S.next = r[1].next;
      revealInTree(S.folder);
      renderAll();
      if (then) then();
    }, function (e) {
      if (seq !== S.seq) return;
      fail(e);
      // the folder is gone (deleted elsewhere): back to the area's top
      var a = areaOf(areaId);
      if (e && e.code === 'not_found' && a && folderId !== a.rootId) openFolder(areaId, a.rootId);
    });
  }
  function reload() { if (S.page === 'files' && S.folder) return openFolder(S.areaId, S.folder.id); return Promise.resolve(); }

  function loadMore() {
    if (S.next == null || !S.folder) return;
    api('GET', 'nodes/' + S.folder.id + '/children', null, { sort: S.sort, order: S.order, limit: PAGE, offset: S.next, thumbs: 1 }).then(function (r) {
      return (V ? V.prepare(S.folder, r.items || []) : Promise.resolve()).then(function () { return r; });
    }).then(function (r) {
      S.items = S.items.concat(r.items || []);
      S.next = r.next;
      renderMain();
    }, fail);
  }

  function renderAll() { renderNav(); renderCrumbs(); renderTools(); renderMain(); }

  function renderMain() {
    var main = $('dp-main');
    clear(main);
    // a vault (since 1.9.0): its lock screen while this browser cannot open it; requests and a new key above the list
    if (S.page === 'files' && V && V.renderLocked(main)) return;
    if (S.page === 'files' && V) V.banner(main);
    if (S.page === 'files' && S.folder && S.folder.role === 'read' && areaOf(S.areaId) && areaOf(S.areaId).via === 'parent') {
      main.appendChild(h('div', { class: 'dp-note' }, [icon('info'), h('span', { text: T('p.parent_note') })]));
    }
    // several at once (since 1.12.0): the running jobs, the green bar of the choice
    var bulk = B && has('bulk') && (S.page === 'files' || S.page === 'search');
    if (bulk) B.cards(main);
    // "Dateien | Fragen" (since 1.14.0, docAsk)
    if (S.page === 'search' && K) K.chips(main, 'files');
    // "Alle · Fotos · Videos" over the hits (since 1.25.0)
    if (S.page === 'search' && has('mediaFilter')) main.appendChild(h('div', { class: 'dp-search-media' }, mediaSeg(S.media || 'all', function (v) { S.media = v; search(S.q); })));
    if (!S.items.length) {
      main.appendChild(h('div', { class: 'dp-empty', text: S.page === 'search' ? T('p.no_results') : canWrite() ? T('p.empty_write') : T('p.empty') }));
      return;
    }
    if (bulk) B.bar(main);
    main.appendChild(S.view === 'list' || S.page === 'search' ? listOf(S.items) : gridOf(S.items));
    if (S.next != null && S.page === 'files') main.appendChild(h('div', { class: 'dp-more-row' }, btn(T('p.more'), loadMore)));
    if (bulk) B.keys(main);
  }

  function metaOf(n) {
    if (n.isDir) return fmtDate(n.updatedAt);
    // what the AI recognised (since 1.8.0): "Rechnung · 12 KB · …"
    var kind = n.insight && n.insight.status === 'ready' ? kindText(n.insight.kind) : '';
    return (kind ? kind + ' · ' : '') + fmtSize(n.size) + ' · ' + fmtDate(n.mtime || n.updatedAt);
  }

  // The small picture of a file: its preview (GateControl ≥ 1.208.0 — pictures, and HEIC / videos whose device sent
  // one), else for pictures the older `thumb`; else the icon of its kind. A preview still being made answers 503: the
  // picture is asked for twice more, then the icon stays.
  function previewSrc(n) {
    if (n.isDir) return null;
    if (n.preview && n.preview.url) return n.preview.url;
    return kindOf(n) === 'image' && n.thumb ? n.thumb : null;
  }
  function picOf(n, size) {
    var src = previewSrc(n);
    var fallback = function () { return icon(KIND_ICON[kindOf(n)], size); };
    if (!src) return fallback();
    var tries = 0;
    var img = h('img', { attrs: { src: src, alt: '', loading: 'lazy' }, on: { error: function () {
      if (tries++ < 2) { setTimeout(function () { img.setAttribute('src', src); }, 3000); return; }
      if (img.parentNode) img.parentNode.replaceChild(fallback(), img);
    } } });
    return img;
  }

  function gridOf(items) {
    var g = h('div', { class: 'dp-grid', attrs: { role: 'list' } });
    items.forEach(function (n) {
      var thumb = h('div', { class: 'dp-thumb' }, [picOf(n, 34), n.encrypted ? h('span', { class: 'dp-lockb' }, icon('lock', 12)) : null,
        // the review mark of a photo (since 1.13.0)
        n.review ? h('span', { class: 'dp-ph-mk', attrs: { title: T('p.wk_marked') } }, icon('help', 14)) : null]);
      var name = nm(n);
      var ext = extOf(name);
      var pick = B && has('bulk');
      var card = h('div', { class: 'dp-card' + (pick && B.isCut(n) ? ' is-cut' : '') + (localHeld(n) ? ' is-local' : ''), attrs: { role: 'listitem', 'data-node': String(n.id) } }, [
        pick ? B.check(n) : null,
        h('button', { type: 'button', class: 'dp-open', on: { click: function (ev) { if (pick && B.chooseClick(ev, n)) return; openNode(n, items); } }, attrs: { 'aria-label': name } }, [
          thumb,
          h('div', { class: 'dp-card-tx' }, [
            h('span', { class: 'dp-name', text: name, attrs: { title: name } }),
            h('span', { class: 'dp-meta' }, [!n.isDir && ext ? h('span', { class: 'dp-badge', text: ext }) : null, ' ', metaOf(n)]),
            markOf(n),
            scanOf(n),
            pick ? B.freshBadge(n) : null,
          ]),
        ]),
        ibtn('more', T('p.actions_for', { name: name }), function () { actions(n); }, { cls: 'dp-more' }),
      ]);
      if (pick) B.bind(card, n);
      g.appendChild(card);
    });
    return g;
  }

  function listOf(items) {
    // with a checkbox in front of every row (several at once, since 1.12.0)
    var pick = B && has('bulk');
    var l = h('div', { class: 'dp-list', attrs: { role: pick ? 'grid' : 'table', 'aria-multiselectable': pick ? 'true' : null } });
    l.appendChild(h('div', { class: 'dp-row dp-head' + (pick ? ' is-pick' : ''), attrs: { role: 'row' } }, [
      pick ? h('span', { attrs: { role: 'columnheader' } }, B.headCheck(items)) : null,
      h('span', { text: T('p.col_name'), attrs: { role: 'columnheader' } }), h('span', { class: 'dp-num', text: T('p.col_changed'), attrs: { role: 'columnheader' } }),
      h('span', { class: 'dp-num dp-right', text: T('p.col_size'), attrs: { role: 'columnheader' } }), h('span'),
    ]));
    items.forEach(function (n) {
      var ic = h('span', { class: 'dp-ic' }, [n.encrypted && n.isDir ? icon('lock') : picOf(n)]);
      var name = nm(n);
      var row = h('div', { class: 'dp-row' + (pick ? ' is-pick' : '') + (pick && B.isCut(n) ? ' is-cut' : '') + (localHeld(n) ? ' is-local' : ''), attrs: { role: 'row', 'data-node': String(n.id) } }, [
        pick ? h('span', { class: 'dp-cbcell' }, B.check(n)) : null,
        h('button', { type: 'button', class: 'dp-open', on: { click: function (ev) { if (pick && B.chooseClick(ev, n)) return; openNode(n, items); } } }, [ic, h('span', { class: 'dp-name', text: name, attrs: { title: name } }),
          n.path && S.page === 'search' ? h('span', { class: 'dp-meta', text: n.path }) : null, markOf(n), scanOf(n), pick ? B.freshBadge(n) : null]),
        h('span', { class: 'dp-num', text: fmtDate(n.mtime || n.updatedAt) }),
        h('span', { class: 'dp-num dp-right', text: n.isDir ? '—' : fmtSize(n.size) }),
        ibtn('more', T('p.actions_for', { name: name }), function () { actions(n); }),
      ]);
      if (pick) B.bind(row, n);
      l.appendChild(row);
    });
    return l;
  }

  /**
   * A click on a node: a folder opens; a picture or a video opens in the viewer (ui/viewer.js, since 1.21.0) with the
   * others of `list` (the folder, the search, the photos shown) to go through; anything else in the preview.
   */
  function openNode(n, list) {
    if (localHeld(n)) { localNote(n); return; }
    if (n.isDir) { $('dp-q').value = ''; openFolder(n.areaId, n.id); return; }
    // a vault's file: decrypted here, shown in the vault viewer in memory (ui/vaultview.js, 1.22.0 — the server has no preview)
    if (n.encrypted && V) { V.view(n); return; }
    // a file the virus scan holds back opens nothing: its menu says why
    if (scanBlocked(n)) { actions(n); return; }
    if (VW && VW.viewable(n)) {
      var at = list ? list.map(function (x) { return x.id; }).indexOf(n.id) : -1;
      if (at < 0) VW.open([n], 0); else VW.open(list, at);
      return;
    }
    preview(n);
  }
  /** The pictures and videos the viewer goes through from `n`: the list shown when `n` is in it. */
  function shownList(n) { return S.items.indexOf(n) >= 0 ? S.items : PH.items.some(function (x) { return x.id === n.id; }) ? PH.items.map(photoNode) : [n]; }
  /** Where a file is ("Familie › Urlaub"): its path when the answer has one, else the folder shown, else its area. */
  function whereOf(n) {
    if (n.path) return String(n.path);
    var a = areaOf(n.areaId);
    var f = S.folder;
    if (f && n.parentId === f.id && f.crumbs) return [a ? a.label : ''].concat(f.crumbs.slice(1).map(function (c) { return c.name; })).concat(f.parentId != null ? [f.name] : []).filter(Boolean).join(' › ');
    return a ? a.label : '';
  }

  // ── dialogs ──────────────────────────────────────────────

  var lastFocus = null;
  var dialogGone = null; // o.onClose of the window on screen: closed in whatever way, or another one in its place
  function dialogEnds() { var f = dialogGone; dialogGone = null; if (f) f(); }
  function dialog(title, body, o) {
    var x = o || {};
    var back = $('dp-dialog');
    dialogEnds();
    dialogGone = x.onClose || null;
    clear(back);
    lastFocus = document.activeElement;
    var box = h('div', { class: 'dp-dialog' + (x.wide ? ' is-wide' : ''), attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } }, [
      h('div', { attrs: { style: 'display:flex;align-items:flex-start;gap:12px' } }, [
        h('div', { attrs: { style: 'flex:1;min-width:0;display:flex;flex-direction:column;gap:12px' } }, [h('h3', { text: title }), x.sub ? h('p', { class: 'dp-dialog-sub', text: x.sub }) : null]),
        ibtn('close', T('p.close'), closeDialog),
      ]),
    ].concat(body || []));
    back.appendChild(box);
    back.hidden = false;
    return box;
  }
  function closeDialog() {
    var back = $('dp-dialog');
    back.hidden = true;
    clear(back);
    dialogEnds();
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* gone */ } }
  }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !$('dp-dialog').hidden) { ev.dpHandled = true; closeDialog(); } });

  /** A name: { title, label, value, ok } → onOk(name) (a promise; its error shows in the dialog). */
  function askName(title, value, okLabel, onOk) {
    var input = h('input', { class: 'dp-input', type: 'text', value: value || '', attrs: { maxlength: '255', 'aria-label': T('p.name') } });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var go = function () {
      err.textContent = '';
      var v = input.value.trim();
      if (!v) { err.textContent = T('err.invalid'); return; }
      onOk(v).then(closeDialog, function (e) { err.textContent = errText(e); });
    };
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(); });
    dialog(title, [h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.name') }), input]), err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(okLabel, go, { primary: true })])]);
    input.focus();
    var dot = value ? value.lastIndexOf('.') : -1;
    try { input.setSelectionRange(0, dot > 0 ? dot : (value || '').length); } catch (e) { /* not a text field */ }
  }

  function confirmDialog(title, text, okLabel, onOk, danger, extra) {
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    dialog(title, [h('p', { class: 'dp-hint', text: text })].concat(extra || []).concat([err, h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog),
      btn(okLabel, function () { onOk().then(closeDialog, function (e) { err.textContent = errText(e); }); }, { primary: !danger, danger: !!danger })])]));
  }

  // ── actions of a node ────────────────────────────────────

  function actions(n) {
    var write = canWriteNode(n);
    var k = kindOf(n);
    var items = [];
    var item = function (ic, label, fn, danger) { items.push(h('button', { type: 'button', class: danger ? 'is-danger' : '', on: { click: function () { closeDialog(); fn(); } } }, [icon(ic), h('span', { text: label })])); };
    if (n.encrypted) { vaultActions(n, write, item, items); return; }
    // held back by the virus scan (since 1.19.0): nothing that opens, downloads or shares it
    var held = scanBlocked(n);
    if (n.isDir) item('folder', T('p.open'), function () { openNode(n); });
    else if (!held && VW && VW.viewable(n)) item('eye', T('p.preview'), function () { if (!VW.isOpen()) openNode(n, shownList(n)); });
    else if (!held && (k === 'image' || k === 'video' || k === 'audio')) item('eye', T('p.preview'), function () { preview(n); });
    if (!n.isDir && !held) item('download', T('p.download'), function () { download(n); });
    // office in the browser (since 1.9.0): documents, while an office server is set up
    if (!n.isDir && !held && has('office') && OFFICE_RE.test(n.name)) item('office', T(write ? 'p.office_edit' : 'p.office_view'), function () { openOffice(n); });
    if (S.page === 'search') item('folder', T('p.show_in_folder'), function () { $('dp-q').value = ''; openFolder(n.areaId, n.parentId); });
    // an empty file has nothing to share (no media object, since 1.5.0)
    if (write && !held && (n.isDir || n.mediaId)) item('share', T('p.share'), function () { share(n); });
    // the direct link into the portal (GET me links, since 1.6.0) — for people with an account
    if (S.links && S.links.node) item('link', T('p.copy_link'), function () { copyText(nodeLink(n.id)); });
    if (write) item('edit', T('p.rename'), function () { rename(n); });
    if (write) item('move', T('p.move'), function () { moveDialog(n); });
    if (!n.isDir) item('history', T('p.versions'), function () { versions(n); });
    if (!n.isDir && !held && has('docAi')) item('spark', T('p.insight'), function () { insightDialog(n); });
    // a picture or a PDF scan becomes a Word, Excel or PDF file (since 1.14.0, scanDocs)
    if (!held && K && K.canConvert(n)) item('office', T('p.k.convert'), function () { K.convert(n); });
    if (write && n.deleteAt) item('restore', T('p.keep'), function () { keep(n); });
    if (write) item('trash', T('p.to_trash'), function () { toTrash(n); }, true);
    dialog(n.name, [scanNote(n), n.deleteAt ? h('div', { class: 'dp-note' }, [icon('info'), h('span', { text: markText(n) })]) : null, h('div', { class: 'dp-menu' }, items)],
      { sub: n.isDir ? T('p.folder') : fmtSize(n.size) + ' · ' + fmtDate(n.mtime || n.updatedAt) });
  }
  /** The menu of a vault's node: open / download (decrypted here), rename, versions, „Endgültig löschen“ — nothing shared.
   * (`items`: the menu's buttons — 1.37.0, the menu ⋯ of a vault's node threw before.) */
  function vaultActions(n, write, item, items) {
    var unlocked = !!(V && V.keysOf(n.vaultId));
    if (n.isDir) item('folder', T('p.open'), function () { openNode(n); });
    else if (unlocked) {
      item('eye', T('p.open'), function () { V.view(n); });
      item('download', T('p.download'), function () { V.download(n); });
    }
    if (S.links && S.links.node) item('link', T('p.copy_link'), function () { copyText(nodeLink(n.id)); });
    if (write && unlocked) item('edit', T('p.rename'), function () { V.rename(n); });
    if (!n.isDir && unlocked) item('history', T('p.versions'), function () { versions(n); });
    // nothing of a vault goes into the trash (1.37.0): „Endgültig löschen“
    if (write) item('trash', T('p.v.purge'), function () { toTrash(n); }, true);
    dialog(nm(n), [h('div', { class: 'dp-note' }, [icon('lock'), h('span', { text: T('p.v.node_note') })]), h('div', { class: 'dp-menu' }, items)],
      { sub: n.isDir ? T('p.folder') : fmtSize(n.size) + ' · ' + fmtDate(n.mtime || n.updatedAt) });
  }

  // office in the browser (since 1.9.0): the types the office server opens
  var OFFICE_RE = /\.(docx|xlsx|pptx|odt|ods|odp|csv|doc|xls|ppt|rtf)$/i;
  /** "Im Browser bearbeiten": a new tab with the office editor (GC.openTab — during the click; else a button). */
  function openOffice(n) {
    api('POST', 'nodes/' + n.id + '/office').then(function (r) {
      if (!window.GC || typeof window.GC.openTab !== 'function') throw codeErr('office_unavailable');
      return window.GC.openTab(r.url).then(function (x) {
        if (x && x.ok) return;
        // the click's moment has passed: one more click opens it
        dialog(T('p.office_title'), [h('p', { class: 'dp-hint', text: T('p.office_click') }), h('div', { class: 'dp-actions' }, [btn(T('p.office_open'), function () {
          window.GC.openTab(r.url).then(function (y) { if (y && y.ok) closeDialog(); else toast(T('err.office_unavailable'), 'error'); });
        }, { primary: true, icon: 'office' })])]);
      });
    }).catch(fail);
  }

  /** "Behalten": the mark ends — the file stays (PATCH { deleteAt: null }). */
  function keep(n) {
    api('PATCH', 'nodes/' + n.id, { deleteAt: null }).then(function () { reload(); toast(T('p.kept', { name: n.name })); }, fail);
  }
  function canWriteNode(n) {
    var a = areaOf(n.areaId);
    return !!(a && !a.archived && (a.role === 'write' || a.role === 'manage'));
  }

  function newFolder() {
    askName(T('p.new_folder'), T('p.new_folder_name'), T('p.create'), function (name) {
      return api('POST', 'nodes', { parentId: S.folder.id, name: name }).then(function () { reload(); refreshTree([S.areaId]); });
    });
  }
  function rename(n) {
    askName(T('p.rename'), n.name, T('p.save'), function (name) {
      return api('PATCH', 'nodes/' + n.id, { name: name }).then(function () { reload(); if (n.isDir) refreshTree([n.areaId]); toast(T('p.renamed')); });
    });
  }
  /** `expect`: only while it is still what was shown (a vault's node that is not confirmed). */
  function toTrash(n, expect) {
    // "also on all my devices" (wipes, since 1.2.0): only when Drive knows devices of mine — the browser keeps no copies
    var everywhere = h('input', { type: 'checkbox' });
    // a node of a vault (1.37.0): no trash — gone at once and for good, the dialog says so
    var vault = !!n.encrypted;
    var extra = S.meDevices > 0 ? [h('label', { class: 'dp-check' }, [everywhere, h('span', { text: P('p.everywhere', S.meDevices) })]),
      h('p', { class: 'dp-hint', text: T(vault ? 'p.v.purge_everywhere_hint' : 'p.everywhere_hint') })] : null;
    var title = vault ? T('p.v.purge_title') : T('p.to_trash');
    var text = vault ? T(n.isDir ? 'p.v.purge_folder' : 'p.v.purge_file', { name: nm(n) })
      : T(n.isDir ? 'p.to_trash_folder' : 'p.to_trash_file', { name: nm(n), days: (S.meSettings && S.meSettings.trashDays) || 30 });
    confirmDialog(title, text, vault ? T('p.v.purge') : T('p.to_trash'), function () {
      var all = !!(extra && everywhere.checked);
      return api('DELETE', 'nodes/' + n.id, expect ? { expect: expect } : null, all ? { everywhere: 1 } : null).then(function () {
        reload(); loadStorage(); if (n.isDir) refreshTree([n.areaId]); if (vault && V) V.load().then(renderNav, function () {});
        toast(T(vault ? (all ? 'p.v.purged_everywhere' : 'p.v.purged') : (all ? 'p.trashed_everywhere' : 'p.trashed'), { name: nm(n) }));
      });
    }, true, extra);
  }

  function download(n, anyway) {
    // marked as malware but not blocked (the administrator's "Nur markieren"): asked first
    if (!anyway && n.scan && n.scan.state === 'infected' && !n.scan.blocked) {
      confirmDialog(T('p.scan_warn_title'), T('p.scan_note_marked', { finding: n.scan.finding || T('p.scan_unknown') }), T('p.scan_download_anyway'), function () {
        download(n, true);
        return Promise.resolve();
      }, true);
      return;
    }
    // pictures and videos (since 1.21.0): the viewer's download (GateControl shows them inline — a link would open them)
    if (VW && VW.viewable(n)) { VW.save(n, null, true); return; }
    api('GET', 'nodes/' + n.id + '/content').then(function (r) {
      // pictures, videos and sound are shown inline by GateControl: the preview has them; other files download
      if (/^(image|video|audio)\//.test(String(r.mime || ''))) { preview(n, r); return; }
      var a = h('a', { attrs: { href: r.url, download: r.name || n.name, rel: 'noopener' } });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }, fail);
  }

  function preview(n, got) {
    var k = kindOf(n);
    var show = function (r) {
      // a picture the browser cannot show (HEIC): the large preview, when there is one
      var src = k === 'image' && /^image\/hei[cf]/.test(String(n.mime || '')) && n.preview && n.preview.largeUrl ? n.preview.largeUrl : r.url;
      var media = k === 'image' ? h('img', { attrs: { src: src, alt: n.name } })
        : k === 'video' ? h('video', { attrs: { src: r.url, controls: true, preload: 'metadata' } })
          : k === 'audio' ? h('audio', { attrs: { src: r.url, controls: true, preload: 'metadata' } })
            : h('div', { class: 'dp-empty', text: T('p.no_preview') });
      var acts = [];
      if (k !== 'image' && k !== 'video' && k !== 'audio') acts.push(btn(T('p.download'), function () { download(n); }, { icon: 'download', primary: true }));
      if (canWriteNode(n) && n.mediaId && !scanBlocked(n)) acts.push(btn(T('p.share'), function () { share(n); }, { icon: 'share' }));
      acts.push(btn(T('p.versions'), function () { versions(n); }, { icon: 'history' }));
      // where it came from (since 1.15.0: saved from a mail — "Aus Mail von Stadtwerke, 03.11."; the apps jump there)
      var from = n.source && n.source.label ? h('p', { class: 'dp-hint dp-source', text: n.source.label }) : null;
      dialog(n.name, [scanNote(n), h('div', { class: 'dp-preview' }, media), from, (k === 'image' || k === 'video') ? h('p', { class: 'dp-hint', text: T('p.save_hint') }) : null, h('div', { class: 'dp-actions' }, acts)],
        { wide: true, sub: fmtSize(n.size) + ' · ' + fmtDate(n.mtime || n.updatedAt) + (n.updatedBy ? ' · ' + personName(n.updatedBy) : '') });
    };
    if (got) { show(got); return; }
    api('GET', 'nodes/' + n.id + '/content').then(show, fail);
  }

  // ── move ─────────────────────────────────────────────────

  function moveDialog(n) {
    var target = { areaId: n.areaId, folderId: null, crumbs: [] };
    var picker = h('div', { class: 'dp-picker', attrs: { role: 'list' } });
    var where = h('p', { class: 'dp-hint' });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var areaSel = h('select', { class: 'dp-input', attrs: { 'aria-label': T('p.area') }, on: { change: function (ev) { var a = areaOf(ev.target.value); go(a.id, a.rootId); } } },
      S.areas.filter(function (a) { return !a.archived && (a.role === 'write' || a.role === 'manage'); }).map(function (a) { return h('option', { value: a.id, text: a.label, selected: a.id === n.areaId }); }));
    var go = function (areaId, folderId) {
      target.areaId = areaId;
      target.folderId = folderId;
      Promise.all([api('GET', 'nodes/' + folderId), api('GET', 'nodes/' + folderId + '/children', null, { dirs: 1, limit: 1000 })]).then(function (r) {
        clear(picker);
        var node = r[0].node;
        target.crumbs = node.crumbs.concat([{ id: node.id, name: node.name }]);
        where.textContent = T('p.move_to', { path: [areaOf(areaId).label].concat(target.crumbs.slice(1).map(function (c) { return c.name; })).join(' › ') });
        if (node.parentId != null) picker.appendChild(h('button', { type: 'button', on: { click: function () { go(areaId, node.parentId); } } }, [icon('up'), h('span', { text: T('p.up') })]));
        (r[1].items || []).filter(function (x) { return x.isDir && !x.encrypted && x.id !== n.id; }).forEach(function (x) {
          picker.appendChild(h('button', { type: 'button', attrs: { role: 'listitem' }, on: { click: function () { go(areaId, x.id); } } }, [icon('folder'), h('span', { text: x.name })]));
        });
        if (!picker.firstChild) picker.appendChild(h('p', { class: 'dp-hint', text: T('p.no_folders'), attrs: { style: 'padding:12px' } }));
      }, function (e) { err.textContent = errText(e); });
    };
    dialog(T('p.move_title', { name: n.name }), [h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.area') }), areaSel]), where, picker, err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.move_here'), function () {
        if (!target.folderId) return;
        api('PATCH', 'nodes/' + n.id, { parentId: target.folderId }).then(function () { closeDialog(); reload(); loadStorage(); if (n.isDir) refreshTree([n.areaId, target.areaId]); toast(T('p.moved')); }, function (e) { err.textContent = errText(e); });
      }, { primary: true })])]);
    var a = areaOf(n.areaId);
    go(n.areaId, n.parentId || (a && a.rootId));
  }

  // ── versions ─────────────────────────────────────────────

  function versions(n) {
    api('GET', 'nodes/' + n.id + '/versions').then(function (r) {
      var write = canWriteNode(n);
      var rows = (r.versions || []).map(function (v) {
        return h('tr', null, [
          h('td', { text: fmtDate(v.at) }), h('td', { text: v.by != null ? personName(v.by) : T('p.nas') }), h('td', { class: 'dp-num', text: fmtSize(v.size) }),
          h('td', { class: 'dp-right' }, [
            btn(T('p.open'), function () { api('GET', 'nodes/' + n.id + '/versions/' + v.id + '/content').then(function (c) { if (n.encrypted && V) V.view(n, c); else if (/^(image|video|audio)\//.test(String(c.mime || ''))) preview(n, c); else { var a = h('a', { attrs: { href: c.url, download: n.name } }); document.body.appendChild(a); a.click(); document.body.removeChild(a); } }, fail); }, { small: true }),
            write ? btn(T('p.restore'), function () { api('POST', 'nodes/' + n.id + '/versions/' + v.id + '/restore').then(function () { closeDialog(); reload(); toast(T('p.version_restored')); }, fail); }, { small: true }) : null,
            write ? btn(T('p.delete'), function () { api('DELETE', 'nodes/' + n.id + '/versions/' + v.id).then(function () { versions(n); }, fail); }, { small: true, danger: true }) : null,
          ]),
        ]);
      });
      var cur = r.current;
      dialog(T('p.versions_of', { name: nm(n) }), [
        h('p', { class: 'dp-hint', text: T('p.current_version', { date: fmtDate(cur.updatedAt), size: fmtSize(cur.size), who: personName(cur.updatedBy) || T('p.nas') }) }),
        rows.length ? h('div', { attrs: { style: 'overflow-x:auto' } }, h('table', { class: 'dp-table' }, [h('thead', null, h('tr', null, [h('th', { text: T('p.col_changed') }), h('th', { text: T('p.col_by') }), h('th', { text: T('p.col_size') }), h('th')])), h('tbody', null, rows)]))
          : h('p', { class: 'dp-hint', text: T('p.no_versions') }),
      ], { wide: true });
    }, fail);
  }

  // ── sharing ──────────────────────────────────────────────

  function pin4() {
    var a = new Uint32Array(1);
    window.crypto.getRandomValues(a);
    return String(1000 + (a[0] % 9000));
  }

  function share(n) {
    var st = { mode: 'download', expires: '7d', pin: false, pinValue: pin4() };
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var result = h('div');
    var existing = h('div', { class: 'dp-links' });
    var seg = function (opts, key) {
      var box = h('div', { class: key === 'expires' ? 'dp-chips' : 'dp-seg', attrs: { role: 'group' } });
      var draw = function () {
        clear(box);
        opts.forEach(function (o) {
          box.appendChild(h('button', { type: 'button', text: o[1], disabled: !!o[2], attrs: { 'aria-pressed': String(st[key] === o[0]) }, on: { click: function () { st[key] = o[0]; draw(); } } }));
        });
      };
      draw();
      return box;
    };
    var modes = [['view', T('p.mode_view')], ['download', T('p.mode_download')], ['upload', T('p.mode_upload'), !n.isDir]];
    var pinInput = h('input', { class: 'dp-input dp-pin', type: 'text', value: st.pinValue, hidden: true, attrs: { inputmode: 'numeric', maxlength: '8', 'aria-label': T('p.pin') } });
    var pinBox = h('input', { type: 'checkbox', on: { change: function (ev) { st.pin = !!ev.target.checked; pinInput.hidden = !st.pin; } } });
    var create = function () {
      err.textContent = '';
      var pinV = st.pin ? String(pinInput.value || '').trim() : '';
      if (st.pin && !/^\d{4,8}$/.test(pinV)) { err.textContent = T('err.pin'); return; }
      api('POST', 'links', { nodeId: n.id, mode: st.mode, expires: st.expires, pin: pinV || undefined }).then(function (r) {
        showLink(result, r.link, pinV);
        loadExisting();
      }, function (e) { err.textContent = errText(e); });
    };
    var loadExisting = function () {
      api('GET', 'links', null, { nodeId: n.id }).then(function (r) {
        clear(existing);
        var act = (r.links || []).filter(function (l) { return l.active; });
        if (act.length) existing.appendChild(h('span', { class: 'dp-label', text: T('p.links_active') }));
        act.forEach(function (l) { existing.appendChild(linkRow(l, loadExisting)); });
        if (r.enabled === false) existing.appendChild(h('div', { class: 'dp-note is-warn' }, [icon('info'), h('span', { text: T('err.links_disabled') })]));
      }, function () { /* the list stays empty */ });
    };
    dialog(T('p.share_title', { name: n.name }), [
      h('p', { class: 'dp-dialog-sub', text: n.isDir ? T('p.share_sub_folder') : T('p.share_sub_file') }),
      h('div', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.share_what') }), seg(modes, 'mode')]),
      h('div', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.share_valid') }), seg([['1d', T('p.days_1')], ['7d', T('p.days_7')], ['30d', T('p.days_30')], ['never', T('p.days_never')]], 'expires')]),
      h('div', { attrs: { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap' } }, [h('label', { class: 'dp-check' }, [pinBox, h('span', { text: T('p.pin_ask') })]), pinInput]),
      err,
      h('div', { class: 'dp-actions' }, [btn(T('p.share_create'), create, { primary: true, icon: 'link' })]),
      result,
      existing,
      h('p', { class: 'dp-hint', text: T('p.share_note') }),
    ]);
    loadExisting();
  }

  function showLink(box, link, pin) {
    clear(box);
    if (!link || !link.url) return;
    add(box, [
      h('div', { class: 'dp-url' }, [h('span', { text: link.url, attrs: { title: link.url } }), btn(T('p.copy'), function () { copyText(link.url); }, { primary: true })]),
      pin ? h('p', { class: 'dp-hint', text: T('p.pin_tell', { pin: pin }) }) : null,
    ]);
  }

  function linkKind(l) { return l.kind === 'upload' ? T('p.mode_upload') : l.mode === 'view' ? T('p.mode_view') : T('p.mode_download'); }

  function linkRow(l, after) {
    var stateLabel = T('p.state_' + (l.state || 'gone'));
    return h('div', { class: 'dp-link' }, [
      h('div', { class: 'dp-link-tx' }, [
        h('span', { class: 'dp-name', text: l.name || l.title || '' }),
        h('span', { class: 'dp-meta', text: [linkKind(l), l.expiresAt ? T('p.until', { date: fmtDate(l.expiresAt) }) : T('p.days_never'), l.pin ? T('p.with_pin') : null,
          P('p.opens', l.opens || 0), l.kind === 'upload' && l.upload ? P('p.uploaded', l.upload.files || 0) : P('p.downloads', l.downloads || 0)].filter(Boolean).join(' · ') }),
      ]),
      h('span', { class: 'dp-state' + (l.active ? ' is-active' : ''), text: l.endedWhy && !l.active ? T('p.ended_' + l.endedWhy) : stateLabel }),
      l.active && l.url ? ibtn('copy', T('p.copy'), function () { copyText(l.url); }) : null,
      ibtn('history', T('p.log'), function () { linkLog(l); }),
      l.active ? btn(T('p.end'), function () { api('DELETE', 'links/' + encodeURIComponent(l.token)).then(function () { toast(T('p.link_ended')); after(); }, fail); }, { small: true, danger: true }) : null,
    ]);
  }

  function linkLog(l) {
    api('GET', 'links/' + encodeURIComponent(l.token) + '/events').then(function (r) {
      var rows = (r.events || []).map(function (e) {
        return h('tr', null, [h('td', { text: fmtDate(e.at) }), h('td', { text: T('p.ev_' + e.kind) }), h('td', { text: e.name || e.uploader || '' }), h('td', { class: 'dp-num', text: e.ip || '' })]);
      });
      dialog(T('p.log_of', { name: l.name || l.title || '' }), [rows.length
        ? h('div', { attrs: { style: 'overflow-x:auto' } }, h('table', { class: 'dp-table' }, [h('thead', null, h('tr', null, [h('th', { text: T('p.col_when') }), h('th', { text: T('p.col_what') }), h('th', { text: T('p.col_file') }), h('th', { text: T('p.col_address') })])), h('tbody', null, rows)]))
        : h('p', { class: 'dp-hint', text: T('p.log_empty') })], { wide: true });
    }, fail);
  }

  // ── pages: shared links, trash, search ───────────────────

  function showLinks() {
    $('dp-q').value = '';
    S.page = 'links';
    S.seq++;
    renderNav(); renderCrumbs(); renderTools();
    var main = $('dp-main');
    clear(main);
    api('GET', 'links').then(function (r) {
      if (S.page !== 'links') return;
      clear(main);
      if (r.enabled === false) main.appendChild(h('div', { class: 'dp-note is-warn' }, [icon('info'), h('span', { text: T('err.links_disabled') })]));
      var list = r.links || [];
      if (!list.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.links_none') })); return; }
      var box = h('div', { class: 'dp-links' });
      list.forEach(function (l) { box.appendChild(linkRow(l, showLinks)); });
      main.appendChild(box);
    }, fail);
  }

  function showTrash() {
    $('dp-q').value = '';
    S.page = 'trash';
    S.seq++;
    renderNav(); renderCrumbs(); renderTools();
    var main = $('dp-main');
    clear(main);
    api('GET', 'trash').then(function (r) {
      return (V ? V.names(r.items || []) : Promise.resolve()).then(function () { return r; });
    }).then(function (r) {
      if (S.page !== 'trash') return;
      clear(main);
      var items = r.items || [];
      main.appendChild(h('p', { class: 'dp-hint', text: T('p.trash_note', { days: (S.meSettings && S.meSettings.trashDays) || 30 }), attrs: { style: 'margin-bottom:12px' } }));
      if (!items.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.trash_empty') })); return; }
      var l = h('div', { class: 'dp-list' });
      items.forEach(function (n) {
        var a = areaOf(n.areaId);
        l.appendChild(h('div', { class: 'dp-row', attrs: { style: 'grid-template-columns:minmax(0,1fr) auto' } }, [
          h('div', { attrs: { style: 'display:flex;gap:10px;align-items:center;min-width:0' } }, [h('span', { class: 'dp-ic' }, icon(KIND_ICON[kindOf(n)])),
            h('div', { attrs: { style: 'display:flex;flex-direction:column;min-width:0' } }, [h('span', { class: 'dp-name', text: nm(n) }),
              h('span', { class: 'dp-meta', text: [(a ? a.label : '') + (n.from ? ' › ' + n.from : ''), T('p.deleted_at', { date: fmtDate(n.deletedAt), who: personName(n.deletedBy) }), n.isDir ? P('p.files_n', n.files || 0) : fmtSize(n.size)].join(' · ') })])]),
          h('div', { class: 'dp-actions' }, [
            btn(T('p.restore'), function () { api('POST', 'trash/' + n.id + '/restore').then(function () { toast(T('p.restored', { name: nm(n) })); showTrash(); loadStorage(); if (n.isDir) refreshTree([n.areaId]); if (n.encrypted && V) V.load().then(renderNav, function () {}); }, fail); }, { small: true, icon: 'restore' }),
            btn(T('p.delete_forever'), function () {
              confirmDialog(T('p.delete_forever'), T('p.delete_forever_text', { name: nm(n) }), T('p.delete_forever'), function () {
                return api('DELETE', 'trash/' + n.id).then(function () { showTrash(); loadStorage(); });
              }, true);
            }, { small: true, danger: true }),
          ]),
        ]));
      });
      main.appendChild(l);
    }, fail);
  }

  function showDevices() {
    $('dp-q').value = '';
    S.page = 'devices';
    S.seq++;
    renderNav(); renderCrumbs(); renderTools();
    var main = $('dp-main');
    clear(main);
    api('GET', 'devices').then(function (r) {
      if (S.page !== 'devices') return;
      clear(main);
      main.appendChild(h('p', { class: 'dp-hint', text: T('p.devices_hint'), attrs: { style: 'margin-bottom:12px' } }));
      var list = r.devices || [];
      if (!list.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.devices_none') })); return; }
      var box = h('div', { class: 'dp-devices' });
      list.forEach(function (d) { box.appendChild(deviceCard(d)); });
      main.appendChild(box);
    }, fail);
  }

  function deviceCard(d) {
    var mine = areaOf('mine:' + (S.me && S.me.id));
    var openIn = function (node) {
      var a = areaOf(node.areaId) || mine;
      return a ? function () { openFolder(a.id, node.id); } : null;
    };
    var folders = (d.folders || []).map(function (f) {
      var go = f.node ? openIn(f.node) : null;
      return h('li', { class: 'dp-dev-folder' }, [
        h('span', { class: 'dp-name', text: f.localPath, attrs: { title: f.localPath } }),
        h('span', { class: 'dp-meta', text: [f.mode === 'sync' ? T('p.mode_sync') : T('p.mode_backup'),
          f.node ? f.node.where : T('p.folder_gone'),
          f.lastBackup ? T('p.last_backup', { date: fmtDate(f.lastBackup) }) : T('p.never_backed_up')].join(' · ') }),
        go ? btn(T('p.device_open'), go, { small: true, icon: 'folder' }) : null,
      ]);
    });
    var openFolderBtn = d.folder ? openIn(d.folder) : null;
    return h('section', { class: 'dp-device' }, [
      h('div', { class: 'dp-dev-head' }, [
        h('span', { class: 'dp-ic' }, icon('device')),
        h('div', { class: 'dp-dev-tx' }, [
          h('span', { class: 'dp-name', text: d.name + (d.current ? ' (' + T('p.device_this') + ')' : '') }),
          h('span', { class: 'dp-meta', text: [d.platform, d.version, T('p.device_seen', { date: fmtDate(d.lastSeen) })].filter(Boolean).join(' · ') }),
          d.folder ? h('span', { class: 'dp-meta', text: T('p.device_folder', { where: d.folder.where }) }) : null,
        ]),
        h('div', { class: 'dp-actions' }, [
          openFolderBtn ? btn(T('p.device_open'), openFolderBtn, { small: true, icon: 'folder' }) : null,
          btn(T('p.device_forget'), function () { forgetDevice(d); }, { small: true, danger: true }),
        ]),
      ]),
      folders.length ? h('ul', { class: 'dp-dev-folders' }, folders) : h('p', { class: 'dp-hint', text: T('p.device_no_folders') }),
    ]);
  }

  function forgetDevice(d) {
    confirmDialog(T('p.device_forget'), T('p.device_forget_text', { name: d.name }), T('p.device_forget'), function () {
      return api('DELETE', 'devices/' + encodeURIComponent(d.id)).then(function () { toast(T('p.device_forgotten', { name: d.name })); showDevices(); });
    }, true);
  }

  function search(q) {
    var seq = ++S.seq;
    if (B) B.reset();
    S.page = 'search';
    S.q = q;
    // only pictures or only videos (since 1.25.0, feature mediaFilter): kept while searching
    var query = { q: q };
    if (S.media && S.media !== 'all' && has('mediaFilter')) query.media = S.media;
    api('GET', 'search', null, query).then(function (r) {
      if (seq !== S.seq) return;
      S.items = r.items || [];
      S.next = null;
      renderAll();
    }, function (e) { if (seq === S.seq) fail(e); });
  }

  // ── uploads ──────────────────────────────────────────────

  function setupDrop() {
    var root = $('dp-root');
    var zone = $('dp-drop');
    var depth = 0;
    var hasFiles = function (ev) { var t = ev.dataTransfer && ev.dataTransfer.types; return !!t && [].indexOf.call(t, 'Files') >= 0; };
    // into a vault (since 1.28.2): encrypted, and the original stays on the computer — the browser cannot delete it
    var label = function () {
      clear(zone);
      var vault = S.folder && S.folder.encrypted;
      zone.appendChild(h('span', { text: T(vault ? 'p.v.drop' : 'p.drop') }));
      if (vault) zone.appendChild(h('small', { text: T('p.v.drop_note') }));
    };
    root.addEventListener('dragenter', function (ev) { if (!hasFiles(ev) || !canWrite() || S.page !== 'files') return; ev.preventDefault(); if (!depth) label(); depth++; zone.hidden = false; });
    root.addEventListener('dragover', function (ev) { if (!hasFiles(ev) || !canWrite() || S.page !== 'files') return; ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy'; });
    root.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) zone.hidden = true; });
    root.addEventListener('drop', function (ev) {
      depth = 0;
      zone.hidden = true;
      if (!hasFiles(ev) || !canWrite() || S.page !== 'files') return;
      ev.preventDefault();
      collect(ev.dataTransfer).then(function (list) { if (list.length) enqueue(list); });
    });
  }

  /** The dropped files, folders walked (webkitGetAsEntry) → [{ file, dirs: ['Ordner', 'Unterordner'] }]. */
  function collect(dt) {
    var items = dt.items ? [].slice.call(dt.items) : [];
    var entries = items.map(function (it) { return it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; }).filter(Boolean);
    if (!entries.length) return Promise.resolve([].slice.call(dt.files || []).map(function (f) { return { file: f, dirs: [] }; }));
    var out = [];
    var walk = function (entry, dirs) {
      if (entry.isFile) return new Promise(function (res) { entry.file(function (f) { out.push({ file: f, dirs: dirs }); res(); }, function () { res(); }); });
      if (!entry.isDirectory) return Promise.resolve();
      var reader = entry.createReader();
      var all = [];
      var here = dirs.concat([entry.name]);
      var more = function () {
        return new Promise(function (res) { reader.readEntries(function (batch) { res(batch); }, function () { res([]); }); }).then(function (batch) {
          if (!batch.length) return null;
          all = all.concat(batch);
          return more();
        });
      };
      return more().then(function () {
        // an empty folder is made too (nothing below it would make it)
        if (!all.length) out.push({ file: null, dirs: here });
        return all.reduce(function (p, e) { return p.then(function () { return walk(e, here); }); }, Promise.resolve());
      });
    };
    return entries.reduce(function (p, e) { return p.then(function () { return walk(e, []); }); }, Promise.resolve()).then(function () { return out; });
  }

  function enqueue(list) {
    var target = { areaId: S.areaId, folderId: S.folder.id, vaultId: S.folder.encrypted ? S.folder.vaultId : null };
    // a vault: files only (folders of files are made in the apps)
    if (target.vaultId) {
      var flat = list.filter(function (x) { return x.file && !x.dirs.length; });
      if (flat.length < list.length) toast(T('p.v.no_folders'), 'error');
      list = flat;
      if (!list.length) return;
    }
    list.forEach(function (x) { S.uploads.push({ file: x.file, dirs: x.dirs, target: target, state: 'waiting', loaded: 0, error: null }); });
    S.conflictAll = null;
    renderUploads();
    pump();
  }

  var folderCache = {};
  /** The folder dirs below target.folderId (made where missing) → its id. */
  function folderFor(target, dirs) {
    var key = target.folderId + '/' + dirs.join('/');
    if (!dirs.length) return Promise.resolve(target.folderId);
    if (folderCache[key]) return folderCache[key];
    var p = folderFor(target, dirs.slice(0, -1)).then(function (parentId) {
      var name = dirs[dirs.length - 1];
      return api('POST', 'nodes', { parentId: parentId, name: name }).then(function (r) { return r.node.id; }, function (e) {
        if (e.code !== 'exists') throw e;
        return api('GET', 'nodes/' + parentId + '/children', null, { limit: 1000 }).then(function (r) {
          var hit = (r.items || []).filter(function (x) { return x.isDir && x.name.toLowerCase() === name.toLowerCase(); })[0];
          if (!hit) throw e;
          return hit.id;
        });
      });
    });
    folderCache[key] = p;
    p.catch(function () { delete folderCache[key]; });
    return p;
  }

  function pump() {
    if (S.uploading) return;
    var u = S.uploads.filter(function (x) { return x.state === 'waiting'; })[0];
    if (!u) { folderCache = {}; return; }
    S.uploading = true;
    u.state = 'uploading';
    renderUploads();
    var done = function () { S.uploading = false; renderUploads(); pump(); };
    folderFor(u.target, u.dirs).then(function (parentId) {
      u.parentId = parentId;
      // into a vault (since 1.9.0): encrypted here, the encrypted name with the commit (ui/vault.js)
      if (u.target.vaultId) {
        if (!V) throw codeErr('vault_locked');
        u.vaultId = u.target.vaultId;
        return V.upload(u, askConflict).then(function (r) { return { folder: true, result: r }; });
      }
      // an empty folder: made, nothing to upload
      if (!u.file) return { folder: true };
      // an empty file: GateControl's upload takes no empty body — the commit makes it (since 1.5.0)
      if (!u.file.size) return { mediaId: null };
      if (!window.GC || typeof window.GC.upload !== 'function') throw codeErr('upload_unsupported');
      return takenOf(u.file).then(function (t) { u.takenAt = t; }).then(function () { return window.GC.upload(u.file, { onProgress: function (p) { u.loaded = p && p.loaded ? p.loaded : 0; renderUploads(); } }); });
    }).then(function (up) {
      if (up && up.folder) return up.result || 'done';
      u.mediaId = up.mediaId;
      return commit(u, null);
    }).then(function (r) {
      u.state = r === 'skipped' ? 'skipped' : 'done';
      if (r !== 'skipped' && u.target.folderId === (S.folder && S.folder.id) && S.page === 'files') scheduleReload();
      done();
    }, function (e) {
      u.state = 'error';
      // GC.upload's refusal carries GateControl's code in data (422 infected: the virus scan refused the file, since 1.19.0)
      var code = (e && e.code) || (e && e.data && typeof e.data.code === 'string' && e.data.code) || 'failed';
      var k = 'err.upload_' + code;
      u.error = e && (e.code === 'upload_unsupported' || e.status) ? T(CTX.texts && CTX.texts[k] ? k : 'err.upload_failed') : errText(e);
      done();
    });
  }

  function commit(u, onConflict) {
    var body = u.mediaId ? { mediaId: u.mediaId, parentId: u.parentId, name: u.file.name, mtime: u.file.lastModified || undefined, takenAt: u.takenAt || undefined }
      : { size: 0, mime: u.file.type || undefined, parentId: u.parentId, name: u.file.name, mtime: u.file.lastModified || undefined };
    if (onConflict) body.onConflict = onConflict;
    return api('POST', 'uploads/commit', body).then(function () { return 'done'; }, function (e) {
      if (e.code !== 'conflict' && e.code !== 'exists') throw e;
      var isDir = e.code === 'exists';
      var choice = S.conflictAll ? Promise.resolve(S.conflictAll) : askConflict(u.file.name, isDir);
      return choice.then(function (c) {
        if (c === 'skip') return 'skipped';
        if (isDir && c === 'version') c = 'rename';
        return commit(u, c);
      });
    });
  }

  function askConflict(name, isDir) {
    return new Promise(function (resolve) {
      var all = h('input', { type: 'checkbox' });
      var pick = function (c) { if (all.checked) S.conflictAll = c; closeDialog(); resolve(c); };
      var b = dialog(T('p.conflict_title'), [
        h('p', { class: 'dp-hint', text: T(isDir ? 'p.conflict_folder' : 'p.conflict_text', { name: name }) }),
        h('label', { class: 'dp-check' }, [all, h('span', { text: T('p.conflict_all') })]),
        h('div', { class: 'dp-actions' }, [
          btn(T('p.conflict_skip'), function () { pick('skip'); }),
          btn(T('p.conflict_both'), function () { pick('rename'); }),
          isDir ? null : btn(T('p.conflict_version'), function () { pick('version'); }, { primary: true }),
        ]),
      ]);
      // closing the dialog otherwise = skip
      b.querySelector('.dp-ib').addEventListener('click', function () { resolve('skip'); });
    });
  }

  var reloadTimer = null;
  function scheduleReload() {
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(function () { reloadTimer = null; reload(); loadStorage(); }, LIVE_DELAY_MS);
  }

  function renderUploads() {
    var box = $('dp-ups');
    clear(box);
    var list = S.uploads;
    if (!list.length) { box.hidden = true; return; }
    var open = list.filter(function (u) { return u.state === 'waiting' || u.state === 'uploading'; }).length;
    var failed = list.filter(function (u) { return u.state === 'error'; }).length;
    box.hidden = false;
    box.appendChild(h('div', { class: 'dp-ups-head' }, [
      h('span', { text: open ? P('p.uploading', open) : failed ? P('p.upload_failed_n', failed) : T('p.uploads_done') }),
      open ? null : ibtn('close', T('p.close'), function () { S.uploads = []; renderUploads(); }),
    ]));
    // into a vault (since 1.28.2): the original stays on the computer — while it runs a note, then delete it yourself
    var vaultUps = list.filter(function (u) { return u.target && u.target.vaultId; });
    var inVault = vaultUps.filter(function (u) { return u.state === 'done'; }).length;
    if (vaultUps.length && (open || inVault)) {
      box.appendChild(h('div', { class: 'dp-note dp-ups-note' + (open ? '' : ' is-warn') }, [icon(open ? 'lock' : 'trash'), h('span', { text: open ? T('p.v.upload_note') : P('p.v.uploaded_n', inVault) })]));
    }
    // the overall progress (bytes) while a batch runs — a folder of many files
    if (open && list.length > 1) {
      var total = 0;
      var got = 0;
      list.forEach(function (u) {
        var size = u.file ? u.file.size || 0 : 0;
        total += size;
        got += u.state === 'done' || u.state === 'skipped' || u.state === 'error' ? size : Math.min(size, u.loaded || 0);
      });
      var all = total ? Math.round((got / total) * 100) : 0;
      box.appendChild(h('div', { class: 'dp-ups-all', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(all) } }, h('span', { attrs: { style: 'width:' + all + '%' } })));
    }
    list.slice(-8).forEach(function (u) {
      if (!u.file) {
        box.appendChild(h('div', { class: 'dp-up' + (u.state === 'error' ? ' is-error' : u.state === 'done' ? ' is-done' : '') }, [
          h('div', { class: 'dp-up-l' }, [h('span', { text: u.dirs.join('/') + '/' }), h('span', { text: u.state === 'done' ? T('p.up_done') : u.state === 'error' ? (u.error || T('p.up_error')) : T('p.up_waiting') })]),
        ]));
        return;
      }
      var pct = u.state === 'done' ? 100 : u.file.size ? Math.round((u.loaded / u.file.size) * 100) : 0;
      var st = u.state === 'done' ? T('p.up_done') : u.state === 'skipped' ? T('p.up_skipped') : u.state === 'error' ? (u.error || T('p.up_error')) : u.state === 'waiting' ? T('p.up_waiting') : pct + ' %';
      box.appendChild(h('div', { class: 'dp-up' + (u.state === 'error' ? ' is-error' : u.state === 'done' ? ' is-done' : '') }, [
        h('div', { class: 'dp-up-l' }, [h('span', { text: u.dirs.concat([u.file.name]).join('/') }), h('span', { text: st })]),
        u.state === 'uploading' ? h('div', { class: 'dp-progress' }, h('span', { attrs: { style: 'width:' + pct + '%' } })) : null,
      ]));
    });
  }

  // ── direct links (since 1.6.0) ───────────────────────────

  function nodeLink(id) { return String(S.links.node).split('{id}').join(encodeURIComponent(String(id))); }

  /**
   * The node a direct link names: `drive=<id>` in the frame's own address (query or hash) — GateControl hands the
   * portal's parameter on to the frame; a link without one opens the Drive tab as before. → id or null
   */
  function wanted() {
    var where = '';
    try { where = String(window.location && window.location.search || '') + '&' + String(window.location && window.location.hash || '').replace(/^#/, ''); } catch (e) { where = ''; }
    var m = /(?:^|[?&#])drive=(\d{1,15}|import)(?:$|[&#])/.exec(where);
    return m ? (m[1] === 'import' ? 'import' : Number(m[1])) : null;
  }

  /** The outcome of GateControl's OAuth dialog in the frame's address → { ok, code } or null. */
  function cloudReturn() {
    var where = '';
    try { where = String(window.location && window.location.search || '') + '&' + String(window.location && window.location.hash || '').replace(/^#/, ''); } catch (e) { where = ''; }
    var m = /(?:^|[?&#])cloud=(connected|error)(?:$|[&#])/.exec(where);
    if (!m) return null;
    var c = /(?:^|[?&#])cloudError=([A-Za-z0-9_.-]{1,64})(?:$|[&#])/.exec(where);
    return { cloud: true, ok: m[1] === 'connected', code: c ? c[1] : null };
  }

  /** Open node `id`: a folder opens, a file opens its folder, is marked and shown. Not there: my files and a note. */
  function openTarget(id, fallback) {
    api('GET', 'nodes/' + id).then(function (r) {
      var n = r.node;
      if (n.isDir) { openFolder(n.areaId, n.id); return; }
      openFolder(n.areaId, n.parentId, function () {
        var el = [].slice.call($('dp-main').querySelectorAll('[data-node]')).filter(function (x) { return x.getAttribute('data-node') === String(n.id); })[0];
        if (el) {
          el.className += ' dp-hl';
          if (el.scrollIntoView) { try { el.scrollIntoView({ block: 'center' }); } catch (e) { /* old browsers */ } }
        }
        preview(n);
      });
    }, function () {
      toast(T('p.open_missing'), 'error');
      if (fallback) openFolder(fallback.id, fallback.rootId);
    });
  }

  // ── ransomware protection (since 1.6.0) ──────────────────

  function incidentTitle(x) {
    var mineOne = S.me && x.user === S.me.id;
    var device = x.deviceName || x.device;
    return mineOne ? T('p.guard_title', { device: device }) : T('p.guard_title_other', { device: device, name: x.userName || String(x.user) });
  }

  /** The banner above the files: every open incident (mine; an administrator: everyone's). */
  function renderGuard() {
    var box = $('dp-guard');
    if (!box) return;
    clear(box);
    var open = S.incidents.filter(function (x) { return x.state === 'open' || x.locked; });
    box.hidden = !open.length;
    open.forEach(function (x) {
      box.appendChild(h('div', { class: 'dp-guard-box' }, [
        icon('shield', 24),
        h('div', { class: 'dp-guard-tx' }, [
          h('b', { text: incidentTitle(x) }),
          h('span', { text: T('p.guard_text', { date: fmtDate(x.at), count: x.files }) }),
          x.sample && x.sample.length ? h('span', { class: 'dp-muted', text: T('p.guard_sample') }) : null,
          x.sample && x.sample.length ? h('ul', null, x.sample.map(function (nm) { return h('li', { text: nm, attrs: { title: nm } }); })) : null,
        ]),
        h('div', { class: 'dp-actions' }, incidentButtons(x)),
      ]));
    });
  }

  function incidentButtons(x) {
    if (x.state !== 'open' && x.state !== 'released') return [btn(T('p.guard_details'), function () { incidentDetails(x); }, { small: true })];
    return [
      btn(T('p.guard_undo'), function () { undoIncident(x); }, { primary: true, icon: 'restore' }),
      x.state === 'open' ? btn(T('p.guard_release'), function () { releaseIncident(x); }) : null,
      btn(T('p.guard_details'), function () { incidentDetails(x); }, { small: true }),
    ];
  }

  function settled(x) {
    S.incidents = S.incidents.filter(function (y) { return y.id !== x.id; });
    renderGuard();
    if (S.page === 'incidents') showIncidents();
  }

  function undoIncident(x) {
    confirmDialog(T('p.guard_undo_title'), T('p.guard_undo_text'), T('p.guard_undo'), function () {
      return api('POST', 'guard/incidents/' + x.id + '/undo').then(function (r) {
        toast(T('p.guard_undone', { restored: r.restored || 0, trashed: r.trashed || 0 }));
        settled(x);
        reload();
        loadStorage();
      });
    });
  }

  function releaseIncident(x) {
    var device = x.deviceName || x.device;
    confirmDialog(T('p.guard_release_title'), T('p.guard_release_text', { device: device }), T('p.guard_release'), function () {
      return api('POST', 'guard/incidents/' + x.id + '/release').then(function () {
        toast(T('p.guard_released', { device: device }));
        settled(x);
      });
    });
  }

  function incidentDetails(x) {
    api('GET', 'guard/incidents/' + x.id).then(function (r) {
      var rows = (r.entries || []).map(function (e) {
        return h('tr', null, [
          h('td', { text: fmtDate(e.at) }), h('td', { text: T('p.guard_op_' + e.op) }),
          h('td', null, [h('span', { text: e.name }), e.oldName && e.oldName !== e.name ? h('span', { class: 'dp-meta', text: ' · ' + T('p.guard_was', { name: e.oldName }) }) : null]),
        ]);
      });
      dialog(incidentTitle(r.incident), [
        h('p', { class: 'dp-hint', text: T('p.guard_text', { date: fmtDate(r.incident.at), count: r.incident.files }) }),
        h('div', { attrs: { style: 'overflow-x:auto' } }, h('table', { class: 'dp-table' }, [h('thead', null, h('tr', null, [h('th', { text: T('p.col_when') }), h('th', { text: T('p.col_what') }), h('th', { text: T('p.col_file') })])), h('tbody', null, rows)])),
        h('div', { class: 'dp-actions' }, incidentButtons(r.incident).map(function (b) { return b; })),
      ], { wide: true });
    }, fail);
  }

  /** An administrator: everyone's open incidents into the banner. */
  function loadIncidents() {
    return api('GET', 'guard/incidents', null, { all: S.admin ? 1 : null }).then(function (r) {
      S.incidents = (r.incidents || []).filter(function (x) { return x.state === 'open'; });
      renderGuard();
      return r.incidents || [];
    }, function () { return []; });
  }

  /** The page "Vorfälle" (administrators): every incident, open ones first. */
  function showIncidents() {
    $('dp-q').value = '';
    S.page = 'incidents';
    S.seq++;
    renderNav(); renderCrumbs(); renderTools();
    var main = $('dp-main');
    clear(main);
    loadIncidents().then(function (list) {
      if (S.page !== 'incidents') return;
      clear(main);
      main.appendChild(h('p', { class: 'dp-hint', text: T('p.guard_hint'), attrs: { style: 'margin-bottom:12px' } }));
      if (!list.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.guard_none') })); return; }
      var box = h('div', { class: 'dp-incidents' });
      list.forEach(function (x) {
        box.appendChild(h('div', { class: 'dp-incident' }, [
          h('div', { attrs: { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' } }, [
            h('span', { class: 'dp-name', text: incidentTitle(x), attrs: { style: 'flex:1;min-width:0' } }),
            h('span', { class: 'dp-state' + (x.state === 'open' ? ' is-open' : ''), text: T('p.guard_state_' + x.state) }),
          ]),
          h('span', { class: 'dp-meta', text: [fmtDate(x.at), P('p.files_n', x.files || 0)].concat(x.sample || []).join(' · ') }),
          h('div', { class: 'dp-actions' }, incidentButtons(x)),
        ]));
      });
      main.appendChild(box);
    });
  }

  // ── when a photo was taken (since 1.7.0) ─────────────────

  /**
   * takenAt of a picture or video to upload (ms): a JPEG's EXIF DateTimeOriginal (else DateTime; the device's time
   * unless the photo names its offset), else the file's date. Other files: none (the server takes mtime).
   */
  function takenOf(file) {
    var type = String((file && file.type) || '');
    if (!/^(image|video)\//.test(type)) return Promise.resolve(null);
    var fallback = file.lastModified || null;
    if (type !== 'image/jpeg' || typeof file.slice !== 'function') return Promise.resolve(fallback);
    var part = file.slice(0, 256 * 1024);
    if (!part || typeof part.arrayBuffer !== 'function') return Promise.resolve(fallback);
    return part.arrayBuffer().then(function (buf) { return exifTaken(new DataView(buf)) || fallback; }, function () { return fallback; });
  }

  /** DateTimeOriginal (0x9003, with OffsetTimeOriginal 0x9011) or DateTime (0x0132) of a JPEG's EXIF → ms or null. */
  function exifTaken(v) {
    try {
      if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return null;
      var off = 2;
      while (off + 4 <= v.byteLength) {
        var marker = v.getUint16(off);
        var len = v.getUint16(off + 2);
        if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) return null;
        if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) return tiffTaken(v, off + 10);
        off += 2 + len;
      }
    } catch (e) { return null; }
    return null;
  }
  function tiffTaken(v, t) {
    var le = v.getUint16(t) === 0x4949;
    var u16 = function (o) { return v.getUint16(t + o, le); };
    var u32 = function (o) { return v.getUint32(t + o, le); };
    var str = function (o, n) { var s = ''; for (var i = 0; i < n; i++) { var c = v.getUint8(t + o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
    var tags = function (ifd) {
      var out = {};
      var n = u16(ifd);
      for (var i = 0; i < n && i < 500; i++) {
        var e = ifd + 2 + i * 12;
        var tag = u16(e);
        var count = u32(e + 4);
        out[tag] = { type: u16(e + 2), count: count, value: u32(e + 8), at: count > 4 ? u32(e + 8) : e + 8 };
      }
      return out;
    };
    var ifd0 = tags(u32(4));
    var exif = ifd0[0x8769] ? tags(ifd0[0x8769].value) : {};
    var when = exif[0x9003] || ifd0[0x0132];
    if (!when) return null;
    var m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(str(when.at, 19));
    if (!m) return null;
    var off = exif[0x9011] ? /^([+-])(\d{2}):(\d{2})$/.exec(str(exif[0x9011].at, 6)) : null;
    var p = m.slice(1).map(Number);
    if (off) return Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]) - (off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) * 60000;
    var d = new Date(p[0], p[1] - 1, p[2], p[3], p[4], p[5]).getTime();
    return isNaN(d) ? null : d;
  }

  // ── photos (since 1.7.0) ─────────────────────────────────

  // camera: "Nur Kamera-Uploads" (since 1.10.0, feature photosFolder) — Bilder/Kamera-Uploads of my files; kept while the
  // tab is open (the frame has no storage)
  var PH = { area: '', camera: false, items: [], next: null, months: {}, memories: [], select: false, chosen: {}, seq: 0, anchor: null,
    // work photos apart (since 1.13.0, feature photoClasses): the chip shown (all | private | work | review), the counts
    // of the classes (GET photos/classes) and my photo settings (GET photos/settings — the work folder)
    cls: 'all', counts: null, wk: null,
    // photos by what is on them (since 1.14.0, feature photoSearch): the words searched for, the answer's search
    q: '', search: null,
    // places and people (since 1.16.0, ui/places.js): the marks — people [{ id, name }] and a place { key, name } —, the
    // districts of the place's photos
    people: [], place: null, districts: null,
    // only pictures or only videos (since 1.25.0, feature mediaFilter): 'all' | 'image' | 'video'
    media: 'all' };
  var PHOTO_PAGE = 120;

  /** "1:23" / "1:02:03" of a video's length (ms); '' when unknown. */
  function durationText(ms) {
    if (typeof ms !== 'number' || !(ms > 0)) return '';
    var t = Math.round(ms / 1000);
    var hh = Math.floor(t / 3600);
    var mm = Math.floor((t % 3600) / 60);
    var ss = t % 60;
    var two = function (v) { return ('0' + v).slice(-2); };
    return hh ? hh + ':' + two(mm) + ':' + two(ss) : mm + ':' + two(ss);
  }

  /**
   * "Alle · Fotos · Videos" (since 1.25.0, feature mediaFilter): the photos or the search narrowed to pictures or to
   * videos; [value] the one shown, [onPick] with the one chosen.
   */
  function mediaSeg(value, onPick) {
    return h('div', { class: 'dp-seg dp-seg-sm dp-media-seg', attrs: { role: 'group', 'aria-label': T('p.media_filter') } },
      [['all', 'p.media_all'], ['image', 'p.media_images'], ['video', 'p.media_videos']].map(function (d) {
        return h('button', { type: 'button', text: T(d[1]), attrs: { 'aria-pressed': String(value === d[0]) }, on: { click: function () { if (value !== d[0]) onPick(d[0]); } } });
      }));
  }

  /** A photo item (GET photos, albums) as a node for the viewer (preview, actions). */
  function photoNode(x) {
    return { id: x.id, name: x.name, mime: x.mime, size: x.size, isDir: false, areaId: x.areaId, parentId: x.parentId, mediaId: x.mediaId,
      mtime: x.takenAt, updatedAt: x.takenAt, preview: x.previewUrl ? { url: x.previewUrl, largeUrl: x.largeUrl } : null, scan: x.scan || null,
      durationMs: typeof x.durationMs === 'number' ? x.durationMs : null };
  }
  function monthKey(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function monthLabel(key) {
    var p = key.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, 1);
    return isNaN(d.getTime()) ? key : d.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
  }
  function chosenIds() { return Object.keys(PH.chosen).filter(function (k) { return PH.chosen[k]; }).map(Number); }
  /** The photos chosen as nodes (for the jobs of several at once). */
  function chosenPhotos() { var on = PH.chosen; return PH.items.filter(function (x) { return on[x.id]; }).map(photoNode); }

  /** A square tile of a photo: a click opens it, or chooses it while choosing. */
  function photoTile(x, onPick) {
    var n = photoNode(x);
    var on = !!PH.chosen[x.id];
    var tile = h('button', { type: 'button', class: 'dp-ph' + (on ? ' is-on' : ''), attrs: { 'aria-label': x.name, 'aria-pressed': PH.select ? String(on) : null, 'data-node': String(x.id) },
      on: { click: function (ev) {
        // Strg / Umschalt with a click choose (since 1.12.0; a range in the order shown)
        if (B && B.photoPick(x, ev, PH.items, PH)) { rerender(); return; }
        if (PH.select) { PH.chosen[x.id] = !PH.chosen[x.id]; PH.anchor = x.id; tile.className = 'dp-ph' + (PH.chosen[x.id] ? ' is-on' : ''); tile.setAttribute('aria-pressed', String(!!PH.chosen[x.id])); if (onPick) onPick(); return; }
        // the viewer goes through the photos shown (since 1.21.0)
        openNode(n, PH.items.indexOf(x) >= 0 ? PH.items.map(photoNode) : null);
      } } }, [picOf(n, 28), scanBlocked(n) ? h('span', { class: 'dp-ph-scan', attrs: { title: (scanInfo(n) || {}).note || '' } }, icon('shield', 14)) : null, /^video\//.test(String(x.mime || '')) ? h('span', { class: 'dp-ph-kind' + (durationText(x.durationMs) ? ' has-time' : '') }, [icon('video', 14), durationText(x.durationMs) ? h('span', { text: durationText(x.durationMs) }) : null]) : null, PH.select ? h('span', { class: 'dp-ph-check' }, icon('check', 14)) : null,
        // since 1.13.0: the yellow question mark (to check), the blue bag of a work photo (in "Alle")
        x.review ? h('span', { class: 'dp-ph-mk', attrs: { title: T('p.wk_marked') } }, icon('help', 14)) : null,
        x.work && PH.cls === 'all' ? h('span', { class: 'dp-ph-wk', attrs: { title: T('p.wk_work_photo') } }, icon('bag', 13)) : null]);
    return tile;
  }

  function startPage(page) {
    $('dp-q').value = '';
    if (B) B.reset();
    S.page = page;
    S.seq++;
    renderNav(); renderCrumbs(); renderTools();
    var main = $('dp-main');
    clear(main);
    return main;
  }

  /** The query of the photos shown: the camera uploads only (photosFolder), else an area or all. */
  function photoQuery(more) {
    var q = PH.camera && has('photosFolder') ? { camera: 1 } : { area: PH.area || null };
    for (var k in more || {}) q[k] = more[k];
    // a class (since 1.13.0): private, work or to check
    if (PH.cls !== 'all' && has('photoClasses') && !(more && more.noClass)) q['class'] = PH.cls;
    delete q.noClass;
    if (PH.q && has('photoSearch')) q.q = PH.q;
    // only pictures or only videos (since 1.25.0)
    if (PH.media !== 'all' && has('mediaFilter')) q.media = PH.media;
    // the marks (since 1.16.0): person=, place=
    if (PL) PL.query(q);
    return q;
  }

  /** The page "Fotos": "Vor einem Jahr", then every month with its photos. */
  function showPhotos(keep) {
    if (!keep) { PH.select = false; PH.chosen = {}; }
    var main = startPage('photos');
    var seq = ++PH.seq;
    var cam = PH.camera && has('photosFolder');
    var classes = has('photoClasses');
    if (!classes) PH.cls = 'all';
    if (!has('mediaFilter')) PH.media = 'all';
    Promise.all([
      api('GET', 'photos', null, photoQuery({ limit: PHOTO_PAGE })),
      api('GET', 'photos/months', null, photoQuery()).catch(function () { return { months: [] }; }),
      // the memories are in the overview since 1.18.0
      has('overview') || (PH.area && !cam) || PH.cls !== 'all' || PH.media !== 'all' || PH.q || (PL && PL.active()) ? Promise.resolve({ groups: [] }) : api('GET', 'photos/memories', null, cam ? { camera: 1 } : null).catch(function () { return { groups: [] }; }),
      classes ? api('GET', 'photos/classes', null, photoQuery({ noClass: true })).catch(function () { return null; }) : Promise.resolve(null),
      classes ? api('GET', 'photos/settings').catch(function () { return null; }) : Promise.resolve(null),
      // the names of my people for "Auch mit …" (since 1.16.0)
      PL && PL.active() ? PL.names() : Promise.resolve(null),
    ]).then(function (r) {
      if (seq !== PH.seq || S.page !== 'photos') return;
      PH.items = r[0].items || [];
      PH.next = r[0].next;
      PH.search = r[0].search || null;
      PH.districts = r[0].districts || null;
      PH.months = {};
      (r[1].months || []).forEach(function (m) { PH.months[m.month] = m.count; });
      PH.memories = r[2].groups || [];
      PH.counts = r[3];
      PH.wk = r[4];
      renderPhotos(main);
    }, fail);
  }

  function photoBar(onDone) {
    var bar = h('div', { class: 'dp-ph-bar' });
    var areaSel = h('select', { class: 'dp-input dp-btn-sm', attrs: { 'aria-label': T('p.area') }, on: { change: function (ev) { PH.area = ev.target.value; showPhotos(true); } } },
      [h('option', { value: '', text: T('p.photos_all'), selected: !PH.area })].concat(S.areas.map(function (a) { return h('option', { value: a.id, text: a.label, selected: PH.area === a.id }); })));
    areaSel.style.width = 'auto';
    // "Nur Kamera-Uploads" (since 1.10.0): what the phones backed up to Bilder/Kamera-Uploads; the areas then do not apply
    var cam = !onDone && has('photosFolder')
      ? h('button', { type: 'button', class: 'dp-btn dp-btn-sm dp-ph-cam', attrs: { 'aria-pressed': String(PH.camera), title: T('p.photos_camera_hint') },
        on: { click: function () { PH.camera = !PH.camera; showPhotos(true); } } }, [icon('camera'), h('span', { text: T('p.photos_camera') })])
      : null;
    var count = chosenIds().length;
    // the search by what is on them (since 1.14.0): Enter searches, empty shows all again
    var find = null;
    // with places or people (since 1.16.0): the field with the marks and the suggestions
    if (!onDone && PL && (has('photoPlaces') || has('photoPeople'))) find = PL.searchBox();
    else if (!onDone && has('photoSearch')) {
      find = h('input', { class: 'dp-input dp-btn-sm dp-k-phq', type: 'search', value: PH.q, placeholder: T('p.k.ph_search'), attrs: { 'aria-label': T('p.k.ph_search') },
        on: { keydown: function (ev) { if (ev.key === 'Enter') { PH.q = ev.target.value.trim(); showPhotos(true); } }, search: function (ev) { if (!ev.target.value.trim() && PH.q) { PH.q = ''; showPhotos(true); } } } });
    }
    // work photos apart (since 1.13.0): everything chosen is to be checked — "Arbeit" and "Privat" up front with the
    // AI's guess; else "Zuordnung" with the three choices
    var raw = PH.select && !onDone && has('photoClasses') ? chosenItems() : [];
    var allReview = raw.length > 0 && raw.every(function (x) { return !!x.review; });
    var guess = allReview ? guessText(raw) : '';
    // "Alle · Fotos · Videos" (since 1.25.0)
    var media = !onDone && has('mediaFilter') ? mediaSeg(PH.media, function (v) { PH.media = v; showPhotos(true); }) : null;
    add(bar, [onDone || (cam && PH.camera) ? null : areaSel, cam, media, find, h('span', { class: 'dp-ph-grow' }),
      PH.select ? h('span', { class: 'dp-meta', text: P('p.chosen', count) }) : null,
      allReview && guess ? h('span', { class: 'dp-meta dp-wk-guess' }, [icon('spark', 14), h('span', { text: guess })]) : null,
      allReview ? withClass(btn(T('p.wk_work'), function () { assignPhotos('work', chosenItems()); }, { icon: 'bag' }), 'dp-wk-work') : null,
      allReview ? btn(T('p.wk_private'), function () { assignPhotos('private', chosenItems()); }, { primary: true, icon: 'home' }) : null,
      raw.length && !allReview ? btn(T('p.wk_assign'), function () { assignMenu(chosenItems()); }, { icon: 'bag' }) : null,
      PH.select && onDone ? onDone(count) : null,
      PH.select && !onDone ? btn(T('p.album_add'), function () { addToAlbum(chosenIds()); }, { primary: true, disabled: !count, icon: 'album' }) : null,
      // several at once (since 1.12.0): a ZIP, move, delete
      PH.select && !onDone && B && has('bulk') ? h('span', { class: 'dp-actions' }, B.photoActions(chosenPhotos(), function () { PH.select = false; PH.chosen = {}; showPhotos(true); })) : null,
      btn(PH.select ? T('p.cancel') : T('p.choose'), function () { PH.select = !PH.select; PH.chosen = {}; rerender(); }, { icon: PH.select ? null : 'check' })]);
    return bar;
  }
  function rerender() {
    var main = $('dp-main');
    clear(main);
    if (S.page === 'photos') renderPhotos(main);
    else if (S.page === 'album') renderAlbum(main);
  }

  function renderPhotos(main) {
    clear(main);
    main.appendChild(photoBar(null));
    // the search's summary: how many, the chips of more words (since 1.14.0)
    if (PH.q && PH.search && K) main.appendChild(K.photoSummary(PH.search, function (word) { PH.q = (PH.q + ' ' + word).trim(); showPhotos(true); }));
    if (has('photoClasses')) renderClasses(main);
    // a person or a place chosen (since 1.16.0): by day, with the place's map
    if (PL && PL.active()) { PL.renderResult(main, PH.items, PH.months, PH.districts); return; }
    if (PH.memories.length && PH.cls === 'all') {
      var mem = h('section', { class: 'dp-mem' }, [h('h2', { class: 'dp-h2', text: T('p.memories') })]);
      PH.memories.forEach(function (g) {
        var d = new Date(g.date + 'T12:00:00');
        mem.appendChild(h('div', { class: 'dp-mem-group' }, [
          h('span', { class: 'dp-label', text: P('p.years_ago', g.yearsAgo) + ' · ' + (isNaN(d.getTime()) ? g.date : d.toLocaleDateString(LOCALE, { day: '2-digit', month: 'long', year: 'numeric' })) }),
          h('div', { class: 'dp-mem-row' }, g.items.map(function (x) { return photoTile(x, rerenderBar); })),
        ]));
      });
      main.appendChild(mem);
    }
    if (!PH.items.length) { main.appendChild(h('div', { class: 'dp-empty', text: T(PH.q ? 'p.k.ph_none' : PH.cls !== 'all' ? 'p.wk_none_' + PH.cls : PH.media !== 'all' ? 'p.media_none_' + PH.media : PH.camera && has('photosFolder') ? 'p.photos_camera_none' : 'p.photos_none') })); return; }
    var groups = [];
    PH.items.forEach(function (x) {
      var k = monthKey(x.takenAt);
      if (!groups.length || groups[groups.length - 1].key !== k) groups.push({ key: k, items: [] });
      groups[groups.length - 1].items.push(x);
    });
    groups.forEach(function (g) {
      main.appendChild(h('h2', { class: 'dp-month' }, [h('span', { text: monthLabel(g.key) }), PH.months[g.key] ? h('span', { class: 'dp-meta', text: P('p.photos_n', PH.months[g.key]) }) : null,
        PH.select && B ? B.photoMonth(g.items, PH, rerender) : null]));
      main.appendChild(h('div', { class: 'dp-phs' }, g.items.map(function (x) { return photoTile(x, rerenderBar); })));
    });
    if (PH.next) main.appendChild(h('div', { class: 'dp-more-row' }, btn(T('p.more'), morePhotos)));
  }
  /** The next page of photos. */
  function morePhotos() {
    var main = $('dp-main');
    api('GET', 'photos', null, photoQuery({ limit: PHOTO_PAGE, before: PH.next })).then(function (r) {
      PH.items = PH.items.concat(r.items || []);
      PH.next = r.next;
      renderPhotos(main);
    }, fail);
  }
  /** Choosing changed: only the bar (the count, the buttons) is drawn again. */
  function rerenderBar() {
    var main = $('dp-main');
    var old = main.querySelector('.dp-ph-bar');
    if (!old) return;
    var bar = S.page === 'album' ? albumBar() : photoBar(null);
    main.replaceChild ? main.replaceChild(bar, old) : rerender();
  }

  // ── work photos apart (since 1.13.0, feature photoClasses) ──
  //
  // The chips "Alle | Privat | Arbeit | Prüfen (N)" (class= on photos and months, the counts of GET photos/classes), the
  // band "N Fotos zu prüfen – aufgenommen außerhalb von Firma und Zuhause", the yellow question mark and the blue bag on
  // the tiles; chosen photos that are all to be checked get "Arbeit" and "Privat" up front (with the AI's guess the phone
  // left), others "Zuordnung" (Ist ein Arbeitsfoto, Ist privat, Zum Prüfen markieren). Arbeit: into my work folder
  // (<year>/<month> below it while the setting says so) as a move job — the server ends the marks; Privat: a work photo
  // back to Bilder/Kamera-Uploads/<year>/<month>, the marks end (POST photos/review { review: false }). The snackbar
  // "N Fotos → Ziel" undoes it (the move jobs back, the marks as they were).

  function withClass(el, cls) { el.className += ' ' + cls; return el; }

  /** The photos chosen as items (with review and work). */
  function chosenItems() { var on = PH.chosen; return PH.items.filter(function (x) { return on[x.id]; }); }

  /** "KI: wahrscheinlich Arbeit · 72 % sicher" from the hints the phone left (none: ''). */
  function guessText(items) {
    var hints = items.map(function (x) { return x.review && x.review.hint; }).filter(function (v) { return typeof v === 'number'; });
    if (!hints.length) return '';
    var pct = Math.round(hints.reduce(function (a, b) { return a + b; }, 0) / hints.length);
    return pct >= 50 ? T('p.wk_guess_work', { pct: pct }) : T('p.wk_guess_private', { pct: 100 - pct });
  }

  function renderClasses(main) {
    var c = PH.counts || { work: 0, private: 0, review: 0 };
    var chips = h('div', { class: 'dp-chips dp-wk-chips', attrs: { role: 'tablist', 'aria-label': T('p.wk_filter') } },
      [['all', 'p.wk_all'], ['private', 'p.wk_private'], ['work', 'p.wk_work'], ['review', 'p.wk_review']].map(function (d) {
        var on = PH.cls === d[0];
        return h('button', { type: 'button', attrs: { role: 'tab', 'aria-selected': String(on), 'aria-pressed': String(on) }, on: { click: function () { PH.cls = d[0]; showPhotos(); } } },
          [h('span', { text: T(d[1]) }), d[0] === 'review' && c.review > 0 ? h('span', { class: 'dp-wk-cnt', text: String(c.review) }) : null]);
      }));
    main.appendChild(chips);
    // the band (since 1.18.0 only the chip's count — the overview has "N Fotos prüfen")
    if (c.review > 0 && !PH.select && PH.cls !== 'review' && !has('overview')) {
      main.appendChild(h('button', { type: 'button', class: 'dp-wk-band', on: { click: function () { PH.cls = 'review'; showPhotos(); } } },
        [h('span', { class: 'dp-ph-mk is-static' }, icon('help', 14)), h('span', { text: P('p.wk_band', c.review) })]));
    }
  }

  /** "Meine Dateien › Arbeit" — where work photos go (my settings), or ''. */
  function workLabel(wk) {
    var w = wk || PH.wk;
    if (!w || !w.folder) return '';
    var a = areaOf(w.folder.areaId);
    return [a ? a.label : ''].concat(String(w.folder.path || '').split('/').filter(Boolean)).join(' › ');
  }

  /** "Zuordnung" for chosen photos that are not all to be checked. */
  function assignMenu(items) {
    var work = items.every(function (x) { return x.work && !x.review; });
    var priv = items.every(function (x) { return !x.work && !x.review; });
    var review = items.every(function (x) { return !!x.review; });
    var rows = [];
    var item = function (ic, label, hint, fn, off, cls) {
      rows.push(h('button', { type: 'button', class: cls || '', disabled: !!off, on: { click: function () { closeDialog(); fn(); } } }, [icon(ic),
        h('span', { class: 'dp-menu-tx' }, [h('span', { text: label }), hint ? h('span', { class: 'dp-meta', text: hint }) : null])]));
    };
    var wl = workLabel();
    item('bag', T('p.wk_is_work'), work ? T('p.wk_already_work') : wl ? T('p.wk_is_work_hint', { target: wl }) : T('p.wk_no_folder'), function () { assignPhotos('work', items); }, work, 'is-work');
    item('home', T('p.wk_is_private'), priv ? T('p.wk_already_private') : T('p.wk_is_private_hint'), function () { assignPhotos('private', items); }, priv);
    item('help', T('p.wk_mark'), review ? T('p.wk_already_marked') : null, function () { assignPhotos('review', items); }, review, 'is-mark');
    dialog(P('p.chosen', items.length), [h('span', { class: 'dp-label', text: T('p.wk_assign') }), h('div', { class: 'dp-menu dp-wk-menu' }, rows)]);
  }

  function pad2(n) { return ('0' + n).slice(-2); }

  /** The folder `names` below folder `id` (made where missing) → its id. */
  function ensurePath(id, names) {
    if (!names.length) return Promise.resolve(id);
    var name = names[0];
    var find = function () {
      return api('GET', 'nodes/' + id + '/children', null, { dirs: 1, limit: 1000 }).then(function (r) {
        var lower = name.toLowerCase();
        return (r.items || []).filter(function (x) { return x.isDir && !x.encrypted && String(x.name).toLowerCase() === lower; })[0] || null;
      });
    };
    return find().then(function (got) {
      if (got) return got.id;
      return api('POST', 'nodes', { parentId: id, name: name }).then(function (r) { return r.node.id; }, function (e) {
        // made meanwhile (another tab, a phone): take that one
        if (e && e.code === 'exists') return find().then(function (g) { if (!g) throw e; return g.id; });
        throw e;
      });
    }).then(function (next) { return ensurePath(next, names.slice(1)); });
  }

  /** Move `items` below folder `top` — by the month they were taken (<year>/<month>) when `byMonth` → [jobs]. */
  function moveByMonth(items, top, byMonth) {
    var groups = {};
    var order = [];
    items.forEach(function (x) {
      var d = new Date(x.takenAt);
      var k = byMonth && !isNaN(d.getTime()) ? d.getFullYear() + '/' + pad2(d.getMonth() + 1) : '';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(x);
    });
    var out = [];
    var next = Promise.resolve();
    order.forEach(function (k) {
      next = next.then(function () { return ensurePath(top, k ? k.split('/') : []); }).then(function (target) {
        var ids = groups[k].filter(function (x) { return x.parentId !== target; }).map(function (x) { return x.id; });
        if (!ids.length) return null;
        return api('POST', 'ops', { op: 'move', ids: ids, target: target, onConflict: 'rename' }).then(function (r) {
          out.push(r.op);
          if (B && B.track) B.track(r.op);
        });
      });
    });
    return next.then(function () { return out; });
  }

  /** The marks of `before` ([{ id, review }]) as they were. */
  function marksBack(before) {
    var off = before.filter(function (b) { return !b.review; }).map(function (b) { return b.id; });
    var byHint = {};
    before.forEach(function (b) { if (b.review) { var k = b.review.hint == null ? 'null' : String(b.review.hint); (byHint[k] = byHint[k] || []).push(b.id); } });
    var calls = Object.keys(byHint).map(function (k) { return api('POST', 'photos/review', { ids: byHint[k], review: true, hint: k === 'null' ? null : Number(k) }); });
    if (off.length) calls.push(api('POST', 'photos/review', { ids: off, review: false }));
    return Promise.all(calls);
  }

  /** A job's end (its undo before the marks come back: a move out of the work folder ends them). */
  function jobEnd(id, n) {
    return api('GET', 'ops/' + encodeURIComponent(id)).then(function (r) {
      if (r.op.state !== 'running' || (n || 0) > 60) return r.op;
      return new Promise(function (res) { setTimeout(res, 500); }).then(function () { return jobEnd(id, (n || 0) + 1); });
    });
  }

  /** Arbeit | Privat | Prüfen for photo items `items`; the snackbar undoes it. */
  function assignPhotos(to, items) {
    if (!items.length) return;
    var wk = PH.wk || {};
    var before = items.map(function (x) { return { id: x.id, review: x.review || null }; });
    var ids = items.map(function (x) { return x.id; });
    var target = '';
    var run;
    if (to === 'work') {
      if (!wk.workFolder || !wk.folder) { toast(T('p.wk_no_folder'), 'error'); showSettings(); return; }
      target = workLabel(wk);
      run = moveByMonth(items.filter(function (x) { return !x.work; }), wk.folder.id, wk.workSubfolders !== false)
        // marked ones already in the work folder: only the mark ends
        .then(function (jobs) { return api('POST', 'photos/review', { ids: ids, review: false }).then(function () { return jobs; }); });
    } else if (to === 'private') {
      target = T('p.wk_private_target');
      var away = items.filter(function (x) { return x.work; });
      run = (away.length ? api('POST', 'photos/camera').then(function (r) { return moveByMonth(away, r.folder.id, true); }) : Promise.resolve([]))
        .then(function (jobs) { return api('POST', 'photos/review', { ids: ids, review: false }).then(function () { return jobs; }); });
    } else {
      run = api('POST', 'photos/review', { ids: ids, review: true }).then(function () { return []; });
    }
    run.then(function (jobs) {
      PH.select = false;
      PH.chosen = {};
      var text = to === 'review' ? P('p.wk_done_mark', items.length) : P('p.wk_done', items.length, { target: target });
      var undo = function () {
        Promise.all(jobs.map(function (op) { return jobEnd(op.id).then(function () { return api('POST', 'ops/' + encodeURIComponent(op.id) + '/undo'); }).then(function (r) { return jobEnd(r.op.id); }); }))
          .then(function () { return marksBack(before); })
          .then(function () { if (S.page === 'photos') showPhotos(true); }, fail);
      };
      if (B && B.snack) B.snack(text, undo); else toast(text);
      if (S.page === 'photos') showPhotos(true);
    }, fail);
  }

  /** "Arbeitsfotos nach": a folder I write to (not the camera uploads or above them) → PUT photos/settings. */
  function workFolderDialog(wk, then) {
    var start = wk && wk.folder ? { areaId: wk.folder.areaId, id: wk.folder.id } : null;
    var areasW = S.areas.filter(function (a) { return !a.archived && (a.role === 'write' || a.role === 'manage'); });
    var mine = areaOf('mine:' + (S.me && S.me.id)) || areasW[0];
    var cur = { areaId: null, id: null };
    var picker = h('div', { class: 'dp-picker', attrs: { role: 'list' } });
    var where = h('p', { class: 'dp-hint' });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var areaSel = h('select', { class: 'dp-input', attrs: { 'aria-label': T('p.area') }, on: { change: function (ev) { var a = areaOf(ev.target.value); go(a.id, a.rootId); } } },
      areasW.map(function (a) { return h('option', { value: a.id, text: a.label }); }));
    var go = function (areaId, id) {
      cur.areaId = areaId;
      cur.id = id;
      err.textContent = '';
      areaSel.value = areaId;
      Promise.all([api('GET', 'nodes/' + id), api('GET', 'nodes/' + id + '/children', null, { dirs: 1, limit: 1000 })]).then(function (r) {
        clear(picker);
        var node = r[0].node;
        where.textContent = T('p.wk_folder_here', { path: [areaOf(areaId).label].concat(node.crumbs.slice(1).map(function (c) { return c.name; })).concat(node.parentId != null ? [node.name] : []).join(' › ') });
        if (node.parentId != null) picker.appendChild(h('button', { type: 'button', on: { click: function () { go(areaId, node.parentId); } } }, [icon('up'), h('span', { text: T('p.up') })]));
        (r[1].items || []).filter(function (x) { return x.isDir && !x.encrypted; }).forEach(function (x) {
          picker.appendChild(h('button', { type: 'button', attrs: { role: 'listitem' }, on: { click: function () { go(areaId, x.id); } } }, [icon('folder'), h('span', { text: x.name })]));
        });
        if (!picker.firstChild) picker.appendChild(h('p', { class: 'dp-hint', text: T('p.no_folders'), attrs: { style: 'padding:12px' } }));
      }, function (e) { err.textContent = errText(e); });
    };
    var save = function (body) {
      return api('PUT', 'photos/settings', body).then(function (r) { closeDialog(); PH.wk = r; toast(T('p.wk_saved')); if (then) then(r); }, function (e) {
        err.textContent = e && e.extra && e.extra.reason ? T('p.wk_why_' + e.extra.reason) : errText(e);
      });
    };
    dialog(T('p.wk_folder_title'), [
      h('p', { class: 'dp-hint', text: T('p.wk_folder_text') }),
      h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.area') }), areaSel]), where, picker,
      h('div', { class: 'dp-actions', attrs: { style: 'justify-content:flex-start' } }, [btn(T('p.wk_new_folder'), function () {
        if (!cur.id) return;
        api('POST', 'nodes', { parentId: cur.id, name: T('p.wk_new_name'), rename: true }).then(function (r) { go(cur.areaId, r.node.id); }, function (e) { err.textContent = errText(e); });
      }, { small: true, icon: 'folderPlus' })]),
      err,
      h('div', { class: 'dp-actions' }, [
        wk && wk.workFolder ? btn(T('p.wk_folder_none'), function () { save({ workFolder: null }); }, { danger: true }) : null,
        btn(T('p.cancel'), closeDialog),
        btn(T('p.wk_folder_take'), function () { if (cur.id) save({ workFolder: cur.id }); }, { primary: true }),
      ]),
    ], { wide: true });
    if (start && areaOf(start.areaId)) go(start.areaId, start.id);
    else if (mine) go(mine.id, mine.rootId);
  }

  /** The section "Fotos" of the Drive settings: where work photos go, by month, never in memories and on the frame. */
  function workSettingsSection(main) {
    var box = h('div', { class: 'dp-set-card' }, [setRow(T('p.loading'), null, null, { cls: 'is-note' })]);
    main.appendChild(h('section', { class: 'dp-set-sec' }, [h('h2', { class: 'dp-set-lab', text: T('p.wk_section') }), box]));
    var draw = function (wk) {
      clear(box);
      var put = function (body) { api('PUT', 'photos/settings', body).then(function (r) { PH.wk = r; draw(r); }, function (e) { fail(e); draw(wk); }); };
      var label = workLabel(wk);
      var sub = (label || T('p.wk_work')) + ' › ' + new Date().getFullYear() + ' › ' + pad2(new Date().getMonth() + 1);
      add(box, [
        setRow(T('p.wk_private_title'), T('p.wk_private_path'), null),
        setRow(T('p.wk_folder_row'), label || T('p.wk_folder_unset'), btn(T(wk.workFolder ? 'p.wk_change' : 'p.wk_choose'), function () { workFolderDialog(wk, draw); }, { small: true, icon: 'bag' })),
        setRow(T('p.wk_subfolders'), sub, setSwitch(wk.workSubfolders, T('p.wk_subfolders'), function (on) { put({ workSubfolders: on }); }), { label: true }),
        setRow(T('p.wk_memories'), T('p.wk_memories_hint'), setSwitch(!wk.workInMemories, T('p.wk_memories'), function (on) { put({ workInMemories: !on }); }), { label: true }),
        setRow(T('p.wk_team_note'), null, null, { cls: 'is-note' }),
      ]);
    };
    api('GET', 'photos/settings').then(function (r) { PH.wk = r; draw(r); }, function () { clear(box); box.appendChild(setRow(T('err.generic', { code: '' }), null, null, { cls: 'is-note' })); });
  }

  // ── albums (since 1.7.0) ─────────────────────────────────

  function albumAreas() { return S.areas.filter(function (a) { return !a.archived && (a.role === 'write' || a.role === 'manage'); }); }

  /** "Zum Album hinzufügen": the albums I may change, or a new one. */
  function addToAlbum(ids) {
    if (!ids.length) return;
    api('GET', 'albums').then(function (r) {
      var list = (r.albums || []).filter(function (a) { return a.canEdit; });
      var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
      var put = function (id) {
        return api('POST', 'albums/' + id + '/items', { ids: ids }).then(function (x) {
          closeDialog();
          PH.select = false; PH.chosen = {};
          rerender();
          toast(P('p.album_added', ids.length, { album: x.album.name }));
        }, function (e) { err.textContent = errText(e); });
      };
      var input = h('input', { class: 'dp-input', type: 'text', placeholder: T('p.album_new_name'), attrs: { maxlength: '100', 'aria-label': T('p.album_new_name') } });
      var picker = h('div', { class: 'dp-picker', attrs: { role: 'list' } }, list.map(function (a) {
        return h('button', { type: 'button', attrs: { role: 'listitem' }, on: { click: function () { put(a.id); } } }, [icon('album'), h('span', { text: a.name + ' · ' + P('p.photos_n', a.count) })]);
      }));
      dialog(P('p.album_add_title', ids.length), [list.length ? picker : h('p', { class: 'dp-hint', text: T('p.albums_none') }),
        h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.album_new') }), input]), err,
        h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.album_create_add'), function () {
          var name = input.value.trim();
          if (!name) { err.textContent = T('err.invalid'); return; }
          api('POST', 'albums', { name: name }).then(function (x) { put(x.album.id); }, function (e) { err.textContent = errText(e); });
        }, { primary: true })])]);
    }, fail);
  }

  function showAlbums() {
    var main = startPage('albums');
    api('GET', 'albums').then(function (r) {
      if (S.page !== 'albums') return;
      clear(main);
      var writable = albumAreas();
      main.appendChild(h('div', { class: 'dp-ph-bar' }, [h('p', { class: 'dp-hint dp-ph-grow', text: T('p.albums_hint') }),
        writable.length ? btn(T('p.album_new'), newAlbum, { primary: true, icon: 'plus' }) : null]));
      var list = r.albums || [];
      if (!list.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.albums_none') })); return; }
      main.appendChild(h('div', { class: 'dp-grid' }, list.map(function (a) {
        var area = areaOf(a.areaId);
        return h('div', { class: 'dp-card', attrs: { role: 'listitem' } }, [
          h('button', { type: 'button', class: 'dp-open', on: { click: function () { openAlbum(a.id); } }, attrs: { 'aria-label': a.name } }, [
            h('div', { class: 'dp-thumb dp-thumb-tall' }, a.coverUrl ? h('img', { attrs: { src: a.coverUrl, alt: '', loading: 'lazy' } }) : icon('album', 34)),
            h('div', { class: 'dp-card-tx' }, [
              h('span', { class: 'dp-name', text: a.name, attrs: { title: a.name } }),
              h('span', { class: 'dp-meta', text: P('p.photos_n', a.count) + (area ? ' · ' + area.label : '') }),
              a.frame ? h('span', { class: 'dp-frame-badge' }, [icon('frame', 12), h('span', { text: T('p.frame_on') })]) : null,
              a.household ? h('span', { class: 'dp-frame-badge' }, [icon('frame', 12), h('span', { text: T('p.household_on') })]) : null,
            ]),
          ]),
        ]);
      })));
    }, fail);
  }

  function newAlbum() {
    var writable = albumAreas();
    var input = h('input', { class: 'dp-input', type: 'text', attrs: { maxlength: '100', 'aria-label': T('p.name') } });
    var mine = 'mine:' + (S.me && S.me.id);
    var sel = h('select', { class: 'dp-input', attrs: { 'aria-label': T('p.area') } }, writable.map(function (a) { return h('option', { value: a.id, text: a.label, selected: a.id === mine }); }));
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    dialog(T('p.album_new'), [h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.name') }), input]),
      h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.area') }), sel]),
      h('p', { class: 'dp-hint', text: T('p.album_area_hint') }), err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.create'), function () {
        var name = input.value.trim();
        if (!name) { err.textContent = T('err.invalid'); return; }
        api('POST', 'albums', { name: name, areaId: sel.value }).then(function (r) { closeDialog(); openAlbum(r.album.id); }, function (e) { err.textContent = errText(e); });
      }, { primary: true })])]);
    input.focus();
  }

  function openAlbum(id, keep) {
    if (!keep) { PH.select = false; PH.chosen = {}; }
    var main = startPage('album');
    api('GET', 'albums/' + id, null, { limit: PHOTO_PAGE }).then(function (r) {
      if (S.page !== 'album') return;
      S.album = r.album;
      PH.items = r.items || [];
      PH.next = r.next;
      renderCrumbs();
      renderAlbum(main);
    }, function (e) { fail(e); showAlbums(); });
  }

  function albumBar() {
    var a = S.album;
    return photoBar(function (count) {
      return h('span', { class: 'dp-actions' }, [
        btn(T('p.album_cover'), function () {
          api('PATCH', 'albums/' + a.id, { coverId: chosenIds()[0] }).then(function () { toast(T('p.album_cover_set')); openAlbum(a.id); }, fail);
        }, { disabled: count !== 1 }),
        btn(T('p.album_remove'), function () {
          var ids = chosenIds();
          api('DELETE', 'albums/' + a.id + '/items', { ids: ids }).then(function () { toast(P('p.album_removed', ids.length)); openAlbum(a.id); }, fail);
        }, { danger: true, disabled: !count }),
      ]);
    });
  }

  function renderAlbum(main) {
    var a = S.album;
    clear(main);
    var area = areaOf(a.areaId);
    main.appendChild(h('div', { class: 'dp-album-head' }, [
      h('div', { class: 'dp-album-tx' }, [h('h2', { class: 'dp-h2', text: a.name }), h('span', { class: 'dp-meta', text: P('p.photos_n', a.count) + (area ? ' · ' + area.label : '') }),
        a.frame ? h('span', { class: 'dp-frame-badge' }, [icon('frame', 12), h('span', { text: T('p.frame_on') })]) : null,
        a.household ? h('span', { class: 'dp-frame-badge' }, [icon('frame', 12), h('span', { text: T('p.household_on') })]) : null]),
      h('div', { class: 'dp-actions' }, [
        a.canFrame ? btn(a.frame ? T('p.frame_stop') : T('p.frame_start'), function () { setFrame(a, !a.frame); }, { icon: 'frame' }) : null,
        a.canHousehold ? btn(a.household ? T('p.household_stop') : T('p.household_start'), function () { setHousehold(a, !a.household); }, { icon: 'frame' }) : null,
        a.canEdit ? btn(T('p.rename'), function () { askName(T('p.rename'), a.name, T('p.save'), function (name) { return api('PATCH', 'albums/' + a.id, { name: name }).then(function () { openAlbum(a.id); }); }); }, { icon: 'edit' }) : null,
        a.canEdit ? btn(T('p.album_delete'), function () {
          confirmDialog(T('p.album_delete'), T('p.album_delete_text', { name: a.name }), T('p.album_delete'), function () {
            return api('DELETE', 'albums/' + a.id).then(function () { toast(T('p.album_deleted', { name: a.name })); showAlbums(); });
          }, true);
        }, { danger: true, icon: 'trash' }) : null,
      ]),
    ]));
    if (a.canEdit) main.appendChild(albumBar());
    if (!PH.items.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.album_empty') })); return; }
    main.appendChild(h('div', { class: 'dp-phs' }, PH.items.map(function (x) { return photoTile(x, rerenderBar); })));
    if (PH.next) main.appendChild(h('div', { class: 'dp-more-row' }, btn(T('p.more'), function () {
      api('GET', 'albums/' + a.id, null, { limit: PHOTO_PAGE, before: PH.next }).then(function (r) {
        PH.items = PH.items.concat(r.items || []);
        PH.next = r.next;
        renderAlbum(main);
      }, fail);
    })));
  }

  /** The photo frame of the wall tablet on or off (asks first: everyone in front of the tablet sees the photos). */
  function setFrame(a, on) {
    var go = function () { return api('PATCH', 'albums/' + a.id, { frame: on }).then(function () { toast(T(on ? 'p.frame_started' : 'p.frame_stopped')); openAlbum(a.id); }); };
    if (!on) { go().catch(fail); return; }
    confirmDialog(T('p.frame_start'), T('p.frame_text'), T('p.frame_start'), go);
  }

  /** 1.34.0: a family album on the TV without signing in (household devices) — shared and taken back like the frame. */
  function setHousehold(a, on) {
    var go = function () { return api('PATCH', 'albums/' + a.id, { household: on }).then(function () { toast(T(on ? 'p.household_started' : 'p.household_stopped')); openAlbum(a.id); }); };
    if (!on) { go().catch(fail); return; }
    confirmDialog(T('p.household_start'), T('p.household_text'), T('p.household_start'), go);
  }

  // ── storage (since 1.7.0) ────────────────────────────────

  var ST = { all: false, keep: {} };

  function showStorage(all) {
    if (all !== undefined) ST.all = !!(all && S.admin);
    var main = startPage('storage');
    api('GET', 'storage', null, { all: ST.all ? 1 : null }).then(function (r) {
      if (S.page !== 'storage') return;
      clear(main);
      ST.keep = {};
      renderStorage(main, r);
    }, fail);
  }

  function renderStorage(main, r) {
    if (S.admin) {
      main.appendChild(h('div', { class: 'dp-chips', attrs: { style: 'margin-bottom:14px' } }, [
        h('button', { type: 'button', text: T('p.storage_mine'), attrs: { 'aria-pressed': String(!ST.all) }, on: { click: function () { showStorage(false); } } }),
        h('button', { type: 'button', text: T('p.storage_all'), attrs: { 'aria-pressed': String(ST.all) }, on: { click: function () { showStorage(true); } } }),
      ]));
    }
    var tot = r.total || {};
    main.appendChild(h('div', { class: 'dp-st-sum' }, [
      stat(T('p.st_files'), fmtSize(tot.bytes), P('p.files_n', tot.files || 0)),
      stat(T('p.st_versions'), fmtSize(tot.versionsBytes), null),
      stat(T('p.st_trash'), fmtSize(tot.trashBytes), null),
      r.limit && r.limit.maxBytes ? stat(T('p.st_limit'), fmtSize(r.limit.maxBytes), null) : null,
    ]));
    // per area
    var max = Math.max.apply(null, [1].concat((r.areas || []).map(function (a) { return a.bytes + a.versionsBytes + a.trashBytes; })));
    var areasBox = h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.st_areas') })]);
    (r.areas || []).forEach(function (a) {
      var all3 = a.bytes + a.versionsBytes + a.trashBytes;
      var w = function (n) { return (Math.round((n / (a.quota || max)) * 1000) / 10) + '%'; };
      areasBox.appendChild(h('div', { class: 'dp-st-area' }, [
        h('div', { class: 'dp-st-row' }, [h('span', { class: 'dp-name', text: a.label }), h('span', { class: 'dp-num', text: a.quota ? T('p.used_of', { used: fmtSize(all3), quota: fmtSize(a.quota) }) : fmtSize(all3) })]),
        h('div', { class: 'dp-st-bar', attrs: { role: 'img', 'aria-label': T('p.st_bar', { files: fmtSize(a.bytes), versions: fmtSize(a.versionsBytes), trash: fmtSize(a.trashBytes) }) } }, [
          h('span', { class: 'is-files', attrs: { style: 'width:' + w(a.bytes) } }), h('span', { class: 'is-versions', attrs: { style: 'width:' + w(a.versionsBytes) } }),
          h('span', { class: 'is-trash', attrs: { style: 'width:' + w(a.trashBytes) } })]),
        h('div', { class: 'dp-st-row' }, [h('span', { class: 'dp-meta', text: [P('p.files_n', a.files), T('p.st_versions') + ' ' + fmtSize(a.versionsBytes), T('p.st_trash') + ' ' + fmtSize(a.trashBytes)].join(' · ') }),
          a.canPrune && a.versionsBytes > 0 ? btn(T('p.prune'), function () { prune(a); }, { small: true, icon: 'history' }) : null]),
      ]));
    });
    main.appendChild(areasBox);
    if (r.people && r.people.length) {
      main.appendChild(h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.st_people') }),
        h('table', { class: 'dp-table' }, [h('tbody', null, r.people.map(function (p) {
          return h('tr', null, [h('td', { text: p.name || String(p.user) }), h('td', { class: 'dp-num', text: P('p.files_n', p.files) }), h('td', { class: 'dp-num dp-right', text: fmtSize(p.bytes) })]);
        }))])]));
    }
    if (r.largest && r.largest.length) {
      main.appendChild(h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.st_largest') }),
        h('div', { class: 'dp-list' }, r.largest.map(function (f) { return fileRow(f, [f.canDelete ? btn(T('p.to_trash'), function () { trashOne(f); }, { small: true, danger: true }) : null]); }))]));
    }
    main.appendChild(dupSection(r.duplicates || []));
  }

  function stat(label, value, sub) {
    return h('div', { class: 'dp-st-stat' }, [h('span', { class: 'dp-label', text: label }), h('b', { text: value }), sub ? h('span', { class: 'dp-meta', text: sub }) : null]);
  }

  /** A file of the overview: its name, where it is, its size — a click shows it in its folder (when I read the area). */
  function fileRow(f, extra) {
    var a = areaOf(f.areaId);
    var where = (a ? a.label : f.areaId) + (f.path && f.path.indexOf('/') > 0 ? ' › ' + f.path.split('/').slice(0, -1).join(' › ') : '');
    return h('div', { class: 'dp-row dp-st-file' }, [
      h('button', { type: 'button', class: 'dp-open', disabled: !a, on: { click: function () { if (a) openTarget(f.id, null); } } }, [
        h('span', { class: 'dp-ic' }, icon('file')),
        h('span', { class: 'dp-st-tx' }, [h('span', { class: 'dp-name', text: f.name, attrs: { title: f.path } }), h('span', { class: 'dp-meta', text: where + ' · ' + fmtDate(f.updatedAt) })]),
      ]),
      h('span', { class: 'dp-num dp-right', text: fmtSize(f.size) }),
      h('span', { class: 'dp-actions' }, extra),
    ]);
  }

  function trashOne(f) {
    confirmDialog(T('p.to_trash'), T('p.to_trash_file', { name: f.name, days: (S.meSettings && S.meSettings.trashDays) || 30 }), T('p.to_trash'), function () {
      return api('DELETE', 'nodes/' + f.id).then(function () { toast(T('p.trashed', { name: f.name })); showStorage(); });
    }, true);
  }

  /** Duplicates: in each group the oldest is kept, the rest marked "Löschen" — changeable; one button for all. */
  function dupSection(groups) {
    var sec = h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.st_dups') })]);
    if (!groups.length) { sec.appendChild(h('p', { class: 'dp-hint', text: T('p.st_dups_none') })); return sec; }
    var drop = {};
    var go = btn('', function () {
      var ids = Object.keys(drop).filter(function (k) { return drop[k]; });
      if (!ids.length) return;
      confirmDialog(T('p.dups_trash_title'), P('p.dups_trash_text', ids.length, { days: (S.meSettings && S.meSettings.trashDays) || 30 }), T('p.to_trash'), function () {
        var n = 0;
        return ids.reduce(function (p, id) { return p.then(function () { return api('DELETE', 'nodes/' + id).then(function () { n++; }); }); }, Promise.resolve()).then(function () {
          toast(P('p.dups_trashed', n));
          loadStorage();
          showStorage();
        });
      }, true);
    }, { danger: true, icon: 'trash' });
    var label = go.querySelector('span');
    var count = function () {
      var n = Object.keys(drop).filter(function (k) { return drop[k]; }).length;
      label.textContent = P('p.dups_trash', n);
      go.disabled = !n;
    };
    groups.forEach(function (g) {
      var box = h('div', { class: 'dp-dup' }, [h('div', { class: 'dp-st-row' }, [h('b', { text: P('p.dup_title', g.count, { size: fmtSize(g.size) }) }), h('span', { class: 'dp-meta', text: T('p.dup_wasted', { size: fmtSize(g.wasted) }) })])]);
      g.items.forEach(function (f, i) {
        if (i > 0 && f.canDelete) drop[f.id] = true;
        var sel = h('select', { class: 'dp-input dp-btn-sm', disabled: !f.canDelete, attrs: { 'aria-label': T('p.dup_choice', { name: f.name }) }, on: { change: function (ev) { drop[f.id] = ev.target.value === 'drop'; count(); } } }, [
          h('option', { value: 'keep', text: T('p.dup_keep'), selected: !drop[f.id] }), h('option', { value: 'drop', text: T('p.dup_drop'), selected: !!drop[f.id] })]);
        sel.style.width = 'auto';
        box.appendChild(fileRow(f, [sel]));
      });
      sec.appendChild(box);
    });
    sec.appendChild(h('div', { class: 'dp-actions', attrs: { style: 'margin-top:12px' } }, [go]));
    count();
    return sec;
  }

  /** "Alte Versionen aufräumen": every file of the area keeps its newest `keep` versions. */
  function prune(a) {
    var input = h('input', { class: 'dp-input', type: 'number', value: '3', attrs: { min: '0', max: '500', 'aria-label': T('p.prune_keep') } });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    dialog(T('p.prune_title', { area: a.label }), [h('p', { class: 'dp-hint', text: T('p.prune_text', { size: fmtSize(a.versionsBytes) }) }),
      h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.prune_keep') }), input]), err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.prune'), function () {
        var keep = Number(input.value);
        if (!(keep >= 0 && keep <= 500 && Math.floor(keep) === keep)) { err.textContent = T('err.invalid'); return; }
        api('POST', 'storage/versions/prune', { areaId: a.id, keep: keep }).then(function (r) {
          closeDialog();
          toast(P('p.pruned', r.removed, { size: fmtSize(r.freedBytes) }));
          showStorage();
        }, function (e) { err.textContent = errText(e); });
      }, { danger: true })])]);
  }

  // ── time travel (since 1.7.0) ────────────────────────────

  /** "YYYY-MM-DDTHH:MM" of a time in the browser's zone (a datetime-local field). */
  function localInput(ms) {
    var d = new Date(ms);
    var p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /** "Zeitreise": a time, the preview of what changes, then the run — its result can be undone. */
  function timeTravel(folder) {
    if (!folder) return;
    var input = h('input', { class: 'dp-input', type: 'datetime-local', value: localInput(Date.now() - 86400000), attrs: { 'aria-label': T('p.tt_when') } });
    var out = h('div', { class: 'dp-tt' });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var run = btn(T('p.tt_run'), function () { go(); }, { primary: true, disabled: true });
    var plan = null;
    var at = function () { var d = new Date(input.value); return isNaN(d.getTime()) ? null : d.toISOString(); };
    var look = function () {
      err.textContent = '';
      clear(out);
      run.disabled = true;
      plan = null;
      var when = at();
      if (!when) return;
      out.appendChild(h('p', { class: 'dp-hint', text: T('p.loading') }));
      api('GET', 'nodes/' + folder.id + '/timetravel', null, { at: when }).then(function (r) {
        if (at() !== when) return;
        plan = r;
        clear(out);
        var total = r.restore + r.revert + r.trash + r.move;
        if (r.limited) out.appendChild(h('div', { class: 'dp-note is-warn' }, [icon('info'), h('span', { text: T('p.tt_limited', { date: fmtDate(r.historySince) }) })]));
        if (r.lost) out.appendChild(h('div', { class: 'dp-note is-warn' }, [icon('info'), h('span', { text: P('p.tt_lost', r.lost, { days: (S.meSettings && S.meSettings.versionsDays) || 30 }) })]));
        if (!total) { out.appendChild(h('p', { class: 'dp-hint', text: T('p.tt_nothing') })); return; }
        out.appendChild(h('ul', { class: 'dp-tt-list' }, [
          r.restore ? h('li', { text: P('p.tt_restore', r.restore) }) : null, r.revert ? h('li', { text: P('p.tt_revert', r.revert) }) : null,
          r.move ? h('li', { text: P('p.tt_move', r.move) }) : null, r.trash ? h('li', { class: r.forGood ? 'dp-err' : null, text: (r.forGood ? P('p.tt_purge', r.trash) : P('p.tt_trash', r.trash)) }) : null]));
        if (r.sample && r.sample.length) {
          out.appendChild(h('div', { attrs: { style: 'overflow-x:auto' } }, h('table', { class: 'dp-table' }, [h('tbody', null, r.sample.map(function (x) {
            return h('tr', null, [h('td', { text: T('p.tt_op_' + x.op) }), h('td', { text: x.path || x.name })]);
          }))])));
        }
        if (r.ops > r.max) { out.appendChild(h('p', { class: 'dp-err', text: T('p.tt_too_many', { max: r.max }) })); return; }
        out.appendChild(h('p', { class: 'dp-hint', text: T(r.forGood && r.trash ? 'p.tt_safe_vault' : 'p.tt_safe') }));
        run.disabled = false;
      }, function (e) { clear(out); err.textContent = errText(e); });
    };
    var go = function () {
      if (!plan) return;
      run.disabled = true;
      api('POST', 'nodes/' + folder.id + '/timetravel', { at: plan.at }).then(function (r) {
        closeDialog();
        reload();
        loadStorage();
        ttDone(folder, r);
      }, function (e) { run.disabled = false; err.textContent = errText(e); });
    };
    input.addEventListener('change', look);
    // in a vault (1.37.0) what is new since goes for good — no trash there
    dialog(T('p.tt_title', { name: folder.name || (areaOf(S.areaId) || {}).label || '' }), [h('p', { class: 'dp-hint', text: T(folder.encrypted ? 'p.tt_hint_vault' : 'p.tt_hint') }),
      h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.tt_when') }), input]), out, err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), run])], { wide: true });
    look();
  }

  /** The result of a time travel, with "Rückgängig machen" (a time travel to the moment before it). */
  function ttDone(folder, r) {
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    dialog(T('p.tt_done'), [h('ul', { class: 'dp-tt-list' }, [
      h('li', { text: P('p.tt_restore', r.restored) }), h('li', { text: P('p.tt_revert', r.reverted) }), h('li', { text: P('p.tt_move', r.moved) }), h('li', { text: (folder.encrypted ? P('p.tt_purge', r.trashed) : P('p.tt_trash', r.trashed)) }),
      r.failed ? h('li', { class: 'dp-err', text: P('p.tt_failed', r.failed) }) : null]), err,
      h('div', { class: 'dp-actions' }, [btn(T('p.tt_undo'), function () {
        api('POST', 'nodes/' + folder.id + '/timetravel', { at: r.before }).then(function () { closeDialog(); reload(); loadStorage(); toast(T('p.tt_undone')); }, function (e) { err.textContent = errText(e); });
      }, { icon: 'restore' }), btn(T('p.close'), closeDialog, { primary: true })])]);
  }

  // ── the Drive settings (since 1.11.0) ────────────────────
  //
  // A page of its own (the gear of the menu): Sicherung (the devices that back up folders), Tresore (lock after … without
  // use, lock when the tab is left, the safety number of this browser, the vaults it is approved for), KI für Dokumente
  // (per area — PATCH areas/<id> { docAi }, where I write), Ansicht (order, tiles or list, the photos' start),
  // Benachrichtigungen (where GateControl sets them). What is not the server's lasts while the tab is open.

  var LOCK_MINUTES = [1, 3, 5, 15, 0];

  function showSettings() {
    var main = startPage('settings');
    renderSettings(main);
  }

  function setRow(title, hint, control, o) {
    var x = o || {};
    var tx = h('span', { class: 'dp-set-tx' }, [h('span', { class: 'dp-set-t', text: title }), hint ? h('span', { class: 'dp-meta dp-wrap', text: hint }) : null]);
    return h(x.label ? 'label' : 'div', { class: 'dp-set-row' + (x.cls ? ' ' + x.cls : '') }, [tx, control || null]);
  }
  function setSwitch(on, label, onChange) {
    return h('input', { type: 'checkbox', class: 'dp-sw', checked: !!on, attrs: { role: 'switch', 'aria-label': label }, on: { change: function (ev) { onChange(!!ev.target.checked); } } });
  }
  function setSection(title, rows) {
    return h('section', { class: 'dp-set-sec' }, [h('h2', { class: 'dp-set-lab', text: title }), h('div', { class: 'dp-set-card' }, rows)]);
  }

  function renderSettings(main) {
    if (S.page !== 'settings') return;
    clear(main);
    main.appendChild(h('p', { class: 'dp-hint', text: T('p.st_intro'), attrs: { style: 'margin-bottom:4px' } }));
    // Sicherung: the PCs and phones that back up folders (their own settings are in the apps)
    main.appendChild(setSection(T('p.st_backup'), [
      setRow(T('p.st_backup_folders'), T('p.st_backup_folders_hint'), btn(T('p.open'), showDevices, { small: true, icon: 'device' })),
    ]));
    // Tresore
    if (V) {
      var p = S.prefs;
      var lockSel = h('select', { class: 'dp-input dp-btn-sm', attrs: { 'aria-label': T('p.st_lock_after') }, on: { change: function (ev) { p.lockMinutes = Number(ev.target.value) || 0; V.touch(); renderSettings(main); } } },
        LOCK_MINUTES.map(function (m) { return h('option', { value: String(m), text: m ? P('p.st_lock_min', m) : T('p.st_lock_never'), selected: m === p.lockMinutes }); }));
      lockSel.style.width = 'auto';
      var number = h('span', { class: 'dp-safety-sm' });
      var approvedFor = h('span', { class: 'dp-meta dp-wrap' });
      var rows = [
        setRow(T('p.st_lock_after'), T('p.st_lock_after_hint'), lockSel),
        setRow(T('p.st_lock_hidden'), T('p.st_lock_hidden_hint'), setSwitch(p.lockHidden, T('p.st_lock_hidden'), function (on) { p.lockHidden = on; }), { label: true }),
        setRow(T('p.st_lock_close'), T('p.st_no_hello'), null, { cls: 'is-note' }),
        setRow(T('p.v.number_title'), T('p.st_number_hint'), number),
        h('div', { class: 'dp-set-row' }, [h('span', { class: 'dp-set-tx' }, [h('span', { class: 'dp-set-t', text: T('p.st_approved_for') }), approvedFor]),
          V.anyOpen() ? btn(T('p.v.lock_now'), function () { V.lockAll('manual'); renderSettings(main); }, { small: true, icon: 'lock' }) : null]),
      ];
      main.appendChild(setSection(T('p.group_vaults'), rows));
      V.deviceInfo().then(function (d) {
        if (!d.supported) { number.textContent = '—'; approvedFor.textContent = T('p.v.unsupported_text'); return; }
        number.textContent = d.number || '—';
        approvedFor.textContent = d.vaults.length ? d.vaults.join(', ') : T('p.st_approved_none');
      }, function () { number.textContent = '—'; });
    }
    // Fotos (since 1.13.0): where work photos go
    if (has('photoClasses')) workSettingsSection(main);
    // Orte und Personen (since 1.16.0)
    if (PL) PL.settingsSection(main);
    // KI für Dokumente: per area where I write
    var aiRows = [];
    if (has('docAi')) {
      S.areas.filter(function (a) { return !a.archived && (a.role === 'write' || a.role === 'manage') && typeof a.docAi === 'boolean'; }).forEach(function (a) {
        aiRows.push(setRow(a.label, T(a.kind === 'mine' ? 'p.st_ai_mine' : 'p.st_ai_shared'), setSwitch(a.docAi, a.label, function () { toggleAi(a); }), { label: true }));
      });
      if (!aiRows.length) aiRows.push(setRow(T('p.st_ai_none'), null, null, { cls: 'is-note' }));
      // new deadlines into the family calendar on their own (since 1.14.0, deadlineCalendar) — since 1.17.0 „Fristen aus
      // <Bereich>“ with the choice of the target (the family calendar or one of Mail, deadlineMailCalendar), else the switch
      S.areas.filter(function (a) { return !a.archived && (a.role === 'write' || a.role === 'manage') && typeof a.deadlinesToCalendar === 'boolean' && a.docAi === true; }).forEach(function (a) {
        if (K && has('deadlineMailCalendar')) { aiRows.push(K.targetRow(a, setRow, function () { renderSettings(main); })); return; }
        var title = T('p.k.st_from', { area: a.label });
        aiRows.push(setRow(title, T('p.k.st_from_hint_family'), setSwitch(a.deadlinesToCalendar, title, function (on) {
          api('PATCH', 'areas/' + encodeURIComponent(a.id), { deadlinesToCalendar: on }).then(function (r) { a.deadlinesToCalendar = !!(r.area && r.area.deadlinesToCalendar); a.deadlinesTarget = (r.area && r.area.deadlinesTarget) || null; renderSettings(main); }, function (e) { fail(e); renderSettings(main); });
        }), { label: true }));
      });
    } else aiRows.push(setRow(T('p.st_ai_off'), null, null, { cls: 'is-note' }));
    aiRows.push(setRow(T('p.st_ai_vaults'), null, null, { cls: 'is-note' }));
    main.appendChild(setSection(T('p.st_ai'), aiRows));
    // Ansicht
    var layout = h('div', { class: 'dp-seg dp-seg-sm', attrs: { role: 'group', 'aria-label': T('p.st_layout') } }, [['grid', 'p.view_grid'], ['list', 'p.view_list']].map(function (o) {
      return h('button', { type: 'button', text: T(o[1]), attrs: { 'aria-pressed': String(S.view === o[0]) }, on: { click: function () { S.view = o[0]; renderSettings(main); } } });
    }));
    var viewRows = [setRow(T('p.st_sort'), null, sortSelect(function () { /* the next folder shows it */ }, 'dp-btn-sm')), setRow(T('p.st_layout'), null, layout)];
    if (has('photosFolder')) {
      viewRows.push(setRow(T('p.st_camera'), T('p.photos_camera_hint'), setSwitch(S.prefs.cameraFirst, T('p.st_camera'), function (on) { S.prefs.cameraFirst = on; PH.camera = on; }), { label: true }));
    }
    main.appendChild(setSection(T('p.st_view'), viewRows));
    // Benachrichtigungen: GateControl's own settings
    main.appendChild(setSection(T('p.st_notify'), [setRow(T('p.st_notify_text'), null, null, { cls: 'is-note' })]));
  }

  /** The areas a new vault may go into: my files, the family (with a family seat), team folders I write to. */
  function vaultTargets() {
    var out = [];
    S.areas.forEach(function (a) {
      if (a.archived || !(a.role === 'write' || a.role === 'manage')) return;
      if (a.kind === 'mine') out.push({ areaId: a.id, rootId: a.rootId, label: T('p.v.who_me'), hint: T('p.v.who_me_hint') });
      else if (a.kind === 'family' && S.me && S.me.seat === 'family') out.push({ areaId: a.id, rootId: a.rootId, label: T('p.v.who_family'), hint: T('p.v.who_family_hint') });
      else if (a.kind === 'team') out.push({ areaId: a.id, rootId: a.rootId, label: T('p.v.who_team', { name: a.label }), hint: T('p.v.who_team_hint') });
    });
    return out;
  }

  /** A vault shown locked itself (ui/vault.js): back to the top of my files. */
  /** `locked`: with the windows about what was shown there (a name, for example). */
  function leaveVault(locked) {
    if (S.page !== 'files' || !S.folder || !S.folder.encrypted) { renderNav(); return; }
    if (locked && !$('dp-dialog').hidden) closeDialog();
    var mine = areaOf('mine:' + (S.me && S.me.id)) || S.areas[0];
    if (mine) openFolder(mine.id, mine.rootId); else renderAll();
  }

  // ── AI for documents (since 1.8.0, feature docAi) ─────────

  function has(f) { return S.features.indexOf(f) >= 0; }
  var KINDS = ['invoice', 'contract', 'notice', 'medical', 'certificate', 'statement', 'insurance', 'warranty', 'other'];
  function kindText(k) { return KINDS.indexOf(k) >= 0 ? T('p.kind_' + k) : ''; }
  function fmtAmount(v, cur) {
    try { if (cur) return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: cur }).format(v); } catch (e) { /* an unknown currency */ }
    return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 }).format(v) + (cur ? ' ' + cur : '');
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  /** "KI für Dokumente" in this area on or off (PATCH areas/<id> { docAi }) — in the Drive settings since 1.11.0. */
  function toggleAi(a) {
    var again = function () { if (S.page === 'settings') renderSettings($('dp-main')); };
    api('PATCH', 'areas/' + encodeURIComponent(a.id), { docAi: !a.docAi }).then(function (r) {
      a.docAi = !!(r.area && r.area.docAi);
      again();
      toast(T(a.docAi ? 'p.ai_now_on' : 'p.ai_now_off', { area: a.label }));
    }, function (e) { fail(e); again(); });
  }

  function insightDialog(n) {
    api('GET', 'nodes/' + n.id + '/insight').then(function (r) { showInsight(n, r); }, fail);
  }

  /** What the AI suggests for a file: the facts, rename / move with one click, the deadlines with a reminder. */
  function showInsight(n, r) {
    var write = canWriteNode(n);
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var body = [];
    var applyIt = function (what) {
      api('POST', 'nodes/' + n.id + '/insight/apply', what).then(function () { closeDialog(); reload(); toast(T('p.ins_applied')); }, function (e) { err.textContent = errText(e); });
    };
    var again = function () {
      api('POST', 'nodes/' + n.id + '/insight').then(function (x) { showInsight(n, x); toast(T('p.ins_queued')); }, function (e) { err.textContent = errText(e); });
    };
    if (r.status === 'off') body.push(h('div', { class: 'dp-note' }, [icon('info'), h('span', { text: T('p.ins_off') })]));
    else if (r.status === 'pending') body.push(h('div', { class: 'dp-note' }, [icon('clock'), h('span', { text: T('p.ins_pending') })]));
    else if (r.status === 'none') body.push(h('p', { class: 'dp-hint', text: T('p.ins_none') }));
    else if (r.status === 'failed') body.push(h('div', { class: 'dp-note is-warn' }, [icon('info'), h('span', { text: T('p.ins_failed', { why: T('p.ins_err_' + (r.error || 'ai_provider')) }) })]));
    if (r.status === 'ready') {
      var facts = [[T('p.ins_kind'), kindText(r.kind)], [T('p.ins_title'), r.title], [T('p.ins_date'), r.date ? fmtDay(r.date) : null],
        [T('p.ins_sender'), r.sender], [T('p.ins_amount'), r.amount != null ? fmtAmount(r.amount, r.currency) : null]].filter(function (x) { return x[1]; });
      body.push(h('dl', { class: 'dp-facts' }, facts.map(function (x) { return [h('dt', { text: x[0] }), h('dd', { text: x[1] })]; })));
      var sg = r.suggestion;
      if (sg && write) {
        var a = areaOf(n.areaId);
        var box = h('div', { class: 'dp-suggest' }, [h('span', { class: 'dp-label', text: T('p.ins_suggestion') })]);
        if (sg.name) box.appendChild(h('div', { class: 'dp-st-row' }, [h('span', { text: T('p.ins_rename', { name: sg.name }) }), btn(T('p.ins_take'), function () { applyIt({ name: true }); }, { small: true, icon: 'edit' })]));
        if (sg.folderId != null) {
          var path = [a ? a.label : ''].concat(sg.folderPath ? sg.folderPath.split('/') : []).join(' › ');
          box.appendChild(h('div', { class: 'dp-st-row' }, [h('span', { text: T('p.ins_move', { path: path }) }), btn(T('p.ins_take'), function () { applyIt({ folder: true }); }, { small: true, icon: 'move' })]));
        }
        if (sg.name && sg.folderId != null) box.appendChild(h('div', { class: 'dp-actions' }, btn(T('p.ins_take_both'), function () { applyIt({ name: true, folder: true }); }, { primary: true, small: true })));
        body.push(box);
      }
    }
    if (r.deadlines && r.deadlines.length) {
      body.push(h('span', { class: 'dp-label', text: T('p.dl_title') }));
      body.push(h('div', { class: 'dp-list' }, r.deadlines.map(function (d) { return deadlineRow(d, function () { insightDialog(n); }); })));
    }
    var acts = [btn(T('p.close'), closeDialog)];
    if (write && (r.status === 'none' || r.status === 'failed' || r.status === 'ready')) acts.unshift(btn(T(r.status === 'none' ? 'p.ins_start' : 'p.ins_again'), again, { icon: 'spark' }));
    body.push(err, h('div', { class: 'dp-actions' }, acts));
    dialog(T('p.ins_of', { name: n.name }), body, { wide: true, sub: T('p.ins_sub') });
  }

  /** A deadline: what and when, my reminder ("3 Tage vorher erinnern") or "Erinnerung entfernen"; `node`: its file. */
  function deadlineRow(d, after, node) {
    var sel = h('select', { class: 'dp-input dp-btn-sm', attrs: { 'aria-label': T('p.dl_when') } }, [0, 1, 3, 7, 14].map(function (x) {
      return h('option', { value: String(x), text: x === 0 ? T('p.dl_same_day') : P('p.dl_days_before', x), selected: x === 3 });
    }));
    sel.style.width = 'auto';
    var what = d.label || T('p.dl_' + d.kind);
    var meta = [T('p.dl_' + d.kind), fmtDay(d.date), d.reminder ? T(d.reminder.sent ? 'p.dl_sent' : 'p.dl_reminder', { date: fmtDate(d.reminder.at) }) : null,
      // since 1.30.0: „Notizen & Aufgaben“ rings this reminder (the administrator's choice „Fristen erinnert“)
      d.reminder && d.reminder.by === 'notizen' ? T('p.dl_by_hub') : null];
    var acts = d.date < today() ? [] : d.reminder
      ? [btn(T('p.dl_remove'), function () { api('DELETE', 'deadlines/' + d.id + '/remind').then(after, fail); }, { small: true })]
      : [sel, btn(T('p.dl_remind'), function () {
        api('POST', 'deadlines/' + d.id + '/remind', { daysBefore: Number(sel.value) }).then(function () { toast(T('p.dl_set')); after(); }, fail);
      }, { small: true, icon: 'bell' })];
    // into the family calendar (since 1.14.0, deadlineCalendar)
    if (d.date >= today() && K) { var cal = K.calendarButton(d, after); if (cal) acts.unshift(cal); }
    return h('div', { class: 'dp-row dp-dl' }, [
      h('span', { class: 'dp-ic' }, icon('bell')),
      h('div', { class: 'dp-dl-tx' }, [
        h('span', { class: 'dp-name', text: what }),
        h('span', { class: 'dp-meta', text: meta.filter(Boolean).join(' · ') }),
        node ? h('button', { type: 'button', class: 'dp-linkish', text: node.name, attrs: { title: node.path || node.name }, on: { click: function () { openTarget(node.id, null); } } }) : null,
      ]),
      h('div', { class: 'dp-actions' }, acts),
    ]);
  }

  /** The page "Fristen": the deadlines of every file I read, from today on. */
  function showDeadlines() {
    var main = startPage('deadlines');
    // since 1.14.0 by month with the family calendar (ui/ki.js)
    if (K) { K.showDeadlines(main); return; }
    api('GET', 'deadlines').then(function (r) {
      if (S.page !== 'deadlines') return;
      clear(main);
      main.appendChild(h('p', { class: 'dp-hint', text: T('p.dl_hint'), attrs: { style: 'margin-bottom:12px' } }));
      var list = r.deadlines || [];
      if (!list.length) { main.appendChild(h('div', { class: 'dp-empty', text: T('p.dl_none') })); return; }
      main.appendChild(h('div', { class: 'dp-list' }, list.map(function (d) { return deadlineRow(d, showDeadlines, d.node); })));
    }, fail);
  }

  // ── import from Google Drive and OneDrive (since 1.8.0, feature cloudImport) ──

  var IM = { sources: null, jobs: [], conn: null, crumbs: [], folder: null, items: [], next: null, chosen: {}, target: null, bar: null, seq: 0 };
  function providerName(p) { return p === 'google' ? 'Google Drive' : p === 'microsoft' ? 'OneDrive' : String(p || ''); }

  /** The page "Importieren"; `back`: the outcome of connecting an account ({ ok, code } — then the jobs that waited for it go on). */
  function showImport(back) {
    var main = startPage('import');
    Promise.all([api('GET', 'import/sources'), api('GET', 'import/jobs')]).then(function (r) {
      if (S.page !== 'import') return;
      IM.sources = r[0];
      IM.jobs = r[1].jobs || [];
      if (IM.conn && !(IM.sources.connections || []).some(function (c) { return c.id === IM.conn.id && !c.error; })) IM.conn = null;
      renderImport(main);
      var cloud = back && back.cloud === true ? back : null;
      if (cloud && !cloud.ok) toast(T('p.imp_connect_failed', { code: cloud.code || 'failed' }), 'error');
      if (cloud && cloud.ok) {
        toast(T('p.imp_connected'));
        var waiting = IM.jobs.filter(function (j) { return j.state === 'paused' && j.error === 'cloud_auth'; });
        if (waiting.length) Promise.all(waiting.map(function (j) { return api('POST', 'import/jobs/' + j.id + '/resume', {}).catch(function () { return null; }); })).then(function () { loadJobs(); });
      }
    }, function (e) {
      if (S.page !== 'import') return;
      clear(main);
      main.appendChild(h('div', { class: 'dp-empty', text: errText(e) }));
    });
  }

  function loadJobs() {
    api('GET', 'import/jobs').then(function (r) { IM.jobs = r.jobs || []; if (S.page === 'import' && IM.sources) renderImport($('dp-main')); }, function () { /* the next event */ });
  }

  function renderImport(main) {
    clear(main);
    var src = IM.sources || {};
    main.appendChild(h('p', { class: 'dp-hint', text: T('p.imp_hint'), attrs: { style: 'margin-bottom:12px' } }));
    if (IM.jobs.length) main.appendChild(h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.imp_jobs') })].concat(IM.jobs.map(jobRow))));
    var accs = h('div', { class: 'dp-imp-accs' });
    (src.connections || []).forEach(function (c) {
      // error 'auth': the provider no longer accepts the connection — connect the account again
      var stale = c.error === 'auth';
      accs.appendChild(h('div', { class: 'dp-device' + (IM.conn && IM.conn.id === c.id ? ' is-on' : '') }, h('div', { class: 'dp-dev-head' }, [
        h('span', { class: 'dp-ic' }, icon('cloud')),
        h('div', { class: 'dp-dev-tx' }, [h('span', { class: 'dp-name', text: providerName(c.provider) }), h('span', { class: 'dp-meta', text: [c.account || '', stale ? T('p.imp_stale') : null].filter(Boolean).join(' · ') })]),
        h('div', { class: 'dp-actions' }, [
          stale ? btn(T('p.imp_reconnect'), function () { connectProvider(c.provider); }, { small: true, primary: true, icon: 'restore' })
            : btn(T('p.imp_browse'), function () { openConn(c); }, { small: true, icon: 'folder' }),
          btn(T('p.imp_disconnect'), function () { disconnectConn(c); }, { small: true, danger: true }),
        ]),
      ])));
    });
    var add = h('div', { class: 'dp-actions', attrs: { style: 'justify-content:flex-start' } });
    ['google', 'microsoft'].forEach(function (p) { if (src[p]) add.appendChild(btn(T('p.imp_connect', { provider: providerName(p) }), function () { connectProvider(p); }, { icon: 'plus' })); });
    main.appendChild(h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.imp_accounts') }), accs, add]));
    if (IM.conn) main.appendChild(browser());
  }

  function jobRow(j) {
    var a = areaOf(j.areaId);
    var where = [a ? a.label : ''].concat(j.targetPath ? j.targetPath.split('/') : []).join(' › ');
    var active = j.state === 'queued' || j.state === 'running' || j.state === 'paused';
    var pct = j.state === 'done' ? 100 : j.total ? Math.min(100, Math.round(((j.done + j.skipped + j.failed) / j.total) * 100)) : 0;
    var meta = [T('p.imp_counts', { done: j.done + j.skipped, total: j.total }), j.failed ? T('p.imp_failed', { count: j.failed }) : null,
      j.scanning ? T('p.imp_scanning') : null, j.bytes ? fmtSize(j.bytes) : null, j.error ? T('p.imp_err_' + j.error) : null];
    return h('div', { class: 'dp-device dp-imp-job' }, [
      h('div', { class: 'dp-st-row' }, [h('span', { class: 'dp-name', text: providerName(j.provider) + (j.account ? ' · ' + j.account : '') + ' → ' + where }),
        h('span', { class: 'dp-meta', text: T('p.imp_state_' + j.state) })]),
      h('div', { class: 'dp-meter', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), 'aria-label': T('p.imp_progress') } }, h('span', { attrs: { style: 'width:' + pct + '%' } })),
      h('div', { class: 'dp-st-row' }, [h('span', { class: 'dp-meta', text: meta.filter(Boolean).join(' · ') }), h('div', { class: 'dp-actions' }, [
        j.state === 'paused' || j.state === 'failed' ? btn(T('p.imp_resume'), function () { resumeJob(j); }, { small: true, icon: 'restore' }) : null,
        btn(T(active ? 'p.imp_cancel' : 'p.imp_remove'), function () { api('DELETE', 'import/jobs/' + j.id).then(function () { showImport(); }, fail); }, { small: true, danger: active }),
      ])]),
      j.failures && j.failures.length ? h('ul', { class: 'dp-imp-fails' }, j.failures.map(function (f) { return h('li', { text: f.name + ' – ' + T('p.imp_ferr_' + f.error) }); })) : null,
    ]);
  }

  /** Go on: after connecting again, with the newest connection of the same provider. */
  function resumeJob(j) {
    var conns = ((IM.sources && IM.sources.connections) || []).filter(function (c) { return c.provider === j.provider; });
    var body = j.error === 'cloud_auth' && conns.length ? { connection: conns[conns.length - 1].id } : {};
    api('POST', 'import/jobs/' + j.id + '/resume', body).then(function () { toast(T('p.imp_resumed')); showImport(); }, fail);
  }

  /** GateControl's OAuth start: the frame cannot leave itself — GC.openUrl when the portal offers it, else the address to open. */
  function connectProvider(p) {
    api('POST', 'import/connect', { provider: p }).then(function (r) {
      var url = String(r.url || '');
      var origin = S.links && S.links.drive ? String(S.links.drive).split('/').slice(0, 3).join('/') : '';
      var abs = url.charAt(0) === '/' && origin ? origin + url : url;
      var show = function () {
        dialog(T('p.imp_connect', { provider: providerName(p) }), [
          h('p', { class: 'dp-hint', text: T('p.imp_connect_text') }),
          h('input', { class: 'dp-input', type: 'text', value: abs, attrs: { readonly: true, 'aria-label': T('p.imp_address') } }),
          h('div', { class: 'dp-actions' }, [btn(T('p.close'), closeDialog), btn(T('p.imp_copy'), function () { copyText(abs); }, { primary: true, icon: 'copy' })]),
        ]);
      };
      // GateControl ≥ 1.213.0: the page opens the address itself (only that address, at most once in 1.5 s)
      if (!window.GC || typeof window.GC.openUrl !== 'function') { show(); return; }
      Promise.resolve().then(function () { return window.GC.openUrl(abs); }).then(function () { toast(T('p.imp_connecting')); }, show);
    }, fail);
  }

  function disconnectConn(c) {
    confirmDialog(T('p.imp_disconnect'), T('p.imp_disconnect_text', { provider: providerName(c.provider), account: c.account || '' }), T('p.imp_disconnect'), function () {
      return api('DELETE', 'import/connections/' + encodeURIComponent(c.id)).then(function () { if (IM.conn && IM.conn.id === c.id) IM.conn = null; showImport(); });
    }, true);
  }

  function openConn(c) {
    IM.conn = c;
    IM.crumbs = [{ id: null, name: providerName(c.provider) }];
    IM.chosen = {};
    loadCloud(null, false);
  }

  function loadCloud(folderId, more) {
    var seq = ++IM.seq;
    api('GET', 'import/browse', null, { connection: IM.conn.id, folder: folderId, cursor: more ? IM.next : null }).then(function (r) {
      if (seq !== IM.seq || S.page !== 'import') return;
      IM.folder = folderId;
      IM.items = more ? IM.items.concat(r.items || []) : (r.items || []);
      IM.next = r.next || null;
      renderImport($('dp-main'));
    }, function (e) { fail(e); if (e && e.code === 'cloud_auth') { IM.conn = null; showImport(); } });
  }

  function browser() {
    var crumbs = h('nav', { class: 'dp-crumbs', attrs: { 'aria-label': T('p.path') } });
    IM.crumbs.forEach(function (x, i) {
      if (i) crumbs.appendChild(h('span', { class: 'dp-sep', text: '›', attrs: { 'aria-hidden': 'true' } }));
      var last = i === IM.crumbs.length - 1;
      crumbs.appendChild(h('button', { type: 'button', text: x.name, attrs: { 'aria-current': last ? 'page' : null }, on: { click: last ? null : function () { IM.crumbs = IM.crumbs.slice(0, i + 1); loadCloud(x.id, false); } } }));
    });
    var l = h('div', { class: 'dp-list' });
    if (!IM.items.length) l.appendChild(h('div', { class: 'dp-empty', text: T('p.imp_empty') }));
    IM.items.forEach(function (x) {
      var cb = h('input', { type: 'checkbox', checked: !!IM.chosen[x.id], attrs: { 'aria-label': T('p.imp_pick', { name: x.name }) }, on: { change: function (ev) {
        if (ev.target.checked) IM.chosen[x.id] = x; else delete IM.chosen[x.id];
        bar();
      } } });
      var name = [h('span', { class: 'dp-ic' }, icon(x.isDir ? 'folder' : 'file')), h('span', { class: 'dp-name', text: x.name, attrs: { title: x.name } })];
      l.appendChild(h('div', { class: 'dp-row dp-imp-row', attrs: { role: 'row' } }, [
        h('label', { class: 'dp-check' }, cb),
        x.isDir ? h('button', { type: 'button', class: 'dp-open', on: { click: function () { IM.crumbs.push({ id: x.id, name: x.name }); loadCloud(x.id, false); } } }, name) : h('span', { class: 'dp-open' }, name),
        h('span', { class: 'dp-num', text: x.modifiedAt ? fmtDate(x.modifiedAt) : '' }),
        h('span', { class: 'dp-num dp-right', text: x.isDir ? '—' : fmtSize(x.size || 0) }),
      ]));
    });
    IM.bar = h('div', { class: 'dp-imp-bar' });
    bar();
    return h('section', { class: 'dp-st-sec' }, [h('h2', { class: 'dp-h2', text: T('p.imp_choose') }), crumbs, l,
      IM.next ? h('div', { class: 'dp-more-row' }, btn(T('p.more'), function () { loadCloud(IM.folder, true); })) : null, IM.bar]);
  }

  /** Where the import goes: the folder chosen, else the folder open before (when I write there), else my files. */
  function target() {
    if (IM.target) return IM.target;
    var a = S.folder && canWrite() ? areaOf(S.areaId) : null;
    if (a) return { id: S.folder.id, areaId: a.id, label: [a.label].concat(S.folder.crumbs.slice(1).map(function (c) { return c.name; })).concat(S.folder.parentId != null ? [S.folder.name] : []).join(' › ') };
    var mine = areaOf('mine:' + (S.me && S.me.id));
    return mine ? { id: mine.rootId, areaId: mine.id, label: mine.label } : null;
  }

  function bar() {
    var b = IM.bar;
    if (!b) return;
    clear(b);
    var n = Object.keys(IM.chosen).length;
    var t = target();
    b.appendChild(h('span', { class: 'dp-meta', text: T('p.imp_target', { path: t ? t.label : '—' }) }));
    b.appendChild(h('div', { class: 'dp-actions' }, [
      btn(T('p.imp_change_target'), function () { pickFolder(t, function (x) { IM.target = x; bar(); }); }, { small: true, icon: 'folder' }),
      btn(n ? P('p.imp_start', n) : T('p.imp_none'), startImport, { primary: true, disabled: !n || !t, icon: 'download' }),
    ]));
  }

  function startImport() {
    var t = target();
    var items = Object.keys(IM.chosen).map(function (k) { var x = IM.chosen[k]; return { id: x.id, isDir: !!x.isDir, name: x.name }; });
    if (!items.length || !t) return;
    api('POST', 'import/jobs', { connection: IM.conn.id, items: items, targetFolderId: t.id }).then(function () {
      IM.chosen = {};
      toast(T('p.imp_started'));
      showImport();
    }, fail);
  }

  /** A folder I write to: an area, then down its folders. */
  function pickFolder(start, onPick) {
    var cur = start ? { id: start.id, areaId: start.areaId, label: start.label } : null;
    var picker = h('div', { class: 'dp-picker', attrs: { role: 'list' } });
    var where = h('p', { class: 'dp-hint' });
    var err = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
    var writable = S.areas.filter(function (a) { return !a.archived && (a.role === 'write' || a.role === 'manage'); });
    var go = function (areaId, folderId) {
      Promise.all([api('GET', 'nodes/' + folderId), api('GET', 'nodes/' + folderId + '/children', null, { dirs: 1, limit: 1000 })]).then(function (r) {
        clear(picker);
        var node = r[0].node;
        var a = areaOf(areaId);
        cur = { id: node.id, areaId: areaId, label: [a ? a.label : ''].concat(node.crumbs.slice(1).map(function (c) { return c.name; })).concat(node.parentId != null ? [node.name] : []).join(' › ') };
        where.textContent = T('p.imp_target', { path: cur.label });
        if (node.parentId != null) picker.appendChild(h('button', { type: 'button', on: { click: function () { go(areaId, node.parentId); } } }, [icon('up'), h('span', { text: T('p.up') })]));
        (r[1].items || []).filter(function (x) { return x.isDir && !x.encrypted; }).forEach(function (x) {
          picker.appendChild(h('button', { type: 'button', attrs: { role: 'listitem' }, on: { click: function () { go(areaId, x.id); } } }, [icon('folder'), h('span', { text: x.name })]));
        });
        if (!picker.firstChild) picker.appendChild(h('p', { class: 'dp-hint', text: T('p.no_folders'), attrs: { style: 'padding:12px' } }));
      }, function (e) { err.textContent = errText(e); });
    };
    var areaSel = h('select', { class: 'dp-input', attrs: { 'aria-label': T('p.area') }, on: { change: function (ev) { var a = areaOf(ev.target.value); if (a) go(a.id, a.rootId); } } },
      writable.map(function (a) { return h('option', { value: a.id, text: a.label, selected: !!(cur && a.id === cur.areaId) }); }));
    dialog(T('p.imp_change_target'), [h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.area') }), areaSel]), where, picker, err,
      h('div', { class: 'dp-actions' }, [btn(T('p.cancel'), closeDialog), btn(T('p.imp_here'), function () { if (cur) { onPick(cur); closeDialog(); } }, { primary: true })])]);
    var first = cur || (writable[0] ? { id: writable[0].rootId, areaId: writable[0].id } : null);
    if (first) go(first.areaId, first.id);
  }

  // ── live ─────────────────────────────────────────────────

  function live() {
    if (!window.GC || typeof window.GC.on !== 'function') return;
    window.GC.on('event', function (ev) {
      var d = ev && ev.data;
      // the ransomware protection stopped a device, or an incident was settled elsewhere
      if (ev && ev.type === 'guard' && d && d.incident) {
        var x = d.incident;
        S.incidents = S.incidents.filter(function (y) { return y.id !== x.id; });
        if (x.state === 'open') S.incidents.unshift(x);
        renderGuard();
        if (S.page === 'incidents') showIncidents();
        return;
      }
      // vault folders (since 1.9.0): a device asks, was approved, a new key
      if (ev && ev.type === 'vault') { if (V) V.onEvent(d); return; }
      // an import went on (since 1.8.0)
      if (ev && ev.type === 'import') { if (S.page === 'import') loadJobs(); return; }
      // a job of several at once (since 1.12.0)
      if (ev && ev.type === 'op') { if (B) B.onEvent(d); return; }
      if (!ev || ev.type !== 'changed' || !d || !Array.isArray(d.areas)) return;
      // the menu: the folders open in its tree, the vaults (one may have come or gone)
      scheduleMenu(d.areas);
      // the overview (since 1.18.0): again, throttled
      if (O) O.changed();
      if (M) M.changed();
      if (S.page === 'files' && d.areas.indexOf(S.areaId) >= 0 && !S.uploading) scheduleReload();
      else if (S.page === 'trash') showTrash();
    });
  }

  // the viewer of pictures and videos (ui/viewer.js, since 1.21.0): its helpers from here — before the others, so that
  // its keys (← → Esc) come first while it is open
  var VW = window.DriveViewer ? window.DriveViewer.attach({
    T: T, h: h, icon: icon, ibtn: ibtn, btn: btn, api: api, toast: toast, errText: errText, fmtSize: fmtSize, fmtDate: fmtDate,
    personName: personName, scanNote: scanNote, scanInfo: scanInfo, canWriteNode: canWriteNode, share: share, actions: actions,
    confirmDialog: confirmDialog, nm: nm, whereOf: whereOf,
    showFolder: function (n) { $('dp-q').value = ''; openFolder(n.areaId, n.parentId); },
  }) : null;

  // vault folders (ui/vault.js, since 1.9.0): its helpers from here
  var V = window.DriveVault ? window.DriveVault.attach({
    CTX: CTX, S: S, T: T, P: P, h: h, icon: icon, btn: btn, api: api, dialog: dialog, closeDialog: closeDialog, askName: askName, toast: toast,
    fail: fail, errText: errText, copyText: copyText, fmtDate: fmtDate, personName: personName, canWrite: canWrite, toTrash: toTrash, reload: reload,
    renderMain: renderMain, renderUploads: renderUploads,
    // since 1.11.0: the menu, the areas a new vault may go into, the settings of this tab, leaving a vault that locked
    renderNav: renderNav, areaOf: areaOf, prefs: function () { return S.prefs; }, vaultTargets: vaultTargets, vaultScope: vaultScope,
    leaveVault: leaveVault, ibtn: ibtn,
    // since 1.35.0: "Tresor löschen" only while this Drive can (feature vaultDelete)
    has: has,
    // since 1.22.0: the vault viewer (ui/vaultview.js)
    fmtSize: fmtSize,
  }) : null;

  // several at once (ui/bulk.js, since 1.12.0): its helpers from here
  var B = window.DriveBulk ? window.DriveBulk.attach({
    S: S, T: T, P: P, h: h, add: add, icon: icon, btn: btn, ibtn: ibtn, api: api, dialog: dialog, closeDialog: closeDialog, confirmDialog: confirmDialog,
    toast: toast, fail: fail, errText: errText, fmtSize: fmtSize, fmtDate: fmtDate, LOCALE: LOCALE, areaOf: areaOf, nm: nm, has: has,
    canWriteNode: canWriteNode, reload: reload, loadStorage: loadStorage, refreshTree: refreshTree, openNode: openNode, actions: actions,
    share: share, showLink: showLink, rename: rename, V: V,
  }) : null;

  // AI in Drive (ui/ki.js, since 1.14.0): its helpers from here
  var K = window.DriveKi ? window.DriveKi.attach({
    S: S, T: T, P: P, h: h, icon: icon, btn: btn, ibtn: ibtn, api: api, has: has, $: $, clear: clear, dialog: dialog, closeDialog: closeDialog,
    toast: toast, fail: fail, errText: errText, LOCALE: LOCALE, fmtAmount: fmtAmount, today: today, areaOf: areaOf, openTarget: openTarget,
    renderNav: renderNav, renderCrumbs: renderCrumbs, renderTools: renderTools, pickFolder: pickFolder, reload: reload, search: search,
    query: function () { return $('dp-q').value.trim(); },
    home: function () { home(); },
  }) : null;

  // places and people (ui/places.js, since 1.16.0): its helpers from here
  var PL = window.DrivePlaces ? window.DrivePlaces.attach({
    CTX: CTX, S: S, PH: PH, T: T, P: P, h: h, add: add, icon: icon, btn: btn, ibtn: ibtn, api: api, has: has, clear: clear, dialog: dialog,
    closeDialog: closeDialog, confirmDialog: confirmDialog, toast: toast, fail: fail, errText: errText, LOCALE: LOCALE, startPage: startPage,
    photoTile: function (x) { return photoTile(x, rerenderBar); }, showPhotos: showPhotos, morePhotos: morePhotos, addToAlbum: addToAlbum,
    showSettings: showSettings, renderCrumbs: renderCrumbs, setRow: setRow, setSwitch: setSwitch,
  }) : null;

  // the page „Erinnerungen“ (ui/memories.js, since 1.26.0): its helpers from here
  var M = window.DriveMemories ? window.DriveMemories.attach({
    S: S, PH: PH, T: T, P: P, h: h, api: api, clear: clear, $: $, btn: btn, fail: fail, errText: errText, LOCALE: LOCALE, startPage: startPage,
    photoTile: function (x) { return photoTile(x, rerenderBar); },
  }) : null;

  // the overview (ui/overview.js, since 1.18.0): its helpers from here
  var O = window.DriveOverview ? window.DriveOverview.attach({
    S: S, PH: PH, T: T, P: P, h: h, icon: icon, api: api, has: has, clear: clear, $: $, LOCALE: LOCALE, errText: errText, extOf: extOf,
    fmtSize: fmtSize, fmtAmount: fmtAmount, areaOf: areaOf, startPage: startPage, openTarget: openTarget, openFolder: openFolder,
    showFiles: showFiles, showPhotos: function () { if (PL) PL.setMarks([], null); showPhotos(); }, showDeadlines: showDeadlines,
    PL: function () { return PL; },
    // „Alle“ and the cards of „Erinnerungen“ (since 1.26.0): the page of the memories while this Drive has it
    // (false: an older Drive — the overview opens „Fotos“ as before)
    showMemories: function () { if (!M || !has('memoryCollections')) return false; M.show(); return true; },
    openMemory: function (c) { if (!M || !has('memoryCollections') || !c || !c.id) return false; M.open(c); return true; },
    // the title of a collection as the page „Erinnerungen“ names it (the overview's memoryPicks, since 1.28.0)
    memoryTitle: function (c) { return M && c ? M.textOf(c).title : null; },
  }) : null;

  boot();
}());
