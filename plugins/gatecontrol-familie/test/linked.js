'use strict';

// Familie together with the real hub (plugins/gatecontrol-notizen in a mock host of its own), the two wired through their services.

const path = require('node:path');
const { createHost } = require('../../../tools/testing/mock-host');
const { withFamily, USERS, app } = require('./helpers');
const shopsync = require('../server/shopsync');

const NZ_DIR = path.join(__dirname, '..', '..', 'gatecontrol-notizen');
const nz = (f) => require(path.join(NZ_DIR, 'server', f));
const HUB = 'gatecontrol-notizen';
const FAM = 'gatecontrol-familie';

/**
 * Familie (the helpers' family) and the real hub, each in its own mock host. fn(x): x.fam(user) calls Familie, x.hub(user)
 * the hub, x.both() lets both background runs go (the hub tells, Familie pushes and pulls), x.hubOff() / x.hubOn() take
 * the hub away and bring it back, x.freshHub() replaces it by one that knows nothing.
 */
async function linked(o, fn) {
  const entry = { plugin: HUB, provides: require(path.join(NZ_DIR, 'plugin.json')).services.provides, service: null };
  const opts = { gatecontrol: '1.216.0', ...o, services: o.hub === false ? [] : [entry] };
  return withFamily(opts, async (famHost, ctx) => {
    shopsync.state.noTimer = true;
    nz('clock.js').set(null); // the hub's clock is the mocked Date of the helpers
    nz('config.js').reset();
    nz('people.js').reset();
    let hubHost = null;
    const x = { onCall: null, onAnswer: null }; // onCall(call): before the hub hears it; throws → not reached. onAnswer: after it; throws → the answer is lost
    const start = async () => {
      hubHost = await createHost(NZ_DIR, {
        gatecontrol: '1.216.0', users: USERS, license: { required: true, licensed: true, state: 'valid', expiresAt: null },
        services: [{ plugin: FAM, provides: require('../plugin.json').services.provides, service: (c) => famHost.callService(c.name, { caller: c.caller, user: c.user, payload: c.payload }) }],
      });
      await hubHost.start();
      nz('shopping.js').state.noTimer = true;
      entry.service = async (c) => { if (x.onCall) await x.onCall(c); const r = await hubHost.callService(c.name, { caller: c.caller, user: c.user, payload: c.payload }); if (x.onAnswer) await x.onAnswer(c); return r; };
    };
    if (o.hub !== false) await start();
    const req = (host) => (user) => async (method, p, body, query) => {
      const r = await host.request({ method, path: p, body: body === undefined ? null : body, query: query || {}, user: app(user), lang: 'de' });
      return r;
    };
    Object.assign(x, {
      famHost, clock: ctx.clock, admin: ctx.admin, fam: req(famHost), hub: (user) => req(hubHost)(user), hubHost: () => hubHost,
      async both() { if (hubHost && entry.service) await hubHost.tick(); await famHost.tick(); if (hubHost && entry.service) await hubHost.tick(); },
      hubOff() { entry.saved = entry.service; entry.service = null; shopsync.state.hub = null; },
      hubOn() { entry.service = entry.saved; shopsync.state.hub = null; },
      async freshHub() { await hubHost.close(); await start(); shopsync.state.hub = null; },
      hubCalls: () => famHost.serviceCalls.filter((c) => c.plugin === HUB && /^shopping_/.test(c.service)),
    });
    try {
      return await fn(x);
    } finally {
      if (hubHost) await hubHost.close();
    }
  });
}

module.exports = { linked, nz, HUB, FAM };
