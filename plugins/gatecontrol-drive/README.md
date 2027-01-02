# gatecontrol-drive — Drive

The files of the family and the team on one's own storage — this server, a NAS or S3 — with areas and rights,
versions, a trash, links for people without an account and sync with every device. Released with 1.0.0: the portal
tab "Drive", the admin pages and the services for other plugins; the apps follow. Sold as its own subscription
(Familie, Business or Kombi, five people included, more bookable on callmetechie.de), not part of GateControl
Lifetime.

*Deutsch:* Dateien der Familie und des Teams auf dem eigenen Speicher – Bereiche mit Rechten, Versionen, Papierkorb,
Abgleich mit allen Geräten. Details im CHANGELOG.

Needs GateControl ≥ 1.216.0 since 1.15.0 (the services' own limit `maxPerHour`, which older versions refuse; before
1.15.0: ≥ 1.208.0): `media.areas` (an area per Drive area, paths, `gc.media.move` / `version`, a version back
to its path, the NAS journal and the hook `mediaChanged`), `gc.license.info` (tier and seats), `storage.maxMB` 4096,
`permissions.groups: 'read'` (family groups and their roles, groups of team folders), `permissions.events`,
`media.previews` (since 1.1.0: previews of files, `gc.media.previews`), `permissions.devices` (since 1.2.0: the asking
device of an app request, `user.device` — GateControl passes it only with this permission; see "Delete on all
devices"; since 1.6.0 also the device the ransomware protection watches and stops; since 1.18.0 the device whose sync
does not count as opening a file). The photo frame on kiosk devices
(since 1.7.0) shows pictures only with GateControl ≥ 1.210.0 (preview-only URLs); everything else works with 1.208.0.
Vault folders in the portal (since 1.9.0: `GC.keys`, `GC.mediaBytes`) and office in the browser
(`permissions.publicEndpoints`, `GC.openTab`) need GateControl ≥ 1.211.0 — the apps use vaults with 1.208.0.
AI for documents and the import from Google Drive and OneDrive (since 1.8.0) need GateControl's AI service (`gc.ai`,
`permissions.ai`, GateControl ≥ 1.214.0) and cloud accounts (`gc.cloud`, `permissions.cloudImport`, GateControl ≥ 1.213.0);
Drive checks for them at run time
(`typeof gc.ai?.extract === 'function'`, `typeof gc.cloud?.list === 'function'`) and hides both without them. Settings
*doc_ai* (default on), *doc_ai_images* (default off), *cloud_import* (default on).
AI in Drive (since 1.14.0, see "AI in Drive") uses the same AI service; deadlines into the family calendar call the
Familie plugin's service `calendar_add` (`permissions.services: ["gatecontrol-familie:calendar_add"]` — a new permission
the administrator confirms with the update; GateControl ≥ 1.178.0 for `gc.services.available`). Setting
*scan_keep_original* (default on).

The home cache of the gateways (since 1.20.0, see "Home cache"): `permissions.homeCache` and GateControl ≥ 1.231.0
(`gc.homeCache`, feature-detected — an older GateControl ignores the key); "offline verfügbar" works with every version.

Places and people (since 1.16.0, see "Places and people"): place names offline from **GeoNames**
(https://www.geonames.org, `cities1000`, licensed under **CC BY 4.0** — © GeoNames, https://creativecommons.org/licenses/by/4.0/),
shortened to what Drive needs (`server/places.txt.gz`, 2.7 MB); the portal's map is OpenStreetMap through GateControl
(`ui.maps`, © OpenStreetMap contributors). Faces are found only on the devices (YuNet, MIT; SFace, Apache-2.0 — OpenCV
Zoo); Drive keeps and groups their feature vectors, never a picture.

## Areas and rights

| Area | id | Who | Role |
|---|---|---|---|
| Meine Dateien | `mine:<user>` | every person switched on | manage |
| Familie | `family:<group>` | members of a GateControl family group with a family seat | write |
| Kinder · Name | `child:<user>` | the child (family seat) | manage |
| | | its parents with a family seat, while *child_parents_view* is on | read — the child gets a note once a day (topic `child_view`) |
| Team folder | `team:<n>` | people `u:<id>` and groups `g:<id>` an administrator names, with a business seat | read / write / manage |

Roles: `read` (list, download), `write` (also upload, create, rename, move, delete, restore), `manage` (the same; team
folders: reserved for managing members later). An archived team folder is read only.

Each area has its own media area (`u<id>`, `f<group>`, `c<id>`, `t<n>`); an administrator picks its storage under
GateControl › Plugins › Drive › Speicherorte. A file's media lies at the file's path, so on a NAS in the readable form
the files are plain files; changes made there come back through the journal.

## Who may use Drive

An administrator switches people on (`PUT admin/seats/<id> { kind: 'family' | 'business' | null }`). The licence
(`gc.license.info`) says how many: tier `family` (family people only), `business`, `combo` (both, included people
shared); no tier (lifetime, plan) — no limit. At the limit nobody more is switched on (`409 seat_limit`, a kind the
licence lacks: `409 seat_kind`); people already on keep working when the licence gets smaller (`exceeded` in the
overview). Without a valid licence every route but `GET me` answers `403 not_licensed`; a person not switched on gets
`403 no_seat`.

## API

App: `/api/v1/client/plugins/gatecontrol-drive/api/…` · portal: `/api/v1/portal/plugins/gatecontrol-drive/api/…`
(also under `portal/…`). Signed-in people only — never device trust alone (`403 login_required`); a kiosk device
reaches `GET frame` (the photo frame, since 1.7.0) and nothing else (`403 forbidden`). Every answer has `ok`; errors `{ ok: false, code, error }` (+ details).

| Route | Body / query | Answer |
|---|---|---|
| `GET me` | | `me { id, name, seat, deviceId, admin }`, `licence { valid, tier }`, `areas`, `latest` (change log seq), `restored` (since 1.37.5: 16 hex digits without a meaning, another value after every backup that was put in, else always the same; `null`: never one — an app that sees another value than last time keeps what it has before it deletes or replaces anything), `settings`, `limits { maxBytes }`, `wipes` (entries this device has yet to handle, since 1.2.0), `devices` (my devices a new wipe reaches), `features` (since 1.5.0: `['previews', 'wipes', 'textSearch', 'devices', 'deleteAfter', 'emptyFiles']`, since 1.6.0 also `'links'`, `'guard'`, since 1.7.0 `'timeTravel'`, `'takenAt'`, `'photos'`, `'albums'`, `'frame'`, `'storage'`, since 1.8.0 `'docAi'` and `'cloudImport'` — only while GateControl offers the AI service / cloud accounts and they are allowed, see "AI for documents" and "Import"; since 1.9.0 `'vault'` and — while set up — `'office'`, since 1.10.0 `'photosFolder'`, since 1.11.0 `'vaultsApart'`, since 1.12.0 `'bulk'`, — while GateControl's public links are allowed — `'zip'` and `'multiLink'`, with GateControl ≥ 1.215.0 also `'copyServer'` (copies on the server) and `'zipMixed'` (a ZIP and one link of any selection); since 1.13.0 `'photoClasses'` (work photos apart); since 1.14.0 `'photoSearch'` (photos by what is on them) and — with `docAi` — `'docAsk'` (questions to the documents), `'scanDocs'` (scans become documents) and, while the Familie plugin's `calendar_add` is reachable, `'deadlineCalendar'` (see "AI in Drive"); since 1.16.0 `'photoPlaces'` and `'photoPeople'` (see "Places and people"); since 1.17.0 — with `docAi`, while Mail's `calendar_add` is reachable and takes Drive — `'deadlineMailCalendar'` (see "Deadlines into a calendar of Mail"); since 1.18.0 `'overview'` (see "Overview"); since 1.19.0 `'scan'` (file nodes and photo items carry GateControl's virus scan `scan { state, blocked, finding }`, see "Virus scan"); since 1.20.0 `'offline'` and — while GateControl has the home cache (≥ 1.231.0, `permissions.homeCache`) — `'homeCache'` (see "Home cache"); since 1.24.0 — with GateControl ≥ 1.249.0 — `'homeCachePreviews'` (previews in the home cache, see "Home cache"); since 1.25.0 `'mediaFilter'` (`media=image|video` on the photos and the search, `durationMs` on videos); since 1.26.0 `'memoryCollections'` (the page „Erinnerungen“: `GET memories`, `GET memories/photos`, see "Memories"); since 1.28.0 `'memoryPicks'` (`GET overview` `memoryPicks`, see "Overview"); since 1.31.0 `'framePhotos'` (`frame/photos` and `GET frame` from an app device, see "Share for the photo frame"); since 1.32.0 — while the setting `vault_local` is on — `'vaultLocal'` ("Nur auf diesem Gerät", see "Only on this device"); since 1.35.0 `'vaultDelete'` (see "Deleting a vault"); since 1.37.0 `'vaultPurge'` (nothing of a vault goes into the trash, more ways to delete a vault — see "Deleting in a vault")), `settings` (since 1.14.0 also `scanKeepOriginal`), `links { node, drive } \| null` (since 1.6.0, see "Direct links"), `guard { on, locked, incident }` and `incidents` (since 1.6.0, see "Ransomware protection") |
| `GET areas` | | `areas [{ id, kind, label, role, via, rootId, owner, archived, storage { bytes, quota, form, target, state } }]` (+ `docAi` while the feature is on, since 1.14.0 `deadlinesToCalendar` with `deadlineCalendar`, since 1.17.0 `deadlinesTarget` — the viewer's target — and both while the family calendar or a calendar of Mail is reachable; also in `GET me` `areas`) |
| `PATCH areas/<id>` | `{ docAi?: boolean, deadlinesToCalendar?: boolean, deadlinesTarget?: target \| null }` (since 1.8.0 / 1.14.0 / 1.17.0, write in the area) | `{ area: { id, docAi, deadlinesToCalendar?, deadlinesTarget? } }` — AI for documents on / off in this area; new deadlines into the family calendar on their own (the area's switch; Familie not reachable: `409 familie_unavailable`); since 1.17.0 my own target in this area (see "Deadlines into a calendar of Mail") |
| `GET overview` | (since 1.18.0, feature `overview`) | `todo`, `recent`, `memories`, `memoryPicks` (since 1.28.0), `people`, `places`, `activity`, `storage` — the start of Drive in one request (see "Overview") |
| `POST nodes/<id>/opened` | (since 1.18.0) | `204`, no body — the device opened its own copy of the file: only "Zuletzt geöffnet" (see "Overview"; a folder `400 invalid`) |
| `GET nodes/<id>` | | `node` + `path`, `role`, `crumbs [{ id, name }]` |
| `GET nodes/<id>/children` | `sort=name\|mtime\|size\|updated`, `order`, `offset`, `limit` (≤ 1000); since 1.11.0 `vaults=1`, `dirs=1` | `items` (folders first), `total`, `next`, `role` — since 1.11.0 (feature `vaultsApart`) **without vault folders** (their nodes right below a folder outside a vault; `total` counts the same), `vaults=1` lists them as before; inside a vault everything. `dirs=1`: only the folders (no vaults), by name (`order` applies, `sort` not), each with `hasDirs` (live folders below it, vault folders not counted) — the folder tree of the menus |
| `GET nodes/by-path` | `area`, `path` | `node` |
| `POST nodes` | `{ parentId, name, rename? }` | `node` (a folder; `409 exists`, or a free name with `rename`) |
| `PATCH nodes/<id>` | `{ name?, parentId? }` | `node` — rename / move, also into another area one writes to (a vault's folder never moves since 1.11.0: `400 invalid { field: 'parentId' }`) |
| `PATCH nodes/<id>` | `{ deleteAt: <ISO \| ms> \| null, device? }` (since 1.5.0, alone — not with `name` / `parentId`) | `node` — set the mark exactly / end it (see "Delete later") |
| `DELETE nodes/<id>` | `everywhere=1` (since 1.2.0) | `{ id, trashed }` — into the trash; with `everywhere=1` also `wipe { id, devices, files }` (see "Delete on all devices"). A node of a vault (since 1.37.0): gone for good, `purged: true`; the vault's own folder `403 { reason: 'vault_delete' }` (see "Deleting in a vault") |
| `DELETE nodes/<id>` | `after=<seconds>` (1 … 31 536 000), `device?` (since 1.5.0) | `{ id, marked: true, deleteAt, node }` — into the trash later (see "Delete later"); `after=0` is the plain delete |
| `GET nodes/<id>/content` | | `{ url, name, mime, size, mediaId }` — `url` signed for the viewer, 1 h; an empty file (since 1.5.0): `{ url: 'data:<mime>;base64,', size: 0, mediaId: null, empty: true }`; a file the virus scan holds back (since 1.19.0): `423 scan_pending \| quarantined \| scan_blocked { scan }`; since 1.20.0 an app in the home network also gets `lan { url, sha256, tlsSha256, exp }` when a home gateway holds the file (send `X-GC-Local` / `?local=`, see "Home cache"); the viewers of pictures and videos (since 1.21.0: portal, apps) stream from `url` or the app's media route with `Range` (206 / 416, the stored type) |
| `GET offline` · `PUT nodes/<id>/offline` · `DELETE nodes/<id>/offline` | (since 1.20.0, feature `offline`) | "offline verfügbar": `{ items, restored }` (`restored` as in `GET me`) / `{ node }` with `offline`, `offlineAt` / `{ id, offline: false, removed }` (see "Home cache") |
| `GET nodes/<id>/versions` | | `{ current, versions [{ id, rev, size, sha256, at, by }] }` |
| `GET nodes/<id>/versions/<vid>/content` | | `{ url, … }` |
| `POST nodes/<id>/versions/<vid>/restore` | | `node` — the version is current again, the current bytes become a version |
| `DELETE nodes/<id>/versions/<vid>` | | `{ id }` |
| `POST uploads/check` | `{ parentId, name, sha256?, size? }` | `{ exists, same, node }` — `same`: no need to upload (two empty files are the same, also without `sha256`); since 1.37.1 a file whose bytes went with a retired storage target answers `exists: false` — uploaded again, commit puts them back under the same media id |
| `POST uploads/commit` | `{ mediaId, parentId, name, baseRev?, mtime?, onConflict?: 'rename' \| 'version', text?, entropy?, takenAt?, durationMs? }` — `durationMs` (since 1.25.0): how long a video runs, in ms (kept for a `video/*` only; 0 or more than 7 days: unknown; not a number: `400 invalid`, `field: 'durationMs'`; a new version without it: unknown again); `takenAt` (since 1.7.0): when the picture or video was taken, ISO-8601 or ms (else `400 invalid`, `field: 'takenAt'`; more than a day ahead or before 1900: ignored); — `text`: recognised text of a scan (≤ 100 000 characters, searchable); an empty file (since 1.5.0): `{ parentId, name, size: 0, mime?, sha256?, … }` without `mediaId`; `entropy` (since 1.6.0, optional): how random the device found the bytes, 0–8 bits per byte (else `400 invalid`, `field: 'entropy'`); into a vault (since 1.9.0): `{ mediaId, parentId, encrypted: true, nameCipher, keyVersion, name?, … }` — see "Vault folders" | `{ node, created }` |
| `GET changes` | `since`, `limit` (≤ 1000) | `{ changes [{ seq, op, areaId, nodeId, at, by, device, node }], next, more, reset? }` — `reset: true` (1.37.4): `since` is from before a backup was put in and above its last number, or above every number given out; what the device saw then may be gone, so it compares everything anew (never as deleted what is missing). It is said **once**: `next` is then the log's last number (lower than `since` when nothing new came). With `more: true` only the first page says it, so note `reset` durably before storing `next`. Since 1.19.0 also `op: 'scan'` (the virus scan's state of the file changed, see "Virus scan") |
| `GET trash` | `area?` | `items` (the deleted node with `from`, folders with `size`, `files`; since 1.37.0 never a node of a vault) |
| `POST trash/<id>/restore` | | `node` (a free name; the area's top when its folder is gone); a node of a vault: `404` (since 1.37.0) |
| `DELETE trash/<id>` | | `{ id, files }` — gone for good (wipes stay) |
| `GET wipes` | | `{ wipes [{ id, wipeId, nodeId, name, sha256, size, mime, createdAt }], more }` — this device's, oldest first, ≤ 500 (since 1.2.0) |
| `POST wipes/done` | `{ ids: [<entry id>, …] }` (≤ 1000) | `{ done, wipes }` — this device handled them (since 1.2.0) |
| `GET search` | `q` (2–100 characters), `area?`; `media?` (`image` \| `video`, since 1.25.0, feature `mediaFilter`: only pictures or only videos, no folders — `q` may then be empty: the newest of them) | `items` with `path` and `match` (`name`, then `text` with a `snippet`) (≤ 100) |
| `PUT devices/<id>` | `{ name, platform?, version? }` (since 1.5.0) | `device` — register / update my device (see "Devices") |
| `GET devices` | | `devices` — mine, last seen first |
| `PUT devices/<id>/folders` | `[{ localPath, mode: 'backup' \| 'sync', nodeId, lastBackup }]` or `{ folders: […] }` (≤ 100) | `device` |
| `DELETE devices/<id>` | | `{ id, removed }` — forgets the device; its files and folders stay |
| `POST links` | `{ nodeId, mode: 'view' \| 'download' \| 'upload', expires: '1d' \| '7d' \| '30d' \| 'never', pin?, maxFiles?, maxBytes? }` | `link` (with `url`) |
| `POST links` | `{ nodeIds: [id, …], mode?: 'view' \| 'download', expires?, pin?, note?, title? }` (since 1.12.0, feature `multiLink`) | `link` with `nodeIds`, `count` — one link for 2 … 20 files (see "Several at once") |
| `POST zip` | `{ ids, name? }` (since 1.12.0, feature `zip`) | `{ url, name, expiresAt, files, skipped }` — see "Several at once" |
| `POST ops/check` | `{ op, ids, target? }` (since 1.12.0, feature `bulk`) | `{ items, files, folders, bytes, conflicts, conflictsMore, merges, blocked, quota, limit, tooMany }`; for `op: 'trash'` since 1.37.0 also `forGood` (how many are nodes of a vault — they go for good, no undo) |
| `POST ops` | `{ op: 'move' \| 'copy' \| 'trash' \| 'restore' \| 'purge', ids, target?, onConflict?: 'version' \| 'rename' \| 'skip' }` | `{ op }` — at once (since 1.12.2), with `files` (≤ 50) |
| `GET ops` | `state?`, `files?` (since 1.12.1) | `{ ops }` — mine (without `state`: running and ended in the last hour; `files=1`: at most 50 files a job) |
| `GET ops/<id>` · `DELETE ops/<id>` · `POST ops/<id>/undo` | `?files=1` (GET, since 1.12.1) | `{ op }` — the job (with `files`, `filesMore`), cancel it, undo it (at once, with `files`, since 1.12.2) |
| `POST ops/<id>/transfers` · `POST ops/<id>/transfers/<n>` | `{ limit?, maxSize? }` · `{ mediaId }` \| `{ failed: true, reason? }` | `{ transfers, left }` · `{ op, node? }` — the bytes of a copy |
| `GET links` | `nodeId?` | `{ links, enabled }` — mine, or those of a node I write to; `nodeId: null` once the node is gone for good (since 1.37.2) |
| `GET links/<token>/events` | `before?` | `events` — the log (newest first, ≤ 100) |
| `DELETE links/<token>` | | `{ ended }` — whoever made it, or who manages the area |
| `GET guard/incidents` | `all=1` (administrators: everyone's) | `{ incidents, admin }` — mine, open ones first (since 1.6.0) |
| `GET guard/incidents/<id>` | | `{ incident, entries [{ op, name, oldName, nodeId, at, flags }] }` (≤ 500) |
| `POST guard/incidents/<id>/release` | | `{ incident, restored: 0, trashed: 0 }` — a false alarm: the device may write again |
| `POST guard/incidents/<id>/undo` | | `{ incident, restored, trashed, failed }` — every file back to how it was before, then released |
| `GET nodes/<id>/timetravel` | `at` (ISO or ms, before now) (since 1.7.0) | `{ at, historySince, restore, revert, trash, move, sample [{ op, name, path }] (≤ 20), limited, lost, ops, max, forGood }` — the preview, changes nothing (see "Time travel"); `forGood: true` (since 1.37.0) for a folder of a vault: what `trash` counts goes for good |
| `POST nodes/<id>/timetravel` | `{ at }` | `{ at, before, restored, reverted, trashed, moved, failed, lost }` |
| `POST nodes/<id>/office` | | since 1.9.0: `{ url, mode, expiresAt }` — see "Office in the browser" |
| `GET\|POST vaults`, `vaults/<id>/…` | | since 1.9.0 — see "Vault folders" |
| `GET photos` | `area?`, `before?` (ISO), `limit?` (≤ 200, default 100) (since 1.7.0); `folder?` (node id) or `camera?` (`1`) (since 1.10.0); `class?` (`work` \| `private` \| `review`, since 1.13.0); `q?` (words), `unlabeled?` (`1`) (since 1.14.0); `media?` (`image` \| `video`, since 1.25.0 — also on months, memories, classes, places, map and suggest; else `400 invalid`, `field: 'media'`) | `{ items [photo], next, search? }` (see "Photos and albums", "AI in Drive") |
| `GET photos/months` | `area?`, `folder?` or `camera?`; `class?` (since 1.13.0); `q?`, `unlabeled?` (since 1.14.0); `place?`, `bbox?`, `unlocated?`, `person?`, `unfaced?` + `model?` (since 1.16.0) | `{ months [{ month: 'YYYY-MM', count }] }` |
| `GET photos` (since 1.16.0) | also `place?` (`geonames:<id>`), `bbox?` (`w,s,e,n`), `districts?` (`1`, with `place`), `unlocated?` (`1`), `person?` (`<id>[,<id>…]`), `unfaced?` (`1`) + `model?`, `with?` (`people`); `q?` also on names of people and places | `{ items [photo], next, search?, districts? }` — items with `geo`, `located` (and `people` with `with=people`); see "Places and people" |
| `GET photos/places` | the filters of `GET photos` (since 1.16.0) | `{ places [{ key, name, region, country, count, lat, lon, from, to, cover }] }` |
| `GET photos/map` | `bbox` (`w,s,e,n`), `zoom` (0 … 19), the filters of `GET photos` | `{ clusters [{ lat, lon, count, key \| null, cover }] }` (≤ 200) |
| `GET photos/suggest` | `q`, the filters of `GET photos` (since 1.16.0) | `{ people [{ id, name, count }], places [{ key, name, sub, count }], labels [{ label, text, count }] }` (≤ 5 each) |
| `DELETE photos/geo` | (since 1.16.0) | `{ deleted }` — the places of every photo I uploaded |
| `PUT nodes/<id>/geo` | `{ lat, lon }` \| `{ none: true }` (since 1.16.0) | `{ node }` — write access |
| `PUT nodes/<id>/faces` | `{ model, faces [{ box, landmarks?, score, embedding }] }` (since 1.16.0) | `{ id, model, faces [{ id, box, person }] }` |
| `GET people` · `GET\|PATCH people/<id>` · `POST people/<id>/merge` · `GET people/<id>/similar` · `GET people/<id>/uncertain` · `POST people/<id>/confirm` · `POST faces/<id>/move` | (since 1.16.0) | see "Places and people" |
| `GET photos/classes` | `area?`, `folder?` or `camera?` (since 1.13.0, feature `photoClasses`) | `{ work, private, review }` — the counts (see "Work photos apart") |
| `GET photos/settings` · `PUT photos/settings` | PUT: `{ workFolder?: id \| null, workSubfolders?: bool, workInMemories?: bool }` (since 1.13.0); `keepGeo?`, `people?`, `peopleKids?` (bool, since 1.16.0) | `{ workFolder, workSubfolders, workInMemories, folder { id, path, areaId } \| null }` — mine, on every device |
| `POST photos/review` | `{ ids (≤ 500), review: bool, hint?: 0 … 100 \| null }` (since 1.13.0) | `{ changed, items [{ id, review { hint } \| null }] }` — the review mark |
| `GET photos/memories` | `date?` (YYYY-MM-DD); `area?`, `folder?` or `camera?` (since 1.10.0) | `{ date, groups [{ yearsAgo, date, items [photo] }] }` — since 1.26.0 only private photos |
| `GET memories` | `date?` (YYYY-MM-DD; since 1.26.0, feature `memoryCollections`) | `{ date, home { key, name } \| null, collections [collection] }` — the page „Erinnerungen“ (see "Memories") |
| `GET memories/photos` | `id` (a collection's), `before?`, `limit?` (≤ 200; since 1.26.0) | `{ id, items [photo], next }` — its photos like `GET photos` |
| `GET photos/camera` | (since 1.10.0) | `{ folder { id, path, areaId } \| null }` — `Bilder/Kamera-Uploads` of my files |
| `POST photos/camera` | (since 1.10.0) | `{ folder { id, path, areaId }, created }` — made where missing; a file in the way: `409 exists { field: 'path' }` |
| `GET albums` | | `{ albums [album] }` |
| `POST albums` | `{ name, areaId? }` | `{ album }` |
| `PATCH albums/<id>` | `{ name?, coverId?, frame? }` | `{ album }` |
| `DELETE albums/<id>` | | `{ ok, id }` — the photos stay |
| `GET albums/<id>` | `before?`, `limit?` | `{ album, items [photo], next }` |
| `POST albums/<id>/items` | `{ ids }` (≤ 500, pictures and videos one reads) | `{ album }`; else `400 invalid { field: 'ids', ids }` |
| `DELETE albums/<id>/items` | `{ ids }` or `?ids=1,2,3` (≤ 500) | `{ album }` |
| `GET storage` | `all=1` (administrators) (since 1.7.0) | see "Storage" |
| `POST storage/versions/prune` | `{ areaId, keep }` (0 … 500) | `{ removed, freedBytes, more }` — administrators and managers of the area |
| `GET frame` | (a kiosk device; since 1.31.0 also an app device — the GateControl TV) | `{ on, ready, seconds, order, items [{ url, takenAt }] }` (see "Photo frame") |
| `GET frame/photos` | `ids?` (`1,2,3`; since 1.31.0, feature `framePhotos`) | `{ album \| null, ids, count }` — the photos shared for the frame (newest first); with `ids` only those of them that are shared |
| `POST frame/photos` | `{ ids }` (≤ 500) | `{ album, added, skipped [{ id, reason }], ids, count }` (see "Share for the photo frame") |
| `DELETE frame/photos` | `{ ids }` or `?ids=1,2,3` (≤ 500) | `{ album \| null, removed, ids, count }` — the photos stay |
| `GET nodes/<id>/insight` | (since 1.8.0) | `{ status, kind, title, date, sender, amount, currency, suggestion, deadlines, error, at }` (see "AI for documents") |
| `POST nodes/<id>/insight` | | the same — recognise (again); write in the area |
| `POST nodes/<id>/insight/apply` | `{ name?: true, folder?: true }` | `{ node, insight }` — the suggestion taken (renamed / moved) |
| `GET deadlines` | `from?`, `to?` (YYYY-MM-DD; today, + 365 days) | `{ deadlines [{ id, kind, date, label, reminder, calendar, calendars, foundAt, doc, node }] }` (≤ 500, by date; `calendar`, `foundAt`, `doc` since 1.14.0; `calendar.target`, `calendars` since 1.17.0) |
| `POST deadlines/<id>/remind` | `{ daysBefore }` (0 … 90) | `{ deadline }` — my reminder; `reminder { at, daysBefore, sent, by }` — since 1.30.0 `by`: `'notizen'` while „Notizen & Aufgaben“ rings it (feature `deadlineHub`, see "Services"), else `'drive'` |
| `DELETE deadlines/<id>/remind` | | `{ deadline }` |
| `POST deadlines/<id>/done` · `DELETE deadlines/<id>/done` | (since 1.27.0) | `{ deadline }` with `done { at, by } \| null` — ticked off for everyone who reads the file (read is enough); a deadline ticked off sends no reminder |
| `POST deadlines/<id>/calendar` | (since 1.14.0) `{ target? }` (since 1.17.0: `{ kind: 'family' }` \| `{ kind: 'mail', calendarId }`) | `{ deadline }` with `calendar { eventId, at, target { kind, label } }` — into my family calendar (see "AI in Drive"), since 1.17.0 also into a calendar of Mail (`409 mail_unavailable { reason }`) |
| `GET deadlines/calendars` | (since 1.17.0) | `{ family: bool, mail [{ id, name, account { id, label, kind, email }, color }] }` — the calendars I can choose |
| `GET deadlines/targets` · `PUT deadlines/targets` | PUT: `{ targets [{ areaId, target }] }` (since 1.17.0) | `{ targets [{ areaId, label, target }] }` — my target per area with AI for documents where I write |
| `POST ask` | `{ q, area? }` (since 1.14.0) | `{ status: 'answered' \| 'not_found', answer, sources [{ nodeId, name, path, areaId, page, quote }], terms, areas, deadline }` |
| `POST scans/classify` | `{ mediaIds? \| nodeId?, text? }` (since 1.14.0) | `{ kind, confidence, summary, title, source, usage }` |
| `POST scans/convert` | `{ mediaIds? \| nodeId?, text?, kind, target: 'docx' \| 'xlsx' \| 'pdf', name?, folderId?, images? }` | `{ kind, target, title, name, folderId, folderPath, text, content, file { name, mime, size, sha256, data } \| null, source, usage }` |
| `POST scans/save` | `{ mediaId, folderId, name, text?, sourceId?, keepOriginal? }` | `{ node, original }` |
| `PUT nodes/<id>/labels` | `{ labels: [string ≤ 40] (≤ 20), source: 'device' }` (since 1.14.0) | `{ id, labels, labeledAt }` — what a phone recognised on a picture or video |
| `GET import/sources` | (since 1.8.0) | `{ google, microsoft, connections [{ id, provider, account, connectedAt, error? }] }` (see "Import"; `error: 'auth'`: connect again) |
| `POST import/connect` | `{ provider: 'google' \| 'microsoft' }` | `{ url }` — GateControl's OAuth start, back to the portal |
| `DELETE import/connections/<id>` | | `{ removed }` — its running jobs pause (`cloud_auth`) |
| `GET import/browse` | `connection`, `folder?`, `cursor?` | `{ items [{ id, name, isDir, size, mime, modifiedAt }], next, connection }` (100 a page; `size`, `mime`, `modifiedAt` may be `null` — folders, Google documents) |
| `POST import/jobs` | `{ connection, items: [{ id, isDir, name? }] (1 … 500; a folder needs its name), targetFolderId }` | `{ job }` |
| `GET import/jobs` | | `{ jobs }` — mine, newest first (≤ 50) |
| `GET import/jobs/<id>` | | `{ job }` |
| `POST import/jobs/<id>/resume` | `{ connection? }` | `{ job }` — a paused / failed one goes on; a done one tries its `cloud_error` items again |
| `DELETE import/jobs/<id>` | | running: `{ job }` (cancelled, what came stays); ended: `{ removed: true, id }` |

A node: `{ id, areaId, parentId, name, isDir, size, mime, sha256, mediaId, mtime, rev, createdAt, createdBy, updatedAt,
updatedBy, deleted, takenAt }` (`takenAt` since 1.7.0: ISO, `null` for a folder); a file node also `preview: { url, largeUrl } | null` (since 1.1.0, see "Previews") — in every
answer: `nodes/<id>`, `children`, `by-path`, `search`, `changes`, `versions` (`current`), `uploads/check`,
`uploads/commit`, `trash` (always `null` there). A marked node (since 1.5.0, only while marked) also `deleteAt` (ISO),
`deletedOnDevice` (the device's name or `null`), `deleteMarkedBy` (user id). A picture or video with the review mark
(since 1.13.0, only while marked) also `review: { hint }` (see "Work photos apart"). An empty file: `size: 0`, `mediaId: null`,
`sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'`, `preview: null`.

Since 1.8.0, while AI for documents is on, a file node also carries `insight: { status, kind }` (see "AI for
documents"). New codes: `feature_off` (403 — the feature is not available), `unsupported` (422 — nothing the AI may read,
`reason: 'no_text' | 'media_disabled'`), `cloud_auth` (409 — connect the cloud account again), `cloud_error` (502),
`rate_limit` (429), `too_large` (413), `job_limit` (409 — five imports run already).

**Uploading:** GateControl's media upload (`PUT …/plugins/gatecontrol-drive/media`, resumable, ≤ 100 GB, any type)
answers a `mediaId`; for a HEIC photo or a video the app then sends its preview (`PUT …/media/<mediaId>/preview`, see
"Previews"); `POST uploads/commit` makes it a file. A name that exists: with `baseRev` = its `rev` or
`onConflict: 'version'` a new version, with `onConflict: 'rename'` a free name ("Brief (2).pdf"), otherwise `409
conflict { current }` — the device keeps its copy. Names: what a NAS holds (no `/ \ : * ? " < > |`, no trailing dot
or space, ≤ 255 characters, not `.gcdrive`); unique per folder ignoring case.

**Previews** (since 1.1.0, GateControl's media previews — docs/plugins.md "Previews" of GateControl ≥ 1.208.0):

- `preview.url` — the small picture (JPEG, fits 320 × 320 px), `preview.largeUrl` — the large one (fits 1280 × 1280
  px; `url` + `?size=large`). Upright, without metadata, never enlarged. `null`: no preview and none possible
  (documents, a HEIC or video without the device's preview, a file in the trash, a picture the server could not read).
- **App** (`/api/v1/client/plugins/…` callers): `url` is
  `/api/v1/client/plugins/gatecontrol-drive/media/<mediaId>/preview` (relative to the server). Load it with the device
  token (`X-API-Token`, like the file itself); the reader rules are those of the file (hook `mediaAccess`).
  `Cache-Control: private, max-age=31536000, immutable` — cache it by `mediaId` for good (a new version of a file is a
  new `mediaId`). Own rate limit of 1200 per minute and token. Answers: `200 image/jpeg`; `404` none; `503
  preview_pending` with `Retry-After` while GateControl is still making it (ask again later — the list does not need to
  be reloaded); `503 preview_unavailable` (storage target unreachable).
- **Portal** (`/api/v1/portal/…` callers): `url` is a signed `/plugin-media/<token>/preview` for the frame, valid for
  an hour like the file's `content` URL.
- **Made by GateControl** for pictures stored as JPEG, PNG, WebP, GIF (first frame) and AVIF up to 64 MB / 50
  megapixels — in the background right after `uploads/commit`, else on the first request.
- **From the device** for what GateControl cannot read — HEIC / HEIF photos and videos (photo backup): the uploader
  sends a preview of the file it uploaded, best right after the upload and **before** `uploads/commit` (then the
  commit's answer already has `preview`); afterwards works too (the next list has it):

  ```
  PUT /api/v1/client/plugins/gatecontrol-drive/media/<mediaId>/preview     X-API-Token: <the uploader's device token>
    Content-Type: image/jpeg | image/webp | image/png    Content-Length: ≤ 524288 (512 KB; e.g. 640 px long side)
    → 200 { ok: true, ready: true, source: 'client' }
    404 not_found (not this token owner's upload) · 409 preview_by_server (JPEG, PNG, WebP, GIF, AVIF — GateControl makes
    those itself, send nothing) · 411 · 413 too_large · 415 unsupported_type · 400 invalid_image (not decodable,
    over 4096 × 4096 px)
  ```

  GateControl decodes it and makes both sizes from it; sending again replaces it. Only the uploader may (also after
  the commit). On a GateControl before 1.208.0 there are no previews: every `preview` is `null`.

**Sync:** after every change the readers of the area get the live event `changed { areas, seq }` (`gc.events`) and
fetch `GET changes?since=`. `op`: `create`, `update`, `move`, `delete`, `restore`, `purge`, since 1.5.0 `mark` and
`unmark` (the node's `deleteAt` was set or ended; the node is live — an app that knows neither may treat it as an
update of the node's fields), since 1.13.0 `review` (the review mark of a photo was set, changed or ended — the same); a node that moved to
another area shows as `delete` in the old area (`node: null`) and `create` in the new one; `device` is the device
that made the change (`nas` for changes made on the NAS).

**Delete on all devices** (since 1.2.0): "Nur auf diesem Gerät" is the app's own business (it removes its local copy
and calls nothing). "Auch auf dem Server" is the plain `DELETE nodes/<id>` (into the trash). "Auf allen Geräten" is
`DELETE nodes/<id>?everywhere=1`: the trash as before **plus** a wipe for the person who deleted — every device of that
person removes its local copy (the original the photo backup left in the gallery, a downloaded or synced copy) when it
is next online:

```
DELETE /api/v1/client/plugins/gatecontrol-drive/api/nodes/<id>?everywhere=1        X-API-Token: <device token>
  → 200 { ok: true, id, trashed, wipe: { id, devices, files } }
       wipe.id: the wipe (null when there is nothing to do: no device of mine is known, or no file)
       wipe.devices: my devices that will be asked (the asking one included), wipe.files: its entries
  errors as for DELETE nodes/<id>: 404 not_found · 403 forbidden (no write right, archived) · 400 invalid (the root)
  `everywhere`: 1 | true | yes; anything else is a plain delete.

GET /api/v1/client/plugins/gatecontrol-drive/api/wipes
  → 200 { ok: true, wipes: [{ id, wipeId, nodeId, name, sha256, size, mime, createdAt }], more }
       oldest first, ≤ 500 (more: true — confirm these, then ask again); [] for a request without a device (portal)

POST /api/v1/client/plugins/gatecontrol-drive/api/wipes/done      { "ids": [17, 18] }
  → 200 { ok: true, done, wipes }
       done: entries confirmed now (unknown ids, those of other people and ones confirmed before count 0)
       wipes: what this device has left
  400 invalid { field: 'ids' }: not an array, more than 1000, an id not a positive integer
```

- **Entries:** one per file — a folder: every file below it that was not in the trash already, at most 5000 (by id).
  `nodeId`, `name`, `sha256` (64 hex characters or `null`), `size` (bytes), `mime` are the file as it was deleted;
  `wipeId` is the `wipe.id` of the delete, `createdAt` when it was made. A device finds its copy by `nodeId` (a synced
  or downloaded file) or by `sha256` and `size` (the photo in the gallery), removes it — or has none — and confirms the
  entry with `wipes/done`, also when it had no copy. An entry goes once every target device confirmed it.
- **Which devices:** the device is GateControl's `user.device.id` of the request — the id of the app's device token
  (the same as `me.deviceId` and `device` in `changes`). Drive remembers every device of a person that makes an app
  request (last seen, written at most every 10 minutes). The targets of a wipe are the person's devices Drive saw in the
  last 180 days when it is made, the deleting device included (it confirms like the others, right away if it removed
  its copy already); a device first seen later is no target. The portal (`/api/v1/portal/…`) has no device: it can
  delete everywhere (the targets are then all my devices), `GET wipes` answers `[]` there. Without `permissions.devices`
  (an administrator did not approve the update) there is no device: `me.deviceId` is `null`, no device is remembered.
- **Without a licence or a seat** `GET wipes` and `POST wipes/done` still work (they only remove the person's own
  copies); `GET me` always has `wipes`.
- **Live:** after the delete the person's apps get the live event `wipes { wipe, files }` (`gc.events`, the push
  stream's `event: plugin`). An app that was offline checks `GET me` → `wipes > 0` (on start, on reconnect, with the
  change sync) and then fetches `GET wipes`.
- **Restoring** the node from the trash (`POST trash/<id>/restore`) cancels its wipes: entries not confirmed yet go,
  devices that already deleted their copy stay without it (a synced copy comes back through `changes`). Purging
  (`DELETE trash/<id>`, the trash's days) changes nothing.
- **The end:** a wipe goes after 90 days whatever happened; a device GateControl no longer lists (its token was
  removed) and Drive has not seen for 7 days is not waited for any more (background run).

**Devices** (since 1.5.0): a PC or phone that backs up or syncs folders registers itself and tells Drive its folders;
the portal lists them on the page "Geräte".

```
PUT /api/v1/client/plugins/gatecontrol-drive/api/devices/<id>      { "name": "PC", "platform": "windows", "version": "1.40.0" }
  → 200 { ok: true, device }
  device: { id, name, platform, version, firstSeen, lastSeen, current,
            folder: { id, name, areaId, path, where } | null,                 — Meine Dateien › Geräte › <name>
            folders: [{ localPath, mode, nodeId, lastBackup, node: { id, name, areaId, path, where } | null }] }
  400 invalid { field: 'id' | 'name' | 'platform' | 'version' } · 409 device_limit { max: 50 } · 409 exists (a file
  "Geräte" is in the way) · 403 no_seat / not_licensed
PUT …/devices/<id>/folders     [{ "localPath": "C:\\Users\\Anna\\Pictures", "mode": "backup", "nodeId": 812, "lastBackup": "2026-10-27T08:00:00Z" }]
  → 200 { ok: true, device }    404 not_found (PUT devices/<id> first) · 400 invalid { field: 'folders[0].mode' … }
GET …/devices                 → 200 { ok: true, devices: [device, …] }       last seen first
DELETE …/devices/<id>         → 200 { ok: true, id, removed }                  idempotent; no file or folder goes
```

- **id:** the device's own stable id (`A–Z a–z 0–9 _ . : -`, ≤ 64), per person — the same id of another person is
  another device. It is not the device token's id (`me.deviceId`); the token that made the last PUT counts as the
  device's (`current`, last seen, `deletedOnDevice`).
- **name:** unique per person ignoring case — a second "PC" becomes "PC (2)", so two PCs with the same host name never
  share a folder; the device keeps what it got as long as it asks for the same name. What a folder cannot hold
  (`< > : " / \ | ? *`) becomes `_`, ≤ 60 characters.
- **folder:** made on the first PUT below Meine Dateien › Geräte; an existing folder of that name no other device of
  the person uses is taken over (made by an app before 1.5.0); a free name ("PC (2)") when it is taken. The app backs
  up below `folder.id` (its path is in `path`, readable in `where`). The device renamed: its folder follows while it
  still has the old name. The folder in the trash: the next PUT makes it again (a new id).
- **folders:** what the device keeps where — `localPath` (≤ 1024 characters), `mode` `backup` (Nur sichern) or `sync`
  (Abgleichen), `nodeId` (the Drive folder or `null`), `lastBackup` (ISO or ms or `null`); the list replaces the last
  one. `node` resolves `nodeId` for the viewer (`null` when it is gone or not readable).
- **Last seen:** every PUT, and every request of the token that made the last PUT (at most every 10 minutes).
- **Rights:** a person sees and changes only their own devices; Drive's seat is needed (the folder is in Meine Dateien).

**Delete later** (since 1.5.0): a file deleted on a device that backs it up stays in Drive for a while, then goes into
the trash.

```
DELETE …/nodes/<id>?after=2592000[&device=<registered device id>]
  → 200 { ok: true, id, marked: true, deleteAt, node }
  marked already: the earlier time stays (sending it again changes nothing); after=0: the plain delete (into the trash now)
  400 invalid { field: 'after' } (not 0 … 31536000) · 403 forbidden (no write right, archived) · 404 · 400 invalid (the root)
PATCH …/nodes/<id>    { "deleteAt": "2026-11-26T09:00:00Z" | <ms> | null, "device"?: "<registered device id>" }
  → 200 { ok: true, node }      exactly that time (≤ 365 days ahead; in the past: the next background run) / null ends it
  400 invalid { field: 'deleteAt' } (no time, too far, or together with name / parentId)
```

- Until then the node is an ordinary node — listed, read, synced, shared — with `deleteAt`, `deletedOnDevice` (the
  name of the registered device: `device` of the call, else the device of the asking token, else `null`) and
  `deleteMarkedBy`. The change log has `mark` (set or changed) and `unmark` (ended), with the node as it is now.
- **New content ends a mark:** a new version (`uploads/commit`, a NAS change), a restored version, a rename or a move,
  anything new in a marked folder (a file, a folder — the marks of the folders above end too, `unmark` each), a
  device folder taken over again. Into the trash and back: no mark.
- **The background run** (every 5 minutes) puts what is due into the trash — the node and everything below it, as
  the person who marked it, from their device (`deletedBy`, `device` in the change log); links to it end. A node in an
  archived team folder only loses its mark. From the trash it is purged after *trash_days* like any other.
- Rights: as for `DELETE` — writing in the area, never the root, never in an archived team folder.

**Empty files** (since 1.5.0): GateControl's media upload takes no empty body (`411`), so an empty file has no media
object: `POST uploads/commit { parentId, name, size: 0 }` (or `empty: true`; `mime?` the type to show; `sha256?` must
be that of no bytes) without a `mediaId` makes it — with `baseRev` / `onConflict` as for any file. Its node has `size:
0`, `mediaId: null`, `sha256: e3b0c442…b855`; `GET nodes/<id>/content` answers `empty: true` and `url:
'data:<mime>;base64,'` — an app writes an empty file and downloads nothing. Versions work both ways (an empty version
has `size: 0` and an empty `content`); a share link of a single empty file is `400 invalid` (no media to share). A file
the NAS puts at its path becomes its new content. Apps before 1.5.0 cannot upload empty files; one that meets an
empty file finds `mediaId: null` (nothing to download).

**Links** (GateControl's public links v2, `permissions.publicLinks`; an administrator allows them under Einstellungen ›
Plugins › Drive › Berechtigungen, else `403 links_disabled`): a file (`kind: 'files'`, the file as it is now), a folder
(`'folder'`, its current content) or an upload folder (`'upload'`). Whoever may write in the area may share. `expires:
'never'` only while the administrator allows links without an end (`403 no_unlimited`); no public https address → `409
no_public_url`. A link: `{ token, url, nodeId, areaId, kind, mode, title, name, path, state, active, endedWhy,
expiresAt, pin, opens, downloads, upload?, createdAt, createdBy }`. Drive ends the folder and upload links of a folder
that is renamed or moved (and of the folders below it — `endedWhy: 'moved'`) and every link of what goes into the trash
(`'trashed'`): a folder link points at a path, and a new folder with the old name must never be shared by it. A file
that comes in through an upload link becomes a node at once (hook `publicLinkEvent`, device `link`, made by the link's
owner, who gets the notification `link_upload`); the background run reads `gc.publicLinks.uploads` in case the hook was
missed.

**Files of other apps:** `GET …/media/<mediaId>` (hook `mediaAccess`) — the readers of the area, a fresh upload its
uploader.

**Direct links** (since 1.6.0, `server/address.js`): `GET me` answers `links`

```
links: { node:  "https://gc.example.com/portal?drive={id}#plg-gatecontrol-drive",
         drive: "https://gc.example.com/portal#plg-gatecontrol-drive" }   — or null
```

An app replaces only `{id}` by a node id (a folder opens; a file opens its folder, is marked and shown). The address:
the setting *portal_url* (an administrator's own address of GateControl, its origin), else the public address
GateControl builds its public links on (GC_BASE_URL when it is https and public — Drive learns it from a public link's
URL, there is no host call for it: when a link is made, else by asking `gc.publicLinks.list` at most once an hour);
neither → `null`. `#plg-gatecontrol-drive` opens the Drive tab of the portal; the node travels as the portal's query
parameter `drive`. **GateControl 1.208.0 hands that parameter on to no plugin frame** (the frame's `src` is fixed, it
has an opaque origin and no referrer): there the link opens the Drive tab and the portal tab reads `drive=` from its own
frame address (`location.search` / `location.hash`) as soon as GateControl passes it on. Notifications of Drive
(`link_upload` — the file that came in, `child_view` — the child's folder, `guard`) carry `data.link` (absolute, when
the address is known) and the button `open_portal` "Öffnen" to `/portal?drive=<id>#plg-gatecontrol-drive`.

**Ransomware protection** (since 1.6.0, `server/guard.js`, settings *guard_on* (default on), *guard_files* (50),
*guard_percent* (20), *guard_minutes* (10)):

- Watched: every change of an app request, per device (`user.device` of the token — the registered device's name from
  `devices`): `create` (a new file), `overwrite` (a new version), `rename` (also a move), `delete` (into the trash
  now), `mark` (into the trash later — `?after=` / `{ deleteAt }`, what a backup app sends; counts like a delete). The
  portal, services of other plugins, the NAS and the background run are not watched.
- Signs: `ext` — a known ransomware ending ("Brief.pdf.locked", `.wncry`, `.lockbit` …), an unknown ending after a known
  one ("Brief.pdf.id-1234.eking", not a number like "app.log.1") or a random-looking one; `entropy` — the device's hint
  ≥ 7.5 for a type that is never that dense (text, CSV, HTML, BMP, WAV, old Office …) or for a file whose last hint
  was below 7; `swap` — a file deleted shortly after the same device made "Name.ext.xyz" or "Name.other" (with a sign)
  in its folder. GateControl stores media sealed, the plugin reads no bytes: magic bytes are the device's to check —
  its `entropy` is the hint the server takes.
- Suspicious, checked after each such request: within *guard_minutes* the device changed existing files (`overwrite`,
  `rename`, `delete`, `mark` — new files never count, so uploading many photos is no attack) — at least *guard_files* of them,
  or *guard_percent* % of an area with ≥ 20 files (and at least 5 of them) — and at least half of them, or
  *guard_files* of them, show a sign.
- Then an incident: the device is locked. Its writing requests answer **`423 { ok: false, code: 'device_locked',
  error: 'device_locked', message, incident: <id> }`** — reading, `uploads/check`, `wipes/done`, `devices/…` and
  `guard/…` stay allowed. The person and the administrators get the notification `guard` ("Drive hat ungewöhnliche
  Änderungen von <Gerät> gestoppt", with the direct link); the live event `guard { incident }` goes to them (also
  after a release or an undo — then with `state`).
- `GET me`: `guard { on, locked, incident }` for the asking device, `incidents` — the person's open incidents (≤ 20).
  An incident: `{ id, at, device, deviceName, files, sample: [name …] (≤ 5), user, userName, state: 'open' |
  'released' | 'undone', locked, reasons: ['ext' | 'entropy' | 'swap'], since, endedAt, endedBy }`, undone also
  `undoneAt, undoneBy, restored, trashed, failed`.
- `release`: a false alarm — the device writes again. `undo`: what the incident made goes into the trash, deleted files
  come out of it, marks end, overwritten ones get the version before back, renamed or moved ones their name and folder (a free
  name when it is taken) — then released. Both by the person or an administrator (others `404`), both idempotent (an
  undo again answers the same counts). The undo runs as the person (their rights, their name in the change log). A
  version an incident still needs is not removed by *versions_max* or *versions_days*.

**Time travel** (since 1.7.0, `server/timetravel.js`): a folder — with everything below it — back to how it was at
`at`. The preview (`GET`) and the run (`POST`) compute the same plan; the run's counts are the preview's (less what
failed).

- `restore`: in the trash now, there then — out of the trash (its batch; what of it was not there then goes back in).
  `revert`: a file whose bytes changed — the version that was its content then is current again, the current bytes
  become a version. `move`: a name or folder that changed — the name and folder of then; a node that came into the
  folder from elsewhere goes back there (still there and writable), else into the trash. `trash`: new since then (or
  in the trash then) — into the trash. Counts are nodes (files and folders). Nothing is deleted for good.
- `before` (the run): the moment just before it — a time travel to `before` is its undo.
- `historySince`: since when Drive keeps the history of names and folders (`node_log`, the first start of 1.7.0) —
  older renames and moves cannot be turned back (`limited: true` for an earlier `at`). `lost`: files whose content of
  then is gone (older than *versions_days* or beyond *versions_max*); they stay as they are. What was purged from the
  trash is gone.
- A version a time travel makes is held for its undo at least *trash_days* (and *versions_days*): *versions_max* and
  *versions_days* leave it until then, and so does `storage/versions/prune`.
- Rights: write on the folder (`403 forbidden`, `404`); runs with the person's rights (moves out of the folder need
  write on the target); the ransomware protection does not watch it (no journal rows, no lock). At most `max` (2000)
  operations a run (else `400 invalid { field: 'at', ops, max }`). `at` must be a time before now (`400 invalid
  { field: 'at' }`).

**Photos and albums** (since 1.7.0, `server/photos.js`, `server/albums.js`):

- A photo item: `{ id, name, mime, size, takenAt, areaId, parentId, preview, mediaId, previewUrl, largeUrl, sha256 }` —
  `sha256` (since 1.30.1) the content's SHA-256 as on the node (`null` when unknown): a device knows the same photo
  again after a move, a rename or a new upload of the same bytes;
  `preview` is `true` when there is a preview; `previewUrl` / `largeUrl` the same URLs as a node's `preview` (app:
  the endpoint with the device token; portal: signed). Pictures and videos by their type, newest first by `takenAt`,
  the areas the person reads (`area` narrows it, `404` for an area they do not read), never the trash. `next` is the
  `before` of the next page: a page ends after every photo of its last moment, so photos of the same second never fall
  between two pages. Months and memories use the server's time zone; memories: this calendar day ± 1 day of every
  earlier year, ≤ 30 a year, nearest year first. A parent seeing photos of a child's folder: the child is told as for
  the folder.
- Photos are files (since 1.10.0, feature `photosFolder` — as with OneDrive): they lie in their folders and show in
  the file view; "Fotos" is only a view over every picture and video. `folder=<node id>` narrows `GET photos`,
  `photos/months` and `photos/memories` to that folder and every folder below it (a folder the person reads, else `404
  not_found`; a vault's folder or file `409 encrypted`; a file, a bad id or a folder outside `area` `400 invalid
  { field: 'folder' }`). `camera=1` does the same for the **camera uploads**: the folder `Bilder/Kamera-Uploads` below
  the root of my files (`mine:<me>`) — the fixed path, in every language, where the apps' photo backup puts the
  photos (`Bilder/Kamera-Uploads/<year>/<month>`); names compared as in every path (case-insensitive); while there is
  none the answers are empty (no error). `folder` and `camera` together: `400 invalid { field: 'camera' }`; `camera`
  with an `area` other than my files: `400 invalid { field: 'area' }`. `GET photos/camera` answers that folder (`path`
  as it is spelt, e.g. `Bilder/Kamera-Uploads`) or `null`; `POST photos/camera` makes what is missing of it like `POST
  nodes` (write access, the change log and the live event; a device the ransomware protection stopped: `423`) and
  answers `created: false` when it was there — call it before the first backup instead of looking for the folder.
  A vault's contents never show (not with `folder`, `camera` or without them). `photos/memories` takes `area` too
  since 1.10.0. No new permission.
- **Work photos apart** (since 1.13.0, feature `photoClasses`, `server/work.js`) — the phones sort a new photo by the
  Wi-Fi it was taken in (work / home) or their own AI, both on the phone; Drive keeps what every device and the portal
  share:
  - *My work folder* — `GET|PUT photos/settings`: `workFolder` (a folder I write to in any area, not archived, never in a
    vault, never `Bilder/Kamera-Uploads` of my files or a folder above it — else `400 invalid { field: 'workFolder',
    reason: 'not_found' | 'forbidden' | 'archived' | 'not_folder' | 'encrypted' | 'camera' }`), `workSubfolders` (the
    devices and the portal put work photos into `<work folder>/<year>/<month>`; Drive only keeps the switch, default on),
    `workInMemories` (default off). The answer's `folder` is the work folder's path for showing it; a stored folder in
    the trash, gone or no longer readable answers `null` (it stays stored and is back after a restore). PUT changes only
    the fields sent (`400 invalid { field }` for a value that is not a boolean). Per person, the same on every device.
  - *The review mark* — "to check: work or private?" — on a picture or video: `POST photos/review { ids, review, hint }`
    sets it (`hint`: how likely it is a work photo in %, the phone's AI; sent replaces it, left out keeps it) or ends it
    (`review: false`). Write access to each one (not archived): all or nothing — `400 invalid { field: 'ids', ids }`
    (not there, not readable, no picture or video, a vault's file), `403 forbidden { field: 'ids', ids }` (read only).
    `changed` counts those whose mark or hint changed; each is `review` in the change log. The mark is the node's — who
    reads the area sees it — and ends by itself when the person moving it moves a photo **into or out of their work
    folder** (`PATCH nodes/<id>`, a move job and its undo; a folder: every photo below it). A move elsewhere keeps it,
    and an undo does not bring it back (the apps and the portal set it again).
  - *Classes* — `review`: marked; `work`: below my work folder (that folder and every folder below it), not marked;
    `private`: every other picture and video. `class=` on `GET photos` and `photos/months` (with `area`, `folder`,
    `camera`; another value: `400 invalid { field: 'class' }`), `GET photos/classes` the counts. Without a work folder:
    `work` is empty. A photo item carries `review` (`{ hint }` or `null`) and `work` (below my work folder, not marked).
  - The photo frame leaves the work folder out while `workInMemories` is off — that of the person who switched the
    album on. **Memories** (`photos/memories`, `GET memories`, the overview's cards) show only private photos since
    1.26.0, whatever `workInMemories` says (1.13.0 – 1.25.x: without the work folder while it was off); the setting is
    kept and is the photo frame's alone. Albums and the timeline still show work photos. No new permission.
- An album: `{ id, name, areaId, count, coverId, frame, updatedAt, canEdit, canFrame, coverUrl, createdBy }` — of an
  area (default `mine:<me>`); whoever reads the area sees it, whoever writes in it (not archived) changes it (name ≤
  100 characters, cover — one of its items, items, delete). Items point at nodes: an item the viewer cannot read or
  that is in the trash is left out of `count` and `items`; a purged file leaves its albums.
- `frame` (the photo frame): switched on and off by whoever may change the album, but never by a child of a family,
  never in a child's folder, and in a family's area only by a parent of that family or an administrator (`403
  forbidden { field: 'frame' }`); `canFrame` says whether the viewer may.

**Photo frame** (since 1.7.0, `server/frame.js`, portal section `frame` in GateControl's tab "Zuhause"): a kiosk
device (GateControl's paired wall tablet — `user.kiosk`; Drive needs no `permissions.kiosk`, the Familie plugin's
wall account is one) sees the section while an album is on the frame, the setting *frame_on* is on and its account is
allowed (*frame_accounts*: names or ids, empty = every kiosk device). `GET frame` answers the pictures (not videos) of
every frame album, each once (≤ 1000), as large previews signed for the kiosk account with **preview-only URLs**
(`gc.media.previews { previewOnly }`, GateControl ≥ 1.210.0 — the file itself stays closed); an older GateControl:
`ready: false` and no picture at all. An album shows only what the person who switched it on reads now and while they
still may switch it (no seat, no right: it leaves the frame) — since 1.13.0 without that person's work folder unless
their `workInMemories` is on. Items carry `url` and `takenAt`, no names, no node ids.
*frame_seconds* (20), *frame_order* (`random` | `date`). The kiosk device reaches no other route of Drive and no file
(`mediaAccess` says no).

**Photo frame on an app device** (since 1.31.0 — the GateControl TV, platform `android-tv`, but any app device of a
person): `GET frame` answers the same fields, from the frame albums of areas the person reads and of each only the
pictures the person reads too — never another person's private photos (their own frame album lies in their own
files). Preview-only URLs signed for the person, relative to the server (`/plugin-media/<token>/preview?size=large`,
no sign-in needed, valid 2 h). *frame_on* applies, *frame_accounts* (kiosk accounts) does not. The portal still gets
`404`.

**Share for the photo frame** (since 1.31.0, `server/frameshare.js`, feature `framePhotos`): `POST frame/photos { ids }`
puts photos into the person's own frame album — an ordinary album of `mine:<me>` named "Fotorahmen" / "Photo frame"
(the language of the first share), `frame: true`, made on the first share that adds something
(`albums.frame_owner`). Deleted in the portal it is made anew, switched off there the next share switches it on again.
Only pictures (`image/*`) the person reads; `skipped [{ id, reason }]` lists the rest: `not_found` (none, not
readable, in the trash), `not_image` (videos, folders, other files), `vault`, `blocked` (the virus scan holds it back),
`child` (a child's folder). A child of a family shares nothing (`403 forbidden { field: 'frame' }`), nor anyone who
may not write in their own files. `DELETE frame/photos` takes photos out of that album only (`removed`); frame albums
switched on in the portal stay as they are. `ids` / `count` count what would show now. The frame shows the own frame
album's work photos too (each was shared on purpose).

**Storage** (since 1.7.0, `server/storage.js`): `GET storage` →

```
{ total: { bytes, files, versionsBytes, trashBytes }, limit: { maxBytes } | null, all,
  areas: [{ id, label, kind, bytes, files, versionsBytes, trashBytes, quota, canPrune }],
  people: [{ user, name, bytes, files }],                 — administrators with all=1 (by the files' creator), else []
  largest: [{ id, name, size, areaId, parentId, path, updatedAt, canDelete }],          — the 20 largest
  duplicates: [{ sha256, size, count, wasted, items: [{ id, name, areaId, parentId, path, updatedAt, canDelete }] }] }
```

Without `all`: the areas the person reads (a seat is needed). `all=1` from an administrator (also without a seat):
every area. Duplicates: the same `sha256` and size, empty files not counted, the 20 groups wasting the most, ≤ 50 items
each (oldest first). Cleaning up is `DELETE nodes/<id>`. `POST storage/versions/prune { areaId, keep }`: every file of
the area keeps its newest `keep` versions; administrators (any area) and managers of the area (`403`); what the
ransomware protection or a time travel still needs stays; ≤ 2000 a call (`more`).

**AI for documents** (since 1.8.0, `server/insights.js`, `server/deadlines.js`, feature `docAi`): GateControl's AI
service (`gc.ai`, `permissions.ai` with `text` and `vision` — the provider, its keys, "Bilder an KI senden" and the monthly
budget are set in GateControl › Einstellungen › KI-Anbieter, where an administrator also allows or locks the plugin).
Without `gc.ai`, while GateControl does not allow it (`gc.ai.available()`) or with the setting *doc_ai* off: no `docAi`
in `features`, no `insight` on nodes, `GET nodes/<id>/insight` answers `status: 'off'`, the other routes `403
feature_off`.

- What goes to the AI: the recognised text of a file (`uploads/commit { text }`, ≤ 20 000 characters), its name, today's
  date and the folder paths of its area (≤ 300) — never the file. A picture (JPEG, PNG, WebP, GIF ≤ 10 MB — what `gc.ai`
  takes) without text only while GateControl allows pictures to AI (`gc.ai.available({ capability: 'vision' })`): on its
  own with the setting *doc_ai_images* (default off), else when someone asks (`POST nodes/<id>/insight`). A PDF or HEIC
  scan goes as its recognised text only; without text: `422 unsupported`.
- When: a new file or version (an upload, a service call) goes into the queue (`status: 'pending'`); the background run
  works it off, at most three a run. At most one recognition per version (`rev`); a failed one (`status: 'failed'`,
  `error`: `ai_budget`, `media_disabled`, `ai_capability`, `ai_invalid`, `ai_timeout`, `ai_provider`, `no_text`) is not
  tried again without a reason (a new version, `POST …/insight`). GateControl's refusals before a provider is asked
  (`ERR_RATE_LIMIT`, not configured, denied) leave it in the queue. A finished one sends the readers the event `changed`.
  An import (see "Import") queues nothing.
- `GET nodes/<id>/insight` → `{ status: 'none' | 'pending' | 'ready' | 'failed' | 'off', kind: 'invoice' | 'contract' |
  'notice' | 'medical' | 'certificate' | 'statement' | 'insurance' | 'warranty' | 'other' | null, title, date
  (YYYY-MM-DD), sender, amount (number), currency (ISO 4217), suggestion: { folderId, folderPath (below the area's top,
  '' the top), name (with the file's own extension) } | null, deadlines, error, at }` — `none`: nothing for this version;
  a suggestion that is already true (the same folder or name) or was taken is left out (`null` parts). Readers see it.
- `POST nodes/<id>/insight/apply { name?: true, folder?: true }`: renamed and / or moved like `PATCH nodes/<id>` (a taken
  name gets a free one, "… (2).pdf"); write in the area; only a `ready` insight of the current version (`400 invalid
  { field: 'insight' | 'name' | 'folder' }`); a suggested folder that is gone: `404 { field: 'folder' }`.
- Per area (`area_prefs`): `PATCH areas/<id> { docAi }` (write in the area); default off in a child's folder, on
  otherwise. Off: its queue is emptied, `status: 'off'`.
- A deadline: `{ id, kind: 'payment' | 'cancellation' | 'objection' | 'warranty' | 'renewal', date: 'YYYY-MM-DD', label,
  reminder: { at, daysBefore, sent } | null, calendar: { eventId, at } | null, foundAt }` (the reminder and the calendar
  entry are the viewer's own; `warranty`, `renewal`, `calendar` and `foundAt` since 1.14.0 — see "AI in Drive"). A new recognition replaces the deadlines of a file; one of the same
  kind and date keeps its reminders. `POST deadlines/<id>/remind { daysBefore }` (read is enough): Drive's notification
  (topic `deadline`, `data.drive { node, area, deadline }`, a direct link) at 07:00 UTC of the day minus `daysBefore`
  (already past: with the next run), once; not for a file in the trash or one the person no longer reads. A deadline
  whose day is over takes none (`400 { field: 'date' }`). Drive reminds on its own; since 1.14.0 a deadline can also go
  into the family calendar (`POST deadlines/<id>/calendar`).

**AI in Drive** (since 1.14.0, `server/deadlines.js`, `server/ask.js`, `server/scans.js`, `server/ooxml.js`,
`server/labels.js`). The AI parts run through GateControl's AI service exactly like AI for documents (the setting
*doc_ai*, `gc.ai` allowed) — without it `docAsk` and `scanDocs` are not in `features` and the routes answer `403
feature_off`. The AI only suggests; a person takes it. Never a vault's file (`409 encrypted`), only files the person
reads. GateControl's errors: `429 rate_limited` (its requests per hour), `409 ai_budget`, `422 unsupported { reason:
'media_disabled' }`, `502 ai_failed { reason }`.

- **Deadlines into the family calendar** (feature `deadlineCalendar`): two new kinds — `warranty` (the day a warranty
  ends) and `renewal` (the last day to cancel before a contract renews; the label says when and how). `GET deadlines`
  adds `doc { kind, title, sender, amount, currency }` (what the AI read in the file, `null` without) and `foundAt`.
  `POST deadlines/<id>/calendar` (read is enough) calls the Familie plugin's service `calendar_add` (`permissions.services`
  `gatecontrol-familie:calendar_add`, GateControl ≥ 1.178.0) with `{ userId, title, startsAt: 'YYYY-MM-DD', allDay: true }`
  for the viewer — the title is the deadline's label („Kfz-Versicherung kündigen“), else what to do and the sender (≤ 80).
  Drive keeps `{ eventId, at }` per person and deadline; a second call answers the same. Familie not installed, not
  running, or refusing (not a family member, its dates module off, a Familie that does not take Drive as a caller):
  `409 familie_unavailable { reason }` (`unavailable`, `rate_limited`, `timeout` or Familie's code); after Familie's
  `forbidden` (Familie before 1.15.3 takes `calendar_add` from the Messenger only — the calendar needs Familie ≥ 1.15.3) `deadlineCalendar` is left out of `GET me`
  for 6 hours, then tried again. Per area `PATCH
  areas/<id> { deadlinesToCalendar: true }` (default off): new deadlines of a recognition go in on their own — for the
  person whose upload or "Erkennen" it was, else the owner of the area — while they read the file and the day is ahead
  (≤ 5 a recognition). Since 1.17.0 the switch is the default of the people of the area without an own target (see
  "Deadlines into a calendar of Mail").
- **Deadlines into a calendar of Mail** (since 1.17.0, feature `deadlineMailCalendar`; Mail ≥ 1.6.0 with its services
  `calendar_list` and `calendar_add` — `permissions.services` `gatecontrol-mail:calendar_list`,
  `gatecontrol-mail:calendar_add`, confirmed by the administrator with the update; Drive works without Mail):
  - A **target** is `{ kind: 'family' }` or `{ kind: 'mail', calendarId, label }` (`label` „<account> · <calendar>“,
    e.g. „Outlook.com · Kalender“, set by Drive from `calendar_list`). `GET deadlines/calendars` → `{ family, mail }`:
    `family` while Familie's `calendar_add` is reachable, `mail` the calendars of Mail the viewer can write to (Outlook /
    Microsoft 365, CalDAV, GateControl's own — `[]` without Mail).
  - **Per person and area** (`deadline_targets`): `PATCH areas/<id> { deadlinesTarget }` or `PUT deadlines/targets
    { targets: [{ areaId, target }] }` (write in the area, not archived; `null`: not at all — also when the area's
    switch is on); `GET deadlines/targets` → `{ targets: [{ areaId, label, target }] }` for the areas with AI for
    documents on where the viewer writes. Without an own target the area's switch holds (`deadlinesToCalendar: true` →
    `{ kind: 'family' }`, as in 1.14.0 – 1.16.x). The area views carry `deadlinesTarget` (the viewer's target) and
    `deadlinesToCalendar` (true while a target is set) — older apps keep their switch: `PATCH { deadlinesToCalendar }`
    sets the area's switch and drops the viewer's own target, so they see what they set. A target that cannot be
    reached: `409 familie_unavailable` / `409 mail_unavailable { reason }` (`not_found`: no such calendar of the
    person); a wrong shape `400 invalid { field }`.
  - **New deadlines** of a recognition go into the target of the person whose upload or "Erkennen" it was (else the
    owner of the area) — the family calendar or that calendar of Mail; Mail not reachable or refusing: logged, nothing
    else (no fallback).
  - **By hand:** `POST deadlines/<id>/calendar { target }` (without: the family calendar). Mail's `calendar_add` gets
    `{ userId, calendarId, title, startsAt, allDay: true, note, key: 'drive:deadline:<id>', lang }` — the title as for
    the family calendar, the note the file name and „In Drive öffnen“ with the direct link (≤ 500); Mail writes it like an
    own event of the person (Graph, CalDAV or GateControl) with the calendar's own all-day reminder — Drive adds none, its
    own notification stays. Drive keeps `{ eventId, at, target }` per person, deadline and target (`doc_calendar`, since
    1.17.0 with `target`, `kind`, `label`; the entries before are the family calendar's); the same target again answers
    the same entry. A deadline carries `calendar` (the newest entry) and `calendars` (all of the viewer's).
  - Mail not installed, not running, or refusing: `409 mail_unavailable { reason }` (`unavailable`, `rate_limited`,
    `timeout`, or Mail's code / reason — e.g. `not_found`, `auth_failed`, `no_seat`); after Mail's `forbidden`
    `deadlineMailCalendar` is left out of `GET me` for 6 hours.
- **Questions to the documents** (feature `docAsk`): `POST ask { q (3 … 300 characters), area? }`. 1. The question alone
  goes to the AI for search terms and filters (kind, sender, year). 2. Drive searches without AI in the recognised text
  and what AI for documents read (title, sender, kind) of the files the person reads in the areas with AI for documents
  on (a child's folder is off by default) — never the trash, never a vault. 3. The best ≤ 8 files go as excerpts (≤ 2 000
  characters: the start of the text and the part with the most and rarest hits) to the AI, which answers only from them.
  → `{ status: 'answered' | 'not_found', answer, sources: [{ nodeId, name, path, areaId, page: null, quote }], terms,
  areas: [label], deadline }` — a source counts only with a quote that really is in its excerpt; `not_found` has `answer:
  null`, `sources: []` and says what was searched for (`terms`) and where (`areas`). `deadline`: a deadline (with
  `nodeId`) of a source whose date the answer names — the button „Frist in den Familienkalender“. At most 30 questions an
  hour per person (`429 rate_limited { reason: 'questions' }`).
- **Scans become documents** (feature `scanDocs`): `POST scans/classify { mediaIds? | nodeId?, text? }` → `{ kind:
  'printed' | 'handwriting' | 'table' | 'whiteboard' | 'other', confidence (0 … 1), summary, title, source: 'text' |
  'media', usage: { costCents } }` — the text first (the device's, else the file's recognised text), the picture only
  when the text leaves it open (confidence < 0.6) and pictures may go. `mediaIds`: ≤ 8 pictures (JPEG, PNG, WebP, GIF ≤
  10 MB) the person uploaded and did not file yet, or pictures of files they read; `nodeId`: a picture or PDF they read.
  `POST scans/convert { …the scan, kind, target, name?, folderId?, images? }`: `xlsx` (kind `table` only) — the header
  bold and frozen, numbers as numbers, dates as dates, the columns as wide as their content, a sum row as formulas (sum,
  difference of the last and first value, average) when the scan has one; `docx` — headings, paragraphs, bullets, tasks
  as a check list, „Offen“ for what is circled or marked, a table as a Word table; a whiteboard's picture at the top, a
  handwritten page as the last page (from `images`); `pdf` — the text (the device's needs no AI), and with `images`
  (JPEG) the PDF itself: each picture a page at 150 dpi, the text invisible on it. Printed text and the PDF's text go as
  text; handwriting, tables and whiteboards as the picture (with the text) while pictures may go, else as text. `images`:
  base64 JPEG / PNG, ≤ 600 KB together (`413 too_large`). GateControl lets no plugin write a file of its own: `file` is
  `{ name, mime, size, sha256, data (base64) }` — the app or the portal uploads these bytes (GateControl's media upload)
  and files them with `POST scans/save { mediaId, folderId, name, text, sourceId?, keepOriginal? }` → `{ node, original }`
  (like `uploads/commit` with `onConflict: 'rename'` and `text` as the recognised text — search and questions find it;
  `keepOriginal: false` puts the scan's file `sourceId` into the trash when one may, `original` is it while it stays).
  `name`: given (the extension made right) or `<YYYY-MM-DD> <title>.<ext>`, free in the folder; `folderId`: given (a
  folder one writes to), else the scan file's folder, else `null` (the device chooses). The setting *scan_keep_original*
  (`GET me settings.scanKeepOriginal`, default on) is the default of the switch "Original-Scan behalten".
- **Photos by what is on them** (feature `photoSearch`, no AI on the server): the phones recognise image labels on the
  device (ML Kit, English) and send them: `PUT nodes/<id>/labels { labels, source: 'device' }` — a picture or video one
  writes to (`403` for a reader, `400` for another file), lower case, each once, replacing the old ones; `[]` = looked at,
  nothing found. Photo items carry `labeled`; `GET photos?unlabeled=1` lists the ones without labels in areas one writes
  to (the phones' backfill). `GET photos?q=<words>` (also `photos/months`): the photos with a label for every word —
  German words through `server/labels.json` (ML Kit's ~400 labels → German words and synonyms; a start of a word or a
  plural is enough: „Sonnen…“, „Hunde“), else the word as a label — and `search { terms, labels, total, chips: [{ label,
  text, count }] }` (the most frequent other labels of the hits, ≤ 6, `text` in the person's language) — and the same
  chips at the top of the answer as `terms: [{ term (the word to add to q), label, count }]` with `total`.

**Import** (since 1.8.0, `server/imports.js`, feature `cloudImport`): GateControl's cloud accounts (`gc.cloud`,
`permissions.cloudImport` — the OAuth apps of Google and Microsoft are set up in GateControl › Einstellungen ›
Cloud-Konten). Without `gc.cloud`, with no OAuth app (`gc.cloud.available()`) or with the setting *cloud_import* off: no
`cloudImport` in `features`, the routes answer `403 feature_off` (a person's jobs stay readable and cancellable).

- `POST import/connect { provider }` → `{ url }`: GateControl's OAuth start (`<GC_BASE_URL>/oauth/cloud/start?flow=…`; the
  portal opens it with `GC.openUrl`, else it shows the address to copy); afterwards GateControl returns to
  `/portal?drive=import&cloud=connected#plg-gatecontrol-drive` (or `cloud=error&cloudError=<code>`) — the portal opens
  "Importieren", says how it went and lets the jobs that waited for the account go on. A connection belongs to one person
  and this plugin (`gc.cloud.connections`); `error: 'auth'` on it: connect the account again (it keeps its id).
- A job (`POST import/jobs`) runs in the background as its person (their seat and rights, the change log's device
  `import:<provider>`), at most 200 items or 45 s a run, the jobs in turn; at most five running ones a person. Folders
  are made in the target (a folder of that name is used), their contents listed page by page; a file comes through
  `gc.cloud.import` (Google documents as docx / xlsx / pptx, drawings as pdf) and is committed with the original change
  date as `mtime`; a name that exists becomes a new version, the same bytes are skipped (`skipped`), an empty file is
  made without media. Where it stopped (a restart, GateControl's rate limit, a pause) it goes on — nothing is imported
  twice.
- A job: `{ id, provider, account, connection, state: 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled',
  targetFolderId, areaId, targetPath, total (files found so far), done, failed, skipped, folders, bytes, scanning, error,
  createdAt, updatedAt, finishedAt, failures [{ name, error }] (≤ 20) }`. `paused`: `error` `cloud_auth` (connect again,
  then `resume` with the new connection), `quota`, `cloud_off`; `failed`: `no_seat`, `not_found` / `forbidden` (the
  target is gone or no longer writable). An item fails with `not_found`, `too_large`, `unsupported`, `invalid`,
  `too_many` (≥ 50 000 items a job) or `cloud_error` (three tries; `resume` tries them again). The person gets the live
  event `import { job: { id, state, total, done, failed, skipped } }` after each run. Ended jobs go after 30 days.

## Virus scan (since 1.19.0, feature `scan`)

GateControl checks every file that comes into Drive's media right after it is stored (the GateControl version after
1.222.0 — Einstellungen › Sicherheit › Virenscan; contract: GateControl's `docs/feature-malware-scan-contract.md`).
Drive needs no newer GateControl for it: it reads the result where the host gives one (`scan` in `gc.media.info`) and
shows nothing with an older host. `GET me` `features` lists `'scan'` since 1.19.0 — a client may then read the field
below; without it, or while a node has no `scan`, there is nothing to show.

- **Every file node** of an answer (`node`, `items`, `current`, `changes[].node`, `recent`, …) and every photo item
  (`GET photos`, memories, albums) carries **`scan { state, blocked, finding }`** once Drive knows a result (no field:
  no result — an older GateControl, a file from before the scan, a file of the NAS journal before it was checked).
  `state`: `pending` (being checked) · `clean` · `infected` · `unscannable` (could not be checked: `finding` is the reason
  `encrypted`, `too_large`, `archive_depth`, `error`) · `unchecked` (the source is switched off). `finding`: the name of
  the find (`Win.Trojan.Agent-…`, `Eicar-Test-Signature`, `GC.Office.Macro`, …) or the reason. **`blocked` decides**,
  not `state`: a blocked file (quarantine, still being checked, not checkable and blocked by the administrator) has
  `preview: null` (and no `thumb` / `previewUrl`) and is not opened, downloaded, shared or handed over. `infected` with
  `blocked: false` is a file the administrator only marks: usable, but the clients warn.
- **Where it comes from:** `POST uploads/commit` (and every other way into the tree — upload links, the NAS journal,
  imports, `save_file` of Mail and GateDrop, copies, the office's save) takes the state of `gc.media.info`; the upload's
  own answer (`PUT …/media`, of a resumable upload the last part) carries the same `scan` for the device. A check that
  takes longer than the upload waits (15 s, big videos of the photo backup) leaves the file `pending` + `blocked`; the hook
  **`mediaScanned`** brings the result (also later ones: the nightly re-check with new signatures may block a file, an
  administrator may release or delete it — a deleted file stays a blocked node until someone deletes it). Each change of
  a file is **`op: 'scan'`** in the change log (`GET changes`) with the live event `changed`; the housekeeping asks again
  for files still `pending` (a missed hook).
- **Writes (since 1.28.1):** a kept state is only written when `state`, `blocked` or `finding` change (the nightly
  re-check finds almost every file clean again: no write). The hooks are queued and written together, one transaction
  per batch (what comes within 100 ms, at most 200; one batch at a time). A busy database (`ERR_BUSY`, `SQLITE_BUSY`):
  the batch again after 0.25 s, 1 s and 3 s, then its files wait 30 s for the next run (at most ten times) — one log
  line per run („scan states deferred (database busy)“ with `deferred`, `dropped`, `written`), none per file.
- **Refused:** `GET nodes/<id>/content`, `…/versions/<vid>/content`, `POST nodes/<id>/office`, `POST links` of a file,
  Mail's `give_file` and `share_link` answer **`423 { code: 'scan_pending' | 'quarantined' | 'scan_blocked', error,
  scan }`** (`scan_pending`: try again in a few seconds). `POST links { nodeIds }` (older GateControl) refuses with the
  same codes and `ids`; ZIPs and links of a selection with folders leave such files out (`skipped [{ id, reason:
  'blocked' }]`); GateControl's folder links and their ZIPs leave them out too. A copy (`ops`) keeps the state of its
  source; a device copy of a blocked file fails with `reason: 'blocked'`. The photo frame skips blocked pictures.
- **Uploads the scan refuses:** GateControl answers the upload itself — `422 { code: 'infected', finding }` (the
  administrator's action "Sofort löschen": no file) or `503 { code: 'scan_unavailable' }` (the scanner is away and
  uploads wait) — before Drive sees anything. Upload links: the visitor gets GateControl's refusal, nothing arrives.
  Handing a blocked file to Drive (`save_file` after `gc.media.handOver` of Mail or GateDrop) fails in the caller with
  `ERR_MEDIA_QUARANTINED` / `ERR_MEDIA_SCAN_PENDING` / `ERR_MEDIA_BLOCKED`.
- **Portal:** chips on tiles and rows — „Wird geprüft …“ (`pending` + blocked), „Gesperrt – Schadsoftware“
  (`infected` + blocked), „Gesperrt – nicht prüfbar“, „Warnung – Schadsoftware“ (marked), quietly „Nicht prüfbar“; a
  blocked file opens its menu with the reason instead of the preview (no download, preview, office, sharing, AI); a
  marked file asks before it downloads; a refused upload says „Datei abgelehnt – Schadsoftware gefunden.“ Photos show a
  shield on held-back pictures.
- **Apps:** show the same states (`scan` on nodes and photo items), offer no opening, download, sharing or "send" for
  `blocked`, treat `423` of a file (`GET …/media/<id>`, the content URL, previews) as the scan — `scan_pending` with
  `Retry-After` again later, `quarantined` „Datei gesperrt – Schadsoftware gefunden (<finding>)“, `scan_blocked`
  „Datei gesperrt – konnte nicht geprüft werden“ — and an upload's `422 infected` as „Datei abgelehnt“. The photo backup
  (resumable) reads `scan` of the last part's answer, or of the committed node.

## Home cache (since 1.20.0, features `offline` and `homeCache`)

GateControl ≥ 1.231.0 keeps files on the home gateways (Gateways › Zwischenspeicher; GateControl's docs/plugins.md
"Home cache"): an app in the home network loads them from the gateway at LAN speed, the server still decides who gets
what (a signed address, ten minutes). Drive offers its own files there (`permissions.homeCache`, new in 1.20.0 — the
administrator confirms it with the update; an older GateControl ignores the key). Drive checks at run time
(`typeof gc.homeCache?.offer === 'function'`) and lists `'homeCache'` in `GET me` `features` only then; without it
nothing of the below happens except "offline verfügbar". The minimum stays GateControl 1.216.0. Code:
`server/homecache.js`, migration 018.

- **"Offline verfügbar"** (feature `offline`, with every GateControl): `PUT nodes/<id>/offline` → `{ node }` with
  `offline: true`, `offlineAt` — a file or a folder (everything below it) the person may read; idempotent (the first
  time stays); at most 500 a person (`400 invalid { field: 'offline', max: 500 }`); a device the ransomware protection
  stopped may still mark (no file changes). `DELETE nodes/<id>/offline` → `{ id, offline: false, removed }` (also for
  a node that is gone or no longer readable). `GET offline` → `{ items }` — the marked nodes as a folder's items plus
  `offline`, `offlineAt`, newest first; only nodes not in the trash in areas the person reads. Gone with the node
  (purge). The apps keep these files on the device (their own matter); the server uses the marks for the home cache.
- **What Drive offers** (`gc.homeCache.offer({ mediaId, kind, userIds, priority })`):

  | Kind | Files | Priority |
  |---|---|---|
  | `drive` | opened in the last 30 days (the same as "Zuletzt geöffnet": `GET nodes/<id>/content`, `POST nodes/<id>/office`, `POST nodes/<id>/opened` — not a PC's sync, not pictures and videos) · "offline verfügbar" (files, and the files below a marked folder, ≤ 2000 a folder) | offline 90 · opened in 7 days 70 · in 30 days 60 |
  | `photos` | pictures and videos taken in the last 90 days (`takenAt`), the originals, ≤ 4000 | taken in 30 days 40 · in 90 days 30 |
  | `vault` | files of a vault fetched in 30 days (`GET nodes/<id>/content`, table `cache_uses`) or "offline verfügbar" — the ciphertext, the only form the server has | as `drive` |

  Never: folders, empty files, files in the trash, files the virus scan holds back (`blocked`), files of an archived
  team folder, older versions (previews: below). `userIds` = the people who may see the file now (the readers of its area: the
  owner, a family's members with a family seat, a child and — while *child_parents_view* is on — its parents, a team
  folder's people and group members with a business seat), at most 256 (those who opened or marked it first); a
  person's open or mark counts only while they may still read it. The same content in several files is one offer
  (GateControl keys its stock by SHA-256): its people united, the highest priority. At most 5000 offers. Whether a
  gateway keeps a kind is the administrator's switch there (`features.cache.kinds`; vault off by default); a gateway
  keeps a file only where one of its people has devices.
- **Kept in line** by the background run (see "Background"): every 15 minutes, the next minute after a change of
  "offline verfügbar", a seat, a team folder or the settings; what is new or changed (people, priority, kind, the file it
  comes from) is offered, what is no longer wanted (deleted, in the trash, held back, too old, nobody may see it) is
  withdrawn (`gc.homeCache.withdraw`), withdrawals first, then by priority; at most 250 host calls a run, the rest the
  next minute; an unchanged offer is not sent again (table `home_cache`). An error of one file (`ERR_NOT_FOUND`,
  `ERR_INVALID`) skips it; any other stops the run, which comes again the next minute. Without a valid licence nothing
  changes. A file GateControl already has from elsewhere (`offered: false`) gets no hint and does not count.
- **`lan` for the apps — exactly one endpoint:** `GET nodes/<id>/content` (app API
  `/api/v1/client/plugins/gatecontrol-drive/api/nodes/<id>/content` with the device token) answers, next to `url`, `name`, `mime`, `size`, `mediaId` (and `encrypted`, `vaultId`, `nameCipher` of a
  vault's file), **`lan: { url, sha256, tlsSha256, exp }`** when all of this holds — else the field is missing:
  the request is an app's (`user.app`; never the portal in a browser, which cannot pin a certificate), Drive offered this
  content, and GateControl answers a hint (`gc.homeCache.lanHint({ mediaId }, req)`): the app is at the site of a
  gateway — **it sends its own LAN IPv4 addresses with the request, header `X-GC-Local: 192.168.1.23[,…]` or
  `?local=`** (GateControl's home-network check: the same public address and one of them in the gateway's LAN) —, that
  gateway holds the file (its last report) and the person is one of the offer's people. Drive asks GateControl only for
  content it offered (no host call otherwise) and never fails the answer over it. Not with `lan`: an older version
  (`…/versions/<vid>/content`), `GET photos` items and every preview (`preview.url` / `largeUrl`, `previewUrl`) — the
  apps load a photo's original through `GET nodes/<id>/content` too (Android `DriveApi.download`, Windows
  `drive-api.js` `content`), so a photo of the last 90 days comes with `lan` there (previews: their own hints, below). **The app:** loads `lan.url` over
  HTTPS from the gateway's LAN address (self-signed certificate without a name: no host name check) **pinning**
  `tlsSha256` (SHA-256 of the certificate's DER, hex lower case), before `exp` (Unix seconds, ≤ 10 minutes; `Range`
  works), checks the SHA-256 of the bytes against `lan.sha256` (the node's `sha256`) and on any error — TLS, 403, 404,
  a timeout, another hash — falls back to the normal download (`url` / `GET …/media/<mediaId>`). The address is never
  kept beyond `exp`.
- **Administrators:** `GET admin/overview` carries `homeCache { available, files, bytes, lastRunAt, error }` (the
  files Drive offers now; `error` the code of a failed last run) — one line on the overview ("Zwischenspeicher im
  Heimnetz: 123 Dateien (4,2 GB) den Heim-Gateways angeboten …"); the same as a status line below Drive's settings
  (hook `settingsStatus`, `warn` after a failed run). Nothing while GateControl has no home cache.
- **Previews** (since 1.24.0, feature `homeCachePreviews`; GateControl ≥ 1.249.0 — `gc.homeCache.previews === true`,
  `gc.homeCache.lanHints`; migration 019): GateControl's preview pictures go to the stock as well, so the photo and file
  grids of an app at home load from the gateway.

  | Preview | Of | Priority |
  |---|---|---|
  | `small` (≤ 320 px, some 10–40 KB) | every picture and video Drive offers (above) · the newest 8000 photos and videos of any age (not a vault's) | 95 |
  | `large` (≤ 1280 px) | the pictures and videos offered with priority 40 or more (offline, opened, taken in 30 days) | 45 |

  One offer per content and size (`gc.homeCache.offer({ mediaId, preview, kind, userIds, priority })`, key
  `ps:<content>` / `pl:<content>` in `home_cache`, column `preview`), its people and kind as for the file (`drive` for
  a file someone keeps or opened, `photos` for the grid's), at most 12 000 previews. Only what GateControl has a preview
  of (`gc.media.previews` — not documents, not a video without the device's picture); one not made yet
  (`ERR_PREVIEW_PENDING`) is made by GateControl and offered at a later run. Withdrawn like a file
  (`withdraw(mediaId, { preview })`). They count against the gateway's limit like any file.
  **Hints:** every answer of an app (`user.app`) gets, for each file node with a `preview` Drive offered, `preview.lan`
  (small) and `preview.largeLan` (large), for each `GET photos` item `previewLan` / `largeLan` — `{ url, sha256,
  tlsSha256, exp }` like `lan` above, only while GateControl answers one (`gc.homeCache.lanHints(…, req)`, one call per
  answer, after the virus scan's states: a held-back file has no preview); else the fields are missing. The app sends
  `X-GC-Local` with its lists too (only with the feature `homeCachePreviews`), loads `lan` like a file's (pinned,
  SHA-256 checked) and on any error the preview URL as before; the picture is kept per media id as before.
  `GET admin/overview` `homeCache` also carries `previews` and `previewBytes` (the previews offered; `files` and
  `bytes` are the files alone). An older GateControl: no previews in the stock, no hints, no feature (its `offer` would
  take the file).

## Overview (since 1.18.0, feature `overview`)

The start of Drive in the apps and the portal: **Übersicht | Dateien | Fotos**, the overview first. `GET overview`
answers everything for it in one request (`server/overview.js`); a part is left out when it has nothing (but
`memoryPicks`, always an array since 1.28.0), `people` is `null` while the person's switch `people` is off. Well under 300 ms with some thousand nodes (`test/overview.test.js`).

- `todo { deadlines, deadlinesTotal, review?, toFile, toFileHint }` — the next three deadlines from today as `GET
  deadlines` answers them (Drive has no "done": every deadline from today to today + 365 days, the range of `GET
  deadlines`) and how many there are; `review` the photos to check (the review mark, left out at 0); `toFile` Mail's
  attachments to file (Mail ≥ 1.7.0, its service `tofile_count` — `permissions.services`
  `"gatecontrol-mail:tofile_count"`, asked at most once a minute per person), `null` without Mail or when it refuses;
  `toFileHint` the folder Drive suggested for the newest one („Familie › Versicherungen“) or `null`. Left out when none
  of them has anything.
- `recent` — ≤ 10 files like a folder's items (with `preview`, `geo`, `source`, `insight`) plus `areaLabel` and
  `openedAt` or `changedAt`, newest first: what the person opened, filled up with the files they changed or uploaded last
  (`changedAt`). No folders, pictures, videos or files of a vault. **Opened** (table `recent_opens`, ≤ 200 a person):
  `GET nodes/<id>/content` (the apps, the PC, the portal — open, preview, download), `POST nodes/<id>/office` and `POST
  nodes/<id>/opened` (`204`: the device opened the copy it has — the apps call it instead of downloading again; read
  access, a stopped device too; a parent opening a file of a child's folder: the child is told as for content); not
  an older version, and not what a PC fetches for a folder it syncs (a folder of mode `sync` in `PUT
  devices/<id>/folders` of the device of the asking token — those fetches are the sync).
- `memories [≤ 4 { yearsAgo, date, count, cover, id }]` — this calendar day (± 1 day) in earlier years like `GET
  photos/memories`, the nearest first; `count` every photo of that day, `cover` the first as a photo item. The client
  makes the label („Heute vor 2 Jahren“). Since 1.26.0 only private photos (see "Memories") and only a day with **more
  than 10** of them; `id` the collection of `GET memories/photos` — „Alle“ opens the page „Erinnerungen“ while `GET me`
  has `memoryCollections`.
- `memoryPicks [≤ 4 collection]` (since 1.28.0, feature `memoryPicks`) — **always there**, an array: `[]` while
  `memories` has a day; otherwise collections of `GET memories` for today (see "Memories"), **exactly as it answers
  them**: `{ id, kind, count, cover, from, to }` plus the kind's own fields (`trip`: `place`, `places`, `days`,
  `firstDay`, `lastDay`; `person`: `person`; `month`: `yearsAgo`, `month`; `year`: `year`; `place`: `place`). For
  variety the first `trip`, `person`, `month`, `year` and `place` (in this order, those that exist), then filled up in
  the page's order; **never `day`**. Only private photos, like the page. So the tile „Erinnerungen“ and its „Alle“ stay
  on the days without „Heute vor X Jahren“ (Drive < 1.28.0: the tile was left out then). The client titles a card as
  the page does („2024 im Rückblick“, „Hamburg“, „Mit Noah“) and opens it with `GET memories/photos?id=`. Worked out
  (`memories.picks`: the same queries as `GET memories`, the covers of the chosen ones only) only when `memories` is
  empty. Example:

  ```json
  "memoryPicks": [
    { "id": "trip:2025-07-10:2025-07-14", "kind": "trip",
      "place": { "key": "geonames:2911298", "name": "Hamburg", "region": "Hamburg", "country": "DE" },
      "places": ["Hamburg"], "days": 5, "firstDay": "2025-07-10", "lastDay": "2025-07-14", "count": 16,
      "cover": { "id": 812, "name": "IMG_2041.jpg", "…": "a photo item as GET photos has it" },
      "from": "2025-07-10T00:00:00.000Z", "to": "2025-07-15T00:00:00.000Z" },
    { "id": "person:7", "kind": "person", "person": { "id": 7, "name": "Noah" }, "count": 11,
      "cover": { "id": 640, "…": "…" }, "from": "2024-01-01T11:00:00.000Z", "to": "2024-01-21T11:00:00.000Z" },
    { "id": "month:2025-10", "kind": "month", "yearsAgo": 1, "month": "2025-10", "count": 20,
      "cover": { "id": 901, "…": "…" }, "from": "2025-10-01T00:00:00.000Z", "to": "2025-11-01T00:00:00.000Z" },
    { "id": "year:2024", "kind": "year", "year": 2024, "count": 71,
      "cover": { "id": 433, "…": "…" }, "from": "2024-01-01T00:00:00.000Z", "to": "2025-01-01T00:00:00.000Z" }
  ]
  ```
- `people { people: [≤ 8], unnamed } | null` — the people with a name who are not hidden, most photos first, as `GET
  people` answers them; `unnamed` how many without a name are not hidden ("Wer ist das?").
- `places { top: [≤ 3 { key, name, count }], cluster: { lat, lon, count }, total }` — the places with the most photos,
  one bubble for the small map (at the place with the most photos, the count of every photo with a place), `total`.
- `activity [≤ 5 { at, user { id, name }, kind, count, area { id, label }, folder { id, path } | null, sample }]` —
  "Neu in Familie": what others did in the family's and the teams' areas the person reads in the last 14 days (the
  change log): `added_photos` / `added_files` (new pictures and videos / other files), `changed` (a file's new content);
  one entry per person, folder and kind while each event is within an hour of the entry's newest; `sample` the newest
  file as a folder item; `folder` null at the top of the area.
- `storage { used, total, target, areaId }` — my files: their bytes, the area's quota (`null`: none), the label of its
  storage target (`null`: this server) — as the portal's menu shows it.

## Memories (since 1.26.0, feature `memoryCollections`)

The page **„Erinnerungen“** of the apps and the portal (the overview's „Alle“ and its cards open it; an app without
`memoryCollections` in `GET me` opens „Fotos“ as before). `server/memories.js`.

**Only private photos** — in every collection, in `GET photos/memories` and in the overview's cards: the pictures and
videos of every area the person reads (never the trash or a vault) but **not** below their work folder, **not** marked
„Prüfen“ (the review mark: still to be sorted) and **not** in a team folder (a team's photos are work). Whatever
`workInMemories` says — since 1.26.0 that setting is the photo frame's alone. A photo checked as private (the mark
ends) counts again; one moved into the work folder no longer does.

`GET memories?date=` (default today, the server's time zone) → `{ date, home, collections }`. Each collection: `{ id,
kind, count, cover, from, to }` — `cover` a photo item (the first photo; for a person the newest), `from` / `to` the
time it covers (ISO) — and by kind, in this order:

| kind | Shown as | Rule (constants in `server/memories.js`) | More fields | `id` |
| --- | --- | --- | --- | --- |
| `day` | „Heute vor X Jahren“ | this calendar day ± 1 day in each earlier year with **more than 10** photos (`DAY_MORE_THAN`) | `yearsAgo`, `date` | `day:YYYY-MM-DD` |
| `trip` | „Ausflüge und Reisen“ | days in a row with photos at a city **at least 40 km from home** (`TRIP_KM`); one day without photos near home between two such days does not end it (≤ 62 days); **≥ 10** photos there (`TRIP_MIN`); the newest 30 | `place { key, name, region, country }` (most photos), `places` [≤ 3 names], `days`, `firstDay`, `lastDay` | `trip:YYYY-MM-DD:YYYY-MM-DD` |
| `person` | „Mit Noah“ | my named people, not hidden, on **≥ 10** private photos (`PERSON_MIN`) while my switch `people` is on; the 20 with most | `person { id, name }` | `person:<id>` |
| `month` | „Diesen Monat vor X Jahren“ | this calendar month in each earlier year with **≥ 20** photos (`MONTH_MIN`) | `yearsAgo`, `month` (YYYY-MM) | `month:YYYY-MM` |
| `year` | „Jahresrückblick“ | every year before this one with **≥ 50** photos (`YEAR_MIN`) | `year` | `year:YYYY` |
| `place` | „Orte“ („Langenlonsheim · 12 Fotos“) | the cities with **≥ 10** photos (`PLACE_MIN`); the 20 with most | `place { key, name, region, country }` | `place:geonames:<id>` |

**Home** (`home { key, name }` or `null`): the city (feature `photoPlaces`, GeoNames offline) with private photos on
the most days, then the most photos — worked out from the photos each time, nothing stored. Without photos with a
place: no home and no trips. A trip's photos are those at its cities at least 40 km from home, from its first to its
last day (photos without a place on those days are not in it).

`GET memories/photos?id=&before=&limit=` → `{ id, items, next }`: the photos of one collection like `GET photos` —
newest first, ≤ 200 a page (default 100), `next` the `before` of the next page. The collection is worked out again
from its `id` (a collection that no longer reaches its minimum still answers its photos). A wrong `id`: `400 invalid {
field: 'id' }`; `person:<id>` not mine: `404 not_found { field: 'id' }`; `date` not a day: `400 invalid { field:
'date' }`. A parent looking at photos of a child's folder: the child is told as for `GET photos`.

**Cheap** — `GET memories` is one grouped query over the private photos (by the hour taken and the city, on the
covering index `nodes_memories`, migration 021), the people's counts (faces → nodes by key) and the covers by id;
`GET memories/photos` a page on the index of the time taken (`nodes_taken`, forced with `INDEXED BY`), of the place
(`nodes_geo_place`) or of the person's faces (`faces_person`). `test/memories_speed.test.js`: 50 000 photos, every
statement of `GET memories`, `GET memories/photos` (each kind), `photos/memories`, `GET photos`, `photos/months` and
`GET overview` under 200 ms, with the query plans checked — since 1.28.0 also `GET overview` on a day without „Heute vor
X Jahren“ (with its `memoryPicks`).

## Places and people (since 1.16.0, features `photoPlaces` and `photoPeople`)

Where a photo was taken and who is on it — for the search („mama hamburg“), the map and the people. Pictures never go to
anybody: the phones read the position (EXIF) and find the faces on the device; Drive keeps coordinates, place names
and feature vectors (numbers) and groups those. People and their names belong to each person (`user_id`): nobody sees
another one's people.

**Places** (`server/places.js`, `server/geonames.js`, feature `photoPlaces`):

- `POST uploads/commit { …, geo: { lat, lon } }` (WGS84, rounded to 6 decimals; not a position: `400 invalid { field:
  'geo' }`; (0, 0) counts as none — cameras without a fix write it). Without `geo` the photo has no place; a new version
  without one keeps the old place. `PUT nodes/<id>/geo { lat, lon } | { none: true }` → `{ node }` fills one in for a
  photo backed up before (write access, else `403`; `none`: looked at, no position). `GET photos?unlocated=1`: the
  photos without a place, not marked none, in areas one writes to (the phones' backfill, like `unlabeled`).
- Photo items and nodes carry `geo: { lat, lon, place: { key, name, district, region, country } | null } | null` and
  `located` (a place, or marked none). `key` (`geonames:<id>`) is stable per city (Stadt bzw. Gemeinde); `district` the
  Ortsteil; `name`, `district` and `region` German where GeoNames has it; `country` ISO-2 (the clients show it in the
  viewer's language).
- Place names offline: GeoNames `cities1000` (every populated place with ≥ 1000 inhabitants, ~170 000, CC BY 4.0),
  shortened to the geonameid, the position (1e-4°), the country, the region (admin1), the name and — where it differs —
  the German and English one: `server/places.txt.gz` (2.7 MB packed, 6.9 MB unpacked), built by `test/build-places.js`
  (not packed). Loaded on first use (~0.4 s, ~25 MB), the nearest place through a grid of 0.25° (≈ 10 µs). Districts:
  where the admin codes name the municipality (DE, FR, BE: admin4; AT, CH, IT, ES, PL: admin3; NL: admin2) every place of
  a municipality but its largest is a district of it; elsewhere a section of a place (PPLX) belongs to the nearest city
  within 15 km. The nearest place within 50 km names the city (a district: its city and itself; a city: its nearest
  district within 3 km); farther out (at sea) the photo has coordinates and no place.
- `GET photos/places` (the filters of `GET photos`) → `{ places: [{ key, name, region, country, count, lat, lon, from, to,
  cover }] }` by count (≤ 500; `cover`: the newest photo item). `GET photos/map?bbox=<w,s,e,n>&zoom=<0..19>` →
  `{ clusters: [{ lat, lon, count, key | null, cover }] }`: a grid per zoom level (cells of 64 px), at most 200 (a
  coarser grid while there would be more), `key` where a cluster is exactly one place; `w > e` crosses the date line.
- Filters of `GET photos` and `photos/months`: `place=<key>` (a city — or a district by its own key, as
  `photos/suggest` names it), `bbox=<w,s,e,n>`; with `place` `districts=1` adds `districts: [{ name, count }]`.
- `photos/settings` (per person): `keepGeo` (default on; off: the apps send no places, the server drops `geo` of this
  person's commits and `PUT nodes/<id>/geo`, `unlocated` lists nothing). `DELETE photos/geo` → `{ deleted }`: the places
  of every photo the person uploaded go (marked none, so the phones do not fill them in again). `stripGeoOnShare` is
  not offered: GateControl hands out the files of links itself, and a plugin cannot change a media file's bytes.

**People** (`server/faces.js`, feature `photoPeople`):

- Every device uses the same model, else the vectors do not compare: YuNet (detection, 5 points) and SFace (128 values,
  aligned to 112×112 by the 5 points, L2-normed), both ONNX from OpenCV Zoo — model id `sface-2021dec`. Drive takes only
  the ids of `MODELS` (`400 invalid { field: 'model' }`), each with its thresholds (cosine): `same` 0.42 (the same
  person), `maybe` 0.30 (unsure), `merge` 0.45 (centre to centre: "Sieht aus wie …").
- `photos/settings`: `people` (default off) and `peopleKids` (default off). `PUT { people: false }` deletes every face,
  person and name of the person → `{ …, deleted }` (the faces). The children's folders (`child:<user>`) only with
  `peopleKids`; off again, their faces go.
- `PUT nodes/<id>/faces { model, faces: [{ box: [x, y, w, h], landmarks?: [[x, y] ×5], score, embedding }] }` → `{ id,
  model, faces: [{ id, box, person | null }] }`: a picture one reads; `box` 0 … 1 of the upright picture; `embedding`
  base64 of float32 little endian; ≤ 50 faces; `[]` = looked at, none. A second call replaces this picture's faces for
  this person and model (a face confirmed before keeps its person where the new box covers the old one, and a rejection
  stays). `403 feature_off` while `people` is off — also `{ reason: 'kids' }` for a child's folder while `peopleKids` is
  off; `409 encrypted` for a vault. `GET photos?unfaced=1&model=<id>`: the pictures one reads not yet looked at for this
  person and model (the devices' backfill; `403 feature_off` while off).
- Grouping (on each `PUT faces`, incremental): a new face goes to the most similar person when ≥ `same`; else it is
  unsure (between `maybe` and `same` to the nearest person that is not hidden) and joins the most similar open group
  (≥ `same`) or starts one; a group of 3 faces becomes a person without a name. A person's centre is the normalised sum
  of its faces' vectors — kept as the sum (`persons.sum`, a BLOB like the faces' vectors), so a face in or out changes
  it at once. The centres of a person's people and groups stay in memory per person and model: a new face is compared
  with those, never with every face (3 500 faces on 1 500 photos: a `PUT` ≈ 5–30 ms). Rejected pairs (`confirm … yes:
  false`, `faces/<id>/move`) are never suggested again.
- `GET people` → `{ people: [{ id, name | null, count, hidden, cover: { faceId, nodeId, box, item }, contact | null }],
  progress: { done, total } }` (named first, then by count; `count`: photos; `item` the photo item with `previewUrl` /
  `largeUrl` — the client cuts the face out; `progress`: pictures looked at / every picture faces are found on).
  `GET people/<id>` → `{ person: { …, together: [{ id, name, count }], places: [{ key, name, count }], uncertain, years:
  { from, to } } }`.
- `PATCH people/<id> { name?, hidden?, contact?: { kind: 'family' | 'contact', id, name } | null }` → `{ person,
  mergedInto }`: a name another person of mine carries (case and accents aside) merges this one into that one; `''`
  removes the name. `POST people/<id>/merge { into }` → `{ person }`. `GET people/<id>/similar` → `{ people: [{ id, name,
  count, score }] }` (≥ `merge`, ≤ 3, not hidden). `GET people/<id>/uncertain?limit=` → `{ faces: [{ faceId, box, item,
  score }] }`; `POST people/<id>/confirm { faceIds, yes }` → `{ person, changed }`. `POST faces/<id>/move { person: <id> |
  null }` → `{ face: { id, person } }` ("Zu … verschieben" / "Nicht diese Person").
- `GET photos?person=<id>[,<id>…]`: the photos with every one of them (with `q`, `place`, `class`); items carry `people:
  [id]` (named, not hidden) with `with=people`. A hidden person is out of the search, the bar and the suggestions.
- A photo deleted for good takes its faces and its place along (`nodes.forget`); in the trash they are not counted. When
  people change (a new one, a name, hidden, merged, faces confirmed or moved, all deleted) the change log gets the op
  `people` at the root of my files — the other devices reload.

**Search** (both): `q` on `GET photos` and `photos/months` also matches my people's names (not hidden) and place names —
city, district, region and country, German and English, without accents (also „koeln“), a word or the start of one
(3 letters and more); every word must match a person, a place or what is on the picture: „mama hamburg“ finds the
photos with Mama in Hamburg. `search` adds `people: [{ id, name }]` and `places: [{ key, name }]` (the marks found).
`GET photos/suggest?q=` → `{ people: [{ id, name, count }], places: [{ key, name, sub, count }], labels: [{ label, text,
count }] }` (≤ 5 each; `sub`: the region and country, a district's city) — the suggestions while typing.

## Several at once (since 1.12.0, feature `bulk`)

Move, copy, trash, restore and purge of a selection as **one job** (`server/ops.js`, migration `010_ops.sql`) — the
selection of the apps and the portal (mockup "Mehrfachauswahl"). A job runs as its person (their rights, their device:
the change log, the live event `changed`, the ransomware protection and the sync of every device see each node it
moves, makes or trashes like a single request's). A small one is done within its request (`state: 'done'` in the
answer); the rest goes on in the plugin process right after the answer and, after a restart, in the background run.

* `POST ops/check { op, ids, target? }` looks first: `items` (the ids that may go — a node inside another chosen folder
  goes with it), `files`, `folders`, `bytes` (folders with everything in them), `conflicts` (≤ 500, then
  `conflictsMore`): `{ id, name, path, isDir, size, mtime, existing: { id, size, mtime, isDir }, same }` — the names at
  the target; folders of the same name merge (`merges`), what is in them is looked at too (`path` "Ordner/datei");
  `same`: the same content (SHA-256 and size) — `blocked`: `{ id, name, reason }` with `not_found`, `forbidden` (no
  right: a reader, a parent in a child's folder, an archived team folder), `root` (the top folder of an area),
  `into_itself`, `same_folder` (a move to where it is), `encrypted` (see vaults below), `locked` (a document someone
  edits in the browser — move and trash); `quota { needed, free }` (a copy, a move into another area); `tooMany`.
  Moving, trashing, restoring and purging need the right to write; **copying needs the right to read** the source.
* `POST ops { op, ids, target?, onConflict? }` → `{ op }`; blocked ids are not refused but end in `results.failed`.
  The same name at the target (`onConflict`, default `version`): a file onto a file with **the same content counts as
  done — nothing is stored twice** (a move puts the moved one into the trash); `version`: it becomes the new content of
  the file there (the content there a version; a moved file's own older versions go with it — such a move cannot be
  undone); `rename`: both stay ("Brief (2).pdf"); `skip`: it stays where it is. A folder onto a folder: merged. A file
  onto a folder or the other way round: `skip` skips, otherwise a free name. A copy of a folder into the folder it is in:
  "Ordner (2)". Errors: `400 invalid { field }`, `404` / `403` of the target, `409 job_limit { max: 5 }` (running jobs a
  person), `413 too_large { max: 10000 }` (nodes after the folders are counted; ≤ 10 000 ids), `507 quota { needed,
  free }`, `423 device_locked`.
  **The answer comes at once** (since 1.12.2; up to 1.12.1 the request worked on the job for up to 5 s — the apps'
  "Ziel wählen" waited that long): a quick job — no copy, at most 50 nodes with what is in the folders — is worked on
  for at most 0.3 s within its request and mostly comes back `done`; any other comes back `running` and goes on in the
  plugin process right after the answer (after a restart: in the background run), the live event `op` tells how it
  goes. The answer carries the job's `files` (at most 50, as the live event) so an app can list them from the start.
  The live event may come before the answer: a client keeps an ended state it already has (`updatedAt`). The same for
  `POST ops/<id>/undo` (quick: the job touched at most 50 nodes).
* A job: `{ id, kind ('move' | 'copy' | 'trash' | 'restore' | 'purge' | 'undo'), state ('running' | 'done' | 'failed' |
  'cancelled'), items (ids asked for), total, done (files), bytesTotal, bytesDone, label (the first one's name; null in a
  vault), onConflict, targetId?, targetAreaId?, targetPath?, targetName?, transfer? ('client' | 'server'),
  transfersLeft?, results { done, skipped, failedCount, failed: [{ id, name, reason }] (≤ 100), resultIds (the top
  nodes at the target, ≤ 500 — "neu hier") }, createdAt, updatedAt, finishedAt, undoUntil?, undoOf?, undoneBy?, error? }`.
  The live event **`op`** `{ op }` goes to the person (at most one a second per job, the last always). `GET ops?state=`,
  `GET ops/<id>`; `DELETE ops/<id>` cancels (what is done stays and can be undone). A job always ends right after its
  last row (since 1.12.1; 1.12.0 could leave one `running` with everything done — the background run ends those).
* **The files of a job** (since 1.12.1) — `GET ops/<id>?files=1` adds `files: [{ seq, nodeId, name, size, isDir, state
  ('waiting' | 'running' | 'done' | 'skipped' | 'failed'), reason?, bytesDone? }]` and `filesMore`: the job's rows (a
  move, trash, restore, purge, undo: the chosen items; a copy: its files and the chosen folders; a vault's: `name` null,
  `encrypted`, `nameCipher`), at most 500 from a few before the one at work. The one at work is `running` without
  `bytesDone` (no measure of its bytes — an indeterminate bar); a cancelled job's rest is `skipped` (`reason:
  'cancelled'`). `GET ops?files=1` and the live event `op` carry at most 50 a job. Without `files=1` nothing changes.
* **Undo** — `POST ops/<id>/undo` until `undoUntil` (15 minutes after the end; move, copy, trash): a move goes back, a
  trash comes out of the trash, the copies go into the trash (a copy that became the new content of a file: the content
  before comes back). What changed since is skipped (`results.skipped`). The undo is a job of its own (`kind: 'undo'`);
  `409 conflict { reason: 'expired' | 'undone' | 'running' | 'nothing' }`.
* **Copying** takes files with their current content (no older versions, no links, no AI suggestion — AI for documents
  looks at the copies by the area's setting; the recognised text goes along) and folders with everything in them.
  GateControl's media API (≤ 1.214) has **no copy of a media file** and a plugin may not fetch its own media: the bytes
  are brought by a device. While `op.transfer` is `client` and `transfersLeft` > 0, a device takes up to 20 files at a
  time — `POST ops/<id>/transfers { limit?, maxSize? }` → `{ transfers: [{ id, nodeId, name, size, sha256, mime, url,
  encrypted?, vaultId?, nameCipher? }], left }` (leased to it for 15 minutes; `url` signed for the person, 1 h, ranges
  work) —, downloads each, uploads it unchanged like any file (`PUT …/media`, resumable) and hands it over:
  `POST ops/<id>/transfers/<id> { mediaId }` → `{ op, node }` (another SHA-256 than the original's: that file fails as
  `changed`; not the person's fresh upload: `409 upload_invalid`; a job no longer running: `409 conflict { reason }`,
  the upload is dropped), or gives it up with `{ failed: true, reason? }`. Folders, empty files and the same content at
  the target need no bytes. The portal brings files up to 100 MB (`GC.mediaBytes`, `GC.upload`), larger ones wait for
  the Windows or Android app; a copy nobody brings bytes for within 24 hours ends as `failed` (`error: 'abandoned'`).
  **GateControl ≥ 1.215.0** copies on the server (`gc.media.copy(mediaId, { area })` — a hard link, S3's CopyObject or a
  stream; feature `copyServer`): `transfer: 'server'`, no device, the job goes on in the plugin process and the
  background run like a move, also when every app is closed; the apps offer copying only then ("Braucht GateControl
  1.215"), the portal keeps bringing bytes on an older GateControl. A copy waiting for a device when GateControl is
  updated goes on on the server. GateControl's copy is unclaimed until Drive claims it at its path (an orphan goes after
  24 h); no copy is made within the request (a copy between storage targets may take up to 30 minutes;
  up to 1.12.1: no file over 16 MB) — the job goes on right after the answer; a storage target that does not answer (`ERR_BUSY`) makes the job
  wait a minute; a source changed on its target: that file `failed` (`changed`); a copy that fails otherwise (also
  `ERR_TIMEOUT`): `failed` (`copy`); the quota ends the job. Links with paths take up to 5000 files and 1 TiB together
  (`413 too_large { maxBytes }`).
* **Vaults:** nothing goes into or out of a vault, its folder is never moved or copied (`encrypted`); inside **the same
  vault** move, copy and trash work — a copy keeps the ciphertext and `nameCipher` as they are (the encryption is bound
  to the vault, not to a folder), with a new opaque name; there are no conflicts between opaque names.
* **A ZIP of a selection** (feature `zip`): `POST zip { ids, name? }` → `{ url, name, expiresAt, files, skipped }` — a
  link of GateControl's public links for 15 minutes that is in no list (`url` ends in `/zip`: GateControl streams stored
  entries, ZIP64 beyond 4 GiB, UTF-8 names). One folder with everything in it (≤ 10 000 files), or 1 … 20 files from
  anywhere (the same name twice gets "(2)"; empty files are left out: `skipped`). Reading is enough. Anything else
  `400 invalid { reason: 'mixed' }` (a folder with other ids) or `{ reason: 'too_many', max: 20 }` — GateControl's
  links take one folder or up to 20 files; a vault `409 encrypted`; `403 links_disabled`, `409 no_public_url`.
  **GateControl ≥ 1.215.0** (files links with a path per entry, feature `zipMixed`): any selection — a chosen folder
  becomes its files under the folder's name ("Fotos/2026/a.jpg"; a snapshot of now), up to GateControl's limit
  (`400 invalid { reason: 'too_many', max }`); a single folder alone stays a folder link.
* **One link for several files** (feature `multiLink`): `POST links { nodeIds }` → a link of kind `files` for 2 … 20
  files (`nodeIds`, `count`; title "N Dateien" unless given). A folder among them: `400 invalid { reason: 'mixed' }`
  (GateControl's links take no folders and files together); more than 20: `{ reason: 'too_many', max: 20 }`; an empty
  file: `{ reason: 'empty', ids }`. `GET links?nodeId=` finds such a link by any of its files; one of them in the trash
  ends it. With `zipMixed` folders may be among them too (their files with paths, a snapshot; the answer also has
  `files` and `skipped` — empty files); any file of it in the trash ends the link.

## Vault folders (Tresor-Ordner, since 1.9.0, feature `vault`)

A vault is a folder whose **contents and names are encrypted on the devices** (end-to-end). The server (`server/vault.js`)
keeps ciphertext, sizes, times, public keys and wrapped keys only — never a name, a content or a key it could read
(`test/vault.test.js` searches every table, the kv store, every media file, the pushes, events and logs for them).
Who may use a vault: whoever reads its area (see "Areas and rights"); write rights as in the area.

What a vault does **not** have: previews (`preview: null`), recognised text (`text` of a commit is dropped), search
(its nodes are never found), public links (`409 encrypted` for the vault, anything in it and every folder holding one;
a folder link of a folder a vault is made in ends — `endedWhy: 'vault'`), the AI for documents (never queued, `GET
insight` → `status: 'off'`, `POST insight` / `insight/apply` → `409 encrypted`, no deadlines, a reminder → `409
encrypted`), the import as a target (`409 encrypted`; a running job with such a target fails with `encrypted`),
albums and the photo frame, office in the browser (`409 encrypted`), the type of a file (always
`application/octet-stream`), `takenAt`, the entropy hint of the ransomware protection (a vault's files are random by
design; the protection still counts overwrites, renames and deletes). What works as everywhere: versions, the trash,
the time travel (also an encrypted name of then), the change log, the NAS (opaque names, ciphertext), quotas.

### API

```
POST   vaults                     { id, parentId, nameCipher, recoveryPub, recoveryAuth, recoveryWrap, device: { publicKey, name?, platform? }, wrap }
                                  → { vault, node } — id: 22 characters base64url the device chose (16 random bytes);
                                    not inside another vault; the creating device approved with the wrap of key version 1.
                                    Since 1.11.0 `parentId` (a folder the person writes to) only names the area: the vault
                                    goes into the top folder of that area, wherever the person was
GET    vaults                     → { vaults: [Vault] } — the vaults of the areas the person reads (not in the trash)
GET    vaults/<id>                → { vault }
GET    vaults/<id>/keys?deviceId= → { deviceId, state: 'approved'|'pending'|'revoked', keyVersion, keys: [{ keyVersion, wrap }] }
                                    — one of the person's own devices only (another's: 404); keys only when approved
GET    vaults/<id>/recovery       → { recoveryPub, keyVersion, keys: [{ keyVersion, wrap }] } — the recovery key's wraps
PUT    vaults/<id>/recovery       { pub, auth, wraps: [{ keyVersion, wrap }] (every version) } → { vault } — a new recovery key
                                    (write right and an approved device; the person becomes its holder)
GET    vaults/<id>/devices        → { devices: [Device] } — every device of the vault, with its public key (to approve)
POST   vaults/<id>/devices        { publicKey, name?, platform? } → { device } — a device of the person asks (pending; an
                                    approved one stays approved). The people with an approved device get the push
                                    topic `vault` and the live event `vault` { vault, event: 'request', device }
POST   vaults/<id>/devices/<deviceId>/approve  { wraps: [{ keyVersion, wrap }] } or { wrap } (the current version only),
                                    via?: 'recovery', recoveryAuth?
                                  → { device } — at least the current version (better: every version the approver has,
                                    so older files open too). Who: a person with an approved device of this vault, or —
                                    for their own device only — the person with the recovery key (via 'recovery' and its
                                    proof recoveryAuth; a wrong one: 403 { reason: 'recovery_auth' }). Live event 'approved'
DELETE vaults/<id>/devices/<deviceId>  → { device } — declined / removed (its wraps go; an approved one: needsRotation).
                                    The device's person, anyone with an approved device for a request, another
                                    person's approved device only with the write right
POST   vaults/<id>/rotate         { keyVersion: current + 1, wraps: [{ deviceId, wrap }] — exactly every approved device,
                                    recoveryWrap | recovery: { pub, auth, wraps: [{ keyVersion, wrap }] (every version) } }
                                  → { vault } — write right and an approved device. 409 { devices } when the list does not
                                    match, 409 { keyVersion } for another version, 409 { reason: 'recovery_required' }
                                    when the holder of the recovery key no longer reads the area (then `recovery`)

Vault  = { id, nodeId, areaId, parentId, nameCipher, keyVersion, recoveryPub, recoveryHolder, needsRotation, createdAt,
           createdBy, rotatedAt, myDevices: [{ deviceId, state, name }], pending (requests an approved device of mine
           can answer, else 0) }
Device = { deviceId, userId, name, platform, publicKey, state, via: 'create'|'device'|'recovery'|null, createdAt,
           approvedAt, approvedBy, revokedAt }
```

Nodes of a vault (its folder and everything below) carry `encrypted: true`, `vaultId`, `nameCipher`, `keyVersion` (of
the content; `null` after a version was restored — the content's header says it); their `name` is opaque (32 hex
characters, also the file name on a NAS). In a vault:

* `POST nodes { parentId, encrypted: true, nameCipher, keyVersion }` — a folder;
* `POST uploads/commit { mediaId, parentId, encrypted: true, nameCipher, keyVersion, mtime? }` — a file (the upload is
  the ciphertext, any type); a new version of a file: `{ …, name: <its opaque name>, baseRev | onConflict: 'version' }`
  (`nameCipher` optional then). An encrypted file is never empty (its header), so `size: 0` without `mediaId` is
  refused;
* `PATCH nodes/<id> { nameCipher }` renames, `{ parentId }` moves within the same vault (the vault's folder: not at all
  since 1.11.0 — it stays in the top folder of its area);
* `keyVersion` (and the version in `nameCipher`) must be the vault's current one: `409 { code: 'conflict', reason:
  'stale_key', keyVersion }` — fetch the keys again (after a rotation); `vaultDevice` (since 1.38.2; also with a `nameCipher` of `PATCH nodes/<id>`): the sender's device in this vault; not approved → `403 forbidden { reason: 'vault_device' }`;
* refused with `400 { field }`: a plain node in a vault, `encrypted` outside one, a `name` that is not opaque, moving
  anything into or out of a vault, a vault inside a vault, a vault (or a folder holding one) into another area.

A device of someone who no longer reads the area (a person left the family or the team, a parent may no longer look
in) is revoked on the next request about the vault — its wraps are deleted, `needsRotation` turns on. The rotation
gives new files the new key; older files stay readable for those who had the old one (every device keeps every
version it got). Since 1.37.0 nothing of a vault goes into the trash (see "Deleting in a vault"); the vault's folder
goes only with "Tresor löschen", which deletes its keys.

**Vaults apart (since 1.11.0, feature `vaultsApart`):** the vaults are in the apps' menu and the portal's menu only, not
among the files. Every vault folder lies in the **top folder of its area**: `POST vaults` puts it there, it cannot be
moved (renamed it can; deleted only by "Tresor löschen" since 1.37.0), the time travel leaves it there. Vault folders an older
version left in a folder below move there on the first start of 1.11.0 and whenever the background run finds one
(idempotent; each in a transaction of its own): the paths of its files follow (`gc.media.move` — on a NAS a rename), the
history (`node_log`) and the change log get a `move`, the readers of the area the live event `changed`. Nothing of the
encryption depends on the folder a vault is in (the name's AAD is its header, the key's HPKE info is the vault id and
key version, the content's AAD its header and chunk index — see "Kryptografie"); the opaque name stays (a new one only
should another node of the top folder have it). A folder that held a vault is a plain folder afterwards. `GET
children` leaves vault folders out (`vaults=1`: as before, e.g. for a sync that wants them); search, photos and the
pickers never had them. Apps without `vaultsApart` filter vault folders themselves (`encrypted` folders whose parent
is not encrypted) and send the top folder of the area as `parentId`.

### Kryptografie (the format every client builds)

Reference: `ui/vaultcrypto.js` (WebCrypto only); fixed vectors `test/vault-vectors.json` (inputs and outputs, never
changed — a new format gets a new version byte); `test/vault.test.js` reads them with a second implementation using
only Node's `crypto` — the way Android (Keystore + Tink or JCA) and Windows (Node `crypto` + safeStorage) build it.
All strings UTF-8, integers big-endian, binary fields **base64url without padding**. HKDF is HKDF-SHA256 (RFC 5869);
"salt empty" = 32 zero bytes. AES-GCM always with a 16-byte tag.

| Item | Definition |
|---|---|
| Device key | X25519 key pair per device. Portal: WebCrypto, private key **not extractable**, kept by GateControl's page (`GC.keys`, name `drive-device-<userId>`); Android: Keystore (e.g. the X25519 private key wrapped with a Keystore AES-GCM key, or Tink's Android keyset manager); Windows: DPAPI / `safeStorage`. `publicKey` = the raw 32 bytes |
| Device id | `base64url(SHA-256("gcdrive-v1:device:" ‖ publicKey)[0..16])` (22 characters) — the server computes the same |
| Safety number | `SHA-256("gcdrive-v1:fingerprint:" ‖ publicKey)`: the first 16 bytes as 4 uint32, each `mod 100000`, zero-padded to 5 digits, joined by spaces — `44626 75008 87340 28578`. Both devices show it; approve only when equal |
| Vault id | 16 random bytes, base64url (22 characters), chosen by the creating device |
| Vault key TK | 32 random bytes per vault and **key version** (1, 2, …; a rotation adds one) |
| `wrap` | `0x01 ‖ enc (32) ‖ ct (48)` = 81 bytes. HPKE (RFC 9180) mode base, suite DHKEM(X25519, HKDF-SHA256) `0x0020`, HKDF-SHA256 `0x0001`, AES-256-GCM `0x0002`; single-shot `Seal(pkR, info, aad = "", pt = TK)`, `info = "gcdrive-v1:tk:<vaultId>:<keyVersion>"`. Tink: `HybridEncrypt` with these HPKE parameters, output prefix RAW, contextInfo = info; strip / add the 0x01 |
| `wrap` after a key change | the same; the ephemeral private key (X25519, 32 bytes) is `HMAC-SHA256(TK before, "gcdrive-v1:next:<vaultId>:<keyVersion>:" ‖ pkR ‖ new TK)` instead of a random one: a device that knows the TK before sees that the new one follows it (since 1.37.6, `wrapNext`; vectors: Vault's `test/fixtures/vault-next-key-vectors.json`) |
| `nameCipher` | `0x01 ‖ keyVersion (uint32) ‖ nonce (12, random) ‖ AES-256-GCM(nameKey, nonce, aad = the first 5 bytes, plaintext = pad(name))`; `nameKey = HKDF(TK, salt empty, info "gcdrive-v1:name:<vaultId>", 32)`; `pad`: the name in Unicode NFC as UTF-8, then `0x80`, then `0x00` up to a multiple of 32 bytes (unpad: drop trailing zeros, expect 0x80). 65 … 1057 bytes |
| Content | Header (29 bytes) `"GCDV" ‖ 0x01 ‖ keyVersion (uint32) ‖ chunkSize (uint32, 1048576; readers accept 1 KiB … 16 MiB) ‖ salt (16, random)`, then the chunks: the plaintext in pieces of `chunkSize` (the last shorter; an empty file is one empty chunk; a size that is a multiple has no extra empty chunk), chunk *i* = `AES-256-GCM(fileKey, nonce = 0^8 ‖ uint32(i), aad = header ‖ uint32(i) ‖ (last ? 0x01 : 0x00), piece)`; `fileKey = HKDF(TK, salt = the header's salt, info "gcdrive-v1:content:<vaultId>", 32)`. Size = 29 + plaintext + 16 × max(1, ⌈plaintext / chunkSize⌉). Reading: any range of whole chunks |
| Recovery key | 32 random bytes, shown once as Crockford base32 of `key ‖ BLAKE2b-256(key)[0..3]` — 56 characters in 14 groups of 4 joined by `-` (the format of the Vault plugin: accept lower case, spaces, dashes, `O` = `0`, `I`/`L` = `1`; a wrong check refuses it). Its X25519 private key = `HKDF(key, salt empty, info "gcdrive-v1:recovery", 32)` (clamped by X25519); `recoveryPub` its public key. The vault key of every version is wrapped for it like for a device (`recoveryWrap`, device id `recovery` on the server). Its proof `recoveryAuth` = base64url(`HKDF(key, salt empty, info "gcdrive-v1:recovery-auth", 32)`) — the server keeps only its SHA-256 and lets a device approve itself with the recovery key only with it |
| Device proof (1.32.0) | `POST vaults/<id>/local/challenge { deviceId }` → `challenge` = base64url(`0x01 ‖ enc (32) ‖ ct (48)`): HPKE as a `wrap` (same suite, single-shot, aad empty) of 32 random bytes to the device's public key, `info = "gcdrive-v1:local-proof:<vaultId>:<deviceId>"`. The device opens it with its key (behind the unlock) and sends `proof` = base64url of the 32 bytes — within 60 seconds, once (a wrong one or one followed by a 409 is used up). The server keeps only their SHA-256 |
| Local key (1.32.0, on the device only) | "Nur auf diesem Gerät": one random 32-byte key LK per folder, the same content and name format as above with **key version 0** (`kv = 0`, "local") — it never reaches the server (the server refuses key version 0 everywhere). LK lies wrapped by the device (Keystore / DPAPI) and for the export wrapped to `recoveryPub` like a `wrap` with `info = "gcdrive-v1:lk:<vaultId>:<nodeId>"` (the apps' format — fixed with the first app that exports; the server takes no part) |

Flows: **make** — TK, the vault id, the recovery key (shown, kept — only then `POST vaults`), the name encrypted with
version 1, wraps for the device and the recovery key. **New device** — `POST …/devices`, show the safety number; an
approved device lists `GET …/devices`, compares the number, unwraps its keys, wraps each version for the new public key
and approves. **Recovery** — derive the recovery key pair, check it against `recoveryPub`, unwrap `GET …/recovery`,
register and approve the own device with `via: 'recovery'` and `recoveryAuth`. **Rotation** (`needsRotation`) — a new TK with version + 1,
wrapped for exactly the approved devices and the recovery key (a new recovery key with every version when the server
says `recovery_required`), then new files and names use it.

Security assumptions: the server is trusted to serve the right public keys only as far as the safety number is
compared (otherwise a malicious server could add its own key to a request); a person who once had a vault key can
keep reading what was encrypted with it (rotation protects only new files); names and contents are hidden, not sizes,
times, the folder structure, who changed what, or how many files there are. The portal's device key never leaves
GateControl's page (not extractable), but a vault opened in the browser keeps its keys in the tab's memory until it
is closed.

### Deleting a vault (Tresor löschen, since 1.35.0, feature `vaultDelete`)

A vault goes **at once and for good** — no trash, no undo (`server/vault.js` `remove`): every node of it (live, in the
trash, hidden below a placeholder), the media of its files and of their versions in the storage (also on a NAS or in
S3), the history, offline marks, the home cache's uses, every wrap (the recovery key's too), the devices, the
placeholders of "Nur auf diesem Gerät", open proofs and the vault row — in one transaction (the media are deleted
before the rows, as with `DELETE trash/<id>`).

```
GET    vaults/<id>/summary        → { summary: { vaultId, nodeId, areaId, scope: 'mine'|'family'|'team'|'child', files,
                                    folders, bytes (live), versions: { count, bytes }, trash: { files, bytes } (in the trash
                                    or hidden), people (persons with an approved device), devices (approved), keyless (no
                                    approved device), canDelete, ways: ['device', 'member', 'recovery', 'manage'] (what
                                    the viewer may use; 'device' and 'member' = the person has an approved device of it),
                                    local: [Blocking] } }
POST   vaults/<id>/challenge      { deviceId } → { challenge, expiresAt } — the device's proof, the same as
                                    POST vaults/<id>/local/challenge (HPKE to the device's public key, info
                                    "gcdrive-v1:local-proof:<vaultId>:<deviceId>", 60 seconds, once)
DELETE vaults/<id>                { confirm: 'DELETE', deviceId?, proof?, recoveryAuth? }
POST   vaults/<id>/delete         (the same body — for clients that send no body with DELETE)
                                  → { deleted: true, vaultId, nodeId, files, folders, bytes, via: 'device'|'recovery'|'member'|'manage' }

Blocking = { nodeId, parentId, nameCipher, keyVersion, deviceId, deviceName, platform, deviceState, state:
             'local'|'moving'|'returning', since }
```

Who: the **write right** in the vault's area (archived: 403) and one of

* `deviceId` + `proof`: an approved vault device of the person, the proof from the challenge above → `via: 'device'`;
* `recoveryAuth`: the recovery key's proof (as for `…/approve` with `via: 'recovery'`) → `via: 'recovery'`;
* none of them (`confirm` alone), since 1.37.0 (feature `vaultPurge`): the person has **an approved device of this
  vault** — any of theirs, the request need not come from it → `via: 'member'`;
* none of them: the person **manages** the area (role `manage`: "Meine Dateien", a child's own folder, a team folder's
  managers) or — in a family's area, which has no manager (since 1.36.0) — is a **parent of the family** (group role
  `parent` in GateControl's family group, the same source as the parents' look into a child's folder) → `via:
  'manage'`. Until 1.36.x only when **no device of the vault was approved any more** (`keyless`); since 1.37.0 also while
  devices are approved.

Everyone else (a child or another member without an approved device of the vault, not a manager nor a parent) needs the
recovery key: `403 { reason: 'device' }` (keyless: `{ reason: 'manage' }`). `member` comes before `manage` when both
apply. Security trade-off (1.37.0): the ways `member` and `manage` take no key, so a stolen login token of such a person
is enough to delete a vault (not to read it) — before, it took a device's key or the recovery key. Write right,
confirmation, the push to the others and the log stay.

Answers: `400 invalid { field: 'confirm' }` (the word is `DELETE` in every language — the apps ask for the name or
„LÖSCHEN“ / "DELETE" themselves); `403 forbidden { reason: 'device' }` (`deviceId` not an approved device of the person;
without `deviceId`: no device of the person, not a manager nor a parent),
`{ reason: 'proof' }` (a wrong, old or used proof — ask for a new challenge), `{ reason: 'recovery_auth' }`, `{ reason:
'manage' }` (keyless, not a manager nor a parent of the family); `404 not_found` (gone, or not readable); `409 local_only { reason: 'vault_delete',
nodeId, deviceId, deviceName, state (the first), folders: [Blocking] }` while a folder lies on a device only (not for a
keyless vault: no device of it can bring the content back) — checked before the proof is used.

After it: op `purge` of the vault's folder in the change log (`node: null`, no name — the server has none) and the live
event `changed`; the live event `vault` `{ vault, event: 'deleted', node }` to every reader of the area; a push (topic
`vault`, collapse key `drive-vault-deleted:<vaultId>`) „Tresor wurde gelöscht“ to every person with an approved device
but the one who deleted it, body without the vault's name (who, and whether it was the family's or a team folder's),
`data.drive = { vault, node, area, event: 'deleted', nameCipher }` — an app that still holds a key may show the name.
Apps drop their offline copies and keys of the vault on either. Logged: `vault deleted <via>` (no ids, no names).

### Deleting in a vault (since 1.37.0, feature `vaultPurge`)

Nothing of a vault goes into the trash (`server/nodes.js` `purgeTree`). Every delete of a node of a vault removes it
and everything below it **at once and for good** — the media of the files and of their versions in the storage (also on
a NAS or in S3), the versions, the history, offline marks, the home cache's uses — on every way:

* `DELETE nodes/<id>` (also `?everywhere=1`: the wipe as before) → `{ id, trashed (the nodes that went), purged: true }`;
  an older app that means "into the trash" gets the same — the server decides;
* `ops` `trash` (bulk): `POST ops/check` says `forGood` (how many of the ids are nodes of a vault); the job's steps of
  them have no undo (a job of only those: no `undoUntil`; a mixed one: the undo skips them, reason `gone`);
* a mark (`DELETE nodes/<id>?after=`, `PATCH { deleteAt }`) that comes due;
* the time travel of a folder of a vault: what is new since goes for good (preview `forGood: true`; its undo cannot bring
  it back);
* `POST vaults/<id>/local/<nodeId>/forget` ("Platzhalter entfernen": the empty folder goes for good) and `…/undo` (what
  lay in the trash before the move goes for good instead of back into the trash);
* the ransomware protection's undo trashes what an incident made — in a vault: for good.

The change log has `delete` and then `purge` of the deleted node (`node: null`); the live event `changed` as ever. The
ransomware protection's journal counts each delete as before (a row `delete`; the area's total counts it). The vault's
own folder is never deleted this way: `DELETE nodes/<id>`, a mark and `ops` trash answer `403 { reason: 'vault_delete'
}` — only `DELETE vaults/<id>` (above); so does a folder that still holds a vault (an older layout, until the background
run moved it to the top). A node of a vault does not come out of the trash (`POST trash/<id>/restore` and `ops`
`restore`: `404 not_found`) and `GET trash` lists none. What lay there from an older version goes for good at the first
start (and in the housekeeping every 5 minutes: e.g. from an undo of "Nur auf diesem Gerät"), logged as `vault trash
purged <batches> <files>`.

For the apps: with `vaultPurge` in `GET me` `features`, say „Endgültig löschen“ (not „In den Papierkorb“) for nodes of a
vault, warn that there is no trash and no undo, and offer no undo for them.

### Only on this device (Nur auf diesem Gerät, since 1.32.0, feature `vaultLocal`)

A folder of a vault whose content lies on **one device only** (`server/vaultlocal.js`, migration 026). The server keeps
the folder as a **placeholder** — the same node (id, parent, opaque name, `nameCipher`) with no files, no folders below,
no size — and knows only that it exists, on which vault device (`vault_devices`: name, platform) and since when. Only
while an administrator switched it on (setting `vault_local`, **off** by default — older apps show a placeholder as an
empty folder); placeholders made before stay as they are when it goes off. Only in a vault of the person's own files
("Nur ich": `409 local_shared` elsewhere), only a folder below the vault's folder, not inside or above another placeholder
(`409 local_nested { deviceName }`), only from an approved vault device of the person with the write right.

```
GET    vaults/<id>/local[?deviceId=]           → { items: [Local] }
GET    vaults/<id>/local/<nodeId>[?deviceId=]  → { local }
POST   vaults/<id>/local/challenge { deviceId } → { challenge, expiresAt } (the device proof, "Kryptografie")
POST   vaults/<id>/local { nodeId, deviceId }  → { local, manifest: { items: [Item], files, folders, bytes },
                                                 versions: { count, bytes }, trash: { entries, files, bytes } }
                                                 — state moving, a lease of 30 minutes (again for the same device: anew)
POST   vaults/<id>/local/<nodeId>/lease { deviceId }            → { local } — the lease 30 minutes more (moving, returning)
DELETE vaults/<id>/local/<nodeId>?deviceId=                     → { local: null } — a move called off (nothing deleted)
POST   vaults/<id>/local/<nodeId>/commit { deviceId, proof, manifest: [{ id, rev?, sha256? }] }
                                         → { local, purgeAt, hidden } — 409 conflict { reason: 'changed', changed,
                                           added, removed } when the nodes below are not what the device holds
POST   vaults/<id>/local/<nodeId>/undo { deviceId }             → { local: null, restored } — within the 24 hours
                                           (409 { reason: 'purged' } after, { reason: 'not_empty' } with a return's files)
POST   vaults/<id>/local/<nodeId>/return { deviceId }           → { local } — state returning (needs the app's device)
POST   vaults/<id>/local/<nodeId>/return/commit { deviceId, proof, count } → { local: null, files } — 409 { reason:
                                           'count', files } when the files below are not `count`
POST   vaults/<id>/local/<nodeId>/forget { deviceId, proof? }   → { forgotten, trashed } — the device itself with its
                                           proof, another approved device of the person without one (only after the 24
                                           hours: 409 { reason: 'purge_pending', purgeAt }); the placeholder into the trash

Local = { nodeId, vaultId, deviceId, deviceName, platform, deviceState, state: 'moving'|'local'|'returning', since, mine,
          thisDevice? (with ?deviceId=), leaseUntil? (moving, returning), purgeAt? and undo? (the person's own) }
Item  = { id, parentId, isDir, nameCipher, keyVersion, rev?, sha256?, size?, mediaId?, mtime? } (files with rev … mtime)
```

Errors of a device: `403 { reason: 'device' }` (not an approved vault device of the person, or not the placeholder's),
`403 { reason: 'proof' }`, `409 conflict { reason: 'state', state }`. **The move:** start → fetch every file of the
manifest (`GET nodes/<id>/content`), check, encrypt with the local key (README "Kryptografie") → challenge → commit. Then
every node below goes **hidden**: the live ones leave their paths as in the trash and get `trash_id` = the placeholder (no
trash lists them, nothing serves them), those in the trash already keep their batch in `nodes.local_trash`; offline marks
of every person, the home cache's uses and office locks below end at once (the home cache withdraws its offers at its
next run, within a minute). The change log gets a `delete` for each node right below and `local` for the placeholder
(also on every later change of its state); the person a push (topic `vault`, "Ordner nur noch auf einem Gerät" with the
device's name — the folder's name is encrypted and not in it) and the live event `vault { event: 'local', node }`. The
ransomware protection is not asked (no alarm): the proof, the push and the 24 hours stand for it. **After 24 hours** the
background run removes what lay hidden for good (`nodes.purgeRows`: media, versions, texts, history, …). **Locks:**
uploads, folders, moves, copies into a placeholder and "offline verfügbar" for it → `409 local_only { nodeId, deviceId,
deviceName, state }`; any change below a folder being moved → `409 local_moving`; a placeholder or a folder holding one
does not go into the trash, gets no mark and no time travel; in jobs `blocked` with `local_only` / `local_moving`. The
placeholder itself may be renamed and moved within its vault. `GET children` of a placeholder is empty with `local`
(while it is moved: as always; while it returns: its files only for the returning GateControl device). Placeholders carry
`local` in `GET children`, `GET nodes/<id>` and `GET changes`. A move whose lease ran out ends by itself (nothing was
deleted); a return whose lease ran out is `local` again (what it uploaded stays, out of sight, for the next try).

What the server **cannot** delete: copies outside Drive (NAS snapshots, the recycle bin of a share, S3 versioning) keep
the old ciphertext as long as they keep things. `gc.media.delete` deletes the row and GateControl's own copy at once and
the file on a storage target right after (GateControl's worker, retried while the target is unreachable). A home gateway
gets the withdrawal at its next sync of the stock and serves the file no more (no hints), but keeps a copy it fetched
already until it needs the space (it goes first then).

### Viewing vault files (since 1.22.0)

Pictures, PDFs, texts and Markdown — and in the apps videos — of a vault open in a **viewer of the client itself**,
decrypted **only in its memory**. Before 1.22.0 the portal could only download a vault file, the Android app decrypted
it into its cache and handed it to another app, the Windows app into `%TEMP%` and to the program Windows picks. The
server takes no part in viewing: no new route sees a vault file, and what it serves (`GET viewer/vaultview`,
`GET viewer/pdfjs?part=`) is code.

**Security model (unchanged):** the vault key (TK) of each key version lives only in the memory of an unlocked client
(portal tab, app); the device key is not extractable (GateControl's page `GC.keys`, Android Keystore, Windows DPAPI);
the server holds ciphertext, opaque names, wrapped keys and public keys — never a name, a content or a key it could read.
Vaults lock after the minutes without use, when the tab or app is left (if so set), by hand and when it is closed;
locking overwrites the keys in memory and forgets the names.

**Threat analysis — what viewing must not change, and how each client keeps it:**

| Threat | Rule | Portal (sandboxed frame) | Android | Windows |
|---|---|---|---|---|
| Plaintext on the disk (cache, temp, swap of files, thumbnails, MediaStore) | decrypt into memory only | bytes in the frame's JS heap; pictures via `ImageDecoder` (no URL; `createImageBitmap` of an in-memory Blob where it is missing), PDF pages and pictures on `<canvas>` | heap byte arrays (pictures, texts), an anonymous `memfd` (no path) for `PdfRenderer`, a video's **ciphertext** in the cache and one 1 MiB chunk of plaintext at a time (`DriveVaultVideoSource`, no Media3 cache); a file kept "offline verfügbar" is its **ciphertext** exactly as the server holds it (header and chunks, app-private `filesDir/drive-offline`, opaque name), read from there and decrypted the same way — a video chunk by chunk from it | the core keeps only the **ciphertext** in `%TEMP%\gatecontrol-drive\vault-view`; the page reads `gcvault://v/<token>`, which decrypts the chunks of each request's Range in memory (`no-store`, no HTTP cache for custom schemes): `<img>`/`<video>` directly, PDFs and texts through `fetch()` into the page's memory (pdf.js on `<canvas>`); only the app's own page may `fetch()` it |
| Browser storage, caches, service workers | none | the frame has no storage, no service worker, `connect-src 'none'` | — | the session's HTTP cache is never used for `gcvault:`; nothing in `localStorage` |
| Hand-off to other programs | only as an explicit export | "Herunterladen" asks first ("nicht verschlüsselt") | "Mit anderer App öffnen" asks first and serves a memory file through a non-exported provider (`DriveVaultShareProvider`, URI grant per intent) — withdrawn when the person comes back or the vault locks; no plaintext file | "Mit anderem Programm öffnen" asks first and writes the copy to `%TEMP%` (deleted after about a minute, later while the program holds it, when the vaults lock, at the next start); "Speichern unter …" as before |
| Leftovers after closing | drop everything | bytes overwritten with zeros, `ImageDecoder` frames and bitmaps closed, canvases emptied (width 0), pdf.js document destroyed, DOM removed | bitmaps recycled, `PdfRenderer` closed, memfd truncated and closed, the viewer's ciphertext deleted (an offline copy stays — ciphertext), player released | the token revoked (404 afterwards), the file key overwritten, the ciphertext deleted, running streams ended; canvases emptied, buffers zeroed |
| The vault locks while a file is shown | the viewer closes | `lockAll` closes the viewer first; a decryption still running stops at its next read (`epoch`) | `session.locks` closes the viewer and empties `DriveVaultShares` | the lock closes every token in the core and the viewer on `drive:vault-lock` |
| Screenshots, recent apps | hide the viewer | — (the browser decides) | `FLAG_SECURE` on the window while the viewer shows, `setRecentsScreenshotEnabled(false)` (Android 13+), the video surface `setSecure(true)` | `setContentProtection(true)` while the viewer shows |
| A malicious file attacking the viewer | sandbox and no network | runs in GateControl's sandboxed frame (opaque origin, no network, no eval); pdf.js 6.4.299 without eval, no scripts or forms of the PDF, no fonts or images from the network | Android's own decoders (`ImageDecoder`, `PdfRenderer`, Media3) | the renderer is sandboxed with context isolation; pdf.js in a module worker |
| Viewing too much in memory | a size cap and a clear hint | pictures 64 MB, PDF 100 MB, text 8 MB | pictures 64 MB, PDF 200 MB, text 8 MB, video 4 GB (ciphertext on the storage), "Mit anderer App öffnen" 512 MB | pictures 64 MB, PDF 200 MB, text 8 MB, video unlimited (streamed) |
| Files offline, opening without a connection | only protected material at rest; a device no longer approved keeps nothing | — (needs the server) | the marks of feature `offline` on vault nodes (a file, a folder, the vault's folder); the background run copies ciphertext only and never unlocks; for unlocking offline the device's **wrapped** keys of every key version (`GET keys`), the vault (`nameCipher`, key version) and the listings seen (opaque and encrypted names) in the no-backup files — the device key stays in the Keystore behind the confirmation, no TK on the disk; `keys` not `approved`, 404/403, logout or another login delete the copies and that cache | — (not offered) |

What is **not** offered: **videos in the portal** — the frame's CSP (GateControl's `frame.js`) lets `<video>` play only
from `/plugin-media/`, neither `blob:` nor MediaSource; a decrypted copy would have to leave the tab. The tab says so and
points to the apps or the explicit download. **Office files in the apps**: Collabora/OnlyOffice need the file on the
server, which is exactly what a vault forbids; the portal reads them itself since 1.29.0 (below), the apps still show a
note and the explicit export. **HEIC** is shown by the apps (Android decodes it), not by browsers without a decoder.

**Office files in the portal (since 1.29.0, `ui/vaultoffice.js`)** — docx/docm/dotx, xlsx/xlsm/xltx, pptx/pptm/ppsx,
odt, ods, odp and their templates open as a reading view; doc, xls, ppt, RTF and iWork get a note that names the format
and are not decrypted at all. No library: the reader is the plugin's own code (~56 KB, handed over in front of the
viewer by `GET viewer/vaultview`) and returns a **model, never HTML**:

```
{ kind: 'doc',    blocks, images, truncated }
{ kind: 'sheets', sheets: [{ name, rows: [{ r, cells: { <col>: { v, n } } }], cols, truncated, other }], truncated }
{ kind: 'slides', slides: [{ blocks, images }], images, truncated }
block: { t: 'p'|'h'|'table'|'break', level, runs: [{ text, b, i, u, s, v: 'sup'|'sub', img }], list: { level, label }, align, rows: [[{ blocks, span }]] }
```

`ui/vaultview.js` builds elements and text nodes from it (`h()`/`textContent`; classes from a fixed list, `colspan` as
a number). Nothing of the file can become markup, an attribute, a style or an address — which matters because the
frame's CSP allows inline scripts. What the reader does with an untrusted file:

| Attack | What happens |
|---|---|
| HTML / script as text, `onerror=`, `javascript:` links | text is text; hyperlink targets, tooltips and every attribute of the file are never read |
| Macros (`vbaProject.bin`), OLE objects, `altChunk` HTML, external relationships, field codes (`INCLUDEPICTURE`, DDE), formulas | the parts are never unpacked; `TargetMode="External"` is dropped; `w:instrText` and `<f>` are skipped — a cell shows its stored value |
| `<!DOCTYPE>`, entities ("billion laughs"), external entities | own XML reader without DTD: any `<!…>` that is no comment or CDATA → `office_unsafe`, nothing shown; only the five predefined entities and character references are decoded |
| Deeply nested XML | more than 256 levels → `office_unsafe` |
| ZIP bomb, lying sizes | own ZIP reader, inflate through the browser's `DecompressionStream` with a running limit: 48 MB a part, 128 MB a file, 5,000 entries → `office_too_large`; ZIP64, encrypted entries, other methods refused |
| Huge sheets, repeats in ods (`number-rows-repeated="1048576"`) | 2,000 rows × 100 columns, 60,000 cells a sheet, 40 sheets, 400 slides, 20,000 blocks / 4 million characters a document — beyond them `truncated` and a note |
| Password-protected / old binary file under a new name (OLE container) | `office_password`: a note |

Not shown (a reading view, said above the document): layout, fonts, colours, pictures (a mark "[Bild]"), charts,
headers and footers, footnotes, comments, tracked deletions. **What the apps would need** to show the same: the reader
has no DOM and no browser API except `DecompressionStream`, `TextDecoder` and typed arrays — Windows (Electron) can run
`ui/vaultoffice.js` as it is on the bytes its `gcvault:` scheme hands the page and build the view like its Markdown
view; Android would port the model reader to Kotlin (`java.util.zip.Inflater` with the same limits, an
`XmlPullParser` with DOCTYPE disabled) and render the model in Compose.

The portal's viewer (`ui/vaultview.js`, `ui/vaultview.css`, the texts `p.vv.*`) is not part of the page: `GET
viewer/vaultview` → `{ code, css, texts }` the first time a vault file is opened (the frame runs the script as an inline
script); pdf.js (`vendor/pdfjs`, Apache-2.0, the legacy build of 6.4.299) comes only for a PDF, in pieces below
GateControl's 1 MiB per answer: `GET viewer/pdfjs?part=<n>` → `{ version, part, parts, file: 'worker'|'lib', index, of,
code }` (`400 invalid` for another part); the frame joins each file and runs it as an inline module script, the worker
in the frame itself (pdf.js's "fake worker" — the frame may start no Worker).

## Office in the browser (since 1.9.0, feature `office`)

Drive is a **WOPI host** for Collabora Online and OnlyOffice (`server/office.js`). Needs GateControl ≥ 1.211.0
(`permissions.publicEndpoints`: the office server reaches `/plugin-public/gatecontrol-drive/…` without a session) and:

* the setting **office_url** — the office server's address as the browser reaches it;
* the home target **office** (Plugins › Drive › Zugriffsziele) — the same server as GateControl reaches it; Drive reads
  `/hosting/discovery` through it (12 hours, again when the setting changes; the settings show the state);
* the office server must reach GateControl's public address (`GC_BASE_URL`), the WOPI host's base.

`me.features` has `office` only while all that works. Documents: docx, xlsx, pptx, odt, ods, odp, csv (also doc, xls,
ppt, rtf when the server offers them); never a vault's file.

```
POST nodes/<id>/office  → { url, mode: 'edit' | 'view', expiresAt } — `url` (2 minutes) opens the editor in a new tab;
                          the portal uses GC.openTab, an app the system browser. 409 office_unavailable (no setup, an
                          older GateControl, a type it does not open), 409 encrypted (a vault's file)
```

That address answers GateControl's form page: `access_token` (4 hours, bound to the file, the person and the right
`w`/`r`) and `access_token_ttl` posted to the discovery's `urlsrc` (its placeholders filled, the origin of office_url)
with `WOPISrc=<GateControl>/plugin-public/gatecontrol-drive/wopi/files/<id>`. WOPI (each request checks the person's
right again — a token outlives no right):

| Request | |
|---|---|
| `GET wopi/files/<id>` | CheckFileInfo: `BaseFileName`, `Size`, `Version` (rev), `LastModifiedTime`, `OwnerId`, `UserId`, `UserFriendlyName`, `UserCanWrite`, `ReadOnly`, `SupportsLocks`, `SupportsGetLock`, `SupportsUpdate`, `UserCanNotWriteRelative: true`, … |
| `GET wopi/files/<id>/contents` | GetFile (GateControl streams the media) |
| `POST wopi/files/<id>/contents` (`X-WOPI-Override: PUT`) | PutFile → a new version of the file (its type kept), `X-WOPI-ItemVersion`; a foreign lock → 409 with `X-WOPI-Lock`; Collabora's `X-COOL-WOPI-Timestamp` older than the file → 409 `{ COOLStatusCode: 1010 }`; read only → 401 |
| `POST wopi/files/<id>` | `X-WOPI-Override`: `LOCK` (with `X-WOPI-OldLock`: UnlockAndRelock), `GET_LOCK`, `REFRESH_LOCK`, `UNLOCK` — 30 minutes; others 501 |

**Proof keys:** when the discovery has `<proof-key modulus exponent oldmodulus oldexponent>`, every WOPI request must
carry `X-WOPI-Proof` (or `X-WOPI-ProofOld`) and `X-WOPI-TimeStamp` (not older than 20 minutes): RSA-SHA256 over
`len ‖ access_token ‖ len ‖ URL in capitals ‖ len ‖ timestamp (int64)` (each `len` a 4-byte big-endian length), the
current or the old key — else `500`, as WOPI asks. The URL with the token comes from GateControl as `proofUrl` (only for
signed requests; `url` and `originalUrl` never carry the token).

## Portal

The portal tab "Drive" (`ui/portal.*`, rendered inline by `server/ui.js` into GateControl's sandboxed frame): the areas,
tiles or a list, breadcrumbs, search, upload (button, or files and folders dropped; `GC.upload`, then `uploads/commit` —
a name that exists asks; empty files too, since 1.5.0), "In den Papierkorb" with the option "Auch auf allen meinen Geräten löschen" while Drive knows
devices of the person (`me.devices`), the previews of the files on tiles and in the list (HEIC photos: the large preview in the
viewer), a preview for pictures, videos and sound, new folder, rename, move, versions, trash, sharing,
"Geteilte Links", "Geräte" (since 1.5.0: my devices with their folders, the last backup, "Ordner öffnen" and "Gerät
vergessen"), and on a marked node the quiet note "wird am … gelöscht" (with the device in its title) and "Behalten" in
its actions. Live through `GC.on('event')`. Pictures and videos are shown inline by GateControl and cannot be
downloaded from the frame by a link (right-click › Save as); other files download. Since 1.21.0 a click on a picture or
video (files, search, "Fotos") opens the **viewer** (`ui/viewer.js`, `window.DriveViewer.attach` — `viewable(n)`,
`open(list, index)`, `save(n)`): the pictures and videos of the list shown one after the other (arrows, ← →, a swipe),
zoom (wheel, + − 0, a double click, two fingers), download (`GC.mediaBytes` into a download of the frame, ≤ 512 MB),
share, details and the file's menu; videos as `<video controls preload="metadata">` from the signed URL (Range),
the place kept while the tab is open, a hint with "Herunterladen" for what the browser cannot play; the virus scan:
blocked → the reason only (no `content` call), marked → "Trotzdem ansehen". The apps (Android, Windows) also open PDFs, texts and Markdown of normal files in their own viewer — the pages of their vault viewer, the bytes through the same `GET nodes/<id>/content` download as "Öffnen" (PDF ≤ 100 MB, text ≤ 2 MB; Office and larger files in another app, "Mit anderer App öffnen" / "Mit anderem Programm öffnen" in the viewer); the portal keeps "Herunterladen" for them. Since 1.6.0: a direct link (`drive=<id>` in
the frame's address) opens its folder or file, "Direktlink kopieren" in a node's actions (with `me.links`), "Ordner
hochladen" (`<input webkitdirectory>`) besides dropping folders — sub folders are made (empty ones too), with the
overall progress —, a red banner while a device of the person (an administrator: anyone's) is stopped by the
ransomware protection ("Rückgängig machen", "War ich – freigeben", "Alle Änderungen"), and for administrators the page
"Vorfälle". Since 1.7.0: "Fotos" (a timeline by month with previews, "Vor einem Jahr", choosing several to put them
into an album), "Alben" (make, rename, cover, take out, delete, "Im Fotorahmen zeigen"), "Speicher" (per area, an
administrator also everyone and every person; the largest files; duplicates with "Behalten" / "Löschen" — into the
trash after asking; "Alte Versionen aufräumen" for those who may), "Zeitreise" in a folder's tools (the preview, the
run, "Rückgängig machen"), and the date a photo was taken on upload (a JPEG's EXIF DateTimeOriginal, else the file's
date). Since 1.8.0 (only with the features): "Dokument-Infos" in a file's actions (what the AI suggests, "Übernehmen",
the deadlines with "Erinnern"), the kind on the tiles ("Rechnung · …"), "KI für Dokumente: an / aus" in a folder's
tools, the page "Fristen", and "Importieren" (connect — through `GC.openUrl` when the portal offers it, else the address
to open in a new tab —, browse, pick, choose the target; the jobs with progress, "Fortsetzen", "Abbrechen"). Since 1.9.0: **vault folders**
(`ui/vault.js`, `ui/vaultcrypto.js` — "Tresor-Ordner" in a folder's tools; the recovery key shown, copied or saved as a
text file and confirmed before the vault is made; names decrypted in the list; uploads encrypted in the browser — files
only, ≤ 100 MB; the original stays on the computer, a browser cannot delete it — since 1.28.2 the vault's banner,
"Neu" › "Dateien hochladen", the drop zone and the upload panel say so, after the upload "<n> Dateien sind jetzt im
Tresor. Bitte lösche jetzt die Originale …" (the apps move files into a vault: Android ≥ 1.103.1, Windows / GateControl Pro ≥ 1.81.3); downloads decrypted in the browser; since 1.22.0 a click opens the viewer — pictures, PDFs, texts in
memory, see "Viewing vault files"; "Freigabe anfragen" with the safety number, "Mit
Wiederherstellungsschlüssel öffnen", the requests of other devices with "Freigeben" / "Ablehnen", "Schlüssel erneuern";
a browser without X25519 or a GateControl without `GC.keys` shows a note) and **"Im Browser bearbeiten"** for documents
while `features` has `office` (`GC.openTab`; a second click when the browser took the first one's moment). Since
1.10.0: "Nur Kamera-Uploads" on the page "Fotos" (with `photosFolder`: `camera=1` on photos, months and memories, the
area picker hidden meanwhile; kept while the tab is open — the frame has no storage); pictures and videos stay in the
file view as every file. Since 1.11.0 the **menu** on the left: "Drive" with the person and their seat, "Fotos" and
"Alben", "Persönlich" (my files) and "Gemeinsam" (the family, the children's folders, team folders) — each area with its
folders as a **tree** (the arrow opens and closes, loaded when opened with `children?dirs=1`, any depth; the name opens
the folder; the folder shown is marked and the folders above it open; what is open stays open while the tab is open),
"**Tresore**" (the vaults, only here: their name while open, "Privat" / "Mit Familie geteilt" / "Team · …" and "offen" /
"gesperrt"), and below a row of icons with tooltips (Papierkorb, Speicher, Geräte, Geteilte Links, Fristen,
Importieren, Vorfälle for administrators, **Drive-Einstellungen**); at phone width behind a menu button. Folder tools:
"Neu" (Neuer Ordner, Dateien hochladen, Ordner hochladen, a line, "**Neuer Tresor**" — "Erscheint im Menü unter
„Tresore“"; the vault dialog asks "Wer darf ihn öffnen?": "Nur ich", "Mit der Familie teilen" with a family seat, a team
folder one writes to — the vault goes into that area's top folder) and "Hochladen". Vaults never show among the files,
in the search or in the folder pickers. **The vault lock:** a vault opens with "Entsperren" (this browser's keys are
unwrapped then, not on their own); after 1 / 3 (default) / 5 / 15 minutes without anything done in the tab, when the tab
is left (on by default) and always when it is closed the vault keys in memory are overwritten and forgotten with the
decrypted names, and a vault shown closes. **Drive-Einstellungen** (a page of its own): Sicherung ("Ordner sichern" →
"Geräte"), Tresore (lock after …, lock when leaving the tab, the safety number of this browser, the vaults it is
approved for, "Jetzt sperren"), KI für Dokumente per area one writes to (`PATCH areas/<id> { docAi }` — moved here from
the folder tools; "Tresore werden nie von der KI gelesen."), Ansicht (order, tiles or list, "Fotos startet mit „Nur
Kamera-Uploads“"), Benachrichtigungen (a pointer to GateControl's "Meine Benachrichtigungen"). All but the AI last while
the tab is open (the frame has no storage). A confirmation with a fingerprint or Windows Hello (WebAuthn) is not
possible in the portal: GateControl's frame has an opaque origin, for which browsers refuse WebAuthn — the apps ask
for it. Since 1.12.0 **several at once** (`ui/bulk.js`, mockup "Drive am Desktop"): a checkbox in front of every row
and on every tile (the head: all / some / none), a click on a row chooses it (its name opens it as before, a double
click too), Strg+Klick one more, Umschalt+Klick a range, Strg+A all, Esc none; while something is chosen the green bar
above the list ("N ausgewählt · x Dateien, y Ordner", Herunterladen (ZIP), Verschieben nach …, Kopieren nach …, Link
teilen, Löschen — what the rights or GateControl do not allow is greyed with its reason), the right-click menu
(Herunterladen als ZIP, Ausschneiden Strg+X, Kopieren Strg+C, Verschieben nach …, Kopieren nach …, Umbenennen F2 — one
only, Link teilen, In den Papierkorb Entf), Strg+V in a folder, dragging onto a folder in the list or the menu's tree
moves — with Strg held when dropping it copies ("N Elemente hierher verschieben") —, the row of shortcuts below the list
and the hint in the menu. "Ziel wählen" (Verschieben | Kopieren, the areas — read-only ones greyed "(nur ansehen)", the
path, the folders — a chosen one greyed "Wird verschoben – nicht in sich selbst", "Neuer Ordner hier", "Zuletzt
benutzt" while the tab is open, "Ziel: …", "Hierher verschieben (N)"), "Gleiche Namen am Ziel" (one question: Als neue
Version speichern, Beide behalten, Überspringen; "Gleicher Inhalt wird nie doppelt gespeichert"), the running jobs as
cards above the list ("Kopiere „X“ nach Y", "58 von 128 Dateien · 1,4 von 3,1 GB", "Abbrechen", live through the event
`op`), the snackbar "N Elemente nach „Ziel“ verschoben · Rückgängig" and the new nodes at the target marked "neu hier".
A copy's bytes come through the tab (`GC.mediaBytes`, `GC.upload`, ≤ 100 MB a file). "Fotos": Strg / Umschalt with a
click choose, "Alle" / "Keine" per month, Herunterladen (ZIP), Verschieben nach …, Löschen besides "Zum Album
hinzufügen". Since 1.13.0 (with `photoClasses`, mockup "Drive Arbeitsfotos"): the chips "Alle | Privat | Arbeit |
Prüfen (N)" on "Fotos", the band "N Fotos zu prüfen – aufgenommen außerhalb von Firma und Zuhause" (it opens "Prüfen"),
the yellow question mark on photos to check (also on the tiles of the file view) and the blue bag on work photos in
"Alle"; chosen photos that are all to be checked get "Arbeit" and "Privat" up front with the AI's guess the phone left
("KI: wahrscheinlich Arbeit · 72 % sicher"), any other choice "Zuordnung" (Ist ein Arbeitsfoto, Ist privat, Zum Prüfen
markieren). Arbeit moves them into the work folder (by month while `workSubfolders`) as move jobs, Privat moves work
photos back to `Bilder/Kamera-Uploads/<year>/<month>` and ends the marks; the snackbar "N Fotos → Ziel · Rückgängig"
undoes it (the jobs back, the marks as they were). Drive-Einstellungen: the section "Arbeitsfotos" (Private Fotos,
"Arbeitsfotos nach" — a folder picker with "Neuer Ordner „Arbeit“ hier" —, Unterordner nach Jahr und Monat, Arbeitsfotos
nie in Erinnerungen und Fotorahmen). Since 1.14.0 (**AI in Drive**, `ui/ki.js`, mockups "KI in Drive", only with the
features): "Dateien | Fragen" below the search (`docAsk` — a question, the chip "Fragen" or a "?" at the end, is asked
with Enter, never while typing: the answer card with the dates bold, "Frist in den Familienkalender" when a deadline of
a source fits, "N Quellen" with path and quote — a click opens the file —, "Dazu habe ich in deinen Dateien nichts
gefunden." with "Gesucht nach: … · in …", and "Antwort nur aus deinen Dateien. Tresore werden nie durchsucht."); the
page "Fristen" by month (the kind as a tag, the day with "in N Tagen", a renewal "kündigen bis …", "neu", what and from
whom, the file; "In den Familienkalender" / "Im Familienkalender ✓" with `deadlineCalendar`, "Erinnern" / "Erinnerung N
Tage vorher ✓"), the same calendar button in "Dokument-Infos", and per area "Fristen aus <Bereich>" in the Drive
settings (since 1.17.0 the switch's new title; with `deadlineMailCalendar` a row with the value — „Nicht eintragen“,
„Familienkalender“ or „Outlook.com · Kalender“ — that opens the choice: Nicht eintragen, Familienkalender, the calendars of
Mail by account; and "In Kalender eintragen" asks for the target when there is more than one, the area's first, then
"Im Kalender · <Ziel>"); "In Dokument umwandeln" in the actions of a picture or PDF scan (`scanDocs` — "Scan prüfen":
"Erkannt: <Art>", the formats PDF (a JPEG ≤ 600 KB) · Word · Excel (a table), the preview — the first rows as a grid
with the sum row, the start of the document —, the line on what the format does, name and "Ablegen in" with "Ändern",
"Original-Scan behalten" (default *scan_keep_original*), the cost line; saving uploads the bytes the server made with
`GC.upload` and files them with `scans/save`); on "Fotos" the field "Fotos nach Inhalt suchen" (`photoSearch`, Enter) —
the count, the chips "+ Meer" (one more word), "Begriffe auf dem Handy erkannt." and the note on photos from the PC.
Since 1.16.0 (`ui/places.js`, only with the features `photoPlaces` / `photoPeople`): on "Fotos" the search field with
marks — a person and a place are chips in the field, the suggestions while typing (`photos/suggest`: people, places,
what is on them) —; with a mark the result by day with its district, "N Fotos mit Mama in Hamburg", "Auch mit … · N",
"Als Album speichern", and beside it the place's map (`ui.maps`: the host's Leaflet and its tile relay, `GC.tiles`)
with its districts and the note on GeoNames (CC BY 4.0); below "Fotos" in the menu "Karte" (clusters per zoom level,
a cluster of one place shows its photos and "Alle ansehen", the places below; without Leaflet the places only) and
"Personen" (the progress, "Benannt", "Wer ist das?", "Ausgeblendet"); a person ("Ist das auch …?" with "Ja, alle" and
"Einzeln prüfen", "Zusammen mit", the places, the photos by year, the menu: rename, link with a family member, merge,
hide); "Wer ist das?" (the name with suggestions of the family and my people, "Sieht aus wie …" → merge, "Ausblenden",
then "Rückgängig" and "Nächste Person"; since 1.18.1 from "Personen" a round: "Überspringen", each person at most once —
named, hidden, merged or skipped, also when `GET people` fails —, at the end "Alle durchgesehen"; a person's page names
only that one, "Fertig"); and "Orte und Personen" in the Drive settings ("Aufnahmeort mitsichern",
"Orte meiner Fotos löschen", "Personen erkennen", "Kinderordner einbeziehen", "Alle Gesichtsdaten löschen" — each
deletion after asking). Faces are cut out by the browser: the preview in a round box, scaled and moved by the face's box.
Since 1.18.0 (`ui/overview.js`, feature `overview`): "Übersicht | Dateien | Fotos" at the top, and Drive opens on the
**overview** (a direct link still opens its node): tiles in a grid as on Windows (one column at phone width) — "Zu
erledigen" (the next deadlines with "in N Tagen", the amount and the area; "Alle N Fristen"; "N Fotos prüfen" opens
"Fotos" with "Prüfen"; "N Mail-Anhänge zum Ablegen" with the suggestion — in Mail), "Zuletzt geöffnet" (a click opens the
file in its folder), "Neu in Familie" (or "Neu in gemeinsamen Ordnern" with a team; "Marc hat 14 Fotos hinzugefügt")
with the storage below, "Erinnerungen", "Personen" (the faces, "Wer ist das?"), "Orte" (a small map as a picture with
the count, the places as chips) — empty tiles are left out; live changes load it again at most every 10 s. "Fotos"
shows only the photos: no memories and no band "N Fotos zu prüfen" any more (the chip has the count), "Karte" and
"Personen" up top.
Since 1.26.0 (`ui/memories.js`, feature `memoryCollections`): „Alle“ of "Erinnerungen" opens the page
**„Erinnerungen“** — the collections of `GET memories` as cards with their cover by section („Heute in früheren
Jahren“, „Ausflüge und Reisen“, „Mit deinen Leuten“, „Diesen Monat in früheren Jahren“, „Jahresrückblick“, „Orte“),
the note „Nur private Fotos …“; a card (also one of the overview) opens its photos as tiles of „Fotos“ (page by page,
a click shows them in the viewer and goes through them), the path „Erinnerungen › …“ leads back. Without the feature
„Alle“ opens „Fotos“ as before. In the Drive settings the switch is now „Arbeitsfotos nie im Fotorahmen“ (memories are
private anyway).
Since 1.28.0 (feature `memoryPicks`): on a day without „Heute vor X Jahren“ the tile "Erinnerungen" shows the overview's
`memoryPicks` as cards (two, as the days) with the title the page „Erinnerungen“ gives them (`ui/memories.js`
`textOf`, through portal.js `memoryTitle`), the count and the cover; a card opens its photos like a card of the page,
„Alle“ the page; the tile keeps its look and its double width (2fr).
The section "Fotorahmen" (`ui/frame.*`) is the slide show of a kiosk device.

## Admin (GateControl's admin UI)

Pages (`ui.pages`, `ui/admin.*`): **Übersicht** (licence and people, the areas with their storage, the backup hint),
**Personen** (switch people on as family / business), **Team-Ordner** (members picked with `GC.pickPrincipals`).
API `/api/v1/plugins/gatecontrol-drive/api/admin/…`: `GET overview` (`licence`, `limits`, `counts`, `exceeded`,
`backup { level: 'strong' | 'subtle' | 'off', areas }`, `people`, `areas`), `PUT seats/<userId> { kind }`,
`GET|POST teams`, `PUT|DELETE teams/<id>` (members with `label`; a team folder with files is archived, not removed),
`POST license/refresh`, `PUT backup-hint { on }`, since 1.7.0 `overview.storage` (`bytes`, `files`, `versionsBytes`,
`trashBytes`, `duplicates { groups, wastedBytes }` — shown in short on the overview), since 1.6.0 `GET guard/incidents`, `POST guard/incidents/<id>/release |
undo` (the ransomware protection; the overview shows stopped devices on top with "Rückgängig machen" / "Freigeben").
Since 1.20.0 `overview.homeCache { available, files, bytes, lastRunAt, error }` — one line on the overview while
GateControl has the home cache (see "Home cache").

**Backup hint:** GateControl's backup holds Drive's database, never the files of its media areas. While an area lies
on this server, a folder or a NAS (one copy), the overview shows a box and the administrators get the notification
`backup_hint` once a week; every area in S3 → one line; setting `backup_hint` off → nothing.

## Services for other plugins

`services.provides` — the caller lists `"gatecontrol-drive:<service>"` in `permissions.services` and calls with the
person's `userId`; the person needs a seat and write access (a call can do no more than they can):

| Service | Payload | Answer |
|---|---|---|
| `list_areas` | `{ lang? }` | `{ ok, areas: [{ id, kind, label, role, writable }] }` |
| `save_file` | `{ mediaId, area?: 'mine' \| 'family' \| '<area id>', path: 'Schule/Brief.pdf', onConflict?: 'rename' \| 'version' }` or (1.4.0) `{ mediaId, folderId, name, onConflict? }` — a folder the person picked | `{ ok, nodeId, areaId, path, name, created, where }` — `where`: "Meine Dateien › Messenger › Foto.jpg" |

`mediaId`: a file the caller handed over first — `gc.media.handOver(id, { toPlugin: 'gatecontrol-drive', user: userId })`
(unclaimed, owned by that person). The folders on the way are made; a name that exists gets a free name ("Brief
(2).pdf") or, with `onConflict: 'version'`, becomes a new version. Codes: `invalid`, `forbidden`, `not_found`,
`no_seat`, `not_licensed`, `quota`, `upload_invalid` (not the person's fresh file), `exists` (a file where a folder of
the path should be). The change log names the calling plugin as the device.

**For GateControl Mail (since 1.15.0, `server/mail.js`):**

| Service | Payload | Answer |
|---|---|---|
| `suggest_folder` | `{ mediaId, name, from?: { name, address }, subject?, date? }` — `mediaId` handed over like for `save_file`; it stays unclaimed, `save_file` may take it later | `{ ok, suggestion: { folderId, areaId, path, where, name, confidence (0…1), reason: 'rule' \| 'learned' \| 'ai' \| 'kind' } \| null, kind?, title?, sha256Exists }` |
| `save_file` | also `source?: { plugin (the caller), label ('Aus Mail von Stadtwerke, 03.11.', ≤ 120), ref ('4711', ≤ 200, `[A-Za-z0-9._:@+=-]`) }` and `learn?: { from: address, always?: true }` | as above |
| `save_file` | since 1.23.0 also `text?: string` — the file's recognised text (e.g. a searchable PDF of „Drucken & Scannen“), kept like `uploads/commit { text }` for the search and „Fragen“ | as above |
| `give_file` | `{ nodeId }` | `{ ok, mediaId, name, mime, size }` — the file handed over to the caller (`gc.media.handOver`, unclaimed there) |
| `share_link` | `{ nodeId, expiresDays?: 1…90 (14), password?: '4711' }` | `{ ok, url, expiresAt (ms) }` |
| `browse` | `{ area?: 'mine' \| 'family' \| '<area id>', folderId?, dirs?: true }` | `{ ok, folder: { id, name, path, where, areaId, writable }, items: [{ id, name, isDir, size, mime }], next }` |

* `suggest_folder` looks, in this order, for the person's rule for the sender (`rule`: saved with `learn.always` —
  "Immer für diesen Absender", confidence 1), the folder the sender's files went to last (`learned`: every
  `save_file` with `learn`; 0.75 after one save, 0.9 after two in a row, at most 0.95), AI for documents (`ai`: the
  setting *doc_ai*, GateControl's AI service, only areas with "KI für Dokumente" on; the name, sender, subject and date
  go, the file itself only when it is a picture and GateControl lets pictures go to the AI; the AI's own confidence),
  a folder named for the kind of document by name and subject (`kind`: "Rechnungen", "Verträge", "Versicherungen",
  "Steuern", "Gesundheit", "Zeugnisse", "Garantie", … — 0.5). Only folders the person may write to, never a vault or
  an archived team folder. `sha256Exists`: the same bytes lie in an area the person reads (not counting vaults).
  `kind` and `title` come with an AI or kind match.
* `source` is kept with the file: every file node of the API carries `source: { plugin, label, ref, at, appLink }` —
  `appLink` `gatecontrol://plugin/<plugin>/message/<ref>` (the apps jump to the mail); the portal shows the label in
  the file's preview. It goes when the file is deleted for good.
* `give_file`: a file the person may read; a folder or an empty file → `invalid`, a vault → `encrypted`, over 50 MB →
  `too_large`. Drive lists `gatecontrol-mail:new_draft` in `permissions.services` — GateControl allows a hand-over
  only to a plugin one of whose services the giver lists.
* `share_link`: a download link (GateControl's public links — `links_disabled` until an administrator allows them,
  `no_public_url` without a public address); whoever may write in the area, never a vault (`encrypted`). GateControl
  keeps a link at most 30 days: 31…90 days end after 30 (`expiresAt` says when). `password` is the link's PIN, 4 to
  8 digits (GateControl's rule) — anything else `invalid`.
* `browse`: what a folder the person reads holds (default the top of "Meine Dateien"), at most 200 entries, `dirs`
  only folders — the pickers of Mail's portal ("Aus Drive", "Anderer Ordner"). Never the inside of a vault (`encrypted`);
  a vault folder is left out of a list.
* Codes as above, also `encrypted`, `too_large`, `links_disabled`, `no_public_url`, `unavailable` (the hand-over was
  refused). Every service declares `maxPerHour: 600` (GateControl ≥ 1.216.0): 600 calls per hour and calling plugin
  each, instead of the shared 60.

The other way round (since 1.14.0): Drive calls the Familie plugin's `calendar_add` for a deadline (see "AI in Drive").

**For „Notizen & Aufgaben“ (since 1.27.0, `server/notizen.js`, `server/todohub.js`; contract v1 of
`gatecontrol-notizen`):** the deadlines as the hub's items. Callers: `gatecontrol-notizen` only (else `forbidden`),
600 calls per hour each.

| Service | Payload | Answer |
|---|---|---|
| `todo_items` | `{ v: 1, cursor?, limit? (1…100) }` | `{ ok, items: [Item], cursor \| null, now }` — the person's deadlines, by id, ≤ 16 KB |
| `todo_complete` | `{ v: 1, id: 'deadline:<id>', done }` | `{ ok, item }` — like `POST\|DELETE deadlines/<id>/done` as that person; `not_found`, `forbidden`, `read_only`, `invalid` |

**Who reminds of a deadline (since 1.30.0, `server/duehub.js`):** the administrator's setting `deadline_reminders`
(„Fristen erinnert“) — `drive` (the default: Drive's own notification, topic `deadline`, as ever) or `notizen`. With
`notizen`, while the hub offers `deadline_reminders` (gatecontrol-notizen ≥ 1.7.0, the permission confirmed), GET me has
the feature `deadlineHub` and Drive hands its open reminders over. Nothing moves: the deadline and the person's
reminder stay here and are set here.

| | Payload | Answer |
|---|---|---|
| Drive calls `gatecontrol-notizen:deadline_reminders` | `{ v: 1, reminders: [{ id: 'deadline:<id>', userId, at (ms), daysBefore, sent }] }` — all of them, each time, ≤ 500, the next ones first | `{ ok, taken, rejected: ['<deadline id>:<user id>'] }` — what is not rejected is the hub's (`doc_reminders.handed_at`, `reminder.by: 'notizen'`) |
| Service `deadline_claim` (caller `gatecontrol-notizen` only) | `{ v: 1, id: 'deadline:<id>', userId }` with that person | `{ ok: true, send }` — `send: true` marks the reminder sent (asked twice: the same); `false`: not the hub's, ticked off, the file gone, in a vault or no longer theirs to read. `forbidden`, `invalid` |

In the list: reminders of deadlines not ticked off (one the hub has stays named for a day after), of live files outside a vault the person still reads, from 7 days
back to 180 days ahead (what Drive reports as items) — those the hub has, and those not yet sent that are due in more
than 5 minutes. Sent when the list changed (at most every 2 minutes; 6 s after a person changed a reminder), every 6
hours anyway, after 10 minutes again while the hub rejected something or refused the list (`unavailable`,
`source_off`: everything is Drive's again). Drive's background run sends no notification for a reminder the hub has
while the hub's service is there; without it (stopped, removed, older) Drive sends what comes due itself — the hub's
later question gets `send: false`. The setting back on `drive`: everything is Drive's again and the hub gets an empty
list. A reminder that came due while it was the hub's and is more than 24 hours old is not sent after the fact.
A vault's file has no deadline; a reminder row left on one is never handed over, never claimed and never sent.

An item: `{ id: 'deadline:<id>', kind: 'deadline', title (as in the calendar), subtitle (the file name), due (the day,
allDay), users (everyone with a seat who reads the area), area ('work' for a team folder), group { id: 'area:<id>',
label }, meta { type: the kind, amount? ('84,20 €', payments) }, done, canComplete: true, open { plugin:
'gatecontrol-drive', route: 'node/<fileId>' } }` — deadlines from 7 days ago to 180 days ahead of live files outside a
vault, at most 1000; one ticked off more than a day ago is left out. Changes go to the hub with
`gatecontrol-notizen:todo_changed` (only the difference to what it got, table `todo_sent`; at most every 2 minutes in
the background, 5 s after a change of a deadline). Without the hub (or without `gc.services.available`) nothing is
called.

## Background

Every minute (since 1.8.0): the queue of AI for documents, the reminders of deadlines, the imports. Every 5 minutes: the trash after *trash_days*, versions after *versions_days* (and more than *versions_max* per file
at once), the NAS journals (in case the hook was missed), uploads through links the hook did not bring, rows of links
GateControl has forgotten, the weekly backup hint, old notes of `child_view`, wipes after 90 days and the waiting for
devices GateControl no longer lists, marked nodes whose time came (into the trash, since 1.5.0), the ransomware
protection's journal (rows of no incident older than the window) and closed incidents after 30 days, the public address
for direct links (since 1.6.0). A version a time travel made stays until its hold ends (since 1.7.0). Expired WOPI
locks go (since 1.9.0). Every minute and on start (since 1.11.0): a vault folder outside the top folder of its area
moves there (see "Vaults apart"). Every minute (since 1.12.0): jobs of several at once a restart interrupted go on,
copies nobody brought bytes for in 24 hours end, jobs ended more than 7 days ago go (see "Several at once").
Every 15 minutes, the next minute after a change (since 1.20.0): the offers to GateControl's home cache — new and changed
ones offered, gone ones withdrawn, at most 250 host calls a run (see "Home cache").

## Development

`node test/build-places.js <folder> server/places.txt.gz` builds the place names from GeoNames (since 1.16.0; how to
fetch the files: its header). `node tools/test.js gatecontrol-drive` — the mock host as GateControl 1.208.0 with a family group, a team group and a
combo licence (`test/helpers.js`); `withHost({ ai, cloud })` adds the mock host's `gc.ai` / `gc.cloud` (since 1.8.0);
`withHost({ gatecontrol: '1.231.0', homeCache: { held, foreign, fail } })` its `gc.homeCache`, `c.home(user)` an app
request from the home network (since 1.20.0).
