<!-- version: 1.8.4 -->
# Vault

## What the plugin does

- **Password manager on your own server:** logins, 2FA codes, notes, cards, Wi-Fi credentials, identities, and API keys and secrets.
- **End-to-end encrypted:** encryption and decryption happen only in the GateControl apps (Android, Windows) and in the portal tab “Vault” in the browser. The server only keeps data it cannot read – no administrator can either.
- **Personal vault** and **shared vaults** (e.g. family, team) with roles.
- **Offline** in the apps, sync without the VPN through the server's normal address.
- **Recovery key** for a forgotten master password and **emergency access** for trusted people.
- **Tags** such as “Bank” or “Work” to sort and filter – folders from Bitwarden and groups from KeePass become tags on import.
- **Trash** (30 days) and the last 10 versions of every entry.
- **2FA from a QR code** – from a picture, a screenshot or with the camera.
- **Backup codes** on a login or 2FA entry: tick off what you used, with a warning when only a few are left – imported from the service's text file or PDF.
- **Share a Wi-Fi** on the wall tablet and the portal's start page, for a time you choose.

## Requirements

- GateControl **1.197.0** or later (for “Scan with camera” in the portal 1.196.0 or later).
- For the Wi-Fi share on the wall tablet: the **Family** plugin 1.14.0 or later with the wall tablet switched on.

## Setting up

Everyone sets up Vault themselves – in the app or in the portal tab **“Vault”**:

1. **“Set up Vault”** and choose a **master password**. Only that person knows it. Nobody can reset it, no administrator either.
2. Write down, copy or save the **recovery key** as a text file and keep it in a safe place. Without it, the data is lost if the master password is forgotten.
3. Confirm that you have stored it safely. Only then is Vault set up.

Administrators have nothing to set up. The admin page **“Overview”** only shows who uses Vault, and counts – never names of vaults or entries.

## Using it

### Entries

- **“New”** creates an entry: login, 2FA code, note, card, Wi-Fi, identity or API key / secret, with custom fields and the password generator.
- Secret fields stay hidden until you click **“Show”**. **“Copy”** puts the value on the clipboard.
- 2FA: next to the 2FA key, **“QR code from picture”** (choose a picture, paste a screenshot with Ctrl+V or drop it in) or **“Scan with camera”**. Google Authenticator's export is recognised too.
- **“Matches”** (under the websites): “Whole domain (default)” suggests the entry on every address of the same domain, “Only this exact address” only on exactly the host entered (port ignored, `www.` counts as its own host). Useful when several services run under one domain, e.g. `nas.example.test` and `cloud.example.test`. An entry whose host fits exactly comes before those with only the same domain.
- Wi-Fi entries show a **QR code** to connect; “Hidden network” for a network that does not broadcast its name.
- **Trash:** deleted entries stay 30 days. **History:** the last 10 versions of an entry.
- **Import / export:** import from other password managers; the CSV export is **not encrypted** – the portal warns first and asks for the master password once more.

### Tags {#tags}

- While editing, the field **“Tags”** sits before “Favourite”: type a name, **Enter**, **comma** or **Tab** adds it, **Backspace** in the empty field removes the last tag, the **×** on a tag removes that one. Below the field Vault suggests existing tags – first those of the chosen vault, then those of your other vaults. If a tag exists already, its spelling is used (“bank” becomes “Bank”).
- At most **20 tags** per entry of **40 characters** each. A comma is never part of a tag; “Private/Family” is **one** tag (no folders). Upper and lower case count as the same, umlauts do not (“Büro” ≠ “Buro”).
- The list shows up to two tags per entry, the detail the row **“Tags”** – clicking a tag filters the list.
- **Filter:** above the list are the tags with their count in the chosen vault, plus **“No tag”**. One tag at a time; clicking it again lifts the filter. It applies on top of the vault, favourites and search; the line above says what is filtered, with **“Reset filter”**. The search finds entries by their tags too.
- **“Manage tags”** (in the navigation): every tag with its count and vaults. **Rename** (onto an existing name: both are merged) and **Remove** change every entry in the vaults you may write to – or in one vault only. Vaults you may only view stay unchanged and are named. Entries in the trash change too. Each change is a new version in the history.
- Tags belong to the entry: in a shared vault everyone who sees the vault sees them. With emergency access they are shown read-only and can be filtered.
- **Import:** folders and collections from Bitwarden, groups from KeePass(XC) (without the top group), tags from 1Password and folders from LastPass become tags – switch off with **“Take … as tags”**. Optionally every imported entry also gets a tag like “Import 06.12.2026”. Entries in KeePass's recycle bin are only imported when you tick the box.
- **Export:** the CSV file holds the tags as the line `tags: Bank, Finance` in the column `fields`. Older versions read it as the custom field “tags”.

> **Older apps** do not show tags yet but keep them unchanged when saving. The apps follow.

### Backup codes {#backup-codes}

When you set up 2FA, almost every service hands out a list of **backup codes** – for when the phone with the 2FA app is missing. Each code works once. Vault keeps them right on the **login or 2FA entry**:

- **Import:** on the entry below the 2FA code **“Import …”**, or **“New” › “Import backup codes”**. Then **drop** the file, **“Choose file …”** or paste the text with **Ctrl+V**. Vault reads **.txt, .csv, .md** (up to 64 KB) and **PDF files** (up to 5 MB). **“Import / export”** also recognises a file of backup codes and sends it here.
- **PDF:** Vault reads the PDF's text layer right in the browser tab – two-column lists too. A **scanned** PDF (only a picture) has no text; the dialog says so, there is no text recognition. A **protected** PDF cannot be read – select the codes in the PDF, copy them and paste them instead.
- **Preview:** Vault shows the text it read with marks (code, unsure, ignored), counts the codes and names their shape, e.g. “4+4 digits”. Codes that **look different** from the others (e.g. with a “?”) are yellow and not selected. **“Edit codes”** opens the list as a text field – one code per line, a used one with ✓ at the end. Headings, footers, dates, times and phone numbers are ignored; codes struck through or marked “[x]” / “✓” are taken over as used.
- **Save to:** Vault suggests the matching entry (the service's name, address or app, plus the user name). If none fits clearly, **“New entry”** is preselected – a login without a password, only with the codes. If the entry already has codes, the new set **replaces** them (the service usually invalidates the old ones); the old ones stay in the **history**.
- **On the entry:** open codes stay hidden until you click **“Show”**; used ones stay visible, struck through, so you can compare them with your printout. A click on a code **copies** it, **“Copy next”** takes the first open one. Nothing is ticked **by itself**: after copying, Vault asks **“Mark it as used?”**, or you tick the box yourself. Every tick is a new version in the history.
- **Warning:** with **2 or fewer** codes left the badge in the list turns yellow (“2/10”), at **0** red, and the entry shows under **“Due” › “Few backup codes”**. A single long **recovery code** is listed as “1/1” and raises no warning.
- **Codes in the note:** if backup codes sit under a heading such as “Backup codes” in the note or in a custom field “Recovery Codes”, the entry offers **“The note holds 10 backup codes – take them over?”**; the lines leave the note on request. An **import** from Bitwarden, KeePass or 1Password does the same with **“Take over backup codes”**.
- **Shared vaults:** if two people tick different codes at the same time, Vault **merges** both by itself – no conflict copy. With the role **“View”** and in emergency access you see and copy the codes but cannot tick them.
- **Afterwards:** the codes are encrypted in Vault. Delete the **original file** – the portal cannot delete files on your device and says so. The portal tab cannot clear the clipboard either; the apps do so after 30 seconds.
- **Privacy:** the file never leaves the browser tab. The server sees neither the codes nor their number nor the service; search does not look at codes.
- **Export:** the CSV file holds the codes as the line `backup: 1047 2291 ✓, 3385 6102` in the `fields` column (✓ = used).

> **Older apps** do not show backup codes yet but keep them unchanged when they save. The apps will follow.

### API keys and secrets {#api-keys}

API tokens, key pairs (e.g. AWS, OAuth client), CI secrets and SSH keys have their own kind, **“API key / secret”**:

- **“New” › “API key / secret”** first asks for the **template**: general, GitHub token, GitHub Actions secret, AWS access key, OAuth client or SSH key. The template only changes field names and suggestions.
- Fields: **service / provider** (shown in the list and searched), the **secret** (hidden, several lines allowed such as a private key), **environment** (production, staging, test, development), **key ID / client ID**, **permissions / scopes** (for your overview only), **variable name**, **expires on** with a reminder, **created on** and **last rotated**.
- **Pasted, recognised:** known formats (e.g. GitHub `ghp_` / `github_pat_`, AWS `AKIA`, Stripe, GitLab, Slack, PEM and SSH keys) are recognised **only in the browser tab or the app**; Vault then suggests the service and the template. Nothing of it is sent.
- **Copy:** the secret, the key ID or **“Copy as environment variables”** (`NAME=value`, both variables for AWS). The apps clear copied secrets from the clipboard after 30 seconds; the portal tab cannot do so reliably – overwrite the clipboard after pasting.
- **Generate a secret:** the generator also makes **hex** and **base64url** from 16–64 random bytes – for secrets of your own (webhook, signature). A provider's tokens come from the provider.
- **Expiry reminder:** 7, 14 (default) or 30 days before, or off. Reminders happen **only after unlocking** – in the portal tab as a notice above the list, a mark on the entry and the filter **“Expiring soon”**. The server knows no date and sends no notification.
- **Rotate:** “Mark as rotated …” or “Enter new value …” takes the new value and a new expiry; “Last rotated” becomes today. The old value stays in the history (last 10 versions).
- **Notes with keys:** when Vault recognises lines such as `GITHUB_TOKEN=…` or `Weather API key: …` in a note, the note offers **“Turn into API key …”** – as new entries (the lines leave the note if you like) or the note itself becomes the API key.
- API keys are **never suggested for autofill**.
- **Import / export:** the CSV export contains API keys (the secret in the `password` column, the key ID in `username`, the rest in `fields`); the portal and the apps read each other's file without loss. SSH keys from Bitwarden become API keys with the template “SSH key”.

> **Minimum app versions:** Android **1.175.0**, Windows Pro **1.132.0**, Windows Community **1.53.0**. Older apps **do not show** API keys (they report “could not be opened”) but leave them unchanged – also when a vault's key is changed. Emergency access and the CSV export of an older app do not include them. Update every device before you create API keys.

**Entries of a newer version:** when this version does not know a kind of entry yet, the portal tab shows it read-only with hidden fields (“Update the app”) instead of hiding it; it is not changed here and nothing gets lost.

### Sharing vaults

Under **“Vaults & sharing”** you create shared vaults and add people. Before adding someone, Vault shows a **safety number** – compare it with the person (e.g. on the phone). Roles:

- **View** – see and copy entries,
- **Edit** – also create, change, delete,
- **Manage** – also add and remove people, change roles, rename or delete the vault.

A vault always keeps at least one manager. The personal vault is never shared.

### Emergency access

Under **“Emergency access”** you name trusted people with a waiting time (1 to 720 hours). When a trusted person asks for access, you get a notification and can refuse. Only when the waiting time has passed (or you agree earlier) can they read all your vaults – read only. You can take the access back at any time.

### Sharing a Wi-Fi

On a Wi-Fi entry under **“Shares”**: share on the **wall tablet** or on the **portal page**, for 5 minutes, 1 hour, 24 hours or permanently. Running shares are shown with the time left on the entry and can be ended at any time.

> **Note:** a share is a **readable copy** of network name, security and password on the server – otherwise the tablet and the portal could not show it. The dialog says so first. The portal start page shows it to every signed-in person, never to a kiosk device and never without signing in.

### Locking

The portal tab locks after 5 minutes without input, on **“Lock now”** and when it is closed. The keys live only in the tab's memory.

## Permissions

- Every signed-in person can use Vault – never a kiosk device and never a visit recognised only by device trust.
- Shared vaults use the roles View, Edit, Manage. Only people who may at least edit in the vault can share a Wi-Fi or end a share.
- Administrators only see the overview with counts. There is **no reset by an administrator**.

## FAQ / troubleshooting

**I forgot my master password.**
Choose the recovery key when unlocking. You then pick a new master password and get a new recovery key – the old one no longer works. Without a recovery key only a released emergency access or other people's shared vaults can help.

**The portal shows “Please sign in”.**
Vault needs a real sign-in in the portal. Vault is not available on kiosk devices.

**“Scan with camera” is missing.**
It needs GateControl 1.196.0 or later. “QR code from picture” always works.

**Saving reports a newer version.**
Someone changed the entry in the meantime. Choose to save your version (the other stays in the history) or save as a copy.

**An API key is missing in the app.**
The app is older than Android 1.175.0, Windows Pro 1.132.0 or Windows Community 1.53.0. After the update it shows up; it was not lost.

**Why does the server not remind me of expiring keys?**
The expiry date is end-to-end encrypted – the server does not know it. Reminders come from the app and the portal tab once Vault is unlocked.

**The PDF with my backup codes is not read.**
If it is scanned (only a picture), it has no text – type the codes in with “Type them in”. If it is protected, open it, select the codes, copy them and paste them into the dialog with Ctrl+V.

**A backup code cannot be ticked.**
That needs at least the role “Edit” in the vault. In emergency access the codes are read-only.

**A tag cannot be renamed.**
Tags in vaults you may only view stay as they are – the dialog names them. Whoever may edit in that vault can change them.

**The Wi-Fi card on the tablet shows an old password.**
A share is a copy. After changing the entry, the entry offers to update the share.

## New in 1.8.4

- **Trusted people:** the server remembers when the access for a trusted person was last renewed. The apps can show that later.

## New in 1.8.3

- **Regaining access:** your new master password and the new recovery key only work once you click “Done”. Until then the old ones work.
- **Damaged key:** if your password is right but the key stored with it is damaged, the page says so and what helps. Until then, do not change fingerprint or Windows Hello on any device and do not reinstall the app.

## New in 1.8.2

- **A vault is missing after a backup was brought back:** If the backup did not contain a vault yet, the apps will keep their copy with one of their next versions. You can still read it and take it over into a new vault.

## New in 1.8.1

- **Vault keys:** The apps and this page now check more closely where a new key comes from. If the page cannot place one, you can still read everything but save nothing. Then check the vault in a GateControl app.

## New in 1.8.0

- **Backup codes** on login and 2FA entries: hidden until “Show”, copy, tick with the question “Mark as used”, a warning at 2 or fewer left and the filter **“Few backup codes”** under “Due”. See [Backup codes](#backup-codes).
- **Import** from a text file, a **PDF** (its text layer, two columns too), paste and drop – with a preview, corrections and the matching entry suggested; a new set replaces the old one (which stays in the history).
- Take over codes from the **note** or a custom field; the import from Bitwarden, KeePass and 1Password does the same.
- Ticking at the same time in shared vaults is **merged by itself**.

## New in 1.7.0

- **Tags** for entries: input with suggestions, shown in the list and the detail, a **filter** above the list (with “No tag”), **“Manage tags”** to rename and remove across all vaults. See [Tags](#tags).
- **Import:** folders, collections and groups from Bitwarden, KeePass, 1Password and LastPass become tags; the export holds them.
- “Turn into API key”: new API keys take the note's tags.

## New in 1.6.0

- **API keys and secrets** as their own kind with templates (GitHub, GitHub Actions, AWS, OAuth, SSH), recognition of known formats in the tab, an **expiry reminder** after unlocking, the filter **“Expiring soon”**, **rotate**, “Copy as environment variables” and **“Turn into API key”** for notes. See [API keys and secrets](#api-keys).
- Generator: **hex / base64url** from random bytes.
- Entries of a newer version are shown read-only instead of hidden.
- Apps: from Android 1.175.0, Windows Pro 1.132.0, Windows Community 1.53.0.

## New in 1.5.0

- **“Matches”** per entry: whole domain or only this exact address. The Bitwarden import takes over “Host” and “Exact”. The apps follow.

## New in 1.4.3

- **Less writing:** “Last seen” of an account is now accurate to 10 minutes. On a slow disk (a NAS with hard disks) GateControl stays more responsive.

## New in 1.4.2

- This manual in the tab “Manual” (GateControl ≥ 1.241.0).

Last in 1.4.1: “Hidden network” in the portal's Wi-Fi editor; the QR code and the share then also find networks that do not broadcast their name.
