# gatecontrol-vault — Vault

An end-to-end encrypted password manager on one's own GateControl server: logins, 2FA codes, notes, cards and Wi-Fi
credentials — in a **personal vault** and in **shared vaults** (family, team) with roles. The apps (Android, Windows)
and the portal tab "Vault" (1.1.0) encrypt and decrypt; the server keeps only data it cannot read: encrypted entries, keys sealed to
each member, a change counter for the offline copy, a trash (30 days), the last 10 versions of an entry and
**emergency access** for trusted people. Syncing uses the server's normal public address — no VPN needed.

*Deutsch:* Passwort-Manager auf dem eigenen Server, Ende-zu-Ende verschlüsselt. Ver- und entschlüsselt wird nur in
den Apps und im Portal-Tab „Vault“ (nur in diesem Browser-Tab); ohne Hauptpasswort, Wiederherstellungsschlüssel oder freigegebenen Notfallzugriff kann niemand die Daten
lesen – auch kein Administrator. Details im CHANGELOG.

Needs GateControl ≥ 1.197.0 since 1.4.0 (Start tiles with a QR code for the Wi-Fi share on the portal's start page;
before: 1.193.0 — `permissions.app`, `permissions.notify`, `user.device`, `user.kiosk`); scanning a 2FA QR code with the
camera (1.3.0) uses `GC.scanQr` (GateControl ≥ 1.196.0).

## Who may do what

* Every signed-in person (portal or app) may set up Vault — never a kiosk device (`user.kiosk`: a wall tablet is no
  person), never device trust alone (`loggedIn: false` → `403 login_required`), never the admin UI.
* Shared vaults have roles: `read` (open entries), `write` (also create, change, trash, delete) and `manage` (also
  rename, members, roles, key change, delete the vault). A vault always keeps one manager. The personal vault is
  never shared.
* Administrators see on the admin page *Übersicht* only who uses Vault and counts — never names of vaults, entries or
  key material. There is **no reset by an administrator**.

## App-API

Apps: `/api/v1/client/plugins/gatecontrol-vault/api/<path>` (device token; a body is ≤ 64 KB). Portal frame:
`GC.call(method, '<path>')` → `/api/v1/portal/plugins/gatecontrol-vault/api/<path>` (also under `portal/<path>`).
Answers: `{ ok: true, … }`; errors `{ ok: false, code, error }` (localized text, sometimes more fields) with

| code | HTTP | |
|---|---|---|
| `invalid` | 400 | bad body / query, a field of the wrong size (see Kryptoformat) |
| `login_required`, `forbidden` | 403 | see above; the role does not allow it |
| `no_account` | 404 | Vault is not set up for the caller (or for the person named) |
| `not_found` | 404 | unknown, purged, or not one of the caller's vaults |
| `exists` | 409 | the account / an id already exists, the person is already a member |
| `conflict` | 409 | changed in the meantime: `account` (PUT account) or a request that does not fit the state |
| `stale_key` | 409 | the vault's key generation changed — sync, then encrypt again |
| `rekeying` | 409 | the vault is in a key change (finish: `left` = entries not yet on the new key) |
| `last_manager` | 409 | a vault needs a manager |
| `limit` | 409 | see Limits |

Ids of vaults and entries are chosen by the app: 16–40 characters `[A-Za-z0-9_-]` (e.g. 16 random bytes in
base64url). Every encrypted field is base64url **without padding**. Times are ISO-8601 UTC strings.

### Konto (account)

`GET account` → `{ account: null | Account }`

```jsonc
Account = { "kdf": { "alg": "argon2id", "m": 65536, "t": 3, "p": 1, "salt": "…" },  // m in KiB
            "userKeyPw": "…", "userKeyRk": "…", "publicKey": "…", "privateKeyEnc": "…",
            "rev": 48128001, "createdAt": "…", "updatedAt": "…" }
```

`POST account` — set up (once): `{ kdf, userKeyPw, userKeyRk, publicKey, privateKeyEnc, personal: { id, nameEnc,
sealedKey } }` → `{ account }`. Creates the account and the personal vault in one step (`exists` the second time).
The app shows the recovery key before it sends this and ends the setup only once the person confirmed they kept it.

`rev` is opaque: it begins at a number of its own for every account (below 2^31) and grows with every change.

`PUT account` — `{ publicKey, rev, kdf, userKeyPw, userKeyRk? }` → `{ account }`: a new master password (new salt, the user key
stays, only its wrapping changes) or, after a recovery, a new password **and** a new recovery key. Compare-and-swap on
`rev`; a stale `rev` → `conflict` with the current `account`. `publicKey` (1.8.3; older apps leave it out) is the account the
packages were made for: another one → `conflict`, nothing is changed. Without it, and with a `rev` that is not one of this
account, the `conflict` comes without `account`: sync first (it then names the account).

`POST account/delete` — `{ confirm: "DELETE" }` → `{ account: null }`: the account, the personal vault, the person's
memberships and emergency grants (both ways). A shared vault the person was alone in goes; where they were the last
manager, the longest-standing member becomes manager. Shared vaults they were in get `needsRekey`.

`GET people` → `{ people: [{ id, name, publicKey | null }] }` — every GateControl account except the caller and kiosk
accounts, by name; `publicKey` once that person set up Vault (only those can be added to a vault or trusted).

### Tresore (vaults)

```jsonc
Vault = { "id": "…", "kind": "personal" | "shared", "ownerId": 2, "nameEnc": "…",
          "role": "read" | "write" | "manage",                         // the caller's
          "keyRev": 1, "sealedKey": "…",                               // the vault key of keyRev, sealed to the caller
          "pending": null | { "keyRev": 2, "sealedKey": "…" },         // during a key change: the new key
          "needsRekey": false,                                         // someone left: a manager's app changes the key
          "members": [{ "userId": 2, "name": "Anna", "role": "manage" }],
          "updatedAt": "…" }
```

* `POST vaults` — `{ id, nameEnc, sealedKey }` → `{ vault }`: a shared vault, the caller its manager.
* `PUT vaults/<id>` — `{ nameEnc }` (manage; also the personal vault) → `{ vault }`. Not during a key change.
* `DELETE vaults/<id>` — a shared vault with everything in it (manage) → `{ removed }`.
* `POST vaults/<id>/members` — `{ userId, role, sealedKey }` (manage) → `{ vault }`: the app seals the vault key to
  the person's `publicKey` (`GET people`). The person gets a push (topic `share`). Not during a key change.
* `PUT vaults/<id>/members/<userId>` — `{ role }` (manage) → `{ vault }`.
* `DELETE vaults/<id>/members/<userId>` — a manager removes someone, or a member leaves (own id) → `{ vault }`
  (`{ vault: null }` after leaving). The last member leaving deletes the vault. Sets `needsRekey`: what the person
  could read they know — and they knew the key. Not during a key change.

### Schlüsselwechsel (key change)

After someone left (`needsRekey`), a manager's app gives the vault a new key, in steps because a request is ≤ 64 KB:

1. `POST vaults/<id>/rekey/start` — `{ keyRev: keyRev + 1, keys: [{ userId, sealedKey }] }` for **exactly** the
   current members → `{ vault }` (with `pending`). Refused with `rekeying` while a change is pending — another
   manager's app continues with `pending` instead; only a change stuck for a day with no entry on the new key yet may
   be started again.
2. `POST items` for every entry not purged — trash included — encrypted with the new key, `keyRev` = the new one,
   `baseRev` = its rev. From step 1 on only the new `keyRev` is accepted (`stale_key` otherwise), also from the
   other members' apps: they read `pending` from the sync and use it.
3. `POST vaults/<id>/rekey/finish` — `{ nameEnc }` (the name under the new key) → `{ vault }`. Refused with
   `rekeying` and `left` while entries still use the old key. The new key becomes the current one, the members'
   `pending` becomes their `sealedKey`, old versions under the old key are deleted, `needsRekey` clears (unless an
   account was deleted during the change — then it stays set and the change runs again).

### Einträge (entries)

```jsonc
Item = { "id": "…", "vaultId": "…", "rev": 3, "keyRev": 1, "blob": "…" | null,   // null when purged
         "state": "live" | "trash" | "purged", "trashedAt": null, "updatedAt": "…", "updatedBy": 2,
         "device": "Pixel 9" | null, "seq": 1234 }
```

`POST items` — `{ items: [{ id, vaultId, blob, keyRev, baseRev }], device? }` (1–100 entries, write role) →
`{ results: [{ id, ok: true, rev, seq } | { id, ok: false, code, current? }] }`. `baseRev` 0 creates an entry, any
other value is the revision the app changed (compare-and-swap). Each entry is answered on its own: `conflict` carries
the `current` entry — the app keeps both (the other version as a copy "Konflikt …"), never silently one. A different
`vaultId` moves the entry (write role in both; re-encrypted with the target's key; the old versions go). Saving keeps
the trash state. The new revision is `baseRev + 1` (1 for a new entry) — the app encrypts with that number (AD).

* `POST items/<id>/trash` · `POST items/<id>/restore` → `{ item }` (write). The trash is emptied after 30 days.
* `DELETE items/<id>` → `{ item }` (write): purged now — the blob and its versions are gone, a tombstone
  (`state: "purged"`) stays so every app drops its copy. A purged id is never used again (`not_found`).
* `GET items/<id>/history` → `{ history: [{ rev, keyRev, blob, updatedAt, updatedBy, device }] }`, newest first, ≤ 10.

### Abgleich (sync)

`GET sync?since=<seq>&limit=<n>&vault=<id>` →

```jsonc
{ "ok": true, "seq": 1240,                 // the server's change counter now
  "account": Account | null,               // when since = 0 or it changed since `since`
  "vaults": [Vault, …],                    // every vault of the caller, always complete
  "items": [Item, …],                      // changed entries (tombstones too), by seq, ≤ limit (200, max 500)
  "more": false, "next": 1240,             // more pages: call again with since = next
  "epoch": "q1x…" }                        // 1.8.1: 16 characters without a meaning, another value when the data came back from a backup (GateControl ≥ 1.409.2; before that it stays)
  // "ended": [{ "id", "created", "at" }]     1.8.2, last page without `vault=`: vaults that ended for the caller, the newest 500, kept 400 days
```

The app stores `next` of the last page as its new `since`. A vault in `vaults` it does not know yet (just shared with
the person): `vault=<id>&since=0` for its entries. A vault missing from `vaults` and named in `ended` (1.8.2: deleted, or the caller is no
member any more) with the same `created` as the app knows it is gone for the caller — drop its copy, but show changes never sent before they go. One missing without
that (the data came back from a backup older than the vault, a plugin before 1.8.2) stays on the device: readable, with a
hint, to be taken over into a new vault. An entry of a vault in a key change may still use the old `keyRev` (both keys are in the vault).

### Notfallzugriff (emergency access)

The grantor's app seals the grantor's **user key** to a trusted person's `publicKey`. The trusted person can ask for
access; the grantor gets a push and can refuse. Only when the waiting time passed (or the grantor allows it early)
does the server hand the sealed key out — read access to all of the grantor's vaults. The server cannot open it.

```jsonc
Emergency = { "id": "…", "grantor": { "id": 2, "name": "Anna" }, "grantee": { "id": 3, "name": "Marc" },
              "waitHours": 48, "status": "ready" | "requested" | "granted",
              "requestedAt": null, "releaseAt": null, "grantedAt": null,
              "createdAt": "…", "sealedAt": "…" }   // since 1.8.4; sealedAt: when the key was last sealed (named or renewed), null: not known
```

* `GET emergency` → `{ granted: [Emergency] /* I gave */, received: [Emergency] /* I got */ }`.
* `POST emergency` — `{ granteeId, waitHours (1–720), sealedKey }` → `{ emergency }`: name a trusted person (≤ 10),
  or renew the key / waiting time while `ready` (`conflict` otherwise).
* `DELETE emergency/<id>` — the grantor withdraws it or the trusted person declines it → `{ removed }`.
* `POST emergency/<id>/request` (trusted person) → `requested`; the grantor gets a push with the waiting time.
* `POST emergency/<id>/deny` (grantor) → back to `ready`, also from `granted` (takes access back); push to the
  trusted person.
* `POST emergency/<id>/approve` (grantor) → `granted` before the waiting time ends.
* In the background (every 5 minutes) a request whose waiting time passed becomes `granted`; both get a push.
* While `granted`, for the trusted person only:
  `GET emergency/<id>/access` → `{ sealedKey, grantor: { id, name, publicKey, privateKeyEnc }, vaults: [Vault] }`
  (the grantor's vaults with their keys sealed to the grantor) and `GET emergency/<id>/items?since=&limit=` →
  `{ seq, items, more, next }` (live and trash, read-only).

### WLAN-Freigaben (Wi-Fi shares, 1.4.0)

A Wi-Fi entry shown for a while on the **wall tablet** (the Familie plugin's wall view, ≥ 1.14.0) or on the
**portal's start page** — a card with the network name, a QR code and the password behind a tap.

**This is the one place where the server holds a secret in the clear, on purpose.** The tablet and the portal have no
key, so the app that shares decrypts the entry and sends a **copy** of three fields — network name, security, password
(and `hidden`) — nothing else of the entry. The apps say so in the share dialog ("everyone in front of the tablet /
signed in to the portal sees it and can show the password; a copy is kept readable on the server").

```jsonc
Share = { "id": "…24 hex…", "itemId": "…", "vaultId": "…", "target": "wall" | "portal",
          "ssid": "Gäste", "security": "WPA" | "WEP" | "SAE" | "nopass", "password": "…" /* '' for nopass */,
          "hidden": false, "expiresAt": "…" | null /* null = until ended */, "createdAt": "…",
          "createdBy": { "id": 2, "name": "Anna" }, "updatedAt": "…", "updatedBy": { … }, "canEnd": true }
```

* `GET wifi-shares?item=<id>` → `{ shares: [Share], targets: { wall, portal } }` — the running shares of entries in
  the caller's vaults (any role: they can read the entry anyway), of one entry with `item`. `targets.wall`: the
  Familie plugin's service is there (`gc.services.available`).
* `POST wifi-shares` — `{ itemId, target, duration: "5m" | "1h" | "24h" | "forever" | "keep", ssid, security,
  password, hidden? }` → `{ share }`. The entry: live (`conflict` from the trash), in a vault where the caller has the
  write role (`forbidden`). One share per entry and target: sharing again replaces the copy and the time; `keep`
  renews the copy of a running share and keeps its end ("Aktualisieren", `not_found` without one). `target: "wall"`:
  `no_wall` without the Familie plugin, or when it has no wall tablet or its wall module is off (the share is undone);
  `unavailable` (503) when it does not answer.
* `DELETE wifi-shares/<id>` → `{ removed }` (write role): ends it at once.

The apps build the copy with the same rules everywhere (`VaultLogic.wifiOf`; client-core and Android alike): no
password, or security none / offen / open / keine → `nopass`; WEP → `WEP`; WPA3 / SAE without WPA2 → `SAE`; else
`WPA`; `hidden` when the field `hidden` is true / 1 / ja / yes. The QR code's text:
`WIFI:T:<security>;S:<ssid>;P:<password>;H:true;;` — `\ ; , : "` escaped with `\`, no `P:` for `nopass`, `H:true;`
only for a hidden network. An app compares a running share with the entry and offers "Aktualisieren" when they differ.

Rules (server/wifi.js):

* **The end is enforced here:** an expired share is never handed out (API, tiles, the wall's set) and the background
  run deletes it (a log row "… expired"). "Beenden" deletes it at once.
* **The entry decides:** trashing, purging or moving it to another vault, and deleting its vault, end its shares.
  Changing it does not — the share stays the copy that was shared (shown as an older state with "Aktualisieren").
* **Limits:** ≤ 4 running shares per target, ≤ 30 `POST wifi-shares` per person and hour (`rate_limited`), ending is
  never limited; `ssid` ≤ 64, `password` ≤ 128 characters, no control characters.
* **Log:** every share and end is an `events` row with who, which entry and vault, and `detail` = where and how long
  (`wall 1h`, `portal forever`, `portal ended`, `wall ended: trash`, `wall expired`) — never the content. The admin
  page counts the running shares per target.
* **Portal:** the hook `portalTiles` answers the running portal shares (≤ 4) as Start tiles — `{ title: "WLAN", value:
  ssid, icon, state: "on", qr, secret: { label, value } (not for nopass), until }` (GateControl ≥ 1.197.0 draws the QR
  code and counts down) — only for a signed-in person in the portal: never a kiosk device, never device trust alone
  (`loggedIn: false`), never an app (the apps' start card).
* **Wall:** the Familie plugin's service `wall_wifi` (`permissions.services`) gets the whole set of running wall shares
  `{ shares: [{ id, ssid, security, password, hidden, expiresAt, sharedBy }] }` on every change (one call, not a stream
  — service calls are limited to 60 an hour); it shows them to its wall tablets only (a kiosk device or a signed-in
  wall account) and enforces the end itself. A failed call marks the set dirty: the background run (5 minutes) sends
  it again, and once an hour anyway while wall shares run.

### Mitteilungen (pushes)

Topics `share` ("Anna hat einen Tresor mit dir geteilt.") and `emergency` (requested, denied, granted, released).
`data`: `{ vault: { topic: "share" | "emergency", event: "shared" | "requested" | "denied" | "granted" | "released",
vault?: <id>, emergency?: <id> } }`. Pushes never carry names of vaults or entries, nor any key material.

### Limits

100 entries per `POST items`, 32 KiB per encrypted entry, 5000 entries and 64 MiB of encrypted text per vault,
10 versions per entry, 20 shared vaults per person, 50 members per vault, 10 trusted people per person, trash
30 days, sync pages of 200 (≤ 500). The log of actions (no content) is kept 90 days.

## Kryptoformat

libsodium semantics on every platform (Windows/Electron: libsodium-wrappers-sumo; Android: the same primitives from
Bouncy Castle, pure Java; the portal tab: the pure-JavaScript noble libraries, see "Portal-Tab" — all checked against
the same vectors). The
reference implementation and its fixed test vectors live in **gatecontrol-client-core** (`vault-crypto`); every app
checks the same vectors, so all platforms encrypt and decrypt bit for bit alike. The server checks only shapes and
sizes — it never holds a key.

| Key | Made | Stored | Opens |
|---|---|---|---|
| master key (32 B) | `crypto_pwhash` Argon2id13 (master password, `kdf.salt` 16 B), `m` KiB, `t` passes; apps 64 MiB / 3, `p` = 1 | memory only | `userKeyPw` |
| recovery key (32 B, random) | at setup, shown once (copy, print) | with the person only | `userKeyRk` |
| user key (32 B, random) | at setup | `userKeyPw`, `userKeyRk` | `privateKeyEnc` |
| key pair (X25519) | `crypto_box_keypair` at setup | `publicKey` (raw 32 B), `privateKeyEnc` | `sealedKey`s |
| vault key (32 B, random) | per vault and key generation | `sealedKey` per member | `nameEnc`, the vault's `blob`s |

Server bounds: `m` 19456–1048576 KiB, `t` 2–10, `p` 1 (libsodium has one lane).

**Wrapped** (`userKeyPw`, `userKeyRk`, `privateKeyEnc`, `nameEnc`, `blob`):
`0x01 ‖ nonce (24 B, random) ‖ crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, AD, nonce, key)` — 41 bytes
plus the plaintext. The **AD** (UTF-8) binds each ciphertext to its place, so the server cannot swap or replay them:

| Field | Key | AD | Plaintext |
|---|---|---|---|
| `userKeyPw` | master key | `gcv1:user-key:pw` | user key |
| `userKeyRk` | recovery key | `gcv1:user-key:rk` | user key |
| `privateKeyEnc` | user key | `gcv1:private-key` | X25519 secret key (32 B) |
| `nameEnc` | vault key | `gcv1:vault-name:<vaultId>` | name, UTF-8 |
| `blob` | vault key | `gcv1:item:<vaultId>:<itemId>:<rev>` | entry JSON, UTF-8, `sodium_pad` to 256-byte blocks |

**Sealed** (`sealedKey` of a member, `pending.sealedKey`, an emergency's `sealedKey`):
`crypto_box_seal(key, recipient publicKey)` — 80 bytes for a 32-byte key. A member's holds the vault key; an
emergency's holds the grantor's user key (→ `privateKeyEnc` → the grantor's `sealedKey`s).

**A new vault key** (`rekey/start`, since 1.8.1): the same seal, its one-time secret key is `HMAC-SHA256(vault key before,
"gcv1:next:<vaultId>:<keyRev>:" ‖ recipient's publicKey ‖ new vault key)` instead of a random one. Whoever knows the key
before sees that the new one follows it (`follows`, `test/fixtures/vault-next-key-vectors.json`, the same for every app);
older apps open it as any other. The apps remember the keys they know (client-core docs/vault.md "Known keys"). The
portal tab does so while it is open only — it has no storage, and its page comes from the server: it saves nothing
with a key it cannot place (`err.key_check`), every unlock starts anew. For more, use an app.

The entry JSON (`{ "v": 1, "type": "login" | "totp" | "note" | "card" | "wifi" | "identity" | "apikey", "title", "fav",
"notes", "urls": [], "match"?, "apps": [], "fields": {}, "custom": [{ "name", "value", "secret" }], "tags"?, "backup"? }`) is defined in
client-core; apps keep keys they do not know. `fields` per type — login: `username`, `password`, `totp`; card:
`holder`, `number`, `expiry`, `cvc`, `pin`; wifi: `ssid`, `password`, `security`, `hidden` (1.4.1: `"true"` for a hidden network — the editors' „Verstecktes Netz“, absent otherwise; the QR code then carries `H:true`); identity: `name`, `email`,
`phone`, `address`, `birthday`; apikey (1.6.0, all strings, all optional): `service`, `secret` (may hold several
lines, e.g. a private key), `keyId` (Access Key ID / Client-ID / public key, not secret), `environment` (`production` |
`staging` | `test` | `development`), `scopes`, `envName`, `expires` (ISO day), `remind` (days before it, `"0"` = off,
missing = 14), `created`, `rotated` (ISO days), `preset` (`generic` | `github-token` | `github-actions` | `aws` |
`oauth` | `ssh` — labels and suggestions only); deliberately no `password` / `username`, so no app offers an API key
for a login form. Reminders are worked out on the device after the unlock: the server never learns a date. A `type`
an app does not know (a later version's) is kept and shown read-only with every field masked, never saved over
(`encryptItem` writes only known types; trash, restore and a key change keep it as it is). The server never sees it. `rev` in the AD is the revision the save
creates (`baseRev + 1`), so an app rejects an entry the server hands back under another revision, vault or id; it
also never accepts a lower `rev` than the one it already has.

### Tags (1.7.0)

`tags` is a top-level array of strings on the entry — not in `fields` (a per-type field would show as a custom field
in a type that does not know it). **No key when there are none** (never `[]`), so an entry without tags stays byte for
byte as before. The server is not changed: it only sees the encrypted blob. Every client writes the same:

| Rule | |
|---|---|
| Clean one tag | Unicode NFC; U+0000–U+001F, U+007F and `,` → a blank; runs of white space (JavaScript `\s`, so the no-break space too) → one blank; trim; leading `#` (and one blank after them) removed; the first **40 code points** (not UTF-16 units), trimmed again |
| Same tag | `toLocaleLowerCase('de')` equal — the first spelling stays (`bank` = `Bank`, `Büro` ≠ `Buro`) |
| Per entry | duplicates removed, at most **20** (the first 20 distinct ones), stored **sorted**: `localeCompare(…, 'de', { sensitivity: 'base' })`, equal ones by their UTF-16 code units |
| No hierarchy | `Privat/Familie` is one tag; no colours, no list of its own — a tag exists while an entry carries it |
| A later format | `tags` that is not an array of strings is kept exactly as it is: its strings are shown, it is not edited |

`test/fixtures/tag-vectors.json` holds the cases (cleaning, normalising, same tag, entry JSON, the CSV line, KeePass
groups, cells, renaming); **gatecontrol-client-core and the Android app copy it as it is** and check the same cases.
`VaultLogic` (ui/logic.js): `cleanTag`, `normalizeTags`, `tagKey`, `compareTags`, `tagsEditable`, `entryTags`,
`tagIndex` (tag → count per vault), `tagSuggestions`, `canonicalTag`, `addTag`, `retagEntry` / `retagPlan` (rename or
remove across the vaults one may write, the trash included; read-only vaults and entries of a later format are left
out and counted), `listSections` with `tag` / `untagged`, `importTags` / `importWithTags`, `keepassGroup`,
`splitTags`. Older apps (portal ≤ 1.6.0, Android ≤ 1.175, client-core ≤ 1.9) keep `tags` unchanged when they save
(unknown keys stay); they neither show nor search it.

**Import:** Bitwarden JSON `folders` / `folderId` and `collections` / `collectionIds` (organisation exports), Bitwarden
CSV `folder` (one tag) / `collections` (comma-separated), KeePass(XC) CSV `Group` without the root group (`Root/Internet/Mail`
→ `Internet/Mail`, only the root → none; entries in `Recycle Bin` / `Papierkorb` are marked and left out unless chosen,
then without that part), 1Password CSV `Tags` and other CSV columns `tags`, `tag`, `folder`, `group`, `grouping`
(LastPass), `category`, `kategorie`, `ordner`, `collections` (several split by `,` or `;`). All through `normalizeTags`.
Duplicates (`duplicateFlags`) are found without tags. **Vault's own CSV:** no new column (older versions would fall
back to the generic CSV and lose types and fields) — the tags are the line `tags: Bank, Finanzen` in `fields`, after
`url:` / `app:`; older versions read it as the custom field "tags", newer ones as tags (a custom field named "tags"
becomes tags on re-import).

### Backup-Codes (1.8.0)

`backup` is a top-level object on a login or 2FA entry — like `tags`, not in `fields` (those are strings only, and an
unknown field would show as a custom field). **No key without codes** (never `{ "codes": [] }`). The server is not
changed: codes, their count and the service exist only in the encrypted blob.

```jsonc
"backup": {
  "codes": [ { "c": "1047 2291", "used": "2026-12-02" }, { "c": "3385 6102" } ],   // the file's order
  "added": "2026-12-18",                                    // ISO day of the import, optional
  "source": "file" | "pdf" | "paste" | "manual" | "note" | "import"   // optional, shown only
}
```

| Rule | |
|---|---|
| A code `c` | as the original writes it (to compare with the printout): NFC; U+0000–U+001F, U+007F and `,` → a blank; runs of JavaScript `\s` → one blank; trimmed; 1–64 code points — a longer one is dropped, never cut |
| Same code | the cleaned code without blanks and `-`, `toUpperCase()` equal (`k7m2-qp9x` = `K7M2 QP9X`): the first stays, used when either is (the earlier ISO day) |
| `used` | an ISO day, or missing (open). Another value (a later version's) is kept and counts as used. Only a day, no time |
| Limits | at most **50** codes (the first 50), other keys of the object and of each code are kept |
| A later shape | a `backup` that is not `{ codes: [{ c: string, … }] }` is kept exactly as it is: shown read-only, never ticked |
| Where | the section shows on `login` and `totp`; other types keep the key, unshown (a type change in the form keeps it) |
| Warning | `total ≥ 2` and `left ≤ 2` → low (yellow), `left = 0` → empty (red); a single recovery code never warns. Summaries carry `backupLeft` / `backupTotal`, never codes; the search never looks at codes |
| Conflict | two versions that differ only in `codes[].used` are merged (`backupMerge(mine, theirs, base?)`: without base the earliest day either side has; with base three-way, the side that changed a mark wins) and saved again on top of the newer revision |
| CSV | the line `backup: 1047 2291 ✓, 3385 6102` in `fields` (no new column: older versions read the custom field "backup"); re-imported, ✓ is today |

**Reading codes** (`parseBackupCodes(text, { fileName })` → `{ codes: [{ c, used, sure }], shape, expected, service,
serviceFrom, account, single, lines, ignored }`): NFKC, no-break spaces and tabs, typographic dashes; columns at 3+
blanks, `,` / `;` and a list number inside a line; list marks removed; `[x]`, `✓`, `~~…~~`, „(verbraucht)“ mark a code
used; candidates of 6–32 letters / digits in up to 8 groups (a digit, or one case with few vowels); dates, times and a
phone number after „Tel / Support“ are none; the most frequent group lengths with 3 or more codes and their class
(`digit`, `hex`, `lower-alnum`, `upper-alnum`, `mixed`) are sure, the rest (also a code with one or two `?`) unsure;
else exactly one candidate of 20+ characters is a single recovery code; distinct list numbers order the codes. The
service from a head line or the file name, the account from an e-mail address, „Konto: / Account: / User:“, `name@host`
or a lone word in the head. Text files: `decodeText` (UTF-8, UTF-16 with BOM, else Windows-1252), at most 64 KB.

**PDF** (the decision of this release: read directly, in every app): the portal reads the text layer with
`ui/pdftext.js` (`window.VaultPdf.textItems(bytes)` → `{ items: [{ str, x, y, w, h, page }], pages }` or `{ error:
'not_pdf' | 'too_large' | 'encrypted' | 'unreadable' }`, ≤ 5 MB). Own code, no library: GateControl serves at most 1 MiB
per page and the frame runs inline scripts only — pdf.js (~1.8 MB, as Drive vendors it) would need a server route, and
plugins share no code. It reads the objects (also in object streams, the newest of an incremental update), the page
tree, content streams and Form XObjects (FlateDecode through the browser's `DecompressionStream`, ASCIIHex, ASCII85,
PNG predictors), the text operators with their matrices, and characters through ToUnicode CMaps, else WinAnsi /
Differences / glyph names. Not read: encryption (the dialog says „kopieren und einfügen“), pictures (a scan has no
items: an honest hint, no OCR). `pdfText(items)` makes the lines every client builds from pdf.js-like items: items of
a page whose baselines lie within 0.4 of their height form a line, ordered by x; a gap ≥ 1.5 heights → three blanks (a
column for the parser), ≥ 0.15 heights → one blank; pages apart by an empty line. The apps hand their own PDF reader's
items (pdf.js `getTextContent`: `x = transform[4]`, `y = transform[5]`, `w = width`, `h = height`) to the same rules.

**Target** (`backupTarget(summaries, { service, account }, { writable })` → `{ best, ranked }`): login / 2FA entries not
in the trash, of writable vaults: title equal to the service (folded: case, umlauts, joins) +3, contains it +2, a web
address's host +2, an app package +1, user name equal to the account +3 (its part before `@` +2); `best` only for one
top score ≥ 3 — never by the user name alone when a service is known; else „Neuer Eintrag“ (a login without a
password). A new set **replaces** the old one (the history keeps it).

**Notes and other managers:** `noteBackupCodes` finds a block under a heading („Backup-Codes“, „Recovery codes“,
„Wiederherstellungscodes“) with ≥ 3 sure codes; `backupOffer` also looks at custom fields with such a name;
`backupTakeOver` moves them into `backup` (lines / the field removed on request). The import of other managers
(`importWithBackup`, `importBackupCount`) does the same for logins (on by default); `parseImport` answers `{ ok: false,
code: 'backup_codes' }` for a file that is no export but a file of codes.

`test/fixtures/backup-code-vectors.json` holds the cases (cleaning, same code, normalising, entry JSON, counts and
states, marks, a new set, parsing texts, decoding, file names, PDF text items → lines → codes, the PDFs of
`test/fixtures/backup-pdf`, notes, offers, take-over, merge, the CSV line, the target, the import redirect); its
`$comment` documents the format. **gatecontrol-client-core and the Android app copy it as it is** and check the same
cases. Older apps (portal ≤ 1.7.0, Android ≤ the release before its backup codes, client-core likewise) keep `backup`
unchanged when they save (unknown keys stay); they neither show nor count it.

**Recovery key** (as shown and typed): the 32 bytes plus 3 check bytes (the first 3 of BLAKE2b-256 of the key) in
Crockford base32 — 56 characters in 14 groups of 4 joined by dashes (`7KQ2-M9ZD-…`). Apps accept lower case, spaces and dashes, and read `O` as `0`,
`I` / `L` as `1`; a wrong check refuses the key before any decryption.

**Safety number** (to compare a person's key before sharing, mockups A8 / W3): `SHA-256("gcv1:fingerprint:" ‖
publicKey)`; the 32-byte hash as 8 big-endian 4-byte words, each `mod 100000`, zero-padded to 5 digits — 8 groups
like `48213 90577 …`. Both sides compute it from the `publicKey` the server hands out; if they match, the server
did not swap the key.

## Portal-Tab

`ui.portal` (1.1.0): the tab "Vault" in the portal is the whole password manager in the browser — set up (recovery key
shown, copied or saved as a text file with `GC.saveFile`, confirmed before `POST account`), unlock (master password, or
the recovery key → a new password and a new recovery key), vaults with counts, search, favourites, the detail per type
(secrets masked until shown, copy, 2FA code with countdown, Wi-Fi QR code), edit / create all seven types with custom
fields and the generator, trash, history, vaults and members (the safety number before adding someone), emergency
access (trusted people, requests, a released vault opened read-only), a new master password, import (the formats of
`parseImport`) and a plaintext CSV export (after a warning, a checkbox and the master password once more).

* **Only for a signed-in person** — `render` gets the viewer; device trust only (`loggedIn: false`) or a kiosk device
  gets "Bitte melde dich an" and the page calls nothing; `portalVisible` hides the tab on a kiosk device.
* **Everything inline** (`server/ui.js`): the frame CSP allows only inline scripts — no external script and no
  WebAssembly, so no libsodium. `ui/vendor/noble.js` is one minified IIFE (`window.VaultNoble`) of
  [@noble/hashes](https://github.com/paulmillr/noble-hashes) 1.8.0 (Argon2id, BLAKE2b, SHA-1/256/512, HMAC),
  [@noble/ciphers](https://github.com/paulmillr/noble-ciphers) 1.3.0 (XChaCha20-Poly1305, XSalsa20-Poly1305, HSalsa20),
  [@noble/curves](https://github.com/paulmillr/noble-curves) 1.9.7 (X25519), [uqr](https://github.com/unjs/uqr)
  0.1.2 (making QR codes) — all MIT — and, since 1.2.0, [jsQR](https://github.com/cozmo/jsQR) 1.4.0 (reading QR
  codes, `VaultNoble.qrDecode`; Apache-2.0, the full licence in `ui/vendor/LICENSE-jsqr.txt`, packed with it); the
  notices at the top of the file. `ui/crypto.js` (`window.VaultCrypto`) is the
  client-core `vault-crypto` API on top of it: `crypto_box_seal` = X25519 with an ephemeral key, HSalsa20 →
  XSalsa20-Poly1305, nonce BLAKE2b-192(epk ‖ pk); Argon2id runs as `argon2idAsync`, which the bundle patches to yield
  to the page with a macrotask every 25 ms (noble 1.8.0 yields only a microtask: no repaint, input or timer would
  run) — with progress, ~3 s for 64 MiB / 3 passes on a desktop. The tab refuses an account whose `kdf.m` is above
  256 MiB (`kdf_too_large`, "open it in the app"): the server allows 1 GiB, which would make a tab run out of memory.
  Every path that runs Argon2id while unlocked works on a copy of the user key and sends nothing when the tab was
  locked meanwhile. `test/crypto.test.js` checks every vector of
  `test/fixtures/vault-vectors.json` (a copy of client-core's) and a box libsodium opened (`fixtures/portal-seal.json`).
* **Keys only in memory.** The frame has no storage; nothing is kept. The tab locks after 5 minutes without input,
  on "Jetzt sperren" and when it is closed: keys are zeroed, the decrypted entries, toasts and the DOM that showed them
  dropped; a sync still running for the earlier session is ignored. Not while a recovery key is on screen (setup,
  recovery): copying it down may take longer. Like the setup, a recovery sends the new password and recovery key
  (`PUT account`) only after "Ich habe ihn sicher aufbewahrt" — until then the old recovery key stays valid.
* **2FA from a QR code (1.2.0):** next to the 2FA key of a login or a "2FA-Code" entry, "QR-Code aus Bild" opens a
  panel: "Bild wählen…" (`<input type=file accept=image/*>`), a screenshot pasted with Ctrl+V (`paste`,
  `clipboardData.items`) or a picture dropped anywhere on the tab while the panel is open (dragged text still goes into
  the field it is dropped on). The picture is decoded with `createImageBitmap` (else `FileReader` → a `data:` image,
  which the frame CSP allows), drawn on a canvas, read with `getImageData` (longer side 1280 px, then 2560 px for big
  screenshots with a small code) and handed to jsQR. Nothing leaves the tab and nothing is kept: the bitmap is closed,
  the pixels are zeroed, the canvas is emptied, the file input reset; a result that arrives after a lock (`S.epoch`)
  or after the panel was closed is dropped. `VaultLogic.qrTotp` takes only `otpauth://totp` with a readable key (the
  whole link goes into the field; the title from the issuer and, for a login, the user name from the account when
  they are empty); `otpauth://hotp` → "HOTP wird nicht unterstützt"; other codes → "Kein 2FA-QR-Code im Bild
  gefunden". Google Authenticator's export (`otpauth-migration://offline?data=…`, protobuf `MigrationPayload`, up to
  100 accounts per code) lists its accounts to pick one; HOTP and MD5 accounts are shown, not selectable.
  **No camera in the frame:** GateControl's `ui.camera` (1.188.0) gives the frame `allow="camera *"`, but Chromium
  refuses `getUserMedia` to a sandboxed frame without `allow-same-origin` — its origin is opaque ("SecurityError:
  Invalid security origin"; checked with Chromium 141), so Vault does not ask for that permission.
* **2FA with the camera (1.3.0):** plugin.json `ui.scanQr` — on GateControl ≥ 1.196.0 the frame has
  `window.GC.scanQr`, and "Mit Kamera scannen" sits next to "QR-Code aus Bild" (no button on older hosts). GateControl
  opens its own camera dialog on its own page (its origin, HTTPS), reads the code there and hands the frame only the
  text — `accept: ['otpauth://', 'otpauth-migration://']`, so the dialog keeps scanning past other codes; the picture
  never reaches the frame. The text goes through the same `VaultLogic.qrTotp` and account choice as a picture (the
  panel opens to show the outcome); the dialog's codes `denied`, `no_camera`, `insecure`, `timeout` get a message
  pointing to the picture, `cancelled` none. The same rule as for pictures: an answer that arrives after a lock
  (`S.epoch`) or after the panel was closed is dropped unread.
* **Export:** plain CSV (UTF-8 with BOM), columns `vault, type, title, favorite, url, username, password, totp, notes,
  fields`; a value a spreadsheet would run as a formula (starting with `= + - @`, tab, CR) gets a leading `'` — not in
  the password and 2FA columns, which stay exactly as they are. A login's user name, password, 2FA key and first web
  address in their own columns; an API key's `secret` in `password` and its `keyId` in `username` (1.6.0); everything
  else as `name: value` lines in `fields` (a line without `name: ` continues the value before it). Vault's importer
  recognises its own export, takes the `'` off again and reads every type back with its fields (an unknown type becomes
  a note with everything in its text) — the same format as client-core's `exportCsv` / `parseImport` and Android's
  `VaultImport`, so a file moves between the portal and the apps.
* **API keys (1.6.0):** the type choice's seventh tile asks for a template (`preset`). Pasted values are recognised in
  the frame only (`VaultLogic.detectSecret`: GitHub, AWS, Stripe, GitLab, Slack, PEM, SSH) to suggest the service and
  the template. The expiry is worked out in the tab after the unlock (`expiryInfo`, `dueSummaries`): a notice above
  the list, a mark per row, the filter "Läuft bald ab", a notice in the detail with "Als rotiert markieren …"
  (`rotateEntry`: new secret, new expiry, `rotated` = today; the old value stays in the history). "Als
  Umgebungsvariablen kopieren" (`envText`). A note whose lines look like keys (`noteSecrets`) shows them masked and
  offers "In API-Key umwandeln …" (`noteConversion`: new entries, lines removed on request, or the note itself).
  The generator also makes hex / base64url from 16–64 random bytes. The frame cannot clear the clipboard — the
  detail says so (the apps clear a copied secret after 30 s).
* **Tags (1.7.0):** in the form "Tags" before "Favorit" — chips with ×, Enter / comma / Tab take the text (an
  existing spelling wins), Backspace on the empty field removes the last chip, suggestions below (the target vault's
  tags first, then the others' with their vaults, then „Neuer Tag „…““; an empty field shows the target vault's six
  most used). The detail has a row "Tags" (a chip filters the list), a list row up to two chips and "+n". Above the
  list a chip bar (`#vp-tagbar`) with the counts of what the vault / favourites / search leave (0 hidden except the
  chosen one; more than 8 → the 8 most used and „Alle Tags …“), „Ohne Tag“ and „Verwalten“; one tag at a time, AND with
  the rest; the line `#vp-filterline` names the filter with „Filter zurücksetzen“; with a tag chosen the favourites
  section goes. The choice lasts while the tab is unlocked. „Tags verwalten“ (navigation) lists every tag with its
  vaults; rename (onto an existing name: merged) and remove change the entries of every vault one may write (or one
  of them) in batches of `POST items` on top of their revisions, the trash included; `conflict` → the newer version is
  changed again and saved once more, what still fails is reported. The emergency view filters by tags too, read-only.
  Import: the preview's „… als Tags übernehmen“ (on), one more tag for all (optional, „Vorschlag“ = „Import <date>“)
  and „Einträge aus dem KeePass-Papierkorb übernehmen“ (off). „In API-Key umwandeln“: new keys take the note's tags.
* **Backup codes (1.8.0):** a section under the 2FA code of a login / 2FA entry (open codes masked until „Anzeigen“,
  used ones struck through, a click copies, „Nächsten kopieren“; copying asks „Als verbraucht markieren?“ — it never
  ticks by itself; read-only role and emergency view: no ticking, „Abhaken nur mit Schreibrecht“), the badge „7/10“
  in a row (yellow ≤ 2, red 0), „Fällig“ › „Wenige Backup-Codes“ in the navigation, a notice above the list and in the
  detail. The import dialog (`backupImport`: „Importieren …“ on the entry, „Neu“ › „Backup-Codes importieren“, or
  redirected by „Importieren / Exportieren“) takes a chosen file (several one after another), a file dropped anywhere
  on the tab while it is open, Ctrl+V text or typing; the preview shows the text read with marks, the shape, unsure
  codes unchosen, „Codes bearbeiten“, „Speichern in“ (the suggested entry, „Neuer Eintrag“, any other); after saving
  „Originaldatei löschen?“ — the frame can delete no file and clear no clipboard and says so. Drop / paste listeners
  live only while the dialog is open; a file read after a lock or after the dialog closed is dropped; the bytes are
  zeroed after reading. A conflict that differs only in used marks is merged and saved again (ticking and the form).
* **Online only:** `GET sync` pages fill an encrypted copy in memory (smaller pages when an answer is too large for
  the host), every minute again; saves go straight to `POST items` (device `Portal`). `conflict` → the newer version is
  loaded and the person chooses "Meine Fassung speichern" (on top of it; the other stays in the history) or "Als Kopie
  speichern". `stale_key` → sync (the vault's `pending` key), encrypt again, retry once. A save during a key change uses
  `pending.keyRev`; the key change itself (`rekey/*`) is left to the apps; renaming and members wait for it (`rekeying`).
* **Clipboard and links:** copying uses a hidden text area + `execCommand('copy')` (works in the sandbox during the
  click), then `navigator.clipboard` if the host allows it; the frame cannot clear the clipboard afterwards. A sandbox
  without `allow-popups` opens no new tab, so web addresses are shown (selectable, with "Kopieren"), not linked.

### Rebuilding `ui/vendor/noble.js`

`sh plugins/gatecontrol-vault/test/vendor-build/build.sh` copies `package.json` + `package-lock.json` (pinned versions
with integrity hashes) into a temporary folder, runs `npm ci` there (never in the repository), bundles `entry.mjs`
with esbuild (`build.mjs`: the one patch above; the build fails if the patched line is not found) and writes the file
with the licence notices, plus jsQR's `LICENSE` as `ui/vendor/LICENSE-jsqr.txt`. Two builds give the same bytes. It lives under `test/`, so it is not packed into the
.gcplugin. Then run the tests — the vectors must still pass.

## Tests

`GATECONTROL_DIR=… node --test plugins/gatecontrol-vault/test/*.test.js` (or `node tools/test.js gatecontrol-vault`).

Backup codes (1.8.0): `logic.test.js` runs every section of `fixtures/backup-code-vectors.json`, reads the PDFs of
`fixtures/backup-pdf` (a browser's print in two columns, an office suite's export, two columns that do not line up, a
scan without text, a protected file — all codes made up) and the PDFs `test/pdf-sample.js` writes (object streams with
a predictor, Type0 + ToUnicode, two content streams, TJ gaps, a Form XObject, Differences, ASCIIHex, T* / ' / Tz, an
inline picture, an incremental update). `portal.test.js` drives the real page: a dropped text file, a chosen PDF, a
scan and a protected PDF, a paste corrected in „Codes bearbeiten“, copying and „Als verbraucht“, the warning and the
filter, a conflict with another device merged, a note taken over, a Bitwarden import, the redirect from the import, a
read-only member, a lock with the dialog open. In a real browser: Portal › Vault › a login › „Importieren …“ — a
`.txt` or `.pdf` of a service dropped, chosen or pasted.

The 2FA QR code (1.2.0): `test/qr-image.js` draws QR codes with the bundled encoder (uqr) as RGBA pixels;
`logic.test.js` reads them back with the bundled decoder (jsQR) and checks `qrTotp` (TOTP, HOTP, other codes, Google
Authenticator exports built with a small protobuf writer); `portal.test.js` hands such pictures to the real page
through a fake `createImageBitmap` / canvas (chosen file, paste, drop, a lock while reading). In a real browser:
Portal › Vault › Neu › Login › „QR-Code aus Bild“ — a PNG screenshot of a 2FA QR code chosen, pasted with Ctrl+V and
dropped is read within a moment; the key, the title and the user name are filled in. With the camera (1.3.0,
GateControl ≥ 1.196.0 over HTTPS, Chrome/Edge and Android Chrome): „Mit Kamera scannen“ › GateControl's dialog „QR-Code
scannen – für Vault“ › a 2FA QR code on another screen is read, the dialog closes, the key is filled in; a QR code that
is no 2FA code shows „passt hier nicht“ and the dialog keeps scanning; „Abbrechen“ leaves the field as it was.
