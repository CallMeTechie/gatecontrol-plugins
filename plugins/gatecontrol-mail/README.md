# gatecontrol-mail — Mail

Every mail account of a person in one place: GMX, WEB.DE, T-Online, Gmail (app password), Outlook.com and Microsoft 365
(Microsoft sign-in) or any IMAP account. The server keeps a copy (headers, flags, bodies within a quota), so the apps
and the portal show one posteingang of all accounts ("Alle Posteingänge") with **Relevant** and **Sonstige**, push for new
mail, pictures only on request (tracking pixels removed), attachments into Drive (with a suggestion, or on their own) and
from Drive, and AI ("Kurz gesagt", "Zu tun", reply suggestions) through GateControl's AI provider. Since 1.2.0 also
**calendars and contacts**: own GateControl calendars, the calendars of the accounts (Microsoft 365 / outlook.com via
Graph, GMX / WEB.DE / an own server via CalDAV both ways, Gmail read only via its secret iCal address), Familie, Alltag
and the contacts' birthdays shown alongside, invitations (a card in the mail, answers, own invitations), reminders as
push; an own address book with the accounts' contacts (Graph, CardDAV; Gmail: vCard import), groups, duplicates,
„Als Kontakt speichern“, the sender view and suggestions while writing. Since 1.4.0 duplicates become **one contact in
the own address book** (the GC contact): the accounts' cards are linked to it and stay at the provider, what they have
more is taken over, another value is a note to take over or dismiss; certain duplicates are merged by themselves.
Favourites with a main number, a compact list of the next events for the start page. Since 1.9.0 **free/busy** within
GateControl with a meeting planner (Microsoft 365 colleagues through Graph `getSchedule`), **shared GateControl
calendars** (free/busy, read, edit — to people and groups) and **resources** (rooms, vehicles, devices) the administrator
keeps under Einstellungen › Plugins › Mail › Ressourcen, booked in the calendar or as an attendee, automatically or after
approval.

*Deutsch:* Alle E-Mail-Konten an einem Ort – ein Posteingang mit Relevant und Sonstige, Push, Schutz vor Zählpixeln,
Anhänge in Drive und KI; dazu Kalender und Kontakte, seit 1.9.0 Frei/Gebucht, geteilte Kalender und Ressourcen. Details
im CHANGELOG.

Needs **GateControl ≥ 1.219.0** (since 1.2.0): `gc.mail.dav.request` (`permissions.mail.dav` — CalDAV/CardDAV to the
servers people enter, through the host's network checks), the calendar parts of a mail and `icalEvent` when sending
(iMIP), `autoconfig` with `caldav` / `carddav`, up to 1000 pushes an hour (`permissions.notify.perHour: 600` — the
reminders of all people go through this plugin). Before: **GateControl ≥ 1.216.0**: `gc.mail` (IMAP sessions with IDLE, SMTP, MIME, the HTML sanitizer, autoconfig —
`permissions.mail`, at most 100 IMAP sessions at once), `gc.http.fetchImage` (`permissions.network.images`),
`maxPerHour` of Drive's services (Drive ≥ 1.15.0). Microsoft accounts go through Microsoft Graph
(`graph.microsoft.com`, `login.microsoftonline.com`, the upload sessions of large attachments on `outlook.office.com` /
`outlook.office365.com` — `gc.http.fetch`). Optional: Drive ≥ 1.15.0 (`gatecontrol-drive`; ≥ 1.17.0 puts deadlines into Mail's calendars), Familie ≥ 1.15.4
(`gatecontrol-familie`, `calendar_add`), GateControl's AI service (`gc.ai`). No npm dependencies.

**GateControl ≥ 1.217.0** (found by feature detection, `"gatecontrol"` stays `>=1.216.0`): Microsoft accounts send files
from the device, from other mails and from Drive (`gc.http.fetch` with `bodyMedia` — the host streams the plugin's media
file to Graph; test `typeof gc.http.MEDIA_BASE64 === 'string'`), and a new account's or a new password's SMTP login is
checked before saving (`gc.mail.smtp.verify`). On 1.216.0 both stay as in 1.0.0.

## How it works

* **Sync** (`server/engine.js`, `imap.js`, `graph.js`): one IMAP session per account with IDLE on the posteingang — new
  mail is synced at once (its body too, then the push); the posteingang is checked again every 5 minutes, the other
  folders every 15 minutes and whenever their list is opened. Microsoft: a Graph delta query per folder (posteingang
  every minute, the rest every 15 minutes), the token renewed with the refresh token. The first sync takes the last
  `retentionMonths` (newest first, in parts: the newest 50 of the posteingang at once, then Graph delta page by page /
  IMAP 300 at a time); older mail comes from the server when a list is scrolled past it or by the search. Bodies of the
  rest come in the background (10 per account and run), within the quota.
  Folders: at most 1000 per account (the well-known ones always); Microsoft lists them level by level down to 10 levels
  (children only where `childFolderCount` says so, every page through `@odata.nextLink`, a request at a time). What
  stays out is a hint in the log (`folders left out`), no error (since 1.3.5).
  Since 1.1.2 every sync goes in short steps, and what a person waits for never waits behind them: Microsoft bodies,
  attachments, flags and moves go beside the sync (one token renewal for all), IMAP bodies and attachments on a short
  session of their own while a sync step runs (≤ 2 per account, 8 in all), flags and moves first after the running step.
* **Storage**: headers, snippet, flags, body (sanitized HTML + text) in the plugin's database; attachments as the
  plugin's media only when needed (administrator: `on_demand`, or `always` up to 10 MB), least used first out when the
  person is over `quotaGB` (bodies of the oldest mail next — the headers stay; `limits.usedBytes`). Since 1.5.0 the
  attachments lie in GateControl's media area `attachments` — on this server or a storage target (see "Storage places"). Mail older than the
  retention nobody opened for a week goes. Credentials are secrets of the plugin (`gc.settings.setSecret`), never in
  the database, an answer or the log.
* **Relevant / Sonstige** (`server/classify.js`): what the person taught for the sender, then rules (List-Id,
  Precedence bulk/list, Auto-Submitted, no-reply senders → Sonstige; people the person wrote to, answers to the person's
  mail → Relevant; List-Unsubscribe and Microsoft's "Other" are hints), unclear mail is Relevant at first and sorted by
  the AI in the background (administrator `ai.sort`, the account's `ai`, 5 per run).
* **Pictures**: GateControl's sanitizer turns external pictures into `gc-img:<n>`; the API shows them as
  `img/<token>` and loads them through `gc.http.fetchImage` only after "Bilder laden" (once) or "Immer von diesem
  Absender".
* **Sending**: an outbox — sent 10 s after "Senden" (undo until then) or at the planned time (background run every
  15 s, a timer for the next two minutes). IMAP accounts through `gc.mail.smtp.send` with a copy into "Gesendet" (not
  Gmail: it keeps one itself); Microsoft through Graph (`sendMail`, answers and forwards as Graph's own reply; with
  files a Graph draft: each file < 3 MB as `fileAttachment` with `contentBytes`, larger ones through an upload session
  in pieces of 2.8 MB, then `send` — a draft that does not go out is removed again). A busy or
  unreachable server: 3 tries a minute apart, then `failed` and the push `mail_failed`.

* **Calendars** (since 1.2.0; `server/pim.js` with `pimgraph.js`, `pimdav.js`): a line of its own per account beside
  the mail line, and mail goes first — in every background run after the posteingänge at most one calendar or contact
  step per account, within the rest of the run's budget, calendars before contacts. Graph: `/me/calendars` every 6 h and
  when the calendars are opened (at most every 5 min); the default calendar by `/me/calendarView/delta` in the window
  −13 … +24 months (UTC, 100 a page, a page per step; every 5 min, 1 min while the person has the calendar open), the
  others by `calendarView` in the same window (15 / 5 min, compared by `changeKey`). Background steps only while the
  person's own Graph work uses fewer than 2 of the 4 requests per mailbox; a 429 / 503 pauses mail and calendar of the
  account. CalDAV: discovery (`current-user-principal` → `calendar-home-set` → the VEVENT collections, `OPTIONS` for
  `calendar-auto-schedule`), then per collection `PROPFIND` Depth 0 (`getctag`, `sync-token`), `sync-collection` (an
  invalid token: a full comparison), else the ETags by `calendar-query` in the window; changed objects by `multiget` in
  blocks of 50 (15 / 2 min). iCal subscriptions every 30 min with `If-None-Match` / `If-Modified-Since`, after a failure
  15 min … 6 h. Contacts: Graph delta per folder (photos ≤ 256 KB when the `changeKey` moved), CardDAV like calendars
  (60 / 5 min). More than 50 % and more than 200 objects of a collection gone at once: nothing is deleted, the collection
  shows `unreachable` / `mass_delete` until a second sync confirms it.
* **Calendar objects** (`server/ics.js`, ical.js 2.2.1 vendored): own events are stored as iCalendar with a VTIMEZONE of
  timezones-ical-library 2.3.2 (vendored), CalDAV objects as the provider has them; a change touches only its
  properties (unknown ones stay — two-way sync). Occurrences of the window are stored for ranges and reminders
  (RRULE / RDATE / EXDATE / RECURRENCE-ID; wall clocks converted with Intl, TZIDs resolved like Alltag incl. Windows
  names); a range outside the window is expanded when asked. A 412 of the provider is merged field by field against the
  state before the own change: the change goes once more when the provider touched other fields, else 409 `conflict`.
  Contacts (`server/vcard.js`) the same way as vCard 3.0 / 4.0 (the server's version), the photo apart.
* **Invitations** (`server/invites.js`): the calendar parts of a received mail (IMAP) or Microsoft's event messages; one
  row per person + UID + occurrence, a newer SEQUENCE / DTSTAMP outdates the older one; only invitations naming an
  address of the person. Answers: Graph's event API, a CalDAV server with auto-schedule by PUT, else iMIP through the
  account's SMTP (`icalEvent`) or Graph `sendMail` with the `.ics`. Own events with attendees (GateControl calendars,
  CalDAV without auto-schedule): `SEQUENCE` + 1 and a REQUEST when time, place, rule or title change, CANCEL to removed
  attendees and on delete. GateControl people with a Mail place get invitations of GateControl calendars internally
  (no mail, push `calendar_invite`) and answer the same way (`calendar.internalInvites`).
* **Reminders** (`server/reminders.js`): every run (15 s) the occurrences due (start − minutes within the last 10 min;
  all-day ones against midnight in the person's zone) of calendars with `notify`, for people with reminders on, not
  cancelled or declined — each exactly once (`reminders_sent`), several of a person in one minute as one push.

## API (apps and portal)

`/api/v1/client/plugins/gatecontrol-mail/api/<path>` (device token) and `/api/v1/portal/plugins/gatecontrol-mail/api/<path>`
(a signed-in portal viewer). Only people the administrator allows (`403 not_allowed`; the app tab is hidden for them —
`appVisible`) and who have a place in the licence (since 1.1.0, like Drive — see "Licence and people": `GET me` answers
with `seat: null`, everything else `403 no_seat`; without a valid licence `403 not_licensed`). IDs are positive integers, times ms since the epoch. Errors: `{ error: { code, message, … } }` with
400 `invalid { field }`, 403 `forbidden | not_allowed | no_seat | not_licensed | limit { max } | login_required |
images_blocked`, 404 `not_found`, 409 `auth_failed { hint, server? } | imap_disabled { hint } | unreachable { server? } |
tls { server? } | exists | ai_off | ai_unavailable | seat_limit | seat_kind
| familie_unavailable | drive_unavailable | no_folder | not_waiting | microsoft_off | attachments_unsupported |
images_off | links_disabled | busy { retryAfter?, reason? } | storage_unavailable { retryAfter } | server_full { retryAfter, reason? }`
(since 1.5.0, see "Storage places"), 413 `too_large { max }`, 429 `rate_limited`; since 1.13.0 410 `undo_expired`. Since 1.2.0:
403 `feature_off { feature: 'calendar' | 'contacts' }` (switched off by the administrator), 400 `invalid_ics | invalid_vcard`,
409 `read_only | conflict { current } | consent_required { accountId, missing } | dav_unavailable { reason: 'not_found' |
'no_calendar' | 'redirect' | 'host_old' } | not_supported { what } | send_failed { reason } | invitation_outdated`. `busy`: the provider
throttles, or (`reason: 'loading'`) an attachment is still on its way — ask again after `retryAfter` s (since 1.1.2 409,
before 503). Since 1.8.0 (GateControl's virus scan, see "Virus scan"): 423 `quarantined | scan_pending | scan_blocked
{ scan }`, 410 `attachment_removed { scan }`, 409 `attachment_blocked { attachmentId, name, scan }`, 422 `infected { name,
finding }`. Since 1.9.0: 403 `feature_off { feature: 'freeBusy' | 'sharing' | 'resources' }`, 403 `not_bookable { resourceId }`,
409 `resource_busy { resourceId, name, conflicts: [{ start, end }] } | rule_violation { resourceId, name, violations } |
already_decided { state, decidedBy: { userId, name } | null, decidedAt } | not_supported { what: 'resource' |
'resource_series' | 'share' | 'shared_attendees' }`, 400 `invalid { field: 'start', reason: 'past' }`.

### Account, state

| | |
|---|---|
| `GET me` | `{ features, limits: { accountsMax, quotaBytes, usedBytes, retentionMonths }, microsoft: { clientId \| null, authority, scopes, adminConsentUrl }, accounts: [Account], unread: { all, byAccount }, settings: { threads, swipeLeft, swipeRight, swipe: { left, right }, confirmDelete }, seat: 'family' \| 'business' \| null, licence: { valid, tier }, suggest: { senderName, signature, from } }` — features `mail`, `ai`, `microsoft`, `drive`, `familyCalendar`, `images`, since 1.2.0 `calendar`, `contacts` (the administrator), `dav` (the host has `gc.mail.dav`), `familyOverlay`, `alltagOverlay`; since 1.8.0 `scan`; since 1.9.0 `freeBusy`, `calendarSharing`, `resources` (the administrator) and `bookingRequests` (the person decides on the requests of a resource); since 1.13.0 `copy`, `swipeV2`, `undo`, `bulkAll`, `threadScope` (see "Several mails at once"); `seat` / `licence` since 1.1.0 (answered also without a place). `microsoft.scopes`: mail + `Calendars.ReadWrite` / `Contacts.ReadWrite` while on; `usedBytes` counts events and contacts too. Since 1.17.0 `suggest`: the sender name and signature for a new or edited account from the user profile (GateControl ≥ 1.280.0, `permissions.profile` first and last name, read as the person herself) — `from: 'profile'`; else the display name, `signature: null`, `from: 'account'`. Only a suggestion: the apps prefill, the person confirms |
| `PUT settings` | `{ threads?, swipe?: { left?, right? }, swipeLeft?, swipeRight?, confirmDelete? }` → `{ settings }` — only the fields named change (see "Swipe settings") |
| `GET providers` | `[{ id, label, auth: 'password' \| 'app_password' \| 'microsoft' \| 'imap', hint: { de, en } \| null, help }]` |
| `POST accounts/discover` | `{ email }` → `{ provider, auth, imap, smtp, hint }` (known domains, else `gc.mail.autoconfig`) |
| `POST accounts` | `{ provider, email, password, username?, name?, color?, kind?, imap?, smtp?, signature? }` → `{ account }` (`signature` since 1.17.0, ≤ 4000 characters) — the IMAP login is tried first, on GateControl ≥ 1.217.0 the SMTP login too (`gc.mail.smtp.verify`; its refusal names `server: 'smtp'`) |
| `POST accounts/microsoft` | `{ code, codeVerifier, redirectUri, name?, color?, kind? }` → `{ account }` — the server redeems the code (public client, PKCE, no secret). `redirectUri`: `msauth://com.gatecontrol.client/<…>` or `http://localhost[:port][/path]` |
| `POST accounts/microsoft/device` | `{ kind?, accountId? }` → `{ deviceId, userCode, verificationUri, expiresIn, interval }` — since 1.3.0 `accountId`: an own Microsoft account signs in anew (the portal's „Neu anmelden“), not counted against the limit of accounts |
| `GET accounts/microsoft/device/<deviceId>` | `{ status: 'pending' \| 'done' \| 'expired' \| 'denied', account? }` — asks Microsoft at most every `interval` s |
| `PATCH accounts/<id>` | `{ name?, color?, kind?, push?, ai?, attachments?, signature?, password? }` → `{ account }` (a new password is tried first: IMAP, and SMTP on ≥ 1.217.0). Since 1.2.0 also `{ calendarSync?, contactsSync?, caldavUrl?, carddavUrl?, davUsername?, davPassword?, icsUrl? }` (`https:`, `webcal:` → `https:`; `icsUrl` for Gmail / IMAP accounts, a secret; `davPassword` only when it differs from the mail password) — tried at once: 409 `auth_failed \| unreachable \| dav_unavailable { reason }`; sync off removes that side here |
| `POST accounts/<id>/microsoft` | `{ code, codeVerifier, redirectUri }` → `{ account }` (signed in anew; another address → `invalid`) |
| `DELETE accounts/<id>` | `{ ok }` — the server's copy goes, the mail at the provider stays |
| `GET accounts/<id>/avatar` | `{ mediaId, mime, size, url }` — the account's picture (`url`: signed for the portal's frame, 24 h); none: 404 `not_found` |

`Account` = `{ id, provider: 'gmx'|'webde'|'tonline'|'gmail'|'outlook'|'m365'|'imap', email, name, color ('#RRGGBB'), kind:
'personal'|'business', state: 'ok'|'syncing'|'auth_failed'|'unreachable', error: { code, at } | null (`code` e.g. `auth`,
`auth.<server response code>`, `temporary`, `storage`, `network` — since 1.19.2 an IMAP account is `auth_failed` only after
a second refusal ≥ 5 minutes after the first, and is tried again after 15 minutes, 1 hour, then every 6 hours), push:
'off'|'relevant'|'all', ai, attachments: 'off'|'suggest'|'auto', signature, avatar: { mediaId, mime } | null }`. A Microsoft sign-in of an address the
person has already signs that account in anew (also at the account limit).

`avatar` (since 1.1.2): the account's picture at the provider — Microsoft only (Graph `/me/photos/96x96`, else
`/me/photo`; many Microsoft 365 accounts have none → `null`), IMAP accounts always `null`. Fetched with the sign-in, then
at most once a day (an unchanged picture is not loaded again, a failure again within the hour); a new or removed picture
sends the live event `mail` `{ kind: 'changed', accountId, folderId: null }`. The apps load it as the plugin's media
(`/api/v1/client/plugins/gatecontrol-mail/media/<mediaId>`, only the account's person); without a picture they show the
provider's mark (`provider`) with `email` below the name.

Since 1.2.0 `Account` also has `calendar` and `contacts` = `{ sync, state: 'ok'|'syncing'|'auth_failed'|'unreachable'|
'consent_required'|'none'|'off', readOnly, server }` (`none`: no calendar / address book for this account, `off`: the
person or the administrator switched it off; `server`: the host only, never a secret address) and `missingScopes`
(Microsoft: `['Calendars.ReadWrite', 'Contacts.ReadWrite']` not granted yet, else `[]`). A Microsoft sign-in keeps the
scopes Microsoft granted (`accounts.ms_scopes`) and tokens are only renewed with those — a missing scope never stops the
mail; „Neu anmelden“ (`POST accounts/<id>/microsoft`) adds them.

### Folders, lists, search, reading

| | |
|---|---|
| `GET folders` | `{ accounts: [{ accountId, folders: [{ id, name, path, role, parentId, unread, total }] }] }` — `name` the folder's own name (not its path), `parentId` its parent folder or `null` on top (since 1.3.3: IMAP by the parent path the server lists, INBOX case-insensitive, a namespace `INBOX.` is no parent; Microsoft by `parentFolderId`). A parent the server does not list (`\Noselect`) leaves its children on top |
| `GET messages` | `?box=all\|<accountId>&folder=&tab=relevant\|other\|all&unread=1&flagged=1&attachments=1&before=<cursor>&limit=50` → `{ items: [Summary], next, counts: { relevant, other } }` — `counts`: unread per tab of the posteingänge. With `settings.threads` one row per conversation (its newest mail; `threadCount`), not with `unread` / `flagged`. A single folder whose copy ends before the server's mail gives a `next` at the end; that page loads older mail from the server |
| `GET search` | `?q=&box=&from=&after=&before=&attachments=1&unread=1&cursor=` → `{ items, next, remote }` — the copy first; the first page with few hits also asks the servers (`remote: true`) |
| `GET search` with `stage` (1.21.0, feature `searchLive`) | `?stage=quick\|text\|far&sid=<window>&q=&box=&from=&after=&before=&attachments=1&unread=1&flagged=1&cursor=` → `{ items (+ hit), next, stage, more: 'text' \| null, far: 'done' \| 'partial' \| 'limited' \| null, index }` — while typing: `quick` the own copy (from 2 characters), `text` its texts when `more` says so, `far` the accounts' servers once the person rests (a mail may come again: drop it by id). All words have to be found. 409 `superseded`: a newer request of the same `sid` took its place — ignore the answer. `hit`: the place in the text |
| `POST search` (1.25.0, feature `searchPost`) | the fields of `GET search` as a JSON body, `f` as an object, the marks as `true`. Apps use it where they can: what a person looks for then stands in no access log, and a firewall in front of GateControl does not judge JSON in an address |
| `GET search?stage=…&f=` (1.22.0) | `f`: JSON `{ words: [[one of these, …], …], from: [one of these, …] }` in place of `q` — every list has to be found by one of its entries, `from` in the sender or the subject (≤ 8 lists of ≤ 8) |
| `POST search/understand` (1.22.0, feature `aiSearch`) | `{ q (3…300 characters), today? }` → `{ filters: { words, from, after, before (YYYY-MM-DD, both days included), attachments, unread, flagged }, recipients }` or `{ pending }` — only the sentence, the day and the language go to the AI. 409 `nothing_understood`, `ai_off`, `ai_unavailable` (`reason: 'budget'`), `busy`; 429 `rate_limited`. Only when the person asks for it, never while typing |
| `POST search/answer` (1.24.0, `me.aiSearch.answerMax` > 0) | `{ question (3…300), ids (≤ 5, own mail of accounts in me.aiSearch.accounts), to: the recipients the person was shown, today? }` → `{ answer: [{ text, source: message id, quote }] \| null, dropped, sent, recipients }` or `{ pending }`. 409 `recipients_changed` (nothing was sent), `ai_off` (`reason: 'account'`), `ai_unavailable`, `busy`, `unreachable` (a text could not be loaded); 404 `not_found` for any mail that is not the person's; 429 `rate_limited`. Show which mails go to whom before, each time. `to` is required, also as `null`. **Fixed rule for every app:** each sentence has its `quote` with the sender and the date of its mail right beside it, always in view — never folded, cut or only on hover — and “the AI can be wrong” with the answer: a mail may bring the AI to prove a false sentence with a true quote. Plain text, nothing but the mails can be opened |
| `GET search/ai/<id>` | the answer of a `{ pending: id }`, or `{ pending }` again; kept 10 minutes, handed out once, only to its person |
| `GET threads/<threadId>` | `{ items: [Message] }` oldest first — up to 10 missing bodies are loaded at once; what is not there after ~12 s comes with `bodyMissing` (live event with `threadId` when through) |
| `GET messages/<id>` | `Message` = Summary + `{ cc, bcc, replyTo, html \| null, text, imagesBlocked, trackers, attachments: [Attachment], listUnsubscribe, bodyMissing }` — the body from the server when it is not here. Since 1.1.2 at most ~12 s: then `bodyMissing: true` with the snippet as `text`, the load goes on (asking again joins it) and the live event `mail` with this `messageId` tells when it is there |
| `POST messages/<id>/images` | `{ allow: 'once' \| 'sender' }` → `Message` |
| `GET img/<token>` | `{ mime, size, data }` — the picture as base64 (≤ 700 KB, else 413) |
| `GET cid/<messageId>/<attachmentId>` | `{ mediaId, mime, size, url }` — an embedded picture (the apps load `media/<mediaId>`, the portal `url`); like attachments |
| `GET messages/<id>/attachments/<aid>` | `{ mediaId, name, mime, size, url, scan? }` (since 1.8.0: held back by the virus scan 423 `quarantined \| scan_pending \| scan_blocked`, removed 410 `attachment_removed`) — not there after ~12 s: 409 `busy { reason: 'loading', retryAfter }`, the download goes on (asking again joins it), the live event `mail` with `messageId` and `attachmentId` tells when it is there |
| `POST messages/flags` | `{ ids \| all…, unread?, flagged?, threads? }` → `{ ok, items, count, ids }` |
| `POST messages/move` | `{ ids \| all…, folderId, threads? }` (one account) → `{ ok, items, count, ids, undo }` |
| `POST messages/copy` | since 1.13.0: `{ ids \| all…, folderId, threads? }` (one account) → `{ ok, items (the copies here so far), count, ids, undo }` |
| `POST messages/archive` / `delete` / `junk` | `{ ids \| all…, threads? }` → `{ ok, items, count, ids, undo, purged? }` — delete: into the trash, in the trash for good (`purged`, no undo); Gmail archives into "All Mail" |
| `POST messages/tab` | `{ ids \| all…, tab, threads? }` — learned for the senders (their other mail in the posteingänge follows) |
| `POST messages/undo` | since 1.13.0: `{ token }` → `{ ok, kind, restored, failed, items }` — 400 `invalid { field: 'token' }`, 404 `not_found { field: 'token' }` (unknown, someone else's, used), 410 `undo_expired` |
| `GET messages/ids` | since 1.13.0: `?box=&folder=&tab=&unread=&flagged=&attachments=` → `{ ids (newest first, ≤ 2000), total, max, truncated }` — every mail of the range (no conversations) |

#### Several mails at once (since 1.13.0)

* **Which mails:** `ids` (1–500, duplicates merged, unknown ones ignored; none known → 404) **or** `all: true` with the
  range of a list — `box` (`'all'` | account id) or `folder`, `tab` (posteingänge only; missing = all), `filter: { unread?,
  flagged?, attachments? }` (not at the top: there `unread` / `flagged` are what `messages/flags` sets), `except: [ids]`
  (≤ 500). `all` takes every mail of the range in the server's copy (also pages not loaded; not mail beyond the
  retention), at most 2000 — more: 413 `too_large { max: 2000, count }`. An empty range answers `{ ok, count: 0 }`.
  `ids` with `all` → 400 `invalid { field: 'all' }`.
* `threads: true` adds the other mails of each one's conversation **in the same folder** (the conversation view shows its
  newest mail; without it the next older one takes the row). Also at most 2000.
* **Move and copy** within one account only: mail of several accounts or a folder of another account → 400 `invalid
  { field: 'folderId', reason: 'account' }`. Copying across accounts may come later.
* **Undo** (`undo` in the answers of move, copy, archive, delete, junk; `null` when there is nothing to take back):
  `{ token, kind: 'move'|'copy'|'archive'|'delete'|'junk', count, expiresAt (2 minutes), items: [{ id, newId,
  accountId, fromFolderId, toFolderId }] }` — `newId`: the row's id now (the same when it went along; a copy's new id;
  `null` until a sync brings it). `POST messages/undo` moves every mail back to the folder it came from (delete: out of
  the trash) or deletes the copies — once, by the person who did it. The server keeps where each mail went
  (table `undo_log`): IMAP the new UID from MOVE / COPYUID; a server without UIDPLUS: the target's UIDNEXT before and the
  Message-ID (only mail from that UID on is taken back — a mail with the same Message-ID that was there before stays);
  Microsoft the new Graph id from `move` / `copy`. `flags` and `tab` have no undo: the client sends the opposite.
* IMAP without new UIDs: a moved row goes here and comes back with the next sync of the target under a new id, so
  `items` may hold fewer than `count`.

#### Swipe settings (since 1.13.0)

`settings.swipe = { left, right }` with `archive | delete | read (toggle) | flag (toggle) | move (the app picks a
folder) | junk | none`; `settings.confirmDelete` (default `false`): the apps and the portal ask before deleting (else
„Rückgängig“); deleting in the trash is always asked. **The old fields `swipeLeft` / `swipeRight` keep the four values of
before** — `flag`, `move`, `junk` show there as `none`, because older Android apps read an unknown value as `archive`
(Windows Pro shows the values as quick buttons and leaves unknown ones out). `PUT settings` takes the seven values in
`swipe.left` / `swipe.right` and in the old fields; an old field set to `none` while the stored action shows as `none`
already (flag, move, junk) changes nothing — an older app that sends both of its fields back keeps the new action.
`swipe` wins over the old field of the same side. 400 `invalid { field: 'swipe' | 'swipe.left' | 'swipe.right' |
'swipeLeft' | 'swipeRight' | 'confirmDelete' | 'threads' }`.

`Summary` = `{ id, accountId, folderId, threadId, threadCount, from: { name, email }, to (≤ 3), subject, snippet (≤ 160),
date, unread, flagged, answered, hasAttachments, tab, savedToDrive, ai: { summary } | null }`. `Attachment` = `{ id, name,
mime, size, inline, cid, savedTo: { nodeId, where } | null, suggestion, scan? }` — `scan { state, blocked, finding,
removed? }` since 1.8.0 once the attachment's copy was checked (see "Virus scan").

**HTML**: sanitized by GateControl (no script, no event handlers, no `url()` in CSS); external pictures are
`img/<token>` (relative to the plugin API), embedded ones stay `cid:<id>` (→ `GET cid/…` by the attachment with that
`cid`). Show it without JavaScript; open links outside.

### Writing

| | |
|---|---|
| `POST drafts` | `{ accountId, to, cc, bcc, subject, html, replyTo?: messageId, mode?: 'reply'\|'replyAll'\|'forward', attachments: [Att] }` → `{ draft }` |
| `PUT drafts/<id>` | the same body (only what changes; `attachments` is the whole list — `{ id }` keeps one) → `{ draft }` |
| `GET drafts` | since 1.26.0 (feature `drafts`): `{ items: [{ id, rev, accountId, to (≤ 3), toCount, subject, snippet, attachments: n, mode, updatedAt }] }`, last changed first, ≤ 200; not what waits in the outbox, nothing empty, no answer nobody wrote in |
| `GET drafts/<id>` / `DELETE drafts/<id>` | `{ draft }` / `{ ok }`; since 1.26.1 `DELETE drafts/<id>?rev=`: only in this state, else 409 `conflict { draft }` and it stays; since 1.26.2 with `rev` also 409 `not_waiting` while it waits in the outbox |
| `POST drafts/<id>/send` | `{ sendAt?, rev? }` → `{ outboxId, undoUntil, sendAt }` |
| `POST outbox/<id>/cancel` | `{ draftId }` (waiting or failed) |
| `GET outbox` | `{ items: [{ id, draftId, accountId, subject, sendAt, state: 'waiting'\|'sending'\|'failed', error? }] }` |
| `GET contacts?q=` | `{ items: [{ name, email, source: 'person'\|'recent' }] }` (≤ 10) |

**Since 1.26.0 a draft is never written over unseen.** All of this is optional; a body without it works as before. `draft` also has `rev`, `saveKey`,
`mode`, `replyTo`, `updatedAt`; keys are made by the app (16–64 characters `A–Z a–z 0–9 _ -`, a new random one each time).
- `rev` (`PUT`, `send`): the state the change was made on. Another one by now → 409 `conflict { draft }` with the draft as it is, nothing changed.
- `saveKey` (`POST`, `PUT`): names this change; `draft.saveKey` is the last one. No answer came: read the draft, or try again — a `conflict` whose draft
  has one's own `saveKey` is one's own change.
- `after` (with `rev`, for a page that closes): the `saveKey` of the request still under way; this one may follow right behind it.
- `clientKey` (`POST`): the new draft. Asked again it is the same draft (`existing: true`, unchanged unless `after` is its `saveKey`), never a second one.
- `key` (an entry of `attachments`): the attachment. Sent again it is there once; `draft.attachments[].key`.
- `partial` `{ to, cc, bcc }` (`POST`, `PUT`; in `draft`): what was typed there and is no address yet, as text. It goes nowhere; while there is some, `draft`
  has the warning `partial_address`. Not sent: it stays as it is; `null`: gone.
- A refused attachment of a `PUT`: recipients, subject and text are saved, the error has the new `rev`.

`Att` = `{ mediaId, name? }` (uploaded by the device, `PUT …/media`; the person's own, unused) | `{ messageId,
attachmentId }` | `{ driveNodeId, as: 'copy'|'link', expiresDays?, password? }` | `{ id }` (an attachment of this draft).
`draft` = `{ id, accountId, to, cc, bcc, subject, html, attachments: [{ id, name, size, mime, as, url?, scan? }], warnings: [{ kind:
'password'|'too_large'|'no_subject'|'attachment_blocked'|'attachment_gone', text }] }` (`attachment_gone`, since 1.20.1: the mail an attachment came from is gone; the send answers 409 `attachment_gone { attachmentId, name }`, the outbox `failed` with this `error`; `scan` and `attachment_blocked` since 1.8.0, see
"Virus scan"). With `mode` the server fills in what is missing: recipients (reply:
Reply-To or the sender; reply all: also To and Cc, never the person's own addresses), `Re:` / `Fwd:` and the quote; a
forward without `attachments` takes the mail's attachments (a client that sends them as `{ messageId, attachmentId }`
gets exactly those). The account's **signature is the clients'**: they put it on top (`Account.signature`); the server
never adds it. An answer always goes out of the account the mail came to.
Too large for the provider (GMX / WEB.DE 20 MB, others 25 MB): files from Drive become links (14 days, warning
`too_large`), files from the device or a mail → 413 `too_large`. A refused attachment is not added (the draft keeps
its attachments).
**Microsoft accounts** send through Graph. On GateControl ≥ 1.217.0 every file goes along like on IMAP accounts
(the host streams the plugin's media file to Graph — the plugin never holds the bytes; the size limit 25 MB, Drive copies
become links only above it). A forward of the same Microsoft mail is Graph's own forward: it carries the original's
attachments itself, the ones the person took out of the draft are deleted from it. On 1.216.0 (no `bodyMedia`): files
from Drive go as links (warning), files from the device or another account's mail → warning, and `send` answers 409
`attachments_unsupported`.

### AI

| | |
|---|---|
| `GET ai/<messageId>` | `AiResult` \| `{ status: 'none' }` |
| `POST ai/<messageId>` | `{ again? }` → `AiResult` — a result that is there is answered as it is (no new request; the apps ask on opening a mail), `again: true` asks anew; runs for the same mail at once share one request; at most 60 runs a person and hour (429) — 409 `ai_off` (administrator, account, business accounts blocked) / `ai_unavailable`, 429 `rate_limited` |
| `POST ai/<messageId>/todo/<index>` | `{ action: 'family_calendar' }` → `{ where }` (Familie's `calendar_add` for the person; 409 `familie_unavailable`) |
| `POST ai/<messageId>/todo/<index>` | `{ action: 'done' \| 'open' }` → `{ todo }` (since 1.11.0) — ticked off or open again (table `todo_done`; the same as in „Notizen & Aufgaben“) |

`AiResult` = `{ status: 'done', summary | null (mail < 600 characters), todos: [{ kind:
'question'|'deadline'|'event'|'amount'|'task', text, date?, time?, amount?, currency?, key, done }], replies: [{ label, text }] }`
(`key`, `done` since 1.11.0: a short hash of kind and text — a new run with the same to-do keeps the tick). The
text of the mail goes to the AI; its pictures only for a mail without text and only while GateControl lets pictures
go to the AI.

### Drive

| | |
|---|---|
| `POST messages/<id>/attachments/<aid>/drive/suggest` | `{ suggestion, duplicate }` (Drive's `suggest_folder`) |
| `POST messages/<id>/attachments/<aid>/drive/save` | `{ folderId?, name?, remember? }` → `{ savedTo: { nodeId, where } }` — without `folderId` the suggestion; the file shows "Aus Mail von …" with a jump back; `remember`: "Immer für diesen Absender" |
| `POST messages/<id>/drive/save-all` | `{ saved: [{ attachmentId, savedTo }], failed: [{ attachmentId, code }] }` |
| `GET filing` | `{ items: [{ id, messageId, attachmentId, name, from, date, suggestion }] }` ("Zum Ablegen") |
| `POST filing/<id>/confirm` / `dismiss` | `{ folderId?, name? }` → `{ savedTo }` / `{ ok }` |
| `GET drive/areas`, `GET drive/browse?area=&folder=&dirs=1` | the pickers of the portal (Drive's `list_areas` / `browse`); the apps use Drive's own API |

`Suggestion` = `{ folderId, areaId, path, where, name, confidence, reason: 'rule'|'learned'|'ai'|'kind' }`. Accounts with
`attachments: 'auto'` (and the administrator's `ai.autoFile`) file new attachments on their own when the reason is
`rule` / `learned` or the confidence ≥ 0.9, else they wait in "Zum Ablegen"; never duplicates, inline pictures < 30 KB
or invitations (`.ics`). With `suggest` the suggestion is ready when the mail is opened. Every attachment is handed over
to Drive (`gc.media.handOver`) before Drive sees it.

### Calendars (since 1.2.0)

| | |
|---|---|
| `GET calendars` | `{ calendars: [Calendar], overlays: [Overlay], prefs: CalPrefs, consent: [{ accountId, missing }] }` — the first call makes „Privat“ (default) and „Firma“ (not with `calendar.business: 'exchange'` and a Microsoft 365 account) and „Meine Kontakte“ |
| `POST calendars` | `{ name, color? }` → `{ calendar }` (GateControl calendar, ≤ 20, else 403 `limit`) |
| `PATCH calendars/<id>` | `{ name?, color?, visible?, notify? }` → `{ calendar }` (an account's calendar: name / colour only in GateControl) |
| `DELETE calendars/<id>` | `{ ok }` — GateControl calendars but the last one, subscriptions; their events go |
| `PATCH overlays/<id>` | `{ visible?, color? }` → `{ overlay }` |
| `GET events/upcoming?days=&limit=` | the widget on the start page (1.4.0): `{ timeZone, today, items: [{ key, eventId, calendarId, overlayId, color, title, start, end, allDay, startDate?, endDate?, day, location, online, myResponse, tentative }], more }` — from now to the end of today + days − 1 (2, ≤ 7), ≤ limit (8, ≤ 20), visible calendars and overlays, without cancelled and declined ones |
| `POST calendars/subscribe` | `{ url, name?, color?, accountId? }` → `{ calendar }` — an iCal subscription (read only) |
| `PUT calendar/settings` | `{ defaultCalendarId?, view?, weekStart?, workWeek?, timeZone?, reminders?, defaultReminder?, allDayReminder? }` → `{ prefs }` |
| `GET events?from=&to=&calendars=` | `{ items: [Occurrence], overlays: [OverlayItem], pending: [calendarId] }` — ≤ 62 days (else 400 `invalid { field: 'to' }`), without `calendars` the visible ones |
| `GET events/<id>?occurrence=` | `Event` — since 1.3.0 with `series: { start, end, allDay, startDate?, endDate? } \| null`: the start and end of the series itself (its master; also when asked for one occurrence), `null` for a single event |
| `POST events` | `{ calendarId, title, allDay, start?, end?, startDate?, endDate?, timeZone?, location?, description?, online?: { create: 'teams' } \| { url }, reminders?, recurrence?: { freq, interval, byDay, byMonthDay, bySetPos, until, count } \| { rrule }, attendees?, busy?, private?, sendInvites?, fromAccountId? }` → `{ event, sent: { mail, internal } }` |
| `PATCH events/<id>` | the same fields + `{ scope: 'occurrence' \| 'series', occurrence?, etag?, sendInvites? }` → `{ event, sent }` (an old `etag` → 409 `conflict { current }`). Since 1.3.0 the times of `scope: 'series'` (without a new `recurrence`) are the series' new start and end, measured from `Event.series`: the shift (wall clock days and minutes in the series' zone) moves the rule's weekdays and days of the month, `UNTIL`, deleted occurrences and the exceptions (one at its original time moves along, one moved by hand keeps its time); earlier occurrences stay. The times of one of its occurrences sent back unchanged change nothing; a shift of a whole period of the rule or more, or one that would lose or add occurrences, → 400 `invalid { field: 'start', reason: 'series_shift' }` (nothing changed). Graph: the rule is moved, Exchange keeps the series |
| `DELETE events/<id>?scope=&occurrence=&notify=1&comment=` | `{ ok, sent }` |
| `POST events/<id>/respond` | `{ response: 'accepted' \| 'tentative' \| 'declined', comment?, occurrence?, proposeStart?, proposeEnd?, send? }` → `{ event }` |
| `GET invitations?state=open` | `{ items: [Invitation] }` |
| `GET invitations/<id>` | `Invitation` |
| `POST invitations/<id>/respond` | `{ response, comment?, calendarId?, proposeStart?, proposeEnd? }` → `{ invitation, event }` (sent first; failing → 409 `send_failed`, nothing stored) |
| `POST invitations/<id>/apply` | `{ invitation, event }` — COUNTER: the proposal taken over (a REQUEST to all), CANCEL: out of the calendar |
| `POST invitations/<id>/dismiss` | `{ decline? }` → `{ ok }` (a COUNTER declined: DECLINECOUNTER) |
| `POST ai/<id>/todo/<i>` | `{ action: 'calendar', calendarId? }` → `{ where, eventId }` (into the own calendar; `family_calendar` stays) |

The shapes (`Calendar`, `Overlay`, `CalPrefs`, `Occurrence`, `OverlayItem`, `Event`, `Recurrence`, `Invitation`) are those
of the contract of Phase 2: times in ms (UTC), zones as IANA names, all-day with `startDate` / `endDate` (`YYYY-MM-DD`,
`endDate` inclusive), an occurrence's key `occurrence` = the ms of its original start (all-day: its date), `key =
"<eventId>:<occurrence>"` (single events `"<eventId>"`). `Summary.invite` (`'request'|'cancel'|'reply'|'counter'|null`)
and `Message.invite` (`Invitation | null`) mark invitations in mail. Overlays: `familie` (Familie ≥ 1.16.0
`calendar_range`), `alltag:<subId>` (Alltag ≥ 1.4.0 `calendar_list` / `calendar_query`), `birthdays` (the person's
contacts) — read per person and month, kept 10 minutes. `CalPrefs.allDayReminder` (the reminder of new all-day events)
counts minutes before midnight of the event's day in the person's zone, like a VALARM `TRIGGER` on an all-day `DTSTART`:
the default 360 is 18:00 the day before (before 1.3.1: 1080, that is 06:00 the day before).

### Contacts (since 1.2.0)

| | |
|---|---|
| `GET addressbooks` | `{ items: [Addressbook], groups: [Group], prefs: CardPrefs }` |
| `PATCH addressbooks/<id>` | `{ visible?, name? }` → `{ addressbook }` |
| `PUT cards/settings` | `{ sort?, show?, defaultAddressbookId?, birthdays? }` → `{ prefs }` |
| `GET cards?q=&book=&group=&cursor=&limit=&since=` | `{ items: [CardSummary], next, version, deleted? }` — linked cards once (`linked`); `q` in names, company, addresses, numbers (digits); `since` (a `version`): changes and `deleted` ids. Since 1.4.0 `CardSummary` + `{ favorite, mainPhone, conflicts (n), masterId, sources: [{ addressbookId, source, accountId }] }`, `phone` = the main number |
| `GET cards/<id>` · `POST cards` · `PATCH cards/<id>` (`etag`; 409 `conflict { current }` / `read_only`) · `DELETE cards/<id>?linked=keep\|delete` | `Card` / `{ card, writeBack }` / `{ ok }` — since 1.4.0 `Card` + `{ favorite, mainPhone, mainPhoneChosen, masterId, conflicts, sources }`; `PATCH` also `{ favorite?, mainPhone? }` (GateControl only). A GC contact shows its own fields; a value a `PATCH` removes stays away from its linked cards, a value taken over from one goes back to exactly that card (`writeBack`). Before the person's run after the update (and for a link of 1.3 with an account card as the main one) the view joins the linked cards in, without the values a `PATCH` left out (1.3.6) |
| `GET/PUT/DELETE cards/<id>/photo` | `{ mime, size, data }` / `{ mime: 'image/jpeg' \| 'image/png', data }` (≤ 256 KB) → `{ card }` |
| `GET cards/lookup?email=` | `{ card, person: { userId, name } \| null, recent: { name, sent, received, lastAt } \| null }` |
| `GET cards/<id>/activity` | `{ mails: [Summary] (≤ 5), events: [Occurrence] (≤ 5) }` |
| `GET cards/draft?messageId=&email=` | `{ draft, existing }` — „Als Kontakt speichern“: name and address of the mail, phone, company and position from the signature (rules; with the AI when allowed); nothing is stored |
| `GET cards/duplicates?details=1` | `{ items: [{ key, reason: 'email' \| 'phone' \| 'name', certain, cards, details?: [{ card, source }], preview? }] }` — the uncertain ones first |
| `POST cards/merge` | `{ ids (2…10), primaryId?, pick? }` → `{ card, mergeId }` — since 1.4.0 always one GC contact: account cards linked (nothing deleted at a provider), other GC cards go up in it |
| `POST cards/merge/preview` · `POST cards/merge/auto` | `{ ids }` → `{ preview }` („So wird der Kontakt“) · the certain ones now → `{ merged, open, items: [Merge] }` (1.4.0) |
| `GET cards/merges` · `POST cards/merges/<id>/undo` · `POST cards/<id>/unmerge` | the protocol `{ items: [Merge] }`; undo / loosen links `{ ids?, keepMaster? }` → `{ card \| null, unlinked, restored }` (1.4.0) |
| `GET cards/conflicts` · `POST cards/<id>/conflicts/<cid>/accept` · `…/dismiss` | `{ items: [{ card, conflicts }] }`; take over `{ mode?: 'replace' \| 'add' }` / dismiss → `{ card }` (1.4.0) |
| `GET cards/favorites` · `PUT cards/favorites` | `{ items: [{ id, name, photo, photoEtag, phone, email }] }`; `{ ids }` sets the order (≤ 50; 1.4.0) |
| `POST cards/duplicates/ignore` | `{ ids }` → `{ ok }` |
| `POST cards/import` | `{ addressbookId?, vcf (≤ 5 MB) }` → `{ imported, updated, skipped }` (e.g. Google Kontakte › Exportieren › vCard) |
| `GET cards/export?book=&group=` | `{ name: 'kontakte.vcf', mime: 'text/vcard', data }` (vCard 4.0) |
| `POST groups` · `PATCH groups/<id>` · `DELETE groups/<id>` · `GET groups/<id>` · `POST groups/<id>/members` | GateControl's own distribution lists (≤ 200, ≤ 500 members), across sources: `{ add: [{ contactId } \| { email, name? }], remove: [memberId] }` |
| `GET contacts?q=` | as before `{ items: [{ name, email, source }] }` (≤ 10), since 1.2.0 own contacts first (`source: 'contact'`, `contactId`, `photo`), then groups (`source: 'group'`, `email: null`, `groupId`, `members` ≤ 50), GateControl people, recent addresses |

### Free/busy, shared calendars and resources (since 1.9.0)

For the apps: feature flags in `GET me` `features` — `freeBusy` (the planner), `calendarSharing` (sharing, „Mit mir
geteilt“), `resources` („Ressource buchen“, resources as attendees, „Meine Buchungen“), `bookingRequests` (the person
approves: „Buchungsanfragen“). Without a flag: no button, no area. All paths need Mail's place like the rest
(`no_seat`, `not_licensed`) and the calendar (`feature_off { feature: 'calendar' }`); rights are checked on the server.
The compact contract for the app helpers: Phase 3 contract (`mail-phase3-apps-contract.md`).

| | |
|---|---|
| `POST freebusy` | `{ from, to (≤ 31 days), attendees: [email] (≤ 50), resources?: [id] }` → `{ from, to, items: [Row] }` — the asker first (`kind: 'self'`) |
| `POST freebusy/suggest` | `{ duration (5…1440 min), from?, to? (≤ 14 days, default 7), attendees, resources?, limit? (1…10, 4) }` → `{ items: [{ start, end }], unknown: [key], workHours, timeZone }` — slots in the asker's working hours (their zone) where the asker, every known person and resource is free (tentative counts as taken), not overlapping |
| `PUT calendar/settings` | also `{ freeBusy?: bool, workHours?: { days: [1…7], from: 'HH:MM', to: 'HH:MM' } }` — `CalPrefs` has both (default `true`, Mon–Fri 08:00–18:00); `to` may be `24:00`. Set in the portal's calendar settings (since 1.10.0) and in the apps' Mail settings |
| `GET calendars` | also `shared: [SharedCalendar]`; `Calendar.sharedBy: { email } \| null` (an account calendar of another Microsoft 365 mailbox) |
| `GET calendars/<id>/shares` | `{ items: [Share], freeBusy }` — own GateControl calendars only (an account's: 409 `not_supported { what: 'share' }`) |
| `POST calendars/<id>/shares` | `{ type: 'user' \| 'group', id, level: 'freebusy' \| 'read' \| 'write' }` → `{ share }` (again for the same principal: the new level; ≤ 50; not to oneself) |
| `PATCH calendars/<id>/shares/<shareId>` · `DELETE …` | `{ level }` → `{ share }` · `{ ok }` |
| `GET shared` | `{ items: [SharedCalendar], accounts: [{ calendarId, accountId, name, color, owner: { email }, writable, visible }] }` |
| `PATCH shared/<calendarId>` | `{ visible?, color? }` → `{ item }` — „Anzeigen“ (the first time: the owner reads „hat angenommen“) |
| `GET principals?q=` | `{ items: [{ type: 'user', id, name, initials, color } \| { type: 'group', id, name, sub, members }] }` — people who may use Mail and groups by name (`q` ≥ 2, ≤ 20; never addresses) |
| `GET events` · `GET events/<id>` · `POST`/`PATCH`/`DELETE events` | shared calendars too: items with `shared: level`; free/busy and private events only „Gebucht“/„Vorläufig“ with `eventId: null`; `read` opens without description and attendees; `write` writes as the owner (no attendees: 409 `not_supported { what: 'shared_attendees' }`; `read` → 409 `read_only`) |
| `GET resources?from=&to=&kind=` | `{ items: [Resource + busy?: [{ start, end, status: 'busy' \| 'pending', mine }]], kinds }` — only what the person may book; `from`/`to` ≤ 31 days |
| `POST resources/<id>/book` | `{ title?, allDay?, start?, end?, startDate?, endDate?, timeZone?, calendarId? (a GateControl calendar), note? }` → `{ event, sent, bookings: [Booking] }` — an own event with the resource as attendee |
| `POST events` / `PATCH events/<id>` | attendees may hold resources (`{ email: Resource.address, role: 'resource' }`, GateControl calendars, no series) → also `bookings: [Booking]`; a new time asks again, a removed resource is called off |
| `GET bookings?state=open\|done\|mine` | `{ items: [Booking], counts: { open } }` — `open`: requests the person decides on, `done`: decided / called off in 60 days, `mine`: own bookings |
| `GET bookings/<id>` · `POST bookings/<id>/decide` · `DELETE bookings/<id>` | `Booking` (booker or approver) · `{ decision: 'approve' \| 'decline', comment?, override? }` → `{ booking }` · `{ ok }` (the booker; the resource leaves the event) |

`Row` = `{ key, kind: 'self'|'person'|'microsoft'|'resource'|'external', email | null, resourceId | null, userId | null, name,
state: 'ok'|'unknown', blocks: [{ start, end, status: 'busy'|'tentative' }] }` — never titles; private events are
`busy`; a person who switched free/busy off is `unknown` unless they shared a calendar with the asker; `microsoft`:
colleagues of the asker's Microsoft 365 account (same domain) by Graph `getSchedule` (`Calendars.ReadWrite`, already
asked since 1.2.0) — without the right or when Graph refuses `unknown`, never an error; anyone else `external`/`unknown`.
`SharedCalendar` = `{ id, name, color, owner: { userId, name }, level, via: 'user'|'group', group, visible, accepted, writable }`.
`Share` = `{ id, type, principalId, name, level, state: 'accepted'|'pending'|'group', members, createdAt }`.
`Resource` = `{ id, name, kind: 'room'|'vehicle'|'device'|'other', location, seats, equipment, color, approval:
'auto'|'approval', approvers: [label], rules: { maxMinutes, horizonDays, hours: { days, from, to } | null }, timeZone,
address }`. `Booking` = `{ id, resourceId, resource: { id, name, kind, color, location }, title, start, end, allDay,
startDate?, endDate?, state: 'pending'|'confirmed'|'declined'|'cancelled', booker: { userId, name }, eventId (own only),
note, violations: [{ rule: 'max_duration'|'horizon'|'hours', limit?, days?, from?, to? }], conflicts: [{ start, end }],
decidedBy, decidedAt, override, comment, createdAt, updatedAt, canDecide, day: [{ start, end, status }] }`. In the booker's
event the resource is an attendee (`role: 'resource'`) whose `response` follows the booking (`accepted` / `needs_action`
/ `declined`).

### Push and live events

* Topic `mail`: title = sender, text = subject, data `{ mail: { messageId, accountId } }` — per the account's `push`
  (`relevant`: mail of the tab Relevant); more new mail of a person in one run → one push "3 neue Mails" (data of the
  newest). Topic `mail_failed`: data `{ mail: { outboxId } }`.
* Live event `mail` `{ kind: 'changed', accountId, folderId }` — load the lists again. Since 1.1.2 also with `messageId`
  (the body the answer did not wait for is there — load the open mail again; with `attachmentId`: that attachment) or
  `threadId`; a long sync sends it while it goes on (at most every 5 s per folder).
* Since 1.2.0 topic `calendar_reminder`: title = the event, text „14:00–15:00 · Raum 1“ / „Morgen, ganztägig“, data
  `{ calendar: { eventId, occurrence } }` (`facts` with the place); several in one minute: „3 Termine um 9:00“. Topic
  `calendar_invite` (internal invitations): title = the organizer, text „Einladung: <Titel>, <Zeit>“, data
  `{ calendar: { invitationId } }`.
* Live event `calendar` `{ kind: 'changed', calendarId, accountId, from?, to? }` | `{ kind: 'calendars' }` |
  `{ kind: 'invitation', invitationId, messageId }` and `contacts` `{ kind: 'changed', addressbookId, contactIds? }` |
  `{ kind: 'addressbooks' }` | `{ kind: 'groups' }`; a mail with a new invitation card: `mail` with its `messageId`.
  Since 1.4.0 also `contacts` `{ kind: 'merged', masterId, contactIds, auto }` | `{ kind: 'conflicts', contactIds }` |
  `{ kind: 'favorites' }`.
* Since 1.9.0 topics `resource_request` (to everybody who may approve, not the booker: title „Buchungsanfrage:
  <Ressource>“, text „<Name> · <Titel>, <Zeit>“, data `{ resources: { bookingId, resourceId } }`, collapse `res:<id>`),
  `resource_booking` (to the booker: „<Ressource> zugesagt“ / „abgesagt“ / „Buchung von <Ressource> entfällt“, data
  `{ resources: { bookingId, resourceId }, calendar: { eventId, occurrence: null } }`) and `calendar_share` (a person a
  calendar was shared with: data `{ calendar: { sharedCalendarId } }`). `resource_request` and `resource_booking` are
  declared `"email": true`: GateControl ≥ 1.225.0 also mails them to the people they reach (its SMTP server, their account
  address, each person can switch it off); Mail itself never sends a mail in the booker's name. A request that breaks
  rules names them in a second line („Nicht eingehalten: …“). Live event `resources` `{ kind: 'request', bookingId, resourceId,
  state }` (approvers) | `{ kind: 'booking', bookingId, resourceId, state }` (booker) | `{ kind: 'resources' }` (the list
  changed); `calendar` `{ kind: 'shares', calendarId }` (recipients and owner) and `{ kind: 'changed', calendarId, shared:
  true }` to the recipients of a shared calendar.

### Virus scan (since 1.8.0)

GateControl checks every attachment it stores for Mail right after storing it (the GateControl version after 1.222.0 —
Einstellungen › Sicherheit › Virenscan, source "Mail": `gc.mail`'s attachments and downloads, Microsoft's through
`gc.media.fetch`, the files of drafts; the sender travels along for the quarantine list; contract: GateControl's
`docs/feature-malware-scan-contract.md`). Mail reads the result where the host gives one and changes nothing with an
older GateControl; the minimum stays 1.219.0. `GET me` `features` lists `'scan'`.

* **Attachments** carry `scan { state, blocked, finding }` once their copy was checked (`state` `pending` | `clean` |
  `infected` | `unscannable` | `unchecked`); an attachment GateControl deleted at once (the administrator's action
  "Sofort löschen" — `mediaError: 'ERR_MEDIA_INFECTED'` of a parsed mail, `ERR_MEDIA_INFECTED` of a download) is `{ state:
  'infected', blocked: true, finding, removed: true }` — „Anhang entfernt (Schadsoftware)“, never loaded again (410
  `attachment_removed`). **`blocked` decides:** `GET messages/<id>/attachments/<aid>` and `GET cid/…` answer 423
  `quarantined` (malware, „Gesperrt – Schadsoftware (<finding>)“), `scan_pending` (still being checked — again later) or
  `scan_blocked` (not checkable); "In Drive ablegen", "Alle in Drive", the automatic filing and "Zum Ablegen" (also
  Drive's `tofile_count`) leave such attachments out (423 with the code when asked for one); the AI never gets them.
  `infected` with `blocked: false` (the administrator only marks): usable, the clients warn before opening.
* **Writing:** a forward takes the mail's attachments as before — a held-back one is flagged (`attachments[].scan`) and the
  draft warns (`warnings` kind `attachment_blocked`); `POST drafts/<id>/send` answers 409 `attachment_blocked {
  attachmentId, name }` until it is removed (`PUT drafts/<id>` without it). The outbox checks again when it sends: a file
  still being checked waits (like `storage_unavailable`), one blocked meanwhile fails the entry (`error:
  'attachment_blocked'`, push `mail_failed`). A file of the device GateControl quarantined is refused when it is added
  (422 `infected`); a Drive file Drive refuses passes Drive's code (`quarantined`, …).
* **Later results** (the nightly re-check with new signatures, an administrator releases or deletes the copy — the hook
  `mediaScanned`) change the attachment (a deleted copy: removed) and the draft file; the live event `mail` { kind:
  'changed', messageId, attachmentId } (a draft: `draftId`) tells the person.
* **Portal:** chips on the attachments — „Gesperrt – Schadsoftware (<finding>)“, „Anhang entfernt (Schadsoftware)“,
  „Wird geprüft …“, „Gesperrt – nicht prüfbar“, „Warnung – Schadsoftware (<finding>)“ and quietly „Nicht prüfbar“; a
  held-back attachment has no download or Drive buttons, a marked one asks before it downloads; the draft shows the chip
  and the warning, sending says „Ein Anhang ist gesperrt (Schadsoftware) – entferne ihn, um die Mail zu senden.“

### Service for other plugins

`new_draft` `{ files: [{ mediaId, name? }], subject? }` → `{ ok, draftId }` — files the caller handed over first
(Drive: "Per Mail senden"); a draft of the person's first account.

Since 1.6.0 (`tofile_count` since 1.7.0) for Drive only (`server/services.js`; another caller → `forbidden`), always for the person of the call
(GateControl's `user` must be `userId`, else `forbidden`):

* `calendar_list` `{ userId, lang? }` → `{ ok: true, calendars: [{ id, name, color, writable: true, account: { id, label,
  kind, email } }] }` — the calendars the person sees and can write to (no read-only calendars, no iCal subscriptions).
  `account` of an own GateControl calendar: `{ id: null, label: 'GateControl', kind: 'local', email: null }`; of an
  account's calendar: `label` the provider ("Outlook.com", "Microsoft 365", "GMX", …; another IMAP account: its domain),
  `kind` the provider id. Someone who cannot use Mail (not allowed, no valid licence, no place — nothing is taken from the
  licence here —, calendars off) has none.
* `calendar_add` `{ userId, calendarId, title (1–80), startsAt: 'YYYY-MM-DD', allDay: true, note? (≤ 500), key?, lang? }`
  → `{ ok: true, eventId }` — an all-day event written like `POST events` (Graph, CalDAV, GateControl), with the
  all-day reminder of the person's calendar settings (`allDayReminder`); the note is the event's description. `key`
  (`[A-Za-z0-9:._-]`, ≤ 120) makes it idempotent: the same key of the same person and calendar answers the event made
  before while it is there (table `service_keys`). Refusals `{ ok: false, code }`: `invalid`, `not_found` (no such
  calendar of the person, or one they cannot write to), `unavailable` with `reason` (`feature_off`, `not_allowed`,
  `not_licensed`, `no_seat`, `auth_failed`, `consent_required`, `unreachable`, …).
* Since 1.15.0, for Notizen & Aufgaben (a task with a time as an event; callers `gatecontrol-notizen`, `calendar_add` also
  Drive as before; 3600 calls an hour each):
  * 1.18.0, for Notizen & Aufgaben ≥ 1.9.0 („Termin“ in its quick entry; no new service, no new permission):
    `calendar_list` answers that caller every calendar the person sees with `kind` (own | shared | family | subscribed |
    tasks), `key`, `isDefault`, `area`, plus `defaultId`, `reminders: { timed, allDay }`, `timeZone` (no addresses;
    `{ calendars: [], reason }` for a person without the calendars); `calendar_add` takes for it no `calendarId` (the
    default calendar), `endsAt`, `location`, `reminder` in minutes, `recurrence`, `items: true` (→ `{ eventId,
    calendarId, items, replayed? }`); `calendar_update` also `location`, `allDay` + `startsAt` / `endsAt`, `reminder`,
    `recurrence`, and with `calendar_delete` `keyKind: 'event'` (only events made with a key `event:…`, never the entry of
    a task). The events themselves go to the hub as items of the source (`server/notizen.js`,
    `docs/notes-sources-contract.md` § 6b) once the hub asks for them (`todo_items { accepts: ['calendar'] }`).
    Items of events several people see carry the person in their id (`sh:<person>:<eventId>…` for a shared GateControl
    calendar, `ov:<person>:…` for the family calendar). The portal tab opens `?open=event/<id>[/<occurrence>]`,
    `?open=calendar/<date>` and `?open=event/new&title&date&time&loc&cal&rem&rep` (the new event's form, filled in —
    „Mehr Angaben …“ of the hub's quick entry; `ui/pimlogic.js` `newEventArgs`).
    Details: the head of `server/services.js`, CHANGELOG „1.18.0“.
  * `calendar_tasks` `{ userId, lang? }` → `{ ok: true, calendar: { id, name, color, created } }` — the person's calendar
    „Aufgaben“ (`calendars.role = 'tasks'`, `role` of the Calendar in the API), made on the first call. Always a
    GateControl calendar of Mail, never one of an account: every person has one without an account, it does not depend
    on a provider's reach, limits or consent, and no provider adds a reminder of its own to the event. Deleted by the
    person, the next call makes a new one. Refusals: `forbidden`, `unavailable { reason }`.
  * `calendar_add` with a time: `{ userId, calendarId, title (1–255 for Notizen), allDay: false, start, end (ms, end ≥
    start, ≤ 7 days), reminder?: false, busy?: 'busy' | 'free', note?, key?, lang? }` — `reminder: false` writes the event
    without any reminder (else the calendar's default as before).
  * `calendar_update` `{ userId, eventId, title?, start?, end?, note?, busy?, lang? }` → `{ ok: true, eventId }` — only an
    event the caller made with a `key` for that person (`service_keys`); `not_found` otherwise, also when the person
    deleted it in the calendar meanwhile (the caller adds it anew).
  * `calendar_delete` `{ userId, eventId }` → `{ ok: true, removed }` — the same rule; an event that is gone: `removed: false`.
  A key goes with its event (SQLite gives the number of a deleted event to the next one).
* `contacts_phones` `{ userId, q?, cursor?, limit?, ids? }` → `{ ok: true, items: [{ id, name, phones: [{ key, kind,
  value, e164, landline }] }], next }` (since 1.16.0; caller `gatecontrol-messenger` only, 3600 calls an hour) — read
  only: the person's own contacts with at least one phone number, as „Kontakte“ lists them (linked ones under their main
  contact, visible address books, the same order). `kind` `mobile` | `work` | `home` | `other` (fax left out), `key` the
  kind, the second of a kind `<kind>-2` …; `e164` with `+` and the country code (a national 0 → +49), `null` when it
  cannot be read; `landline` by the prefix (+49 not 15x–17x, +43 not 6xx, +41 not 75x–79x), `null` unknown; mobile
  numbers first, landlines last. `q` searches name, company and digits; `limit` ≤ 100 (default 50), a page stays within
  the 16 KB of an answer, `next` continues; `ids` (≤ 50) answers just those. Refusals: `forbidden`, `invalid`,
  `unavailable { reason }` (`feature_off`, `not_allowed`, `not_licensed`, `no_seat`).
* `tofile_count` `{ userId }` → `{ ok: true, count, hint }` (since 1.7.0) — the attachments of "Zum Ablegen" (`GET
  filing`) of the person and the folder Drive suggested for the newest one (`where` of its suggestion, e.g. "Familie ›
  Versicherungen"; `null` without). Drive's overview (Drive ≥ 1.18.0) shows it under "Zu erledigen". Refusals:
  `forbidden`, `unavailable` with `reason` (`not_allowed`, `not_licensed`, `no_seat` — nothing is taken from the licence).

### Microsoft To Do for „Notizen & Aufgaben“ (since 1.12.0)

Callers: `gatecontrol-notizen` only (else `forbidden`), `maxPerHour: 600` each, with the person as `userId`:

* `ms_accounts` `{}` → `{ ok, accounts: [{ id, email, label, kind: 'personal'|'business', tasks }] }` — the person's
  Microsoft accounts (not signed out); `tasks`: `Tasks.ReadWrite` is granted (`accounts.ms_scopes`).
* `ms_tasks_consent` `{ accountId }` → `{ ok, deviceId, userCode, verificationUri, expiresIn, interval }` — a device-code
  sign-in of that account with Mail's scopes **plus** `Tasks.ReadWrite` (incremental consent; mail goes on meanwhile);
  `{ accountId, deviceId }` → `{ ok, status: 'pending'|'done'|'expired'|'denied', tasks }` (one poll, at most every
  `interval` seconds like `GET accounts/microsoft/device/<id>`).
* `ms_tasks_token` `{ accountId }` → `{ ok, token, expiresAt, email }` — an access token asked from the account's refresh
  token with the single scope `offline_access https://graph.microsoft.com/Tasks.ReadWrite` (`microsoft.tasksToken`),
  cached until two minutes before it ends; Mail's own mail token never leaves Mail. A refresh token Microsoft rotates is
  kept; Mail's own renewal and this one never run at once (`locked`). Codes `consent_required`, `not_found`,
  `unavailable { reason: auth_failed | unreachable | not_allowed | not_licensed | no_seat }`.

A sign-in anew of an account that had `Tasks.ReadWrite` asks for it again (it stays granted). An own app registration
needs the delegated permission `Tasks.ReadWrite` too (admin page, „Eigene Registrierung braucht“).

### „Notizen & Aufgaben“ (since 1.11.0)

Mail is a source of the plugin „Notizen & Aufgaben“ (`gatecontrol-notizen`, contract v1; `server/notizen.js`,
`server/todohub.js`). Callers: `gatecontrol-notizen` only (else `forbidden`), 600 calls per hour each:

* `todo_items` `{ v: 1, cursor?, limit? (1…100) }` → `{ ok, items: [Item], cursor | null, now }` — the person's items, by
  id, ≤ 16 KB; nothing for someone who cannot use Mail (not allowed, no licence, no place).
* `todo_complete` `{ v: 1, id, done }` → `{ ok, item }` — a to-do: like `POST ai/<id>/todo/<i> { action: 'done' | 'open' }`;
  a flagged mail: like `POST messages/flags { flagged: false }` (on the server too) — undone flags it again (kept a day
  as done for that). Refusals `not_found`, `forbidden`, `read_only`, `invalid`.

Items: `todo:<messageId>:<key>` (`kind: 'task'`, `title` the to-do, `subtitle` „Zu tun aus „<subject>““, `due` its date —
with the time in the person's time zone —, `meta.type` its kind, `meta.amount` for an amount) — since 1.19.0 only the
to-dos the person took over in the mail (`POST ai/<id>/todo/<i> { action: 'task' | 'untask' }`, table `todo_taken`;
the AI's to-dos are suggestions, `GET ai/<id>` names `taken` per to-do, feature `todoTasks` while the hub is there;
advertising and newsletters give none); those made automatically before 1.19.0 stay 30 days after the AI read the
mail (`todo_taken.auto = 1`; since 1.19.1 not those from advertising — removed once on start, `dropPromo`) — and `flag:<messageId>` (a flagged mail: the subject, the sender, `important: true`, `meta.flagged:
true`; the newest 200 per person) — never from the trash or junk. `users` = the account's owner, `area: 'work'` for an
account of kind business, `group` = `account:<id>` (its name or address), `open.route` = `message/<id>`. Changes go to
the hub with `gatecontrol-notizen:todo_changed` (only the difference to what it got, table `todo_sent`; at most once a
minute in the background, 5 s after a change through `messages/…` or `ai/…`). Without the hub nothing is called.

## Licence and people

Like Drive (same codes and words): the signed plugin token carries `tier` (`family` | `business` | `combo`) and
`seats { included, family, business }` (`gc.license.info`). A person the administrator allows gets a **place** of their
kind the first time they use Mail, while the licence has room — the only kind of the licence, on `combo` `family` for a
member of a family group (GateControl groups), `business` otherwise. `family` counts against the family people,
`business` against the business people, `combo` shares the included ones (`seats.total`). Without a place `GET me`
answers `seat: null` and everything else `403 no_seat` (the portal shows the note "Mail ist für dich noch nicht
freigeschaltet"); without a valid licence `403 not_licensed`, and nothing is synced or sent. People with a place keep
working when the licence gets smaller (the settings page says "überschritten"). A licence without `tier` (lifetime, plan)
counts nobody. Seats of people no longer allowed or whose GateControl account is gone do not count.

## Portal

The tab „Mail“ of the portal (`ui/portal.js`, since 1.3.0 with `ui/calendar.js`, `ui/contacts.js` and the plain logic
`ui/pimlogic.js`): the menu with its foot (the settings on the left, Kontakte and Kalender on the right — only with
`features.contacts` / `features.calendar`; an account is added in the settings), the mail as before, the invitation card
of a mail; **Kalender** with the calendars grouped (GateControl, each account, shown alongside), Tag / Woche / Monat /
Liste, looking at, answering, editing (a PATCH sends only what changed; series: this one or all) and deleting events;
**Kontakte** with search, letters, groups, a contact, editing with the etag, duplicates, vCard import and export. A
Microsoft account with `missingScopes` gets the band „Kalender und Kontakte freigeben“ — „Neu anmelden“ by device code.

Since 1.9.0 (`ui/planner.js`, mockups Planer, Ressource, Anfragen, Teilen): the event form shows „Frei/Gebucht“ for
the day of the event (a bar per person and resource, the chosen time framed, who cannot then) with „Vorschläge, bei denen
alle können“ and „Ressource hinzufügen“; the calendar's head has „Ressource buchen“ (kinds, the day as a bar per
resource, „Buchen“ or „Anfrage an … senden“) and „Anfragen · n“ for approvers (open, done, own bookings; Freigeben,
Ablehnen, „Trotzdem freigeben“ when a rule is broken) or „Meine Buchungen“; an own GateControl calendar's menu has
„Teilen“ (a person by name, a group with GateControl's picker, the level, the list with its state, „Frei/Gebucht für alle
in GateControl“, „Mit mir geteilt“); the menu lists „Mit mir geteilt“. The mail settings have the switch for free/busy.

Since 1.13.0 (mockup „Mehrfachauswahl“, frame 6) every row of the list has a box (`role="checkbox"`); Shift-click
selects a range, Ctrl / Cmd-click on a row adds it while a selection is open, Escape clears it. The bar above the list
shows „n ausgewählt“, „Alle N auswählen“ (`GET messages/ids` for N; then `all: true` with the list's range and `except`)
and Archivieren, Löschen, Verschieben, Kopieren (`features.copy`), Gelesen / Ungelesen, Markieren, Spam, „Auswahl
aufheben“; with conversations on the calls carry `threads: true`. Verschieben / Kopieren open the folder picker (a
switch between both, a search, „Zuletzt“ — the last four folders, kept in this browser —, the account's folders as a
tree, „hier“ for the folder the mails are in; mails of several accounts: a note instead). A change shows the snackbar
with „Rückgängig“ (`messages/undo`, 8 s). Löschen asks while `settings.confirmDelete` is on („Nicht mehr fragen“ turns
it off) and always in the trash („Endgültig löschen“). The reading pane's archive and delete use the same, and it has
„Verschieben“. The mail settings have „Wischen / Schnellaktionen“ (left, right: the seven actions) and „Vor dem Löschen
fragen“. Only the answer of the newest list request is shown.

Since 1.3.4 the folders of an account are a tree (`ui/foldertree.js`, by `parentId`): the folders with a role on top as
before, then the others by name, children below their parent (indented up to level 4) and closed by default. The arrow
opens or closes a folder's children (the menu stays, the choice holds for the session), the name opens the folder; the
folders above the folder shown open on their own. A closed parent shows the unread mail below it, quietly. The account
row stands for the inbox, so the inbox's children are on top; a parent the answer does not hold leaves its children on top.

## Storage places (Speicherorte, since 1.5.0)

Mail uses GateControl's own storage places only (plugin.json `media.areas`, GateControl's docs/plugins.md "Media areas"
and docs/storage-targets.md) — no storage dialogs or files of its own (`server/storage.js`):

* **The area `attachments`** („Anhänge“, created on first use with `gc.media.areas.ensure`): the copies of received
  attachments. The administrator chooses its place in GateControl — Einstellungen › Plugins › Mail › Übersicht ›
  Speicherorte: this server or a storage target (a NAS over SMB or WebDAV, S3, OneDrive, Google Drive — set up under
  Einstellungen › Plugins › Speicher, `/settings/plugins/storage`), its form and quota; GateControl moves the files in the
  background and keeps a cache of them here. The install / update dialog shows the row „Speicherorte“. Mail's files have
  no path: on a NAS in the form „Lesbare Dateien“ they lie below `gatecontrol-mail/attachments/.gcdrive/files/` without their names
  (GateControl takes no changes from there; a file deleted there is gone and comes from the provider again when opened);
  „Verschlüsselte Blöcke“ keeps them encrypted on the NAS too — the better choice for other people's mail.
* **On this server** (no area): mail, calendars, contacts with their photos, the search (the plugin's database,
  `storage`), account pictures, inline pictures of mails (cid), the files of drafts and the outbox (they go out while a
  NAS is down), the raw copy of a sent mail for „Gesendet“ (deleted right after).
* **Attachments of 1.4 and older** were claimed without an area — GateControl gives such files no area of its own, they
  stay on this server. Mail puts them into `attachments` once (`gc.media.claim(id, { area })`, 200 per background run,
  progress in the plugin's storage key `area_attachments`); then they move with the area.
* **Quota**: `quotaGB` / `limits.usedBytes` count the attachments wherever they lie (the person's share as before);
  the plugin's media quota (`quotaDefault` 500 GB, changed on the plugin's overview) and the area's quota are
  GateControl's. `maxBytes` stays 50 MB — GateControl loads at most that much of a mail.
* **No room** for a new file: every file arrives on this server first, so GateControl refuses one when this server is
  full (`server_full`, 507 on an upload) or a storage target fails and the files waiting for it fill the cache
  (`storage_unavailable`, 503). The sync goes on; the prefetch of attachments (`always`) pauses (5 minutes, 15 when
  full), then the mails that waited get theirs (5 per run); filing to Drive tries the mail again later; a person opening an attachment gets 409 `storage_unavailable`
  / `server_full` with `retryAfter` (409 — the apps take a 5xx of the API for "offline"); the area's own quota full →
  the copy goes again, 409 `server_full { reason: 'area_full' }`. An upload of a file for a draft gets GateControl's
  answer (the portal shows its text). Account pictures try again after their pause.
* **Outbox**: GateControl stores the copy for „Gesendet“ only after the SMTP server took the mail — refused then, the
  mail counts as sent (log `copy to sent failed`), never sent twice. A forwarded attachment kept only on a storage target
  that fails (`gc.media.areas.info` `state: 'unreachable'`, `gc.media.info` `stored: 'target'`) waits: 409
  `storage_unavailable`, again in 5 minutes (at most 3 tries like `busy`), the account's state stays as it is.
* **Admin page**: `GET admin/settings` answers `storage: { area, label, target: { kind, label }, state, bytes, count,
  form, paused? }` — the card „Speicher“ shows where the attachments lie and the way to GateControl's „Speicherorte“; it
  changes nothing.
* **Backup**: GateControl's backup of the plugin carries the area's metadata, never the bytes of its files; an
  attachment whose bytes are gone after a restore is loaded from the provider again when opened.

## Administration

Plugins › Mail › Einstellungen (the page `settings`, `ui.settingsPage`): who may use Mail (everybody, or people and
groups — `GC.pickPrincipals`), accounts per person (1…20), retention (1/3/6/12/24 months or all), attachments
(`on_demand` / `always`), quota per person (1…100 GB) with what is used in all and per person, where the attachments
lie (since 1.5.0, a note — see "Storage places"), AI (`bar`, `sort`,
`autoFile`, `blockBusiness`), Microsoft (`registration: 'default'|'custom'`, `customClientId`, the consent link
`https://login.microsoftonline.com/organizations/v2.0/adminconsent?client_id=<id>&scope=https://graph.microsoft.com/.default`).
The card **Personen und Lizenz** (since 1.1.0): tier, "x von y Personen", exceeded / full with the hint to add people in
the account on callmetechie.de, "Lizenz jetzt abrufen", every person with their place (Familie / Business / abgeschaltet
— switched off: no place, never given again on its own; their accounts rest).
Admin API `GET|PUT admin/settings` (with `seats`; since 1.25.0 `ai.costs`: `{ search, answer }`, each `{ n, min, max }` in cents of the last 20 answers or null), `GET admin/overview` (with `seats`), `PUT admin/seats/<userId>`
`{ kind: 'family' | 'business' | null }` → `{ seat, seats }` (409 `seat_kind` | `seat_limit`), `POST admin/license/refresh`
→ `{ refreshed, seats }`. Administrators see numbers only — never anybody's mail.
Since 1.2.0 the settings `calendar: { enabled, accounts, business: 'gatecontrol' | 'exchange', defaultReminder (0 | 5 |
10 | 15 | 30 | 60 | 1440 | null), internalInvites, overlays: { familie, alltag, birthdays } }` and `contacts: { enabled,
accounts, ai }`; `usage.people[]` with `calendars`, `events`, `contacts`, `pimBytes`, `GET admin/overview` with `pim:
{ calendars, events, contacts, bytes }` — numbers only, never an event or a contact. `microsoft.registrationNeeds`: the
app registration needs `Calendars.ReadWrite` and `Contacts.ReadWrite` besides the mail. The page shows both (since
1.3.0): the cards „Kalender“ and „Kontakte“, the numbers per person in the storage table and in the overview, and the
rights of the Microsoft registration.

**Resources** (since 1.9.0, mockup AdminRessourcen): the page `resources` is a tab of its own under Einstellungen ›
Plugins › Mail, right after „Einstellungen“ (`ui.settingsPages`, GateControl ≥ 1.225.0; an older GateControl ignores the
key and shows it as the tab **Ressourcen** beside „Übersicht“ on Mail's page); the settings page has the card
„Ressourcen“ (on/off, the way there with `GC.navigate('resources')` — to either place) and the
calendar card the switches `calendar.freeBusy` and `calendar.sharing`. The page: the list (kind, seats, automatic or
approval, open requests) and the editor — name, kind, location, seats, equipment, who may book (everybody or people and
groups — `GC.pickPrincipals`), the answer (automatic or approval by people and groups), the rules (longest booking, days
ahead, bookable times), the log (overrides marked); „Mit Skoda-Plugin verknüpfen“ and „Raumpostfächer aus Microsoft 365“
only as „kommt später“. Admin API `GET|POST admin/resources`, `PUT|DELETE admin/resources/<id>` (deleting calls the
upcoming bookings off — their bookers hear of it), `GET admin/resources/<id>/log`; settings `calendar.freeBusy`,
`calendar.sharing`, `resources.enabled` (all `true`). Administrators see resources and their bookings' times, titles and
bookers — never anybody's calendar.

**Microsoft app registration**: `DEFAULT_MS_CLIENT_ID` (`server/config.js`) is the publisher's registration
(`b2f917a9-e0eb-45b9-9e5f-14c283aa51e9`, since 1.3.2); an administrator may enter an own client id instead (Microsoft Entra:
public client; redirects `msauth://com.gatecontrol.client/<signature hash>` for Android, `http://localhost` for Windows,
"Allow public client flows" for the device code; delegated permissions `User.Read`, `Mail.ReadWrite`, `Mail.Send`,
`offline_access`; since 1.2.0 also `Calendars.ReadWrite` and `Contacts.ReadWrite` — companies that block user consent
open the admin consent link again).

## Development

`node tools/test.js gatecontrol-mail` — the mock host as GateControl 1.216.0 (and 1.217.0: `smtp.verify`, `bodyMedia`; 1.219.0: `gc.mail.dav`, iMIP; media areas, `host.mediaCapacity` for 507 / 503 — `test/storage.test.js`) with a fake IMAP / SMTP world, a fake
Microsoft (token endpoint and Graph), fake Drive and Familie and the mock host's `gc.ai` (`test/helpers.js`); a fake
CalDAV/CardDAV server, Graph's calendars and contacts, Familie's and Alltag's calendars (`test/pim-helpers.js`). No network.
Since 1.9.0 `test/phase3.test.js` (resources, requests, free/busy, Microsoft `getSchedule`, sharing) and
`test/portal-phase3.test.js` (planner, booking, requests, sharing, the admin page).

Vendored, unchanged (`server/vendor/`): ical.js 2.2.1 (`dist/ical.es5.cjs`, MPL-2.0, `LICENSE-ical.js.txt`) and
timezones-ical-library 2.3.2 (`dist/cjs/index.js`, Apache-2.0, `LICENSE-timezones-ical-library.txt`).
