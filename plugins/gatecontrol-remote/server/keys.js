'use strict';

// 1.8 (gc.remote version 9): „Schlüssel automatisch einrichten“ — GateControl signs in once with a user and a password,
// puts its own key into authorized_keys (restricted with from="…" and no forwarding), tests it and switches the device to
// the key. The password goes from the administrator's browser through the plugin to GateControl and is dropped after
// the call: never in the vault, the plugin's database or a log, not even on an error. Only administrators, at most 5
// attempts per device in 10 minutes (GateControl counts the same).
//
//   POST   admin/devices/<id>/hostkey-scan   → { hostKey: { alg, sha256, pinned, matches? } } — the fingerprint first (3a)
//   POST   admin/devices/<id>/install-key    { username, password, account: self|root, sudoPassword?, confirm?, restrictFrom,
//                                              clearPassword, replaceOwnKey } → { result: { ok, steps, account, path, from,
//                                              fingerprint }, device }; an error → its code with { step, steps, attemptsLeft }
//   POST   admin/devices/<id>/test-key       → { result: { ok, steps, attemptsLeft, error? } } — a login with the key only (the copy way)
//   DELETE admin/devices/<id>/key            → { removedRemote, reason?, device } — the own line on the device, then the key in the vault
//
// Without version 9 the page offers „SSH-Schlüssel erzeugen“ as before (the public half to copy).
//
// 1.10 (gc.remote version 11): `core: true` — „GateControl-Schlüssel“: the key of the core (Einstellungen › Fernwartung)
// instead of a key of the device („Gerätschlüssel“). Only an administrator in this request (actorId); the device then
// keeps the reference 'gc:server', never a key. The same comment gatecontrol:dev-<id>: a device key's line is replaced.
//   POST   admin/devices/<id>/core-key/line    { account } → { lines, line, from, fingerprints, account } — the copy way
//   POST   admin/devices/<id>/core-key/adopt   → { result, device } — „Auf GateControl-Schlüssel umstellen“ (no password)
//   POST   admin/devices/<id>/core-key/retry   → { result, device } — the renewal's step for this line now
// test-key and DELETE key work with either key.

const devices = require('./devices');
const log = require('./log');
const { fail, fromHost, iso } = require('./util');

const SHA_RE = /^[A-Za-z0-9+/]{43}$/;
// the user name GateControl accepts (gc.remote.installKey)
const USER_RE = /^[A-Za-z0-9._][A-Za-z0-9._@-]{0,63}$/;
const WINDOW_MS = 600000;
const MAX_TRIES = 5;
const tries = new Map(); // device id → timestamps of the attempts (this process)

const v9 = (gc) => !!(gc.remote && gc.remote.version >= 9 && typeof gc.remote.installKey === 'function');
// 1.10: the GateControl SSH key of the core in the plugin (gc.remote version 11)
const v11 = (gc) => !!(gc.remote && gc.remote.version >= 11 && gc.remote.coreKey && typeof gc.remote.coreKey.lineFor === 'function');
const CORE_REF = devices.CORE_REF;

function reset() { tries.clear(); }

function sshTarget(d) {
  if (d.protocol !== 'ssh' || d.kind !== 'target') throw fail('invalid', { field: 'protocol' });
  return devices.targetOf(d);
}

function attemptsLeft(id, now) {
  const list = (tries.get(id) || []).filter((t) => now - t < WINDOW_MS);
  tries.set(id, list);
  return Math.max(0, MAX_TRIES - list.length);
}

/** POST admin/devices/<id>/hostkey-scan */
async function scan(gc, id) {
  if (!v9(gc)) throw fail('offline');
  const d = await devices.need(gc, id);
  let k;
  try { k = await gc.remote.hostKeys.scan(sshTarget(d)); } catch (e) { throw fromHost(e); }
  if (!k || !SHA_RE.test(String(k.sha256 || '').replace(/^SHA256:/, ''))) throw fail('unreachable');
  return { alg: String(k.alg || ''), sha256: String(k.sha256).replace(/^SHA256:/, ''), pinned: !!k.pinned, ...(k.pinned ? { matches: k.matches !== false } : {}) };
}

/** The body of install-key, checked (the password is only passed on). */
function input(b) {
  const x = b && typeof b === 'object' ? b : {};
  const username = typeof x.username === 'string' ? x.username.trim() : '';
  if (!USER_RE.test(username)) throw fail('invalid', { field: 'username' });
  if (typeof x.password !== 'string' || !x.password || x.password.length > 1024) throw fail('invalid', { field: 'password' });
  const account = x.account === 'root' ? 'root' : 'self';
  if (x.account != null && x.account !== 'self' && x.account !== 'root') throw fail('invalid', { field: 'account' });
  if (x.sudoPassword != null && (typeof x.sudoPassword !== 'string' || !x.sudoPassword || x.sudoPassword.length > 1024)) throw fail('invalid', { field: 'sudoPassword' });
  const confirm = x.confirm == null ? null : String(x.confirm).replace(/^SHA256:/, '');
  if (confirm != null && !SHA_RE.test(confirm)) throw fail('invalid', { field: 'confirm' });
  if (x.core != null && typeof x.core !== 'boolean') throw fail('invalid', { field: 'core' });
  return { username, password: x.password, account, sudoPassword: account === 'root' && x.sudoPassword ? x.sudoPassword : null, confirm,
    restrictFrom: x.restrictFrom !== false, clearPassword: x.clearPassword !== false, replaceOwnKey: x.replaceOwnKey === true, core: x.core === true };
}

const stepsOf = (r) => (Array.isArray(r && r.steps) ? r.steps.slice(0, 8).map((s) => ({ id: String(s.id || ''), state: String(s.state || ''), ms: Number.isFinite(s.ms) ? Math.round(s.ms) : null,
  detail: s.detail == null ? null : String(s.detail).slice(0, 200) })) : []);

/** POST admin/devices/<id>/install-key */
async function install(gc, user, id, b, now = Date.now()) {
  if (!v9(gc)) throw fail('offline');
  const d = await devices.need(gc, id);
  const target = sshTarget(d);
  const x = input(b);
  if (x.core && !v11(gc)) throw fail('offline');
  if (attemptsLeft(d.id, now) <= 0) throw fail('rate_limited', { attemptsLeft: 0 });
  tries.get(d.id).push(now);
  // a vault entry of the device (password, device key): the core may take the login from it; never the reference
  const handle = d.credential && d.credential !== CORE_REF ? d.credential : null;
  let r;
  try {
    r = await gc.remote.installKey(target, {
      ...(handle ? { credential: handle } : {}), login: { username: x.username, password: x.password }, account: x.account,
      ...(x.sudoPassword ? { sudoPassword: x.sudoPassword } : {}), ...(x.confirm ? { hostKey: { confirm: x.confirm } } : {}),
      restrictFrom: x.restrictFrom, ...(x.core ? { coreKey: true, actorId: user.id } : { replaceOwnKey: x.replaceOwnKey, keepPassword: !x.clearPassword }),
    });
  } catch (e) {
    const err = fromHost(e);
    await log.write(gc, 'remote_key_install_failed', { device: d, userId: user.id, details: { code: err.code, step: null, sudo: x.account === 'root' } }, now);
    err.extra = { ...(err.extra || {}), attemptsLeft: attemptsLeft(d.id, now) };
    delete err.extra.message;
    throw err;
  }
  if (!r || r.ok !== true) {
    const code = r && r.error && typeof r.error.code === 'string' && /^[a-z_]{2,40}$/.test(r.error.code) ? r.error.code : 'internal';
    const step = r && r.error && typeof r.error.step === 'string' ? r.error.step.slice(0, 20) : null;
    await log.write(gc, 'remote_key_install_failed', { device: d, userId: user.id, details: { code, step, sudo: x.account === 'root' } }, now);
    // password_auth_off / not_posix: GateControl's key is in the vault now, the line comes for the copy way (1.10: with the
    // core's key the copy way asks lineFor itself)
    if (!x.core && r && typeof r.credential === 'string' && r.credential && r.credential !== d.credential && r.credential !== CORE_REF) {
      const fresh0 = await devices.need(gc, id);
      fresh0.credential = r.credential;
      fresh0.credentialUnreadable = false;
      await devices.write(gc, fresh0, now);
    }
    throw fail(code, { step, steps: stepsOf(r), attemptsLeft: left(r, d.id, now), ...(r && r.rolledBack ? { rolledBack: true } : {}),
      ...(r && typeof r.line === 'string' && r.line.length < 2000 ? { line: r.line } : {}), ...(r && r.fromGuessed ? { fromGuessed: true } : {}),
      ...(r && Number.isFinite(r.retryAfter) ? { retryAfter: Math.round(r.retryAfter) } : {}) });
  }
  const fresh = await devices.need(gc, id);
  if (x.core) {
    // the core's key: the reference only; the device's own key (if any) is useless now — its line was replaced
    const old = fresh.credential && fresh.credential !== CORE_REF ? fresh.credential : null;
    fresh.credential = CORE_REF;
    fresh.credentialUnreadable = false;
    fresh.config.ssh_engine = 'term';
    if (old) await dropOld(gc, old, x.clearPassword);
  } else if (typeof r.credential === 'string' && r.credential && r.credential !== fresh.credential) { fresh.credential = r.credential; fresh.credentialUnreadable = false; }
  const from = Array.isArray(r.from) ? r.from.filter((a) => typeof a === 'string' && /^[0-9a-fA-F.:/]{2,50}$/.test(a)).slice(0, 8) : [];
  const fp = r.fingerprint && typeof r.fingerprint === 'object' ? { alg: String(r.fingerprint.alg || ''), sha256: String(r.fingerprint.sha256 || '') } : null;
  const account = typeof r.user === 'string' && r.user ? r.user.slice(0, 64) : (x.account === 'root' ? 'root' : x.username);
  fresh.config.key = { auto: true, core: x.core, account, sudo: x.account === 'root',
    path: typeof r.path === 'string' ? r.path.slice(0, 200) : null, from, fingerprint: fp, installedAt: iso(now), installedBy: user.id, passwordCleared: x.clearPassword };
  delete fresh.config.last_auth_failed;
  await devices.write(gc, fresh, now, { login: true });
  let hostKey = r.hostKey && typeof r.hostKey === 'object' ? { alg: String(r.hostKey.alg || ''), sha256: String(r.hostKey.sha256 || '') } : null;
  if (!hostKey) { try { const p = ((await gc.remote.hostKeys.list()) || []).find((k) => k.targetId === 'dev-' + d.id); hostKey = p ? { alg: p.alg, sha256: p.sha256 } : null; } catch { hostKey = null; } }
  await log.write(gc, 'remote_key_installed', { device: fresh, userId: user.id, details: { account: fresh.config.key.account, sudo: x.account === 'root', from, key: fp, host: hostKey, ...(x.core ? { core: true } : {}) } }, now);
  tries.delete(d.id);
  return { ok: true, steps: stepsOf(r), account: fresh.config.key.account, path: fresh.config.key.path, from, fingerprint: fp, hostKey };
}

/** DELETE admin/devices/<id>/key — the own line goes on the device (signed in with the key), then the key in the vault. */
async function remove(gc, user, id, now = Date.now()) {
  if (!v9(gc)) throw fail('offline');
  const d = await devices.need(gc, id);
  const target = sshTarget(d);
  if (!d.credential) throw fail('key_missing');
  const core = d.credential === CORE_REF;
  let removedRemote = false;
  let reason = null;
  try {
    const r = await gc.remote.removeKey(target, { credential: d.credential });
    removedRemote = !!(r && r.removedRemote);
    if (!removedRemote) reason = r && typeof r.reason === 'string' ? r.reason.slice(0, 40) : 'unreachable';
  } catch (e) { gc.log.info('key not removed on the device', (e && e.code) || 'error'); reason = fromHost(e).code; }
  // 1.10: the core's key is no vault entry of the plugin — the reference goes (not done on the device: the core lists
  // the line as „Zeile noch vorhanden“)
  if (!core) { try { await gc.remote.vault.put({ handle: d.credential, privateKey: null, passphrase: null }); } catch (e) { throw fromHost(e); } }
  const fresh = await devices.need(gc, id);
  const before = fresh.config.key || null;
  delete fresh.config.key;
  if (core) fresh.credential = null;
  await devices.write(gc, fresh, now, { login: true });
  await log.write(gc, 'remote_key_removed', { device: fresh, userId: user.id, details: { removedRemote, reason, account: before ? before.account : null, ...(core ? { core: true } : {}) } }, now);
  return { removedRemote, reason, comment: 'gatecontrol:dev-' + d.id };
}

/** POST admin/devices/<id>/test-key — a login with GateControl's key only (after the line was put in by hand). */
async function test(gc, user, id, now = Date.now()) {
  if (!v9(gc) || typeof gc.remote.testKey !== 'function') throw fail('offline');
  const d = await devices.need(gc, id);
  const target = sshTarget(d);
  // 1.10: the copy way of the core's key — a line of lineFor is pending until this test logged in with it
  const pending = d.config.key && d.config.key.core && d.config.key.pending;
  const core = d.credential === CORE_REF || !!pending;
  if (core && !v11(gc)) throw fail('offline');
  if (!d.credential && !core) throw fail('key_missing');
  let r;
  try { r = await gc.remote.testKey(target, core ? { credential: CORE_REF, ...(pending && d.config.key.account ? { account: d.config.key.account } : {}) } : { credential: d.credential }); } catch (e) { throw fromHost(e); }
  const ok = !!(r && r.ok === true);
  if (ok && core) {
    const old = d.credential && d.credential !== CORE_REF ? d.credential : null;
    d.credential = CORE_REF;
    d.credentialUnreadable = false;
    d.config.ssh_engine = 'term';
    d.config.key = { ...(d.config.key || {}), core: true, auto: false, pending: false, installedAt: iso(now), installedBy: user.id };
    delete d.config.last_auth_failed;
    await devices.write(gc, d, now);
    if (old) await dropOld(gc, old, true);
    await log.write(gc, 'remote_key_installed', { device: d, userId: user.id, details: { account: d.config.key.account || null, core: true, by: 'test' } }, now);
  } else if (ok && d.config.last_auth_failed) { delete d.config.last_auth_failed; await devices.write(gc, d, now); }
  const code = !ok && r && r.error && typeof r.error.code === 'string' && /^[a-z_]{2,40}$/.test(r.error.code) ? r.error.code : null;
  return { ok, steps: stepsOf(r), attemptsLeft: Number.isInteger(r && r.attemptsLeft) ? r.attemptsLeft : null, ...(ok ? {} : { error: { code: code || 'internal', step: r && r.error ? r.error.step || null : null } }) };
}

/**
 * 1.10: the vault entry of a device that switched to the core's key — its own key is useless now (its line was replaced);
 * a stored password stays unless `clear` (the password went with „Gespeichertes Passwort danach löschen“).
 */
async function dropOld(gc, handle, clear) {
  try {
    const v = await gc.remote.vault.info(handle);
    if (clear || !v || !v.has || !v.has.password) await gc.remote.vault.remove(handle);
    else await gc.remote.vault.put({ handle, privateKey: null, passphrase: null });
  } catch (e) { gc.log.debug('old vault entry not cleared', (e && e.code) || 'error'); }
}

/** 1.10: the target of the core's key — a device made here with SSH. */
function coreTarget(gc, d) {
  if (!v11(gc)) throw fail('offline');
  return sshTarget(d);
}

/** POST admin/devices/<id>/core-key/line { account } — the line(s) of the core's key to copy; pending until test-key. */
async function coreLine(gc, user, id, b, now = Date.now()) {
  const d = await devices.need(gc, id);
  const target = coreTarget(gc, d);
  const x = b && typeof b === 'object' ? b : {};
  const account = typeof x.account === 'string' ? x.account.trim() : '';
  if (!USER_RE.test(account)) throw fail('invalid', { field: 'account' });
  let r;
  try { r = await gc.remote.coreKey.lineFor(target, { account, actorId: user.id, ...(x.restrictFrom === false ? { restrictFrom: false } : {}) }); } catch (e) { throw fromHost(e); }
  if (d.credential !== CORE_REF) {
    d.config.key = { core: true, pending: true, auto: false, account, from: Array.isArray(r.from) ? r.from.slice(0, 8) : [], installedAt: null, installedBy: user.id };
    await devices.write(gc, d, now);
  }
  const lines = Array.isArray(r.lines) ? r.lines.filter((l) => typeof l === 'string').slice(0, 2) : (typeof r.line === 'string' ? r.line.split('\n') : []);
  return { lines, line: lines.join('\n'), from: Array.isArray(r.from) ? r.from : [], fingerprints: Array.isArray(r.fingerprints) ? r.fingerprints : [], account };
}

/** POST admin/devices/<id>/core-key/adopt — „Auf GateControl-Schlüssel umstellen“: logged in with the device key, no password. */
async function adopt(gc, user, id, now = Date.now()) {
  const d = await devices.need(gc, id);
  const target = coreTarget(gc, d);
  if (!d.credential || d.credential === CORE_REF) throw fail('key_missing');
  let r;
  try { r = await gc.remote.coreKey.adopt(target, { credential: d.credential, actorId: user.id }); } catch (e) { throw fromHost(e); }
  if (!r || r.ok !== true) {
    const code = r && r.error && typeof r.error.code === 'string' && /^[a-z_]{2,40}$/.test(r.error.code) ? r.error.code : 'internal';
    await log.write(gc, 'remote_key_install_failed', { device: d, userId: user.id, details: { code, step: 'adopt', core: true } }, now);
    throw fail(code, Number.isFinite(r && r.retryAfter) ? { retryAfter: Math.round(r.retryAfter) } : null);
  }
  const fresh = await devices.need(gc, id);
  const old = fresh.credential;
  const from = Array.isArray(r.from) ? r.from.filter((a) => typeof a === 'string' && /^[0-9a-fA-F.:/]{2,50}$/.test(a)).slice(0, 8) : [];
  fresh.credential = CORE_REF;
  fresh.credentialUnreadable = false;
  fresh.config.ssh_engine = 'term';
  fresh.config.key = { ...(fresh.config.key || {}), core: true, auto: true, pending: false, account: typeof r.account === 'string' ? r.account.slice(0, 64) : (fresh.config.key && fresh.config.key.account) || null,
    from, installedAt: iso(now), installedBy: user.id, adopted: true };
  delete fresh.config.last_auth_failed;
  await devices.write(gc, fresh, now);
  await dropOld(gc, old, false);
  await log.write(gc, 'remote_key_installed', { device: fresh, userId: user.id, details: { account: fresh.config.key.account, core: true, by: 'adopt', from } }, now);
  return { ok: true, account: fresh.config.key.account, from };
}

/** POST admin/devices/<id>/core-key/retry — the renewal's step for this line now („Erneut versuchen“). */
async function retry(gc, user, id) {
  const d = await devices.need(gc, id);
  if (d.credential !== CORE_REF) throw fail('key_missing');
  const target = coreTarget(gc, d);
  let r;
  try { r = await gc.remote.coreKey.update(target); } catch (e) { throw fromHost(e); }
  return { state: r && typeof r.state === 'string' ? r.state : null, error: r && typeof r.error === 'string' ? r.error : null };
}

/** The attempts left: GateControl's count when it says so, else this process's. */
function left(r, id, now) {
  return r && Number.isInteger(r.attemptsLeft) ? r.attemptsLeft : attemptsLeft(id, now);
}

/** The line for authorized_keys of the copy way (password login off, Windows): from the hub inside the VPN. */
async function lineFor(gc, d, publicKey) {
  if (!publicKey) return null;
  let from = null;
  if (d.config.access_mode !== 'gateway' && typeof gc.remote.hubAddress === 'function') { try { from = await gc.remote.hubAddress(); } catch { from = null; } }
  const opts = (from ? 'from="' + from + '",' : '') + 'no-agent-forwarding,no-X11-forwarding,no-port-forwarding';
  const key = String(publicKey).trim().split(/\s+/).slice(0, 2).join(' ');
  return opts + ' ' + key + ' gatecontrol:dev-' + d.id;
}

module.exports = { v9, v11, scan, install, remove, test, lineFor, coreLine, adopt, retry, reset, attemptsLeft, MAX_TRIES };
