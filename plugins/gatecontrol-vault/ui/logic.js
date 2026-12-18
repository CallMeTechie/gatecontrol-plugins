/* Vault (gatecontrol-vault) — the pure parts of the portal tab, without DOM and without keys: window.VaultLogic.
 *
 * The same rules as the apps (gatecontrol-client-core src/utils/vault.js, the Windows view logic vault-state.js,
 * Android VaultJson / VaultTotp / VaultGenerator / VaultImport):
 *   - the server's answers → checked records (README "App-API"); a sync page merged into the tab's copy;
 *   - the entry JSON v1 { v: 1, type, title, fav, notes, urls, match, apps, fields, custom } (unknown keys kept);
 *   - 1.5.0: "match" — "exact" (only the exact host of one of its urls) or missing (the whole domain); the order of
 *     suggestions for a page: host equal before domain equal;
 *   - 2FA codes (TOTP, RFC 6238; HMAC from ui/vendor/noble.js), the password generator and its strength estimate;
 *   - 1.2.0: the text of a scanned 2FA QR code (otpauth://totp, Google Authenticator's otpauth-migration export);
 *   - import of other password managers' exports, the CSV export, the Wi-Fi QR text;
 *   - list, detail and edit helpers of the page (search, sections, drafts, labels);
 *   - 1.6.0: the type "apikey" (API key / secret) — fields, the formats recognised in this tab, the expiry and its
 *     reminder, "Als Umgebungsvariablen kopieren", notes with keys in them, random bytes (hex / base64url), and
 *     entries of a type a later version brings (kept, shown read-only, never saved here). The same rules and
 *     formats as client-core (src/utils/vault.js) and Android (VaultApiKey.kt), so an export moves between them;
 *   - 1.7.0: tags — the top-level `tags` (normalizeTags; test/fixtures/tag-vectors.json holds the cases every client
 *     checks), the tag index, suggestions, the filter, renaming / removing a tag across vaults (retagPlan), tags from
 *     the folders / groups / collections / tags of an import and the line `tags: …` of Vault's own CSV;
 *   - 1.8.0: backup codes — the top-level `backup` of a login / 2FA entry (normalizeBackup; test/fixtures/
 *     backup-code-vectors.json holds the cases every client checks), reading codes out of a text file, a paste or a
 *     PDF's text items (parseBackupCodes, pdfText), the entry they belong to (backupTarget), the counts and the filter
 *     „Wenige Backup-Codes“, codes in a note or a custom field, a conflict that differs only in used marks
 *     (backupMerge), the line `backup: …` of Vault's own CSV.
 * Random numbers: crypto.getRandomValues. Nothing in here is sent anywhere or kept.
 */
(function (root) {
  'use strict';

  var ID_RE = /^[A-Za-z0-9_-]{16,40}$/;
  var B64_RE = /^[A-Za-z0-9_-]+$/;
  var EMERGENCY_ID_RE = /^[0-9a-f]{24}$/;
  var CODE_RE = /^[A-Za-z0-9_]{1,60}$/;
  var ROLES = ['read', 'write', 'manage'];
  var TYPES = ['login', 'totp', 'note', 'card', 'wifi', 'identity', 'apikey'];
  // 1.6.0: the type of a later version — kept and shown read-only (normalizeEntry keepUnknown)
  var TYPE_RE = /^[a-z][a-z0-9_-]{0,31}$/;
  var ITEM_STATES = ['live', 'trash', 'purged'];
  var EMERGENCY_STATES = ['ready', 'requested', 'granted'];
  var WAIT_CHOICES = [24, 48, 168, 336, 720];
  var BATCH_BYTES = 48000;
  var BATCH_ITEMS = 100;
  var MAX_LIST = 5000;
  var MIN_MASTER = 12;

  /** Fields per type in the order of the detail page and the form. secret: masked until revealed. */
  var FIELDS = {
    login: [{ key: 'username' }, { key: 'password', secret: true }, { key: 'totp', secret: true, totp: true }],
    totp: [{ key: 'totp', secret: true, totp: true }],
    note: [],
    card: [{ key: 'holder' }, { key: 'number', secret: true }, { key: 'expiry' }, { key: 'cvc', secret: true }, { key: 'pin', secret: true }],
    wifi: [{ key: 'ssid' }, { key: 'password', secret: true }, { key: 'security' }, { key: 'hidden', check: true }],
    identity: [{ key: 'name' }, { key: 'email' }, { key: 'phone' }, { key: 'address', multiline: true }, { key: 'birthday' }],
    // 1.6.0: the detail's order; the form of an API key is its own (portal.js apikeyForm). remind and preset are no rows.
    apikey: [
      { key: 'service' }, { key: 'environment', env: true }, { key: 'keyId', mono: true }, { key: 'secret', secret: true, multiline: true },
      { key: 'envName', mono: true }, { key: 'scopes', chips: true }, { key: 'expires', expiry: true }, { key: 'created', day: true },
      { key: 'rotated', day: true }, { key: 'remind', quiet: true }, { key: 'preset', quiet: true },
    ],
  };

  var isObj = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
  var str = function (v) { return v === null || v === undefined ? '' : String(v); };
  var sget = function (o, k) { return typeof o[k] === 'string' ? o[k] : null; };
  var int = function (o, k) { return Number.isSafeInteger(o[k]) && Math.abs(o[k]) <= 2e9 ? o[k] : null; };
  var long = function (o, k) { return Number.isSafeInteger(o[k]) ? o[k] : null; };
  var isId = function (v) { return typeof v === 'string' && ID_RE.test(v); };
  var b64 = function (v) { return typeof v === 'string' && v.length >= 1 && v.length <= 65536 && B64_RE.test(v) ? v : null; };
  var optStr = function (o, k, max) { return typeof o[k] === 'string' ? o[k].slice(0, max || 64) : null; };
  var clone = function (v) { return JSON.parse(JSON.stringify(v)); };
  var name120 = function (o, k) { return (sget(o, k) || '').slice(0, 120); };

  // ── random ───────────────────────────────────────────────

  /** A uniform integer in [0, n) from crypto.getRandomValues (rejection sampling). */
  function randomInt(n) {
    if (!(n > 0 && n <= 0x100000000)) throw new Error('range');
    var limit = Math.floor(0x100000000 / n) * n;
    var buf = new Uint32Array(1);
    for (;;) {
      root.crypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % n;
    }
  }

  // ── the server's records ─────────────────────────────────

  function errorCode(o) {
    return isObj(o) && typeof o.code === 'string' && CODE_RE.test(o.code) ? o.code : null;
  }

  function parseKdf(o) {
    if (!isObj(o)) return null;
    var k = { alg: sget(o, 'alg'), m: int(o, 'm'), t: int(o, 't'), p: int(o, 'p'), salt: b64(o.salt) };
    return k.alg && k.m != null && k.t != null && k.p != null && k.salt ? k : null;
  }

  function parseAccount(o) {
    if (!isObj(o)) return null;
    var a = { kdf: parseKdf(o.kdf), userKeyPw: b64(o.userKeyPw), userKeyRk: b64(o.userKeyRk), publicKey: b64(o.publicKey), privateKeyEnc: b64(o.privateKeyEnc), rev: int(o, 'rev') };
    return a.kdf && a.userKeyPw && a.userKeyRk && a.publicKey && a.privateKeyEnc && a.rev != null ? a : null;
  }

  /** GET account → { account } (null: not set up) or null for an invalid answer. */
  function parseAccountAnswer(o) {
    if (!isObj(o) || !Object.prototype.hasOwnProperty.call(o, 'account')) return null;
    if (o.account === null) return { account: null };
    var a = parseAccount(o.account);
    return a ? { account: a } : null;
  }

  function parseVault(o) {
    if (!isObj(o)) return null;
    var pending = null;
    if (isObj(o.pending)) {
      var kr = int(o.pending, 'keyRev');
      if (kr == null) return null;
      pending = { keyRev: kr, sealedKey: b64(o.pending.sealedKey) };
    }
    var v = {
      id: isId(o.id) ? o.id : null,
      kind: o.kind === 'personal' || o.kind === 'shared' ? o.kind : null,
      ownerId: int(o, 'ownerId') || 0,
      nameEnc: b64(o.nameEnc),
      role: ROLES.indexOf(o.role) >= 0 ? o.role : null,
      keyRev: int(o, 'keyRev'),
      sealedKey: b64(o.sealedKey),
      pending: pending,
      needsRekey: o.needsRekey === true,
      members: [],
      updatedAt: optStr(o, 'updatedAt'),
    };
    if (!v.id || !v.kind || !v.nameEnc || !v.role || !(v.keyRev > 0) || !v.sealedKey) return null;
    (Array.isArray(o.members) ? o.members : []).forEach(function (m) {
      if (!isObj(m) || int(m, 'userId') == null) return;
      v.members.push({ userId: m.userId, name: name120(m, 'name'), role: ROLES.indexOf(m.role) >= 0 ? m.role : 'read' });
    });
    return v;
  }

  function parseItem(o) {
    if (!isObj(o)) return null;
    var state = ITEM_STATES.indexOf(o.state) >= 0 ? o.state : null;
    if (!state) return null;
    var blob = b64(o.blob);
    if (state !== 'purged' && !blob) return null;
    var rev = int(o, 'rev');
    var keyRev = int(o, 'keyRev');
    if (!isId(o.id) || !isId(o.vaultId) || !(rev > 0) || !(keyRev > 0)) return null;
    return {
      id: o.id, vaultId: o.vaultId, rev: rev, keyRev: keyRev, blob: state === 'purged' ? null : blob, state: state,
      trashedAt: optStr(o, 'trashedAt'), updatedAt: optStr(o, 'updatedAt'), updatedBy: int(o, 'updatedBy'),
      device: optStr(o, 'device', 80), seq: long(o, 'seq') || 0,
    };
  }

  var parseItems = function (a) { return Array.isArray(a) ? a.slice(0, MAX_LIST).map(parseItem).filter(Boolean) : []; };

  /** GET sync → { seq, account, vaults, items, more, next } or null. */
  function parseSync(o) {
    if (!isObj(o) || !Array.isArray(o.vaults)) return null;
    var seq = long(o, 'seq');
    var next = long(o, 'next');
    if (seq == null || next == null) return null;
    var account = null;
    if (isObj(o.account)) {
      account = parseAccount(o.account);
      if (!account) return null;
    }
    return { seq: seq, account: account, vaults: o.vaults.map(parseVault).filter(Boolean), items: parseItems(o.items), more: o.more === true, next: next };
  }

  function parsePeople(o) {
    if (!isObj(o) || !Array.isArray(o.people)) return null;
    return o.people.filter(isObj).filter(function (p) { return int(p, 'id') != null; })
      .map(function (p) { return { id: p.id, name: name120(p, 'name'), publicKey: b64(p.publicKey) }; });
  }

  function parseSaveResults(o) {
    if (!isObj(o) || !Array.isArray(o.results)) return null;
    return o.results.filter(function (r) { return isObj(r) && typeof r.id === 'string'; }).map(function (r) {
      return { id: r.id, ok: r.ok === true, rev: int(r, 'rev'), seq: long(r, 'seq'), code: errorCode(r), current: parseItem(r.current) };
    });
  }

  function parseHistory(o) {
    if (!isObj(o) || !Array.isArray(o.history)) return null;
    return o.history.filter(function (h) { return isObj(h) && int(h, 'rev') != null && int(h, 'keyRev') != null && b64(h.blob); })
      .map(function (h) { return { rev: h.rev, keyRev: h.keyRev, blob: h.blob, updatedAt: optStr(h, 'updatedAt'), updatedBy: int(h, 'updatedBy'), device: optStr(h, 'device', 80) }; });
  }

  function parseEmergency(o) {
    if (!isObj(o) || !isObj(o.grantor) || !isObj(o.grantee)) return null;
    if (typeof o.id !== 'string' || !EMERGENCY_ID_RE.test(o.id)) return null;
    if (int(o.grantor, 'id') == null || int(o.grantee, 'id') == null || int(o, 'waitHours') == null) return null;
    if (EMERGENCY_STATES.indexOf(o.status) < 0) return null;
    return {
      id: o.id,
      grantor: { id: o.grantor.id, name: name120(o.grantor, 'name') },
      grantee: { id: o.grantee.id, name: name120(o.grantee, 'name') },
      waitHours: o.waitHours, status: o.status,
      requestedAt: optStr(o, 'requestedAt'), releaseAt: optStr(o, 'releaseAt'), grantedAt: optStr(o, 'grantedAt'),
    };
  }

  function parseEmergencyList(o) {
    if (!isObj(o) || !Array.isArray(o.granted) || !Array.isArray(o.received)) return null;
    return { granted: o.granted.map(parseEmergency).filter(Boolean), received: o.received.map(parseEmergency).filter(Boolean) };
  }

  function parseAccess(o) {
    if (!isObj(o) || !isObj(o.grantor) || !Array.isArray(o.vaults)) return null;
    var g = o.grantor;
    var a = {
      sealedKey: b64(o.sealedKey),
      grantor: { id: int(g, 'id'), name: name120(g, 'name'), publicKey: b64(g.publicKey), privateKeyEnc: b64(g.privateKeyEnc) },
      vaults: o.vaults.map(parseVault).filter(Boolean),
    };
    return a.sealedKey && a.grantor.id != null && a.grantor.publicKey && a.grantor.privateKeyEnc ? a : null;
  }

  function parseItemsPage(o) {
    if (!isObj(o)) return null;
    var seq = long(o, 'seq');
    var next = long(o, 'next');
    if (seq == null || next == null) return null;
    return { seq: seq, items: parseItems(o.items), more: o.more === true, next: next };
  }

  /** Splits saves into POST items requests: ≤ 100 entries and about ≤ 48 KB each. */
  function batches(list, maxBytes, maxItems) {
    var mb = maxBytes || BATCH_BYTES;
    var mi = maxItems || BATCH_ITEMS;
    var out = [];
    var cur = [];
    var size = 0;
    list.forEach(function (s) {
      var b = s.blob.length + s.id.length + s.vaultId.length + 80;
      if (cur.length && (size + b > mb || cur.length >= mi)) { out.push(cur); cur = []; size = 0; }
      cur.push(s);
      size += b;
    });
    if (cur.length) out.push(cur);
    return out;
  }

  /** The key generation a save must use now: the new one during a key change. */
  var wantedKeyRev = function (v) { return v.pending ? v.pending.keyRev : v.keyRev; };
  var canWrite = function (v) { return !!v && (v.role === 'write' || v.role === 'manage'); };
  var canManage = function (v) { return !!v && v.role === 'manage'; };

  // ── the tab's copy (online only: nothing is stored, nothing waits to be sent) ──

  /** { account, seq, vaults, items: Map, fresh: [vault ids whose older entries are still to fetch] } */
  function emptyState() { return { account: null, seq: 0, vaults: [], items: new Map(), fresh: [] }; }

  /**
   * One page of GET sync into the copy: the vault list is complete (a missing vault is gone with its entries), a
   * tombstone drops the entry, an older copy (lower seq or revision) never replaces a newer one.
   */
  function mergePage(state, page) {
    var vaultIds = new Set(page.vaults.map(function (v) { return v.id; }));
    var had = new Set(state.vaults.map(function (v) { return v.id; }));
    var added = state.seq > 0 ? page.vaults.filter(function (v) { return !had.has(v.id); }).map(function (v) { return v.id; }) : [];
    var fresh = Array.from(new Set((state.fresh || []).concat(added))).filter(function (id) { return vaultIds.has(id); });
    var items = new Map();
    state.items.forEach(function (it, id) { if (vaultIds.has(it.vaultId)) items.set(id, it); });
    page.items.forEach(function (i) {
      var cur = items.get(i.id);
      if (cur && (i.seq < cur.seq || (i.state !== 'purged' && i.rev < cur.rev))) return;
      if (i.state === 'purged') items.delete(i.id);
      else items.set(i.id, i);
    });
    return { account: page.account || state.account, seq: state.seq, vaults: page.vaults, items: items, fresh: fresh };
  }

  /** One entry answered by the server (trash, restore, purge, a save's conflict) into the copy. */
  function putItem(state, item) {
    var items = new Map(state.items);
    var cur = items.get(item.id);
    if (cur && item.seq && cur.seq > item.seq) return state;
    if (item.state === 'purged') items.delete(item.id);
    else items.set(item.id, item);
    return Object.assign({}, state, { items: items });
  }

  /** A save the server took ({ id, vaultId, blob, keyRev, baseRev } + result { rev, seq }) as the entry's new version. */
  function savedItem(state, sent, res, extra) {
    var e = extra || {};
    var old = state.items.get(sent.id);
    return putItem(state, {
      id: sent.id, vaultId: sent.vaultId, rev: res.rev || sent.baseRev + 1, keyRev: sent.keyRev, blob: sent.blob,
      state: old && old.state === 'trash' ? 'trash' : 'live', trashedAt: old ? old.trashedAt : null,
      updatedAt: e.updatedAt || null, updatedBy: e.updatedBy == null ? null : e.updatedBy, device: e.device || null,
      seq: res.seq || (old ? old.seq : 0),
    });
  }

  function putVault(state, v) {
    var has = state.vaults.some(function (x) { return x.id === v.id; });
    var vaults = has ? state.vaults.map(function (x) { return x.id === v.id ? v : x; }) : state.vaults.concat([v]);
    return Object.assign({}, state, { vaults: vaults });
  }

  function dropVault(state, vaultId) {
    var items = new Map();
    state.items.forEach(function (it, id) { if (it.vaultId !== vaultId) items.set(id, it); });
    return Object.assign({}, state, { vaults: state.vaults.filter(function (v) { return v.id !== vaultId; }), items: items, fresh: (state.fresh || []).filter(function (x) { return x !== vaultId; }) });
  }

  // ── entry JSON v1 ────────────────────────────────────────

  var ENTRY_KNOWN = new Set(['v', 'type', 'title', 'fav', 'notes', 'urls', 'match', 'apps', 'fields', 'custom', 'tags', 'backup']);
  var strings = function (a) { return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x.trim() !== ''; }) : []; };

  /**
   * An entry's plaintext in the shape every platform writes; unknown keys kept; null for another version / type —
   * unless opts.keepUnknown (1.6.0: a decrypted entry of a type a later version brings: shown read-only, never saved).
   */
  function normalizeEntry(input, opts) {
    if (!isObj(input)) return null;
    if (input.v !== undefined && input.v !== 1) return null;
    var later = isObj(opts) && opts.keepUnknown === true && typeof input.type === 'string' && TYPE_RE.test(input.type);
    if (TYPES.indexOf(input.type) < 0 && !later) return null;
    var out = {};
    Object.keys(input).forEach(function (k) {
      if (!ENTRY_KNOWN.has(k) && input[k] !== undefined) Object.defineProperty(out, k, { value: clone(input[k]), enumerable: true, writable: true, configurable: true });
    });
    out.v = 1;
    out.type = input.type;
    out.title = typeof input.title === 'string' ? input.title : '';
    if (input.fav === true) out.fav = true;
    if (typeof input.notes === 'string' && input.notes !== '') out.notes = input.notes;
    out.urls = strings(input.urls);
    // 1.5.0: "exact" written, "domain" (the default) not; another value (a later version's) kept as it is
    if (input.match !== undefined && input.match !== null && input.match !== 'domain') out.match = clone(input.match);
    out.apps = strings(input.apps);
    var fields = {};
    if (isObj(input.fields)) {
      Object.keys(input.fields).sort().forEach(function (k) {
        var v = input.fields[k];
        if (typeof v === 'string' && v !== '') fields[k] = v;
      });
    }
    out.fields = fields;
    out.custom = (Array.isArray(input.custom) ? input.custom : []).filter(isObj)
      .map(function (c) { return { name: typeof c.name === 'string' ? c.name : '', value: typeof c.value === 'string' ? c.value : '', secret: c.secret === true }; })
      .filter(function (c) { return c.name.trim() !== '' || c.value !== ''; });
    // 1.7.0: a list of strings is normalised (none left: no key — never []); anything else is kept exactly as it is
    if (input.tags !== undefined) {
      if (tagsEditable(input)) {
        var tags = normalizeTags(input.tags);
        if (tags.length) out.tags = tags;
      } else out.tags = clone(input.tags);
    }
    // 1.8.0: backup codes normalised (none left: no key); another shape (a later version's) kept exactly as it is
    if (input.backup !== undefined) {
      if (isBackupShape(input.backup)) {
        var backup = normalizeBackup(input.backup);
        if (backup) out.backup = backup;
      } else out.backup = clone(input.backup);
    }
    return out;
  }

  var field = function (d, k) { return d && d.fields && typeof d.fields[k] === 'string' ? d.fields[k] : ''; };
  var entryUsername = function (d) { return field(d, 'username') || field(d, 'email'); };
  /** A type this version can show and save (else: an entry of a later version, read-only). */
  var isKnownType = function (type) { return TYPES.indexOf(type) >= 0; };

  /** The second line of a list row — never a secret. */
  function entrySubtitle(d) {
    switch (d.type) {
      case 'login': return entryUsername(d);
      case 'card': {
        var n = field(d, 'number').replace(/\D/g, '');
        return n.length >= 4 ? '•••• ' + n.slice(-4) : field(d, 'holder');
      }
      case 'wifi': return [field(d, 'ssid'), field(d, 'security')].filter(Boolean).join(' · ');
      case 'identity': return field(d, 'name') || field(d, 'email');
      case 'apikey': return field(d, 'service') || field(d, 'envName');
      default: return '';
    }
  }

  /** A list row (no secrets) of a decrypted entry { id, vaultId, rev, trashed, …, data }. */
  function entrySummary(e) {
    var d = e.data;
    var sub = entrySubtitle(d);
    var host = d.urls.map(urlHost).filter(Boolean)[0] || null;
    var out = {
      id: e.id, vaultId: e.vaultId, rev: e.rev, type: d.type, title: d.title, subtitle: sub, username: entryUsername(d),
      urls: d.urls.slice(0, 20), host: host, fav: d.fav === true, trashed: e.trashed === true,
      sub: [sub, host && host !== sub ? host : ''].filter(Boolean).join(' · '),
      known: isKnownType(d.type), tags: entryTags(d).slice(0, MAX_TAGS),
    };
    if (d.type === 'apikey') Object.assign(out, apikeySummary(d), { sub: sub });
    if (d.type === 'note') out.secretNotes = noteSecrets(d.notes).items.length;
    // 1.8.0: the counts of a login's / 2FA entry's backup codes (never the codes)
    out.apps = (d.apps || []).slice(0, 20);
    var bk = backupPlace(d) ? backupInfo(d) : null;
    if (bk) { out.backupLeft = bk.left; out.backupTotal = bk.total; }
    return out;
  }

  // ── tags (1.7.0) ─────────────────────────────────────────
  //
  // `tags`: a top-level array of strings on the entry, missing when there are none (never []). No hierarchy
  // ("Privat/Familie" is one tag), no colours, no list of its own: a tag exists while an entry carries it. The same
  // rules in every client (client-core src/utils/vault.js, Android VaultTags.kt); test/fixtures/tag-vectors.json holds
  // the cases each of them checks:
  //   - Unicode NFC; control characters (line breaks, tab) and commas → a blank; runs of white space (JavaScript \s,
  //     the no-break space too) → one blank; trimmed; a leading # (and the blanks after it) gone;
  //   - at most 40 characters (code points, not UTF-16 units) — longer is cut (and trimmed again); at most 20 a entry;
  //   - two tags are the same when toLocaleLowerCase('de') is: the first spelling stays, later ones go;
  //   - stored in order: localeCompare('de', { sensitivity: 'base' }), equal ones by their code units;
  //   - `tags` that is not an array of strings (a later version's format) is kept exactly as it is: its strings are
  //     shown, it is not edited here.

  var MAX_TAGS = 20;
  var MAX_TAG_CHARS = 40;
  var TAG_BLANK_RE = /[\u0000-\u001f\u007f,]/g;
  var isString = function (x) { return typeof x === 'string'; };

  /** One tag as every client writes it ('' when nothing is left). */
  function cleanTag(raw) {
    if (typeof raw !== 'string') return '';
    var t = raw.normalize('NFC').replace(TAG_BLANK_RE, ' ').replace(/\s+/g, ' ').trim().replace(/^#+ ?/, '').trim();
    return Array.from(t).slice(0, MAX_TAG_CHARS).join('').trim();
  }

  /** The key two tags are the same by ("Bank" = "bank"; "Büro" ≠ "Buro"). */
  var tagKey = function (t) { return str(t).toLocaleLowerCase('de'); };
  /** The stored order (and the order shown): German collation, base letters; equal ones by code units. */
  function compareTags(a, b) {
    var c = str(a).localeCompare(str(b), 'de', { sensitivity: 'base' });
    return c || (a < b ? -1 : a > b ? 1 : 0);
  }

  /** A list → the tags to store: cleaned, without doubles (the first spelling), at most 20, sorted. */
  function normalizeTags(list) {
    var out = [];
    var seen = new Set();
    var src = Array.isArray(list) ? list : [];
    for (var i = 0; i < src.length && out.length < MAX_TAGS; i++) {
      var t = cleanTag(src[i]);
      var k = tagKey(t);
      if (t && !seen.has(k)) { seen.add(k); out.push(t); }
    }
    return out.sort(compareTags);
  }

  /** Can this version change an entry's tags? (none, or an array of strings; anything else is a later format) */
  var tagsEditable = function (d) { return !d || d.tags === undefined || (Array.isArray(d.tags) && d.tags.every(isString)); };
  /** The tags to show: the strings of `tags` (also of a later format). */
  var entryTags = function (d) { return d && Array.isArray(d.tags) ? d.tags.filter(function (t) { return isString(t) && t !== ''; }) : []; };
  var hasTagKey = function (tags, key) { return (tags || []).some(function (t) { return tagKey(cleanTag(t)) === key; }); };

  /**
   * The tags of list summaries (their `tags`, `vaultId`) → [{ tag, key, count, vaults: { vaultId: n } }] in the stored
   * order. The name is the spelling most entries use (the first one seen on a tie).
   */
  function tagIndex(summaries) {
    var byKey = new Map();
    (summaries || []).forEach(function (e) {
      var seen = new Set();
      (e && e.tags ? e.tags : []).forEach(function (raw) {
        var t = cleanTag(raw);
        var k = tagKey(t);
        if (!t || seen.has(k)) return;
        seen.add(k);
        var it = byKey.get(k);
        if (!it) { it = { tag: t, key: k, count: 0, vaults: {}, spell: new Map() }; byKey.set(k, it); }
        it.count++;
        it.vaults[e.vaultId] = (it.vaults[e.vaultId] || 0) + 1;
        it.spell.set(t, (it.spell.get(t) || 0) + 1);
      });
    });
    return Array.from(byKey.values()).map(function (it) {
      var best = it.tag;
      it.spell.forEach(function (n, t) { if (n > it.spell.get(best)) best = t; });
      return { tag: best, key: it.key, count: it.count, vaults: it.vaults };
    }).sort(function (a, b) { return compareTags(a.tag, b.tag); });
  }

  /** The n tags with the most entries (the filter's chips beyond 8), shown in the stored order. */
  function topTags(index, n) {
    return (index || []).slice().sort(function (a, b) { return b.count - a.count || compareTags(a.tag, b.tag); }).slice(0, n)
      .sort(function (a, b) { return compareTags(a.tag, b.tag); });
  }

  /** The spelling a typed tag takes: an existing tag's ("bank" → "Bank"), else the cleaned text. */
  function canonicalTag(index, text) {
    var t = cleanTag(text);
    var k = tagKey(t);
    var hit = t ? (index || []).filter(function (it) { return it.key === k; })[0] : null;
    return hit ? hit.tag : t;
  }

  /**
   * Suggestions below the tag field → { items: [{ tag, count, here, vaults }], create }. Typed text: the tags that
   * start with it, then those that contain it — first the target vault's (count there, here: true), then the other
   * vaults' (count and vaults: { vaultId: n }); create: the new tag ("Neuer Tag „…“") unless it exists. An empty field:
   * the 6 most used tags of the target vault. Tags the entry has are left out.
   */
  function tagSuggestions(index, text, o) {
    var x = o || {};
    var vid = x.vaultId || null;
    var taken = new Set((x.taken || []).map(function (t) { return tagKey(cleanTag(t)); }));
    var q = cleanTag(text);
    var k = tagKey(q);
    var free = (index || []).filter(function (it) { return !taken.has(it.key); });
    var inVault = function (it) { return !!(vid && it.vaults[vid]); };
    var asHere = function (it) { return { tag: it.tag, count: it.vaults[vid], here: true, vaults: null }; };
    if (!q) {
      return { items: free.filter(inVault).sort(function (a, b) { return b.vaults[vid] - a.vaults[vid] || compareTags(a.tag, b.tag); }).slice(0, 6).map(asHere), create: null };
    }
    var rank = function (a, b) { return (a.key.indexOf(k) === 0 ? 0 : 1) - (b.key.indexOf(k) === 0 ? 0 : 1) || compareTags(a.tag, b.tag); };
    var hits = free.filter(function (it) { return it.key.indexOf(k) >= 0; });
    var here = hits.filter(inVault).sort(rank).map(asHere);
    var other = hits.filter(function (it) { return !inVault(it); }).sort(rank).map(function (it) { return { tag: it.tag, count: it.count, here: false, vaults: it.vaults }; });
    var exists = taken.has(k) || (index || []).some(function (it) { return it.key === k; });
    return { items: here.concat(other).slice(0, x.limit || 8), create: exists ? null : q };
  }

  /** A tag added to an entry's list (the editor's order kept) → { tags, added, reason: null | 'empty' | 'double' | 'full' }. */
  function addTag(list, raw) {
    var tags = (list || []).slice();
    var t = cleanTag(raw);
    if (!t) return { tags: tags, added: false, reason: 'empty' };
    if (hasTagKey(tags, tagKey(t))) return { tags: tags, added: false, reason: 'double' };
    if (tags.length >= MAX_TAGS) return { tags: tags, added: false, reason: 'full' };
    tags.push(t);
    return { tags: tags, added: true, reason: null };
  }

  /**
   * An entry with tag `from` renamed to `to` (null: removed) → its new data, or null when nothing changes (it does not
   * carry the tag, its tags are of a later format, or its type is one this version does not save). Renaming onto an
   * existing tag merges them: an entry with both keeps one.
   */
  function retagEntry(d, from, to) {
    var key = tagKey(cleanTag(from));
    var target = to == null ? '' : cleanTag(to);
    if (!d || !key || (to != null && !target) || !isKnownType(d.type) || !tagsEditable(d)) return null;
    var now = normalizeTags(d.tags);
    if (!hasTagKey(now, key)) return null;
    var next = normalizeTags((target ? [target] : []).concat(now.filter(function (t) { return tagKey(t) !== key; })));
    if (JSON.stringify(next) === JSON.stringify(now)) return null;
    var out = clone(d);
    if (next.length) out.tags = next; else delete out.tags;
    return normalizeEntry(out);
  }

  /**
   * "Umbenennen" / "Entfernen" in "Tags verwalten": decrypted entries [{ id, vaultId, rev, trashed, data }] (the trash
   * too: a restored entry shows no old name) and { from, to (null: remove), writable: [vault ids], scope: vault id |
   * null } → { changes: [{ id, vaultId, rev, trashed, data }], kept: { vaultId: n } (vaults one may only read),
   * locked: n (a later format or type), merge: does `to` exist already } or null for an invalid request.
   */
  function retagPlan(entries, o) {
    var x = o || {};
    var key = tagKey(cleanTag(x.from));
    if (!key || (x.to != null && !cleanTag(x.to))) return null;
    var toKey = x.to == null ? null : tagKey(cleanTag(x.to));
    var writable = new Set(x.writable || []);
    var plan = { changes: [], kept: {}, locked: 0, merge: false };
    (entries || []).forEach(function (e) {
      var d = e && e.data;
      if (!d || (x.scope && e.vaultId !== x.scope)) return;
      var tags = entryTags(d);
      if (toKey && toKey !== key && hasTagKey(tags, toKey)) plan.merge = true;
      if (!hasTagKey(tags, key)) return;
      if (!writable.has(e.vaultId)) { plan.kept[e.vaultId] = (plan.kept[e.vaultId] || 0) + 1; return; }
      var data = retagEntry(d, x.from, x.to);
      if (data) plan.changes.push({ id: e.id, vaultId: e.vaultId, rev: e.rev, trashed: e.trashed === true, data: data });
      else if (!tagsEditable(d) || !isKnownType(d.type)) plan.locked++;
    });
    return plan;
  }

  // ── API key / secret (type 'apikey', 1.6.0) ──────────────
  //
  // An API token, a key pair (AWS, OAuth client), a CI secret or an SSH key. Fields (all strings, all optional) — the
  // same as client-core (src/utils/vault.js APIKEY_FIELDS) and Android (VaultApiKey.kt):
  //   service      provider ("GitHub", "AWS") — shown in the list and searched
  //   secret       the value (masked; several lines allowed, e.g. a private key)
  //   keyId        Access Key ID / Client-ID / public key — not secret
  //   environment  production | staging | test | development
  //   scopes       "repo, workflow" — overview only, nothing is checked
  //   envName      the variable name it is used under ("GH_TOKEN")
  //   expires      ISO day "2027-03-05"; remind: days before it ("0" = no reminder, missing = 14)
  //   created, rotated  ISO days
  //   preset       generic | github-token | github-actions | aws | oauth | ssh — only labels and suggestions
  // Deliberately no `password` / `username`: an API key is never offered for a login form. Reminders are worked out in
  // this tab after the unlock; the server never learns a date.

  var APIKEY_FIELDS = ['service', 'secret', 'keyId', 'environment', 'scopes', 'envName', 'expires', 'remind', 'created', 'rotated', 'preset'];
  var APIKEY_ENVIRONMENTS = ['production', 'staging', 'test', 'development'];
  var APIKEY_PRESETS = ['generic', 'github-token', 'github-actions', 'aws', 'oauth', 'ssh'];
  var REMIND_CHOICES = [0, 7, 14, 30];
  var REMIND_DEFAULT = 14;

  /** The field keys of each type (Vault's own CSV: which "name: value" lines are fields, which are custom fields). */
  var TYPE_FIELDS = {
    login: ['username', 'password', 'totp'],
    totp: ['totp'],
    note: [],
    card: ['holder', 'number', 'expiry', 'cvc', 'pin'],
    wifi: ['ssid', 'password', 'security', 'hidden'],
    identity: ['name', 'email', 'phone', 'address', 'birthday'],
    apikey: APIKEY_FIELDS,
  };

  var pad2 = function (n) { return String(n).padStart(2, '0'); };

  /** "2027-03-05" or "05.03.2027" → "2027-03-05" (a real day), else ''. */
  function isoDay(text) {
    if (typeof text !== 'string') return '';
    var s = text.trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    var y;
    var mo;
    var d;
    if (m) { y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]); }
    else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))) { y = Number(m[3]); mo = Number(m[2]); d = Number(m[1]); }
    else return '';
    var t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return '';
    return y + '-' + pad2(mo) + '-' + pad2(d);
  }

  /** The local day of a moment as ISO ("2026-12-05"). */
  function localDay(nowMs) {
    var t = new Date(nowMs == null ? Date.now() : nowMs);
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  }

  /** ISO day + n days (calendar days), '' for no day. */
  function addDays(iso, n) {
    var day = isoDay(iso);
    if (!day || !Number.isSafeInteger(n)) return '';
    var p = day.split('-').map(Number);
    var t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate());
  }

  /** ISO day + n years ("1 Jahr"; 29 February → 1 March). */
  function addYears(iso, n) {
    var day = isoDay(iso);
    if (!day) return '';
    var p = day.split('-').map(Number);
    var t = new Date(Date.UTC(p[0] + n, p[1] - 1, p[2]));
    return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate());
  }

  var dayNo = function (iso) { var p = iso.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / 86400000; };

  /** `remind` of an API key → days before the expiry (missing / unreadable: 14; "0": no reminder). */
  function remindDays(text) {
    if (typeof text !== 'string' || !/^\d{1,3}$/.test(text.trim())) return REMIND_DEFAULT;
    return Math.min(365, Number(text.trim()));
  }

  /**
   * The expiry of an API key on this device's day → null (none) or { expires, days, remind, state, reminds }: days
   * until it (negative: past), state 'expired' (the day is over), 'soon' (within the reminder days) or 'ok';
   * reminds: the reminder is on and the day is near or past (the list's mark, "Läuft bald ab", the notice above the
   * list). remind 0 = switched off.
   */
  function expiryInfo(d, nowMs) {
    if (!d || d.type !== 'apikey') return null;
    var expires = isoDay(field(d, 'expires'));
    if (!expires) return null;
    var days = dayNo(expires) - dayNo(localDay(nowMs));
    var remind = remindDays(field(d, 'remind'));
    var state = days < 0 ? 'expired' : remind > 0 && days <= remind ? 'soon' : 'ok';
    return { expires: expires, days: days, remind: remind, state: state, reminds: remind > 0 && state !== 'ok' };
  }

  /** A key id shortened for a list row ("AKIA…WXYZ"); a short one as it is. Not a secret. */
  function keyIdHint(keyId) {
    var s = typeof keyId === 'string' ? keyId.trim().split(/\s+/)[0] || '' : '';
    return s.length > 12 ? s.slice(0, 4) + '…' + s.slice(-4) : s;
  }

  /** The list metadata of an API key (no secret). */
  function apikeySummary(d) {
    var env = field(d, 'environment');
    return {
      service: field(d, 'service'),
      environment: APIKEY_ENVIRONMENTS.indexOf(env) >= 0 ? env : '',
      preset: APIKEY_PRESETS.indexOf(field(d, 'preset')) >= 0 ? field(d, 'preset') : 'generic',
      envName: field(d, 'envName'),
      keyIdHint: keyIdHint(field(d, 'keyId')),
      expires: isoDay(field(d, 'expires')) || null,
      remind: remindDays(field(d, 'remind')),
      hasSecret: field(d, 'secret') !== '',
    };
  }

  var ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
  /** A value for a shell / .env line: as it is when plain, else in single quotes (POSIX). */
  var shellValue = function (v) { return /^[A-Za-z0-9_\-.,:/+=@%]*$/.test(v) ? v : "'" + v.replace(/'/g, "'\\''") + "'"; };

  /**
   * An API key as environment variables ("Als Umgebungsvariablen kopieren"): `envName=secret`; an AWS key pair adds
   * AWS_ACCESS_KEY_ID (and AWS_SECRET_ACCESS_KEY when no name is set). '' when there is nothing to name.
   */
  function envText(d) {
    if (!d || d.type !== 'apikey') return '';
    var secret = field(d, 'secret');
    var name = field(d, 'envName').trim();
    var lines = [];
    if (field(d, 'preset') === 'aws') {
      if (field(d, 'keyId').trim()) lines.push('AWS_ACCESS_KEY_ID=' + shellValue(field(d, 'keyId').trim()));
      if (secret) lines.push((ENV_NAME_RE.test(name) ? name : 'AWS_SECRET_ACCESS_KEY') + '=' + shellValue(secret));
    } else if (secret && ENV_NAME_RE.test(name)) lines.push(name + '=' + shellValue(secret));
    return lines.join('\n');
  }

  /** Is a variable name usable (letters, digits, _; not starting with a digit)? */
  var validEnvName = function (name) { return ENV_NAME_RE.test(str(name).trim()); };

  // Known formats, recognised only in this tab. kind names the format for the hint below the field.
  var SECRET_PREFIXES = [
    { re: /^github_pat_[A-Za-z0-9_]{20,}$/, preset: 'github-token', service: 'GitHub', kind: 'github-fine' },
    { re: /^ghp_[A-Za-z0-9]{20,}$/, preset: 'github-token', service: 'GitHub', kind: 'github-classic' },
    { re: /^gho_[A-Za-z0-9]{20,}$/, preset: 'github-token', service: 'GitHub', kind: 'github-oauth' },
    { re: /^AKIA[A-Z0-9]{16}$/, preset: 'aws', service: 'AWS', kind: 'aws-key-id' },
    { re: /^ASIA[A-Z0-9]{16}$/, preset: 'aws', service: 'AWS', kind: 'aws-temp-key-id' },
    { re: /^sk_live_[A-Za-z0-9]{10,}$/, preset: 'generic', service: 'Stripe', kind: 'stripe-live', environment: 'production' },
    { re: /^sk_test_[A-Za-z0-9]{10,}$/, preset: 'generic', service: 'Stripe', kind: 'stripe-test', environment: 'test' },
    { re: /^glpat-[A-Za-z0-9_-]{20,}$/, preset: 'generic', service: 'GitLab', kind: 'gitlab-pat' },
    { re: /^xoxb-[A-Za-z0-9-]{10,}$/, preset: 'generic', service: 'Slack', kind: 'slack-bot' },
    { re: /^xoxp-[A-Za-z0-9-]{10,}$/, preset: 'generic', service: 'Slack', kind: 'slack-user' },
  ];
  var KEY_KINDS = ['github-fine', 'github-classic', 'github-oauth', 'aws-key-id', 'aws-temp-key-id', 'stripe-live', 'stripe-test', 'gitlab-pat', 'slack-bot', 'slack-user', 'ssh-private', 'pem-private', 'pem', 'ssh-public'];
  var PEM_HEAD_RE = /^-----BEGIN ([A-Z0-9 ]{0,40})-----/;
  var SSH_PUBLIC_RE = /^(ssh-(?:ed25519|rsa|dss)|ecdsa-sha2-nistp\d{3}|sk-ssh-ed25519@openssh\.com) [A-Za-z0-9+/=]{16,}/;

  /**
   * A pasted value → { preset, service, kind, environment? } when its format is known (GitHub ghp_ / github_pat_ /
   * gho_, AWS AKIA / ASIA, Stripe sk_live_ / sk_test_, GitLab glpat-, Slack xoxb- / xoxp-, a PEM head, an SSH public
   * key), else null. Only in this tab — nothing is sent anywhere.
   */
  function detectSecret(text) {
    if (typeof text !== 'string') return null;
    var s = text.trim();
    if (!s || s.length > 16384) return null;
    var pem = PEM_HEAD_RE.exec(s);
    if (pem) {
      var label = pem[1].trim();
      if (label === 'OPENSSH PRIVATE KEY') return { preset: 'ssh', service: '', kind: 'ssh-private' };
      if (/PRIVATE KEY$/.test(label)) return { preset: 'generic', service: '', kind: 'pem-private' };
      return { preset: 'generic', service: '', kind: 'pem' };
    }
    if (SSH_PUBLIC_RE.test(s)) return { preset: 'ssh', service: '', kind: 'ssh-public' };
    if (/\s/.test(s)) return null;
    for (var i = 0; i < SECRET_PREFIXES.length; i++) {
      var p = SECRET_PREFIXES[i];
      if (p.re.test(s)) {
        var out = { preset: p.preset, service: p.service, kind: p.kind };
        if (p.environment) out.environment = p.environment;
        return out;
      }
    }
    return null;
  }

  /** Is a recognised kind a key's name (an AWS access key ID), not its secret? It belongs in keyId. */
  var isKeyIdKind = function (kind) { return kind === 'aws-key-id' || kind === 'aws-temp-key-id'; };

  /** A secret for a preview: its known prefix, dots and the last 4 characters ("ghp_••••••••••••WXYZ"). */
  function maskSecret(text) {
    var s = typeof text === 'string' ? text.trim() : '';
    if (s.length < 16 || /\s/.test(s)) return '•'.repeat(12);
    var m = /^([a-z]{2,8}_[a-z]{2,8}_|[a-z]{2,8}[_-]|AKIA|ASIA)/.exec(s);
    return (m ? m[1] : '') + '•'.repeat(12) + s.slice(-4);
  }

  // „Passwort“ is not among them: a password in a note is not an API key
  var KEY_WORD_RE = /(key|token|secret|pat\b|api|auth|bearer|credential|schl(ü|ue)ssel)/i;
  // matched against the line with its blanks collapsed to single spaces
  var EXPIRY_LINE_RE = /^(?:l(?:ä|ae)uft ab|g(?:ü|ue)ltig bis|ablauf(?:datum)?|expires?|expiry|valid until)(?: am| on)?:? ?(\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})\.?$/i;
  var unquote = function (v) { return /^(["']).*\1$/.test(v) && v.length >= 2 ? v.slice(1, -1) : v; };

  /** "Wetter-API Key" → "Wetter-API"; "GITHUB_TOKEN" → "" (a variable name is not a service). */
  function serviceOf(name) {
    if (!name || (ENV_NAME_RE.test(name) && name === name.toUpperCase())) return '';
    // client-core: name.replace(/[\s_-]+(key|…|pat)$/i, '').replace(/[\s_-]+$/, '').trim() — written without a
    // regex that backtracks over a run of blanks
    var sep = function (c) { return c === '_' || c === '-' || /\s/.test(c); };
    var s = name;
    var m = /(key|token|secret|schl(?:ü|ue)ssel|pat)$/i.exec(s);
    if (m && s.length > m[0].length && sep(s.charAt(s.length - m[0].length - 1))) s = s.slice(0, s.length - m[0].length);
    var end = s.length;
    while (end > 0 && sep(s.charAt(end - 1))) end--;
    return s.slice(0, end).trim();
  }

  /** Does a value without a known format still look like a key (long, no blanks, letters and digits)? */
  var keyLike = function (value, min) { return value.length >= min && value.length <= 4096 && !/\s/.test(value) && /[A-Za-z]/.test(value) && /\d/.test(value); };

  /**
   * Lines of a note that look like API keys („In API-Key umwandeln“): `NAME=value` (also `export NAME="value"`),
   * `Name: value` and a bare value of a known format; a following line „läuft ab 31.03.2027“ / „expires 2027-03-31“
   * becomes the expiry of the key before it. A value counts when its format is known, or when the name says key /
   * token / secret … and the value is long, without blanks, with letters and digits.
   * → { items: [{ lines: [index…], title, service, preset, envName, secret, expires, environment, kind }] }
   */
  function noteSecrets(notes) {
    var items = [];
    if (typeof notes !== 'string' || !notes) return { items: items };
    var lines = notes.split(/\r?\n/).slice(0, 2000);
    lines.forEach(function (line, i) {
      var s = line.trim();
      if (!s || s.length > 4200) return;
      var exp = s.length <= 80 ? EXPIRY_LINE_RE.exec(s.replace(/\s+/g, ' ')) : null;
      if (exp) {
        var last = items[items.length - 1];
        var day = isoDay(exp[1]);
        if (last && !last.expires && day && last.lines[last.lines.length - 1] === i - 1) {
          last.expires = day;
          last.lines.push(i);
        }
        return;
      }
      var m;
      var title = '';
      var value;
      var envName = '';
      if ((m = /^([A-Za-z_]\w{1,63})\s*=\s*(\S.*)$/.exec(s.replace(/^export\s+/, '')))) {
        title = m[1]; value = unquote(m[2].trim()); envName = m[1];
      } else if ((m = /^([^:=]{1,60}?)\s*:\s*(\S+)$/.exec(s))) {
        title = m[1].trim(); value = unquote(m[2]);
      } else if (!/\s/.test(s)) value = s;
      else return;
      var det = detectSecret(value);
      if (!det && !(title && KEY_WORD_RE.test(title) && keyLike(value, envName ? 12 : 16))) return;
      var service = (det && det.service) || serviceOf(title);
      items.push({
        lines: [i], title: title || service, service: service, preset: det ? det.preset : 'generic', envName: envName,
        secret: value, expires: '', environment: (det && det.environment) || '', kind: det ? det.kind : '',
      });
    });
    return { items: items };
  }

  /** A note without the given lines (the ones turned into API keys); blank runs collapse. */
  function noteWithout(notes, lineIndexes) {
    var drop = new Set(lineIndexes);
    return str(notes).split(/\r?\n/).filter(function (_, i) { return !drop.has(i); }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /**
   * A note's text with the values noteSecrets() found replaced by dots (the note's read view before "Anzeigen"). Only
   * the value itself is masked; the name, the expiry line and every other line stay as they are.
   */
  function noteMasked(notes, items) {
    var lines = str(notes).split(/\r?\n/);
    (items || []).forEach(function (it) {
      var i = it.lines[0];
      if (lines[i] !== undefined && it.secret) lines[i] = lines[i].split(it.secret).join('•'.repeat(14));
    });
    return lines.join('\n');
  }

  /**
   * "In API-Key umwandeln" — what becomes of a note (client-core VaultService.convertNote, the same fields): mode 'new'
   * → one new API key per pick (title, service as picked or found), and with `remove` the picked lines leave the note;
   * mode 'replace' → the note itself becomes the API key (exactly one pick), the other lines stay its note. 1.7.0:
   * new API keys get the note's tags; the converted note keeps its own.
   * picks: [{ index, title?, service? }] → { entries: [data], note: data | null } or null (nothing valid to do).
   */
  function noteConversion(noteData, picks, o) {
    var x = o || {};
    var mode = x.mode === 'replace' ? 'replace' : x.mode === 'new' ? 'new' : null;
    if (!noteData || noteData.type !== 'note' || !mode) return null;
    var found = noteSecrets(noteData.notes).items;
    var seen = new Set();
    var chosen = [];
    (Array.isArray(picks) ? picks : []).forEach(function (p) {
      var it = p && Number.isSafeInteger(p.index) ? found[p.index] : null;
      if (!it || seen.has(p.index)) return;
      seen.add(p.index);
      chosen.push({ it: it, title: typeof p.title === 'string' ? p.title.trim() : '', service: typeof p.service === 'string' ? p.service.trim() : null });
    });
    if (!chosen.length || (mode === 'replace' && chosen.length !== 1)) return null;
    var day = x.today || localDay();
    var fieldsOf = function (c) {
      return nonEmpty({ preset: c.it.preset, service: c.service === null ? c.it.service : c.service, secret: c.it.secret, envName: c.it.envName, expires: c.it.expires, environment: c.it.environment, created: day });
    };
    var used = [];
    chosen.forEach(function (c) { used = used.concat(c.it.lines); });
    var rest = noteWithout(noteData.notes, used);
    var base = clone(noteData);
    if (mode === 'replace') {
      base.type = 'apikey';
      base.fields = fieldsOf(chosen[0]);
      if (rest) base.notes = rest; else delete base.notes;
      return { entries: [], note: normalizeEntry(base) };
    }
    // 1.7.0: the new API keys take the note's tags
    var tags = entryTags(noteData);
    var entries = chosen.map(function (c) {
      return normalizeEntry({ v: 1, type: 'apikey', title: c.title || c.it.title || c.it.service || 'API-Key', fields: fieldsOf(c), tags: tags.length ? tags : undefined });
    });
    var note = null;
    if (x.remove !== false) {
      if (rest) base.notes = rest; else delete base.notes;
      note = normalizeEntry(base);
    }
    return { entries: entries, note: note };
  }

  /**
   * "Schlüssel erneuert" / "Neuen Wert eintragen": the new secret, the new expiry ('' = none) and "Zuletzt rotiert" =
   * today. The earlier value stays in the history (the server keeps the last 10 versions).
   */
  function rotateEntry(d, secret, expires, today) {
    var out = clone(d);
    out.fields = Object.assign({}, out.fields || {}, { secret: str(secret), rotated: today || localDay() });
    var e = isoDay(str(expires));
    if (e) out.fields.expires = e; else delete out.fields.expires;
    return normalizeEntry(out);
  }

  /**
   * The quick choices below "Läuft ab am" from `from` (today): '30d', '90d', '1y' → an ISO day; 'never' → ''.
   */
  function expiryChoice(choice, from) {
    var base = from || localDay();
    if (choice === '30d') return addDays(base, 30);
    if (choice === '90d') return addDays(base, 90);
    if (choice === '1y') return addYears(base, 1);
    return '';
  }

  /** The summaries whose reminder is due (expired or within its days), soonest (most overdue) first. */
  function dueSummaries(list, nowMs) {
    return (list || []).filter(function (e) {
      if (e.trashed || e.type !== 'apikey' || !e.expires) return false;
      var x = expiryInfo({ type: 'apikey', fields: { expires: e.expires, remind: String(e.remind) } }, nowMs);
      return !!(x && x.reminds);
    }).sort(function (a, b) { return a.expires < b.expires ? -1 : a.expires > b.expires ? 1 : 0; });
  }

  // ── 2FA codes (TOTP, RFC 6238) ───────────────────────────

  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  function base32Decode(text) {
    if (typeof text !== 'string') return null;
    var s = text.toUpperCase().replace(/[\s=-]/g, '');
    if (!s || /[^A-Z2-7]/.test(s)) return null;
    var out = [];
    var acc = 0;
    var bits = 0;
    for (var i = 0; i < s.length; i++) {
      acc = (acc << 5) | B32.indexOf(s[i]);
      bits += 5;
      if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
      acc &= (1 << bits) - 1;
    }
    return out.length ? Uint8Array.from(out) : null;
  }

  function decodePart(s) {
    try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (e) { return s; }
  }

  function otpQuery(uri) {
    var i = uri.indexOf('?');
    var q = i < 0 ? '' : uri.slice(i + 1).split('#')[0];
    var out = {};
    q.split('&').forEach(function (kv) {
      var j = kv.indexOf('=');
      var k = (j < 0 ? kv : kv.slice(0, j)).toLowerCase();
      if (k && !Object.prototype.hasOwnProperty.call(out, k)) out[k] = decodePart(j < 0 ? '' : kv.slice(j + 1));
    });
    return out;
  }

  /** otpauth://totp/… or a bare base32 secret → { secret, algorithm, digits, period } or null. */
  function parseTotp(text) {
    if (typeof text !== 'string') return null;
    var f = text.trim();
    if (!f) return null;
    if (!/^otpauth:\/\//i.test(f)) {
      var secret = base32Decode(f);
      return secret ? { secret: secret, algorithm: 'SHA1', digits: 6, period: 30 } : null;
    }
    if (!/^totp/i.test(f.slice(10))) return null;
    var q = otpQuery(f);
    var sec = base32Decode(q.secret || '');
    if (!sec) return null;
    var algorithm = (q.algorithm || 'SHA1').toUpperCase();
    if (['SHA1', 'SHA256', 'SHA512'].indexOf(algorithm) < 0) return null;
    var d = /^\d{1,2}$/.test(q.digits || '') ? Number(q.digits) : 6;
    var p = /^\d{1,4}$/.test(q.period || '') ? Number(q.period) : 30;
    return { secret: sec, algorithm: algorithm, digits: d >= 6 && d <= 8 ? d : 6, period: p >= 10 && p <= 300 ? p : 30 };
  }

  /** The issuer / account an otpauth URI names (a new entry's title), else null. */
  function totpLabel(text) {
    if (typeof text !== 'string' || !/^otpauth:\/\//i.test(text)) return null;
    var issuer = otpQuery(text).issuer;
    if (issuer && issuer.trim()) return issuer;
    var rest = text.slice(text.indexOf('://') + 3);
    var slash = rest.indexOf('/');
    var label = (slash < 0 ? '' : decodePart(rest.slice(slash + 1).split('?')[0])).split(':')[0];
    return label.trim() ? label : null;
  }

  /** The code now → { code, secondsLeft, period, digits }. */
  function totpCode(p, nowMs) {
    var N = root.VaultNoble;
    var secs = Math.floor((nowMs == null ? Date.now() : nowMs) / 1000);
    var counter = Math.floor(secs / p.period);
    var msg = new Uint8Array(8);
    var hi = Math.floor(counter / 0x100000000);
    var lo = counter >>> 0;
    msg[0] = (hi >>> 24) & 255; msg[1] = (hi >>> 16) & 255; msg[2] = (hi >>> 8) & 255; msg[3] = hi & 255;
    msg[4] = (lo >>> 24) & 255; msg[5] = (lo >>> 16) & 255; msg[6] = (lo >>> 8) & 255; msg[7] = lo & 255;
    var hash = p.algorithm === 'SHA512' ? N.sha512 : p.algorithm === 'SHA256' ? N.sha256 : N.sha1;
    var h = N.hmac(hash, p.secret, msg);
    var o = h[h.length - 1] & 0x0f;
    var bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
    var code = String(bin % Math.pow(10, p.digits)).padStart(p.digits, '0');
    return { code: code, secondsLeft: p.period - (secs % p.period), period: p.period, digits: p.digits };
  }

  /** '482913' → '482 913' (8 digits: 4 + 4). */
  function prettyCode(code) {
    var c = str(code);
    if (c.length === 6) return c.slice(0, 3) + ' ' + c.slice(3);
    if (c.length === 8) return c.slice(0, 4) + ' ' + c.slice(4);
    return c;
  }

  // ── 2FA from a QR code (1.2.0) ───────────────────────────

  var MAX_OTP_URI = 2048;
  var MAX_MIGRATION_URI = 8192; // a QR code holds at most ~4300 characters
  var MAX_MIGRATION_ENTRIES = 100;

  function base32Encode(bytes) {
    var out = '';
    var acc = 0;
    var bits = 0;
    for (var i = 0; i < bytes.length; i++) {
      acc = (acc << 8) | bytes[i];
      bits += 8;
      while (bits >= 5) { bits -= 5; out += B32[(acc >> bits) & 31]; }
      acc &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32[(acc << (5 - bits)) & 31];
    return out;
  }

  /** The account an otpauth URI names (its label without "Issuer:"), else null. */
  function totpAccount(text) {
    if (typeof text !== 'string' || !/^otpauth:\/\//i.test(text)) return null;
    var rest = text.slice(text.indexOf('://') + 3);
    var slash = rest.indexOf('/');
    if (slash < 0) return null;
    var label = decodePart(rest.slice(slash + 1).split('?')[0].split('#')[0]);
    var colon = label.indexOf(':');
    var account = (colon < 0 ? label : label.slice(colon + 1)).trim();
    return account ? account.slice(0, 200) : null;
  }

  var B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  /** Bytes → base64url without padding. */
  function base64url(bytes) {
    var out = '';
    var acc = 0;
    var bits = 0;
    for (var i = 0; i < bytes.length; i++) {
      acc = (acc << 8) | bytes[i];
      bits += 8;
      while (bits >= 6) { bits -= 6; out += B64_CHARS[(acc >> bits) & 63]; }
      acc &= (1 << bits) - 1;
    }
    if (bits > 0) out += B64_CHARS[(acc << (6 - bits)) & 63];
    return out.replace(/\+/g, '-').replace(/\//g, '_');
  }

  /** Base64 (standard or URL-safe, padding optional) → bytes, or null. */
  function base64Bytes(text) {
    var s = str(text).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    if (!s || /[^A-Za-z0-9+/]/.test(s) || s.length % 4 === 1) return null;
    var out = new Uint8Array(Math.floor(s.length * 3 / 4));
    var acc = 0;
    var bits = 0;
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      acc = (acc << 6) | B64_CHARS.indexOf(s[i]);
      bits += 6;
      if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 0xff; }
      acc &= (1 << bits) - 1;
    }
    return out;
  }

  /** Protocol Buffers wire format → [{ f: field, v: number }] (varints) / [{ f, b: bytes }] (length-delimited). */
  function protoFields(buf) {
    var out = [];
    var i = 0;
    function varint() {
      var v = 0;
      var mul = 1;
      for (var n = 0; n < 10; n++) {
        if (i >= buf.length) throw new Error('proto');
        var b = buf[i++];
        if (n < 7) v += (b & 0x7f) * mul; // 49 bits are plenty for the enums read here
        mul *= 128;
        if (!(b & 0x80)) return v;
      }
      throw new Error('proto');
    }
    while (i < buf.length) {
      var key = varint();
      var wire = key % 8;
      var field = Math.floor(key / 8);
      if (wire === 0) out.push({ f: field, v: varint() });
      else if (wire === 2) {
        var len = varint();
        if (len > buf.length - i) throw new Error('proto');
        out.push({ f: field, b: buf.subarray(i, i + len) });
        i += len;
      } else if (wire === 1) i += 8;
      else if (wire === 5) i += 4;
      else throw new Error('proto');
      if (i > buf.length) throw new Error('proto');
    }
    return out;
  }

  function utf8(bytes) {
    try { return new root.TextDecoder('utf-8').decode(bytes); } catch (e) { return ''; }
  }

  // Google Authenticator's MigrationPayload.OtpParameters: algorithm 0/1 SHA1, 2 SHA256, 3 SHA512 (4 MD5: not
  // supported); digits 0/1 six, 2 eight; type 1 HOTP, 2 TOTP (0 unspecified: taken as TOTP).
  var MIGRATION_ALG = { 0: 'SHA1', 1: 'SHA1', 2: 'SHA256', 3: 'SHA512' };

  function migrationEntry(fields) {
    var secret = null;
    var name = '';
    var issuer = '';
    var alg = 0;
    var digits = 0;
    var type = 0;
    fields.forEach(function (x) {
      if (x.f === 1 && x.b) secret = x.b;
      else if (x.f === 2 && x.b) name = utf8(x.b).trim().slice(0, 200);
      else if (x.f === 3 && x.b) issuer = utf8(x.b).trim().slice(0, 200);
      else if (x.f === 4 && x.v != null) alg = x.v;
      else if (x.f === 5 && x.v != null) digits = x.v;
      else if (x.f === 6 && x.v != null) type = x.v;
    });
    var account = name;
    var colon = name.indexOf(':');
    if (colon >= 0) {
      if (!issuer) issuer = name.slice(0, colon).trim();
      account = name.slice(colon + 1).trim();
    }
    var e = { title: issuer || account || null, issuer: issuer || null, account: account || null, uri: null, code: null };
    if (type === 1) e.code = 'hotp';
    else if ((type !== 0 && type !== 2) || !secret || !secret.length || secret.length > 128 || !MIGRATION_ALG[alg] || digits > 2) e.code = 'invalid';
    else {
      var uri = 'otpauth://totp/' + (issuer ? encodeURIComponent(issuer) + ':' : '') + encodeURIComponent(account)
        + '?secret=' + base32Encode(secret) + (issuer ? '&issuer=' + encodeURIComponent(issuer) : '')
        + (MIGRATION_ALG[alg] !== 'SHA1' ? '&algorithm=' + MIGRATION_ALG[alg] : '') + (digits === 2 ? '&digits=8' : '');
      if (uri.length <= MAX_OTP_URI && parseTotp(uri)) e.uri = uri;
      else e.code = 'invalid';
    }
    return e;
  }

  /** otpauth-migration://offline?data=… (Google Authenticator's export) → { kind: 'migration', … } or an error. */
  function parseMigration(text) {
    if (text.length > MAX_MIGRATION_URI) return { kind: 'error', code: 'too_big' };
    if (!/^otpauth-migration:\/\/offline\?/i.test(text)) return { kind: 'error', code: 'invalid' };
    // a '+' that was not percent-encoded became a space in otpQuery
    var bytes = base64Bytes(str(otpQuery(text).data).replace(/ /g, '+'));
    if (!bytes || !bytes.length) return { kind: 'error', code: 'invalid' };
    var entries = [];
    var batchSize = 1;
    var batchIndex = 0;
    try {
      protoFields(bytes).forEach(function (x) {
        if (x.f === 1 && x.b) {
          if (entries.length >= MAX_MIGRATION_ENTRIES) throw new Error('too_big');
          entries.push(migrationEntry(protoFields(x.b)));
        } else if (x.f === 3 && x.v != null) batchSize = x.v;
        else if (x.f === 4 && x.v != null) batchIndex = x.v;
      });
    } catch (e) {
      return { kind: 'error', code: e && e.message === 'too_big' ? 'too_big' : 'invalid' };
    } finally {
      bytes.fill(0);
    }
    if (!entries.length) return { kind: 'error', code: 'invalid' };
    var ok = batchSize >= 1 && batchSize <= 1000 && batchIndex >= 0 && batchIndex < batchSize;
    return { kind: 'migration', entries: entries, batchIndex: ok ? batchIndex : 0, batchSize: ok ? batchSize : 1 };
  }

  /**
   * The text of a scanned QR code → what the 2FA field takes:
   *   { kind: 'totp', uri, title, account }                      an otpauth://totp link with a readable secret;
   *   { kind: 'migration', entries, batchIndex, batchSize }     Google Authenticator's export, entries
   *                                                              [{ title, issuer, account, uri | null, code | null }];
   *   { kind: 'error', code: 'hotp' | 'invalid' | 'not_2fa' | 'too_big' }.
   * Only time-based codes: HOTP (a counter the server and the app must keep in step) is refused.
   */
  function qrTotp(text) {
    var f = str(text).trim();
    var err = function (code) { return { kind: 'error', code: code }; };
    if (/^otpauth:\/\/hotp(?:[/?#]|$)/i.test(f)) return err('hotp');
    if (/^otpauth-migration:/i.test(f)) return parseMigration(f);
    if (!/^otpauth:/i.test(f)) return err('not_2fa');
    if (!/^otpauth:\/\/totp(?:[/?#]|$)/i.test(f) || f.length > MAX_OTP_URI || /[\u0000-\u001f\u007f]/.test(f) || !parseTotp(f)) return err('invalid');
    return { kind: 'totp', uri: f, title: totpLabel(f), account: totpAccount(f) };
  }

  // ── password generator and strength ──────────────────────

  var GEN = {
    lower: 'abcdefghijkmnopqrstuvwxyzl',
    upper: 'ABCDEFGHJKLMNPQRSTUVWXYZIO',
    digits: '2345678901',
    symbols: '!#$%&*+-=?@^_~',
    ambiguous: 'l1IO0',
    consonants: 'bdfgkmnprstvz',
    vowels: 'aeiou',
  };
  var pick = function (s) { return s[randomInt(s.length)]; };
  var clampInt = function (v, min, max, def) { return Number.isSafeInteger(v) ? Math.min(max, Math.max(min, v)) : def; };

  var BYTE_FORMATS = ['hex', 'base64url'];

  /**
   * Generator options with defaults. 1.6.0: format 'chars' (default) | 'hex' | 'base64url' with bytes 16–64 (32) —
   * random bytes for a secret of one's own (webhook, signature), written as hex or base64url without padding.
   */
  function generatorOptions(o) {
    var x = isObj(o) ? o : {};
    return {
      format: BYTE_FORMATS.indexOf(x.format) >= 0 ? x.format : 'chars', bytes: clampInt(x.bytes, 16, 64, 32),
      words: x.words === true, length: clampInt(x.length, 8, 64, 20), upper: x.upper !== false, digits: x.digits !== false,
      symbols: x.symbols !== false, avoidAmbiguous: x.avoidAmbiguous === true, wordCount: clampInt(x.wordCount, 3, 8, 4),
    };
  }

  /** A new password: characters (each chosen class at least once) or made-up words joined by "-", one with a number. */
  function generatePassword(opts) {
    var o = generatorOptions(opts);
    var i;
    if (o.format !== 'chars') {
      var buf = new Uint8Array(o.bytes);
      root.crypto.getRandomValues(buf);
      var text = o.format === 'hex' ? Array.from(buf).map(function (b) { return pad2(b.toString(16)); }).join('') : base64url(buf);
      buf.fill(0);
      return text;
    }
    if (o.words) {
      var list = [];
      for (i = 0; i < o.wordCount; i++) {
        var w = '';
        var syllables = 2 + randomInt(2);
        for (var j = 0; j < syllables; j++) w += pick(GEN.consonants) + pick(GEN.vowels);
        list.push(w[0].toUpperCase() + w.slice(1));
      }
      var k = randomInt(list.length);
      list[k] += String(2 + randomInt(98));
      return list.join('-');
    }
    var clean = function (s) { return o.avoidAmbiguous ? s.split('').filter(function (c) { return GEN.ambiguous.indexOf(c) < 0; }).join('') : s; };
    var classes = [clean(GEN.lower)];
    if (o.upper) classes.push(clean(GEN.upper));
    if (o.digits) classes.push(clean(GEN.digits));
    if (o.symbols) classes.push(GEN.symbols);
    var all = classes.join('');
    var out = [];
    for (i = 0; i < o.length; i++) out.push(pick(all));
    var places = [];
    for (i = 0; i < o.length; i++) places.push(i);
    for (i = 0; i < classes.length; i++) {
      var r = i + randomInt(places.length - i);
      var t = places[i]; places[i] = places[r]; places[r] = t;
      out[places[i]] = pick(classes[i]);
    }
    return out.join('');
  }

  /** Rough entropy in bits: the character pool per class used and the length; repeats count less. */
  function passwordBits(password) {
    if (typeof password !== 'string' || !password) return 0;
    var chars = Array.from(password);
    var pool = 0;
    if (chars.some(function (c) { return /\p{Ll}/u.test(c); })) pool += 26;
    if (chars.some(function (c) { return /\p{Lu}/u.test(c); })) pool += 26;
    if (chars.some(function (c) { return /\p{Nd}/u.test(c); })) pool += 10;
    if (chars.some(function (c) { return !/[\p{L}\p{Nd}]/u.test(c); })) pool += 33;
    var effective = Math.min(chars.length, new Set(chars).size * 1.5);
    return effective * Math.log2(Math.max(pool, 10));
  }

  /** 'weak' | 'fair' | 'strong' | 'very_strong' */
  function passwordStrength(password) {
    var b = passwordBits(password);
    if (typeof password !== 'string' || Array.from(password).length < 10 || b < 50) return 'weak';
    if (b < 70) return 'fair';
    if (b < 100) return 'strong';
    return 'very_strong';
  }

  var wordCount = function (pw) { return typeof pw === 'string' ? pw.split(/[\s\-_.]+/).filter(function (w) { return w.length >= 2; }).length : 0; };

  /** The master password rule: at least 12 characters and not weak. */
  var goodMasterPassword = function (pw) { return typeof pw === 'string' && Array.from(pw).length >= MIN_MASTER && passwordStrength(pw) !== 'weak'; };

  /** Master password form: { ok, hint } (≥ 12 characters, not weak, both the same). */
  function masterCheck(password, repeat) {
    var pw = str(password);
    if (!pw) return { ok: false, hint: null };
    if (!goodMasterPassword(pw)) return { ok: false, hint: 'pw_rule' };
    if (!str(repeat)) return { ok: false, hint: null };
    if (pw !== str(repeat)) return { ok: false, hint: 'pw_mismatch' };
    return { ok: true, hint: 'pw_match' };
  }

  // ── web addresses ────────────────────────────────────────

  var SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'or', 'ne', 'go']);

  function urlHost(url) {
    if (typeof url !== 'string') return null;
    var s = url.trim().toLowerCase();
    if (!s) return null;
    var i = s.indexOf('://');
    if (i >= 0) s = s.slice(i + 3);
    s = s.split('/')[0].split('?')[0].split('#')[0];
    s = s.slice(s.lastIndexOf('@') + 1).split(':')[0].replace(/\.+$/, '');
    if (s.indexOf('www.') === 0) s = s.slice(4);
    if (!s || !/^[\p{L}\p{Nd}.-]+$/u.test(s)) return null;
    return s;
  }

  function siteOf(host) {
    if (/^[\d.]+$/.test(host)) return host;
    var parts = host.split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    var tld = parts[parts.length - 1];
    var sld = parts[parts.length - 2];
    var n = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
    return parts.slice(-n).join('.');
  }

  /** The host of a web address as written: lower case, without port and trailing dot; "www." stays (match "exact"). */
  function exactHost(url) {
    if (typeof url !== 'string') return null;
    var s = url.trim().toLowerCase();
    if (!s) return null;
    var i = s.indexOf('://');
    if (i >= 0) s = s.slice(i + 3);
    s = s.split('/')[0].split('?')[0].split('#')[0];
    s = s.slice(s.lastIndexOf('@') + 1).split(':')[0].replace(/\.+$/, '');
    if (!s || !/^[\p{L}\p{Nd}.-]+$/u.test(s)) return null;
    return s;
  }

  /** 1.5.0: does an entry's data fit a page? 'host' (a url's host is the page's), 'domain' (only the registrable
   *  domain is the same; never for match "exact"), or null. Another match value counts as "domain". */
  function pageMatch(d, pageUrl) {
    var page = exactHost(pageUrl);
    if (!page || !d || !Array.isArray(d.urls)) return null;
    var webs = d.urls.filter(function (u) { return typeof u === 'string' && u.indexOf('androidapp://') !== 0; });
    if (webs.some(function (u) { return exactHost(u) === page; })) return 'host';
    if (d.match === 'exact') return null;
    var site = siteOf(urlHost(pageUrl) || page);
    return webs.some(function (u) { var h = urlHost(u); return !!h && siteOf(h) === site; }) ? 'domain' : null;
  }

  /** 1.5.0: the entries that fit a page, host equal first, then domain equal; the given order kept in each group.
   *  dataOf(x) gives an element's entry data (default: x.data, else x). */
  function forPage(list, pageUrl, dataOf) {
    var get = dataOf || function (x) { return x && x.data ? x.data : x; };
    var host = [];
    var domain = [];
    (list || []).forEach(function (x) {
      var m = pageMatch(get(x), pageUrl);
      if (m === 'host') host.push(x);
      else if (m === 'domain') domain.push(x);
    });
    return host.concat(domain);
  }

  /** A web address with a scheme to show as a link (https:// added to a bare host), or null (javascript:, file: …). */
  function openableUrl(url) {
    var u = str(url).trim();
    if (!u || /\s/.test(u)) return null;
    if (/^https?:\/\//i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:(?!\d+(\/|$))/i.test(u)) return null;
    return /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(u) ? 'https://' + u : null;
  }

  // ── import ───────────────────────────────────────────────

  function entry(type, title, extra) {
    var o = { v: 1, type: type, title: title };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    return normalizeEntry(o);
  }
  function nonEmpty(o) {
    var out = {};
    Object.keys(o).forEach(function (k) { if (typeof o[k] === 'string' && o[k] !== '') out[k] = o[k]; });
    return out;
  }
  var numText = function (o, k) { return typeof o[k] === 'string' ? o[k] : typeof o[k] === 'number' ? String(o[k]) : ''; };
  var assign = function (a, b) { return Object.assign({}, a, b); };

  /** 1.7.0: the names of Bitwarden's folders / collections by id (a JSON export's `folders`, `collections`). */
  function namesById(list) {
    var m = new Map();
    (Array.isArray(list) ? list : []).filter(isObj).forEach(function (f) { if (typeof f.id === 'string' && typeof f.name === 'string') m.set(f.id, f.name); });
    return m;
  }

  function bitwardenItem(i, groups) {
    var name = sget(i, 'name') || '';
    var g = groups || { folders: new Map(), collections: new Map() };
    // 1.7.0: the folder (folderId null: none) and the collections become tags; "Arbeit/Server" stays one tag
    var tags = [];
    if (typeof i.folderId === 'string' && g.folders.has(i.folderId)) tags.push(g.folders.get(i.folderId));
    (Array.isArray(i.collectionIds) ? i.collectionIds : []).forEach(function (id) { if (typeof id === 'string' && g.collections.has(id)) tags.push(g.collections.get(id)); });
    var base = {
      tags: tags.length ? tags : undefined,
      fav: i.favorite === true,
      notes: sget(i, 'notes') || '',
      custom: (Array.isArray(i.fields) ? i.fields : []).filter(isObj)
        .map(function (f) { return { name: sget(f, 'name') || '', value: sget(f, 'value') || '', secret: f.type === 1 }; })
        .filter(function (c) { return c.name.trim() || c.value.trim(); }),
    };
    switch (i.type) {
      case 1: {
        var l = isObj(i.login) ? i.login : {};
        var uris = (Array.isArray(l.uris) ? l.uris : []).filter(isObj).filter(function (u) { return sget(u, 'uri'); });
        var urls = uris.map(function (u) { return sget(u, 'uri'); });
        // 1.5.0: Bitwarden's match per address (0 domain, 1 host, 2 starts with, 3 exact, 4 regex, 5 never):
        // "exact" when every web address is 1 (host) or 3 (exact)
        var webUris = uris.filter(function (u) { return sget(u, 'uri').indexOf('androidapp://') !== 0; });
        var exact = webUris.length > 0 && webUris.every(function (u) { return u.match === 1 || u.match === 3; });
        return entry('login', name.trim() ? name : (urls.map(urlHost).filter(Boolean)[0] || ''), assign(base, {
          urls: urls,
          match: exact ? 'exact' : undefined,
          apps: urls.filter(function (u) { return u.indexOf('androidapp://') === 0; }).map(function (u) { return u.slice('androidapp://'.length); }),
          fields: nonEmpty({ username: sget(l, 'username') || '', password: sget(l, 'password') || '', totp: sget(l, 'totp') || '' }),
        }));
      }
      case 2: return entry('note', name, base);
      case 3: {
        var c = isObj(i.card) ? i.card : {};
        var month = numText(c, 'expMonth').padStart(2, '0');
        var year = numText(c, 'expYear').slice(-2);
        return entry('card', name, assign(base, {
          fields: nonEmpty({ holder: sget(c, 'cardholderName') || '', number: sget(c, 'number') || '', expiry: month !== '00' && year ? month + '/' + year : '', cvc: sget(c, 'code') || '' }),
        }));
      }
      case 4: {
        var d = isObj(i.identity) ? i.identity : {};
        var s = function (k) { return sget(d, k) || ''; };
        var full = [s('firstName'), s('middleName'), s('lastName')].filter(function (x) { return x.trim(); }).join(' ');
        var address = [s('address1'), s('address2'), [s('postalCode'), s('city')].filter(Boolean).join(' '), s('country')].filter(function (x) { return x.trim(); }).join(', ');
        return entry('identity', name, assign(base, { fields: nonEmpty({ name: full, email: s('email'), phone: s('phone'), address: address }) }));
      }
      case 5: {
        // 1.6.0: an SSH key → an API key with the preset "SSH-Schlüssel": private key as the secret, public key as the key id
        var k = isObj(i.sshKey) ? i.sshKey : {};
        var fp = sget(k, 'keyFingerprint') || '';
        return entry('apikey', name, assign(base, {
          custom: fp ? [{ name: 'Fingerprint', value: fp, secret: false }].concat(base.custom) : base.custom,
          fields: nonEmpty({ preset: 'ssh', secret: sget(k, 'privateKey') || '', keyId: sget(k, 'publicKey') || '' }),
        }));
      }
      default: return null;
    }
  }

  function bitwardenJson(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { return { ok: false, code: 'unknown' }; }
    if (!isObj(o)) return { ok: false, code: 'unknown' };
    if (o.encrypted === true) return { ok: false, code: 'encrypted' };
    if (!Array.isArray(o.items)) return { ok: false, code: 'unknown' };
    var groups = { folders: namesById(o.folders), collections: namesById(o.collections) };
    var items = o.items.filter(isObj);
    var entries = items.map(function (i) { return bitwardenItem(i, groups); });
    var kinds = [];
    if (items.some(function (i, n) { return entries[n] && entries[n].tags && typeof i.folderId === 'string' && groups.folders.has(i.folderId); })) kinds.push('folders');
    if (items.some(function (i, n) { return entries[n] && entries[n].tags && Array.isArray(i.collectionIds) && i.collectionIds.some(function (id) { return groups.collections.has(id); }); })) kinds.push('collections');
    return { ok: true, source: 'Bitwarden', entries: entries.filter(Boolean), tagsFrom: kinds, recycled: 0 };
  }

  /** RFC 4180 rows: quotes, doubled quotes, line breaks inside quotes; comma or semicolon separated. */
  function csvRows(text) {
    var firstLine = text.split('\n')[0];
    var count = function (c) { return firstLine.split(c).length - 1; };
    var sep = count(';') > count(',') ? ';' : ',';
    var rows = [];
    var row = [];
    var cell = '';
    var quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\r') { /* CR LF */ }
      else if (c === '\n') { row.push(cell); cell = ''; rows.push(row); row = []; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
  }

  var CSV_COLUMNS = {
    title: ['title', 'name', 'account', 'item name'],
    url: ['url', 'login_uri', 'uri', 'website', 'web site', 'login url', 'origin'],
    username: ['username', 'login_username', 'user name', 'login name', 'user', 'login', 'email', 'e-mail'],
    password: ['password', 'login_password'],
    notes: ['notes', 'note', 'extra', 'comments'],
    totp: ['totp', 'login_totp', 'otpauth', 'one-time password', 'otp'],
    type: ['type'],
    favorite: ['favorite', 'favourite'],
  };
  // 1.7.0: the column a CSV keeps its folder / group / tags in (the first one found), and what it is called
  var TAG_COLUMNS = ['tags', 'tag', 'folder', 'group', 'grouping', 'category', 'kategorie', 'ordner', 'collections'];
  var TAG_COLUMN_KIND = { tags: 'tags', tag: 'tags', category: 'tags', kategorie: 'tags', folder: 'folders', grouping: 'folders', ordner: 'folders', group: 'groups', collections: 'collections' };
  var RECYCLE_RE = /^(recycle bin|papierkorb)$/i;

  /** A cell with several tags ("Bank; Finanzen", "Bank, Finanzen") → the tags (1Password, generic CSV). */
  function splitTags(cell) { return str(cell).split(/[,;]/).map(function (t) { return t.trim(); }).filter(Boolean); }

  /**
   * A KeePass(XC) group path ("Root/Internet/Mail") → { tag, recycled }: the root group (the first part) goes, so
   * "Internet/Mail"; only the root → no tag (''); an entry in the recycle bin ("Recycle Bin" / "Papierkorb" below
   * the root) is marked, its tag is the rest of the path without the bin.
   */
  function keepassGroup(path) {
    var parts = str(path).split('/').map(function (x) { return x.trim(); });
    var rest = parts.slice(1).filter(Boolean);
    var recycled = rest.length > 0 && RECYCLE_RE.test(rest[0]);
    if (recycled) rest = rest.slice(1);
    return { tag: rest.join('/'), recycled: recycled };
  }

  function csv(text) {
    var rows = csvRows(text);
    if (rows.length < 2) return { ok: false, code: 'unknown' };
    var header = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    if (header.join(',') === EXPORT_COLUMNS.join(',')) return ownCsv(rows);
    var col = {};
    Object.keys(CSV_COLUMNS).forEach(function (k) {
      var n = CSV_COLUMNS[k].filter(function (x) { return header.indexOf(x) >= 0; })[0];
      col[k] = n === undefined ? -1 : header.indexOf(n);
    });
    if (col.password < 0 && col.notes < 0) return { ok: false, code: 'unknown' };
    var tagName = TAG_COLUMNS.filter(function (x) { return header.indexOf(x) >= 0; })[0];
    var tagCol = tagName === undefined ? -1 : header.indexOf(tagName);
    var source = 'CSV';
    if (header.indexOf('login_uri') >= 0) source = 'Bitwarden';
    else if (header.indexOf('httprealm') >= 0) source = 'Firefox';
    else if (header.indexOf('group') >= 0) source = 'KeePass';
    else if (header.indexOf('otpauth') >= 0) source = '1Password';
    else if (header.slice(0, 5).join(',') === 'name,url,username,password,note') source = 'Chrome / Edge';
    var raw = function (r, k) { return col[k] >= 0 && r[col[k]] !== undefined ? r[col[k]] : ''; };
    var get = function (r, k) { return raw(r, k).trim(); };
    // 1.7.0: a Bitwarden folder and a KeePass group are one tag each (a comma in it becomes a blank); the other
    // columns may hold several, split by "," or ";"
    var tagsOf = function (r) {
      var cell = tagCol >= 0 && r[tagCol] !== undefined ? r[tagCol].trim() : '';
      if (!cell) return { tags: [], recycled: false };
      if (tagName === 'group') { var g = keepassGroup(cell); return { tags: g.tag ? [g.tag] : [], recycled: g.recycled }; }
      return { tags: source === 'Bitwarden' && tagName === 'folder' ? [cell] : splitTags(cell), recycled: false };
    };
    var out = [];
    var recycled = [];
    rows.slice(1).forEach(function (r) {
      var url = get(r, 'url');
      var password = raw(r, 'password');
      var username = get(r, 'username');
      var notes = get(r, 'notes');
      var title = get(r, 'title') || urlHost(url) || '';
      var isNote = get(r, 'type') === 'note' || (!password.trim() && !username && !url);
      if (!title.trim() && !password.trim() && !notes.trim()) return;
      var tg = tagsOf(r);
      var tags = tg.tags.length ? tg.tags : undefined;
      var e = isNote ? entry('note', title.trim() ? title : notes.slice(0, 40), { notes: notes, tags: tags })
        : entry('login', title, { notes: notes, fav: get(r, 'favorite') === '1', urls: url ? [url] : [], fields: nonEmpty({ username: username, password: password, totp: get(r, 'totp') }), tags: tags });
      if (!e) return;
      out.push(e);
      recycled.push(tg.recycled);
    });
    var kinds = tagName !== undefined && out.some(function (e) { return e.tags; }) ? [TAG_COLUMN_KIND[tagName]] : [];
    return { ok: true, source: source, entries: out, tagsFrom: kinds, recycled: recycled.filter(Boolean).length, recycledFlags: recycled };
  }

  /**
   * Vault's own export (exportCsv; the apps write the same): every type with its fields again (1.6.0 — before, logins
   * and notes only). The formula escape of the other columns comes off; `fields` holds "name: value" lines (a line
   * without "name: " continues the value before it): the type's field keys go to fields, `url:` / `app:` to the web
   * addresses / programs, the rest to custom fields. An API key's secret is in `password`, its key id in `username`.
   * A type this version does not know becomes a note with everything in its text. Same rules as client-core.
   */
  function ownCsv(rows) {
    var out = [];
    var at = function (r, k) {
      var i = EXPORT_COLUMNS.indexOf(k);
      var cell = r[i] === undefined ? '' : r[i];
      return EXPORT_VERBATIM.indexOf(k) >= 0 ? cell : unFormula(cell);
    };
    rows.slice(1).forEach(function (r) {
      var type = at(r, 'type').trim();
      var title = at(r, 'title');
      var fields = {};
      var urls = at(r, 'url').trim() ? [at(r, 'url').trim()] : [];
      var apps = [];
      var custom = [];
      var pairs = [];
      at(r, 'fields').split(/\r?\n/).forEach(function (line) {
        var m = /^([^:\n]{1,60}): ?(.*)$/.exec(line);
        if (m) pairs.push([m[1], m[2]]);
        else if (pairs.length) pairs[pairs.length - 1][1] += '\n' + line;
      });
      var known = Object.prototype.hasOwnProperty.call(TYPE_FIELDS, type) ? TYPE_FIELDS[type] : null;
      var tags = [];
      var backup = [];
      pairs.forEach(function (kv) {
        if (kv[0] === 'url') urls.push(kv[1]);
        else if (kv[0] === 'app') apps.push(kv[1]);
        // 1.7.0: "tags: Bank, Finanzen" (no column of its own: older versions read it as the custom field "tags")
        else if (kv[0] === 'tags') tags = tags.concat(kv[1].split(','));
        // 1.8.0: "backup: 1047 2291 ✓, 3385 6102" (older versions: the custom field "backup")
        else if (kv[0] === 'backup') backup = backup.concat(backupFromCsv(kv[1]));
        else if (known && known.indexOf(kv[0]) >= 0) fields[kv[0]] = kv[1];
        else custom.push({ name: kv[0], value: kv[1], secret: false });
      });
      var user = at(r, 'username');
      var pass = at(r, 'password');
      if (type === 'apikey') {
        if (user) fields.keyId = user;
        if (pass) fields.secret = pass;
      } else {
        if (user && known && known.indexOf('username') >= 0) fields.username = user;
        if (pass && known && known.indexOf('password') >= 0) fields.password = pass;
      }
      if (at(r, 'totp') && known && known.indexOf('totp') >= 0) fields.totp = at(r, 'totp');
      var base = { title: title, fav: at(r, 'favorite').trim() === '1', notes: at(r, 'notes'), urls: urls, apps: apps, custom: custom, tags: tags.length ? tags : undefined };
      if (backup.length) base.backup = { codes: backup, added: localDay(), source: 'import' };
      if (known) out.push(entry(type, title, assign(base, { fields: nonEmpty(fields) })));
      else {
        var rest = [at(r, 'fields'), user && 'username: ' + user, pass && 'password: ' + pass].filter(Boolean).join('\n');
        out.push(entry('note', title, assign(base, { notes: [base.notes, rest].filter(function (x) { return x.trim(); }).join('\n\n') })));
      }
    });
    return { ok: true, source: 'Vault', entries: out.filter(function (e) { return e && (e.title.trim() || Object.keys(e.fields).length || e.notes); }), tagsFrom: [], recycled: 0 };
  }

  /**
   * An export of another password manager → { ok: true, source, entries } | { ok: false, code: 'encrypted' | 'unknown'
   * | 'backup_codes' }. 1.8.0: 'backup_codes' — no export, but a file of backup codes (the backup code import takes it).
   */
  function parseImport(text) {
    if (typeof text !== 'string') return { ok: false, code: 'unknown' };
    var t = text.replace(/^\uFEFF/, '').trim();
    var r = t.charAt(0) === '{' ? bitwardenJson(t) : csv(t);
    if (!r.ok && r.code === 'unknown' && t.length <= MAX_BACKUP_TEXT && isBackupCodeText(t)) return { ok: false, code: 'backup_codes' };
    return r;
  }

  function importCounts(entries) {
    var n = function (f) { return entries.filter(f).length; };
    return {
      total: entries.length,
      logins: n(function (e) { return e.type === 'login'; }),
      withTotp: n(function (e) { return field(e, 'totp'); }),
      notes: n(function (e) { return e.type === 'note'; }),
      cards: n(function (e) { return e.type === 'card'; }),
      apikeys: n(function (e) { return e.type === 'apikey'; }),
    };
  }

  function dupKey(e) {
    var host = e.urls.length ? urlHost(e.urls[0]) : null;
    return [e.title.trim().toLowerCase(), entryUsername(e).trim().toLowerCase(), host ? siteOf(host) : ''].join('\n');
  }

  /** Is each found entry a duplicate (same title, user name and site) of one in `existing` or earlier in the list? */
  function duplicateFlags(found, existing) {
    var have = new Set(existing.map(dupKey));
    var seen = new Set();
    return found.map(function (e) {
      var k = dupKey(e);
      var dup = have.has(k) || seen.has(k);
      seen.add(k);
      return dup;
    });
  }

  /**
   * 1.7.0: the tags an import brings → { tags: [{ tag, count }] (stored order), tagged, untagged } for the preview.
   */
  function importTags(entries) {
    var index = tagIndex((entries || []).map(function (e) { return { tags: entryTags(e), vaultId: '' }; }));
    var tagged = (entries || []).filter(function (e) { return entryTags(e).length; }).length;
    return { tags: index.map(function (it) { return { tag: it.tag, count: it.count }; }), tagged: tagged, untagged: (entries || []).length - tagged };
  }

  /**
   * 1.7.0: the entries an import saves: o.keep false drops the tags it brought ("Als Tags übernehmen" off), o.extra
   * adds one tag to every entry ("Allen importierten Einträgen zusätzlich …"; it always fits — it is taken first).
   */
  function importWithTags(entries, o) {
    var x = o || {};
    var extra = cleanTag(x.extra);
    return (entries || []).map(function (e) {
      var d = clone(e);
      var tags = (extra ? [extra] : []).concat(x.keep === false ? [] : entryTags(e));
      d.tags = tags.length ? tags : undefined;
      return normalizeEntry(d);
    });
  }

  // ── export ───────────────────────────────────────────────

  var EXPORT_COLUMNS = ['vault', 'type', 'title', 'favorite', 'url', 'username', 'password', 'totp', 'notes', 'fields'];
  // columns kept exactly as they are: a password or 2FA key must stay usable (no formula escape)
  var EXPORT_VERBATIM = ['password', 'totp'];
  var FORMULA_START = /^[=+\-@\t\r]/;
  /**
   * A CSV cell, quoted. In the other columns a value a spreadsheet would run as a formula (starting with = + - @, a
   * tab or CR) gets a leading ' (CSV injection); this importer takes it off again (source "Vault").
   */
  function csvCell(v, column) {
    var s = str(v);
    if (EXPORT_VERBATIM.indexOf(column) < 0 && FORMULA_START.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  var unFormula = function (s) { return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s; };

  /**
   * Decrypted entries [{ data, vaultName }] → CSV text (UTF-8 with BOM, CRLF): one row per entry; a login's user
   * name, password, 2FA key and first web address in their own columns (other password managers and this
   * importer read them); 1.6.0: an API key's secret in `password` and its key id in `username` (client-core and
   * Android the same); everything else of the entry as "name: value" lines in `fields` — 1.7.0 the tags as the line
   * "tags: Bank, Finanzen" (after url: / app:, before the custom fields).
   */
  function exportCsv(list) {
    var lines = [EXPORT_COLUMNS.join(',')];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var d = x && x.data;
      if (!d) return;
      var api = d.type === 'apikey';
      var own = api ? ['keyId', 'secret'] : ['username', 'password', 'totp'];
      var rest = [];
      Object.keys(d.fields || {}).forEach(function (k) { if (own.indexOf(k) < 0) rest.push(k + ': ' + d.fields[k]); });
      (d.urls || []).slice(1).forEach(function (u) { rest.push('url: ' + u); });
      (d.apps || []).forEach(function (a) { rest.push('app: ' + a); });
      // 1.7.0: the tags as one line (a tag holds no comma); no column of its own, so older versions still know the file
      var tags = entryTags(d);
      if (tags.length) rest.push('tags: ' + tags.join(', '));
      // 1.8.0: the backup codes as one line, a used one with " ✓" (no column of its own either)
      var bk = backupCsvLine(d);
      if (bk) rest.push(bk);
      (d.custom || []).forEach(function (c) { rest.push((c.name || 'field') + ': ' + c.value); });
      lines.push([x.vaultName || '', d.type, d.title, d.fav ? '1' : '', (d.urls || [])[0] || '', field(d, api ? 'keyId' : 'username'), field(d, api ? 'secret' : 'password'), api ? '' : field(d, 'totp'), d.notes || '', rest.join('\n')]
        .map(function (v, i) { return csvCell(v, EXPORT_COLUMNS[i]); }).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  // ── backup codes (1.8.0) ─────────────────────────────────
  //
  // The one-time codes a service hands out when 2FA is set up, kept on a login or 2FA entry: the top-level key
  // `backup` = { codes: [{ c, used? }], added?, source? } — not in `fields` (those are strings only, and an unknown field
  // would show as a custom field). No key without codes (never { codes: [] }), so an entry without codes stays byte
  // for byte as before. The same rules in every client (client-core src/utils/vault.js, Android VaultBackupCodes.kt);
  // test/fixtures/backup-code-vectors.json holds the cases each of them checks:
  //   - a code: NFC; U+0000–U+001F, U+007F and "," → a blank; runs of JavaScript \s → one blank; trimmed; 1–64 code
  //     points (a longer one is dropped, never cut); kept as the original writes it (to compare with the printout);
  //   - the same code: without blanks and "-", toUpperCase() equal — the first stays, used when either one is;
  //   - at most 50 codes, in the order they came; `used` an ISO day ("2026-12-02") or missing — another value (a later
  //     version's) is kept as it is and counts as used; other keys of the object and of each code are kept;
  //   - a `backup` that is not { codes: [{ c: string, … }] } is kept exactly as it is and shown read-only.
  // Counted only after the unlock, on the device: the server never learns a code, a count or a service.

  var MAX_BACKUP_CODES = 50;
  var MAX_BACKUP_CHARS = 64;
  var MAX_BACKUP_TEXT = 65536;
  var BACKUP_TYPES = ['login', 'totp'];
  var BACKUP_SOURCES = ['file', 'pdf', 'paste', 'manual', 'note', 'import'];
  var BACKUP_LOW = 2;

  /** One code as every client stores it ('' when it is not a code: empty, or longer than 64 code points). */
  function cleanBackupCode(raw) {
    if (typeof raw !== 'string') return '';
    var s = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f,]/g, ' ').replace(/\s+/g, ' ').trim();
    return s && Array.from(s).length <= MAX_BACKUP_CHARS ? s : '';
  }

  /** The key two codes are the same by: the cleaned code without blanks and "-", upper case ("k7m2-qp9x" = "K7M2 QP9X"). */
  var backupKey = function (raw) { return cleanBackupCode(raw).replace(/[ -]/g, '').toUpperCase(); };
  var isBackupShape = function (b) { return isObj(b) && Array.isArray(b.codes) && b.codes.every(function (x) { return isObj(x) && typeof x.c === 'string'; }); };
  /** Can this version change an entry's backup codes? (none, or the shape above; anything else is a later format) */
  var backupEditable = function (d) { return !d || d.backup === undefined || isBackupShape(d.backup); };
  /** Does the entry's type have the section "Backup-Codes" (login, 2FA)? Other types keep the key, unshown. */
  var backupPlace = function (d) { return !!d && BACKUP_TYPES.indexOf(d.type) >= 0; };
  var usedOf = function (v) { return v === undefined || v === null || v === false || v === '' ? undefined : clone(v); };
  var isUsed = function (x) { return !!x && x.used !== undefined && x.used !== null && x.used !== false && x.used !== ''; };
  /** The earlier of two `used` values (ISO days compared as text; another value: the first one given wins). */
  function earlierUsed(a, b) {
    if (a === undefined) return b;
    if (b === undefined) return a;
    return typeof a === 'string' && typeof b === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a) && /^\d{4}-\d{2}-\d{2}$/.test(b) && b < a ? b : a;
  }

  /** A `backup` value → the object to store, or null when no code is left (then the entry has no key). */
  function normalizeBackup(b) {
    if (!isBackupShape(b)) return null;
    var codes = [];
    var byKey = new Map();
    b.codes.forEach(function (x) {
      var c = cleanBackupCode(x.c);
      var k = c.replace(/[ -]/g, '').toUpperCase();
      if (!k) return;
      var used = usedOf(x.used);
      var had = byKey.get(k);
      if (had) {
        var u = earlierUsed(had.used, used);
        if (u !== undefined) had.used = u;
        return;
      }
      if (codes.length >= MAX_BACKUP_CODES) return;
      var o = { c: c };
      if (used !== undefined) o.used = used;
      Object.keys(x).forEach(function (n) { if (n !== 'c' && n !== 'used' && x[n] !== undefined) o[n] = clone(x[n]); });
      byKey.set(k, o);
      codes.push(o);
    });
    if (!codes.length) return null;
    var out = { codes: codes };
    if (b.added !== undefined && b.added !== null && b.added !== '') out.added = clone(b.added);
    if (b.source !== undefined && b.source !== null && b.source !== '') out.source = clone(b.source);
    Object.keys(b).forEach(function (n) { if (['codes', 'added', 'source'].indexOf(n) < 0 && b[n] !== undefined) out[n] = clone(b[n]); });
    return out;
  }

  /**
   * The counts of an entry's codes → null (none, or a later format) or { total, left, used, single, state, added,
   * source, lastUsed }. state: 'empty' (none left), 'low' (2 or fewer left) or 'ok' — a single recovery code (total 1)
   * is never low.
   */
  function backupInfo(d) {
    if (!d || !isBackupShape(d.backup)) return null;
    var b = normalizeBackup(d.backup);
    if (!b) return null;
    var total = b.codes.length;
    var used = b.codes.filter(isUsed);
    var left = total - used.length;
    var last = used.map(function (x) { return x.used; }).filter(function (u) { return typeof u === 'string' && isoDay(u); }).sort().pop() || null;
    return {
      total: total, left: left, used: used.length, single: total === 1, state: backupState(total, left),
      added: typeof b.added === 'string' && isoDay(b.added) ? b.added : null, source: typeof b.source === 'string' ? b.source : null, lastUsed: last,
    };
  }

  /** 'empty' | 'low' | 'ok' of a count (the warning: 2 or fewer left yellow, none red; never for a single code). */
  function backupState(total, left) {
    if (!(total >= 2)) return 'ok';
    if (left <= 0) return 'empty';
    return left <= BACKUP_LOW ? 'low' : 'ok';
  }

  /** The summaries whose codes run out („Wenige Backup-Codes“): fewest left first, then by title. */
  function backupLowSummaries(list) {
    return (list || []).filter(function (e) { return !e.trashed && e.backupTotal != null && backupState(e.backupTotal, e.backupLeft) !== 'ok'; })
      .sort(function (a, b) { return a.backupLeft - b.backupLeft || str(a.title).localeCompare(str(b.title), 'de', { sensitivity: 'base' }); });
  }

  /** An entry with one code (by its key) marked used on `day` (null: open again) → its new data, or null (no such code). */
  function backupSetUsed(d, key, day) {
    if (!d || !isBackupShape(d.backup)) return null;
    var k = backupKey(key);
    var out = clone(d);
    var hit = false;
    out.backup.codes.forEach(function (x) {
      if (hit || backupKey(x.c) !== k) return;
      hit = true;
      if (day) x.used = day; else delete x.used;
    });
    return hit ? normalizeEntry(out) : null;
  }

  /**
   * A new set of codes for an entry (the import replaces the old set — it stays in the history): codes [{ c, used }]
   * (used: true → today, a day as it is), o.source / o.today → the entry's new data. No codes → the key goes.
   */
  function backupApply(d, codes, o) {
    var x = o || {};
    var day = x.today || localDay();
    var out = clone(d);
    var list = (Array.isArray(codes) ? codes : []).filter(isObj).map(function (c) {
      var r = { c: str(c.c) };
      if (c.used === true) r.used = day;
      else if (typeof c.used === 'string' && c.used) r.used = c.used;
      return r;
    });
    var b = normalizeBackup({ codes: list, added: day, source: BACKUP_SOURCES.indexOf(x.source) >= 0 ? x.source : undefined });
    if (b) out.backup = b; else delete out.backup;
    return normalizeEntry(out);
  }

  /** „Neuer Eintrag“ of the import: a login without a password, only with the codes. */
  function backupNewEntry(title, codes, o) {
    return backupApply({ v: 1, type: 'login', title: str(title).trim(), urls: [], apps: [], fields: {}, custom: [] }, codes, o);
  }

  // a stable text of a value (keys sorted) — two entries compared whatever order their keys came in
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function withoutUsed(d) {
    var x = clone(d);
    if (isBackupShape(x.backup)) x.backup.codes.forEach(function (c) { delete c.used; });
    return canon(x);
  }
  function usedByKey(d) {
    var m = new Map();
    if (d && isBackupShape(d.backup)) d.backup.codes.forEach(function (c) { m.set(backupKey(c.c), usedOf(c.used)); });
    return m;
  }

  /**
   * A save's conflict that differs only in which codes are used → the merged entry, else null (the normal conflict).
   * mine: what this device wanted to save, theirs: the server's newer version, base (optional): the version mine was
   * made from. Without base: theirs, each code used on the earliest day either side has (used wins). With base (a
   * three-way merge): when only the used marks differ between mine and theirs, or one side changed nothing but used
   * marks since base, the other side's entry with each code's mark taken from the side that changed it (mine first).
   */
  function backupMerge(mine, theirs, base) {
    var m = normalizeEntry(mine);
    var t = normalizeEntry(theirs);
    var b = base ? normalizeEntry(base) : null;
    if (!m || !t || (base && !b) || !backupEditable(m) || !backupEditable(t) || (b && !backupEditable(b))) return null;
    var sm = withoutUsed(m);
    var st = withoutUsed(t);
    var sb = b ? withoutUsed(b) : null;
    var result;
    if (sm === st) result = t;
    else if (b && sb === st) result = m;
    else if (b && sb === sm) result = t;
    else return null;
    var mu = usedByKey(m);
    var tu = usedByKey(t);
    var bu = b ? usedByKey(b) : null;
    var out = clone(result);
    if (isBackupShape(out.backup)) {
      out.backup.codes.forEach(function (c) {
        var k = backupKey(c.c);
        var u;
        if (bu) {
          var mv = mu.has(k) ? mu.get(k) : undefined;
          var bv = bu.has(k) ? bu.get(k) : undefined;
          u = mu.has(k) && canon(mv) !== canon(bv) ? mv : tu.has(k) ? tu.get(k) : mv;
        } else u = earlierUsed(tu.get(k), mu.get(k));
        if (u === undefined) delete c.used; else c.used = u;
      });
    }
    return normalizeEntry(out);
  }

  // ── reading codes out of a text ──────────────────────────
  //
  // parseBackupCodes(text, { fileName }) → { codes: [{ c, used, sure, n? }], shape, expected, service, account,
  // single, lines, ignored, error? } — the same steps in every client (test/fixtures/backup-code-vectors.json):
  //   1. at most 64 KB of text (decodeText reads a file's bytes: UTF-8, UTF-16 with BOM, else Windows-1252);
  //   2. NFKC; no-break / figure / narrow spaces → a blank, a tab → three; typographic dashes → "-"; CR LF / CR → LF;
  //   3. each line splits into columns at 3 or more blanks, at "," / ";" and before a list number in the line ("6. ");
  //   4. list marks at the start go ("1.", "1)", "-", "*", "•", "☐", "[ ]"); "[x]", "✓", "✔", "☑", "x " before, "~~…~~"
  //      around and "(used)" / "(verbraucht)" / "(benutzt)" / "(verwendet)" or "✓" after mark a code used;
  //   5. a candidate: 1–8 groups of letters / digits joined by one blank or "-", 6–32 of them without the joins, with a
  //      digit — or all one case with few vowels and no word of the stop list; an ISO date or a number after a line
  //      "Tel / Telefon / Phone / Support / Hotline / Fax" is none;
  //   6. its shape: the group lengths with their joins ("4+4", "5-5", "10") and its characters (digit, hex,
  //      lower-alnum, upper-alnum, mixed); the most frequent layout with 3 or more codes wins — its codes are sure
  //      (digits fit every class, hex fits lower-alnum, everything fits mixed), the others not ("sieht anders aus");
  //      no such layout: exactly one candidate of 20 or more characters is a single recovery code (sure), else all
  //      candidates are unsure; when every sure code has a distinct list number the codes are ordered by it (a PDF in
  //      two columns, read row by row, comes back as 1–10);
  //   7. the service from a head line ("Backup codes for …", "… backup codes", "Ihre Backup-Codes für …",
  //      "… Wiederherstellungscodes") or the file name (without "-backup-codes", "_recovery_codes", dates and numbers);
  //      the account from an e-mail address, "Konto: / Account: / User: …", "name@host" or a lone word in the head.
  // Nothing in here is sent anywhere.

  var BK_STOP = new Set(['backup', 'backups', 'codes', 'code', 'recovery', 'verification', 'account', 'konto', 'user', 'benutzer',
    'nutzer', 'username', 'einmal', 'verwenden', 'verwendet', 'your', 'ihre', 'deine', 'these', 'diese', 'keep', 'safe', 'page',
    'seite', 'from', 'with', 'mit', 'und', 'and', 'the', 'der', 'die', 'das', 'for', 'fuer', 'only', 'nur', 'once', 'sicher',
    'wiederherstellung', 'wiederherstellungscodes', 'printed', 'gedruckt', 'erstellt', 'created', 'generated', 'download']);
  var BK_PREFIX_RE = /^(?:(\d{1,2})[.):](?=\s|$)|[-*•·▪◦‣](?=\s|[A-Za-z0-9])|\[([ xX✓✔]?)\]|([☐☑✓✔])|([xX])(?=\s+[A-Za-z0-9]))\s*/;
  var BK_USED_AFTER_RE = /\((?:used|verbraucht|benutzt|verwendet)\)$/i;
  var BK_CANDIDATE_RE = /^[A-Za-z0-9]{2,32}(?:[ -][A-Za-z0-9]{2,12}){0,7}$/;
  var BK_ODD_RE = /^[A-Za-z0-9?]{2,32}(?:[ -][A-Za-z0-9?]{2,12}){0,7}$/;
  var BK_PHONE_CTX_RE = /\b(?:tel|telefon|phone|support|hotline|fax|mobil|mobile)\b/i;
  var BK_HEAD_RE = /(?:backup|recovery)[- ]?codes?|wiederherstellungs-?codes?/i;
  var BK_KNOWN = { '4+4 digit': 10, '5-5 hex': 16, '4-4 lower-alnum': 10, '10 upper-alnum': 10, '5-5-5-5-5 upper-alnum': 1 };
  var BK_CLASS_RANK = { digit: 0, hex: 1, 'lower-alnum': 2, 'upper-alnum': 2, mixed: 3 };

  /** A file's bytes → text: UTF-8 (BOM or valid), UTF-16 LE / BE with BOM, else Windows-1252. */
  function decodeText(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    var TD = root.TextDecoder;
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TD('utf-8').decode(b.subarray(3));
    if (b[0] === 0xff && b[1] === 0xfe) return new TD('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xfe && b[1] === 0xff) return new TD('utf-16be').decode(b.subarray(2));
    try { return new TD('utf-8', { fatal: true }).decode(b); } catch (e) { return new TD('windows-1252').decode(b); }
  }

  /** Step 2: the text every client reads codes from. */
  function backupText(text) {
    return str(text).replace(/^\uFEFF/, '').normalize('NFKC').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/\t/g, '   ')
      .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\r\n?/g, '\n');
  }

  /** The class of a code's characters. */
  function bkClass(a) {
    if (/^[0-9]+$/.test(a)) return 'digit';
    if (/^[0-9a-f]+$/.test(a)) return 'hex';
    if (/^[0-9a-z]+$/.test(a)) return 'lower-alnum';
    if (/^[0-9A-Z]+$/.test(a)) return 'upper-alnum';
    return 'mixed';
  }
  var bkFits = function (cls, dom) { return cls === dom || cls === 'digit' || (cls === 'hex' && dom === 'lower-alnum') || dom === 'mixed'; };
  /** "4+4", "5-5", "10" — the group lengths with their joins. */
  function bkLayout(code) {
    var out = '';
    var n = 0;
    for (var i = 0; i < code.length; i++) {
      var ch = code.charAt(i);
      if (ch === ' ' || ch === '-') { out += n + (ch === ' ' ? '+' : '-'); n = 0; } else n++;
    }
    return out + n;
  }

  /** One column of a line → { c, used, n } (a candidate) or null. */
  function bkSegment(seg, ctx) {
    var s = seg.trim();
    var used = false;
    var n = null;
    for (var g = 0; g < 3 && s; g++) {
      var m = BK_PREFIX_RE.exec(s);
      if (!m || !m[0]) break;
      if (m[1]) n = Number(m[1]);
      if ((m[2] && m[2] !== ' ') || (m[3] && m[3] !== '☐') || m[4]) used = true;
      s = s.slice(m[0].length);
    }
    // (no regex that backtracks over a run of blanks: trimmed by hand)
    var unstrike = function () { if (s.length > 4 && s.slice(0, 2) === '~~' && s.slice(-2) === '~~') { used = true; s = s.slice(2, -2).trim(); } };
    unstrike();
    var tail = s.charAt(s.length - 1);
    if (tail === '✓' || tail === '✔' || tail === '☑') { used = true; s = s.slice(0, -1).trim(); }
    if (BK_USED_AFTER_RE.test(s)) { used = true; s = s.replace(BK_USED_AFTER_RE, '').trim(); }
    unstrike();
    s = s.trim();
    // a code with one or two "?" (a copying or reading mistake) is shown as one that looks different, never chosen
    if (!BK_CANDIDATE_RE.test(s)) {
      var odd = BK_ODD_RE.test(s) && (s.match(/\?/g) || []).length <= 2 && /[0-9]/.test(s) && s.replace(/[ -]/g, '').length >= 6;
      return odd ? { c: cleanBackupCode(s), used: used, n: n, odd: true } : null;
    }
    var a = s.replace(/[ -]/g, '');
    if (a.length < 6 || a.length > 32) return null;
    if (!/[0-9]/.test(a)) {
      if (a !== a.toLowerCase() && a !== a.toUpperCase()) return null;
      var vowels = (a.match(/[aeiouyAEIOUY]/g) || []).length;
      if (vowels / a.length > 0.25) return null;
      if (s.split(/[ -]/).some(function (w) { return BK_STOP.has(w.toLowerCase()); })) return null;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    if (/^0\d[\d ]{6,}$/.test(s) && ctx && BK_PHONE_CTX_RE.test(ctx)) return null;
    return { c: cleanBackupCode(s), used: used, n: n };
  }

  /** A line → its columns (step 3). */
  function bkColumns(line) {
    var out = [];
    line.split(/ {3,}|[,;]/).forEach(function (part) {
      // a list number inside the part ("1. 1047 2291 6. 6219 0458") starts a new column
      var cur = [];
      part.split(' ').filter(Boolean).forEach(function (w, i, all) {
        if (cur.length && /^\d{1,2}[.)]$/.test(w) && i + 1 < all.length) { out.push(cur.join(' ')); cur = []; }
        cur.push(w);
      });
      if (cur.length) out.push(cur.join(' '));
    });
    return out;
  }

  /** Step 6 over candidates [{ c, used, n, line }] (file order) → { codes, shape, single }. */
  function bkAnalyze(cands) {
    var seen = new Map();
    var list = [];
    cands.forEach(function (x) {
      var k = x.c.replace(/[ -]/g, '').toUpperCase();
      var had = seen.get(k);
      if (had) { if (x.used) had.used = true; return; }
      var layout = bkLayout(x.c);
      var o = { c: x.c, used: x.used, n: x.n, line: x.line, layout: layout, glen: layout.replace(/[+-]/g, '.'), cls: bkClass(x.c.replace(/[ -]/g, '')), len: k.length, sure: false, odd: !!x.odd };
      seen.set(k, o);
      list.push(o);
    });
    var byLayout = new Map();
    // the group lengths decide ("1047 2291" and "7741-9023" are alike); the join most of them use names the shape
    list.forEach(function (x) { if (!x.odd) byLayout.set(x.glen, (byLayout.get(x.glen) || 0) + 1); });
    var best = null;
    byLayout.forEach(function (n, l) { if (!best || n > byLayout.get(best)) best = l; });
    var shape = null;
    var single = false;
    if (best && byLayout.get(best) >= 3) {
      var cls = {};
      list.forEach(function (x) { if (x.glen === best && !x.odd) cls[x.cls] = (cls[x.cls] || 0) + 1; });
      var dom = Object.keys(cls).sort(function (a, b) { return cls[b] - cls[a] || BK_CLASS_RANK[b] - BK_CLASS_RANK[a]; })[0];
      var fit = list.filter(function (x) { return x.glen === best && !x.odd && bkFits(x.cls, dom); });
      if (fit.length >= 3) {
        var joins = new Map();
        fit.forEach(function (x) { x.sure = true; joins.set(x.layout, (joins.get(x.layout) || 0) + 1); });
        var layout = fit[0].layout;
        joins.forEach(function (n, l) { if (n > joins.get(layout)) layout = l; });
        shape = { key: layout + ' ' + dom, layout: layout, cls: dom, count: fit.length };
      }
    }
    if (!shape) {
      var long = list.filter(function (x) { return x.len >= 20 && !x.odd; });
      if (long.length === 1) {
        long[0].sure = true;
        single = true;
        shape = { key: long[0].layout + ' ' + long[0].cls, layout: long[0].layout, cls: long[0].cls, count: 1 };
      }
    }
    var sure = list.filter(function (x) { return x.sure; });
    var nums = sure.map(function (x) { return x.n; });
    if (sure.length >= 2 && nums.every(function (v) { return v != null; }) && new Set(nums).size === nums.length) {
      var at = new Map(list.map(function (x, i) { return [x, i]; }));
      list.sort(function (a, b) {
        var na = a.sure ? a.n : Infinity;
        var nb = b.sure ? b.n : Infinity;
        return na - nb || at.get(a) - at.get(b);
      });
    }
    return { list: list, shape: shape, single: single };
  }

  /** s without the given characters at both ends (no regex that backtracks over a run of them). */
  function trimChars(s, chars) {
    var a = 0;
    var b = s.length;
    while (a < b && chars.indexOf(s.charAt(a)) >= 0) a++;
    while (b > a && chars.indexOf(s.charAt(b - 1)) >= 0) b--;
    return s.slice(a, b);
  }

  var titleCase = function (s) {
    return s === s.toLowerCase() || s === s.toUpperCase()
      ? s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, function (_, a, b) { return a + b.toUpperCase(); }) : s;
  };
  var BK_GENERIC_NAME = /^(?:download|downloads|file|datei|dokument|document|scan|export|unbenannt|untitled|text|neu|new|codes?|backup|recovery|keys?|liste|list|notes?|notizen?)$/i;

  /** The service a file name suggests ("beispiel-cloud-backup-codes.txt" → "Beispiel-Cloud"), else ''. */
  function backupServiceFromFile(name) {
    var s = str(name).split(/[\\/]/).pop().replace(/\.[A-Za-z0-9]{1,5}$/, '');
    s = s.replace(/\(\d+\)/g, ' ')
      .replace(/\d{4}-\d{2}-\d{2}(?:[ T_-]?\d{2}[-.:]?\d{2}(?:[-.:]?\d{2})?)?/g, ' ')
      .replace(/\d{1,2}\.\d{1,2}\.\d{2,4}/g, ' ')
      .replace(/(?:^|[-_ .])(?:backup|recovery|wiederherstellungs?|verification|2fa)(?:[-_ ]?(?:codes?|keys?|schl(?:ü|ue)ssel))?(?=$|[-_ .])/gi, ' ')
      .replace(/(?:^|[-_ .])(?:codes?)(?=$|[-_ .])/gi, ' ')
      .replace(/(?:^|[-_ .])\d+(?=$|[-_ .])/g, ' ')
      .replace(/[\s_.]+/g, ' ').replace(/ ?- ?/g, '-');
    s = trimChars(s, ' -');
    if (!s || s.length < 2 || s.length > 40 || BK_GENERIC_NAME.test(s) || !/\p{L}/u.test(s)) return '';
    return titleCase(s);
  }

  /** What a head line names: { service } or { account } or null. */
  function bkHeadName(x) {
    var v = x.split(/[.!?,;:(]/)[0].replace(/[„“”"'‚‘’«»]/g, '').trim();
    var acc = /^(?:account|konto|user|benutzer|nutzer)(?: *: *| +)([^\s:]+)/i.exec(v);
    if (acc) return { account: acc[1] };
    if (v.indexOf('@') >= 0) return { account: v.split('@')[0].split(/\s+/).pop() };
    var words = v.split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 4 || v.length > 40 || words.every(function (w) { return BK_STOP.has(w.toLowerCase()); })) return null;
    return { service: titleCase(v) };
  }

  /** Step 7 over the normalised lines, the index of the first code line and the file name → { service, from, account }. */
  function bkNames(lines, first, fileName) {
    var head = lines.slice(0, first < 0 ? Math.min(lines.length, 12) : first).map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 12);
    var service = '';
    var from = null;
    var account = '';
    head.forEach(function (l) {
      if (l.length > 200) return;
      var line = trimChars(l, '-*•#= ');
      var m = /(?:backup|recovery|wiederherstellungs|verification)[- ]?codes?\s+(?:for|für|fuer|von)\s+(.+)$/i.exec(line)
        || /^(.+?)\s*[-:]?\s+(?:backup|recovery|verification)[- ]?codes?\s*:?$/i.exec(line)
        || /^(.+?)\s*[-:]?\s+wiederherstellungs-?codes?\s*:?$/i.exec(line);
      if (!m) return;
      var r = bkHeadName(m[1]);
      if (r && r.service && !service) { service = r.service; from = 'head'; }
      if (r && r.account && !account) account = r.account;
    });
    var text = lines.join('\n');
    var mail = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,8}/.exec(text);
    if (mail && !account) account = mail[0];
    var named = /\b(?:account|konto|user|benutzer(?:name)?|username|nutzer)\b(?: *: *| +)([^\s,;:]{1,64})/i.exec(head.join('\n'));
    var namedValue = named ? trimChars(named[1], '.!?') : '';
    if (!account && namedValue && !BK_STOP.has(namedValue.toLowerCase())) account = namedValue;
    var local = /(?:^|\s)([A-Za-z0-9._-]{1,64})@[A-Za-z0-9-]{1,63}\b(?!\.)/.exec(text);
    if (!account && local) account = local[1];
    if (!account) {
      head.some(function (l) {
        if (!/^[a-z0-9][a-z0-9._+-]{2,63}$/.test(l) || !/[a-z]/.test(l) || BK_STOP.has(l)) return false;
        if (service && fold(l) === fold(service)) return false;
        account = l;
        return true;
      });
    }
    if (!service) {
      service = backupServiceFromFile(fileName);
      if (service) from = 'file';
    }
    return { service: service, from: from, account: account };
  }

  function bkEmpty(error) {
    return { codes: [], shape: null, expected: null, service: '', serviceFrom: null, account: '', single: false, lines: [], ignored: 0, error: error || null };
  }

  /** A text (a file's, a paste, a PDF's lines) → the codes in it, see above. */
  function parseBackupCodes(text, o) {
    var x = o || {};
    if (typeof text !== 'string') return bkEmpty(null);
    if (text.length > MAX_BACKUP_TEXT) return bkEmpty('too_large');
    var lines = backupText(text).split('\n').slice(0, 4000);
    var cands = [];
    var perLine = lines.map(function () { return []; });
    var prev = '';
    lines.forEach(function (line, i) {
      var ctx = prev + '\n' + line;
      bkColumns(line).forEach(function (seg) {
        var c = bkSegment(seg, ctx);
        if (!c) return;
        c.line = i;
        cands.push(c);
        perLine[i].push(c);
      });
      if (line.trim()) prev = line;
    });
    var r = bkAnalyze(cands);
    var byCode = new Map(r.list.map(function (c) { return [c.c.replace(/[ -]/g, '').toUpperCase(), c]; }));
    var firstSure = -1;
    r.list.forEach(function (c) { if (c.sure && (firstSure < 0 || c.line < firstSure)) firstSure = c.line; });
    var firstAny = cands.length ? cands[0].line : -1;
    var names = bkNames(lines, firstSure >= 0 ? firstSure : firstAny, x.fileName);
    var ignored = 0;
    var shown = lines.map(function (line, i) {
      if (!line.trim()) return { t: line, k: 'empty' };
      var cs = perLine[i].map(function (c) { return byCode.get(c.c.replace(/[ -]/g, '').toUpperCase()); });
      if (cs.some(function (c) { return c && c.sure; })) return { t: line, k: 'code' };
      if (cs.length) return { t: line, k: 'unsure' };
      ignored++;
      return { t: line, k: 'ignored' };
    });
    var codes = r.list.slice(0, MAX_BACKUP_CODES).map(function (c) {
      var out = { c: c.c, used: c.used, sure: c.sure };
      if (c.n != null) out.n = c.n;
      return out;
    });
    return {
      codes: codes, shape: r.shape, expected: r.shape && Object.prototype.hasOwnProperty.call(BK_KNOWN, r.shape.key) ? BK_KNOWN[r.shape.key] : null,
      service: names.service, serviceFrom: names.from, account: names.account, single: r.single, lines: shown, ignored: ignored,
      error: r.list.length > MAX_BACKUP_CODES ? 'too_many' : null,
    };
  }

  /** Is a text (an import that is no password manager's export) a file of backup codes? 3 sure codes, or one recovery code. */
  function isBackupCodeText(text) {
    var r = parseBackupCodes(text);
    return r.single || r.codes.filter(function (c) { return c.sure; }).length >= 3;
  }

  /**
   * The text items of a PDF → lines of text for parseBackupCodes. Items: [{ str, x, y, w, h, page }] in PDF user space
   * (x to the right, y up — pdf.js: x = transform[4], y = transform[5], w = width, h = height), page from 1. Items of
   * one page whose baselines are within 0.4 of their height form a line, ordered by x; a gap of 1.5 heights or more
   * between two of them becomes three blanks (a new column for the parser), a smaller one of 0.15 heights a blank.
   * Pages are separated by an empty line. Every client builds the same lines (backup-code-vectors.json "pdfText").
   */
  function pdfText(items) {
    var list = (Array.isArray(items) ? items : []).filter(function (it) {
      return isObj(it) && typeof it.str === 'string' && it.str.trim() !== '' && Number.isFinite(it.x) && Number.isFinite(it.y);
    }).map(function (it, i) {
      var hh = Number.isFinite(it.h) && it.h > 0 ? it.h : 10;
      return { s: it.str, x: it.x, y: it.y, w: Number.isFinite(it.w) && it.w > 0 ? it.w : it.str.length * hh * 0.5, h: hh, p: Number.isSafeInteger(it.page) ? it.page : 1, i: i };
    });
    list.sort(function (a, b) { return a.p - b.p || b.y - a.y || a.x - b.x || a.i - b.i; });
    var pages = [];
    var lines = [];
    var page = null;
    list.forEach(function (it) {
      if (it.p !== page) { page = it.p; lines = []; pages.push(lines); }
      var last = lines[lines.length - 1];
      if (last && Math.abs(last.y - it.y) <= 0.4 * Math.max(last.h, it.h)) { last.items.push(it); last.h = Math.max(last.h, it.h); }
      else lines.push({ y: it.y, h: it.h, items: [it] });
    });
    return pages.map(function (ls) {
      return ls.map(function (l) {
        var row = l.items.slice().sort(function (a, b) { return a.x - b.x || a.i - b.i; });
        var out = '';
        var end = null;
        row.forEach(function (it) {
          if (end !== null) {
            var gap = it.x - end;
            var unit = Math.max(it.h, 1);
            if (gap >= 1.5 * unit) out = out.trimEnd() + '   ';
            else if (gap >= 0.15 * unit && !/ $/.test(out) && !/^ /.test(it.s)) out += ' ';
          }
          out += it.s;
          end = Math.max(end === null ? -Infinity : end, it.x + it.w);
        });
        return out.trimEnd();
      }).join('\n');
    }).join('\n\n');
  }

  /** A block of codes under a heading ("Backup-Codes:", "Recovery codes") in a note → { codes, lines, heading } or null (≥ 3 sure codes). */
  function noteBackupCodes(notes) {
    if (typeof notes !== 'string' || !notes) return null;
    var lines = notes.split(/\r?\n/).slice(0, 2000);
    for (var i = 0; i < lines.length; i++) {
      if (!BK_HEAD_RE.test(lines[i]) || lines[i].length > 200) continue;
      var cands = [];
      var used = [i];
      var colon = lines[i].indexOf(':');
      if (colon >= 0) {
        bkColumns(backupText(lines[i].slice(colon + 1))).forEach(function (seg) { var c = bkSegment(seg, ''); if (c) { c.line = i; cands.push(c); } });
      }
      var started = cands.length > 0;
      for (var j = i + 1; j < lines.length; j++) {
        var line = backupText(lines[j]);
        if (!line.trim()) { if (started) break; used.push(j); continue; }
        var found = [];
        bkColumns(line).forEach(function (seg) { var c = bkSegment(seg, ''); if (c) { c.line = j; found.push(c); } });
        if (!found.length) break;
        started = true;
        cands = cands.concat(found);
        used.push(j);
      }
      var r = bkAnalyze(cands);
      var sure = r.list.filter(function (c) { return c.sure; });
      if (sure.length >= 3 && !r.single) {
        // trailing blank lines are not the block's
        while (used.length && !lines[used[used.length - 1]].trim()) used.pop();
        return { codes: sure.slice(0, MAX_BACKUP_CODES).map(function (c) { return { c: c.c, used: c.used }; }), lines: used, heading: i };
      }
    }
    return null;
  }

  /**
   * Codes an entry keeps elsewhere („In der Notiz stehen 10 Backup-Codes – übernehmen?“): a block in its note, else a
   * custom field named like "Backup Codes" / "Recovery Codes" / "Wiederherstellungscodes" → { from: 'note' | 'custom',
   * codes, lines (note) | index, name (custom) } or null. Not when the entry already holds every one of them.
   */
  function backupOffer(d) {
    if (!backupPlace(d) || !backupEditable(d)) return null;
    var have = new Set((isBackupShape(d.backup) ? d.backup.codes : []).map(function (x) { return backupKey(x.c); }));
    var fresh = function (codes) { return codes.some(function (c) { return !have.has(backupKey(c.c)); }); };
    var n = noteBackupCodes(d.notes);
    if (n && fresh(n.codes)) return { from: 'note', codes: n.codes, lines: n.lines };
    var custom = Array.isArray(d.custom) ? d.custom : [];
    for (var i = 0; i < custom.length; i++) {
      var c = custom[i];
      if (!isObj(c) || !BK_HEAD_RE.test(str(c.name))) continue;
      var r = parseBackupCodes(str(c.value));
      var codes = r.codes.filter(function (x) { return x.sure; }).map(function (x) { return { c: x.c, used: x.used }; });
      if ((codes.length >= 3 || r.single) && fresh(codes)) return { from: 'custom', codes: codes, index: i, name: str(c.name) };
    }
    return null;
  }

  /** The codes of an offer into the entry's `backup` (replacing a set it had); o.remove: the note lines / the field go. */
  function backupTakeOver(d, offer, o) {
    var x = o || {};
    if (!d || !offer) return null;
    var out = clone(d);
    if (x.remove !== false) {
      if (offer.from === 'note') { var rest = noteWithout(out.notes, offer.lines); if (rest) out.notes = rest; else delete out.notes; }
      else if (offer.from === 'custom' && Array.isArray(out.custom)) out.custom.splice(offer.index, 1);
    }
    return backupApply(out, offer.codes, { today: x.today, source: x.source || 'note' });
  }

  /** 1.8.0: how many entries of an import hold backup codes in a note or a custom field. */
  function importBackupCount(entries) { return (entries || []).filter(function (e) { return !!backupOffer(e); }).length; }

  /** 1.8.0: the entries an import saves with „Backup-Codes übernehmen“ (on: the codes move into `backup`). */
  function importWithBackup(entries, o) {
    var x = o || {};
    return (entries || []).map(function (e) {
      if (x.take === false) return e;
      var offer = backupOffer(e);
      return offer ? backupTakeOver(e, offer, { remove: true, today: x.today, source: 'import' }) : e;
    });
  }

  /**
   * „Speichern in“: the writable login / 2FA entries that fit what the file names → { best: id | null, ranked: [{ id,
   * score, why }] }. Title equal to the service (folded: case, umlauts and joins ignored) +3, contains it +2; a web
   * address's host contains it +2; an app package +1; the user name equal to the account +3 (its part before "@" +2).
   * Only summaries not in the trash, of o.writable vaults (when given). best: the one top score of 3 or more — not by
   * the user name alone when a service is known.
   */
  function backupTarget(summaries, q, o) {
    var x = o || {};
    var writable = Array.isArray(x.writable) ? new Set(x.writable) : null;
    var compact = function (s) { return fold(s).replace(/[^\p{L}\p{N}]/gu, ''); };
    var svc = compact(q && q.service);
    var acc = fold(q && q.account).trim();
    var local = function (s) { return s.split('@')[0]; };
    var ranked = [];
    (summaries || []).forEach(function (e) {
      if (!e || e.trashed || BACKUP_TYPES.indexOf(e.type) < 0) return;
      if (writable && !writable.has(e.vaultId)) return;
      var score = 0;
      var why = [];
      var t = compact(e.title);
      if (svc && t) {
        if (t === svc) { score += 3; why.push('title'); }
        else if (t.indexOf(svc) >= 0 || (t.length >= 4 && svc.indexOf(t) >= 0)) { score += 2; why.push('title'); }
      }
      if (svc.length >= 3 && (e.urls || []).some(function (u) { var hst = urlHost(u); return !!hst && compact(hst).indexOf(svc) >= 0; })) { score += 2; why.push('url'); }
      if (svc.length >= 3 && (e.apps || []).some(function (a) { return compact(a).indexOf(svc) >= 0; })) { score += 1; why.push('app'); }
      var user = fold(e.username).trim();
      if (acc && user) {
        if (user === acc) { score += 3; why.push('user'); }
        else if (local(user) && local(user) === local(acc)) { score += 2; why.push('user'); }
      }
      if (score > 0) ranked.push({ id: e.id, score: score, why: why, title: str(e.title) });
    });
    ranked.sort(function (a, b) { return b.score - a.score || a.title.localeCompare(b.title, 'de', { sensitivity: 'base' }); });
    // the user name alone (people use the same one everywhere) never picks an entry for a service that names itself
    var top = ranked[0];
    var named = top && (!svc || top.why.some(function (w) { return w !== 'user'; }));
    var best = top && named && top.score >= 3 && !(ranked[1] && ranked[1].score === top.score) ? top.id : null;
    return { best: best, ranked: ranked.slice(0, x.limit || 5).map(function (r) { return { id: r.id, score: r.score, why: r.why }; }) };
  }

  /** The line `backup: 1047 2291 ✓, 3385 6102` of Vault's own CSV ('' without codes). */
  function backupCsvLine(d) {
    if (!d || !isBackupShape(d.backup)) return '';
    var b = normalizeBackup(d.backup);
    return b ? 'backup: ' + b.codes.map(function (x) { return x.c + (isUsed(x) ? ' ✓' : ''); }).join(', ') : '';
  }

  /** The value of that line → codes [{ c, used: day }] (a "✓" → used today: the day is not in the file). */
  function backupFromCsv(value, today) {
    var day = today || localDay();
    return str(value).split(',').map(function (s) {
      var t = s.trim();
      var used = t.charAt(t.length - 1) === '✓';
      return { c: used ? t.slice(0, -1).trim() : t, used: used ? day : undefined };
    }).filter(function (x) { return x.c; });
  }

  // ── Wi-Fi QR code ────────────────────────────────────────

  var wifiEsc = function (s) { return str(s).replace(/([\\;,:"])/g, '\\$1'); };

  /**
   * The Wi-Fi of an entry as a QR code and a share (1.4.0) need it → { ssid, security: 'WPA'|'WEP'|'SAE'|'nopass',
   * password ('' for nopass), hidden } or null without a network name. The same rules in every app: no password or
   * security none/offen/open/keine → nopass; WEP → WEP; WPA3/SAE without WPA2 → SAE; else WPA. hidden: the field
   * `hidden` is true/1/ja/yes.
   */
  function wifiOf(d) {
    var ssid = field(d, 'ssid');
    if (!ssid) return null;
    var pw = field(d, 'password');
    var sec = field(d, 'security').toUpperCase();
    var t = !pw || /^(NONE|OFFEN|OPEN|KEINE)$/.test(sec) ? 'nopass' : /WEP/.test(sec) ? 'WEP' : /SAE|WPA3/.test(sec) && !/WPA2/.test(sec) ? 'SAE' : 'WPA';
    return { ssid: ssid, security: t, password: t === 'nopass' ? '' : pw, hidden: /^(true|1|ja|yes)$/i.test(field(d, 'hidden').trim()) };
  }

  /** Is a check field (1.4.1: the Wi-Fi's `hidden`) on? true / 1 / ja / yes — the rule of wifiOf. */
  function fieldOn(v) { return /^(true|1|ja|yes)$/i.test(str(v).trim()); }

  /** WIFI:T:<type>;S:<ssid>;P:<password>;H:true;; of { ssid, security, password, hidden } (\ ; , : " escaped). */
  function wifiText(w) {
    return 'WIFI:T:' + w.security + ';S:' + wifiEsc(w.ssid) + ';' + (w.security === 'nopass' ? '' : 'P:' + wifiEsc(w.password) + ';') + (w.hidden ? 'H:true;' : '') + ';';
  }

  /** The text of a Wi-Fi QR code (WIFI:T:WPA;S:…;P:…;;) or null without a network name. */
  function wifiQrText(d) {
    var w = wifiOf(d);
    return w ? wifiText(w) : null;
  }

  /** Does a running share (GET wifi-shares) still show what the entry holds? */
  function wifiSame(d, share) {
    var w = wifiOf(d);
    return !!(w && share && w.ssid === share.ssid && w.security === share.security && w.password === (share.password || '') && w.hidden === !!share.hidden);
  }

  /** GET wifi-shares → { shares: [{ id, itemId, target, ssid, security, password, hidden, expiresAt, canEnd, … }], targets } or null. */
  function parseShares(raw) {
    if (!raw || !Array.isArray(raw.shares)) return null;
    var list = raw.shares.filter(function (x) {
      return x && typeof x.id === 'string' && typeof x.itemId === 'string' && (x.target === 'wall' || x.target === 'portal') && typeof x.ssid === 'string';
    }).map(function (x) {
      return {
        id: x.id, itemId: x.itemId, vaultId: str(x.vaultId), target: x.target, ssid: x.ssid, security: str(x.security), password: str(x.password),
        hidden: x.hidden === true, expiresAt: typeof x.expiresAt === 'string' ? x.expiresAt : null, canEnd: x.canEnd === true,
        createdBy: x.createdBy && typeof x.createdBy.name === 'string' ? x.createdBy.name : '',
      };
    });
    var t = raw.targets || {};
    return { shares: list, targets: { wall: t.wall === true, portal: t.portal !== false } };
  }

  /** Time left of a share: { key, params } for the texts share.left_* (null: until it is ended; 'gone' when over). */
  function shareLeft(expiresAt, now) {
    if (!expiresAt) return null;
    var ms = Date.parse(expiresAt) - (now == null ? Date.now() : now);
    if (!(ms > 0)) return { key: 'gone' };
    var s = Math.floor(ms / 1000);
    if (s < 3600) return { key: 'mm', params: { time: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') } };
    if (s < 2 * 86400) return { key: 'hours', params: { n: Math.ceil(s / 3600) } };
    return { key: 'days', params: { n: Math.ceil(s / 86400) } };
  }

  /** The QR modules of a text (ui/vendor/noble.js: uqr, Nayuki's encoder) → { size, data: boolean[][] } or null. */
  function qrMatrix(text) {
    try {
      var q = root.VaultNoble.qrEncode(text, { ecc: 'M', border: 0 });
      return { size: q.size, data: q.data };
    } catch (e) {
      return null;
    }
  }

  // ── page helpers ─────────────────────────────────────────

  /** First letter or digit of a title, upper case ('#' without one). */
  function letter(title) {
    var m = /[\p{L}\p{N}]/u.exec(str(title));
    return m ? m[0].toLocaleUpperCase('de-DE') : '#';
  }

  /** One of five tones by title (Java's String.hashCode, like the apps). */
  function tone(title) {
    var s = str(title).toLowerCase();
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return ((h % 5) + 5) % 5;
  }

  var fold = function (s) { return str(s).toLocaleLowerCase('de-DE').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };

  /**
   * Does a summary match the search (every word in title, sub line, user name, host or a web address; 1.6.0 an API
   * key's service, variable name and environment too — never its secret; 1.7.0 its tags)?
   */
  function matches(e, query) {
    var words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var hay = fold([e.title, e.subtitle, e.username, e.host, e.service, e.envName, e.environment].concat(e.urls || [], e.tags || []).join('\n'));
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }

  var FILTERS = ['all', 'favorites', 'trash', 'expiring', 'backup_low'];

  /** 1.7.0: does a summary pass the tag filter ({ tag: a tag (any spelling) } or { untagged: true }; neither: all)? */
  function tagMatch(e, f) {
    if (f && f.untagged) return !(e.tags || []).length;
    var key = f && f.tag ? tagKey(cleanTag(f.tag)) : '';
    return !key || hasTagKey(e.tags, key);
  }

  /**
   * The middle list: { vaultId | 'all' | 'favorites' | 'trash' | 'expiring', query, now } over summaries → sections
   * [{ key: 'favorites' | 'all' | 'trash' | 'expiring' | 'backup_low', items }]; favourites first (no search, all or
   * one vault). 1.8.0 'backup_low' („Wenige Backup-Codes“): 2 or fewer codes left, none first.
   * 1.6.0 'expiring' ("Läuft bald ab"): API keys whose reminder is due, by their day. 1.7.0: `tag` / `untagged` too
   * (always AND); with a tag chosen the favourites section goes, as with a search.
   */
  function listSections(summaries, filter) {
    var f = filter || {};
    var q = str(f.query).trim();
    var tagged = !!(f.untagged || (f.tag && cleanTag(f.tag)));
    if (f.vaultId === 'expiring') return [{ key: 'expiring', items: dueSummaries(summaries, f.now).filter(function (e) { return matches(e, q) && tagMatch(e, f); }) }];
    // 1.8.0: „Wenige Backup-Codes“ — 2 or fewer left, none first
    if (f.vaultId === 'backup_low') return [{ key: 'backup_low', items: backupLowSummaries(summaries).filter(function (e) { return matches(e, q) && tagMatch(e, f); }) }];
    var trash = f.vaultId === 'trash';
    var list = summaries.filter(function (e) {
      if (e.trashed !== trash) return false;
      if (f.vaultId === 'favorites' && !e.fav) return false;
      if (f.vaultId && FILTERS.indexOf(f.vaultId) < 0 && e.vaultId !== f.vaultId) return false;
      return matches(e, q) && tagMatch(e, f);
    });
    if (trash) return [{ key: 'trash', items: list }];
    if (f.vaultId === 'favorites') return [{ key: 'favorites', items: list }];
    var favs = list.filter(function (e) { return e.fav; });
    if (!favs.length || q || tagged) return [{ key: 'all', items: list }];
    return [{ key: 'favorites', items: favs }, { key: 'all', items: list }];
  }

  /** Masked text of a secret: dots (8–14). A card number: •••• 1234. */
  var mask = function (value) { return '•'.repeat(Math.min(Math.max(str(value).length, 8), 14)); };
  function maskedNumber(value) {
    var n = str(value).replace(/\D/g, '');
    return n.length >= 4 ? '•••• ' + n.slice(-4) : mask(value);
  }

  /** A new entry's draft. 1.6.0: an API key gets its preset (template) and "Erstellt am" = today. */
  function emptyDraft(type, vaultId, o) {
    var x = o || {};
    var tp = TYPES.indexOf(type) >= 0 ? type : 'login';
    var fields = {};
    if (tp === 'apikey') {
      fields.preset = APIKEY_PRESETS.indexOf(x.preset) >= 0 ? x.preset : 'generic';
      fields.created = x.today || localDay();
    }
    return { id: null, vaultId: vaultId || null, type: tp, title: '', fav: false, notes: '', urls: tp === 'login' ? [''] : [], match: null, apps: [], fields: fields, custom: [], tags: [], extra: {} };
  }

  /**
   * A decrypted entry ({ id, vaultId, data }) → draft (unknown keys kept in `extra`). 1.7.0: `tags` in the editor's
   * order; tags of a later format stay as they are in `tagsRaw` (shown, not edited).
   */
  function draftFrom(e) {
    var d = (e && e.data) || {};
    var extra = {};
    Object.keys(d).forEach(function (k) { if (!ENTRY_KNOWN.has(k)) extra[k] = d[k]; });
    var type = TYPES.indexOf(d.type) >= 0 ? d.type : 'login';
    var urls = Array.isArray(d.urls) ? d.urls.map(str) : [];
    var fields = {};
    if (isObj(d.fields)) Object.keys(d.fields).forEach(function (k) { fields[k] = str(d.fields[k]); });
    return {
      id: e && e.id ? e.id : null, vaultId: e && e.vaultId ? e.vaultId : null, type: type, title: str(d.title), fav: d.fav === true,
      notes: str(d.notes), urls: type === 'login' && !urls.length ? [''] : urls,
      match: d.match === undefined || d.match === null || d.match === 'domain' ? null : clone(d.match), apps: Array.isArray(d.apps) ? d.apps.map(str) : [],
      fields: fields,
      custom: Array.isArray(d.custom) ? d.custom.filter(isObj).map(function (c) { return { name: str(c.name), value: str(c.value), secret: c.secret === true }; }) : [],
      tags: tagsEditable(d) ? entryTags(d) : [],
      tagsRaw: tagsEditable(d) ? undefined : clone(d.tags),
      // 1.8.0: the backup codes go through the form unchanged (they are changed in the detail and the import)
      backup: d.backup === undefined ? undefined : clone(d.backup),
      extra: extra,
    };
  }

  /** Draft → entry JSON v1 (fields of other types stay; empty values and rows go). */
  function draftToData(draft) {
    var d = draft || emptyDraft('login');
    var out = {};
    Object.keys(d.extra || {}).forEach(function (k) { Object.defineProperty(out, k, { value: d.extra[k], enumerable: true, writable: true, configurable: true }); });
    out.v = 1;
    out.type = d.type;
    out.title = str(d.title).trim();
    if (d.fav) out.fav = true;
    if (str(d.notes).trim()) out.notes = str(d.notes);
    out.urls = (d.urls || []).map(function (u) { return str(u).trim(); }).filter(Boolean);
    if (d.match !== undefined && d.match !== null && d.match !== 'domain') out.match = d.match;
    out.apps = (d.apps || []).map(function (u) { return str(u).trim(); }).filter(Boolean);
    var fields = {};
    Object.keys(d.fields || {}).forEach(function (k) {
      var val = str(d.fields[k]);
      if (val.trim() !== '') fields[k] = k === 'totp' ? val.trim() : val;
    });
    if (d.type === 'apikey') {
      // ISO days only; a variable name without blanks; no reminder setting without a day
      ['expires', 'created', 'rotated'].forEach(function (k) { if (fields[k]) { var day = isoDay(fields[k]); if (day) fields[k] = day; else delete fields[k]; } });
      if (fields.envName) fields.envName = fields.envName.trim();
      if (fields.service) fields.service = fields.service.trim();
      if (fields.keyId) fields.keyId = fields.keyId.trim();
      if (!fields.expires) delete fields.remind;
    }
    out.fields = fields;
    out.custom = (d.custom || []).map(function (c) { return { name: str(c.name).trim(), value: str(c.value), secret: c.secret === true }; })
      .filter(function (c) { return c.name !== '' || c.value !== ''; });
    if (d.tagsRaw !== undefined) out.tags = clone(d.tagsRaw);
    else out.tags = normalizeTags(d.tags);
    if (d.backup !== undefined) out.backup = clone(d.backup);
    return normalizeEntry(out);
  }

  /** null when the draft can be saved, else the text key of what is missing. */
  function draftError(draft) {
    if (!draft || TYPES.indexOf(draft.type) < 0) return 'err.invalid';
    if (!str(draft.title).trim()) return 'edit.title_required';
    if (!draft.vaultId) return 'err.invalid';
    if (draft.fields && str(draft.fields.totp).trim() && !parseTotp(draft.fields.totp)) return 'totp.invalid';
    if (draft.type === 'apikey' && draft.fields) {
      if (str(draft.fields.envName).trim() && !validEnvName(draft.fields.envName)) return 'apikey.env_invalid';
      if (['expires', 'created'].some(function (k) { return str(draft.fields[k]).trim() && !isoDay(draft.fields[k]); })) return 'apikey.day_invalid';
    }
    return null;
  }

  function draftChanged(a, b) {
    return JSON.stringify(draftToData(a)) !== JSON.stringify(draftToData(b)) || str(a && a.vaultId) !== str(b && b.vaultId);
  }

  /** 'K7QF-2MXP-…' → ['K7QF', '2MXP', …]. */
  var recoveryGroups = function (key) { return str(key).toUpperCase().split(/[\s-]+/).filter(Boolean); };
  var recoveryComplete = function (text) { return str(text).replace(/[\s-]/g, '').length === 56; };

  /** Waiting time label: { key: 'em.days' | 'em.hours', count }. */
  function waitParts(hours) {
    var h = Number(hours) || 0;
    return h >= 48 && h % 24 === 0 ? { key: 'em.days', count: h / 24 } : { key: 'em.hours', count: h };
  }

  /** Time until releaseAt → { hours, minutes } (0 when past). */
  function remaining(releaseAt, now) {
    var ms = Date.parse(str(releaseAt));
    var left = Number.isFinite(ms) ? Math.max(0, ms - (now == null ? Date.now() : now)) : 0;
    var min = Math.floor(left / 60000);
    return { hours: Math.floor(min / 60), minutes: min % 60 };
  }

  /** People one can add to a vault: not a member yet, with Vault first, then by name. */
  function candidates(people, members) {
    var inVault = new Set((members || []).map(function (m) { return m.userId; }));
    return (people || []).filter(function (p) { return !inVault.has(p.id); }).sort(function (a, b) {
      var ha = !!a.publicKey;
      var hb = !!b.publicKey;
      return ha === hb ? str(a.name).localeCompare(str(b.name), 'de', { sensitivity: 'base' }) : ha ? -1 : 1;
    });
  }

  /** An API failure (GC.call rejection or { ok: false }) → its code: 'network' when there was no answer at all. */
  function failureCode(err) {
    if (!err) return 'failed';
    if (typeof err.code === 'string' && CODE_RE.test(err.code)) return err.code;
    var c = errorCode(err.data);
    if (c) return c;
    if (err.status === 0 || err.message === 'timeout' || err.message === 'network error') return 'network';
    if (err.status === 413) return 'too_large';
    if (err.status === 429) return 'rate_limited';
    return 'failed';
  }

  root.VaultLogic = Object.freeze({
    ID_RE: ID_RE, EMERGENCY_ID_RE: EMERGENCY_ID_RE, ROLES: ROLES, TYPES: TYPES, FIELDS: FIELDS, WAIT_CHOICES: WAIT_CHOICES,
    BATCH_BYTES: BATCH_BYTES, BATCH_ITEMS: BATCH_ITEMS, MIN_MASTER: MIN_MASTER, EXPORT_COLUMNS: EXPORT_COLUMNS, EXPORT_VERBATIM: EXPORT_VERBATIM,
    randomInt: randomInt, isId: isId, errorCode: errorCode, failureCode: failureCode,
    parseKdf: parseKdf, parseAccount: parseAccount, parseAccountAnswer: parseAccountAnswer, parseVault: parseVault,
    parseItem: parseItem, parseSync: parseSync, parsePeople: parsePeople, parseSaveResults: parseSaveResults,
    parseHistory: parseHistory, parseEmergency: parseEmergency, parseEmergencyList: parseEmergencyList,
    parseAccess: parseAccess, parseItemsPage: parseItemsPage, batches: batches, wantedKeyRev: wantedKeyRev,
    canWrite: canWrite, canManage: canManage,
    emptyState: emptyState, mergePage: mergePage, putItem: putItem, savedItem: savedItem, putVault: putVault, dropVault: dropVault,
    normalizeEntry: normalizeEntry, field: field, entryUsername: entryUsername, entrySubtitle: entrySubtitle, entrySummary: entrySummary,
    base32Decode: base32Decode, parseTotp: parseTotp, totpLabel: totpLabel, totpCode: totpCode, prettyCode: prettyCode,
    base32Encode: base32Encode, totpAccount: totpAccount, base64Bytes: base64Bytes, protoFields: protoFields, qrTotp: qrTotp,
    generatorOptions: generatorOptions, generatePassword: generatePassword, passwordBits: passwordBits,
    passwordStrength: passwordStrength, wordCount: wordCount, goodMasterPassword: goodMasterPassword, masterCheck: masterCheck,
    urlHost: urlHost, siteOf: siteOf, openableUrl: openableUrl, exactHost: exactHost, pageMatch: pageMatch, forPage: forPage,
    csvRows: csvRows, parseImport: parseImport, importCounts: importCounts, duplicateFlags: duplicateFlags,
    exportCsv: exportCsv, importTags: importTags, importWithTags: importWithTags, fieldOn: fieldOn, wifiQrText: wifiQrText, wifiOf: wifiOf, wifiText: wifiText, wifiSame: wifiSame, parseShares: parseShares, shareLeft: shareLeft, qrMatrix: qrMatrix,
    letter: letter, tone: tone, matches: matches, listSections: listSections, mask: mask, maskedNumber: maskedNumber,
    isKnownType: isKnownType, APIKEY_FIELDS: APIKEY_FIELDS, APIKEY_ENVIRONMENTS: APIKEY_ENVIRONMENTS, APIKEY_PRESETS: APIKEY_PRESETS,
    REMIND_CHOICES: REMIND_CHOICES, REMIND_DEFAULT: REMIND_DEFAULT, TYPE_FIELDS: TYPE_FIELDS, KEY_KINDS: KEY_KINDS,
    isoDay: isoDay, localDay: localDay, addDays: addDays, addYears: addYears, remindDays: remindDays, expiryInfo: expiryInfo,
    keyIdHint: keyIdHint, apikeySummary: apikeySummary, envText: envText, validEnvName: validEnvName, detectSecret: detectSecret,
    isKeyIdKind: isKeyIdKind, maskSecret: maskSecret, noteSecrets: noteSecrets, noteWithout: noteWithout, noteMasked: noteMasked,
    noteConversion: noteConversion, rotateEntry: rotateEntry, expiryChoice: expiryChoice, dueSummaries: dueSummaries, base64url: base64url,
    emptyDraft: emptyDraft, draftFrom: draftFrom, draftToData: draftToData, draftError: draftError, draftChanged: draftChanged,
    recoveryGroups: recoveryGroups, recoveryComplete: recoveryComplete, waitParts: waitParts, remaining: remaining, candidates: candidates,
    MAX_TAGS: MAX_TAGS, MAX_TAG_CHARS: MAX_TAG_CHARS, cleanTag: cleanTag, tagKey: tagKey, compareTags: compareTags, normalizeTags: normalizeTags,
    tagsEditable: tagsEditable, entryTags: entryTags, tagIndex: tagIndex, topTags: topTags, canonicalTag: canonicalTag, tagSuggestions: tagSuggestions,
    addTag: addTag, retagEntry: retagEntry, retagPlan: retagPlan, tagMatch: tagMatch, splitTags: splitTags, keepassGroup: keepassGroup,
    MAX_BACKUP_CODES: MAX_BACKUP_CODES, MAX_BACKUP_CHARS: MAX_BACKUP_CHARS, MAX_BACKUP_TEXT: MAX_BACKUP_TEXT, BACKUP_TYPES: BACKUP_TYPES,
    BACKUP_SOURCES: BACKUP_SOURCES, BACKUP_LOW: BACKUP_LOW, cleanBackupCode: cleanBackupCode, backupKey: backupKey, normalizeBackup: normalizeBackup,
    backupEditable: backupEditable, backupPlace: backupPlace, backupInfo: backupInfo, backupState: backupState, backupLowSummaries: backupLowSummaries,
    backupSetUsed: backupSetUsed, backupApply: backupApply, backupNewEntry: backupNewEntry, backupMerge: backupMerge, decodeText: decodeText,
    backupText: backupText, parseBackupCodes: parseBackupCodes, isBackupCodeText: isBackupCodeText, backupServiceFromFile: backupServiceFromFile,
    pdfText: pdfText, noteBackupCodes: noteBackupCodes, backupOffer: backupOffer, backupTakeOver: backupTakeOver, importBackupCount: importBackupCount,
    importWithBackup: importWithBackup, backupTarget: backupTarget, backupCsvLine: backupCsvLine, backupFromCsv: backupFromCsv,
  });
}(typeof window !== 'undefined' ? window : globalThis));
