'use strict';

// The mock host's mirror of GateControl 1.339.0 gc.homeAlarm (src/services/homeAlarm.js, hostApi.js homeAlarmCall, the
// child bootstrap's case 'homeAlarm'): only with permissions.homeAlarm, the cursor of events(), the hook to the handlers.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHost } = require('../testing/mock-host');

const CODE = `
const seen = [];
module.exports = {
  async start(gc) { if (gc.homeAlarm) gc.homeAlarm.on((ev) => { seen.push(ev.id); }); },
  async request(req, gc) {
    if (req.path === '/seen') return { json: { seen, has: !!gc.homeAlarm } };
    const b = req.body || {};
    try { return { json: { ok: true, result: await gc.homeAlarm[b.op](...(b.args || [])) } }; } catch (e) { return { json: { ok: false, code: e.code } }; }
  },
};`;

function plugin(perms) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-plugin-'));
  fs.mkdirSync(path.join(dir, 'server'));
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ id: 'ha-test', name: 'H', version: '1.0.0', entry: 'server/index.js', permissions: perms }));
  fs.writeFileSync(path.join(dir, 'server', 'index.js'), CODE);
  return { dir, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

async function withHost(dir, opts, fn) {
  const host = await createHost(dir, opts);
  try { await host.start(); await fn(host); } finally { await host.stop(); await host.close(); }
}

const op = (host, name, ...args) => host.request({ method: 'POST', path: '/op', body: { op: name, args }, user: { id: 1, role: 'admin' } }).then((r) => r.json);

test('gc.homeAlarm: only with permissions.homeAlarm, from GateControl 1.339.0 or with opts.homeAlarm', async () => {
  const p = plugin({ homeAlarm: true });
  const none = plugin({});
  try {
    for (const [dir, o, has] of [[p.dir, {}, false], [p.dir, { gatecontrol: '1.338.0' }, false], [p.dir, { gatecontrol: '1.339.0' }, true], [p.dir, { homeAlarm: {} }, true], [none.dir, { homeAlarm: {} }, false]]) {
      await withHost(dir, o, async (host) => {
        const r = await host.request({ method: 'GET', path: '/seen', user: { id: 1, role: 'admin' } });
        assert.equal(r.json.has, has, JSON.stringify(o));
      });
    }
  } finally { p.done(); none.done(); }
});

test('gc.homeAlarm: the hook, events() with its cursor, state() and gateways()', async () => {
  const p = plugin({ homeAlarm: true });
  try {
    await withHost(p.dir, { homeAlarm: { gateways: [{ id: 12, name: 'Gateway Zuhause', watcher: true, sensor: true }] } }, async (host) => {
      host.homeAlarm.store({ level: 'medium', kind: 'outage', cause: 'router_or_power' });
      const raised = await host.homeAlarm.raise({ level: 'high' });
      assert.equal(raised.id, 'wa:12:7:high');
      assert.equal(raised.gateway, 'Gateway Zuhause');
      const seen = (await host.request({ method: 'GET', path: '/seen', user: { id: 1, role: 'admin' } })).json.seen;
      assert.deepEqual(seen, ['wa:12:7:high']); // the stored one was missed: only events() brings it
      const all = (await op(host, 'events', { after: 0 })).result;
      assert.deepEqual(all.events.map((e) => e.seq), [1, 2]);
      assert.equal(all.cursor, 2);
      assert.equal(all.more, false);
      const page = (await op(host, 'events', { after: 0, limit: 1 })).result;
      assert.deepEqual([page.events.length, page.cursor, page.more], [1, 1, true]);
      assert.deepEqual((await op(host, 'events', { after: 2 })).result, { events: [], cursor: 2, more: false });
      assert.equal((await op(host, 'events', { after: -1 })).code, 'ERR_INVALID');
      assert.equal((await op(host, 'events', { limit: 501 })).code, 'ERR_INVALID');
      assert.equal((await op(host, 'state')).result[0].level, 'high');
      await host.homeAlarm.raise({ type: 'cleared' });
      assert.deepEqual((await op(host, 'state')).result, []);
      assert.deepEqual((await op(host, 'gateways')).result, [{ id: 12, name: 'Gateway Zuhause', watcher: true, sensor: true }]);
      host.homeAlarm.reset(1);
      assert.deepEqual((await op(host, 'events', { after: 3 })).result, { events: [], cursor: 1, more: false });
    });
  } finally { p.done(); }
});
