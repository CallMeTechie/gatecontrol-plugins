'use strict';

// Failures that show only later (1.7.0), as notifications (plugin.json notifyTopics, on by default):
//
//   command_failed      a command that already looked accepted did not work, or was never confirmed
//   spin_rejected       Škoda refused the stored S-PIN
//   account_signed_out  the Škoda account has to be signed in again
//
// Who: the person who gave the command; for a rule (automation) and for the account the owners of the
// vehicle. Checked when it is sent: somebody who may not see the vehicle (no owner, no administrator)
// gets nothing, and without anybody left nothing is sent — never to the topic's subscribers, which an
// empty `users` would mean. Only an account none of whose vehicles has an owner tells the administrators.
//
// Once per incident: every incident is a row (migrations/007), marked as told before it is sent.
//
// A command: Škoda answers 202 as soon as it takes one; whether the vehicle carried it out shows only in the
// state it reports afterwards. The row is open until the reported state
//   - is the wanted one, reported within DECIDE_MS after the command   → confirmed, nothing is sent
//   - is the other one, reported by the vehicle SETTLE_MS … DECIDE_MS after the command → 'state' (failed)
//   - has not told either way after DECIDE_MS                        → 'unknown' ("not confirmed"); when the last known
//     state is the wanted one all the same (the climate was on already) 'quiet': no notification, nothing is wrong to look at
//   - but locking (1.8.1): 'unconfirmed', told as well — somebody may have opened the car by hand since that last report.
//     A rule that locks again and again tells this once in AGAIN_MS (or after a command the lock confirmed); a car last
//     known as open stays 'unknown' and is told for every run
// An older report says nothing about the command: the car may have been opened since. Nor does a later one: somebody may
// have locked it by hand.
// A command another plugin ran (a rule, GateControl ≥ 1.391.0: runId) is answered as `pending`, and how it ended is reported
// to GateControl (gc.actions.report), which puts it into the log of the rule: confirmed → 'ok', failed → 'failed' with the
// reason, 'unknown'. The notification to the person stays this plugin's job.
//
// It never sends the command again. A refusal the person already saw as the answer is not repeated.

const store = require('./store');
const alerts = require('./alerts');
const notify = require('./notify');
const texts = require('./texts.json');

const MIN = 60000;
const SETTLE_MS = 90 * 1000;   // the vehicle needs 20–60 s: what it reports earlier may still be the old state
const CLOCK_MS = 30 * 1000;    // the vehicle's clock may be this much behind: its report still counts as made after the command
const CHECK_MS = 4 * MIN;      // still open: read the state once more (service.checkCommands)
const DECIDE_MS = 10 * MIN;    // later the state may have changed for another reason (climate ran out, somebody unlocked)
const STALE_MS = 2 * 60 * MIN; // nobody needs it any more (GateControl was off, notifications refused)
const KEEP_MS = 24 * 60 * MIN;
const AGAIN_MS = 12 * 60 * MIN; // less than KEEP_MS; a rule of every evening is told every evening
// Familie tells the owner of a rule itself when a step failed right away (its topic rule_failed)
const TELLS_RULE_OWNER = 'gatecontrol-familie';

const LOGIN_CAUSES = { SKODA_TERMS_REQUIRED: 'terms', SKODA_AUTH_FLOW_CHANGED: 'flow' };

const all = async (gc, sql, p = []) => (await gc.db.query(sql, p)).rows;
const run = (gc, sql, p = []) => gc.db.run(sql, p);

function warn(gc, what, e) { gc.log.warn(what, (e && e.code) || 'error'); }

// ─── Commands ───────────────────────────────────

/**
 * Remember a command before it is sent. by = { userId, automation, via }; an open command for the same
 * switch of the vehicle is replaced. → the incident (for accepted / failed), null when not remembered.
 */
async function begin(gc, vehicle, action, [kind, want], by) {
  const c = { accountId: vehicle.account_id, vehicleId: vehicle.id, action, kind, want, userId: Number.isInteger(by.userId) ? by.userId : null, automation: by.automation ? 1 : 0, runId: by.runId || null };
  try {
    const now = Date.now();
    await run(gc, "UPDATE incidents SET outcome = 'replaced', told_at = ? WHERE type = 'command' AND vehicle_id = ? AND kind = ? AND outcome IS NULL", [now, c.vehicleId, kind]);
    c.id = Number((await insertCommand(gc, c, now, null)).lastInsertRowid);
    return c;
  } catch (e) { warn(gc, 'command not remembered', e); return null; }
}

function insertCommand(gc, c, now, outcome) {
  return run(gc, `INSERT INTO incidents (type, account_id, vehicle_id, action, kind, want, user_id, automation, at, outcome, run_id)
    VALUES ('command', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [c.accountId, c.vehicleId, c.action, c.kind, c.want, c.userId, c.automation, now, outcome, c.runId]);
}

/** Škoda took the command: from now on the reported state counts. */
async function accepted(gc, c) {
  try { await run(gc, 'UPDATE incidents SET accepted = 1, at = ? WHERE id = ? AND outcome IS NULL', [Date.now(), c.id]); } catch (e) { warn(gc, 'command not remembered', e); }
}

/** It failed and the person gets that as the answer: nothing left to tell. */
async function answered(gc, c) {
  try { await run(gc, 'DELETE FROM incidents WHERE id = ? AND outcome IS NULL', [c.id]); } catch (e) { warn(gc, 'command not forgotten', e); }
}

/** Why a command failed, for the text; 'unknown' when it may have reached the vehicle. */
function outcomeOf(e) {
  const code = e && e.code;
  if (code === 'SKODA_SPIN_REJECTED') return 'spin';
  if (code === 'SKODA_UNAUTHORIZED' || code === 'SKODA_NO_SESSION') return 'session';
  if (code === 'SKODA_RATE_LIMITED' || code === 'SKODA_COMMAND_RATE_LIMIT') return 'busy';
  if (code === 'SKODA_API_ERROR' && e.status >= 400 && e.status < 500 && e.status !== 408) return 'refused';
  if (code === 'SKODA_API_ERROR' && e.status >= 500 && e.status !== 504) return 'server';
  return 'unknown';
}

/** A command answered as "on its way" failed afterwards. */
async function failedLate(gc, c, e) {
  if (!c) return;
  if (e && e.spinRejected) { // the refused S-PIN has its own notification
    try { await run(gc, "UPDATE incidents SET outcome = 'spin', told_at = ? WHERE id = ? AND outcome IS NULL", [Date.now(), c.id]); } catch (err) { warn(gc, 'failed command not remembered', err); }
    await flush(gc);
    return;
  }
  try {
    const outcome = outcomeOf(e);
    const r = await run(gc, 'UPDATE incidents SET outcome = ? WHERE id = ? AND outcome IS NULL', [outcome, c.id]);
    if (!Number(r.changes)) {
      if ((await all(gc, 'SELECT id FROM incidents WHERE id = ?', [c.id])).length) return; // told or replaced meanwhile
      await insertCommand(gc, c, Date.now(), outcome);
    }
  } catch (err) { warn(gc, 'failed command not remembered', err); return; }
  await flush(gc);
}

/** Škoda refused the S-PIN of this command (called once per refused S-PIN, store.markSpinRejected). */
async function spinRejected(gc, vehicle, action, by) {
  try {
    const automation = by.automation === true;
    await run(gc, "INSERT INTO incidents (type, account_id, vehicle_id, action, user_id, automation, skip_user, at, outcome) VALUES ('spin', ?, ?, ?, ?, ?, ?, ?, 'refused')",
      [vehicle.account_id, vehicle.id, action, Number.isInteger(by.userId) ? by.userId : null, automation ? 1 : 0,
        automation && by.via === TELLS_RULE_OWNER && !by.late && Number.isInteger(by.userId) ? by.userId : null, Date.now()]);
  } catch (e) { warn(gc, 'refused S-PIN not remembered', e); }
}

/** The state of a switch ('on' | 'off' | null) in a stored vehicle state, and when the vehicle reported it (ms or null). */
function reported(state, kind) {
  const s = state || {};
  const cl = s.climate || {};
  const ch = s.charging || {};
  const up = (x) => String(x).toUpperCase();
  const known = (x) => x != null && !['UNKNOWN', 'INVALID', 'ERROR'].includes(up(x));
  let on = null;
  let ts = null;
  if (kind === 'lock') { on = typeof s.locked === 'boolean' ? s.locked : null; ts = s.captured && s.captured.lock; } else if (kind === 'charging') {
    on = known(ch.state) ? up(ch.state) === 'CHARGING' : null;
    ts = s.captured && s.captured.charging;
  } else {
    if (kind === 'climate') on = known(cl.state) ? up(cl.state) !== 'OFF' : null;
    else on = typeof cl.windowHeating === 'boolean' ? cl.windowHeating : null;
    ts = s.captured && s.captured.climate;
  }
  const at = typeof ts === 'string' ? Date.parse(ts) : NaN;
  return { state: on == null ? null : (on ? 'on' : 'off'), at: Number.isFinite(at) ? at : null };
}

/** What a state read says about an open command: 'confirmed' | 'state' (failed) | null (cannot tell yet). */
function judge(row, vehicleState) {
  const r = reported(vehicleState, row.kind);
  if (r.state == null) return null;
  if (r.state === row.want) return r.at != null && r.at >= row.at - CLOCK_MS && r.at <= row.at + DECIDE_MS ? 'confirmed' : null;
  return r.at != null && r.at - row.at >= SETTLE_MS && r.at - row.at <= DECIDE_MS ? 'state' : null;
}

/** After a successful sync that started at `startedAt`: compare the open commands with the fresh state. */
async function onSynced(gc, accountId, startedAt) {
  try {
    if ((await all(gc, "SELECT id FROM incidents WHERE type = 'signed_out' AND account_id = ?", [accountId])).length) {
      await run(gc, "DELETE FROM incidents WHERE type = 'signed_out' AND account_id = ?", [accountId]);
    }
    const open = await all(gc, "SELECT * FROM incidents WHERE type = 'command' AND account_id = ? AND accepted = 1 AND outcome IS NULL AND at < ?", [accountId, startedAt]);
    for (const row of open) {
      const v = await store.getVehicle(gc, row.vehicle_id);
      const j = v ? judge(row, v.state) : 'gone';
      if (j === 'gone') { await endSilently(gc, row); continue; }
      if (j === 'confirmed') {
        // an unconfirmed one from now on is news again
        await run(gc, "UPDATE incidents SET outcome = 'quiet' WHERE vehicle_id = ? AND kind = ? AND outcome = 'unconfirmed' AND told_at IS NOT NULL", [row.vehicle_id, row.kind]);
      }
      if (j === 'confirmed' && row.run_id) await run(gc, "UPDATE incidents SET outcome = 'confirmed', told_at = ? WHERE id = ? AND outcome IS NULL", [Date.now(), row.id]);
      else if (j === 'confirmed') await run(gc, 'DELETE FROM incidents WHERE id = ? AND outcome IS NULL', [row.id]);
      else if (j) await run(gc, 'UPDATE incidents SET outcome = ? WHERE id = ? AND outcome IS NULL', [j, row.id]);
      else if (!row.checked && startedAt - row.at >= CHECK_MS - MIN) await run(gc, 'UPDATE incidents SET checked = 1 WHERE id = ?', [row.id]);
    }
  } catch (e) { warn(gc, 'commands not checked', e); }
  await flush(gc);
}

/** How it ended is not known, and nobody is told: 'unknown' only for a rule that waits. */
function endSilently(gc, row) {
  return run(gc, "UPDATE incidents SET outcome = 'quiet', told_at = ? WHERE id = ? AND outcome IS NULL", [Date.now(), row.id]);
}

/** What a command nobody confirmed is called: 'unknown' | 'unconfirmed' (locking, the car was locked already) → told; 'quiet' → not. */
function worthTelling(row, v) {
  if (reported(v.state, row.kind).state !== row.want) return 'unknown';
  return row.action === 'lock' ? 'unconfirmed' : 'quiet';
}

/** Did a rule's locking end 'unconfirmed' a short while ago? The owners know then. Open or unknown ('unknown') is told every time. */
async function toldBefore(gc, row, outcome, now) {
  if (!row.automation || outcome !== 'unconfirmed') return false;
  return (await all(gc, "SELECT id FROM incidents WHERE type = 'command' AND automation = 1 AND vehicle_id = ? AND action = 'lock' AND outcome = ? AND at > ? LIMIT 1", [row.vehicle_id, outcome, now - AGAIN_MS])).length > 0;
}

/** DECIDE_MS are over: not confirmed. */
async function decide(gc, now) {
  for (const row of await all(gc, "SELECT * FROM incidents WHERE type = 'command' AND outcome IS NULL AND at <= ?", [now - DECIDE_MS])) {
    const v = await store.getVehicle(gc, row.vehicle_id);
    const outcome = v ? worthTelling(row, v) : 'quiet';
    if (outcome === 'quiet' || await toldBefore(gc, row, outcome, now)) await endSilently(gc, row);
    else await run(gc, 'UPDATE incidents SET outcome = ? WHERE id = ? AND outcome IS NULL', [outcome, row.id]);
  }
}

/** Accounts with a command still open after CHECK_MS — each command asks for one extra read only. */
async function accountsToCheck(gc) {
  const now = Date.now();
  const rows = await all(gc, "SELECT id, account_id FROM incidents WHERE type = 'command' AND accepted = 1 AND checked = 0 AND outcome IS NULL AND at <= ? AND at > ?", [now - CHECK_MS, now - DECIDE_MS]);
  for (const r of rows) await run(gc, 'UPDATE incidents SET checked = 1 WHERE id = ?', [r.id]);
  return [...new Set(rows.map((r) => r.account_id))];
}

// ─── Account ────────────────────────────────────

/** Accounts that have to be signed in again: one incident each, until a sync works again (onSynced). */
async function checkAccounts(gc) {
  try {
    // without a vehicle it never worked: whoever adds the account sees that on the page
    const rows = await all(gc, `SELECT id, status_detail FROM accounts a WHERE status = 'login_failed'
      AND EXISTS (SELECT 1 FROM vehicles v WHERE v.account_id = a.id)
      AND NOT EXISTS (SELECT 1 FROM incidents i WHERE i.type = 'signed_out' AND i.account_id = a.id)`);
    for (const r of rows) {
      const cause = LOGIN_CAUSES[String(r.status_detail || '').split(':')[0]] || 'login';
      await run(gc, "INSERT OR IGNORE INTO incidents (type, account_id, at, outcome) VALUES ('signed_out', ?, ?, ?)", [r.id, Date.now(), cause]);
    }
  } catch (e) { warn(gc, 'account status not checked', e); }
  await flush(gc);
}

// ─── Sending ────────────────────────────────────

function t(lang, key, params) { return notify.fmt(texts, lang, key, params); }

/** The vehicle in a text; its name can be the VIN when Škoda has none (store.upsertVehicle). */
function nameOf(v, lang) {
  const clean = (s) => String(s || '').replace(/[\0-\x1f\x7f]/g, ' ').trim().slice(0, 60);
  const usable = [v.name, v.model].map(clean).find((s) => s && !s.toUpperCase().includes(String(v.vin).toUpperCase()));
  return usable || t(lang, 'portal.vehicle');
}

async function recipients(gc, row) {
  const users = new Map((await gc.users.list()).map((u) => [u.id, u]));
  if (row.type === 'signed_out') {
    const owners = (await all(gc, 'SELECT DISTINCT o.user_id FROM vehicle_owners o JOIN vehicles v ON v.id = o.vehicle_id WHERE v.account_id = ? ORDER BY o.user_id', [row.account_id]))
      .map((r) => r.user_id).filter((id) => users.has(id));
    return owners.length ? owners : [...users.values()].filter((u) => u.role === 'admin').map((u) => u.id);
  }
  const owners = await store.ownerIdsOf(gc, row.vehicle_id);
  let to;
  if (row.automation || row.user_id == null) to = owners;
  else to = owners.includes(row.user_id) || (users.get(row.user_id) || {}).role === 'admin' ? [row.user_id] : [];
  if (row.type === 'command' && row.outcome === 'spin') {
    // queued behind the command whose S-PIN was refused: who was just told that does not need it twice
    const told = await all(gc, "SELECT * FROM incidents WHERE type = 'spin' AND account_id = ? AND told_at > ?", [row.account_id, Date.now() - DECIDE_MS]);
    for (const x of told) { const got = await recipients(gc, x); to = to.filter((id) => !got.includes(id)); }
  }
  return to.filter((id) => users.has(id) && id !== row.skip_user);
}

/** Incident → gc.notify payload. The title names neither the vehicle nor a person: GateControl logs it. */
function toNotification(gc, row, vehicle, users, lang) {
  const base = { users, data: { ...notify.openAction(gc, lang), ...(vehicle ? { vehicle_id: vehicle.id } : {}) } };
  if (row.type === 'signed_out') {
    return { ...base, topic: 'account_signed_out', title: t(lang, 'note.signed_out_title'), body: t(lang, `note.signed_out_${row.outcome}`), priority: 'normal', collapseKey: `account:${row.account_id}`, ttl: 7 * 24 * 3600 };
  }
  const p = { name: nameOf(vehicle, lang), action: t(lang, `note.do_${row.action}`) };
  const priority = row.action === 'lock' ? 'high' : 'normal'; // it stands open
  if (row.type === 'spin') {
    return { ...base, topic: 'spin_rejected', title: t(lang, 'note.spin_title'), body: t(lang, 'note.spin_body', p), priority, collapseKey: `spin:${row.account_id}`, ttl: 24 * 3600 };
  }
  const unknown = row.outcome === 'unknown' || row.outcome === 'unconfirmed';
  const why = row.outcome === 'state' ? `note.why_state_${row.kind}_${row.want}` : `note.why_${row.outcome}`;
  return {
    ...base, topic: 'command_failed', priority, collapseKey: `command:${row.vehicle_id}:${row.kind}`, ttl: 6 * 3600,
    title: t(lang, unknown ? 'note.unknown_title' : 'note.failed_title'),
    body: unknown ? t(lang, `note.${row.outcome}_body`, p) : `${t(lang, 'note.failed_body', p)} ${t(lang, why)}`,
  };
}

/** Why a command failed, in one sentence. */
function reasonOf(row, lang) {
  const why = t(lang, row.outcome === 'state' ? `note.why_state_${row.kind}_${row.want}` : `note.why_${row.outcome}`);
  return why.split(/(?<=\.) /)[0];
}

/** Tell GateControl how the commands of other plugins ended. What cannot be reported now is tried again by the next tick. */
async function reportRuns(gc, lang) {
  for (const row of await all(gc, 'SELECT * FROM incidents WHERE run_id IS NOT NULL AND outcome IS NOT NULL ORDER BY id')) {
    const failed = !['confirmed', 'unknown', 'unconfirmed', 'quiet', 'replaced'].includes(row.outcome);
    try {
      if (gc.actions && typeof gc.actions.report === 'function' && Date.now() - row.at <= STALE_MS) {
        await gc.actions.report({
          runId: row.run_id, result: row.outcome === 'confirmed' ? 'ok' : (failed ? 'failed' : 'unknown'),
          message: failed ? reasonOf(row, lang) : (row.outcome === 'replaced' ? t(lang, 'note.run_replaced') : null),
        });
      }
    } catch (e) {
      warn(gc, 'result of a command not reported', e);
      if (!e || e.code !== 'ERR_INVALID') continue;
    }
    await run(gc, 'UPDATE incidents SET run_id = NULL WHERE id = ?', [row.id]);
  }
}

let chain = Promise.resolve();

/** Send what is not told yet, one after the other. Never throws; what GateControl refused is tried again by the next tick. */
function flush(gc) {
  chain = chain.then(async () => {
    const rows = await all(gc, 'SELECT * FROM incidents WHERE outcome IS NOT NULL AND (told_at IS NULL OR run_id IS NOT NULL) ORDER BY id');
    if (!rows.length) return;
    const lang = notify.langOf(await gc.settings.all());
    await reportRuns(gc, lang);
    for (const row of rows.filter((x) => x.told_at == null)) {
      const now = Date.now();
      const vehicle = row.vehicle_id == null ? null : await store.getVehicle(gc, row.vehicle_id);
      const stale = row.type !== 'signed_out' && now - row.at > STALE_MS;
      const users = stale || (row.vehicle_id != null && !vehicle) ? [] : await recipients(gc, row);
      // told first, then sent: a restart in between must not send it twice
      const mark = await run(gc, 'UPDATE incidents SET told_at = ? WHERE id = ? AND told_at IS NULL', [now, row.id]);
      if (!Number(mark.changes)) continue;
      if (row.type === 'command') gc.log.warn('vehicle command not carried out', `vehicle ${row.vehicle_id}`, row.action, row.outcome);
      if (!users.length) {
        // nobody heard of it: it must not hold back the next one (toldBefore)
        if (row.outcome === 'unconfirmed') await run(gc, "UPDATE incidents SET outcome = 'quiet' WHERE id = ?", [row.id]);
        continue;
      }
      const r = await alerts.send(gc, toNotification(gc, row, vehicle, users, lang));
      if (!r.sent) await run(gc, 'UPDATE incidents SET told_at = NULL WHERE id = ?', [row.id]);
    }
  }).catch((e) => warn(gc, 'notification about a failure not sent', e));
  return chain;
}

/** Background: commands nobody confirmed, signed-out accounts, unsent notifications, old rows. */
async function tick(gc) {
  const now = Date.now();
  try {
    // most ticks have nothing to do: then nothing is written either
    if ((await all(gc, 'SELECT id FROM incidents LIMIT 1')).length) {
      await decide(gc, now);
      await run(gc, "DELETE FROM incidents WHERE type <> 'signed_out' AND told_at < ?", [now - KEEP_MS]);
    }
  } catch (e) { warn(gc, 'commands not checked', e); }
  await checkAccounts(gc); // sends too
}

module.exports = {
  SETTLE_MS, CLOCK_MS, CHECK_MS, DECIDE_MS, STALE_MS, AGAIN_MS,
  begin, accepted, answered, failedLate, spinRejected, onSynced, accountsToCheck, checkAccounts, tick, flush, judge, outcomeOf, toNotification,
};
