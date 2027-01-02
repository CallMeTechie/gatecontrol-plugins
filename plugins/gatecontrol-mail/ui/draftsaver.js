/*
 * What is written in a mail → its draft at the server (1.26.0). One request at a time, each with the draft's rev: a change made elsewhere is
 * never written over unseen. A request that fails is made again by itself; where its answer was lost the draft says whose change it has
 * (saveKey). A new mail becomes a draft with the first thing in it, once (clientKey). No DOM in here (test/draftsaver.test.js).
 *
 * o: { draft (id null: a new mail), api(method, path, body), fields() → the body without attachments, key() → a new key,
 *      touched (something is in it already that nobody saved), setTimeout, clearTimeout,
 *      shown(draft): what the server has now, state('saved' | 'saving' | 'unsaved'), unsaved(on): something hangs (GC.unsaved),
 *      failed(e): said to the person, conflict(draft | null, e): changed elsewhere, or no longer there — nothing is sent until answered }
 */
(function (root) {
  'use strict';

  var WAIT = 2000, AGAIN = 5000, SLOW = 5000, MAX = 30000;
  // the server said no: nothing of it is there, and a second try ends the same way
  var NO = ['invalid', 'too_large', 'infected', 'scan_blocked', 'quarantined', 'attachment_removed', 'unsupported_type', 'forbidden', 'not_found', 'not_waiting', 'no_seat'];

  function draftSaver(o) {
    var d = o.draft;
    var id = d.id || null;
    var rev = d.rev || null;
    var atts = (d.attachments || []).map(function (x) { return { id: x.id }; });
    var add = [];          // attachments not with the draft yet
    var clientKey = o.key();
    var raw = function () { return JSON.stringify([o.fields(), atts]); };
    var saved = o.touched ? null : raw();
    var touched = !!o.touched;
    var own = {};          // every saveKey given out here: a draft whose last change has one of them was changed by nobody else
    var newest = null;     // the last one
    var unsure = false;    // a request had no answer: it may have arrived
    var running = null;
    var under = null;      // the request under way: { key, rev, raw }
    var behind = null;     // what last() sent behind it: { key, raw }
    var held = false, over = false;
    var timer = null;
    function clean() { return raw() === saved && !add.length && !unsure; }
    function within(p) {
      return new Promise(function (resolve, reject) {
        var t = o.setTimeout(function () { reject(Object.assign(new Error('timeout'), { code: 'network' })); }, MAX);
        p.then(function (x) { o.clearTimeout(t); resolve(x); }, function (e) { o.clearTimeout(t); reject(e); });
      });
    }
    /**
     * The first save had no answer, and another device has written in the draft since: asked as for any other change elsewhere. (`unsure`
     * stays: drop() names the draft by its clientKey, its id is not taken over before the person answered.)
     */
    function elsewhere(x) {
      var e = Object.assign(new Error('conflict'), { code: 'conflict', extra: { draft: x } });
      held = unsure = true;
      o.conflict(x, e);
      return e;
    }
    function without(list, gone) { return list.filter(function (x) { return gone.indexOf(x) < 0; }); }
    /** The draft as the server has it now. */
    function take(x) {
      id = x.id;
      rev = x.rev || null;
      var was = raw() === saved;
      atts = (x.attachments || []).map(function (a) { return { id: a.id }; });
      // (each has a key of its own: one whose answer was lost is known again)
      var there = (x.attachments || []).map(function (a) { return a.key; });
      add = add.filter(function (a) { return there.indexOf(a.key) < 0; });
      if (was) saved = raw();
      o.shown(x);
    }
    function request(key, more, files) {
      own[key] = true;
      newest = key;
      // (right behind a request under way its attachments are not known yet: files null, they stay as they are)
      var body = Object.assign({}, o.fields(), files ? { attachments: atts.concat(files) } : {}, { saveKey: key }, more);
      return id ? o.api('PUT', 'drafts/' + id, body) : o.api('POST', 'drafts', Object.assign(body, { clientKey: clientKey }, d.mode ? { mode: d.mode, replyTo: d.replyTo } : {}));
    }
    function once(tries) {
      var key = o.key();
      var files = add.slice();
      var text = JSON.stringify(o.fields());
      under = { key: key, rev: rev, id: id };
      return within(request(key, id && rev ? { rev: rev } : {}, files)).then(function (r) {
        under = null;
        var x = r.draft;
        // made by a request before whose answer was lost: what is typed by now goes in next
        var older = r.existing && x.saveKey !== key;
        if (older && !own[x.saveKey]) throw elsewhere(x);
        unsure = false;
        take(x);
        if (older) return once((tries || 0) + 1);
        saved = JSON.stringify([JSON.parse(text), atts]);
        return x;
      }, function (e) {
        under = null;
        var code = (e && e.code) || 'failed';
        // (a draft of its own again, and the mail it answers is gone too)
        if (!id && d.mode && code === 'not_found') { d = Object.assign({}, d, { mode: null }); return once(tries); }
        var now = code === 'conflict' && e.extra && e.extra.draft;
        if (now) {
          if (behind && now.saveKey === behind.key) { take(now); return now; } // (sent behind this one, and faster)
          if (own[now.saveKey] && !(tries >= 3)) { take(now); return once((tries || 0) + 1); }
        }
        if (now || (id && (code === 'not_found' || code === 'not_waiting'))) {
          held = true;
          unsure = false;
          o.conflict(now || null, e);
        } else if (e && e.extra && e.extra.rev) { // the text is in, an attachment was refused
          rev = e.extra.rev;
          add = without(add, files);
          unsure = false;
          saved = JSON.stringify([JSON.parse(text), atts]);
        } else if (NO.indexOf(code) >= 0) { // (an address that is none: the attachments have nothing to do with it)
          if (code !== 'invalid' || !e.extra || !e.extra.field || e.extra.field === 'attachments') add = without(add, files);
        }
        else unsure = true;
        throw e;
      });
    }
    function free() { return running ? running.then(function () {}, function () {}).then(free) : Promise.resolve(); }
    function save(all) {
      o.clearTimeout(timer);
      return free().then(function () {
        if (running) return save(all);
        if (over) return null;
        if (held) throw Object.assign(new Error('conflict'), { code: 'conflict', held: true });
        if (clean()) { o.state('saved'); o.unsaved(false); return d.id === null && !id ? null : { id: id, rev: rev }; }
        o.state('saving');
        var slow = o.setTimeout(function () { o.unsaved(true); }, SLOW);
        var p = once(0).then(function () {
          if (running === p) running = null;
          o.clearTimeout(slow);
          o.unsaved(false);
          o.state(clean() ? 'saved' : 'saving');
        }, function (e) {
          if (running === p) running = null;
          o.clearTimeout(slow);
          o.unsaved(true);
          o.state('unsaved');
          throw e;
        });
        running = p;
        return p.then(function () {
          if (all) return save(true);
          if (!clean()) later();
          return { id: id, rev: rev };
        }, function (e) {
          if (!over) {
            if (!held) o.failed(e);
            if (!held && (e.extra && e.extra.rev ? !clean() : NO.indexOf(e.code) < 0)) later(AGAIN);
          }
          throw e;
        });
      });
    }
    function later(ms) { o.clearTimeout(timer); if (!over && !held) timer = o.setTimeout(function () { save(false).catch(function () {}); }, ms || WAIT); }
    return {
      /** Something was typed or chosen. */
      changed: function () {
        if (clean()) return;
        touched = true;
        if (!held) o.state('saving');
        later();
      },
      save: save,
      attach: function (list) {
        touched = true;
        add = add.concat(list.map(function (x) { return Object.assign({}, x, { key: o.key() }); }));
        return save(true);
      },
      detach: function (attId) { touched = true; atts = atts.filter(function (x) { return x.id !== attId; }); return save(true); },
      touched: function () { return touched; },
      files: function () { return atts.length + add.length; },
      at: function () { return { id: id, rev: rev }; },
      /** Is the draft, as the server has it now, as this one left it (nobody changed it elsewhere)? */
      ours: function (x) { return (x.id === id && x.rev === rev) || own[x.saveKey] === true; },
      /** After conflict(): this text goes over the other one; without `now` (gone) it becomes a draft of its own. */
      mine: function (now) {
        held = false;
        if (now) take(now); else { id = null; rev = null; clientKey = o.key(); atts = []; }
        saved = null;
        return save(true);
      },
      /** Nothing more is saved → { id, rev, maybe } of the draft there is, once the request under way is done; maybe: one may be there, made with this clientKey. */
      drop: function () {
        over = true;
        o.clearTimeout(timer);
        o.unsaved(false);
        return free().then(function () { o.unsaved(false); return { id: id, rev: rev, maybe: !id && unsure ? clientKey : null }; });
      },
      /** The page may be gone in a moment: what is typed goes out at once, also right behind a request under way (`after`). */
      last: function () {
        if (over || held || behind || clean()) return;
        if (running && !under) return;
        var key = o.key();
        var mine = behind = { key: key, raw: raw() };
        var files = running ? null : add.slice();
        var sent = within(request(key, running ? { rev: under.rev, after: under.key } : id && rev ? { rev: rev } : {}, files));
        sent.catch(function () {});
        var p = (running || Promise.resolve()).then(function () {}, function () {}).then(function () { return sent; }).then(function (r) {
          var x = r.draft;
          if (newest !== key) return;             // (another one went out meanwhile: what this one says may be older)
          if (r.existing && !own[x.saveKey]) { o.unsaved(true); o.state('unsaved'); elsewhere(x); return; }
          var ours = x.saveKey === key;           // else: a draft made before whose answer was lost, this text is not in it
          if (ours) unsure = false;
          var same = ours && raw() === mine.raw;
          take(x);
          saved = same ? raw() : null;
        }, function (e) { if (!e || NO.indexOf(e.code) < 0) unsure = true; }).then(function () { behind = null; if (running === p) running = null; });
        running = p;
        later(1000);
      },
    };
  }

  root.MailDraft = { draftSaver: draftSaver };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MailDraft;
}(typeof window !== 'undefined' ? window : globalThis));
