'use strict';

// 1.12: „In den Fernzugriff aufnehmen“ as a step of the KI-Assistent (plugin.json assistantActions, hook assistantAction,
// GateControl's docs/feature-ki-assistent-einrichten.md). GateControl keeps the rules, the command and the code; this
// plugin does its own part with what „Linux-Gerät mit Agent“ uses as well (server/enroll.js):
//
//   prepare  may this name be taken?               { ok } | { ok: false, code } (a code of plugin.json errors)
//   begin    the person who approved the plan asked for the command. GateControl made the code and names its ticket → { ok: true }
//   state    has the device of this code signed in and shared SSH? → { state: waiting | registered | conflict, device? }
//   end      GateControl has closed the access: the placeholder goes, a device that came of it is switched off
//
// Neither the code nor the command ever comes here: only the ticket.

const store = require('./store');
const devices = require('./devices');
const enroll = require('./enroll');
const log = require('./log');
const { clip } = require('./util');

const ACTION = 'linux_device';
const OWN = 'gcwartung';

async function nameTaken(gc, name) {
  // one a plan locked again gives its name free, as long as it is off
  const d = await store.one(gc, "SELECT id FROM devices WHERE name = ? COLLATE NOCASE AND NOT (enabled = 0 AND COALESCE(json_extract(config, '$.assistant_closed'), 0) = 1) LIMIT 1", [name]);
  return !!d;
}

async function begin(gc, a) {
  const p = a.params;
  const own = p.account === OWN;
  // „Ohne Code für Berechtigte“ only as the choice of the owner themselves (enroll.js opensOwn)
  const open = p.open === true && a.user.id === a.user.ownerId;
  await enroll.adoptPlan(gc, a.user, { ticket: a.ticket, ownerId: a.user.ownerId, name: p.name, ssh: own ? { own: true, tmux: true, install: true } : { user: p.account, tmux: true, install: true }, open });
  return { ok: true };
}

async function state(gc, a) {
  const e = await enroll.get(gc, a.ticket);
  if (e.state === 'conflict') return { state: 'conflict' };
  const d = e.state === 'registered' && e.deviceId ? await devices.get(gc, e.deviceId) : null;
  // the agent signs in once before it shares: only then is there an account
  if (!d || !d.host || !d.host.sshOffered || !d.host.sshUser) return { state: 'waiting' };
  const row = await store.one(gc, 'SELECT token_device_id FROM enrollments WHERE ticket = ?', [a.ticket]);
  return { state: 'registered', device: { name: clip(d.name, 100), account: d.host.sshUser, os: d.host.osId || null, tokenDeviceId: (row && row.token_device_id) || null, open: devices.connectMode(d) === 'open' } };
}

async function end(gc, a) {
  const r = typeof a.ticket === 'string' ? await store.one(gc, 'SELECT device_id FROM enrollments WHERE ticket = ?', [a.ticket]) : null;
  // the row of the code goes after a day: GateControl names the device as well
  const token = a.device && /^[1-9]\d{0,14}$/.test(String(a.device.tokenDeviceId)) ? String(a.device.tokenDeviceId) : null;
  const t = token ? await store.one(gc, "SELECT id FROM devices WHERE kind = 'host' AND token_device_id = ?", [token]) : null;
  const id = (r && r.device_id) || (t && t.id) || null;
  const d = id ? await devices.get(gc, id) : null;
  if (d) {
    const now = Date.now();
    await store.run(gc, "UPDATE devices SET enabled = 0, config = json_set(config, '$.assistant_closed', 1), updated_at = ? WHERE id = ?", [now, d.id]);
    await require('./recheck').run(gc, { deviceId: d.id });
    await log.write(gc, 'remote_assistant_closed', { device: d, userId: null, details: { reason: a.reason === 'undone' ? 'undone' : 'canceled' } }, now);
  }
  if (r) await enroll.remove(gc, a.ticket, { byPlan: true });
  return {};
}

async function handle(a, gc) {
  const x = a && typeof a === 'object' ? a : {};
  if (x.action !== ACTION || !x.params) throw new Error('unknown action');
  if (x.call === 'prepare') {
    if (!enroll.v12(gc)) return { ok: false, code: 'too_old' };
    return (await nameTaken(gc, x.params.name)) ? { ok: false, code: 'name_taken' } : { ok: true };
  }
  if (x.call === 'begin') return begin(gc, x);
  if (x.call === 'state') return state(gc, x);
  if (x.call === 'end') return end(gc, x);
  throw new Error('unknown call');
}

module.exports = { handle, ACTION };
