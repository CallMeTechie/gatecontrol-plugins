'use strict';

// The editor of a note (ui/portal.js editNote): one request at a time, and whatever happens to one — slow, failed, its answer
// lost — what was typed is saved by the next one; closing the note saves too. A plain note and one of a Tresor notebook.

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../server/ui');
const VC = require('../ui/vaultcrypto');
const { withHost, ANNA } = require('./helpers');
const { createWindow } = require('./fake-dom');
const { oddName, oddContent } = require('./vault-odd');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, n = 800) {
  for (let i = 0; i < n; i++) { const v = await fn(); if (v) return v; await pause(3); }
  throw new Error('timed out waiting for ' + what);
}
const textOf = (n) => (n.nodeType === 3 ? n.data : n.childNodes.map(textOf).join(''));
const join = (parts) => Buffer.concat(parts.map((x) => Buffer.from(x)));

/** The page with two notes, `vault`: in a Tresor notebook. The waits of the editor are short here (2.5 s → 25 ms, 30 s → 300 ms). */
async function page(vault, fn, slower = 1) {
  const h = await withHost();
  let f;
  try {
    const kp = await VC.generateDeviceKey();
    const raw = await VC.exportPublic(kp.publicKey);
    const id = VC.newVaultId();
    const tk = VC.newVaultKey();
    const keys = new Map([[1, tk]]);
    let make = (title, body) => h.ok(ANNA, 'POST', 'notes', { title, body, area: 'private' }).then((r) => r.note);
    let read = (n) => h.ok(ANNA, 'GET', 'notes/' + n.id).then((r) => ({ title: r.note.title, body: r.note.body }));
    let write = (n, title, body) => h.ok(ANNA, 'PATCH', 'notes/' + n.id, { title, body });
    if (vault) {
      const rec = VC.newRecoveryKey();
      const rk = await VC.recoveryKeyPair(rec.key);
      const made = await h.ok(ANNA, 'POST', 'vaults', { id, area: 'private', nameCipher: await VC.encryptName(tk, id, 1, 'Privates'), recoveryPub: VC.b64u(rk.publicRaw), recoveryAuth: await VC.recoveryAuth(rec.key),
        recoveryWrap: await VC.wrapKey(tk, rk.publicRaw, id, 1), device: { publicKey: VC.b64u(raw), name: 'Browser', platform: 'web' }, wrap: await VC.wrapKey(tk, raw, id, 1) });
      const seal = async (title, body) => ({ titleCipher: await VC.encryptName(tk, id, 1, title), cipher: VC.b64u(join(await VC.encryptContent(tk, id, 1, Buffer.from(body)))), keyVersion: 1 });
      make = async (title, body) => (await h.ok(ANNA, 'POST', 'notes', { notebookId: made.notebook.id, ...(await seal(title, body)) })).note;
      write = async (n, title, body) => h.ok(ANNA, 'PATCH', 'notes/' + n.id, await seal(title, body));
      read = async (n) => {
        const { note } = await h.ok(ANNA, 'GET', 'notes/' + n.id);
        const b = Buffer.from(note.cipher, 'base64url');
        return { title: await VC.decryptName(keys, id, note.titleCipher), body: join(await VC.decryptContent(keys, id, async (x, y) => new Uint8Array(b.subarray(x, y + 1)), b.length)).toString() };
      };
    }
    const note = await make('Eins', 'Anfang');
    await make('Zwei', 'Andere');
    const net = { how: null, patches: 0, busy: 0, most: 0 };
    const told = [];
    f = createWindow(ui.render({ view: 'portal', lang: 'de', user: { id: ANNA.id, loggedIn: true } }), {
      async call(method, p, body) {
        const [pth, qs] = String(p).split('?');
        const patch = method === 'PATCH' && /^notes\//.test(pth);
        const how = patch ? net.how : null;
        if (patch) { net.patches++; net.busy++; net.most = Math.max(net.most, net.busy); }
        try {
          if (how) await how('before');
          if (method === 'GET' && /^notes\/\d+$/.test(pth) && net.look) await net.look();
          const r = await h.host.request({ method, path: pth, body: body === undefined ? null : body, query: Object.fromEntries(new URLSearchParams(qs || '')), user: { ...ANNA, portal: true, loggedIn: true }, lang: 'de' });
          if (how) await how('after');
          if (r.status !== 200) throw Object.assign(new Error('http ' + r.status), { status: r.status, data: r.json });
          return r.json;
        } finally { if (patch) net.busy--; }
      },
      unsaved: (x) => told.push(x),
      on() {}, upload: async () => ({ mediaId: 'x' }),
      keys: { get: async () => ({ privateKey: kp.privateKey, publicKey: kp.publicKey }), put: async () => true },
    });
    f.window.navigator = { userAgent: 'test' };
    f.window.Uint8Array = Uint8Array;
    f.window.document.createElement('template');
    const st = f.window.setTimeout;
    f.window.setTimeout = (g, ms, ...z) => st(g, ms >= 200 && ms < 60000 ? (ms / 100) * slower : ms, ...z);
    f.run();
    const all = () => f.document.body.all();
    const button = (re) => all().filter((x) => x.localName === 'button' && re.test(textOf(x).trim())).pop() || null;
    const card = (title) => all().find((x) => (x.className || '').split(' ')[0] === 'na-nc' && textOf(x).startsWith(title));
    (await until('the menu', () => button(vault ? /^(Tresor|Privates)\d*$/ : /^Alle Notizen\d*$/))).click();
    const ta = () => all().find((x) => x.localName === 'textarea' && (x.className || '').includes('na-editor'));
    const title = () => ta().parentNode.all().find((x) => x.localName === 'input');
    const edit = async () => {
      (await until('the note', () => card('Eins') || card('Neuer Titel'))).click();
      (await until('the tools', () => button(/^Bearbeiten$/))).click();
      await until('the editor', ta);
    };
    await edit();
    const leave = async () => { button(/^Abbrechen$/).click(); await until('left', () => !ta()); };
    const type = (node, v) => { node.value = v; node.dispatchEvent({ type: 'input', target: node }); };
    const has = (body, t2) => until(`"${body}"${t2 ? ` / "${t2}"` : ''} saved`, async () => { const x = await read(note); return x.body === body && (!t2 || x.title === t2); });
    await fn({ net, ta, title, type, has, read: () => read(note), write: (t2, b) => write(note, t2, b), button, card, edit, all, f, leave, told, later: pause, h, note, id, tk });
  } finally { if (f) f.stop(); await h.close(); }
}
const gone = () => Object.assign(new Error('network'), { code: 'network', status: 0 });
const said = (all, re) => all().some((x) => x.childNodes && x.childNodes.length === 1 && re.test(textOf(x)));

for (const vault of [false, true]) {
  describe(vault ? 'editor: a note of a Tresor notebook' : 'editor: a plain note', () => {
    test('typed on while a slow request is under way: one request at a time, the last text is there', () => page(vault, async ({ net, ta, type, has }) => {
      let wait = 150;
      net.how = async (when) => { if (when === 'before') { const ms = wait; wait = 0; await pause(ms); } };
      type(ta(), 'A');
      await until('sent', () => net.patches === 1);
      type(ta(), 'AB');
      await pause(300);
      await has('AB');
      assert.equal(net.most, 1);
    }));

    test('the request fails: saved without typing on', () => page(vault, async ({ net, ta, type, has }) => {
      let n = 0;
      net.how = async (when) => { if (when === 'before' && n++ < 2) throw gone(); };
      type(ta(), 'Nach dem Fehler');
      await has('Nach dem Fehler');
    }));

    test('the answer is lost: what comes after is saved; a change of somebody else is not overwritten', () => page(vault, async ({ net, ta, type, has, write, read, all }) => {
      let n = 0;
      net.how = async (when) => { if (when === 'after' && n++ < 1) throw gone(); };
      type(ta(), 'Erster Stand');
      await until('sent', () => net.patches === 1);
      await pause(15);
      type(ta(), 'Zweiter Stand');
      await has('Zweiter Stand');
      await pause(60);
      await write('Eins', 'Vom Handy');
      type(ta(), 'Dritter Stand');
      await until('said', () => said(all, /inzwischen/));
      assert.equal((await read()).body, 'Vom Handy');
    }));

    test('no answer ever comes: the next request goes out', () => page(vault, async ({ net, ta, type, has }) => {
      let n = 0;
      net.how = async (when) => { if (when === 'before' && n++ < 1) await new Promise(() => {}); };
      type(ta(), 'Hängt');
      await until('sent', () => net.patches === 1);
      type(ta(), 'Hängt nicht');
      await has('Hängt nicht');
    }));

    test('another note opened during a request: title and text are saved', () => page(vault, async ({ net, ta, title, type, has, card }) => {
      net.how = async (when) => { if (when === 'before') await pause(40); };
      type(title(), 'Neuer Titel');
      type(ta(), 'Unterwegs');
      await until('sent', () => net.patches === 1);
      type(ta(), 'Unterwegs und weiter');
      card('Zwei').click();
      await has('Unterwegs und weiter', 'Neuer Titel');
    }));

    test('only the title typed, then another note opened: saved', () => page(vault, async ({ title, type, has, card }) => {
      type(title(), 'Nur der Titel');
      card('Zwei').click();
      await has('Anfang', 'Nur der Titel');
    }));

    test('closed and the request fails: said, and the text is there again', () => page(vault, async ({ net, ta, type, has, card, all }) => {
      net.how = async () => { throw gone(); };
      type(ta(), 'Nicht verloren');
      card('Zwei').click();
      await until('said', () => said(all, /nicht gespeichert/));
      net.how = null;
      card('Eins').click();
      await until('the editor', ta);
      assert.equal(ta().value, 'Nicht verloren');
      await has('Nicht verloren');
    }));

    test('the tab hidden: saved at once', () => page(vault, async ({ net, ta, type, has, f }) => {
      type(ta(), 'Tab gewechselt');
      Object.defineProperty(f.document, 'hidden', { value: true });
      for (const g of f.document.docListeners.visibilitychange) g({ type: 'visibilitychange' });
      await until('sent', () => net.patches === 1); // (its own pause would be 2.5 s here)
      await has('Tab gewechselt');
    }, 100));

    test('reloaded or closed: what is typed goes out before the page is gone, also behind a request under way', () => page(vault, async ({ net, ta, type, has, f, later, read, all }) => {
      type(ta(), 'Gleich weg');
      await pause(250); // (encrypted by now; the request would start later)
      const before = net.patches;
      f.window.dispatch('beforeunload');
      await null; // only what needs no further turn of the page
      await null;
      assert.equal(net.patches, before + 1);
      await has('Gleich weg');
      // the page stayed: our own text is no conflict
      type(ta(), 'Doch geblieben');
      await has('Doch geblieben');
      await pause(60);
      net.how = async (when) => { if (when === 'after') await pause(80); };
      type(ta(), 'Unterwegs');
      await until('under way', async () => net.busy === 1);
      await has('Unterwegs');
      // behind a request under way: both are there, the last one counts; the page stayed
      type(ta(), 'Unterwegs und weg');
      await pause(260);
      const n = net.patches;
      f.window.dispatch('beforeunload');
      await null;
      await null;
      assert.equal(net.patches, n + 1);
      await has('Unterwegs und weg');
      net.how = null;
      await later(300);
      assert.equal((await read()).body, 'Unterwegs und weg');
      assert.equal(said(all, /^Jemand anderes/), false);
      type(ta(), 'Und weiter');
      await has('Und weiter');
    }, 20));

    for (const what of ['before the other one', 'the other one never arrives', 'somebody else saved in between', 'left just now']) {
      test('closed behind a request under way: ' + what, () => page(vault, async ({ net, ta, type, f, read, write, all, card }) => {
        let first = true;
        let go;
        net.how = async (when) => {
          if (when !== 'before' || !first) return;
          first = false;
          await new Promise((ok, no) => { go = what === 'the other one never arrives' ? () => no(gone()) : ok; });
        };
        type(ta(), 'Erster');
        await until('under way', () => go);
        type(ta(), 'Zweiter');
        if (what === 'left just now') card('Zwei').click();
        await pause(260);
        if (what === 'somebody else saved in between') await write('Eins', 'Von jemand anderem');
        f.window.dispatch('beforeunload');
        await until('both sent', () => net.patches === 2);
        await pause(40);
        const there = what === 'somebody else saved in between' ? 'Von jemand anderem' : 'Zweiter';
        assert.equal((await read()).body, there);
        go();
        await pause(200);
        assert.equal((await read()).body, there, 'nothing older over it');
        assert.equal(said(all, /^Jemand anderes/), what === 'somebody else saved in between');
      }, 20));
    }

    for (const stays of [false, true]) {
      test(`typed back to the text of before, closed behind a request under way (${stays ? 'the page stays' : 'gone'}): that text counts`, () => page(vault, async ({ net, ta, type, f, read, all }) => {
        let go;
        net.how = (when) => (when === 'before' && !go ? new Promise((ok) => { go = ok; }) : null);
        type(ta(), 'Ein Versehen');
        await until('under way', () => go);
        type(ta(), 'Anfang');
        await pause(260);
        f.window.dispatch('beforeunload');
        await until('both sent', () => net.patches === 2);
        await pause(40);
        go();
        await pause(stays ? 700 : 60);
        assert.equal((await read()).body, 'Anfang');
        if (stays) assert.equal(textOf(all().find((x) => (x.className || '') === 'na-state')), 'gespeichert');
      }, 20));
    }

    test('pinned just before: its slow answer does not take the editor away, and is no conflict', () => page(vault, async ({ net, ta, type, has, button, all, leave, read }) => {
      await leave();
      let slow = true;
      net.how = async (when) => { if (when === 'after' && slow) { slow = false; await pause(120); } };
      all().filter((x) => x.localName === 'button' && x.getAttribute('aria-label') === 'Anheften').pop().click();
      button(/^Bearbeiten$/).click();
      await until('the editor', ta);
      type(ta(), 'Trotzdem da');
      await pause(200);
      assert.equal(ta().value, 'Trotzdem da');
      await has('Trotzdem da');
      assert.equal(said(all, /inzwischen geändert/), false);
      assert.equal((await read()).body, 'Trotzdem da');
    }));

    test('"Fertig" and at once another note, during a request: still one at a time', () => page(vault, async ({ net, ta, type, has, button, card, all }) => {
      net.how = async (when) => { if (when === 'before') await pause(60); };
      type(ta(), 'A');
      await until('sent', () => net.patches === 1);
      type(ta(), 'AB');
      button(/^Fertig$/).click();
      card('Zwei').click();
      await has('AB');
      await pause(150);
      assert.equal(net.most, 1);
      assert.equal(said(all, /nicht gespeichert/), false);
    }));

    test('the note is gone: said, and not tried for ever', () => page(vault, async ({ net, ta, type, all }) => {
      net.how = async () => { throw Object.assign(new Error('http 404'), { status: 404, data: { ok: false, code: 'not_found' } }); };
      type(ta(), 'Zu spät');
      await until('said', () => said(all, /^Nicht \(mehr\) da/));
      const n = net.patches;
      await pause(250);
      assert.equal(net.patches, n);
    }));

    test('cancelled while the next save already waits for the request under way: not saved', () => page(vault, async ({ net, ta, type, read, button }) => {
      net.how = async (when) => { if (when === 'before') await pause(120); };
      type(ta(), 'A');
      await until('sent', () => net.patches === 1);
      type(ta(), 'AB ungewollt');
      await pause(50); // (its pause is over, it waits)
      button(/^Abbrechen$/).click();
      await pause(300);
      assert.equal((await read()).body, 'A');
    }));

    test('the word beside the notebook says what is so; GateControl hears only of what hangs', () => page(vault, async ({ net, ta, type, has, all, told, card }) => {
      const word = () => textOf(all().find((x) => (x.className || '') === 'na-state'));
      assert.equal(word(), 'gespeichert');
      net.how = async (when) => { if (when === 'before') await pause(20); };
      type(ta(), 'A');
      assert.equal(word(), 'wird gespeichert …');
      await has('A');
      await until('saved', () => word() === 'gespeichert');
      assert.deepEqual(told, [], 'merely typed: nothing to ask about');
      net.how = async (when) => { if (when === 'before') throw gone(); };
      type(ta(), 'B');
      await until('not saved', () => word() === 'nicht gespeichert');
      assert.deepEqual(told, [true]);
      net.how = null;
      await has('B');
      await until('saved again', () => word() === 'gespeichert');
      assert.deepEqual(told, [true, false]);
      // long under way; a draft; and none any more
      net.how = async (when) => { if (when === 'before') await pause(120); };
      type(ta(), 'C');
      await until('asked about', () => told.length === 3);
      await has('C');
      await until('no more', () => told.length === 4);
      net.how = async () => { throw gone(); };
      type(ta(), 'D');
      card('Zwei').click();
      await until('a draft', () => said(all, /nicht gespeichert:/));
      assert.equal(told.at(-1), true);
      net.how = null;
      card('Eins').click();
      await has('D');
      await until('no more', () => told.at(-1) === false);
    }));

    test('typed back to the text of before after an answer was lost: the server gets it too', () => page(vault, async ({ net, ta, type, has, read, all, told }) => {
      const word = () => textOf(all().find((x) => (x.className || '') === 'na-state'));
      let n = 0;
      net.how = async (when) => { if (when === 'after' && n++ < 1) throw gone(); };
      type(ta(), 'Bitte nicht speichern');
      await until('not saved', () => word() === 'nicht gespeichert');
      assert.equal((await read()).body, 'Bitte nicht speichern');
      type(ta(), 'Anfang');
      await has('Anfang');
      await until('saved', () => word() === 'gespeichert');
      assert.equal(told.at(-1), false);
    }));

    test('typed back after a request failed, or left: nothing hangs any more', () => page(vault, async ({ net, ta, type, all, told, card, read }) => {
      net.how = async (when) => { if (when === 'before') throw gone(); };
      type(ta(), 'Doch nicht');
      await until('asked about', () => told.at(-1) === true);
      net.how = null;
      type(ta(), 'Anfang');
      card('Zwei').click();
      await until('no more', () => told.at(-1) === false);
      await pause(150);
      assert.equal((await read()).body, 'Anfang');
      assert.equal(said(all, /nicht gespeichert:/), false);
    }));

    test('a draft, and the note clicked twice: the editor shows the draft, and it is saved', () => page(vault, async ({ net, ta, type, has, all, told, card }) => {
      net.how = async (when) => { if (when === 'before') throw gone(); };
      type(ta(), 'Mein Entwurf');
      card('Zwei').click();
      await until('a draft', () => said(all, /nicht gespeichert:/));
      await pause(60);
      const c = card('Eins');
      c.click();
      c.click();
      await until('the draft in the editor', () => ta() && ta().value === 'Mein Entwurf');
      await pause(60);
      assert.equal(ta().value, 'Mein Entwurf');
      net.how = null;
      await has('Mein Entwurf');
      await until('no more', () => told.at(-1) === false);
      assert.equal(ta().value, 'Mein Entwurf');
    }));

    test('a draft, and the note is deleted elsewhere: said when it is opened, nothing is asked about any more', () => page(vault, async ({ net, ta, type, all, told, card, h, note }) => {
      net.how = async () => { throw gone(); };
      type(ta(), 'Mein Entwurf');
      card('Zwei').click();
      await until('a draft', () => said(all, /nicht gespeichert:/));
      assert.equal(told.at(-1), true);
      await h.ok(ANNA, 'DELETE', 'notes/' + note.id);
      card('Eins').click();
      await until('said', () => said(all, /letzte Änderung an der Notiz wurde nicht gespeichert/));
      assert.equal(told.at(-1), false);
    }));

    test('pinned again and again just then, or not to be looked at: no change of somebody else, saved in the end', () => page(vault, async ({ net, ta, type, has, all, h, note, told }) => {
      const others = () => said(all, /^Jemand anderes/);
      let n = 0;
      net.how = async (when) => { if (when === 'before' && n++ < 3) await h.ok(ANNA, 'PATCH', 'notes/' + note.id, { pinned: n !== 2 }); };
      type(ta(), 'Eins angeheftet');
      await has('Eins angeheftet');
      assert.deepEqual([net.patches, others()], [4, false]);
      n = 1; // (one more change beside it: no longer pinned)
      let looks = 0;
      net.look = async () => { if (looks++ < 1) throw gone(); };
      type(ta(), 'Nachsehen scheitert');
      await until('tried', () => looks === 1);
      await until('asked about', () => told.at(-1) === true);
      assert.equal(others(), false);
      await has('Nachsehen scheitert');
      await until('no more', () => told.at(-1) === false);
    }));

    if (vault) test('a draft, and its notebook deleted: nothing is asked about; brought back, it is again', () => page(true, async ({ net, ta, type, all, told, card, button, f }) => {
      net.how = async () => { throw gone(); };
      type(ta(), 'Mein Entwurf');
      card('Zwei').click();
      await until('a draft', () => said(all, /nicht gespeichert:/));
      assert.equal(told.at(-1), true);
      all().find((x) => x.localName === 'button' && /Privates/.test(x.getAttribute('aria-label') || '') && x.getAttribute('aria-haspopup')).click();
      (await until('the menu', () => button(/^Notizbuch löschen …$/))).click();
      const dlg = f.document.getElementById('na-dialog');
      type(await until('the name asked', () => dlg.all().find((x) => x.localName === 'input')), 'Privates');
      dlg.all().find((x) => x.localName === 'button' && textOf(x).trim() === 'Löschen').click();
      (await until('deleted', () => button(/^Rückgängig$/)));
      assert.equal(told.at(-1), false);
      if (card('Eins')) { card('Eins').click(); await pause(60); } // (still to be seen for a moment: nothing there to open)
      button(/^Rückgängig$/).click();
      await until('brought back', () => told.at(-1) === true);
    }));

    test('left while the note is gone by now: said, no draft nobody can open', () => page(vault, async ({ net, ta, type, all, told, card }) => {
      net.how = async () => { throw Object.assign(new Error('http 404'), { status: 404, data: { ok: false, code: 'not_found' } }); };
      type(ta(), 'Zu spät');
      card('Zwei').click();
      await until('said', () => said(all, /letzte Änderung an der Notiz wurde nicht gespeichert/));
      await pause(60);
      assert.notEqual(told.at(-1), true);
    }));

    test('cancelled during a request: nothing more is saved', () => page(vault, async ({ net, ta, type, read, button }) => {
      net.how = async (when) => { if (when === 'before') await pause(80); };
      type(ta(), 'Erster Stand');
      await until('sent', () => net.patches === 1);
      const old = ta();
      button(/^Abbrechen$/).click();
      assert.equal(old.disabled, true);
      type(old, 'Nach dem Abbrechen');
      await pause(250);
      assert.equal(net.patches, 1);
      assert.equal((await read()).body, 'Erster Stand');
    }));

    test('"Fertig" during a request: closed with the last text', () => page(vault, async ({ net, ta, type, has, button }) => {
      net.how = async (when) => { if (when === 'before') await pause(60); };
      type(ta(), 'Fast');
      await until('sent', () => net.patches === 1);
      type(ta(), 'Fertig getippt');
      button(/^Fertig$/).click();
      await until('closed', () => !ta());
      await has('Fertig getippt');
    }));
  });
}

describe('editor: a note of a Tresor notebook that is not confirmed', () => {
  const NONE = new Uint8Array(0);
  const swap = async ({ h, note, id, tk }, body) => h.ok(ANNA, 'PATCH', 'notes/' + note.id, { titleCipher: body === 'Anfang' ? await VC.encryptName(tk, id, 1, 'Eins') : await oddName(NONE, id, 1, 'Eins'), cipher: VC.b64u(await oddContent(NONE, id, 1, body)), keyVersion: 1 });
  const word = (all) => textOf(all().find((x) => (x.className || '') === 'na-state') || { nodeType: 3, data: '' });
  const draft = async ({ net, ta, type, card, all }) => {
    net.how = async () => { throw gone(); };
    type(ta(), 'Mein Entwurf');
    card('Zwei').click();
    await until('a draft', () => said(all, /nicht gespeichert:/));
    net.how = null;
  };
  for (const body of ['Anfang', 'Etwas anderes']) {
    test(`a draft, then "${body}" there: repaired, the draft is in the editor`, () => page(true, async (x) => {
      await draft(x);
      await swap(x, body);
      x.card('Eins').click();
      (await until('the hint', () => x.button(/^Reparieren$/))).click();
      await until('the draft', () => x.ta() && x.ta().value === 'Mein Entwurf');
      if (body === 'Anfang') { await x.has('Mein Entwurf'); await until('no more', () => x.told.at(-1) === false); } else {
        await until('said', () => said(x.all, /^Jemand anderes/));
        assert.equal((await x.read()).body, body);
      }
      await pause(60);
      assert.equal(x.ta().value, 'Mein Entwurf');
    }));
  }

  test('a draft, then deleted for good: nothing is asked about any more', () => page(true, async (x) => {
    await draft(x);
    await swap(x, 'Etwas anderes');
    x.card('Eins').click();
    (await until('the hint', () => x.button(/^Endgültig löschen$/))).click();
    const dlg = x.f.document.getElementById('na-dialog');
    (await until('asked', () => dlg.all().find((y) => y.localName === 'button' && textOf(y).trim() === 'Endgültig löschen'))).click();
    await until('no more', () => x.told.at(-1) === false);
  }));

  test('swapped while one types and saved over: the word is "gespeichert" again', () => page(true, async (x) => {
    await swap(x, 'Anfang');
    x.type(x.ta(), 'Mein neuer Text');
    await until('saved', () => x.net.patches > 0 && word(x.all) === 'gespeichert');
    assert.equal((await x.read()).body, 'Mein neuer Text');
    x.button(/^Fertig$/).click();
    await until('closed', () => !x.ta() && said(x.all, /^Mein neuer Text$/));
    assert.equal(word(x.all), 'gespeichert');
  }));
});
