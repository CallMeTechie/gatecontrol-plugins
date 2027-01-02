/* Vault (gatecontrol-vault) — the portal tab "Vault" (mockup P1-Portal).
 *
 * The whole password manager in the browser, end-to-end encrypted like the apps: set up (master password, recovery
 * key shown, copied or saved as a text file, "Ich habe ihn sicher aufbewahrt" before the account is sent), unlock
 * (master password, or the recovery key → a new password and a new recovery key), the vaults with counts, entries
 * with search and favourites, the detail per type (secrets masked until revealed, copy, 2FA code with countdown,
 * Wi-Fi QR code), edit and create all seven types (1.6.0: API keys) with custom fields and the password generator, trash and history,
 * vaults and sharing (roles, safety number before adding someone), emergency access (trusted people, requests,
 * opening a released vault read-only), a new master password, import and a plaintext CSV export; 1.2.0: a 2FA key
 * read from a QR code in a picture (chosen, pasted or dropped — decoded in this frame, never sent or kept).
 * 1.6.0: the seventh type "API-Key / Secret" (templates, formats recognised in this frame, expiry with a reminder
 * after the unlock, "Läuft bald ab", rotate, "Als Umgebungsvariablen kopieren", a note's keys turned into API keys)
 * and a read-only view of entries whose type a later version brings (every field masked, never saved over).
 * 1.7.0: tags — chips with suggestions in the form, a row in the detail, up to two in a list row, a filter bar over
 * the list (one tag or „Ohne Tag“, AND with the vault, favourites and the search; also in the emergency view), „Tags
 * verwalten“ (rename / remove across the vaults one may write, the trash included), tags from an import's folders.
 * 1.8.0: backup codes — a section on a login / 2FA entry (masked until shown, copy, „Als verbraucht“, the warning at
 * 2 or fewer left, the filter „Wenige Backup-Codes“), the import of a text file, a PDF (its text layer, ui/pdftext.js),
 * a drop or a paste with a preview to correct and the entry they belong to, codes in a note taken over, a conflict that
 * differs only in used marks merged.
 *
 * Keys and decrypted data live only in this script's memory: nothing is stored (the frame has no storage), the tab
 * locks after 5 minutes without input and on "Jetzt sperren" — keys are zeroed, every decrypted value and the DOM
 * that showed it are dropped. Online only: GET sync pages fill the copy, saves go straight to the server
 * (conflict → the newer version is loaded and the person decides; stale_key → sync, encrypt again, retry once).
 * Key changes (rekey) are left to the apps; a save during one uses the new key (pending.keyRev).
 *
 * Server and user text only ever goes into textContent or attributes — never innerHTML. No secrets in the console.
 */
(function () {
  'use strict';

  var CTX = window.VA_CTX || { texts: {}, lang: 'de' };
  var VC = window.VaultCrypto;
  var L = window.VaultLogic;
  var LOCK_MS = 5 * 60000;
  var SYNC_EVERY_MS = 60000;
  var DEVICE = 'Portal';
  var MAX_IMPORT_BYTES = 20 * 1024 * 1024;
  var LOCALE = CTX.lang === 'en' ? 'en-GB' : 'de-DE';
  var NS = 'http://www.w3.org/2000/svg';

  // ── texts ────────────────────────────────────────────────

  function T(k, p) {
    var s = CTX.texts && CTX.texts[k] != null ? String(CTX.texts[k]) : k;
    if (p) Object.keys(p).forEach(function (x) { s = s.split('{{' + x + '}}').join(String(p[x])); });
    return s;
  }
  function P(k, n, p) { return T(k + (n === 1 ? '.one' : '.other'), Object.assign({ count: n }, p || {})); }

  // ── DOM helpers (text only through textContent / attributes) ──

  var ICONS = {
    lock: 'M5 11h14v10H5z|M8 11V8a4 4 0 0 1 8 0v3',
    shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z',
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14|M20 20l-3.5-3.5',
    plus: 'M12 5v14M5 12h14',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
    eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z|M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
    eyeOff: 'M3 3l18 18|M10.6 6.1A9.8 9.8 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.8|M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1.1|M9.9 9.9a3 3 0 0 0 4.2 4.2',
    copy: 'M9 9h11v11H9z|M5 15H4V4h11v1',
    trash: 'M4 7h16|M10 11v6M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3',
    history: 'M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5|M12 7v5l3 3',
    users: 'M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8|M2 21a7 7 0 0 1 14 0|M17 3.5a4 4 0 0 1 0 7|M22 21a7 7 0 0 0-4-6.3',
    lifebuoy: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20|M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8|M4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M19.1 4.9l-4.3 4.3M9.2 14.8l-4.3 4.3',
    swap: 'M7 4v14|M3 14l4 4 4-4|M17 20V6|M13 10l4-4 4 4',
    key: 'M8 14a4 4 0 1 0 0-8a4 4 0 1 0 0 8|M11 10h10M17 10v4M20 10v3',
    back: 'M15 18l-6-6 6-6',
    close: 'M6 6l12 12M18 6L6 18',
    alert: 'M12 3l10 18H2z|M12 10v4M12 17h.01',
    refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8|M21 3v5h-5',
    dice: 'M4 4h16v16H4z|M9 9h.01M15 15h.01M15 9h.01M9 15h.01',
    edit: 'M4 20h4L19 9l-4-4L4 16z|M14 6l4 4',
    grid: 'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
    qr: 'M4 4h6v6H4z|M14 4h6v6h-6z|M4 14h6v6H4z|M14 14h2v2h-2z|M18 18h2v2h-2z|M14 18h2|M18 14h2',
    image: 'M4 5h16v14H4z|M4 16l5-5 4 4 2-2 5 5|M15 9h.01',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4z|M12 16.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7',
    tablet: 'M6 3h12v18H6z|M11 18h2',
    globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18|M3 12h18|M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9s1.3-6.5 3.8-9',
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18|M12 7v5l3 3',
    terminal: 'M4 5h16v14H4z|M8 10l3 2-3 2|M13 15h3',
    tag: 'M3 12V4h8l10 10-7 7z|M7.5 7.5h.01',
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
      else if (k === 'hidden' || k === 'disabled' || k === 'checked' || k === 'readOnly' || k === 'selected') n[k] = !!v;
      else if (k === 'value' || k === 'type' || k === 'placeholder' || k === 'id' || k === 'name' || k === 'min' || k === 'max' || k === 'rows' || k === 'title') n[k] = v;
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
    return h('button', {
      type: 'button', class: 'vp-btn' + (x.primary ? ' vp-btn-primary' : '') + (x.danger ? ' vp-btn-danger' : '') + (x.small ? ' vp-btn-sm' : '') + (x.ghost ? ' vp-btn-ghost' : ''),
      disabled: x.disabled, on: { click: onClick }, attrs: { 'aria-label': x.aria || null, title: x.title || null },
    }, [x.icon ? icon(x.icon, 16) : null, label]);
  }
  function ibtn(name, label, onClick, o) {
    var x = o || {};
    return h('button', { type: 'button', class: 'vp-ib' + (x.on ? ' is-on' : ''), on: { click: onClick }, attrs: { 'aria-label': label, title: label, 'aria-pressed': x.pressed == null ? null : String(!!x.pressed) } }, [icon(name, 16)]);
  }
  function inputRow(label, input, hint) {
    return h('label', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: label }), input, hint ? h('span', { class: 'vp-hint', text: hint }) : null]);
  }
  function section(title, kids, cls) {
    return h('div', { class: 'vp-sec' + (cls ? ' ' + cls : '') }, [title ? h('h3', { class: 'vp-sec-h', text: title }) : null, kids]);
  }
  function notice(kind, text, kids) {
    return h('div', { class: 'vp-note vp-note-' + kind, attrs: { role: kind === 'error' ? 'alert' : null } }, [icon(kind === 'info' ? 'shield' : 'alert', 16), h('div', { class: 'vp-note-tx' }, [h('span', { text: text }), kids])]);
  }

  function fmtWhen(iso) {
    var ms = Date.parse(String(iso || ''));
    if (!Number.isFinite(ms)) return '';
    var d = new Date(ms);
    var now = new Date();
    var y = new Date(); y.setDate(y.getDate() - 1);
    var same = function (a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
    var time = d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
    if (same(d, now)) return T('p.today', { time: time });
    if (same(d, y)) return T('p.yesterday', { time: time });
    return d.toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // ── toast, dialog, clipboard ─────────────────────────────

  var toastTimer = null;
  function toast(text, kind) {
    var t = $('vp-toast');
    t.textContent = text;
    t.className = 'vp-toast' + (kind ? ' is-' + kind : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, kind === 'error' ? 6000 : 3200);
  }

  /** An own dialog (sandboxed frames have no modals) → Promise<boolean>. */
  function ask(text, okLabel, o) {
    var x = o || {};
    return new Promise(function (resolve) {
      var back = $('vp-dialog');
      clear(back);
      back.onclick = null;
      var done = function (v) { back.hidden = true; clear(back); document.removeEventListener('keydown', onKey, true); resolve(v); };
      var onKey = function (e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } };
      var ok = btn(okLabel, function () { done(true); }, { primary: !x.danger, danger: !!x.danger });
      back.appendChild(h('div', { class: 'vp-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': x.title || text } }, [
        x.title ? h('h3', { text: x.title }) : null,
        h('p', { text: text }),
        h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { done(false); }), ok]),
      ]));
      back.hidden = false;
      document.addEventListener('keydown', onKey, true);
      ok.focus();
    });
  }

  /**
   * Copies text: first the old way (a hidden text area + execCommand, which works in a sandboxed frame during the
   * click), then navigator.clipboard (needs the host's permission). The frame cannot clear the clipboard later.
   */
  function copyText(text, label) {
    var value = String(text == null ? '' : text);
    if (!value) { toast(T('err.empty'), 'error'); return; }
    var ok = false;
    var ta = h('textarea', { class: 'vp-clip', attrs: { readonly: true, 'aria-hidden': 'true', tabindex: '-1' } });
    ta.value = value;
    document.body.appendChild(ta);
    try {
      ta.select();
      ta.setSelectionRange(0, value.length);
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    ta.value = '';
    document.body.removeChild(ta);
    if (ok) { toast(T('p.copied', { label: label })); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(function () { toast(T('p.copied', { label: label })); }, function () { toast(T('p.copy_failed'), 'error'); });
      return;
    }
    toast(T('p.copy_failed'), 'error');
  }

  function saveFile(text, type, name) {
    if (!window.GC || typeof window.GC.saveFile !== 'function') { toast(T('p.save_unsupported'), 'error'); return Promise.resolve(false); }
    return window.GC.saveFile(new Blob([text], { type: type }), name).then(function () { return true; }, function () { toast(T('p.save_failed'), 'error'); return false; });
  }

  // ── API ──────────────────────────────────────────────────

  function codeErr(code, extra) { var e = new Error(code); e.code = code; e.extra = extra || null; return e; }

  function api(method, path, body) {
    if (!window.GC || typeof window.GC.call !== 'function') return Promise.reject(codeErr('network'));
    return window.GC.call(method, path, body).then(function (r) {
      if (!r || r.ok !== true) throw codeErr(L.errorCode(r) || 'invalid_answer', r);
      return r;
    }, function (e) {
      throw codeErr(L.failureCode(e), e && e.data);
    });
  }

  function errText(e) {
    var code = (e && e.code) || 'failed';
    var k = 'err.' + code;
    return CTX.texts && CTX.texts[k] ? T(k) : T('err.generic', { code: code });
  }

  // ── state ────────────────────────────────────────────────

  var S = {
    phase: 'loading',     // loading · login · failed · intro · setup · setup_key · locked · recover · recover_pw · recover_key · open
    account: null,
    keys: null,           // { userKey, publicKey, secretKey } — memory only
    vaultKeys: new Map(), // vault id → Map(keyRev → key)
    recoverNote: null,    // 'gone' · 'pending' · 'unsure' · 'done': how a recovery ended that a lock cut short (recoverOf: which one)
    recoverOf: null,
    damagedPw: null,      // the userKeyPw the right password opened without finding a key in it
    known: new Map(),     // vault id → { kind, rev, key } (knownKey), until the lock
    personal: null,       // the one personal vault of this unlock
    data: L.emptyState(),
    entries: [],          // decrypted: { id, vaultId, rev, keyRev, trashed, trashedAt, updatedAt, updatedBy, device, data }
    views: [],            // [{ vault, name }]
    unreadable: 0,
    decrypted: new Map(),
    epoch: 0,             // +1 on every lock / unlock: late answers of an earlier session are dropped
    lastInput: Date.now(),
    filter: { vaultId: 'all', query: '', tag: null, untagged: false }, // 1.7.0: tag (as shown) or untagged ("Ohne Tag")
    selected: null,
    pane: { kind: 'none' },
    reveal: {},
    setup: null,          // { body, keys, recoveryKey } before POST account
    newKey: null,         // a recovery key to show (after a recovery)
    people: null,
    emergency: null,      // an opened emergency access: { id, grantor, vaults, entries }
    busy: false,
    syncing: null,
  };

  var me = function () { var p = S.data.vaults.filter(function (v) { return v.kind === 'personal'; })[0]; return p ? p.ownerId : null; };
  var vaultOf = function (id) { return S.data.vaults.filter(function (v) { return v.id === id; })[0] || null; };
  var viewOf = function (id) { return S.views.filter(function (x) { return x.vault.id === id; })[0] || null; };
  function vaultName(id) {
    var x = viewOf(id);
    if (!x) return '…';
    return x.name || (x.vault.kind === 'personal' ? T('p.personal') : '…');
  }
  var entryOf = function (id) { return S.entries.filter(function (e) { return e.id === id; })[0] || null; };

  function keysOf(v) {
    if (!S.keys || !v) return new Map();
    var m = S.vaultKeys.get(v.id);
    if (!m) { m = new Map(); S.vaultKeys.set(v.id, m); }
    if (!m.has(v.keyRev)) { try { m.set(v.keyRev, VC.openSealed(v.sealedKey, S.keys.publicKey, S.keys.secretKey)); } catch (e) { /* not ours */ } }
    if (v.pending && v.pending.sealedKey && !m.has(v.pending.keyRev)) {
      try { m.set(v.pending.keyRev, VC.openSealed(v.pending.sealedKey, S.keys.publicKey, S.keys.secretKey)); } catch (e) { /* not ours */ }
    }
    return m;
  }
  /**
   * 1.8.1: the vault's key of now as this tab knows it → { rev, key }, or null. Known is the key it had when the tab was
   * unlocked and every one a holder of the key before made; the personal vault keeps its one key. In this tab only: it has
   * no storage, an unlock starts anew (README "Kryptoformat").
   */
  function knownKey(v) {
    var k = S.known.get(v.id);
    var cur = keysOf(v).get(v.keyRev);
    if (!cur) return null;
    if (v.kind === 'personal') {
      if (!S.personal) S.personal = v.id;
      if (S.personal !== v.id) return null;
    }
    if (!k) { k = { kind: v.kind, rev: v.keyRev, key: Uint8Array.from(cur) }; S.known.set(v.id, k); }
    if (k.kind !== v.kind) return null;
    if (v.keyRev !== k.rev) {
      if (v.kind === 'personal' || v.keyRev !== k.rev + 1 || !VC.follows(v.sealedKey, cur, S.keys.publicKey, k.key, v.id, v.keyRev)) return null;
      VC.wipe(k.key);
      k.rev = v.keyRev;
      k.key = Uint8Array.from(cur);
    } else if (!same(cur, k.key)) return null;
    return { keyRev: k.rev, key: k.key };
  }
  /** The key a save uses now → { keyRev, key }; throws: 'locked', 'key_check', 'rekeying' (during a key change not to follow here). */
  function writeKey(v) {
    if (!S.keys || !v || !keysOf(v).get(v.keyRev)) throw codeErr('locked');
    var k = knownKey(v);
    if (!k) throw codeErr('key_check');
    if (!v.pending) return k;
    var next = keysOf(v).get(v.pending.keyRev);
    if (v.kind === 'personal' || !next || v.pending.keyRev !== k.keyRev + 1 || !VC.follows(v.pending.sealedKey, next, S.keys.publicKey, k.key, v.id, v.pending.keyRev)) throw codeErr('rekeying');
    return { keyRev: v.pending.keyRev, key: next };
  }
  var same = function (a, b) { return VC.b64(a) === VC.b64(b); };
  /** A vault made in this tab: its key is known before the server hears of it. */
  function putKey(vaultId, kind, key) {
    S.vaultKeys.set(vaultId, new Map([[1, Uint8Array.from(key)]]));
    S.known.set(vaultId, { kind: kind, rev: 1, key: Uint8Array.from(key) });
    if (kind === 'personal') S.personal = vaultId;
  }

  function decryptBlob(v, id, rev, keyRev, blob) {
    var key = keysOf(v).get(keyRev);
    if (!key || !blob) return null;
    // 1.6.0: a type of a later version is kept (read-only), not counted as unreadable
    try { return L.normalizeEntry(VC.decryptItem(key, { id: id, vaultId: v.id, rev: rev, blob: blob }), { keepUnknown: true }); } catch (e) { return null; }
  }

  /** The decrypted lists from the encrypted copy (an unchanged blob is not decrypted again). */
  function rebuild() {
    if (!S.keys) { S.entries = []; S.views = []; S.decrypted.clear(); S.unreadable = 0; return; }
    var byId = new Map(S.data.vaults.map(function (v) { return [v.id, v]; }));
    var views = [];
    S.data.vaults.forEach(function (v) {
      var key = keysOf(v).get(v.keyRev);
      if (!key) return;
      knownKey(v);
      var name = null;
      try { name = VC.decryptName(key, v.id, v.nameEnc); } catch (e) { /* shown as … */ }
      views.push({ vault: v, name: name });
    });
    var out = [];
    var unreadable = 0;
    S.data.items.forEach(function (it) {
      var v = byId.get(it.vaultId);
      if (it.state === 'purged' || !v) return;
      var c = S.decrypted.get(it.id);
      var data = c && c.blob === it.blob ? c.data : decryptBlob(v, it.id, it.rev, it.keyRev, it.blob);
      if (!data) { unreadable++; return; }
      S.decrypted.set(it.id, { blob: it.blob, data: data });
      out.push({ id: it.id, vaultId: it.vaultId, rev: it.rev, keyRev: it.keyRev, trashed: it.state === 'trash', trashedAt: it.trashedAt, updatedAt: it.updatedAt, updatedBy: it.updatedBy, device: it.device, data: data });
    });
    var keep = new Set(out.map(function (e) { return e.id; }));
    Array.from(S.decrypted.keys()).forEach(function (id) { if (!keep.has(id)) S.decrypted.delete(id); });
    var coll = function (a, b) { return String(a || '').localeCompare(String(b || ''), 'de', { sensitivity: 'base' }); };
    S.views = views.sort(function (a, b) { return a.vault.kind === b.vault.kind ? coll(a.name, b.name) : a.vault.kind === 'personal' ? -1 : 1; });
    S.entries = out.sort(function (a, b) { return coll(a.data.title, b.data.title); });
    S.unreadable = unreadable;
    if (S.filter.vaultId && ['all', 'favorites', 'trash', 'expiring', 'backup_low'].indexOf(S.filter.vaultId) < 0 && !byId.has(S.filter.vaultId)) S.filter.vaultId = 'all';
  }

  // ── session: lock, activity ──────────────────────────────

  function wipeAll() {
    if (S.keys) VC.wipe(S.keys);
    S.keys = null;
    S.vaultKeys.forEach(function (m) { VC.wipe(m); });
    S.vaultKeys.clear();
    S.known.forEach(function (k) { VC.wipe(k.key); });
    S.known.clear();
    S.personal = null;
    if (S.setup) { VC.wipe(S.setup.keys); S.setup = null; }
    if (S.emergency) S.emergency = null;
    S.newKey = null;
    S.recovery = null;
    S.syncing = null;
    S.decrypted.clear();
    S.entries = [];
    S.views = [];
    S.data = L.emptyState();
    S.people = null;
    S.selected = null;
    S.pane = { kind: 'none' };
    S.reveal = {};
    S.filter = { vaultId: 'all', query: '', tag: null, untagged: false };
    S.shares = null;
    S.hideNoteHint = false;
    S.hideBackupHint = false;
    S.backupAsk = null;
    S.epoch++;
  }

  /** Forget every key and everything decrypted; the DOM that showed it is emptied. */
  function lock(reason) {
    var had = !!(S.keys || S.setup);
    // a new password and recovery key were shown: the locked page says which ones count
    if (S.recovery) {
      S.recoverNote = !S.recovery.sent ? 'gone' : S.busy ? 'pending' : 'unsure';
      S.recoverOf = S.recovery;
    }
    stopTicker();
    stopQr();
    stopBackup();
    wipeAll();
    ['vp-nav', 'vp-rows', 'vp-detail', 'vp-screen', 'vp-dialog', 'vp-tagbar', 'vp-filterline'].forEach(function (id) { clear($(id)); });
    $('vp-dialog').hidden = true;
    $('vp-tagbar').hidden = true;
    $('vp-filterline').hidden = true;
    $('vp-q').value = '';
    // a toast may name an entry or a person: gone with the rest
    clearTimeout(toastTimer);
    $('vp-toast').hidden = true;
    $('vp-toast').textContent = '';
    if (S.phase !== 'loading' && S.phase !== 'login' && S.phase !== 'failed') S.phase = S.account ? 'locked' : 'intro';
    S.lockReason = had ? reason : null;
    render();
  }

  function touch() { S.lastInput = Date.now(); }
  ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, touch, { capture: true, passive: true }); });
  setInterval(function () {
    // not while a recovery key is on screen: copying it down by hand may take longer (nothing is sent before
    // "Ich habe ihn sicher aufbewahrt"; closing the tab still locks)
    if (S.phase === 'setup_key' || S.phase === 'recover_key') return;
    if ((S.keys || S.setup) && Date.now() - S.lastInput >= LOCK_MS) lock('timeout');
  }, 5000);
  window.addEventListener('pagehide', function () { if (S.keys || S.setup) lock('closed'); });

  // ── sync ─────────────────────────────────────────────────

  /** Every page of GET sync from `since` (smaller pages when an answer is too large for the host). */
  function pull(vaultId, since, epoch) {
    var from = since;
    var limit = 200;
    var guard = 0;
    function step() {
      if (epoch !== S.epoch) return Promise.resolve(false);
      if (++guard > 1000) return Promise.reject(codeErr('failed'));
      var q = 'sync?since=' + from + '&limit=' + limit + (vaultId ? '&vault=' + encodeURIComponent(vaultId) : '');
      return api('GET', q).then(function (raw) {
        if (epoch !== S.epoch) return false;
        var page = L.parseSync(raw);
        if (!page) throw codeErr('invalid_answer');
        S.data = L.mergePage(S.data, page);
        if (page.account) S.account = page.account;
        if (!page.more && !vaultId) S.data.seq = page.next;
        if (!page.more) return true;
        from = page.next;
        return step();
      }, function (e) {
        if ((e.code === 'plugin_error' || e.code === 'failed') && limit > 5) { limit = Math.max(5, Math.floor(limit / 4)); return step(); }
        throw e;
      });
    }
    return step();
  }

  /** Fetch what changed (and the entries of vaults shared since), then redraw. One at a time. */
  function syncAll() {
    // a sync started before a lock belongs to that session: a new one runs for this one
    if (S.syncing && S.syncing.epoch === S.epoch) return S.syncing.promise;
    var epoch = S.epoch;
    var run = { epoch: epoch, promise: null };
    S.syncing = run;
    run.promise = pull(null, S.data.seq, epoch).then(function (ok) {
      if (!ok) return false;
      var fresh = (S.data.fresh || []).slice();
      return fresh.reduce(function (p, id) {
        return p.then(function (go) {
          if (!go || !vaultOf(id)) return go;
          return pull(id, 0, epoch).then(function (done) {
            if (done) S.data = Object.assign({}, S.data, { fresh: S.data.fresh.filter(function (x) { return x !== id; }) });
            return done;
          });
        });
      }, Promise.resolve(true));
    }).then(function (ok) {
      if (ok && epoch === S.epoch) { rebuild(); refresh(); }
      return ok;
    }, function (e) {
      if (epoch === S.epoch && e.code === 'no_account') { S.account = null; lock('account'); }
      throw e;
    }).finally(function () { if (S.syncing === run) S.syncing = null; });
    return run.promise;
  }

  setInterval(function () { if (S.keys && S.phase === 'open' && !document.hidden) syncAll().catch(function () { /* next round */ }); }, SYNC_EVERY_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.keys && S.phase === 'open') syncAll().catch(function () {}); });

  // ── entries: save, trash, history ────────────────────────

  /**
   * Saves `data` as entry `id` on top of `baseRev` into `vaultId` (another vault moves it), encrypted with the key
   * a save must use now. stale_key → sync and encrypt again, once. conflict → the newer version goes into the copy
   * and the error carries it (extra.current).
   */
  function saveEntry(id, vaultId, data, baseRev) {
    var epoch = S.epoch;
    var tries = 0;
    function attempt() {
      if (epoch !== S.epoch) return Promise.reject(codeErr('locked'));
      var v = vaultOf(vaultId);
      if (!v) return Promise.reject(codeErr('not_found'));
      if (!L.canWrite(v)) return Promise.reject(codeErr('read_only'));
      // 1.6.0: an entry of a later version's type is never saved over here; an unknown type is never written
      var before = entryOf(id);
      if (before && !L.isKnownType(before.data.type)) return Promise.reject(codeErr('read_only'));
      if (!data || !L.isKnownType(data.type)) return Promise.reject(codeErr('invalid'));
      var w;
      try { w = writeKey(v); } catch (e) { return tries++ === 0 ? syncAll().then(attempt) : Promise.reject(e); }
      var keyRev = w.keyRev;
      var key = w.key;
      var blob;
      try { blob = VC.encryptItem(key, { vaultId: vaultId, itemId: id, rev: baseRev + 1 }, data); } catch (e) { return Promise.reject(codeErr(e.code === 'too_large' ? 'too_large' : 'invalid')); }
      var sent = { id: id, vaultId: vaultId, blob: blob, keyRev: keyRev, baseRev: baseRev };
      return api('POST', 'items', { items: [sent], device: DEVICE }).then(function (raw) {
        if (epoch !== S.epoch) throw codeErr('locked');
        var res = (L.parseSaveResults(raw) || [])[0];
        if (!res) throw codeErr('invalid_answer');
        var echoed = !res.ok && res.code === 'conflict' && res.current && res.current.blob === blob;
        if (res.ok || echoed) {
          S.data = L.savedItem(S.data, sent, echoed ? { rev: res.current.rev, seq: res.current.seq } : res, { updatedAt: new Date().toISOString(), updatedBy: me(), device: DEVICE });
          rebuild();
          return { id: id };
        }
        if (res.code === 'stale_key' && tries++ === 0) return syncAll().then(attempt);
        if (res.code === 'conflict' && res.current) {
          S.data = L.putItem(S.data, res.current);
          rebuild();
          throw codeErr('conflict', { current: res.current });
        }
        throw codeErr(res.code || 'failed');
      });
    }
    return attempt();
  }

  /** New entries (import) in batches ≤ 48 KB / ≤ 100 → { saved, failed }; stale_key → sync, encrypt again, once. */
  function saveMany(vaultId, list, onProgress) {
    var epoch = S.epoch;
    var saved = 0;
    var failed = 0;
    var total = list.length;
    function encryptAll(items) {
      var v = vaultOf(vaultId);
      if (!v || !L.canWrite(v)) throw codeErr('read_only');
      var w = writeKey(v);
      var keyRev = w.keyRev;
      var key = w.key;
      var out = [];
      items.forEach(function (x) {
        try { out.push({ data: x.data, save: { id: x.id, vaultId: vaultId, blob: VC.encryptItem(key, { vaultId: vaultId, itemId: x.id, rev: 1 }, x.data), keyRev: keyRev, baseRev: 0 } }); } catch (e) { failed++; }
      });
      return out;
    }
    function run(items, again) {
      var prepared = encryptAll(items);
      var stale = [];
      var groups = L.batches(prepared.map(function (p) { return p.save; }));
      var byId = new Map(prepared.map(function (p) { return [p.save.id, p]; }));
      return groups.reduce(function (p, batch) {
        return p.then(function () {
          if (epoch !== S.epoch) throw codeErr('locked');
          return api('POST', 'items', { items: batch, device: DEVICE }).then(function (raw) {
            var results = L.parseSaveResults(raw) || [];
            var got = new Map(results.map(function (r) { return [r.id, r]; }));
            batch.forEach(function (sent) {
              var r = got.get(sent.id);
              if (r && r.ok) { saved++; S.data = L.savedItem(S.data, sent, r, { updatedAt: new Date().toISOString(), updatedBy: me(), device: DEVICE }); }
              else if (r && r.code === 'stale_key' && !again) stale.push({ id: sent.id, data: byId.get(sent.id).data });
              else failed++;
            });
            if (onProgress) onProgress(saved + failed, total);
          }, function (e) {
            if (e.code === 'locked') throw e;
            failed += batch.length;
            if (onProgress) onProgress(saved + failed, total);
          });
        });
      }, Promise.resolve()).then(function () {
        if (!stale.length) return null;
        return syncAll().then(function () { return run(stale, true); });
      });
    }
    return run(list.map(function (d) { return { id: VC.newId(), data: d }; }), false).then(function () {
      rebuild();
      return { saved: saved, failed: failed };
    });
  }

  /**
   * 1.7.0: entries changed in place (a tag renamed or removed in „Tags verwalten“) in batches ≤ 48 KB / ≤ 100, each on
   * top of its revision; one in the trash stays there. conflict → the newer version goes into the copy, redo(entry)
   * changes it again and it is saved once more; stale_key → sync, encrypt again, once. → { saved, failed }
   */
  function saveUpdates(changes, redo, onProgress) {
    var epoch = S.epoch;
    var saved = 0;
    var failed = 0;
    var total = changes.length;
    var progress = function () { if (onProgress) onProgress((saved + failed) / Math.max(1, total)); };
    function encrypt(list) {
      var out = [];
      list.forEach(function (c) {
        var v = vaultOf(c.vaultId);
        var w = null;
        try { w = v && L.canWrite(v) ? writeKey(v) : null; } catch (e) { /* counted below */ }
        var keyRev = w ? w.keyRev : 0;
        var key = w ? w.key : null;
        if (!key || !c.data || !L.isKnownType(c.data.type)) { failed++; return; }
        try {
          out.push({ id: c.id, vaultId: c.vaultId, blob: VC.encryptItem(key, { vaultId: c.vaultId, itemId: c.id, rev: c.rev + 1 }, c.data), keyRev: keyRev, baseRev: c.rev });
        } catch (e) { failed++; }
      });
      return out;
    }
    function run(list, again) {
      if (epoch !== S.epoch) return Promise.reject(codeErr('locked'));
      var redoIds = [];
      var needSync = false;
      var groups = L.batches(encrypt(list));
      progress();
      return groups.reduce(function (p, batch) {
        return p.then(function () {
          if (epoch !== S.epoch) throw codeErr('locked');
          return api('POST', 'items', { items: batch, device: DEVICE }).then(function (raw) {
            if (epoch !== S.epoch) throw codeErr('locked');
            var got = new Map((L.parseSaveResults(raw) || []).map(function (r) { return [r.id, r]; }));
            batch.forEach(function (sent) {
              var r = got.get(sent.id);
              var echoed = !!(r && !r.ok && r.code === 'conflict' && r.current && r.current.blob === sent.blob);
              if (r && (r.ok || echoed)) {
                saved++;
                S.data = L.savedItem(S.data, sent, echoed ? { rev: r.current.rev, seq: r.current.seq } : r, { updatedAt: new Date().toISOString(), updatedBy: me(), device: DEVICE });
              } else if (r && !again && r.code === 'conflict' && r.current) {
                S.data = L.putItem(S.data, r.current);
                redoIds.push(sent.id);
              } else if (r && !again && r.code === 'stale_key') {
                needSync = true;
                redoIds.push(sent.id);
              } else failed++;
            });
            progress();
          }, function (e) {
            if (e.code === 'locked') throw e;
            failed += batch.length;
            progress();
          });
        });
      }, Promise.resolve()).then(function () {
        if (!redoIds.length) return null;
        return (needSync ? syncAll() : Promise.resolve()).then(function () {
          rebuild();
          var next = [];
          redoIds.forEach(function (id) {
            var e = entryOf(id);
            var data = e ? redo(e) : null;
            if (data) next.push({ id: id, vaultId: e.vaultId, rev: e.rev, data: data });
            else if (e) total--; // changed meanwhile so that nothing is left to do
            else failed++;
          });
          return run(next, true);
        });
      });
    }
    return run(changes, false).then(function () {
      rebuild();
      return { saved: saved, failed: failed };
    });
  }

  function itemCall(method, path) {
    var epoch = S.epoch;
    return api(method, path, method === 'POST' ? {} : undefined).then(function (raw) {
      if (epoch !== S.epoch) throw codeErr('locked');
      var item = L.parseItem(raw.item);
      if (!item) throw codeErr('invalid_answer');
      S.data = L.putItem(S.data, item);
      rebuild();
      return item;
    });
  }

  /** The earlier versions (≤ 10), decrypted → [{ rev, updatedAt, updatedBy, device, data }]. */
  function history(id) {
    var it = S.data.items.get(id);
    var v = it ? vaultOf(it.vaultId) : null;
    if (!it || !v) return Promise.reject(codeErr('not_found'));
    var epoch = S.epoch;
    return api('GET', 'items/' + encodeURIComponent(id) + '/history').then(function (raw) {
      if (epoch !== S.epoch) throw codeErr('locked');
      var list = L.parseHistory(raw);
      if (!list) throw codeErr('invalid_answer');
      return list.map(function (x) { return { rev: x.rev, updatedAt: x.updatedAt, updatedBy: x.updatedBy, device: x.device, data: decryptBlob(v, id, x.rev, x.keyRev, x.blob) }; })
        .filter(function (x) { return x.data; });
    });
  }

  // ── vaults, people ───────────────────────────────────────

  function applyVault(raw) {
    var v = L.parseVault(raw);
    if (!v) throw codeErr('invalid_answer');
    S.data = L.putVault(S.data, v);
    rebuild();
    return v;
  }

  function dropVault(id) {
    var m = S.vaultKeys.get(id);
    if (m) VC.wipe(m);
    S.vaultKeys.delete(id); // (S.known stays: should it be listed again, it is that vault)
    S.data = L.dropVault(S.data, id);
    rebuild();
  }

  function cleanName(name) {
    var n = String(name || '').trim();
    if (!n || n.length > 200) throw codeErr('invalid');
    return n;
  }

  function createVault(name) {
    var n = cleanName(name);
    var id = VC.newId();
    var key = VC.newVaultKey();
    var epoch = S.epoch;
    putKey(id, 'shared', key);
    return api('POST', 'vaults', { id: id, nameEnc: VC.encryptName(key, id, n), sealedKey: VC.sealKey(key, S.keys.publicKey) }).then(function (raw) {
      if (epoch !== S.epoch) throw codeErr('locked');
      var v = L.parseVault(raw.vault);
      if (!v || v.id !== id) throw codeErr('invalid_answer');
      S.data = L.putVault(S.data, v);
      rebuild();
      return v;
    }).finally(function () { VC.wipe(key); });
  }

  function renameVault(id, name) {
    var n = cleanName(name);
    var v = vaultOf(id);
    if (v && v.pending) return Promise.reject(codeErr('rekeying'));
    var key;
    try { key = writeKey(v).key; } catch (e) { return Promise.reject(e); }
    return api('PUT', 'vaults/' + encodeURIComponent(id), { nameEnc: VC.encryptName(key, id, n) }).then(function (raw) { return applyVault(raw.vault); });
  }

  /** Everyone one could share with → [{ id, name, publicKey, safety }] (the safety number of their key). */
  function loadPeople() {
    return api('GET', 'people').then(function (raw) {
      var list = L.parsePeople(raw);
      if (!list) throw codeErr('invalid_answer');
      S.people = list.map(function (p) {
        var safety = null;
        if (p.publicKey) { try { safety = VC.safetyNumber(p.publicKey); } catch (e) { safety = null; } }
        return { id: p.id, name: p.name, publicKey: safety ? p.publicKey : null, safety: safety };
      });
      return S.people;
    });
  }

  function addMember(vaultId, person, role) {
    var v = vaultOf(vaultId);
    if (v && v.pending) return Promise.reject(codeErr('rekeying'));
    var key;
    try { key = writeKey(v).key; } catch (e) { return Promise.reject(e); }
    if (!person.publicKey) return Promise.reject(codeErr('no_account'));
    return api('POST', 'vaults/' + encodeURIComponent(vaultId) + '/members', { userId: person.id, role: role, sealedKey: VC.sealKey(key, person.publicKey) })
      .then(function (raw) { return applyVault(raw.vault); });
  }

  // ── account: setup, unlock, recovery, password ───────────

  function loadAccount() {
    return api('GET', 'account').then(function (raw) {
      var a = L.parseAccountAnswer(raw);
      if (!a) throw codeErr('invalid_answer');
      S.account = a.account;
      return a.account;
    });
  }

  /** Keys are open: fetch everything, show the app. `personal` { id, key }: the vault just made in this tab. */
  function opened(keys, personal) {
    wipeAll();
    S.keys = keys;
    if (personal) putKey(personal.id, 'personal', personal.key);
    S.lastInput = Date.now();
    S.phase = 'open';
    S.recoverNote = null;
    S.recoverOf = null;
    S.data = Object.assign(L.emptyState(), { account: S.account });
    render();
    return syncAll().catch(function (e) { toast(errText(e), 'error'); });
  }

  /**
   * A copy of the user key for a KDF path (changePassword, recover): lock() zeroes S.keys in place while Argon2id
   * runs (the page stays responsive), and a body wrapping 32 zero bytes must never be sent. The caller wipes it.
   */
  function userKeyCopy() {
    if (!S.keys) throw codeErr('locked');
    return { userKey: S.keys.userKey.slice() };
  }

  /** Whether the account holds just what `b` (a PUT body) put there. */
  function holds(acc, b) { return acc.userKeyPw === b.userKeyPw && (b.userKeyRk == null || acc.userKeyRk === b.userKeyRk); }

  /**
   * PUT account with a body made in the session `epoch` — refused (locked) when the tab was locked meanwhile. A
   * stale rev (another device changed the account): once more on top of the current one; the wrapping does not
   * depend on rev.
   */
  function putAccount(body, epoch) {
    var tries = 0;
    function attempt(b) {
      if (epoch !== S.epoch || !S.keys || !S.account) return Promise.reject(codeErr('locked'));
      // the account this is for: the server looks at it
      return api('PUT', 'account', Object.assign({}, b, { publicKey: VC.b64(S.keys.publicKey) })).then(function (raw) {
        var acc = L.parseAccount(raw.account);
        if (!acc) throw codeErr('invalid_answer');
        S.account = acc;
        if (epoch !== S.epoch) throw codeErr('locked');
        return acc;
      }, function (e) {
        var cur = e.code === 'conflict' && e.extra ? L.parseAccount(e.extra.account) : null;
        if (!cur || tries++ > 0) throw e;
        if (epoch !== S.epoch || !S.keys) { S.account = cur; throw codeErr('locked'); }
        // the key has to be the one of that account
        if (!VC.isUserKey(cur, S.keys.userKey)) throw codeErr('key_mismatch');
        S.account = cur;
        if (holds(cur, b)) return cur; // an earlier try whose answer never came
        return attempt(Object.assign({}, b, { rev: cur.rev }));
      });
    }
    return attempt(body);
  }

  // ── rendering: top level ─────────────────────────────────

  var appHeight = function () {
    var sh = (window.screen && window.screen.availHeight) || 900;
    return Math.max(560, Math.min(980, sh - 230));
  };

  function render() {
    var phase = S.phase;
    $('vp-login').hidden = phase !== 'login';
    var screen = $('vp-screen');
    var app = $('vp-app');
    if (phase === 'open') {
      screen.hidden = true;
      clear(screen);
      app.hidden = false;
      app.style.setProperty('--vp-h', appHeight() + 'px');
      $('vp-cols').setAttribute('data-pane', S.pane.kind === 'none' ? 'list' : 'detail');
      refresh();
      return;
    }
    app.hidden = true;
    clear($('vp-nav')); clear($('vp-rows')); clear($('vp-detail')); clear($('vp-tagbar')); clear($('vp-filterline'));
    screen.hidden = phase === 'login';
    clear(screen);
    var body = ({
      loading: screenLoading, failed: screenFailed, intro: screenIntro, setup: screenSetup, setup_key: screenSetupKey,
      locked: screenLocked, recover: screenRecover, recover_pw: screenRecoverPw, recover_key: screenRecoverKey,
    }[phase] || screenLoading)();
    screen.appendChild(body);
    var f = screen.querySelector('[data-autofocus]');
    if (f) f.focus();
  }

  function card(kids, cls) { return h('div', { class: 'vp-card' + (cls ? ' ' + cls : '') }, kids); }
  function heroIcon(name) { return h('div', { class: 'vp-hero-ic' }, [icon(name, 30)]); }

  function screenLoading() { return card([h('p', { class: 'vp-muted', text: T('p.loading') })], 'vp-center'); }

  function screenFailed() {
    return card([heroIcon('alert'), h('h2', { text: T('p.unavailable') }), h('p', { class: 'vp-muted', text: S.failText || '' }), btn(T('p.retry'), boot, { primary: true })], 'vp-center');
  }

  function screenIntro() {
    return card([
      heroIcon('shield'),
      h('h2', { text: T('p.intro_title') }),
      h('p', { class: 'vp-muted', text: T('p.intro_text') }),
      btn(T('p.intro_start'), function () { S.phase = 'setup'; render(); }, { primary: true }),
    ], 'vp-center');
  }

  /** Password + repeat with the strength meter; → { node, value(), ok() } */
  function masterFields(labels, onChange) {
    var pw = h('input', { type: 'password', class: 'vp-input', attrs: { autocomplete: 'new-password', 'data-autofocus': true, spellcheck: 'false' } });
    var rep = h('input', { type: 'password', class: 'vp-input', attrs: { autocomplete: 'new-password', spellcheck: 'false' } });
    var meter = h('div', { class: 'vp-meter', attrs: { 'aria-hidden': 'true' } }, [h('span'), h('span'), h('span'), h('span')]);
    var strengthTx = h('span', { class: 'vp-hint' });
    var hint = h('span', { class: 'vp-hint' });
    var showBtn = ibtn('eye', T('p.reveal'), function () {
      var show = pw.type === 'password';
      pw.type = show ? 'text' : 'password';
      rep.type = pw.type;
    });
    function update() {
      var v = pw.value;
      var s = v ? L.passwordStrength(v) : null;
      var level = { weak: 1, fair: 2, strong: 3, very_strong: 4 }[s] || 0;
      meter.className = 'vp-meter is-' + level;
      strengthTx.textContent = v ? T('strength.' + s) + ' · ' + T('strength.chars', { chars: Array.from(v).length }) : '';
      var c = L.masterCheck(v, rep.value);
      hint.textContent = c.hint ? T('setup.' + c.hint) : '';
      hint.className = 'vp-hint' + (c.hint === 'pw_match' ? ' is-good' : c.hint ? ' is-bad' : '');
      if (onChange) onChange(c.ok);
    }
    pw.addEventListener('input', update);
    rep.addEventListener('input', update);
    var node = h('div', { class: 'vp-form' }, [
      h('label', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: labels[0] }), h('span', { class: 'vp-pw' }, [pw, showBtn]), meter, strengthTx]),
      inputRow(labels[1], rep, null),
      hint,
    ]);
    return { node: node, value: function () { return pw.value; }, ok: function () { return L.masterCheck(pw.value, rep.value).ok; }, clear: function () { pw.value = ''; rep.value = ''; } };
  }

  function progressBar() {
    var bar = h('div', { class: 'vp-progress', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, [h('span')]);
    bar.set = function (f) {
      var pct = Math.round(Math.max(0, Math.min(1, f)) * 100);
      bar.firstChild.style.width = pct + '%';
      bar.setAttribute('aria-valuenow', String(pct));
    };
    return bar;
  }

  function screenSetup() {
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var status = h('p', { class: 'vp-muted', hidden: true });
    var bar = progressBar();
    bar.hidden = true;
    var next;
    var m = masterFields([T('setup.pw_label'), T('setup.pw_repeat')], function (ok) { next.disabled = !ok || S.busy; });
    next = btn(T('p.next'), function () {
      if (!m.ok() || S.busy) return;
      S.busy = true;
      next.disabled = true;
      err.textContent = '';
      status.hidden = false;
      status.textContent = T('setup.creating');
      bar.hidden = false;
      var epoch = S.epoch;
      VC.createAccount(m.value(), T('p.personal'), { onProgress: bar.set }).then(function (made) {
        S.busy = false;
        m.clear();
        if (epoch !== S.epoch) { VC.wipe(made.keys); return; }
        S.setup = made;
        S.phase = 'setup_key';
        render();
      }, function (e) {
        S.busy = false;
        status.hidden = true;
        bar.hidden = true;
        next.disabled = false;
        err.textContent = errText(e);
      });
    }, { primary: true, disabled: true });
    return card([
      h('span', { class: 'vp-step', text: T('setup.step', { n: 1, total: 2 }) }),
      h('h2', { text: T('setup.pw_title') }),
      h('p', { class: 'vp-muted', text: T('setup.pw_text') }),
      m.node,
      notice('warn', T('setup.warn_title'), h('span', { class: 'vp-muted', text: ' ' + T('setup.warn_text') })),
      status, bar, err,
      h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { if (!S.busy) { S.phase = 'intro'; render(); } }), next]),
    ], 'vp-narrow');
  }

  /** The recovery key with Kopieren, Als Textdatei speichern and the "kept it" check → { node } */
  function recoveryKeyBlock(key, onConfirm, confirmLabel) {
    var groups = L.recoveryGroups(key);
    var done = btn(confirmLabel, function () { if (check.checked) onConfirm(done); }, { primary: true, disabled: true });
    var check = h('input', { type: 'checkbox', on: { change: function () { done.disabled = !check.checked; } } });
    var fileText = [
      T('rk.file_title'), '', key, '', T('rk.file_text'), T('rk.file_date', { date: new Date().toLocaleDateString(LOCALE) }), '',
    ].join('\r\n');
    return h('div', { class: 'vp-form' }, [
      h('div', { class: 'vp-rk', attrs: { 'aria-label': T('rk.label') } }, groups.map(function (g) { return h('span', { text: g }); })),
      h('div', { class: 'vp-actions vp-actions-left' }, [
        btn(T('p.copy'), function () { copyText(key, T('rk.label')); }, { icon: 'copy' }),
        btn(T('rk.save_file'), function () { saveFile(fileText, 'text/plain', T('rk.file_name')); }, { icon: 'key' }),
      ]),
      h('ul', { class: 'vp-tips' }, [h('li', { text: T('rk.tip1') }), h('li', { text: T('rk.tip2') }), h('li', { text: T('rk.tip3') })]),
      h('label', { class: 'vp-check' }, [check, h('span', { text: T('rk.confirm') })]),
      h('div', { class: 'vp-actions' }, [done]),
    ]);
  }

  function screenSetupKey() {
    var made = S.setup;
    if (!made) { S.phase = 'intro'; return screenIntro(); }
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    return card([
      h('span', { class: 'vp-step', text: T('setup.step', { n: 2, total: 2 }) }),
      h('h2', { text: T('rk.title') }),
      h('p', { class: 'vp-muted', text: T('rk.text') }),
      recoveryKeyBlock(made.recoveryKey, function (button) {
        if (S.busy) return;
        S.busy = true;
        button.disabled = true;
        err.textContent = '';
        var epoch = S.epoch;
        api('POST', 'account', made.body).then(function (raw) {
          S.busy = false;
          if (epoch !== S.epoch) return;
          var acc = L.parseAccount(raw.account);
          if (!acc) throw codeErr('invalid_answer');
          S.account = acc;
          S.setup = null;
          var k = made.keys;
          opened({ userKey: k.userKey, publicKey: k.publicKey, secretKey: k.secretKey }, { id: made.body.personal.id, key: k.personalKey }).then(function () {
            VC.wipe(k.personalKey);
          });
        }).catch(function (e) {
          S.busy = false;
          button.disabled = false;
          if (e.code === 'exists') {
            VC.wipe(made.keys);
            S.setup = null;
            toast(T('setup.exists'), 'error');
            loadAccount().then(function () { S.phase = S.account ? 'locked' : 'intro'; render(); }, function () { S.phase = 'intro'; render(); });
            return;
          }
          err.textContent = errText(e);
        });
      }, T('setup.finish')),
      err,
      h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { if (!S.busy) { lock('cancel'); } })]),
    ], 'vp-narrow');
  }

  function screenLocked() {
    var pw = h('input', { type: 'password', class: 'vp-input', attrs: { autocomplete: 'current-password', 'data-autofocus': true, 'aria-label': T('unlock.password') } });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var bar = progressBar();
    bar.hidden = true;
    var go = btn(T('unlock.button'), submit, { primary: true, disabled: S.recoverNote === 'pending' }); // (until it is known which password counts)
    go.id = 'vp-unlock';
    var damaged = S.damagedPw && S.account && S.account.userKeyPw === S.damagedPw ? damagedBox() : null;
    function submit() {
      if (S.busy || !pw.value) return;
      S.busy = true;
      go.disabled = true;
      err.textContent = '';
      // it was about the password typed before
      S.damagedPw = null;
      if (damaged) damaged.hidden = true;
      bar.hidden = false;
      bar.set(0);
      var value = pw.value;
      var acc = S.account;
      var epoch = S.epoch;
      VC.unlock(acc, value, { onProgress: bar.set }).catch(function (e) {
        var damaged = !!e && e.code === 'user_key_damaged';
        if (!damaged && (!e || e.code !== 'decrypt')) throw e;
        if (damaged) S.damagedPw = acc.userKeyPw;
        // changed on another device meanwhile? ask once
        return loadAccount().catch(function (x) { throw damaged ? e : x; }).then(function (a) {
          if (!a) throw codeErr('no_account');
          if (a.rev === acc.rev) throw damaged ? e : codeErr('wrong_password');
          bar.set(0);
          return VC.unlock(a, value, { onProgress: bar.set }).catch(function (x) {
            if (!x || x.code !== 'user_key_damaged') throw codeErr('wrong_password');
            S.damagedPw = a.userKeyPw;
            throw x;
          });
        });
      }).then(function (keys) {
        S.busy = false;
        pw.value = '';
        value = '';
        if (epoch !== S.epoch) { VC.wipe(keys); return; }
        opened(keys);
      }, function (e) {
        S.busy = false;
        value = '';
        go.disabled = false;
        bar.hidden = true;
        if (e.code === 'no_account') { S.account = null; S.phase = 'intro'; render(); return; }
        if (e.code === 'user_key_damaged') { pw.value = ''; if (S.phase === 'locked') render(); return; }
        err.textContent = errText(e);
        pw.select();
      });
    }
    pw.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    return card([
      heroIcon('lock'),
      h('h2', { text: T('unlock.title') }),
      S.lockReason === 'timeout' ? h('p', { class: 'vp-muted', text: T('unlock.timed_out') }) : null,
      S.recoverNote ? h('div', { class: 'vp-note vp-note-info', attrs: { role: 'status' } }, [icon('shield', 16), h('div', { class: 'vp-note-tx', id: 'vp-recover-note', text: T('recover.' + S.recoverNote) })]) : null,
      damaged,
      h('p', { class: 'vp-muted', text: T('p.session_note') }),
      h('div', { class: 'vp-form' }, [inputRow(T('unlock.password'), pw, null), bar, err, h('div', { class: 'vp-actions' }, [go])]),
      h('button', { type: 'button', class: 'vp-link', text: T('unlock.forgot'), on: { click: function () { if (!S.busy) { S.phase = 'recover'; render(); } } } }),
    ], 'vp-center vp-narrow');
  }

  /** The password is right, but what is stored with it holds no key: what opens the vault now, and what to leave alone. */
  function damagedBox() {
    return notice('error', T('damaged.title'), [
      h('p', { text: T('damaged.other') }),
      h('p', { text: T('damaged.keep') }),
      btn(T('damaged.recover'), function () { if (!S.busy) { S.phase = 'recover'; render(); } }),
    ]);
  }

  function screenRecover() {
    var input = h('textarea', { class: 'vp-input vp-mono', rows: 3, attrs: { autocomplete: 'off', spellcheck: 'false', 'data-autofocus': true, 'aria-label': T('recover.key') } });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var go = btn(T('p.next'), function () {
      if (S.busy) return;
      err.textContent = '';
      if (!L.recoveryComplete(input.value)) { err.textContent = T('recover.typo'); return; }
      S.busy = true;
      go.disabled = true;
      var epoch = S.epoch;
      // the account as it is now: another device may have set a new recovery key since this page was opened
      loadAccount().then(function (a) {
        S.busy = false;
        go.disabled = false;
        if (epoch !== S.epoch || S.phase !== 'recover') return;
        if (!a) { S.phase = 'intro'; render(); return; }
        var keys;
        try { keys = VC.unlockWithRecovery(a, input.value); } catch (e) {
          var code = e && e.code;
          err.textContent = T(code === 'recovery_key' || code === 'recovery_key_damaged' ? 'err.' + code : 'err.wrong_recovery');
          return;
        }
        input.value = '';
        wipeAll();
        S.keys = keys;
        S.lastInput = Date.now();
        S.phase = 'recover_pw';
        render();
      }, function (e) {
        S.busy = false;
        go.disabled = false;
        err.textContent = errText(e);
      });
    }, { primary: true });
    return card([
      h('h2', { text: T('recover.title') }),
      h('p', { class: 'vp-muted', text: T('recover.text') }),
      h('div', { class: 'vp-form' }, [inputRow(T('recover.key'), input, null), err]),
      h('div', { class: 'vp-actions' }, [btn(T('p.back'), function () { if (!S.busy) { S.phase = 'locked'; render(); } }), go]),
    ], 'vp-narrow');
  }

  function screenRecoverPw() {
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var bar = progressBar();
    bar.hidden = true;
    var go;
    var m = masterFields([T('recover.new_pw'), T('setup.pw_repeat')], function (ok) { go.disabled = !ok || S.busy; });
    go = btn(T('p.save'), function () {
      if (!m.ok() || S.busy) return;
      S.busy = true;
      go.disabled = true;
      err.textContent = '';
      bar.hidden = false;
      var value = m.value();
      var epoch = S.epoch;
      var k;
      // only made here: PUT account follows once the new recovery key was shown and kept (screenRecoverKey) —
      // the old one stays valid until then
      Promise.resolve().then(function () {
        k = userKeyCopy();
        bar.set(0);
        return VC.recover(S.account, k, value, { onProgress: bar.set });
      }).finally(function () { if (k) VC.wipe(k); }).then(function (r) {
        S.busy = false;
        value = '';
        m.clear();
        if (epoch !== S.epoch || !S.keys) return;
        S.recovery = { body: r.body, sent: false, open: false }; // open: a try ended without an answer
        S.newKey = r.recoveryKey;
        S.phase = 'recover_key';
        render();
      }, function (e) {
        S.busy = false;
        go.disabled = false;
        bar.hidden = true;
        err.textContent = errText(e);
      });
    }, { primary: true, disabled: true });
    return card([
      h('h2', { text: T('recover.new_pw') }),
      h('p', { class: 'vp-muted', text: T('recover.new_pw_text') }),
      m.node, bar, err,
      h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { if (!S.busy) lock('cancel'); }), go]),
    ], 'vp-narrow');
  }

  // answers that leave no doubt: nothing was changed. Everything else (no answer, …) leaves it open
  var REFUSED = ['conflict', 'key_mismatch', 'locked', 'invalid', 'login_required', 'forbidden', 'no_account', 'not_found', 'too_large', 'rate_limited'];

  /** The answer came after the tab was locked: the note on the locked page says how it ended. */
  function lateNote(rec) {
    if (S.recoverOf !== rec) return;
    S.recoverNote = S.account && holds(S.account, rec.body) ? 'done' : rec.sent ? 'unsure' : 'gone';
    var el = $('vp-recover-note');
    if (el) el.textContent = T('recover.' + S.recoverNote);
    if (S.phase === 'locked' && $('vp-unlock')) $('vp-unlock').disabled = false;
  }

  function screenRecoverKey() {
    var key = S.newKey;
    if (!key || !S.keys || !S.recovery) { S.phase = 'locked'; return screenLocked(); }
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var counts = h('p', { text: T(S.recovery.open ? 'recover.unsure' : 'recover.note') });
    return card([
      h('h2', { text: T('recover.new_key_title') }),
      h('p', { class: 'vp-muted', text: T('rk.text') }),
      counts,
      recoveryKeyBlock(key, function (button) {
        if (S.busy) return;
        S.busy = true;
        button.disabled = true;
        err.textContent = '';
        var epoch = S.epoch;
        var rec = S.recovery;
        rec.sent = true;
        // now the new password and the new recovery key take effect (the old key stops working)
        putAccount(rec.body, epoch).then(function () {
          S.busy = false;
          if (epoch !== S.epoch) { lateNote(rec); return; }
          S.newKey = null;
          S.recovery = null;
          var keys = S.keys;
          S.keys = null;
          opened(keys);
        }, function (e) {
          S.busy = false;
          if (REFUSED.indexOf(e && e.code) < 0) rec.open = true;
          rec.sent = rec.open;
          if (epoch !== S.epoch) { lateNote(rec); return; }
          button.disabled = false;
          if (rec.open) counts.textContent = T('recover.unsure');
          err.textContent = errText(e) + (rec.open ? ' ' + T('recover.again') : '');
        });
      }, T('rk.done')),
      err,
      h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { if (!S.busy) lock('cancel'); })]),
    ], 'vp-narrow');
  }

  // ── rendering: the app ───────────────────────────────────

  /** Redraw nav and list; the detail pane only when it shows an entry (forms keep what is typed). */
  function refresh() {
    if (S.phase !== 'open') return;
    renderNav();
    renderList();
    if (['none', 'entry'].indexOf(S.pane.kind) >= 0) renderDetail();
  }

  function setPane(kind, extra) {
    S.pane = Object.assign({ kind: kind }, extra || {});
    S.reveal = {};
    $('vp-cols').setAttribute('data-pane', kind === 'none' ? 'list' : 'detail');
    renderDetail();
    renderNav();
    var d = $('vp-detail');
    if (d.scrollTop) d.scrollTop = 0;
  }

  function navItem(label, count, active, onClick, ic) {
    return h('button', { type: 'button', class: 'vp-nav-it', attrs: { 'aria-current': active ? 'true' : null }, on: { click: onClick } }, [
      ic ? icon(ic, 16) : null, h('span', { class: 'vp-nav-l', text: label }), count == null ? null : h('span', { class: 'vp-nav-c', text: String(count) }),
    ]);
  }

  /** A decrypted entry's list summary, worked out once per decrypted copy (rebuild makes new entry objects). */
  function summaryOf(e) {
    if (!e.summary) Object.defineProperty(e, 'summary', { value: L.entrySummary(e), enumerable: false });
    return e.summary;
  }

  function counts() {
    var c = { all: 0, favorites: 0, trash: 0, byVault: {}, apikeys: 0, expiring: 0, backups: 0, backupLow: 0 };
    S.entries.forEach(function (e) {
      if (e.trashed) { c.trash++; return; }
      c.all++;
      if (e.data.fav) c.favorites++;
      if (e.data.type === 'apikey') c.apikeys++;
      c.byVault[e.vaultId] = (c.byVault[e.vaultId] || 0) + 1;
    });
    var sums = S.entries.map(summaryOf);
    c.expiring = L.dueSummaries(sums, Date.now()).length;
    // 1.8.0: entries with backup codes, and those with 2 or fewer left
    c.backups = sums.filter(function (e) { return !e.trashed && e.backupTotal != null; }).length;
    c.backupLow = L.backupLowSummaries(sums).length;
    return c;
  }

  function pickFilter(id) {
    S.filter.vaultId = id;
    S.selected = null;
    S.emergency = null;
    setPane('none');
    renderList();
  }

  function renderNav() {
    var nav = $('vp-nav');
    clear(nav);
    if (S.emergency) {
      var em = S.emergency;
      nav.appendChild(h('div', { class: 'vp-nav-h', text: T('em.view_title', { name: em.grantor.name }) }));
      nav.appendChild(navItem(T('p.all'), em.entries.filter(function (e) { return !e.trashed; }).length, S.filter.vaultId === 'all', function () { S.filter.vaultId = 'all'; renderNav(); renderList(); }));
      em.vaults.forEach(function (v) {
        nav.appendChild(navItem(v.name || (v.kind === 'personal' ? T('p.personal') : '…'), em.entries.filter(function (e) { return !e.trashed && e.vaultId === v.id; }).length, S.filter.vaultId === v.id, function () { S.filter.vaultId = v.id; renderNav(); renderList(); }));
      });
      nav.appendChild(h('div', { class: 'vp-nav-sep' }));
      nav.appendChild(navItem(T('em.close_view'), null, false, function () { closeEmergencyView(); }, 'back'));
      return;
    }
    var c = counts();
    var f = S.filter.vaultId;
    nav.appendChild(h('div', { class: 'vp-nav-h', text: T('p.vaults') }));
    nav.appendChild(navItem(T('p.all'), c.all, f === 'all', function () { pickFilter('all'); }));
    if (c.favorites) nav.appendChild(navItem(T('p.favorites'), c.favorites, f === 'favorites', function () { pickFilter('favorites'); }));
    S.views.forEach(function (x) {
      nav.appendChild(navItem(vaultName(x.vault.id), c.byVault[x.vault.id] || 0, f === x.vault.id, function () { pickFilter(x.vault.id); }));
    });
    nav.appendChild(navItem(T('p.trash'), c.trash, f === 'trash', function () { pickFilter('trash'); }, 'trash'));
    // 1.6.0: "Läuft bald ab" — API keys whose reminder is due (worked out here after the unlock; the server knows no date);
    // 1.8.0: under „Fällig“ with „Wenige Backup-Codes“ (2 or fewer left)
    var due = c.apikeys || f === 'expiring';
    var low = c.backups || f === 'backup_low';
    if (due || low) {
      nav.appendChild(h('div', { class: 'vp-nav-sep' }));
      nav.appendChild(h('div', { class: 'vp-nav-h', text: T('bk.nav_due') }));
      if (due) nav.appendChild(navItem(T('exp.nav'), c.expiring, f === 'expiring', function () { pickFilter('expiring'); }, 'clock'));
      if (low) nav.appendChild(navItem(T('bk.nav'), c.backupLow, f === 'backup_low', function () { pickFilter('backup_low'); }, 'shield'));
    }
    nav.appendChild(h('div', { class: 'vp-nav-sep' }));
    var k = S.pane.kind;
    nav.appendChild(navItem(T('p.manage_vaults'), null, k === 'vaults' || k === 'vault', function () { setPane('vaults'); }, 'users'));
    nav.appendChild(navItem(T('tags.manage'), null, k === 'tags', function () { setPane('tags'); }, 'tag'));
    nav.appendChild(navItem(T('p.emergency'), null, k === 'emergency', function () { setPane('emergency'); }, 'lifebuoy'));
    nav.appendChild(navItem(T('p.import_export'), null, k === 'transfer', function () { setPane('transfer'); }, 'swap'));
    nav.appendChild(navItem(T('p.change_pw'), null, k === 'password', function () { setPane('password'); }, 'key'));
  }

  /** The round letter of an entry; 1.6.0: an API key shows a key, an entry of a later version a "?". */
  function avatar(title, big, type) {
    var cls = big ? ' is-big' : '';
    if (type === 'apikey') return h('span', { class: 'vp-av vp-tone-4' + cls, attrs: { 'aria-hidden': 'true' } }, [icon('key', big ? 24 : 18)]);
    if (type && !L.isKnownType(type)) return h('span', { class: 'vp-av vp-tone-2' + cls, attrs: { 'aria-hidden': 'true' }, text: '?' });
    return h('span', { class: 'vp-av vp-tone-' + L.tone(title) + cls, attrs: { 'aria-hidden': 'true' }, text: L.letter(title) });
  }

  function currentList() {
    if (S.emergency) {
      return S.emergency.entries.map(summaryOf).filter(function (e) { return !e.trashed; });
    }
    return S.entries.map(summaryOf);
  }

  /** The expiry of a list summary (an API key), or null. */
  function summaryExpiry(e) {
    return e.type === 'apikey' && e.expires ? L.expiryInfo({ type: 'apikey', fields: { expires: e.expires, remind: String(e.remind) } }, Date.now()) : null;
  }

  /** A list row's second line and its mark: [text, tag] where tag = null | [kind, text]. */
  function rowLine(e, expiringList) {
    if (!e.known) return [T('unknown.sub'), ['warn', T('unknown.tag')]];
    if (e.type !== 'apikey') return [e.sub || T('type.' + e.type), null];
    var x = summaryExpiry(e);
    var parts = [e.service || e.envName, envLabel(e.environment)];
    if (expiringList && x) parts.push(x.state === 'expired' ? T('exp.since', { date: fmtDay(x.expires) }) : fmtDay(x.expires));
    else parts.push(e.keyIdHint);
    var line = parts.filter(Boolean).join(' · ') || T('type.apikey');
    if (!x || x.state === 'ok') return [line, null];
    if (x.state === 'expired') return [line, ['crit', T('exp.tag_expired')]];
    if (x.days === 0) return [line, ['warn', expiringList ? T('exp.today') : T('exp.tag_today')]];
    return [line, ['warn', expiringList ? P('exp.in_days', x.days) : P('exp.tag_soon', x.days)]];
  }

  /** 1.8.0: the badge of a row with backup codes: „7/10“ (yellow at 2 or fewer left, red at none). */
  function rowBackup(e) {
    if (e.backupTotal == null) return null;
    var st = L.backupState(e.backupTotal, e.backupLeft);
    return h('span', { class: 'vp-tag vp-bk-badge' + (st === 'empty' ? ' is-crit' : st === 'low' ? ' is-warn' : ''), attrs: { title: T('bk.badge_title', { left: e.backupLeft, total: e.backupTotal }) }, text: e.backupLeft + '/' + e.backupTotal });
  }

  /** "1 API-Key ist abgelaufen, 2 laufen bald ab." — the notice above the list, or ''. */
  function expiryBannerText(list) {
    var due = L.dueSummaries(list, Date.now());
    if (!due.length) return '';
    var expired = due.filter(function (e) { var x = summaryExpiry(e); return x && x.state === 'expired'; }).length;
    var soon = due.length - expired;
    if (expired && soon) return P('exp.banner_expired', expired) + ', ' + P('exp.banner_soon_more', soon) + '.';
    return (expired ? P('exp.banner_expired', expired) : P('exp.banner_soon', soon)) + '.';
  }

  // ── tags in the list (1.7.0) ─────────────────────────────

  /** Up to two tags of a list row and "+n" (the chosen tag marked). */
  function rowTags(tags, hitKey) {
    var list = tags || [];
    if (!list.length) return null;
    var kids = list.slice(0, 2).map(function (t) { return h('span', { class: 'vp-rtag' + (hitKey && L.tagKey(L.cleanTag(t)) === hitKey ? ' is-hit' : ''), text: t }); });
    if (list.length > 2) kids.push(h('span', { class: 'vp-rtag is-more', text: '+' + (list.length - 2) }));
    return h('span', { class: 'vp-rtags', attrs: { title: list.join(', ') } }, kids);
  }

  /** One tag at a time (null: none); "Ohne Tag" is its own choice. The vault, favourites and search stay (AND). */
  function pickTag(tag, untagged) {
    S.filter.tag = tag || null;
    S.filter.untagged = !tag && untagged === true;
    renderList();
  }

  function tagChip(label, count, on, onClick, cls) {
    return h('button', { type: 'button', class: 'vp-tchip' + (cls ? ' ' + cls : ''), attrs: { 'aria-pressed': String(!!on) }, on: { click: onClick } }, [
      label, ' ', h('span', { class: 'n', text: String(count) }),
    ]);
  }

  /**
   * The chips over the list: the tags of what the vault / favourites / search leave, with their counts (0: hidden,
   * except the chosen one); more than 8 → the 8 most used and „Alle Tags …“; „Ohne Tag“; „Verwalten“. No bar while no
   * entry has a tag.
   */
  function renderTagBar(stock, base) {
    var bar = $('vp-tagbar');
    clear(bar);
    var selKey = S.filter.tag ? L.tagKey(L.cleanTag(S.filter.tag)) : null;
    if (!L.tagIndex(stock).length && !selKey && !S.filter.untagged) { bar.hidden = true; return; }
    var index = L.tagIndex(base);
    var shown = index.length > 8 ? L.topTags(index, 8) : index;
    if (selKey && !shown.some(function (it) { return it.key === selKey; })) {
      var sel = index.filter(function (it) { return it.key === selKey; })[0] || { tag: S.filter.tag, key: selKey, count: 0 };
      shown = shown.concat([sel]).sort(function (a, b) { return L.compareTags(a.tag, b.tag); });
    }
    bar.appendChild(h('span', { class: 'vp-tagbar-ic', attrs: { 'aria-hidden': 'true' } }, [icon('tag', 15)]));
    shown.forEach(function (it) {
      var on = it.key === selKey;
      bar.appendChild(tagChip(it.tag, it.count, on, function () { pickTag(on ? null : it.tag); }));
    });
    if (index.length > 8) bar.appendChild(h('button', { type: 'button', class: 'vp-tchip is-more', text: T('tags.all_tags'), on: { click: function () { allTagsDialog(index); } } }));
    var none = base.filter(function (e) { return !(e.tags || []).length; }).length;
    if (none || S.filter.untagged) bar.appendChild(tagChip(T('tags.none'), none, S.filter.untagged, function () { pickTag(null, !S.filter.untagged); }, 'is-none'));
    if (!S.emergency) bar.appendChild(h('button', { type: 'button', class: 'vp-link vp-tagbar-manage', text: T('tags.manage_short'), on: { click: function () { setPane('tags'); } } }));
    bar.hidden = false;
  }

  /** „Alle Tags …“: every tag of the current choice with a search field; a click filters. */
  function allTagsDialog(index) {
    var list = h('div', { class: 'vp-tpick' });
    var q = h('input', { type: 'search', placeholder: T('tags.search'), attrs: { 'aria-label': T('tags.search'), autocomplete: 'off', spellcheck: 'false', 'data-autofocus': true }, on: { input: function () { draw(); } } });
    var close;
    function draw() {
      clear(list);
      var k = L.tagKey(q.value.trim());
      var hits = index.filter(function (it) { return !k || it.key.indexOf(k) >= 0; });
      if (!hits.length) list.appendChild(h('p', { class: 'vp-hint', text: T('p.no_results') }));
      hits.forEach(function (it) {
        var on = !!S.filter.tag && L.tagKey(L.cleanTag(S.filter.tag)) === it.key;
        list.appendChild(tagChip(it.tag, it.count, on, function () { close(); pickTag(on ? null : it.tag); }));
      });
    }
    draw();
    close = openDialog(function (closeIt) {
      return [
        h('h3', { text: T('tags.all_title') }),
        h('label', { class: 'vp-search vp-search-pane' }, [h('span', { class: 'vp-search-ic', attrs: { 'aria-hidden': 'true' } }, [icon('search', 16)]), q]),
        list,
        h('div', { class: 'vp-actions' }, [btn(T('p.close'), closeIt)]),
      ];
    }, { label: T('tags.all_title') });
  }

  /** The name of the list's scope for the filter line / the empty text: a vault, „Favoriten“, … (null: all). */
  function scopeName(vid) {
    if (!vid || vid === 'all') return null;
    if (vid === 'favorites') return T('p.favorites');
    if (vid === 'trash') return T('p.trash');
    if (vid === 'expiring') return T('exp.nav');
    if (vid === 'backup_low') return T('bk.nav');
    if (S.emergency) {
      var v = S.emergency.vaults.filter(function (x) { return x.id === vid; })[0];
      return v ? v.name || (v.kind === 'personal' ? T('p.personal') : '…') : '…';
    }
    return vaultName(vid);
  }

  /** „Tresor Haushalt · Tag Netzwerk · 2 von 6 Einträgen · Filter zurücksetzen“ while a tag is chosen. */
  function renderFilterLine(vid, shown, of) {
    var line = $('vp-filterline');
    clear(line);
    if (!(S.filter.tag && L.cleanTag(S.filter.tag)) && !S.filter.untagged) { line.hidden = true; return; }
    var name = scopeName(vid);
    var isVault = name && ['favorites', 'trash', 'expiring', 'backup_low'].indexOf(vid) < 0;
    var parts = [isVault ? T('tags.line_vault') + ' ' : null, h('b', { text: name || T('tags.line_all') }), ' · '];
    if (S.filter.untagged) parts.push(h('b', { text: T('tags.none') }));
    else parts.push(T('tags.line_tag') + ' ', h('b', { text: L.cleanTag(S.filter.tag) }));
    parts.push(' · ' + P('tags.line_count', of, { shown: shown }));
    line.appendChild(icon('tag', 14));
    line.appendChild(h('span', null, parts));
    line.appendChild(h('button', { type: 'button', class: 'vp-link', text: T('tags.reset'), on: { click: function () { pickTag(null); } } }));
    line.hidden = false;
  }

  function emptyTagText(vid) {
    var name = scopeName(vid);
    if (S.filter.untagged) return name ? T('tags.empty_none_in', { vault: name }) : T('tags.empty_none');
    var tag = L.cleanTag(S.filter.tag);
    return name ? T('tags.empty_tag_in', { tag: tag, vault: name }) : T('tags.empty_tag', { tag: tag });
  }

  function renderList() {
    var rows = $('vp-rows');
    clear(rows);
    var q = $('vp-q');
    var f = S.filter.vaultId;
    var placeholder = f === 'all' || f === 'favorites' || S.emergency ? T('p.search') : f === 'trash' ? T('p.search_in', { name: T('p.trash') }) : f === 'expiring' ? T('p.search_in', { name: T('exp.nav') }) : f === 'backup_low' ? T('p.search_in', { name: T('bk.nav') }) : T('p.search_in', { name: vaultName(f) });
    q.placeholder = placeholder;
    q.setAttribute('aria-label', placeholder);
    var writable = S.views.some(function (x) { return L.canWrite(x.vault); });
    $('vp-new').hidden = !!S.emergency || !writable || f === 'trash';
    var banner = $('vp-list-banner');
    clear(banner);
    banner.hidden = true;
    if (S.emergency) {
      banner.hidden = false;
      banner.appendChild(notice('info', T('em.read_only')));
    } else {
      if (S.unreadable) banner.appendChild(notice('warn', P('p.unreadable', S.unreadable)));
      // 1.6.0: API keys that expired or expire soon — reminded here after the unlock, never by the server
      var all = currentList();
      var expText = expiryBannerText(all);
      if (expText) {
        banner.appendChild(notice('warn', expText, f === 'expiring' ? null : h('div', { class: 'vp-actions vp-actions-left' }, [
          h('button', { type: 'button', class: 'vp-link', text: T('exp.show'), on: { click: function () { pickFilter('expiring'); } } }),
        ])));
      }
      // 1.8.0: entries whose backup codes run out („Bei 2 Diensten fast keine Backup-Codes mehr“)
      var lowList = S.hideBackupHint ? [] : L.backupLowSummaries(all);
      if (lowList.length && f !== 'trash') {
        banner.appendChild(notice('warn', P('bk.banner', lowList.length), h('div', { class: 'vp-actions vp-actions-left' }, [
          f === 'backup_low' ? null : h('button', { type: 'button', class: 'vp-link', text: T('exp.show'), on: { click: function () { pickFilter('backup_low'); } } }),
          h('button', { type: 'button', class: 'vp-link', text: T('conv.hide'), on: { click: function () { S.hideBackupHint = true; renderList(); } } }),
        ])));
      }
      // notes that seem to hold API keys ("In API-Key umwandeln"), in vaults one may write
      var keyNotes = S.hideNoteHint ? [] : all.filter(function (e) { return !e.trashed && e.secretNotes > 0 && L.canWrite(vaultOf(e.vaultId)); });
      if (keyNotes.length && f !== 'trash') {
        banner.appendChild(notice('info', P('conv.banner', keyNotes.length), h('div', { class: 'vp-actions vp-actions-left' }, [
          h('button', { type: 'button', class: 'vp-link', text: T('conv.check'), on: { click: function () { S.selected = keyNotes[0].id; setPane('entry', { id: keyNotes[0].id }); renderList(); } } }),
          h('button', { type: 'button', class: 'vp-link', text: T('conv.hide'), on: { click: function () { S.hideNoteHint = true; renderList(); } } }),
        ])));
      }
      banner.hidden = !banner.firstChild;
    }
    var stock = currentList();
    var vid = S.emergency && ['all'].indexOf(f) < 0 && !S.emergency.vaults.some(function (v) { return v.id === f; }) ? 'all' : f;
    var listFilter = { vaultId: vid, query: S.filter.query, now: Date.now() };
    var plainSections = L.listSections(stock, listFilter);
    // 1.7.0: what the vault / favourites / search leave (the tag chips count in it), then the tag on top (AND)
    var base = plainSections.length ? plainSections[plainSections.length - 1].items : [];
    var tagOn = !!((S.filter.tag && L.cleanTag(S.filter.tag)) || S.filter.untagged);
    var sections = tagOn ? L.listSections(stock, Object.assign({ tag: S.filter.tag, untagged: S.filter.untagged }, listFilter)) : plainSections;
    var total = sections.reduce(function (n, s) { return n + s.items.length; }, 0);
    renderTagBar(stock, base);
    renderFilterLine(vid, total, base.length);
    if (!total) {
      if (tagOn && !S.filter.query) {
        rows.appendChild(h('div', { class: 'vp-empty' }, [h('p', { text: emptyTagText(vid) }), h('button', { type: 'button', class: 'vp-link', text: T('tags.reset'), on: { click: function () { pickTag(null); } } })]));
        return;
      }
      rows.appendChild(h('p', { class: 'vp-empty', text: S.filter.query ? T('p.no_results') : f === 'trash' ? T('trash.empty') : f === 'expiring' ? T('exp.empty') : f === 'backup_low' ? T('bk.empty') : T('p.empty') }));
      return;
    }
    var hitKey = S.filter.tag ? L.tagKey(L.cleanTag(S.filter.tag)) : null;
    sections.forEach(function (s) {
      if (sections.length > 1 || s.key === 'favorites' || s.key === 'expiring' || s.key === 'backup_low') rows.appendChild(h('div', { class: 'vp-rows-h', text: T('p.section_' + s.key) }));
      var box = h('div', { class: 'vp-rows-box' });
      s.items.forEach(function (e) {
        var line = rowLine(e, s.key === 'expiring');
        box.appendChild(h('button', {
          type: 'button', class: 'vp-row', attrs: { role: 'listitem', 'aria-current': S.selected === e.id && S.pane.kind !== 'none' ? 'true' : null },
          on: { click: function () { S.selected = e.id; setPane('entry', { id: e.id }); renderList(); } },
        }, [
          avatar(e.title, false, e.type),
          h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: e.title || T('p.untitled') }), h('span', { class: 'vp-row-s', text: line[0] })]),
          rowTags(e.tags, hitKey),
          line[1] ? h('span', { class: 'vp-tag is-' + line[1][0], text: line[1][1] }) : null,
          rowBackup(e),
          e.fav ? h('span', { class: 'vp-row-fav', attrs: { 'aria-label': T('fav.on') } }, [icon('star', 14)]) : null,
        ]));
      });
      rows.appendChild(box);
    });
  }

  function paneHead(title, back) {
    return h('div', { class: 'vp-pane-head' }, [
      h('button', { type: 'button', class: 'vp-ib vp-back', attrs: { 'aria-label': T('p.back'), title: T('p.back') }, on: { click: back || function () { S.selected = null; setPane('none'); renderList(); } } }, [icon('back', 18)]),
      h('h2', { text: title }),
    ]);
  }

  function renderDetail() {
    var d = $('vp-detail');
    clear(d);
    stopTicker();
    stopQr();
    var k = S.pane.kind;
    var node;
    if (k === 'entry') node = paneEntry(S.pane.id);
    else if (k === 'edit') node = paneEdit();
    else if (k === 'history') node = paneHistory(S.pane.id);
    else if (k === 'vaults') node = paneVaults();
    else if (k === 'vault') node = paneVault(S.pane.id);
    else if (k === 'emergency') node = paneEmergency();
    else if (k === 'transfer') node = paneTransfer();
    else if (k === 'password') node = panePassword();
    else if (k === 'tags') node = paneTags();
    else node = h('div', { class: 'vp-placeholder' }, [heroIcon('shield'), h('b', { text: T('p.pick_title') }), h('span', { class: 'vp-muted', text: T('p.pick_text') })]);
    d.appendChild(node);
    var f = d.querySelector('[data-autofocus]');
    if (f) f.focus();
  }

  // ── detail of an entry ───────────────────────────────────

  var ticker = null;
  function stopTicker() { clearInterval(ticker); ticker = null; }
  function startTicker(fn) { stopTicker(); fn(); ticker = setInterval(fn, 1000); }

  function totpRow(label, value) {
    var p = L.parseTotp(value);
    var code = h('span', { class: 'vp-code' });
    var left = h('span', { class: 'vp-hint' });
    var ring = h('span', { class: 'vp-ring' });
    if (!p) return fieldRow(label, h('span', { class: 'vp-hint is-bad', text: T('totp.invalid') }), []);
    var cur = '';
    startTicker(function () {
      var c = L.totpCode(p, Date.now());
      cur = c.code;
      code.textContent = L.prettyCode(c.code);
      left.textContent = T('totp.left', { seconds: c.secondsLeft });
      ring.style.setProperty('--vp-left', String(c.secondsLeft / c.period));
    });
    return fieldRow(label, h('span', { class: 'vp-totp' }, [code, ring, left]), [ibtn('copy', T('p.copy_label', { label: label }), function () { copyText(cur, label); })]);
  }

  function fieldRow(label, valueNode, actions, cls) {
    return h('div', { class: 'vp-frow' }, [h('span', { class: 'vp-flabel', text: label }), h('span', { class: 'vp-fval' + (cls ? ' ' + cls : '') }, [valueNode]), h('span', { class: 'vp-facts' }, actions || [])]);
  }

  /** o: { card (•••• 1234), multiline (a private key: its lines kept when shown), masked (the text shown concealed) } */
  function secretRow(revealKey, label, value, o) {
    var x = o || {};
    var shown = !!S.reveal[revealKey];
    var hidden = function () { return x.masked != null ? x.masked : x.card ? L.maskedNumber(value) : L.mask(value); };
    var cls = function (now) { return (x.masked != null ? 'vp-pre' : 'vp-secret') + (now ? ' is-shown' : '') + (x.multiline && now ? ' vp-pre' : ''); };
    var val = h('span', { class: cls(shown), text: shown ? value : hidden() });
    var toggle = ibtn(shown ? 'eyeOff' : 'eye', shown ? T('p.conceal') : T('p.reveal'), function () {
      S.reveal[revealKey] = !S.reveal[revealKey];
      var now = !!S.reveal[revealKey];
      val.textContent = now ? value : hidden();
      val.className = cls(now);
      clear(toggle);
      toggle.appendChild(icon(now ? 'eyeOff' : 'eye', 16));
      toggle.setAttribute('aria-label', now ? T('p.conceal') : T('p.reveal'));
      toggle.setAttribute('title', now ? T('p.conceal') : T('p.reveal'));
    }, { pressed: shown });
    return fieldRow(label, val, [toggle, ibtn('copy', T('p.copy_label', { label: label }), function () { copyText(value, label); })]);
  }

  function plainRow(label, value, multiline, mono) {
    return fieldRow(label, h('span', { class: [multiline ? 'vp-pre' : '', mono ? 'vp-mono' : ''].filter(Boolean).join(' '), text: value }), [ibtn('copy', T('p.copy_label', { label: label }), function () { copyText(value, label); })]);
  }

  /**
   * The rows of an entry's fields, URLs, apps, custom fields, tags and notes (read view, also in history). 1.7.0
   * o.onTag(tag): a tag chip filters the list; o.onEdit: „Tags bearbeiten“.
   */
  function entryRows(data, prefix, o) {
    var x = o || {};
    var rows = [];
    var fields = data.fields || {};
    var defs = L.FIELDS[data.type] || [];
    var known = new Set();
    // 1.6.0: an entry of a later version's type — every field masked (its notes and custom fields as usual)
    if (!L.isKnownType(data.type)) {
      Object.keys(fields).forEach(function (k) { if (fields[k]) rows.push(secretRow(prefix + ':' + k, k, fields[k], { multiline: fields[k].indexOf('\n') >= 0 })); });
      defs = [];
    }
    defs.forEach(function (f) {
      known.add(f.key);
      var v = fields[f.key];
      if (!v || f.quiet) return;
      var label = data.type === 'apikey' ? apiLabel(data, f.key) : T('field.' + f.key);
      if (f.check) { if (L.fieldOn(v)) rows.push(plainRow(label, T('field.on'))); return; }
      if (f.env) { rows.push(fieldRow(label, h('span', { class: 'vp-chip', text: envLabel(v) || v }), [])); return; }
      if (f.chips) {
        var chips = v.split(/[,\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
        rows.push(fieldRow(label, h('span', { class: 'vp-chips' }, chips.map(function (c) { return h('span', { class: 'vp-chip', text: c }); })), [ibtn('copy', T('p.copy_label', { label: label }), function () { copyText(v, label); })]));
        return;
      }
      if (f.expiry) {
        var x = L.expiryInfo(data, Date.now());
        rows.push(fieldRow(label, h('span', { text: x ? fmtDay(x.expires) + ' · ' + daysText(x) : v }), [], x && x.state === 'expired' ? 'is-crit' : x && x.state === 'soon' ? 'is-warn' : ''));
        return;
      }
      if (f.day) { rows.push(fieldRow(label, h('span', { text: fmtDay(v) }), [])); return; }
      if (f.totp) rows.push(prefix ? secretRow(prefix + ':' + f.key, label, v) : totpRow(label, v));
      else if (f.secret) rows.push(secretRow(prefix + ':' + f.key, label, v, { card: f.key === 'number', multiline: f.multiline }));
      else rows.push(plainRow(label, v, f.multiline || v.indexOf('\n') >= 0, f.mono));
    });
    // fields of another type (the type was changed in an app) stay visible (an unknown type's are all masked above)
    if (L.isKnownType(data.type)) Object.keys(fields).forEach(function (k) {
      if (known.has(k) || !fields[k]) return;
      var label = CTX.texts['field.' + k] ? T('field.' + k) : k;
      if (/password|pin|cvc|totp|number|secret/.test(k)) rows.push(secretRow(prefix + ':' + k, label, fields[k]));
      else rows.push(plainRow(label, fields[k]));
    });
    (data.urls || []).forEach(function (u, i) {
      rows.push(fieldRow(i ? '' : T('field.url'), h('span', { class: 'vp-url', text: u, attrs: { title: L.openableUrl(u) || u } }), [ibtn('copy', T('p.copy_label', { label: T('field.url') }), function () { copyText(u, T('field.url')); })]));
    });
    if (data.match === 'exact' && (data.urls || []).length) rows.push(plainRow(T('field.match'), T('match.exact')));
    (data.apps || []).forEach(function (a, i) { rows.push(plainRow(i ? '' : T('field.apps'), a)); });
    (data.custom || []).forEach(function (c, i) {
      var label = c.name || T('custom.unnamed');
      rows.push(c.secret ? secretRow(prefix + ':custom:' + i, label, c.value) : plainRow(label, c.value, c.value.indexOf('\n') >= 0));
    });
    // 1.8.0: backup codes in a read view without their section (history, another type): the counts only
    if (x.backupCount && data.backup !== undefined) {
      var bi = L.backupInfo(data);
      rows.push(fieldRow(T('bk.title'), h('span', { text: bi ? bkCountText(bi) : T('bk.foreign_short') }), []));
    }
    var tags = L.entryTags(data);
    if (tags.length) {
      rows.push(fieldRow(T('field.tags'), h('span', { class: 'vp-chips' }, tags.map(function (t) {
        if (!x.onTag) return h('span', { class: 'vp-rtag', text: t });
        return h('button', { type: 'button', class: 'vp-rtag', attrs: { title: T('tags.filter_by', { tag: t }) }, on: { click: function () { x.onTag(t); } } }, [icon('tag', 12), t]);
      })), x.onEdit ? [ibtn('edit', T('tags.edit'), x.onEdit)] : []));
    }
    if (data.notes) {
      // 1.6.0: a note whose lines hold API keys shows those values masked until "Anzeigen"
      var found = data.type === 'note' ? L.noteSecrets(data.notes).items : [];
      if (found.length) rows.push(secretRow(prefix + ':notes', T('field.notes'), data.notes, { masked: L.noteMasked(data.notes, found) }));
      else rows.push(fieldRow(T('field.notes'), h('span', { class: 'vp-pre', text: data.notes }), [ibtn('copy', T('p.copy_label', { label: T('field.notes') }), function () { copyText(data.notes, T('field.notes')); })]));
    }
    return rows;
  }

  function wifiQr(data) {
    var text = L.wifiQrText(data);
    var m = text ? L.qrMatrix(text) : null;
    if (!m) return null;
    var holder = h('div', { class: 'vp-qr' });
    var showBtn = btn(T('wifi.show_qr'), function () {
      clear(holder);
      var b = 2;
      var size = m.size + b * 2;
      var svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
      svg.setAttribute('width', '168');
      svg.setAttribute('height', '168');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', T('wifi.qr_label'));
      svg.setAttribute('shape-rendering', 'crispEdges');
      var bg = document.createElementNS(NS, 'rect');
      bg.setAttribute('width', String(size)); bg.setAttribute('height', String(size)); bg.setAttribute('fill', '#ffffff');
      svg.appendChild(bg);
      var d = '';
      for (var y = 0; y < m.size; y++) for (var x = 0; x < m.size; x++) if (m.data[y][x]) d += 'M' + (x + b) + ' ' + (y + b) + 'h1v1h-1z';
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', '#000000');
      svg.appendChild(path);
      holder.appendChild(svg);
      holder.appendChild(h('span', { class: 'vp-hint', text: T('wifi.qr_hint') }));
      showBtn.hidden = true;
    }, { icon: 'grid', small: true });
    return h('div', { class: 'vp-qr-box' }, [holder, showBtn]);
  }

  // ── Wi-Fi shares (1.4.0): „Freigabe auf Wandtablet“ / „Freigabe auf Portalseite“ ──
  // A share is a copy: this tab decrypts the entry and sends the network name, the security and the password
  // (L.wifiOf) — POST wifi-shares; the server keeps it for the chosen time (5 minutes, an hour, a day, until ended)
  // and shows it on the wall tablet (Familie plugin) or on the portal's start page to everyone there. The running
  // shares of the selected entry come from GET wifi-shares?item=<id> (S.shares); a share that no longer matches
  // the entry offers „Aktualisieren“ (duration 'keep').

  var SHARE_DURATIONS = ['5m', '1h', '24h', 'forever'];

  function loadShares(id) {
    var epoch = S.epoch;
    S.shares = { itemId: id, list: null, targets: { wall: false, portal: true }, error: null, at: Date.now() };
    return api('GET', 'wifi-shares?item=' + encodeURIComponent(id)).then(function (raw) {
      if (epoch !== S.epoch || !S.shares || S.shares.itemId !== id) return;
      var p = L.parseShares(raw);
      if (!p) throw codeErr('invalid_answer');
      S.shares.list = p.shares;
      S.shares.targets = p.targets;
    }).catch(function (e) {
      if (epoch !== S.epoch || !S.shares || S.shares.itemId !== id) return;
      S.shares.list = [];
      S.shares.error = errText(e);
    }).then(function () {
      if (epoch === S.epoch && S.selected === id) renderDetail();
    });
  }

  function leftLabel(expiresAt) {
    var l = L.shareLeft(expiresAt);
    if (!l) return T('share.forever');
    if (l.key === 'gone') return T('share.ended');
    return T('share.left_' + l.key, l.params);
  }

  /** The dialog: how long, and that everyone there sees the password → Promise<duration | null>. */
  function askShare(target, ssid) {
    return new Promise(function (resolve) {
      var back = $('vp-dialog');
      clear(back);
      var choice = '1h';
      var done = function (v) { back.hidden = true; clear(back); document.removeEventListener('keydown', onKey, true); resolve(v); };
      var onKey = function (e) { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
      var opts = h('div', { class: 'vp-share-durations', attrs: { role: 'radiogroup', 'aria-label': T('share.duration') } }, SHARE_DURATIONS.map(function (k) {
        return h('label', { class: 'vp-share-dur' }, [
          h('input', { type: 'radio', name: 'vp-share-dur', value: k, checked: k === choice, on: { change: function () { choice = k; } } }),
          h('span', { text: T('share.d_' + k) }),
        ]);
      }));
      var ok = btn(T('share.start'), function () { done(choice); }, { primary: true });
      back.appendChild(h('div', { class: 'vp-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': T('share.title_' + target) } }, [
        h('h3', { text: T('share.title_' + target) }),
        h('p', { text: T('share.ask', { name: ssid }) }),
        opts,
        notice('warn', T('share.warn_' + target)),
        h('p', { class: 'vp-hint', text: T('share.copy_hint') }),
        h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { done(null); }), ok]),
      ]));
      back.hidden = false;
      document.addEventListener('keydown', onKey, true);
      ok.focus();
    });
  }

  function startShare(e, target, duration) {
    var w = L.wifiOf(e.data);
    if (!w) return Promise.reject(codeErr('invalid'));
    var epoch = S.epoch;
    var body = { itemId: e.id, target: target, duration: duration, ssid: w.ssid, security: w.security, password: w.password, hidden: w.hidden };
    return api('POST', 'wifi-shares', body).then(function (r) {
      if (epoch !== S.epoch) throw codeErr('locked');
      return r;
    });
  }

  function sharePanel(e, writable) {
    var d = e.data;
    var w = L.wifiOf(d);
    if (!S.shares || S.shares.itemId !== e.id) { loadShares(e.id); }
    var sh = S.shares;
    var rows = [];
    if (!sh || sh.list === null) rows.push(h('span', { class: 'vp-muted', text: T('share.loading') }));
    else {
      if (sh.error) rows.push(notice('error', sh.error));
      sh.list.forEach(function (x) {
        var same = L.wifiSame(d, x);
        rows.push(h('div', { class: 'vp-share' }, [
          icon(x.target === 'wall' ? 'tablet' : 'globe', 18),
          h('div', { class: 'vp-share-tx' }, [
            h('b', { text: T('share.on_' + x.target) }),
            h('span', { class: 'vp-muted vp-share-left', attrs: { 'data-until': x.expiresAt || '' }, text: leftLabel(x.expiresAt) }),
            x.createdBy ? h('span', { class: 'vp-hint', text: T('share.by', { name: x.createdBy }) }) : null,
            same ? null : h('span', { class: 'vp-hint is-bad', text: T('share.stale') }),
          ]),
          x.canEnd && !same && w && !e.trashed ? btn(T('share.update'), function () {
            act(startShare(e, x.target, 'keep').then(function () { return loadShares(e.id); }), T('share.updated'));
          }, { small: true, icon: 'refresh' }) : null,
          x.canEnd ? btn(T('share.end'), function () {
            var epoch = S.epoch;
            act(api('DELETE', 'wifi-shares/' + encodeURIComponent(x.id)).then(function () {
              if (epoch === S.epoch) return loadShares(e.id);
            }), T('share.ended_toast'));
          }, { small: true, danger: true }) : null,
        ]));
      });
      if (!sh.list.length && !sh.error) rows.push(h('span', { class: 'vp-muted', text: T('share.none') }));
    }
    var running = sh && sh.list ? sh.list.map(function (x) { return x.target; }) : [];
    var actions = [];
    if (writable && !e.trashed && w && sh && sh.list) {
      ['wall', 'portal'].forEach(function (target) {
        if (running.indexOf(target) >= 0) return;
        if (target === 'wall' && !sh.targets.wall) return;
        actions.push(btn(T('share.title_' + target), function () {
          askShare(target, w.ssid).then(function (duration) {
            if (!duration) return;
            act(startShare(e, target, duration).then(function () { return loadShares(e.id); }), T('share.started_' + target));
          });
        }, { small: true, icon: target === 'wall' ? 'tablet' : 'globe' }));
      });
    }
    var kids = [h('div', { class: 'vp-shares' }, rows)];
    if (actions.length) kids.push(h('div', { class: 'vp-actions vp-actions-left' }, actions));
    if (writable && sh && sh.list && !sh.targets.wall && running.indexOf('wall') < 0) kids.push(h('p', { class: 'vp-hint', text: T('share.no_wall') }));
    return section(T('share.section'), kids, 'vp-share-sec');
  }

  // the countdowns of the shares on screen; one that is over → the list again
  setInterval(function () {
    var spans = document.querySelectorAll('.vp-share-left');
    var over = false;
    for (var i = 0; i < spans.length; i++) {
      var until = spans[i].getAttribute('data-until');
      if (!until) continue;
      var l = L.shareLeft(until);
      if (l && l.key === 'gone') over = true;
      spans[i].textContent = leftLabel(until);
    }
    if (over && S.shares && S.selected === S.shares.itemId && S.shares.list && Date.now() - (S.shares.at || 0) > 15000) loadShares(S.shares.itemId);
  }, 1000);

  var PRIMARY = { login: 'password', wifi: 'password', card: 'number', totp: 'totp', apikey: 'secret' };

  function paneEntry(id) {
    var e = S.emergency ? S.emergency.entries.filter(function (x) { return x.id === id; })[0] : entryOf(id);
    if (!e) return h('div', { class: 'vp-placeholder' }, [h('span', { class: 'vp-muted', text: T('err.not_found') })]);
    var d = e.data;
    var known = L.isKnownType(d.type);
    var v = S.emergency ? null : vaultOf(e.vaultId);
    var writable = !S.emergency && L.canWrite(v);
    // 1.6.0: an entry of a later version: read-only (trash / restore stay — they keep it as it is)
    var editable = writable && known;
    var sub = S.emergency ? T('em.read_only_short') : vaultName(e.vaultId) + (v && v.kind === 'shared' ? ' · ' + P('p.shared_with', Math.max(0, v.members.length - 1)) : '');
    var typeText = known ? T('type.' + d.type) : T('unknown.type', { type: d.type });
    var head = h('div', { class: 'vp-ehead' }, [
      h('button', { type: 'button', class: 'vp-ib vp-back', attrs: { 'aria-label': T('p.back'), title: T('p.back') }, on: { click: function () { S.selected = null; setPane('none'); renderList(); } } }, [icon('back', 18)]),
      avatar(d.title, true, d.type),
      h('div', { class: 'vp-ehead-tx' }, [h('h2', { text: d.title || T('p.untitled') }), h('span', { class: 'vp-muted', text: typeText + ' · ' + sub })]),
      editable && !e.trashed ? ibtn('star', d.fav ? T('fav.remove') : T('fav.add'), function () { toggleFav(e); }, { on: !!d.fav, pressed: !!d.fav }) : null,
      editable && !e.trashed ? btn(T('p.edit'), function () { startEdit(e); }, { icon: 'edit', small: true }) : null,
      !editable && !S.emergency ? h('span', { class: 'vp-tag', text: T('p.read_only') }) : null,
    ]);
    var kids = [head];
    if (!known) kids.push(notice('warn', T('unknown.title'), h('span', { class: 'vp-hint', text: T('unknown.text') })));
    if (d.type === 'apikey' && !e.trashed) {
      var ex = L.expiryInfo(d, Date.now());
      if (ex && ex.state !== 'ok') kids.push(expiryNotice(e, ex, editable));
    }
    // 1.8.0: backup codes — the warning, and codes in the note / a custom field to take over
    var bkInfo = known && L.backupPlace(d) ? L.backupInfo(d) : null;
    if (bkInfo) { var bn = bkNotice(e, bkInfo, editable); if (bn) kids.push(bn); }
    if (editable && !e.trashed && L.backupPlace(d)) { var bo = bkOfferNotice(e); if (bo) kids.push(bo); }
    if (d.type === 'note' && editable && !e.trashed) {
      var keys = L.noteSecrets(d.notes).items;
      if (keys.length) {
        kids.push(notice('info', P('conv.note_has', keys.length), h('div', { class: 'vp-actions vp-actions-left' }, [
          btn(T('conv.action'), function () { convertDialog(e); }, { small: true, icon: 'key' }),
        ])));
      }
    }
    if (e.trashed) {
      kids.push(notice('warn', T('trash.info'), writable ? h('div', { class: 'vp-actions vp-actions-left' }, [
        btn(T('trash.restore'), function () { act(itemCall('POST', 'items/' + encodeURIComponent(e.id) + '/restore'), T('trash.restored')); }, { small: true }),
        btn(T('trash.purge'), function () {
          ask(T('trash.purge_confirm', { title: d.title }), T('trash.purge'), { danger: true }).then(function (yes) {
            if (yes) act(itemCall('DELETE', 'items/' + encodeURIComponent(e.id)).then(function () { S.selected = null; setPane('none'); }), T('trash.purged'));
          });
        }, { small: true, danger: true }),
      ]) : null));
    }
    var grid = h('div', { class: 'vp-fields' }, entryRows(d, '', {
      // 1.7.0: a tag filters the list (the entry stays open; at phone width the list shows)
      onTag: function (t) { S.filter.tag = t; S.filter.untagged = false; $('vp-cols').setAttribute('data-pane', 'list'); renderList(); },
      onEdit: editable && !e.trashed && L.tagsEditable(d) ? function () { startEdit(e); } : null,
      backupCount: !L.backupPlace(d),
    }));
    var body = h('div', { class: 'vp-ebody' }, [grid, d.type === 'wifi' ? wifiQr(d) : null]);
    kids.push(body);
    if (known && L.backupPlace(d)) kids.push(backupSection(e, { writable: editable, readOnlyRole: !S.emergency && !!v && v.role === 'read' }));
    if (d.type === 'wifi' && !S.emergency) kids.push(sharePanel(e, writable));
    var primaryKey = PRIMARY[d.type];
    var primaryVal = primaryKey ? (d.fields || {})[primaryKey] : '';
    var actions = [];
    if (primaryVal) {
      var pLabel = d.type === 'apikey' ? apiLabel(d, primaryKey) : T('field.' + primaryKey);
      actions.push(btn(T('p.copy_label', { label: pLabel }), function () {
        if (primaryKey === 'totp') {
          var p = L.parseTotp(primaryVal);
          if (p) copyText(L.totpCode(p, Date.now()).code, pLabel); else toast(T('totp.invalid'), 'error');
        } else copyText(primaryVal, pLabel);
      }, { primary: true, icon: 'copy' }));
    }
    if (d.type === 'apikey') {
      var kid = String((d.fields || {}).keyId || '');
      if (kid) actions.push(btn(T('p.copy_label', { label: apiLabel(d, 'keyId') }), function () { copyText(kid, apiLabel(d, 'keyId')); }, { icon: 'copy' }));
      var env = L.envText(d);
      if (env) actions.push(btn(T('apikey.copy_env'), function () { copyText(env, T('apikey.env_label')); }, { icon: 'terminal' }));
    }
    if (actions.length) kids.push(h('div', { class: 'vp-actions vp-actions-left' }, actions));
    // honest: the apps clear a copied secret after 30 s; a sandboxed frame cannot clear the clipboard
    if (d.type === 'apikey' && primaryVal) kids.push(notice('info', T('apikey.clip_title'), h('span', { class: 'vp-hint', text: T('apikey.clip_text') })));
    var meta = fmtWhen(e.updatedAt);
    var metaText = !meta ? vaultName(e.vaultId) : e.device ? T('p.changed', { vault: S.emergency ? '' : vaultName(e.vaultId), when: meta, device: e.device }) : T('p.changed_short', { vault: S.emergency ? '' : vaultName(e.vaultId), when: meta });
    kids.push(h('div', { class: 'vp-meta' }, [
      h('span', { class: 'vp-muted', text: metaText.replace(/^ · /, '') }),
      !S.emergency ? h('button', { type: 'button', class: 'vp-link', text: T('history.link'), on: { click: function () { setPane('history', { id: e.id }); } } }) : null,
      writable && !e.trashed ? h('button', { type: 'button', class: 'vp-link is-danger', text: T('trash.action'), on: { click: function () {
        act(itemCall('POST', 'items/' + encodeURIComponent(e.id) + '/trash').then(function () { S.selected = null; setPane('none'); }), T('trash.moved', { title: d.title }));
      } } }) : null,
    ]));
    return h('div', { class: 'vp-pane' }, kids);
  }

  /** Runs an action, shows its outcome; redraws the app. */
  function act(promise, okText) {
    return promise.then(function (r) {
      if (okText) toast(okText);
      refresh();
      return r;
    }, function (e) {
      toast(errText(e), 'error');
      refresh();
      throw e;
    }).catch(function () { return null; });
  }

  function toggleFav(e) {
    var data = L.normalizeEntry(Object.assign({}, e.data, { fav: !e.data.fav }));
    act(saveEntry(e.id, e.vaultId, data, e.rev), null).then(function () { renderDetail(); });
  }

  // ── API key / secret (1.6.0) ─────────────────────────────
  //
  // Templates (preset) only change labels and suggestions; the formats are recognised in this frame (L.detectSecret)
  // and nothing about a key leaves it except the encrypted entry. The expiry is worked out here after the unlock:
  // the server never learns a date and sends no reminder.

  var presetKey = function (p) { return String(p || 'generic').replace(/-/g, '_'); };
  function presetOf(d) { var p = d && d.fields ? d.fields.preset : ''; return L.APIKEY_PRESETS.indexOf(p) >= 0 ? p : 'generic'; }
  /** The label of an API key's field: the secret and the key id are named by the template ("Token", "Access Key ID"). */
  function apiLabel(d, key) {
    if (key === 'secret') return T('apikey.secret.' + presetKey(presetOf(d)));
    if (key === 'keyId') return T('apikey.keyid.' + presetKey(presetOf(d)));
    return T('field.' + key);
  }
  function envLabel(env) { return L.APIKEY_ENVIRONMENTS.indexOf(env) >= 0 ? T('env.' + env) : ''; }
  /** "2027-03-05" → "05.03.2027" (the tab's language). */
  function fmtDay(iso) {
    var day = L.isoDay(String(iso || ''));
    if (!day) return String(iso || '');
    var p = day.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  /** "in 9 Tagen" · "heute" · "abgelaufen" of L.expiryInfo. */
  function daysText(x) {
    if (x.state === 'expired') return T('exp.expired_short');
    return x.days === 0 ? T('exp.today') : P('exp.in_days', x.days);
  }

  /** The notice at the top of an API key that expired or expires soon, with "Als rotiert markieren …". */
  function expiryNotice(e, x, editable) {
    var d = e.data;
    var expired = x.state === 'expired';
    var text = expired ? P('exp.note_expired', -x.days, { date: fmtDay(x.expires) }) : x.days === 0 ? T('exp.note_today', { date: fmtDay(x.expires) }) : P('exp.note_soon', x.days, { date: fmtDay(x.expires) });
    var acts = editable ? h('div', { class: 'vp-actions vp-actions-left' }, [
      btn(expired ? T('exp.new_value') : T('exp.mark_rotated'), function () { rotateDialog(e); }, { small: true, icon: 'refresh' }),
      expired && x.remind > 0 ? btn(T('exp.remind_off'), function () {
        var data = L.normalizeEntry(Object.assign({}, d, { fields: Object.assign({}, d.fields, { remind: '0' }) }));
        act(saveEntry(e.id, e.vaultId, data, e.rev), T('exp.remind_off_done')).then(function () { renderDetail(); });
      }, { small: true }) : null,
    ]) : null;
    return notice(expired ? 'error' : 'warn', text, [h('span', { class: 'vp-hint', text: expired ? T('exp.note_expired_hint') : T('exp.note_soon_hint') }), acts]);
  }

  /** An own modal over the tab (sandboxed frames have none) → close(). Escape and a click beside it close it. */
  function openDialog(kids, o) {
    var x = o || {};
    var back = $('vp-dialog');
    clear(back);
    var onKey = function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); close(); } };
    var close = function () {
      back.hidden = true; back.onclick = null; clear(back); document.removeEventListener('keydown', onKey, true);
      if (x.onClose) x.onClose();
    };
    back.appendChild(h('div', { class: 'vp-dialog' + (x.wide ? ' is-wide' : ''), attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': x.label || null } }, kids(close)));
    back.hidden = false;
    back.onclick = function (ev) { if (ev.target === back) close(); };
    document.addEventListener('keydown', onKey, true);
    var first = back.querySelector('[data-autofocus]') || back.querySelector('button');
    if (first) first.focus();
    return close;
  }

  /** The quick choices below "Läuft ab am": 30 Tage, 90 Tage, 1 Jahr, Läuft nicht ab → onPick(iso | ''). */
  function expirySeg(current, onPick) {
    var base = L.localDay();
    var choices = ['30d', '90d', '1y', 'never'];
    var buttons = choices.map(function (c) {
      return h('button', { type: 'button', attrs: { 'aria-pressed': 'false', 'data-choice': c }, text: T('exp.choice_' + c), on: { click: function () { onPick(L.expiryChoice(c, base)); mark(L.expiryChoice(c, base)); } } });
    });
    function mark(value) {
      buttons.forEach(function (b, i) {
        var c = choices[i];
        b.setAttribute('aria-pressed', String(c === 'never' ? !value : value === L.expiryChoice(c, base)));
      });
    }
    mark(current || '');
    return { node: h('div', { class: 'vp-seg' }, buttons), mark: mark };
  }

  /** The hint below a pasted secret: what its format looks like (checked in this frame only). */
  function detectHint(det, suggested) {
    if (!det) return '';
    var what = T('detect.' + det.kind.replace(/-/g, '_'));
    return suggested ? T('detect.hint_service', { what: what }) : T('detect.hint', { what: what });
  }

  /** "Schlüssel erneuert?" — a new value and expiry; "Zuletzt rotiert" = today; the earlier value stays in the history. */
  function rotateDialog(e) {
    var d = e.data;
    var label = apiLabel(d, 'secret');
    var old = String((d.fields || {}).secret || '');
    var day = L.localDay();
    var expires = '';
    var multi = presetOf(d) === 'ssh' || old.indexOf('\n') >= 0;
    var input = multi ? h('textarea', { class: 'vp-input vp-mono', rows: 4, attrs: { autocomplete: 'off', spellcheck: 'false', 'data-autofocus': true, 'aria-label': T('rotate.new', { label: label }) } })
      : h('input', { type: 'password', class: 'vp-input vp-mono', attrs: { autocomplete: 'off', spellcheck: 'false', 'data-autofocus': true, 'aria-label': T('rotate.new', { label: label }) } });
    var hint = h('span', { class: 'vp-hint' });
    var date = h('input', { type: 'date', class: 'vp-input', attrs: { 'aria-label': T('field.expires') } });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var seg = expirySeg('', function (v) { expires = v; date.value = v; });
    var setDate = function () { expires = L.isoDay(date.value) || ''; seg.mark(expires); };
    date.addEventListener('input', setDate);
    date.addEventListener('change', setDate);
    input.addEventListener('input', function () {
      var v = input.value;
      var det = L.detectSecret(v);
      if (!v.trim()) { hint.textContent = ''; hint.className = 'vp-hint'; return; }
      var same = v === old;
      hint.className = 'vp-hint ' + (same ? 'is-bad' : 'is-good');
      hint.textContent = same ? T('rotate.same') : T('rotate.different') + (det ? ' · ' + T('detect.' + det.kind.replace(/-/g, '_')) : '');
    });
    var save;
    var close = openDialog(function (closeIt) {
      save = btn(T('p.save'), function () {
        var v = input.value;
        if (!v.trim()) { err.textContent = T('rotate.empty'); return; }
        if (v === old) { err.textContent = T('rotate.same'); return; }
        var data = L.rotateEntry(d, v, expires, day);
        save.disabled = true;
        saveEntry(e.id, e.vaultId, data, e.rev).then(function () {
          input.value = '';
          closeIt();
          toast(T('rotate.done'));
          setPane('entry', { id: e.id });
          refresh();
        }, function (ex) { save.disabled = false; err.textContent = errText(ex); });
      }, { primary: true });
      return [
        h('h3', { text: T('rotate.title') }),
        h('p', { text: T('rotate.text', { title: d.title }) }),
        h('div', { class: 'vp-form' }, [
          h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: T('rotate.new', { label: label }) }), h('span', { class: 'vp-pw' }, [input,
            multi ? null : ibtn('eye', T('p.reveal'), function () { input.type = input.type === 'password' ? 'text' : 'password'; })]), hint]),
          h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: T('field.expires') }), date, seg.node]),
          h('span', { class: 'vp-hint', text: T('rotate.rotated_hint', { date: fmtDay(day) }) }),
        ]),
        err,
        h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { input.value = ''; closeIt(); }), save]),
      ];
    }, { label: T('rotate.title') });
    return close;
  }

  /** "In API-Key umwandeln": the keys found in a note → new API keys (lines removed on request) or the note itself. */
  function convertDialog(e) {
    var found = L.noteSecrets(e.data.notes).items;
    if (!found.length) return null;
    var picks = found.map(function (it, i) { return { index: i, on: true, service: it.service }; });
    var mode = found.length === 1 ? 'replace' : 'new';
    var remove = true;
    var busy = false;
    var box = h('div', { class: 'vp-form' });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var go = btn('', function () { run(); }, { primary: true });
    clear(go);
    go.appendChild(document.createTextNode(''));
    var chosen = function () { return picks.filter(function (p) { return p.on; }); };
    function draw() {
      clear(box);
      var n = chosen().length;
      if (mode === 'replace' && n !== 1) mode = 'new';
      var segBtn = function (m, text, disabled) {
        return h('button', { type: 'button', disabled: disabled, attrs: { 'aria-pressed': String(mode === m) }, text: text, on: { click: function () { mode = m; draw(); } } });
      };
      box.appendChild(h('div', { class: 'vp-seg' }, [segBtn('replace', T('conv.mode_replace'), n !== 1), segBtn('new', P('conv.mode_new', Math.max(n, 1)), false)]));
      var list = h('div', { class: 'vp-preview' });
      found.forEach(function (it, i) {
        var p = picks[i];
        var check = h('input', { type: 'checkbox', checked: p.on, attrs: { 'aria-label': it.title || it.service || T('type.apikey') }, on: { change: function () { p.on = check.checked; draw(); } } });
        var item = { fields: { preset: it.preset } };
        var service = it.kind && it.service ? h('span', { text: it.service + ' ' + T('conv.by_prefix') })
          : h('input', { type: 'text', class: 'vp-input', value: p.service, attrs: { 'aria-label': T('field.service') }, on: { input: function (ev) { p.service = ev.target.value; } } });
        var rows = [
          h('dt', { text: T('field.title') }), h('dd', { text: it.title || it.service || T('type.apikey') }),
          h('dt', { text: T('field.service') }), h('dd', null, [service]),
          h('dt', { text: apiLabel(item, 'secret') }), h('dd', { class: 'vp-mono', text: L.maskSecret(it.secret) }),
        ];
        if (it.envName) rows.push(h('dt', { text: T('field.envName') }), h('dd', { class: 'vp-mono', text: it.envName }));
        if (it.expires) rows.push(h('dt', { text: T('field.expires') }), h('dd', null, [fmtDay(it.expires) + ' ', h('span', { class: 'vp-hint', text: T('conv.from_line') })]));
        list.appendChild(h('div', { class: 'vp-prow' }, [check, h('dl', { class: 'vp-map' }, rows)]));
      });
      box.appendChild(list);
      box.appendChild(h('p', { class: 'vp-hint', text: T('conv.rest', { vault: vaultName(e.vaultId) }) }));
      if (mode === 'new') {
        var rm = h('input', { type: 'checkbox', checked: remove, on: { change: function () { remove = rm.checked; } } });
        box.appendChild(h('label', { class: 'vp-check' }, [rm, h('span', null, [T('conv.remove'), h('span', { class: 'vp-hint', text: ' · ' + T('conv.remove_hint') })])]));
      }
      go.lastChild.textContent = mode === 'replace' ? T('conv.replace_go') : P('conv.create', n);
      go.disabled = busy || !n;
    }
    var close;
    function run() {
      var list = chosen().map(function (p) { return { index: p.index, service: p.service }; });
      var plan = L.noteConversion(e.data, list, { mode: mode, remove: remove, today: L.localDay() });
      if (!plan) { err.textContent = T('err.invalid'); return; }
      busy = true;
      go.disabled = true;
      err.textContent = '';
      var ids = [];
      var chain = plan.entries.reduce(function (pr, data) {
        return pr.then(function () { var id = VC.newId(); return saveEntry(id, e.vaultId, data, 0).then(function () { ids.push(id); }); });
      }, Promise.resolve());
      chain.then(function () {
        if (!plan.note) return null;
        var cur = entryOf(e.id);
        return saveEntry(e.id, e.vaultId, plan.note, cur ? cur.rev : e.rev);
      }).then(function () {
        close();
        toast(mode === 'replace' ? T('conv.replaced') : P('conv.done', ids.length));
        S.selected = mode === 'replace' ? e.id : ids[0];
        setPane('entry', { id: S.selected });
        refresh();
      }, function (ex) {
        busy = false;
        draw();
        err.textContent = (ids.length ? P('conv.partial', ids.length) + ' ' : '') + errText(ex);
        refresh();
      });
    }
    draw();
    close = openDialog(function (closeIt) {
      return [
        h('h3', { text: T('conv.title') }),
        h('p', { class: 'vp-hint', text: T('conv.text', { title: e.data.title }) }),
        box, err,
        h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), closeIt), go]),
      ];
    }, { wide: true, label: T('conv.title') });
    return close;
  }

  /** "Vorlage": the six templates of an API key; switching one only changes labels and suggestions. */
  function presetField(dr) {
    var cur = presetOf(dr);
    return h('div', { class: 'vp-field' }, [
      h('span', { class: 'vp-label', text: T('tpl.label') }),
      h('div', { class: 'vp-seg', attrs: { role: 'group', 'aria-label': T('tpl.label') } }, L.APIKEY_PRESETS.map(function (p) {
        return h('button', { type: 'button', attrs: { 'aria-pressed': String(p === cur), 'data-preset': p }, text: T('preset.' + presetKey(p)), on: { click: function () {
          dr.fields.preset = p;
          if (p === 'ssh') S.pane.multiSecret = true;
          renderDetail();
        } } });
      })),
      h('span', { class: 'vp-hint', text: T('tpl.hint') }),
    ]);
  }

  /** The fields of an API key's form (after the title), in the order of the mockup. */
  function apikeyFields(dr, form) {
    var f = dr.fields;
    var val = function (k) { return f[k] == null ? '' : String(f[k]); };
    var text = function (k, o) {
      var x = o || {};
      var inp = h('input', { type: 'text', class: 'vp-input' + (x.mono ? ' vp-mono' : ''), value: val(k), placeholder: x.ph || null, attrs: { autocomplete: 'off', spellcheck: 'false', 'data-field': k }, on: { input: function () { f[k] = inp.value; } } });
      return inp;
    };
    var service = text('service');
    form.push(inputRow(T('field.service_long'), service, T('apikey.service_hint')));

    // the secret: one line (masked) or several (a private key: shown only after "Anzeigen")
    var multi = S.pane.multiSecret || presetOf(dr) === 'ssh' || val('secret').indexOf('\n') >= 0;
    var hint = h('span', { class: 'vp-hint' });
    var genBox = h('div', { hidden: true });
    var envSel;
    var keyIdIn;
    var secretIn;
    var detect = function () {
      var v = secretIn.value;
      var det = L.detectSecret(v);
      hint.className = 'vp-hint';
      clear(hint);
      if (!det) return;
      if (L.isKeyIdKind(det.kind)) {
        // an AWS access key ID is the key's name: it belongs in "Access Key ID"
        hint.appendChild(document.createTextNode(T('detect.keyid_hint') + ' '));
        hint.appendChild(h('button', { type: 'button', class: 'vp-link', text: T('detect.move'), on: { click: function () {
          f.keyId = v.trim();
          f.secret = '';
          if (presetOf(dr) === 'generic') f.preset = 'aws';
          if (!val('service').trim()) f.service = det.service;
          renderDetail();
        } } }));
        return;
      }
      var suggested = false;
      if (det.service && !val('service').trim()) { f.service = det.service; service.value = det.service; suggested = true; }
      if (det.environment && !val('environment')) { f.environment = det.environment; if (envSel) envSel.value = det.environment; }
      if (det.preset !== 'generic' && presetOf(dr) === 'generic') {
        f.preset = det.preset;
        // the labels follow the template
        secretLabel.textContent = apiLabel(dr, 'secret');
        keyIdLabel.textContent = apiLabel(dr, 'keyId');
        var seg = form.filter(Boolean).map(function (n) { return n.querySelectorAll ? n.querySelectorAll('button') : []; });
        seg.forEach(function (list) { list.forEach(function (b) { if (b.getAttribute('data-preset')) b.setAttribute('aria-pressed', String(b.getAttribute('data-preset') === det.preset)); }); });
      }
      hint.className = 'vp-hint is-good';
      hint.textContent = detectHint(det, suggested);
    };
    if (multi) {
      secretIn = h('textarea', { class: 'vp-input vp-mono', rows: 5, value: val('secret'), attrs: { autocomplete: 'off', spellcheck: 'false', 'data-field': 'secret' }, on: { input: function () { f.secret = secretIn.value; detect(); } } });
    } else {
      secretIn = h('input', { type: 'password', class: 'vp-input vp-mono', value: val('secret'), attrs: { autocomplete: 'off', spellcheck: 'false', 'data-field': 'secret' }, on: {
        input: function () { f.secret = secretIn.value; detect(); },
        // a key of several lines (a private key) pasted into the one-line field would lose its line breaks
        paste: function (ev) {
          var t = ev.clipboardData && typeof ev.clipboardData.getData === 'function' ? ev.clipboardData.getData('text') : '';
          if (t && /\n/.test(t)) { ev.preventDefault(); f.secret = t; S.pane.multiSecret = true; renderDetail(); }
        },
      } });
    }
    // several lines are masked by hiding them until "Anzeigen" (a text area cannot mask)
    var masked = h('span', { class: 'vp-secret-block', text: L.mask(val('secret')) });
    var shown = !multi || !val('secret');
    if (multi) { secretIn.hidden = !shown; masked.hidden = shown; }
    var eye = ibtn('eye', T('p.reveal'), function () {
      if (multi) { shown = !shown; secretIn.hidden = !shown; masked.hidden = shown; return; }
      secretIn.type = secretIn.type === 'password' ? 'text' : 'password';
    });
    var dice = ibtn('dice', T('apikey.generate'), function () {
      genBox.hidden = !genBox.hidden;
      if (!genBox.hidden && !genBox.firstChild) {
        genBox.appendChild(genPanel(function (pw) {
          secretIn.value = pw;
          f.secret = pw;
          if (!multi) secretIn.type = 'text';
          else { shown = true; secretIn.hidden = false; masked.hidden = true; }
          genBox.hidden = true;
          detect();
        }, { bytes: true }));
      }
    });
    var secretLabel = h('span', { class: 'vp-label', text: apiLabel(dr, 'secret') });
    form.push(h('div', { class: 'vp-field' }, [secretLabel, h('span', { class: 'vp-pw' }, [secretIn, multi ? masked : null, eye, dice]), hint, genBox]));

    envSel = h('select', { class: 'vp-input', attrs: { 'data-field': 'environment' }, on: { change: function () { f.environment = envSel.value; } } },
      [h('option', { value: '', text: '—', selected: !val('environment') })].concat(L.APIKEY_ENVIRONMENTS.map(function (x) { return h('option', { value: x, text: T('env.' + x), selected: val('environment') === x }); })));
    if (val('environment') && L.APIKEY_ENVIRONMENTS.indexOf(val('environment')) < 0) envSel.appendChild(h('option', { value: val('environment'), text: val('environment'), selected: true }));
    keyIdIn = text('keyId', { ph: T('apikey.optional'), mono: true });
    var keyIdLabel = h('span', { class: 'vp-label', text: apiLabel(dr, 'keyId') });
    form.push(h('div', { class: 'vp-grid2' }, [inputRow(T('field.environment'), envSel), h('label', { class: 'vp-field' }, [keyIdLabel, keyIdIn])]));
    form.push(inputRow(T('field.scopes_long'), text('scopes', { ph: T('apikey.scopes_ph') }), T('apikey.scopes_hint')));

    // expiry and reminder: worked out after the unlock, never by the server
    var date = h('input', { type: 'date', class: 'vp-input', value: val('expires'), attrs: { 'data-field': 'expires', 'aria-label': T('field.expires_on') } });
    var remindSel = h('select', { class: 'vp-input', attrs: { 'data-field': 'remind', 'aria-label': T('apikey.remind') }, on: { change: function () { f.remind = remindSel.value; } } },
      L.REMIND_CHOICES.map(function (n) { return h('option', { value: String(n), text: n ? P('apikey.remind_days', n) : T('apikey.remind_off'), selected: L.remindDays(val('remind')) === n }); }));
    var seg = expirySeg(L.isoDay(val('expires')), function (v) { f.expires = v; date.value = v; });
    var onDate = function () { f.expires = date.value; seg.mark(L.isoDay(date.value)); };
    date.addEventListener('input', onDate);
    date.addEventListener('change', onDate);
    form.push(h('div', { class: 'vp-field' }, [
      h('span', { class: 'vp-label', text: T('field.expires_on') }),
      h('div', { class: 'vp-grid2' }, [date, remindSel]),
      seg.node,
      h('span', { class: 'vp-hint', text: T('apikey.expires_hint') }),
    ]));
    var created = h('input', { type: 'date', class: 'vp-input', value: val('created'), attrs: { 'data-field': 'created' } });
    var onCreated = function () { f.created = created.value; };
    created.addEventListener('input', onCreated);
    created.addEventListener('change', onCreated);
    form.push(h('div', { class: 'vp-grid2' }, [inputRow(T('field.created_on'), created), inputRow(presetOf(dr) === 'github-actions' ? T('apikey.envname_actions') : T('field.envName'), text('envName', { ph: T('apikey.envname_ph.' + presetKey(presetOf(dr))), mono: true }))]));
  }

  /** "Welche Art von Schlüssel?" after "API-Key / Secret" in the type choice. */
  function templateDialog() {
    openDialog(function (close) {
      return [
        h('h3', { text: T('tpl.title') }),
        h('div', { class: 'vp-tpls' }, L.APIKEY_PRESETS.map(function (p) {
          return h('button', { type: 'button', class: 'vp-vrow', attrs: { 'data-preset': p }, on: { click: function () { close(); startNew('apikey', p); } } }, [
            avatar(T('preset.' + presetKey(p)), false, p === 'generic' ? 'apikey' : null),
            h('span', { class: 'vp-tpl-tx' }, [h('b', { text: T('preset.' + presetKey(p)) }), h('span', { text: T('preset_hint.' + presetKey(p)) })]),
          ]);
        })),
        h('p', { class: 'vp-hint', text: T('tpl.tip') }),
        h('div', { class: 'vp-actions' }, [btn(T('p.back'), function () { close(); newMenu(); })]),
      ];
    }, { label: T('tpl.title') });
  }

  // ── backup codes (1.8.0) ─────────────────────────────────
  //
  // The section „Backup-Codes“ of a login / 2FA entry (open codes masked until „Anzeigen“, a click copies, the box
  // marks a code used — copying asks „Als verbraucht?“, it never ticks by itself), the warning at 2 or fewer codes
  // left, codes in the note or a custom field taken over, and the import: a text file, a PDF (its text layer, read in
  // this tab by ui/pdftext.js — window.VaultPdf), a drop or a paste → L.parseBackupCodes → a preview to correct → the
  // entry it belongs to (L.backupTarget) or a new login without a password. Nothing leaves the tab: the file is read
  // here and dropped; a result that arrives after a lock (S.epoch) or after the dialog was closed is dropped. The
  // frame can neither delete the original file nor clear the clipboard — it says so.

  var MAX_BK_TEXT_BYTES = 64 * 1024;
  var bkRun = null; // the open import dialog: { stop() }

  function stopBackup() {
    var r = bkRun;
    bkRun = null;
    if (r) r.stop();
  }

  /** A code masked with its groups kept ("•••• ••••"). */
  var bkMask = function (c) { return String(c).replace(/[^ -]/g, '•'); };
  function bkCountText(info) { return T('bk.count', { left: info.left, total: info.total }); }
  function bkSourceText(src) { return src && CTX.texts['bk.source_' + src] ? T('bk.source_' + src) : ''; }
  var isPdfFile = function (f) { return !!f && (/\.pdf$/i.test(f.name || '') || f.type === 'application/pdf'); };

  /** The entries codes can go to: login / 2FA entries of vaults one may write, not in the trash. */
  function bkTargets() {
    return S.entries.filter(function (e) { return !e.trashed && L.backupPlace(e.data) && L.backupEditable(e.data) && L.canWrite(vaultOf(e.vaultId)); });
  }

  /** Marks one code used (day) or open (null); a conflict that differs only in marks is merged and saved again. */
  function bkSetUsed(e, key, day) {
    var data = L.backupSetUsed(e.data, key, day);
    if (!data) return Promise.reject(codeErr('not_found'));
    return saveEntry(e.id, e.vaultId, data, e.rev).catch(function (err) {
      if (err.code !== 'conflict') throw err;
      var cur = entryOf(e.id);
      var merged = cur ? L.backupMerge(data, cur.data, e.data) || L.backupSetUsed(cur.data, key, day) : null;
      if (!merged) throw err;
      return saveEntry(e.id, e.vaultId, merged, cur.rev);
    });
  }

  function bkToggle(e, key, on) {
    S.backupAsk = null;
    act(bkSetUsed(e, key, on ? L.localDay() : null), on ? T('bk.marked') : T('bk.unmarked'));
  }

  /** Copies a code; an open one in an entry one may change asks „Als verbraucht?“ (never ticked by itself). */
  function bkCopy(e, code, writable) {
    copyText(code.c, T('bk.code_label'));
    if (!isUsedCode(code) && writable) { S.backupAsk = { id: e.id, key: L.backupKey(code.c) }; renderDetail(); }
  }
  var isUsedCode = function (x) { return !!x && x.used !== undefined && x.used !== null && x.used !== false && x.used !== ''; };

  /** The warning at the top of the detail: 2 or fewer left (yellow), none (red). */
  function bkNotice(e, info, writable) {
    if (!info || info.state === 'ok' || e.trashed) return null;
    var empty = info.state === 'empty';
    return notice(empty ? 'error' : 'warn', empty ? T('bk.notice_empty') : P('bk.notice_low', info.left), [
      h('span', { class: 'vp-hint', text: T('bk.notice_hint') }),
      writable ? h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('bk.import'), function () { backupImport({ targetId: e.id }); }, { small: true })]) : null,
    ]);
  }

  /** The section under the 2FA code. o: { writable, readOnlyRole } */
  function backupSection(e, o) {
    var x = o || {};
    var d = e.data;
    if (d.backup === undefined) {
      // a login / 2FA entry without codes: a quiet line to add them (only where they make sense: 2FA is set up)
      if (!x.writable || e.trashed || !(d.type === 'totp' || L.field(d, 'totp'))) return null;
      return h('div', { class: 'vp-bk is-none' }, [
        h('span', { class: 'vp-flabel', text: T('bk.title') }),
        h('span', { class: 'vp-hint', text: T('bk.none') }),
        btn(T('bk.import'), function () { backupImport({ targetId: e.id }); }, { small: true, ghost: true }),
      ]);
    }
    if (!L.backupEditable(d)) return h('div', { class: 'vp-bk' }, [h('span', { class: 'vp-flabel', text: T('bk.title') }), h('span', { class: 'vp-hint', text: T('bk.foreign') })]);
    var info = L.backupInfo(d);
    if (!info) return null;
    var codes = L.normalizeBackup(d.backup).codes;
    var writable = !!x.writable && !e.trashed;
    var shown = !!S.reveal.backup;
    var grid = h('div', { class: 'vp-bk-grid', attrs: { role: 'list' } }, codes.map(function (c) {
      var used = isUsedCode(c);
      var key = L.backupKey(c.c);
      var box = h('input', { type: 'checkbox', checked: used, disabled: !writable, attrs: { 'aria-label': used ? T('bk.mark_open') : T('bk.mark_used') }, on: { change: function () { bkToggle(e, key, box.checked); } } });
      return h('div', { class: 'vp-bk-code' + (used ? ' is-used' : ''), attrs: { role: 'listitem' } }, [
        box,
        h('button', { type: 'button', class: 'vp-bk-c vp-mono', attrs: { title: T('bk.copy_code'), 'aria-label': T('bk.copy_code') + (used || shown ? ' ' + c.c : '') }, text: used || shown ? c.c : bkMask(c.c), on: { click: function () { bkCopy(e, c, writable); } } }),
      ]);
    }));
    var next = codes.filter(function (c) { return !isUsedCode(c); })[0];
    var acts = [
      btn(shown ? T('p.conceal') : T('p.reveal'), function () { S.reveal.backup = !shown; renderDetail(); }, { small: true, icon: shown ? 'eyeOff' : 'eye' }),
      next ? btn(T('bk.copy_next'), function () { bkCopy(e, next, writable); }, { small: true, icon: 'copy' }) : null,
      writable ? btn(T('bk.import'), function () { backupImport({ targetId: e.id }); }, { small: true }) : null,
    ];
    var kids = [
      h('div', { class: 'vp-bk-head' }, [
        h('span', { class: 'vp-flabel', text: T('bk.title') }),
        h('span', { class: 'vp-tag' + (info.state === 'empty' ? ' is-crit' : info.state === 'low' ? ' is-warn' : ''), text: info.single ? T('bk.single_count', { left: info.left }) : bkCountText(info) }),
        h('span', { class: 'vp-actions vp-actions-left vp-bk-acts' }, acts),
      ]),
      grid,
    ];
    var asked = S.backupAsk && S.backupAsk.id === e.id ? codes.filter(function (c) { return L.backupKey(c.c) === S.backupAsk.key && !isUsedCode(c); })[0] : null;
    if (asked && writable) {
      kids.push(notice('info', T('bk.ask_used', { code: shown ? asked.c : bkMask(asked.c) }), h('div', { class: 'vp-actions vp-actions-left' }, [
        btn(T('bk.as_used'), function () { bkToggle(e, L.backupKey(asked.c), true); }, { small: true, primary: true }),
        btn(T('bk.not_used'), function () { S.backupAsk = null; renderDetail(); }, { small: true }),
      ])));
    }
    if (info.single) kids.push(h('p', { class: 'vp-hint', text: T('bk.single_hint') }));
    var meta = [];
    if (info.added) meta.push(bkSourceText(info.source) ? T('bk.added_from', { date: fmtDay(info.added), source: bkSourceText(info.source) }) : T('bk.added', { date: fmtDay(info.added) }));
    if (info.lastUsed) meta.push(T('bk.last_used', { date: fmtDay(info.lastUsed) }));
    if (meta.length) kids.push(h('p', { class: 'vp-hint', text: meta.join(' · ') }));
    if (x.readOnlyRole) kids.push(h('p', { class: 'vp-hint', text: T('bk.read_only') }));
    kids.push(h('p', { class: 'vp-hint', text: T('bk.clip_note') }));
    if (writable) {
      kids.push(h('div', { class: 'vp-actions vp-actions-left' }, [h('button', { type: 'button', class: 'vp-link is-danger', text: T('bk.remove_all'), on: { click: function () {
        ask(T('bk.remove_confirm', { count: info.total }), T('bk.remove'), { danger: true }).then(function (yes) {
          if (!yes) return;
          var cur = entryOf(e.id) || e;
          var data = L.backupApply(cur.data, [], {});
          act(saveEntry(e.id, e.vaultId, data, cur.rev), T('bk.removed'));
        });
      } } })]));
    }
    return h('div', { class: 'vp-bk' }, kids);
  }

  /** „In der Notiz stehen 10 Backup-Codes – übernehmen?“ */
  function bkOfferNotice(e) {
    var offer = L.backupOffer(e.data);
    if (!offer) return null;
    var text = offer.from === 'note' ? P('bk.offer_note', offer.codes.length) : P('bk.offer_custom', offer.codes.length, { name: offer.name });
    return notice('info', text, h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('bk.offer_take'), function () { bkOfferDialog(e, offer); }, { small: true })]));
  }

  function bkOfferDialog(e, offer) {
    var remove = true;
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var info = L.backupInfo(e.data);
    var rm = h('input', { type: 'checkbox', checked: true, on: { change: function () { remove = rm.checked; } } });
    var go;
    openDialog(function (close) {
      go = btn(P('bk.save_n', offer.codes.length), function () {
        var cur = entryOf(e.id) || e;
        var data = L.backupTakeOver(cur.data, offer, { remove: remove, today: L.localDay(), source: 'note' });
        if (!data) { err.textContent = T('err.invalid'); return; }
        go.disabled = true;
        saveEntry(e.id, e.vaultId, data, cur.rev).then(function () {
          close();
          toast(P('bk.saved', offer.codes.length));
          setPane('entry', { id: e.id });
          refresh();
        }, function (ex) { go.disabled = false; err.textContent = errText(ex); });
      }, { primary: true });
      return [
        h('h3', { text: T('bk.offer_title') }),
        h('p', { class: 'vp-hint', text: offer.from === 'note' ? T('bk.offer_from_note') : T('bk.offer_from_custom', { name: offer.name }) }),
        h('div', { class: 'vp-bk-grid is-preview' }, offer.codes.map(function (c) { return h('span', { class: 'vp-bk-c vp-mono' + (c.used ? ' is-used' : ''), text: c.c }); })),
        info ? notice('warn', P('bk.replace', info.total, { used: info.used })) : null,
        h('label', { class: 'vp-check' }, [rm, h('span', null, [offer.from === 'note' ? T('bk.offer_remove_note') : T('bk.offer_remove_custom'), h('span', { class: 'vp-hint', text: ' · ' + T('conv.remove_hint') })])]),
        err,
        h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), close), go]),
      ];
    }, { wide: true, label: T('bk.offer_title') });
  }

  /** How the parser saw the codes: "4+4 Ziffern". */
  function bkShapeText(shape) {
    if (!shape) return '';
    return shape.layout + ' ' + T('bk.cls_' + shape.cls.replace(/-/g, '_'));
  }

  /**
   * The import dialog. o: { targetId (an entry: the target is set), files: [File] (dropped / chosen), text + source
   * (pasted or handed over by the import of other managers), fileName }. Several files are shown one after another.
   */
  function backupImport(o) {
    var x = o || {};
    stopBackup();
    if (!bkTargets().length && !S.views.some(function (v) { return L.canWrite(v.vault); })) { toast(T('err.read_only'), 'error'); return; }
    var epoch = S.epoch;
    var run = { stop: null };
    var alive = function () { return bkRun === run && epoch === S.epoch; };
    var queue = (x.files || []).slice();
    var body = h('div', { class: 'vp-form' });
    var status = h('p', { class: 'vp-hint', attrs: { role: 'status', 'aria-live': 'polite' } });
    var file = h('input', { type: 'file', hidden: true, attrs: { accept: '.txt,.text,.csv,.md,.pdf,text/plain,text/csv,text/markdown,application/pdf', multiple: true, 'aria-hidden': 'true', tabindex: '-1' } });
    var busy = false;
    var closeDialog;

    function say(text, bad) { status.textContent = text || ''; status.className = 'vp-hint' + (bad ? ' is-bad' : ''); }
    function close() { stopBackup(); if (closeDialog) closeDialog(); }

    /** A file → its text (a PDF's lines through VaultPdf) → the preview. */
    function readFile(f) {
      if (!f || busy || !alive()) return;
      file.value = '';
      var pdf = isPdfFile(f);
      if (!pdf && /^(?:image|audio|video)\//i.test(f.type || '')) { say(T('bk.unreadable_type'), true); return; }
      if (pdf ? f.size > window.VaultPdf.MAX_BYTES : f.size > MAX_BK_TEXT_BYTES) { say(pdf ? T('bk.pdf_too_large') : T('bk.too_large'), true); return; }
      busy = true;
      say(pdf ? T('bk.reading_pdf') : T('bk.reading'));
      f.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf);
        if (!pdf) {
          var text = L.decodeText(bytes);
          bytes.fill(0);
          return { text: text };
        }
        return window.VaultPdf.textItems(bytes).then(function (r) {
          bytes.fill(0);
          if (r.error) return { error: r.error };
          if (!r.items.length) return { error: 'no_text' };
          return { text: L.pdfText(r.items) };
        });
      }).then(function (r) {
        busy = false;
        if (!alive()) return;
        if (r.error) { say(T('bk.pdf_' + r.error), true); return; }
        preview({ text: r.text, fileName: f.name || '', source: pdf ? 'pdf' : 'file' });
      }, function () {
        busy = false;
        if (alive()) say(T('bk.unreadable'), true);
      });
    }

    function hasFiles(dt) {
      var t = dt && dt.types;
      for (var i = 0; t && i < t.length; i++) if (t[i] === 'Files') return true;
      return false;
    }
    function onDragOver(e) { if (!alive() || !hasFiles(e.dataTransfer)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    function onDrop(e) {
      var dt = e.dataTransfer;
      if (!alive() || !hasFiles(dt)) return;
      e.preventDefault();
      var list = Array.prototype.slice.call(dt.files || []);
      if (!list.length) return;
      queue = queue.concat(list.slice(1));
      readFile(list[0]);
    }
    function onPaste(e) {
      if (!alive()) return;
      var t = e.target;
      if (t && (t.localName === 'textarea' || t.localName === 'input')) return; // typing into the editor or a field
      var cd = e.clipboardData;
      var f = cd && cd.files && cd.files.length ? cd.files[0] : null;
      if (f) { e.preventDefault(); readFile(f); return; }
      var text = cd && typeof cd.getData === 'function' ? cd.getData('text/plain') : '';
      if (!text) return;
      e.preventDefault();
      preview({ text: text, fileName: '', source: 'paste' });
    }

    /** Step 1: choose, drop, paste or type. */
    function start() {
      clear(body);
      body.appendChild(h('div', { class: 'vp-bk-drop' }, [
        icon('swap', 22),
        h('b', { text: T('bk.drop_title') }),
        h('div', { class: 'vp-actions' }, [
          btn(T('bk.pick'), function () { if (!busy) { file.value = ''; file.click(); } }, { small: true, primary: true }),
          btn(T('bk.type'), function () { preview({ text: '', fileName: '', source: 'manual', edit: true }); }, { small: true }),
        ]),
        h('span', { class: 'vp-hint', text: T('bk.drop_hint') }),
      ]));
      body.appendChild(status);
      body.appendChild(h('p', { class: 'vp-hint', text: T('bk.privacy') }));
      body.appendChild(file);
    }

    /** Step 2: what was read, corrected, and where it goes. */
    function preview(src) {
      say('');
      var r = L.parseBackupCodes(src.text, { fileName: src.fileName });
      if (r.error === 'too_large') { say(T('bk.too_large'), true); return; }
      var picks = r.codes.map(function (c) { return { c: c.c, used: !!c.used, sure: c.sure, on: c.sure }; });
      var editing = !!src.edit;
      var manual = src.source === 'manual';
      var targets = bkTargets();
      var summaries = targets.map(summaryOf);
      var t = L.backupTarget(summaries, { service: r.service, account: r.account });
      var target = x.targetId && targets.some(function (e) { return e.id === x.targetId; }) ? x.targetId : t.best || 'new';
      var writableVaults = S.views.filter(function (v) { return L.canWrite(v.vault); });
      var newVault = vaultOf(S.filter.vaultId) && L.canWrite(vaultOf(S.filter.vaultId)) ? S.filter.vaultId : writableVaults[0] ? writableVaults[0].vault.id : null;
      var newTitle = r.service || '';
      clear(body);
      var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
      var info = h('div', { class: 'vp-bk-found' });
      var list = h('div', { class: 'vp-bk-grid is-preview' });
      var editor = h('textarea', { class: 'vp-input vp-mono', rows: 8, attrs: { 'aria-label': T('bk.edit_label'), spellcheck: 'false', autocomplete: 'off' } });
      var targetBox = h('div', { class: 'vp-field' });
      var replaceBox = h('div');
      var go = btn('', function () { save(); }, { primary: true });
      clear(go);
      go.appendChild(document.createTextNode(''));
      var editBtn = btn(T('bk.edit'), function () { editing = !editing; if (editing) editor.value = picks.filter(function (p) { return p.on; }).map(function (p) { return p.c + (p.used ? ' ✓' : ''); }).join('\n'); draw(); }, { small: true });

      function fromEditor() {
        picks = editor.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
          var used = l.charAt(l.length - 1) === '✓' || l.charAt(l.length - 1) === '✔';
          return { c: used ? l.slice(0, -1).trim() : l, used: used, sure: true, on: true };
        }).filter(function (p) { return L.cleanBackupCode(p.c); });
      }
      function chosen() { return picks.filter(function (p) { return p.on && L.cleanBackupCode(p.c); }); }
      function draw() {
        clear(info);
        clear(list);
        var n = chosen().length;
        var unsure = picks.filter(function (p) { return !p.sure; }).length;
        if (!manual) {
          var parts = [P('bk.found', r.codes.length)];
          if (r.single) parts.push(T('bk.found_single'));
          else if (r.shape) parts.push(T('bk.found_shape', { shape: bkShapeText(r.shape) }) + (unsure ? '' : ' · ' + T('bk.found_same')));
          if (r.expected && r.expected !== r.codes.length && !r.single) parts.push(T('bk.expected', { count: r.expected }));
          info.appendChild(h('p', null, [h('b', { text: parts.join(' · ') })]));
          if (r.service) info.appendChild(h('p', { class: 'vp-hint', text: T(r.serviceFrom === 'head' ? 'bk.service_head' : 'bk.service_file', { service: r.service }) }));
          if (unsure) info.appendChild(notice('warn', P('bk.unsure', unsure)));
          if (r.single) info.appendChild(h('p', { class: 'vp-hint', text: T('bk.single_hint') }));
          if (!r.codes.length) info.appendChild(notice('warn', src.source === 'pdf' ? T('bk.none_found_pdf') : T('bk.none_found')));
        }
        editor.hidden = !editing;
        list.hidden = editing;
        editBtn.lastChild.textContent = editing ? T('bk.edit_done') : T('bk.edit');
        picks.forEach(function (p) {
          var box = h('input', { type: 'checkbox', checked: p.on, attrs: { 'aria-label': p.c }, on: { change: function () { p.on = box.checked; draw(); } } });
          list.appendChild(h('label', { class: 'vp-bk-code' + (p.sure ? '' : ' is-unsure') + (p.used ? ' is-used' : ''), attrs: { title: p.sure ? null : T('bk.unsure_one') } }, [
            box, h('span', { class: 'vp-bk-c vp-mono', text: p.c }), p.used ? h('span', { class: 'vp-hint', text: T('bk.used_short') }) : null,
          ]));
        });
        drawTarget();
        go.lastChild.textContent = P('bk.save_n', n);
        go.disabled = !n || busy;
      }
      function drawTarget() {
        clear(targetBox);
        clear(replaceBox);
        var sel = h('select', { class: 'vp-input', attrs: { 'aria-label': T('bk.target') }, on: { change: function () { target = sel.value; drawTarget(); } } });
        var ranked = t.ranked.map(function (x2) { return x2.id; });
        var addOpt = function (e, why) {
          var sub = [vaultName(e.vaultId), L.entryUsername(e.data)].filter(Boolean).join(' · ');
          sel.appendChild(h('option', { value: e.id, selected: target === e.id, text: (e.data.title || T('p.untitled')) + (sub ? ' · ' + sub : '') + (why ? ' · ' + why : '') }));
        };
        var whyText = function (w) { return T('bk.fits', { what: w.map(function (k) { return T('bk.why_' + k); }).join(' + ') }); };
        t.ranked.forEach(function (rk) { var e = targets.filter(function (y) { return y.id === rk.id; })[0]; if (e) addOpt(e, whyText(rk.why)); });
        sel.appendChild(h('option', { value: 'new', selected: target === 'new', text: T('bk.new_entry', { title: newTitle || T('bk.new_untitled') }) }));
        targets.filter(function (e) { return ranked.indexOf(e.id) < 0; }).forEach(function (e) { addOpt(e, ''); });
        targetBox.appendChild(h('span', { class: 'vp-label', text: T('bk.target') }));
        targetBox.appendChild(sel);
        if (target === 'new') {
          var title = h('input', { type: 'text', class: 'vp-input', value: newTitle, attrs: { 'aria-label': T('field.title'), maxlength: '300' }, on: { input: function () { newTitle = title.value; } } });
          var vsel = h('select', { class: 'vp-input', attrs: { 'aria-label': T('field.vault') }, on: { change: function () { newVault = vsel.value; } } },
            writableVaults.map(function (v) { return h('option', { value: v.vault.id, text: vaultName(v.vault.id), selected: v.vault.id === newVault }); }));
          targetBox.appendChild(h('div', { class: 'vp-grid2' }, [inputRow(T('field.title'), title), inputRow(T('field.vault'), vsel)]));
          targetBox.appendChild(h('span', { class: 'vp-hint', text: T('bk.new_hint') }));
        } else {
          var cur = entryOf(target);
          var have = cur ? L.backupInfo(cur.data) : null;
          if (have) replaceBox.appendChild(notice('warn', P('bk.replace', have.total, { used: have.used })));
        }
      }
      function save() {
        if (editing) fromEditor();
        var codes = chosen().map(function (p) { return { c: p.c, used: p.used }; });
        if (!codes.length) { err.textContent = T('bk.none_chosen'); return; }
        var source = src.source;
        var done = function (id) {
          if (!alive()) return;
          toast(P('bk.saved', codes.length));
          S.selected = id;
          setPane('entry', { id: id });
          refresh();
          after(src);
        };
        busy = true;
        go.disabled = true;
        err.textContent = '';
        var p;
        if (target === 'new') {
          if (!newTitle.trim()) { busy = false; go.disabled = false; err.textContent = T('edit.title_required'); return; }
          var id = VC.newId();
          p = saveEntry(id, newVault, L.backupNewEntry(newTitle, codes, { source: source }), 0).then(function () { return id; });
        } else {
          var cur = entryOf(target);
          if (!cur) { busy = false; err.textContent = T('err.not_found'); return; }
          p = saveEntry(cur.id, cur.vaultId, L.backupApply(cur.data, codes, { source: source }), cur.rev).then(function () { return cur.id; });
        }
        p.then(function (id) { busy = false; done(id); }, function (ex) {
          busy = false;
          if (!alive()) return;
          go.disabled = false;
          err.textContent = errText(ex);
        });
      }
      editor.addEventListener('input', function () { fromEditor(); go.lastChild.textContent = P('bk.save_n', chosen().length); go.disabled = !chosen().length; });
      if (editing) editor.value = picks.map(function (p) { return p.c; }).join('\n');
      var shownText = r.lines.slice(0, 80);
      var srcBox = src.text ? h('div', { class: 'vp-bk-src' }, [
        src.fileName ? h('b', { class: 'vp-bk-file', text: src.fileName }) : null,
        h('div', { class: 'vp-bk-lines vp-mono' }, shownText.map(function (l) { return h('div', { class: 'vp-bk-line is-' + l.k, text: l.t || ' ' }); })),
        h('span', { class: 'vp-bk-legend' }, [h('span', { class: 'is-code', text: T('bk.legend_code') }), h('span', { class: 'is-unsure', text: T('bk.legend_unsure') }), h('span', { class: 'is-ignored', text: T('bk.legend_ignored') })]),
      ]) : null;
      body.appendChild(srcBox);
      body.appendChild(info);
      body.appendChild(list);
      body.appendChild(editor);
      body.appendChild(targetBox);
      body.appendChild(replaceBox);
      body.appendChild(err);
      body.appendChild(h('div', { class: 'vp-actions' }, [editBtn, h('span', { class: 'vp-bk-gap' }), btn(T('p.cancel'), function () { next(); }), go]));
      draw();
    }

    /** Step 3: the original — the frame can delete no file and clear no clipboard; then the next file, if any. */
    function after(src) {
      clear(body);
      if (src.source === 'file' || src.source === 'pdf') {
        body.appendChild(notice('info', T('bk.delete_title'), [h('span', { class: 'vp-hint', text: T('bk.delete_text', { name: src.fileName || T('bk.the_file') }) })]));
      } else if (src.source === 'paste') {
        body.appendChild(notice('info', T('bk.clip_title'), [h('span', { class: 'vp-hint', text: T('bk.clip_text') })]));
      }
      body.appendChild(h('div', { class: 'vp-actions' }, [queue.length ? btn(P('bk.next_file', queue.length), function () { next(); }, { primary: true }) : btn(T('bk.done'), close, { primary: true })]));
      if (!body.querySelector('.vp-note')) close();
    }
    function next() {
      if (queue.length) { var f = queue.shift(); start(); readFile(f); return; }
      close();
    }

    run.stop = function () {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
      file.value = '';
      file.onchange = null;
      queue = [];
      clear(body);
    };
    bkRun = run;
    document.addEventListener('paste', onPaste);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    file.onchange = function () {
      var list = Array.prototype.slice.call(file.files || []);
      if (!list.length) return;
      queue = queue.concat(list.slice(1));
      readFile(list[0]);
    };
    var tgt = x.targetId ? entryOf(x.targetId) : null;
    closeDialog = openDialog(function () {
      return [
        h('h3', { text: tgt ? T('bk.import_for', { title: tgt.data.title || T('p.untitled') }) : T('bk.import_title') }),
        body,
      ];
    }, { wide: true, label: T('bk.import_title'), onClose: function () { stopBackup(); } });
    if (typeof x.text === 'string') preview({ text: x.text, fileName: x.fileName || '', source: x.source || 'file' });
    else if (queue.length) { start(); readFile(queue.shift()); }
    else start();
  }

  // ── edit ─────────────────────────────────────────────────

  function startEdit(e) {
    var draft = L.draftFrom(e);
    setPane('edit', { draft: draft, orig: L.draftFrom(e), baseRev: e.rev, conflict: null });
  }

  function startNew(type, preset) {
    var f = S.filter.vaultId;
    var target = vaultOf(f) && L.canWrite(vaultOf(f)) ? f : null;
    if (!target) {
      var w = S.views.filter(function (x) { return L.canWrite(x.vault); })[0];
      target = w ? w.vault.id : null;
    }
    var o = { preset: preset, today: L.localDay() };
    var draft = L.emptyDraft(type || 'login', target, o);
    setPane('edit', { draft: draft, orig: L.emptyDraft(type || 'login', target, o), baseRev: 0, conflict: null });
  }

  // ── 2FA key from a QR code (1.2.0) ───────────────────────
  //
  // A picture — chosen, pasted with Ctrl+V or dropped — → a canvas → its pixels → VaultNoble.qrDecode (jsQR, bundled
  // in ui/vendor/noble.js) → L.qrTotp. All of it stays in this frame: the picture is drawn once, read and dropped
  // (bitmap closed, pixels zeroed, canvas emptied, file input reset). A result that comes after a lock (S.epoch) or
  // after its panel was closed (pane changed, field closed) is dropped. The frame itself gets no camera: Chromium
  // refuses getUserMedia to a sandboxed frame without allow-same-origin (its origin is opaque: "SecurityError: Invalid
  // security origin").
  //
  // 1.3.0 — „Mit Kamera scannen“: GateControl ≥ 1.196.0 (plugin.json ui.scanQr) reads the code in its own camera
  // dialog (window.GC.scanQr) and hands this frame only the text — otpauth:// or otpauth-migration:// (the dialog
  // keeps scanning past other codes). The text goes through the same L.qrTotp / account choice as a picture, and the
  // same rule: an answer that comes after a lock or after the panel was closed is dropped. The button is only there
  // when the host has GC.scanQr.

  var MAX_QR_IMAGE_BYTES = 25 * 1024 * 1024;
  var QR_SIDES = [1280, 2560]; // a picture is read with its longer side at most this (big screenshots: small codes)
  var qrRun = null; // the open panel: { stop() }

  function stopQr() {
    var r = qrRun;
    qrRun = null;
    if (r) r.stop();
  }

  /** A picture (w × hh pixels) → the text of the QR code in it, or null. */
  function qrFromPicture(src, w, hh) {
    var N = window.VaultNoble;
    if (!(w > 0 && hh > 0) || !N || typeof N.qrDecode !== 'function') throw new Error('unreadable');
    var c = document.createElement('canvas');
    try {
      for (var i = 0; i < QR_SIDES.length; i++) {
        var scale = Math.min(1, QR_SIDES[i] / Math.max(w, hh));
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(hh * scale));
        c.width = cw;
        c.height = ch;
        var g = c.getContext('2d', { willReadFrequently: true });
        if (!g) throw new Error('unreadable');
        g.drawImage(src, 0, 0, cw, ch);
        var img = g.getImageData(0, 0, cw, ch);
        var code = N.qrDecode(img.data, cw, ch, { inversionAttempts: 'attemptBoth' });
        img.data.fill(0);
        if (code && typeof code.data === 'string' && code.data) return code.data;
        if (scale === 1) break;
      }
      return null;
    } finally {
      c.width = 0;
      c.height = 0;
    }
  }

  /** A picture file → something to draw (ImageBitmap; an <img> from a data: URL where there is no createImageBitmap). */
  function bitmapOf(file) {
    if (typeof window.createImageBitmap === 'function') return window.createImageBitmap(file);
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () { img.onload = img.onerror = null; resolve(img); };
        img.onerror = function () { img.onload = img.onerror = null; reject(new Error('unreadable')); };
        img.src = String(fr.result);
      };
      fr.onerror = function () { reject(new Error('unreadable')); };
      fr.readAsDataURL(file);
    });
  }
  function dropBitmap(b) {
    try { if (b && typeof b.close === 'function') b.close(); else if (b) b.src = ''; } catch (e) { /* gone */ }
  }

  /** GateControl reads QR codes with its own camera dialog (GC.scanQr, GateControl ≥ 1.196.0). */
  function hostScan() { return !!(window.GC && typeof window.GC.scanQr === 'function'); }
  var CAMERA_ERR = { denied: 'qr.camera_denied', no_camera: 'qr.camera_none', insecure: 'qr.camera_insecure', timeout: 'qr.camera_timeout' };
  var CAMERA_QUIET = ['cancelled', 'hidden', 'busy', 'rate_limited', 'no_gesture'];

  function qrErrText(code) {
    if (code === 'hotp') return T('qr.hotp');
    if (code === 'invalid') return T('qr.invalid');
    if (code === 'too_big') return T('qr.too_many');
    return T('qr.none');
  }

  /** The panel under the 2FA field → onResult({ uri, title, account }) once a usable code was read. */
  function qrPanel(onResult) {
    stopQr();
    var epoch = S.epoch;
    var run = { stop: null };
    var busy = false;
    var alive = function () { return qrRun === run && epoch === S.epoch; };
    var status = h('p', { class: 'vp-hint', attrs: { role: 'status', 'aria-live': 'polite' } });
    var choices = h('div', { class: 'vp-qr-pick', hidden: true });
    var file = h('input', { type: 'file', hidden: true, attrs: { accept: 'image/*', 'aria-hidden': 'true', tabindex: '-1' } });

    function say(text, bad) {
      status.textContent = text || '';
      status.className = 'vp-hint' + (bad ? ' is-bad' : '');
    }
    function finish(r) {
      stopQr();
      onResult({ uri: r.uri, title: r.title || null, account: r.account || null });
    }
    function showChoices(r) {
      clear(choices);
      choices.appendChild(h('p', { class: 'vp-hint', text: T('qr.pick_account') }));
      if (r.batchSize > 1) choices.appendChild(h('p', { class: 'vp-hint', text: T('qr.batch', { index: r.batchIndex + 1, count: r.batchSize }) }));
      r.entries.forEach(function (x) {
        var name = [x.issuer, x.account].filter(Boolean).join(' · ') || T('type.totp');
        choices.appendChild(h('button', { type: 'button', class: 'vp-qr-choice', disabled: !x.uri, on: { click: function () { if (alive() && x.uri) finish(x); } } }, [
          h('span', { class: 'vp-qr-choice-n', text: name }),
          x.uri ? null : h('span', { class: 'vp-hint is-bad', text: x.code === 'hotp' ? T('qr.hotp_short') : T('qr.unsupported') }),
        ]));
      });
      choices.hidden = false;
      say('');
    }
    /** The text a QR code held (null: none found). */
    function handle(text) {
      clear(choices);
      choices.hidden = true;
      if (text == null) { say(T('qr.none'), true); return; }
      var r = L.qrTotp(text);
      if (r.kind === 'totp') { finish(r); return; }
      if (r.kind === 'migration') {
        var usable = r.entries.filter(function (x) { return x.uri; });
        if (r.entries.length === 1 && usable.length === 1) { finish(usable[0]); return; }
        showChoices(r);
        return;
      }
      say(qrErrText(r.code), true);
    }
    function readFile(f) {
      if (!f || busy || !alive()) return;
      file.value = '';
      if (f.type && !/^image\//i.test(f.type)) { say(T('qr.unreadable'), true); return; }
      if (f.size > MAX_QR_IMAGE_BYTES) { say(T('qr.too_large'), true); return; }
      busy = true;
      say(T('qr.reading'));
      bitmapOf(f).then(function (bmp) {
        try {
          if (!alive()) return { gone: true };
          return { text: qrFromPicture(bmp, bmp.width || bmp.naturalWidth, bmp.height || bmp.naturalHeight) };
        } finally {
          dropBitmap(bmp);
        }
      }).then(function (res) {
        busy = false;
        if (res.gone || !alive()) return;
        handle(res.text);
      }, function () {
        busy = false;
        if (alive()) say(T('qr.unreadable'), true);
      });
    }
    /** The first picture of a DataTransferItemList (kind 'file') or a FileList. */
    function imageOf(list) {
      for (var i = 0; list && i < list.length; i++) {
        var it = list[i];
        if (!it || !/^image\//i.test(it.type || '')) continue;
        if (it.kind === 'file' && typeof it.getAsFile === 'function') return it.getAsFile();
        if (it.kind === undefined) return it;
      }
      return null;
    }
    function onPaste(e) {
      if (!alive()) return;
      var cd = e.clipboardData;
      var f = cd ? imageOf(cd.items) || imageOf(cd.files) : null;
      if (!f) return; // text goes where it was pasted
      e.preventDefault();
      readFile(f);
    }
    // a file dropped anywhere in the tab while the panel is open (the browser would try to open it instead); dragged
    // text still goes into the field it is dropped on
    function hasFiles(dt) {
      var t = dt && dt.types;
      for (var i = 0; t && i < t.length; i++) if (t[i] === 'Files') return true;
      return false;
    }
    function onDragOver(e) {
      if (!alive() || !hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
    function onDrop(e) {
      var dt = e.dataTransfer;
      if (!alive() || !hasFiles(dt)) return;
      e.preventDefault();
      var f = imageOf(dt.files) || imageOf(dt.items);
      if (f) readFile(f);
      else say(T('qr.unreadable'), true);
    }

    // „Mit Kamera scannen“ (1.3.0): GateControl's dialog → the text → the same handling as a picture
    run.camera = function () {
      if (busy || !alive() || !hostScan()) return;
      busy = true;
      clear(choices);
      choices.hidden = true;
      say(T('qr.camera_open'));
      var done = function (r) {
        busy = false;
        if (!alive()) return; // locked or closed meanwhile: the text is dropped unread
        if (r && typeof r.text === 'string' && r.text) { handle(r.text); return; }
        var code = r && r.code;
        if (!code || CAMERA_QUIET.indexOf(code) >= 0) { say(''); return; }
        say(T(CAMERA_ERR[code] || 'qr.camera_failed'), true);
      };
      var p;
      try { p = window.GC.scanQr({ hint: T('qr.camera_hint'), accept: ['otpauth://', 'otpauth-migration://'] }); } catch (e) { p = null; }
      Promise.resolve(p).then(done, function () { done(null); });
    };
    run.stop = function () {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
      file.value = '';
      file.onchange = null;
      clear(choices);
    };
    qrRun = run;
    document.addEventListener('paste', onPaste);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    file.onchange = function () { readFile(file.files && file.files[0]); };

    return h('div', { class: 'vp-gen vp-qr-panel' }, [
      h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('qr.pick'), function () { if (!busy) { file.value = ''; file.click(); } }, { small: true, icon: 'image' })]),
      h('span', { class: 'vp-hint', text: T('qr.paste_hint') }),
      choices,
      status,
      h('span', { class: 'vp-hint', text: T('qr.privacy') }),
      file,
    ]);
  }

  /**
   * The generator below a secret field. 1.6.0: "Hex (Bytes)" / "Base64url (Bytes)" — random bytes for a secret of
   * one's own (webhook, signature); o.bytes starts there (an API key's secret).
   */
  function genPanel(onUse, o) {
    var x = o || {};
    var opts = { format: x.bytes ? 'hex' : 'chars', bytes: 32, words: false, length: 20, upper: true, digits: true, symbols: true, avoidAmbiguous: false, wordCount: 4 };
    var out = h('input', { type: 'text', class: 'vp-input vp-mono', readOnly: true, attrs: { 'aria-label': T('gen.title'), spellcheck: 'false' } });
    var strength = h('span', { class: 'vp-hint' });
    var lenLabel = h('span', { class: 'vp-label' });
    var range = h('input', { type: 'range', class: 'vp-range' });
    var byteHint = x.bytes ? h('span', { class: 'vp-hint', text: T('gen.bytes_hint') }) : null;
    function regen() {
      var bytes = opts.format !== 'chars';
      out.value = L.generatePassword(opts);
      strength.textContent = bytes ? T('strength.very_strong') + ' · ' + T('gen.bits', { n: opts.bytes * 8 }) + ' · ' + T('strength.chars', { chars: out.value.length })
        : T('strength.' + L.passwordStrength(out.value)) + ' · ' + T('strength.chars', { chars: Array.from(out.value).length });
      lenLabel.textContent = bytes ? T('gen.bytes', { n: opts.bytes }) : opts.words ? T('gen.word_count', { n: opts.wordCount }) : T('gen.length', { n: opts.length });
      range.min = bytes ? 16 : opts.words ? 3 : 8;
      range.max = bytes ? 64 : opts.words ? 8 : 64;
      range.value = String(bytes ? opts.bytes : opts.words ? opts.wordCount : opts.length);
      charOpts.hidden = opts.words || bytes;
    }
    range.addEventListener('input', function () {
      if (opts.format !== 'chars') opts.bytes = Number(range.value);
      else if (opts.words) opts.wordCount = Number(range.value);
      else opts.length = Number(range.value);
      regen();
    });
    function check(key, label) {
      var c = h('input', { type: 'checkbox', checked: opts[key], on: { change: function () { opts[key] = c.checked; regen(); } } });
      return h('label', { class: 'vp-check', attrs: { 'data-chars': true } }, [c, h('span', { text: label })]);
    }
    var modeSel = h('select', { class: 'vp-input', attrs: { 'aria-label': T('gen.mode') }, on: { change: function () {
      opts.words = modeSel.value === 'words';
      opts.format = modeSel.value === 'hex' || modeSel.value === 'base64url' ? modeSel.value : 'chars';
      regen();
    } } }, [
      h('option', { value: 'random', text: T('gen.random') }), h('option', { value: 'words', text: T('gen.words') }),
      h('option', { value: 'hex', text: T('gen.hex'), selected: opts.format === 'hex' }), h('option', { value: 'base64url', text: T('gen.base64url') }),
    ]);
    var charOpts = h('div', { class: 'vp-gen-opts' }, [check('upper', T('gen.upper')), check('digits', T('gen.digits')), check('symbols', T('gen.symbols')), check('avoidAmbiguous', T('gen.ambiguous'))]);
    regen();
    return h('div', { class: 'vp-gen' }, [
      h('div', { class: 'vp-gen-out' }, [out, ibtn('refresh', T('gen.again'), regen)]),
      strength,
      h('div', { class: 'vp-gen-row' }, [modeSel, h('div', { class: 'vp-gen-len' }, [lenLabel, range])]),
      charOpts,
      byteHint,
      h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('gen.use'), function () { onUse(out.value); }, { primary: true, small: true })]),
    ]);
  }

  // ── the tag field (1.7.0) ────────────────────────────────

  /** A tag's name with the typed part marked (suggestions). */
  function markMatch(tag, typed) {
    var k = L.tagKey(L.cleanTag(typed));
    var low = L.tagKey(tag);
    var i = k ? low.indexOf(k) : -1;
    if (i < 0 || low.length !== tag.length) return [tag];
    return [tag.slice(0, i), h('mark', { text: tag.slice(i, i + k.length) }), tag.slice(i + k.length)].filter(function (x) { return x !== ''; });
  }

  /**
   * „Tags“ in the form: chips with ×, a text field and suggestions below it (the target vault's tags first, then the
   * other vaults', at the end „Neuer Tag „…““). Enter, comma or Tab take the text (an existing spelling wins); Backspace
   * on an empty field removes the last chip; at most 20. Tags of a later format are shown, not edited.
   * → { node, flush() } — flush takes what is still typed (before saving).
   */
  function tagField(dr) {
    var label = h('span', { class: 'vp-label', text: T('field.tags') });
    if (dr.tagsRaw !== undefined) {
      var shownRaw = L.entryTags({ tags: dr.tagsRaw });
      return { node: h('div', { class: 'vp-field', attrs: { 'data-field': 'tags' } }, [label, h('span', { class: 'vp-chips' }, shownRaw.map(function (t) { return h('span', { class: 'vp-rtag', text: t }); })), h('span', { class: 'vp-hint', text: T('tags.foreign') })]), flush: function () {} };
    }
    var stock = function () { return L.tagIndex(S.entries.filter(function (e) { return !e.trashed; }).map(summaryOf)); };
    var chips = h('span', { class: 'vp-tagin-chips' });
    var input = h('input', { type: 'text', attrs: { 'aria-label': T('tags.add'), autocomplete: 'off', spellcheck: 'false', maxlength: '200', 'aria-autocomplete': 'list' } });
    var box = h('div', { class: 'vp-tagin', on: { click: function (ev) { if (ev.target === box) input.focus(); } } }, [chips, input]);
    var sugg = h('div', { class: 'vp-sugg', hidden: true, attrs: { role: 'listbox', 'aria-label': T('tags.suggestions') } });
    var hint = h('span', { class: 'vp-hint' });
    var options = [];
    var active = -1;
    function draw() {
      clear(chips);
      dr.tags.forEach(function (t, i) {
        chips.appendChild(h('span', { class: 'vp-rtag' }, [t, h('button', { type: 'button', attrs: { 'aria-label': T('tags.remove_one', { tag: t }), title: T('tags.remove_one', { tag: t }) }, on: { click: function () {
          dr.tags.splice(i, 1);
          draw();
          input.focus();
        } } }, [icon('close', 12)])]));
      });
      var full = dr.tags.length >= L.MAX_TAGS;
      input.disabled = full;
      input.placeholder = full ? T('tags.full') : dr.tags.length ? T('tags.add_more') : T('tags.add');
      hint.textContent = full ? T('tags.full_hint') : stock().length || dr.tags.length ? T('tags.hint') : T('tags.empty_hint');
    }
    function hide() { sugg.hidden = true; clear(sugg); options = []; active = -1; }
    function take(raw) {
      var r = L.addTag(dr.tags, L.canonicalTag(stock(), raw));
      if (r.added) dr.tags = r.tags;
      else if (r.reason === 'full') toast(T('tags.full'), 'error');
      input.value = '';
      draw();
    }
    function show() {
      clear(sugg);
      options = [];
      active = -1;
      if (input.disabled) { sugg.hidden = true; return; }
      var r = L.tagSuggestions(stock(), input.value, { vaultId: dr.vaultId, taken: dr.tags });
      var here = r.items.filter(function (x) { return x.here; });
      var other = r.items.filter(function (x) { return !x.here; });
      var option = function (kids, sub, onPick) {
        var b = h('button', { type: 'button', attrs: { role: 'option', 'aria-selected': 'false' }, on: { mousedown: function (ev) { ev.preventDefault(); }, click: function () { onPick(); input.focus(); show(); } } }, kids.concat([h('span', { class: 's', text: sub })]));
        options.push({ node: b, pick: onPick });
        sugg.appendChild(b);
      };
      if (here.length) sugg.appendChild(h('div', { class: 'vp-sugg-h', text: T('tags.sugg_here', { vault: dr.vaultId ? vaultName(dr.vaultId) : '' }) }));
      here.forEach(function (x) { option([icon('tag', 14), h('span', null, markMatch(x.tag, input.value))], P('tags.n_entries', x.count), function () { take(x.tag); }); });
      if (other.length) sugg.appendChild(h('div', { class: 'vp-sugg-h', text: T('tags.sugg_other') }));
      other.forEach(function (x) {
        var where = vaultOrder(x.vaults).map(function (vid) { return vaultName(vid) + ' ' + x.vaults[vid]; }).join(' · ');
        option([icon('tag', 14), h('span', null, markMatch(x.tag, input.value))], where, function () { take(x.tag); });
      });
      if (r.create) option([icon('plus', 14), h('span', { text: T('tags.new_tag', { tag: r.create }) })], T('tags.enter'), function () { take(r.create); });
      sugg.hidden = !options.length;
    }
    function move(d) {
      if (!options.length) return;
      if (active >= 0) options[active].node.setAttribute('aria-selected', 'false');
      active = (active + d + options.length) % options.length;
      options[active].node.setAttribute('aria-selected', 'true');
    }
    input.addEventListener('keydown', function (ev) {
      var typed = input.value.trim();
      if (ev.key === 'Enter' || ev.key === ',') {
        ev.preventDefault();
        if (ev.key === 'Enter' && active >= 0 && options[active]) options[active].pick();
        else if (typed) take(input.value);
        show();
      } else if (ev.key === 'Tab' && typed) {
        ev.preventDefault();
        take(input.value);
        show();
      } else if (ev.key === 'Backspace' && input.value === '' && dr.tags.length) {
        dr.tags.pop();
        draw();
        show();
      } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        move(ev.key === 'ArrowDown' ? 1 : -1);
      } else if (ev.key === 'Escape' && !sugg.hidden) {
        ev.preventDefault();
        hide();
      }
    });
    input.addEventListener('input', function () {
      // a pasted "Bank, Finanzen": every part before the last comma becomes a tag
      if (input.value.indexOf(',') >= 0) {
        var parts = input.value.split(',');
        var last = parts.pop();
        parts.forEach(function (x) { if (x.trim()) take(x); });
        input.value = last;
      }
      show();
    });
    input.addEventListener('focus', show);
    input.addEventListener('blur', hide);
    draw();
    return {
      node: h('div', { class: 'vp-field', attrs: { 'data-field': 'tags' } }, [label, box, sugg, hint]),
      flush: function () { if (input.value.trim()) take(input.value); hide(); },
    };
  }

  function paneEdit() {
    var p = S.pane;
    var dr = p.draft;
    var isNew = !dr.id;
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var conflictBox = h('div');
    var writable = S.views.filter(function (x) { return L.canWrite(x.vault); });
    var typeSel = h('select', { class: 'vp-input', on: { change: function () {
      dr.type = typeSel.value;
      if (dr.type === 'login' && !dr.urls.length) dr.urls = [''];
      if (dr.type === 'apikey' && !dr.fields.preset) dr.fields.preset = 'generic';
      renderDetail();
    } } },
      L.TYPES.map(function (t) { return h('option', { value: t, text: T('type.' + t), selected: dr.type === t }); }));
    var vaultSel = h('select', { class: 'vp-input', on: { change: function () { dr.vaultId = vaultSel.value; } } },
      writable.map(function (x) { return h('option', { value: x.vault.id, text: vaultName(x.vault.id), selected: dr.vaultId === x.vault.id }); }));
    if (!dr.vaultId && writable[0]) dr.vaultId = writable[0].vault.id;
    var title = h('input', { type: 'text', class: 'vp-input', value: dr.title, attrs: { maxlength: '300', 'data-autofocus': isNew ? true : null }, on: { input: function () { dr.title = title.value; } } });
    var api = dr.type === 'apikey';
    var form = [
      h('div', { class: 'vp-grid2' }, [inputRow(T('edit.type'), typeSel), inputRow(T('field.vault'), vaultSel)]),
      api ? presetField(dr) : null,
      inputRow(T('field.title'), title),
    ];
    if (api) apikeyFields(dr, form);
    var inputs = {};
    (api ? [] : L.FIELDS[dr.type] || []).forEach(function (f) {
      var val = dr.fields[f.key] || '';
      var label = f.totp ? T('field.totp_secret') : T('field.' + f.key);
      var input;
      if (f.check) {
        // 1.4.1: „Verstecktes Netz“ — stored as fields.hidden 'true' (gone when off); the QR code gets H:true
        var box = h('input', { type: 'checkbox', checked: L.fieldOn(val), attrs: { 'data-field': f.key }, on: { change: function () { dr.fields[f.key] = box.checked ? 'true' : ''; } } });
        form.push(h('label', { class: 'vp-check' }, [box, h('span', null, [T('field.' + f.key), h('span', { class: 'vp-hint', text: ' · ' + T('field.' + f.key + '_hint') })])]));
        return;
      }
      if (f.multiline) {
        input = h('textarea', { class: 'vp-input', rows: 3, value: val, on: { input: function () { dr.fields[f.key] = input.value; } } });
        form.push(inputRow(label, input));
        return;
      }
      input = h('input', { type: f.secret && !f.totp ? 'password' : 'text', class: 'vp-input' + (f.secret ? ' vp-mono' : ''), value: val, attrs: { autocomplete: 'off', spellcheck: 'false', 'aria-label': f.totp ? label : null }, on: { input: function () {
        dr.fields[f.key] = input.value;
        if (f.totp) {
          tHint.textContent = input.value.trim() && !L.parseTotp(input.value) ? T('totp.invalid') : '';
          var lbl = L.totpLabel(input.value);
          if (lbl && !dr.title.trim()) { dr.title = lbl; title.value = lbl; }
        }
      } } });
      var tHint = h('span', { class: 'vp-hint is-bad' });
      inputs[f.key] = input;
      if (f.totp) {
        // 1.2.0: the key from a QR code (picture or screenshot) instead of typing it
        var qrBox = h('div', { hidden: true });
        var closeQr = function () { stopQr(); clear(qrBox); qrBox.hidden = true; };
        var openQr = function () {
          qrBox.appendChild(qrPanel(function (r) {
            closeQr();
            input.value = r.uri;
            dr.fields[f.key] = r.uri;
            tHint.textContent = '';
            if (r.title && !dr.title.trim()) { dr.title = r.title; title.value = r.title; }
            if (dr.type === 'login' && r.account && inputs.username && !String(dr.fields.username || '').trim()) {
              dr.fields.username = r.account;
              inputs.username.value = r.account;
            }
            toast(T('qr.applied'));
          }));
          qrBox.hidden = false;
        };
        var qrBtn = btn(T('qr.from_image'), function () {
          if (!qrBox.hidden) { closeQr(); return; }
          openQr();
        }, { small: true, icon: 'qr' });
        // 1.3.0: GateControl's camera dialog (only when the host has GC.scanQr); the panel shows the outcome
        var camBtn = hostScan() ? btn(T('qr.camera'), function () {
          if (qrBox.hidden) openQr();
          if (qrRun && qrRun.camera) qrRun.camera();
        }, { small: true, icon: 'camera' }) : null;
        form.push(h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: label }), h('span', { class: 'vp-pw vp-totp-in' }, [input, qrBtn, camBtn]), tHint, qrBox]));
      } else if (f.secret) {
        var genBox = h('div', { hidden: true });
        var row = h('span', { class: 'vp-pw' }, [input,
          ibtn('eye', T('p.reveal'), function () { input.type = input.type === 'password' ? 'text' : 'password'; }),
          f.key === 'password' ? ibtn('dice', T('gen.title'), function () {
            genBox.hidden = !genBox.hidden;
            if (!genBox.hidden && !genBox.firstChild) genBox.appendChild(genPanel(function (pw) { input.value = pw; dr.fields[f.key] = pw; input.type = 'text'; genBox.hidden = true; }));
          }) : null,
        ]);
        form.push(h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: label }), row, genBox]));
      } else {
        form.push(h('label', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: label }), input]));
      }
    });
    if (dr.type === 'login' || dr.urls.length || api) {
      var urlBox = h('div', { class: 'vp-list-edit' });
      var drawUrls = function () {
        clear(urlBox);
        dr.urls.forEach(function (u, i) {
          var inp = h('input', { type: 'text', class: 'vp-input', value: u, attrs: { inputmode: 'url', autocomplete: 'off', spellcheck: 'false', 'aria-label': T('field.url') }, on: { input: function () { dr.urls[i] = inp.value; } } });
          urlBox.appendChild(h('div', { class: 'vp-pw' }, [inp, ibtn('close', T('edit.remove_url'), function () { dr.urls.splice(i, 1); drawUrls(); })]));
        });
        urlBox.appendChild(btn(T('edit.add_url'), function () { dr.urls.push(''); drawUrls(); }, { icon: 'plus', small: true, ghost: true }));
      };
      drawUrls();
      form.push(h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: T('field.urls') }), urlBox, api ? h('span', { class: 'vp-hint', text: T('apikey.urls_hint') }) : null]));
    }
    if (dr.type === 'login' || (dr.urls.length && !api)) {
      // 1.5.0: „Passt zu“ — the whole domain (default, no key) or only this exact address (match "exact");
      // a value of a later version shows as the default and stays until it is changed here
      var matchSel = h('select', { class: 'vp-input', attrs: { 'data-field': 'match' }, on: { change: function () { dr.match = matchSel.value === 'exact' ? 'exact' : null; } } }, [
        h('option', { value: 'domain', text: T('match.domain'), selected: dr.match !== 'exact' }),
        h('option', { value: 'exact', text: T('match.exact'), selected: dr.match === 'exact' }),
      ]);
      form.push(inputRow(T('field.match'), matchSel, T('match.hint')));
    }
    var notes = h('textarea', { class: 'vp-input', rows: dr.type === 'note' ? 8 : 3, value: dr.notes, on: { input: function () { dr.notes = notes.value; } } });
    form.push(inputRow(T('field.notes'), notes));
    var customBox = h('div', { class: 'vp-list-edit' });
    var drawCustom = function () {
      clear(customBox);
      dr.custom.forEach(function (c, i) {
        var n = h('input', { type: 'text', class: 'vp-input', value: c.name, placeholder: T('custom.name'), attrs: { 'aria-label': T('custom.name') }, on: { input: function () { c.name = n.value; } } });
        var val = h('input', { type: c.secret ? 'password' : 'text', class: 'vp-input', value: c.value, placeholder: T('custom.value'), attrs: { 'aria-label': T('custom.value'), autocomplete: 'off', spellcheck: 'false' }, on: { input: function () { c.value = val.value; } } });
        var sec = h('input', { type: 'checkbox', checked: c.secret, on: { change: function () { c.secret = sec.checked; val.type = c.secret ? 'password' : 'text'; } } });
        customBox.appendChild(h('div', { class: 'vp-custom' }, [n, val, h('label', { class: 'vp-check' }, [sec, h('span', { text: T('custom.secret') })]), ibtn('close', T('custom.remove'), function () { dr.custom.splice(i, 1); drawCustom(); })]));
      });
      customBox.appendChild(h('div', { class: 'vp-actions vp-actions-left' }, [
        btn(T('custom.add'), function () { dr.custom.push({ name: '', value: '', secret: false }); drawCustom(); }, { icon: 'plus', small: true, ghost: true }),
        api ? btn(T('custom.add_secret'), function () { dr.custom.push({ name: '', value: '', secret: true }); drawCustom(); }, { icon: 'key', small: true, ghost: true }) : null,
      ]));
    };
    drawCustom();
    form.push(h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: T('custom.title') }), customBox]));
    var tagUi = tagField(dr);
    form.push(tagUi.node);
    var fav = h('input', { type: 'checkbox', checked: dr.fav, on: { change: function () { dr.fav = fav.checked; } } });
    form.push(h('label', { class: 'vp-check' }, [fav, h('span', { text: T('fav.label') })]));

    var saveBtn;
    function doSave(baseRev, asCopy) {
      tagUi.flush();
      var problem = L.draftError(dr);
      if (problem) { err.textContent = T(problem); return; }
      var data = L.draftToData(dr);
      if (!data) { err.textContent = T('err.invalid'); return; }
      var id = dr.id;
      var base = baseRev;
      if (asCopy) {
        id = null;
        base = 0;
        data.title = (data.title + ' ' + T('edit.conflict_suffix')).trim();
      }
      if (!id) id = VC.newId();
      saveBtn.disabled = true;
      err.textContent = '';
      saveEntry(id, dr.vaultId, data, base).then(function () {
        toast(T('edit.saved'));
        S.selected = id;
        setPane('entry', { id: id });
        refresh();
      }, function (e) {
        saveBtn.disabled = false;
        // 1.8.0: the newer version differs only in used backup codes → merged and saved again, once
        var cur = e.code === 'conflict' && !asCopy && id === dr.id ? entryOf(id) : null;
        var merged = cur && !p.merged ? L.backupMerge(data, cur.data, L.draftToData(p.orig)) : null;
        if (merged) {
          p.merged = true;
          saveBtn.disabled = true;
          saveEntry(id, dr.vaultId, merged, cur.rev).then(function () {
            toast(T('edit.saved'));
            S.selected = id;
            setPane('entry', { id: id });
            refresh();
          }, function (e2) { saveBtn.disabled = false; err.textContent = errText(e2); });
          return;
        }
        if (e.code === 'conflict' && e.extra && e.extra.current) {
          p.baseRev = e.extra.current.rev;
          clear(conflictBox);
          conflictBox.appendChild(notice('warn', T('edit.conflict'), h('div', { class: 'vp-actions vp-actions-left' }, [
            btn(T('edit.overwrite'), function () { clear(conflictBox); doSave(p.baseRev, false); }, { small: true }),
            btn(T('edit.save_copy'), function () { clear(conflictBox); doSave(0, true); }, { small: true }),
          ])));
          refresh();
          return;
        }
        err.textContent = errText(e);
      });
    }
    saveBtn = btn(T('p.save'), function () { doSave(p.baseRev, false); }, { primary: true });
    var cancel = function () {
      var leave = function () { if (dr.id) setPane('entry', { id: dr.id }); else { S.selected = null; setPane('none'); } renderList(); };
      if (!L.draftChanged(dr, p.orig)) { leave(); return; }
      ask(T('edit.discard_title'), T('edit.discard'), { danger: true }).then(function (yes) { if (yes) leave(); });
    };
    return h('div', { class: 'vp-pane' }, [
      paneHead(isNew ? T('new.' + dr.type) : T('edit.title'), cancel),
      conflictBox,
      h('div', { class: 'vp-form' }, form),
      err,
      h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), cancel), saveBtn]),
    ]);
  }

  // ── history ──────────────────────────────────────────────

  function paneHistory(id) {
    var e = entryOf(id);
    var box = h('div', { class: 'vp-hist' }, [h('p', { class: 'vp-muted', text: T('p.loading') })]);
    var writable = e && L.canWrite(vaultOf(e.vaultId));
    var epoch = S.epoch;
    history(id).then(function (list) {
      if (epoch !== S.epoch || S.pane.kind !== 'history' || S.pane.id !== id) return;
      clear(box);
      if (!list.length) { box.appendChild(h('p', { class: 'vp-muted', text: T('history.empty') })); return; }
      list.forEach(function (x) {
        var meta = [fmtWhen(x.updatedAt), x.device].filter(Boolean).join(' · ');
        var detail = h('div', { class: 'vp-fields', hidden: true }, entryRows(x.data, 'h' + x.rev, { backupCount: true }));
        var toggle = btn(T('history.show'), function () { detail.hidden = !detail.hidden; toggle.lastChild.textContent = detail.hidden ? T('history.show') : T('history.hide'); }, { small: true, ghost: true });
        box.appendChild(h('div', { class: 'vp-hist-it' }, [
          h('div', { class: 'vp-hist-head' }, [
            h('div', { class: 'vp-hist-tx' }, [h('b', { text: T('history.version', { rev: x.rev }) + ' · ' + (x.data.title || T('p.untitled')) }), h('span', { class: 'vp-muted', text: meta })]),
            toggle,
            writable && L.isKnownType(x.data.type) && e && L.isKnownType(e.data.type) ? btn(T('history.restore'), function () {
              var cur = entryOf(id);
              if (!cur) return;
              act(saveEntry(id, cur.vaultId, x.data, cur.rev).then(function () { setPane('entry', { id: id }); }), T('history.restored'));
            }, { small: true }) : null,
          ]),
          detail,
        ]));
      });
    }, function (err) {
      clear(box);
      box.appendChild(h('p', { class: 'vp-err', text: errText(err) }));
    });
    return h('div', { class: 'vp-pane' }, [paneHead(T('history.title') + (e ? ' · ' + (e.data.title || '') : ''), function () { setPane('entry', { id: id }); }), box]);
  }

  // ── vaults and sharing ───────────────────────────────────

  function roleSelect(value, onChange, disabled) {
    var s = h('select', { class: 'vp-input vp-input-sm', disabled: disabled, attrs: { 'aria-label': T('share.role') }, on: { change: function () { onChange(s.value); } } },
      L.ROLES.map(function (r) { return h('option', { value: r, text: T('role.' + r), selected: r === value }); }));
    return s;
  }

  function paneVaults() {
    var name = h('input', { type: 'text', class: 'vp-input', placeholder: T('vaults.name_hint'), attrs: { maxlength: '200', 'aria-label': T('vaults.name') } });
    var create = btn(T('p.create'), function () {
      create.disabled = true;
      act(Promise.resolve().then(function () { return createVault(name.value); }).then(function (v) { setPane('vault', { id: v.id }); }), null).then(function () { create.disabled = false; });
    }, { primary: true });
    var mySafety = '';
    try { mySafety = VC.safetyNumber(S.keys.publicKey); } catch (e) { mySafety = ''; }
    return h('div', { class: 'vp-pane' }, [
      paneHead(T('vaults.title')),
      h('div', { class: 'vp-vlist' }, S.views.map(function (x) {
        var v = x.vault;
        var info = [v.kind === 'personal' ? T('vaults.personal') : T('vaults.shared') + ' · ' + P('vaults.members', v.members.length), T('role.' + v.role)];
        if (v.pending) info.push(T('vaults.rekeying'));
        else if (v.needsRekey) info.push(T('vaults.rekey_needed'));
        return h('button', { type: 'button', class: 'vp-vrow', on: { click: function () { setPane('vault', { id: v.id }); } } }, [
          avatar(vaultName(v.id)),
          h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: vaultName(v.id) }), h('span', { class: 'vp-row-s', text: info.join(' · ') })]),
        ]);
      })),
      section(T('vaults.new'), h('div', { class: 'vp-inline' }, [name, create])),
      mySafety ? section(T('safety.mine'), [h('p', { class: 'vp-safety', text: mySafety }), h('p', { class: 'vp-hint', text: T('safety.mine_text') })]) : null,
    ]);
  }

  function paneVault(id) {
    var v = vaultOf(id);
    if (!v) return h('div', { class: 'vp-pane' }, [paneHead(T('vaults.title'), function () { setPane('vaults'); }), h('p', { class: 'vp-muted', text: T('err.not_found') })]);
    var manage = L.canManage(v);
    var myId = me();
    var kids = [paneHead(vaultName(id), function () { setPane('vaults'); })];
    if (v.pending) kids.push(notice('warn', T('vaults.rekeying_text')));
    else if (v.needsRekey) kids.push(notice('info', T('vaults.rekey_needed_text')));
    if (manage) {
      var name = h('input', { type: 'text', class: 'vp-input', value: vaultName(id), attrs: { maxlength: '200', 'aria-label': T('vaults.name') } });
      kids.push(section(T('vaults.rename'), h('div', { class: 'vp-inline' }, [name, btn(T('vaults.rename'), function () {
        act(Promise.resolve().then(function () { return renameVault(id, name.value); }).then(function () { setPane('vault', { id: id }); }), T('vaults.renamed'));
      })])));
    }
    if (v.kind === 'personal') {
      kids.push(h('p', { class: 'vp-muted', text: T('share.personal_hint') }));
      return h('div', { class: 'vp-pane' }, kids);
    }
    var members = h('div', { class: 'vp-members' }, v.members.map(function (m) {
      var self = m.userId === myId;
      return h('div', { class: 'vp-member' }, [
        avatar(m.name),
        h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: self ? T('share.you', { name: m.name }) : m.name }), h('span', { class: 'vp-row-s', text: T('roleHint.' + m.role) })]),
        manage && !self ? roleSelect(m.role, function (role) {
          act(api('PUT', 'vaults/' + encodeURIComponent(id) + '/members/' + m.userId, { role: role }).then(function (raw) { applyVault(raw.vault); setPane('vault', { id: id }); }), T('share.role_set'));
        }) : h('span', { class: 'vp-tag', text: T('role.' + m.role) }),
        manage && !self ? ibtn('close', T('share.remove_person', { name: m.name }), function () {
          ask(T('share.remove_confirm', { person: m.name, name: vaultName(id) }) + ' ' + T('share.remove_info'), T('p.remove'), { danger: true }).then(function (yes) {
            if (!yes) return;
            act(api('DELETE', 'vaults/' + encodeURIComponent(id) + '/members/' + m.userId).then(function (raw) {
              if (raw.vault) applyVault(raw.vault); else dropVault(id);
              setPane(vaultOf(id) ? 'vault' : 'vaults', { id: id });
            }), T('share.removed'));
          });
        }) : null,
      ]);
    }));
    kids.push(section(T('share.members', { count: v.members.length }), members));
    if (manage) kids.push(section(T('share.add_person'), addPersonBox(v)));
    kids.push(h('p', { class: 'vp-hint', text: T('share.remove_info') }));
    kids.push(h('div', { class: 'vp-actions vp-actions-left' }, [
      btn(T('share.leave'), function () {
        ask(T('share.leave_confirm', { name: vaultName(id) }), T('share.leave'), { danger: true }).then(function (yes) {
          if (!yes) return;
          act(api('DELETE', 'vaults/' + encodeURIComponent(id) + '/members/' + myId).then(function () { dropVault(id); setPane('vaults'); }), T('share.left'));
        });
      }, { danger: true, small: true }),
      manage ? btn(T('share.delete_vault'), function () {
        ask(T('share.delete_confirm', { name: vaultName(id) }), T('share.delete_vault'), { danger: true }).then(function (yes) {
          if (!yes) return;
          act(api('DELETE', 'vaults/' + encodeURIComponent(id)).then(function () { dropVault(id); setPane('vaults'); }), T('share.deleted'));
        });
      }, { danger: true, small: true }) : null,
    ]));
    return h('div', { class: 'vp-pane' }, kids);
  }

  /** Person picker → their safety number to compare → role → add. Also used for emergency access (opts.emergency). */
  function personPicker(exclude, onPick) {
    var box = h('div', { class: 'vp-picker' }, [h('p', { class: 'vp-muted', text: T('p.loading') })]);
    var epoch = S.epoch;
    (S.people ? Promise.resolve(S.people) : loadPeople()).then(function (people) {
      if (epoch !== S.epoch) return;
      clear(box);
      var list = L.candidates(people, exclude.map(function (id) { return { userId: id }; }));
      if (!list.length) { box.appendChild(h('p', { class: 'vp-muted', text: T('share.no_people') })); return; }
      list.forEach(function (p) {
        box.appendChild(h('button', { type: 'button', class: 'vp-vrow', disabled: !p.publicKey, on: { click: function () { onPick(p); } } }, [
          avatar(p.name),
          h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: p.name }), h('span', { class: 'vp-row-s', text: p.publicKey ? T('share.has_vault') : T('share.no_vault') })]),
        ]));
      });
    }, function (e) { clear(box); box.appendChild(h('p', { class: 'vp-err', text: errText(e) })); });
    return box;
  }

  function safetyBlock(p, onReady) {
    var check = h('input', { type: 'checkbox', on: { change: function () { onReady(check.checked); } } });
    return h('div', { class: 'vp-safety-box' }, [
      h('span', { class: 'vp-label', text: T('safety.of', { name: p.name }) }),
      h('p', { class: 'vp-safety', text: p.safety }),
      h('p', { class: 'vp-hint', text: T('safety.text', { name: p.name }) }),
      h('label', { class: 'vp-check' }, [check, h('span', { text: T('safety.compared', { name: p.name }) })]),
    ]);
  }

  function addPersonBox(v) {
    var holder = h('div');
    var showPicker = function () {
      clear(holder);
      holder.appendChild(h('p', { class: 'vp-hint', text: T('share.add_sub') }));
      holder.appendChild(personPicker(v.members.map(function (m) { return m.userId; }), function (p) {
        clear(holder);
        var role = 'write';
        var addBtn = btn(T('share.add'), function () {
          addBtn.disabled = true;
          act(addMember(v.id, p, role).then(function () { S.people = null; setPane('vault', { id: v.id }); }), T('share.added', { name: p.name })).then(function () { addBtn.disabled = false; });
        }, { primary: true, disabled: true });
        holder.appendChild(safetyBlock(p, function (ok) { addBtn.disabled = !ok; }));
        holder.appendChild(h('div', { class: 'vp-grid2' }, [inputRow(T('share.role'), roleSelect(role, function (r) { role = r; hint.textContent = T('roleHint.' + r); })), h('span')]));
        var hint = h('p', { class: 'vp-hint', text: T('roleHint.' + role) });
        holder.appendChild(hint);
        holder.appendChild(h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('p.back'), showPicker, { small: true }), addBtn]));
      }));
    };
    showPicker();
    return holder;
  }

  // ── emergency access ─────────────────────────────────────

  function waitText(hours) { var w = L.waitParts(hours); return P(w.key, w.count); }
  function remainingText(at) { var r = L.remaining(at); return T('em.remaining', { hours: r.hours, minutes: r.minutes }); }

  function emergencyStep(id, step, okText) {
    return act(api('POST', 'emergency/' + id + '/' + step, {}).then(function () { if (S.pane.kind === 'emergency') renderDetail(); }), okText);
  }

  function paneEmergency() {
    var box = h('div', { class: 'vp-em' }, [h('p', { class: 'vp-muted', text: T('p.loading') })]);
    var epoch = S.epoch;
    api('GET', 'emergency').then(function (raw) {
      if (epoch !== S.epoch || S.pane.kind !== 'emergency') return;
      var r = L.parseEmergencyList(raw);
      if (!r) throw codeErr('invalid_answer');
      clear(box);
      // requests to me
      r.granted.filter(function (x) { return x.status === 'requested'; }).forEach(function (x) {
        box.appendChild(notice('warn', T('em.requested', { name: x.grantee.name }), [
          h('span', { class: 'vp-muted', text: ' ' + T('em.requested_text', { name: x.grantee.name, time: remainingText(x.releaseAt) }) }),
          h('div', { class: 'vp-actions vp-actions-left' }, [
            btn(T('em.deny'), function () { emergencyStep(x.id, 'deny', T('em.denied')); }, { small: true }),
            btn(T('em.approve'), function () {
              ask(T('em.approve_confirm', { name: x.grantee.name }), T('em.approve'), { danger: true }).then(function (yes) { if (yes) emergencyStep(x.id, 'approve', T('em.approved')); });
            }, { small: true, danger: true }),
          ]),
        ]));
      });
      // my trusted people
      var mine = h('div', { class: 'vp-members' }, r.granted.length ? r.granted.map(function (x) {
        return h('div', { class: 'vp-member' }, [
          avatar(x.grantee.name),
          h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: x.grantee.name }), h('span', { class: 'vp-row-s', text: T('em.wait', { time: waitText(x.waitHours) }) + ' · ' + T('em.status.' + x.status) })]),
          x.status === 'granted' ? btn(T('em.take_back'), function () { emergencyStep(x.id, 'deny', T('em.taken_back')); }, { small: true }) : null,
          ibtn('close', T('em.remove'), function () {
            ask(T('em.remove_confirm', { name: x.grantee.name }), T('em.remove'), { danger: true }).then(function (yes) {
              if (yes) act(api('DELETE', 'emergency/' + x.id).then(function () { renderDetail(); }), T('em.removed'));
            });
          }),
        ]);
      }) : [h('p', { class: 'vp-muted', text: T('em.none') })]);
      box.appendChild(section(T('em.mine'), mine));
      box.appendChild(section(T('em.add'), emergencyAddBox(r.granted.map(function (x) { return x.grantee.id; }))));
      // I am trusted by
      var theirs = h('div', { class: 'vp-members' }, r.received.length ? r.received.map(function (x) {
        var status = x.status === 'requested' ? T('em.waiting_until', { time: remainingText(x.releaseAt), name: x.grantor.name }) : T('em.status.' + x.status);
        return h('div', { class: 'vp-member' }, [
          avatar(x.grantor.name),
          h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: x.grantor.name }), h('span', { class: 'vp-row-s', text: T('em.wait', { time: waitText(x.waitHours) }) + ' · ' + status })]),
          x.status === 'ready' ? btn(T('em.request'), function () {
            ask(T('em.request_confirm', { name: x.grantor.name, time: waitText(x.waitHours) }), T('em.request')).then(function (yes) { if (yes) emergencyStep(x.id, 'request', T('em.requested_done')); });
          }, { small: true }) : null,
          x.status === 'granted' ? btn(T('em.open'), function () { openEmergency(x); }, { small: true, primary: true }) : null,
          ibtn('close', T('em.decline'), function () {
            ask(T('em.decline_confirm', { name: x.grantor.name }), T('em.decline'), { danger: true }).then(function (yes) {
              if (yes) act(api('DELETE', 'emergency/' + x.id).then(function () { renderDetail(); }), T('em.declined'));
            });
          }),
        ]);
      }) : [h('p', { class: 'vp-muted', text: T('em.none') })]);
      box.appendChild(section(T('em.for'), theirs));
      box.appendChild(h('p', { class: 'vp-hint', text: T('em.info') }));
    }).catch(function (e) {
      if (epoch !== S.epoch) return;
      clear(box);
      box.appendChild(h('p', { class: 'vp-err', text: errText(e) }));
    });
    return h('div', { class: 'vp-pane' }, [paneHead(T('p.emergency')), box]);
  }

  function emergencyAddBox(exclude) {
    var holder = h('div');
    var showPicker = function () {
      clear(holder);
      holder.appendChild(personPicker(exclude, function (p) {
        clear(holder);
        var hours = 48;
        var addBtn = btn(T('share.add'), function () {
          addBtn.disabled = true;
          var sealed;
          try { sealed = VC.sealForEmergency(S.keys, p.publicKey); } catch (e) { toast(T('err.invalid'), 'error'); return; }
          act(api('POST', 'emergency', { granteeId: p.id, waitHours: hours, sealedKey: sealed }).then(function () { renderDetail(); }), T('em.added', { name: p.name }))
            .then(function () { addBtn.disabled = false; });
        }, { primary: true, disabled: true });
        var waitSel = h('select', { class: 'vp-input', on: { change: function () { hours = Number(waitSel.value); } } },
          L.WAIT_CHOICES.map(function (x) { return h('option', { value: String(x), text: waitText(x), selected: x === hours }); }));
        holder.appendChild(h('b', { text: T('em.add_title', { name: p.name }) }));
        holder.appendChild(safetyBlock(p, function (ok) { addBtn.disabled = !ok; }));
        holder.appendChild(h('div', { class: 'vp-grid2' }, [inputRow(T('em.wait_label'), waitSel), h('span')]));
        holder.appendChild(h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('p.back'), showPicker, { small: true }), addBtn]));
      }));
    };
    showPicker();
    return holder;
  }

  /** A released emergency access: the grantor's vaults and entries, read-only, decrypted in memory until lock. */
  function openEmergency(x) {
    var epoch = S.epoch;
    var mine = S.keys;
    toast(T('p.loading'));
    api('GET', 'emergency/' + x.id + '/access').then(function (raw) {
      var access = L.parseAccess(raw);
      if (!access) throw codeErr('invalid_answer');
      var grantor;
      try { grantor = VC.openEmergency(access, mine); } catch (e) { throw codeErr(e && e.code === 'access_damaged' ? 'access_damaged' : 'decrypt'); }
      var keysByVault = new Map();
      access.vaults.forEach(function (v) {
        var m = new Map();
        try { m.set(v.keyRev, VC.openSealed(v.sealedKey, grantor.publicKey, grantor.secretKey)); } catch (e) { /* skip */ }
        if (v.pending && v.pending.sealedKey) { try { m.set(v.pending.keyRev, VC.openSealed(v.pending.sealedKey, grantor.publicKey, grantor.secretKey)); } catch (e) { /* skip */ } }
        keysByVault.set(v.id, m);
      });
      VC.wipe(grantor);
      var vaults = [];
      access.vaults.forEach(function (v) {
        var k = keysByVault.get(v.id).get(v.keyRev);
        if (!k) return;
        var name = null;
        try { name = VC.decryptName(k, v.id, v.nameEnc); } catch (e) { /* … */ }
        vaults.push({ id: v.id, kind: v.kind, name: name });
      });
      var entries = [];
      var since = 0;
      var limit = 200;
      function page(guard) {
        if (epoch !== S.epoch) throw codeErr('locked');
        if (guard > 500) throw codeErr('failed');
        return api('GET', 'emergency/' + x.id + '/items?since=' + since + '&limit=' + limit).then(function (r2) {
          var pg = L.parseItemsPage(r2);
          if (!pg) throw codeErr('invalid_answer');
          pg.items.forEach(function (it) {
            var k = keysByVault.has(it.vaultId) ? keysByVault.get(it.vaultId).get(it.keyRev) : null;
            if (!k || !it.blob) return;
            var data = null;
            try { data = L.normalizeEntry(VC.decryptItem(k, it), { keepUnknown: true }); } catch (e) { data = null; }
            if (data) entries.push({ id: it.id, vaultId: it.vaultId, rev: it.rev, trashed: it.state === 'trash', updatedAt: it.updatedAt, device: it.device, data: data });
          });
          if (!pg.more) return null;
          since = pg.next;
          return page(guard + 1);
        }, function (e) {
          if ((e.code === 'plugin_error' || e.code === 'failed') && limit > 5) { limit = Math.max(5, Math.floor(limit / 4)); return page(guard + 1); }
          throw e;
        });
      }
      return page(0).finally(function () { keysByVault.forEach(function (m) { VC.wipe(m); }); }).then(function () {
        if (epoch !== S.epoch) return;
        entries.sort(function (a, b) { return String(a.data.title).localeCompare(String(b.data.title), 'de', { sensitivity: 'base' }); });
        S.emergency = { id: x.id, grantor: { id: access.grantor.id, name: access.grantor.name }, vaults: vaults, entries: entries };
        S.filter = { vaultId: 'all', query: '', tag: null, untagged: false };
        $('vp-q').value = '';
        S.selected = null;
        setPane('none');
        renderList();
        toast(T('em.opened', { name: access.grantor.name }));
      });
    }).catch(function (e) { if (epoch === S.epoch) toast(errText(e), 'error'); });
  }

  function closeEmergencyView() {
    S.emergency = null;
    S.filter = { vaultId: 'all', query: '', tag: null, untagged: false };
    $('vp-q').value = '';
    S.selected = null;
    setPane('emergency');
    renderList();
  }

  // ── „Tags verwalten“ (1.7.0) ─────────────────────────────

  /** The list filtered by one tag (from „Tags verwalten“), all vaults. */
  function showTag(tag, untagged) {
    S.filter = { vaultId: 'all', query: '', tag: tag || null, untagged: !tag && untagged === true };
    $('vp-q').value = '';
    S.selected = null;
    setPane('none');
    renderList();
  }

  /** The vault ids of a tag in the order of the navigation (personal first). */
  function vaultOrder(vaults) {
    var order = S.views.map(function (x) { return x.vault.id; });
    return Object.keys(vaults).sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
  }

  /** Where a tag is: „Persönlich 3 · Eltern 1 (nur lesen)“. */
  function tagWhere(vaults) {
    return vaultOrder(vaults).map(function (vid) {
      var v = vaultOf(vid);
      return vaultName(vid) + ' ' + vaults[vid] + (v && !L.canWrite(v) ? ' ' + T('tags.read_only_suffix') : '');
    }).join(' · ');
  }

  function paneTags() {
    var sums = S.entries.filter(function (e) { return !e.trashed; }).map(summaryOf);
    var index = L.tagIndex(sums);
    var head = paneHead(T('tags.manage'));
    if (!index.length) {
      return h('div', { class: 'vp-pane' }, [head, h('div', { class: 'vp-placeholder' }, [
        heroIcon('tag'), h('b', { text: T('tags.manage_empty_title') }), h('span', { class: 'vp-muted', text: T('tags.manage_empty_text') }),
        h('div', { class: 'vp-actions vp-actions-center' }, [btn(T('tags.import'), function () { setPane('transfer'); }, { icon: 'swap' })]),
      ])]);
    }
    var tagged = sums.filter(function (e) { return e.tags.length; }).length;
    var rowsBox = h('div', { class: 'vp-tbox' });
    var q = h('input', { type: 'search', placeholder: T('tags.search'), attrs: { 'aria-label': T('tags.search'), autocomplete: 'off', spellcheck: 'false' }, on: { input: function () { draw(); } } });
    function draw() {
      clear(rowsBox);
      var k = L.tagKey(q.value.trim());
      var list = index.filter(function (it) { return !k || it.key.indexOf(k) >= 0; });
      if (!list.length) rowsBox.appendChild(h('p', { class: 'vp-empty', text: T('p.no_results') }));
      list.forEach(function (it) {
        var canChange = Object.keys(it.vaults).some(function (vid) { return L.canWrite(vaultOf(vid)); });
        rowsBox.appendChild(h('div', { class: 'vp-trow', attrs: { 'data-tag': it.tag } }, [
          h('span', { class: 'vp-trow-tx' }, [h('b', null, [h('span', { class: 'vp-rtag', text: it.tag })]), h('span', { text: P('tags.n_entries', it.count) + ' · ' + tagWhere(it.vaults) })]),
          h('button', { type: 'button', class: 'vp-link', text: T('tags.show'), on: { click: function () { showTag(it.tag); } } }),
          h('span', { class: 'vp-facts' }, canChange ? [
            ibtn('edit', T('tags.rename'), function () { retagDialog(it, true); }),
            ibtn('trash', T('tags.remove'), function () { retagDialog(it, false); }),
          ] : []),
        ]));
      });
    }
    draw();
    var untagged = sums.length - tagged;
    return h('div', { class: 'vp-pane' }, [
      head,
      h('p', { class: 'vp-hint', text: P('tags.manage_count', index.length, { entries: P('tags.in_entries', tagged) }) + ' ' + T('tags.manage_text') }),
      h('label', { class: 'vp-search vp-search-pane' }, [h('span', { class: 'vp-search-ic', attrs: { 'aria-hidden': 'true' } }, [icon('search', 16)]), q]),
      rowsBox,
      untagged ? notice('info', P('tags.untagged_n', untagged), h('div', { class: 'vp-actions vp-actions-left' }, [
        h('button', { type: 'button', class: 'vp-link', text: T('tags.show_untagged'), on: { click: function () { showTag(null, true); } } }),
      ])) : null,
    ]);
  }

  /**
   * Rename (onto an existing name: merged) or remove a tag in every vault one may write — or in one of them. Read-only
   * vaults are left out and named; entries in the trash change too; each change is a new version in the history.
   */
  function retagDialog(it, rename) {
    var writable = S.views.filter(function (x) { return L.canWrite(x.vault); }).map(function (x) { return x.vault.id; });
    var holders = Object.keys(it.vaults).filter(function (vid) { return writable.indexOf(vid) >= 0; });
    var scope = null;
    var busy = false;
    var name = rename ? h('input', { type: 'text', class: 'vp-input', value: it.tag, attrs: { maxlength: '200', autocomplete: 'off', spellcheck: 'false', 'data-autofocus': true }, on: { input: function () { draw(); } } }) : null;
    var seg = holders.length > 1 ? h('div', { class: 'vp-seg' }) : null;
    var info = h('div', { class: 'vp-form' });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var bar = progressBar();
    bar.hidden = true;
    var go = btn('', function () { run(); }, rename ? { primary: true } : { danger: true });
    clear(go);
    go.appendChild(document.createTextNode(''));
    var plan = function () { return L.retagPlan(S.entries, { from: it.tag, to: rename ? name.value : null, writable: writable, scope: scope }); };
    function shared(vid) { var v = vaultOf(vid); return v && v.kind === 'shared' ? Math.max(0, v.members.length - 1) : 0; }
    function draw() {
      if (seg) {
        clear(seg);
        [null].concat(holders).forEach(function (vid) {
          seg.appendChild(h('button', { type: 'button', attrs: { 'aria-pressed': String(scope === vid) }, text: vid ? T('tags.scope_one', { vault: vaultName(vid) }) : T('tags.scope_all'), on: { click: function () { scope = vid; draw(); } } }));
        });
      }
      clear(info);
      // the name as it is (the dialog's start): what a rename would touch, the button stays off
      var same = rename && L.cleanTag(name.value) === it.tag;
      var p = same ? L.retagPlan(S.entries, { from: it.tag, to: null, writable: writable, scope: scope }) : plan();
      var n = p ? p.changes.length : 0;
      go.lastChild.textContent = rename ? T('tags.rename_go') : P('tags.remove_go', n);
      go.disabled = busy || !n || same;
      if (!p) return;
      var byVault = {};
      p.changes.forEach(function (c) { byVault[c.vaultId] = (byVault[c.vaultId] || 0) + 1; });
      var vids = Object.keys(byVault);
      var main;
      var pre = rename ? 'tags.change' : 'tags.drop';
      if (!n) main = T('tags.nothing');
      else if (vids.length === 1) main = P(pre + '_in', n, { vault: vaultName(vids[0]) }) + (shared(vids[0]) ? ' – ' + P('p.shared_with', shared(vids[0])) : '') + '.';
      else {
        main = P(pre + '_n', n) + ': ' + vids.map(function (vid) {
          return '„' + vaultName(vid) + '“ ' + byVault[vid] + (shared(vid) ? ' (' + P('p.shared_with', shared(vid)) + ')' : '');
        }).join(' · ') + '.';
      }
      var more = [];
      if (!rename && n) more.push(T('tags.drop_keep'));
      Object.keys(p.kept).forEach(function (vid) { more.push(P('tags.kept_ro', p.kept[vid], { vault: vaultName(vid), tag: it.tag })); });
      if (p.locked) more.push(P('tags.kept_locked', p.locked, { tag: it.tag }));
      if (n) more.push(T('tags.history_note'));
      info.appendChild(notice('info', main, more.length ? h('span', { class: 'vp-hint', text: more.join(' ') }) : null));
      if (rename) info.appendChild(h('p', { class: 'vp-hint', text: p.merge ? T('tags.merge_now', { tag: L.cleanTag(name.value) }) : T('tags.merge_hint') }));
    }
    var close;
    function run() {
      var p = plan();
      if (!p || !p.changes.length || busy) return;
      busy = true;
      go.disabled = true;
      bar.hidden = false;
      err.textContent = '';
      var from = it.tag;
      var to = rename ? name.value : null;
      saveUpdates(p.changes, function (e) { return L.retagEntry(e.data, from, to); }, bar.set).then(function (res) {
        close();
        toast(P(rename ? 'tags.renamed' : 'tags.removed', res.saved) + (res.failed ? ' ' + P('tags.failed', res.failed) : ''), res.failed ? 'error' : null);
        if (S.filter.tag && L.tagKey(L.cleanTag(S.filter.tag)) === it.key) S.filter.tag = rename ? L.cleanTag(to) : null;
        refresh();
        if (S.pane.kind === 'tags') renderDetail();
      }, function (e) {
        busy = false;
        bar.hidden = true;
        err.textContent = errText(e);
        draw();
        refresh();
      });
    }
    draw();
    var title = rename ? T('tags.rename_title', { tag: it.tag }) : T('tags.remove_title', { tag: it.tag });
    close = openDialog(function (closeIt) {
      return [
        h('h3', { text: title }),
        rename ? inputRow(T('tags.new_name'), name) : null,
        seg ? h('div', { class: 'vp-field' }, [h('span', { class: 'vp-label', text: T('tags.where') }), seg]) : null,
        info, bar, err,
        h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), closeIt), go]),
      ];
    }, { wide: true, label: title });
  }

  // ── import / export ──────────────────────────────────────

  function paneTransfer() {
    var imp = h('div');
    var exp = h('div');
    drawImportStart(imp);
    drawExportStart(exp);
    return h('div', { class: 'vp-pane' }, [paneHead(T('p.import_export')), section(T('import.title'), imp), section(T('export.title'), exp)]);
  }

  function drawImportStart(box) {
    clear(box);
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var writable = S.views.filter(function (x) { return L.canWrite(x.vault); });
    box.appendChild(h('p', { class: 'vp-muted', text: T('import.sources') }));
    box.appendChild(notice('info', T('import.info')));
    box.appendChild(h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('import.pick'), function () {
      if (!writable.length) { err.textContent = T('err.read_only'); return; }
      var input = $('vp-file');
      input.value = '';
      input.onchange = function () {
        var file = input.files && input.files[0];
        input.onchange = null;
        if (!file) return;
        // 1.8.0: a PDF can only be a file of backup codes
        if (isPdfFile(file)) { input.value = ''; err.textContent = ''; backupImport({ files: [file] }); return; }
        if (file.size > MAX_IMPORT_BYTES) { err.textContent = T('import.too_large'); return; }
        err.textContent = T('import.reading');
        var epoch = S.epoch;
        file.text().then(function (text) {
          input.value = '';
          if (epoch !== S.epoch) return;
          var r = L.parseImport(text);
          // 1.8.0: no export, but backup codes → the backup code import with this text
          if (!r.ok && r.code === 'backup_codes') { err.textContent = ''; backupImport({ text: text, fileName: file.name || '', source: 'file' }); text = ''; return; }
          text = '';
          if (!r.ok) { err.textContent = T(r.code === 'encrypted' ? 'import.encrypted' : 'import.unknown'); return; }
          if (!r.entries.length) { err.textContent = T('import.nothing'); return; }
          drawImportPreview(box, r);
        }, function () { err.textContent = T('import.unknown'); });
      };
      input.click();
    }, { primary: true, icon: 'swap' })]));
    box.appendChild(err);
  }

  function drawImportPreview(box, r) {
    clear(box);
    var writable = S.views.filter(function (x) { return L.canWrite(x.vault); });
    var target = writable[0].vault.id;
    var skipDup = true;
    // 1.7.0: folders / groups / collections → tags (on), one more tag for all (optional), KeePass's recycle bin (off)
    var keepTags = true;
    var extraTag = '';
    var takeRecycled = false;
    // 1.8.0: backup codes in notes / custom fields → `backup` (on)
    var takeBackup = true;
    var flagsOf = r.recycledFlags || [];
    var kinds = r.tagsFrom || [];
    var flags;
    var list;
    var info = h('div');
    var go = btn('', function () {}, { primary: true });
    function existingIn(vid) { return S.entries.filter(function (e) { return !e.trashed && e.vaultId === vid; }).map(function (e) { return e.data; }); }
    var source = function () { return r.entries.filter(function (e, i) { return takeRecycled || !flagsOf[i]; }); };
    var tagHint = h('span', { class: 'vp-hint' });
    var tagMap = h('dl', { class: 'vp-map vp-map-indent' });
    function drawTags() {
      var t = L.importTags(source());
      tagHint.textContent = ' · ' + P('import.tag_count', t.tags.length) + ', ' + P('import.tag_entries', t.tagged);
      clear(tagMap);
      var chips = t.tags.slice(0, 30).map(function (x) { return h('span', { class: 'vp-rtag', text: x.tag + ' · ' + x.count }); });
      if (t.tags.length > 30) chips.push(h('span', { class: 'vp-rtag is-more', text: '+' + (t.tags.length - 30) }));
      tagMap.appendChild(h('dt', { text: T('field.tags') }));
      tagMap.appendChild(h('dd', null, [h('span', { class: 'vp-chips' }, chips)]));
      if (t.untagged) {
        tagMap.appendChild(h('dt', { text: T('import.untagged') }));
        tagMap.appendChild(h('dd', { text: P('import.untagged_n', t.untagged) }));
      }
      tagMap.hidden = !keepTags;
    }
    function update() {
      list = L.importWithBackup(L.importWithTags(source(), { keep: keepTags, extra: extraTag }), { take: takeBackup, today: L.localDay() });
      flags = L.duplicateFlags(list, existingIn(target));
      var counts = L.importCounts(list);
      var dups = flags.filter(Boolean).length;
      var n = skipDup ? list.length - dups : list.length;
      clear(info);
      var chips = [];
      if (counts.logins) chips.push(P('import.logins', counts.logins));
      if (counts.withTotp) chips.push(P('import.totp', counts.withTotp));
      if (counts.notes) chips.push(P('import.notes', counts.notes));
      if (counts.cards) chips.push(P('import.cards', counts.cards));
      if (counts.apikeys) chips.push(P('import.apikeys', counts.apikeys));
      info.appendChild(h('p', {}, [h('b', { text: P('import.found', counts.total) + ' · ' + r.source })]));
      info.appendChild(h('div', { class: 'vp-chips' }, chips.map(function (c) { return h('span', { class: 'vp-chip', text: c }); })));
      if (dups) info.appendChild(h('p', { class: 'vp-hint', text: P(skipDup ? 'import.dupes' : 'import.dupes_kept', dups) }));
      var rowsBox = h('div', { class: 'vp-preview' });
      list.slice(0, 50).forEach(function (e, i) {
        var sub = L.entrySubtitle(e);
        rowsBox.appendChild(h('div', { class: 'vp-prow' + (flags[i] && skipDup ? ' is-dup' : '') }, [
          avatar(e.title, false, e.type),
          h('span', { class: 'vp-row-tx' }, [h('span', { class: 'vp-row-t', text: e.title || T('p.untitled') }), h('span', { class: 'vp-row-s', text: [T('type.' + e.type), sub].filter(Boolean).join(' · ') })]),
          rowTags(L.entryTags(e), null),
          flags[i] ? h('span', { class: 'vp-tag', text: T('import.duplicate') }) : null,
        ]));
      });
      if (list.length > 50) rowsBox.appendChild(h('p', { class: 'vp-hint', text: T('import.more', { count: list.length - 50 }) }));
      info.appendChild(rowsBox);
      if (kinds.length) drawTags();
      go.lastChild.textContent = P('import.button', n);
      go.disabled = !n;
    }
    var vaultSel = h('select', { class: 'vp-input', on: { change: function () { target = vaultSel.value; update(); } } },
      writable.map(function (x) { return h('option', { value: x.vault.id, text: vaultName(x.vault.id) }); }));
    var dupBox = h('input', { type: 'checkbox', checked: true, on: { change: function () { skipDup = dupBox.checked; update(); } } });
    var status = h('p', { class: 'vp-muted' });
    var bar = progressBar();
    bar.hidden = true;
    clear(go);
    go.appendChild(document.createTextNode(''));
    go.addEventListener('click', function () {
      var chosen = list.filter(function (e, i) { return !(skipDup && flags[i]); });
      if (!chosen.length) return;
      go.disabled = true;
      bar.hidden = false;
      status.textContent = T('import.saving');
      saveMany(target, chosen, function (done, total) { bar.set(done / Math.max(1, total)); }).then(function (res) {
        r.entries = [];
        list = [];
        toast(P('import.done', res.saved) + (res.failed ? ' ' + P('import.failed', res.failed) : ''), res.failed ? 'error' : null);
        S.filter.vaultId = target;
        drawImportStart(box);
        refresh();
      }, function (e) {
        go.disabled = false;
        bar.hidden = true;
        status.textContent = errText(e);
      });
    });
    box.appendChild(h('div', { class: 'vp-grid2' }, [inputRow(T('import.into'), vaultSel), h('span')]));
    box.appendChild(h('label', { class: 'vp-check' }, [dupBox, h('span', { text: T('import.skip_dupes') })]));
    if (r.recycled) {
      var binBox = h('input', { type: 'checkbox', checked: false, attrs: { 'data-option': 'recycled' }, on: { change: function () { takeRecycled = binBox.checked; update(); } } });
      box.appendChild(h('label', { class: 'vp-check' }, [binBox, h('span', null, [T('import.recycled'), h('span', { class: 'vp-hint', text: ' · ' + P('import.recycled_n', r.recycled) })])]));
    }
    var bkCount = L.importBackupCount(r.entries);
    if (bkCount) {
      var bkBox = h('input', { type: 'checkbox', checked: true, attrs: { 'data-option': 'backup' }, on: { change: function () { takeBackup = bkBox.checked; update(); } } });
      box.appendChild(h('label', { class: 'vp-check' }, [bkBox, h('span', null, [h('b', { text: T('import.take_backup') }), h('span', { class: 'vp-hint', text: ' · ' + P('import.backup_n', bkCount) })])]));
    }
    if (kinds.length) {
      var tagBox = h('input', { type: 'checkbox', checked: true, attrs: { 'data-option': 'tags' }, on: { change: function () { keepTags = tagBox.checked; update(); } } });
      box.appendChild(h('div', { class: 'vp-field' }, [
        h('label', { class: 'vp-check' }, [tagBox, h('span', null, [h('b', { text: T('import.take_' + (kinds.length > 1 ? 'mixed' : kinds[0])) }), tagHint])]),
        tagMap,
      ]));
    }
    var suggestion = T('import.extra_value', { date: fmtDay(today()) });
    var extraIn = h('input', { type: 'text', class: 'vp-input', placeholder: T('import.extra_ph', { tag: suggestion }), attrs: { maxlength: '200', autocomplete: 'off', spellcheck: 'false', 'aria-label': T('import.extra') }, on: { input: function () { extraTag = extraIn.value; update(); } } });
    box.appendChild(h('div', { class: 'vp-field' }, [
      h('span', { class: 'vp-label', text: T('import.extra') }),
      h('div', { class: 'vp-pw' }, [extraIn, btn(T('import.extra_suggest'), function () { extraIn.value = suggestion; extraTag = suggestion; update(); }, { small: true })]),
    ]));
    box.appendChild(info);
    box.appendChild(notice('info', T('import.info')));
    box.appendChild(bar);
    box.appendChild(status);
    box.appendChild(h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { r.entries = []; list = []; drawImportStart(box); }), go]));
    update();
  }

  function drawExportStart(box) {
    clear(box);
    box.appendChild(notice('warn', T('export.warn_title'), h('span', { class: 'vp-muted', text: ' ' + T('export.warn_text') })));
    box.appendChild(h('div', { class: 'vp-actions vp-actions-left' }, [btn(T('export.start'), function () { drawExportConfirm(box); })]));
  }

  function drawExportConfirm(box) {
    clear(box);
    var scope = 'all';
    var sel = h('select', { class: 'vp-input', on: { change: function () { scope = sel.value; } } },
      [h('option', { value: 'all', text: T('export.all_vaults') })].concat(S.views.map(function (x) { return h('option', { value: x.vault.id, text: vaultName(x.vault.id) }); })));
    var pw = h('input', { type: 'password', class: 'vp-input', attrs: { autocomplete: 'current-password' } });
    var check = h('input', { type: 'checkbox', on: { change: function () { go.disabled = !check.checked; } } });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var bar = progressBar();
    bar.hidden = true;
    var go = btn(T('export.button'), function () {
      if (!check.checked || !pw.value) { err.textContent = T('export.need_pw'); return; }
      go.disabled = true;
      err.textContent = '';
      bar.hidden = false;
      var epoch = S.epoch;
      var value = pw.value;
      pw.value = '';
      var mine;
      // the master password once more: an unattended unlocked tab does not hand out everything in plain text
      Promise.resolve().then(function () {
        mine = userKeyCopy();
        return VC.unlock(S.account, value, { onProgress: bar.set });
      }).then(function (k) {
        var same = VC.equal(k.userKey, mine.userKey);
        VC.wipe(k, mine);
        value = '';
        if (epoch !== S.epoch || !S.keys) return null; // locked meanwhile: nothing is exported
        if (!same) throw codeErr('wrong_password');
        var list = S.entries.filter(function (e) { return !e.trashed && (scope === 'all' || e.vaultId === scope); })
          .map(function (e) { return { data: e.data, vaultName: vaultName(e.vaultId) }; });
        var csv = L.exportCsv(list);
        list = null;
        return saveFile(csv, 'text/csv', T('export.file_name', { date: today() })).then(function (ok) {
          csv = '';
          if (ok) toast(P('export.done', S.entries.filter(function (e) { return !e.trashed && (scope === 'all' || e.vaultId === scope); }).length));
          drawExportStart(box);
        });
      }).catch(function (e) {
        value = '';
        if (mine) VC.wipe(mine);
        if (epoch !== S.epoch) return;
        go.disabled = false;
        bar.hidden = true;
        err.textContent = e && e.code === 'decrypt' ? T('err.wrong_password') : errText(e);
      });
    }, { primary: true, disabled: true });
    box.appendChild(notice('warn', T('export.warn_title'), h('span', { class: 'vp-muted', text: ' ' + T('export.warn_text') })));
    box.appendChild(h('div', { class: 'vp-grid2' }, [inputRow(T('export.scope'), sel), inputRow(T('export.confirm_pw'), pw)]));
    box.appendChild(h('label', { class: 'vp-check' }, [check, h('span', { text: T('export.understood') })]));
    box.appendChild(bar);
    box.appendChild(err);
    box.appendChild(h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { drawExportStart(box); }), go]));
  }

  // ── master password ──────────────────────────────────────

  function panePassword() {
    var cur = h('input', { type: 'password', class: 'vp-input', attrs: { autocomplete: 'current-password', 'data-autofocus': true } });
    var err = h('p', { class: 'vp-err', attrs: { role: 'alert' } });
    var bar = progressBar();
    bar.hidden = true;
    var go;
    var m = masterFields([T('pw.new'), T('setup.pw_repeat')], function (ok) { go.disabled = !ok; });
    m.node.querySelector('[data-autofocus]').removeAttribute('data-autofocus');
    go = btn(T('p.save'), function () {
      if (!cur.value || !m.ok()) { err.textContent = T('err.invalid'); return; }
      go.disabled = true;
      err.textContent = '';
      bar.hidden = false;
      var current = cur.value;
      var next = m.value();
      var epoch = S.epoch;
      var account = S.account;
      var mine;
      // the user key is copied first: a lock while Argon2id runs zeroes S.keys, never what gets wrapped
      Promise.resolve().then(function () {
        mine = userKeyCopy();
        return VC.unlock(account, current, { onProgress: function (f) { bar.set(f / 2); } });
      }).catch(function (e) {
        // the right password, only what is stored with it holds no key: the key in use here goes into the new one
        if (e && e.code === 'user_key_damaged') return null;
        throw e;
      }).then(function (k) {
        var same = !k || VC.equal(k.userKey, mine.userKey);
        if (k) VC.wipe(k);
        current = '';
        if (epoch !== S.epoch || !S.keys) throw codeErr('locked');
        if (!same) throw codeErr('wrong_password');
        return VC.changePassword(account, mine, next, { onProgress: function (f) { bar.set(0.5 + f / 2); } });
      }).then(function (body) {
        return putAccount(body, epoch);
      }).finally(function () { if (mine) VC.wipe(mine); }).then(function () {
        next = '';
        if (epoch !== S.epoch) return;
        cur.value = '';
        m.clear();
        toast(T('pw.done'));
        setPane('none');
      }, function (e) {
        current = '';
        next = '';
        if (epoch !== S.epoch) return;
        go.disabled = false;
        bar.hidden = true;
        err.textContent = e && e.code === 'decrypt' ? T('err.wrong_password') : errText(e);
      });
    }, { primary: true, disabled: true });
    return h('div', { class: 'vp-pane' }, [
      paneHead(T('p.change_pw')),
      h('p', { class: 'vp-muted', text: T('pw.text') }),
      h('div', { class: 'vp-form' }, [inputRow(T('pw.current'), cur), m.node]),
      bar, err,
      h('div', { class: 'vp-actions' }, [btn(T('p.cancel'), function () { setPane('none'); }), go]),
    ]);
  }

  // ── wiring ───────────────────────────────────────────────

  function newMenu() {
    var back = $('vp-dialog');
    clear(back);
    var close = function () { back.hidden = true; back.onclick = null; clear(back); document.removeEventListener('keydown', onKey, true); };
    var onKey = function (e) { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    back.appendChild(h('div', { class: 'vp-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': T('p.new') } }, [
      h('h3', { text: T('p.new_what') }),
      h('div', { class: 'vp-types' }, L.TYPES.map(function (t) {
        // 1.6.0: "API-Key / Secret" asks for the template first
        return h('button', { type: 'button', class: 'vp-type', on: { click: function () { close(); if (t === 'apikey') templateDialog(); else startNew(t); } } }, [avatar(T('type.' + t), false, t === 'apikey' ? 'apikey' : null), h('span', { text: T('type.' + t) })]);
      })),
      // 1.8.0: „Backup-Codes importieren“ — into an existing entry or a new login without a password
      h('div', { class: 'vp-actions' }, [btn(T('bk.new_menu'), function () { close(); backupImport({}); }, { icon: 'shield', ghost: true }), h('span', { class: 'vp-bk-gap' }), btn(T('p.cancel'), close)]),
    ]));
    back.hidden = false;
    back.onclick = function (e) { if (e.target === back) close(); };
    document.addEventListener('keydown', onKey, true);
    var first = back.querySelector('.vp-type');
    if (first) first.focus();
  }

  function boot() {
    S.phase = 'loading';
    render();
    loadAccount().then(function (a) {
      S.phase = a ? 'locked' : 'intro';
      render();
    }, function (e) {
      if (e.code === 'login_required') { S.phase = 'login'; render(); return; }
      S.failText = errText(e);
      S.phase = 'failed';
      render();
    });
  }

  function init() {
    var ic = $('vp-bar-ic');
    if (ic) ic.appendChild(icon('shield', 16));
    var si = $('vp-search-ic');
    if (si) si.appendChild(icon('search', 16));
    $('vp-lock-now').addEventListener('click', function () { lock('manual'); toast(T('p.locked_now')); });
    $('vp-q').addEventListener('input', function () { S.filter.query = $('vp-q').value; renderList(); });
    $('vp-new').addEventListener('click', newMenu);
    if (CTX.loggedIn === false) { S.phase = 'login'; render(); return; }
    boot();
  }

  init();
}());
