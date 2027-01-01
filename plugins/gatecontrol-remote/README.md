# gatecontrol-remote — Fernzugriff / Remote access

GateControl's former **Remote Desktops** as a shop plugin (stage 1 of the plan "Fernzugriff"). GateControl keeps
the transport — guacd, the tunnels, the session page, the key vault, the gateways' L4 ports and wake-on-LAN
(`permissions.remote`, `gc.remote` version 1, GateControl ≥ 1.281.0, docs/plugins.md "Remote access"); the plugin
owns the devices, the rights, the history and the pages. User manual: [HANDBUCH.md](HANDBUCH.md) / [HANDBOOK.md](HANDBOOK.md).

*Deutsch: siehe [unten](#deutsch).*

## Parts

| Part | Where |
|---|---|
| Admin pages Geräte, Berechtigungen, Sitzungen, Einstellungen | `ui/*.html`, `ui/*.js`, API `admin/*` (`server/admin.js`) |
| Portal tab "Fernzugriff", profile section `rights` | `ui/portal.*`, `ui/profile.*`, API below (`server/api.js`) |
| Devices (the settings of `rdp_routes`, JSON per device) | `server/devices.js` |
| Rights and access lists | `server/rights.js` |
| 1.14: the files of an SSH device (main switch, rights, which devices) | `server/files.js`, `server/recheck.js` (`gc.remote` version 15) |
| 1.16: the same in the apps, the ticket bound to the asking app | `server/files.js`, `server/api.js` `filesDevice`, `server/connect.js` (`gc.remote` version 16) |
| 1.17: updates of the Linux agent (reports, orders, the line for older ones) | `server/update.js` (`gc.remote` version 17 for the line) |
| Sessions in the browser (`gc.remote.session` → `GC.openSession`) | `server/connect.js` |
| History (apps and browser) | `server/history.js` |
| Take-over of the built-in data (hook `legacyImport`) | `server/legacy.js` |
| Old app API `/api/v1/client/rdp*` (hook `clientFacade`) | `server/facade.js` |
| 1.2: SSH in GateControl's terminal (engine `term`), tmux, recording policy | `server/connect.js`, `server/rights.js` (`policyFor`) |
| 1.2: recordings (list, watch, delete, retention) | `server/recordings.js` |

## Rights

`rdp` "Remote Desktops nutzen" (RDP, VNC), `ssh` "SSH nutzen" (SSH, Telnet), `support` "Support-Codes einlösen" and
`share` "Eigene Geräte freigeben" (both prepared for later stages). Per person and per group (`rights` table, `NULL` =
not set): the person's own value wins, else a group with the right, else the default (`share` on, the rest off).
Administrators have every right and reach every device. A device without an access list is open to everybody with
the right (the old rule); with people or groups only to them; with only API tokens (taken over) only to those tokens —
the old apps. Checked on every connect.

1.2: `recording` per person and group (`off` | `optional` | `always`, `NULL` = not set; the own row, else the strictest
group). For a session the stricter of the device's `config.recording` and the person's holds (`rights.policyFor`).

## SSH in GateControl's terminal and recordings (1.2, `gc.remote` version 3)

* `config.ssh_engine`: `term` (GateControl's terminal: xterm.js in the browser, the apps' native terminal; protocol
  `gc-term.v1`) or `guac` (Guacamole). New SSH devices `term`; devices of 1.0/1.1 and taken-over ones `guac`
  (migration `003_terminal.sql`, `legacy.js`; a re-run of the take-over keeps the plugin's choice). With a GateControl
  before version 3 every SSH device uses Guacamole and nothing is recorded.
* `config.tmux_enabled` (default on), `config.tmux_name` (`^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$`, default `gc-<slug>`):
  the ticket carries `options.tmux: { create | attach }`; GateControl runs `tmux new -A -s '<name>'`.
* Host keys: GateControl pins on the first connection after the person confirmed the fingerprint; the plugin shows the
  pin (`gc.remote.hostKeys.list`) and resets it (`remove`). A blocked connection (`host_key_mismatch`) reaches the
  plugin as an `abort` event → protocol `remote_host_key_changed`.
* `POST admin/devices/<id>/key` → `gc.remote.vault.generate` (ed25519; the private key stays in GateControl's vault,
  the device keeps the handle, username and password stay) → `{ publicKey }`.
* Recording: `decideRecording` — `off`: never (`record: true` → `invalid`); `optional`: when the caller sends
  `record: true`; `always`: always — the browser gets GateControl's hint page, an app must send `record: true`
  (`recording_required`). `recording_unavailable` when GateControl cannot record for the engine.
* Recordings: `gc.remote.recordings.list` filtered to the devices the person may watch (administrators all, the owner
  of a PC its PC's), `stream(id, { user })` → a playback ticket for that person (`GC.openSession(ref)`), `remove`;
  hourly `recordingDays` (default 30). Events `recording_viewed` → protocol `remote_recording_viewed`.

## Person API (portal tab, profile section)

A signed-in person (never a kiosk device, never an automation). Errors: `{ ok: false, code, error }` with the HTTP
status of `server/util.js` `STATUS`.

| Call | Answer |
|---|---|
| `GET overview` | `{ rights: { rdp, ssh, support, share }, devices: [{ id, name, protocol, description, online, lastCheck, browser, maintenance, wake, credentialUnreadable, tags }], hasRemote }` — no address, no secret |
| `POST devices/<id>/connect` | `{ session: { ref, expiresAt, protocol, mode, device } }` → the frame calls `GC.openSession(ref)`; codes `no_right`, `disabled`, `no_browser`, `maintenance`, `credential_unreadable`, `limit`, `unlicensed`, `not_allowed`, `unreachable`, `listener_required` |
| `POST devices/<id>/wake` | `{ wake: { sent, via } }`; `rate_limited` (10 s per MAC) |
| `GET profile` | `{ rights, source, admin, devices: { total, rdp, ssh }, hosts: [own PCs], history: [share log of them] }` |
| `POST code/redeem` | 1.1: `{ code, mode: control\|view, via: browser\|app, deviceId? }` → `{ request: { id, device, state: 'waiting', mode, via, expiresAt } }`; `code_invalid`, `code_locked`, `rate_limited`, `no_right`, `offline`, `rdp_off` |
| `GET requests/<id>` · `POST requests/<id>/connect` | the helper waits (`waiting` → `allowed` \| `denied` \| `expired`); connect after `allowed`: browser `{ session }`, app `{ connection }`; `request_waiting`, `request_expired`, `firewall_timeout`, `firewall_failed` |
| `GET devices` (apps) | like `overview`: `{ devices, rights, codeEntry }`; a PC with `kind: 'host'`, `owner`, `connect: { mode: code\|open }`, `ready`, `state`; 1.2: an SSH device with `engine: term\|guac`, `tmux` (the default session name or `null`), every device with `recording: off\|optional\|always` for this person |
| `GET devices/<id>/tmux` | 1.2: `{ sessions: [{ name, windows, attached, created, activity, attachable }], tmux, hostKey: pinned\|unpinned }` — right `ssh` and access; `tmux_unavailable`, `host_key_mismatch`, `credential_required`, `offline` (GateControl before version 3) |
| `POST devices/<id>/connect` (1.2) | `{ via?: browser\|app, tmux?: { attach\|create: name }, record?: bool }` → `{ session: { ref, expiresAt, protocol, mode, engine, recording, tmux, device } }`. `via: app` (app requests only, engine `term` only — no browser switch needed): the app sends `ref` to `POST /api/v1/client/remote/term-token` and opens `/api/v1/remote/ssh-tunnel` (`gc-term.v1`). Codes `recording_required`, `recording_unavailable`, `credential_required`, `invalid` (`tmux`, `record`, `via`) |
| `GET devices/<id>/tmux?windows=1` | 1.8 (`gc.remote` version 9): each session also `id` (`$3`) and `windowList: [{ id: '@7', index, name, active, panes, command }]` (`windows` stays the number); `kill: true` when GateControl can close them (else `false`, no ids) |
| `POST devices/<id>/files` | 1.14 (`gc.remote` version 15; 1.16: apps too, version 16): `{ confirm? }` → `{ session: { ref, expiresAt, engine: 'files', files: { mode: view\|control, sudo } } }` — GateControl's file area without a terminal; `files_off` (main switch), `no_right`, `code_required` (a Linux device „Nur mit Code“), `confirm_required`. `GET overview`: a device whose files the person may open has `files: { mode, sudo }`. A terminal opened in the browser has them beside it |
| … in an app | 1.16 (`gc.remote` version 16): `GET devices` names `files` there too (never with an older GateControl); `POST devices/<id>/connect` `{ files: true }` → `session.files` when the terminal has them beside it. The ticket is made for the asking app (`req.user.device.id`), which sends its `ref` in the header `X-GC-Remote-Ref` to `/api/v1/client/remote/files/…` of GateControl. No browser switch needed; never a gateway, a session with a code or a shared device |
| `POST devices/<id>/tmux/kill` | 1.8: `{ session: { id, name, created }, window?: { id, index } }` → `{ killed: session\|window, sessions, tmux, hostKey, kill }` (the new list with windows) — the right of listing (who may connect; administrators always). GateControl lists again and closes by number only when number, name and time still match. `tmux_gone` (reload quietly), `tmux_changed`, `host_key_unpinned`, `host_key_mismatch`, `auth_failed`, `no_right`, `invalid` (`session`, `window`, `tmux`, `ssh_engine`). Protocol `remote_tmux_killed { session, window, attached, admin }` |
| `POST devices/<id>/tmux/kill-detached` | 1.8: `{ sessions: [{ id, name, created }] }` (1…50) → `{ killed: [ids], skipped: [{ id, reason: attached\|tmux_gone\|tmux_changed }], sessions, … }` — a session someone is attached to is never closed |
| `GET recordings?device&limit` · `POST recordings/<id>/play` | 1.2: the recordings this person may watch (administrators all, owners of a PC its own) `{ recordings: [{ id, deviceId, deviceName, userId, userName, protocol, format, status, startedAt, durationSeconds, bytes }] }` · `{ ref, url, expiresAt, format }` (`not_found` for anybody else) |

## The PC's app (1.1, `host/*`, app requests only)

`req.user.device = { id, platform, vpnIp }` (gc.remote version 2). Signals to the PC: silent pushes on the topic
`remote_signal` (`notifyTopics[].signal`) — `remote.request`, `remote.request.cancel`, `remote.firewall.open`
`{ sessionKey, allow, port, until }`, `remote.firewall.close`, `remote.code.void`.

| Call | Answer |
|---|---|
| `POST host/register` | `{ name, edition, rdp: { available, enabled, port: 3389 }, osUser, appVersion, shareMode? }` → `{ host: { deviceId, shareMode, allowOpen, state }, codeRequired }`; `no_share_right`, `home_edition`, `no_vpn` |
| `POST host/state` | `{ rdp: { enabled }, osUser, online }` → `{ shareMode, allowOpen, pending: [request] }` (every 60 s; 3 missed = offline) |
| `PUT host/share` | `{ shareMode: code\|open }` → `{ shareMode }`; `not_allowed` when the admin locked "ohne Code" |
| `DELETE host` | `{ removed }` — "abgemeldet", requests and rules end, the code goes |
| `POST host/code` | `{ code: '482-913-075', expiresAt }` (≤ 10 min, once, HMAC only) |
| `GET` / `PUT host/access` | `{ users, groups }` → `{ access }` (the owner stays) |
| `POST host/requests/<id>` | `{ decision: allow\|deny, mode? }` → `{ request }`; `request_expired` |
| `GET host/firewall` · `POST host/firewall` | `{ open: [{ sessionKey, allow, port, until }] }` · `{ sessionKey, state: open\|closed\|failed, reason? }` |

### The phone's app (1.3, gc.remote version 4 — only watching)

An Android phone ("Bildschirm freigeben") uses the same calls with `platform: 'android'`: a device `kind: 'host'`,
`platform: 'android'`, `protocol: 'screen'`, no VPN address, no firewall (the phone connects to GateControl's relay
`gc-screen.v1` itself). A request to a phone is always `mode: 'view'`, `kind: 'screen'` and always asked at the phone
(also "ohne Code"); signals add `remote.screen.end { requestId, reason }` (the helper or the plugin ended it).

| Call | Answer |
|---|---|
| `POST host/register` | `{ platform: 'android', name, appVersion, screen: { view, control }, shareMode? }` → `{ host: { deviceId, platform, shareMode, allowOpen, state }, codeRequired }`; `no_share_right`, `screen_unavailable` (GateControl without `gc.remote.screen`) |
| `POST host/state` | `{ online: true }` → `{ shareMode, allowOpen, pending: [{ requestId, from, mode, via, kind, expiresAt }] }` — offline 20 min after the last one |
| `POST host/requests/<id>` | `{ decision: allow\|deny }` → `{ request, screen?: { ref, expiresAt, wsPath: '/api/v1/remote/screen-relay' } }` — `screen.ref` is the sending side: `POST /api/v1/client/remote/screen-token { ref }` at GateControl |
| `POST host/screen/<id>/end` | `{ reason: consent_denied\|stopped\|failed }` → `{ ended }` |

Helpers: `POST code/redeem` → `{ request }` (`kind: 'screen'`, `mode: 'view'`); a phone "ohne Code": `POST devices/<id>/connect`
→ `{ request }`; `POST requests/<id>/connect` → `{ session: { ref, expiresAt, protocol: 'screen', engine: 'screen', mode: 'view', device } }`.

### Controlling a phone (1.4, gc.remote version 5)

* `screen: { view, control }` of `host/register` and `host/state` is stored: `control: true` = this app can carry input out
  (the GitHub build with its accessibility service). `GET devices` → `screen: { view: true, control }` (control also needs
  GateControl with `gc.remote.version >= 5`).
* `POST code/redeem { mode: 'control' }` / `POST devices/<id>/connect { mode: 'control' }` to a phone → a request of mode
  `control` only when the phone can be controlled, else `view` with `modeReason: phone_view_only | server_view_only`. The
  signal `remote.request` and `pending` carry the mode.
* `POST host/requests/<id> { decision: 'allow', mode: 'control' | 'view' }` — control only when asked **and** chosen
  (no `mode` = view). The ticket of `gc.remote.screen` gets that mode, `requests/<id>/connect` names it.
* GateControl's event `phase: 'mode'` (the phone went down to view, for good) sets the request and the history row to view;
  protocol `remote_screen_mode { mode: 'view', reason }`. Contract: gc-screen.v1 input frames, docs/plugins.md of GateControl.

## Admin API (`admin/*`, GateControl's admin UI only)

| Call | Answer |
|---|---|
| `GET devices` | `{ devices: [view], available, gateways: [{ peerId, name, online }], pools: [{ poolId, name }], wizard, features: { keySetup, tmuxKill, enroll, remote } }` (`available`: `gc.remote.gateways`, GateControl after 1.281.0). 1.8: each view has `way` (`home` \| `vpn` \| `agent` \| `net` \| `server`), `auth` (`password` \| `gc_key` \| `own_key` \| `agent` \| `code` \| `failed` \| `null`), `lastAuthFailed: { at, userId, userName, username }` (the last `auth_failed` of the terminal, cleared by a login that works or the key set-up) and `key` (`{ auto, account, sudo, path, from, fingerprint, installedAt, installedBy, installedByName }`) |
| `POST devices` / `PUT devices/<id>` | `{ name, protocol, enabled, config: { <fields of devices.js FIELDS> }, credentials: { username, password, privateKey, passphrase } }` (omitted = keep, `''` = clear) → `{ device }`; a gateway device gets the listener `dev-<id>` (taken over: `route-<id>`) |
| `DELETE devices/<id>` | listener and vault entries go, the history stays |
| `POST devices/<id>/check · wake · connect { mode } · rotated · toggle`, `POST devices/check` | a PC (`kind: 'host'`): connect only "ohne Code" (`code_required`), no check |
| `POST devices/<id>/allow-open` | 1.1: `{ allowOpen }` — lock or allow "ohne Code" for a PC |
| `PUT devices/<id>/access` | `{ users: [ids], groups: [ids], tokens?: [ids] }` (empty = everybody with the right) |
| `GET rights` | `{ people: [{ id, name, role, set, effective, source, groups }], groups: [{ id, name, path, set }], devices: [{ id, name, protocol, enabled, access }], defaults }` |
| `PUT rights/user/<id>` · `PUT rights/group/<id>` | `{ rdp?, ssh?, support?, share? }` each `true` / `false` / `null` |
| `GET rights/user/<id>` | what this person may do and reach |
| `GET sessions?status&device&user&before&limit` · `GET sessions/csv` · `POST sessions/<id>/end` | the history; end = `gc.remote.end({ sessionId })` of an open browser session |
| `GET sessions/shares?device&before&limit` | 1.1: the protocol of the sharing `{ entries: [{ id, at, type, deviceId, deviceName, userId, userName, details }] }` |
| `GET settings` · `PUT settings` | `{ maxPerUser 0…20, maxPerDevice 0…20, historyDays 30…3650, checkMinutes 1…60, recordingDays 1…3650 }`, licence, take-over, `recordings` (GateControl's `recordings.available()`) |
| `POST devices/ssh-engine` | 1.2: `{ engine: term\|guac, ids?: [ids] }` (no ids: every SSH device) → `{ switched, devices }`; protocol `remote_ssh_engine_changed` |
| `POST devices/<id>/connect { engine: 'term' }` | 1.2: try GateControl's terminal on a Guacamole device; a successful start sets `config.term_tested_at` |
| `POST devices/<id>/key` · `DELETE devices/<id>/hostkey` | 1.2: `{ username? }` → `{ publicKey, device }` · `{ removed, device }` (protocol `remote_host_key_reset`); `GET devices/<id>` has `ssh: { engine, tmux, hostKey, publicKey, termTestedAt, available }` |
| `GET candidates` | 1.7 (`gc.remote` version 7): `{ available, vpn, peers, gateways, routes, known, checkMinutes }` — the list of the wizard „Gerät hinzufügen“ (`gc.remote.candidates` for this administrator; never a MAC, nothing stored); `known`: the devices of the plugin to compare. Without version 7 `{ available: false }` and the old form |
| `POST candidates/scan` · `POST candidates/wake` | 1.7: `{ host, gatewayPeerId?, ports? }` (default 22, 3389, 5900, 23) → `{ scan }` (`gc.remote.scan`; `gateway_offline`) · `{ ref: 'nw-<id>', host, gatewayPeerId }` → `{ wake }` (the MAC stays in GateControl) |
| `POST way` | 1.7: `{ host, port?, gatewayPeerId? }` → `{ way: { kind: vpn\|gateway\|server\|internet, peer, gateway, choices }, access }` — the rule of `server/way.js`; `GET devices/<id>` has `wayDetail` (1.7 `way`; the editor, `hint: { kind: 'lan' }` for an old device with a LAN address under „Nur VPN“) |
| `POST devices/<id>/hostkey-scan` | 1.8 (`gc.remote` version 9): `{ hostKey: { alg, sha256, pinned, matches? } }` — the fingerprint without a login (`gc.remote.hostKeys.scan`); SSH devices made here only |
| `POST devices/<id>/install-key` | 1.8: `{ username, password, account: self\|root, sudoPassword?, confirm?: sha256, restrictFrom = true, clearPassword = true, replaceOwnKey = false }` → `{ result: { ok, steps: [{ id: connect\|hostkey\|install\|test, state, ms, detail }], account, path, from, fingerprint, hostKey }, device }` (`gc.remote.installKey`, `keepPassword = !clearPassword`). The password is only passed on: never stored, never logged. An error → its code with `step`, `steps`, `attemptsLeft`: `auth_failed`, `password_auth_off`, `unreachable`, `timeout`, `host_key_mismatch`, `host_key_rejected`, `host_key_unpinned` (confirm missing), `sudo_password`, `sudo_denied`, `not_posix`, `write_failed`, `key_test_failed`, `own_key`, `rate_limited` (5 in 10 minutes per device). Protocol `remote_key_installed { account, sudo, from, key, host }` / `remote_key_install_failed { code, step, sudo }` |
| `POST devices/<id>/test-key` · `DELETE devices/<id>/key` | 1.8: a login with the key only (the copy way) → `{ result: { ok, steps, attemptsLeft, error? }, device }` · the own line on the device (`gc.remote.removeKey`), then the key in the vault → `{ removedRemote, reason, comment, device }`; protocol `remote_key_removed` |
| `GET devices/<id>/tmux` · `POST devices/<id>/tmux/kill` · `POST devices/<id>/tmux/kill-detached` | 1.8: the calls of the person API as an administrator (with windows) |
| `POST devices/<id>/core-key-line` · `core-key-adopt` · `core-key-retry` | 1.10 (`gc.remote` version 11): the GateControl key of the core — `{ account }` → `{ lines, line, from, fingerprints, account, device }` (`coreKey.lineFor`, pending until `test-key`) · „Auf GateControl-Schlüssel umstellen“ from the device key without a password (`coreKey.adopt`) → `{ result: { ok, account, from }, device }` · the renewal's step now (`coreKey.update`). `install-key` takes `core: true` (`installKey { coreKey, actorId }`); the device then keeps the reference `gc:server` (`auth: core_key`), never a key. `core_key_off`, `core_key_forbidden`, `core_key_gateway`, `core_key_not_installed`. Each device view has `core: { state, account, keys, error, rotating, allowed }` while it uses the key; `features.coreKey: { available, allowed, fingerprint, next, rotating }`, `features.gateways` |
| `PUT devices/<id>/agent-ssh` | 1.10: `{ on, account }` — „Wartung mit GateControl-Schlüssel“ of a Linux agent (root helper: else `agent_update`; an account released at the computer: else `account_not_allowed`; never root). The view has `agentSsh: { on, account, helper, accounts, applied, error, keyMode, reportedAt, offered, user }` |
| gateways (`kind: 'gateway'`) | 1.10: the gateways with „Fernwartung per SSH“ of GateControl (`gatewaySsh.list`, migration `009_gateway_ssh.sql`): `gateway: { peerId, mode, platform, user, online, setup, canOpen, keyState, lastSession }`, `auth: 'gateway'`, `way: 'gateway'`; only `GET`, `PUT …/access` (people and groups only with GateControl's „Gateways im Fernzugriff freigeben“, else `share_off`) and `POST …/connect` (the core's ticket, `confirm: 'page'`); anything else `gateway_managed`. `GET devices` has `gatewayNotice: { count, at } \| null`, `DELETE gateways/notice`, `POST gateways/sync` |
| `POST devices/<id>/duplicate` | 1.8: the settings under the name „… (2)“, without credentials, rights (this administrator) or listener port |
| `POST devices/<id>/agent-update` · `PUT devices/<id>/agent-update` | 1.17: `{ what: 'install' \| 'look' }` · `{ auto }` — the agent is told to look for an update, never which (`agent_update`: it cannot, `agent_offline`, `agent_update_off`: switched off at the computer). The view has `agentUpdate: { version, latest, available, can, off, auto, looked, looking, state: asked\|run\|done\|fail\|null, run: { step, from, to, code, back, path, freeMb, needMb }, missed, line: { wget, curl } \| null }` |
| `POST enroll` | 1.8 (`gc.remote` version 9): `{ ownerId?, name, ssh: { user, tmux, install } \| null, desktop, open, adoptDeviceId?, replaces? }` → `{ enrollment: { ticket, state, name, ownerId, ownerName, options, adoptDeviceId, createdAt, expiresAt, code, url, command, steps: { created, redeemed, vpn, registered }, peerName, vpnIp, deviceId, conflict, hint, device } }` — a set-up code of GateControl for the Linux agent (`gc.remote.enrollment.create`, 10 minutes, once; only administrators); `replaces`: „Neuer Code“, the old ticket is revoked. Table `enrollments` (migration `008_enroll.sql`), the code only while it can be redeemed. `enroll_unavailable` without version 9; `user_disabled`, `no_client_access`, `limit`; `invalid` (`ssh.user` root, `name`, `ownerId`) |
| `GET enroll` · `GET enroll/<ticket>` · `PUT enroll/<ticket>` · `DELETE enroll/<ticket>` | 1.8: the placeholders (not registered, 24 hours) · the live state (`enrollment.status`: redeemed, handshake; registered once host/register of its token arrived; `hint`: `no_handshake` after 2 minutes, `no_share`, `no_share_right`) · the options of the command (the code stays) · revoked and gone |
| `POST enroll/<ticket>/merge` · `POST enroll/<ticket>/keep` | 1.8: „Mit Agent verbinden“ (`adoptDeviceId`): the first host/register of the agent takes the device made by hand over — same id, name, rights, history, tmux name; the agent's way, key and host key; the old password and listener go, the old settings stay in `config.agent_previous` (protocol `remote_agent_adopted`). Another host key than the pinned one: `state: 'conflict'` with `{ pinned, agent }` and two devices until merge or keep |
| `GET whoami` | 1.8: `{ user: { id, name } }` (the owner „Ich“ of a code) |
| `POST devices` (1.7) | `browser_enabled` on unless sent; `access: 'admins'` = only administrators at first; a gateway device without `gateway_listen_port` gets the port GateControl picks (`listenPort: 'auto'`, version 7) |
| `GET recordings?device&limit` · `POST recordings/<id>/play` · `DELETE recordings/<id>` | 1.2: `{ recordings, available }` · `{ ref, url, expiresAt, format }` · `{ removed }` (protocol `remote_recording_deleted`) |
| `PUT rights/user/<id>` · `PUT rights/group/<id>` with `recording` | 1.2: `off` \| `optional` \| `always` \| `null` |
| … with `files`, `filesSudo` | 1.14: `off` \| `view` \| `control` \| `null`; `true` \| `false` \| `null`. `GET rights`: `files: { available, on }` |
| `PUT settings` `{ files }` | 1.14: the main switch; `false` ends every file area |
| `POST devices/<id>/files` | 1.14: the call of the person API as an administrator |

## Take-over (`legacyImport`, dataset `remote`)

Snapshot of docs/plugins.md "Built-in data import": `routes[]` become devices with the same id (`source: import`),
`credential` / `sftp_credential` stay vault handles, `user_ids` / `group_ids` / `token_ids` the access list, the
maintenance windows the device's; gateway routes get `gc.remote.listener({ key: 'route-<id>', … })` (the core reuses
the old L4 route, `shared`); a failure is recorded on the device (`listenerError`) and counted, never fatal. Whoever
could see a target gets `rdp` or `ssh` (`rights.grant`: only where no value is set). `sessions[]` keep their ids
(`imported`). Again: taken-over devices and sessions are replaced, own devices (ids ≥ 100000) and own sessions
(ids ≥ 1000000000) stay. → `{ ok: true, counts: { devices, sessions, maintenance, listenerErrors, rights, unreadable } }`,
kept in the setting `remote.import` (`{ at, counts, runs }`).

## Old app API (`clientFacade`)

Active in GateControl after the take-over. The plugin answers `list`, `status`, `connect`, `browserSession`,
`sessionStart`, `sessionHeartbeat`, `sessionEnd` in the old shape (booleans as booleans, `user_ids` & co. as the old
JSON text, `connect_address` / `connect_port` like `resolveConnectEndpoint` — a gateway target with
`payload.server.connectHost`). Scope `client:rdp` or `full-access`; the right of the person (administrators included)
and the access list as before; never the app's own computer (`user.selfIp`). 1.9: an administrator's app sees every
enabled RDP device and every registered PC (also with a code or offline) in `list`, `status`, `statusAdmin`,
`statusAll` and uses them like in the portal (administrators reach every device): `connect` to a PC "ohne Code"
opens it without a code, also when its access list does not name the administrator; a PC "nur mit Code" (or with
"ohne Code" locked) answers `403 code_required` to administrators, too. Everybody else: unchanged.
`connect` names the vault handle (`fields`: `username, domain` for `user_only`) and the core encrypts with ECDH only
(`400 ecdh_required` without `ecdhPublicKey`). `browserSession` answers `{ guac }`, the core makes the token. A
GateControl without `payload.server` (1.281.0) gets `{ handled: false }` for every call: the core keeps answering from
its own tables. Since 1.1 (gc.remote version 2) also `wake`, `statusAdmin`, `statusAll` — the admin API of the core
(`/api/v1/rdp/:id/wol`, `/:id/status`, `/status`) that the Windows app calls. A PC of the app is in `list` only while
it is shared "ohne Code" and ready; `connect` opens its firewall for `user.selfIp` first, `sessionEnd` closes it,
`browserSession` is refused for it.

## Deutsch

Das frühere **Remote Desktops** von GateControl als Shop-Plugin **Fernzugriff** (Stufe 1). GateControl behält den
Transport (guacd, Tunnel, Sitzungsseite, Tresor, L4-Ports der Gateways, Wake-on-LAN – `gc.remote` Version 1, ab
1.281.0); das Plugin hat Geräte, Rechte, Verlauf und Oberflächen. Seiten: Geräte, Berechtigungen, Sitzungen,
Einstellungen; Portal-Tab „Fernzugriff“; Profil-Abschnitt „Fernzugriff“. Übernahme aus „Remote Desktops“ über
„Daten übernehmen“ / „Erneut übernehmen“ (IDs bleiben, Zugangsdaten als Griffe). Die alte App-Schnittstelle
beantwortet das Plugin über `clientFacade` (nur ECDH), sobald GateControl `payload.server` mitgibt; davor antwortet
der Kern. Eigene Lizenz `gatecontrol-remote` – nicht im Plan, nicht in einer Server-Lifetime; ohne Lizenz bleiben die
Daten, neue Sitzungen gibt es nicht. Seit 1.1 (Stufe 2) melden sich Windows-PCs aus der GateControl-App an
(„Remote Desktop erlauben“): nur mit Code und Bestätigung am PC oder „ohne Code für Berechtigte“, Firewall je Sitzung.
Seit 1.2 (Stufe 3, `gc.remote` Version 3) läuft SSH im eigenen Terminal von GateControl (Browser und Apps nativ) mit
tmux und geprüftem Host-Schlüssel; alte Guacamole-SSH-Geräte stellt der Admin wählbar um. Aufzeichnung je Gerät und je
Person/Gruppe (aus, wählbar, immer – „immer“ nur mit Hinweis), Abspielen und Löschen unter Sitzungen.
Seit 1.8 (`gc.remote` Version 9) zeigt die Admin-Seite Karten oder eine Tabelle mit Filtern und Icon-Knöpfen,
„Schlüssel automatisch einrichten“ trägt den SSH-Schlüssel von GateControl einmal mit Benutzer und Passwort ein (das
Passwort wird nie gespeichert), Codes für den Linux-Agent entstehen direkt auf der Admin-Seite mit Live-Status (auch
zum Umstellen eines von Hand angelegten Geräts), und vor dem Verbinden lassen sich tmux-Sitzungen und Fenster beenden.
Handbuch: [HANDBUCH.md](HANDBUCH.md).
