'use strict';

// A mock of the GateControl plugin host for plugin unit tests (node:test).
//
// It loads the plugin's entry in-process and hands it a `gc` object with the
// shape of the real one (docs/plugins.md "Plugin code (host API)"). Like the
// real IPC every argument and result goes through JSON, and the host checks
// the permissions of plugin.json, throwing errors with the host's codes
// (ERR_NET_DENIED, ERR_STORAGE_DENIED, ERR_USERS_DENIED, ERR_NOTIFY_DENIED,
// ERR_RATE_LIMIT, ERR_INVALID). Database parameters follow the host's rules
// (a string at most 1 MB, a BLOB as { b64 } in parameters and rows). It does
// NOT reproduce the process sandbox, the network checks on resolved addresses
// or the real HTTP stack: network answers come from the handlers a test
// passes in.
//
//   const { createHost } = require('../../../tools/testing/mock-host');
//   const host = await createHost(path.join(__dirname, '..'), {
//     settings: { greeting: 'Hi' },                 // values (defaults from plugin.json are applied)
//     users: [{ id: 1, name: 'Ada', role: 'admin' }],
//     license: { required: false, licensed: true, state: 'valid', expiresAt: null },
//     fetch: async (url, opts) => ({ status: 200, body: '…' }),            // internet
//     targets: { gateway: [{ label: 'deCONZ', fetch: async (path, opts) => ({ status: 200, body: '{}' }) }] },
//     discover: async (data, opts) => [{ address: '192.168.1.5', port: 6445, data: Buffer }],
//     // GateControl ≥ 1.184.0: gc.http.websocket — peer.send(text | Buffer) / peer.close(code, reason)
//     // reach the plugin; the returned { message(data), close(code) } get what the plugin sends
//     websocket: async (url, opts, peer) => ({ message: (data) => peer.send(data) }),
//   });
//   await host.start();
//   const res = await host.request({ method: 'GET', path: '/ping' });
//   host.logs, host.notifications, host.fetches; await host.close();
//
// plugin.json "handbook" and "setupNotices" (GateControl ≥ 1.241.0: tab „Handbuch“, banner „Handeln nötig“) are only
// read by the host's settings pages, never by the plugin's code — the mock host ignores them like an older GateControl
// (tools/handbook.js checks them in tools/validate.js).
//   notifications: legacy gc.notify(message, { severity }) → { message, severity };
//   gc.notify({ topic, title, … }) (GateControl ≥ 1.154.0) → { topic, title, body,
//   priority, users, collapseKey, ttl, data } with the host's checks. Options:
//   notifyApi: 'legacy' emulates a GateControl < 1.154.0 (the child turns every
//   argument into a string), notifyFail: (n) => error code to throw instead.
//   await host.legacyImport(snapshot); await host.portalVisible({ id: 2, name: 'Ada', role: 'user' }, 'section-id');
//   await host.portalTiles(user); await host.portalSearch(user, 'lamp');
//   await host.quickActions(user); await host.runQuickAction(user, 'light:3');
//   quick actions of the apps (GateControl's src/services/plugins/quickActions.js):
//   the viewer is { portal: true, loggedIn: true, app: true, ...user }. Stricter
//   than the host, which drops or cuts what does not fit: an entry the host
//   would change throws ERR_INVALID here. runQuickAction lists again first
//   and answers like the host's route: { status: 404 } for an id that is not
//   listed for this viewer, else { status: 200, body: { ok, message, state, widget, unchanged } }.
//   Widgets (GateControl ≥ 1.171.0): an entry's optional `widget` { value, unit, status,
//   state, controls: [stepper | slider | choice] } is checked like the host's sanitizer
//   (which nulls a bad widget; here it throws) and comes back as `widget` (null without
//   one). host.runQuickAction(user, id, lang, { control, value }) runs a control as the
//   route does: an id the action's widget has no control for → { status: 400, body:
//   { ok: false, error: 'invalid_control' } }, a value outside min…max (stepper, slider)
//   or not an option id (choice) → 400 invalid_value; else the hook gets control/value.
//   Devices (GateControl ≥ 1.172.0): an entry's optional `device` { id, title, subtitle?, icon? }
//   (always in the answer, null without one), on a toggle `look` { on?: { icon?, tone? }, off? }
//   (tone good|warn|crit|neutral; answer { on, off } with null for a missing part, null without
//   one) and `confirmWhen` 'on'|'off' (null without); a button carrying look or confirmWhen
//   throws (the host nulls them). A widget may carry `label` (≤ 24), `readings` (≤ 4, each
//   { id, label, value?, unit?, icon?, state? } with value or icon; answer always a list) and
//   `power` (boolean, answer always a boolean, default true). Badge (GateControl ≥ 1.175.0): a
//   widget's optional `badge` { icon, value?, unit?, state?, label? } (icon SVG path data, value a
//   text ≤ 8 or a number, unit ≤ 4 and only with a value, state good|warn|crit, label ≤ 20; the
//   widget's last key, always in the answer, null without one; where the host nulls the badge or a
//   part of it this throws) — shown right of the device name in the widget head.
//   GateControl ≥ 1.317.1 (opt-in: opts.gatecontrol: '1.317.1'): a choice's `value` may be null (no
//   option active), a control may carry `disabled: true` (answer: always the key; a control run of
//   it → { status: 409, body: { ok: false, error: 'control_disabled' } }) and a widget `timeline`
//   { from?, to?, now?, segments: [{ from, to, tone?, color?, label? }] } (1–12, in order, not
//   overlapping; tone good|warn|crit|neutral, color #rgb|#rrggbb, label ≤ 20; the widget's last key,
//   always in the answer, null without one; where the host nulls it this throws).
//   Start tiles: host.portalTiles(user) answers what the hook returned (the portal ignores
//   `items`), but a tile's `items` (≤ 4, { label, icon?, value?, unit?, state? } with value or
//   icon) are checked like the host; host.clientTiles(user) answers like the apps' GET
//   /api/v1/client/tiles: { section, title, value, unit, state, icon, items } (items [] without).
//   await host.appVisible(user)   (the app tab hook appVisible(user, gc); viewer { …user, portal, loggedIn, app: true })
//   permissions.notify { perHour } raises the mock's notification limit; a notifyTopics entry with
//   allowCritical keeps priority 'critical' (otherwise capped to 'high'), as GateControl ≥ 1.164.0.
//   permissions.kiosk (GateControl ≥ 1.165.0): gc.kiosk.allow(userId, allowed) and gc.kiosk.list()
//   (ERR_KIOSK_DENIED without the permission; ERR_INVALID for an unknown user, an administrator or a
//   user given as { disabled: true }, and for allowed not a boolean). host.kiosk is the plugin's set
//   of kiosk users; opts.kiosk: [userId] pre-fills it (what an earlier run left behind).
//   permissions.actions (GateControl ≥ 1.166.0): gc.actions.list({ userId, lang }) and
//   gc.actions.run({ userId, plugin, id, lang, state? }) — the quick actions of OTHER plugins, given by the test
//   (opts.actionsApi: false → no gc.actions at all. GateControl ≥ 1.180.0 via opts.gatecontrol: permissions.actions may be
//   { interactive: true }; list items also carry actionId, label, needsConfirm, confirmWhen; run takes actionId
//   '<plugin>/<id>' (not with plugin + id), via, interactive (with { interactive: true } only, else ERR_ACTIONS_DENIED:
//   the target gets the viewer { …, automation: false, interactive: true, via }) and answers { ok, result, code };
//   60 runs per minute; gc.services.call payloads up to 512 KB):
//     opts.actions: [{ plugin: 'gatecontrol-smarthome', pluginName: 'Smart Home',
//       quickActions: (viewer, lang) => [{ id, title, subtitle, kind, state, … }]   (or actions: [ … ])
//       runQuickAction: (viewer, id, lang) => ({ ok, message, state }) }]          (default { ok: true })
//   Checked like the host (src/services/plugins/hostApi.js): ERR_ACTIONS_DENIED without the
//   permission; ERR_INVALID for a userId that is not a positive integer of an enabled user, a lang
//   other than de/en, a bad or the caller's own plugin id, a bad action id; ERR_RATE_LIMIT after 60
//   runs per (mocked) hour. The target gets the viewer { id, name, role, portal: true, loggedIn: true,
//   automation: true, via: '<caller id>' }; a run that did not happen resolves { ok: false, message:
//   null, state: null, error: 'not_found'|'plugin_error' } (an id not listed for that viewer, an
//   unknown plugin, a hook that throws). host.actionRuns records { plugin, id, userId, lang, viewer, state, target, result }.
//   gc.users (GateControl ≥ 1.168.0): every user also has avatarUrl (string|null, a capability path
//   /avatars/<id>.<ext>), color (a key of the favourite colour palette, never red; default
//   palette[id % 10]), colorHex and initials (like GateControl: two words → first letters, one word →
//   its first two letters). A test sets them per user: { id, name, role, color: 'pink', avatarUrl:
//   '/avatars/…webp' }; an unknown colour key falls back to the default. host.setUserFace(id, { color,
//   avatarUrl }) changes them while the plugin runs (what the GateControl app's profile does).
//   Target states (GateControl ≥ 1.173.0): a toggle may declare `verbs` { on, off } (each 1–20 characters,
//   trimmed, no control characters, both — what setting each state is called as a command) and `targets`
//   (boolean: the hook honours an explicit `target`); a button carrying either throws (the host nulls them).
//   Every listed action carries verbs (object or null) and targets (boolean) — the hook's list, gc.actions.list
//   (whose items are { plugin, pluginName, id, title, subtitle, icon, kind, state, verbs, targets, device }).
//   host.runQuickAction(user, id, lang, { state: 'on'|'off' }) and gc.actions.run({ …, state }) run as the
//   host does (an unlisted id → 404 first; null / absent = a plain run): state with a control, on a button or
//   any other value → 400 invalid_state (gc.actions.run: { ok: false, …, error: 'invalid_state' }); on a toggle with targets: true the hook gets `target`; with
//   targets: false the listed state decides — the same → no hook call, 200 { ok: true, message: null, state,
//   widget (the listed one), unchanged: true }; the other → the hook runs as without state (it flips);
//   unknown (null) → 409 { ok: false, error: 'state_unknown' }. Every 200 answer and every gc.actions.run
//   result carries `unchanged` (false unless the no-op; a run that did not happen: { ok: false, message: null,
//   state: null, unchanged: false, error }). A test plugin of
//   opts.actions gets the target as runQuickAction(viewer, id, lang, { target }).
//   Results that come later (GateControl ≥ 1.391.0 via opts.gatecontrol, src/services/plugins/actionResults.js): a test plugin of
//   opts.actions gets { runId } there too; its answer { ok: true, pending: true } reaches the caller as `pending` with the
//   runId (opts.openRuns: false → without one). host.plugin.actionResult({ … }, host.gc) is the hook of the caller.
//   gc.actions.report({ runId, result, message }) → { accepted: true } once per runId; recorded in host.actionReports.
//
// Messenger foundations (GateControl ≥ 1.177.0, src/services/plugins/{media,events}.js, hostApi.js):
//   Media — plugin.json `media` { maxBytes (1024…100 MB), types (1–32 MIME types, never HTML/XML/SVG/JS/CSS/JSON/form),
//   quotaDefault ("10GB", "500 MB" or bytes; 1 MB…1 TB, ≥ maxBytes; default 1 GB) } is validated like the host.
//   host.upload(user, Buffer, mime) is the upload of an app or a frame (PUT …/plugins/<id>/media) →
//   { status: 200, body: { ok: true, mediaId (32 hex), mime, bytes } } or the host's refusals { status, body: { ok: false,
//   code } }: 404 not_found (no `media`), 415 unsupported_type, 411 length_required (empty), 413 too_large,
//   507 quota_exceeded (opts.mediaQuota overrides quotaDefault, as an administrator would). host.media is the store
//   (Map id → { mime, bytes, owner, data, claimed, createdAt }). gc.media.info(id) → { mediaId, mime, bytes, sha256,
//   owner, createdAt, claimed } | null; claim(id) (idempotent; unknown → ERR_INVALID); delete(id) → boolean;
//   usage() → { bytes, count, quota, maxBytes, types }; url(id, { user, ttlS }) → '/plugin-media/<id>.<exp>.<uid>.<sig>'
//   (ttlS 60…86400, default 3600, exp rounded up to 5 minutes; unknown id / bad user / ttlS → ERR_INVALID); without
//   `media` every call → ERR_MEDIA_DENIED. host.mediaGet(user, mediaId, { range: 'bytes=a-b' }) answers like GET
//   /api/v1/client/plugins/<id>/media/<mediaId>: the hook mediaAccess({ user (app viewer), mediaId, owner, mime })
//   decides (true only; no hook → the uploader only; a throwing hook → no) → { status: 200|206|404|416, headers, body }.
//   host.mediaFromUrl(url, { range, now }) answers like /plugin-media/<token> (404 once expired, deleted or unknown).
//   host.mediaCleanup(now) removes unclaimed files older than 24 h (as the host's hourly job) → count.
//   GateControl ≥ 1.190.0 (opts.gatecontrol): gc.media.fetch(url, { headers, mime, name, maxBytes, timeoutMs }) — a file
//   from the internet straight into the store (allowlist like http.fetch → ERR_NET_DENIED; opts.fetch(url, { method:
//   'GET', headers, binary: true }) answers { status, headers, body (Buffer | string) }; not 2xx → ERR_HTTP (status);
//   > min(maxBytes, media.maxBytes) → ERR_MEDIA_TOO_LARGE; type = mime || the answer's content-type, not in media.types
//   → ERR_MEDIA_TYPE; quota → ERR_MEDIA_QUOTA; an empty body → ERR_MEDIA_EMPTY) → { mediaId, mime, bytes, name }: unclaimed, no owner (only mediaAccess
//   lets anybody read it); `name` (cleaned file name) comes back in info() and as the filename of Content-Disposition.
//   media.uploads: false (≥ 1.190.0) → host.upload answers 403 uploads_disabled.
//   Realtime events — permissions.events: gc.events.emit({ users (1–500 ids), type ([a-z][a-z0-9._-]{0,63}), data
//   (JSON ≤ 4 KB) }) → { delivered } (one stream per listed user, or opts.connected(userId) → number of streams);
//   ERR_EVENTS_DENIED / ERR_INVALID / ERR_RATE_LIMIT (600 per minute). host.events records { users, type, data }.
//   Chat notifications — a notifyTopics entry with chat: true (never with allowCritical, never 'default'):
//   gc.notify({ topic, title, body, users (1–100, required), conversation { id, title?, isGroup? }, sender { id,
//   name, avatarUrl? (/avatars/ or /plugin-media/ path) }, priority (critical → high), collapseKey (default
//   'chat:<conversation.id>'), ttl, data, image }) → { pushed: true, id, skipped }; data.actions may carry
//   { type: 'reply'|'mark_read', label (1–24), path (the plugin's client API, relative, no '..'; needs
//   permissions.app), body? (object ≤ 1 KB) }. Own budget: 1200 per (mocked) hour and plugin (ERR_RATE_LIMIT),
//   120 per recipient (skipped, all skipped → ERR_RATE_LIMIT) — not counted against permissions.notify. Recorded
//   in host.notifications with kind: 'message' and data.conversation / data.sender as the host stores them.
//   Services — services.provides { <name>: { label } } and permissions.services ["<plugin>:<service>"] are validated.
//   opts.services: [{ plugin: 'gatecontrol-messenger', provides: ['send_message'] (or an object like plugin.json),
//   service: async ({ name, caller, user, payload }) => result }] are the other plugins.
//   gc.services.call({ plugin, service, userId, payload }) → the provider's result, checked like the host:
//   ERR_SERVICES_DENIED (not in permissions.services), ERR_SERVICE_UNAVAILABLE (no such provider/service),
//   ERR_INVALID (ids, a userId that is not an enabled user, payload over 16 KB, own plugin), ERR_RATE_LIMIT
//   (60 per hour), ERR_SERVICE_FAILED (the provider threw, or answered over 16 KB). The provider gets user
//   { id, name, role } or null. host.serviceCalls records { plugin, service, userId, payload, ok }.
//   host.callService(name, { caller, user, payload }) calls this plugin's own hook service(…) as another plugin
//   would (the service must be in services.provides; no hook → ERR_SERVICE_FAILED) → its result.
//
// GateControl 1.191.0 (opt-in: opts.gatecontrol: '1.191.0') — the chat sink of the notification center:
//   permissions.notifySink: a boolean (ERR_INVALID otherwise; ignored by older hosts). host.deliverNotice(payload)
//   calls the hook deliverNotice(payload) as hub.js does (→ { covered, fallback, answer, error }, host.sinkCalls),
//   host.mayRouteToFamily(user) like chatRoutes.js (administrators without asking; others the hook with { user: { id,
//   name, role } }, 3 s). gc.notify.routes.get({ userId, lang }) / .set({ userId, topic, dest }) → { ok, sink, canFamily,
//   groups } with the host's refusals (ERR_NOTIFY_SINK_DENIED, ERR_INVALID invalid_user|invalid_topic|invalid_dest,
//   ERR_NOT_FOUND unknown_topic, ERR_CONFLICT locked|no_sink, ERR_FORBIDDEN family_not_allowed); topics from
//   opts.routeTopics, opts.sinkActive: false = no active sink, stored routes in host.routes.
//   GateControl 1.192.0 (opts.gatecontrol: '1.192.0'): .set with dest 'own' also calls the hook
//   ensureNoticeChat({ user: { id, name, role }, source, sourceLabel, lang }) (5 s) and answers { …view, chat: { source,
//   label, conversationId, created } | null } (chat null for inbox/family, a missing/throwing/slow hook, a bad answer).
//   gc.notify({ …, card: { text (required) ≤ 4000, link?: { label ≤ 40, route }, actions? } }) is checked and cut like the
//   host and recorded as `card` ({ text, link?, actions? }) in host.notifications (an older host ignores `card`).
//
// GateControl 1.178.0 (opt-in: opts.gatecontrol: '1.178.0'; default is the behaviour of 1.177.0 — gc.services
// has no `available`, a push picture must be { data, mime }):
//   gc.services.available(plugin, service) (or ({ plugin, service })) → boolean: listed in permissions.services,
//   not the plugin itself, a provider of opts.services offering it with a service hook; malformed id/name →
//   ERR_INVALID; never runs the provider, not counted, not recorded in host.serviceCalls.
//   gc.notify({ …, image: { mediaId } }) (any topic, chat topics included): one of the plugin's own media files
//   (nothing else in `image`; needs `media` → else ERR_MEDIA_DENIED; unknown id, a type other than PNG/JPEG/WebP,
//   over 300 KB → ERR_INVALID "invalid image: …") is read and checked like a sent picture.
//
// GateControl 1.193.0 (opt-in: opts.gatecontrol: '1.193.0') — GateDrop's foundations (older hosts: none of this, the
// functions are missing like in an older child bootstrap, unknown plugin.json keys are ignored):
//   Large files — media.maxBytes up to 2 GB (2147483648); media.types may name families 'image/*', 'video/*', 'audio/*',
//   'application/*' (never text/*; the denied types stay out); media.resumable (boolean, the apps' resumable uploads —
//   not emulated, only reported) and media.handOverMaxBytes (≤ 2 GB and the quota, default maxBytes: what another plugin
//   may hand over); gc.media.usage() also answers uploads, resumable, handOverMaxBytes.
//   host.upload(user, buf, mime, { bytes }) may claim a larger size
//   than the buffer holds (a big file without allocating it; checked against maxBytes and the quota like a real one).
//   Devices — permissions.devices (a boolean): gc.devices.list({ userId }) → [{ id, name, platform, clientType, appVersion,
//   online, lastSeen, via }] of that person, from opts.devices: [{ id, userId, name, platform ('android'|'windows'|'ios'|
//   'web'|'linux' — the Linux agent —, or null: a token that never named its platform), clientType?, appVersion?, online?, lastSeen?, via? }] (ERR_DEVICES_DENIED without the permission, ERR_INVALID for
//   a userId that is not an enabled account). An app request carries user.device = { id, platform } — tests pass it in
//   req.user; like GateControl, host.request drops it for a plugin without permissions.devices. gc.notify({ …, users, devices: [deviceId] }) → only those devices (1…50 ids, each a device of opts.devices
//   owned by one of `users`, `users` required — else ERR_INVALID; ids as strings or numbers, ≤ 100); gc.notify({ …,
//   silent: true, data }) → a data push without a banner (title optional, no image, own budget 600 per hour); both need
//   permissions.devices (ERR_DEVICES_DENIED), never on a chat topic (ERR_INVALID); recorded with `devices` and, for a data
//   push, `kind: 'data', silent: true` (what the apps get: kind "data", silent true and `data`). GateControl ≥ 1.284.0: a
//   notifyTopics entry with signal: true takes only such silent pushes to devices (ERR_INVALID otherwise), recorded with
//   `signal: true` (the host delivers them past the person's switches, mutes and quiet hours).
//   Hook devicesChanged (GateControl ≥ 1.322.0, docs/plugins.md "Devices"; only for a plugin with permissions.devices):
//   host.devicesChanged({ removed, added }) calls devicesChanged({ removed, added }, gc) as the host does (it bundles at
//   most once a second, 10 s, no replay): entries { id, userId, name, platform, clientType, reason } — removed: reason
//   revoked | user_disabled | user_deleted, added: created | user_enabled, both: owner_changed (ids as strings; a plain
//   id becomes { id, userId: null, name: null, platform: null, clientType: null, reason: 'revoked' | 'created' });
//   `removed` devices are taken out of opts.devices first (the list the plugin reads afterwards no longer has them).
//   → the changes handed over ({ removed, added }), or null for a plugin without the permission or the hook.
//   Hand-over — gc.media.handOver(mediaId, { toPlugin, user }) → { mediaId, mime, bytes, name } in the other plugin's store (unclaimed, owner
//   `user`, counts against its quota). The other plugin is an entry of opts.services: either { plugin, host } — another
//   mock host (createHost of that plugin, its services and media are the real ones: callService, its media store) — or
//   { plugin, provides, service, media: { maxBytes, types, quotaDefault } } (received files in entry.received). Refusals:
//   ERR_SERVICES_DENIED (no service of that plugin in permissions.services), ERR_SERVICE_UNAVAILABLE (no such plugin),
//   ERR_MEDIA_DENIED (it declares no media), ERR_MEDIA_TYPE, ERR_MEDIA_TOO_LARGE (its handOverMaxBytes), ERR_MEDIA_QUOTA,
//   ERR_INVALID (unknown file, bad user). host.handOvers records { to, from: mediaId, mediaId, user, mime, bytes }.
//   A services entry with `host` is reached by gc.services.call through host.callService (the provider's own checks).
//   Home target upload — gc.net.uploadTarget(targetId, path, { index, method: 'POST'|'PUT', query, headers, form: { fields,
//   file: { field, mediaId, name?, mime? } }, mediaFrom?: { plugin, mediaId } (a linked host that lists one of this plugin's
//   services, else ERR_SERVICES_DENIED), timeoutMs (1 s … 30 min, default 10 min) }) → { status, headers, body } like
//   fetchTarget: multipart/form-data with the file from the plugin's own media (or the linked host's, mediaFrom).
//   The assigned target's `upload(path, { method, query, headers, fields, file: { field, name, mime, bytes, data } })` answers;
//   recorded in host.uploads. ERR_NET_DENIED / ERR_NET like fetchTarget, ERR_INVALID for a bad form / unknown file.
//   Public links — permissions.publicLinks (a boolean) and the administrator's switch (opts.publicLinks: true, default
//   off; host.setPublicLinks(on)); opts.publicUrl (default 'https://gc.example.com', null = none configured).
//   gc.publicLinks.create({ ownerUserId (required), title ≤ 120, note ≤ 500, files: [{ mediaId (own, claimed), name? }] (1…20),
//   expiresAt (ms, 1 minute … 30 days ahead), maxDownloads? (1…1000 per file), pin? (4–8 digits) }) → { token (24 url-safe
//   chars), url: '<origin of publicUrl>/s/<token>', expiresAt }; .list({ ownerUserId? }) (newest first), .get(token) → { token,
//   url, title, note, ownerUserId, createdAt (ISO), expiresAt (ms), maxDownloads, pin (boolean), pinFailures, state
//   ('active'|'expired'|'revoked'|'locked'|'used'|'gone'), active, revoked, locked, expired, downloads, files: [{ id ('1'…),
//   mediaId, name, mime, bytes, downloads, lastDownloadAt }] } | null, .revoke(token) → true when it was active. Off →
//   ERR_PUBLIC_LINKS_DISABLED (and the links answer 404), no public URL → ERR_NO_PUBLIC_URL (create), ERR_INVALID.
//   host.publicLinks (Map), host.publicLinkUnlock(token, pin) (403 with `left`; the 5th wrong PIN locks → 410 + hook
//   publicLinkEvent { token, event: 'locked', file: null, zip: false, downloads }) and host.publicLinkDownload(token,
//   { pin, file (n from 1; none = the ZIP), now }) (per-file counts and maxDownloads; hook { token, event: 'download',
//   file: { id, name } | null, zip, downloads } / 'expired').
//   GateControl ≥ 1.205.0 (links v2): create({ kind: 'files'|'folder'|'upload', mode: 'view'|'download', area, path,
//   maxFiles, maxBytes, types, expiresAt: null (only with opts.publicLinksUnlimited / host.setPublicLinksUnlimited(true),
//   else ERR_INVALID) }); a link has kind, mode, opens, area / path, upload { maxFiles, maxBytes, types, files, bytes };
//   'gone' also when its area is removed. gc.publicLinks.events(token, { limit, before }) (the log, newest first) and
//   .uploads(token). host.publicLinkUpload(token, { name, data, mime, by }) plays a visitor's upload: limits, a free name
//   (" (2)") at <path>/<name> in the link's area, claimed, owned by the link's owner; hook { token, event: 'upload',
//   mediaId, name, path, uploader, bytes } → { status: 200, name, mediaId } | { status, code }.
//   GateControl ≥ 1.211.0 (public endpoints): permissions.publicEndpoints (true | { maxBodyBytes });
//   gc.publicEndpoints.token({ user, path, ttlS (60…86400), data (≤ 256) }) → { token, url: '<opts.baseUrl, default
//   https://gc.example.com>/plugin-public/<id>/<path>', expiresAt } and .base() → { url } (ERR_PUBLIC_ENDPOINTS_DENIED
//   without the permission, ERR_INVALID); host.publicRequest({ method, path, query: { access_token }, headers, body })
//   plays a request of /plugin-public/<id>/<path>: the token (its path and below, still valid, an enabled person —
//   else 401), a body as an unclaimed media file of the person (≤ maxBodyBytes, else 413; dropped when the hook fails
//   or answers ≥ 400 unclaimed), the hook publicRequest (url / originalUrl without the token, proofUrl with it only for
//   a request with X-WOPI-Proof) → { status, headers (x-… only), json | text | body (a media answer's bytes) | form }.
//
// Virus scan (the GateControl after 1.222.0 that brings it, expected 1.223.0; opt-in: opts.scan — src/services/scan/,
// docs/feature-malware-scan-contract.md): opts.scan true (every new file 'clean', a file whose bytes contain the EICAR
// test string 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE' 'infected' and quarantined) or a function (file { mime, bytes, data,
// name, owner }, { kind }) → { state, blocked?, finding? } | { deleted: true, finding } | { hold: true } | null (clean);
// kind 'upload' | 'link' | 'host' (gc.mail) | 'fetch' | 'cloud'; host.setScanner(fn) changes it while a test runs.
// blocked defaults to true for 'pending' and 'infected'. Every new file (host.upload, host.publicLinkUpload,
// gc.media.fetch, gc.cloud.import, gc.mail's files) is checked: upload answers carry scan { state, blocked, finding };
// deleted → 422 { ok: false, code: 'infected', finding } (upload, link) or ERR_MEDIA_INFECTED (fetch, cloud, gc.mail);
// hold → 503 scan_unavailable or ERR_BUSY. gc.media.info(id).scan { state, blocked, finding, at } (a file from before
// the scan: 'unchecked'). A blocked file: host.mediaGet / mediaFromUrl / previewGet → 423 { ok: false, code } (scan_pending
// with retry-after 5, quarantined with finding, scan_blocked; json also as `json`), gc.media.handOver, target.upload
// (form.file) and gc.http.fetch bodyMedia → ERR_MEDIA_SCAN_PENDING / ERR_MEDIA_QUARANTINED / ERR_MEDIA_BLOCKED,
// gc.mail.smtp.send of it as an attachment → ERR_INVALID, a public link download → 423. Hand-over and copy keep the
// state. host.mediaScanned(mediaId, { state, blocked?, finding? }) plays a result after the upload answered (the
// background check, a later re-check, an administrator's release or delete — 'deleted' removes the file): the file's
// state, then the hook mediaScanned({ mediaId, state, blocked, finding }). Without opts.scan: none of this (an older host).
//
// GateControl 1.200.0 (opt-in: opts.gatecontrol: '1.200.0') — person groups, src/services/plugins/groups.js:
//   permissions.groups 'read' | 'manage' (anything else → ERR_INVALID); every plugin has gc.groups, without the
//   permission each call → ERR_GROUPS_DENIED; ensure / remove need 'manage'. Seed: opts.groups [{ id, name, kind,
//   parentId, source, key, archived, endsAt, members: [{ userId, role }] }] (accounts from opts.users; a disabled one
//   stays a member with enabled: false, counts for nothing else). gc.groups.list / get / members ({ nested, roles }) /
//   isMember / leadersOf (leadership walks up, nobody leads themselves) / ensure (own groups, source plugin:<id>, members
//   set exactly, NAME_TAKEN per level, family top level, at most 3 levels) / remove (own groups; HAS_CHILDREN).
//   host.groupStore, host.groupChanges (every change), host.editGroups.* (an administrator's changes), host.groupsChanged
//   (changes?) — the queued changes to the hook groupsChanged —, host.groupUsage(groupId, successorUserId) read like the
//   host (≤ 50, label required), host.groupDeleting(groupId, successorUserId). gc.notify({ groups }) is not mirrored.
//
// GateControl ≥ 1.208.0 (opt-in: opts.gatecontrol: '1.208.0') — media previews, src/services/plugins/mediaPreviews.js:
//   plugin.json media.previews (boolean; accepted at every emulated version like resumable — the real older host
//   refuses it — and acting from 1.208.0 on). gc.media.previews(ids, { user, ttlS }) → { <id>: null | { ready, source,
//   url: '<gc.media.url>/preview', appUrl: '/api/v1/client/plugins/<id>/media/<mediaId>/preview' } } (≤ 1000 ids; unknown
//   → null; without media.previews ERR_MEDIA_DENIED; an older host has no gc.media.previews). A file stored as image/jpeg,
//   png, webp, gif or avif (≤ 64 MB) has a server preview (ready once host.previewGet asked for it or host.previewMade(id));
//   host.previewNone(id) plays a picture the server could not read. host.previewPut(user, mediaId, data, mime) plays the
//   device's PUT …/media/<mediaId>/preview → { status, body }: 404 not_found (no previews, unknown, not the uploader's),
//   409 preview_by_server, 415 unsupported_type (jpeg/webp/png only), 411 length_required, 413 too_large (> 512 KB) —
//   the bytes are kept as they came (no decoding here). host.previewGet(user, mediaId, { size }) answers like GET
//   …/media/<mediaId>/preview (hook mediaAccess like mediaGet) → { status: 200 (image/jpeg, body 'preview:<id>:<size>')
//   | 400 | 404 }; host.mediaFromUrl also answers '<url>/preview[?size=large]'.
//
// GateControl ≥ 1.210.0 (opt-in: opts.gatecontrol: '1.210.0') — preview-only URLs: gc.media.previews(ids, { user, ttlS,
//   previewOnly: true }) → each state with previewOnly: true and a `url` whose token opens '/preview' only
//   (host.mediaFromUrl answers 404 for the file itself with it). An older host drops the option (states without
//   previewOnly, the ordinary URL).
//
// GateControl ≥ 1.215.0 (opt-in: opts.gatecontrol: '1.215.0') — copies and paths in links:
//   gc.media.copy(mediaId, { area?, path?, claim?, user? }) → { id, mediaId, size, bytes, sha256, mime, name, area, path,
//   claimed, method: 'link' }: a new file of the plugin with the same bytes in `area` (default the source's; media.areas)
//   at `path` (null; only with an area; taken → ERR_CONFLICT), unclaimed unless claim: true (gc.media.claim keeps it),
//   owner `user` (default the source's); unknown id, area, user or option → ERR_INVALID, the area's quota or the plugin's
//   → ERR_MEDIA_QUOTA. host.mediaCopies records { from, id, area, path, claim }.
//   gc.publicLinks.create kind 'files': up to 5000 entries, each { mediaId, name?, path? } — `path` a folder in the ZIP
//   and the page ('a/b', no '..', no leading '/'), kept on the link's file (host.publicLinks).
//
// GateControl 1.214.0 — the AI service (src/services/ai/): every plugin has gc.ai with opts.gatecontrol ≥ '1.214.0' or with
//   opts.ai (any version; an older host has no gc.ai). permissions.ai { purpose: { de, en }, capabilities: [...] } is validated
//   ('text' required; 'text' | 'vision' | 'audio' | 'video'). opts.ai { configured (true; without opts.ai: false), allowed (true:
//   the administrator allowed the plugin), mediaAllowed (true: "Bilder an KI senden"), capabilities (['text', 'vision'] — the
//   providers'), budgetLeftCents (1000), perHour (120), costCents (0.2 a request), extract: async (req) => data, generate:
//   async (req) => text, recipients: [{ name, local }] (who gets a text request, as status() says; without it status() has
//   none, as a GateControl that does not tell) } — the handlers play the provider: req is the request as recorded ({ kind, task, user, instructions,
//   input, schema, maxOutputTokens, timeoutMs }); a handler may throw hostError(code).
//   gc.ai.available({ capability = 'text' }) → boolean (an unknown capability → ERR_INVALID; 'audio' / 'video' false; 'vision'
//   only while mediaAllowed); gc.ai.status() → { available, mediaAllowed, capabilities, budgetLeftCents } (without the
//   permission or consent { available: false, mediaAllowed: false, capabilities: [], budgetLeftCents: null }; 'vision' only
//   while mediaAllowed); gc.ai.extract({ task, user?, instructions?, input: [{ type: 'text', label?, text } | { type: 'media',
//   mediaId }], schema, maxOutputTokens, timeoutMs }) → { ok: true, data (fitted: unknown properties dropped), provider, model,
//   usage: { inputTokens, outputTokens, costCents }, fallback: false }; gc.ai.generate(…) → { ok, text, … }. In the host's
//   order: ERR_INVALID (task /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/, an enabled user or none, 1…64 inputs, labels ≤ 100, text and
//   instructions ≤ 200 000 characters, ≤ 8 pictures, maxOutputTokens 1…32 000, timeoutMs 1…180 s, a schema outside the
//   subset — the root an object; type, properties, required, items, enum (strings on a string), minimum / maximum, maxLength,
//   maxItems, nullable, description), ERR_AI_DENIED (no permission, not allowed, vision not declared), ERR_AI_NOT_CONFIGURED,
//   ERR_AI_MEDIA_DISABLED, ERR_RATE_LIMIT (perHour), ERR_AI_CAPABILITY, ERR_AI_BUDGET (budgetLeftCents ≤ 0), then the
//   pictures (ERR_INVALID: unknown, not JPEG / PNG / WebP / GIF, over 10 MB; sound or video ERR_AI_CAPABILITY), ERR_AI_INVALID_OUTPUT
//   (the handler's data does not fit the schema). host.ai is the state (change it while the plugin runs), host.aiRequests every
//   request that reached the provider, with its outcome.
// GateControl 1.213.0 — cloud accounts (src/services/plugins/cloud.js): gc.cloud with opts.gatecontrol ≥ '1.213.0' or with
//   opts.cloud. permissions.cloudImport { purpose: { de, en } } is validated; without it every call → ERR_CLOUD_DENIED.
//   opts.cloud { google (true), microsoft (false) — an OAuth app is set up (without opts.cloud: none) —, files: {
//   '<provider>:<account>': [{ id, parent (null: the top), name, isDir, mime, modifiedAt (ISO), data | size }] }, pageSize
//   (100), perHour (3600), fail: (op 'list' | 'import', args) => error code | null }. host.cloudConnect(userId, provider,
//   account) plays the finished OAuth dialog → { id (24 hex), provider, account, connectedAt } (the same account again: the
//   same connection, its error cleared); host.cloudRevoke(id) the consent taken back (the connection carries error: 'auth',
//   list / import → ERR_CLOUD_AUTH). gc.cloud.available() → { google, microsoft }; .connectUrl({ user, provider, returnTo })
//   → { url: '<publicUrl origin>/oauth/cloud/start?flow=…' } (returnTo: a /portal… path ≤ 300 characters without '//', or
//   gatecontrol://…; recorded in host.cloudConnectUrls); .connections({ user }) → [{ id, provider, account, connectedAt,
//   error? }] (this plugin's of that person); .disconnect({ user, connection }) → boolean; .list({ user, connection,
//   folderId?, cursor? }) → { items: [{ id, name, isDir, size, mime, modifiedAt }] (folders first, without size and mime;
//   Google documents as .docx / .xlsx / .pptx / .pdf with size null), next }; .import({ user, connection, fileId }) → { mediaId,
//   name, size, mime, modifiedAt }: the file in the plugin's media store (unclaimed, owner `user`); recorded in
//   host.cloudImports. Refusals: ERR_CLOUD_DENIED, ERR_CLOUD_NOT_CONFIGURED, ERR_CLOUD_AUTH, ERR_CLOUD_NOT_FOUND (also another
//   person's or plugin's connection), ERR_CLOUD_TOO_LARGE (> media.maxBytes), ERR_MEDIA_DENIED, ERR_MEDIA_TYPE,
//   ERR_MEDIA_EMPTY, ERR_MEDIA_QUOTA, ERR_RATE_LIMIT, ERR_INVALID (a folder, a bad returnTo or cursor).
//
// GateControl 1.216.0 (opt-in: opts.gatecontrol: '1.216.0', or opts.mail / opts.fetchImage on an older version) — mail,
// tools/testing/mock-mail.js: permissions.mail { purpose, maxConnections (1…200, default 50) } is validated; gc.mail
// (imap.connect → a session proxy with the host's checks: ports 993/tls, 143/starttls, 465/tls, 587/starttls, public hosts,
// maxConnections → ERR_MAIL_LIMIT, ≤ 500 per fetch; smtp.send with appendCopy → raw; compose / parse / sanitize /
// autoconfig) talks to the test's opts.mail { imap, smtp, autoconfig, denied }; gc.http.fetchImage(url, { maxBytes })
// (permissions.network.images) to opts.fetchImage(url) → { status, mime, body }; services.provides.<name>.maxPerHour
// (60…3600; accepted at every emulated version, acting from 1.216.0) — that many calls per hour of that service instead of the 60. host.mailSessions, host.mailSent,
// host.imageFetches record them.
//
// GateControl 1.217.0 (opt-in: opts.gatecontrol: '1.217.0') — gc.mail.smtp.verify (opts.mail.verify; host.mailVerified)
// and gc.http.fetch with bodyMedia / gc.http.MEDIA_BASE64: opts.fetch gets the body the host would send (see mock-mail.js).
//
// GateControl 1.219.0 (opt-in: opts.gatecontrol: '1.219.0') — calendars and contacts of Mail (mock-mail.js):
// permissions.mail.dav { purpose } and gc.mail.dav.request (the test's opts.mail.dav(request) plays the CalDAV/CardDAV
// servers; host.davRequests records them), the calendar parts of a parsed mail (`calendar`), smtp.send with icalEvent,
// permissions.notify perHour up to 1000.
//
// GateControl 1.228.0 (opt-in: opts.gatecontrol: '1.228.0' or opts.edge) — the edge part on home gateways
// (src/services/edge/, docs/plugins.md "Edge part"): only a plugin with an `edge` section has gc.edge. The gateways are the
// test's: opts.edge { gateways: [{ id, name, state ('running' …), online (default: state ≠ 'offline'), version, reason }] (read
// on every call), call: async (gatewayId, method, params, { timeoutMs }) → what the edge part's gc.handle(method) returns,
// or throw hostError(code) (timeout, edge_error with "<code>: <message>", …) }. The host's checks: gateway id a positive
// integer and method [A-Za-z0-9_.:-]{1,64} (ERR_INVALID), a gateway not listed or in a state where the part may not run
// (disabled, update_pending, unsigned, plugin_off, gateway_too_old, edge_off) → not_enabled, listed but not online →
// gateway_offline, a call or result over 64 KB → too_large, configure data over 48 KB → ERR_INVALID, timeoutMs clamped to
// 100 … 30000. host.edgeEvent(gatewayId, name, data, { at, seq }) delivers an event (or $online / $offline / $started) to
// the gc.edge.on handlers like the host — a handler that throws is logged — and answers { handled }; host.edgeCalls and
// host.edgeConfigs (gatewayId → last data) record what the plugin did. `reason` (GateControl after 1.231.0, with state
// 'offline' only: gateway_offline, edge_missing, edge_not_running, edge_fence, edge_not_connected — why the edge channel is
// down) is passed as given, null when the state is not 'offline'; leave it out to play an older GateControl (no `reason`
// at all). The edge part itself (edge.entry, runs on the
// gateway) is not loaded: test it with a `gc` of its own (see plugins/gatecontrol-hello/test/edge.test.js).
// gc.mqtt.accounts (same opt-in, only with plugin.json edge.capabilities.mqtt topics; src/services/edge/index.js
// hostMqtt): create(gatewayId, { name?, label?, topics }) → { username: '<plugin id>-<name or random>', password, acl,
// label } — topics strings or { topic, access }, each below one of the plugin's mqtt topics (else denied), ≤ 16, the
// name [a-z0-9][a-z0-9_.-]{0,23}, the user name cut to 48, an existing one ERR_INVALID, ≥ 200 per gateway ERR_RATE_LIMIT;
// list(gatewayId) → [{ username, label, acl, pluginId, locked, createdAt }] (no password); remove(gatewayId, username)
// → true | false. The gateway must be switched on for the plugin (not_enabled), being online is not needed.
// host.mqttAccounts: gatewayId → Map username → { username, label, acl, password } (the password only for tests).
// GateControl 1.317.0 (opt-in: opts.gatecontrol: '1.317.0' or opts.edge.optional) — optional capabilities
// (plugin.json edge.optionalCapabilities: mqtt.topics, since 1.326.0 also tcp.lan, udp.port:<n>, udp.broadcast;
// src/services/edge/index.js hostCapabilities / hostRequestCapability): gc.edge.capabilities(gatewayId) → { gatewayId,
// optional, approved, requested, gatewaySupported, unsupported } (opts.edge.tooOld { <gatewayId>: true }: a gateway
// before 1.49.0 — its LAN keys unsupported) and
// gc.edge.requestCapability(gatewayId, key) → { status: 'approved' | 'requested', notified } (one note per gateway and key
// per 24 h, else notified false; a key the plugin does not declare as optional → ERR_INVALID). The gateway must be set up
// for the plugin (listed, any state; else not_enabled). opts.edge.optional { <gatewayId>: [approved keys] } is read on
// every call (keys like 'mqtt.topic:zigbee2mqtt/#'); host.edgeRequests records every request { gatewayId, key, notified }.
// Confirmed optional topics count for gc.mqtt.accounts.create, too.
//
// GateControl 1.230.0 (opt-in: opts.gatecontrol: '1.230.0' or opts.homeNetwork) — presence over the home network
// (src/services/homePresence.js, docs/plugins.md "Presence over the home network"): only a plugin with
// permissions.homePresence: true has gc.homeNetwork.presence (an older GateControl ignores the key — no gc.homeNetwork).
// The home network is the test's: opts.homeNetwork { consent: { <userId>: true }, devices: [{ id, userId, name, gateway,
// counts (default true), online (true | false | null = nothing reported yet), lastSeen, at }] }. Like the host: a person's
// state is known once a counting device reported (consent needed), home = one of them online; list() → [{ userId, home,
// since, source: 'wifi' }] (enabled people who agreed, state known); consent(userId) → { consent, since }; setConsent /
// setCounts only inside a changing request (POST/PUT/PATCH/DELETE) of that very person to this plugin, devices only inside a
// request of that person (host.request of a signed-in viewer: loggedIn not false, no kiosk, no automation) — otherwise
// ERR_NOT_PERSON; an unknown or disabled user / wrong types ERR_INVALID, another person's device ERR_NOT_FOUND. Every change
// of a person's state goes to the gc.homeNetwork.presence.on handlers ({ userId, home: true | false | null, since, source:
// 'wifi' }, null = no longer known) — like the host's hook, after the call that caused it (not awaited by it):
// await host.homePresenceIdle() waits for them. host.homeDevice(deviceId, online, { at }) is the gateway's report
// (POST /api/v1/gateway/presence) and resolves after the handlers ran; host.homePresenceEmit(ev) delivers an event as
// given (e.g. a late or repeated one); host.homeNetwork is the state ({ consent: Map userId → { enabled, at }, devices,
// states: Map userId → { home, since } }), host.homePresenceEvents what was delivered.
//
// GateControl 1.231.0 (opt-in: opts.gatecontrol: '1.231.0' or opts.homeCache) — the home cache of the gateways
// (src/services/homeCache.js, docs/plugins.md "Home cache"): only a plugin with permissions.homeCache: true has
// gc.homeCache (an older GateControl ignores the key — no gc.homeCache; without the permission the host answers
// ERR_HOME_CACHE_DENIED). offer({ mediaId, kind: 'drive'|'photos'|'vault', userIds? (≤ 256 ids), priority? (0…100, 50),
// sha256?, size? }) → { sha256, size, offered } — sha256 and size of the stored media file (ERR_NOT_FOUND: no such media,
// ERR_INVALID: wrong kind, ids, priority or a sha256/size that does not match); the stock is keyed by sha256 (offering
// the same content again replaces mediaId, kind, userIds, priority); offered: false when the content is in the stock from
// elsewhere (opts.homeCache.foreign: [sha256], an app update). withdraw(mediaId) → { removed }. lanHint(sha256 |
// { mediaId }, req) → { url, sha256, tlsSha256, exp } | null — only inside the request that req is (its req.homeRef, which
// host.request hands only to a plugin with the permission; else ERR_NOT_IN_REQUEST), only for this plugin's own offers,
// only while the client is at home (host.request({ …, home: true }) — the app sent its LAN addresses at the gateway's
// site), the gateway holds it (opts.homeCache.held(sha256, offer) → boolean, default every offer) and, with userIds, the
// person of the request is one of them. opts.homeCache.fail(op, args) → an error code makes that call throw it (e.g.
// 'ERR_RATE_LIMIT'), null lets it through. host.homeCache is the state ({ offers: Map sha256 → { sha256, size, kind,
// mediaId, userIds, priority, at }, foreign, calls }); host.homeCacheDropStale() drops offers whose media is gone (the
// host does it hourly) → how many.
// GateControl 1.249.0 (opt-in: opts.gatecontrol: '1.249.0' or opts.homeCache.previews: true) — previews in the home
// cache: gc.homeCache.previews === true; offer({ mediaId, preview: 'small'|'large', kind: 'drive'|'photos', userIds?,
// priority? }) → { sha256, size, offered, preview } — the preview's own bytes (as host.previewGet answers them: the
// device's picture, else 'preview:<id>:<size>'); media.previews missing → ERR_MEDIA_DENIED, no preview possible →
// ERR_NOT_FOUND, not made yet → ERR_PREVIEW_PENDING (and made at once, as the host's background queue would), vault or
// sha256/size → ERR_INVALID. The offer in host.homeCache.offers carries `preview`. withdraw(mediaId, { preview }) only
// that preview (withdraw(mediaId) only the file); lanHint({ mediaId, preview }, req) the hint of that preview;
// lanHints([sha256 | { mediaId, preview? }], req) (≤ 500, else ERR_INVALID) → [hint | null] in order, one call. An older
// host has neither the flag nor lanHints and its offer ignores `preview` (it would offer the file).
// GateControl 1.231.0 (opt-in: opts.gatecontrol: '1.231.0' or opts.homeInternet) — gc.homeNetwork.internet, "Internet zu
// Hause" (status / pause / resume / extend, only with permissions.homeInternet): see tools/testing/mock-home-internet.js.
// GateControl 1.236.0 (opt-in: opts.gatecontrol: '1.236.0' or opts.print) — gc.print, "Drucken & Scannen" (printers and
// scanners the gateways find; only with permissions.print): see tools/testing/mock-print.js.
// GateControl 1.281.0 (opt-in: opts.gatecontrol: '1.281.0' or opts.remote) — gc.remote version 1, "Fernzugriff" (sessions
// on GateControl's session page, the key vault, probe / wake, L4 listeners of the gateways, the hook remoteSession; only
// with permissions.remote), host.remoteOpen / remoteClose (the session page), host.clientFacade (the old app API through the
// core's facade); '1.283.0' adds gc.remote.gateways() and `server` in the facade's payload: see tools/testing/mock-remote.js.
// GateControl 1.264.0 (opt-in: opts.gatecontrol: '1.264.0' or opts.vpnDns) — gc.vpnDns, the DNS protection of the VPN
// devices (settings, profiles, suspensions, counters, the query log; only with permissions.vpnDns), and `peerId` on the
// viewer of an app request: see tools/testing/mock-vpn-dns.js.
//
// GateControl's messenger bridges (a preview, in no released version yet — opt-in only: opts.bridges) — gc.bridges, the
// bridges to outside messengers (state, the administrator's switch, a person's own link; only with
// permissions.bridges), with a stand-in for the bridge itself: see tools/testing/mock-bridges.js.
//
// GateControl 1.280.0 (opt-in: opts.gatecontrol: '1.280.0' or opts.profile) — gc.profile, the user profile (the fields of
// permissions.profile, only what the viewer may see) and the hooks profileChanged / myData: see tools/testing/mock-profile.js.
//
// GateControl 1.289.0 (opt-in: opts.gatecontrol: '1.289.0' or opts.avatarVisibility) — „Wer sieht dein Bild?“: gc.users with
// a viewer / unmasked and avatarVisibility, gc.users.setAvatarVisibility / adoptAvatarVisibility: see tools/testing/mock-avatars.js.
//
// GateControl with "Videos umwandeln" (opt-in: opts.transcode) — gc.transcode, jobs for the service umwandeln of the
// gateways (only with permissions.transcode), the hook transcodeChanged: see tools/testing/mock-transcode.js.
//
// GateControl 1.298.0 (opt-in: opts.gatecontrol: '1.298.0' or opts.places) — „Meine Orte“: gc.places (only with
// permissions.places: list / get / resolve / markUsed / reportUsage / importFor) and the hook placesChanged: see
// tools/testing/mock-places.js.
//
// GateControl 1.339.0 (opt-in: opts.gatecontrol: '1.339.0' or opts.homeAlarm) — „Hausalarm“: gc.homeAlarm (only with
// permissions.homeAlarm: on / events / state / gateways), host.homeAlarm.raise / store / reset: see
// tools/testing/mock-home-alarm.js.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EventEmitter = require('node:events');
const mockMail = require('./mock-mail');
const mockHomeInternet = require('./mock-home-internet');
const mockPrint = require('./mock-print');
const mockRemote = require('./mock-remote');
const mockVpnDns = require('./mock-vpn-dns');
const mockCameras = require('./mock-cameras');
const mockTranscode = require('./mock-transcode');
const mockHomeAlarm = require('./mock-home-alarm');
const mockBridges = require('./mock-bridges');
const mockProfile = require('./mock-profile');
const mockAvatars = require('./mock-avatars');
const mockPlaces = require('./mock-places');

// GateControl's favourite colour palette (services/avatars.js PALETTE, GateControl ≥ 1.168.0)
const PALETTE = Object.freeze([
  ['blue', '#3B82F6'], ['teal', '#14B8A6'], ['green', '#22C55E'], ['lime', '#84CC16'], ['yellow', '#EAB308'],
  ['orange', '#F97316'], ['pink', '#EC4899'], ['purple', '#A855F7'], ['indigo', '#6366F1'], ['slate', '#64748B'],
].map(([key, hex]) => Object.freeze({ key, hex })));
const AVATAR_PATH_RE = /^\/avatars\/[A-Za-z0-9_-]{22,}\.(?:png|jpg|webp)$/;

function userInitials(name) {
  const words = String(name || '').trim().split(/[\s._-]+/).filter(Boolean);
  if (!words.length) return '?';
  const chars = words.length > 1 ? [Array.from(words[0])[0], Array.from(words[1])[0]] : Array.from(words[0]).slice(0, 2);
  return chars.join('').toUpperCase();
}

/** The face fields gc.users adds (GateControl ≥ 1.168.0). */
function userFace(u) {
  const p = PALETTE.find((x) => x.key === u.color) || PALETTE[u.id % PALETTE.length];
  if (u.avatarUrl != null && !AVATAR_PATH_RE.test(String(u.avatarUrl))) throw hostError('ERR_INVALID', 'mock host: avatarUrl must be /avatars/<22+ url-safe chars>.<png|jpg|webp>');
  return { avatarUrl: u.avatarUrl == null ? null : String(u.avatarUrl), color: p.key, colorHex: p.hex, initials: userInitials(u.name) };
}

const SQL_DENY = /\b(attach|detach|vacuum|pragma|load_extension|sqlite_dbpage|fts3_tokenizer)\b|_gc_/i;
const DEFAULT_USER = Object.freeze({ id: 1, name: 'admin', role: 'admin' });
// gc.edge (GateControl ≥ 1.228.0): states in which the edge part may not be used on a gateway (not_enabled), the limits
const EDGE_NOT_EFFECTIVE = new Set(['disabled', 'update_pending', 'unsigned', 'plugin_off', 'gateway_too_old', 'edge_off', 'no_edge']);
const EDGE_METHOD_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const EDGE_EVENT_RE = /^(?:\*|\$?[A-Za-z0-9_.:-]{1,64})$/;
const EDGE_FRAME_MAX = 64 * 1024;
const EDGE_CONFIGURE_MAX = 48 * 1024;
const MQTT_ACCOUNT_NAME_RE = /^[a-z0-9][a-z0-9_.-]{0,23}$/;
const MQTT_ACCOUNTS_PER_PLUGIN = 200;

/** GateControl's src/services/edge/manifest.js topicFilterOk / filterCovers. */
function mqttTopicOk(t) {
  if (typeof t !== 'string' || !t || t.length > 128 || /[\0-\x1f\x7f]/.test(t)) return false;
  if (t.startsWith('$') || t.startsWith('#') || t.startsWith('+')) return false;
  const levels = t.split('/');
  return levels.every((l, i) => l && (!l.includes('#') || (l === '#' && i === levels.length - 1)) && (!l.includes('+') || l === '+'));
}
function mqttFilterCovers(outer, inner) {
  const a = String(outer).split('/');
  const b = String(inner).split('/');
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '#') return true;
    if (i >= b.length || b[i] === '#') return false;
    if (a[i] === '+') continue;
    if (b[i] === '+' || a[i] !== b[i]) return false;
  }
  return a.length === b.length;
}
const NOTIFY_PRIORITIES = ['info', 'normal', 'high', 'critical'];
const NOTIFY_ACTIONS = new Set(['open_app_route', 'open_portal', 'mute_1h', 'ack', 'done', 'quick_action', 'callback']);
// GateControl ≥ 1.169.0: a picture on a push (notify_media), checked like services/avatars.js
const NOTIFY_IMAGE_MAX = 300 * 1024;
const NOTIFY_IMAGE_TTL_MAX = 7 * 86400;
const NOTIFY_IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const BACKGROUND_MIN_S = 5;
const QA_MAX = 16;
const QA_ID_RE = /^[A-Za-z0-9:._-]{1,64}$/;
// GateControl ≥ 1.191.0: the app routes of a push button / a card link, the longest card text
const APP_ROUTE_RE = /^(?:vpn|services|gateways|inbox|plg-[a-z0-9]+(?:-[a-z0-9]+)*)$/;
const CARD_TEXT_MAX = 4000;
const SINK_TIMEOUT_MS = 10000;
const ASK_TIMEOUT_MS = 3000;
const ENSURE_TIMEOUT_MS = 5000;
const QA_ICON_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]{1,2000}$/;
const QA_STATES = new Set(['on', 'off']);
const QA_WIDGET_STATES = new Set(['on', 'off', 'good', 'warn', 'crit']);
const QA_BADGE_STATES = new Set(['good', 'warn', 'crit']);
const QA_CONTROL_ID_RE = /^[A-Za-z0-9_-]{1,24}$/;
const QA_CONTROL_KINDS = new Set(['stepper', 'slider', 'choice']);
const QA_WIDGET_CONTROLS = 4;
const QA_TONES = new Set(['good', 'warn', 'crit', 'neutral']);
const QA_READINGS = 4;
const QA_SEGMENTS = 12;
const QA_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const TILE_ITEMS = 4;
const TILE_STATES = new Set(['on', 'off', 'good', 'warn', 'crit']);
const PLUGIN_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// GateControl ≥ 1.200.0: person groups (services/groups.js KINDS, ROLES, FAMILY_ROLES)
const GROUP_KINDS = ['department', 'team', 'project', 'site', 'family'];
const GROUP_ROLES = ['member', 'lead', 'deputy', 'admin'];
const GROUP_FAMILY_ROLES = ['parent', 'child'];
const ACTIONS_PER_HOUR = 60;
// GateControl ≥ 1.177.0 (manifest.js, media.js, events.js, hostApi.js)
const MEDIA_MAX_BYTES = 100 * 1024 * 1024;
const MEDIA_QUOTA_DEFAULT = 1024 * 1024 * 1024;
const MEDIA_MIME_RE = /^(?:image|audio|video|application|text)\/[a-z0-9][a-z0-9.+-]{0,99}$/;
const MEDIA_MIME_DENY_RE = /^(?:text\/(?:html|xml|css|javascript|ecmascript|x-javascript)|application\/(?:xhtml\+xml|xml|javascript|x-javascript|ecmascript|json|x-www-form-urlencoded)|image\/svg\+xml)$|\+(?:xml|json)$/;
const MEDIA_QUOTA_RE = /^(\d{1,7})\s?(KB|MB|GB|TB)$/i;
const MEDIA_UNIT = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };
const MEDIA_UNCLAIMED_MS = 24 * 3600 * 1000;
const EVENT_TYPE_RE = /^[a-z][a-z0-9._-]{0,63}$/;
const EVENTS_PER_MINUTE = 600;
const CHAT_PER_HOUR = 1200;
const CHAT_PER_USER_HOUR = 120;
const CHAT_CONV_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const CHAT_SENDER_ID_RE = /^[A-Za-z0-9_.:@-]{1,64}$/;
const CHAT_AVATAR_RE = /^\/(?:avatars|plugin-media)\/[A-Za-z0-9._-]{1,200}$/;
const CHAT_PATH_RE = /^[A-Za-z0-9._~!$&'()*+,;=:@%/-]{1,300}$/;
const SERVICE_NAME_RE = /^[a-z][a-z0-9_]{0,31}$/;
const SERVICE_REF_RE = /^([a-z0-9]+(?:-[a-z0-9]+)*):([a-z][a-z0-9_]{0,31})$/;
const SERVICES_PER_HOUR = 60;
const SERVICE_JSON_MAX = 16 * 1024;
const SERVICE_PAYLOAD_MAX_180 = 512 * 1024;
// GateControl ≥ 1.193.0 (GateDrop)
const MEDIA_MAX_BYTES_193 = 2 * 1024 * 1024 * 1024;
const DEVICE_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const DEVICE_PLATFORMS = new Set(['android', 'windows', 'ios', 'web', 'linux']);
const UPLOAD_TIMEOUT_MAX = 30 * 60000;
const TARGET_ANSWER_MAX = 5 * 1024 * 1024;
const LINK_TTL_MAX = 30 * 86400000;
const LINK_PIN_FAILS = 5;
const LINK_FILES_MAX = 20;
const LINK_FILES_MAX_215 = 5000; // GateControl ≥ 1.215.0
const MEDIA_FAMILY_RE = /^(?:image|audio|video|application)\/\*$/;
// GateControl ≥ 1.204.0 (media.areas): files up to 100 GB, quota up to 1 PB, the type "*/*"
const MEDIA_MAX_BYTES_AREAS = 100 * 1024 ** 3;
const MEDIA_QUOTA_MAX_AREAS = 1024 ** 5;
const AREA_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const AREA_HIDDEN = '.gcdrive';
const AREA_SEG_BAD_RE = /[\u0000-\u001f\u007f\\]/;
const DATA_PUSH_PER_HOUR = 600;

/** Is `mime` allowed by declared `types` — listed, or (GateControl ≥ 1.193.0) in a declared family "image/*"? */
// GateControl ≥ 1.204.0: "*/*" (media.areas only) — any well-formed type
const MEDIA_MIME_ANY_RE = /^[a-z][a-z0-9-]{0,30}\/[a-z0-9][a-z0-9.+_-]{0,99}$/;

function typeAllowed(types, mime) {
  const m = String(mime || '').toLowerCase();
  if (types.includes('*/*')) return MEDIA_MIME_ANY_RE.test(m);
  if (types.includes(m)) return true;
  if (!MEDIA_MIME_RE.test(m) || MEDIA_MIME_DENY_RE.test(m)) return false;
  return types.includes(m.split('/')[0] + '/*');
}

function hostError(code, message) {
  return Object.assign(new Error(message), { code });
}

// The AI service (GateControl ≥ 1.214.0, src/services/ai/): permissions.ai, the request limits and the JSON schema
// subset every provider understands (src/services/ai/schema.js).
const AI_CAPS = ['text', 'vision', 'audio', 'video'];
const AI_SUPPORTED = ['text', 'vision'];
const AI_TASK_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;
const AI_TEXT_MAX = 200000;
const AI_INPUTS_MAX = 64;
const AI_LABEL_MAX = 100;
const AI_OUT_MAX = 32000;
const AI_PER_HOUR = 120;
const AI_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const AI_SCHEMA_KEYS = new Set(['type', 'properties', 'required', 'items', 'enum', 'minimum', 'maximum', 'maxLength', 'maxItems', 'nullable', 'description']);
const AI_TYPES = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean']);
const AI_PROP_RE = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** A schema of the subset (the root an object), else ERR_INVALID — like schema.js check() of the host. */
function aiSchemaCheck(s, depth = 0, root = true) {
  const bad = (m) => { throw hostError('ERR_INVALID', `schema: ${m}`); };
  if (root && (!isPlain(s) || s.type !== 'object')) bad('the root must be { type: "object" }');
  if (depth > 8) bad('nested too deep');
  if (!isPlain(s)) bad('not an object');
  for (const k of Object.keys(s)) if (!AI_SCHEMA_KEYS.has(k)) bad(`keyword "${k}" is not supported`);
  if (!AI_TYPES.has(s.type)) bad('invalid type');
  if (s.description != null && (typeof s.description !== 'string' || s.description.length > 1000)) bad('invalid description');
  if (s.nullable != null && typeof s.nullable !== 'boolean') bad('invalid nullable');
  if (s.enum != null && (!Array.isArray(s.enum) || !s.enum.length || s.enum.length > 100 || s.type !== 'string' || !s.enum.every((x) => typeof x === 'string'))) bad('enum needs type "string" and strings');
  for (const k of ['minimum', 'maximum']) if (s[k] != null && ((s.type !== 'number' && s.type !== 'integer') || !Number.isFinite(s[k]))) bad(`invalid ${k}`);
  if (s.maxLength != null && (s.type !== 'string' || !Number.isSafeInteger(s.maxLength) || s.maxLength < 0)) bad('invalid maxLength');
  if (s.maxItems != null && (s.type !== 'array' || !Number.isSafeInteger(s.maxItems) || s.maxItems < 0)) bad('invalid maxItems');
  if (s.type === 'object') {
    const names = isPlain(s.properties) ? Object.keys(s.properties) : [];
    if (!names.length || names.length > 100) bad('an object needs properties');
    for (const n of names) { if (!AI_PROP_RE.test(n)) bad(`invalid property name "${n}"`); aiSchemaCheck(s.properties[n], depth + 1, false); }
    if (s.required != null && (!Array.isArray(s.required) || !s.required.every((r) => names.includes(r)))) bad('invalid required');
  } else if (s.properties != null || s.required != null) bad('properties / required only on objects');
  if (s.type === 'array') { if (s.items == null) bad('an array needs items'); aiSchemaCheck(s.items, depth + 1, false); } else if (s.items != null) bad('items only on arrays');
}

/** `v` fitted to schema `s` like the host's validate(): unknown properties dropped → { ok, value }. */
function aiFit(s, v) {
  let ok = true;
  const fit = (sc, x) => {
    if (x === null) { if (sc.nullable !== true) ok = false; return null; }
    const typeOk = { object: isPlain(x), array: Array.isArray(x), string: typeof x === 'string', number: typeof x === 'number' && Number.isFinite(x), integer: Number.isSafeInteger(x), boolean: typeof x === 'boolean' }[sc.type];
    if (!typeOk) { ok = false; return undefined; }
    if (sc.enum && !sc.enum.includes(x)) ok = false;
    if ((sc.minimum != null && x < sc.minimum) || (sc.maximum != null && x > sc.maximum)) ok = false;
    if (sc.maxLength != null && [...x].length > sc.maxLength) ok = false;
    if (sc.type === 'array') { if (sc.maxItems != null && x.length > sc.maxItems) ok = false; return x.map((y) => fit(sc.items, y)); }
    if (sc.type === 'object') {
      const out = {};
      const req = new Set(sc.required || []);
      for (const [n, sub] of Object.entries(sc.properties)) {
        const has = Object.prototype.hasOwnProperty.call(x, n);
        if (!has || x[n] === undefined || (x[n] === null && !req.has(n) && sub.nullable !== true)) { if (req.has(n)) ok = false; continue; }
        out[n] = fit(sub, x[n]);
      }
      return out;
    }
    return x;
  };
  const value = fit(s, v);
  return { ok, value };
}

/**
 * Width, height and animation of a JPEG / PNG / WebP picture from its header, or null when the bytes are not
 * a picture of that type (the checks of GateControl's services/avatars.js, GateControl ≥ 1.169.0 notify image).
 */
function imageInfo(buf, mime) {
  if (mime === 'image/png') {
    if (buf.length < 33 || buf.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n' || buf.toString('latin1', 12, 16) !== 'IHDR') return null;
    let animated = false;
    for (let i = 8; i + 8 <= buf.length;) {
      const len = buf.readUInt32BE(i);
      const type = buf.toString('latin1', i + 4, i + 8);
      if (type === 'acTL') animated = true;
      if (type === 'IDAT' || type === 'IEND') break;
      i += 12 + len;
    }
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), animated };
  }
  if (mime === 'image/jpeg') {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5), animated: false };
      }
      if (marker === 0xd9 || marker === 0xda) return null;
      i += 2 + len;
    }
    return null;
  }
  if (mime === 'image/webp') {
    if (buf.length < 30 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
    const chunk = buf.toString('latin1', 12, 16);
    if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, animated: false };
    if (chunk === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1, animated: false };
    }
    if (chunk === 'VP8X') {
      return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), animated: (buf[20] & 0x02) !== 0 };
    }
    return null;
  }
  return null;
}

/** The checked picture of a push → { mime, size, width, height } or throws ERR_INVALID. */
function notifyImage(img) {
  if (!img || typeof img !== 'object' || Array.isArray(img) || typeof img.data !== 'string' || !NOTIFY_IMAGE_EXT[img.mime]) throw hostError('ERR_INVALID', 'invalid image');
  // a data: URL prefix is accepted as well
  const data = img.data.replace(/^data:[a-z/+.-]{1,40};base64,/i, '');
  if (data.length > Math.ceil(NOTIFY_IMAGE_MAX / 3) * 4 + 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw hostError('ERR_INVALID', 'invalid image');
  const buf = Buffer.from(data, 'base64');
  if (!buf.length || buf.length > NOTIFY_IMAGE_MAX) throw hostError('ERR_INVALID', 'image too large (max 300 KB)');
  const info = imageInfo(buf, img.mime);
  if (!info) throw hostError('ERR_INVALID', 'image does not match its type');
  if (info.animated) throw hostError('ERR_INVALID', 'animated images are not allowed');
  if (![info.width, info.height].every((x) => Number.isInteger(x) && x >= 32 && x <= 2560)) throw hostError('ERR_INVALID', 'image size out of range (32…2560 px)');
  return { mime: img.mime, size: buf.length, width: info.width, height: info.height };
}

/** JSON round trip, as over the IPC channel (Buffers become { type, data }). */
function wire(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function parseHostEntry(raw) {
  const s = String(raw).trim().toLowerCase();
  const i = s.lastIndexOf(':');
  const hasPort = i >= 0 && (s.match(/:/g) || []).length === 1;
  const host = hasPort ? s.slice(0, i) : s;
  const ports = hasPort ? s.slice(i + 1).split(',').map((p) => {
    const [a, b] = p.trim().split('-').map(Number);
    return [a, b || a];
  }) : null;
  return host.startsWith('*.') ? { wildcard: true, host: host.slice(2), ports } : { wildcard: false, host, ports };
}

/** Is `url` allowed by permissions.network.internet? */
function internetAllowed(list, url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  return list.map(parseHostEntry).some((e) => {
    const hostOk = e.wildcard ? host.endsWith('.' + e.host) : host === e.host;
    return hostOk && (!e.ports || e.ports.some(([a, b]) => port >= a && port <= b));
  });
}

function networkOf(manifest) {
  const n = (manifest.permissions && manifest.permissions.network) || {};
  const obj = Array.isArray(n) ? { internet: n } : n;
  return { internet: obj.internet || [], homeTargets: obj.homeTargets || [], localDiscovery: obj.localDiscovery || null, images: obj.images };
}

function settingDefaults(manifest) {
  const out = {};
  for (const s of (manifest.ui && manifest.ui.settings) || []) out[s.key] = s.default === undefined ? null : s.default;
  return out;
}

const SETTING_KEY_RE = /^[a-z][a-z0-9_.-]{0,63}$/;
function settingKey(k) {
  return typeof k === 'string' && SETTING_KEY_RE.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k);
}

// Statement parameters and result rows as in the host's database worker
// (src/services/plugins/dbWorker.js): a string parameter may be at most 1 MB,
// a BLOB travels as { b64: '<base64>' } both ways (no size limit of its own).
const DB_MAX_VALUE = 1024 * 1024;
function dbParam(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw hostError('ERR_INVALID', 'invalid parameter'); return v; }
  if (typeof v === 'string') { if (v.length > DB_MAX_VALUE) throw hostError('ERR_INVALID', 'parameter too long'); return v; }
  if (v && typeof v === 'object' && typeof v.b64 === 'string') return Buffer.from(v.b64, 'base64');
  throw hostError('ERR_INVALID', 'invalid parameter');
}
function dbParams(p) {
  if (p == null) return [];
  if (Array.isArray(p)) {
    if (p.length > 100) throw hostError('ERR_INVALID', 'too many parameters');
    return p.map(dbParam);
  }
  if (typeof p === 'object') {
    const keys = Object.keys(p);
    if (keys.length > 100) throw hostError('ERR_INVALID', 'too many parameters');
    const out = {};
    for (const k of keys) {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)) throw hostError('ERR_INVALID', 'invalid parameter name');
      out[k] = dbParam(p[k]);
    }
    return [out];
  }
  throw hostError('ERR_INVALID', 'invalid parameters');
}
function dbRow(row) {
  if (!row || typeof row !== 'object') return row;
  const o = {};
  for (const [k, v] of Object.entries(row)) o[k] = v instanceof Uint8Array ? { b64: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') } : (typeof v === 'bigint' ? Number(v) : v);
  return o;
}

function openDb(file) {
  let sqlite;
  try { sqlite = require('node:sqlite'); } catch { return null; }
  return new sqlite.DatabaseSync(file);
}

// A text the host accepts unchanged (src/services/plugins/portal.js text()).
function qaText(v, max, what, optional) {
  if (v == null && optional) return null;
  if (typeof v !== 'string' || !v.trim() || v.length > max || /[\0-\x1f\x7f]/.test(v) || v !== v.trim()) {
    throw hostError('ERR_INVALID', `quick action: ${what} must be a trimmed string of 1–${max} characters, got ${JSON.stringify(v)}`);
  }
  return v;
}

function qaNumber(v, what) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw hostError('ERR_INVALID', `${what} must be a finite number, got ${JSON.stringify(v)}`);
  return v;
}

/**
 * A quick action's widget → what the host passes on (GateControl ≥ 1.171.0, quickActions.js
 * sanitizeWidget); null without one. The host nulls the whole widget where this throws ERR_INVALID
 * (and clamps a stepper/slider value into min…max, falls back to the first option of a choice).
 */
function checkQuickWidget(w, what, gc3171 = false) {
  if (w == null) return null;
  if (typeof w !== 'object' || Array.isArray(w)) throw hostError('ERR_INVALID', `${what}: widget must be an object`);
  const value = w.value == null ? null : (typeof w.value === 'number' ? qaNumber(w.value, `${what}: widget value`) : qaText(w.value, 24, `${what} widget value`));
  if (w.state != null && !QA_WIDGET_STATES.has(w.state)) throw hostError('ERR_INVALID', `${what}: widget state ${JSON.stringify(w.state)}`);
  const controls = [];
  if (w.controls != null) {
    if (!Array.isArray(w.controls) || w.controls.length > QA_WIDGET_CONTROLS) throw hostError('ERR_INVALID', `${what}: widget controls must be a list of at most ${QA_WIDGET_CONTROLS}`);
    const ids = new Set();
    for (const c of w.controls) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw hostError('ERR_INVALID', `${what}: control is not an object`);
      if (typeof c.id !== 'string' || !QA_CONTROL_ID_RE.test(c.id)) throw hostError('ERR_INVALID', `${what}: bad control id ${JSON.stringify(c.id)}`);
      if (ids.has(c.id)) throw hostError('ERR_INVALID', `${what}: duplicate control id ${c.id}`);
      ids.add(c.id);
      if (!QA_CONTROL_KINDS.has(c.kind)) throw hostError('ERR_INVALID', `${what}: control ${c.id}: bad kind ${JSON.stringify(c.kind)}`);
      const label = qaText(c.label, 20, `${what} control ${c.id} label`, true);
      if (c.disabled != null && (!gc3171 || typeof c.disabled !== 'boolean')) throw hostError('ERR_INVALID', `${what}: control ${c.id}: disabled ${gc3171 ? 'must be a boolean' : 'needs GateControl 1.317.1'}`);
      const dis = gc3171 ? { disabled: c.disabled === true } : {};
      if (c.kind === 'choice') {
        if (!Array.isArray(c.options) || c.options.length < 2 || c.options.length > 8) throw hostError('ERR_INVALID', `${what}: control ${c.id}: 2–8 options`);
        const oids = new Set();
        const options = c.options.map((o) => {
          if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !QA_CONTROL_ID_RE.test(o.id)) throw hostError('ERR_INVALID', `${what}: control ${c.id}: bad option id`);
          if (oids.has(o.id)) throw hostError('ERR_INVALID', `${what}: control ${c.id}: duplicate option ${o.id}`);
          oids.add(o.id);
          return { id: o.id, label: qaText(o.label, 20, `${what} control ${c.id} option ${o.id} label`) };
        });
        // GateControl ≥ 1.317.1: null = no option is active (older hosts show the first option)
        if (!(gc3171 && c.value === null) && (typeof c.value !== 'string' || !oids.has(c.value))) throw hostError('ERR_INVALID', `${what}: control ${c.id}: value ${JSON.stringify(c.value)} is no option`);
        controls.push({ id: c.id, kind: c.kind, label, value: c.value, options, ...dis });
      } else {
        const [value, min, max, step] = ['value', 'min', 'max', 'step'].map((k) => qaNumber(c[k], `${what}: control ${c.id} ${k}`));
        if (!(min < max) || !(step > 0)) throw hostError('ERR_INVALID', `${what}: control ${c.id}: min < max and step > 0`);
        if (value < min || value > max) throw hostError('ERR_INVALID', `${what}: control ${c.id}: value ${value} outside ${min}…${max}`);
        controls.push({ id: c.id, kind: c.kind, label, value, min, max, step, unit: qaText(c.unit, 8, `${what} control ${c.id} unit`, true), ...dis });
      }
    }
  }
  if (w.power != null && typeof w.power !== 'boolean') throw hostError('ERR_INVALID', `${what}: widget power must be a boolean`);
  const readings = [];
  if (w.readings != null) {
    if (!Array.isArray(w.readings) || w.readings.length > QA_READINGS) throw hostError('ERR_INVALID', `${what}: widget readings must be a list of at most ${QA_READINGS}`);
    const ids = new Set();
    for (const r of w.readings) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw hostError('ERR_INVALID', `${what}: reading is not an object`);
      if (typeof r.id !== 'string' || !QA_CONTROL_ID_RE.test(r.id)) throw hostError('ERR_INVALID', `${what}: bad reading id ${JSON.stringify(r.id)}`);
      if (ids.has(r.id)) throw hostError('ERR_INVALID', `${what}: duplicate reading id ${r.id}`);
      ids.add(r.id);
      readings.push({ id: r.id, ...checkValueItem(r, 16, `${what} reading ${r.id}`) });
    }
  }
  return {
    label: qaText(w.label, 24, `${what} widget label`, true), value, unit: qaText(w.unit, 8, `${what} widget unit`, true),
    status: qaText(w.status, 60, `${what} widget status`, true), state: w.state == null ? null : w.state, controls, readings, power: w.power !== false,
    badge: checkQuickBadge(w.badge, what),
    ...(gc3171 ? { timeline: checkQuickTimeline(w.timeline, what) } : (w.timeline != null ? (() => { throw hostError('ERR_INVALID', `${what}: widget timeline needs GateControl 1.317.1`); })() : {})),
  };
}

/**
 * A widget's timeline → { from, to, now, segments } as the host passes it on (GateControl ≥ 1.317.1,
 * quickActions.js sanitizeTimeline; display only); null without one. Throws where the host nulls it:
 * from < to (default 0 / 24), now within [from, to], 1–12 segments in order and not overlapping, each
 * from < to within the range, tone good|warn|crit|neutral, color #rgb|#rrggbb (lowercased), label 1–20.
 */
function checkQuickTimeline(t, what) {
  if (t == null) return null;
  if (typeof t !== 'object' || Array.isArray(t)) throw hostError('ERR_INVALID', `${what}: widget timeline must be an object`);
  const from = t.from == null ? 0 : qaNumber(t.from, `${what}: timeline from`);
  const to = t.to == null ? 24 : qaNumber(t.to, `${what}: timeline to`);
  if (!(from < to)) throw hostError('ERR_INVALID', `${what}: timeline from < to`);
  const now = t.now == null ? null : qaNumber(t.now, `${what}: timeline now`);
  if (now != null && (now < from || now > to)) throw hostError('ERR_INVALID', `${what}: timeline now ${now} outside ${from}…${to}`);
  if (!Array.isArray(t.segments) || t.segments.length < 1 || t.segments.length > QA_SEGMENTS) throw hostError('ERR_INVALID', `${what}: timeline needs 1–${QA_SEGMENTS} segments`);
  let end = from;
  const segments = t.segments.map((s, i) => {
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw hostError('ERR_INVALID', `${what}: segment ${i} is not an object`);
    const a = qaNumber(s.from, `${what}: segment ${i} from`);
    const b = qaNumber(s.to, `${what}: segment ${i} to`);
    if (!(a < b) || a < end || b > to) throw hostError('ERR_INVALID', `${what}: segment ${i} ${a}…${b} out of order, overlapping or outside ${from}…${to}`);
    end = b;
    if (s.tone != null && !QA_TONES.has(s.tone)) throw hostError('ERR_INVALID', `${what}: segment ${i} tone ${JSON.stringify(s.tone)}`);
    if (s.color != null && (typeof s.color !== 'string' || !QA_COLOR_RE.test(s.color))) throw hostError('ERR_INVALID', `${what}: segment ${i} color ${JSON.stringify(s.color)}`);
    return { from: a, to: b, tone: s.tone == null ? null : s.tone, color: s.color == null ? null : s.color.toLowerCase(), label: qaText(s.label, 20, `${what} segment ${i} label`, true) };
  });
  return { from, to, now, segments };
}

/**
 * A widget's badge → { icon, value, unit, state, label } as the host passes it on (GateControl ≥ 1.175.0,
 * quickActions.js; the widget's last key, shown in its head right of the device name); null without one.
 * Throws where the host nulls the badge or one of its parts (the host never drops the widget for it):
 * icon (required) SVG path data, value a trimmed text of 1–8 or a finite number, unit 1–4 and only with
 * a value, state good|warn|crit (not on/off), label 1–20 (for screen readers).
 */
function checkQuickBadge(b, what) {
  if (b == null) return null;
  if (typeof b !== 'object' || Array.isArray(b)) throw hostError('ERR_INVALID', `${what}: widget badge must be an object`);
  if (typeof b.icon !== 'string' || !QA_ICON_RE.test(b.icon)) throw hostError('ERR_INVALID', `${what}: widget badge icon is not SVG path data`);
  const value = b.value == null ? null : (typeof b.value === 'number' ? qaNumber(b.value, `${what}: widget badge value`) : qaText(b.value, 8, `${what} widget badge value`));
  if (b.state != null && !QA_BADGE_STATES.has(b.state)) throw hostError('ERR_INVALID', `${what}: widget badge state ${JSON.stringify(b.state)}`);
  if (b.unit != null && value == null) throw hostError('ERR_INVALID', `${what}: widget badge unit without a value`);
  return {
    icon: b.icon, value, unit: qaText(b.unit, 4, `${what} widget badge unit`, true),
    state: b.state == null ? null : b.state, label: qaText(b.label, 20, `${what} widget badge label`, true),
  };
}

/**
 * A widget reading (without its id) or a Start tile item → { label, value, unit, icon, state } as the host passes it on
 * (GateControl ≥ 1.172.0); throws where the host drops it: label 1–20, value a text ≤ `valueMax` or a finite number,
 * unit ≤ 8, icon SVG path data, state on|off|good|warn|crit; a value or an icon.
 */
function checkValueItem(r, valueMax, what) {
  const label = qaText(r.label, 20, `${what} label`);
  const value = r.value == null ? null : (typeof r.value === 'number' ? qaNumber(r.value, `${what} value`) : qaText(r.value, valueMax, `${what} value`));
  if (r.icon != null && (typeof r.icon !== 'string' || !QA_ICON_RE.test(r.icon))) throw hostError('ERR_INVALID', `${what}: icon is not SVG path data`);
  if (r.state != null && !TILE_STATES.has(r.state)) throw hostError('ERR_INVALID', `${what}: state ${JSON.stringify(r.state)}`);
  if (value == null && r.icon == null) throw hostError('ERR_INVALID', `${what}: needs a value or an icon`);
  return { label, value, unit: qaText(r.unit, 8, `${what} unit`, true), icon: r.icon == null ? null : r.icon, state: r.state == null ? null : r.state };
}

/** A quick action's device → { id, title, subtitle, icon } (GateControl ≥ 1.172.0); null without one. */
function checkQuickDevice(d, what) {
  if (d == null) return null;
  if (typeof d !== 'object' || Array.isArray(d)) throw hostError('ERR_INVALID', `${what}: device must be an object`);
  if (typeof d.id !== 'string' || !QA_ID_RE.test(d.id)) throw hostError('ERR_INVALID', `${what}: bad device id ${JSON.stringify(d.id)}`);
  if (d.icon != null && (typeof d.icon !== 'string' || !QA_ICON_RE.test(d.icon))) throw hostError('ERR_INVALID', `${what}: device icon is not SVG path data`);
  return { id: d.id, title: qaText(d.title, 40, `${what} device title`), subtitle: qaText(d.subtitle, 60, `${what} device subtitle`, true), icon: d.icon == null ? null : d.icon };
}

/** A toggle's look → { on, off } (each { icon, tone } or null; GateControl ≥ 1.172.0); null without one. */
function checkQuickLook(l, what) {
  if (l == null) return null;
  if (typeof l !== 'object' || Array.isArray(l)) throw hostError('ERR_INVALID', `${what}: look must be an object`);
  const part = (p, k) => {
    if (p == null) return null;
    if (typeof p !== 'object' || Array.isArray(p)) throw hostError('ERR_INVALID', `${what}: look.${k} must be an object`);
    if (p.icon != null && (typeof p.icon !== 'string' || !QA_ICON_RE.test(p.icon))) throw hostError('ERR_INVALID', `${what}: look.${k}.icon is not SVG path data`);
    if (p.tone != null && !QA_TONES.has(p.tone)) throw hostError('ERR_INVALID', `${what}: look.${k}.tone ${JSON.stringify(p.tone)}`);
    if (p.icon == null && p.tone == null) throw hostError('ERR_INVALID', `${what}: look.${k} needs an icon or a tone`);
    return { icon: p.icon == null ? null : p.icon, tone: p.tone == null ? null : p.tone };
  };
  const out = { on: part(l.on, 'on'), off: part(l.off, 'off') };
  if (!out.on && !out.off) throw hostError('ERR_INVALID', `${what}: look without on or off`);
  return out;
}

/** A tile's text as the portal takes it (src/services/plugins/portal.js text()). */
function tileText(v, max) {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\0-\x1f\x7f]/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

/** A Start tile's items (GateControl ≥ 1.172.0) → what the client API passes on ([] without); throws where the host drops. */
function checkTileItems(items, what) {
  if (items == null) return [];
  if (!Array.isArray(items) || items.length > TILE_ITEMS) throw hostError('ERR_INVALID', `${what}: items must be a list of at most ${TILE_ITEMS}`);
  return items.map((it, i) => {
    if (!it || typeof it !== 'object' || Array.isArray(it)) throw hostError('ERR_INVALID', `${what}: item ${i} is not an object`);
    return checkValueItem(it, 16, `${what} item ${i}`);
  });
}

/** The checked `value` of a control run, or undefined where the route answers 400 invalid_value. */
function controlValue(c, v) {
  if (c.kind === 'choice') return typeof v === 'string' && c.options.some((o) => o.id === v) ? v : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v >= c.min && v <= c.max ? v : undefined;
}

/** A toggle's verbs → { on, off } (GateControl ≥ 1.173.0); null without; throws where the host nulls them. */
function checkQuickVerbs(v, what) {
  if (v == null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw hostError('ERR_INVALID', `${what}: verbs must be an object`);
  return { on: qaText(v.on, 20, `${what} verbs.on`), off: qaText(v.off, 20, `${what} verbs.off`) };
}

/** quickActions answer → the list the host passes on; throws ERR_INVALID where the host would drop or cut. */
function checkQuickActions(out, gc3171 = false) {
  if (!Array.isArray(out)) throw hostError('ERR_INVALID', 'quickActions must return an array');
  if (out.length > QA_MAX) throw hostError('ERR_INVALID', `quickActions: ${out.length} entries, at most ${QA_MAX}`);
  const seen = new Set();
  return out.map((a) => {
    if (!a || typeof a !== 'object' || Array.isArray(a)) throw hostError('ERR_INVALID', 'quick action: not an object');
    if (typeof a.id !== 'string' || !QA_ID_RE.test(a.id)) throw hostError('ERR_INVALID', `quick action: bad id ${JSON.stringify(a.id)}`);
    if (seen.has(a.id)) throw hostError('ERR_INVALID', `quick action: duplicate id ${a.id}`);
    seen.add(a.id);
    const kind = a.kind == null ? 'button' : a.kind;
    if (kind !== 'button' && kind !== 'toggle') throw hostError('ERR_INVALID', `quick action ${a.id}: bad kind ${JSON.stringify(a.kind)}`);
    if (a.state != null && (kind !== 'toggle' || !QA_STATES.has(a.state))) throw hostError('ERR_INVALID', `quick action ${a.id}: state ${JSON.stringify(a.state)} (only 'on'|'off' on a toggle)`);
    if (a.icon != null && (typeof a.icon !== 'string' || !QA_ICON_RE.test(a.icon))) throw hostError('ERR_INVALID', `quick action ${a.id}: icon is not SVG path data`);
    if (a.confirm != null && typeof a.confirm !== 'boolean') throw hostError('ERR_INVALID', `quick action ${a.id}: confirm must be a boolean`);
    // GateControl ≥ 1.172.0: look and confirmWhen only on a toggle (the host nulls them on a button)
    if (kind !== 'toggle' && (a.look != null || a.confirmWhen != null)) throw hostError('ERR_INVALID', `quick action ${a.id}: look/confirmWhen only on a toggle`);
    if (a.confirmWhen != null && !QA_STATES.has(a.confirmWhen)) throw hostError('ERR_INVALID', `quick action ${a.id}: confirmWhen ${JSON.stringify(a.confirmWhen)}`);
    // GateControl ≥ 1.173.0: verbs and targets only on a toggle (the host gives a button null / false)
    if (kind !== 'toggle' && (a.verbs != null || a.targets != null)) throw hostError('ERR_INVALID', `quick action ${a.id}: verbs/targets only on a toggle`);
    if (a.targets != null && typeof a.targets !== 'boolean') throw hostError('ERR_INVALID', `quick action ${a.id}: targets must be a boolean`);
    // GateControl ≥ 1.329.0: household: true — also on household devices (a plugin with app.household)
    if (a.household != null && typeof a.household !== 'boolean') throw hostError('ERR_INVALID', `quick action ${a.id}: household must be a boolean`);
    return {
      ...(a.household === true ? { household: true } : {}),
      id: a.id, title: qaText(a.title, 40, `${a.id} title`), subtitle: qaText(a.subtitle, 60, `${a.id} subtitle`, true),
      icon: a.icon == null ? null : a.icon, kind, state: kind === 'toggle' && a.state != null ? a.state : null, confirm: a.confirm === true,
      confirmWhen: a.confirmWhen == null ? null : a.confirmWhen, look: checkQuickLook(a.look, `quick action ${a.id}`),
      verbs: checkQuickVerbs(a.verbs, `quick action ${a.id}`), targets: a.targets === true,
      device: checkQuickDevice(a.device, `quick action ${a.id}`),
      widget: checkQuickWidget(a.widget, `quick action ${a.id}`, gc3171),
    };
  });
}

/** plugin.json app.household as GateControl ≥ 1.329.0 reads it → { api: [[method, pattern]], media, push } or null. */
function householdDecl(manifest) {
  const h = manifest && manifest.app && manifest.app.household;
  if (!h || typeof h !== 'object') return null;
  return { api: Array.isArray(h.api) ? h.api.map(([m, p]) => [String(m).toUpperCase(), p]) : [], media: h.media === true, push: Array.isArray(h.push) ? h.push : [], pushDevices: Array.isArray(h.pushDevices) ? h.pushDevices : [] };
}

/** Like GateControl's services/household.js apiAllowed: '*' one segment, '**' (last) the rest. */
function householdApiAllowed(d, method, p) {
  const m = String(method || 'GET').toUpperCase() === 'HEAD' ? 'GET' : String(method || 'GET').toUpperCase();
  const segs = String(p || '').split('/').filter((x) => x !== '');
  if (!segs.length || segs.some((x) => !/^[A-Za-z0-9._:~@-]{1,200}$/.test(x))) return false;
  return d.api.some(([dm, pattern]) => {
    if (dm !== m) return false;
    const ps = pattern.split('/');
    for (let i = 0; i < ps.length; i++) {
      if (ps[i] === '**') return i === ps.length - 1 && segs.length > i;
      if (i >= segs.length || (ps[i] !== '*' && ps[i] !== segs[i])) return false;
    }
    return segs.length === ps.length;
  });
}

/** What a household device gets of a plugin's quick actions: only household: true, only with app.household. */
function householdActions(manifest, user, list) {
  if (!user || user.household !== true) return list;
  if (!householdDecl(manifest)) return [];
  return list.filter((a) => a.household === true);
}

/**
 * @param {string} pluginDir  folder with plugin.json
 * @param {object} [opts]     see the header
 */
/** plugin.json `media` → { maxBytes, types, quotaDefault } like GateControl's manifest.js (throws ERR_INVALID). */
function mediaDecl(m, gc190 = false, gc193 = false, gc204 = false) {
  // previews (GateControl ≥ 1.208.0) is accepted at every emulated version (see resumable below); it acts from 1.208.0 on
  if (m == null) return null;
  const bad = (what) => { throw hostError('ERR_INVALID', `plugin.json: ${what}: invalid`); };
  // resumable / handOverMaxBytes (GateControl ≥ 1.193.0) are accepted at every emulated version, so a plugin's tests
  // may still emulate an older host for its runtime fallbacks — the real older host refuses them (tools/validate.js
  // against that core says so); they only act from 1.193.0 on.
  const keys = gc190 ? ['maxBytes', 'types', 'quotaDefault', 'uploads', 'resumable', 'handOverMaxBytes'] : ['maxBytes', 'types', 'quotaDefault', 'resumable', 'handOverMaxBytes'];
  // areas (GateControl ≥ 1.204.0) is accepted at every emulated version too (a plugin that requires 1.204.0 may still
  // emulate an older host for its runtime fallbacks); it acts from 1.204.0 on
  keys.push('areas');
  keys.push('previews');
  if (typeof m !== 'object' || Array.isArray(m) || Object.keys(m).some((k) => !keys.includes(k))) bad('media');
  if (m.previews != null && typeof m.previews !== 'boolean') bad('media.previews');
  if (m.uploads != null && typeof m.uploads !== 'boolean') bad('media.uploads');
  if (m.resumable != null && typeof m.resumable !== 'boolean') bad('media.resumable');
  if (m.areas != null && typeof m.areas !== 'boolean') bad('media.areas');
  const areas = gc204 && m.areas === true;
  // GateControl ≥ 1.193.0: up to 2 GB per file (before 100 MB); ≥ 1.204.0 with areas up to 100 GB
  const maxB = areas ? MEDIA_MAX_BYTES_AREAS : (gc193 ? MEDIA_MAX_BYTES_193 : MEDIA_MAX_BYTES);
  if (!Number.isSafeInteger(m.maxBytes) || m.maxBytes < 1024 || m.maxBytes > maxB) bad('media.maxBytes');
  const types = Array.isArray(m.types) ? [...new Set(m.types.map((x) => (typeof x === 'string' ? x.trim().toLowerCase() : '')))] : null;
  if (!types || !types.length || types.length > 32 || !types.every((x) => (areas && x === '*/*') || (gc193 && MEDIA_FAMILY_RE.test(x)) || (MEDIA_MIME_RE.test(x) && !MEDIA_MIME_DENY_RE.test(x)))) bad('media.types');
  let quota = MEDIA_QUOTA_DEFAULT;
  if (m.quotaDefault != null) {
    const q = Number.isSafeInteger(m.quotaDefault) ? null : MEDIA_QUOTA_RE.exec(String(m.quotaDefault).trim());
    quota = Number.isSafeInteger(m.quotaDefault) ? m.quotaDefault : (q ? Number(q[1]) * MEDIA_UNIT[q[2].toUpperCase()] : null);
  }
  if (quota == null || quota < 1024 * 1024 || quota > (areas ? MEDIA_QUOTA_MAX_AREAS : 1024 ** 4) || quota < m.maxBytes) bad('media.quotaDefault');
  const handOver = m.handOverMaxBytes == null ? m.maxBytes : m.handOverMaxBytes;
  if (!Number.isSafeInteger(handOver) || handOver < 1024 || handOver > (areas ? MEDIA_MAX_BYTES_AREAS : MEDIA_MAX_BYTES_193) || handOver > quota) bad('media.handOverMaxBytes');
  return { maxBytes: m.maxBytes, types, quotaDefault: quota, uploads: m.uploads !== false, resumable: m.resumable === true, handOverMaxBytes: handOver, ...(areas ? { areas: true } : {}),
    ...(m.previews === true ? { previews: true } : {}) };
}

/** Plain JSON ≤ max bytes, else the error code. */
function boundedJson(v, max, codeOver, what) {
  let s;
  try { s = JSON.stringify(v === undefined ? null : v); } catch { s = undefined; }
  if (s === undefined || Buffer.byteLength(s, 'utf8') > max) throw hostError(codeOver, `${what} must be JSON ≤ ${Math.round(max / 1024)} KB`);
  return JSON.parse(s);
}

async function createHost(pluginDir, opts = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8'));
  const perms = manifest.permissions || {};
  const net = networkOf(manifest);
  // permissions.kiosk: a boolean (GateControl ≥ 1.165.0, manifest.js)
  if (perms.kiosk != null && typeof perms.kiosk !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.kiosk: invalid');
  // permissions.actions: a boolean (GateControl ≥ 1.166.0, manifest.js)
  // GateControl ≥ 1.180.0 also { interactive: boolean } (gc.actions runs as a person's tap)
  if (perms.actions != null && typeof perms.actions !== 'boolean'
    && !(perms.actions && typeof perms.actions === 'object' && !Array.isArray(perms.actions) && Object.keys(perms.actions).length === 1 && typeof perms.actions.interactive === 'boolean')) {
    throw hostError('ERR_INVALID', 'plugin.json: permissions.actions: invalid');
  }
  // permissions.background.intervalSeconds: 5 … 86400 (GateControl ≥ 1.169.0; 10 before)
  if (perms.background != null) {
    const iv = perms.background && perms.background.intervalSeconds;
    if (!Number.isInteger(iv) || iv < BACKGROUND_MIN_S || iv > 86400) throw hostError('ERR_INVALID', 'plugin.json: permissions.background.intervalSeconds: invalid');
  }
  // GateControl ≥ 1.177.0: media, permissions.events, services, permissions.services, notifyTopics[].chat
  const gcVersion = String(opts.gatecontrol || '1.177.0').split('.').map((n) => Number(n) || 0);
  const gc190 = gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= 190);
  // GateControl ≥ 1.191.0: permissions.notifySink (a boolean) — the plugin is the chat sink of the notification center
  // (hooks deliverNotice / mayRouteToFamily). An older host does not know the key and ignores it (like manifest.js).
  const gc191 = gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= 191);
  if (gc191 && perms.notifySink != null && typeof perms.notifySink !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.notifySink: invalid');
  const notifySink = gc191 && perms.notifySink === true;
  const gc192 = gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= 192);
  // GateControl ≥ 1.193.0: permissions.devices / permissions.publicLinks (booleans), media up to 2 GB, hand-over, target upload
  const gc193 = gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= 193);
  for (const k of ['devices', 'publicLinks']) {
    if (gc193 && perms[k] != null && typeof perms[k] !== 'boolean') throw hostError('ERR_INVALID', `plugin.json: permissions.${k}: invalid`);
  }
  // GateControl ≥ 1.204.0: media.areas (areas, paths, move, version, the NAS journal); ≥ 1.206.0 gc.license.info / refresh
  const gc204 = gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= 204);
  const media = mediaDecl(manifest.media, gc190, gc193, gc204);
  if (perms.events != null && typeof perms.events !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.events: invalid');
  if (perms.services != null && (!Array.isArray(perms.services) || perms.services.length > 32 || !perms.services.every((x) => typeof x === 'string' && SERVICE_REF_RE.test(x)))) {
    throw hostError('ERR_INVALID', 'plugin.json: permissions.services: invalid');
  }
  if ((perms.services || []).some((x) => SERVICE_REF_RE.exec(x)[1] === manifest.id)) throw hostError('ERR_INVALID', 'plugin.json: permissions.services: own service');
  const provides = {};
  if (manifest.services != null) {
    const sv = manifest.services;
    const prov = sv && typeof sv === 'object' && !Array.isArray(sv) && Object.keys(sv).every((k) => k === 'provides') ? sv.provides : null;
    if (!prov || typeof prov !== 'object' || Array.isArray(prov) || Object.keys(prov).length > 32) throw hostError('ERR_INVALID', 'plugin.json: services: invalid');
    for (const [name, def] of Object.entries(prov)) {
      const label = def && def.label;
      const okLabel = (typeof label === 'string' && label.trim() && label.length <= 60) || (label && typeof label === 'object' && (label.de || label.en));
      // GateControl ≥ 1.216.0: maxPerHour (60 … 3600) — calls per hour and caller of this service instead of the 60
      if (!SERVICE_NAME_RE.test(name) || !okLabel || Object.keys(def).some((k) => k !== 'label' && k !== 'maxPerHour')) throw hostError('ERR_INVALID', 'plugin.json: services.provides: invalid');
      const mph = mockMail.maxPerHourOf(def, gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= 216), hostError);
      provides[name] = { label, ...(mph ? { maxPerHour: mph } : {}) };
    }
  }
  for (const t of Array.isArray(manifest.notifyTopics) ? manifest.notifyTopics : []) {
    if (t && t.chat != null && typeof t.chat !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: notifyTopics: invalid');
    if (t && t.chat === true && (t.allowCritical === true || t.id === 'default')) throw hostError('ERR_INVALID', 'plugin.json: notifyTopics: chat topic cannot be critical or default');
    // GateControl with gc.remote version 2: a signal topic (silent pushes to devices only) — older ones ignore the key
    if (t && t.signal != null && (gcVersion[0] > 1 || gcVersion[1] >= 284)) {
      if (typeof t.signal !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: notifyTopics: invalid');
      if (t.signal === true && (t.chat === true || t.email === true || t.allowCritical === true || t.id === 'default')) throw hostError('ERR_INVALID', 'plugin.json: notifyTopics: signal topic cannot be chat, mailed, critical or default');
    }
  }
  // ─── The AI service (gc.ai, GateControl ≥ 1.214.0) and cloud accounts (gc.cloud, ≥ 1.213.0) ───
  // Every plugin of such a host has them (the host refuses without the permission); opts.ai / opts.cloud also switch them
  // on for an older emulated version (see the head). An older host: no gc.ai / gc.cloud at all (feature detection).
  const atLeast = (minor) => gcVersion[0] > 1 || (gcVersion[0] === 1 && gcVersion[1] >= minor);
  const aiOpt = opts.ai && typeof opts.ai === 'object' ? opts.ai : null;
  const cloudOpt = opts.cloud && typeof opts.cloud === 'object' ? opts.cloud : null;
  const aiOn = !!aiOpt || atLeast(214);
  const cloudOn = !!cloudOpt || atLeast(213);
  const purposeOk = (p) => !!(p && typeof p === 'object' && !Array.isArray(p) && p.purpose && typeof p.purpose === 'object'
    && ['de', 'en'].some((l) => typeof p.purpose[l] === 'string' && p.purpose[l].trim()) && Object.values(p.purpose).every((v) => typeof v === 'string' && v.length <= 200));
  let aiPerm = null;
  if (aiOn && perms.ai != null) {
    const p = perms.ai;
    const caps = p && Array.isArray(p.capabilities) ? p.capabilities : null;
    if (!purposeOk(p) || !caps || !caps.includes('text') || !caps.every((c) => AI_CAPS.includes(c)) || Object.keys(p).some((k) => k !== 'purpose' && k !== 'capabilities')) {
      throw hostError('ERR_INVALID', 'plugin.json: permissions.ai: invalid');
    }
    aiPerm = { capabilities: [...new Set(caps)] };
  }
  if (cloudOn && perms.cloudImport != null && (!purposeOk(perms.cloudImport) || Object.keys(perms.cloudImport).some((k) => k !== 'purpose'))) {
    throw hostError('ERR_INVALID', 'plugin.json: permissions.cloudImport: invalid');
  }
  const cloudPerm = !!(cloudOn && perms.cloudImport != null);
  // ─── GateControl 1.216.0: gc.mail (permissions.mail), gc.http.fetchImage (permissions.network.images) — mock-mail.js ───
  const gc216 = atLeast(216);
  const gc217 = atLeast(217); // gc.mail.smtp.verify, gc.http.fetch with bodyMedia (mock-mail.js)
  const gc219 = atLeast(219); // gc.mail.dav, iMIP (calendar parts, icalEvent), notify perHour ≤ 1000 (mock-mail.js)
  if (gc216 || opts.mail) mockMail.mailPermission(perms.mail, hostError);
  if (gc216 && net.images != null && typeof net.images !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.network: invalid images');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `gcmock-${manifest.id}-`));
  const filesDir = path.join(tmp, 'files');
  fs.mkdirSync(filesDir);

  const logs = [];
  const notifications = [];
  const fetches = [];
  const websockets = [];
  const kv = new Map();
  const settings = { ...settingDefaults(manifest), ...(opts.settings || {}) };
  const secrets = new Set(); // keys stored with gc.settings.setSecret (encrypted on the real host)
  // GateControl ≥ 1.329.0: opts.household { id, name? } — the household account (owner of the household devices): an
  // enabled account for gc.devices.list / gc.notify, never in gc.users.list
  const hhAccount = opts.household && Number.isSafeInteger(opts.household.id) ? { id: opts.household.id, name: opts.household.name || 'Haushalt', role: 'user', system: true } : null;
  const allUsers = [...(opts.users || [DEFAULT_USER]), ...(hhAccount ? [hhAccount] : [])].map((u) => ({ id: u.id, name: u.name, role: u.role, disabled: u.disabled === true, system: u.system === true, ...userFace(u) }));
  // gc.users lists enabled accounts only (GateControl ≥ 1.168.0: with avatarUrl, color, colorHex, initials)
  const users = allUsers.filter((u) => !u.disabled && !u.system).map(({ id, name, role, avatarUrl, color, colorHex, initials }) => ({ id, name, role, avatarUrl, color, colorHex, initials }));
  const license = { required: !!(manifest.license && manifest.license.required), licensed: true, state: 'valid', expiresAt: null, tier: null, seats: null, ...(opts.license || {}) };
  const licenseRefreshes = [];
  // like GateControl's licensing.info / seatLimits (≥ 1.206.0)
  const licenseInfo = () => {
    const tier = license.licensed && ['family', 'business', 'combo'].includes(license.tier) ? license.tier : null;
    let seats = null;
    if (tier) {
      const n = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
      const s = license.seats || {};
      const inc = n(s.included); const f = n(s.family); const b = n(s.business);
      seats = tier === 'family' ? { total: inc + f, family: inc + f, business: 0, included: inc, extra: { family: f, business: 0 } }
        : tier === 'business' ? { total: inc + b, family: 0, business: inc + b, included: inc, extra: { family: 0, business: b } }
          : { total: inc + f + b, family: inc + f, business: inc + b, included: inc, extra: { family: f, business: b } };
    }
    return { required: license.required, valid: license.licensed, state: license.state, expiresAt: license.expiresAt, source: license.source || (license.required ? 'license' : null), tier, seats };
  };
  // permissions.notify: true (30 per hour) or { perHour: 1–120 } (GateControl ≥ 1.164.0); the mock counts all of a test
  const notifyLimit = perms.notify && typeof perms.notify === 'object' && Number.isInteger(perms.notify.perHour) ? perms.notify.perHour : 30;
  // chat notifications (GateControl ≥ 1.177.0) have a budget of their own
  const notifyCount = () => notifications.filter((x) => x.kind !== 'message' && x.kind !== 'data').length;
  const kiosk = new Set((opts.kiosk || []).map(Number));
  const actionPlugins = (opts.actions || []).filter((p) => p && p.plugin !== manifest.id);
  const actionRuns = [];
  const actionReports = [];
  const actionRunAt = [];
  // GateControl ≥ 1.177.0
  const mediaStore = new Map(); // id → { mime, bytes, owner, data, claimed, createdAt (ms) }
  const mediaQuota = Number.isSafeInteger(opts.mediaQuota) && opts.mediaQuota > 0 ? opts.mediaQuota : (media ? media.quotaDefault : 0);
  const events = [];
  const eventAt = [];
  const chatAt = [];
  const chatUserAt = new Map();
  const serviceCalls = [];
  const sinkCalls = []; // GateControl ≥ 1.191.0: host.deliverNotice
  const serviceAt = [];
  const serviceAtBy = new Map(); // GateControl ≥ 1.216.0: service → call times (maxPerHour)
  // a provider may be another mock host (GateControl ≥ 1.193.0 multi-plugin tests: services and hand-over between them)
  const linkedHost = (p) => (p && p.host && typeof p.host === 'object' && p.host.manifest ? p.host : null);
  const providers = (opts.services || []).filter((p) => p && typeof p.plugin === 'string' && p.plugin !== manifest.id).map((p) => {
    if (!linkedHost(p)) return p;
    const h = p.host;
    return Object.assign(p, {
      provides: Object.keys((h.manifest.services && h.manifest.services.provides) || {}),
      service: (c) => h.callService(c.name, { caller: c.caller, user: c.user, payload: c.payload }),
    });
  });
  const handOvers = [];
  const uploads = [];
  const publicLinks = new Map(); // token → link
  let publicLinksOn = opts.publicLinks === true;
  let publicLinksUnlimited = opts.publicLinksUnlimited === true; // GateControl ≥ 1.205.0: links without an end
  // the GateControl version emulated for features newer than 1.177.0 (opt-in)
  const hostAtLeast = (v) => {
    const parse = (x) => String(x).split('.').map((n) => Number(n) || 0);
    const [a, b] = [parse(opts.gatecontrol || '1.177.0'), parse(v)];
    for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    return true;
  };
  const gc205 = hostAtLeast('1.205.0'); // links v2
  const gc208 = hostAtLeast('1.208.0'); // media previews
  const gc210 = hostAtLeast('1.210.0'); // preview-only URLs
  const gc215 = hostAtLeast('1.215.0'); // gc.media.copy, files links with paths
  const mediaCopies = [];
  const gc211 = hostAtLeast('1.211.0'); // public endpoints (permissions.publicEndpoints)
  const gc3171 = hostAtLeast('1.317.1'); // quick action widgets: choice without a selection, disabled controls, timeline

  // Storage: the plugin's own SQLite database with its migrations applied.
  let db = null;
  if (perms.storage) {
    db = openDb(path.join(tmp, 'plugin.db'));
    if (db) {
      const mdir = path.join(pluginDir, manifest.migrations || 'migrations');
      if (fs.existsSync(mdir)) {
        const list = fs.readdirSync(mdir).map((f) => [f, /^(\d{1,6})_[A-Za-z0-9_-]{1,80}\.sql$/.exec(f)]).filter(([, m]) => m)
          .sort((a, b) => Number(a[1][1]) - Number(b[1][1]));
        for (const [f] of list) db.exec('BEGIN;' + fs.readFileSync(path.join(mdir, f), 'utf8') + ';COMMIT;');
      }
    }
  }
  const needStorage = () => {
    if (!perms.storage) throw hostError('ERR_STORAGE_DENIED', 'this plugin has no storage permission');
  };
  const needDb = (sql) => {
    needStorage();
    if (!db) throw hostError('ERR_INVALID', 'node:sqlite is not available in this Node.js version');
    if (typeof sql !== 'string' || !sql.trim() || SQL_DENY.test(sql)) throw hostError('ERR_INVALID', 'statement not allowed');
  };
  const declaredTarget = (id) => {
    const t = net.homeTargets.find((x) => x.id === id);
    if (!t) throw hostError('ERR_NET_DENIED', `target ${id} is not declared in plugin.json`);
    const assigned = (opts.targets && opts.targets[id]) || [];
    return { t, assigned };
  };
  const pickAssigned = (id, index) => {
    const { assigned } = declaredTarget(id);
    const a = assigned[Number(index) || 0];
    // { missing: true } (GateControl ≥ 1.351.0): an empty place — a deleted route; resolves like an unassigned index
    if (!a || a.missing) throw hostError('ERR_NET_DENIED', `no target assigned for ${id} — target ${id} is not assigned`);
    return a;
  };

  const api = {
    'http.fetch': async ({ url, opts: o0 }) => {
      if (!internetAllowed(net.internet, url)) throw hostError('ERR_NET_DENIED', `host not allowed: ${url}`);
      // GateControl ≥ 1.217.0: a media file of the plugin as the body (older hosts ignore bodyMedia)
      const o = gc217 && o0 && o0.bodyMedia != null ? mockMail.resolveBodyMedia(o0, { mediaStore, media, hostError, needServable }) : o0;
      fetches.push({ url, opts: o });
      if (!opts.fetch) throw hostError('ERR_NET', 'no fetch handler in this test');
      const r = await opts.fetch(url, o);
      return { status: 200, headers: {}, url, redirects: [], ...r };
    },
    'ws.connect': async ({ url, opts: o }) => {
      const u = String(url);
      if (!/^wss?:/i.test(u) || !internetAllowed(net.internet, u.replace(/^ws/i, 'http'))) throw hostError('ERR_NET_DENIED', `host not allowed: ${u}`);
      if (!opts.websocket) throw hostError('ERR_NET', 'no websocket handler in this test');
      return { url: u, opts: o || {} };
    },
    'targets.list': async () => net.homeTargets.map((t) => ({
      id: t.id, protocols: t.protocols, assigned: ((opts.targets && opts.targets[t.id]) || []).map((a, index) => ({ index, label: a.label || `${t.id} ${index}`, ...(a.missing ? { missing: true } : {}) })),
    })),
    'target.fetch': async ({ target, index, path: p, opts: o }) => {
      const { t } = declaredTarget(target);
      if (!t.protocols.includes('http')) throw hostError('ERR_NET_DENIED', `target ${target} has no http protocol`);
      const a = pickAssigned(target, index);
      fetches.push({ target, index: Number(index) || 0, path: p, opts: o });
      if (!a.fetch) throw hostError('ERR_NET', 'no fetch handler for this target');
      const r = await a.fetch(p, o);
      return { status: 200, headers: {}, redirects: [], ...r };
    },
    'target.udp': async ({ target, index, dataBase64, port }) => {
      const a = pickAssigned(target, index);
      if (!a.udp) throw hostError('ERR_NET', 'no udp handler for this target');
      const answers = await a.udp(Buffer.from(dataBase64, 'base64'), { port });
      return answers.map((x) => ({ address: x.address, port: x.port, dataBase64: Buffer.from(x.data).toString('base64') }));
    },
    discover: async ({ dataBase64, ports }) => {
      const allowed = (net.localDiscovery && net.localDiscovery.udp) || [];
      if (!allowed.length) throw hostError('ERR_NET_DENIED', 'no localDiscovery permission');
      for (const p of ports || []) if (!allowed.map(Number).includes(Number(p))) throw hostError('ERR_NET_DENIED', `port ${p} not declared`);
      if (!opts.discover) return [];
      const answers = await opts.discover(Buffer.from(dataBase64, 'base64'), { ports });
      return answers.map((x) => ({ address: x.address, port: x.port, dataBase64: Buffer.from(x.data).toString('base64') }));
    },
    'storage.get': async ({ key }) => { needStorage(); return kv.has(String(key)) ? wire(kv.get(String(key))) : null; },
    'storage.set': async ({ key, value }) => { needStorage(); kv.set(String(key), wire(value)); return null; },
    'storage.delete': async ({ key }) => { needStorage(); return kv.delete(String(key)); },
    'storage.list': async ({ prefix }) => { needStorage(); return [...kv.keys()].filter((k) => k.startsWith(prefix || '')).sort(); },
    'db.query': async ({ sql, params, mode }) => {
      needDb(sql);
      const stmt = db.prepare(sql);
      const args = dbParams(params);
      if (mode === 'run') {
        const r = stmt.run(...args);
        return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
      }
      if (mode === 'get') return { row: dbRow(stmt.get(...args)) || null };
      return { rows: stmt.all(...args).map(dbRow), truncated: false };
    },
    'db.exec': async ({ sql }) => { needDb(sql); db.exec(sql); return null; },
    'settings.all': async () => ({ ...settings }),
    'settings.get': async ({ key }) => (Object.prototype.hasOwnProperty.call(settings, key) && settings[key] !== undefined ? settings[key] : null),
    'settings.set': async ({ key, value }) => {
      // like the host: declared keys plus the plugin's own (JSON) keys; no prototype names
      if (!settingKey(key)) throw hostError('ERR_INVALID', 'invalid setting');
      settings[key] = value === undefined ? null : value;
      return null;
    },
    'settings.setSecret': async ({ key, value }) => {
      if (!settingKey(key)) throw hostError('ERR_INVALID', 'invalid setting');
      const def = ((manifest.ui && manifest.ui.settings) || []).find((d) => d.key === key);
      if (def && def.type !== 'secret') throw hostError('ERR_INVALID', 'invalid setting');
      if (value != null && (typeof value !== 'string' || value.length > 4000)) throw hostError('ERR_INVALID', 'invalid secret');
      if (value == null || value === '') { delete settings[key]; secrets.delete(key); } else { settings[key] = value; secrets.add(key); }
      return null;
    },
    'users.list': async (a) => {
      if (!perms.users) throw hostError('ERR_USERS_DENIED', 'this plugin has no users permission');
      // GateControl ≥ 1.289.0: „Wer sieht dein Bild?“ (tools/testing/mock-avatars.js)
      if (av.on) { const r = av.readerOf(a); return users.map((u) => av.view(u, r)); }
      return users;
    },
    'users.get': async (a) => {
      if (!perms.users) throw hostError('ERR_USERS_DENIED', 'this plugin has no users permission');
      const u = users.find((x) => x.id === Number(a && a.id)) || null;
      return av.on && u ? av.view(u, av.readerOf(a)) : u;
    },
    notify: async ({ message, opts: o, notification: n }) => {
      if (!perms.notify) throw hostError('ERR_NOTIFY_DENIED', 'this plugin has no notify permission');
      if (opts.notifyFail) {
        const code = opts.notifyFail(n || { message });
        if (code) throw hostError(code, 'notify failed (test)');
      }
      if (n && typeof n === 'object' && !Array.isArray(n) && hostAtLeast('1.178.0') && n.image && typeof n.image === 'object' && !Array.isArray(n.image)
        && Object.prototype.hasOwnProperty.call(n.image, 'mediaId')) {
        // GateControl ≥ 1.178.0 (hostApi.js notifyImageFromMedia): a picture from the plugin's own media
        const im = n.image;
        if (Object.keys(im).length !== 1) throw hostError('ERR_INVALID', 'invalid image: mediaId cannot be combined with data or mime');
        if (typeof im.mediaId !== 'string' || !/^[0-9a-f]{32}$/.test(im.mediaId)) throw hostError('ERR_INVALID', 'invalid image: invalid media id');
        if (!media) throw hostError('ERR_MEDIA_DENIED', 'plugin.json declares no media');
        const f = mediaStore.get(im.mediaId);
        if (!f) throw hostError('ERR_INVALID', 'invalid image: unknown media id');
        if (!NOTIFY_IMAGE_EXT[f.mime]) throw hostError('ERR_INVALID', 'invalid image: mime');
        if (f.bytes > NOTIFY_IMAGE_MAX) throw hostError('ERR_INVALID', 'invalid image: too_large');
        n = { ...n, image: { data: Buffer.from(f.data).toString('base64'), mime: f.mime } };
      }
      if (n && typeof n === 'object' && !Array.isArray(n)) {
        // GateControl ≥ 1.154.0 (src/services/plugins/hostApi.js notify): same checks and codes
        const topic = n.topic == null ? 'default' : String(n.topic);
        const declared = Array.isArray(manifest.notifyTopics) ? manifest.notifyTopics : [];
        if (topic !== 'default' && !declared.some((t) => t && t.id === topic)) throw hostError('ERR_INVALID', 'topic not declared in notifyTopics');
        const chatTopic = declared.some((t) => t && t.id === topic && t.chat === true);
        // GateControl ≥ 1.193.0 (permissions.devices): silent data pushes and pushes to single devices of the listed users
        if (gc193 && chatTopic && (n.devices != null || n.silent != null)) throw hostError('ERR_INVALID', 'devices / silent are not for chat topics');
        if (chatTopic) return notifyChat(topic, n);
        if (gc193 && n.silent != null && typeof n.silent !== 'boolean') throw hostError('ERR_INVALID', 'silent must be a boolean');
        const silent = gc193 && n.silent === true;
        if (gc193 && (silent || n.devices != null) && perms.devices !== true) throw hostError('ERR_DEVICES_DENIED', 'devices / silent need permissions.devices');
        if (silent && n.image != null) throw hostError('ERR_INVALID', 'a silent push carries no image');
        // GateControl with gc.remote version 2: a signal topic takes only silent pushes to devices (past switches, mutes, quiet hours)
        const signal = hostAtLeast('1.284.0') && declared.some((t) => t && t.id === topic && t.signal === true);
        if (signal && !(silent && n.devices != null)) throw hostError('ERR_INVALID', 'a signal topic takes only silent pushes to devices');
        let devices = null;
        if (gc193 && n.devices != null) {
          if (!Array.isArray(n.devices) || !n.devices.length || n.devices.length > 100) throw hostError('ERR_INVALID', 'invalid devices');
          const ids = n.devices.map((d) => (typeof d === 'number' && Number.isSafeInteger(d) ? String(d) : d));
          if (!ids.every((d) => typeof d === 'string' && DEVICE_ID_RE.test(d))) throw hostError('ERR_INVALID', 'invalid devices');
          if (!Array.isArray(n.users) || !n.users.length) throw hostError('ERR_INVALID', 'devices need users (their owners)');
          for (const d of ids) {
            const dev = deviceList().find((x) => x.id === d);
            if (!dev || !n.users.includes(dev.userId)) throw hostError('ERR_INVALID', `device ${d} is not a device of these users`);
          }
          devices = [...new Set(ids)];
        }
        let title = String(n.title == null ? '' : n.title).replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!title && silent) title = loc(manifest.name, 'de') || manifest.id;
        if (!title) throw hostError('ERR_INVALID', 'empty title');
        const body = String(n.body == null ? '' : n.body).trim().slice(0, 1000);
        const priority = n.priority == null ? 'normal' : n.priority;
        if (!NOTIFY_PRIORITIES.includes(priority)) throw hostError('ERR_INVALID', 'invalid priority');
        if (n.users != null && !(Array.isArray(n.users) && n.users.length <= 100 && n.users.every((u) => Number.isSafeInteger(u) && u > 0))) throw hostError('ERR_INVALID', 'invalid users');
        if (n.collapseKey != null && !/^[A-Za-z0-9_.:@/-]{1,120}$/.test(String(n.collapseKey))) throw hostError('ERR_INVALID', 'invalid collapseKey');
        if (n.ttl != null && !(Number.isSafeInteger(n.ttl) && n.ttl >= 60 && n.ttl <= 30 * 86400)) throw hostError('ERR_INVALID', 'invalid ttl');
        if (n.data != null && (typeof n.data !== 'object' || Array.isArray(n.data))) throw hostError('ERR_INVALID', 'invalid data');
        const data = { route: `plg-${manifest.id}`, ...(n.data || {}) };
        if (Buffer.byteLength(JSON.stringify(data), 'utf8') > 4096) throw hostError('ERR_INVALID', 'data too large (max 4 KB)');
        if (data.actions != null) checkNotifyActions(data.actions);
        // GateControl ≥ 1.191.0: `card` — the long form for a chat sink (deliverNotice); older hosts ignore it
        const card = hostAtLeast('1.191.0') && n.card != null ? notifyCard(n.card) : null;
        const image = n.image == null ? null : notifyImage(n.image);
        if (silent) {
          // a data push: own budget (600 per hour), never a banner; the apps get kind: 'data', silent: true and `data`
          if (notifications.filter((x) => x.kind === 'data').length >= DATA_PUSH_PER_HOUR) throw hostError('ERR_RATE_LIMIT', `too many silent pushes (${DATA_PUSH_PER_HOUR} per hour)`);
        } else if (notifyCount() >= notifyLimit) throw hostError('ERR_RATE_LIMIT', 'too many notifications');
        // 'critical' is capped to 'high' unless the topic declares allowCritical (GateControl ≥ 1.164.0)
        const critical = priority === 'critical' && declared.some((t) => t && t.id === topic && t.allowCritical === true);
        const rec = {
          topic, title, body, priority: priority === 'critical' && !critical ? 'high' : priority,
          users: n.users == null ? null : [...new Set(n.users)], collapseKey: n.collapseKey == null ? null : String(n.collapseKey), ttl: n.ttl == null ? null : n.ttl, data,
        };
        if (card) rec.card = card;
        if (devices) rec.devices = devices;
        if (silent) Object.assign(rec, { kind: 'data', silent: true });
        if (signal) rec.signal = true;
        if (image) {
          // notify_media: a capability URL (≥ 22 url-safe characters), expires with the push (24 h default, ≤ 7 days)
          const mediaId = require('node:crypto').randomBytes(18).toString('base64url');
          Object.assign(rec, { image, imageUrl: `/notify-media/${mediaId}.${NOTIFY_IMAGE_EXT[image.mime]}`, imageTtl: Math.min(n.ttl == null ? 86400 : n.ttl, NOTIFY_IMAGE_TTL_MAX) });
        }
        notifications.push(rec);
        return { pushed: true, id: notifications.length };
      }
      const msg = String(message || '').trim();
      if (!msg) throw hostError('ERR_INVALID', 'empty message');
      if (notifyCount() >= notifyLimit) throw hostError('ERR_RATE_LIMIT', 'too many notifications');
      notifications.push({ message: msg, severity: (o && o.severity) || 'info' });
      return {};
    },
    'license.status': async () => { const { tier, seats, ...rest } = license; return rest; },
    // GateControl ≥ 1.206.0: tier and seats (opts.license { tier, seats: { included, family, business } }), a refresh
    ...(hostAtLeast('1.206.0') ? {
      'license.info': async () => licenseInfo(),
      'license.refresh': async () => { licenseRefreshes.push(Date.now()); if (typeof opts.licenseRefresh === 'function') Object.assign(license, opts.licenseRefresh(license) || {}); return { refreshed: true, ...licenseInfo() }; },
    } : {}),
    // GateControl ≥ 1.191.0 (permissions.notifySink): where a person's notifications appear
    'notify.routes.get': async (a) => notifyRoutes('get', a || {}),
    'notify.routes.set': async (a) => notifyRoutes('set', a || {}),
    // GateControl ≥ 1.165.0: users this plugin marks as kiosk devices (wall tablet …); never administrators or disabled users
    'kiosk.allow': async ({ userId, allowed }) => {
      if (perms.kiosk !== true) throw hostError('ERR_KIOSK_DENIED', 'this plugin has no kiosk permission');
      if (typeof allowed !== 'boolean') throw hostError('ERR_INVALID', 'allowed must be a boolean');
      const u = Number.isSafeInteger(userId) && userId > 0 ? allUsers.find((x) => x.id === userId) : null;
      if (!u || u.disabled || u.role === 'admin') throw hostError('ERR_INVALID', 'not a user that can be a kiosk device');
      if (allowed) kiosk.add(userId); else kiosk.delete(userId);
      return null;
    },
    'kiosk.list': async () => {
      if (perms.kiosk !== true) throw hostError('ERR_KIOSK_DENIED', 'this plugin has no kiosk permission');
      return [...kiosk].sort((a, b) => a - b);
    },
  };

  /** The buttons of a push (data.actions; GateControl ≥ 1.191.0 also card.actions), checked like the host. */
  function checkNotifyActions(list) {
    if (!Array.isArray(list) || list.length > 4) throw hostError('ERR_INVALID', 'invalid actions (test)');
    for (const a of list) {
      if (!a || !NOTIFY_ACTIONS.has(a.type)) throw hostError('ERR_INVALID', 'unknown action type (test: the host would drop it)');
      if (a.type === 'open_app_route' && !/^(?:vpn|services|gateways|inbox|plg-[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(String(a.target))) throw hostError('ERR_INVALID', 'invalid app route (test)');
      // GateControl ≥ 1.181.0: a button whose press comes back to the plugin (hook notifyAction)
      if (a.type === 'callback') {
        if (!hostAtLeast('1.181.0')) throw hostError('ERR_INVALID', 'callback buttons need GateControl 1.181.0 (test)');
        if (typeof a.id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(a.id)) throw hostError('ERR_INVALID', 'callback: invalid id');
        const label = typeof a.label === 'string' ? a.label.replace(/[\0-\x1f\x7f]/g, '').trim() : '';
        if (!label || label.length > 24) throw hostError('ERR_INVALID', 'callback: label must be 1–24 characters');
        if (list.filter((x) => x && x.type === 'callback' && x.id === a.id).length > 1) throw hostError('ERR_INVALID', 'callback: duplicate id');
      }
      // GateControl ≥ 1.169.0: run one of this plugin's own quick actions from the push
      if (a.type === 'quick_action') {
        if (typeof a.label !== 'string' || !a.label.trim() || a.label.length > 24) throw hostError('ERR_INVALID', 'quick_action: label must be 1–24 characters');
        if (a.plugin !== manifest.id) throw hostError('ERR_INVALID', 'quick_action: plugin must be the calling plugin');
        if (typeof a.id !== 'string' || !QA_ID_RE.test(a.id)) throw hostError('ERR_INVALID', 'quick_action: invalid id');
        if (a.confirm != null && typeof a.confirm !== 'boolean') throw hostError('ERR_INVALID', 'quick_action: confirm must be a boolean');
        if (a.auth != null && a.auth !== 'device') throw hostError('ERR_INVALID', "quick_action: auth must be 'device'");
      }
    }
  }

  /**
   * GateControl ≥ 1.191.0 (hostApi.js notifyCard): gc.notify({ …, card }) — { text, link?: { label, route }, actions? }.
   * Not an object, text not a string or empty after cleaning (control characters out, \n kept), a link that is no object,
   * without a label or whose route is no app route, actions not a list → ERR_INVALID; text cut to 4000, label to 40;
   * actions checked like data.actions. → { text, link?, actions? } (absent parts left out, like the host).
   */
  function notifyCard(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw hostError('ERR_INVALID', 'invalid card');
    if (typeof c.text !== 'string') throw hostError('ERR_INVALID', 'card.text required');
    const text = c.text.replace(/\r\n?/g, '\n').replace(/[\0-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, CARD_TEXT_MAX).trim();
    if (!text) throw hostError('ERR_INVALID', 'card.text empty');
    const out = { text };
    if (c.link != null) {
      const l = c.link;
      if (typeof l !== 'object' || Array.isArray(l)) throw hostError('ERR_INVALID', 'invalid card.link');
      const label = typeof l.label === 'string' ? l.label.replace(/[\0-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim() : '';
      if (!label) throw hostError('ERR_INVALID', 'card.link.label required');
      if (typeof l.route !== 'string' || !APP_ROUTE_RE.test(l.route)) throw hostError('ERR_INVALID', 'card.link.route must be an app route');
      out.link = { label, route: l.route };
    }
    if (c.actions != null) {
      if (!Array.isArray(c.actions)) throw hostError('ERR_INVALID', 'invalid card.actions');
      checkNotifyActions(c.actions);
      if (c.actions.length) out.actions = c.actions.slice(0, 4);
    }
    return out;
  }

  // ─── GateControl ≥ 1.191.0: where a person's notifications appear (chatRoutes.js, hostApi.js notifyRoutes) ───
  // opts.routeTopics: the routable topics of every person [{ id, label ('…' | { de, en }), source, sourceLabel }]
  // (default: GateControl's vpn_down and security, this plugin's non-chat notifyTopics); opts.sinkActive: false → the
  // sink is not active (sink: false, every dest 'inbox', own/family → no_sink). host.routes = { own: Map(userId →
  // Set(topic)), family: Map(topic → setBy userId) } — the stored routes.
  const ROUTE_LOCKED = new Set(['security', 'admin_notice']);
  const routes = { own: new Map(), family: new Map() };
  const routeTopicList = () => (Array.isArray(opts.routeTopics) ? opts.routeTopics : [
    { id: 'vpn_down', label: { de: 'VPN getrennt', en: 'VPN down' }, source: 'core', sourceLabel: 'GateControl' },
    { id: 'security', label: { de: 'Sicherheit', en: 'Security' }, source: 'core', sourceLabel: 'GateControl' },
    ...(Array.isArray(manifest.notifyTopics) ? manifest.notifyTopics : []).filter((t) => t && t.chat !== true).map((t) => ({
      id: `plugin:${manifest.id}:${t.id}`, label: t.label || t.id, source: `plugin:${manifest.id}`, sourceLabel: manifest.name || manifest.id })),
  ]);
  const loc = (v, lang) => (v && typeof v === 'object' ? (v[lang] || v.de || v.en || '') : String(v == null ? '' : v));
  const sinkActive = () => notifySink && opts.sinkActive !== false;
  /** chatRoutes.mayRouteToFamily: no sink → no; administrators without asking; else the hook { allowed } within 3 s. */
  async function mayRouteToFamilyOf(userId) {
    if (!sinkActive()) return false;
    const u = users.find((x) => x.id === userId);
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (typeof plugin.mayRouteToFamily !== 'function') return false;
    let timer = null;
    try {
      const out = await Promise.race([hook('mayRouteToFamily', { user: { id: u.id, name: u.name, role: u.role } }),
        new Promise((_, rej) => { timer = setTimeout(() => rej(hostError('ERR_TIMEOUT', 'mayRouteToFamily took over 3 s')), ASK_TIMEOUT_MS); })]);
      return out === true;
    } catch { return false; } finally { clearTimeout(timer); }
  }
  /** 1.192.0 chatRoutes.ensureChat: the hook ensureNoticeChat within 5 s → { source, label, conversationId, created } or null. */
  async function ensureChatOf(userId, topic, lang) {
    const u = users.find((x) => x.id === userId);
    const t = routeTopicList().find((x) => x.id === topic);
    if (!u || !t || typeof plugin.ensureNoticeChat !== 'function') return null;
    let timer = null;
    try {
      const out = await Promise.race([hook('ensureNoticeChat', { user: { id: u.id, name: u.name, role: u.role }, source: t.source, sourceLabel: loc(t.sourceLabel, lang), lang }),
        new Promise((_, rej) => { timer = setTimeout(() => rej(hostError('ERR_TIMEOUT', 'ensureNoticeChat took over 5 s')), ENSURE_TIMEOUT_MS); })]);
      if (!out || typeof out !== 'object' || out.conversationId == null || !/^[A-Za-z0-9_.:-]{1,80}$/.test(String(out.conversationId))) return null;
      return { source: t.source, label: loc(t.sourceLabel, lang), conversationId: String(out.conversationId), created: out.created === true };
    } catch { return null; } finally { clearTimeout(timer); }
  }
  async function routesView(userId, lang) {
    const canFamily = sinkActive() ? await mayRouteToFamilyOf(userId) : false;
    const groups = [];
    for (const t of routeTopicList()) {
      let g = groups.find((x) => x.source === t.source);
      if (!g) { g = { source: t.source, label: loc(t.sourceLabel, lang), topics: [] }; groups.push(g); }
      const locked = ROUTE_LOCKED.has(t.id);
      let dest = 'inbox';
      let familySetBy = null;
      if (!locked && sinkActive()) {
        if (routes.family.has(t.id)) { dest = 'family'; const by = users.find((x) => x.id === routes.family.get(t.id)); familySetBy = by ? by.name : null; }
        else if ((routes.own.get(userId) || new Set()).has(t.id)) dest = 'own';
      }
      g.topics.push({ id: t.id, label: loc(t.label, lang), dest, locked, familySetBy });
    }
    return { ok: true, sink: sinkActive(), canFamily, groups };
  }
  async function notifyRoutes(op, a) {
    if (!gc191) throw hostError('ERR_INVALID', 'gc.notify.routes needs GateControl 1.191.0 (test)');
    if (!notifySink) throw hostError('ERR_NOTIFY_SINK_DENIED', 'this plugin is no notification sink (permissions.notifySink)');
    const uid = a && a.userId;
    if (!Number.isSafeInteger(uid) || uid <= 0 || !users.some((u) => u.id === uid)) throw hostError('ERR_INVALID', 'invalid_user');
    const lang = a.lang === 'de' || a.lang === 'en' ? a.lang : 'de';
    if (op === 'set') {
      const { topic, dest } = a;
      const refuse = (code, msg) => { throw hostError(code, msg); };
      if (!['inbox', 'own', 'family'].includes(dest)) refuse('ERR_INVALID', 'invalid_dest');
      if (typeof topic !== 'string' || !topic || topic.length > 120) refuse('ERR_INVALID', 'invalid_topic');
      if (!routeTopicList().some((t) => t.id === topic)) refuse('ERR_NOT_FOUND', 'unknown_topic');
      if (ROUTE_LOCKED.has(topic)) refuse('ERR_CONFLICT', 'locked');
      if (!sinkActive() && dest !== 'inbox') refuse('ERR_CONFLICT', 'no_sink');
      if (dest === 'family') {
        if (!(await mayRouteToFamilyOf(uid))) refuse('ERR_FORBIDDEN', 'family_not_allowed');
        routes.family.set(topic, uid);
      } else {
        const lift = sinkActive() && routes.family.has(topic);
        if (lift && !(await mayRouteToFamilyOf(uid))) refuse('ERR_FORBIDDEN', 'family_not_allowed');
        if (lift) routes.family.delete(topic);
        if (!routes.own.has(uid)) routes.own.set(uid, new Set());
        if (dest === 'own') routes.own.get(uid).add(topic); else routes.own.get(uid).delete(topic);
      }
      if (gc192) return { ...(await routesView(uid, lang)), chat: dest === 'own' ? await ensureChatOf(uid, topic, lang) : null };
    }
    return routesView(uid, lang);
  }

  // ─── GateControl ≥ 1.177.0: chat notifications, media, realtime events, services ───

  const recentAt = (list, now) => { while (list.length && now - list[0] >= 3600000) list.shift(); return list; };

  // gc.notify on a chat topic (hostApi.js notifyChat)
  function notifyChat(topic, n) {
    const title = String(n.title == null ? '' : n.title).replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!title) throw hostError('ERR_INVALID', 'empty title');
    const body = String(n.body == null ? '' : n.body).trim().slice(0, 1000);
    let priority = n.priority == null ? 'normal' : n.priority;
    if (!NOTIFY_PRIORITIES.includes(priority)) throw hostError('ERR_INVALID', 'invalid priority');
    if (priority === 'critical') priority = 'high';
    if (!(Array.isArray(n.users) && n.users.length >= 1 && n.users.length <= 100 && n.users.every((u) => Number.isSafeInteger(u) && u > 0))) throw hostError('ERR_INVALID', 'users (1…100 ids) required on a chat topic');
    const c = n.conversation;
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw hostError('ERR_INVALID', 'conversation required on a chat topic');
    const convId = typeof c.id === 'number' && Number.isSafeInteger(c.id) ? String(c.id) : c.id;
    if (typeof convId !== 'string' || !CHAT_CONV_ID_RE.test(convId)) throw hostError('ERR_INVALID', 'invalid conversation.id');
    if (c.title != null && typeof c.title !== 'string') throw hostError('ERR_INVALID', 'invalid conversation.title');
    if (c.isGroup != null && typeof c.isGroup !== 'boolean') throw hostError('ERR_INVALID', 'invalid conversation.isGroup');
    const conversation = { id: convId, title: c.title == null ? null : (c.title.replace(/\s+/g, ' ').trim().slice(0, 80) || null), isGroup: c.isGroup === true };
    const sd = n.sender;
    if (!sd || typeof sd !== 'object' || Array.isArray(sd)) throw hostError('ERR_INVALID', 'sender required on a chat topic');
    const sid = typeof sd.id === 'number' && Number.isSafeInteger(sd.id) ? sd.id : (typeof sd.id === 'string' && CHAT_SENDER_ID_RE.test(sd.id) ? sd.id : null);
    if (sid === null) throw hostError('ERR_INVALID', 'invalid sender.id');
    const name = typeof sd.name === 'string' ? sd.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    if (!name) throw hostError('ERR_INVALID', 'sender.name required');
    if (sd.avatarUrl != null && !(typeof sd.avatarUrl === 'string' && CHAT_AVATAR_RE.test(sd.avatarUrl))) throw hostError('ERR_INVALID', 'sender.avatarUrl must be a /avatars/ or /plugin-media/ path');
    const sender = { id: sid, name, avatarUrl: sd.avatarUrl == null ? null : sd.avatarUrl };
    let collapseKey = `chat:${convId}`;
    if (n.collapseKey != null) {
      if (!/^[A-Za-z0-9_.:@/-]{1,120}$/.test(String(n.collapseKey))) throw hostError('ERR_INVALID', 'invalid collapseKey');
      collapseKey = String(n.collapseKey);
    }
    if (n.ttl != null && !(Number.isSafeInteger(n.ttl) && n.ttl >= 60 && n.ttl <= 30 * 86400)) throw hostError('ERR_INVALID', 'invalid ttl');
    if (n.data != null && (typeof n.data !== 'object' || Array.isArray(n.data))) throw hostError('ERR_INVALID', 'invalid data');
    const data = { route: `plg-${manifest.id}`, ...(n.data || {}), conversation, sender };
    if (Buffer.byteLength(JSON.stringify(data), 'utf8') > 4096) throw hostError('ERR_INVALID', 'data too large (max 4 KB)');
    if (data.actions != null) {
      if (!Array.isArray(data.actions) || data.actions.length > 4) throw hostError('ERR_INVALID', 'invalid actions (test)');
      data.actions = data.actions.map((a) => {
        if (!a || !(NOTIFY_ACTIONS.has(a.type) || a.type === 'reply' || a.type === 'mark_read')) throw hostError('ERR_INVALID', 'unknown action type (test: the host would drop it)');
        if (a.type !== 'reply' && a.type !== 'mark_read') return a;
        if (perms.app !== true) throw hostError('ERR_INVALID', `${a.type}: needs permissions.app (the app posts to the plugin's client API)`);
        const p2 = typeof a.path === 'string' ? a.path.replace(/^\/+/, '') : '';
        if (!CHAT_PATH_RE.test(p2) || p2.split('/').some((x) => x === '..' || x === '.')) throw hostError('ERR_INVALID', `${a.type}: invalid path`);
        if (typeof a.label !== 'string' || !a.label.trim() || a.label.trim().length > 24) throw hostError('ERR_INVALID', `${a.type}: label must be 1…24 characters`);
        if (a.body != null && (typeof a.body !== 'object' || Array.isArray(a.body) || Buffer.byteLength(JSON.stringify(a.body)) > 1024)) throw hostError('ERR_INVALID', `${a.type}: body must be an object ≤ 1 KB`);
        return { id: a.id || a.type, label: a.label.trim(), type: a.type, path: p2, ...(a.body != null ? { body: a.body } : {}) };
      });
    }
    const image = n.image == null ? null : notifyImage(n.image);
    const now = Date.now();
    if (recentAt(chatAt, now).length >= CHAT_PER_HOUR) throw hostError('ERR_RATE_LIMIT', `too many chat notifications (${CHAT_PER_HOUR} per hour)`);
    const to = [];
    const skipped = [];
    for (const u of [...new Set(n.users)]) {
      if (!chatUserAt.has(u)) chatUserAt.set(u, []);
      if (recentAt(chatUserAt.get(u), now).length >= CHAT_PER_USER_HOUR) skipped.push(u); else to.push(u);
    }
    if (!to.length) throw hostError('ERR_RATE_LIMIT', `too many chat notifications for these recipients (${CHAT_PER_USER_HOUR} per hour each)`);
    chatAt.push(now);
    for (const u of to) chatUserAt.get(u).push(now);
    const rec = { kind: 'message', topic, title, body, priority, users: to, collapseKey, ttl: n.ttl == null ? null : n.ttl, data };
    if (image) rec.image = image;
    notifications.push(rec);
    return { pushed: true, id: notifications.length, skipped };
  }

  const needMedia = () => { if (!media) throw hostError('ERR_MEDIA_DENIED', 'plugin.json declares no media'); };
  const mediaIdOf = (args) => {
    const id = args && args.id;
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) throw hostError('ERR_INVALID', 'invalid media id');
    return id;
  };
  const mediaInfo = (id) => {
    const m = mediaStore.get(id);
    if (!m) return null;
    const out = { mediaId: id, mime: m.mime, bytes: m.bytes, sha256: require('node:crypto').createHash('sha256').update(m.data).digest('hex'),
      owner: m.owner, createdAt: new Date(m.createdAt).toISOString(), claimed: m.claimed, ...(gc190 ? { name: m.name || null } : {}) };
    // the virus scan (opts.scan): a file from before it is 'unchecked'
    if (scanOn) out.scan = m.scan ? { ...m.scan } : { state: 'unchecked', blocked: false, finding: null, at: null };
    // GateControl ≥ 1.204.0: the area, the plugin's path, where the bytes are; a version (path null)
    if (gc204 && m.area != null) {
      out.area = m.area;
      out.path = m.path == null ? null : m.path;
      // a test that put the area on a target (host.mediaAreas.get(area).target) has its files there
      const at = areaStore.get(m.area);
      out.stored = at && at.target && at.target.kind && at.target.kind !== 'server' ? 'target' : 'server';
      if (m.versionOf != null) { out.versionOf = m.versionOf; out.versionAt = m.versionAt; }
      if (storageGone && m.gone) out.unavailable = true;
    }
    return out;
  };
  // ─── the virus scan (opts.scan; see the header) ───
  const scanOn = !!opts.scan;
  let scanner = typeof opts.scan === 'function' ? opts.scan : null;
  const SCAN_STATES = ['pending', 'clean', 'infected', 'unscannable', 'unchecked'];
  const SCAN_ERR = { scan_pending: 'ERR_MEDIA_SCAN_PENDING', quarantined: 'ERR_MEDIA_QUARANTINED', scan_blocked: 'ERR_MEDIA_BLOCKED' };
  /** Check the new file `id` → its scan, or { deleted, finding } / { hold } (the file is gone then). */
  const scanNew = (id, kind) => {
    const m = mediaStore.get(id);
    if (!scanOn || !m) return null;
    const data = Buffer.isBuffer(m.data) ? m.data : Buffer.from(String(m.data || ''));
    const r = (scanner ? scanner({ mime: m.mime, bytes: m.bytes, data, name: m.name || null, owner: m.owner }, { kind })
      : (data.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE') ? { state: 'infected', finding: 'Eicar-Test-Signature' } : null)) || { state: 'clean' };
    if (r.deleted || r.hold) { mediaStore.delete(id); return r.deleted ? { deleted: true, finding: r.finding || null } : { hold: true }; }
    const state = SCAN_STATES.includes(r.state) ? r.state : 'clean';
    m.scan = { state, blocked: r.blocked != null ? !!r.blocked : (state === 'pending' || state === 'infected'), finding: r.finding || null, at: new Date().toISOString() };
    return m.scan;
  };
  const scanAnswer = (s) => (s ? { scan: { state: s.state, blocked: s.blocked, finding: s.finding } } : {});
  /** A store refusal of the scan as a host API error (gc.media.fetch, gc.cloud.import, gc.mail). */
  const scanThrow = (s) => {
    // like GateControl: the code only (the find is in the administrator's quarantine list, not in the error)
    if (s && s.deleted) throw hostError('ERR_MEDIA_INFECTED', 'infected');
    if (s && s.hold) throw hostError('ERR_BUSY', 'scan_unavailable');
    return s;
  };
  const scanGate = (m) => {
    if (!scanOn || !m || !m.scan || !m.scan.blocked) return null;
    return m.scan.state === 'pending' ? 'scan_pending' : (m.scan.state === 'infected' ? 'quarantined' : 'scan_blocked');
  };
  const needServable = (m) => { const g = scanGate(m); if (g) throw hostError(SCAN_ERR[g], g); };
  /** 423 for a file the scan holds back (null: servable). */
  const lockedAnswer = (m) => {
    const g = scanGate(m);
    if (!g) return null;
    const json = { ok: false, code: g, ...(g === 'quarantined' && m.scan.finding ? { finding: m.scan.finding } : {}) };
    return { status: 423, headers: { 'cache-control': 'no-store', 'content-type': 'application/json', ...(g === 'scan_pending' ? { 'retry-after': '5' } : {}) }, body: Buffer.from(JSON.stringify(json)), json };
  };
  const mediaUsage = () => { let bytes = 0; for (const m of mediaStore.values()) bytes += m.bytes; return { bytes, count: mediaStore.size }; };
  const urlSecret = require('node:crypto').randomBytes(16).toString('hex');
  const urlSig = (id, exp, uid, scope = '') => require('node:crypto').createHmac('sha256', urlSecret).update(`plugin-media${scope}:${id}:${manifest.id}:${exp}:${uid}`).digest('base64url').slice(0, 22);
  api['media.info'] = async (args) => { needMedia(); return mediaInfo(mediaIdOf(args)); };
  api['media.claim'] = async (args) => {
    needMedia();
    const id = mediaIdOf(args);
    const m = mediaStore.get(id);
    if (!m) throw hostError('ERR_INVALID', 'unknown media id');
    // GateControl ≥ 1.204.0: claim(id, { area, path }) — into an area of the plugin, a path unique there
    const o = gc204 && args.opts != null ? args.opts : null;
    if (o !== null && (typeof o !== 'object' || Array.isArray(o))) throw hostError('ERR_INVALID', 'invalid options');
    if (o && o.area != null) {
      needAreas();
      const area = String(o.area);
      if (!areaStore.has(area)) throw areaFail('invalid', 'unknown area — gc.media.areas.ensure() it first');
      const p = cleanAreaPath(o.path);
      if (m.area != null && m.area !== area) throw areaFail('invalid', 'the file is in another area — gc.media.move() it');
      if (m.versionOf != null) throw areaFail('invalid', 'the file is a version');
      if (p != null && pathTaken(area, p, id)) throw areaFail('exists', 'another file has this path');
      if (m.area == null && areaQuotaFull(area, m.bytes)) throw areaFail('quota', 'the area is full');
      m.area = area;
      m.path = p;
    }
    m.claimed = true;
    return mediaInfo(id);
  };
  api['media.delete'] = async (args) => { needMedia(); return mediaStore.delete(mediaIdOf(args)); };
  // GateControl ≥ 1.215.0: a copy of a file on the server (claimed, in the area asked for, no path)
  api['media.copy'] = async (args) => {
    needMedia();
    if (!gc215) throw hostError('ERR_UNKNOWN_API', 'unknown host API');
    const src = mediaStore.get(mediaIdOf(args));
    if (!src) throw hostError('ERR_INVALID', 'unknown media id');
    const o = args.opts == null ? {} : args.opts;
    if (typeof o !== 'object' || Array.isArray(o) || Object.keys(o).some((k) => !['area', 'path', 'claim', 'user'].includes(k))) throw hostError('ERR_INVALID', 'invalid options');
    const area = o.area != null ? String(o.area) : (src.area == null ? null : src.area);
    let p = null;
    if (area != null) {
      needAreas();
      if (!areaStore.has(area)) throw areaFail('invalid', 'unknown area');
      if (o.path != null) {
        p = cleanAreaPath(o.path);
        if (p != null && pathTaken(area, p, null)) throw areaFail('exists', 'another file has this path');
      }
      if (areaQuotaFull(area, src.bytes)) throw areaFail('quota', 'the area is full');
    } else if (o.path != null) throw hostError('ERR_INVALID', 'path needs an area');
    let owner = src.owner;
    if (o.user != null) {
      if (!enabledUser(o.user)) throw hostError('ERR_INVALID', 'unknown user');
      owner = o.user;
    }
    if (mediaUsage().bytes + src.bytes > mediaQuota) throw hostError('ERR_MEDIA_QUOTA', 'quota exceeded');
    if (capacityRefusal()) throw hostError(capacityRefusal() === 'server_full' ? 'ERR_MEDIA_QUOTA' : 'ERR_BUSY', capacityRefusal());
    const id = require('node:crypto').randomBytes(16).toString('hex');
    const claimed = o.claim === true;
    mediaStore.set(id, { mime: src.mime, bytes: src.bytes, owner, data: Buffer.from(src.data), claimed, createdAt: Date.now(), name: src.name || null,
      ...(area != null ? { area, path: p } : {}), ...(src.scan ? { scan: { ...src.scan } } : {}) });
    mediaCopies.push({ from: args.id, id, area, path: p, claim: claimed });
    return { id, mediaId: id, size: src.bytes, bytes: src.bytes, sha256: require('node:crypto').createHash('sha256').update(src.data).digest('hex'), mime: src.mime,
      name: src.name || null, area, path: p, claimed, method: 'link' };
  };

  // GateControl ≥ 1.211.0: public endpoints — tokens for /plugin-public/<id>/<path> (host.publicRequest)
  const peDecl = () => {
    const pe = perms.publicEndpoints;
    if (pe === true) return { maxBodyBytes: 0 };
    return pe && typeof pe === 'object' ? { maxBodyBytes: Number(pe.maxBodyBytes) || 0 } : null;
  };
  const peSign = (payload) => require('node:crypto').createHmac('sha256', urlSecret).update('plugin-public:' + payload).digest('base64url');
  api['publicEndpoints.token'] = async ({ user, path: p, ttlS, data }) => {
    if (!peDecl()) throw hostError('ERR_PUBLIC_ENDPOINTS_DENIED', 'this plugin has no publicEndpoints permission');
    if (!Number.isSafeInteger(user) || user <= 0 || !users.some((u) => u.id === user)) throw hostError('ERR_INVALID', 'invalid user');
    const scope = typeof p === 'string' ? p.replace(/^\/+|\/+$/g, '') : '';
    if (!scope || scope.length > 200 || !/^[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/.test(scope) || scope.split('/').some((x) => x === '.' || x === '..')) throw hostError('ERR_INVALID', 'invalid path');
    const ttl = ttlS == null ? 3600 : ttlS;
    if (!Number.isSafeInteger(ttl) || ttl < 60 || ttl > 86400) throw hostError('ERR_INVALID', 'invalid ttlS');
    if (data != null && (typeof data !== 'string' || data.length > 256)) throw hostError('ERR_INVALID', 'invalid data');
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const payload = Buffer.from(JSON.stringify({ v: 1, p: manifest.id, u: user, s: scope, e: exp, d: data == null ? null : data })).toString('base64url');
    const base = opts.baseUrl === undefined ? 'https://gc.example.com' : opts.baseUrl;
    return { token: `${payload}.${peSign(payload)}`, url: base ? `${base}/plugin-public/${manifest.id}/${scope}` : null, expiresAt: exp * 1000 };
  };
  api['publicEndpoints.base'] = async () => {
    if (!peDecl()) throw hostError('ERR_PUBLIC_ENDPOINTS_DENIED', 'this plugin has no publicEndpoints permission');
    const base = opts.baseUrl === undefined ? 'https://gc.example.com' : opts.baseUrl;
    return { url: base ? `${base}/plugin-public/${manifest.id}/` : null };
  };
  const peVerify = (token, p) => {
    const m = /^([A-Za-z0-9_-]{16,960})\.([A-Za-z0-9_-]{43})$/.exec(String(token || ''));
    if (!m || peSign(m[1]) !== m[2]) return null;
    let t;
    try { t = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { return null; }
    if (!t || t.p !== manifest.id || !(Math.floor(Date.now() / 1000) < t.e)) return null;
    if (!(p === t.s || p.startsWith(t.s + '/'))) return null;
    return { user: t.u, scope: t.s, data: t.d, expiresAt: t.e * 1000 };
  };
  api['media.usage'] = async () => {
    needMedia();
    return { ...mediaUsage(), quota: mediaQuota, maxBytes: media.maxBytes, types: media.types, ...(gc193 ? { uploads: media.uploads, resumable: media.resumable, handOverMaxBytes: media.handOverMaxBytes } : {}),
      ...(gc204 ? { areas: media.areas === true } : {}) };
  };
  // GateControl ≥ 1.190.0: a file from the internet straight into the store (no owner, unclaimed)
  const mediaName = (v) => {
    const x = String(v == null ? '' : v).replace(/[\0-\x1f\x7f]/g, '').split(/[\\/]/).pop().trim().slice(0, 200);
    return x || null;
  };
  api['media.fetch'] = async ({ url, opts: o }) => {
    needMedia();
    const x = o && typeof o === 'object' ? o : {};
    if (!internetAllowed(net.internet, url)) throw hostError('ERR_NET_DENIED', `host not allowed: ${url}`);
    fetches.push({ url, opts: { ...x, media: true } });
    if (!opts.fetch) throw hostError('ERR_NET', 'no fetch handler in this test');
    const r = await opts.fetch(url, { method: 'GET', headers: x.headers || {}, binary: true });
    const status = Number(r && r.status != null ? r.status : 200);
    if (!(status >= 200 && status < 300)) throw Object.assign(hostError('ERR_HTTP', `status ${status}`), { status });
    const buf = Buffer.isBuffer(r.body) ? r.body : Buffer.from(String(r.body == null ? '' : r.body));
    const limit = Math.min(Number.isSafeInteger(x.maxBytes) && x.maxBytes > 0 ? x.maxBytes : media.maxBytes, media.maxBytes);
    if (buf.length > limit) throw hostError('ERR_MEDIA_TOO_LARGE', 'file too large');
    if (!buf.length) throw hostError('ERR_MEDIA_EMPTY', 'the response is empty');
    const ct = String((r.headers && (r.headers['content-type'] || r.headers['Content-Type'])) || '').split(';')[0].trim().toLowerCase();
    const type = typeof x.mime === 'string' && x.mime ? x.mime.trim().toLowerCase() : ct;
    if (!typeAllowed(media.types, type)) throw hostError('ERR_MEDIA_TYPE', `type not allowed: ${type}`);
    if (mediaUsage().bytes + buf.length > mediaQuota) throw hostError('ERR_MEDIA_QUOTA', 'quota exceeded');
    if (capacityRefusal()) throw hostError(capacityRefusal(), capacityRefusal());
    const id = require('node:crypto').randomBytes(16).toString('hex');
    const name = mediaName(x.name);
    mediaStore.set(id, { mime: type, bytes: buf.length, owner: null, data: Buffer.from(buf), claimed: false, createdAt: Date.now(), name });
    scanThrow(scanNew(id, 'fetch'));
    return { mediaId: id, mime: type, bytes: buf.length, name };
  };
  // ─── GateControl ≥ 1.204.0: media areas (src/services/plugins/mediaAreas.js) ───
  // Areas live on "this server" (no storage target): form 'blocks', nothing is ever pending. Paths are unique per
  // area; gc.media.move (a new path / area; ≥ 1.207.0 a version back to a path, a file off its path with path: null),
  // gc.media.version (keep as a version of its path). host.mediaScan(area, changes) plays a scan of a NAS target:
  // [{ type: 'added', path, data, mime } | { type: 'changed', path, data, mime, keep } | { type: 'removed', path }] →
  // journal (gc.media.areas.changes), then the hook mediaChanged({ area, seq, count }). host.mediaAreas is the store.
  // Room for new files (mediaAreas.capacityCheck): a plugin with media.areas gets no new file while the test says
  // host.mediaCapacity('server_full' | 'storage_unavailable') — like GateControl when this server is full (507) or a
  // storage target fails and the files waiting for it fill the cache (503). An upload answers that status and code,
  // gc.media.fetch the code itself (GateControl rethrows its MediaError), gc.mail (mock-mail.js: attachments, the copy
  // of a sent mail, compose) ERR_INVALID with the code as message, gc.media.copy ERR_MEDIA_QUOTA / ERR_BUSY.
  // A storage target that is gone (opt-in: opts.storageGone — GateControl with gc.media.restore): host.mediaGone(ids) — the
  // bytes of these files are not there (gc.media.info unavailable: true); gc.media.restore(id, from) puts them back from a
  // file of the same content; host.mediaLost(area) — the target is removed for good: those files go, journal `removed`
  // with `lost: true`, then the hook mediaChanged. host.asksLost: the plugin reads the journal with { lost: true }.
  const storageGone = opts.storageGone === true;
  let asksLost = false;
  let capacityCode = null;
  const capacityRefusal = () => (gc204 && media && media.areas === true && capacityCode) || null;
  const areaStore = new Map(); // area → { area, label, quota }
  const areaJournal = []; // { seq, area, type, mediaId, previous, path, at }
  let areaSeq = 0;
  const AREA_ERR = { invalid: 'ERR_INVALID', exists: 'ERR_CONFLICT', quota: 'ERR_MEDIA_QUOTA', limit: 'ERR_RATE_LIMIT' };
  const areaFail = (code, msg) => hostError(AREA_ERR[code] || 'ERR_INVALID', msg);
  const needAreas = () => { needMedia(); if (!media.areas) throw hostError('ERR_MEDIA_DENIED', 'plugin.json declares no media.areas'); };
  const cleanAreaPath = (v) => {
    if (v == null || v === '') return null;
    if (typeof v !== 'string' || v.length > 1024) throw areaFail('invalid', 'path too long');
    const segs = v.split('/').filter((x) => x !== '');
    if (!segs.length || segs.length > 64 || segs.some((x) => x === '.' || x === '..' || x.length > 255 || AREA_SEG_BAD_RE.test(x))) throw areaFail('invalid', 'invalid path');
    if (segs[0] === AREA_HIDDEN) throw areaFail('invalid', `paths below ${AREA_HIDDEN} are reserved`);
    return segs.join('/');
  };
  const areaUsage = (area) => { let bytes = 0; let count = 0; for (const m of mediaStore.values()) if (m.area === area) { bytes += m.bytes; count++; } return { bytes, count }; };
  const pathTaken = (area, p, exceptId) => [...mediaStore.entries()].some(([id, m]) => id !== exceptId && m.area === area && m.path === p);
  const areaInfo = (area) => {
    const a = areaStore.get(area);
    if (!a) return null;
    const u = areaUsage(area);
    // like GateControl: { id: null, kind: 'server' } for this server; a test may set a.target ({ id, kind: 'local'|'smb'|'webdav'|'s3', label })
    // and a.state ('ok' | 'pending' | 'moving' | 'unreachable', with a.error the storage error code)
    const target = a.target || { id: null, kind: 'server', label: null };
    const form = a.form || 'blocks';
    return { area, label: a.label, target, form, moving: null, bytes: u.bytes, count: u.count, quota: a.quota, quotaDefault: a.quota,
      pending: { count: 0, bytes: 0 }, state: a.state || 'ok', error: a.error || null, encrypted: form === 'blocks', free: null, scan: null, sealed: !!a.sealed };
  };
  const areaQuotaFull = (area, add) => { const a = areaStore.get(area); return a.quota != null && areaUsage(area).bytes + add > a.quota; };
  if (gc204) {
    api['media.areas.ensure'] = async ({ area, opts: o }) => {
      needAreas();
      if (typeof area !== 'string' || !AREA_RE.test(area)) throw areaFail('invalid', 'area: 1 … 64 of a-z 0-9 _ -');
      const x = o && typeof o === 'object' ? o : {};
      const label = x.label == null ? '' : String(x.label).replace(/[\u0000-\u001f]/g, '').trim();
      if (label.length > 80) throw areaFail('invalid', 'label too long');
      if (x.quota != null && (!Number.isSafeInteger(x.quota) || x.quota < 1024 * 1024 || x.quota > MEDIA_QUOTA_MAX_AREAS)) throw areaFail('invalid', 'quota must be 1 MB … 1 PB in bytes');
      if (!areaStore.has(area) && areaStore.size >= 1000) throw areaFail('limit', 'at most 1000 areas');
      if (x.sealed != null && typeof x.sealed !== 'boolean') throw areaFail('invalid', 'sealed: a boolean');
      // GateControl after 1.276.0 (sealed: the files are never readable on a target); an older one ignores the key
      const had = areaStore.get(area);
      areaStore.set(area, { ...(had || {}), area, label: label || area, quota: x.quota == null ? null : x.quota, sealed: x.sealed === true || !!(had && had.sealed && x.sealed === undefined) });
      return areaInfo(area);
    };
    api['media.areas.info'] = async ({ area }) => { needAreas(); return areaInfo(String(area || '')); };
    api['media.areas.list'] = async () => { needAreas(); return [...areaStore.keys()].map(areaInfo); };
    api['media.areas.remove'] = async ({ area }) => {
      needAreas();
      const a = String(area || '');
      if (!areaStore.has(a)) return false;
      if (areaUsage(a).count) throw areaFail('invalid', 'the area still has files');
      areaStore.delete(a);
      return true;
    };
    api['media.areas.scan'] = async ({ area }) => {
      needAreas();
      if (!areaStore.has(String(area || ''))) throw areaFail('invalid', 'unknown area');
      return { files: areaUsage(String(area)).count, added: 0, changed: 0, removed: 0, waiting: 0, conflicts: 0 };
    };
    api['media.areas.changes'] = async ({ area, opts: o }) => {
      needAreas();
      const a = String(area || '');
      if (!areaStore.has(a)) throw areaFail('invalid', 'unknown area');
      const x = o && typeof o === 'object' ? o : {};
      if (x.lost === true) asksLost = true;
      const since = Number.isSafeInteger(x.since) && x.since >= 0 ? x.since : 0;
      const n = Number.isSafeInteger(x.limit) && x.limit > 0 ? Math.min(x.limit, 1000) : 500;
      const list = areaJournal.filter((c) => c.area === a && c.seq > since);
      const page = list.slice(0, n).map((c) => ({ seq: c.seq, type: c.type, mediaId: c.mediaId, previous: c.previous, path: c.path, at: c.at, ...(c.lost ? { lost: true } : {}) }));
      return { changes: page, next: page.length ? page[page.length - 1].seq : since, more: list.length > n };
    };
    api['media.move'] = async ({ id: rawId, opts: o }) => {
      needAreas();
      const id = mediaIdOf({ id: rawId });
      if (o == null || typeof o !== 'object' || Array.isArray(o)) throw hostError('ERR_INVALID', 'invalid options');
      const m = mediaStore.get(id);
      if (!m) throw hostError('ERR_INVALID', 'unknown media id');
      if (m.area == null) throw areaFail('invalid', 'the file is in no area — gc.media.claim() it into one');
      const restore = m.versionOf != null;
      if (restore && !hostAtLeast('1.207.0')) throw areaFail('invalid', 'a version does not move');
      if (restore && (o.path == null || o.path === '')) throw areaFail('invalid', 'a version moves only to a path (restore)');
      const area = o.area == null ? m.area : String(o.area);
      if (!areaStore.has(area)) throw areaFail('invalid', 'unknown area');
      const p = Object.prototype.hasOwnProperty.call(o, 'path') ? cleanAreaPath(o.path) : m.path;
      if (p != null && pathTaken(area, p, id)) throw areaFail('exists', 'another file has this path');
      if (area !== m.area && areaQuotaFull(area, m.bytes)) throw areaFail('quota', 'the area is full');
      m.area = area;
      m.path = p;
      if (restore) { m.versionOf = null; m.versionAt = null; }
      return mediaInfo(id);
    };
    api['media.restore'] = async ({ id: rawId, from }) => {
      needAreas();
      const m = mediaStore.get(mediaIdOf({ id: rawId }));
      const src = mediaStore.get(mediaIdOf({ id: from }));
      if (!m || !src || m === src) throw areaFail('invalid', 'unknown media id');
      if (!m.gone || m.bytes !== src.bytes || !m.data.equals(src.data)) throw areaFail('exists', 'other content, or the file is there');
      m.gone = false;
      return mediaInfo(rawId);
    };
    api['media.version'] = async ({ id: rawId }) => {
      needAreas();
      const id = mediaIdOf({ id: rawId });
      const m = mediaStore.get(id);
      if (!m) throw hostError('ERR_INVALID', 'unknown media id');
      if (m.area == null || m.path == null) throw areaFail('invalid', 'only a file with an area and a path has versions');
      m.versionOf = m.path;
      m.versionAt = new Date().toISOString();
      m.path = null;
      return mediaInfo(id);
    };
  }

  api['media.url'] = async (args) => {
    needMedia();
    const id = mediaIdOf(args);
    if (!mediaStore.has(id)) throw hostError('ERR_INVALID', 'unknown media id');
    const user = args.user == null ? null : args.user;
    if (!(user === null || (Number.isSafeInteger(user) && user > 0))) throw hostError('ERR_INVALID', 'invalid user id');
    const ttl = args.ttlS == null ? 3600 : args.ttlS;
    if (!(Number.isSafeInteger(ttl) && ttl >= 60 && ttl <= 86400)) throw hostError('ERR_INVALID', 'ttlS must be 60…86400');
    const exp = Math.ceil((Math.floor((args.now || Date.now()) / 1000) + ttl) / 300) * 300;
    const uid = user == null ? 0 : user;
    // GateControl ≥ 1.210.0: a token of the preview only (gc.media.previews { previewOnly })
    return `/plugin-media/${id}.${exp}.${uid}.${urlSig(id, exp, uid, args.previewOnly ? '-preview' : '')}`;
  };

  // ─── GateControl ≥ 1.208.0: media previews (src/services/plugins/mediaPreviews.js) ───
  const PREVIEW_RENDER = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
  const previewsOn = () => gc208 && !!media && media.previews === true;
  const previewRenderable = (m) => PREVIEW_RENDER.has(m.mime) && m.bytes <= 64 * 1024 * 1024;
  const previewState = (m) => {
    if (!m || !previewsOn()) return null;
    if (m.preview === 'client') return { ready: true, source: 'client' };
    if (m.preview === 'none' || !previewRenderable(m)) return null;
    return { ready: m.preview === 'server', source: 'server' };
  };
  if (gc208) {
    api['media.previews'] = async (args) => {
      needMedia();
      if (!media.previews) throw hostError('ERR_MEDIA_DENIED', 'plugin.json declares no media.previews');
      const ids = args && args.ids;
      if (!Array.isArray(ids) || ids.length > 1000 || !ids.every((id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id))) throw hostError('ERR_INVALID', 'ids must be up to 1000 media ids');
      const only = gc210 && args.previewOnly === true;
      if (gc210 && args.previewOnly != null && typeof args.previewOnly !== 'boolean') throw hostError('ERR_INVALID', 'previewOnly must be a boolean');
      const out = {};
      for (const id of ids) {
        const st = previewState(mediaStore.get(id));
        out[id] = st ? { ...st, ...(only ? { previewOnly: true } : {}), url: `${await api['media.url']({ id, user: args.user, ttlS: args.ttlS, previewOnly: only })}/preview`, appUrl: `/api/v1/client/plugins/${manifest.id}/media/${id}/preview` } : null;
      }
      return out;
    };
  }

  // ─── GateControl ≥ 1.193.0: devices, hand-over, target upload, public links ───

  const enabledUser = (v) => {
    const uid = v && typeof v === 'object' ? v.id : v;
    const u = Number.isSafeInteger(uid) && uid > 0 ? allUsers.find((x) => x.id === uid) : null;
    return u && !u.disabled ? u : null;
  };
  /** opts.devices as the host lists them (read on every call: a test may change the array). */
  const deviceList = () => (Array.isArray(opts.devices) ? opts.devices : []).map((d) => {
    // null: an app token that never said its platform (a gateway, a script) — GateControl lists it with platform null
    const platform = d.platform === null ? null : (DEVICE_PLATFORMS.has(d.platform) ? d.platform : 'android');
    return {
      id: String(d.id), userId: d.userId, name: d.name == null ? String(d.id) : String(d.name), platform,
      clientType: d.clientType || platform || null, appVersion: d.appVersion == null ? null : String(d.appVersion),
      online: d.online === true, lastSeen: d.lastSeen == null ? null : d.lastSeen, via: d.via == null ? null : d.via,
    };
  });
  api['devices.list'] = async (args) => {
    if (perms.devices !== true) throw hostError('ERR_DEVICES_DENIED', 'this plugin has no devices permission');
    const u = enabledUser(args && args.userId);
    if (!u) throw hostError('ERR_INVALID', 'invalid user id');
    return deviceList().filter((d) => d.userId === u.id).map(({ userId, ...rest }) => rest);
  };

  /** This plugin as the target of another plugin's hand-over (its media declaration, types, size and quota). */
  function receiveHandOver({ mime, bytes, data, owner, name, scan }) {
    if (!media) throw hostError('ERR_MEDIA_DENIED', 'the target plugin declares no media');
    if (!typeAllowed(media.types, mime)) throw hostError('ERR_MEDIA_TYPE', `type not allowed by the target: ${mime}`);
    if (bytes > media.handOverMaxBytes) throw hostError('ERR_MEDIA_TOO_LARGE', 'file too large for the target (media.handOverMaxBytes)');
    if (mediaUsage().bytes + bytes > mediaQuota) throw hostError('ERR_MEDIA_QUOTA', 'the target plugin\'s quota is exceeded');
    const id = require('node:crypto').randomBytes(16).toString('hex');
    mediaStore.set(id, { mime, bytes, owner: owner == null ? null : owner, data: Buffer.from(data), claimed: false, createdAt: Date.now(), name: name || null,
      ...(scan ? { scan: { ...scan } } : {}) });
    return { mediaId: id, mime, bytes, name: name || null };
  }
  api['media.handOver'] = async (args) => {
    needMedia();
    const id = mediaIdOf(args);
    const to = args && args.toPlugin;
    if (typeof to !== 'string' || to.length < 2 || to.length > 64 || !PLUGIN_ID_RE.test(to) || to === manifest.id) throw hostError('ERR_INVALID', 'invalid toPlugin');
    if (!(perms.services || []).some((x) => SERVICE_REF_RE.exec(x)[1] === to)) throw hostError('ERR_SERVICES_DENIED', 'no service of that plugin in permissions.services');
    const p = providers.find((x) => x.plugin === to);
    if (!p) throw hostError('ERR_SERVICE_UNAVAILABLE', 'the target plugin is not available');
    const u = enabledUser(args.user);
    if (!u) throw hostError('ERR_INVALID', 'invalid user');
    const m = mediaStore.get(id);
    if (!m) throw hostError('ERR_INVALID', 'unknown media id');
    // the virus scan: a file it holds back goes nowhere; the copy keeps the state of the source
    needServable(m);
    let out;
    if (linkedHost(p)) out = linkedHost(p)._receiveHandOver({ mime: m.mime, bytes: m.bytes, data: m.data, owner: u.id, name: m.name, scan: m.scan });
    else {
      // a fake provider: its declared media, the files land in p.received
      const decl = p.media ? mediaDecl(p.media, true, true) : null;
      if (!decl) throw hostError('ERR_MEDIA_DENIED', 'the target plugin declares no media');
      if (!typeAllowed(decl.types, m.mime)) throw hostError('ERR_MEDIA_TYPE', `type not allowed by the target: ${m.mime}`);
      if (m.bytes > decl.handOverMaxBytes) throw hostError('ERR_MEDIA_TOO_LARGE', 'file too large for the target');
      p.received = p.received || [];
      if (p.received.reduce((s, x) => s + x.bytes, 0) + m.bytes > decl.quotaDefault) throw hostError('ERR_MEDIA_QUOTA', 'the target plugin\'s quota is exceeded');
      out = { mediaId: require('node:crypto').randomBytes(16).toString('hex'), mime: m.mime, bytes: m.bytes, name: m.name || null };
      p.received.push({ mediaId: out.mediaId, mime: m.mime, bytes: m.bytes, owner: u.id, data: Buffer.from(m.data), ...(m.scan ? { scan: { ...m.scan } } : {}) });
    }
    handOvers.push({ to, from: id, mediaId: out.mediaId, user: u.id, mime: m.mime, bytes: m.bytes });
    return { mediaId: out.mediaId, mime: out.mime, bytes: out.bytes, name: out.name };
  };

  api['target.upload'] = async ({ target, index, path: p, opts: o }) => {
    const { t } = declaredTarget(target);
    if (!t.protocols.includes('http')) throw hostError('ERR_NET_DENIED', `target ${target} has no http protocol`);
    const a = pickAssigned(target, index);
    const x = o && typeof o === 'object' ? o : {};
    const form = x.form;
    if (!form || typeof form !== 'object' || Array.isArray(form) || !form.file || typeof form.file !== 'object') throw hostError('ERR_INVALID', 'form.file required');
    const fields = {};
    if (form.fields != null) {
      if (typeof form.fields !== 'object' || Array.isArray(form.fields) || Object.keys(form.fields).length > 50) throw hostError('ERR_INVALID', 'invalid form.fields');
      for (const [k, v] of Object.entries(form.fields)) {
        if (!/^[A-Za-z0-9_.-]{1,64}$/.test(k) || !['string', 'number', 'boolean'].includes(typeof v)) throw hostError('ERR_INVALID', 'invalid form field ' + k);
        fields[k] = String(v);
      }
    }
    const f = form.file;
    if (typeof f.field !== 'string' || !/^[A-Za-z0-9_.-]{1,64}$/.test(f.field)) throw hostError('ERR_INVALID', 'invalid form.file.field');
    if (f.name != null && (typeof f.name !== 'string' || !f.name.trim() || f.name.length > 255 || /[\0-\x1f\x7f/\\]/.test(f.name))) throw hostError('ERR_INVALID', 'invalid form.file.name');
    if (f.mime != null && (typeof f.mime !== 'string' || !MEDIA_MIME_RE.test(f.mime.toLowerCase()))) throw hostError('ERR_INVALID', 'invalid form.file.mime');
    if (x.method != null && x.method !== 'POST' && x.method !== 'PUT') throw hostError('ERR_INVALID', "method must be 'POST' or 'PUT'");
    if (x.timeoutMs != null && !(Number.isSafeInteger(x.timeoutMs) && x.timeoutMs >= 1000 && x.timeoutMs <= UPLOAD_TIMEOUT_MAX)) throw hostError('ERR_INVALID', 'timeoutMs must be 1000…1800000');
    let m;
    if (x.mediaFrom != null) {
      const mf = x.mediaFrom;
      const src = mf && typeof mf === 'object' ? providers.find((q) => q.plugin === mf.plugin && linkedHost(q)) : null;
      if (!src) throw hostError('ERR_INVALID', 'invalid mediaFrom');
      // only a file the source plugin could hand over to this one: it lists one of this plugin's services
      if (!((src.host.manifest.permissions || {}).services || []).some((x) => SERVICE_REF_RE.exec(x)[1] === manifest.id)) throw hostError('ERR_SERVICES_DENIED', 'the source plugin lists none of this plugin\'s services');
      m = typeof mf.mediaId === 'string' ? src.host.media.get(mf.mediaId) : null;
    } else {
      needMedia();
      m = typeof f.mediaId === 'string' && /^[0-9a-f]{32}$/.test(f.mediaId) ? mediaStore.get(f.mediaId) : null;
    }
    if (!m) throw hostError('ERR_INVALID', 'unknown media id');
    needServable(m);
    const rec = {
      target, index: Number(index) || 0, method: x.method || 'POST', path: p, query: x.query || null, headers: x.headers || {}, fields,
      file: { field: f.field, name: f.name || m.name || 'file', mime: f.mime ? f.mime.toLowerCase() : m.mime, bytes: m.bytes }, timeoutMs: x.timeoutMs == null ? 600000 : x.timeoutMs,
    };
    uploads.push(rec);
    if (!a.upload) throw hostError('ERR_NET', 'no upload handler for this target');
    const r = await a.upload(p, { method: rec.method, query: rec.query, headers: rec.headers, fields, file: { ...rec.file, data: Buffer.from(m.data) } });
    const out = { status: 200, headers: {}, redirects: [], ...r };
    if (typeof out.body === 'string' && Buffer.byteLength(out.body, 'utf8') > TARGET_ANSWER_MAX) throw hostError('ERR_NET', 'answer too large');
    return out;
  };

  const needLinks = (off = false) => {
    if (perms.publicLinks !== true || (!publicLinksOn && !off)) throw hostError('ERR_PUBLIC_LINKS_DISABLED', 'public links are off for this plugin');
  };
  const publicBase = () => (opts.publicUrl === undefined ? 'https://gc.example.com' : opts.publicUrl);
  /** A link's state as GateControl derives it. */
  function linkState(l, now = Date.now()) {
    if (l.revoked) return 'revoked';
    if (l.locked) return 'locked';
    if (l.files.some((f) => !mediaStore.has(f.mediaId))) return 'gone';
    if (l.kind && l.kind !== 'files' && !areaStore.has(l.area)) return 'gone';
    if (l.expiresAt != null && now >= l.expiresAt) return 'expired';
    if (l.maxDownloads != null && l.files.every((f) => f.downloads >= l.maxDownloads)) return 'used';
    return 'active';
  }
  const linkView = (l) => {
    const state = linkState(l);
    return {
      token: l.token, url: l.url, title: l.title, note: l.note, ownerUserId: l.ownerUserId, createdAt: new Date(l.createdAt).toISOString(),
      expiresAt: l.expiresAt, maxDownloads: l.maxDownloads, pin: !!l.pin, pinFailures: l.pinFailures, state, active: state === 'active',
      revoked: l.revoked, locked: l.locked, expired: state === 'expired', downloads: l.files.reduce((n, f) => n + f.downloads, 0),
      files: l.files.map((f) => ({ id: f.id, mediaId: f.mediaId, name: f.name, mime: f.mime, bytes: f.bytes, downloads: f.downloads, lastDownloadAt: f.lastDownloadAt })),
      ...(gc205 ? { kind: l.kind, mode: l.mode, opens: l.opens } : {}),
      ...(gc205 && l.kind !== 'files' ? { area: l.area, path: l.path } : {}),
      ...(gc205 && l.kind === 'upload' ? { upload: { ...l.upload, files: l.uploads.length, bytes: l.uploads.reduce((n, u) => n + u.bytes, 0) } } : {}),
    };
  };
  api['publicLinks.create'] = async (args) => {
    needLinks();
    const x = args && typeof args === 'object' ? args : {};
    const owner = enabledUser(x.ownerUserId);
    if (!owner) throw hostError('ERR_INVALID', 'invalid ownerUserId');
    const txt = (v, max, what) => {
      if (v == null) return null;
      if (typeof v !== 'string' || v.length > max) throw hostError('ERR_INVALID', `invalid ${what}`);
      return v.replace(/[\0-\x09\x0b-\x1f\x7f]/g, ' ').trim() || null;
    };
    const title = txt(x.title, 120, 'title');
    const note = txt(x.note, 500, 'note');
    // GateControl ≥ 1.205.0: folder and upload links, view only, no end
    const kind = gc205 && x.kind != null ? x.kind : 'files';
    const mode = gc205 && x.mode != null ? x.mode : 'download';
    if (!['files', 'folder', 'upload'].includes(kind)) throw hostError('ERR_INVALID', 'kind: files, folder, upload');
    if (!['view', 'download'].includes(mode)) throw hostError('ERR_INVALID', 'mode: view, download');
    let folder = null;
    let upload = null;
    if (kind !== 'files') {
      if (x.files != null) throw hostError('ERR_INVALID', 'files belong to kind "files"');
      if (!media || !media.areas) throw hostError('ERR_INVALID', 'folder and upload links need media.areas in plugin.json');
      if (typeof x.area !== 'string' || !areaStore.has(x.area)) throw hostError('ERR_INVALID', 'unknown area');
      let fp;
      try { fp = cleanAreaPath(x.path == null ? null : String(x.path)); } catch { throw hostError('ERR_INVALID', 'invalid path'); }
      folder = { area: x.area, path: fp || '' };
      if (kind === 'upload') {
        if (media.uploads === false) throw hostError('ERR_INVALID', 'the plugin takes no uploads (media.uploads false)');
        const maxFiles = x.maxFiles == null ? 500 : x.maxFiles;
        const maxBytes = x.maxBytes == null ? 5 * 1024 ** 3 : x.maxBytes;
        if (!Number.isSafeInteger(maxFiles) || maxFiles < 1 || maxFiles > 10000) throw hostError('ERR_INVALID', 'maxFiles must be 1 … 10000');
        if (!Number.isSafeInteger(maxBytes) || maxBytes < 1024 * 1024 || maxBytes > 1024 ** 4) throw hostError('ERR_INVALID', 'maxBytes must be 1 MB … 1 TB');
        if (x.types != null && !(Array.isArray(x.types) && x.types.length <= 32 && x.types.every((t) => typeof t === 'string' && /^(?:\.[a-z0-9]{1,10}|[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/(?:\*|[a-z0-9][a-z0-9!#$&^_.+-]{0,126}))$/.test(t)))) throw hostError('ERR_INVALID', 'invalid types');
        upload = { maxFiles, maxBytes, types: x.types && x.types.length ? x.types.slice() : null };
      }
    }
    const filesMax = gc215 ? LINK_FILES_MAX_215 : LINK_FILES_MAX;
    if (kind === 'files' && (!Array.isArray(x.files) || !x.files.length || x.files.length > filesMax)) throw hostError('ERR_INVALID', `files must be 1…${filesMax}`);
    const files = kind !== 'files' ? [] : x.files.map((f, i) => {
      const m = f && typeof f.mediaId === 'string' ? mediaStore.get(f.mediaId) : null;
      if (!m) throw hostError('ERR_INVALID', 'unknown media id');
      if (!m.claimed) throw hostError('ERR_INVALID', 'the media of a link must be claimed');
      if (f.name != null && (typeof f.name !== 'string' || !f.name.trim() || f.name.length > 200)) throw hostError('ERR_INVALID', 'invalid file name');
      // GateControl ≥ 1.215.0: a folder of the entry in the ZIP and the page
      let fp = null;
      if (f.path != null && f.path !== '') {
        if (!gc215 || typeof f.path !== 'string' || f.path.length > 1024 || /^\//.test(f.path) || f.path.split('/').some((x) => !x || x === '.' || x === '..') || /[\0-\x1f\\]/.test(f.path)) throw hostError('ERR_INVALID', 'invalid file path');
        fp = f.path;
      }
      return { id: String(i + 1), mediaId: f.mediaId, name: f.name != null ? f.name.trim() : (m.name || 'file'), ...(fp ? { path: fp } : {}), mime: m.mime, bytes: m.bytes, downloads: 0, lastDownloadAt: null };
    });
    const now = Date.now();
    const noExpiry = gc205 && x.expiresAt === null;
    if (noExpiry && !publicLinksUnlimited) throw hostError('ERR_INVALID', 'links without an end are not allowed by an administrator for this plugin');
    if (!noExpiry && (!Number.isSafeInteger(x.expiresAt) || x.expiresAt < now + 60000 || x.expiresAt > now + LINK_TTL_MAX)) throw hostError('ERR_INVALID', 'expiresAt must be 1 minute … 30 days ahead');
    if (x.maxDownloads != null && !(kind === 'files' && Number.isSafeInteger(x.maxDownloads) && x.maxDownloads >= 1 && x.maxDownloads <= 1000)) throw hostError('ERR_INVALID', 'invalid maxDownloads');
    if (x.pin != null && !(typeof x.pin === 'string' && /^\d{4,8}$/.test(x.pin))) throw hostError('ERR_INVALID', 'pin must be 4–8 digits');
    const base = publicBase();
    if (!base) throw hostError('ERR_NO_PUBLIC_URL', 'no public https server URL configured (GC_BASE_URL)');
    const token = require('node:crypto').randomBytes(18).toString('base64url');
    const url = `${new URL(String(base)).origin}/s/${token}`;
    publicLinks.set(token, {
      token, url, title, note, files, expiresAt: noExpiry ? null : x.expiresAt, maxDownloads: x.maxDownloads == null ? null : x.maxDownloads,
      pin: x.pin == null ? null : x.pin, pinFailures: 0, locked: false, revoked: false, ownerUserId: owner.id, createdAt: now, expiredSent: false,
      kind, mode: kind === 'upload' ? 'download' : mode, area: folder ? folder.area : null, path: folder ? folder.path : null, upload, uploads: [], log: [], opens: 0,
    });
    return { token, url, expiresAt: noExpiry ? null : x.expiresAt };
  };
  // GateControl ≥ 1.205.0: the log and what came in through an upload link
  api['publicLinks.events'] = async (args) => {
    needLinks();
    const a = args && typeof args === 'object' ? args : {};
    const l = typeof a.token === 'string' ? publicLinks.get(a.token) : null;
    if (!l) return null;
    const limit = a.limit == null ? 100 : a.limit;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw hostError('ERR_INVALID', 'limit must be 1 … 500');
    const rows = l.log.slice().reverse().filter((e) => a.before == null || e.id < a.before);
    return rows.slice(0, limit);
  };
  api['publicLinks.uploads'] = async (args) => {
    needLinks();
    const l = args && typeof args.token === 'string' ? publicLinks.get(args.token) : null;
    if (!l) return null;
    return l.uploads.map((u) => ({ ...u }));
  };
  api['publicLinks.list'] = async (args) => {
    needLinks();
    const owner = args && args.ownerUserId != null ? args.ownerUserId : null;
    return [...publicLinks.values()].filter((l) => owner == null || l.ownerUserId === owner).sort((a, b) => b.createdAt - a.createdAt).map(linkView);
  };
  api['publicLinks.get'] = async (args) => {
    needLinks();
    const l = args && typeof args.token === 'string' ? publicLinks.get(args.token) : null;
    return l ? linkView(l) : null;
  };
  api['publicLinks.revoke'] = async (args) => {
    // (GateControl ends a link also while the administrator has links switched off)
    needLinks(true);
    const l = args && typeof args.token === 'string' ? publicLinks.get(args.token) : null;
    if (!l || linkState(l) !== 'active') { if (l) l.revoked = true; return false; }
    l.revoked = true;
    return true;
  };

  // gc.events.emit (events.js)
  api['events.emit'] = async (args) => {
    if (perms.events !== true) throw hostError('ERR_EVENTS_DENIED', 'this plugin has no events permission');
    const a = args && typeof args === 'object' ? args : {};
    if (!Array.isArray(a.users) || !a.users.length || a.users.length > 500 || !a.users.every((u) => Number.isSafeInteger(u) && u > 0)) throw hostError('ERR_INVALID', 'users must be 1…500 user ids');
    if (typeof a.type !== 'string' || !EVENT_TYPE_RE.test(a.type)) throw hostError('ERR_INVALID', 'invalid type');
    const data = boundedJson(a.data, 4096, 'ERR_INVALID', 'data');
    const now = Date.now();
    while (eventAt.length && now - eventAt[0] >= 60000) eventAt.shift();
    if (eventAt.length >= EVENTS_PER_MINUTE) throw hostError('ERR_RATE_LIMIT', 'too many events (600 per minute)');
    eventAt.push(now);
    const users2 = [...new Set(a.users)];
    events.push({ users: users2, type: a.type, data });
    const delivered = users2.reduce((sum, u) => sum + (typeof opts.connected === 'function' ? Number(opts.connected(u)) || 0 : 1), 0);
    return { delivered };
  };

  // gc.services.call (hostApi.js servicesCall)
  api['services.call'] = async (args) => {
    const a = args && typeof args === 'object' ? args : {};
    if (typeof a.plugin !== 'string' || a.plugin.length < 2 || a.plugin.length > 64 || !PLUGIN_ID_RE.test(a.plugin)) throw hostError('ERR_INVALID', 'invalid plugin id');
    if (typeof a.service !== 'string' || !SERVICE_NAME_RE.test(a.service)) throw hostError('ERR_INVALID', 'invalid service name');
    if (!(perms.services || []).includes(`${a.plugin}:${a.service}`)) throw hostError('ERR_SERVICES_DENIED', 'service not listed in permissions.services');
    if (a.plugin === manifest.id) throw hostError('ERR_INVALID', 'a plugin cannot call its own services');
    let user = null;
    if (a.userId != null) {
      if (!Number.isSafeInteger(a.userId) || a.userId <= 0) throw hostError('ERR_INVALID', 'invalid user id');
      const u = allUsers.find((x) => x.id === a.userId);
      if (!u || u.disabled) throw hostError('ERR_INVALID', 'unknown or disabled user');
      user = { id: u.id, name: u.name, role: u.role };
    }
    // GateControl ≥ 1.180.0: a payload may be up to 512 KB (the answer stays ≤ 16 KB)
    const payload = boundedJson(a.payload, hostAtLeast('1.180.0') ? SERVICE_PAYLOAD_MAX_180 : SERVICE_JSON_MAX, 'ERR_INVALID', 'payload');
    const p = providers.find((x) => x.plugin === a.plugin);
    const offered = p ? (Array.isArray(p.provides) ? p.provides : Object.keys(p.provides || {})) : [];
    if (!p || !offered.includes(a.service) || typeof p.service !== 'function') throw hostError('ERR_SERVICE_UNAVAILABLE', 'the providing plugin or service is not available');
    const now = Date.now();
    // GateControl ≥ 1.216.0: the provider's maxPerHour for this service (per caller) instead of the 60 per hour
    const lh = linkedHost(p);
    const def = lh ? ((lh.manifest.services || {}).provides || {})[a.service] : (p.provides && typeof p.provides === 'object' && !Array.isArray(p.provides) ? p.provides[a.service] : null);
    const mph = gc216 && def && Number.isInteger(def.maxPerHour) ? def.maxPerHour : null;
    if (mph) {
      const list = serviceAtBy.get(a.service) || [];
      serviceAtBy.set(a.service, list);
      if (recentAt(list, now).length >= mph) throw hostError('ERR_RATE_LIMIT', `too many calls of ${a.service} (${mph} per hour)`);
      list.push(now);
    } else {
      if (recentAt(serviceAt, now).length >= SERVICES_PER_HOUR) throw hostError('ERR_RATE_LIMIT', `too many service calls (${SERVICES_PER_HOUR} per hour)`);
      serviceAt.push(now);
    }
    let result;
    try {
      result = wire(await p.service(wire({ name: a.service, caller: manifest.id, user, payload })));
    } catch (e) {
      serviceCalls.push({ plugin: a.plugin, service: a.service, userId: user ? user.id : null, payload, ok: false });
      throw hostError('ERR_SERVICE_FAILED', String((e && e.message) || 'service failed').slice(0, 200));
    }
    let out;
    try { out = boundedJson(result === undefined ? null : result, SERVICE_JSON_MAX, 'ERR_SERVICE_FAILED', 'result'); } catch (e) {
      serviceCalls.push({ plugin: a.plugin, service: a.service, userId: user ? user.id : null, payload, ok: false });
      throw e;
    }
    serviceCalls.push({ plugin: a.plugin, service: a.service, userId: user ? user.id : null, payload, ok: true });
    return out;
  };

  // gc.services.available (GateControl ≥ 1.178.0, hostApi.js servicesAvailable)
  api['services.available'] = async (args) => {
    if (!hostAtLeast('1.178.0')) throw hostError('ERR_UNKNOWN_API', 'services.available needs GateControl 1.178.0 (test)');
    const a = args && typeof args === 'object' ? args : {};
    if (typeof a.plugin !== 'string' || a.plugin.length < 2 || a.plugin.length > 64 || !PLUGIN_ID_RE.test(a.plugin)) throw hostError('ERR_INVALID', 'invalid plugin id');
    if (typeof a.service !== 'string' || !SERVICE_NAME_RE.test(a.service)) throw hostError('ERR_INVALID', 'invalid service name');
    if (a.plugin === manifest.id || !(perms.services || []).includes(`${a.plugin}:${a.service}`)) return false;
    const p = providers.find((x) => x.plugin === a.plugin);
    const offered = p ? (Array.isArray(p.provides) ? p.provides : Object.keys(p.provides || {})) : [];
    return !!p && offered.includes(a.service) && typeof p.service === 'function';
  };

  // gc.actions.* (GateControl ≥ 1.166.0, hostApi.js actionsList / actionsRun; 1.180.0: actionId, interactive,
  // { ok, result, code } answers, 60 runs per minute)
  const actionsOn = perms.actions === true || !!(perms.actions && typeof perms.actions === 'object');
  const actionsInteractive = !!(perms.actions && typeof perms.actions === 'object' && perms.actions.interactive === true);
  const automationViewer = (args) => {
    if (!actionsOn) throw hostError('ERR_ACTIONS_DENIED', 'this plugin has no actions permission');
    if (args && args.interactive != null && args.interactive !== false) {
      if (args.interactive !== true) throw hostError('ERR_INVALID', 'interactive must be a boolean');
      if (!actionsInteractive) throw hostError('ERR_ACTIONS_DENIED', 'this plugin may not run actions interactively (permissions.actions { interactive: true })');
    }
    const userId = args && args.userId;
    if (!Number.isSafeInteger(userId) || userId <= 0) throw hostError('ERR_INVALID', 'invalid user id');
    const lang = args.lang;
    if (!(lang == null || lang === 'de' || lang === 'en')) throw hostError('ERR_INVALID', "lang must be 'de' or 'en'");
    const u = allUsers.find((x) => x.id === userId);
    if (!u || u.disabled) throw hostError('ERR_INVALID', 'unknown or disabled user');
    if (args.interactive === true) return { user: { id: u.id, name: u.name, role: u.role, portal: true, loggedIn: true, automation: false, interactive: true, via: manifest.id }, lang: lang || 'de' };
    return { user: { id: u.id, name: u.name, role: u.role, portal: true, loggedIn: true, automation: true, via: manifest.id }, lang: lang || 'de' };
  };
  const listOf = async (p, viewer, lang) => checkQuickActions(wire(typeof p.quickActions === 'function' ? await p.quickActions(wire(viewer), lang) : (p.actions || [])), gc3171);
  api['actions.list'] = async (args) => {
    const { user, lang } = automationViewer(args);
    const out = [];
    for (const p of actionPlugins) {
      let list;
      try { list = await listOf(p, user, lang); } catch { continue; }
      for (const a of list) {
        const item = {
          plugin: p.plugin, pluginName: p.pluginName || p.plugin, id: a.id, title: a.title, subtitle: a.subtitle, icon: a.icon, kind: a.kind, state: a.state,
          verbs: a.verbs, targets: a.targets, device: a.device,
        };
        // GateControl ≥ 1.180.0 (opt-in): actionId '<plugin>/<id>', label (= title), needsConfirm, confirmWhen
        if (hostAtLeast('1.180.0')) Object.assign(item, { actionId: `${p.plugin}/${a.id}`, label: a.title, needsConfirm: a.confirm === true || (a.kind === 'toggle' && a.confirmWhen != null && (a.state == null || a.state !== a.confirmWhen)), confirmWhen: a.confirmWhen == null ? null : a.confirmWhen });
        out.push(item);
      }
    }
    return out;
  };
  api['actions.run'] = async (args) => {
    if (!actionsOn) throw hostError('ERR_ACTIONS_DENIED', 'this plugin has no actions permission');
    let target = args && args.plugin;
    let actionId = args && args.id;
    if (hostAtLeast('1.180.0') && args && args.actionId != null) {
      if (args.plugin != null || args.id != null) throw hostError('ERR_INVALID', 'actionId or plugin + id, not both');
      const ref = String(args.actionId);
      const slash = ref.indexOf('/');
      if (slash <= 0) throw hostError('ERR_INVALID', "actionId must be '<plugin>/<id>'");
      target = ref.slice(0, slash);
      actionId = ref.slice(slash + 1);
    }
    if (typeof target !== 'string' || target.length < 2 || target.length > 64 || !PLUGIN_ID_RE.test(target)) throw hostError('ERR_INVALID', 'invalid plugin id');
    if (target === manifest.id) throw hostError('ERR_INVALID', 'a plugin cannot run its own quick actions');
    if (typeof actionId !== 'string' || !QA_ID_RE.test(actionId)) throw hostError('ERR_INVALID', 'invalid action id');
    const { user, lang } = automationViewer(args);
    const now = Date.now();
    const win = hostAtLeast('1.180.0') ? 60000 : 3600000;
    while (actionRunAt.length && now - actionRunAt[0] >= win) actionRunAt.shift();
    if (actionRunAt.length >= ACTIONS_PER_HOUR) throw hostError('ERR_RATE_LIMIT', `too many quick action runs (60 per ${win === 60000 ? 'minute' : 'hour'})`);
    actionRunAt.push(now);
    const p = actionPlugins.find((x) => x.plugin === target);
    const state = args.state == null ? undefined : args.state;
    const failed = (error) => ({ ok: false, message: null, state: null, unchanged: false, error });
    let result;
    let target2 = null;
    if (!p) result = failed('not_found');
    else {
      try {
        const listed = await listOf(p, user, lang);
        const action = listed.find((a) => a.id === actionId);
        if (!action) result = failed('not_found');
        else if (state !== undefined && (!QA_STATES.has(state) || action.kind !== 'toggle')) result = failed('invalid_state');
        else if (state !== undefined && !action.targets && action.state === state) result = { ok: true, message: null, state, unchanged: true };
        else if (state !== undefined && !action.targets && action.state == null) result = failed('state_unknown');
        else {
          if (state !== undefined && action.targets) target2 = state;
          const runId = hostAtLeast('1.391.0') ? require('node:crypto').randomBytes(16).toString('hex') : null;
          const extra = target2 || runId ? [{ ...(target2 ? { target: target2 } : {}), ...(runId ? { runId } : {}) }] : [];
          const out = wire(typeof p.runQuickAction === 'function' ? await p.runQuickAction(wire(user), actionId, lang, ...extra) : { ok: true });
          if (!out || typeof out !== 'object' || Array.isArray(out)) result = failed('plugin_error');
          else result = { ok: out.ok !== false, message: typeof out.message === 'string' ? out.message.slice(0, 120) : null, state: QA_STATES.has(out.state) ? out.state : null, unchanged: false };
          if (runId && result && result.ok && out.pending === true) Object.assign(result, { pending: true }, opts.openRuns === false ? {} : { runId });
        }
      } catch { result = failed('plugin_error'); }
    }
    actionRuns.push({ plugin: target, id: actionId, userId: user.id, lang, viewer: user, state: state === undefined ? null : state, target: target2, result, interactive: args.interactive === true });
    if (hostAtLeast('1.180.0')) {
      if (result.error) return { ...result, code: { not_found: 'ERR_NOT_FOUND', invalid_state: 'ERR_INVALID_STATE', state_unknown: 'ERR_STATE_UNKNOWN' }[result.error] || 'ERR_PLUGIN_FAILED' };
      const r2 = { message: result.message, state: result.state, unchanged: result.unchanged };
      return { ...result, result: r2, ...(result.ok ? {} : { code: 'ERR_ACTION_FAILED' }) };
    }
    return result;
  };

  // gc.actions.report (GateControl ≥ 1.391.0, hostApi.js actionsReport)
  api['actions.report'] = async (args) => {
    if (!perms.portal) throw hostError('ERR_ACTIONS_DENIED', 'this plugin offers no quick actions (permissions.portal)');
    const a = args || {};
    if (typeof a.runId !== 'string' || !/^[0-9a-f]{32}$/.test(a.runId)) throw hostError('ERR_INVALID', 'invalid runId');
    if (!['ok', 'failed', 'unknown'].includes(a.result)) throw hostError('ERR_INVALID', "result must be 'ok', 'failed' or 'unknown'");
    if (a.message != null && typeof a.message !== 'string') throw hostError('ERR_INVALID', 'message must be a text');
    const accepted = !actionReports.some((x) => x.runId === a.runId);
    actionReports.push({ runId: a.runId, result: a.result, message: a.message == null ? null : a.message, accepted });
    return { accepted };
  };

  // ─── GateControl ≥ 1.200.0: person groups (permissions.groups, src/services/plugins/groups.js) ───
  // opts.groups seeds the groups: [{ id, name, kind ('team'), parentId, source ('local' | 'directory:x' | 'plugin:<id>'),
  // key (the external id of a plugin group), archived, endsAt, members: [{ userId, role }] }]. Accounts are opts.users
  // (a disabled one stays a member with enabled: false). Changes (the plugin's own ensure / remove and host.editGroups)
  // are recorded in host.groupChanges and queued for host.groupsChanged() — the hook is never called by itself.
  const gc200 = hostAtLeast('1.200.0');
  if (gc200 && perms.groups != null && perms.groups !== 'read' && perms.groups !== 'manage') throw hostError('ERR_INVALID', 'plugin.json: permissions.groups: invalid');
  const groupsLevel = gc200 && (perms.groups === 'read' || perms.groups === 'manage') ? perms.groups : null;
  const groupStore = new Map(); // id → { id, name, kind, parentId, source, externalId, endsAt, archived, members: Map(userId → { role, source, seq }) }
  const groupChanges = [];
  const pendingGroupChanges = [];
  let groupSeq = 0;
  let memberSeq = 0;
  const ownSource = `plugin:${manifest.id}`;
  const rolesForKind = (kind) => (kind === 'family' ? GROUP_FAMILY_ROLES : GROUP_ROLES);
  const queueGroupChange = (c) => {
    const x = { type: c.type, groupId: c.groupId };
    if (c.userId != null) x.userId = c.userId;
    if (c.role != null) x.role = c.role;
    if (c.reason != null) x.reason = c.reason;
    groupChanges.push(x);
    pendingGroupChanges.push(x);
  };
  const childIdsOf = (id) => [...groupStore.values()].filter((g) => g.parentId === id).sort((a, b) => a.name.localeCompare(b.name)).map((g) => g.id);
  const ancestorIdsOf = (id) => { const out = []; let g = groupStore.get(id); while (g && g.parentId != null && !out.includes(g.parentId)) { out.push(g.parentId); g = groupStore.get(g.parentId); } return out; };
  const descendantIdsOf = (id) => { const out = []; const st = childIdsOf(id); while (st.length) { const c = st.shift(); if (out.includes(c)) continue; out.push(c); st.push(...childIdsOf(c)); } return out; };
  const groupPath = (id) => [...ancestorIdsOf(id).reverse(), id].map((g) => (groupStore.get(g) || {}).name).join(' › ');
  const heightOf = (id) => childIdsOf(id).reduce((h, c) => Math.max(h, 1 + heightOf(c)), 0);
  const groupUser = (uid) => allUsers.find((u) => u.id === uid) || null;
  const totalIds = (id) => { const s = new Set(groupStore.get(id).members.keys()); for (const d of descendantIdsOf(id)) for (const u of groupStore.get(d).members.keys()) s.add(u); return s; };
  function groupView(g) {
    if (!g) return null;
    const own = g.source === ownSource;
    return {
      id: g.id, name: g.name, path: groupPath(g.id), kind: g.kind, parentId: g.parentId, childIds: childIdsOf(g.id), depth: ancestorIdsOf(g.id).length + 1,
      source: g.source, own, key: own ? g.externalId : null, endsAt: g.endsAt, archived: g.archived, memberCount: g.members.size, totalMemberCount: totalIds(g.id).size,
    };
  }
  function addGroup(spec, { quiet = false } = {}) {
    const id = Number.isSafeInteger(spec.id) && spec.id > 0 ? spec.id : groupSeq + 1;
    if (groupStore.has(id)) throw hostError('ERR_INVALID', `mock host: group ${id} exists`);
    groupSeq = Math.max(groupSeq, id);
    const kind = spec.kind || 'team';
    if (!GROUP_KINDS.includes(kind)) throw hostError('ERR_INVALID', 'mock host: invalid kind');
    const parentId = spec.parentId == null ? null : spec.parentId;
    if (parentId != null && !groupStore.has(parentId)) throw hostError('ERR_INVALID', 'mock host: unknown parentId');
    const g = { id, name: String(spec.name || `Gruppe ${id}`), kind, parentId, source: spec.source || 'local', externalId: spec.key == null ? null : String(spec.key), endsAt: spec.endsAt || null, archived: spec.archived === true, members: new Map() };
    groupStore.set(id, g);
    if (!quiet) queueGroupChange({ type: 'group_created', groupId: id });
    for (const m of spec.members || []) {
      const role = m.role == null ? (kind === 'family' ? 'child' : 'member') : m.role;
      if (!rolesForKind(kind).includes(role)) throw hostError('ERR_INVALID', `mock host: role ${role} in a ${kind}`);
      g.members.set(m.userId, { role, source: g.source, seq: ++memberSeq });
      if (!quiet) queueGroupChange({ type: 'member_added', groupId: id, userId: m.userId, role });
    }
    return g;
  }
  for (const spec of opts.groups || []) addGroup(spec, { quiet: true });
  function setGroupMember(g, uid, role, source) {
    const cur = g.members.get(uid);
    if (cur && cur.role === role) return { created: false, changed: false };
    if (cur) { cur.role = role; queueGroupChange({ type: 'role_changed', groupId: g.id, userId: uid, role }); return { created: false, changed: true }; }
    g.members.set(uid, { role, source, seq: ++memberSeq });
    queueGroupChange({ type: 'member_added', groupId: g.id, userId: uid, role });
    return { created: true, changed: true };
  }
  function removeGroupMember(g, uid, reason) {
    const cur = g.members.get(uid);
    if (!cur) return false;
    g.members.delete(uid);
    queueGroupChange({ type: 'member_removed', groupId: g.id, userId: uid, role: cur.role, reason });
    return true;
  }
  function deleteGroup(g) {
    for (const [uid, m] of [...g.members]) { g.members.delete(uid); queueGroupChange({ type: 'member_removed', groupId: g.id, userId: uid, role: m.role, reason: 'group_deleted' }); }
    groupStore.delete(g.id);
    queueGroupChange({ type: 'group_deleted', groupId: g.id });
  }
  function archiveGroup(g, archived) {
    const ids = archived ? [g.id, ...descendantIdsOf(g.id)] : [g.id];
    for (const id of ids) {
      const x = groupStore.get(id);
      if (x.archived === archived) continue;
      x.archived = archived;
      queueGroupChange({ type: archived ? 'group_archived' : 'group_unarchived', groupId: id });
    }
  }
  const needGroups = () => {
    if (!groupsLevel) throw hostError('ERR_GROUPS_DENIED', 'this plugin has no groups permission (permissions.groups)');
  };
  const groupIdOf = (v, what) => {
    const n = typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : v;
    if (!Number.isSafeInteger(n) || n <= 0) throw hostError('ERR_INVALID', `invalid ${what}`);
    return n;
  };
  const groupBool = (v, what) => {
    if (v != null && typeof v !== 'boolean') throw hostError('ERR_INVALID', `${what} must be a boolean`);
    return v === true;
  };
  const groupOr404 = (id) => {
    const g = groupStore.get(id);
    if (!g) throw hostError('ERR_NOT_FOUND', 'group not found');
    return g;
  };
  function groupMembers(g, { nested = false, roles } = {}) {
    const row = (uid, m, direct, groupId) => {
      const u = groupUser(uid) || { name: String(uid), disabled: false };
      return { userId: uid, name: u.name, role: direct ? m.role : 'member', direct, source: m.source, groupId, enabled: !u.disabled };
    };
    const out = new Map();
    for (const [uid, m] of g.members) out.set(uid, row(uid, m, true, g.id));
    if (nested) {
      const queue = childIdsOf(g.id);
      const seen = new Set([g.id]);
      while (queue.length) {
        const cid = queue.shift();
        if (seen.has(cid)) continue;
        seen.add(cid);
        const c = groupStore.get(cid);
        if (!c || c.archived) continue;
        for (const [uid, m] of c.members) if (!out.has(uid)) out.set(uid, row(uid, m, false, cid));
        queue.push(...childIdsOf(cid));
      }
    }
    let res = [...out.values()];
    if (Array.isArray(roles) && roles.length) res = res.filter((m) => roles.includes(m.role));
    const rank = { lead: 0, parent: 0, deputy: 1, admin: 2, member: 3, child: 3 };
    return res.sort((a, b) => (Number(b.direct) - Number(a.direct)) || (rank[a.role] - rank[b.role]) || a.name.localeCompare(b.name));
  }
  function leadersAt(gid, uid) {
    const g = groupStore.get(gid);
    if (!g || g.archived) return [];
    const lead = g.kind === 'family' ? 'parent' : 'lead';
    return [...g.members].filter(([u, m]) => (m.role === lead || m.role === 'deputy') && u !== uid && !(groupUser(u) || {}).disabled)
      .sort((a, b) => (Number(a[1].role !== lead) - Number(b[1].role !== lead)) || (a[1].seq - b[1].seq))
      .map(([u, m]) => ({ userId: u, name: (groupUser(u) || {}).name || null, role: m.role, groupId: gid }));
  }
  const leadersWalk = (gid, uid) => { for (const id of [gid, ...ancestorIdsOf(gid)]) { const f = leadersAt(id, uid); if (f.length) return f; } return []; };

  api['groups.list'] = async (a) => {
    needGroups();
    const o = a || {};
    if (o.kind != null && !GROUP_KINDS.includes(o.kind)) throw hostError('ERR_INVALID', 'invalid kind');
    const inherited = groupBool(o.includeInherited, 'includeInherited');
    const archived = groupBool(o.includeArchived, 'includeArchived');
    if (o.userId != null) {
      const uid = groupIdOf(o.userId, 'userId');
      const out = new Map();
      for (const g of groupStore.values()) {
        const m = g.members.get(uid);
        if (!m || (!archived && g.archived)) continue;
        out.set(g.id, { id: g.id, name: g.name, path: groupPath(g.id), kind: g.kind, role: m.role, direct: true, source: g.source, archived: g.archived });
      }
      if (inherited) {
        for (const x of [...out.values()]) {
          for (const aid of ancestorIdsOf(x.id)) {
            const p = groupStore.get(aid);
            if (out.has(aid) || (!archived && p.archived)) continue;
            out.set(aid, { id: p.id, name: p.name, path: groupPath(p.id), kind: p.kind, role: 'member', direct: false, source: p.source, archived: p.archived });
          }
        }
      }
      return [...out.values()].filter((g) => !o.kind || g.kind === o.kind).sort((x, y) => x.path.localeCompare(y.path));
    }
    return [...groupStore.values()].filter((g) => (archived || !g.archived) && (!o.kind || g.kind === o.kind)).map(groupView).sort((x, y) => x.path.localeCompare(y.path));
  };
  api['groups.get'] = async (a) => { needGroups(); return groupView(groupStore.get(groupIdOf(a && a.id, 'group id'))); };
  api['groups.members'] = async (a) => {
    needGroups();
    const o = a || {};
    const gid = groupIdOf(o.id, 'group id');
    const nested = groupBool(o.nested, 'nested');
    if (o.roles != null && !(Array.isArray(o.roles) && o.roles.length <= 6 && o.roles.every((r) => GROUP_ROLES.includes(r) || GROUP_FAMILY_ROLES.includes(r)))) throw hostError('ERR_INVALID', 'invalid roles');
    return groupMembers(groupOr404(gid), { nested, roles: o.roles || undefined });
  };
  api['groups.isMember'] = async (a) => {
    needGroups();
    const o = a || {};
    const uid = groupIdOf(o.userId, 'userId');
    const gid = groupIdOf(o.groupId, 'group id');
    const nested = groupBool(o.nested, 'nested');
    const g = groupOr404(gid);
    if (g.archived || !groupUser(uid) || groupUser(uid).disabled) return false;
    const ids = nested ? [gid, ...descendantIdsOf(gid).filter((d) => !groupStore.get(d).archived)] : [gid];
    return ids.some((id) => groupStore.get(id).members.has(uid));
  };
  api['groups.leadersOf'] = async (a) => {
    needGroups();
    const o = a || {};
    const uid = groupIdOf(o.userId, 'userId');
    if (o.groupId != null) return leadersWalk(groupOr404(groupIdOf(o.groupId, 'group id')).id, uid);
    const out = [];
    for (const g of groupStore.values()) {
      if (!g.members.has(uid) || g.archived) continue;
      for (const l of leadersWalk(g.id, uid)) if (!out.some((x) => x.userId === l.userId)) out.push(l);
    }
    return out.sort((x, y) => Number(x.role === 'deputy') - Number(y.role === 'deputy'));
  };
  const ownGroupByKey = (key) => [...groupStore.values()].find((g) => g.source === ownSource && g.externalId === key) || null;
  const groupKey = (v, what) => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9_.:-]{1,100}$/.test(v)) throw hostError('ERR_INVALID', `${what} must be 1–100 characters A-Z a-z 0-9 _ . : -`);
    return v;
  };
  const nameTaken = (parentId, name, except) => [...groupStore.values()].some((g) => g.parentId === parentId && g.id !== except && g.name.toLowerCase() === name.toLowerCase());
  api['groups.ensure'] = async (a) => {
    needGroups();
    if (groupsLevel !== 'manage') throw hostError('ERR_GROUPS_DENIED', 'gc.groups.ensure / remove need permissions.groups "manage"');
    const o = a || {};
    const key = groupKey(o.key, 'key');
    if (!GROUP_KINDS.includes(o.kind)) throw hostError('ERR_INVALID', 'invalid kind');
    if (typeof o.name !== 'string' || !o.name.trim()) throw hostError('ERR_INVALID', 'name required');
    const name = o.name.replace(/\s+/g, ' ').trim();
    if (name.length > 100) throw hostError('ERR_INVALID', 'INVALID_NAME: name must be 1–100 characters');
    let parentId = null;
    if (o.parentKey != null) {
      const pk = groupKey(o.parentKey, 'parentKey');
      if (pk === key) throw hostError('ERR_INVALID', 'a group cannot be its own parent');
      const p = ownGroupByKey(pk);
      if (!p) throw hostError('ERR_NOT_FOUND', 'no group of this plugin with that parentKey');
      parentId = p.id;
    }
    if (!Array.isArray(o.members) || o.members.length > 2000) throw hostError('ERR_INVALID', 'members must be a list of at most 2000');
    const want = new Map();
    for (const m of o.members) {
      if (!m || typeof m !== 'object' || Array.isArray(m)) throw hostError('ERR_INVALID', 'invalid member');
      const uid = groupIdOf(m.userId, 'member userId');
      if (want.has(uid)) throw hostError('ERR_INVALID', 'a person is listed twice');
      const role = m.role == null ? (o.kind === 'family' ? 'child' : 'member') : m.role;
      if (!rolesForKind(o.kind).includes(role)) throw hostError('ERR_INVALID', `role must be one of ${rolesForKind(o.kind).join(', ')}`);
      if (!groupUser(uid)) throw hostError('ERR_INVALID', `unknown user ${uid}`);
      want.set(uid, role);
    }
    if (parentId != null) {
      if (o.kind === 'family' || groupStore.get(parentId).kind === 'family') throw hostError('ERR_INVALID', 'FAMILY_TOP_LEVEL: family groups stay at the top level');
      if (ancestorIdsOf(parentId).length + 2 > 3) throw hostError('ERR_INVALID', 'DEPTH_EXCEEDED: at most 3 levels');
    }
    const result = { created: false, added: 0, removed: 0, changed: 0 };
    let g = ownGroupByKey(key);
    if (!g) {
      if (nameTaken(parentId, name, null)) throw hostError('ERR_INVALID', 'NAME_TAKEN: a group with this name exists here');
      g = addGroup({ name, kind: o.kind, parentId, source: ownSource, key });
      result.created = true;
    } else {
      if (g.archived) archiveGroup(g, false);
      if (name !== g.name) {
        if (nameTaken(g.parentId, name, g.id)) throw hostError('ERR_INVALID', 'NAME_TAKEN: a group with this name exists here');
        g.name = name;
        queueGroupChange({ type: 'group_renamed', groupId: g.id });
      }
      if (o.kind !== g.kind) {
        if (o.kind === 'family' || g.kind === 'family') for (const uid of [...g.members.keys()]) if (removeGroupMember(g, uid)) result.removed++;
        g.kind = o.kind;
      }
      if (g.parentId !== parentId) { g.parentId = parentId; queueGroupChange({ type: 'group_moved', groupId: g.id }); }
    }
    for (const uid of [...g.members.keys()]) if (!want.has(uid) && removeGroupMember(g, uid)) result.removed++;
    for (const [uid, role] of want) {
      const r = setGroupMember(g, uid, role, ownSource);
      if (r.created) result.added++; else if (r.changed) result.changed++;
    }
    return { ...groupView(g), ...result };
  };
  api['groups.remove'] = async (a) => {
    needGroups();
    if (groupsLevel !== 'manage') throw hostError('ERR_GROUPS_DENIED', 'gc.groups.ensure / remove need permissions.groups "manage"');
    const k = a && a.key;
    let g;
    if (typeof k === 'number') {
      g = groupOr404(groupIdOf(k, 'group id'));
      if (g.source !== ownSource) throw hostError('ERR_READ_ONLY', `this group is managed by ${g.source}`);
    } else {
      g = ownGroupByKey(groupKey(k, 'key'));
      if (!g) return false;
    }
    if (childIdsOf(g.id).length) throw hostError('ERR_INVALID', 'HAS_CHILDREN: delete or move the subgroups first');
    // the plugin that removes its own group is not asked (groupDeleting)
    deleteGroup(g);
    return true;
  };

  // the administrator's side (GateControl › Einstellungen › KI-Anbieter): change it while the plugin runs
  const aiCfg = aiOpt || { configured: false };
  const aiState = aiOn ? {
    configured: aiCfg.configured !== false, allowed: aiCfg.allowed !== false, mediaAllowed: aiCfg.mediaAllowed !== false,
    capabilities: Array.isArray(aiCfg.capabilities) ? aiCfg.capabilities.slice() : ['text', 'vision'],
    budgetLeftCents: Number.isFinite(aiCfg.budgetLeftCents) ? aiCfg.budgetLeftCents : 1000,
    perHour: Number.isInteger(aiCfg.perHour) ? aiCfg.perHour : AI_PER_HOUR, costCents: Number.isFinite(aiCfg.costCents) ? aiCfg.costCents : 0.2,
    recipients: Array.isArray(aiCfg.recipients) ? aiCfg.recipients : null,
  } : null;
  const aiRequests = [];
  const aiAt = [];
  // permission, the administrator's consent, the capabilities declared (src/services/ai permitted())
  const aiPermitted = (need) => !!(aiPerm && aiState.allowed && need.every((c) => aiPerm.capabilities.includes(c)));
  const aiRoutable = (need) => aiState.configured && need.every((c) => aiState.capabilities.includes(c));
  api['ai.available'] = async ({ capability }) => {
    const cap = capability == null ? 'text' : capability;
    if (!AI_CAPS.includes(cap)) throw hostError('ERR_INVALID', 'invalid capability');
    if (!AI_SUPPORTED.includes(cap)) return false;
    const need = cap === 'text' ? ['text'] : ['text', cap];
    if (!aiPermitted(need)) return false;
    if (cap === 'vision' && !aiState.mediaAllowed) return false;
    return aiRoutable(need);
  };
  api['ai.status'] = async () => {
    const off = { available: false, mediaAllowed: false, capabilities: [], budgetLeftCents: null };
    if (!aiPermitted(['text'])) return off;
    const caps = AI_SUPPORTED.filter((cap) => {
      const need = cap === 'text' ? ['text'] : ['text', cap];
      return aiPermitted(need) && !(cap === 'vision' && !aiState.mediaAllowed) && aiRoutable(need);
    });
    if (!caps.includes('text')) return { ...off, mediaAllowed: aiState.mediaAllowed };
    return { available: true, mediaAllowed: aiState.mediaAllowed, capabilities: caps, budgetLeftCents: Math.max(0, aiState.budgetLeftCents),
      ...(aiState.recipients ? { recipients: aiState.recipients } : {}) };
  };
  const aiRequest = async (kind, a) => {
    // the arguments first (ERR_INVALID), like parseArgs of the host
    if (!isPlain(a)) throw hostError('ERR_INVALID', 'invalid request');
    const x = a;
    if (typeof x.task !== 'string' || !AI_TASK_RE.test(x.task)) throw hostError('ERR_INVALID', 'invalid task');
    if (x.user != null && !users.some((u) => u.id === Number(x.user))) throw hostError('ERR_INVALID', 'invalid user');
    const instructions = x.instructions == null ? '' : x.instructions;
    if (typeof instructions !== 'string') throw hostError('ERR_INVALID', 'invalid instructions');
    if (!Array.isArray(x.input) || !x.input.length || x.input.length > AI_INPUTS_MAX) throw hostError('ERR_INVALID', 'invalid input');
    let chars = instructions.length;
    const mediaIds = [];
    let parts = 0;
    for (const it of x.input) {
      if (isPlain(it) && it.type === 'text' && typeof it.text === 'string' && (it.label == null || (typeof it.label === 'string' && it.label.length <= AI_LABEL_MAX))) {
        chars += it.text.length + (it.label ? it.label.length : 0);
        if (it.text.length) parts++;
      } else if (isPlain(it) && it.type === 'media' && typeof it.mediaId === 'string' && /^[0-9a-f]{32}$/.test(it.mediaId)) { mediaIds.push(it.mediaId); parts++; } else throw hostError('ERR_INVALID', 'invalid input item');
    }
    if (chars > AI_TEXT_MAX) throw hostError('ERR_INVALID', 'input over 200 000 characters');
    if (mediaIds.length > 8) throw hostError('ERR_INVALID', 'more than 8 pictures');
    if (!parts) throw hostError('ERR_INVALID', 'empty input');
    const maxOut = x.maxOutputTokens == null ? 4000 : x.maxOutputTokens;
    if (!Number.isSafeInteger(maxOut) || maxOut < 1 || maxOut > AI_OUT_MAX) throw hostError('ERR_INVALID', 'invalid maxOutputTokens');
    const timeoutMs = x.timeoutMs == null ? 60000 : x.timeoutMs;
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 180000) throw hostError('ERR_INVALID', 'invalid timeoutMs');
    if (kind === 'extract') { if (x.schema == null) throw hostError('ERR_INVALID', 'schema required'); aiSchemaCheck(x.schema); } else if (x.schema != null) throw hostError('ERR_INVALID', 'generate takes no schema');
    const need = mediaIds.length ? ['text', 'vision'] : ['text'];
    if (!aiPermitted(need)) throw hostError('ERR_AI_DENIED', 'no permissions.ai, not allowed by the administrator, or vision not declared');
    if (!aiState.configured) throw hostError('ERR_AI_NOT_CONFIGURED', 'no AI provider is set up');
    if (mediaIds.length && !aiState.mediaAllowed) throw hostError('ERR_AI_MEDIA_DISABLED', 'sending pictures to the AI provider is switched off');
    const now = Date.now();
    while (aiAt.length && aiAt[0] <= now - 3600000) aiAt.shift();
    if (aiAt.length >= aiState.perHour) throw hostError('ERR_RATE_LIMIT', `more than ${aiState.perHour} AI requests in an hour`);
    aiAt.push(now);
    if (!aiRoutable(need)) throw hostError('ERR_AI_CAPABILITY', `no provider can do ${need.join(' + ')}`);
    if (aiState.budgetLeftCents <= 0) throw hostError('ERR_AI_BUDGET', 'the monthly budget is used up');
    for (const id of mediaIds) {
      if (!media) throw hostError('ERR_INVALID', 'plugin.json declares no media');
      const m = mediaStore.get(id);
      if (!m) throw hostError('ERR_INVALID', 'unknown mediaId');
      if (/^(?:audio|video)\//.test(m.mime)) throw hostError('ERR_AI_CAPABILITY', 'sound and video are not supported yet');
      if (!AI_IMAGE_TYPES.has(m.mime)) throw hostError('ERR_INVALID', 'the media file is not a picture (JPEG, PNG, WebP, GIF)');
      if (m.bytes > 10 * 1024 * 1024) throw hostError('ERR_INVALID', 'picture larger than 10 MB');
    }
    const rec = { kind, task: x.task, user: x.user == null ? null : Number(x.user), instructions: instructions || null, input: wire(x.input), schema: x.schema == null ? null : wire(x.schema), maxOutputTokens: maxOut, timeoutMs, outcome: null };
    aiRequests.push(rec);
    const handler = kind === 'extract' ? aiCfg.extract : aiCfg.generate;
    let out;
    try {
      if (typeof handler !== 'function') throw hostError('ERR_AI_PROVIDER', 'no ' + kind + ' handler in this test');
      out = await handler(wire(rec));
    } catch (e) {
      rec.outcome = (e && e.code) || 'ERR_AI_PROVIDER';
      throw e && typeof e.code === 'string' ? e : hostError('ERR_AI_PROVIDER', 'the provider failed');
    }
    let data = out;
    if (kind === 'extract') {
      const f = aiFit(x.schema, out);
      if (!f.ok) { rec.outcome = 'ERR_AI_INVALID_OUTPUT'; throw hostError('ERR_AI_INVALID_OUTPUT', 'the answer did not match the schema'); }
      data = f.value;
    }
    if (kind === 'generate' && typeof out !== 'string') { rec.outcome = 'ERR_AI_INVALID_OUTPUT'; throw hostError('ERR_AI_INVALID_OUTPUT', 'no text'); }
    rec.outcome = 'ok';
    aiState.budgetLeftCents -= aiState.costCents;
    const usage = { inputTokens: Math.ceil(chars / 4) + mediaIds.length * 1600, outputTokens: Math.ceil(JSON.stringify(out).length / 4), costCents: aiState.costCents };
    return { ok: true, ...(kind === 'extract' ? { data } : { text: out }), provider: aiCfg.provider || 'mock', model: aiCfg.model || 'mock-model', usage, fallback: false };
  };
  api['ai.extract'] = (a) => aiRequest('extract', a);
  api['ai.generate'] = (a) => aiRequest('generate', a);

  // cloud accounts (GateControl ≥ 1.213.0, src/services/plugins/cloud.js): opts.cloud { google, microsoft (an OAuth app is
  // set up), files: { '<provider>:<account>': [{ id, parent (null: the top), name, isDir, mime, modifiedAt, data | size }] },
  // pageSize, perHour, fail(op, args) → code | null }
  const cloudCfg = cloudOpt || { google: false, microsoft: false };
  const cloudConns = []; // { id (24 hex), plugin, user, provider, account, connectedAt, error }
  const cloudImports = [];
  const cloudConnectUrls = [];
  const cloudAt = [];
  const needCloud = () => { if (!cloudPerm) throw hostError('ERR_CLOUD_DENIED', 'this plugin has no cloud import permission (permissions.cloudImport)'); };
  const cloudUser = (u) => { if (!users.some((x) => x.id === u)) throw hostError('ERR_INVALID', 'user: an enabled person'); return u; };
  const cloudConfigured = (p) => (p === 'google' ? cloudCfg.google !== false : p === 'microsoft' ? cloudCfg.microsoft === true : false);
  const cloudBase = () => { try { return new URL(opts.publicUrl || 'https://gc.example.com').origin; } catch { return 'https://gc.example.com'; } };
  const cloudConnOf = (user, id) => {
    const c = typeof id === 'string' && /^[0-9a-f]{24}$/.test(id) ? cloudConns.find((x) => x.id === id && x.user === user && x.plugin === manifest.id) : null;
    if (!c) throw hostError('ERR_CLOUD_NOT_FOUND', 'no such connection');
    if (!cloudConfigured(c.provider)) throw hostError('ERR_CLOUD_NOT_CONFIGURED', 'the OAuth app is gone');
    if (c.error === 'auth') throw hostError('ERR_CLOUD_AUTH', 'connect again');
    return c;
  };
  const cloudFilesOf = (c) => ((cloudCfg.files || {})[`${c.provider}:${c.account}`] || []);
  const cloudCount = (op, args) => {
    const now = Date.now();
    while (cloudAt.length && cloudAt[0] <= now - 3600000) cloudAt.shift();
    if (cloudAt.length >= (Number.isInteger(cloudCfg.perHour) ? cloudCfg.perHour : 3600)) throw hostError('ERR_RATE_LIMIT', 'too many cloud calls — try again later');
    cloudAt.push(now);
    const code = typeof cloudCfg.fail === 'function' ? cloudCfg.fail(op, wire(args)) : null;
    if (code) throw hostError(code, 'mock host: ' + op + ' fails');
  };
  const GOOGLE_EXPORT = {
    'application/vnd.google-apps.document': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
    'application/vnd.google-apps.spreadsheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
    'application/vnd.google-apps.presentation': ['application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx'],
    'application/vnd.google-apps.drawing': ['application/pdf', '.pdf'],
  };
  // like the host's lists: Google documents as their export (name with .docx …, size null), folders without size and mime
  const cloudItem = (c, f) => {
    const ex = c.provider === 'google' ? GOOGLE_EXPORT[f.mime] : null;
    const name = ex && !String(f.name).toLowerCase().endsWith(ex[1]) ? f.name + ex[1] : f.name;
    return { id: String(f.id), name, isDir: f.isDir === true, size: f.isDir || ex ? null : (f.size !== undefined ? f.size : Buffer.byteLength(f.data == null ? '' : f.data)),
      mime: f.isDir ? null : (ex ? ex[0] : (f.mime || null)), modifiedAt: f.modifiedAt || null };
  };
  api['cloud.available'] = async () => { needCloud(); return { google: cloudConfigured('google'), microsoft: cloudConfigured('microsoft') }; };
  api['cloud.connectUrl'] = async ({ user, provider, returnTo }) => {
    needCloud();
    cloudUser(user);
    if (provider !== 'google' && provider !== 'microsoft') throw hostError('ERR_INVALID', "provider: 'google' or 'microsoft'");
    const okReturn = typeof returnTo === 'string' && returnTo.length <= 300 && !/[\s\\]/.test(returnTo)
      && ((/^\/portal(?:[/?#]|$)/.test(returnTo) && !returnTo.includes('//')) || (/^gatecontrol:\/\/[A-Za-z0-9/._?=&#-]+$/.test(returnTo) && !returnTo.includes('//', 14)));
    if (!okReturn) throw hostError('ERR_INVALID', 'returnTo: a /portal… path or a gatecontrol:// address');
    if (!cloudConfigured(provider)) throw hostError('ERR_CLOUD_NOT_CONFIGURED', `no OAuth app for ${provider} is set up`);
    const flow = require('node:crypto').randomBytes(18).toString('base64url');
    cloudConnectUrls.push({ user, provider, returnTo, flow });
    return { url: `${cloudBase()}/oauth/cloud/start?flow=${flow}` };
  };
  api['cloud.connections'] = async ({ user }) => {
    needCloud();
    cloudUser(user);
    return cloudConns.filter((c) => c.user === user && c.plugin === manifest.id)
      .map((c) => ({ id: c.id, provider: c.provider, account: c.account, connectedAt: c.connectedAt, ...(c.error ? { error: c.error } : {}) }));
  };
  api['cloud.disconnect'] = async ({ user, connection }) => {
    needCloud();
    cloudUser(user);
    const i = cloudConns.findIndex((c) => c.id === connection && c.user === user && c.plugin === manifest.id);
    if (i < 0) return false;
    cloudConns.splice(i, 1);
    return true;
  };
  api['cloud.list'] = async ({ user, connection, folderId, cursor }) => {
    needCloud();
    cloudUser(user);
    const c = cloudConnOf(user, connection);
    if (cursor != null && (typeof cursor !== 'string' || !/^\d{1,9}$/.test(cursor))) throw hostError('ERR_INVALID', 'cursor: invalid');
    cloudCount('list', { connection, folderId, cursor });
    const all = cloudFilesOf(c);
    const parent = folderId == null || folderId === '' ? null : String(folderId);
    if (parent != null && !all.some((f) => String(f.id) === parent && f.isDir)) throw hostError('ERR_CLOUD_NOT_FOUND', 'no such folder');
    const kids = all.filter((f) => (f.parent == null ? null : String(f.parent)) === parent).map((f) => cloudItem(c, f))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    const size = Number.isInteger(cloudCfg.pageSize) ? cloudCfg.pageSize : 100;
    const from = cursor == null ? 0 : Number(cursor);
    return { items: kids.slice(from, from + size), next: from + size < kids.length ? String(from + size) : null };
  };
  api['cloud.import'] = async ({ user, connection, fileId }) => {
    needCloud();
    cloudUser(user);
    if (!media) throw hostError('ERR_MEDIA_DENIED', 'plugin.json declares no media');
    const c = cloudConnOf(user, connection);
    cloudCount('import', { connection, fileId });
    const f = cloudFilesOf(c).find((x) => String(x.id) === String(fileId));
    if (!f) throw hostError('ERR_CLOUD_NOT_FOUND', 'this file cannot be imported');
    if (f.isDir) throw hostError('ERR_INVALID', 'a folder cannot be imported — list it and import its files');
    const it = cloudItem(c, f);
    const data = Buffer.from(f.data == null ? '' : f.data);
    const bytes = f.size != null ? f.size : data.length;
    if (!typeAllowed(media.types, it.mime || 'application/octet-stream')) throw hostError('ERR_MEDIA_TYPE', `type ${it.mime} is not declared in media.types`);
    if (bytes < 1) throw hostError('ERR_MEDIA_EMPTY', 'the file is empty');
    if (bytes > media.maxBytes) throw hostError('ERR_CLOUD_TOO_LARGE', `the file is larger than ${media.maxBytes} bytes`);
    if (mediaUsage().bytes + bytes > mediaQuota) throw hostError('ERR_MEDIA_QUOTA', 'the media quota is used up');
    const id = require('node:crypto').randomBytes(16).toString('hex');
    mediaStore.set(id, { mime: it.mime || 'application/octet-stream', bytes, owner: user, data, claimed: false, createdAt: Date.now(), name: it.name });
    scanThrow(scanNew(id, 'cloud'));
    cloudImports.push({ user, connection: c.id, fileId: String(fileId), mediaId: id });
    return { mediaId: id, name: it.name, size: bytes, mime: it.mime || 'application/octet-stream', modifiedAt: it.modifiedAt };
  };

  // ─── the edge part on home gateways (GateControl ≥ 1.228.0, src/services/edge/; see the head) ───
  const edgeOpt = opts.edge && typeof opts.edge === 'object' ? opts.edge : null;
  const edgeOn = !!manifest.edge && (!!edgeOpt || atLeast(228));
  const edgeHandlers = new Map(); // event name ('*' = every event) → [handler]
  const edgeCalls = [];
  const edgeConfigs = new Map(); // gatewayId → the last gc.edge.configure data
  const edgeGateways = () => (edgeOpt && Array.isArray(edgeOpt.gateways) ? edgeOpt.gateways : []).map((g) => ({
    id: g.id, name: g.name == null ? `Gateway ${g.id}` : g.name, state: g.state || 'running', online: g.online == null ? g.state !== 'offline' : g.online === true,
    version: g.version === undefined ? '1.20.0' : g.version,
    ...(g.reason === undefined ? {} : { reason: g.state === 'offline' ? g.reason : null }),
  }));
  /** like src/services/edge/index.js: a positive integer id, switched on for this plugin (not_enabled), connected (gateway_offline) */
  const edgeGateway = (v) => {
    const id = Number(v);
    if (!Number.isSafeInteger(id) || id <= 0) throw hostError('ERR_INVALID', 'invalid gateway id');
    const g = edgeGateways().find((x) => x.id === id);
    if (!g || EDGE_NOT_EFFECTIVE.has(g.state)) throw hostError('not_enabled', `the edge part is not switched on for this gateway (${g ? g.state : 'disabled'})`);
    if (!g.online) throw hostError('gateway_offline', 'the gateway is not connected');
    return id;
  };
  const jsonBytes = (v) => { try { return Buffer.byteLength(JSON.stringify(v === undefined ? null : v)); } catch { throw hostError('ERR_INVALID', 'not JSON'); } };
  api['edge.gateways'] = async () => edgeGateways();
  api['edge.call'] = async ({ gatewayId, method, params, timeoutMs }) => {
    if (typeof method !== 'string' || !EDGE_METHOD_RE.test(method)) throw hostError('ERR_INVALID', 'invalid method name');
    const t = Math.max(100, Math.min(30000, Number(timeoutMs) || 30000)); // the host clamps it (src/services/edge/hub.js)
    const id = edgeGateway(gatewayId);
    if (jsonBytes(params) > EDGE_FRAME_MAX) throw hostError('too_large', 'call larger than 64 KB');
    edgeCalls.push({ gatewayId: id, method, params: params === undefined ? null : params, timeoutMs: t });
    if (!edgeOpt || typeof edgeOpt.call !== 'function') throw hostError('edge_error', 'not_running: no edge part in this test (opts.edge.call)');
    const result = await edgeOpt.call(id, method, wire(params), { timeoutMs: t });
    if (jsonBytes(result) > EDGE_FRAME_MAX) throw hostError('too_large', 'result larger than 64 KB');
    return result === undefined ? null : result;
  };
  api['edge.configure'] = async ({ gatewayId, data }) => {
    if (jsonBytes(data) > EDGE_CONFIGURE_MAX) throw hostError('ERR_INVALID', 'configuration larger than 48 KB');
    const id = edgeGateway(gatewayId);
    edgeConfigs.set(id, data === undefined ? null : data);
    return { sent: true };
  };
  // optional capabilities (GateControl ≥ 1.317.0, src/services/edge/index.js hostCapabilities / hostRequestCapability)
  const edgeOptionalOn = edgeOn && (atLeast(317) || !!(edgeOpt && edgeOpt.optional));
  // since GateControl 1.326.0 also tcp { lan } (tcp.lan) and udp { ports, broadcast } (udp.port:<n>, udp.broadcast)
  const edgeOptionalList = () => {
    const oc = edgeOn && manifest.edge.optionalCapabilities ? manifest.edge.optionalCapabilities : {};
    const out = oc.mqtt && Array.isArray(oc.mqtt.topics) ? oc.mqtt.topics.map((t) => 'mqtt.topic:' + t) : [];
    if (oc.tcp && oc.tcp.lan === true) out.push('tcp.lan');
    if (oc.udp && Array.isArray(oc.udp.ports)) out.push(...oc.udp.ports.map((p) => 'udp.port:' + p));
    if (oc.udp && oc.udp.broadcast === true) out.push('udp.broadcast');
    return out;
  };
  // opts.edge.tooOld { <gatewayId>: true } — a gateway older than 1.49.0: the LAN keys are `unsupported`, gatewaySupported false
  const lanKey = (k) => k === 'tcp.lan' || k === 'udp.broadcast' || k.startsWith('udp.port:');
  const edgeTooOld = (id) => !!(edgeOpt && edgeOpt.tooOld && edgeOpt.tooOld[id]);
  const edgeApproved = (id) => {
    const v = edgeOpt && edgeOpt.optional && typeof edgeOpt.optional === 'object' ? edgeOpt.optional[id] : null;
    return Array.isArray(v) ? edgeOptionalList().filter((k) => v.includes(k)) : [];
  };
  const edgeRequests = [];
  const edgeRequestedAt = new Map(); // '<gatewayId> <key>' → ms
  const edgeAssigned = (v) => {
    const id = Number(v);
    if (!Number.isSafeInteger(id) || id <= 0) throw hostError('ERR_INVALID', 'invalid gateway id');
    if (!edgeGateways().some((x) => x.id === id)) throw hostError('not_enabled', 'the edge part is not set up for this gateway (not_assigned)');
    return id;
  };
  api['edge.capabilities'] = async ({ gatewayId }) => {
    const id = edgeAssigned(gatewayId);
    const optional = edgeOptionalList();
    const approved = edgeApproved(id);
    const unsupported = edgeTooOld(id) ? optional.filter(lanKey) : [];
    return { gatewayId: id, optional, approved, requested: optional.filter((k) => !approved.includes(k) && edgeRequestedAt.has(`${id} ${k}`)), gatewaySupported: !unsupported.length, unsupported };
  };
  api['edge.requestCapability'] = async ({ gatewayId, key }) => {
    if (typeof key !== 'string' || !edgeOptionalList().includes(key)) throw hostError('ERR_INVALID', 'not an optional capability of this plugin (plugin.json edge.optionalCapabilities)');
    const id = edgeAssigned(gatewayId);
    const gatewaySupported = !(edgeTooOld(id) && lanKey(key));
    if (edgeApproved(id).includes(key)) return { status: 'approved', notified: false, gatewaySupported };
    const last = edgeRequestedAt.get(`${id} ${key}`);
    const notified = !(last != null && Date.now() - last < 24 * 3600 * 1000);
    if (notified) edgeRequestedAt.set(`${id} ${key}`, Date.now());
    edgeRequests.push({ gatewayId: id, key, notified });
    return { status: 'requested', notified, gatewaySupported };
  };
  // gc.mqtt.accounts (GateControl ≥ 1.228.0): device accounts of a gateway's broker, below the plugin's mqtt topics
  const mqttTopics = edgeOn && manifest.edge.capabilities && manifest.edge.capabilities.mqtt && Array.isArray(manifest.edge.capabilities.mqtt.topics)
    ? manifest.edge.capabilities.mqtt.topics : null;
  const mqttAccounts = new Map(); // gatewayId → Map username → { username, label, acl, password, createdAt }
  /** like hostMqtt: a gateway the part is switched on for (online or not) */
  const mqttGateway = (v) => {
    if (!mqttTopics) throw hostError('denied', 'this plugin declares no MQTT topics (edge.capabilities.mqtt)');
    const id = Number(v);
    if (!Number.isSafeInteger(id) || id <= 0) throw hostError('ERR_INVALID', 'invalid gateway id');
    const g = edgeGateways().find((x) => x.id === id);
    if (!g || EDGE_NOT_EFFECTIVE.has(g.state)) throw hostError('not_enabled', `the edge part is not switched on for this gateway (${g ? g.state : 'disabled'})`);
    if (!mqttAccounts.has(id)) mqttAccounts.set(id, new Map());
    return mqttAccounts.get(id);
  };
  api['mqtt.accounts.create'] = async ({ gatewayId, opts }) => {
    const accounts = mqttGateway(gatewayId);
    const o = opts && typeof opts === 'object' ? opts : {};
    const list = o.topics == null ? [] : o.topics;
    if (!Array.isArray(list) || list.length > 16) throw hostError('ERR_INVALID', 'topics: up to 16 entries');
    const acl = [];
    for (const e of list) {
      const x = typeof e === 'string' ? { topic: e, access: 'readwrite' } : e;
      if (!x || typeof x !== 'object' || !mqttTopicOk(x.topic)) throw hostError('ERR_INVALID', 'invalid topic');
      const access = x.access == null ? 'readwrite' : x.access;
      if (!['readwrite', 'read', 'write'].includes(access)) throw hostError('ERR_INVALID', 'access must be readwrite, read or write');
      if (acl.some((y) => y.topic === x.topic)) throw hostError('ERR_INVALID', 'duplicate topic');
      acl.push({ access, topic: x.topic });
    }
    if (!acl.length) throw hostError('ERR_INVALID', 'topics: at least one');
    const allowed = edgeOptionalOn ? mqttTopics.concat(edgeApproved(Number(gatewayId)).map((k) => k.slice('mqtt.topic:'.length))) : mqttTopics;
    if (!acl.every((e) => allowed.some((t) => mqttFilterCovers(t, e.topic)))) throw hostError('denied', 'topics outside the plugin\'s MQTT topics');
    const name = o.name == null ? require('node:crypto').randomBytes(4).toString('hex') : String(o.name).toLowerCase();
    if (!MQTT_ACCOUNT_NAME_RE.test(name)) throw hostError('ERR_INVALID', 'invalid name');
    const username = `${manifest.id}-${name}`.slice(0, 48);
    if (accounts.size >= MQTT_ACCOUNTS_PER_PLUGIN) throw hostError('ERR_RATE_LIMIT', 'too many accounts of this plugin on this gateway');
    if (accounts.has(username)) throw hostError('ERR_INVALID', 'user name exists already');
    const label = o.label == null ? '' : String(o.label).replace(/[\0-\x1f\x7f]/g, ' ').trim().slice(0, 80);
    const password = require('node:crypto').randomBytes(18).toString('base64url');
    accounts.set(username, { username, label, acl, password, createdAt: new Date().toISOString() });
    return { username, password, acl, label };
  };
  api['mqtt.accounts.list'] = async ({ gatewayId }) => [...mqttGateway(gatewayId).values()]
    .map((a) => ({ username: a.username, label: a.label, acl: a.acl, pluginId: manifest.id, locked: false, createdAt: a.createdAt }));
  api['mqtt.accounts.remove'] = async ({ gatewayId, username }) => mqttGateway(gatewayId).delete(String(username));

  /** an event of the edge part (or $online / $offline / $started) to the gc.edge.on handlers, as the child bootstrap delivers it */
  async function edgeEvent(gatewayId, name, data, o = {}) {
    if (!edgeOn) throw new Error('mock host: no gc.edge (plugin.json edge and opts.edge or GateControl ≥ 1.228.0)');
    const builtIn = String(name).startsWith('$');
    const list = [...(edgeHandlers.get(name) || []), ...(builtIn ? [] : (edgeHandlers.get('*') || []))];
    const arg = Object.freeze({ gatewayId, name, data: data === undefined ? null : wire(data), at: o.at || new Date().toISOString(), seq: builtIn ? null : (o.seq == null ? Date.now() : o.seq) });
    for (const fn of list) {
      try { await fn(arg); } catch (err) { logs.push({ level: 'error', message: `gc.edge.on(${name}) handler failed: ` + String((err && err.message) || err) }); }
    }
    return { handled: list.length };
  }

  // ─── presence over the home network (GateControl ≥ 1.230.0, src/services/homePresence.js; see the head) ───
  const hnOpt = opts.homeNetwork && typeof opts.homeNetwork === 'object' ? opts.homeNetwork : null;
  const hnHost = !!hnOpt || atLeast(230);
  if (hnHost && perms.homePresence != null && typeof perms.homePresence !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.homePresence: invalid');
  const hnOn = hnHost && perms.homePresence === true;
  const personCtx = new Map(); // userId → { read, write } — requests of that person in flight (src/services/plugins/personContext.js)
  const hn = {
    consent: new Map(Object.entries((hnOpt && hnOpt.consent) || {}).map(([k, v]) => [Number(k), { enabled: v === true, at: Date.now() }])),
    devices: ((hnOpt && hnOpt.devices) || []).map((d) => ({
      id: d.id, userId: d.userId, name: d.name == null ? null : String(d.name), gateway: d.gateway == null ? 'Gateway' : String(d.gateway),
      counts: d.counts !== false, online: d.online === true ? true : (d.online === false ? false : null), at: d.at == null ? Date.now() : d.at,
      lastSeen: d.lastSeen == null ? null : d.lastSeen,
    })),
    states: new Map(),
  };
  const hnHandlers = [];
  const hnEvents = [];
  const hnPending = new Set();
  const hnIso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
  const hnConsent = (uid) => !!(hn.consent.get(uid) && hn.consent.get(uid).enabled);
  /** like homePresence.js needUser: an enabled user */
  const hnUser = (uid) => {
    if (!Number.isSafeInteger(uid) || uid <= 0) throw hostError('ERR_INVALID', 'invalid user id');
    if (!enabledUser(uid)) throw hostError('ERR_INVALID', 'unknown or disabled user');
    return uid;
  };
  const hnPerson = (uid, write) => {
    const e = personCtx.get(uid);
    const ok = !!e && (write ? e.write > 0 : e.read + e.write > 0);
    if (!ok) throw hostError('ERR_NOT_PERSON', write ? 'only in a changing request (POST/PUT/PATCH/DELETE) of that person' : 'only in a request of that person');
  };
  /** deliver one event to the handlers like the child bootstrap (a handler that throws is logged) */
  async function hnDeliver(ev) {
    const arg = Object.freeze({ userId: ev.userId, home: ev.home === true ? true : (ev.home === false ? false : null), since: ev.since || null, source: ev.source || 'wifi' });
    hnEvents.push({ ...arg });
    for (const fn of hnHandlers.slice()) {
      try { await fn(wire(arg)); } catch (err) { logs.push({ level: 'error', message: 'gc.homeNetwork.presence.on handler failed: ' + String((err && err.message) || err) }); }
    }
    return { handled: hnHandlers.length };
  }
  /** the host's emit: the hook goes out after the current call (never awaited by it) */
  function hnEmit(ev) {
    if (!hnOn) return null;
    const p = new Promise((resolve) => setImmediate(resolve)).then(() => hnDeliver(ev));
    hnPending.add(p);
    p.finally(() => hnPending.delete(p));
    return p;
  }
  /** homePresence.js recompute: home = one counting device online (needs the consent); a change is emitted */
  function hnRecompute(uid, at) {
    const prev = hn.states.get(uid) || null;
    let next = null;
    if (hnConsent(uid)) {
      const known = hn.devices.filter((d) => d.userId === uid && d.counts && d.online !== null);
      if (known.length) next = known.some((d) => d.online === true);
    }
    if (next === null) {
      if (prev) { hn.states.delete(uid); return hnEmit({ userId: uid, home: null, since: hnIso(at || Date.now()), source: 'wifi' }); }
      return null;
    }
    if (prev && prev.home === next) return null;
    const since = at || Date.now();
    hn.states.set(uid, { home: next, since });
    return hnEmit({ userId: uid, home: next, since: hnIso(since), source: 'wifi' });
  }
  for (const uid of new Set(hn.devices.map((d) => d.userId))) {
    const ds = hn.devices.filter((d) => d.userId === uid && d.counts && d.online !== null);
    if (hnConsent(uid) && ds.length) hn.states.set(uid, { home: ds.some((d) => d.online === true), since: Math.max(...ds.map((d) => d.at)) });
  }
  const needHn = () => { if (perms.homePresence !== true) throw hostError('ERR_HOME_PRESENCE_DENIED', 'this plugin has no homePresence permission'); };
  api['homeNetwork.presence.list'] = async () => {
    needHn();
    return [...hn.states.entries()].filter(([uid]) => hnConsent(uid) && enabledUser(uid)).sort((a, b) => a[0] - b[0])
      .map(([userId, x]) => ({ userId, home: x.home, since: hnIso(x.since), source: 'wifi' }));
  };
  api['homeNetwork.presence.consent'] = async ({ userId }) => {
    needHn();
    const c = hn.consent.get(hnUser(userId));
    return { consent: !!(c && c.enabled), since: c ? hnIso(c.at) : null };
  };
  api['homeNetwork.presence.setConsent'] = async ({ userId, enabled }) => {
    needHn();
    const uid = hnUser(userId);
    hnPerson(uid, true);
    if (typeof enabled !== 'boolean') throw hostError('ERR_INVALID', 'enabled must be true or false');
    const before = hnConsent(uid);
    hn.consent.set(uid, { enabled, at: Date.now() });
    if (before !== enabled) hnRecompute(uid, Date.now());
    return { consent: enabled };
  };
  api['homeNetwork.presence.devices'] = async ({ userId }) => {
    needHn();
    const uid = hnUser(userId);
    hnPerson(uid, false);
    return hn.devices.filter((d) => d.userId === uid)
      .sort((a, b) => String(a.name || '').toLowerCase().localeCompare(String(b.name || '').toLowerCase()) || a.id - b.id)
      .map((d) => ({ id: d.id, name: d.name, lastSeen: hnIso(Math.max(d.lastSeen || 0, d.online === true ? d.at : 0)), counts: d.counts, gateway: d.gateway }));
  };
  api['homeNetwork.presence.setCounts'] = async ({ userId, deviceId, counts }) => {
    needHn();
    const uid = hnUser(userId);
    hnPerson(uid, true);
    if (!Number.isSafeInteger(deviceId) || deviceId <= 0) throw hostError('ERR_INVALID', 'invalid device id');
    if (typeof counts !== 'boolean') throw hostError('ERR_INVALID', 'counts must be true or false');
    const d = hn.devices.find((x) => x.id === deviceId && x.userId === uid);
    if (!d) throw hostError('ERR_NOT_FOUND', 'no such device of this person');
    if (d.counts !== counts) {
      d.counts = counts;
      if (!counts) d.online = null;
      hnRecompute(uid, Date.now());
    }
    return { counts };
  };
  /** the gateway's report of one device (homePresence.js ingest) → after the handlers ran */
  async function homeDevice(deviceId, online, o = {}) {
    if (!hnOn) throw new Error('mock host: no gc.homeNetwork (permissions.homePresence and opts.homeNetwork or GateControl ≥ 1.230.0)');
    const d = hn.devices.find((x) => x.id === deviceId);
    if (!d) throw new Error('mock host: no device ' + deviceId);
    const at = o.at == null ? Date.now() : (typeof o.at === 'string' ? Date.parse(o.at) : o.at);
    if (d.at && at < d.at && d.online !== null) return { accepted: 0 };
    d.online = online === true;
    d.at = at;
    if (online) d.lastSeen = at;
    const p = d.counts && hnConsent(d.userId) ? hnRecompute(d.userId, at) : null;
    if (p) await p;
    return { accepted: 1 };
  }

  // ─── home cache (GateControl ≥ 1.231.0, src/services/homeCache.js; see the head) ───
  const hcOpt = opts.homeCache && typeof opts.homeCache === 'object' ? opts.homeCache : null;
  const hcHost = !!hcOpt || atLeast(231);
  if (hcHost && perms.homeCache != null && typeof perms.homeCache !== 'boolean') throw hostError('ERR_INVALID', 'plugin.json: permissions.homeCache: invalid');
  const hcOn = hcHost && perms.homeCache === true;
  const HC_KINDS = ['drive', 'photos', 'vault'];
  const HC_SHA_RE = /^[0-9a-f]{64}$/;
  const hc = {
    offers: new Map(),
    foreign: new Set(((hcOpt && hcOpt.foreign) || []).map((x) => String(x).toLowerCase())),
    calls: [],
  };
  const hcHeld = hcOpt && typeof hcOpt.held === 'function' ? hcOpt.held : () => true;
  /** opts.homeCache.fail(op, args) → an error code to throw (a host that refuses: rate limit, permission taken back …) */
  const hcFail = (op, args) => { const code = hcOpt && typeof hcOpt.fail === 'function' ? hcOpt.fail(op, args) : null; if (code) throw hostError(code, 'refused (test)'); };
  const hcUrl = (hcOpt && hcOpt.url) || 'https://192.168.1.23:8443';
  const hcTls = (hcOpt && hcOpt.tlsSha256) || 'ab'.repeat(32);
  const hcRefs = new Map(); // req.homeRef → { userId, home } while that request is in flight (plugins/requestRefs.js)
  const needHc = () => { if (perms.homeCache !== true) throw hostError('ERR_HOME_CACHE_DENIED', 'this plugin has no homeCache permission'); };
  const hcShaOf = (id) => { const m = typeof id === 'string' ? mediaStore.get(id) : null; return m ? require('node:crypto').createHash('sha256').update(m.data).digest('hex') : null; };
  // GateControl ≥ 1.249.0: previews in the home cache
  const hcPreviews = hcOn && (atLeast(249) || !!(hcOpt && hcOpt.previews === true));
  const HC_PREVIEWS = ['small', 'large'];
  /** the bytes of a made preview (what host.previewGet answers), else null */
  const hcPreviewBytes = (id, size) => {
    const m = typeof id === 'string' ? mediaStore.get(id) : null;
    const st = m ? previewState(m) : null;
    if (!st || !st.ready) return null;
    return m.preview === 'client' && m.previewData ? m.previewData : Buffer.from(`preview:${id}:${size}`);
  };
  const hcPreviewSha = (id, size) => { const b = hcPreviewBytes(id, size); return b ? require('node:crypto').createHash('sha256').update(b).digest('hex') : null; };
  const hcUsers = (v) => {
    if (v == null) return null;
    if (!Array.isArray(v) || v.length > 256 || !v.every((x) => Number.isSafeInteger(x) && x > 0)) throw hostError('ERR_INVALID', 'userIds: up to 256 user ids');
    return [...new Set(v)].sort((x, y) => x - y);
  };
  const hcPrio = (v) => {
    const prio = v == null ? 50 : v;
    if (!Number.isInteger(prio) || prio < 0 || prio > 100) throw hostError('ERR_INVALID', 'priority: 0…100');
    return prio;
  };
  function hcOfferPreview(a) {
    if (!HC_PREVIEWS.includes(a.preview)) throw hostError('ERR_INVALID', 'preview: small or large');
    if (a.kind !== 'drive' && a.kind !== 'photos') throw hostError('ERR_INVALID', 'kind of a preview: drive or photos');
    if (a.sha256 != null || a.size != null) throw hostError('ERR_INVALID', 'sha256 / size: not for a preview');
    if (!media || media.previews !== true || !gc208) throw hostError('ERR_MEDIA_DENIED', 'plugin.json declares no media.previews');
    const users = hcUsers(a.userIds);
    const prio = hcPrio(a.priority);
    const m = mediaStore.get(a.mediaId);
    if (!m) throw hostError('ERR_NOT_FOUND', 'no such media of this plugin');
    const st = previewState(m);
    if (!st) throw hostError('ERR_NOT_FOUND', 'this file has no preview and none is possible');
    if (!st.ready) { m.preview = 'server'; throw hostError('ERR_PREVIEW_PENDING', 'the preview is being made — offer it again later'); }
    const buf = hcPreviewBytes(a.mediaId, a.preview);
    const sha = require('node:crypto').createHash('sha256').update(buf).digest('hex');
    for (const [k, o] of hc.offers) if (o.preview === a.preview && o.mediaId === a.mediaId && k !== sha) hc.offers.delete(k);
    if (hc.foreign.has(sha) || (hc.offers.has(sha) && !hc.offers.get(sha).preview)) return { sha256: sha, size: buf.length, offered: false, preview: a.preview };
    hc.offers.set(sha, { sha256: sha, size: buf.length, kind: a.kind, mediaId: a.mediaId, userIds: users, priority: prio, preview: a.preview, at: Date.now() });
    return { sha256: sha, size: buf.length, offered: true, preview: a.preview };
  }
  /** the hint for blob `sha` of this plugin's offers in request ctx, else null */
  const hcHint = (ctx, sha) => {
    const o = typeof sha === 'string' ? hc.offers.get(sha) : null;
    if (!o || !ctx.home || !hcHeld(sha, o)) return null;
    if (ctx.userId != null && o.userIds && o.userIds.length && !o.userIds.includes(ctx.userId)) return null;
    const exp = Math.floor(Date.now() / 1000) + 600;
    const sig = require('node:crypto').createHmac('sha256', 'mock-home-cache-secret').update(`${sha}\n${exp}`).digest('hex');
    return { url: `${hcUrl}/blob/${sha}?exp=${exp}&sig=${sig}`, sha256: sha, tlsSha256: hcTls, exp };
  };
  api['homeCache.offer'] = async (a0) => {
    needHc();
    const a = a0 && typeof a0 === 'object' ? a0 : {};
    hc.calls.push({ op: 'offer', args: { ...a } });
    hcFail('offer', a);
    if (typeof a.mediaId !== 'string') throw hostError('ERR_INVALID', 'mediaId: a media id of this plugin');
    if (hcPreviews && a.preview != null) return hcOfferPreview(a);
    if (!HC_KINDS.includes(a.kind)) throw hostError('ERR_INVALID', 'kind: drive, photos or vault');
    const m = mediaStore.get(a.mediaId);
    if (!m) throw hostError('ERR_NOT_FOUND', 'no such media of this plugin');
    const sha = hcShaOf(a.mediaId);
    if (a.sha256 != null && String(a.sha256).toLowerCase() !== sha) throw hostError('ERR_INVALID', 'sha256 does not match the stored file');
    if (a.size != null && a.size !== m.bytes) throw hostError('ERR_INVALID', 'size does not match the stored file');
    let users = null;
    if (a.userIds != null) {
      if (!Array.isArray(a.userIds) || a.userIds.length > 256 || !a.userIds.every((x) => Number.isSafeInteger(x) && x > 0)) throw hostError('ERR_INVALID', 'userIds: up to 256 user ids');
      users = [...new Set(a.userIds)].sort((x, y) => x - y);
    }
    const prio = a.priority == null ? 50 : a.priority;
    if (!Number.isInteger(prio) || prio < 0 || prio > 100) throw hostError('ERR_INVALID', 'priority: 0…100');
    if (hc.foreign.has(sha)) return { sha256: sha, size: m.bytes, offered: false };
    hc.offers.set(sha, { sha256: sha, size: m.bytes, kind: a.kind, mediaId: a.mediaId, userIds: users, priority: prio, at: Date.now() });
    return { sha256: sha, size: m.bytes, offered: true };
  };
  api['homeCache.withdraw'] = async ({ mediaId, preview }) => {
    needHc();
    const pv = hcPreviews && preview != null ? preview : null;
    hc.calls.push({ op: 'withdraw', args: { mediaId, ...(pv ? { preview: pv } : {}) } });
    hcFail('withdraw', { mediaId, ...(pv ? { preview: pv } : {}) });
    if (typeof mediaId !== 'string') throw hostError('ERR_INVALID', 'mediaId expected');
    if (pv != null && !HC_PREVIEWS.includes(pv)) throw hostError('ERR_INVALID', 'preview: small or large');
    let removed = false;
    for (const [sha, o] of hc.offers) if (o.mediaId === mediaId && (o.preview || null) === pv) { hc.offers.delete(sha); removed = true; }
    return { removed };
  };
  /** the sha256 a hint is asked for — only of this plugin's offers (else null); bad input throws */
  const hcHintSha = (w) => {
    let sha = typeof w.sha256 === 'string' ? w.sha256.toLowerCase() : null;
    if (!sha && typeof w.mediaId === 'string') {
      if (hcPreviews && w.preview != null) {
        if (!HC_PREVIEWS.includes(w.preview)) throw hostError('ERR_INVALID', 'preview: small or large');
        return hcPreviewSha(w.mediaId, w.preview);
      }
      sha = hcShaOf(w.mediaId);
      if (!sha) throw hostError('ERR_NOT_FOUND', 'no such media of this plugin');
    }
    if (typeof sha !== 'string' || !HC_SHA_RE.test(sha)) throw hostError('ERR_INVALID', 'sha256: 64 hex characters');
    return sha;
  };
  api['homeCache.lanHint'] = async ({ sha256, mediaId, preview, ref }) => {
    needHc();
    const w = { sha256, mediaId, ...(hcPreviews && preview != null ? { preview } : {}) };
    hc.calls.push({ op: 'lanHint', args: { sha256, mediaId, ...(w.preview ? { preview: w.preview } : {}) } });
    hcFail('lanHint', { sha256, mediaId });
    const ctx = typeof ref === 'string' ? hcRefs.get(ref) : null;
    if (!ctx) throw hostError('ERR_NOT_IN_REQUEST', 'lanHint(sha256, req) only while answering that request (req.homeRef)');
    const sha = hcHintSha(w);
    return sha ? hcHint(ctx, sha) : null;
  };
  if (hcPreviews) {
    api['homeCache.lanHints'] = async ({ items, ref }) => {
      needHc();
      hc.calls.push({ op: 'lanHints', args: { items: Array.isArray(items) ? items.map((x) => (x && typeof x === 'object' ? { ...x } : x)) : items } });
      hcFail('lanHints', { items });
      const ctx = typeof ref === 'string' ? hcRefs.get(ref) : null;
      if (!ctx) throw hostError('ERR_NOT_IN_REQUEST', 'lanHints(…, req) only while answering that request (req.homeRef)');
      if (!Array.isArray(items) || items.length > 500) throw hostError('ERR_INVALID', 'items: up to 500');
      return items.map((it) => {
        let sha = null;
        try { sha = hcHintSha(typeof it === 'string' ? { sha256: it } : (it && typeof it === 'object' ? it : {})); } catch { sha = null; }
        return sha ? hcHint(ctx, sha) : null;
      });
    };
  }
  /** the host's hourly dropStaleOffers: offers whose media is gone */
  function hcDropStale() {
    let n = 0;
    for (const [sha, o] of hc.offers) if (!mediaStore.has(o.mediaId)) { hc.offers.delete(sha); n++; }
    return n;
  }
  // ─── internet at home (GateControl ≥ 1.231.0, src/services/homeInternet.js; tools/testing/mock-home-internet.js) ───
  const hi = mockHomeInternet.install({ opts, perms, atLeast, enabledUser, hostError, personCtx });
  Object.assign(api, hi.api);
  // ─── Drucken & Scannen (GateControl ≥ 1.236.0, src/services/homePrint.js; tools/testing/mock-print.js) ───
  const pr = mockPrint.install({ opts, perms, atLeast, enabledUser, hostError, mediaStore });
  Object.assign(api, pr.api);
  // ─── Fernzugriff (GateControl ≥ 1.281.0, src/services/remote; tools/testing/mock-remote.js) ───
  const rm = mockRemote.install({ opts, perms, atLeast, enabledUser, hostError, license, personCtx, deviceList });
  Object.assign(api, rm.api);
  // ─── DNS-Schutz (GateControl ≥ 1.264.0, src/services/vpnDns.js; tools/testing/mock-vpn-dns.js) ───
  const vd = mockVpnDns.install({ opts, perms, atLeast, enabledUser, hostError, personCtx, logs, wire, homeInternet: hi.state.state,
    groupExists: (id) => groupStore.has(id),
    groupUsers: (ids) => { const out = new Set(); for (const id of ids) if (groupStore.has(id) && !groupStore.get(id).archived) for (const u of totalIds(id)) if (enabledUser(u)) out.add(u); return out; } });
  Object.assign(api, vd.api);
  // ─── the user profile (GateControl ≥ 1.280.0, src/services/profile.js; tools/testing/mock-profile.js) ───
  const pf = mockProfile.install({ opts, perms, atLeast, enabledUser, hostError, personCtx, wire });
  Object.assign(api, pf.api);
  // ─── „Wer sieht dein Bild?“ (GateControl ≥ 1.289.0, src/services/avatars.js; tools/testing/mock-avatars.js) ───
  const av = mockAvatars.install({ opts, perms, atLeast, hostError, personCtx });
  if (av.on) Object.assign(api, av.api);
  // ─── „Meine Orte“ (GateControl ≥ 1.298.0, src/services/places.js; tools/testing/mock-places.js) ───
  const pl = mockPlaces.install({ opts, perms, atLeast, enabledUser, userById: (id) => allUsers.find((u) => u.id === id) || null, hostError, wire,
    pluginId: manifest.id, pluginName: (manifest.name && typeof manifest.name === 'object' ? manifest.name.de || manifest.name.en : manifest.name) || manifest.id });
  Object.assign(api, pl.api);
  // ─── Messenger-Brücken (GateControl preview, src/services/bridges; tools/testing/mock-bridges.js) ───
  const br = mockBridges.install({ opts, perms, enabledUser, hostError, personCtx,
    // gc.bridges version 4: a file of a bridged chat into the plugin's media, a file of the plugin to be sent
    mediaHost: {
      store(buf, { mime, name }) {
        needMedia();
        if (buf.length > media.maxBytes) throw hostError('ERR_MEDIA_TOO_LARGE', 'file too large');
        if (!buf.length) throw hostError('ERR_MEDIA_EMPTY', 'the file is empty');
        let type = String(mime || '').split(';')[0].trim().toLowerCase();
        if (!typeAllowed(media.types, type) && typeAllowed(media.types, 'application/octet-stream') && !/^(image|audio|video)\//.test(type)) type = 'application/octet-stream';
        if (!typeAllowed(media.types, type)) throw hostError('ERR_MEDIA_TYPE', `type not allowed: ${type}`);
        if (mediaUsage().bytes + buf.length > mediaQuota) throw hostError('ERR_MEDIA_QUOTA', 'quota exceeded');
        const id = require('node:crypto').randomBytes(16).toString('hex');
        const n = mediaName(name);
        mediaStore.set(id, { mime: type, bytes: buf.length, owner: null, data: Buffer.from(buf), claimed: false, createdAt: Date.now(), name: n });
        const sc = scanThrow(scanNew(id, 'bridge'));
        return { mediaId: id, mime: type, bytes: buf.length, name: n, ...scanAnswer(sc) };
      },
      servable(id) {
        needMedia();
        if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) throw hostError('ERR_INVALID', 'media.mediaId: a media id');
        const m = mediaStore.get(id);
        if (!m) throw hostError('ERR_NOT_FOUND', 'no such media of this plugin');
        needServable(m);
        return m;
      },
    } });
  Object.assign(api, br.api);

  // ─── Funk (GateControl with phase 3c step 2, src/services/homeRadio.js): gc.radio.sensors() ───
  // Opt-in: opts.radio { sensors: [sensor] | () => [sensor] } and permissions.radio: true (an older host ignores the
  // key — no gc.radio). The sensors are what the administrator took over on the gateways (docs/plugins.md "Radio sensors").
  const radioOn = perms.radio === true && !!(opts.radio && typeof opts.radio === 'object');
  api['radio.sensors'] = async () => {
    if (!radioOn) throw hostError('ERR_RADIO_DENIED', 'this plugin has no radio permission');
    const list = typeof opts.radio.sensors === 'function' ? await opts.radio.sensors() : opts.radio.sensors;
    return Array.isArray(list) ? list : [];
  };
  // gc.radio.zigbee() / gc.radio.command(id, set) (GateControl with the radio follow-ups: zigbee2mqtt on the gateways).
  // Opt-in: opts.radio.zigbee { gateways, devices } | () => …, opts.radio.command (id, set) => result (may throw { code })
  const zigbeeOn = radioOn && opts.radio.zigbee !== undefined;
  api['radio.zigbee'] = async () => {
    if (!radioOn) throw hostError('ERR_RADIO_DENIED', 'this plugin has no radio permission');
    const z = typeof opts.radio.zigbee === 'function' ? await opts.radio.zigbee() : opts.radio.zigbee;
    return { gateways: (z && Array.isArray(z.gateways)) ? z.gateways : [], devices: (z && Array.isArray(z.devices)) ? z.devices : [] };
  };
  api['radio.command'] = async (args) => {
    if (!radioOn) throw hostError('ERR_RADIO_DENIED', 'this plugin has no radio permission');
    const a = args && typeof args === 'object' ? args : {};
    if (typeof opts.radio.command !== 'function') return { accepted: true };
    try { return await opts.radio.command(a.id, a.set); } catch (e) { throw hostError((e && e.code) || 'ERR_RADIO_FAILED', (e && e.message) || 'failed'); }
  };
  // GateControl ≥ 1.354.0: the administrator's actions of Gateway › Funk (gc.radio.gateways / pair / pairState /
  // touchlinkScan / touchlinkResult / touchlinkIdentify / touchlinkReset / connectSmarthome). Opt-in: opts.radio.actions
  // { <name>: (gatewayId?, …, o) => result (may throw { code, reason }) } — only the names given exist (like an older
  // host, which has none). `o.actorId` must be an administrator of opts.users (GateControl also wants his request in flight).
  // GateControl ≥ 1.359.0 (Zigbee-Diagnose): events (gatewayId, { actorId, since?, ieee?, limit? }) → { gateway, events }.
  const RADIO_ACTIONS = ['gateways', 'pair', 'pairState', 'touchlinkScan', 'touchlinkResult', 'touchlinkIdentify', 'touchlinkReset', 'connectSmarthome', 'events'];
  const radioActions = radioOn && opts.radio.actions && typeof opts.radio.actions === 'object'
    ? RADIO_ACTIONS.filter((k) => typeof opts.radio.actions[k] === 'function') : [];
  for (const k of radioActions) {
    api['radio.' + k] = async (args) => {
      const a = args && typeof args === 'object' ? args : {};
      const actor = (opts.users || [DEFAULT_USER]).find((u) => u.id === a.actorId);
      if (!actor || actor.role !== 'admin') throw hostError('ERR_FORBIDDEN', 'only an administrator, in a request of his to this plugin');
      const o = { actorId: a.actorId, ...(a.seconds !== undefined ? { seconds: a.seconds } : {}), ...(typeof a.name === 'string' ? { name: a.name } : {}),
        ...(k === 'events' ? Object.fromEntries(['since', 'ieee', 'limit'].filter((x) => a[x] !== undefined).map((x) => [x, a[x]])) : {}) };
      const rest = k === 'gateways' ? [o] : (k === 'touchlinkIdentify' || k === 'touchlinkReset' ? [a.gatewayId, a.ieee, o] : [a.gatewayId, o]);
      try { return await opts.radio.actions[k](...rest); } catch (e) {
        const err = hostError((e && e.code) || 'ERR_RADIO_FAILED', (e && e.message) || 'failed');
        if (e && typeof e.reason === 'string') err.reason = e.reason;
        throw err;
      }
    };
  }

  // ─── Kameras im Heimnetz (GateControl with phase 3c step 4, src/services/homeCameras.js; tools/testing/mock-cameras.js) ───
  const cams = mockCameras.install({ opts, perms, hostError });
  Object.assign(api, cams.api);
  // ─── Videos umwandeln (GateControl with permissions.transcode, src/services/homeTranscode.js; tools/testing/mock-transcode.js) ───
  const tc = mockTranscode.install({ opts, perms, hostError });
  Object.assign(api, tc.api);
  // ─── Hausalarm (GateControl ≥ 1.339.0, src/services/homeAlarm.js; tools/testing/mock-home-alarm.js) ───
  const ha = mockHomeAlarm.install({ opts, perms, atLeast, hostError });
  Object.assign(api, ha.api);

  // Writes of the plugin (host.dbWrites): what the host's storage worker commits — a statement outside BEGIN … COMMIT
  // that changed rows, a COMMIT of a transaction that changed rows, a migration-free db.exec, storage.set (kv.set) and
  // settings.set / setSecret. An UPDATE that sets the values a row already has counts (SQLite writes the row).
  // host.resetDbWrites() empties the list. Tests check that a run without changes writes nothing.
  const dbWrites = [];
  let txOpen = false;
  let txChanges = 0;
  const noteWrite = (name, args, out) => {
    const a = args || {};
    if (name === 'db.query' && a.mode === 'run') {
      const n = (out && Number(out.changes)) || 0;
      if (txOpen) txChanges += n;
      else if (n) dbWrites.push({ kind: 'statement', sql: String(a.sql), changes: n });
    } else if (name === 'db.exec') {
      const sql = String(a.sql || '').trim();
      if (/^(BEGIN|SAVEPOINT)\b/i.test(sql) && !/\b(COMMIT|END)\s*;?\s*$/i.test(sql)) { txOpen = true; txChanges = 0; } else if (/^(COMMIT|END)\b/i.test(sql)) {
        if (txChanges) dbWrites.push({ kind: 'commit', changes: txChanges });
        txOpen = false;
        txChanges = 0;
      } else if (/^ROLLBACK\b/i.test(sql)) { txOpen = false; txChanges = 0; } else if (!txOpen) dbWrites.push({ kind: 'exec', sql });
      else txChanges++;
    } else if (name === 'storage.set') dbWrites.push({ kind: 'kv.set', key: String(a.key) });
    else if (name === 'settings.set' || name === 'settings.setSecret') dbWrites.push({ kind: 'settings.set', key: String(a.key) });
  };
  const call = async (name, args) => {
    const out = wire(await api[name](wire(args)));
    noteWrite(name, args, out);
    return out;
  };

  /** A WebSocket like the host's (EventEmitter: message, close, error; send, close) wired to opts.websocket. */
  async function openWebSocket(url, o) {
    const { url: u, opts: wo } = await call('ws.connect', { url: String(url), opts: { headers: o && o.headers, protocols: o && o.protocols, timeoutMs: o && o.timeoutMs } });
    const sock = new EventEmitter();
    sock.protocol = '';
    sock.closed = false;
    const end = (code, reason) => {
      if (sock.closed) return;
      sock.closed = true;
      setImmediate(() => sock.emit('close', code, reason || ''));
    };
    const peer = {
      url: u, opts: wo,
      send: (m) => { if (!sock.closed) setImmediate(() => { if (!sock.closed) sock.emit('message', Buffer.isBuffer(m) ? Buffer.from(m) : String(m)); }); },
      close: (code = 1000, reason = '') => end(code, reason),
      get closed() { return sock.closed; },
    };
    const h = (await opts.websocket(u, wo, peer)) || {};
    websockets.push(peer);
    sock.send = async (data) => {
      if (sock.closed) throw hostError('ERR_NET', 'websocket is not open');
      if (h.message) await h.message(Buffer.isBuffer(data) ? Buffer.from(data) : String(data));
      return null;
    };
    sock.close = async (code = 1000, reason = '') => {
      if (!sock.closed && h.close) h.close(code, reason);
      end(code, reason);
      return null;
    };
    return sock;
  }
  const log = (level) => (...a) => logs.push({ level, message: a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') });

  // GateControl 1.216.0 (mock-mail.js)
  const mail216 = mockMail.install({ perms, opts, hostError, wire, gc216, gc217, gc219, mediaStore, mediaQuota, mediaUsage, media, capacity: capacityRefusal,
    scanNew: (id) => scanThrow(scanNew(id, 'host')), scanGate });
  const gc = Object.freeze({
    plugin: Object.freeze({ id: manifest.id, version: manifest.version, filesDir }),
    // GateControl ≥ 1.216.0: IMAP / SMTP / MIME / sanitizer (permissions.mail; missing without it)
    ...(mail216.gcMail ? { mail: mail216.gcMail } : {}),
    log: Object.freeze({ debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') }),
    http: Object.freeze({
      fetch: (url, o) => call('http.fetch', { url: String(url), opts: o || {} }),
      /** GateControl ≥ 1.184.0 (only when the test passes a websocket handler, like an older host without it otherwise) */
      ...(opts.websocket ? { websocket: (url, o) => openWebSocket(url, o) } : {}),
      // GateControl ≥ 1.216.0: pictures of mails through the host (permissions.network.images)
      ...(mail216.fetchImage ? { fetchImage: (url, o) => mail216.fetchImage(url, o) } : {}),
      // GateControl ≥ 1.217.0: the json value fetch replaces with a bodyMedia file in base64 (the feature test)
      ...(gc217 ? { MEDIA_BASE64: mockMail.MEDIA_BASE64 } : {}),
    }),
    net: Object.freeze({
      targets: () => call('targets.list', {}),
      fetchTarget: (id, p, o) => call('target.fetch', { target: String(id), index: o && o.index, path: String(p || '/'), opts: o || {} }),
      tcpTarget: async () => { throw hostError('ERR_NET', 'tcpTarget is not mocked; test it against a real GateControl'); },
      udpTarget: async (id, data, o) => {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
        const list = await call('target.udp', { target: String(id), index: o && o.index, port: o && o.port, dataBase64: buf.toString('base64') });
        return list.map((x) => ({ address: x.address, port: x.port, data: Buffer.from(x.dataBase64, 'base64') }));
      },
      discover: async (data, o) => {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
        const list = await call('discover', { dataBase64: buf.toString('base64'), ports: o && o.ports });
        return list.map((x) => ({ address: x.address, port: x.port, data: Buffer.from(x.dataBase64, 'base64') }));
      },
      // GateControl ≥ 1.193.0: a multipart upload of a media file to a home target
      ...(gc193 ? { uploadTarget: (id, p, o) => call('target.upload', { target: String(id), index: o && o.index, path: String(p || '/'), opts: o || {} }) } : {}),
    }),
    // GateControl ≥ 1.211.0: tokens for public endpoints (host.publicRequest)
    ...(gc211 ? {
      publicEndpoints: Object.freeze({
        token: (o) => call('publicEndpoints.token', o && typeof o === 'object' ? o : {}),
        base: () => call('publicEndpoints.base', {}),
      }),
    } : {}),
    // GateControl ≥ 1.193.0
    ...(gc193 ? {
      devices: Object.freeze({ list: (o) => call('devices.list', { userId: o && typeof o === 'object' ? o.userId : o }) }),
      publicLinks: Object.freeze({
        create: (o) => call('publicLinks.create', o && typeof o === 'object' ? o : {}),
        list: (o) => call('publicLinks.list', { ownerUserId: o && typeof o === 'object' ? o.ownerUserId : undefined }),
        get: (token) => call('publicLinks.get', { token }),
        revoke: (token) => call('publicLinks.revoke', { token }),
        ...(gc205 ? {
          events: (token, o) => { const x = o && typeof o === 'object' ? o : {}; return call('publicLinks.events', { token, limit: x.limit, before: x.before }); },
          uploads: (token) => call('publicLinks.uploads', { token }),
        } : {}),
      }),
    } : {}),
    storage: Object.freeze({
      get: (key) => call('storage.get', { key }),
      set: (key, value) => call('storage.set', { key, value }),
      delete: (key) => call('storage.delete', { key }),
      list: (prefix) => call('storage.list', { prefix }),
    }),
    db: Object.freeze({
      query: (sql, params) => call('db.query', { sql, params, mode: 'all' }),
      get: (sql, params) => call('db.query', { sql, params, mode: 'get' }),
      run: (sql, params) => call('db.query', { sql, params, mode: 'run' }),
      exec: (sql) => call('db.exec', { sql }),
    }),
    settings: Object.freeze({
      get: (key) => call('settings.get', { key }),
      all: () => call('settings.all', {}),
      set: (key, value) => call('settings.set', { key, value }),
      setSecret: (key, value) => call('settings.setSecret', { key, value: value == null ? null : String(value) }),
    }),
    users: av.on ? av.gcPart(call) : Object.freeze({ list: () => call('users.list', {}), get: (id) => call('users.get', { id }) }),
    // like the child bootstrap: GateControl ≥ 1.154.0 passes an object on; older ones String() it
    notify: Object.assign((message, o) => (opts.notifyApi !== 'legacy' && message && typeof message === 'object' && !Array.isArray(message)
      ? call('notify', { notification: message })
      : call('notify', { message: String(message), opts: o || {} })),
    // GateControl ≥ 1.191.0: gc.notify.routes (every plugin has it; the host refuses it without permissions.notifySink)
    gc191 ? { routes: Object.freeze({
      get: (x) => { const a = x && typeof x === 'object' ? x : {}; return call('notify.routes.get', { userId: a.userId, lang: a.lang }); },
      set: (x) => { const a = x && typeof x === 'object' ? x : {}; return call('notify.routes.set', { userId: a.userId, topic: a.topic, dest: a.dest }); },
    }) } : {}),
    license: Object.freeze({
      status: () => call('license.status', {}),
      ...(hostAtLeast('1.206.0') ? { info: () => call('license.info', {}), refresh: () => call('license.refresh', {}) } : {}),
    }),
    kiosk: Object.freeze({ allow: (userId, allowed) => call('kiosk.allow', { userId, allowed }), list: () => call('kiosk.list', {}) }),
    // opts.actionsApi: false emulates a host whose child has no gc.actions (feature detection in plugins);
    // GateControl ≥ 1.180.0 (opts.gatecontrol) passes actionId, params, via and interactive on — older child
    // bootstraps drop them like the real ones did
    ...(opts.actionsApi === false ? {} : {
      actions: Object.freeze({
        list: (o) => {
          const x = o && typeof o === 'object' ? o : {};
          return call('actions.list', { userId: x.userId, lang: x.lang, ...(hostAtLeast('1.180.0') ? { interactive: x.interactive } : {}) });
        },
        run: (o) => {
          const x = o && typeof o === 'object' ? o : {};
          return call('actions.run', hostAtLeast('1.180.0')
            ? { userId: x.userId, actionId: x.actionId, plugin: x.plugin, id: x.id, params: x.params, lang: x.lang, state: x.state, via: x.via, interactive: x.interactive }
            : { userId: x.userId, plugin: x.plugin, id: x.id, lang: x.lang, state: x.state });
        },
        ...(hostAtLeast('1.391.0') ? { report: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('actions.report', { runId: x.runId, result: x.result, message: x.message }); } } : {}),
      }),
    }),
    // GateControl ≥ 1.177.0
    media: Object.freeze({
      info: (id) => call('media.info', { id }),
      claim: (id, o) => call('media.claim', { id, ...(o !== undefined ? { opts: o } : {}) }),
      delete: (id) => call('media.delete', { id }),
      usage: () => call('media.usage', {}),
      url: (id, o) => { const x = o && typeof o === 'object' ? o : {}; return call('media.url', { id, user: x.user, ttlS: x.ttlS }); },
      // GateControl ≥ 1.208.0 (media.previews)
      ...(gc208 ? { previews: (ids, o) => { const x = o && typeof o === 'object' ? o : {}; return call('media.previews', { ids: Array.isArray(ids) ? ids : [], user: x.user, ttlS: x.ttlS, ...(gc210 ? { previewOnly: x.previewOnly } : {}) }); } } : {}),
      ...(gc190 ? { fetch: (url, o) => call('media.fetch', { url, opts: o || {} }) } : {}),
      // GateControl ≥ 1.193.0: hand a file to another plugin (its store, unclaimed, owner `user`)
      ...(gc193 ? { handOver: (id, o) => { const x = o && typeof o === 'object' ? o : {}; return call('media.handOver', { id, toPlugin: x.toPlugin, user: x.user }); } } : {}),
      // GateControl ≥ 1.215.0: a copy on the server
      ...(gc215 ? { copy: (id, o) => call('media.copy', { id, opts: o || {} }) } : {}),
      // GateControl ≥ 1.204.0 (media.areas)
      ...(gc204 ? {
        move: (id, o) => call('media.move', { id, opts: o }),
        version: (id) => call('media.version', { id }),
        ...(storageGone ? { restore: (id, from) => call('media.restore', { id, from }) } : {}),
        areas: Object.freeze({
          ensure: (area, o) => call('media.areas.ensure', { area, opts: o || {} }),
          info: (area) => call('media.areas.info', { area }),
          list: () => call('media.areas.list', {}),
          remove: (area) => call('media.areas.remove', { area }),
          scan: (area) => call('media.areas.scan', { area }),
          changes: (area, o) => call('media.areas.changes', { area, opts: o || {} }),
        }),
      } : {}),
    }),
    events: Object.freeze({
      emit: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('events.emit', { users: x.users, type: x.type, data: x.data }); },
    }),
    // GateControl ≥ 1.200.0: person groups — like the child bootstrap every plugin has gc.groups, the host refuses it
    // without permissions.groups (ERR_GROUPS_DENIED); an older host has no gc.groups at all
    ...(gc200 ? {
      groups: Object.freeze({
        list: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('groups.list', { userId: x.userId, kind: x.kind, includeInherited: x.includeInherited, includeArchived: x.includeArchived }); },
        get: (id) => call('groups.get', { id }),
        members: (id, o) => { const x = o && typeof o === 'object' ? o : {}; return call('groups.members', { id, nested: x.nested, roles: x.roles }); },
        isMember: (userId, groupId, o) => { const x = o && typeof o === 'object' ? o : {}; return call('groups.isMember', { userId, groupId, nested: x.nested }); },
        leadersOf: (userId, o) => { const x = o && typeof o === 'object' ? o : {}; return call('groups.leadersOf', { userId, groupId: x.groupId }); },
        ensure: (spec) => { const x = spec && typeof spec === 'object' ? spec : {}; return call('groups.ensure', { key: x.key, name: x.name, kind: x.kind, parentKey: x.parentKey, members: x.members }); },
        remove: (key) => call('groups.remove', { key }),
      }),
    } : {}),
    // the AI service (opts.ai) and cloud accounts (opts.cloud): every plugin of such a host has them, the host refuses
    // them without permissions.ai / permissions.cloudImport (ERR_AI_DENIED / ERR_CLOUD_DENIED)
    ...(aiOn ? {
      ai: Object.freeze({
        available: (o) => call('ai.available', { capability: o && typeof o === 'object' ? o.capability : undefined }),
        status: () => call('ai.status', {}),
        extract: (o) => call('ai.extract', o && typeof o === 'object' ? o : {}),
        generate: (o) => call('ai.generate', o && typeof o === 'object' ? o : {}),
      }),
    } : {}),
    ...(cloudOn ? {
      cloud: Object.freeze({
        available: () => call('cloud.available', {}),
        connectUrl: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('cloud.connectUrl', { user: x.user, provider: x.provider, returnTo: x.returnTo }); },
        connections: (o) => call('cloud.connections', { user: o && typeof o === 'object' ? o.user : undefined }),
        disconnect: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('cloud.disconnect', { user: x.user, connection: x.connection }); },
        list: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('cloud.list', { user: x.user, connection: x.connection, folderId: x.folderId, cursor: x.cursor }); },
        import: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('cloud.import', { user: x.user, connection: x.connection, fileId: x.fileId }); },
      }),
    } : {}),
    // GateControl ≥ 1.228.0: only a plugin with an `edge` section has gc.edge (like the child bootstrap)
    ...(edgeOn ? {
      edge: Object.freeze({
        gateways: () => call('edge.gateways', {}),
        call: (gatewayId, method, params, o) => call('edge.call', { gatewayId, method: String(method), params: params === undefined ? null : params, timeoutMs: o && typeof o === 'object' ? o.timeoutMs : undefined }),
        on: (name, handler) => {
          if (typeof name !== 'string' || !EDGE_EVENT_RE.test(name) || typeof handler !== 'function') throw new TypeError('gc.edge.on(name, handler)');
          const list = edgeHandlers.get(name) || [];
          list.push(handler);
          edgeHandlers.set(name, list);
          return () => { const l = edgeHandlers.get(name) || []; const i = l.indexOf(handler); if (i >= 0) l.splice(i, 1); };
        },
        configure: (gatewayId, data) => call('edge.configure', { gatewayId, data: data === undefined ? null : data }),
        // GateControl ≥ 1.317.0: optional capabilities (plugin.json edge.optionalCapabilities)
        ...(edgeOptionalOn ? {
          capabilities: (gatewayId) => call('edge.capabilities', { gatewayId }),
          requestCapability: (gatewayId, key) => call('edge.requestCapability', { gatewayId, key }),
        } : {}),
      }),
    } : {}),
    // GateControl ≥ 1.228.0: gc.mqtt.accounts only with plugin.json edge.capabilities.mqtt (like the child bootstrap)
    ...(edgeOn && mqttTopics ? {
      mqtt: Object.freeze({
        accounts: Object.freeze({
          create: (gatewayId, o) => call('mqtt.accounts.create', { gatewayId, opts: o && typeof o === 'object' ? o : {} }),
          list: (gatewayId) => call('mqtt.accounts.list', { gatewayId }),
          remove: (gatewayId, username) => call('mqtt.accounts.remove', { gatewayId, username }),
        }),
      }),
    } : {}),
    // GateControl ≥ 1.230.0: gc.homeNetwork with permissions.homePresence (presence) and, ≥ 1.231.0, permissions.homeInternet
    // (internet) — like the child bootstrap
    ...(hnOn || hi.on ? {
      homeNetwork: Object.freeze({
        ...(hi.on ? { internet: hi.gcPart(call) } : {}),
        ...(hnOn ? { presence: Object.freeze({
          list: () => call('homeNetwork.presence.list', {}),
          on: (handler) => {
            if (typeof handler !== 'function') throw new TypeError('gc.homeNetwork.presence.on(handler)');
            hnHandlers.push(handler);
            return () => { const i = hnHandlers.indexOf(handler); if (i >= 0) hnHandlers.splice(i, 1); };
          },
          consent: (userId) => call('homeNetwork.presence.consent', { userId }),
          setConsent: (userId, enabled) => call('homeNetwork.presence.setConsent', { userId, enabled }),
          devices: (userId) => call('homeNetwork.presence.devices', { userId }),
          setCounts: (userId, deviceId, counts) => call('homeNetwork.presence.setCounts', { userId, deviceId, counts }),
        }) } : {}),
      }),
    } : {}),
    // GateControl ≥ 1.236.0: gc.print only with permissions.print (like the child bootstrap)
    ...(pr.on ? { print: pr.gcPart(call) } : {}),
    // GateControl ≥ 1.281.0: gc.remote only with permissions.remote (like the child bootstrap)
    ...(rm.on ? { remote: rm.gcPart(call) } : {}),
    // GateControl ≥ 1.264.0: gc.vpnDns only with permissions.vpnDns (like the child bootstrap)
    ...(vd.on ? { vpnDns: vd.gcPart(call) } : {}),
    ...(br.on ? { bridges: br.gcPart(call) } : {}),
    // GateControl ≥ 1.280.0: gc.profile for every plugin (the host refuses it without permissions.profile)
    ...(pf.on ? { profile: pf.gcPart(call) } : {}),
    // GateControl ≥ 1.298.0: gc.places only with permissions.places (like the child bootstrap)
    ...(pl.on ? { places: pl.gcPart(call) } : {}),
    // GateControl ≥ 1.231.0: gc.homeCache only with permissions.homeCache (like the child bootstrap)
    ...(radioOn ? { radio: Object.freeze({ sensors: () => call('radio.sensors', {}),
      ...(zigbeeOn ? { zigbee: () => call('radio.zigbee', {}), command: (id, set) => call('radio.command', { id, set }) } : {}),
      ...Object.fromEntries(radioActions.map((k) => [k, k === 'gateways' ? (o) => call('radio.gateways', { ...(o || {}) })
        : (k === 'touchlinkIdentify' || k === 'touchlinkReset' ? (id, ieee, o) => call('radio.' + k, { ...(o || {}), gatewayId: id, ieee })
          : (id, o) => call('radio.' + k, { ...(o || {}), gatewayId: id }))])) }) } : {}),
    // gc.cameras only with permissions.cameras and opts.cameras (like the child bootstrap)
    ...(cams.on ? { cameras: cams.gcPart(call) } : {}),
    // gc.transcode only with permissions.transcode and opts.transcode (like the child bootstrap)
    ...(tc.on ? { transcode: tc.gcPart(call) } : {}),
    // gc.homeAlarm only with permissions.homeAlarm (GateControl ≥ 1.339.0 or opts.homeAlarm; like the child bootstrap)
    ...(ha.on ? { homeAlarm: ha.gcPart(call) } : {}),
    ...(hcOn ? {
      homeCache: Object.freeze({
        offer: (o) => call('homeCache.offer', o && typeof o === 'object' ? o : {}),
        withdraw: hcPreviews
          ? (mediaId, o) => call('homeCache.withdraw', { mediaId, ...(o && typeof o === 'object' && o.preview != null ? { preview: o.preview } : {}) })
          : (mediaId) => call('homeCache.withdraw', { mediaId }),
        lanHint: (what, req) => call('homeCache.lanHint', {
          ...(what && typeof what === 'object' ? { mediaId: what.mediaId, ...(hcPreviews && what.preview != null ? { preview: what.preview } : {}) } : { sha256: what }),
          ref: req && typeof req === 'object' && typeof req.homeRef === 'string' ? req.homeRef : null,
        }),
        // GateControl ≥ 1.249.0: previews in the home cache
        ...(hcPreviews ? {
          lanHints: (list, req) => call('homeCache.lanHints', {
            items: Array.isArray(list) ? list.map((w) => (w && typeof w === 'object' ? { mediaId: w.mediaId, ...(w.preview != null ? { preview: w.preview } : {}) } : { sha256: w })) : list,
            ref: req && typeof req === 'object' && typeof req.homeRef === 'string' ? req.homeRef : null,
          }),
          previews: true,
        } : {}),
      }),
    } : {}),
    services: Object.freeze({
      call: (o) => { const x = o && typeof o === 'object' ? o : {}; return call('services.call', { plugin: x.plugin, service: x.service, userId: x.userId, payload: x.payload }); },
      // GateControl ≥ 1.178.0 only (like the child bootstrap of an older host, the function is missing before)
      ...(hostAtLeast('1.178.0') ? {
        available: (pluginId, service) => {
          const x = pluginId && typeof pluginId === 'object' ? pluginId : { plugin: pluginId, service };
          return call('services.available', { plugin: x.plugin, service: x.service });
        },
      } : {}),
    }),
  });

  const entry = path.join(pluginDir, manifest.entry);
  delete require.cache[require.resolve(entry)];
  const plugin = require(entry);
  const hook = async (name, ...a) => (typeof plugin[name] === 'function' ? wire(await plugin[name](...a.map(wire), gc)) : undefined);
  pf.control.bind(plugin, hook);
  pl.control.bind(plugin, hook);
  // gc.bridges version 3: the bridges delivered something → the hook bridgeEvents (fire and forget in the host; awaited here so a test sees the result)
  br.control.onWake(async (payload) => { try { await hook('bridgeEvents', payload); } catch { /* like the host: the answer is ignored */ } });

  // the default req.user: the first user as a session knows it (no gc.users face fields)
  const sessionUser = () => (users[0] ? { id: users[0].id, name: users[0].name, role: users[0].role } : DEFAULT_USER);

  // ─── GateControl ≥ 1.177.0: the routes around media, services of this plugin ───
  const mediaRange = (m, range) => {
    if (range == null || range === '') return null;
    const r = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(String(range).trim());
    if (!r || (r[1] === '' && r[2] === '')) return null;
    let start;
    let end;
    if (r[1] === '') { const nn = Number(r[2]); if (nn === 0) return false; start = Math.max(0, m.bytes - nn); end = m.bytes - 1; } else { start = Number(r[1]); end = r[2] === '' ? m.bytes - 1 : Math.min(Number(r[2]), m.bytes - 1); }
    return start >= m.bytes || end < start ? false : { start, end };
  };
  const mediaAnswer = (m, range) => {
    const rg = mediaRange(m, range);
    if (rg === false) return { status: 416, headers: { 'content-range': `bytes */${m.bytes}` }, body: Buffer.alloc(0) };
    const { start, end } = rg || { start: 0, end: m.bytes - 1 };
    const headers = { 'content-type': m.mime, 'accept-ranges': 'bytes', 'content-length': String(end - start + 1) };
    if (rg) headers['content-range'] = `bytes ${start}-${end}/${m.bytes}`;
    const inline = /^(?:image|audio|video)\//.test(m.mime);
    if (m.name) {
      const ascii = m.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
      headers['content-disposition'] = `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(m.name)}`;
    } else if (!inline) headers['content-disposition'] = 'attachment';
    return { status: rg ? 206 : 200, headers, body: m.data.subarray(start, end + 1) };
  };
  const notFound = () => ({ status: 404, headers: {}, body: Buffer.alloc(0) });
  const previewAnswer = (id, m, size) => {
    const sz = size == null || size === '' ? 'small' : size;
    if (sz !== 'small' && sz !== 'large') return { status: 400, headers: {}, body: Buffer.alloc(0) };
    if (!previewState(m)) return notFound();
    if (m.preview == null) m.preview = 'server';
    return { status: 200, headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' }, body: Buffer.from(`preview:${id}:${sz}`) };
  };

  return {
    manifest, gc, plugin, logs, notifications, fetches, websockets, kv, settings, filesDir, kiosk, actionRuns, actionReports,
    /** the plugin's database writes (see noteWrite above) and a reset */
    dbWrites, resetDbWrites() { dbWrites.length = 0; },
    media: mediaStore, mediaCopies, events, serviceCalls,
    /** GateControl ≥ 1.216.0 (mock-mail.js): IMAP sessions opened, SMTP sends, pictures fetched */
    mailSessions: mail216.records.mailSessions, mailSent: mail216.records.mailSent, imageFetches: mail216.records.imageFetches,
    /** GateControl ≥ 1.217.0: every smtp.verify ({ host, port, security, user }) */
    mailVerified: mail216.records.mailVerified,
    /** GateControl ≥ 1.219.0: every gc.mail.dav.request ({ url, method, headers, body, auth: { user } | { bearer: true } | null }) */
    davRequests: mail216.records.davRequests,
    /** GateControl ≥ 1.177.0: an upload of an app or a frame (PUT …/plugins/<id>/media) → { status, body } */
    async upload(user, data, mime, o = {}) {
      if (!media) return { status: 404, body: { ok: false, code: 'not_found' } };
      if (gc190 && media.uploads === false) return { status: 403, body: { ok: false, code: 'uploads_disabled' } };
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data == null ? '' : data));
      // GateControl ≥ 1.193.0 tests: o.bytes claims a bigger file than the buffer (no 2 GB in memory)
      const bytes = Number.isSafeInteger(o.bytes) && o.bytes >= buf.length ? o.bytes : buf.length;
      const type = String(mime || '').split(';')[0].trim().toLowerCase();
      if (!typeAllowed(media.types, type)) return { status: 415, body: { ok: false, code: 'unsupported_type' } };
      if (!bytes) return { status: 411, body: { ok: false, code: 'length_required' } };
      if (bytes > media.maxBytes) return { status: 413, body: { ok: false, code: 'too_large' } };
      if (mediaUsage().bytes + bytes > mediaQuota) return { status: 507, body: { ok: false, code: 'quota_exceeded' } };
      // GateControl ≥ 1.204.0 (media.areas): no room on this server / for a failing storage target (host.mediaCapacity)
      if (capacityRefusal()) return { status: capacityRefusal() === 'server_full' ? 507 : 503, body: { ok: false, code: capacityRefusal() } };
      const id = require('node:crypto').randomBytes(16).toString('hex');
      mediaStore.set(id, { mime: type, bytes, owner: user && user.id != null ? user.id : null, data: Buffer.from(buf), claimed: false, createdAt: Date.now() });
      // the virus scan (opts.scan): deleted at once → 422, the scanner away with "Uploads anhalten" → 503
      const sc = scanNew(id, 'upload');
      if (sc && sc.deleted) return { status: 422, body: { ok: false, code: 'infected', finding: sc.finding } };
      if (sc && sc.hold) return { status: 503, body: { ok: false, code: 'scan_unavailable' } };
      return { status: 200, body: { ok: true, mediaId: id, mime: type, bytes, ...scanAnswer(sc) } };
    },
    /**
     * GateControl ≥ 1.211.0: a request to /plugin-public/<id>/<path> as routes/pluginPublic.js answers it —
     * req = { method, path, query: { access_token, … }, headers, body (Buffer, a POST / PUT body) } →
     * { status, headers, json | text | body (Buffer of a media answer) | form }. 404 without the permission,
     * 401 for a missing / wrong / expired token or another path, 413 for a body over maxBodyBytes; a body becomes an
     * unclaimed media file of the token's person, deleted again when the hook fails or answers ≥ 400 unclaimed.
     */
    async publicRequest(req) {
      const decl = gc211 ? peDecl() : null;
      if (!decl) return { status: 404, headers: {}, text: 'not found' };
      const method = String(req.method || 'GET').toUpperCase();
      const p = String(req.path || '').replace(/^\/+/, '');
      const q = { ...(req.query || {}) };
      const tok = peVerify(q.access_token || (/^Bearer (\S+)$/.exec(String((req.headers || {}).authorization || '')) || [])[1], p);
      const who = tok ? users.find((u) => u.id === tok.user) : null;
      if (!tok || !who) return { status: 401, headers: {}, text: 'unauthorized' };
      delete q.access_token;
      let body = null;
      if ((method === 'POST' || method === 'PUT') && req.body && req.body.length) {
        if (!decl.maxBodyBytes || !media || req.body.length > decl.maxBodyBytes) return { status: 413, headers: {}, text: 'too_large' };
        const id = require('node:crypto').randomBytes(16).toString('hex');
        mediaStore.set(id, { mime: 'application/octet-stream', bytes: req.body.length, owner: who.id, data: Buffer.from(req.body), claimed: false, createdAt: Date.now() });
        body = { mediaId: id, bytes: req.body.length, mime: 'application/octet-stream', sha256: require('node:crypto').createHash('sha256').update(req.body).digest('hex') };
      }
      const drop = () => { if (body && mediaStore.has(body.mediaId) && !mediaStore.get(body.mediaId).claimed) mediaStore.delete(body.mediaId); };
      const headers = {};
      for (const [k, v] of Object.entries(req.headers || {})) if (/^x-[a-z0-9-]+$/i.test(k) || /^content-(type|length)$/i.test(k)) headers[k.toLowerCase()] = String(v);
      // like GateControl: url / originalUrl without the token; proofUrl (as called) only for a request with X-WOPI-Proof
      const qs = new URLSearchParams(req.query || {}).toString();
      const plainQs = new URLSearchParams(q).toString();
      const originalUrl = `/plugin-public/${manifest.id}/${p}` + (plainQs ? '?' + plainQs : '');
      const signed = Object.keys(req.headers || {}).some((k) => /^x-wopi-proof(old)?$/i.test(k));
      const proofUrl = signed ? `https://gc.example.com/plugin-public/${manifest.id}/${p}` + (qs ? '?' + qs : '') : null;
      let out;
      try {
        out = await hook('publicRequest', { method, path: '/' + p, query: q, headers, user: { id: who.id, name: who.name, role: who.role }, token: tok, body,
          url: 'https://gc.example.com' + originalUrl, originalUrl, proofUrl, lang: 'de' });
      } catch (e) { drop(); return { status: 502, headers: {}, text: 'plugin unavailable', error: e }; }
      if (!out || typeof out !== 'object') { drop(); return { status: 502, headers: {}, text: 'invalid plugin answer' }; }
      const status = out.status == null ? 200 : out.status;
      if (status >= 400) drop();
      const h = {};
      for (const [k, v] of Object.entries(out.headers || {})) if (/^x-[a-z0-9-]+$/i.test(k)) h[k.toLowerCase()] = String(v);
      if (out.form) return { status: 200, headers: h, form: out.form };
      if (out.media) {
        const m = mediaStore.get(out.media);
        return m ? { status: 200, headers: h, body: Buffer.from(m.data) } : { status: 404, headers: h, text: 'not found' };
      }
      if (out.text != null) return { status, headers: h, text: out.text };
      return { status, headers: h, json: out.json };
    },
    /** GateControl ≥ 1.193.0: what this plugin handed over (gc.media.handOver) and uploaded to home targets */
    handOvers,
    uploads,
    /** GateControl ≥ 1.193.0: another mock host hands a file to this plugin (used by its gc.media.handOver) */
    _receiveHandOver: (f) => receiveHandOver(f),
    /** GateControl ≥ 1.193.0: the public links of this plugin (token → link) and the administrator's switch */
    publicLinks,
    setPublicLinks(on) { publicLinksOn = on === true; },
    /** GateControl ≥ 1.205.0: the administrator's second switch "Links ohne Ablaufdatum" (off ends every such link) */
    setPublicLinksUnlimited(on) {
      publicLinksUnlimited = on === true;
      if (!publicLinksUnlimited) for (const l of publicLinks.values()) if (l.expiresAt == null) l.revoked = true;
    },
    /** GateControl ≥ 1.205.0: a visitor uploads a file through an upload link (PUT /s/<token>/u) */
    async publicLinkUpload(token, o = {}) {
      const l = publicLinks.get(token);
      if (!l || perms.publicLinks !== true || !publicLinksOn) return { status: 404, code: 'not_found' };
      if (l.kind !== 'upload') return { status: 404, code: 'not_found' };
      if (linkState(l) !== 'active') return { status: 410, code: linkState(l) };
      const data = Buffer.from(o.data == null ? '' : o.data);
      const name = typeof o.name === 'string' ? o.name.trim() : '';
      if (!name || name.length > 255 || /[\0-\x1f\x7f/\\]/.test(name) || name === '.' || name === '..') return { status: 400, code: 'name' };
      const mime = String(o.mime || 'application/octet-stream').toLowerCase();
      if (!typeAllowed(media.types, mime)) return { status: 415, code: 'type' };
      if (l.upload.types && !l.upload.types.some((t) => (t.startsWith('.') ? name.toLowerCase().endsWith(t) : (t.endsWith('/*') ? mime.startsWith(t.slice(0, -1)) : mime === t)))) return { status: 415, code: 'type' };
      const used = l.uploads.reduce((n, u) => n + u.bytes, 0);
      if (l.uploads.length + 1 > l.upload.maxFiles || used + data.length > l.upload.maxBytes) return { status: 413, code: 'limit' };
      const dot = name.lastIndexOf('.');
      let got = name;
      const at = (n) => (l.path ? `${l.path}/${n}` : n);
      for (let i = 2; pathTaken(l.area, at(got)); i++) got = dot > 0 ? `${name.slice(0, dot)} (${i})${name.slice(dot)}` : `${name} (${i})`;
      const id = require('node:crypto').randomBytes(16).toString('hex');
      const p2 = at(got);
      mediaStore.set(id, { mime, bytes: data.length, owner: l.ownerUserId, data, claimed: true, createdAt: Date.now(), name: got, area: l.area, path: p2 });
      const sc = scanNew(id, 'link');
      if (sc && sc.deleted) return { status: 422, code: 'infected', finding: sc.finding };
      if (sc && sc.hold) return { status: 503, code: 'scan_unavailable' };
      const by = typeof o.by === 'string' && o.by.trim() ? o.by.trim().slice(0, 80) : null;
      const rec = { mediaId: id, name: got, path: p2, uploader: by, bytes: data.length, at: new Date().toISOString() };
      l.uploads.push(rec);
      l.log.push({ id: l.log.length + 1, at: rec.at, kind: 'upload', ip: '203.0.113.0', visitor: 'v-test', name: got, mediaId: id, bytes: data.length, uploader: by });
      await hook('publicLinkEvent', { token, event: 'upload', mediaId: id, name: got, path: p2, uploader: by, bytes: data.length });
      return { status: 200, name: got, mediaId: id, bytes: data.length, ...scanAnswer(sc) };
    },
    /**
     * GateControl ≥ 1.193.0: a visitor of /s/<token> enters a PIN → { status: 200 | 403 (wrong, `left`) | 404 | 410 (ended) }.
     * The fifth wrong PIN locks the link for good (hook publicLinkEvent { token, event: 'locked', file: null, zip: false, downloads }).
     */
    async publicLinkUnlock(token, pin, o = {}) {
      const l = publicLinks.get(token);
      if (!l || perms.publicLinks !== true || !publicLinksOn) return { status: 404 };
      const ev = (event) => hook('publicLinkEvent', { token, event, file: null, zip: false, downloads: linkView(l).downloads });
      const st = linkState(l, o.now || Date.now());
      if (st === 'expired' && !l.expiredSent) { l.expiredSent = true; await ev('expired'); }
      if (st !== 'active') return { status: 410, state: st };
      if (!l.pin || String(pin) === l.pin) { l.pinFailures = 0; return { status: 200 }; }
      l.pinFailures++;
      if (l.pinFailures >= LINK_PIN_FAILS) {
        l.locked = true;
        await ev('locked');
        return { status: 410, state: 'locked' };
      }
      return { status: 403, left: LINK_PIN_FAILS - l.pinFailures };
    },
    /**
     * GateControl ≥ 1.193.0: GET /s/<token>/f/<n> (o.file = n, from 1) or /s/<token>/zip (no o.file) with o.pin for a PIN link
     * → { status, files? }. Each file counts one download (the ZIP one of each), a file at maxDownloads → 410; hook
     * publicLinkEvent { token, event: 'download', file: { id, name } | null, zip, downloads (all files) }.
     */
    async publicLinkDownload(token, o = {}) {
      const l = publicLinks.get(token);
      if (!l || perms.publicLinks !== true || !publicLinksOn) return { status: 404 };
      const u = await this.publicLinkUnlock(token, l.pin ? o.pin : undefined, o);
      if (u.status !== 200) return l.pin && u.status === 403 ? { status: 403 } : u;
      const pick = o.file == null ? l.files : l.files.filter((f) => f.id === String(o.file));
      if (!pick.length) return { status: 404 };
      if (l.maxDownloads != null && pick.some((f) => f.downloads >= l.maxDownloads)) return { status: 410, state: 'used' };
      // the virus scan: a file it holds back is not served (a ZIP with one of them: 423 too)
      if (pick.some((f) => scanGate(mediaStore.get(f.mediaId)))) return { status: 423 };
      const at = new Date(o.now || Date.now()).toISOString();
      for (const f of pick) { f.downloads++; f.lastDownloadAt = at; }
      const zip = o.file == null;
      await hook('publicLinkEvent', { token, event: 'download', file: zip ? null : { id: pick[0].id, name: pick[0].name }, zip, downloads: linkView(l).downloads });
      return { status: 200, files: pick.map((f) => ({ name: f.name, bytes: f.bytes, data: mediaStore.get(f.mediaId).data })) };
    },
    /** GateControl ≥ 1.177.0: GET /api/v1/client/plugins/<id>/media/<mediaId> for this app user → { status, headers, body } */
    async mediaGet(user, mediaId, o = {}) {
      const m = media && typeof mediaId === 'string' ? mediaStore.get(mediaId) : null;
      if (!m) return notFound();
      const viewer = { portal: true, loggedIn: true, app: true, ...user };
      let allowed;
      if (typeof plugin.mediaAccess !== 'function') allowed = m.owner != null && m.owner === viewer.id;
      else { try { allowed = (await hook('mediaAccess', { user: viewer, mediaId, owner: m.owner, mime: m.mime })) === true; } catch { allowed = false; } }
      return allowed ? (lockedAnswer(m) || mediaAnswer(m, o.range)) : notFound();
    },
    /** GateControl ≥ 1.177.0: GET /plugin-media/<token> (a gc.media.url) → { status, headers, body }; ≥ 1.208.0 also …/preview[?size=] */
    async mediaFromUrl(url, o = {}) {
      const r = /^\/plugin-media\/([0-9a-f]{32})\.(\d{1,12})\.(\d{1,12})\.([A-Za-z0-9_-]{22})(\/preview(?:\?size=([a-z]+))?)?$/.exec(String(url || ''));
      if (!r || (r[5] && !gc208)) return notFound();
      const s2 = Math.floor((o.now || Date.now()) / 1000);
      const exp = Number(r[2]);
      // a preview-only token (≥ 1.210.0) opens …/preview, never the file
      const full = urlSig(r[1], exp, Number(r[3])) === r[4];
      const previewOnly = gc210 && !!r[5] && urlSig(r[1], exp, Number(r[3]), '-preview') === r[4];
      if (!(s2 < exp && exp <= s2 + 86400 + 300) || !(full || previewOnly)) return notFound();
      const m = mediaStore.get(r[1]);
      if (m && lockedAnswer(m)) return lockedAnswer(m);
      if (m && r[5]) return previewAnswer(r[1], m, r[6]);
      return m ? mediaAnswer(m, o.range) : notFound();
    },
    /** GateControl ≥ 1.208.0: the server made the preview of a picture (as a request or the background would) */
    previewMade(mediaId) { const m = mediaStore.get(mediaId); if (m && previewRenderable(m) && m.preview == null) m.preview = 'server'; },
    /** GateControl ≥ 1.208.0: the server could not read the picture (no preview, a device may send one) */
    previewNone(mediaId) { const m = mediaStore.get(mediaId); if (m) m.preview = 'none'; },
    /** The virus scan (opts.scan): another scanner for the files from now on — (file, { kind }) → result (see the header) */
    setScanner(fn) { scanner = typeof fn === 'function' ? fn : null; },
    /**
     * The virus scan (opts.scan): a result after the upload answered — { state: 'clean' | 'infected' | 'unscannable' |
     * 'pending' | 'deleted', blocked?, finding? } → the file's state, then the hook mediaScanned (answer ignored).
     */
    async mediaScanned(mediaId, r = {}) {
      if (!scanOn) throw new Error('mock host: mediaScanned needs opts.scan');
      const m = mediaStore.get(mediaId);
      let payload;
      if (r.state === 'deleted') {
        mediaStore.delete(mediaId);
        payload = { mediaId, state: 'deleted', blocked: true, finding: r.finding || null };
      } else {
        if (!m) throw new Error(`mock host: unknown media ${mediaId}`);
        const state = SCAN_STATES.includes(r.state) ? r.state : 'clean';
        m.scan = { state, blocked: r.blocked != null ? !!r.blocked : (state === 'pending' || state === 'infected'), finding: r.finding || null, at: new Date().toISOString() };
        payload = { mediaId, state, blocked: m.scan.blocked, finding: m.scan.finding };
      }
      try { await hook('mediaScanned', payload); } catch { /* fire and forget, like the host */ }
      return payload;
    },
    /** GateControl ≥ 1.208.0: PUT /api/v1/client/plugins/<id>/media/<mediaId>/preview of the uploader's device → { status, body } */
    async previewPut(user, mediaId, data, mime) {
      const m = typeof mediaId === 'string' ? mediaStore.get(mediaId) : null;
      const no = (status, code) => ({ status, body: { ok: false, code } });
      if (!previewsOn() || !m || m.owner == null || !user || m.owner !== user.id) return no(404, 'not_found');
      if (previewRenderable(m) && m.preview !== 'none') return no(409, 'preview_by_server');
      if (!['image/jpeg', 'image/webp', 'image/png'].includes(String(mime || '').split(';')[0].trim().toLowerCase())) return no(415, 'unsupported_type');
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data == null ? '' : data));
      if (!buf.length) return no(411, 'length_required');
      if (buf.length > 512 * 1024) return no(413, 'too_large');
      m.preview = 'client';
      m.previewData = Buffer.from(buf);
      return { status: 200, body: { ok: true, ready: true, source: 'client' } };
    },
    /** GateControl ≥ 1.208.0: GET /api/v1/client/plugins/<id>/media/<mediaId>/preview?size= for this app user → { status, headers, body } */
    async previewGet(user, mediaId, o = {}) {
      const m = typeof mediaId === 'string' ? mediaStore.get(mediaId) : null;
      if (!m || !previewsOn()) return notFound();
      const viewer = { portal: true, loggedIn: true, app: true, ...user };
      let allowed;
      if (typeof plugin.mediaAccess !== 'function') allowed = m.owner != null && m.owner === viewer.id;
      else { try { allowed = (await hook('mediaAccess', { user: viewer, mediaId, owner: m.owner, mime: m.mime })) === true; } catch { allowed = false; } }
      return allowed ? (lockedAnswer(m) || previewAnswer(mediaId, m, o.size)) : notFound();
    },
    /** GateControl ≥ 1.204.0: the areas (Map area → { area, label, quota }) and the NAS journal */
    mediaAreas: areaStore,
    /**
     * GateControl ≥ 1.204.0 (media.areas): 'server_full' | 'storage_unavailable' — new files are refused as GateControl
     * refuses them without room (upload 507 / 503, gc.media.fetch the code, gc.mail ERR_INVALID with the code); null: room
     * again. Files already stored stay readable.
     */
    mediaCapacity(code) {
      if (code != null && code !== 'server_full' && code !== 'storage_unavailable') throw new Error(`mock host: unknown capacity code ${code}`);
      capacityCode = code == null ? null : code;
    },
    mediaJournal: areaJournal,
    /** GateControl ≥ 1.206.0: the licence the plugin sees (change it: tier, seats, licensed, state) and its refreshes */
    license,
    licenseRefreshes,
    /**
     * GateControl ≥ 1.204.0: a scan of a NAS target found changes in `area` (form 'files'), like mediaAreas.scanArea:
     * added → a new claimed file at the path (no owner); changed → the file at the path becomes a version (keep !== false)
     * or goes, a new file takes the path; removed → the file at the path goes. Journal, then the hook mediaChanged.
     * → [{ type, mediaId, previous, path, seq }]
     */
    async mediaScan(area, list) {
      if (!areaStore.has(area)) throw new Error(`mock host: unknown area ${area}`);
      const crypto = require('node:crypto');
      const out = [];
      const at = () => new Date().toISOString();
      const atPath = (p) => [...mediaStore.entries()].find(([, m]) => m.area === area && m.path === p);
      const journal = (type, mediaId, previous, p) => { const seq = ++areaSeq; areaJournal.push({ seq, area, type, mediaId, previous, path: p, at: at() }); return seq; };
      for (const c of list) {
        if (c.type === 'removed') {
          const hit = atPath(c.path);
          if (!hit) continue;
          mediaStore.delete(hit[0]);
          out.push({ type: 'removed', mediaId: hit[0], previous: null, path: c.path, seq: journal('removed', hit[0], null, c.path) });
          continue;
        }
        const data = Buffer.from(c.data == null ? '' : c.data);
        const id = crypto.randomBytes(16).toString('hex');
        const mime = c.mime || 'application/octet-stream';
        let previous = null;
        if (c.type === 'changed') {
          const hit = atPath(c.path);
          if (hit) {
            if (c.keep === false) mediaStore.delete(hit[0]);
            else { hit[1].versionOf = hit[1].path; hit[1].versionAt = at(); hit[1].path = null; previous = hit[0]; }
          }
        }
        mediaStore.set(id, { mime, bytes: data.length, owner: null, data, claimed: true, createdAt: Date.now(), name: c.path.split('/').pop(), area, path: c.path });
        out.push({ type: c.type, mediaId: id, previous, path: c.path, seq: journal(c.type, id, previous, c.path) });
      }
      if (out.length) await hook('mediaChanged', { area, seq: out[out.length - 1].seq, count: out.length });
      return out;
    },
    /** opts.storageGone: the bytes of these files are gone / the files of `area` without bytes are removed for good (see above) */
    mediaGone(ids) { for (const id of ids) mediaStore.get(id).gone = true; },
    async mediaLost(area) {
      const out = [];
      for (const [id, m] of [...mediaStore]) {
        if (!m.gone || m.area !== area) continue;
        mediaStore.delete(id);
        areaJournal.push({ seq: ++areaSeq, area, type: 'removed', mediaId: id, previous: null, path: m.path != null ? m.path : m.versionOf, at: new Date().toISOString(), lost: true });
        out.push(id);
      }
      if (out.length) await hook('mediaChanged', { area, seq: areaSeq, count: out.length });
      return out;
    },
    get asksLost() { return asksLost; },
    /** GateControl ≥ 1.177.0: the hourly clean-up — unclaimed files older than 24 h at `now` go → count */
    mediaCleanup(now = Date.now()) {
      let n = 0;
      for (const [id, m] of mediaStore) if (!m.claimed && m.createdAt <= now - MEDIA_UNCLAIMED_MS) { mediaStore.delete(id); n++; }
      return n;
    },
    /** GateControl ≥ 1.177.0: another plugin calls this plugin's service `name` (services.provides) → the hook's result */
    async callService(name, o = {}) {
      if (!Object.prototype.hasOwnProperty.call(provides, name)) throw hostError('ERR_SERVICE_UNAVAILABLE', 'not in services.provides');
      if (typeof plugin.service !== 'function') throw hostError('ERR_SERVICE_FAILED', 'this plugin offers no services');
      const payload = boundedJson(o.payload, hostAtLeast('1.180.0') ? SERVICE_PAYLOAD_MAX_180 : SERVICE_JSON_MAX, 'ERR_INVALID', 'payload');
      const out = await hook('service', { name, caller: o.caller || 'gatecontrol-other', user: o.user == null ? null : o.user, payload });
      return boundedJson(out === undefined ? null : out, SERVICE_JSON_MAX, 'ERR_SERVICE_FAILED', 'result');
    },
    /**
     * GateControl ≥ 1.191.0: the notification center hands a notification to this plugin as the chat sink (hub.js →
     * hook deliverNotice(payload)). Needs permissions.notifySink: true and opts.gatecontrol ≥ 1.191.0 (else
     * ERR_SINK_DENIED (test)). `p` is filled with defaults: { id, topic, source, sourceLabel, topicLabel, title, body,
     * priority, createdAt, data, imageUrl?, card?, family: [ids], own: [ids], lang }. The answer { covered: [ids] } is
     * read like the host: only ids of family ∪ own count; a throwing hook, a bad answer or one after 10 s covers nobody.
     * → { covered, fallback (the ids the host delivers to the inbox instead), answer, error }; recorded in host.sinkCalls.
     */
    async deliverNotice(p = {}) {
      if (!notifySink) throw hostError('ERR_SINK_DENIED', 'not a chat sink (permissions.notifySink, GateControl 1.191.0) (test)');
      const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => Number.isSafeInteger(x) && x > 0))] : []);
      const payload = {
        id: p.id == null ? sinkCalls.length + 1 : p.id, topic: p.topic || 'plugin:gatecontrol-schule:messages', source: p.source || 'plugin:gatecontrol-schule',
        sourceLabel: p.sourceLabel || 'Schule', topicLabel: p.topicLabel || 'Nachrichten der Schule', title: p.title == null ? 'Mitteilung' : p.title,
        body: p.body == null ? '' : p.body, priority: p.priority || 'normal', createdAt: p.createdAt || new Date().toISOString(), data: p.data || {},
        ...(p.imageUrl ? { imageUrl: p.imageUrl } : {}), ...(p.card ? { card: p.card } : {}),
        family: ids(p.family), own: ids(p.own), lang: p.lang === 'en' ? 'en' : 'de',
      };
      const wanted = new Set([...payload.family, ...payload.own]);
      let answer = null;
      let error = null;
      if (typeof plugin.deliverNotice !== 'function') error = 'no_hook';
      else {
        let timer = null;
        try {
          answer = await Promise.race([hook('deliverNotice', payload), new Promise((_, rej) => { timer = setTimeout(() => rej(hostError('ERR_TIMEOUT', 'deliverNotice took over 10 s')), SINK_TIMEOUT_MS); })]);
        } catch (e) { error = (e && e.code) || 'error'; } finally { clearTimeout(timer); }
      }
      const covered = answer && typeof answer === 'object' && Array.isArray(answer.covered) ? ids(answer.covered).filter((u) => wanted.has(u)) : [];
      const out = { covered, fallback: [...wanted].filter((u) => !covered.includes(u)), answer: answer === undefined ? null : answer, error };
      sinkCalls.push({ payload, ...out });
      return out;
    },
    /**
     * GateControl ≥ 1.191.0: may `user` (an id or { id }, one of opts.users) set family routes? Like chatRoutes.js: no
     * active sink → false; administrators without asking; others: the hook mayRouteToFamily({ user: { id, name, role } })
     * === true within 3 s (a throwing or slow hook, no hook → false).
     */
    async mayRouteToFamily(user) {
      return mayRouteToFamilyOf(user && typeof user === 'object' ? user.id : user);
    },
    /** GateControl ≥ 1.191.0: the stored routes { own: Map(userId → Set(topic)), family: Map(topic → setBy) } */
    routes,
    /** GateControl ≥ 1.191.0: the deliverNotice calls { payload, covered, fallback, answer, error } */
    sinkCalls,
    /**
     * GateControl ≥ 1.200.0 (opts.gatecontrol: '1.200.0'): the person groups. groupStore: id → { id, name, kind, parentId,
     * source, externalId, endsAt, archived, members: Map(userId → { role, source }) }; groupChanges: every change so far
     * ({ type, groupId, userId?, role?, reason? } like groups.events 'change').
     */
    groupStore,
    groupChanges,
    /**
     * Changes made by an administrator / another source (each queues its changes for groupsChanged()):
     * create({ name, kind, parentId, source, key, members }) → id, setMember(id, userId, role), removeMember(id, userId),
     * rename(id, name), move(id, parentId), archive(id) (with its subgroups), unarchive(id),
     * remove(id, { successorUserId }) — asks this plugin's groupDeleting first (not for its own group), like removeWithHooks.
     */
    editGroups: {
      create: (spec) => addGroup(spec || {}).id,
      setMember: (id, userId, role) => { const g = groupOr404(id); const r = role == null ? (g.kind === 'family' ? 'child' : 'member') : role; if (!rolesForKind(g.kind).includes(r)) throw hostError('ERR_INVALID', 'mock host: invalid role'); return setGroupMember(g, userId, r, 'local'); },
      removeMember: (id, userId, reason) => removeGroupMember(groupOr404(id), userId, reason),
      rename: (id, name) => { const g = groupOr404(id); g.name = String(name); queueGroupChange({ type: 'group_renamed', groupId: id }); },
      move: (id, parentId) => { const g = groupOr404(id); g.parentId = parentId == null ? null : groupOr404(parentId).id; queueGroupChange({ type: 'group_moved', groupId: id }); },
      archive: (id) => archiveGroup(groupOr404(id), true),
      unarchive: (id) => archiveGroup(groupOr404(id), false),
      async remove(id, o = {}) {
        const g = groupOr404(id);
        if (childIdsOf(id).length) throw hostError('ERR_INVALID', 'HAS_CHILDREN: delete or move the subgroups first');
        if (g.source !== ownSource) await this._deleting(id, o.successorUserId);
        deleteGroup(g);
      },
      _deleting: async (id, successorUserId) => {
        if (!groupsLevel || typeof plugin.groupDeleting !== 'function') return;
        try { await hook('groupDeleting', { groupId: id, successorUserId: successorUserId == null ? null : successorUserId }); } catch (e) { logs.push({ level: 'warn', message: 'groupDeleting failed: ' + String((e && e.message) || e) }); }
      },
    },
    /**
     * The hook groupsChanged({ changes }) as the host calls it (only with permissions.groups and the hook): `changes`
     * defaults to every change queued since the last call → the changes handed over ([] when none or not called).
     */
    async groupsChanged(changes) {
      const list = changes == null ? pendingGroupChanges.splice(0) : changes;
      if (!groupsLevel || typeof plugin.groupsChanged !== 'function' || !list.length) return [];
      await hook('groupsChanged', { changes: list });
      return list;
    },
    /** The hook groupUsage({ groupId, successorUserId }) read like the host: a list (≤ 50), label required → [{ kind, label, onDelete }]. */
    async groupUsage(groupId, successorUserId = null) {
      if (!groupsLevel || typeof plugin.groupUsage !== 'function') return [];
      let out;
      try { out = await hook('groupUsage', { groupId, successorUserId }); } catch { return []; }
      if (!Array.isArray(out)) return [];
      const txt = (v, max) => { if (typeof v !== 'string') return null; const s = v.replace(/[\0-\x1f\x7f]/g, ' ').trim(); return s ? s.slice(0, max) : null; };
      const name = (manifest.name && typeof manifest.name === 'object' ? manifest.name.de || manifest.name.en : manifest.name) || manifest.id;
      return out.slice(0, 50).filter((e) => e && typeof e === 'object' && txt(e.label, 200)).map((e) => ({ kind: txt(e.kind, 60) || name, label: txt(e.label, 200), onDelete: txt(e.onDelete, 300) }));
    },
    /** The hook groupDeleting({ groupId, successorUserId }) (failures are only logged, like the host). */
    groupDeleting(groupId, successorUserId = null) { return this.editGroups._deleting(groupId, successorUserId); },
    /** Hook devicesChanged (see the header): removed / blocked app tokens and new ones of the people. */
    async devicesChanged(change = {}) {
      const norm = (list, removed) => (Array.isArray(list) ? list : []).map((x) => {
        const o = x && typeof x === 'object' ? x : { id: x };
        const id = typeof o.id === 'number' ? String(o.id) : o.id;
        if (typeof id !== 'string' || !DEVICE_ID_RE.test(id)) throw hostError('ERR_INVALID', 'mock host: invalid device id');
        const ok = removed ? ['revoked', 'user_disabled', 'user_deleted', 'owner_changed'] : ['created', 'user_enabled', 'owner_changed'];
        const reason = o.reason == null ? (removed ? 'revoked' : 'created') : o.reason;
        if (!ok.includes(reason)) throw hostError('ERR_INVALID', 'mock host: invalid reason ' + reason);
        return { id, userId: Number.isSafeInteger(o.userId) ? o.userId : null, name: typeof o.name === 'string' ? o.name : null,
          platform: typeof o.platform === 'string' ? o.platform : null, clientType: typeof o.clientType === 'string' ? o.clientType : null, reason };
      });
      const payload = { removed: norm(change.removed, true), added: norm(change.added, false) };
      if (Array.isArray(opts.devices) && payload.removed.length) {
        const gone = new Set(payload.removed.map((r) => r.id));
        for (let i = opts.devices.length - 1; i >= 0; i--) if (gone.has(String(opts.devices[i].id))) opts.devices.splice(i, 1);
      }
      if (perms.devices !== true || typeof plugin.devicesChanged !== 'function') return null;
      await hook('devicesChanged', payload);
      return payload;
    },
    start: () => hook('start'),
    stop: () => hook('stop'),
    tick: () => hook('tick'),
    settingsChanged: (values) => hook('settingsChanged', values),
    /** GateControl ≥ 1.181.0: a callback button of a push was pressed → hook notifyAction({ userId, notificationId, action, data }) */
    async notifyAction(o) {
      if (typeof plugin.notifyAction !== 'function') return undefined;
      return hook('notifyAction', { userId: o.userId, notificationId: o.notificationId == null ? 1 : o.notificationId, action: o.action, data: o.data || {} });
    },
    /**
     * GateControl ≥ 1.185.0: the status lines of the settings page (settingsStatus hook), checked like the
     * host: at most 10, text without control characters (≤ 200), unknown group → null, unknown tone → 'info'
     */
    async settingsStatus(lang = 'de') {
      if (typeof plugin.settingsStatus !== 'function') return [];
      const out = await hook('settingsStatus', { lang: lang === 'en' ? 'en' : 'de' });
      if (!Array.isArray(out)) return [];
      const groups = new Set(((manifest.ui && manifest.ui.settingsGroups) || []).map((g) => g.id));
      const lines = [];
      for (const x of out.slice(0, 10)) {
        if (!x || typeof x !== 'object' || typeof x.text !== 'string') continue;
        const text = x.text.replace(/[\0-\x1f\x7f]/g, ' ').trim().slice(0, 200);
        if (!text) continue;
        lines.push({ group: typeof x.group === 'string' && groups.has(x.group) ? x.group : null, tone: ['ok', 'info', 'warn', 'error'].includes(x.tone) ? x.tone : 'info', text });
      }
      return lines;
    },
    /**
     * An administrator saves the settings page (declared keys only; '' clears a secret, an omitted
     * secret stays): the values are stored, settingsChanged runs, the answer carries the status lines.
     */
    async saveSettings(values, lang = 'de') {
      const defs = new Map(((manifest.ui && manifest.ui.settings) || []).map((d) => [d.key, d]));
      for (const [k, v] of Object.entries(values || {})) {
        const def = defs.get(k);
        if (!def) throw hostError('ERR_INVALID', 'unknown setting ' + k);
        if (def.type === 'secret') {
          if (v == null || v === '') { delete settings[k]; secrets.delete(k); } else { settings[k] = String(v); secrets.add(k); }
        } else settings[k] = v;
      }
      await hook('settingsChanged', values);
      return this.settingsStatus(lang);
    },
    /** portalVisible hook: false hides the portal tab (section = null) or a section for this viewer (no hook → true) */
    async portalVisible(user, section = null) {
      if (typeof plugin.portalVisible !== 'function') return true;
      return (await hook('portalVisible', { user: { portal: true, ...user }, lang: 'de', section })) !== false;
    },
    /** portalTiles hook: declarative Start tiles for this viewer (no hook → []) */
    // a tile's items are checked like the host (GateControl ≥ 1.172.0), the answer is the hook's own
    async portalTiles(user, lang = 'de') {
      if (typeof plugin.portalTiles !== 'function') return [];
      const out = await hook('portalTiles', { user: { portal: true, ...user }, lang });
      if (Array.isArray(out)) for (const t of out) if (t && typeof t === 'object') checkTileItems(t.items, `tile ${JSON.stringify(t.title)}`);
      return out;
    },
    /** the Start tiles as the apps get them (GET /api/v1/client/tiles, without key/plugin): items always a list */
    async clientTiles(user, lang = 'de') {
      const out = typeof plugin.portalTiles === 'function' ? await hook('portalTiles', { user: { portal: true, loggedIn: true, app: true, ...user }, lang }) : [];
      if (!Array.isArray(out)) return [];
      return out.slice(0, 8).filter((t) => t && typeof t === 'object' && tileText(t.title, 60)).map((t) => ({
        section: typeof t.section === 'string' ? t.section : null, title: tileText(t.title, 60), value: tileText(t.value, 40), unit: tileText(t.unit, 12),
        state: TILE_STATES.has(t.state) ? t.state : null, icon: typeof t.icon === 'string' && QA_ICON_RE.test(t.icon) ? t.icon : null,
        items: checkTileItems(t.items, `tile ${JSON.stringify(t.title)}`),
      }));
    },
    /** portalSearch hook: declarative search results for this viewer (no hook → []) */
    portalSearch: async (user, q, lang = 'de') => (typeof plugin.portalSearch === 'function' ? hook('portalSearch', { user: { portal: true, ...user }, lang, q }) : []),
    /** quickActions hook: the app's quick actions for this viewer, checked like the host (no hook → []) */
    async quickActions(user, lang = 'de') {
      if (!perms.portal || typeof plugin.quickActions !== 'function') return [];
      return householdActions(manifest, user, checkQuickActions(await hook('quickActions', { user: { portal: true, loggedIn: true, app: true, ...user }, lang }), gc3171));
    },
    /**
     * runQuickAction hook as the host's route runs it: only an id listed for this viewer → { status, body }.
     * o.via: 'app' (default) | 'notification' (GateControl ≥ 1.169.0: run from a push action); o.automation with
     * o.via '<plugin id>': as another plugin's gc.actions.run (viewer without app, automation: true, via).
     * o.state 'on'|'off' (GateControl ≥ 1.173.0): the target state of a toggle (see the header).
     */
    async runQuickAction(user, id, lang = 'de', o = {}) {
      const auto = o.automation === true;
      const via = auto ? String(o.via || 'gatecontrol-other') : (o.via === 'notification' ? 'notification' : 'app');
      if (auto && (!PLUGIN_ID_RE.test(via) || via === manifest.id)) throw hostError('ERR_INVALID', 'automation via must be another plugin id');
      const viewer = auto
        ? { id: user.id, name: user.name, role: user.role, portal: true, loggedIn: true, automation: true, via }
        : { portal: true, loggedIn: true, app: true, ...user };
      if (!perms.portal || typeof plugin.runQuickAction !== 'function' || typeof id !== 'string' || !QA_ID_RE.test(id)) return { status: 404, body: { ok: false, error: 'not_found' } };
      const listed = householdActions(manifest, viewer, checkQuickActions(await hook('quickActions', { user: viewer, lang }), gc3171));
      const action = listed.find((a) => a.id === id);
      if (!action) return { status: 404, body: { ok: false, error: 'not_found' } };
      const args = { user: viewer, lang, id, via, automation: auto };
      // GateControl ≥ 1.173.0: a target state for a toggle
      if (o.state != null) {
        if (!QA_STATES.has(o.state) || o.control !== undefined || action.kind !== 'toggle') return { status: 400, body: { ok: false, error: 'invalid_state' } };
        if (action.targets) args.target = o.state;
        else if (action.state === o.state) return { status: 200, body: { ok: true, message: null, state: o.state, widget: action.widget, unchanged: true } };
        else if (action.state == null) return { status: 409, body: { ok: false, error: 'state_unknown' } };
      }
      if (o.control !== undefined) {
        // GateControl ≥ 1.171.0: a control of the action's widget; never through gc.actions.run
        if (auto) throw hostError('ERR_INVALID', 'an automation run carries no control');
        const c = typeof o.control === 'string' && action.widget ? action.widget.controls.find((x) => x.id === o.control) : null;
        if (!c) return { status: 400, body: { ok: false, error: 'invalid_control' } };
        if (c.disabled === true) return { status: 409, body: { ok: false, error: 'control_disabled' } };
        const value = controlValue(c, o.value);
        if (value === undefined) return { status: 400, body: { ok: false, error: 'invalid_value' } };
        args.control = c.id;
        args.value = value;
      }
      const out = await hook('runQuickAction', args);
      if (!out || typeof out !== 'object' || Array.isArray(out)) throw hostError('ERR_INVALID', 'runQuickAction must return an object');
      if (out.state != null && !QA_STATES.has(out.state)) throw hostError('ERR_INVALID', `runQuickAction: state ${JSON.stringify(out.state)}`);
      return {
        status: 200,
        body: { ok: out.ok !== false, message: qaText(out.message, 120, 'message', true), state: out.state == null ? null : out.state, widget: checkQuickWidget(out.widget, 'runQuickAction', gc3171), unchanged: false },
      };
    },
    /** appVisible hook (permissions.app + ui.app, GateControl ≥ 1.164.0): called as appVisible(user, gc) with the
        token owner; false (or an error) = no app tab for this person (no hook → true) */
    async appVisible(user) {
      if (typeof plugin.appVisible !== 'function') return true;
      try { return (await hook('appVisible', { portal: true, loggedIn: true, app: true, ...user })) !== false; } catch { return false; }
    },
    /** GateControl ≥ 1.168.0: change a user's colour / picture (as the app's profile does); gc.users answers with it from now on */
    setUserFace(id, face) {
      const i = users.findIndex((u) => u.id === id);
      if (i < 0) throw hostError('ERR_INVALID', 'mock host: unknown user');
      const f = face || {};
      const cur = users[i];
      const next = { ...cur, color: f.color === undefined ? cur.color : f.color, avatarUrl: f.avatarUrl === undefined ? cur.avatarUrl : f.avatarUrl };
      users[i] = { ...cur, ...userFace(next) };
    },
    /** opts.ai: the administrator's side of the AI service (configured, allowed, mediaAllowed, capabilities, budgetLeftCents — change it) and every request */
    ai: aiState,
    aiRequests,
    /**
     * opts.cloud: a person finished the OAuth dialog of `provider` with `account` (the host's /oauth/cloud/callback) →
     * the connection { id, provider, account, connectedAt } of this plugin; cloudRevoke(id): the provider took the
     * consent back (calls → ERR_CLOUD_AUTH). cloudImports / cloudConnectUrls: what the plugin did.
     */
    cloudConnect(userId, provider, account) {
      if (!cloudOn) throw new Error('mock host: no gc.cloud (opts.cloud or GateControl ≥ 1.213.0)');
      const same = cloudConns.find((x) => x.user === userId && x.provider === provider && x.account === account);
      if (same) { same.error = null; return { id: same.id, provider, account, connectedAt: same.connectedAt }; }
      const c = { id: require('node:crypto').randomBytes(12).toString('hex'), plugin: manifest.id, user: userId, provider, account, connectedAt: new Date().toISOString(), error: null };
      cloudConns.push(c);
      return { id: c.id, provider, account, connectedAt: c.connectedAt };
    },
    cloudRevoke(id) { const c = cloudConns.find((x) => x.id === id); if (c) c.error = 'auth'; return !!c; },
    cloudConnections: cloudConns,
    cloudImports,
    cloudConnectUrls,
    /**
     * GateControl ≥ 1.228.0 (plugin.json edge): an event of the edge part on a gateway, or a built-in one ($online,
     * $offline, $started — no seq), to the gc.edge.on handlers → { handled } after they ran (o: { at, seq }).
     * edgeCalls: every gc.edge.call that reached a gateway ({ gatewayId, method, params, timeoutMs });
     * edgeConfigs: gatewayId → the last gc.edge.configure data.
     */
    edgeEvent: (gatewayId, name, data, o) => edgeEvent(gatewayId, name, data, o),
    edgeCalls,
    edgeConfigs,
    /** GateControl ≥ 1.317.0: every gc.edge.requestCapability ({ gatewayId, key, notified }) */
    edgeRequests,
    /** gc.mqtt.accounts: gatewayId → Map username → { username, label, acl, password, createdAt } */
    mqttAccounts,
    /**
     * GateControl ≥ 1.230.0 (permissions.homePresence): the home network (see the head). homeDevice(deviceId, online, { at })
     * is a gateway report → after the gc.homeNetwork.presence.on handlers ran; homePresenceEmit(ev) delivers an event as given;
     * homePresenceIdle() waits for the events a call caused (setConsent, setCounts).
     */
    homeNetwork: hn,
    homePresenceEvents: hnEvents,
    homeDevice: (deviceId, online, o) => homeDevice(deviceId, online, o),
    homePresenceEmit: (ev) => { if (!hnOn) throw new Error('mock host: no gc.homeNetwork'); return hnDeliver(ev); },
    homePresenceIdle: async () => { while (hnPending.size) await Promise.all([...hnPending]); },
    /** GateControl ≥ 1.231.0 (permissions.homeCache): the home cache's stock of this plugin (see the head) */
    homeCache: hc,
    homeCacheDropStale: () => hcDropStale(),
    /** GateControl ≥ 1.231.0 (permissions.homeInternet): { state, log, people } — see tools/testing/mock-home-internet.js */
    homeInternet: hi.state,
    homeInternetSet: (userId, x) => hi.hostSet(userId, x),
    /** GateControl ≥ 1.236.0 (permissions.print): { devices, jobs, scans, discovers, retrusted, calls } — see tools/testing/mock-print.js */
    print: pr.state,
    printJob: (id, x) => pr.setJob(id, x || {}),
    /** GateControl ≥ 1.281.0 (permissions.remote): { tickets, live, rows, vault, listeners, wakes, calls } — see tools/testing/mock-remote.js */
    remote: rm.state,
    remoteOpen: (ref, x) => rm.open(ref, x),
    /** gc.remote version 3: the person opened a playback ticket / a terminal aborted before it was ready */
    remoteView: (ref) => rm.view(ref),
    remoteAbortTerm: (ref, reason) => rm.abortTerm(ref, reason),
    /** gc.remote version 4: both sides of a screen relay are there / the relay ends */
    remoteScreenStart: (ref, x) => rm.screenStart(ref, x),
    remoteScreenEnd: (ref, reason) => rm.screenEnd(ref, reason),
    remoteScreenMode: (ref, reason) => rm.screenMode(ref, reason),
    remoteClose: (sessionId, reason) => rm.close(sessionId, reason),
    remoteVaultSeed: (entry, source) => rm.vaultSeed(entry, source),
    /** gc.remote version 9: the Linux agent redeemed the code of an enrollment ticket / its first WireGuard handshake */
    remoteEnrollRedeem: (ticket, x) => rm.enrollRedeem(ticket, x),
    /** the code of a plan, made by GateControl: { ticket, code } */
    remoteEnrollIssue: (userId, name) => rm.enrollIssue(userId, name),
    /** the code of a ticket ran out unused */
    remoteEnrollExpire: (ticket) => rm.enrollExpire(ticket),
    remoteEnrollHandshake: (ticket) => rm.enrollHandshake(ticket),
    remoteUnreadable: (handle) => rm.setUnreadable(handle),
    /** gc.remote version 11: fire the hooks gatewaySshChanged / coreKeyChanged (state in host.remote.core) */
    remoteGatewaySsh: (ev) => rm.fireGatewaySsh(ev),
    remoteCoreKey: (ev) => rm.fireCoreKey(ev),
    /** the old app API /api/v1/client/rdp* through the core's facade: { status, body } | { handled: false } */
    clientFacade: (op, x) => rm.facade(hook, op, x),
    /** hook assistantAction (plugin.json assistantActions): GateControl calls it for a step of the KI-Assistent, outside any request of a person */
    assistantAction: (payload) => hook('assistantAction', payload),
    /** GateControl ≥ 1.264.0 (permissions.vpnDns): the DNS protection as GateControl knows it — see tools/testing/mock-vpn-dns.js */
    vpnDns: vd.state,
    /** GateControl's messenger bridges (permissions.bridges, opts.bridges): { state, confirm, expire, logOut, setHost, oddStep } — see tools/testing/mock-bridges.js */
    bridges: br.control,
    /** GateControl ≥ 1.280.0 (opts.profile): { set, changed, myData, calls } — see tools/testing/mock-profile.js */
    profile: pf.control,
    /** GateControl ≥ 1.289.0 (opts.avatarVisibility): „Wer sieht dein Bild?“ { level, set, calls } — see tools/testing/mock-avatars.js */
    avatarVisibility: av.control,
    /** GateControl ≥ 1.298.0 (opts.places): „Meine Orte“ { add, update, remove, seed, changed, usage, all, calls } — see tools/testing/mock-places.js */
    places: pl.control,
    vpnDnsSet: (x) => vd.hostSet(x || {}),
    vpnDnsEvent: (ev) => vd.hostEvent(ev),
    vpnDnsExpire: (now) => vd.hostExpire(now),
    vpnDnsLog: (entry) => vd.hostLog(entry),
    /** `vpnDns` of GET /api/v1/client/permissions: { plugin, state } | null */
    vpnDnsClientInfo: () => vd.clientInfo(manifest.id, vd.on && perms.app === true),
    /** `dnsProtection` of GET /api/v1/client/permissions (GateControl ≥ 1.265.0): { plugin, enabled, state } | null */
    vpnDnsProtectionInfo: () => vd.clientPlugin(manifest.id, vd.on && perms.app === true),
    printScanPages: (id, pages, x) => pr.scanPages(id, pages, x),
    printOcr: (id, x) => pr.setOcr(id, x || {}),
    /** Kameras: the hook cameraEvent ({ id, cameraId, camera, gatewayId, kind, kinds, phase, at, nobodyHome, clip }) */
    cameraEvent: (ev) => cams.deliver(ev),
    /** Kameras: what the host holds (cameras, calls, passwords it was given) */
    cameras: cams.state,
    /** Videos umwandeln (opts.transcode): { state, gateway, report, job, finish, fail, calls } — see tools/testing/mock-transcode.js */
    transcode: tc.control,
    /** Hausalarm (opts.homeAlarm or GateControl ≥ 1.339.0): { state, raise, store, reset } — see tools/testing/mock-home-alarm.js */
    homeAlarm: ha.control,
    /** legacyImport hook: the host hands over the built-in data (first-party plugins only) */
    legacyImport: (snapshot) => hook('legacyImport', snapshot),
    /**
     * connectFromGateway hook (GateControl ≥ 1.351.0, "Im Smart Home einbinden" on a gateway): { target, index, name, unlocked }
     * → the plugin's answer with supported: true, or { supported: false } without the hook (as the host's bootstrap)
     */
    connectFromGateway: async (payload) => {
      if (typeof plugin.connectFromGateway !== 'function') return { supported: false };
      const out = await hook('connectFromGateway', payload);
      return Object.assign({}, out && typeof out === 'object' ? out : { ok: false }, { supported: true });
    },
    /**
     * zigbeeDiag hook (GateControl ≥ 1.359.0, tab "Funk" › "Zigbee-Diagnose"): { gatewayId, devices: [{ mac, name }] }
     * → the plugin's answer, or null without the hook (GateControl then shows deCONZ's names and no rooms)
     */
    zigbeeDiag: async (payload) => (typeof plugin.zigbeeDiag === 'function' ? hook('zigbeeDiag', payload) : null),
    /** keys stored with gc.settings.setSecret */
    secrets,
    /** req = { method, path, query, body, user, lang } (defaults filled in); returns { status, json | html … } */
    async request(req) {
      const q = { method: 'GET', query: {}, body: null, user: sessionUser(), lang: 'de', ...req };
      // GateControl ≥ 1.329.0 (services/household.js): a household device (user.household, a GateControl TV that belongs
      // to nobody) reaches only what plugin.json app.household.api declares — the core answers before the plugin
      if (q.user && typeof q.user === 'object' && q.user.household === true && q.user.app === true) {
        const d = householdDecl(manifest);
        if (!d || !d.api.length) return { status: 404, json: { ok: false, code: 'not_found', reason: 'plugin_unavailable' } };
        if (!householdApiAllowed(d, q.method, q.path)) return { status: 403, json: { ok: false, code: 'household_not_allowed', error: 'household_not_allowed' } };
      }
      // like GateControl: the asking device (user.device) only for plugins with permissions.devices
      if (q.user && typeof q.user === 'object' && 'device' in q.user && perms.devices !== true) {
        q.user = { ...q.user };
        delete q.user.device;
      }
      // GateControl ≥ 1.264.0: the asking device's VPN peer (user.peerId) only for plugins with permissions.vpnDns
      if (q.user && typeof q.user === 'object' && 'peerId' in q.user && !vd.on) {
        q.user = { ...q.user };
        delete q.user.peerId;
      }
      // GateControl ≥ 1.230.0 (routes/api/plugins.js forwarder): a signed-in person's request runs in the person context
      // (gc.homeNetwork.presence.setConsent / setCounts / devices of that person only)
      const u = q.user && typeof q.user === 'object' ? q.user : null;
      const person = !!u && u.loggedIn !== false && !u.kiosk && !u.automation && Number.isSafeInteger(u.id) && u.id > 0;
      const kind = String(q.method).toUpperCase() !== 'GET' && String(q.method).toUpperCase() !== 'HEAD' ? 'write' : 'read';
      if (person) { const e = personCtx.get(u.id) || { read: 0, write: 0 }; e[kind]++; personCtx.set(u.id, e); }
      // GateControl ≥ 1.231.0: req.homeRef (plugins/requestRefs.js) — only for a plugin with permissions.homeCache; the
      // test's `home: true` = the client is in the home network of a gateway (never part of the plugin's request)
      const home = q.home === true;
      // Kameras: the test's `vpn: true` = the request comes through the VPN (live video for gc.cameras.live)
      const vpn = q.vpn === true;
      delete q.home;
      delete q.vpn;
      delete q.homeRef;
      let ref = null;
      if (hcOn || cams.on || perms.vpnDnsPages === true) {
        ref = require('node:crypto').randomBytes(16).toString('hex');
        hcRefs.set(ref, { userId: u && Number.isSafeInteger(u.id) ? u.id : null, home });
        cams.state.refs.set(ref, { vpn });
        vd.homeRefs.set(ref, { userId: u && Number.isSafeInteger(u.id) ? u.id : null, home });
        q.homeRef = ref;
      }
      try {
        const r = await hook('request', q);
        return { status: 200, ...r };
      } finally {
        if (ref) { hcRefs.delete(ref); cams.state.refs.delete(ref); vd.homeRefs.delete(ref); }
        if (person) { const e = personCtx.get(u.id); e[kind]--; if (!e.read && !e.write) personCtx.delete(u.id); }
      }
    },
    /** view = { view: 'page'|'portal', page, section, user, lang, loggedIn } */
    render: (view) => hook('render', { view: 'page', page: 'main', user: sessionUser(), lang: 'de', ...view }),
    async close() {
      mail216.closeAll();
      if (db) { db.close(); db = null; }
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

module.exports = { createHost, internetAllowed, hostError, PALETTE };
