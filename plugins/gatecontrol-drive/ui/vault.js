/* Drive (gatecontrol-drive) — vault folders in the portal tab (since 1.9.0): window.DriveVault.
 *
 * The portal's own device for vaults: an X25519 key made here whose private key cannot be exported, kept by GateControl's
 * page (GC.keys, GateControl ≥ 1.211.0 — the frame has no storage), one per person ("drive-device-<id>"). With it:
 *   * make a vault (its name, the recovery key shown once: copy, save as a text file, "Ich habe ihn aufbewahrt"),
 *   * open one: the keys wrapped for this device (GET vaults/<id>/keys) — or ask for it (a request with the safety
 *     number; an approved device of someone who reads the area approves), or open it with the recovery key,
 *   * names decrypted in the list, new folders, rename, upload (encrypted here, GC.upload of the ciphertext),
 *     download (the ciphertext through GC.mediaBytes, decrypted here) and, since 1.22.0, view it in memory (view():
 *     ui/vaultview.js, loaded through GET viewer/vaultview; the lock closes it first),
 *   * approve or decline other devices, a new key after someone left (rotation; a new recovery key when its holder left).
 * Everything with DriveVaultCrypto (ui/vaultcrypto.js); keys of vaults live in memory only. The server never gets a
 * name, a content or a key it could read.
 *
 * Since 1.11.0 the vaults are in the menu only (list()), a new one goes into the top folder of the area chosen ("Wer darf
 * ihn öffnen?"), and they lock (like OneDrive's personal vault): opening one is a click on "Entsperren" (the keys are
 * unwrapped then, not on their own); after the minutes of the Drive settings without anything done in the tab
 * (touch()), when the tab is left (if so set) and always when it is closed, lockAll() overwrites the vault keys in
 * memory, forgets the decrypted names and closes a vault shown. A confirmation of the device (WebAuthn) is not possible
 * here: the frame has an opaque origin, which WebAuthn refuses — only the apps ask for a fingerprint or Windows Hello.
 *
 * portal.js calls DriveVault.attach(ui) with its helpers and asks it: nameOf(node), prepare(folder, items),
 * renderLocked(main), banner(main), upload(u), onEvent(data), names(items), load(), list(), touch(), lockAll(why),
 * anyOpen(), deviceInfo(), menu(id) and remove(id) (since 1.35.0: "Tresor löschen" — at once and for good, after the name or,
 * without a key here, the word typed; with this browser's proof, the recovery key's, or as the area's manager — in a
 * family's area, since 1.36.0, as a parent of the family — when no device is approved any more; since 1.37.0 also with an
 * approved device of mine elsewhere, and as manager / parent while devices are approved).
 */
(function () {
  'use strict';

  var VC = window.DriveVaultCrypto;
  var MAX_UPLOAD = 100 * 1024 * 1024 - 4096; // GC.upload takes ≤ 100 MB; the ciphertext is a little larger
  var READ_WINDOW = 8 * 1048576 + 8 * 16;

  function attach(U) {
    var T = U.T;
    var h = U.h;
    var st = {
      support: null,       // null: not checked, true / false
      device: null,        // { privateKey, publicKey, publicRaw, id }
      vaults: new Map(),   // vault id → the server's view
      keys: new Map(),     // vault id → Map(keyVersion → TK)
      odd: new Map(),      // node id → { node, name (null: bound), content: true | undefined } not the vault's work: shown, not trusted
      old: [],             // maps of keys replaced a moment ago
      damaged: new Map(),  // vault id → [keyVersion] that came without its content
      names: new Map(),    // node id → its name (decrypted)
      state: new Map(),    // vault id → 'approved' | 'pending' | 'none' | 'error'
      loading: null,
      lastUse: Date.now(), // the last thing done in the tab (touch)
      timer: null,
      epoch: 0,            // +1 on every lock: a decryption of an earlier session stops at its next read
    };

    function err(code) { var e = new Error(code); e.code = code; return e; }

    // ── support and the device key ─────────────────────────

    function supported() {
      if (st.support != null) return Promise.resolve(st.support);
      var gc = window.GC;
      if (!VC || !gc || !gc.keys || typeof gc.keys.get !== 'function' || typeof gc.mediaBytes !== 'function' || !window.crypto || !window.crypto.subtle) {
        st.support = false;
        return Promise.resolve(false);
      }
      return VC.supported().then(function (ok) { st.support = ok; return ok; });
    }

    function keyName() { return 'drive-device-' + String(U.CTX.viewer || 0); }

    /** The device key of this browser (made and kept on first use). */
    function device() {
      if (st.device) return Promise.resolve(st.device);
      return window.GC.keys.get(keyName()).then(function (kp) {
        if (kp && kp.privateKey && kp.publicKey) return kp;
        return VC.generateDeviceKey().then(function (fresh) {
          return window.GC.keys.put(keyName(), { publicKey: fresh.publicKey, privateKey: fresh.privateKey }).then(function () { return fresh; });
        });
      }).then(function (kp) {
        return VC.exportPublic(kp.publicKey).then(function (raw) {
          return VC.deviceId(raw).then(function (id) {
            st.device = { privateKey: kp.privateKey, publicKey: kp.publicKey, publicRaw: raw, id: id };
            return st.device;
          });
        });
      });
    }

    function deviceName() {
      var ua = String(navigator.userAgent || '');
      var b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : T('p.v.browser');
      return T('p.v.device_portal', { browser: b });
    }

    // ── vaults and their keys ──────────────────────────────

    function loadVaults() {
      return U.api('GET', 'vaults').then(function (r) {
        st.vaults = new Map();
        (r.vaults || []).forEach(function (v) { st.vaults.set(v.id, v); });
        return st.vaults;
      });
    }
    function vaultOf(id) {
      if (st.vaults.has(id)) return Promise.resolve(st.vaults.get(id));
      return loadVaults().then(function (m) { if (!m.has(id)) throw err('not_found'); return m.get(id); });
    }

    /** Unwrap every key of vault `v` for this device → its state ('approved' with keys, 'pending', 'none'). */
    function unlock(v) {
      var epoch = st.epoch;
      return device().then(function (d) {
        return U.api('GET', 'vaults/' + encodeURIComponent(v.id) + '/keys', null, { deviceId: d.id }).then(function (r) {
          if (r.state !== 'approved') return r.state;
          var m = new Map();
          var chain = Promise.resolve();
          (r.keys || []).forEach(function (k) {
            chain = chain.then(function () { return VC.unwrapKey(k.wrap, d.privateKey, d.publicRaw, v.id, k.keyVersion).then(function (tk) { m.set(k.keyVersion, tk); }); });
          });
          return chain.then(function () {
            // locked while the keys came: it stays closed
            if (st.epoch !== epoch) { drop(m); return 'approved'; }
            keep(v.id, m);
            return 'approved';
          });
        }, function (e) {
          if (e && e.code === 'not_found') return 'none';
          throw e;
        });
      }).then(function (s) { st.state.set(v.id, s); return s; });
    }

    function drop(m) { m.forEach(function (tk) { VC.wipe(tk); }); m.clear(); }
    /** The keys of a vault, open from now on. One that came without its content (only zeros) is no key: noted, left out. */
    function keep(id, m) {
      var bad = [];
      m.forEach(function (tk, kv) { if (tk.every(function (x) { return x === 0; })) bad.push(kv); });
      bad.forEach(function (kv) { m.delete(kv); });
      if (bad.length) st.damaged.set(id, bad); else st.damaged.delete(id);
      // the keys of before: something may still be reading with them — overwritten a little later, or with the next lock
      var old = st.keys.get(id);
      if (old && old !== m) {
        st.old.push(old);
        var later = setTimeout(function () { st.old = st.old.filter(function (x) { return x !== old; }); drop(old); }, 10000);
        if (later && later.unref) later.unref();
      }
      if (!old) st.lastUse = Date.now(); // (opened just now; fetched again is no use)
      st.keys.set(id, m);
      schedule(); // (open from now on: the time runs)
    }
    /** The decrypted names of vault `v` that this page remembers. */
    function forgetNames(v) {
      st.names.delete(v.nodeId);
      st.names.delete('vault:' + v.id);
      (U.S.items || []).forEach(function (n) { if (n.vaultId === v.id) st.names.delete(n.id); });
    }

    function keysOf(vaultId) { return st.keys.get(vaultId) || null; }
    function current(v) {
      var m = keysOf(v.id);
      return m ? m.get(v.keyVersion) : null;
    }

    /** The name of a node (decrypted, or a placeholder). */
    function nameOf(n) {
      if (!n) return '';
      if (!n.encrypted) return n.name;
      if (st.names.has(n.id)) return st.names.get(n.id);
      var v = st.vaults.get(n.vaultId);
      if (v && v.nodeId === n.id && st.names.has('vault:' + v.id)) return st.names.get('vault:' + v.id);
      return T('p.v.locked_name');
    }

    function decryptNames(vaultId, list) {
      var m = keysOf(vaultId);
      var epoch = st.epoch;
      if (!m) return Promise.resolve();
      return Promise.all(list.filter(function (n) { return n && n.encrypted && n.vaultId === vaultId && n.nameCipher; }).map(function (n) {
        return VC.decryptName(m, vaultId, n.nameCipher).then(function (name) { if (st.epoch === epoch) { st.names.set(n.id, name); var o = st.odd.get(n.id); if (o && (!o.content || o.node.rev !== n.rev)) st.odd.delete(n.id); else if (o) { o.node = n; o.name = null; } } }, function () {
          return VC.unprotected(function (tk) { return VC.decryptName(function () { return tk; }, vaultId, n.nameCipher); }).then(function (name) {
            if (st.epoch !== epoch) return;
            var was = st.odd.get(n.id);
            if (was && was.node.rev !== n.rev) was = null;
            st.odd.set(n.id, { node: n, name: name, content: was ? was.content : undefined, seen: was ? was.seen : undefined });
            st.names.set(n.id, name);
          }, function () { if (st.epoch === epoch) st.names.set(n.id, T('p.v.unreadable')); });
        });
      }));
    }

    function vaultName(v) {
      var m = keysOf(v.id);
      if (!m || !v.nameCipher) return Promise.resolve(null);
      var epoch = st.epoch;
      return VC.decryptName(m, v.id, v.nameCipher).then(function (name) { if (st.epoch !== epoch) return null; st.names.set(v.nodeId, name); st.names.set('vault:' + v.id, name); return name; }, function () { return null; });
    }

    /** What this browser may do with vault `v` without unwrapping a key: 'approved' | 'pending' | 'none'. */
    function probe(v) {
      return device().then(function (d) {
        return U.api('GET', 'vaults/' + encodeURIComponent(v.id) + '/keys', null, { deviceId: d.id }).then(function (r) { return r.state; }, function (e) {
          if (e && e.code === 'not_found') return 'none';
          throw e;
        });
      }).then(function (s) { st.state.set(v.id, s); return s; });
    }

    /**
     * Before a folder is shown: when it is a vault's (or holds vault nodes), decrypt the names of the vaults open here;
     * a locked one only learns what this browser may do (its lock screen: "Entsperren", ask, the recovery key). Never fails.
     */
    function prepare(folder, items) {
      var ids = {};
      if (folder && folder.encrypted) ids[folder.vaultId] = true;
      (items || []).forEach(function (n) { if (n.encrypted) ids[n.vaultId] = true; });
      var list = Object.keys(ids);
      if (!list.length) return Promise.resolve();
      idle();
      return supported().then(function (ok) {
        if (!ok) return null;
        return loadVaults().then(function () {
          return Promise.all(list.map(function (id) {
            var v = st.vaults.get(id);
            if (!v) return null;
            if (!keysOf(id)) return probe(v).catch(function () { st.state.set(id, 'error'); return 'error'; });
            return vaultName(v).then(function () { return decryptNames(id, (items || []).concat(folder ? [folder] : [])); });
          }));
        });
      }).catch(function () { /* shown as locked */ });
    }

    /** "Entsperren": the keys of vault `v` for this browser, then the folder again. */
    function open(v) {
      unlock(v).then(function (s) {
        if (s !== 'approved') { U.reload(); return; }
        touch();
        return vaultName(v).then(function () { U.renderNav(); U.reload(); });
      }).catch(function (e) { st.state.set(v.id, 'error'); U.fail(e); U.reload(); });
    }

    // ── the lock (since 1.11.0) ────────────────────────────

    function anyOpen() { return st.keys.size > 0; }

    /**
     * A window of the vaults: a lock closes it, and what was typed in it is gone. `stay`: the locks it stays for —
     * 'hidden' where the recovery key is fetched from or taken to another tab, 'idle' while a new one is copied down by hand
     * (it counts for nothing before "Weiter").
     */
    function dlg(title, body, o) {
      var box = U.dialog(title, body, o);
      st.win = { box: box, stay: (o && o.stay) || [] };
      st.lastUse = Date.now();
      schedule();
      return box;
    }
    /** The window of the vaults that is on screen, or null. */
    function shownWin() {
      var w = st.win;
      if (w && !(w.box && w.box.parentNode)) w = st.win = null;
      return w;
    }
    function closeWin(why) {
      var w = shownWin();
      if (!w || w.stay.indexOf(why) >= 0) return;
      w.box.querySelectorAll('input, textarea').forEach(function (x) { x.value = ''; });
      st.win = null;
      U.closeDialog();
    }

    /** A change in vault `v`, with this browser's device. Not approved any more ('vault_device'): the vault closes here. */
    function put(v, method, path, body) {
      if (st.device) body.vaultDevice = st.device.id;
      return U.api(method, path, body).catch(function (e) {
        if (!(e && e.code === 'forbidden' && e.extra && e.extra.reason === 'vault_device')) throw e;
        var m = keysOf(v.id);
        if (m) { drop(m); st.keys.delete(v.id); }
        forgetNames(v);
        st.state.set(v.id, 'revoked');
        st.epoch++;
        U.renderNav();
        U.reload();
        throw e;
      });
    }

    /** Lock every vault: the keys overwritten and forgotten, the decrypted names too, a vault shown closes. */
    function lockAll(why) {
      // the viewer first (ui/vaultview.js, 1.22.0): its decrypted bytes overwritten, its canvases emptied
      if (VV) VV.close('lock');
      closeWin(why);
      st.epoch++;
      var had = st.keys.size > 0;
      st.keys.forEach(function (m) { m.forEach(function (tk) { try { VC.wipe(tk); } catch (e) { /* not a byte array */ } }); m.clear(); });
      st.keys.clear();
      st.old.splice(0).forEach(drop);
      st.names.clear();
      st.odd.clear();
      st.state.clear();
      if (st.timer) { clearTimeout(st.timer); st.timer = null; }
      if (!had) return false;
      if (why !== 'closed') {
        U.leaveVault(!shownWin());
        if (why !== 'manual') U.toast(T('p.v.locked_now'));
      }
      return true;
    }

    /** Too long without anything done in the tab: lock (the minutes of the Drive settings; 0: never). → locked */
    function idle() {
      var mins = Number(U.prefs().lockMinutes) || 0;
      if (!mins || (!st.keys.size && !shownWin())) return false;
      if (Date.now() - st.lastUse < mins * 60000) return false;
      return lockAll('idle');
    }

    /** Something was done in the tab: first lock when it came too late, then the time starts again. */
    function touch() {
      idle();
      st.lastUse = Date.now();
      schedule();
    }

    /** The check while a vault or a window of the vaults is open (every 15 s; a timer that never keeps anything alive). */
    function schedule() {
      if (st.timer || (!st.keys.size && !shownWin())) return;
      st.timer = setTimeout(function () { st.timer = null; idle(); schedule(); }, 15000);
      if (st.timer && st.timer.unref) st.timer.unref();
    }

    // the viewer of vault files (ui/vaultview.js, 1.22.0) — locked with the vaults. Not part of the page: GET
    // viewer/vaultview hands over its script, style and texts the first time a vault file is opened (server/viewer.js).
    var VV = null;
    var VVload = null;
    function viewer() {
      if (VV) return Promise.resolve(VV);
      if (VVload) return VVload;
      VVload = U.api('GET', 'viewer/vaultview').then(function (r) {
        var texts = (r && r.texts) || {};
        if (U.CTX.texts) Object.keys(texts).forEach(function (k) { U.CTX.texts[k] = texts[k]; });
        if (r && r.css) { var style = document.createElement('style'); style.textContent = r.css; document.head.appendChild(style); }
        if (!window.DriveVaultView && r && r.code) {
          var sc = document.createElement('script');
          sc.textContent = r.code;
          document.head.appendChild(sc); // an inline script runs at once
          document.head.removeChild(sc);
        }
        if (!window.DriveVaultView) throw err('viewer_failed');
        VV = window.DriveVaultView.attach({
          T: T, h: h, icon: U.icon, btn: U.btn, ibtn: U.ibtn, api: U.api, errText: U.errText, fmtSize: U.fmtSize,
          lang: U.CTX.lang === 'en' ? 'en' : 'de', // how the office view writes numbers and dates (ui/vaultoffice.js, 1.29.0)
          touch: function () { touch(); }, decrypt: function (n, c, alive, onProgress) { return decryptParts(n, c, alive, onProgress); },
          download: function (n, c) { download(n, c); },
          lock: function () { lockAll('manual'); },
        });
        return VV;
      });
      VVload.catch(function () { VVload = null; });
      return VVload;
    }

    // the tab left (another tab or window in front): lock when so set; closed: always
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden' && U.prefs().lockHidden) lockAll('hidden');
      });
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pagehide', function () { lockAll('closed'); });
      window.addEventListener('beforeunload', function () { lockAll('closed'); });
    }

    /** The vaults for the menu: [{ id, nodeId, areaId, name (null while locked), unlocked }]. */
    function list() {
      var out = [];
      st.vaults.forEach(function (v) {
        var open = !!keysOf(v.id);
        out.push({ id: v.id, nodeId: v.nodeId, areaId: v.areaId, unlocked: open, name: open && st.names.has('vault:' + v.id) ? st.names.get('vault:' + v.id) : null });
      });
      return out;
    }

    /** The settings' facts: supported, the safety number of this browser, the vaults it is approved for (names while open). */
    function deviceInfo() {
      return supported().then(function (ok) {
        if (!ok) return { supported: false };
        // only an existing key: the settings make none
        return window.GC.keys.get(keyName()).then(function (kp) {
          if (!kp || !kp.publicKey) return { supported: true, number: null, vaults: [] };
          return device().then(function (d) {
            return Promise.all([VC.safetyNumber(d.publicRaw), loadVaults()]).then(function (x) {
              var names = [];
              st.vaults.forEach(function (v) {
                var mine = (v.myDevices || []).some(function (m) { return m.deviceId === d.id && m.state === 'approved'; });
                if (!mine) return;
                var a = U.areaOf(v.areaId);
                names.push((keysOf(v.id) && st.names.get('vault:' + v.id)) || (T('p.v.locked_name') + ' · ' + U.vaultScope(a)));
              });
              return { supported: true, number: x[0], vaults: names };
            });
          });
        });
      });
    }

    // ── the lock screen ────────────────────────────────────

    /** In a vault this browser cannot open (yet): the lock screen → true (handled). */
    function renderLocked(main) {
      var f = U.S.folder;
      if (!f || !f.encrypted) return false;
      if (st.support === false) {
        main.appendChild(lockBox(T('p.v.unsupported_title'), T('p.v.unsupported_text'), []));
        return true;
      }
      if (keysOf(f.vaultId)) return false;
      var v = st.vaults.get(f.vaultId);
      var s = st.state.get(f.vaultId);
      var acts = [];
      var text = T('p.v.locked_text');
      // approved here and locked (since 1.11.0): open it with a click
      if (s === 'approved' && v) {
        main.appendChild(lockBox(T('p.v.unlock_title'), T('p.v.unlock_text'), [U.btn(T('p.v.unlock'), function () { open(v); }, { primary: true, icon: 'lock' })]));
        return true;
      }
      if (s === 'pending') {
        text = T('p.v.pending_text');
        acts.push(U.btn(T('p.v.show_number'), function () { showMyNumber(); }));
        acts.push(U.btn(T('p.v.check_again'), function () { st.state.delete(f.vaultId); U.reload(); }));
      } else if (v) {
        acts.push(U.btn(T('p.v.ask'), function () { ask(v); }, { primary: true, icon: 'lock' }));
      }
      if (v) acts.push(U.btn(T('p.v.recover'), function () { recover(v); }, { icon: 'key' }));
      if (s === 'error') text = T('p.v.error_text');
      main.appendChild(lockBox(T('p.v.locked_title'), text, acts));
      return true;
    }
    function lockBox(title, text, acts) {
      return h('div', { class: 'dp-vault-lock' }, [U.icon('lock', 34), h('b', { text: title }), h('p', { class: 'dp-hint', text: text }), acts.length ? h('div', { class: 'dp-actions' }, acts) : null]);
    }

    function showMyNumber() {
      device().then(function (d) { return VC.safetyNumber(d.publicRaw); }).then(function (num) {
        dlg(T('p.v.number_title'), [h('p', { class: 'dp-hint', text: T('p.v.number_text') }), h('p', { class: 'dp-safety', text: num })]);
      }, U.fail);
    }

    /** Ask for vault `v`: register this browser (pending), show the safety number to compare. */
    function ask(v) { return request(v, false).catch(U.fail); }
    /** `again`: this browser is approved, but a key came damaged — it waits for another device once more, closed until then. */
    function request(v, again) {
      return device().then(function (d) {
        var body = { publicKey: VC.b64u(d.publicRaw), name: deviceName(), platform: 'web' };
        if (again) body.again = true;
        return U.api('POST', 'vaults/' + encodeURIComponent(v.id) + '/devices', body);
      }).then(function (r) {
        st.state.set(v.id, r.device.state);
        if (again && r.device.state === 'pending') {
          var m = keysOf(v.id);
          if (m) { drop(m); st.keys.delete(v.id); forgetNames(v); }
          st.damaged.delete(v.id);
          U.renderNav();
          U.renderMain();
        }
        return VC.safetyNumber(VC.unb64u(r.device.publicKey)).then(function (num) {
          dlg(T('p.v.asked_title'), [h('p', { class: 'dp-hint', text: T('p.v.asked_text') }), h('p', { class: 'dp-safety', text: num }),
            h('div', { class: 'dp-actions' }, [U.btn(T('p.close'), function () { U.closeDialog(); U.reload(); }, { primary: true })])]);
        });
      });
    }

    /** Open vault `v` with the recovery key: this browser approves itself with the keys the recovery key opens. */
    function recover(v) {
      var input = h('textarea', { class: 'dp-input dp-recovery-in', attrs: { rows: '3', spellcheck: 'false', autocomplete: 'off', 'aria-label': T('p.v.recovery_key') } });
      var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
      var go = function () {
        errBox.textContent = '';
        var key;
        try { key = VC.parseRecoveryKey(input.value); } catch (e) { errBox.textContent = T('p.v.recovery_wrong'); return; }
        var rec;
        var auth;
        var lost = false;
        var epoch = st.epoch;
        Promise.all([VC.recoveryKeyPair(key), VC.recoveryAuth(key)]).then(function (x) {
          rec = x[0];
          auth = x[1];
          VC.wipe(key);
          return U.api('GET', 'vaults/' + encodeURIComponent(v.id) + '/recovery');
        }).then(function (r) {
          if (VC.b64u(rec.publicRaw) !== r.recoveryPub) throw err('recovery_wrong');
          var m = new Map();
          var chain = Promise.resolve();
          (r.keys || []).forEach(function (k) {
            chain = chain.then(function () { return VC.unwrapKey(k.wrap, rec.privateKey, rec.publicRaw, v.id, k.keyVersion).then(function (tk) { m.set(k.keyVersion, tk); }); });
          });
          return chain.then(function () {
            // one that came without its content is no key; without the one of now nothing can be made here
            m.forEach(function (tk, kv) { if (tk.every(function (x) { return x === 0; })) m.delete(kv); });
            lost = m.size !== (r.keys || []).length;
            if (!m.has(r.keyVersion)) { drop(m); throw err('recovery_damaged'); }
            return m;
          });
        }).then(function (m) {
          return device().then(function (d) {
            return U.api('POST', 'vaults/' + encodeURIComponent(v.id) + '/devices', { publicKey: VC.b64u(d.publicRaw), name: deviceName(), platform: 'web' }).then(function () {
              return wrapAll(m, d.publicRaw, v.id, d.privateKey);
            }).then(function (wraps) {
              return U.api('POST', 'vaults/' + encodeURIComponent(v.id) + '/devices/' + encodeURIComponent(d.id) + '/approve', { wraps: wraps, via: 'recovery', recoveryAuth: auth });
            });
          }).then(function () {
            st.state.set(v.id, 'approved');
            if (st.epoch !== epoch) drop(m); else { keep(v.id, m); if (lost) st.damaged.set(v.id, [0]); } // (locked meanwhile: approved, but closed)
          });
        }).then(function () { U.closeDialog(); U.toast(T('p.v.recovered')); U.reload(); }, function (e) {
          errBox.textContent = e && (e.code === 'recovery_wrong' || e.code === 'decrypt') ? T('p.v.recovery_wrong') : U.errText(e);
        });
      };
      dlg(T('p.v.recover'), [h('p', { class: 'dp-hint', text: T('p.v.recover_text') }), input, errBox,
        h('div', { class: 'dp-actions' }, [U.btn(T('p.cancel'), U.closeDialog), U.btn(T('p.v.open'), go, { primary: true })])], { stay: ['hidden'] });
      input.focus();
    }

    /**
     * Every key of `m` wrapped for public key `pubRaw` → [{ keyVersion, wrap }]. The keys are copied at once (a lock empties
     * `m`). `opens`: the private key of `pubRaw` when it is known here — each wrap is opened again before it is sent.
     */
    function wrapAll(m, pubRaw, vaultId, opens) {
      var held = [];
      try {
        if (!m || !m.size) throw err('vault_locked');
        m.forEach(function (tk, kv) { held.push({ kv: kv, tk: VC.ownKey(tk) }); });
      } catch (e) { return Promise.reject(e); }
      var out = [];
      var chain = Promise.resolve();
      held.forEach(function (k) {
        chain = chain.then(function () { return VC.wrapKey(k.tk, pubRaw, vaultId, k.kv); })
          .then(function (w) { return opens ? VC.checkWrap(w, k.tk, opens, pubRaw, vaultId, k.kv) : w; })
          .then(function (w) { out.push({ keyVersion: k.kv, wrap: w }); });
      });
      var end = function () { held.forEach(function (k) { VC.wipe(k.tk); }); };
      return chain.then(function () { end(); return out; }, function (e) { end(); throw e; });
    }

    // ── the banner: requests, a new key ────────────────────

    function banner(main) {
      var f = U.S.folder;
      if (!f || !f.encrypted || !keysOf(f.vaultId)) return;
      var v = st.vaults.get(f.vaultId);
      if (!v) return;
      // since 1.28.2: a browser cannot delete a file on the computer (the apps move it into the vault) — say so before
      if (U.canWrite()) main.appendChild(h('div', { class: 'dp-note dp-vault-note dp-vault-upnote' }, [U.icon('upload'), h('span', { text: T('p.v.upload_note') })]));
      var odd = oddHere();
      if (odd.length) {
        main.appendChild(h('div', { class: 'dp-note dp-vault-note is-warn' }, [U.icon('info'), h('span', { text: U.P('p.v.odd_n', odd.length) }),
          U.btn(T('p.v.review'), function () { showOdd(); }, { small: true })]));
      }
      if (v.pending > 0) {
        main.appendChild(h('div', { class: 'dp-note dp-vault-note' }, [U.icon('lock'), h('span', { text: U.P('p.v.pending_n', v.pending) }),
          U.btn(T('p.v.review'), function () { review(v); }, { small: true })]));
      }
      if (st.damaged.has(v.id)) {
        main.appendChild(h('div', { class: 'dp-note dp-vault-note is-warn' }, [U.icon('key'), h('span', { text: T('p.v.damaged_note') }),
          U.btn(T('p.v.damaged_fix'), function () { mend(v); }, { small: true })]));
      }
      if (v.needsRotation) {
        main.appendChild(h('div', { class: 'dp-note dp-vault-note' }, [U.icon('key'), h('span', { text: T('p.v.rotate_note') }),
          U.canWrite() ? U.btn(T('p.v.rotate'), function () { rotate(v); }, { small: true }) : null]));
      }
    }

    // ── not the vault's work (ui/vaultcrypto.js unprotected) ─

    function oddHere() { return (U.S.items || []).filter(function (n) { return st.odd.has(n.id); }).map(function (n) { return st.odd.get(n.id); }); }

    /** Whether a file's content opens with the vault's keys (its first piece): 'fine' | 'odd' | 'unreadable'. */
    function probeContent(n) {
      if (n.isDir || !n.size) return Promise.resolve('fine');
      return U.api('GET', 'nodes/' + n.id + '/content').then(function (c) {
        var first = function (keys) {
          var got = 0;
          return VC.decryptContent(keys, n.vaultId, function (a, b) {
            if (got++ > 1) throw err('enough');
            return window.GC.mediaBytes(c.url, { start: a, end: b }).then(function (x) { return new Uint8Array(x.data); });
          }, c.size, { window: 1 }).then(function (p) { p.forEach(function (x) { VC.wipe(x); }); return true; }, function (e) { if (e && e.code === 'enough') return true; throw e; });
        };
        return first(keysOf(n.vaultId)).then(function () { return 'fine'; }, function () {
          return VC.unprotected(function (tk) { return first(function () { return tk; }); }).then(function () { return 'odd'; }, function () { return 'unreadable'; });
        });
      });
    }

    /** SHA-256 of decrypted parts (what "Ansehen" showed is what "Reparieren" seals). */
    function digest(parts) {
      var size = parts.reduce(function (a, p) { return a + p.length; }, 0);
      var all = new Uint8Array(size);
      var at = 0;
      parts.forEach(function (p) { all.set(p, at); at += p.length; });
      return window.crypto.subtle.digest('SHA-256', all).then(function (d) { VC.wipe(all); return VC.b64u(new Uint8Array(d)); }, function (e) { VC.wipe(all); throw e; });
    }

    /** The person looked and said yes: the name, and the content when it needs it, made anew with the vault's key; the old bytes go. */
    function repair(o) {
      var n = o.node;
      var v = st.vaults.get(n.vaultId);
      var tk;
      try { tk = VC.ownKey(current(v)); } catch (e) { return Promise.reject(e); }
      var epoch = st.epoch;
      var end = function () { VC.wipe(tk); };
      var name = o.name || nameOf(n);
      // only what the person was shown: another name or content by now is a conflict
      var expect = { nameCipher: n.nameCipher, rev: n.rev };
      var job = !o.content ? VC.encryptName(tk, v.id, v.keyVersion, name).then(function (c) { return put(v, 'PATCH', 'nodes/' + n.id, { nameCipher: c, expect: expect }); })
        : decryptParts(n, null, null, null, true).then(function (parts) {
          var plain = new Blob(parts);
          return digest(parts).then(function (d) {
            parts.forEach(function (p) { VC.wipe(p); });
            if (!o.seen || d !== o.seen) { o.seen = undefined; throw err('vault_swapped'); }
            return plain;
          });
        }).then(function (plain) {
          return VC.encryptContent(tk, v.id, v.keyVersion, plain);
        }).then(function (parts) { return window.GC.upload(new Blob(parts, { type: 'application/octet-stream' }), {}); })
          .then(function (up) { return VC.encryptName(tk, v.id, v.keyVersion, name).then(function (c) { return put(v, 'POST', 'uploads/commit', { mediaId: up.mediaId, parentId: n.parentId, encrypted: true, name: n.name, expect: expect, baseRev: n.rev, nameCipher: c, keyVersion: v.keyVersion }); }); })
          // the version before is the unprotected one
          .then(function () { return U.api('GET', 'nodes/' + n.id + '/versions'); })
          .then(function (r) { var old = (r.versions || []).filter(function (x) { return x.rev === n.rev; }); return Promise.all(old.map(function (x) { return U.api('DELETE', 'nodes/' + n.id + '/versions/' + x.id); })); });
      return job.then(function () { end(); if (st.epoch === epoch) st.names.set(n.id, name); }, function (e) { end(); throw e; });
    }

    /** What was not bound to the vault in this folder: looked at, then repaired or deleted by the person — never by itself. */
    function showOdd(done) {
      var list = h('div', { class: 'dp-vault-reqs' });
      var odd = oddHere();
      if (!odd.length) { U.closeDialog(); if (done) U.toast(T('p.v.odd_done')); U.renderMain(); return; }
      odd.forEach(function (o) {
        var n = o.node;
        var what = h('span', { class: 'dp-meta', text: T(n.isDir ? 'p.v.odd_folder' : 'p.v.odd_checking') });
        var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
        var fix = U.btn(T('p.v.odd_fix'), function () { run(function () { return repair(o); }); }, { small: true, primary: true });
        var del = U.btn(T('p.v.purge'), function () { U.toTrash(n, { nameCipher: n.nameCipher, rev: n.rev }); }, { small: true, danger: true });
        var see = n.isDir ? null : U.btn(T('p.v.odd_see'), function () { download(n, null, o, function () { fix.disabled = false; what.textContent = T(o.name ? 'p.v.odd_both' : 'p.v.odd_only_content'); }); }, { small: true });
        function run(job) {
          fix.disabled = del.disabled = true;
          errBox.textContent = '';
          job().then(function () { st.odd.delete(n.id); showOdd(true); U.reload(); }, function (e) {
            if (e && e.code === 'conflict') { st.odd.delete(n.id); U.closeDialog(); U.toast(T('p.v.odd_moved'), 'error'); U.reload(); return; }
            del.disabled = false;
            fix.disabled = !!(e && e.code === 'vault_swapped');
            errBox.textContent = U.errText(e);
          });
        }
        list.appendChild(h('div', { class: 'dp-vault-req' }, [h('div', null, [h('b', { text: o.name || nameOf(n) }), what]), errBox, h('div', { class: 'dp-actions' }, U.canWrite() ? [see, del, fix] : [see])]));
        if (!n.isDir) {
          fix.disabled = see.disabled = true;
          probeContent(n).then(function (s) {
            o.content = s === 'odd' || undefined;
            what.textContent = T(s === 'odd' ? (o.name ? 'p.v.odd_both' : 'p.v.odd_only_content') : s === 'fine' ? 'p.v.odd_only_name' : 'p.v.odd_broken');
            fix.disabled = s === 'unreadable' || (s === 'odd' && !o.seen);
            if (s === 'odd' && !o.seen && U.canWrite()) what.textContent += ' ' + T('p.v.odd_look');
            see.disabled = s === 'unreadable';
          }, function (e) { what.textContent = U.errText(e); });
        }
      });
      dlg(T('p.v.odd_title'), [h('p', { class: 'dp-hint', text: T('p.v.odd_text') }), list, h('p', { class: 'dp-hint', text: T(U.canWrite() ? 'p.v.odd_after' : 'p.v.odd_read') })], { wide: true });
    }

    /** A key of vault `v` came to this browser without its content: once more from the recovery key, or from another device. */
    function mend(v) {
      var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
      var again = U.btn(T('p.v.damaged_again'), function () {
        again.disabled = true;
        request(v, true).catch(function (e) {
          again.disabled = false;
          errBox.textContent = e && e.extra && e.extra.reason === 'only_device' ? T('p.v.damaged_only') : U.errText(e);
        });
      }, {});
      dlg(T('p.v.damaged_title'), [h('p', { class: 'dp-hint', text: T('p.v.damaged_text') }), errBox,
        h('div', { class: 'dp-actions' }, [again, U.btn(T('p.v.recover'), function () { recover(v); }, { primary: true, icon: 'key' })])]);
    }

    /** "Neuer Wiederherstellungsschlüssel": every key of the vault wrapped for a new one; the old one stops working once it is kept. */
    function newRecovery(v) {
      var m = keysOf(v.id);
      if (!m) { U.fail(err('vault_locked')); return Promise.resolve(); }
      if (st.damaged.has(v.id) || m.size !== v.keyVersion) { U.fail(err('vault_key_damaged')); return Promise.resolve(); }
      var rec = VC.newRecoveryKey();
      return Promise.all([VC.recoveryKeyPair(rec.key), VC.recoveryAuth(rec.key)]).then(function (x) {
        return wrapAll(m, x[0].publicRaw, v.id, x[0].privateKey).then(function (wraps) { return { pub: VC.b64u(x[0].publicRaw), auth: x[1], wraps: wraps }; });
      }).then(function (body) {
        VC.wipe(rec.key);
        return showRecovery(rec.text, T('p.v.recovery_new_text'), function () {
          return U.api('PUT', 'vaults/' + encodeURIComponent(v.id) + '/recovery', body).then(function (r) { st.vaults.set(v.id, r.vault); U.toast(T('p.v.recovery_new_done')); });
        });
      }).catch(function (e) { if (!e || e.code !== 'cancelled') U.fail(e); });
    }

    /** The devices asking for vault `v`: compare the number, approve or decline. */
    function review(v) {
      U.api('GET', 'vaults/' + encodeURIComponent(v.id) + '/devices').then(function (r) {
        var pending = (r.devices || []).filter(function (d) { return d.state === 'pending'; });
        var box = h('div', { class: 'dp-vault-reqs' });
        var chain = Promise.resolve();
        pending.forEach(function (d) {
          chain = chain.then(function () { return VC.safetyNumber(VC.unb64u(d.publicKey)); }).then(function (num) {
            var row = h('div', { class: 'dp-vault-req' }, [
              h('div', null, [h('b', { text: (U.personName(d.userId) || '') + (d.name ? ' · ' + d.name : '') }), h('span', { class: 'dp-meta', text: U.fmtDate(d.createdAt) })]),
              h('p', { class: 'dp-safety', text: num }),
              h('div', { class: 'dp-actions' }, [
                U.btn(T('p.v.decline'), function () { U.api('DELETE', 'vaults/' + encodeURIComponent(v.id) + '/devices/' + encodeURIComponent(d.deviceId)).then(function () { if (row.parentNode) row.parentNode.removeChild(row); loadVaults(); }, U.fail); }, { small: true, danger: true }),
                U.btn(T('p.v.approve'), function () {
                  (st.damaged.has(v.id) ? Promise.reject(err('vault_key_damaged')) : wrapAll(keysOf(v.id), VC.unb64u(d.publicKey), v.id)).then(function (wraps) {
                    return U.api('POST', 'vaults/' + encodeURIComponent(v.id) + '/devices/' + encodeURIComponent(d.deviceId) + '/approve', { wraps: wraps });
                  }).then(function () { if (row.parentNode) row.parentNode.removeChild(row); U.toast(T('p.v.approved')); loadVaults().then(function () { U.renderMain(); }); }, U.fail);
                }, { small: true, primary: true }),
              ]),
            ]);
            box.appendChild(row);
          });
        });
        chain.then(function () {
          dlg(T('p.v.review_title'), [h('p', { class: 'dp-hint', text: T('p.v.review_text') }), pending.length ? box : h('p', { class: 'dp-hint', text: T('p.v.none_pending') })], { wide: true });
        });
      }, U.fail);
    }

    /**
     * "Neuen Schlüssel erzeugen": every other approved device with its number, a box each (none ticked beforehand), and
     * the recovery key — typed once (it has to be the vault's), or a new one. run({ devices, rec, recoveryPub }) sends; the new
     * key goes to exactly the devices shown.
     */
    function askRotate(name, v, list, fresh, run) {
      var epoch = st.epoch;
      return device().then(function (own) {
        return Promise.all(list.map(function (d) {
          var raw = VC.unb64u(d.publicKey);
          return Promise.all([VC.deviceId(raw), VC.safetyNumber(raw)]).then(function (x) {
            if (x[0] !== d.deviceId) throw err('bad_device');
            return { d: d, number: x[1], own: d.deviceId === own.id };
          });
        }));
      }).then(function (rows) {
        if (st.epoch !== epoch) throw err('vault_locked'); // (locked while the devices came: nothing is asked any more)
        var others = rows.filter(function (r) { return !r.own; });
        var ticked = new Set();
        var busy = false;
        // closed meanwhile (Abbrechen, the X): nothing is made any more
        var root = function (n) { while (n.parentNode) n = n.parentNode; return n; };
        var open = function () { return root(go) === root(document.body); };
        var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
        var key = h('input', { type: 'text', class: 'dp-input', placeholder: 'XXXX-XXXX-…', attrs: { autocomplete: 'off', spellcheck: 'false', 'aria-label': T('p.v.recovery_key') } });
        var hint = h('p', { class: 'dp-hint' });
        var swap = h('button', { type: 'button', class: 'dp-btn is-small dp-rotate-swap', on: { click: function () { fresh = !fresh; paint(); } } });
        var go = h('button', { type: 'button', class: 'dp-btn dp-btn-primary', on: { click: send } }, h('span', { text: T('p.v.rotate_go') }));
        function ready() { return !busy && others.every(function (r) { return ticked.has(r.d.deviceId); }) && (fresh || key.value.replace(/[\s-]/g, '').length === 56); }
        function paint() {
          key.hidden = fresh;
          hint.textContent = T(fresh ? 'p.v.rotate_fresh_hint' : 'p.v.rotate_hint');
          swap.textContent = T(fresh ? 'p.v.rotate_keep' : 'p.v.rotate_fresh');
          go.disabled = !ready();
        }
        function send() {
          if (!ready()) return;
          busy = true;
          errBox.textContent = '';
          paint();
          var typed = null;
          if (!fresh) { try { typed = VC.parseRecoveryKey(key.value); } catch (e) { busy = false; errBox.textContent = T('p.v.recovery_wrong'); paint(); return; } }
          (typed ? VC.recoveryKeyPair(typed) : Promise.resolve(null)).then(function (kp) {
            if (!open()) return null;
            if (kp && VC.b64u(kp.publicRaw) !== v.recoveryPub) { errBox.textContent = T('p.v.recovery_wrong'); return null; }
            U.closeDialog();
            return run({ devices: list, rec: fresh ? VC.newRecoveryKey() : null, recoveryPub: kp ? kp.publicRaw : null });
          }).catch(function (e) { U.fail(e); }).then(function () { busy = false; paint(); });
        }
        key.addEventListener('input', paint);
        dlg(T('p.v.rotate_title'), [
          h('p', { class: 'dp-hint', text: name ? '„' + name + '“ · ' + T(others.length ? 'p.v.rotate_sub' : 'p.v.rotate_sub_own') : T(others.length ? 'p.v.rotate_sub' : 'p.v.rotate_sub_own') }),
          h('div', { class: 'dp-vault-reqs' }, others.map(function (r) {
            var box = h('input', { type: 'checkbox', on: { change: function () { if (box.checked) ticked.add(r.d.deviceId); else ticked.delete(r.d.deviceId); paint(); } } });
            return h('div', { class: 'dp-vault-req', attrs: { 'data-device': r.d.deviceId } }, [
              h('div', null, [h('b', { text: [U.personName(r.d.userId), r.d.name].filter(Boolean).join(' · ') || r.d.deviceId })]),
              h('p', { class: 'dp-safety', text: r.number }),
              h('p', { class: 'dp-hint', text: T('p.v.rotate_where') }),
              h('label', { class: 'dp-check' }, [box, h('span', { text: T('p.v.rotate_same') })]),
            ]);
          })),
          h('b', { text: T('p.v.recovery_key') }), key, hint, h('div', null, [swap]),
          errBox,
          h('div', { class: 'dp-actions' }, [U.btn(T('p.cancel'), function () { U.closeDialog(); }), go]),
        ], { wide: true });
        paint();
      });
    }

    /** A new vault key for the approved devices, each compared here (and the recovery key; a new one when its holder left). */
    function rotate(v, newRecovery) {
      if (!keysOf(v.id)) return;
      var epoch = st.epoch;
      U.api('GET', 'vaults/' + encodeURIComponent(v.id) + '/devices').then(function (r) {
        if (st.epoch !== epoch) throw err('vault_locked');
        var approved = (r.devices || []).filter(function (d) { return d.state === 'approved'; });
        return askRotate(st.names.get('vault:' + v.id) || '', v, approved, !!newRecovery, function (o) { return sendRotate(v, o); });
      }).catch(function (e) { if (e && e.code === 'bad_device') U.toast(T('p.v.rotate_bad_device'), 'error'); else U.fail(e); });
    }

    function sendRotate(v, o) {
      var m = keysOf(v.id);
      if (!m) return;
      var rec = o.rec;
      // (the older ones only for a new recovery key)
      if (rec && st.damaged.has(v.id)) { VC.wipe(rec.key); U.fail(err('vault_key_damaged')); return; }
      var next = v.keyVersion + 1;
      var used = false; // `tk` is with the keys here (or overwritten): not ended without it
      // the keys of now, copied before anything waits: a lock overwrites those in memory
      var held = new Map();
      try { m.forEach(function (k, kv) { if (rec || kv === v.keyVersion) held.set(kv, VC.ownKey(k)); }); } catch (e) { U.fail(e); return; }
      var tk = VC.newVaultKey();
      var dropHeld = function () { held.forEach(function (k) { VC.wipe(k); }); };
      return Promise.resolve().then(function () {
        var wraps = [];
        var chain = Promise.resolve();
        o.devices.forEach(function (d) { chain = chain.then(function () { return VC.wrapNext(tk, VC.unb64u(d.publicKey), held.get(v.keyVersion), v.id, next).then(function (w) { wraps.push({ deviceId: d.deviceId, wrap: w }); }); }); });
        return chain.then(function () {
          if (!rec) return VC.wrapKey(tk, o.recoveryPub, v.id, next).then(function (w) { return { keyVersion: next, wraps: wraps, recoveryWrap: w }; });
          return Promise.all([VC.recoveryKeyPair(rec.key), VC.recoveryAuth(rec.key)]).then(function (x) {
            var all = new Map(held);
            all.set(next, tk);
            return wrapAll(all, x[0].publicRaw, v.id, x[0].privateKey).then(function (rw) { return { keyVersion: next, wraps: wraps, recovery: { pub: VC.b64u(x[0].publicRaw), auth: x[1], wraps: rw } }; });
          });
        });
      }).then(function (body) { dropHeld(); if (rec) VC.wipe(rec.key); return body; }, function (e) { dropHeld(); if (rec) VC.wipe(rec.key); throw e; }).then(function (body) {
        var send = function () {
          return U.api('POST', 'vaults/' + encodeURIComponent(v.id) + '/rotate', body).then(function (r) {
            var now = st.keys.get(v.id);
            used = true;
            if (now === m) m.set(next, tk);
            else {
              VC.wipe(tk);
              // locked meanwhile and opened again since without the new key: closed, "Entsperren" fetches them all
              if (now && !now.has(next)) { drop(now); st.keys.delete(v.id); forgetNames(v); }
            }
            st.vaults.set(v.id, r.vault);
            U.toast(T('p.v.rotated'));
            U.renderMain();
          });
        };
        if (!rec) return send();
        return showRecovery(rec.text, T('p.v.rotate_recovery_text'), send);
      }).catch(function (e) {
        if (!used) VC.wipe(tk);
        if (e && e.code === 'conflict' && e.extra && e.extra.reason === 'recovery_required') { rotate(v, true); return; }
        if (e && e.code === 'conflict' && e.extra && e.extra.devices) { loadVaults().then(function () { rotate(st.vaults.get(v.id) || v, !!rec); }); return; }
        if (e && e.code === 'cancelled') return;
        U.fail(e);
      });
    }

    // ── a new vault ────────────────────────────────────────

    /**
     * Show a recovery key once: copy, save as text, "kept" → then(onKept). Closed in whatever way before: rejected, 'cancelled' — while
     * onKept is under way only after its answer (what it uses is still needed).
     */
    function showRecovery(text, hint, onKept) {
      return new Promise(function (resolve, reject) {
        var kept = h('input', { type: 'checkbox' });
        var sending = false;
        var closed = false;
        var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
        var go = h('button', { type: 'button', class: 'dp-btn dp-btn-primary', disabled: true, on: { click: function () {
          go.disabled = true;
          if (shownWin()) st.win.stay = []; // (from now on it may count)
          sending = true;
          Promise.resolve(onKept()).then(function (x) { sending = false; resolve(x); if (!closed) U.closeDialog(); }, function (e) { sending = false; if (closed) { reject(e); return; } go.disabled = false; errBox.textContent = U.errText(e); });
        } } }, h('span', { text: T('p.v.recovery_done') }));
        kept.addEventListener('change', function () { go.disabled = !kept.checked; });
        var save = function () {
          if (!window.GC || typeof window.GC.saveFile !== 'function') { U.copyText(text); return; }
          window.GC.saveFile(new Blob([T('p.v.recovery_file', { key: text }) + '\n'], { type: 'text/plain' }), T('p.v.recovery_filename')).catch(function () { U.copyText(text); });
        };
        dlg(T('p.v.recovery_title'), [
          h('p', { class: 'dp-hint', text: hint }),
          h('p', { class: 'dp-recovery', text: text }),
          h('div', { class: 'dp-actions' }, [U.btn(T('p.v.copy'), function () { U.copyText(text); }, { icon: 'copy' }), U.btn(T('p.v.save'), save, { icon: 'download' })]),
          h('label', { class: 'dp-check' }, [kept, h('span', { text: T('p.v.recovery_kept') })]),
          errBox,
          h('div', { class: 'dp-actions' }, [U.btn(T('p.cancel'), U.closeDialog), go]),
        ], { wide: true, stay: ['hidden', 'idle'], onClose: function () { closed = true; if (!sending) reject(err('cancelled')); } });
      });
    }

    /**
     * "Neuer Tresor" (the menu "Neu"): its name and who may open it — my files, the family, a team folder; it goes into the
     * top folder of that area (the server puts it there too), wherever "Neu" was chosen. `from`: the folder shown.
     */
    function create(from) {
      supported().then(function (ok) {
        if (!ok) { dlg(T('p.v.unsupported_title'), [h('p', { class: 'dp-hint', text: T('p.v.unsupported_text') })]); return; }
        var targets = U.vaultTargets();
        if (!targets.length) { U.toast(T('err.forbidden'), 'error'); return; }
        var pick = targets.filter(function (x) { return from && x.areaId === from.areaId; })[0] || targets[0];
        var input = h('input', { class: 'dp-input', type: 'text', value: T('p.v.new_name'), attrs: { maxlength: '255', 'aria-label': T('p.name') } });
        var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
        var choices = h('fieldset', { class: 'dp-choices' }, [h('legend', { class: 'dp-label', text: T('p.v.who') })]);
        targets.forEach(function (x) {
          var radio = h('input', { type: 'radio', checked: x === pick, attrs: { name: 'dp-vault-who', value: x.areaId }, on: { change: function () { pick = x; } } });
          choices.appendChild(h('label', { class: 'dp-choice' }, [radio, h('span', { class: 'dp-choice-tx' }, [h('span', { class: 'dp-name', text: x.label }), h('span', { class: 'dp-meta dp-wrap', text: x.hint })])]));
        });
        var mins = Number(U.prefs().lockMinutes) || 0;
        var go = function () {
          errBox.textContent = '';
          var name = input.value.trim();
          if (!name) { errBox.textContent = T('err.invalid'); return; }
          var target = pick;
          make(target, name).then(function () { /* done or cancelled */ }, function (e) { errBox.textContent = U.errText(e); });
        };
        input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(); });
        dlg(T('p.v.new'), [
          h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.name') }), input]),
          choices,
          h('div', { class: 'dp-note' }, [U.icon('lock'), h('span', { text: mins ? T('p.v.new_note', { minutes: mins }) : T('p.v.new_note_nolock') })]),
          errBox,
          h('div', { class: 'dp-actions' }, [U.btn(T('p.cancel'), U.closeDialog), U.btn(T('p.v.next'), go, { primary: true })]),
        ]);
        input.focus();
        try { input.setSelectionRange(0, input.value.length); } catch (e) { /* not a text field */ }
      });
    }

    /** Make vault `name` in the top folder of `target` ({ areaId, rootId }): the keys here, the recovery key shown first. */
    function make(target, name) {
      return device().then(function (d) {
        var id = VC.newVaultId();
        var tk = VC.newVaultKey();
        var rec = VC.newRecoveryKey();
        return VC.recoveryKeyPair(rec.key).then(function (kp) {
          return Promise.all([VC.encryptName(tk, id, 1, name), VC.wrapKey(tk, kp.publicRaw, id, 1), VC.wrapKey(tk, d.publicRaw, id, 1), VC.recoveryAuth(rec.key)]).then(function (x) {
            return VC.checkWrap(x[1], tk, kp.privateKey, kp.publicRaw, id, 1).then(function () { return VC.checkWrap(x[2], tk, d.privateKey, d.publicRaw, id, 1); }).then(function () { return x; });
          }).then(function (x) {
            VC.wipe(rec.key);
            return { id: id, tk: tk, rec: rec, body: { id: id, parentId: target.rootId, nameCipher: x[0], recoveryPub: VC.b64u(kp.publicRaw), recoveryAuth: x[3], recoveryWrap: x[1],
              device: { publicKey: VC.b64u(d.publicRaw), name: deviceName(), platform: 'web' }, wrap: x[2] } };
          });
        });
      }).then(function (plan) {
        U.closeDialog();
        // the name dialog closes; the recovery key comes next and the vault is made once it is kept
        setTimeout(function () {
          showRecovery(plan.rec.text, T('p.v.recovery_text'), function () {
            var epoch = st.epoch;
            return U.api('POST', 'vaults', plan.body).then(function (r) {
              plan.used = true;
              st.state.set(plan.id, 'approved');
              st.vaults.set(plan.id, r.vault);
              // locked while it was made: there, but closed
              if (st.epoch !== epoch) { VC.wipe(plan.tk); U.toast(T('p.v.created', { name: name })); U.renderNav(); return; }
              st.keys.set(plan.id, new Map([[1, plan.tk]]));
              st.names.set(r.node.id, name);
              st.names.set('vault:' + plan.id, name);
              touch();
              U.toast(T('p.v.created', { name: name }));
              U.renderNav();
            });
          }).catch(function () { if (!plan.used) VC.wipe(plan.tk); /* cancelled: nothing was made */ });
        }, 0);
      });
    }

    // ── inside a vault: folders, names, files ──────────────

    function folderVault() {
      var f = U.S.folder;
      return f && f.encrypted ? st.vaults.get(f.vaultId) : null;
    }

    function newFolder(parent) {
      var v = st.vaults.get(parent.vaultId);
      U.askName(T('p.new_folder'), T('p.new_folder_name'), T('p.create'), function (name) {
        if (taken(name)) return Promise.reject(err('exists'));
        var epoch = st.epoch;
        return VC.encryptName(current(v), v.id, v.keyVersion, name).then(function (c) {
          return put(v, 'POST', 'nodes', { parentId: parent.id, encrypted: true, nameCipher: c, keyVersion: v.keyVersion });
        }).then(function (r) { if (st.epoch === epoch) st.names.set(r.node.id, name); U.reload(); });
      });
    }

    /** A name shown in this folder already (case does not matter) → its node. */
    function taken(name, except) {
      var low = String(name).toLowerCase();
      return (U.S.items || []).filter(function (n) { return n.id !== except && nameOf(n).toLowerCase() === low; })[0] || null;
    }

    function rename(n) {
      var v = st.vaults.get(n.vaultId);
      if (st.odd.has(n.id)) { U.fail(err('vault_odd')); return; }
      U.askName(T('p.rename'), nameOf(n), T('p.save'), function (name) {
        if (taken(name, n.id)) return Promise.reject(err('exists'));
        var epoch = st.epoch;
        return VC.encryptName(current(v), v.id, v.keyVersion, name).then(function (c) {
          return put(v, 'PATCH', 'nodes/' + n.id, { nameCipher: c });
        }).then(function () { if (st.epoch === epoch) st.names.set(n.id, name); U.reload(); U.toast(T('p.renamed')); });
      });
    }

    /**
     * Decrypt file `n` (or one of its versions: `content` of GET …/versions/<vid>/content) in memory → the plaintext
     * chunks (Uint8Array[]). Stops with `cancelled` at the next read once the vault locked or `alive()` says no.
     */
    function decryptParts(n, content, alive, onProgress, odd) {
      var m = keysOf(n.vaultId);
      if (!m) return Promise.reject(err('vault_locked'));
      var epoch = st.epoch;
      var live = function () { return st.epoch === epoch && !!keysOf(n.vaultId) && (!alive || alive()); };
      var got = content ? Promise.resolve(content) : U.api('GET', 'nodes/' + n.id + '/content');
      return got.then(function (c) {
        if (!live()) throw err('cancelled');
        var read = function (a, b) {
          if (!live()) throw err('cancelled');
          return window.GC.mediaBytes(c.url, { start: a, end: b }).then(function (x) {
            if (!live()) throw err('cancelled');
            return new Uint8Array(x.data);
          });
        };
        var all = function (keys) { return VC.decryptContent(keys, n.vaultId, read, c.size, { window: READ_WINDOW, onProgress: onProgress }); };
        if (odd) return VC.unprotected(function (tk) { return all(function () { return tk; }); });
        return all(m).catch(function (e) {
          if (!e || e.code !== 'decrypt' || !live()) throw e;
          // not made with the vault's key: marked, and only shown from there
          return probeContent(n).then(function (s) { return s; }, function () { return null; }).then(function (s) {
            if (s !== 'odd' || st.epoch !== epoch) throw e;
            st.odd.set(n.id, { node: n, name: (st.odd.get(n.id) || {}).name || null, content: true });
            U.renderMain();
            throw err('vault_odd');
          });
        });
      });
    }

    /** "Herunterladen": file `n` (or a version) decrypted here → a download (the plaintext leaves the tab on purpose). */
    function download(n, content, odd, seen) {
      if (!keysOf(n.vaultId)) { U.toast(T('p.v.locked_title'), 'error'); return; }
      var name = odd && odd.name ? odd.name : nameOf(n);
      U.toast(T('p.v.decrypting'));
      decryptParts(n, content, null, null, !!(odd && odd.content)).then(function (parts) {
        var blob = new Blob(parts, { type: 'application/octet-stream' });
        return (odd && odd.content ? digest(parts) : Promise.resolve(null)).then(function (d) {
          parts.forEach(function (p) { p.fill(0); });
          if (d) odd.seen = d;
          return blob;
        });
      }).then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = h('a', { attrs: { href: url, download: name, rel: 'noopener' } });
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        if (seen) seen();
      }).catch(function (e) { if (e && e.code === 'cancelled') return; if (e && e.code === 'vault_odd' && oddHere().length) { showOdd(); return; } U.toast(e && e.code === 'decrypt' ? T('p.v.unreadable') : U.errText(e), 'error'); });
    }

    /** "Öffnen": file `n` (or a version) in the viewer — decrypted in memory, never a file (ui/vaultview.js, 1.22.0). */
    function view(n, content) {
      if (!keysOf(n.vaultId)) { U.toast(T('p.v.locked_title'), 'error'); return; }
      var epoch = st.epoch;
      touch();
      viewer().then(function (vv) {
        // locked while the viewer came: nothing opens
        if (st.epoch !== epoch || !keysOf(n.vaultId)) return;
        vv.open(n, nameOf(n), content || null);
      }, function (e) { U.toast(e && e.code === 'viewer_failed' ? T('p.v.viewer_failed') : U.errText(e), 'error'); });
    }

    /**
     * An upload into a vault folder (portal.js pump): encrypt here, GC.upload the ciphertext, commit with the encrypted
     * name. A name shown in the folder already asks like any upload (a new version, both, skip). → 'done' | 'skipped'
     */
    function upload(u, askConflict) {
      var v = st.vaults.get(u.vaultId);
      if (!v || !current(v)) return Promise.reject(err('vault_locked'));
      if (u.file.size > MAX_UPLOAD) return Promise.reject(err('vault_too_large'));
      var same = u.parentId === (U.S.folder && U.S.folder.id) ? taken(u.file.name) : null;
      var choice = same ? (U.S.conflictAll ? Promise.resolve(U.S.conflictAll) : askConflict(u.file.name, same.isDir)) : Promise.resolve(null);
      return choice.then(function (c) {
        if (c === 'skip') return 'skipped';
        if (same && same.isDir && c === 'version') c = 'rename';
        var asVersion = same && c === 'version';
        var name = asVersion ? u.file.name : (same ? freeName(u.file.name) : u.file.name);
        // one key for the content and the name that follows it: the vault may be locked before the file is up
        var tk = VC.ownKey(current(v));
        var epoch = st.epoch;
        var end = function () { VC.wipe(tk); };
        return VC.encryptContent(tk, v.id, v.keyVersion, u.file, { onProgress: function (done) { u.loaded = Math.round(done / 2); U.renderUploads(); } }).then(function (parts) {
          var blob = new Blob(parts, { type: 'application/octet-stream' });
          return window.GC.upload(blob, { onProgress: function (p) { u.loaded = Math.round(u.file.size / 2 + ((p && p.loaded) || 0) / 2); U.renderUploads(); } });
        }).then(function (up) {
          return VC.encryptName(tk, v.id, v.keyVersion, name).then(function (c2) {
            var body = { mediaId: up.mediaId, parentId: u.parentId, encrypted: true, nameCipher: c2, keyVersion: v.keyVersion, mtime: u.file.lastModified || undefined };
            if (asVersion) { body.name = same.name; body.onConflict = 'version'; }
            return put(v, 'POST', 'uploads/commit', body);
          });
        }).then(function (r) { end(); if (st.epoch === epoch) st.names.set(r.node.id, name); return 'done'; }, function (e) { end(); throw e; });
      });
    }
    function freeName(name) {
      var dot = name.lastIndexOf('.');
      var base = dot > 0 ? name.slice(0, dot) : name;
      var ext = dot > 0 ? name.slice(dot) : '';
      for (var i = 2; i < 1000; i++) { var c = base + ' (' + i + ')' + ext; if (!taken(c)) return c; }
      return name;
    }

    /** Names of trashed or listed vault nodes (the trash, the storage page): decrypted where a key is here. */
    function names(items) {
      var by = {};
      (items || []).forEach(function (n) { if (n && n.encrypted) (by[n.vaultId] = by[n.vaultId] || []).push(n); });
      var ids = Object.keys(by);
      if (!ids.length) return Promise.resolve();
      return prepare(null, items).then(function () { return Promise.all(ids.map(function (id) { return decryptNames(id, by[id]); })); });
    }

    // ── "Tresor löschen" (since 1.35.0, feature vaultDelete) ─

    /** Its keys overwritten, its names forgotten — the vault is gone (deleted here or elsewhere). */
    function forgetVault(id) {
      var v = st.vaults.get(id);
      var m = st.keys.get(id);
      if (m) { m.forEach(function (tk) { try { VC.wipe(tk); } catch (e) { /* not a byte array */ } }); m.clear(); }
      st.keys.delete(id);
      st.state.delete(id);
      st.vaults.delete(id);
      if (v) { st.names.delete(v.nodeId); st.names.delete('vault:' + id); }
    }

    /** Is the folder shown in vault `id`? */
    function showing(id) { var f = U.S.folder; return !!(f && f.encrypted && f.vaultId === id); }

    /** The menu of a vault (⋯ in the vault, a right click in the menu "Tresore"): lock, "Tresor löschen …". */
    function menu(id) {
      var v = st.vaults.get(id);
      if (!v) return;
      var items = [];
      var item = function (ic, label, hint, fn, danger) {
        items.push(h('button', { type: 'button', class: danger ? 'is-danger' : '', on: { click: function () { U.closeDialog(); fn(); } } }, [U.icon(ic),
          hint ? h('span', { class: 'dp-menu-tx' }, [h('span', { text: label }), h('span', { class: 'dp-meta', text: hint })]) : h('span', { text: label })]));
      };
      if (keysOf(id)) item('lock', T('p.v.lock'), null, function () { lockAll('manual'); });
      if (keysOf(id) && (U.areaOf(v.areaId) || {}).role !== 'read') item('key', T('p.v.recovery_new'), T('p.v.recovery_new_hint'), function () { newRecovery(v); });
      if (U.has('vaultDelete')) {
        if (items.length) items.push(h('hr', { class: 'dp-menu-sep' }));
        item('trash', T('p.v.delete'), T('p.v.delete_hint'), function () { remove(id); }, true);
      }
      if (!items.length) return;
      var name = keysOf(id) && st.names.get('vault:' + id);
      dlg(name || T('p.v.locked_name'), [h('div', { class: 'dp-menu' }, items)], { sub: U.vaultScope(U.areaOf(v.areaId)) });
    }

    /** "Tresor löschen …": what goes, who it touches, the name (or the word) typed — then at once and for good. */
    function remove(id) {
      var v = st.vaults.get(id);
      if (!v) return;
      U.api('GET', 'vaults/' + encodeURIComponent(id) + '/summary').then(function (r) {
        var s = r.summary;
        if (s.local && s.local.length) { blocked(v, s.local); return null; }
        if (!s.ways || !s.ways.length) { dlg(T('p.v.delete_title_locked'), [h('p', { class: 'dp-hint', text: T('p.v.delete_not_allowed') }), h('div', { class: 'dp-actions' }, [U.btn(T('p.close'), U.closeDialog, { primary: true })])]); return null; }
        // this browser approved: unlock it first (the name to type); else (1.37.0) an approved device of mine elsewhere or a
        // manager / a parent — the confirmation alone; else the recovery key
        var mine = s.ways.indexOf('device') >= 0 ? supported().then(function (ok) { return ok ? probe(v) : 'none'; }).catch(function () { return 'none'; }) : Promise.resolve('none');
        return mine.then(function (state) {
          if (state === 'approved' && !keysOf(id)) return unlock(v).then(function () { touch(); return vaultName(v); }).then(function () { return 'device'; });
          if (state === 'approved') return 'device';
          if (s.ways.indexOf('member') >= 0) return 'member';
          return s.ways.indexOf('manage') >= 0 ? 'manage' : (s.ways.indexOf('recovery') >= 0 ? 'recovery' : null);
        }).then(function (how) {
          if (!how) { dlg(T('p.v.delete_title_locked'), [h('p', { class: 'dp-hint', text: T('p.v.delete_not_allowed') }), h('div', { class: 'dp-actions' }, [U.btn(T('p.close'), U.closeDialog, { primary: true })])]); return; }
          confirmRemove(v, s, how);
        });
      }).catch(U.fail);
    }

    function confirmRemove(v, s, how) {
      var name = how === 'device' ? st.names.get('vault:' + v.id) || null : null;
      var word = name || T('p.v.delete_word');
      var a = U.areaOf(v.areaId);
      var scope = s.keyless ? T('p.v.delete_keyless') : s.scope === 'mine' ? T('p.v.delete_private') : U.vaultScope(a) + ' · ' + U.P('p.v.people_n', s.people);
      var fam = s.scope === 'family';
      var text = how === 'manage' ? T(s.keyless ? (fam ? 'p.v.delete_text_keyless_family' : 'p.v.delete_text_keyless') : (fam ? 'p.v.delete_text_manage_family' : 'p.v.delete_text_manage'))
        : s.scope === 'mine' ? T('p.v.delete_text') : T('p.v.delete_text_shared');
      var input = h('input', { class: 'dp-input', type: 'text', attrs: { autocomplete: 'off', spellcheck: 'false', 'aria-label': name ? T('p.v.delete_type_name') : T('p.v.delete_type_word', { word: word }) } });
      var key = how === 'recovery' ? h('textarea', { class: 'dp-input dp-recovery-in', attrs: { rows: '3', spellcheck: 'false', autocomplete: 'off', 'aria-label': T('p.v.recovery_key') } }) : null;
      var errBox = h('p', { class: 'dp-err', attrs: { role: 'alert' } });
      var busy = false;
      var go = h('button', { type: 'button', class: 'dp-btn dp-btn-crit', disabled: true, on: { click: function () { send(); } } }, [U.icon('trash'), h('span', { text: T('p.v.delete_go') })]);
      var ready = function () { return input.value.trim().normalize('NFC') === word.normalize('NFC') && (!key || key.value.trim().length > 0); };
      var check = function () { go.disabled = busy || !ready(); };
      input.addEventListener('input', check);
      if (key) key.addEventListener('input', check);
      input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ready()) send(); });
      function send() {
        if (busy || !ready()) return;
        busy = true;
        check();
        errBox.textContent = '';
        body(v, how, key).then(function (b) {
          return U.api('DELETE', 'vaults/' + encodeURIComponent(v.id), b);
        }).then(function () {
          var here = showing(v.id);
          forgetVault(v.id);
          U.closeDialog();
          U.toast(name ? T('p.v.deleted', { name: name }) : T('p.v.deleted_plain'));
          if (here) U.leaveVault(); else U.renderNav();
        }, function (e) {
          busy = false;
          check();
          if (e && e.code === 'local_only' && e.extra && Array.isArray(e.extra.folders)) { blocked(v, e.extra.folders); return; }
          errBox.textContent = e && (e.code === 'recovery_wrong' || e.code === 'decrypt' || (e.extra && e.extra.reason === 'recovery_auth')) ? T('p.v.recovery_wrong') : U.errText(e);
        });
      }
      dlg(name ? T('p.v.delete_title', { name: name }) : T('p.v.delete_title_locked'), [
        h('div', { class: 'dp-vault-facts' }, [h('div', { text: U.P('p.v.files_n', s.files) + ' · ' + U.fmtSize(s.bytes) }), h('div', { class: 'dp-meta', text: scope })]),
        h('p', { class: 'dp-hint', text: text }),
        s.keyless ? null : h('p', { class: 'dp-hint', text: T('p.v.delete_offline') }),
        key ? h('p', { class: 'dp-hint', text: T('p.v.delete_recovery_text') }) : null,
        how === 'member' ? h('p', { class: 'dp-hint', text: T('p.v.delete_member_text') }) : null,
        key ? h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: T('p.v.recovery_key') }), key]) : null,
        h('label', { class: 'dp-field' }, [h('span', { class: 'dp-label', text: name ? T('p.v.delete_type_name') : T('p.v.delete_type_word', { word: word }) }), input]),
        errBox,
        h('div', { class: 'dp-actions' }, [U.btn(T('p.cancel'), U.closeDialog), go]),
      ], { stay: key ? ['hidden'] : [] });
      (key || input).focus();
    }

    /** The body of DELETE vaults/<id>: the device's proof (the challenge opened here), the recovery key's, or none ('member', 'manage'). */
    function body(v, how, keyBox) {
      var b = { confirm: 'DELETE' };
      if (how === 'device') {
        return device().then(function (d) {
          return U.api('POST', 'vaults/' + encodeURIComponent(v.id) + '/challenge', { deviceId: d.id }).then(function (r) {
            var raw = VC.unb64u(r.challenge);
            var info = new TextEncoder().encode('gcdrive-v1:local-proof:' + v.id + ':' + d.id);
            return VC.hpkeOpen(d.privateKey, d.publicRaw, info, new Uint8Array(0), raw.subarray(1));
          }).then(function (secret) {
            b.deviceId = d.id;
            b.proof = VC.b64u(secret);
            VC.wipe(secret);
            return b;
          });
        });
      }
      if (how === 'recovery') {
        var k;
        try { k = VC.parseRecoveryKey(keyBox.value); } catch (e) { return Promise.reject(err('recovery_wrong')); }
        return VC.recoveryAuth(k).then(function (auth) { VC.wipe(k); b.recoveryAuth = auth; return b; });
      }
      return Promise.resolve(b);
    }

    /** "Noch nicht möglich": the folders of "Nur auf diesem Gerät" and their devices (names decrypted where a key is here). */
    function blocked(v, folders) {
      var m = keysOf(v.id);
      var epoch = st.epoch;
      Promise.all(folders.map(function (f) {
        if (!m || !f.nameCipher) return Promise.resolve(T('p.v.locked_name'));
        return VC.decryptName(m, v.id, f.nameCipher).catch(function () { return T('p.v.unreadable'); });
      })).then(function (names) {
        if (st.epoch !== epoch) names = names.map(function () { return T('p.v.locked_name'); }); // (locked meanwhile)
        var list = h('ul', { class: 'dp-vault-local' }, folders.map(function (f, i) {
          return h('li', null, [U.icon('folder'), h('b', { text: names[i] }), h('span', { class: 'dp-meta', text: T('p.v.delete_on_device', { device: f.deviceName || T('p.v.delete_device_unknown') }) })]);
        }));
        dlg(T('p.v.delete_blocked_title'), [h('p', { class: 'dp-hint', text: T('p.v.delete_blocked_text') }), list, h('p', { class: 'dp-hint', text: T('p.v.delete_blocked_hint') }),
          h('div', { class: 'dp-actions' }, [U.btn(T('p.close'), U.closeDialog, { primary: true })])]);
      });
    }

    /** A live event 'vault': a request, an approval, a new key, a vault deleted — load the vaults again. */
    function onEvent(d) {
      if (!d || !d.vault) return;
      if (d.event === 'approved') st.state.delete(d.vault);
      // deleted (here or elsewhere, since 1.35.0): its keys go, a vault shown closes
      if (d.event === 'deleted') {
        var here = showing(d.vault);
        var known = st.vaults.has(d.vault);
        forgetVault(d.vault);
        if (here) { U.toast(T('p.v.deleted_elsewhere')); U.leaveVault(); }
        else if (known) U.renderNav();
      }
      loadVaults().then(function () {
        var v = st.vaults.get(d.vault);
        // a new key while the vault is open here: its keys again (it stays open)
        if (d.event === 'rotated' && v && keysOf(d.vault)) return unlock(v).then(function () { U.renderNav(); U.reload(); });
        U.renderNav();
        var f = U.S.folder;
        if (f && f.encrypted && f.vaultId === d.vault) U.renderMain();
      }).catch(function () { /* later */ });
    }

    return {
      cached: function (id) { return st.names.has(id) ? st.names.get(id) : null; },
      supported: supported, nameOf: nameOf, isOdd: function (n) { return !!n && st.odd.has(n.id); }, prepare: prepare, renderLocked: renderLocked, banner: banner, create: create, newFolder: newFolder,
      rename: rename, download: download, view: view, viewer: function () { return VV; }, upload: upload, names: names, onEvent: onEvent, folderVault: folderVault, keysOf: keysOf,
      load: loadVaults, list: list, touch: touch, lockAll: lockAll, anyOpen: anyOpen, deviceInfo: deviceInfo,
      // since 1.35.0: the menu of a vault and "Tresor löschen …"
      menu: menu, remove: remove,
    };
  }

  window.DriveVault = { attach: attach };
}());
