'use strict';

// Numbers of entries and team folders are given once (1.37.2, server/numbers.js), and what goes for good is not shared any more.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withHost, DIR, ADMIN, ANNA, MARC, DAY, T0 } = require('./helpers');
const store = require('../server/store');
const numbers = require('../server/numbers');

const TEAM = { seats: { [ANNA.id]: 'business', [MARC.id]: 'business' } };
const seconds = (ms) => Math.floor((ms - Date.UTC(2020, 0, 1)) / 1000);
const team = async (c, label, who = ANNA) => {
  const r = await c.admin('POST', 'admin/teams', { label, members: [{ principal: `u:${who.id}`, role: 'manage' }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = (await c.admin('GET', 'admin/teams')).json.teams;
  return list.find((x) => x.label === label).id;
};
const share = async (call, nodeId) => { const r = await call('POST', 'links', { nodeId, mode: 'download', expires: '7d' }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.link; };
const links = async (call) => (await call('GET', 'links')).json.links;

test('one place makes and removes the rows of entries', () => {
  for (const f of fs.readdirSync(path.join(DIR, 'server')).filter((x) => x.endsWith('.js') && x !== 'numbers.js')) {
    assert.ok(!/(?:INSERT (?:OR \w+ )?INTO|DELETE FROM|REPLACE INTO) nodes\b/.test(fs.readFileSync(path.join(DIR, 'server', f), 'utf8')), f);
  }
});

test('the number of an entry that is gone for good is not given again', async () => {
  await withHost({}, async (host, c) => {
    const anna = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const a = (await c.put(ANNA, mine.rootId, 'a.txt', 'a')).json.node;
    assert.ok(a.id >= seconds(T0) && a.id < 2 ** 31);
    const link = await share(anna, a.id);
    await anna('DELETE', `nodes/${a.id}`);
    assert.equal((await anna('DELETE', `trash/${a.id}`)).status, 200);
    const b = (await c.put(ANNA, mine.rootId, 'b.txt', 'b')).json.node;
    assert.ok(b.id > a.id);
    // the list still says what was shared, as ended and without an entry
    const [l] = await links(anna);
    assert.deepEqual([l.token, l.title, l.name, l.nodeId, l.state], [link.token, 'a.txt', null, null, 'ended']);
    assert.deepEqual((await anna('GET', 'links', null, { nodeId: String(b.id) })).json.links, []);
  });
});

test('more entries than seconds, a clock that is wrong, a database from before: always a higher one', async () => {
  await withHost({}, async (host, c) => {
    const mine = await c.area(ANNA, 'mine');
    const gc = host.gc;
    const add = (name) => numbers.addNode(gc, { area_id: mine.id, parent_id: mine.rootId, name, is_dir: 1, created_at: Date.now(), updated_at: Date.now() });
    // ahead of the clock, and then all of it goes
    const ids = [];
    for (let i = 0; i < 30; i++) ids.push(await add(`n${i}`));
    assert.deepEqual(ids.slice(1).map((x, i) => x - ids[i]), Array(29).fill(1));
    await store.tx(gc, () => numbers.dropNodes(gc, ids.slice(10)));
    await store.tx(gc, () => numbers.dropNodes(gc, ids.slice(0, 10)));
    assert.ok(await add('after') > ids[29]);
    c.clock.add(-400 * DAY);
    const back = await add('clock back');
    assert.ok(back > ids[29]);
    // the database does not know what was given out (a backup was put in): the clock does
    c.clock.add(401 * DAY);
    await store.run(gc, "DELETE FROM meta WHERE key = 'node_seq'");
    await store.run(gc, 'DELETE FROM nodes WHERE id >= ?', [ids[0]]);
    assert.equal(await add('restored'), seconds(T0 + DAY));
    // no clock makes it longer than 31 bits
    c.clock.add(100 * 366 * DAY);
    assert.equal(await add('far'), 2000000000);
  });
});

test('a team folder that is removed: its links end, its number is not given again', async () => {
  await withHost(TEAM, async (host, c) => {
    const anna = c.as(ANNA);
    const first = await team(c, 'Eins');
    const link = await share(anna, (await c.area(ANNA, 'team')).rootId);
    assert.equal((await c.admin('DELETE', `admin/teams/${first}`)).status, 200);
    assert.equal((await host.gc.publicLinks.get(link.token)).active, false);
    assert.deepEqual((await links(anna)).map((l) => [l.title, l.state, l.nodeId]), [['Eins', 'ended', null]]);
    const second = await team(c, 'Zwei', MARC);
    assert.notEqual(second, first);
    // an area only GateControl knows (a backup was put in) is not taken
    const n = Number(second.slice(5));
    await host.gc.media.areas.ensure(`t${n + 1}`, { label: 'von früher' });
    assert.equal(await team(c, 'Vier'), `team:${n + 2}`);
    // several at once: each its own
    const made = await Promise.all(['A', 'B', 'C'].map((label) => c.admin('POST', 'admin/teams', { label, members: [{ principal: `u:${ANNA.id}`, role: 'manage' }] })));
    assert.deepEqual(made.map((r) => r.status), [200, 200, 200]);
    const all = (await c.admin('GET', 'admin/teams')).json.teams;
    assert.deepEqual(all.map((x) => x.label).sort(), ['A', 'B', 'C', 'Vier', 'Zwei']);
    assert.equal(new Set(all.map((x) => x.id)).size, 5);
    assert.equal((await host.gc.publicLinks.get(link.token)).active, false);
  });
});

test('a file removed on the NAS: its link ends, others stay', async () => {
  await withHost({}, async (host, c) => {
    const anna = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const [a, b] = [(await c.put(ANNA, mine.rootId, 'a.txt', 'a')).json.node, (await c.put(ANNA, mine.rootId, 'b.txt', 'b')).json.node];
    const [la, lb] = [await share(anna, a.id), await share(anna, b.id)];
    const area = (await store.one(host.gc, 'SELECT media_area AS m FROM areas WHERE id = ?', [mine.id])).m;
    await host.mediaScan(area, [{ type: 'removed', path: 'a.txt' }]);
    assert.equal((await anna('GET', `nodes/${a.id}`)).status, 404);
    assert.deepEqual((await links(anna)).map((l) => [l.token, l.state, l.nodeId]).sort(), [[la.token, 'ended', null], [lb.token, 'active', b.id]].sort());
  });
});

test('once at the start: notes from before let go of a number that means another entry; what is right stays', async () => {
  await withHost(TEAM, async (host, c) => {
    const gc = host.gc;
    const anna = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const old = (await c.put(ANNA, mine.rootId, 'alt.txt', 'a')).json.node;
    await team(c, 'Eins');
    const teamRoot = (await c.area(ANNA, 'team')).rootId;
    const [file, folder] = [await share(anna, old.id), await share(anna, teamRoot)];
    c.clock.add(DAY);
    const [kept, keptFolder] = [await share(anna, old.id), await share(anna, teamRoot)];
    // as it was before: the entry and the folder were made after the first two links
    await store.run(gc, 'UPDATE nodes SET created_at = created_at + 1000 WHERE id IN (?, ?)', [old.id, teamRoot]);
    await store.run(gc, "UPDATE areas SET created_at = created_at + 1000 WHERE kind = 'team'");
    await store.run(gc, "DELETE FROM meta WHERE key = 'numbers_since'");
    const out = await numbers.tidy(gc, Date.now());
    assert.deepEqual([out.links, out.ended], [2, 1]);
    const by = Object.fromEntries((await links(anna)).map((l) => [l.token, [l.state, l.nodeId]]));
    // in doubt it only lets go; the one that led to another team folder ended
    assert.deepEqual(by, { [file.token]: ['active', null], [folder.token]: ['ended', null], [kept.token]: ['active', old.id], [keptFolder.token]: ['active', teamRoot] });
    const notes = c.pushes().filter((n) => n.topic === 'links_ended');
    assert.equal(notes.length, 1);
    assert.deepEqual([notes[0].users, /Ein Link/.test(notes[0].body), /Eins|alt\.txt/.test(JSON.stringify(notes[0]))], [[ADMIN.id], true, false]);
    assert.equal(await numbers.tidy(gc, Date.now()), null, 'once');
  });
});

test('… the same for what devices still have to remove, and for the change log', async () => {
  await withHost({}, async (host, c) => {
    const gc = host.gc;
    const [anna, pc] = [c.as(ANNA), c.as(ANNA, 'pc')];
    await pc('GET', 'me');
    const mine = await c.area(ANNA, 'mine');
    const a = (await c.put(ANNA, mine.rootId, 'a.txt', 'a')).json.node;
    await anna('DELETE', `nodes/${a.id}`, null, { everywhere: '1' });
    assert.equal((await pc('GET', 'wipes')).json.wipes[0].nodeId, a.id);
    const note = async () => (await anna('GET', 'changes', null, { since: '0' })).json.changes.find((x) => x.op === 'create' && x.nodeId === a.id).node;
    assert.ok(await note());
    await store.run(gc, 'UPDATE nodes SET created_at = created_at + 1000 WHERE id = ?', [a.id]);
    await store.run(gc, "DELETE FROM meta WHERE key = 'numbers_since'");
    await numbers.tidy(gc, Date.now());
    const [w] = (await pc('GET', 'wipes')).json.wipes;
    assert.deepEqual([w.nodeId, w.name], [null, 'a.txt']);
    assert.equal(await note(), null);
  });
});

test('… also while links are switched off; when a link cannot be ended, the next run does it', async () => {
  await withHost(TEAM, async (host, c) => {
    const gc = host.gc;
    await team(c, 'Eins');
    await share(c.as(ANNA), (await c.area(ANNA, 'team')).rootId);
    await store.run(gc, "UPDATE areas SET created_at = created_at + 1000 WHERE kind = 'team'");
    await store.run(gc, "DELETE FROM meta WHERE key = 'numbers_since'");
    const real = gc.publicLinks;
    const off = async () => { throw Object.assign(new Error('off'), { code: 'ERR_PUBLIC_LINKS_DISABLED' }); };
    const handle = Object.create(gc, { publicLinks: { value: { ...real, get: off, list: off, revoke: off } } });
    assert.equal((await numbers.tidy(handle, Date.now())).ended, 0);
    assert.equal((await numbers.tidy(gc, Date.now())).ended, 1);
    // GateControl refuses to show links, and ends them
    await store.run(gc, "DELETE FROM meta WHERE key = 'numbers_since'");
    await store.run(gc, 'UPDATE links SET ended_at = NULL');
    const shut = Object.create(gc, { publicLinks: { value: { ...real, get: off, list: off } } });
    assert.equal((await numbers.tidy(shut, Date.now())).ended, 1);
  });
});

test('a new team folder on a fresh server: its number is above those a storage target may have folders of', async () => {
  await withHost(TEAM, async (host, c) => {
    const n = Number((await team(c, 'Eins')).slice(5));
    assert.ok(n >= seconds(T0) && n < 2 ** 31, String(n));
    await store.run(host.gc, "UPDATE areas SET id = 'team:2000000005' WHERE kind = 'team'");
    assert.equal(await numbers.nextTeam(host.gc), 2000000006, 'above the highest there is, whatever the clock says');
  });
});

test('GateControl cannot end a link right now: it does not count as ended, and the background run ends it', async () => {
  await withHost({}, async (host, c) => {
    const anna = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    const [a, b] = [(await c.put(ANNA, mine.rootId, 'a.txt', 'a')).json.node, (await c.put(ANNA, mine.rootId, 'b.txt', 'b')).json.node];
    const [la, lb] = [await share(anna, a.id), await share(anna, b.id)];
    const silent = { ...host.gc, publicLinks: { ...host.gc.publicLinks, revoke: async () => { throw Object.assign(new Error('x'), { code: 'ERR_TIMEOUT' }); } } };
    const now = async (l) => { const x = (await links(anna)).find((y) => y.token === l.token); return [x.state, x.endedWhy]; };
    const { endFor, endPending } = require('../server/links');
    assert.equal(await endFor(silent, { folders: [], all: [a.id] }, Date.now()), 0);
    assert.equal(await endPending(silent, Date.now()), 0);
    assert.deepEqual([await now(la), await now(lb)], [['active', null], ['active', null]]);
    c.clock.add(6 * 60000);
    await host.tick();
    assert.deepEqual([await now(la), await now(lb)], [['ended', 'trashed'], ['active', null]]);
    assert.equal(await endPending(host.gc, Date.now()), 0);
  });
});

test('the change log after a backup was put in: a device that was ahead of it is told, also after several; the others are not', async () => {
  await withHost({}, async (host, c) => {
    const anna = c.as(ANNA);
    const mine = await c.area(ANNA, 'mine');
    await c.put(ANNA, mine.rootId, 'a.txt', 'a');
    const last = (await anna('GET', 'me')).json.latest;
    const ask = async (since) => { const r = (await anna('GET', 'changes', null, { since: String(since) })).json; return [r.reset, r.changes.length, r.next]; };
    assert.deepEqual(await ask(last + 20), [true, 0, last], 'a number nobody was given yet: back to the last one, so it is told once');
    // the log was cleaned up: no reason to compare
    const rows = await store.all(host.gc, 'SELECT * FROM changes');
    await store.run(host.gc, 'DELETE FROM changes');
    assert.equal((await ask(last))[0], undefined);
    for (const x of rows) await store.run(host.gc, 'INSERT INTO changes (seq, area_id, node_id, op, at, by, device) VALUES (?, ?, ?, ?, ?, ?, ?)', [x.seq, x.area_id, x.node_id, x.op, x.at, x.by, x.device]);
    // as GateControl does it: the log goes on far above, what it skipped is noted
    const skip = async (hi) => { const lo = (await store.one(host.gc, "SELECT seq FROM sqlite_sequence WHERE name = 'changes'")).seq; await store.run(host.gc, 'INSERT INTO changes_gaps (lo, hi) VALUES (?, ?)', [lo, hi]); await store.run(host.gc, "UPDATE sqlite_sequence SET seq = ? WHERE name = 'changes'", [hi]); };
    await skip(1000000);
    assert.deepEqual(await ask(last + 20), [true, 0, last]);
    assert.deepEqual(await ask(last), [undefined, 0, last], 'at the backup\'s last one nothing was missed');
    assert.equal((await ask(0))[0], undefined, 'a new device');
    await c.put(ANNA, mine.rootId, 'b.txt', 'b');
    const now = (await anna('GET', 'me')).json.latest;
    assert.ok(now > 1000000);
    const [reset, n, next] = await ask(last + 20);
    assert.deepEqual([reset, n > 0, next], [true, true, now]);
    assert.equal((await ask(now))[0], undefined, 'compared anew');
    await skip(2000000);
    assert.deepEqual([(await ask(last + 20))[0], (await ask(now + 5))[0], (await ask(now))[0], (await ask(last))[0]], [true, true, undefined, undefined]);
  });
});

test('a backup was put in: another word for the apps each time, the same otherwise, in both answers', async () => {
  await withHost({}, async (host, c) => {
    const anna = c.as(ANNA);
    await c.area(ANNA, 'mine');
    const both = async () => { const [m, o] = [(await anna('GET', 'me')).json, (await anna('GET', 'offline')).json]; assert.ok('restored' in m && Array.isArray(o.items)); assert.equal(m.restored, o.restored); return m.restored; };
    assert.equal(await both(), null);
    const put = (lo, hi) => store.run(host.gc, 'INSERT INTO changes_gaps (lo, hi) VALUES (?, ?)', [lo, hi]);
    await put(5, 1000000);
    const [x, y] = await Promise.all([anna('GET', 'me'), anna('GET', 'me')]);
    assert.equal(x.json.restored, y.json.restored, 'two at once');
    const one = await both();
    assert.match(one, /^[0-9a-f]{16}$/);
    const mine = await c.area(ANNA, 'mine');
    await c.put(ANNA, mine.rootId, 'a.txt', 'a');
    assert.equal(await both(), one, 'nothing else changes it');
    await put(1000001, 2000000);
    const two = await both();
    assert.notEqual(two, one);
    // the same older backup once more: its gaps are the old ones and a new one
    await store.run(host.gc, 'DELETE FROM changes_gaps WHERE hi = 2000000');
    await put(1000001, 3000000);
    assert.ok(![one, two, null].includes(await both()));
  });
});
