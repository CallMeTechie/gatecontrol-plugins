# Messenger (gatecontrol-messenger)

Chats zwischen den GateControl-Konten – in der GateControl-App (eigener Tab „Chats“), im
Windows-Client und im Portal (eigener Tab „Chats“). Alles bleibt auf dem eigenen Server.

## 1.28.6
**Ob eine Nachricht über eine Brücke „gesendet“ oder „fehlgeschlagen“ ist, sah ein zweites Gerät manchmal nie.** Dauerte
das Senden länger als 10 Sekunden, trug das Ergebnis noch die Zeit vom Beginn und fehlte beim nächsten Abgleich.
- Das Ergebnis zählt jetzt ab dem Speichern, das Ereignis trägt dieselbe Zeit. Die Uhrzeit der Nachricht bleibt.
- Dasselbe gilt überall, wo der Messenger vor dem Speichern auf etwas anderes wartet: Bearbeiten, Löschen und Reagieren
  über eine Brücke, neuer Chat über eine Brücke, Verknüpfung getrennt oder geändert, Haus-Aktionen (auch bei Ankunft),
  verschobene Orte einer Live-Ankunft und Gruppen-Chats aus GateControl.
- Die Zeit zum Bearbeiten und Löschen zählt weiter bis zum Antippen, nicht bis die Brücke fertig ist.
- Tests in `test/bridgemedia.test.js`, `test/home_requests.test.js` und `test/arrival_actions.test.js` („takes long“).

## 1.28.5
**Einzelne Änderungen kamen in den Apps erst später oder gar nicht an.** Die Apps fragen nach allem, was seit ihrem
letzten Abruf neu ist (`GET conversations?since=`, `messages?changedSince=`). Eine Änderung trägt die Zeit, zu der sie
begann. Entstand sie genau beim Abruf oder war sie erst danach gespeichert, fehlte sie beim nächsten Mal.
- **Server:** Beide Abfragen (auch `channels` und `persons/:id/messages`) schauen 10 Sekunden weiter zurück als gefragt
  (`util.OVERLAP_MS`). `serverTime` bleibt die echte Zeit. Die Apps brauchen keine eigene Überlappung.
- `hasMore` bei `changedSince` zählt nur, was wirklich nach der gefragten Zeit liegt. Die 10 Sekunden davor füllen nur
  freien Platz auf der Seite, damit keine App den Chat ständig neu lädt.
- **Dateien und Bilder aus den Brücken** (auch Chatbilder und Bilder von Link-Vorschauen) zählen ab dem Speichern als
  geändert, nicht ab dem Beginn des Ladens. Reihenfolge, Uhrzeit und „bearbeitet“ der Nachrichten bleiben.
- Tests in `test/catchup.test.js` und `test/bridgemedia.test.js`.

## 1.28.4
**Eine Haus-Aktion, die erst unterwegs ist, hieß schon „Erledigt“.** Mit GateControl ≥ 1.391.0 sagt ein Plugin, wenn eine
Aktion nur angenommen ist (`pending`, z. B. Fahrzeuge ab 1.8.0 beim Verriegeln). Der Messenger behauptet dann nichts mehr:
- Mitteilung an die Person, die gefragt hat: „Erlaubt: …“ statt „Erledigt: …“, an der Bitte im Portal „Erlaubt“ statt „Erledigt“.
- Ende einer Freigabe: „… wird zum Ende der Freigabe ausgeschaltet“ statt „wurde …“.
- „… hat „…“ ausgelöst“ statt „ausgeführt“ (wie in der Android-App).
- API: `pending: true` im Ergebnis eines Laufs, in `action.result` und in der Systemnachricht `grant_off` (nur dann vorhanden).
- Wie die Aktion ausgeht, meldet das andere Plugin selbst. Tests in `test/home_requests.test.js`.

## 1.28.3
**„Hat die Brücke abgemeldet“ blieb in einzelnen Chats stehen.** Der Zustand der Verknüpfung steht in jeder Ansicht
eines Brücken-Chats (`bridge.state`, je Person und Netz aus `bridge_links`), die Apps holen aber nur geänderte Chats
(`GET conversations?since=` – `conversations.updated_at`). Fiel die Verknüpfung weg, sahen nur die Chats mit einer
späteren Nachricht den Zustand; nach dem neuen Verknüpfen ebenso nur die mit einer neuen Nachricht. Chats ohne neue
Nachricht behielten in der App „abgemeldet“ (und „Senden geht gerade nicht“), obwohl andere Chats desselben Dienstes
wieder sendeten.
- **Server** (`server/bridges.js`): `withLinkState` vergleicht den Zustand (keine Verknüpfung · ok · abgemeldet) vor
  und nach jedem Schreiben von `bridge_links` (`remember` – `GET bridges`, Anmeldung, `refreshLinks` –, die stündliche
  Prüfung `phoneNote`, Trennen, Trennen durch die Eltern). Ändert er sich, zählen alle Chats der Person in diesem Netz
  als geändert (`updated_at`), in derselben Transaktion. Die Reihenfolge der Liste (nach neuester Nachricht) bleibt.
- **Einmal je Server** (`resyncChatsOnce`, beim Start; Merker `bridge_state_resync` in `settings`): alle Brücken-Chats
  zählen einmal als geändert, damit Chats mit dem alten falschen Zustand beim nächsten Abgleich in Ordnung kommen.
- Keine API-Änderung; weiterhin GateControl ≥ 1.298.0. Tests in `test/bridgechats.test.js`.

## 1.28.2
**Unbekannte Brücken-Netze ausgeblendet.** Kennt GateControl ein Netz, das diese Messenger-Version noch nicht kennt
(neuer Server, altes Plugin – z. B. Telegram mit Messenger 1.23.0), zeigte die Karte „Brücken“ den rohen Textschlüssel
`admin.br_net_<netz>` (Zeile, Schalter, Hinweise, Messwerte von `update.sh bridges-probe`).
- **Server** (`server/bridges.js`, `hostStatus`): `status().networks` nur mit den Netzen aus `NETWORKS`, in
  `host.probe.services`/`sockets` nur `hs`, bekannte Netze und deren `-relay`. Damit sehen `GET admin/bridges`,
  `PUT admin/bridges`, `GET bridges`, die Dienste für Familie und die Pushes nur bekannte Netze. Ein unbekanntes Netz
  schalten bleibt `400 invalid`.
- **Seiten** (`ui/common.js`): `M.netKnown(id)` (es gibt `admin.br_net_<id>`) und `M.knownNets(bridges)`; die Karte
  „Brücken“, ihre Messwerte, „Verknüpfte Dienste“ und die Zeilen „Chat mit Nummer“ im Portal lassen Unbekanntes weg.
  Bekannte Netze unverändert.
- Keine Server-Änderung; weiterhin GateControl ≥ 1.298.0. Testhilfe `mock-bridges`: `setHost({ newerNetworks })`.
  Tests in `test/unknownnets.test.js`.
- CHANGELOG 1.25.2: Zeilenumbruch im Abschnitt „Geprüft“ geglättet.

## 1.28.1
**Virenscan-Ergebnisse gesammelt in einer Transaktion** (Muster von Drive 1.28.1). GateControl ruft den Hook
`mediaScanned` je Datei auf und wartet nicht auf die Antwort – nach einem Ausfall des Scanners (`retryPending`) oder bei
der nächtlichen Nachprüfung kommen Hunderte auf einmal. Bisher schrieb jeder Hook für sich (Medium, Nachricht,
Mitglieder lesen); die Hooks liefen parallel, bis mehr als 32 Host-Aufrufe offen waren (GateControl `MAX_HOST_CALLS`),
GateControl antwortete `ERR_BUSY`, der Zustand ging verloren und das Protokoll hatte je Datei eine Zeile
„scan state failed ERR_BUSY“. Die Nachricht blieb für die Empfänger auf „Wird geprüft …“.
- **Warteschlange** (`server/scan.js`): Meldungen sammeln (100 ms, höchstens 200), ein Stapel je Transaktion, immer nur
  ein Stapel gleichzeitig; was währenddessen kommt, ist der nächste. Kommt eine Datei zweimal, zählt die neueste Meldung.
- **Nur Änderungen:** gleiche `state`/`blocked`/`finding` → kein Schreiben, kein Event; ohne Änderung im Stapel keine
  Transaktion. `UPDATE media` je Ergebnis für alle Dateien des Stapels zusammen, `updated_at` der betroffenen
  Nachrichten (nicht gelöscht, keine Storys) in einer Anweisung, höchstens 90 Parameter je Anweisung.
- **Nachgelagert unverändert:** nach dem Commit je geänderter Nachricht `message.update { conversationId, messageId,
  editedAt, scan }` an die Mitglieder (wie bisher); der Hook antwortet erst danach. URL, Vorschau und Push-Bild einer
  freigegebenen Datei ergeben sich weiter beim Lesen aus `media.scan_blocked`; Brücken senden nur Dateien mit fertigem
  Scan (`scan_pending` beim Senden) – beides ohne eigene Auslösung durch den Hook.
- **`ERR_BUSY` / `SQLITE_BUSY`:** derselbe Stapel nach 250 ms, 1 s und 3 s erneut, danach 30 s bis zum nächsten Lauf
  (höchstens zehnmal). Eine Zeile je Lauf „scan states deferred (database busy)“ mit `deferred`/`dropped`/`written`
  (info, warn wenn aufgegeben), keine je Datei. Ein anderer Fehler: eine Warnung je Stapel mit `files`.
- **`stop()`** (neu): ein letzter Versuch für Wartendes.
- Tests: `test/scan_writes.test.js` – 494 gleichzeitige Meldungen mit der Grenze von 32 offenen Host-Aufrufen und
  langsamer Platte: alle geschrieben, 3 Transaktionen, 494 `message.update`, keine Zeile im Protokoll; dieselben
  Meldungen noch einmal schreiben nichts; `ERR_BUSY` wiederholt ohne Warnung; `SQLITE_BUSY` verschoben, eine Zeile;
  nach zehn Läufen aufgegeben, eine Warnung; ein anderer Fehler, eine Warnung mit `files`.

## 1.28.0
**„Meine Orte“ aus dem Profil.** Braucht GateControl ≥ 1.298.0 (`gc.places` Version 1, Permission `places`, Hook
`placesChanged`). Ortsnachrichten und die Live-Ankunft können einen eigenen Ort aus „Mein Profil › Meine Orte“ nutzen;
die Familie-Orte bleiben daneben wählbar.
- **`GET places`** (neu, `server/profileplaces.js`): die eigenen Profil-Orte (`gc.places.list({ userId, owner })`) und
  die Familie-Orte (Dienst `places` von Familie) in einer Liste. Jeder Ort hat `ref` (`profile:<id>` | `home` |
  `place:<id>`), `source` (`profile` | `familie`), `id`, `name`, `icon`, `lat`, `lon`, `radiusM`, `address`,
  `visibility`, `lastUsedAt` und `usageCount`. Die Reihenfolge ist die Sortierhilfe für die Chips: am häufigsten in den
  letzten 90 Tagen hier genutzt, dann zuletzt genutzt, dann Name. `sources { profile, familie }` sagt, welche Quelle
  geantwortet hat; ohne Quelle bleibt die Liste leer, nie `unavailable`. `GET familie/places` bleibt unverändert.
- **Ortsnachrichten:** `place.ref` neben `familieId` (bleibt). Bei `profile:<id>` holt der Server Punkt, Radius (auf
  100–2000 m) und ohne mitgeschickten Namen auch den Namen aus dem Profil, so wie die Person den Ort sehen darf; ein
  unbekannter oder nicht sichtbarer Ort → `400 invalid`. Gespeichert werden der Verweis (Spalte `place_ref`) und die
  Kopie (versiegelt, Rückfall). Familie-Verweise (`home`, `place:<id>`) setzen `familieId`, eine ältere App, die den
  Verweis als `familieId` schickt, wird verstanden. Antwort: `place { ref, source, familieId, name, lat, lon, radiusM,
  missing }`.
- **Hook `placesChanged`:** Ortsnachrichten an den geänderten Orten übernehmen Name, Punkt und Radius, Event
  `place_messages.changed { id, reason: 'updated', place: true }` an die eigenen Geräte (die Handys melden die
  Geofences neu an). Ist der Ort gelöscht oder für die Person nicht mehr sichtbar, bleibt die Kopie und
  `place.missing: true`; eine neue Ortswahl hebt das auf.
- **Live-Ankunft:** `arrival.dest.ref` (`profile:<id>` | `home` | `place:<id>`) neben `familiePlaceId`. Mit Profil-Ort
  kommen Punkt, Radius und ohne `label` auch die Bezeichnung aus dem Profil. Während die Ankunft läuft, zieht
  `placesChanged` den Punkt nach (`arrival.update`), ein gelöschter Ort setzt `dest.missing: true`.
- **„Genutzt von“:** `gc.places.markUsed` beim Speichern (nur eigene Orte), `gc.places.reportUsage { kind:
  'location_message', count }` mit der Zahl aller Ortsnachrichten des Plugins an dem Ort (nach Anlegen, Ändern,
  Löschen und dem Aufräumen).
- **Fix „Termin vorschlagen“** (`server/suggest.js`, `GET messages/:id/suggest`): ein Tag ohne Punkt nach dem Monat
  („30.11 um 08:00“) wurde nicht erkannt und landete bei heute 08:00. `dayOf` liest jetzt 30.11, 30.11., 30.11.2026 und
  30.11.26, nie als Teil einer längeren Zahl, nie als Uhrzeit („10.15 Uhr“, „um 10.15“); ein vergangener Tag ohne Jahr
  ist der im nächsten Jahr. „um 8“ ist 08:00. `titleFrom` lässt keine Reste („30 11“, „8:00“) und keine Füllwörter (am,
  um, gegen, Uhr) mehr stehen. Dieselben Fälle wie die Android-App (`chat/ChatDateHint.kt`), Tests in
  `test/suggest_dates.test.js`.
- Migration 017 (`place_messages.place_ref`, `place_messages.place_missing`, `arrivals.dest_ref`, Tabelle
  `place_uses`). `features.profilePlaces: true` in `GET me`, wenn `gc.places` da ist. Tests in
  `test/profileplaces.test.js` gegen `gc.places` des Mock-Hosts (`tools/testing/mock-places.js`).

## 1.27.1
**Fix: Ortsnachrichten mit einem Familie-Ort außer „Zuhause“ ließen sich nicht speichern.** Familie liefert die Orte mit
den Ids `home` und `place:<id>` (gatecontrol-familie `services.places()`). `placemsgs.cleanPlace` ließ als Text-Id nur
`[A-Za-z0-9_-]{1,64}` zu, `place:3` scheiterte daran, und `POST`/`PUT place-messages` antworteten `400 invalid`.
- **`place.familieId`:** eine positive Zahl oder Text `[A-Za-z0-9_:.-]{1,64}` (also auch `place:<id>`). Leerzeichen,
  andere Zeichen, mehr als 64 Zeichen, 0, Bruchzahlen und andere Typen bleiben `400 invalid`.
- Die Id wird nur gespeichert und zurückgegeben (für die Auswahl in der App); der Server löst sie nirgends auf
  Koordinaten auf, und `fire` braucht sie nicht. Sonst keine Stelle im Plugin, die sie prüft.
- Weiterhin GateControl ≥ 1.296.0. Tests in `test/versandweg.test.js` (`home` und `place:3` bei `POST` und `PUT`,
  ungültige Ids).

## 1.27.0
**Versandweg, Standort über Brücken, Ortsnachrichten.** Braucht GateControl ≥ 1.296.0 (`gc.bridges` Version 14 für
den Standort über eine Brücke).
- **„Nachrichten senden über“ pro Person:** `person.replyPref` (`auto` | `gatecontrol` | Netz) in jeder Personen-Antwort,
  `PUT persons/:id { replyPref }` (nur eigene Person; ein Weg, den die Person nicht hat → `400 bad_request`).
  `person.reply` folgt der Wahl; kann der gewählte Weg gerade nicht senden, geht es über GateControl
  (`person.reply.fallback: true`). Eine Antwort auf eine Nachricht geht weiter über deren Weg. Migration 016
  (`persons.reply_pref`).
- **Standort über WhatsApp und Telegram** (`gc.bridges` Version 14): `bridge.supports` nennt `location`, wenn die Brücke
  des Netzes Standorte sendet (`status().networks[].location`; Signal nie); `kind: 'location'` geht dann als echte
  Standortnachricht hinaus (`send(…, { location: { lat, lon, label }, replyTo })`). Vor Version 14 bleibt es bei
  `bridge_text_only`.
- **Eingehender Brücken-Standort** (Platzhalter mit `geo`) wird eine echte Nachricht der Art `location`
  `{ lat, lon, label }` (Bezeichnung ohne das „Location:“ der Brücke), Push „Standort: …“. Ohne gültige Koordinaten
  bleibt der Platzhalter.
- **Ortsnachrichten** („Beim Ankommen senden“, `features.placeMessages`): `GET/POST place-messages`,
  `PUT/DELETE place-messages/:id`, `POST place-messages/:id/fire { at, deviceId }`. Der Ort wird versiegelt für das
  Handy gespeichert, der Server erfährt nie die Position; die gesendete Nachricht trägt `meta.placeMessage { name,
  trigger }` (nur in der eigenen Ansicht). Grenzen: 10 aktive (`limit`), einmal pro Stunde (`too_soon`), höchstens 30
  Minuten verspätet (`expired`), Radius 100–2000 m (Vorgabe 150), Text bis 1000 Zeichen, nur Chats, in die man schreiben
  darf. Ereignis `place_messages.changed` an die eigenen Geräte (GateControl nimmt nur kleingeschriebene Ereignisnamen).
- **Portal:** Chat-Info „Nachrichten senden über“ (Automatisch · gerade X / Immer GateControl / Immer <Netz>) mit Hinweis
  zu Antworten; Hinweis unter dem Schreibfeld, wenn der gewählte Weg nicht verbunden ist. Plus-Menü zeigt alles, was die
  Person über irgendeinen Weg empfangen kann: Abstimmung, Termin und Haus-Aktionen mit GateControl-Logo gehen an den
  GateControl-Chat (nur mit GateControl-Weg), Standort ohne Logo über den Textweg, wenn dessen Brücke ihn kann, sonst mit
  Logo über GateControl; Dateien folgen dem Textweg. Eingehender Brücken-Standort als Standortkarte, Ortszeile
  „Ortsnachricht · <Ort>“ an der eigenen Nachricht.
- **Portal, ruhigeres Schreibfeld:** Die Hinweisleiste „Geht über WhatsApp. Die Verschlüsselung … endet an der Brücke …“
  über dem Schreibfeld entfällt (Text `person.wa_hint` entfernt); der Platzhalter „Nachricht über <Dienst>“ nennt den
  Weg. In der Kopfzeile einer Person stehen unter dem Namen nur noch die Logos der Wege (title/aria-label „über
  <Dienst>“) statt „GateControl · WhatsApp“.
- Mock-Host: `gc.bridges` Version 14 (`status().networks[].location`, `send` mit `location`; Signal `ERR_INVALID` /
  `unsupported`). Die Fähigkeit kommt allein aus `status().networks[].location`. Tests in `test/versandweg.test.js`.

## 1.26.0
**Alte Medien vom Handy nachladen** — für GateControl mit `gc.bridges` Version 13. **Braucht GateControl ≥ 1.295.0.**
- **Platzhalter statt englischer Brücken-Notiz:** Eine WhatsApp-Datei aus dem Verlauf, deren Kopie bei WhatsApp
  abgelaufen ist, kommt als `message.oldMedia { kind, name, request }` und wird ein Platzhalter ihrer Art
  (`meta.bridge.old`: `off` | `daily` | `now` | `failed`; Bildunterschrift bleibt der Text). Portal: „Ältere
  Sprachnachricht – öffne sie in WhatsApp“, „… – wird später vom Handy geladen“, „… – wird geladen“, „… – kam vom Handy
  nicht; öffne sie in WhatsApp“ (DE/EN, Texte `bc.old.*`, `bc.old_it.*`, `bc.old_*`).
- **Datei kommt später:** Die Bearbeitung der Brücke mit `media` ersetzt den Platzhalter — die Datei wird sofort geholt
  (`ext_media = 'wait'`, Wartezeit ab jetzt über `ext_asked_at`), mit Virenprüfung, dann `message.update { media: true }`.
  `edit.oldMedia { request: 'failed' }` markiert ihn als gescheitert. Nie der Text der Brücke auf einem Platzhalter; nur
  der Absender der Nachricht (bzw. die Person selbst) ändert ihn.
- **Ältere Apps:** `bridge.placeholder` trägt zusätzlich `old` und einen bekannten Zustand: `off` → `failed`/`gone`,
  `daily`/`now` → `loading`, `failed` → `failed`/`unavailable` (`retry: false`).
- **Admin, Karte „Brücken“:** Schalter „Alte Medien vom Handy nachladen“ mit Auswahl „Einmal am Tag (empfohlen)“ /
  „Sofort“, Hinweis: Handy muss online sein, kostet Datenvolumen und Akku, ungefähre Uhrzeit (`dailyAt`, etwa 8 h nach
  der nächtlichen Sicherung der Brücken). `PUT admin/bridges { mediaRequests: 'off' | 'daily' | 'now' }`
  (`feature_off` vor Version 13). „Nachts“ ist mit der gepinnten Brücke nicht einstellbar (sie kennt keine Zeitzone je
  Anmeldung); eine Sicherung am Abend verlegt die Anfragen in die Nacht.
- Mock-Host: `gc.bridges` Version 13 (`status().mediaRequests`, `configure({ mediaRequests })`). Tests in
  `test/oldmedia.test.js`.

## 1.25.2
**Fix: WhatsApp-Status mit dem Namen „.“ und ohne Profilbild.** Die Brücke schickt einen Status als Nachricht des
LID-Ghosts des Kontakts (mautrix-whatsapp `pickLID`) mit dessen öffentlichem Namen (`displayname_template`
`{{or .BusinessName .PushName}}`, nie der Name aus dem Adressbuch des Handys). Viele setzen den Pushnamen auf „.“, und
`util.bridgeName` ließ ihn durch (nur Nummern wurden verworfen). Der Feed nahm den Namen des Einzelchats nur, wenn
`persons.chatOfContact` ihn über Nachrichten desselben Ghosts fand, sonst den Ghost-Namen; das Bild nur vom Kontakt,
und das wurde erst beim ersten Öffnen der Status-Reihe angefordert.
- **Name** (`bridgestatus.whoOf`, Feed und damit Viewer): eigenes Adressbuch (Mail, über `matchNumbers`: zum Einzelchat,
  neu auch zur `contactId`, `contactchat.bookNameOfContact`) → Name des Einzelchats → `contacts()` der Brücke (gleiche
  `contactId`) → Ghost-Name → „WhatsApp-Kontakt“. Jeder nur, wenn er ein Name ist. Die Nummer hat das Plugin nie.
- **Einzelchat:** über seine Nachrichten, sonst über `contacts()` (`chatId` des Kontakts mit derselben `contactId`).
  `contacts()` wird je Feed höchstens einmal gefragt und nur, wenn ein Kontakt es braucht.
- **Bild:** Bild des Einzelchats, sonst das des Kontakts, sonst das von `contacts()` (wenn schon geholt). Das Bild des
  Absenders wird jetzt schon beim Eintreffen des Status angefordert (`filed`); kommt es an, geht
  `story.bridged { action: 'contact' }` an die Apps (sie laden den Feed bei jedem `story.bridged` neu).
- **`util.bridgeName`:** Ein Name nur aus Satzzeichen (`.`, `-`, `…`, `_`) ist kein Name, auch für Chats und Kontakte in
  der Chatliste. Gespeicherte Namen räumt die Namenskorrektur beim nächsten Start auf.
- **Geprüft (Befund „sechs Status, sechsmal dasselbe Bild“ in Android 1.126.0):** Der Feed liefert je Status seine
  eigene `mediaId`/`url`, auch für Bilder, die kurz hintereinander abgelegt werden (neuer Test). Die Ursache lag in der
  App (Bild-Laden behielt beim Wechsel der `mediaId` das erste Bild), behoben in der Android-App (GateControl-Android-Client
  #247). Portal und Windows laden je Status neu.
- Keine Server-Änderung; weiterhin GateControl ≥ 1.294.0. Testhilfe `mock-bridges`: `contacts[].contactId`. Tests in
  `test/bridgestatus.test.js` (LID-Ghost „.“ ohne Chat, mit Adressbuch, mit Chat und Bild über `contacts()`, Kontaktbild).

## 1.25.1
**Fix: Status-Raum nachholen, wenn GateControl vor dem Messenger aktualisiert wurde.** GateControl 1.294.0 schickt nach
Migration 156 (`events.refreshRooms`) genau ein `chat`-Ereignis mit `status: true` je Status-Raum. Lief da noch Messenger
1.24.x, wurde `status` übergangen (nur `kind` → Gruppe), danach kam kein weiteres Ereignis mehr, bis ein Kontakt einen
neuen Status postete: „WhatsApp Status Broadcast“ blieb in der Liste, die Status-Reihe ohne WhatsApp-Status.
- **Nachholen** (`bridgechats.catchUpStatus`): in einer Anfrage der Person (`gc.bridges.chats` gibt es nur dann) —
  `GET conversations?bridged=1` (über `refreshLinks`) und `GET status/feed` — höchstens einmal je Stunde und Person, nur
  mit `gc.bridges` Version 12, WhatsApp-Verknüpfung und WhatsApp-Unterhaltungen mit `bridge_status = 0`. Die Chats der
  Brücke mit `status: true` werden wie beim Ereignis umgestellt (gemeinsame Funktion `toStatusRoom`: stumm, gelesen,
  `expires_at`, `conversation.update`, `story.bridged`). Erledigt, sobald die Brücke die Chats der Person genannt hat →
  `settings` `bridge_status_catchup:<id>`, danach nie wieder (eine leere Liste oder ein Fehler: in einer Stunde erneut).
  Protokoll `bridge_status_caught_up` (Info).
- Keine Server-Änderung; weiterhin GateControl ≥ 1.294.0. Tests in `test/bridgestatus.test.js`.

## 1.25.0
**WhatsApp-Status in der Status-Reihe** — für GateControl mit `gc.bridges` Version 12 (`chat.status`). **Braucht
GateControl ≥ 1.294.0** (`plugin.json` `gatecontrol`; `gatecontrol.ref` = v1.294.0). Mit älterem GateControl bleibt alles wie bisher.
- **Status-Raum ist kein Chat** (Migration 015, `conversations.bridge_status`, `server/bridgestatus.js`): nicht in der
  Liste, nicht zu öffnen (`not_found`), nicht in Suche, Zähler und Filtern, stumm, keine Push, kein `message.new`; nie
  eine automatische Lesebestätigung dorthin (`readOut`). Ein vorhandener Chat „WhatsApp Status Broadcast“ wird beim
  ersten `chat.status` umgestellt, nichts geht verloren.
- **24 Stunden:** jeder Status bekommt `expires_at` = Zeitpunkt + 24 h und geht danach samt Datei (wie
  selbstlöschende Nachrichten); ein Status, der beim Ankommen schon abgelaufen ist, wird nicht abgelegt; Löschen des
  Kontakts (Redaction) entfernt ihn sofort.
- **`GET status/feed` → `bridged`** (zusätzlich zu `items`, ältere Clients übergehen es): je Kontakt `{ network, contact:
  { id, name, avatarMediaId, avatarUrl }, chatId, canReply, stories: [{ id, kind: text | image | video | unsupported,
  text, mediaId, thumbMediaId, video, url, thumbUrl, createdAt, expiresAt, seen }], unseen }`, ungesehen zuerst.
  Live-Ereignis `story.bridged { network, storyId, action: new | seen | remove }`.
- **`POST status/bridged/:id/seen`**: hier immer gesehen (`messages.ext_seen`); an WhatsApp nur mit
  `prefs.privacy.bridgedStatusSeen` (neu, Standard aus) und Lesebestätigungen, nur bis zum Ende der lückenlos
  angesehenen Folge (die Brücke markiert alles bis zur gemeldeten Nachricht, für alle Absender),
  `conversations.bridge_status_reported`.
- **`POST status/bridged/:id/reply { text } | { emoji }`**: eine normale Nachricht in den WhatsApp-Einzelchat mit dem
  Kontakt (gefunden über den Kontakt, sonst über `contacts()` der Brücke, sonst `not_found` / `no_chat`), ein Emoji als
  „❤️ auf deinen Status“ (mautrix-whatsapp lehnt Reaktionen auf Status ab: `ErrBroadcastReactionUnsupported`).
- **Portal:** Ringe mit WhatsApp-Logo gemischt in der Status-Reihe, Viewer ohne Zuschauer mit Reaktionsleiste und
  Antwortfeld „Antwort über WhatsApp“ samt Hinweis, Einstellung „WhatsApp mitteilen, wenn ich einen Status ansehe“.
- `GET me` → `features.bridge_status`. Tests `test/bridgestatus.test.js`; `tools/testing/mock-bridges.js` kennt Version 12.

## 1.24.0
**Telegram** („Brücken Stufe 7b“) — die dritte Brücke, für GateControl mit `gc.bridges` Version 11. **Braucht GateControl
≥ 1.293.0** (`plugin.json` `gatecontrol`; `gatecontrol.ref` = v1.293.0).
- **Netz `telegram`** überall, wo ein Netz steht. `GET bridges` je Netz neu `needs` (`app`: Telegram noch nicht
  eingerichtet), ein Schritt nach falschem Code oder Passwort trägt `retry: true`; Telegram bietet `qr` und `phone`.
- **Verwaltung — „Telegram einrichten“:** In der Karte „Brücken“ zeigt Telegram „Anwendungskennung fehlt“ mit
  „Einrichten“: Anleitung für my.telegram.org und das Formular für `api_id` / `api_hash`. `PUT admin/bridges
  { telegramApp: { apiId, apiHash } | null }` reicht beides nur an GateControl durch (dort verschlüsselt); hier wird
  nichts davon gespeichert oder protokolliert — das Protokoll sagt „Telegram-Anwendung hinterlegt / entfernt“. Danach die
  Zeile „Telegram-Anwendung · Hinterlegt am … von … · Inhalt verborgen“ mit „Neu eintragen“ und „Entfernen“. Der Schalter
  „Animierte Sticker umwandeln“ wirkt jetzt (Telegram).
- **Verknüpfte Dienste (Portal):** Telegram mit eigenen Hinweisen, QR-Code vorgewählt, „Mit Telefonnummer“ als zweiter
  Weg: Nummer, Code aus der Telegram-App, Passwort der zweistufigen Bestätigung. Nummer, Code und Passwort gehen nur
  durch (Felder werden sofort geleert); falscher Code / falsches Passwort wird erneut abgefragt.
- **Telegram-Chats:** Logo (Papierflieger) und Chip, Bot-Chats mit dem Zusatz „Bot“, Gruppen ab 200 Mitgliedern
  anfangs stumm (mit „340 Mitglieder“ in der Liste), Telegram-Kanäle auf der Kanal-Seite wie WhatsApp-Kanäle, dort Filter
  „Alle · WhatsApp · Telegram“, sobald Kanäle aus zwei Diensten da sind. Eine Datei, die zu groß für GateControl ist:
  „Datei – zu groß, öffne es in Telegram“. Der Hinweis „Diese Nachricht hat Knöpfe. Öffne sie in Telegram.“ erscheint,
  sobald GateControl Knöpfe meldet (`message.buttons`; die gepinnte Brücke meldet sie noch nicht).
- **Kinder:** zweiter Schalter **„Telegram-Kanäle“** je Kind (Migration 014, `bridge_grants.channels`, Standard aus, nur
  neben der Freigabe für Telegram): ohne ihn erscheinen die Telegram-Kanäle des Kindes nicht (Ereignisse verworfen,
  Liste ohne sie). `bridge_children` nennt `channels: ['telegram']`, `bridge_child_set` nimmt `channels`.
- Tests `test/telegram.test.js`; `tools/testing/mock-bridges.js` kennt Version 11.

## 1.23.0
**Signal** („Brücken Stufe 7a“) — die zweite Brücke neben WhatsApp, für GateControl mit `gc.bridges` Version 10 (die
Signal-Brücke, update.sh 10, die neue `docker-compose.yml`). **Braucht GateControl ≥ 1.291.0** (`plugin.json`
`gatecontrol`; die genaue Nummer setzt die Server-Veröffentlichung von Stufe 7a).
- **Netz `signal`** überall, wo bisher `whatsapp` stand (`bridges.js`, `bridgechats.js`, Personen, Kinder-Freigaben).
  `GET bridges` je Netz neu `flows` (Signal nur `qr`; `POST …/login` lehnt andere Wege ab), `history { maxDays,
  phoneConfirms }` (Signal: höchstens 30 Tage, nur beim Verknüpfen, das Handy fragt), `recognition { available, asked,
  allowed }` (eine Zustimmung „Erkennen“ je Dienst) und `handoff`.
- **Am PC fortsetzen:** `POST bridges/:network/handoff { target: portal | windows }` → `{ handoff: { network, target,
  expiresAt, portalPath } }`, 10 Minuten im Speicher, Live-Ereignis `bridge.handoff` an die Person; `DELETE
  bridges/:network/handoff`; endet mit dem Verknüpfen. Das Portal öffnet „Verknüpfte Dienste“ dann direkt beim QR-Code.
- **Verknüpfte Dienste (Portal):** Signal mit eigenen Hinweisen (inoffiziell, Handy bleibt Hauptgerät, lesbar auf dem
  Server, Sicherheitsnummern nur in der Signal-App), nur QR (ohne Wegwahl), nach dem Scannen „Signal fragt jetzt auf
  deinem Handy, ob es den Verlauf überträgt“ mit dem gewählten Verlauf, dann die Frage „Erkennen“ für Signal; die Zeile
  „Verlauf: 30 Tage, wird nachts geladen“; „Älteren Verlauf laden“ sagt, dass Signal nur beim Verknüpfen liefert.
- `PUT bridges/recognition { allowed, network? }` → `{ recognition, recognitions }`; Vorschläge mit `via: own_signal`.
- **Signal-Chats:** Logo (blaue Sprechblase) und Chip, Hinweis „Sicherheitsnummern prüfst du in der Signal-App …“ oben,
  der Timer verschwindender Nachrichten als `disappearingS` (beliebige Dauer, nur in Signal änderbar — hier läuft nichts
  ab, die Brücke löscht selbst), seine Änderung als Systemzeile `disappearing` mit `network`, eine Einmal-Ansicht als
  Platzhalter `view_once` („Einmal-Ansicht. Öffne sie in Signal.“), Sticker als Bild.
- **Verwaltung:** Zeile Signal in der Karte „Brücken“, Schalter **„Animierte Sticker umwandeln“** (Standard aus:
  Standbild; `PUT admin/bridges { animatedStickers }`, gilt für Brücken, die umwandeln — Telegram folgt), Hinweis, wenn die
  `docker-compose.yml` des Servers Signal noch nicht kennt (`networks[].needs`).
- Tests `test/signal.test.js`; `tools/testing/mock-bridges.js` kennt Version 10.

## 1.22.0
**„Wer sieht dein Bild?“ aus dem Profil** (GateControl mit `gc.users.setAvatarVisibility` / `adoptAvatarVisibility`,
feature-erkannt; ältere Server: alles wie bisher). `server/avatarvis.js`.
- `people.users` holt auf solchen Servern jedes Bild mit `avatarVisibility` (`gc.users.list({ unmasked: true })`) und die
  Familiengruppen von GateControl (`gc.groups`, Art `family`, direkte Mitglieder) — Cache 10 s, geleert von den Hooks
  `profileChanged` (`avatar`, `displayName`) und `groupsChanged`.
- `social.maskUsers` entscheidet je Betrachter: `all`, `contacts` (Familie + aktive Mitglieder eines gemeinsamen Chats oder
  einer Gruppe), `family`, `self`; die Person selbst immer, eine Sperre verbirgt in beide Richtungen.
- Push: das Bild des Absenders nur für Empfänger, die es sehen dürfen (eigene Gruppe je Empfänger-Art).
- `GET me`: `avatarInProfile: true`; `prefs.privacy.avatar` spiegelt das Profil für ältere Apps (`contacts` → `family`,
  `self` → `nobody`), `prefs.privacy.avatarProfile` trägt den echten Wert. `PUT/PATCH prefs { privacy: { avatar } }` wird
  ans Profil weitergeleitet (`nobody` → `self`).
- Beim Start einmal (`settings.avatar_profile_adopted`): `privacy.avatar` `family`/`nobody` je Person ins Profil
  (`adoptAvatarVisibility`, nur solange dort nichts gewählt ist); ein Fehler lässt es für den nächsten Start offen.

## 1.21.0
**Personen zusammenführen** („Chats v2 – Teil B“). Feature-Wort `chat_people` (für dieselben Personen wie `bridge_chats`);
Clients schicken `?people=1` neben `?bridged=1`. Vorschläge brauchen GateControl mit `gc.bridges` Version 8
(`matchAccounts`), die Frage beim Verknüpfen Version 9 (`recognition`); von Hand zusammenführen geht ab Version 3.
Migration 013 (`persons`, `person_ways`, `person_hints`, Index `messages_conv_time`). `server/persons.js`, `ui/persons.js`.
- **Personen** (nur in der Sicht des Betrachters): der Chat mit einem GateControl-Konto und Brücken-Einzelchats (WhatsApp,
  später Signal/Telegram) als eine Person. `GET conversations?people=1` zeigt einen Eintrag je Person — die Sicht des
  führenden Chats (GateControl-Chat, sonst der älteste Weg) mit Name, Bild, Ungelesen aller Wege, neuester Nachricht und
  `person { id, name, nameFrom, userId, names, ways, reply, conversationId }`; die übrigen Wege in `folded`. Ein
  GateControl-Chat entsteht beim Zusammenführen, falls keiner da ist (ohne Nachricht — die andere Seite sieht nichts).
  Gruppen und Kanäle nie (`409 cannot_merge`, `reason` `group` | `channel` | `not_direct` | `two_accounts` | `one_way`).
- **Gemeinsamer Verlauf** `GET persons/:id/messages` (`before` / `after` / `around` über alle Wege nach Zeit,
  `changedSince`, `way=`), jede Nachricht mit `way` (bei `?people=1` auch in allen anderen Antworten); `read`, `search`.
- **Antwortweg** ohne Wahl: der Weg der neuesten eingehenden Nachricht, Gleichstand und ohne eingehende GateControl; ein
  Brückenweg, der gerade nicht senden kann, weicht GateControl. Eine Antwort auf eine Nachricht (`replyTo`) geht über
  deren Weg. `POST persons/:id/messages` → `{ message, way, conversationId }`.
- **Für die Person:** Stumm, Benachrichtigungen und Archiv werden auf alle Wege übertragen (auch nach `PATCH
  conversations/:id` / `…/archive` eines Weges); Push „<Name> · über WhatsApp“ / „… · über GateControl“ mit
  `data.person { id, conversationId }`.
- **Vorschläge** `GET persons/suggestions` aus `gc.bridges.matchAccounts` (höchstens alle 10 Minuten je Person und Netz;
  stark vor mittel, nur die Zuordnung, nie eine Nummer), `POST persons/suggestions/:id { action: later | never }` (7 Tage /
  für immer); eine zurückgenommene Zustimmung nimmt den Vorschlag weg. **Mail-Adressbuch als Hinweis nicht gebaut:** dafür
  bräuchte das Plugin die E-Mail-Adresse des Kontos, die `gc.users` / `gc.profile` nicht herausgeben.
- **Von Hand:** `GET persons/candidates?conversationId=`, `POST persons { conversationIds, userId?, name? }`, `PATCH
  persons/:id { name | notify | mutedUntil }`, `POST persons/:id/archive`, `DELETE persons/:id/ways/:conversationId`
  („Trennen“, nichts geht verloren; dieser Vorschlag kommt nicht wieder), `DELETE persons/:id`.
- **Erkennung beim Verknüpfen:** `GET bridges` → `recognition { available, network, asked, allowed }`, `PUT
  bridges/recognition { allowed }` (die Zustimmung „an meinem verknüpften WhatsApp“ des Profils); das Portal fragt nach dem
  Verknüpfen von WhatsApp einmal.
- **Portal:** Vorschlag-Karte über der Liste, Dialog „Zu einer Person zusammenführen?“ mit Namenswahl, Logos der Wege hinter
  dem Namen und an jeder Nachricht, Quellen-Chips, Platzhalter „Nachricht über …“ und die Zeile zur
  WhatsApp-Verschlüsselung, „Wege von …“ mit „Trennen“, „Mit Person zusammenführen …“ in der Chat-Info.
- Testattrappe: `gc.bridges` Version 8 (`host.bridges.accounts`) und 9 (`recognition`). Tests: `test/persons.test.js`.

## 1.20.0
**Brücken: WhatsApp-Kanäle, Gruppen „nur Admins“, Format, Link-Vorschau, Reaktionen in Kanälen** („Chats v2 – Teil A“).
Wirkt mit einem GateControl mit `gc.bridges` Version 7 (Vorschau); ältere Server ändern nichts. Feature-Wort
`bridge_channels`. Migration 012 (`conversations.bridge_channel`, `bridge_read_only`, `messages.ext_preview`).
- **Kanäle** (`chat.channel`): eigene Unterhaltung mit `bridge_channel = 1`, stumm angelegt (`members.notify = 'none'`,
  die Glocke schaltet Push je Kanal ein; Push-Titel „<Kanal> · Kanal über WhatsApp“, ohne Antworten-Knopf). Ein Client
  mit `?channels=1` bekommt sie nicht mehr in `GET conversations` (also nicht in „Ungelesen“ und im Zähler), dafür dort
  `channels: { count, unread }` und die neue Route `GET channels`. Ältere Clients sehen Kanäle weiter als Chat, nur lesen.
  Beiträge des Kanals (`sender.channel`) sind Texte bzw. Dateien statt grauer Brücken-Meldungen; Bearbeiten und Löschen
  des Kanals kommen an. Senden: `409 bridge_read_only` (`reason: channel`).
- **Gruppen, in denen nur Admins schreiben** (`chat.readOnly`): bleiben unter „Chats“, `can.send: false`,
  `can.sendReason: "admins_only"`; Reagieren geht weiter.
- **Format und Links:** `marks` (fett, kursiv, durchgestrichen, Code, Link nur http(s)) aus GateControl, im Meta
  verschlüsselt; die Nachricht trägt `marks`. Das Portal zeigt Format und macht Adressen in **allen** Chats klickbar
  (DOM-Aufbau, nie `innerHTML`).
- **Link-Vorschau:** `preview { url, title, description, site, image }`; das Vorschaubild holt das Plugin über den
  vorhandenen Medienweg (`gc.bridges.media.fetch`, Virenscan, Medienbereich `bruecken`), auch im Verlauf sofort (klein).
- **Reaktionen in Kanälen:** nur die eigene (die Brücke liefert keine Zähler). Lehnt die Brücke eine ab (sofort oder als
  `status failed` der Reaktion), wird sie zurückgenommen und Reagieren in Kanälen dieses Netzes abgeschaltet und gemerkt
  (Einstellung `bridgeChannelReactOff`, Protokoll `bridge_channel_react_off`) – bis die Brücke eine andere Version hat.
  `bridge.reactions: "own" | "off"`, `can.react`. Fehlgeschlagene Reaktionen in Chats werden ebenfalls zurückgenommen.
- **Portal:** Eintrag „Kanäle“ über der Liste (grauer Punkt bei Neuem) → Seite „Kanäle“; Kanalansicht nur lesen mit
  Hinweisleiste, Glocke und Leiste „Nur lesen“; Gruppen „nur Admins“ mit Leiste; Blase mit Link-Vorschau; Logo des
  Messengers statt „WA“ an Bildern und Zeilen.
- Testattrappe: `gc.bridges` Version 7 (`host.bridges.chat(userId, { channel, readOnly })`).

## 1.19.1
**Brücken: Profilbilder, die einmal nicht kamen, kommen nach; Initialen ohne halbe Emojis** (zweiter Praxistest: ein
WhatsApp-Chat „Schatzimausi 💕“ zeigte „S“ mit Fragezeichen-Raute und kein Profilbild).
- **Profilbilder:** Ein Bild eines Chats oder Kontakts, das `gc.bridges.media.fetch` nicht endgültig ablehnte (Brücke weg,
  eine Antwort des Homeservers, die GateControl nicht annahm – vor GateControl 1.278.1 jede ohne Content-Length), galt
  nach 6 Läufen als erledigt (`bridge_avatar_got` / `avatar_got` = Referenz ohne Datei) und wurde nie wieder angefragt,
  erst bei einem neuen Bild. Jetzt wartet es mit wachsendem Abstand (5 min, verdoppelt, höchstens 6 h, nur im Speicher)
  und wird nie endgültig aufgegeben; nur eine endgültige Antwort (`gone`, `type`, `too_large`, `infected`, `quota`,
  kein Bild) beendet es. Beim Start werden Bilder, die als erledigt ohne Datei gelten, einmal zurückgesetzt und neu
  geholt (auch die von 1.19.0 aufgegebenen). Das Protokoll `bridge_picture_failed` nennt weiter den Grund (bei
  vorläufigen Fehlern einmal nach 6 Läufen, `unavailable`).
- **Initialen (Portal):** `MS.initials` schnitt mit `charAt` ein Emoji in der Mitte des Surrogatpaars ab („S\uD83D“,
  angezeigt als Fragezeichen-Raute). Jetzt ganze Zeichen (NFC, Codepunkte samt kombinierenden Zeichen), nur Buchstaben
  und Ziffern (`\p{L}`/`\p{N}`): „Schatzimausi 💕“ → „S“, „Ä Ö“ → „ÄÖ“, „van der Berg“ → „VB“; nur Emoji → kein Text,
  der Avatar zeigt das neue Symbol `person`.
- Tests: `test/bridgepictures.test.js` (vorher rot), `test/initials.test.js`.

## 1.19.0
**Brücken: Namen ohne Telefonnummer, kein endloses „wird geladen …“** (erster echter Test über WhatsApp). Läuft mit jedem
GateControl mit `gc.bridges` ab Version 3; die Namen aus dem Adressbuch brauchen Version 6 und Mail ≥ 1.16.0.
- **Namen:** mautrix-whatsapp nennt einen Kontakt, dessen Namen es noch nicht kennt, nach seiner Nummer
  („+49… (WA)“, Vorlage `{{or .BusinessName .PushName .Phone …}} (WA)`) – und der Einzelchat übernimmt den Namen. Das
  Plugin nimmt so einen Namen nicht mehr an (`util.bridgeName`: „ (WA)“ fällt weg, eine Nummer – auch die gekürzte mit
  „∙“ – ist kein Name) und korrigiert gespeicherte Titel und Kontaktnamen einmal je Start (`bridgechats.fixNames`,
  Protokoll `bridge_names_fixed`, Live-Ereignis `conversation.update { reason: "title" }`). Ein Einzelchat heißt jetzt
  zuerst wie im eigenen Adressbuch der Person (Mail `contacts_phones` + `gc.bridges.matchNumbers` – die Nummer bleibt
  zwischen Mail und GateControl, 10 min im Speicher), dann wie der öffentliche Name des Kontakts, sonst „WhatsApp-Kontakt“
  (`bridgechat.unknown_contact`, Gruppen „WhatsApp-Gruppe“). Auch in „Neuer Chat“ und bei der Nummern-Abfrage nie eine
  Nummer als Name.
- **Dateien:** Eine Ablehnung von `gc.bridges.media.fetch`, die keine endgültige ist und nicht „Brücke weg“ heißt
  (z. B. eine Antwort des Homeservers, die GateControl nicht liest, oder eine abgelaufene Host-Anfrage), ließ den
  Platzhalter bisher bis zu drei Tage „wird geladen …“ stehen – ohne Protokoll und so, dass alle folgenden Dateien
  ebenfalls warteten. Jetzt: höchstens 5 Läufe, dann `failed` / `unavailable` mit `retry: true`
  (`bridge.placeholder.retry`), die nächsten Dateien werden weiter geholt; „Brücke weg“ (`ERR_BRIDGE_UNREACHABLE`,
  `ERR_BRIDGES_UNAVAILABLE`, `ERR_BUSY`, `ERR_RATE_LIMIT`) wartet wie bisher. `POST messages/:id/fetch` holt eine
  solche Datei erneut (Portal: „Erneut versuchen“). Jede Ablehnung steht einmal je Stunde und Art im Log des Plugins
  („bridge file not fetched“, Code und Grund), das Protokoll `bridge_media_failed` nennt beim Aufgeben den Code.
- Testattrappe: `host.bridges.failFetch = { code, reason, times? }` (tools/testing/mock-bridges.js).

## 1.18.0
**Brücken, Stufe 4c: „Neuer Chat“ mit Kontakten statt getippter Nummern.** Wirkt nur auf einem GateControl mit
`gc.bridges` Version 6 (Vorschau); das Adressbuch kommt aus Mail ≥ 1.16.0. Neues Recht: `gatecontrol-mail:contacts_phones`
in `permissions.services` (nur Lesen der eigenen Kontakte der Person).
- **Drei Abschnitte unter einem Suchfeld** (`server/contactchat.js`, `GET contacts/new-chat?q=&network=whatsapp`):
  **GateControl** (Konten wie bisher), **WhatsApp** (die Kontakte, die die Brücke selbst hält – `gc.bridges.contacts`;
  die Apps bekommen Name, Profilbild, sofern schon geholt, bestehenden Chat und eine versiegelte Kennung, **keine
  Nummer**), **„Aus deinem Adressbuch“** (Mails Dienst `contacts_phones`: eigene Kontakte mit Telefonnummer, die
  Nummern gehören der Person und gehen an die Apps). Die Suche läuft über alle drei; sieht sie wie eine Nummer aus,
  wird die letzte Zeile „… bei WhatsApp prüfen“.
- **Zusammengeführt auf dem Server über die Nummer** (`gc.bridges.matchNumbers` – nur gegen die Liste der Brücke, keine
  Anfrage an WhatsApp): Steht eine Adressbuch-Nummer auch in WhatsApp, erscheint die Person einmal unter WhatsApp, mit
  dem Namen aus dem Adressbuch und „auch in deinem Adressbuch“.
- **Antippen:** WhatsApp-Kontakt → `POST bridges/:network/chats { ref }`, der Chat geht sofort auf, nichts wird gezählt.
  Adressbuch-Nummer → `{ contactId, phoneKind }`: genau diese Nummer wird geprüft und zählt in der Bremse aus 1.16.0
  (gemeinsame Grenze, Voreinstellung 10 je Stunde). „Nicht bei WhatsApp“ merkt sich das Plugin **30 Tage** – nur
  Kontakt-ID, Nummernart und Datum, keine Nummer (Migration 011, Tabelle `bridge_not_on`); beim Trennen gelöscht.
  Bestehende Chats („Chat öffnen“) fragen niemanden.
- **Zustände:** Brücke nicht erreichbar, abgemeldet („Neu verknüpfen“), Kind ohne Freigabe (nur GateControl), Mail
  fehlt oder ohne Kontakte (kein Adressbuch-Abschnitt). Ohne WhatsApp fehlen Adressbuch und „Nummer eingeben“.
- **Portal** (`ui/ncontacts.js`, `window.MSContacts`): „Neuer Chat“ › Person nach dem freigegebenen Entwurf – Suchfeld,
  drei Abschnitte mit je drei Zeilen und „Alle … anzeigen“, Nummernauswahl in der Zeile (Mobil zuerst, Festnetz
  ausgegraut), Prüfen/Gefunden/Nicht bei WhatsApp/Zu viele Prüfungen in der Zeile, „Nicht dabei? Nummer eingeben“
  öffnet den Dialog aus 1.16.0, Datenschutzsatz über der Fußzeile; am Handy ein Blatt von unten.
- **Feature-Wort** `bridge_contacts` in `GET me` – nur bei Personen mit Verknüpfung und nur mit `gc.bridges` Version 6.
- **Protokoll:** neue Stufe „Hinweis“ (Migration 011 baut die Tabelle `log` neu) mit „WhatsApp-Nummer geprüft“, Quelle
  und Ergebnis – ohne Nummer und Namen.
- Tests: `test/contactchat.test.js` (Abschnitte, Zusammenführen, Bremse, Merker, Zustände) gegen den Mock-Host
  `gc.bridges` Version 6 (`tools/testing/mock-bridges.js`).

## 1.17.0
**Brücken, Stufe 5: älterer Verlauf, Medien auf einem Speicherziel, Handy-Warnung, „Brücke veraltet“.** Jetzt
**GateControl ≥ 1.204.0** (Medienbereiche, `plugin.json` `media.areas`); das meiste wirkt nur auf einem GateControl mit
`gc.bridges` Version 5 (dort eine Vorschau), auf älteren bleibt alles wie in 1.16.0. Kein neues Recht.
- **Älterer Verlauf** (`server/bridgehistory.js`, Migration 010): Was WhatsApp beim Verknüpfen mitschickt, übernimmt
  GateControl je nach Wahl der Person – **Aus, 30 Tage (Voreinstellung) oder Alles** (`GET bridges` → `history`,
  `PUT bridges/history { days: 0 | 30 | -1 }`). Das Plugin ordnet ihn **nachts in kleinen Portionen** ein (100
  Ereignisse je Minute, im Fenster der Brücken-Karte, Voreinstellung 01:00–05:00 in der Zeitzone des Update-Fensters),
  ohne Push, als gelesen, mit einem `conversation.update { reason: "history" }` je Chat. Kommt vorher eine neue
  Nachricht in einem dieser Chats, liefert GateControl dessen Verlauf direkt davor – die Reihenfolge stimmt, nichts doppelt
  (Ereignis-ID je Chat).
- **Dateien aus dem Verlauf nur auf Abruf:** Platzhalter `state: "on_request"` („älterer Verlauf · Laden“),
  `POST messages/:id/fetch?bridged=1` holt die Datei (Virenscan wie immer). Alte WhatsApp-Dateien sind bei WhatsApp oft
  nicht mehr da, jeder Abruf ist ein Scan und ein Schreibvorgang auf der langsamen Platte.
- **Medien auf einem Speicherziel:** Dateien und Bilder aus überbrückten Chats liegen im Medienbereich
  **„bruecken“** (versiegelt: am Ziel immer verschlüsselt). Ort wählen und umziehen unter Einstellungen › Plugins ›
  Messenger › Speicherorte – dieselben Ziele wie bei Drive (Ordner, SMB, WebDAV, S3); die Brücken-Karte zeigt Ort, Größe
  und Umzug. Die Datenbank bleibt auf dem Server.
- **„Handy seit N Tagen nicht gesehen“:** Die Brücke warnt nach 12 Tagen ohne Handy (WhatsApp trennt nach etwa 14).
  Einmal je Stunde fragt das Plugin den Zustand aller Verknüpfungen ab (`gc.bridges.health`), schickt **einmal** einen
  Push (neues Thema „Verknüpfte Dienste“) und zeigt den Hinweis in „Verknüpfte Dienste“ (`networks[].phone { offline,
  days, leftDays }`); die Karte zählt die Personen (ohne Namen).
- **„Brücke veraltet“** auch, wenn WhatsApp die Version der Brücke ablehnt (`clientOutdated`); läuft die Brücke nicht
  mit der vorgesehenen Version, sagt die Karte, dass das Update-Skript sie beim nächsten Lauf umstellt.
- **Brücken-Karte:** neuer Abschnitt „Älterer Verlauf“ (Schalter, Nachtfenster, was wartet, Hinweis zur Platte), in „Wo
  liegen die Daten?“ die Zeilen „Medien und Anhänge“ und „Sicherungen des Brücken-Zustands“ (täglich, verschlüsselt, im
  GateControl-Backup, zuletzt …) mit **„Jetzt sichern“**, und wie viele Kopien im internen Matrix-Server nach der
  Übernahme gelöscht wurden.
- **`features.bridge_history`** für Personen mit Verknüpfung, wenn GateControl Verlauf kann.
- **Datenschutz:** Eine Verknüpfung heißt jetzt mit GateControls Kennung (HMAC je Person) statt mit der Kennung der
  Brücke – die ist bei WhatsApp die Telefonnummer. Was ältere Versionen davon in `bridge_links.login_id` hielten, wird
  beim Start durch einen Schlüssel-Hash ersetzt; beim nächsten Blick auf die Verknüpfungen steht dort GateControls
  Kennung. Trennen geht weiter über `DELETE bridges/:network/logins/:id`.

## 1.16.0
**Neuer WhatsApp-Chat per Nummer** – der Dialog im Portal und was die Apps dafür brauchen. Weiterhin
**GateControl ≥ 1.193.0**; zu sehen nur auf einem GateControl, das Nummern über die Brücke prüfen kann (`gc.bridges`
Version 4, dort eine Vorschau). Kein neues Recht.
- **Portal** (`ui/newchat.js`): in „Neuer Chat“ unter den Reitern die Zeile „WhatsApp-Chat mit Nummer“ (nur wenn
  verknüpft, bei Kindern nur mit dem zweiten Elternschalter); der Dialog „Neuer WhatsApp-Chat“ mit Ländervorwahl (+49
  voreingestellt), „Wird geprüft als …“, wird geprüft, gefunden, „Chat gibt es schon“ → „Chat öffnen“, kein WhatsApp,
  ungültig, zu viele Prüfungen mit Uhrzeit, Brücke nicht erreichbar, abgemeldet → „Neu verknüpfen“, von den Eltern
  gesperrt; Datenschutzsatz; auf schmalen Bildschirmen als Blatt von unten. Danach öffnet sich der Chat mit der Zeile
  „Neuer Chat über WhatsApp mit …“ (nur auf dieser Seite, nicht gespeichert).
- **`GET bridges`**: je Dienst `newChat { available, reason, limit: { perHour, left, retryAfterS } }`; `reason` `off`,
  `unlinked`, `child_locked`, `child_new_chat_off`, `logged_out`, `unreachable`.
- **`POST bridges/:network/resolve`** antwortet zusätzlich `avatarUrl` und `existing: { conversationId }` – ein hier per
  Nummer begonnener Chat wird wiedererkannt (Schlüssel-Hash der Nummer mit dem Schlüssel des Plugins, Migration 009;
  gelöscht beim Trennen des Dienstes), ohne WhatsApp zu fragen und ohne zu zählen. Neue Fehler `409 bridge_logged_out`,
  `403 child_new_chat_off`; `429 rate_limited` nennt `perHour`; nach 15 s ohne Antwort `503 bridge_unreachable`.
- **Bremse:** 10 Prüfungen je Person und Stunde (vorher 10 in 10 Minuten), vom Administrator in der Karte „Brücken“
  einstellbar (1–60). Ungültige Nummern, Chats, die es schon gibt, und eine Brücke, die nicht antwortet, zählen nicht;
  „Chat starten“ für eine gerade gefundene Nummer auch nicht. GateControls eigene Grenze (20 je Stunde) bleibt.
- **Kinder:** zweiter Elternschalter „Neue Chats per Nummer“ je Kind und Dienst (Familie ab 1.25.0, Dienst
  `bridge_child_set` mit `newChat`, `bridge_children` mit `newChat`), Voreinstellung aus; nur zusammen mit der Freigabe
  des Dienstes. Ohne neue Familie-Version bleibt er für Kinder aus. Antworten in bestehenden Chats bleiben unberührt.
- **`features.bridge_new_chat`** schon, sobald die Person einen Dienst verknüpft hat (nicht erst mit einem Chat), damit
  der erste Chat ein eigener sein kann.

## 1.15.0
Vierte Baustufe der **Brücken zu anderen Messengern** (WhatsApp): **Bilder, Videos, Sprachnachrichten und Dateien**,
Profilbilder und die Schnittstelle für einen **neuen Chat per Nummer**. Weiterhin **GateControl ≥ 1.193.0**; alles davon
erscheint nur auf einem GateControl, das Brücken mit Dateien anbietet (`gc.bridges` Version 4, dort eine Vorschau).
Kein neues Recht.
- **Dateien herein** (`server/bridgemedia.js`, Migration 008): Ein Bild, Video, eine Sprachnachricht, Datei oder ein
  Sticker eines Kontakts erscheint zuerst als „wird geladen …“ und wird dann über GateControl in die Medienablage des
  Plugins geholt – mit dem **Virenscan** wie bei eigenen Anhängen („Wird geprüft …“, gesperrt) – und wird zu einer
  normalen Nachricht mit Anhang. Größer als die Grenze für Anhänge, eine Art, die das Plugin nicht annimmt, Schadsoftware
  oder bei der Brücke nicht mehr vorhanden: Die Zeile bleibt und sagt, warum. Ein **Standort** öffnet die Kartenansicht.
  Geholt wird nacheinander und außerhalb der Ablage der Nachrichten (langsame Platte), die Datei liegt nur einmal in
  GateControl.
- **Dateien hinaus:** Bilder, Videos, Sprachnachrichten und Dateien gehen in einen überbrückten Chat, sobald der
  Virenscan fertig ist (vorher `423 scan_pending`) – nur in Arten, die WhatsApp annimmt (`409 bridge_media_type`, z. B.
  Sprachnachrichten im WebM-Format). `409 bridge_text_only` gilt nur noch für GateControl-Extras.
- **Profilbilder:** das Bild des Kontakts bzw. der Gruppe in der Chatliste (`avatarMediaId`), das eines Kontakts in
  Gruppen, sobald eine Nachricht von ihm gezeigt wurde. Nur die verknüpfte Person darf sie laden.
- **Neuer Chat per Nummer – nur die Schnittstelle:** `POST bridges/:network/resolve` und `POST bridges/:network/chats`
  (README), nur für die verknüpfte Person, Kinder nur mit Freigabe, höchstens 10 Nummern in 10 Minuten; die Nummer wird
  weder protokolliert noch gespeichert. Eine Oberfläche dafür kommt später.
- **Apps:** `GET me` `features.bridge_media` und `features.bridge_new_chat` nur bei Personen mit überbrückten Chats;
  `conversation.bridge.supports` nennt die Dateiarten, `bridge.mediaTypes` die Formate.
- **Portal:** Anhänge in überbrückten Chats wie in eigenen, die Büroklammer (nur Dateien) und Sprachnachrichten in einem
  Format, das WhatsApp annimmt; Profilbilder in der Chatliste. Keine neuen Dialoge.

## 1.14.0
Dritte Baustufe der **Brücken zu anderen Messengern** (WhatsApp): die **Chats selbst**. Weiterhin **GateControl ≥
1.193.0**; alles davon erscheint nur auf einem GateControl, das Brücken mit Nachrichten anbietet (`gc.bridges`
Version 3, dort eine Vorschau). Kein neues Recht.
- **Chats über eine Brücke** (`server/bridgechats.js`, Migration 007): Ein Chat mit einem Kontakt oder einer Gruppe
  des anderen Dienstes erscheint in der Chatliste, sobald dort eine **neue Nachricht** eintrifft (älterer Verlauf wird
  nicht geladen). Er gehört **nur der verknüpften Person** – kein anderes Familienmitglied und kein Administrator
  sieht ihn, bekommt ein Ereignis oder eine Push-Mitteilung dazu. Die Gegenseite sind Kontakte dieser Person
  (`bridge_contacts`, Name verschlüsselt), keine Konten.
- **Was geht:** Text, Antworten mit Zitat, Reaktionen, Bearbeiten, Löschen für alle, Lesebestätigung und
  „schreibt …“ (nur von Personen, die das teilen) – in beide Richtungen. Zu jeder eigenen Nachricht der Zustand:
  gesendet, zugestellt, gelesen oder **nicht gesendet** mit Grund und „Erneut senden“. Was man am Handy im Dienst
  selbst schreibt, erscheint als eigene Nachricht.
- **Was noch nicht geht:** Bilder, Videos, Sprachnachrichten und Dateien – bis dahin steht im Chat eine Zeile
  „Bild · Name – folgt; in WhatsApp ansehen“, nichts wird verschluckt. GateControl-Extras (Abstimmungen, Termine,
  Live-Ankunft, Haus-Aktionen, Karten, Standort), selbstlöschende Nachrichten und Änderungen an Titel oder
  Mitgliedern gibt es in solchen Chats nicht (`409 bridge_text_only`). Keine Warteschlange: Ist die Brücke nicht
  erreichbar, wird nichts angenommen.
- **Portal:** Kennzeichen des Dienstes am Profilbild, Filter je Dienst, die Zeile „Dieser Chat läuft über WhatsApp –
  nicht nur über deinen Server“ mit Erklärung beim ersten Öffnen, die Zustände „Brücke nicht erreichbar“,
  „abgemeldet“ (mit „Neu verknüpfen“), „nicht verknüpft“, „gesperrt“; in der Eingabezeile nur Text. In der Chat-Info
  steht für solche Chats nicht mehr, dass die Nachrichten nur auf dem eigenen Server liegen.
- **Trennen** beendet die Zustellung; die Chats bleiben lesbar. **Kinder:** ohne Freigabe der Eltern kommt nichts an
  und geht nichts hinaus; wird die Freigabe zurückgenommen, sind die Chats nur noch lesbar.
- **Apps:** `GET me` `features.bridge_chats` nur bei Personen mit solchen Chats; überbrückte Chats gibt es in der API
  nur mit `?bridged=1` (README „Chats over a bridge“). Ältere Apps zeigen sie nicht und stellen sie deshalb auch
  nicht falsch dar.
- **Administration:** Die Karte „Brücken“ nummeriert die Schritte und sagt deutlich, dass nach dem Hauptschalter
  jeder Dienst einzeln eingeschaltet werden muss; sie meldet, wenn der Vermittler für die Chats in der
  docker-compose.yml des Servers fehlt, und zeigt, wann die Brücken zuletzt etwas zugestellt haben (nur Zahlen).

## 1.13.0
Zweite Baustufe der **Brücken zu anderen Messengern** (WhatsApp): die Seite zum Verknüpfen im Portal, die Schalter der
Eltern im Familien-Plugin, und Zurücknehmen trennt. Weiterhin **GateControl ≥ 1.193.0**; alles davon erscheint nur auf
einem GateControl, das Brücken anbietet (dort eine Vorschau) und sie eingeschaltet hat. Kein neues Recht.
- **Portal › Chats › Einstellungen › „Verknüpfte Dienste“** (`ui/bridges.js`): je Dienst der Zustand – noch nicht
  verknüpft, **verknüpft** seit …, **abgemeldet** (der Dienst hat das Gerät entfernt; „neu verknüpfen“ mit einem neuen
  Code), **Fehler**, für ein Kind **gesperrt**, Brücke startet / antwortet nicht – und **Trennen**. Vor dem ersten
  Verknüpfen stehen die Hinweise auf einer Seite und werden bestätigt (kein offizielles Programm, Sperr-Risiko, Handy
  alle 14 Tage online, die Verschlüsselung endet an der Brücke am Server). Verknüpfen **mit Code** (Nummer eingeben,
  achtstelligen Code in WhatsApp eintippen – der Weg für „nur ein Handy“) oder **mit QR-Code** (zweiter Bildschirm);
  die Seite wartet auf die Bestätigung am Handy. Schließen bricht eine laufende Anmeldung ab. Der Eintrag erscheint
  nur, wenn `GET me` `features.linked_services: true` meldet (Brücken angeboten, eingeschaltet, ein Dienst an).
- Ein QR-Schritt trägt zusätzlich `display.matrix { size, rows }` – die Module des Codes, vom Server berechnet
  (`server/vendor/uqr.js`, uqr 0.1.2, MIT); die Seite zeichnet daraus, nie aus einer Bild-Adresse. Die Apps zeichnen
  weiter aus `display.data`.
- **Kinder: Zurücknehmen trennt.** Nimmt ein Elternteil die Freigabe zurück, wird die Verknüpfung des Kindes bei
  diesem Dienst beendet (`gc.bridges.unlinkFor`, GateControl mit `gc.bridges.version` ≥ 2: prüft, dass der Elternteil
  gerade handelt, lehnt Administratoren als Ziel ab und schreibt es ins Aktivitätsprotokoll). Auf einem älteren
  GateControl bleibt die Verknüpfung bestehen, bis das Kind oder der Dienst sie beendet – die Antwort sagt es
  (`unlinked: { whatsapp: false }`). `GET bridges/children` nennt je Kind zusätzlich `linked` (ob ein Konto verknüpft
  ist – nie welches), `PUT bridges/children/:userId` antwortet `{ child, unlinked }`.
- **Dienste für das Familien-Plugin** (dort ab 1.23.0 die Karte „Andere Messenger“): `bridge_children` und
  `bridge_child_set`, nur vom Familien-Plugin, `user` = der Elternteil; der Messenger prüft Elternteil und Kind selbst
  gegen `family_roles`. Ohne eingeschaltete Brücke `available: false`.
- **Admin-Karte „Brücken“:** Zustand **Veraltet** (die Brücke läuft mit einem anderen Abbild, als GateControl
  vorsieht – mit dem Hinweis, die `docker-compose.yml` des Servers zu ersetzen), der Hinweis „Konfiguration fehlt“,
  und statt einer geschätzten Zahl zum Speicherbedarf: der Hinweis, dass die Obergrenzen vorläufig sind und wie am
  Server gemessen wird (`./update.sh bridges-probe`) bzw. das Ergebnis der letzten Messung (Speicher je Container,
  geschriebene Daten).
- `GET bridges` nennt `location` und je Dienst `outdated`, `version`, `wantVersion`.
- Noch **nicht** enthalten: die fremden Chats selbst und die Seiten in den Apps. `features.bridges` bleibt `false`.
- Mock-Host: `tools/testing/mock-bridges.js` kennt `unlinkFor`, `outdated`, die Messung (`setHost({ probe })`),
  `host.bridges.acting(userId, fn)` und ein GateControl ohne `unlinkFor` (`bridges: { version: 1 }`).

## 1.12.0
Erste Baustufe der **Brücken zu anderen Messengern** (zuerst WhatsApp, auch Konten der WhatsApp-Business-App). Braucht
weiterhin **GateControl ≥ 1.193.0**; die Brücken selbst gibt es nur auf einem GateControl, das sie anbietet (dort eine
Vorschau, `gc.bridges`) – überall sonst ändert sich nichts und die neue Karte bleibt verborgen. Neu beim Aktualisieren:
das Recht „Brücken zu anderen Messengern“ – das Update installiert sich deshalb nicht von selbst, ein Admin muss es
bestätigen.
- **Admin-Seite „Übersicht“, Karte „Brücken zu anderen Messengern“:** Schalter für die Brücken (standardmäßig aus), der
  Ort (Server), wo Datenbank und Sitzungsschlüssel liegen, je Brücke Zustand (Aus / Startet / Läuft / Fehler), Version,
  tatsächlich belegter Arbeitsspeicher und wie viele Personen verknüpft sind; ein Hinweis, wenn die
  `docker-compose.yml` des Servers den Dienst noch nicht kennt oder das Update-Skript zu alt ist. Keine Nummern, keine
  Kontakte, keine Inhalte.
- **Eigenes Konto verknüpfen** (App-API, README „Bridges to other messengers“): `GET bridges`, Hinweise bestätigen
  (`POST bridges/:network/consent`), Anmelden mit Kopplungscode oder QR-Code (`POST bridges/:network/login`, Schritte,
  Abbrechen), Trennen. Zustände je Verknüpfung: verbunden, verbindet, **abgemeldet** (der Dienst hat das Gerät
  entfernt), Fehler. Jede Person nur für sich – GateControl lehnt alles andere ab.
- **Kinder-Konten** (Plugin Familie) sind gesperrt, bis ein Elternteil den Dienst für dieses Kind freischaltet
  (`GET bridges/children`, `PUT bridges/children/:userId`). Zurücknehmen verhindert neues Verknüpfen; trennen darf das
  Kind immer.
- Noch **nicht** enthalten: die fremden Chats selbst (Nachrichten, Medien), die Seiten dafür in den Apps und im Portal.
  `GET me` meldet deshalb weiter `features.bridges: false`.
- Migration 006 (`bridge_consent`, `bridge_grants`, `bridge_links`) – ohne Telefonnummern.
- Mock-Host: `tools/testing/mock-bridges.js` (GateControls `gc.bridges` samt Attrappe der Brücke, `opts.bridges`).

## 1.11.1

- Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0): `HANDBUCH.md` / `HANDBOOK.md` im Paket, in `plugin.json` unter `handbook`. Ältere GateControl-Versionen ignorieren es; die Mindestversion bleibt `>=1.193.0`.

## 1.11.0
- **Virenscan von GateControl** (README „Virus scan“). GateControl prüft ab der Version nach 1.222.0 jede Chat-Datei
  direkt nach dem Hochladen: Bilder, Sprachnachrichten, Dateien, Vorschaubilder, Storys und Gruppenbilder. Der Messenger
  übernimmt das Ergebnis je Datei (Migration 005) und zeigt es an der Nachricht als `media.scan { state, blocked,
  finding }`. Ältere GateControl-Versionen liefern kein `scan`: Dann ändert sich nichts. Die Mindestversion bleibt 1.193.0.
- **Nicht gesendet – Schadsoftware:** Eine Datei in Quarantäne wird nicht gesendet (`422 infected` mit dem Fund), eine
  nicht prüfbare, blockierte mit `423 scan_blocked`. Eine Datei, die noch geprüft wird (großes Video), geht raus und
  zeigt bis zum Ende der Prüfung „Wird auf Viren geprüft …“.
- **Datei gesperrt:** Eine gesperrte Datei hat keine Adresse, keine Vorschau und kein Push-Bild. Empfänger und Absender
  sehen „Datei gesperrt – Schadsoftware gefunden“ statt Bild, Player oder Datei. „In Drive speichern“ antwortet `423`.
  Eine nur markierte Datei bleibt nutzbar und zeigt eine Warnung.
- **Spätere Ergebnisse** (neuer Hook `mediaScanned`: Ende der Prüfung, nächtliche Nachprüfung, Freigabe oder Löschen durch
  einen Admin) aktualisieren die Nachricht: `message.update` mit `scan`, abrufbar über `messages?changedSince=`.
- **Portal:** „Nicht gesendet – Schadsoftware gefunden.“ beim Senden bzw. Hochladen, „Datei gesperrt“ und „Wird auf Viren
  geprüft …“ im Verlauf, „In Drive speichern“ nur für freie Dateien.

## 1.10.0
Braucht weiterhin **GateControl ≥ 1.193.0** und für die neue Funktion das Drive-Plugin (**Drive ≥ 1.4.0**). Neu beim
Aktualisieren: der Drive-Dienst „Datei in Drive ablegen“ (`gatecontrol-drive:save_file`) in den Berechtigungen – das
Update installiert sich deshalb nicht von selbst, ein Admin muss es bestätigen.
- **In Drive speichern:** Ein Foto, eine Sprachnachricht oder eine Datei aus einem Chat landet mit einem Tipp in der
  eigenen Drive – ohne Ordnerwahl unter **Meine Dateien › Messenger** mit dem Dateinamen (Fotos und Sprachnachrichten
  ohne Namen als „Foto 2026-10-27 14-30.jpg“ usw.), in den Apps auch in einem gewählten Drive-Ordner. Ist der Name
  schon vergeben, heißt die Datei „Foto (2).jpg“. Der Chat behält seine Datei (Drive bekommt eine Kopie). Erlaubt ist
  es, wo die Person die Datei auch herunterladen darf; Drive prüft Platz (Seat), Lizenz, Schreibrecht und Speicher selbst.
- App-API: `POST messages/:id/to-drive` `{ folderId? }` → `{ saved: { nodeId, name, where } }` (`where` z. B. „Meine
  Dateien › Messenger › Foto.jpg“); Fehler von Drive werden durchgereicht (`no_seat`, `not_licensed`, `forbidden`,
  `quota`, `not_found`, `invalid`, `upload_invalid`, `exists`), `drive_unavailable` ohne Drive, `rate_limited` nach
  20 Ablagen pro Stunde und Person. `GET me` hat `integrations.drive` (true, wenn Drive gerade Dateien annimmt) – nur
  dann zeigen die Apps die Aktion.
- **Portal:** „In Drive speichern“ im Menü einer Nachricht mit Foto, Sprachnachricht oder Datei; ein Hinweis nennt den
  Ort („Gespeichert in Meine Dateien › Messenger › …“) oder den Fehler.

## 1.9.2
- **Der zweite Chat „Familie“ verschwindet**: Familie (ab 1.15.2) schickt Regel-Nachrichten an einzelne Personen in den
  angehefteten Chat „GateControl“. Die Kanäle, die Familie dafür früher pro Person angelegt hat („Familie“ bzw.
  „Familie-Hinweise“, nur GateControl konnte dort schreiben), löscht der Messenger beim Start samt ihren Hinweisen; die
  Apps entfernen den Chat sofort. Die Familiengruppe und die Kanäle anderer Plugins bleiben.

## 1.9.1
- **Kein zweiter Chat „Familie“ mehr**: Der eigene, nur lesbare Kanal, in den Regeln von Familie Nachrichten an einzelne
  Personen schreiben, hieß wie die Familiengruppe „Familie“. Familie 1.15.1 nennt ihn „Familie-Hinweise“; der Messenger
  benennt beim Start die schon vorhandenen Kanäle einmal um (englisch „Family notices“). Andere Chats behalten ihren Namen.

## 1.9.0
Braucht weiterhin **GateControl ≥ 1.193.0**; die Gruppenchats für GateControl-Gruppen gibt es ab **GateControl 1.200.0**
(Gruppenverwaltung, `permissions.groups: "read"` – wird erkannt, nicht vorausgesetzt). Neu beim Aktualisieren: das Recht
„Gruppen lesen“.
- **Gruppenchats für GateControl-Gruppen** (Admin-Seite „Übersicht“): Der Administrator wählt Gruppen aus GateControls
  Gruppenverwaltung (GateControls Auswahldialog `GC.pickPrincipals`; ohne ihn eine Auswahlliste aus `gc.groups.list`).
  Für jede gewählte Gruppe hält der Messenger einen Gruppenchat aktuell: alle Mitglieder der Gruppe einschließlich ihrer
  Untergruppen (archivierte Untergruppen und gesperrte Konten nicht), der Pfad der Gruppe als Titel („Verwaltung ›
  Buchhaltung“; über 80 Zeichen ihr Name), Leitung, Vertretung und Gruppen-Admins als Chat-Admins. Wie bei der
  Familien-Gruppe können Mitglieder Mitglieder, Titel und Bild nicht ändern und den Chat nicht verlassen.
- Abgeglichen wird gleich nach der Auswahl, bei jeder Änderung in GateControl (Hook `groupsChanged`: Mitglieder, Rollen,
  Untergruppen, Umbenennen, Verschieben), nach einem Start und alle 6 Stunden – geschrieben wird nur, was sich geändert
  hat.
- **Abgewählt, archiviert oder gelöscht:** Der Chat bleibt als normaler Gruppenchat ohne Abgleich, Admins sind die
  bisherigen Leitungen (wie `release_group`); eine archivierte oder gelöschte Gruppe fällt aus der Auswahl. Beim Löschen
  gibt der Messenger den Chat schon vorher frei (Hook `groupDeleting`), der Löschdialog in GateControl nennt ihn
  („Gruppenchat <Titel> bleibt als normaler Chat ohne Abgleich“, Hook `groupUsage`).
- **Keine doppelte Familie:** Die Familien-Gruppe (Art Familie, vom Familie-Plugin gepflegt) wird hier nie abgeglichen –
  ihren Chat hält Familie selbst über `sync_group`. Wer sie trotzdem wählt, bekommt einen Hinweis; sie wird nicht
  übernommen.
- Gespräche tragen `coreGroupId` (die Gruppe in GateControl, sonst `null`); das Portal schreibt „Gruppe · aus einer
  GateControl-Gruppe abgeglichen“. Admin-API `GET`/`PUT admin/group-chats`; Fehler beim Abgleich stehen im Protokoll
  (`group_chat_failed`), Freigaben im Plugin-Log von GateControl.
- Intern: `sync_group` / `release_group` nutzen dieselben Funktionen wie die Gruppenchats (Antworten unverändert);
  eine freigegebene Gruppe mit benannten Admins setzt alle übrigen Mitglieder auf „Mitglied“.

## 1.8.0
Braucht **GateControl ≥ 1.193.0** (`media.handOverMaxBytes`). Neu beim Aktualisieren: der Dienst „Datei als Nachricht
senden“ für andere Plugins.
- **Dienst `send_file` für GateDrop:** `{ conversation: 'direct:<id>' | 'family' | 'group:<id>', user (wer sendet),
  mediaIds (≤ 20, von GateDrop übergeben), names?, text? }` → die Dateien erscheinen als **Nachrichten der sendenden
  Person** (nicht „GateControl“) – Bild (JPEG, PNG, WebP, GIF), Sprachnachricht (Audio) oder Datei (alles andere; Videos
  wie bisher als Datei mit Vorschau in den Apps), mit dem Dateinamen; der Text ist die Bildunterschrift der ersten Datei
  (bis 4000 Zeichen) oder kommt vorher als Textnachricht(en). Push wie bei jeder Nachricht dieser Person. Die Person muss
  Mitglied sein (Einzelchat wird gefunden oder angelegt; Blockierung → `forbidden`; Familie-Gruppe; Gruppe nicht nur
  lesen → sonst `readonly`). → `{ ok, conversationId, messageIds }`; Fehler `invalid`, `not_found`, `forbidden`,
  `readonly`, `media_invalid`, `media_in_use`, `file_too_large`.
- **Große Dateien nur über GateDrop:** übergebene Dateien dürfen bis **2 GB** groß sein (`media.handOverMaxBytes`);
  eigene Uploads der Apps und des Portals bleiben bei 25 MB.

## 1.7.0
- **Eigener Chat sofort da:** Wer unter „Wo Mitteilungen erscheinen“ für eine Art von Mitteilung „Eigener Chat
  „Schule““ (oder eine andere Quelle) wählt, bekommt den Chat jetzt sofort – gibt es ihn schon, wird er verwendet,
  sonst wird er angelegt (nur lesen, nur für die Person). Bisher entstand er erst mit der ersten Mitteilung. Die
  Seite zeigt „Chat „Schule“ angelegt“ bzw. „Erscheint im vorhandenen Chat „Schule““. Braucht GateControl ≥ 1.192.0
  (Haken `ensureNoticeChat`); mit GateControl 1.191.0 bleibt es wie bisher.

## 1.6.0
Braucht **GateControl ≥ 1.191.0**. Neu beim Aktualisieren: die Berechtigung „Mitteilungen in Chats zustellen“
(`permissions.notifySink`) – das Update muss ein Admin bestätigen.
- **Der Chat als Zentrale für alle Mitteilungen:** In GateControl wählt jede Person je Art von Mitteilung (Push-Thema
  des Kerns oder eines Plugins), wo sie erscheint – **GateControl** (der angeheftete Chat „GateControl“, wie bisher),
  der **Familien-Chat** oder ein **eigener Chat** je Quelle (z. B. „Schule“). Den Familien-Chat als Ziel dürfen nur
  Admins und Eltern (Familie-Rolle) setzen, er gilt dann für den ganzen Haushalt. Der Messenger stellt zu (Haken
  `deliverNotice`): eine Karte in die Familie-Gruppe bzw. in den Mitteilungs-Kanal der Person (nur lesen, Titel =
  Quelle, entsteht beim ersten Mal). Was nicht zugestellt werden kann (keine Familie-Gruppe, Fehler), landet wie
  bisher in den GateControl-Mitteilungen – nichts geht verloren, nichts kommt doppelt.
- **Mitteilungs-Karten:** Kopf „<Quelle> · <Thema>“, Titel, der ganze Text (bis 4000 Zeichen, wenn das Plugin ihn
  mitgibt), Link (z. B. „Ganze Nachricht lesen“) und die Schnellaktions-Knöpfe der Mitteilung; Push wie jede
  Chat-Nachricht (Chat stumm → still), Titel = die Quelle. In der Familie-Gruppe bekommen nur die den Push, für die
  GateControl die Mitteilung bestimmt hat.
- **Wer den Familien-Chat setzen darf** fragt GateControl über den Haken `mayRouteToFamily`: Admins und Eltern aus
  dem Familie-Plugin (Dienst `family_roles`, wie bei den Anfragen).
- **Gesprächsliste:** `listPinned: true` für die Familie-Gruppe (die Apps heften sie unter „GateControl“ an),
  Mitteilungs-Kanäle tragen `notice: { source, label }` (Kennzeichen „Mitteilungen“); `GET me` →
  `features.notices`.
- **Portal:** „Mein Status“ steht über „Angeheftet“; angeheftet sind „GateControl“ und darunter die Familie-Gruppe
  (nicht noch einmal unter „Chats“); Mitteilungs-Kanäle mit Kennzeichen „Mitteilungen“, Karten mit Quelle, Thema
  und ganzem Text.
- **Seite „Wo Mitteilungen erscheinen“ im Portal** (aus den Chat-Einstellungen und aus der Info eines
  Mitteilungs-Kanals): je Quelle die Themen mit ihrem Ziel; Auswahl GateControl / Familien-Chat (nur für Admins und
  Eltern, „Für alle in Familie sichtbar“) / Eigener Chat „<Quelle>“; gesperrte Themen mit Schloss („immer
  GateControl“); wer den Familien-Chat gesetzt hat, steht dabei. Dazu `GET/PUT portal/notify-routes` – der Messenger
  fragt GateControl (`gc.notify.routes`) für die angemeldete Person; `GET me` → `features.notice_routes`. In der App
  kommt die Seite aus den Chat-Einstellungen und aus Einstellungen › Benachrichtigungen.
- Protokoll: neuer Eintrag „Eine Mitteilung von GateControl konnte nicht in einen Chat gestellt werden“
  (`notice_failed`).

## 1.5.0
Braucht weiterhin **GateControl ≥ 1.180.0**. Neu beim Aktualisieren: der Familie-Dienst „Rollen“
(`gatecontrol-familie: family_roles`) in den Berechtigungen.
- **Tür-Anfrage für Familien:** `GET actions/requestable` listet, worum eine Person bitten kann – die Aktionen der
  möglichen Freigebenden, auch wenn sie selbst kein Recht hat (ein Kind bittet um die Haustür). Eine Anfrage nennt
  `approvers`: `parents` (Eltern aus dem Familie-Plugin, Dienst `family_roles`; ohne Familie wie `rights`),
  `rights` (alle im Chat mit Recht) oder eine Liste. Freigeben kann nur, wer in dieser Gruppe ist und die Aktion beim
  Freigeben selbst ausführen darf.
- **Neue Einstellungen (Übersicht):** wie lange eine Anfrage offen ist (Standard 15 Minuten, bisher 24 Stunden – je
  Anfrage gespeichert), wer ohne Angabe freigibt (automatisch: Eltern, wenn Familie da ist, sonst alle mit Recht),
  „Kinder dürfen anfragen“ (Standard an) und die längste Dauer für „Gerät teilen“ (Standard 7 Tage).
- **Gerät teilen mit „Am Ende ausschalten“:** `grant.offAtEnd` – endet die Freigabe, schaltet der Server das Gerät
  als die freigebende Person aus (nur Schalter) und schreibt „„Flurlicht“ wurde zum Ende der Freigabe ausgeschaltet“
  in den Chat (Systemnachricht `grant_off`).
- **Dienst `send_message` mit Ziel `direct:<id>`:** der Einzelchat zwischen der aufrufenden Person (`userId`) und
  dieser Person – gefunden oder angelegt; Karte oder Hinweis „über <Plugin>“ (z. B. Familie: „Kannst du einkaufen
  gehen?“). Ohne Person, an sich selbst oder bei Blockierung abgelehnt.
- **`GET me`:** `features.action_requests` und `features.grant_off`, `limits.requestTtlMin` und
  `limits.grantMaxDays`, `homeActions { available, reason, approversDefault, childrenMayRequest, familyRoles,
  canRequest, doorbell }` – die Apps zeigen „Aus deinem Zuhause“ mit Hinweis statt es auszublenden, und den
  Zeitpunkt der letzten Klingel-Karte.
- Doku: Klingel-Karten der Tür (`<Schloss>:open`) passen zum Aktions-Format; Bilder JPEG oder WebP; GateControl ab
  1.180.0 nimmt Dienst-Aufrufe bis 512 KB an.

## 1.4.1
- **Dauer einer Story wählbar:** 1, 3, 6, 12 oder 24 Stunden (`durationH` bei `POST status/stories`, Funktion
  `story_duration`); ohne Angabe wie bisher 24 Stunden.

## 1.4.0
Braucht **GateControl ≥ 1.180.0** (Haus-Aktionen als Tipp einer Person: `permissions.actions { interactive: true }`;
Dienst-Aufrufe bis 512 KB für das Klingelbild). Neue Felder und Routen stehen im README unter „Since 1.4.0“; die Apps
zeigen eine Funktion nur, wenn `GET me` → `features.<key>` sie meldet (`status`, `stories`, `polls`, `events`,
`arrival`, `actions`, `msg_tools`, `privacy2`).
- **Status und Storys:** eine Statuszeile pro Person (Homeoffice, Unterwegs mit Ziel und Ankunft, Bitte nicht stören,
  Ort automatisch aus Familie, eigener Text bis 60 Zeichen, mit Ende) und Storys für 24 Stunden (Text auf Farbe,
  Foto, Video) für alle, die Familie oder ausgewählte Personen; „angesehen von“ mit Reaktionen, Antworten als
  Direktnachricht mit Bezug auf die Story. „Bitte nicht stören“ hält alle Chat-Pushes zurück. Optional eine
  tägliche Zusammenfassung neuer Storys (Thema „Status-Zusammenfassung“, standardmäßig aus).
- **Privatsphäre und Einstellungen:** zuletzt online / online (symmetrisch wie Lesebestätigungen), Profilbild,
  Status-Standard, Ort im Status, wer mich zu Gruppen hinzufügen darf, selbstlöschende Nachrichten für neue Chats;
  Benachrichtigungen (Gruppen nur bei Erwähnung, Reaktionen, Standard-Erinnerung für Termine); archivierte Chats
  bleiben archiviert.
- **Chat-Werkzeuge:** blockieren, archivieren, bis zu drei Nachrichten anheften, eigene Chat-Listen, Chat-Export als
  Text, „Erinnern“ an eine Nachricht (Push zur gewählten Zeit), Vorschläge aus einer Nachricht (Einkäufe → Familie-
  Liste, Termine → Familienkalender; deutscher Parser auf dem Server, kein externer Dienst).
- **Abstimmungen:** Frage mit 2–12 Optionen, Mehrfachauswahl, anonym, weitere Optionen durch andere, Ende zu einer
  Zeit, „Erinnern“ an alle, die noch nicht abgestimmt haben; beim Ende eine Systemnachricht mit dem Ergebnis.
- **Termine:** Zu-/Absagen mit Begleitpersonen, Checkliste, Erinnerung vor dem Beginn, Abfahrt-Hinweis 45 Minuten
  vorher, optional im Familienkalender (Familie-Dienste `calendar_upsert` / `calendar_remove`); der nächste Termin
  steht oben im Chat.
- **Live-Ankunft:** Die App teilt alle 20 s den Standort; der Server rechnet Entfernung, Ankunftszeit und
  Fortschritt, meldet die Ankunft (Systemnachricht und Push), kann dabei eine Haus-Aktion ausführen und stoppt
  nach 3 Stunden. Der Standort liegt nur verschlüsselt und nur, solange die Ankunft läuft.
- **Haus-Aktionen und Plugin-Karten:** Schnellaktionen anderer Plugins als Knopf im Chat, als Bitte an die, die sie
  ausführen dürfen, oder für eine Person bis zu einer Zeit freigegeben – immer mit den Rechten der ausführenden
  Person in GateControl (Freigaben laufen mit den Rechten der freigebenden Person; sensible Aktionen lassen sich
  nicht freigeben). Andere Plugins schicken Karten mit Bild und Knöpfen (`send_message` mit `card`), z. B. die
  Türklingel mit Schnappschuss, „Tür öffnen“ und „Live-Bild“.
- **Dienst `set_place_status`** für Familie (Ort im Status bei „Ort automatisch“); Messenger nutzt die
  Familie-Dienste `list_add`, `calendar_add`, `calendar_upsert`, `calendar_remove`, `places`, wenn Familie sie
  anbietet. `send_message` an `family` erreicht für Plugins ohne eigene Gruppe die Gruppe „Familie“.
- **Portal:** Statusleiste mit leuchtendem Ring für ungesehene Storys unter „Angeheftet“, Story-Ansicht, eigener
  Status, Abstimmungen, Termine, Live-Ankünfte (nur Anzeige), Haus-Aktionen und Karten mit Knöpfen, Listen und
  Archiv über der Chat-Liste, angeheftete Nachrichten, Einstellungen für Privatsphäre, Benachrichtigungen und
  Blockierungen.
- **Admin-Übersicht:** nur Zahlen (aktive Status / Storys, offene Abstimmungen, kommende Termine, laufende
  Ankünfte, Haus-Aktionen und Karten, Blockierungen, offene Erinnerungen) und die Schalter „Storys erlauben“ und
  „Haus-Aktionen in Chats“.
- Alles Neue wird wie Nachrichtentexte verschlüsselt gespeichert; Ablauf und Aufräumen übernimmt der
  Hintergrundlauf. Migration `002` baut die Tabellen `messages` und `media` für die neuen Arten um (Inhalte und
  Nummern bleiben).

## 1.3.0
Läuft weiterhin ab **GateControl ≥ 1.177.0**; das Vorschaubild im Push braucht wie bei Fotos 1.178.0.
- **Videos als eigene Kategorie:** Ein Video bleibt eine Dateinachricht (`kind: "file"` mit einer
  `video/*`-Datei) – ältere Apps zeigen es weiter als Datei. Neu darf sie `video: { durationMs, width,
  height }` mitbringen (ganze Zahlen, Dauer bis 24 h, Seiten 1…16384; nur bei einer Videodatei), die
  Nachricht gibt `video` zurück. `GET conversations/:id/media?kind=video` listet die Videos,
  `kind=file` nur noch die übrigen Dateien; `counts` hat `video`, `file` zählt keine Videos mehr.
- **Vorschaubilder für Dateien:** Dateinachrichten dürfen `thumbMediaId` haben (WebP, JPEG oder PNG,
  ≤ 64 KB, ≤ 640 px je Seite – eigener, noch unbenutzter Upload wie bei Fotos), die Nachricht gibt
  `thumbMediaId` zurück. Zugriff wie auf die Datei (nur Mitglieder, die die Nachricht sehen);
  gelöscht wird das Vorschaubild mit der Nachricht (Löschen für alle, selbstlöschende Chats,
  Aufbewahrung, gelöschte verwaltete Gruppe).
- **Push:** Ein Video mit Vorschaubild zeigt das Vorschaubild als Bild im Push – wie ein Foto, nur
  bei eingeschalteter Vorschau.
- **`GET me`:** `features.video_meta` und `features.file_thumbs` (beide `true`) – die Apps prüfen sie,
  bevor sie die neuen Felder senden; `limits.thumbMaxSide: 640`. Die Flags stehen im bestehenden
  Objekt `features` (die veröffentlichten Apps lesen es als Objekt).
- **Portal:** Beim Senden eines MP4-Videos liest der Browser Dauer und Größe aus der Datei und erzeugt
  ein Vorschaubild bei etwa 1 s (WebCodecs; der Rahmen darf Videos nicht über `blob:` öffnen). Ohne
  WebCodecs oder bei unbekanntem Codec gehen nur Dauer und Größe mit, sonst die Datei wie bisher.
  PDFs bekommen eine Vorschau der ersten Seite nur, wenn der Rahmen schon einen PDF-Renderer hat
  (derzeit nicht). Videos mit Vorschaubild erscheinen als Kachel mit Abspiel-Knopf und Dauer,
  Dateien mit Vorschaubild zeigen es auf der Dateikarte, „Zuletzt geteilt“ in der Chat-Info hat die
  Reiter Fotos / Videos.

## 1.2.0
Läuft weiterhin ab **GateControl ≥ 1.177.0**. Der eigene Standort des Browsers und der angeheftete Eintrag
„GateControl“ brauchen **GateControl ≥ 1.179.0** (`ui.geolocation`, `ui.inbox`); auf älteren Versionen
fehlen nur diese beiden, der Rest funktioniert.
- **Standort aus dem Portal senden:** Die Büroklammer öffnet ein kleines Menü „Datei oder Foto“ /
  „Standort“. „Standort senden“ zeigt eine Karte (Leaflet von GateControl, Kacheln über GateControls
  Kachel-Relay `GC.tiles`): Punkt antippen oder ziehen, oder Breite/Länge eingeben; optional eine
  Bezeichnung. „Mein Standort“ fragt den Browser nach der Position – nur wenn GateControl dem Rahmen
  das erlaubt (ab 1.179.0) und der Browser zustimmt; sonst bleibt die Karte. Gesendet wird die
  bestehende Nachrichtenart `location` (lat, lon, label, accuracy) – Apps und Push zeigen sie wie
  bisher. Eine Adresssuche gibt es nicht (kein Geocoder ohne Internetzugriff des Plugins).
- **Empfangene Standorte mit Kartenvorschau:** ein kleiner Kartenausschnitt mit Nadel in der Blase
  (einige Kacheln über das Relay, kein Leaflet pro Nachricht); ein Klick öffnet die Karte groß mit
  Genauigkeitskreis und dem Link „In OpenStreetMap öffnen“.
- **Angehefteter Eintrag „GateControl“** oben in der Chat-Liste wie in den Apps: die Mitteilungen von
  GateControl (Postfach des Portals) mit Zahl der ungelesenen und dem Titel der neuesten; ein Klick
  öffnet das Postfach des Portals. Das Plugin bekommt dafür von GateControl nur Zahl, Titel, Zeit und
  Priorität des eigenen Postfachs der angemeldeten Person (`GC.inbox`), nichts davon geht an den
  Server des Plugins.
- `plugin.json`: `ui.maps`, `ui.geolocation`, `ui.inbox` – im Installationsdialog als „Karten“,
  „Standort“ und „Postfach“ (die beiden letzten zeigt GateControl ab 1.179.0).

## 1.1.0
Braucht weiterhin **GateControl ≥ 1.177.0**; nur das Foto im Push braucht GateControl 1.178.0.
- **Gruppe zurückgeben (Dienst `release_group`):** Ein Plugin, das eine Gruppe verwaltet (z. B. Familie
  die Gruppe „Familie“), kann sie zurückgeben. Standard: Die Gruppe wird eine **normale Gruppe** – der
  Verlauf bleibt, Mitglieder können austreten, Namen und Bild ändern; Admins werden die vom Plugin
  genannten Mitglieder (sonst wer zuerst beigetreten ist); eine Systemnachricht „GateControl hat die
  Gruppe freigegeben“ sagt es allen. Mit `delete: true` wird die Gruppe stattdessen für alle
  **gelöscht** (Nachrichten, Dateien und Gruppenbild endgültig). Danach ist der Schlüssel frei: ein
  späterer Abgleich legt eine neue Gruppe an.
- **Eine Nachricht an mehrere Chats in einem Aufruf (`send_message`):** `conversation` darf eine Liste
  mit bis zu 20 Zielen sein (z. B. `["user:3", "user:7"]`) – eine Nachricht pro Ziel, ein einziger
  Dienst-Aufruf (GateControl erlaubt 60 pro Stunde), die Antwort nennt das Ergebnis je Ziel; ein
  abgelehntes Ziel hält die anderen nicht auf. Ein einzelnes Ziel funktioniert wie bisher.
- **Foto im Push:** Ein Foto kommt mit seinem Vorschaubild in der Benachrichtigung an (Android zeigt es
  in der Chat-Mitteilung) – nur bei „Inhalt in Benachrichtigungen“ an. Braucht **GateControl ≥ 1.178.0**;
  auf 1.177 bleibt der Push wie bisher ohne Bild. Lehnt GateControl das Bild ab (z. B. zu klein), geht
  der Push ohne Bild hinaus.
- **App-API (für Android und Windows, Details im README „App-API“):**
  - `GET conversations/:id/messages?around=<id>&limit=n`: die Nachricht und die davor und danach – zum
    Springen zu einem Suchtreffer oder einem Zitat; die Antwort trägt `hasMoreBefore` / `hasMoreAfter`.
  - Jede Antwort von `GET conversations/:id/messages` trägt `serverTime` (wie die Chat-Liste) – als
    nächstes `changedSince` verwendbar.
  - Das Live-Ereignis `read` trägt `readUpTo` und `deliveredUpTo`, so wie `GET conversations/:id` sie
    dem jeweiligen Empfänger geben würde – die Apps brauchen nach einem `read` keinen Abruf mehr (gilt
    auch für „zugestellt“, das dasselbe Ereignis ist).
  - Neues Systemereignis `released` und `conversation.update` mit `reason: "released"`.

## 1.0.0
Braucht **GateControl ≥ 1.177.0** (Plugin-Medien, Live-Ereignisse, Chat-Benachrichtigungen,
Dienste zwischen Plugins). Kostenpflichtiges Plugin (Lizenz wie Familie).
- **Einzel- und Gruppenchats** zwischen allen GateControl-Konten: Text, Fotos (mit Vorschaubild),
  Sprachnachrichten, Dateien und Standort (einmalig), Antworten mit Zitat, Reaktionen (eine pro
  Person), Bearbeiten und „Für alle löschen“ innerhalb eines Zeitfensters (Standard 15 Minuten),
  „Für mich löschen“, Suche im Chat (auf dem Server entschlüsselt, die letzten 2 000 Nachrichten).
- **Gruppen:** Wer eine Gruppe anlegt, ist Admin; Admins fügen Mitglieder hinzu, entfernen sie und
  vergeben Admin-Rechte; jedes Mitglied ändert Name, Gruppenbild und selbstlöschende Nachrichten und
  kann die Gruppe verlassen. Neue Mitglieder sehen den Verlauf ab ihrem Beitritt.
- **Lesebestätigungen** (gesendet/zugestellt/gelesen) und **„schreibt …“** – wer eines davon
  ausschaltet, sendet nichts und sieht auch bei anderen nichts (wie WhatsApp). „Inhalt in
  Benachrichtigungen“ aus: der Push sagt nur „Neue Nachricht von Anna“.
- **Push mit Antwortfeld** über GateControls Chat-Benachrichtigungen: eine Mitteilung pro Nachricht,
  gruppiert pro Chat, mit „Antworten“ und „Gelesen“; keine Mitteilung bei stummgeschaltetem Chat
  oder wenn der Chat gerade auf einem Gerät offen ist (die Apps melden das alle 20 Sekunden).
- **Live** in Apps und Portal: neue, geänderte und gelöschte Nachrichten, Reaktionen, gelesen,
  „schreibt …“, Änderungen an Chats.
- **Selbstlöschende Chats** (1 Tag / 1 Woche / 1 Monat, abschaltbar durch den Admin) und
  **Aufbewahrung** (unbegrenzt bis 2 Jahre) – Nachrichten und ihre Dateien werden im Hintergrund
  endgültig gelöscht.
- **Datenschutz:** Texte, Standorte, Dateinamen und Gruppennamen liegen mit AES-256-GCM
  verschlüsselt in der Datenbank (Schlüssel als geheime Plugin-Einstellung), Dateien verschlüsselt
  bei GateControl. Dateien sieht nur, wer Mitglied des Chats ist. Ehrlich: Wer Root auf dem
  Server hat, kann technisch entschlüsseln; Ende-zu-Ende-Verschlüsselung folgt später.
- **Admin-Seiten ohne Inhalte:** „Übersicht“ mit Konten, Chats, Nachrichten heute, Speicher je Typ,
  den Medien-Grenzen von GateControl (nur Anzeige – ändern unter Einstellungen → Plugins →
  Messenger → Übersicht → Medien), Aufbewahrung, Bearbeiten-Fenster, Länge von Sprachnachrichten
  und Standards für neue Konten; „Protokoll“ nur mit Fehlern und erreichten Limits.
- **Portal-Tab „Chats“:** Liste, Chat und Info nebeneinander, am Handy gestapelt; Fotos und Dateien
  hochladen (Fotos werden im Browser verkleinert), Sprachnachrichten aufnehmen (wenn der Browser
  das Mikrofon erlaubt). Dateien außer Fotos, Audio und Video öffnet man in den Apps (das Portal
  darf keine Downloads starten).
- **Für Familie (ab Familie 1.6.0):** Dienst `sync_group` hält die Gruppe „Familie“ aktuell (ihre
  Mitglieder pflegt nur Familie), Dienst `send_message` schreibt Regel-Nachrichten als
  Systemnachricht von „GateControl“ in die Familie, eine Gruppe oder an eine Person.
- App-API für Android und Windows: siehe README.
