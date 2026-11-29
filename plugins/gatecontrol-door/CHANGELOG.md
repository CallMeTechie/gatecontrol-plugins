# Tür & Kamera (gatecontrol-door)

Nuki-Schlösser und -Opener sowie Ring-Klingeln und -Kameras in GateControl – in der App
(eigener Tab „Tür“), im Widget/den Schnellaktionen und im Portal (eigener Tab „Tür“). Alles
bleibt auf dem eigenen Server. Einrichtung, Risiken, Datenschutz und die App-API: README.md.

**Ring: inoffizielle Schnittstelle, ohne Gewähr.** Ring bietet keine offizielle Schnittstelle
an; das Plugin nutzt die, die auch die Open-Source-Projekte ring-client-api (Homebridge) und
python-ring-doorbell (Home Assistant) verwenden. Sie kann sich jederzeit ändern oder wegfallen.

## 1.13.0

- **Schlösser für den Fernseher einzeln auswählen:** Unter „Einstellungen“ › „Diese Schlösser darf der Fernseher bedienen“ hakt der Administrator die Schlösser an, die ein Haushaltsgerät (GateControl TV ohne Anmeldung) bedienen darf. Standard (`householdLocks: null`): alle, auch später hinzugefügte – bestehende Installationen bleiben wie bisher. Erst wenn ein Haken geändert wird, speichert die Seite die Liste; neue Schlösser sind dann nicht automatisch dabei.
- Geprüft im Plugin (`rights.js`): Die Stufe „Fernseher ohne Anmeldung“ gilt nur für die ausgewählten Schlösser. Die übrigen sieht der Fernseher nur (bei eingeschalteten Kameras, damit verknüpfte Kameras bleiben wie bisher), sonst gar nicht; Aufsperren, Zusperren, Öffnen und Schnellaktionen lehnt das Plugin ab (`no_right`). Kameras und Klingel unverändert.
- `GET admin/settings` liefert zusätzlich `locks: [{ id, name }]`; `PUT admin/settings { householdLocks: [id] | null }` (≤ 200, sonst `400 invalid`).

## 1.12.0

- **Fernseher ohne Anmeldung (Haushaltsgeräte, GateControl ≥ 1.329.0):** Ein GateControl TV gehört niemandem. Er sieht alle Kameras, bekommt die Klingel und darf alle Schlösser auf-, zusperren und öffnen – ohne Anmeldung und ohne PIN (Einstellungen: „Fernseher ohne Anmeldung“ alle / auf- und zusperren / nur sehen / keine; Kameras an/aus). Seine Schnellaktionen sind `household: true` markiert; im Verlauf steht der Name des Fernsehers.
- `plugin.json` `app.household`: `GET me`, `POST locks/*/*`, Schnappschüsse, Ereignisse, Heimkameras (Liste, Live, Standbild); Pushes `doorbell` und `kamera`. Verlauf, eigene Push-Einstellungen und Ring-Modus bleiben den Personen.

## 1.11.0

- **Ein Knopf fürs Schloss in den Apps:** Statt der zwei Schnellaktionen „<Name> zusperren“ und „<Name> aufsperren“
  listet `quickActions` für die Apps pro Nuki-Schloss (kein Opener; der Administrator erlaubt zusperren und
  aufsperren) einen Schalter `<lockId>:toggle`: `state` on = zugesperrt, off = aufgesperrt/geöffnet, ohne Zustand
  während es sich bewegt, unklar, blockiert, unkalibriert oder nicht erreichbar ist. Titel = Zustand („Zugesperrt“,
  „Aufgesperrt“, „Sperrt zu …“, „Zustand unklar“, „Nicht erreichbar“; ab zwei Schaltern „<Name>: <Zustand>“),
  Untertitel Name und Türsensor („Haustür · Tür offen“), `look` (zu: grün, auf: offenes Schloss, warn),
  `confirm: true` + `confirmWhen: 'off'` (fragt wie bisher nur vor dem Aufsperren), `verbs` Zusperren/Aufsperren,
  `targets: true`. Der Schalter trägt das Widget des Schlosses, also den Akkustand als Abzeichen im Knopf.
- **Lauf:** mit Zielzustand genau dieser; ein Tippen in der App schaltet um (zugesperrt → aufsperren, alles andere →
  zusperren, auch unklar/unterwegs/nicht erreichbar – nie ungewollt auf); aus einer Mitteilung (`via notification`)
  nur zusperren. Antwort mit `state` und `widget`.
- **Mitteilungen:** „Zusperren“ (Nacht-Check, Nachfrage nach dem automatischen Aufsperren) und „Wieder zusperren“
  tragen bei Schlössern mit Schalter die ID `<lockId>:toggle`. Ältere, schon zugestellte Mitteilungen mit `:lock`
  melden „nicht mehr verfügbar“.
- **Kompatibel:** Regeln (`gc.actions.run`, `automation`) und Knöpfe anderer Plugins (interaktiv, z. B. Messenger)
  bekommen weiter `<lockId>:lock` / `<lockId>:unlock` / `:open` mit unveränderter Bedeutung; der Schalter ist nur für die
  Apps. Angeheftete `:lock`/`:unlock` verschwinden aus der Liste der Apps (die Android-App setzt den Schalter an ihre
  Stelle). Ein Schloss, bei dem nur zusperren erlaubt ist, behält den Knopf. Tests `toggle.test.js`.

## 1.10.0

- **Kamera-ID im Klingel-Push ohne Einstellung:** Hat eine Ring-Klingel keine verknüpfte Heimkamera und gibt es bei
  GateControl genau **eine** Heimkamera (`gc.cameras`), gilt diese als Kamera der Klingel. Der Klingel- und der
  Bewegungs-Push der Klingel tragen dann wie bei einer Verknüpfung `data.door.homeCameraId` und `data.door.live`
  (gleiche Bedingungen: nur für Personen, die die Heimkamera sehen). So zeigt der GateControl-TV beim Klingeln ohne
  Einstellung die richtige Kamera. Eine Verknüpfung auf der Seite „Geräte“ geht immer vor; bei zwei oder mehr
  Heimkameras ohne Verknüpfung bleibt es ohne Feld; Ring-Kameras, die keine Klingel sind, bekommen ohne Verknüpfung
  keine. `GET me` und `GET events/<id>` folgen derselben Regel (`cameras.homeOf`).
- Seite „Geräte“: bei einer Klingel mit genau einer Heimkamera heißt die leere Auswahl „automatisch: <Name>“.
- Abwärtskompatibel: dieselben Felder wie 1.9.0, nur öfter gefüllt. `data.door.cameraId` bleibt die Ring-Kamera
  des Plugins. Tests `ring_home_camera.test.js`.

## 1.9.0

- **Klingel und Heimkamera verknüpft:** Auf der Seite „Geräte“ bekommt jede Ring-Kamera/-Klingel die Auswahl
  „Livebild beim Klingeln (Heimkamera)“ – eine Kamera im Heimnetz (`gc.cameras`), nur sichtbar, solange es welche
  gibt. Admin-API `PATCH admin/cameras/<id> { homeCameraId: 'c…' | null }` (unbekannte ID: `400 invalid { field:
  'homeCameraId' }`), `GET admin/status` liefert `homeCameras [{ id, name }]` und je Kamera `homeCameraId`.
  Migration 009 (`cameras.home_camera_id`); wird die Heimkamera gelöscht, fällt die Verknüpfung weg.
- **Klingel- und Bewegungs-Push** (`doorbell`, `motion`) tragen in `data.door` zusätzlich `homeCameraId` und `live:
  { source: 'home', cameraId, path: 'cameras/home/<id>/live' }` – nur für Personen, die diese Heimkamera sehen (Seite
  „Berechtigungen“, Spalte „sieht“), und nur, solange sie bei GateControl existiert; die anderen bekommen den Push
  unverändert (eigener Versand). So zeigen der GateControl-TV und die Apps beim Klingeln direkt das Livebild der
  richtigen Kamera (`GET cameras/home/<id>/live`, im VPN live, sonst Standbild alle 10 s).
- **`GET me`** (`cameras[]`) und **`GET events/<id>`** tragen dieselben Felder unter denselben Bedingungen.
- Rückwärtskompatibel: nur neue Felder; ohne Verknüpfung ist alles wie bisher. Tests `ring_home_camera.test.js`.
- Braucht weiterhin **GateControl ≥ 1.169.0** (Heimkameras ab 1.240.0).

## 1.8.0

- **Nuki-Batteriestand in den Schnellaktionen/Widgets der Apps** (`widget.badge` von GateControl, ab 1.175.0; ältere
  Hosts lassen ihn weg): die erste Schnellaktion eines Schlosses/Openers, das seinen Batteriestand meldet, trägt ein
  Widget – Zustand als Wert („Zugesperrt“), Türsensor bzw. „Zustand unklar – zuletzt: …“ als Status, Ton wie die
  Portal-Plakette, `power: false`, keine Regler – mit dem Badge `{ icon, value, unit: '%', state, label }`:
  Batterie mit 0–3 Balken (SVG-Pfad 24×24), Blitz beim Laden (`batteryCharging`), Ausrufezeichen ohne Prozentwert;
  `state` `crit` bei `batteryCritical` oder ≤ 15 %, `warn` ≤ 30 %, sonst `good`; `label` „Batterie“, „Batterie fast
  leer“ oder „Akku lädt“; ohne Prozentwert, aber kritisch `value: 'leer'`/`'empty'`. Gelesen wird, was schon da war:
  Bridge `batteryChargeState`/`batteryCritical`/`batteryCharging`, Nuki Web `batteryCharge`/`batteryCritical`/
  `batteryCharging`. Ein Schloss, das nichts meldet (ältere Bridge, nicht kritisch), bleibt bei reinen Knöpfen.
  Neu `server/battery.js`.
- **Portal und Seite „Geräte“:** kleines Batteriesymbol mit Prozentwert neben der Zustands-Plakette (gleiche Stufen,
  `DOOR.batteryChip`) statt „· 80 %“ bzw. „Batterie fast leer“ im Text.
- Tests (`battery.test.js`): Stufen, Laden, kritisch ohne Prozentwert, Länge und Symbol nach Hostprüfung, Widget nur
  an der ersten Aktion je Schloss, „kritisch“ von der Bridge, Opener; `rights.test.js` angepasst.
- Braucht weiterhin **GateControl ≥ 1.169.0**.

## 1.7.2

- **Aufräumen der Bilder liest keine Bilder mehr:** `media` hält das Bild (`data`) in der Zeile und `expires_at` dahinter – eine Anweisung, die `expires_at` aus der Zeile nimmt, liest das ganze Bild (seine Überlaufseiten) mit. Das stündliche `DELETE FROM media WHERE expires_at <= ? OR at < ?` hatte für `at` keinen Index, ging durch die Tabelle und las so jede Stunde alle Bilder (Protokoll von GateControl vom 12./13. 11.: unter den langsamen Anweisungen). Gemessen mit 3000 Bildern von 100–300 kB (Datenbank 600 MB): 147 000 Seiten (574 MB) je Lauf, auch wenn nichts zu löschen war – jetzt 4 Seiten, mit 18 abgelaufenen Bildern 818 Seiten (3 MB: die gelöschten Bilder selbst).
  Migration `008_media_at.sql`: Index `media_at`. Abgelaufene Bilder kommen aus dem Index `media_expires`, zu alte aus `media_at`; gelöscht wird dasselbe wie vorher.
- **`GET me`, Verlauf und Standbild ebenso:** das neueste Bild je Kamera (`lastImageAt`, bei jedem Öffnen von App und Portal) las ebenfalls alle Bilder (147 000 Seiten → 7), `hasImage` im Verlauf die Bilder der Seite (1363 → 31 Seiten bei 30 Einträgen), das neueste Bild einer Kamera eines mehr als nötig. Sie fragen jetzt nur die Indizes; ein Bild wird gelesen, wenn es ausgeliefert oder gelöscht wird.
- **Aufräumen in Häppchen:** höchstens 100 Bilder je Anweisung; bleibt etwas übrig (die Aufbewahrung wurde verkürzt), geht es mit dem nächsten Hintergrundlauf weiter statt in einer Stunde.
- Die Migration liest kein Bild (`at` steht vor dem Bild in der Zeile): bei 3000 Bildern / 600 MB 8 MB und 0,15 s. Sie läuft wie jede Migration in einer Transaktion – wird sie unterbrochen, bleibt die Datenbank bei 1.7.1.
- Tests (`media.test.js`): keine Anweisung von Aufräumen, `GET me`, Verlauf und Standbild nimmt etwas aus einer Zeile von `media`, außer der, die ein Bild ausliefert, und dem Löschen (Abfragepläne); das Ergebnis des Aufräumens; Häppchen; Migration 008 auf einer Datenbank von 1.7.1.
- Braucht weiterhin **GateControl ≥ 1.169.0**.

## 1.7.1

- **Weniger Schreibvorgänge:** findet die Abfrage (alle 30 s) ein Schloss so vor wie zuletzt, rücken nur seine Zeiten (`checked_at`, `updated_at`) im Speicher vor; `lock_state` wird geschrieben, sobald sich etwas anderes ändert, und sonst alle 5 Minuten – vorher bei jeder Abfrage eine Zeile und ein COMMIT je Schloss (im Protokoll von GateControl 1.253.5: COMMIT 190 Mal in der Stunde, je ~300 ms auf einem langsamen Datenträger). Seiten, Apps, die Sicherheitsprüfungen und das automatische Abschließen lesen die neuesten Zeiten. Die Uhrzeit der Antwort der Bridge (`timestamp` in den Rohdaten) zählt nicht als Änderung.
- Ring: „zuletzt erreicht“ (kv.set) höchstens alle 10 Minuten statt jede Minute; derselbe Fehler noch einmal wird nicht neu gespeichert.
- Test: eine Stunde Abfragen zweier unveränderter Schlösser schreibt `lock_state` höchstens 26 Mal statt 240, eine Änderung sofort (`writes.test.js`).

## 1.7.0
Braucht weiterhin **GateControl ≥ 1.169.0**; HTTPS-Kameras, `hasAudio` und der Player für Firefox brauchen **GateControl ≥ 1.242.0** und
Gateway ≥ 1.29.0 – ältere: alles andere wie bisher (`hasAudio`/`width` dann `null`, Live-Bild wie bisher per `<video src>`).
- **Kameraliste für Personen und Apps** (`GET cameras/home`): `width`, `height` (Auflösung aus dem Bericht des Gateways, sonst `null`),
  `audio` (die App bietet „Ton“: Ton eingeschaltet und nicht `hasAudio: false`), `hasAudio` (Tonspur im Stream, `null` unbekannt),
  `prefs: { push }` (der eigene Push). Adresse und Zertifikats-Wahl sehen nur Administratoren.
- **Push „Personen an der Kamera“ je Person abschaltbar:** `PUT cameras/home/<id>/prefs { push }` → `{ prefs: { push } }` (nur Kameras,
  die man sieht; Kiosk/nur ansehen: `read_only`), Migration `007_home_camera_user_prefs.sql`; im Portal-Tab „Push bei Personen an mich“.
  Wer alle Pushes einer Kamera abgeschaltet hat, verbraucht auch den 5-Minuten-Takt nicht.
- **Push mit „Ansehen“:** `data.actions = [{ id: 'open', type: 'open_app_route', label: 'Ansehen', target: 'plg-gatecontrol-door' }]` –
  die Apps öffnen mit `data.door.cameraId` die Kamera (Android: Knopf in der Mitteilung, Windows: Knopf im Toast).
- **Kameras mit HTTPS:** „HTTPS“ und „Zertifikat nicht prüfen“ beim Hinzufügen (`onvifTls`, `tlsInsecure` in `POST admin/home/test|cameras`)
  und unter „Aufnahmen“ (`PATCH admin/home/cameras/<id> { tlsInsecure }`); Standard: geprüft. Fehler `cam_tls` mit Hinweis am Haken;
  Kamera-Pill „Zertifikat“ bei `tls_untrusted`.
- **Portal:** Live-Bild über den Player von GateControl (`/plugins/_shared/camera-player/camera-player.js`, MSE) – damit in Firefox und
  Chrome/Edge am PC; ohne ihn wie bisher. Karten zeigen „2560×1440 · mit Ton“.

## 1.6.1

- Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0): `HANDBUCH.md` / `HANDBOOK.md` im Paket, in `plugin.json` unter `handbook`. Ältere GateControl-Versionen ignorieren es; die Mindestversion bleibt `>=1.169.0`.
- Kapitel „Kameras im Heimnetz einrichten“ im Handbuch: GateControl ≥ 1.240.0, Gateway ≥ 1.28.0 und Plugin ≥ 1.6.0, neue `docker-compose.yml` mit dem Dienst `kameras` (Synology/Linux, optional `GC_CAMERA_DIR`; Raspberry Pi: neues Image), „Kameras“ einschalten, ONVIF/RTSP an Reolink und Tapo, Kamera hinzufügen, Aufnahmen, „sieht“, Live-Bild und Push.
- Einrichtungshinweise (`setupNotices`, GateControl ≥ 1.241.0): `cameras-compose` – bleibt stehen, solange ein Gateway mit „Kameras“ den Dienst `kameras` nicht hat; `cameras-device-settings` – ONVIF/RTSP an den Kameras einschalten (erledigt durch einen Administrator).

## 1.6.0
Braucht weiterhin **GateControl ≥ 1.169.0**; die Kameras im Heimnetz brauchen **GateControl ≥ 1.240.0** und ein
Gateway ≥ 1.28.0 mit eingeschalteten „Kameras“ (Gateways › Funktionen › „Geräte im Heimnetz“). Ältere GateControl:
auf „Geräte“ steht „braucht GateControl ab 1.240.0“, sonst ändert sich nichts.
- **Kameras im Heimnetz** (ONVIF/RTSP, z. B. Reolink, Tapo, Hikvision) über die Gateways – ohne Hersteller-Cloud
  (`gc.cameras`, neue Berechtigung „Kameras im Heimnetz“):
  - **Geräte:** oben die Karte „Kameras“ mit allen Kameras (Heimnetz mit Standbild alle 10 s und „vor n s“, „live“,
    Modell, Bewegung, Clips-Tage; Ring wie bisher mit „Ring-Cloud“), „Kamera hinzufügen“ (das Gateway sucht
    Kameras: „Reolink E1 Zoom · 192.168.1.73 · ONVIF – neu gefunden“, oder „Adresse selbst eingeben (rtsp://…)“,
    Name, Benutzer und Passwort der Kamera, „Verbinden und testen“ mit Testbild), „Aufnahmen“ je Kamera (bei
    Bewegung / nur wenn niemand zu Hause ist / nie – nur Live-Bild, Speicher des Gateways mit freiem Platz,
    Aufbewahren 7/14/30 Tage, Push mit Standbild bei Personen, Ton, Datenschutz-Hinweis) und „Heute“ (Clips mit
    Person/Auto/Tier, „Ansehen“).
  - **Portal (Tab „Tür“):** Kameras mit Chips, Live-Bild mit „● LIVE · HD · über VPN“ – ohne VPN alle 10 Sekunden ein
    neues Standbild –, „Standbild“ (speichern), „Vollbild“, „Ton“, „Clips heute“ mit Vorschaubild und „Letzte
    Meldung“.
  - **Berechtigungen:** je Heimnetz-Kamera eine Spalte „sieht“ – Live-Bild, Clips und Push nur für diese Personen.
  - **Push** (neues Thema „Personen an der Kamera“): „Person an der Einfahrt“ mit Standbild, „Niemand ist zu Hause“
    wenn niemand da ist, höchstens einmal pro Kamera alle 5 Minuten.
- **API:** `GET|POST|PATCH|DELETE admin/home…` (README „Kameras im Heimnetz“), für Personen und die Apps
  `GET cameras/home`, `cameras/home/<id>/live`, `…/still`, `…/clips[?day=]`; `PUT admin/rights/<userId>` nimmt
  `homeCameraRights { <cameraId>: true|false }`.
- Ring, die Schlösser und alles andere bleiben unverändert.

## 1.5.0
Braucht weiterhin **GateControl ≥ 1.169.0**.
- **Kameras ohne Schloss** (z. B. am Briefkasten oder im Garten): Bisher sah sie niemand – ein Klingeln
  dort ging an keine Person, stand bei niemandem im Verlauf und die Kamera fehlte in App und Portal.
  Unter „Berechtigungen“ gibt es jetzt pro Kamera ohne Schloss eine Spalte „sieht“: Wer einen Haken hat,
  sieht die Kamera, bekommt ihr Klingeln (und auf Wunsch die Bewegung) als Mitteilung und findet die
  Ereignisse im Verlauf – auch ohne jedes Recht auf ein Schloss. Kameras an einem Schloss folgen wie
  bisher den Rechten des Schlosses; wird eine Kamera später einem Schloss zugeordnet, gelten dessen Rechte.
- **Klingel-Diagnose warnt** auf der Seite „Einstellungen“:
  - wenn „Ring abfragen“ aus ist, obwohl Ring verbunden ist – dann erkennt das Plugin kein Klingeln und
    keine Bewegung (keine Mitteilung, keine Chat-Karte, kein Verlauf), Gong und Fernseher klingeln
    trotzdem. Der Hinweis steht auch direkt unter dem Schalter.
  - wenn eine Kamera (eingeschaltet) von niemandem gesehen wird: ohne Schloss niemand angehakt, mit
    Schloss niemand mit einem Recht darauf.
- **API:** `GET|PUT admin/settings` → `warnings: [{ code: 'ring_off' } | { code: 'no_viewers', camera, lock }]`;
  `GET admin/rights` → `cameraRights { <userId>: [cameraId] }`, `PUT admin/rights/<userId>` nimmt
  `cameraRights { <cameraId>: true|false }`. `GET me` / Verlauf / Ereignis berücksichtigen die neuen Rechte.

## 1.4.0
Braucht weiterhin **GateControl ≥ 1.169.0** (Familien-Chat: ≥ 1.177.0 und Messenger ab 1.4.0).
- **Behoben: ein Klingeln kam nicht im Familien-Chat an** (Gong und Fernseher klingelten). Ursachen:
  - Ring schränkt die Sofort-Abfrage `dings/active` für viele Konten ein. Antwortete sie mit einem
    Fehler, scheiterte die ganze Abfrage – auch die Ereignisliste, die dann die einzige Quelle für ein
    Klingeln ist, wurde nie gelesen (und die Seite zeigte „Ring-Verbindung gestört“). Jetzt pausiert
    nur `dings/active` für 10 Minuten (bei 429 so lange wie verlangt), die Ereignisliste läuft weiter,
    währenddessen alle 15 statt 30 Sekunden. Ein Anmeldefehler stoppt die Abfrage wie bisher.
  - Ein Klingeln, das Ring erst verzögert in der Ereignisliste führt (dazu bis zu 30 s Abfrage-Abstand
    oder eine Pause nach einem Fehler), wurde nach 2 Minuten verworfen und als „gesehen“ gemerkt – es
    war für immer verloren: kein Verlauf, kein Push, keine Karte. Jetzt gilt ein Klingeln 10 Minuten
    lang (Verlauf und Chat-Karte), der Push geht bis 5 Minuten danach raus. Bewegung bleibt bei
    2 Minuten. Doppelt wird nichts – auch nicht nach einem Neustart (der Verlauf merkt sich jedes
    Ereignis).
- **Ersatzweg ohne Gruppe „Familie“:** antwortet der Messenger `not_found` (Familie fehlt, die
  Messenger-Gruppe ist aus oder wurde freigegeben), geht die Karte an die Personen, die den
  Klingel-Push bekommen (Sichtrecht auf das verknüpfte Schloss, Klingel-Push nicht abgeschaltet) –
  jeweils in ihren eigenen, schreibgeschützten Kanal „Tür & Kamera“ (ein Aufruf, höchstens 20 Personen).
- **Klingel-Diagnose** auf der Seite „Einstellungen“: die zuletzt erkannte Klingel (Zeit, Kamera,
  nach wie vielen Sekunden, über welchen Weg, was daraus wurde – auch „zu spät erkannt“ oder „Kamera
  ausgeschaltet“), das letzte Chat-Ergebnis mit verständlichem Grund (u. a. `unavailable`,
  `not_found`, `rate_limit`, `timeout` – „die Karte kann trotzdem angekommen sein“) und ob Ring die
  Sofort-Abfrage gerade einschränkt.
- **API:** `GET me` trägt `doorbell: { lastRingAt, source, chat: { at, ok, error, fallback } | null } | null`
  (für Personen, die eine Kamera sehen – für den Bildschirm „Haus-Aktionen“ der Apps). `GET|PUT
  admin/settings`: `chat.last.fallback { to, sent, failed }` und `chat.detect { lastDing, active }`.
- Hinweis zur Bildgröße: ab GateControl 1.180.0 nimmt der Dienst-Aufruf bis 512 KB an – das Bild
  (≤ 300 KB) passt dann immer.

## 1.3.0
Braucht weiterhin **GateControl ≥ 1.169.0**; die Klingel im Familien-Chat braucht GateControl ≥ 1.177.0
und das **Messenger-Plugin ab 1.4.0**. Neu beim Aktualisieren: die Berechtigung „Dienste anderer
Plugins“ (`gatecontrol-messenger: send_message`).
- **Klingel in den Familien-Chat:** Jedes Klingeln kommt zusätzlich zu den Pushs als **Karte** in den
  Chat „Familie“ des Messengers – Titel „Klingel · Haustür“ (das verknüpfte Schloss, sonst die Kamera),
  Kamera und Uhrzeit, das **Bild** des Klingelns und der Knopf **„Tür öffnen“** (die Schnellaktion
  `<Schloss>:open`, beim Opener „Summer“) – nur wenn das Schloss öffnen kann. Bewegung kommt nie in den
  Chat.
- **„Tür öffnen“ aus dem Chat ist eine Aktion der Person:** GateControl führt den Knopf als
  interaktiven Lauf aus (`user.interactive: true`, `automation: false`, `via: 'gatecontrol-messenger'`).
  Das Plugin behandelt ihn wie einen Tipp in der App – mit den Rechten, dem Zeitfenster und dem
  Rate-Limit dieser Person, nie mit den Regeln fürs automatische Aufsperren (kein `auto_open`, kein
  `auto_off`, keine „Automatisch“-Pushs). Im Verlauf steht „Chat“ (`via: 'chat'`) mit dem aufrufenden
  Plugin (`caller: 'gatecontrol-messenger'`); das gilt auch für den Ring-Modus.
- **Schalter auf der Seite „Einstellungen“:** „Klingel in den Familien-Chat“ (Standard: an). Darunter
  steht, ob der Messenger verfügbar ist (ab GateControl 1.178.0 kostenlos gefragt) und ob die letzte
  Karte nicht ankam. Ohne Messenger, ohne Gruppe „Familie“ oder auf älterem GateControl ändert sich
  nichts – die Klingel funktioniert wie bisher.
- **Bildgröße:** GateControl nimmt pro Dienst-Aufruf höchstens 16 KB an; ist das Bild dafür zu groß
  (oder lehnt der Messenger es ab), geht die Karte ohne Bild – das zählt nicht gegen die 60 Aufrufe
  pro Stunde. Bilder über 300 KB werden nie mitgeschickt.
- **API:** `send_message { conversation: 'family', card: { kind: 'doorbell', title, text, imageBase64?
  (JPEG, Base64), actions: ['<lockId>:open'] | [] } }`. `GET|PUT admin/settings` tragen `familyChat`
  in `config` und zusätzlich `chat: { api, available (true | false | null = unbekannt), last: { at, ok,
  error, image } | null }`.

## 1.2.1
- **Nuki: seltene „Bridge-Token ungültig“-Fehler behoben.** Jede Anfrage an die Bridge trägt eine
  Zufallszahl (`rnr`), die die Bridge nicht zweimal annimmt. Sie wurde bisher jedes Mal neu
  gewürfelt und konnte sich wiederholen – dann lehnte die Bridge die Aktion ab, als wäre der
  Token falsch. Jetzt zählt das Plugin von einem zufälligen Start aus hoch; Wiederholungen
  gibt es erst nach 65 536 Anfragen.

## 1.2.0
- **Schnellaktion Ring-Modus: ein Schalter statt zwei Knöpfen.** Pro Standort gibt es jetzt
  einen Schalter **Zuhause ⇄ Abwesend** (`mode:<Standort>`; an = Abwesend, aus = Zuhause) statt
  der Knöpfe „Zuhause“ und „Abwesend“. Titel = der aktuelle Modus („Zuhause“ / „Abwesend“; bei
  Inaktiv „Ring-Modus“ ohne Zustand), Symbol wie in der Ring-App (Schild mit Person bzw. mit
  laufender Person), ohne Rückfrage. Antippen: Abwesend → Zuhause, Zuhause → Abwesend,
  Inaktiv → Zuhause.
- **Regeln** setzen über den Schalter einen festen Zielzustand (`targets`, „Abwesend“ /
  „Zuhause“) – genau diesen Modus, auch wenn er schon gilt; umgeschaltet wird dabei nie.
- Der Knopf **„Inaktiv“** bleibt. Das **Widget** „Ring-Modus“ (aktueller Modus, Auswahl der drei
  Modi) hängt jetzt am Schalter; die Auswahl funktioniert wie bisher.
- **Angeheftete Knöpfe „Zuhause“ / „Abwesend“ (`mode_home:` / `mode_away:`) verschwinden** – die
  App entfernt Schnellaktionen, die das Plugin nicht mehr anbietet; bitte den Schalter neu
  anheften. Regeln mit diesen Aktionen auf den Schalter umstellen.
- Rechte, Rate-Limits, Verlauf, Seite „Geräte“ und Portal unverändert.

## 1.1.0
- **Neu: Ring-Modus (Inaktiv / Zuhause / Abwesend)** pro Ring-Standort – wie in der Ring-App
  unter *Modi*; welche Kameras im jeweiligen Modus aufnehmen und melden, bleibt in der Ring-App
  eingestellt. Für Standorte mit eingeschalteten Modi und ohne Ring-Alarmanlage.
- **Schnellaktionen und Regeln:** pro Standort drei Knöpfe „Inaktiv“, „Zuhause“, „Abwesend“
  (Gerät = der Standort, ohne Rückfrage, Symbole wie in der Ring-App). Knöpfe statt Umschalter:
  eine Regel der Familie (z. B. „Alle sind unterwegs“ › „Abwesend“) setzt immer genau diesen
  Modus. „Inaktiv“ trägt das Widget „Ring-Modus“ mit dem aktuellen Modus und einer Auswahl, die
  den Modus direkt umstellt (Symbole in der Auswahl ab GateControl 1.174.0, sonst die Namen).
  Antwort „Ring: Zuhause“ oder der Grund, z. B. „Ring lehnt den Moduswechsel ab (HTTP 403).“
- **Recht „Ring-Modus schalten“** pro Person und Standort (Seite „Berechtigungen“); Admins dürfen
  immer. Geprüft wie bei den Schlössern: kein Kiosk-/Geräte-Vertrauen-Zugriff, Zeitfenster,
  höchstens 10 Wechsel pro Minute pro Person und Standort.
- **Seite „Geräte“:** neuer Bereich „Ring-Modus“ mit dem aktuellen Modus pro Standort und drei
  Knöpfen; Standorte, die nicht schalten können, mit Grund (Ring-Alarmanlage, Modi aus, keine
  Kameras, Ring erlaubt es dem Konto nicht). **Portal-Tab „Tür“:** dasselbe für berechtigte
  Personen (der Tab erscheint auch ohne Schloss-Recht), dazu eine Start-Kachel
  „Ring-Modus · <Standort>“. App-API: `ringModes` in `GET me`, `POST modes/<id>/<mode>`.
- **Ring-Alarmanlage:** solche Standorte werden nie gelesen oder geschaltet – dort gehört der
  Modus zur Alarmanlage.
- Der Modus wird mit dem Geräteabgleich und danach jede Minute gelesen; nach einem Wechsel gilt
  sofort die Antwort von Ring. Lesefehler bremsen nur diese Abfrage (eigene Wartezeit), Klingel
  und Bilder laufen weiter.
- **Verlauf:** jeder Wechsel (auch abgelehnte und fehlgeschlagene) als Art „Ring-Modus“ mit
  Person, Modus, Standort und Weg (App, Mitteilung, Automatik mit aufrufendem Plugin, Portal,
  Admin-Seite).
- Ring-Schnittstelle (inoffiziell, wie ring-client-api 14.3.0): `GET https://api.ring.com/devices/v1/locations`,
  `GET`/`POST https://prd-api-us.prd.rings.solutions/api/v1/mode/location/<id>`; neuer Host
  `prd-api-us.prd.rings.solutions` in den Netzwerk-Rechten. Datenbank: Migration
  `004_ring_modes.sql` (`ring_locations`, `mode_rights`, `history.location_id`).
- Weiter ab GateControl 1.169.0: ältere Versionen lassen Widget (vor 1.171.0) und Gerät (vor
  1.172.0) weg, die drei Knöpfe bleiben.

## 1.0.3
- Geräte: die Schnellaktionen eines Schlosses bzw. Openers (zusperren, aufsperren, öffnen,
  Summer) gehören zu einem Gerät mit dessen Namen – die GateControl-Apps ab 1.38.0 zeigen
  sie als eine Zeile. Sonst unverändert; GateControl-Versionen vor 1.172.0 lassen das Feld weg.

## 1.0.2
- **Behoben: Nuki Web zeigt weiter „Öffnet …“, obwohl das Schloss längst aufgesperrt ist.** Die
  Cloud-Kopie kann auf einem Zwischenzustand hängen – auch `GET /smartlock/{id}` liefert dann
  weiter 7 (öffnet). Jetzt wird `updateDate` des Schlosses gelesen (wann die Cloud ihre Kopie
  zuletzt geändert hat): ein Zwischenzustand mit einem Cloud-Stand älter als 60 s gilt **sofort**
  als „Zustand unklar“ (nicht erst nach 3 Minuten) und wird sofort neu gelesen (weiter höchstens
  alle 2 Minuten). Ohne `updateDate` gilt wie bisher die 3-Minuten-Regel.
- **Kein fester Zustand bekannt** (z. B. hing die Cloud schon vor dem Update, Zeile aus 1.0.0):
  App-API `lock: "unknown"`, `stale: true`; Portal, Startkachel, Schnellaktionen und die Seite
  „Geräte“ zeigen nur „Zustand unklar“ (statt „Zustand unklar – zuletzt: Unbekannt“), nie
  „Öffnet …“. Geprüft: eine Zeile aus 1.0.0 (`moving_since` leer nach Migration 002) erreicht die
  3-Minuten-Regel über die Übersicht und über das Neulesen; die Uhr startet bei der ersten Abfrage
  nach dem Update und wird beim Neulesen nicht zurückgesetzt.
- **Diagnose** auf der Seite „Geräte“: die rohen Felder – Nuki Web `mode`, `state`, `lastAction`,
  `trigger`, `doorState`, `serverState` und „Cloud-Stand: vor … “ aus `updateDate`; Bridge
  `mode`, `state`, `stateName`, `doorsensorState`, `doorsensorStateName`, `timestamp` (aus
  `lastKnownState` bzw. `/lockState`). Auch bei „nicht erreichbar“ bleibt z. B. `serverState`
  sichtbar. Nur Zahlen und kurze Texte, nie Tokens.
- **Hinweis** auf der Seite „Geräte“, wenn der Zustand aus Nuki Web als unklar gilt: „Nuki Web
  liefert einen veralteten Zustand. Für zuverlässige Anzeige die Nuki Bridge verwenden oder in der
  Nuki-App prüfen, ob das Schloss mit dem Internet verbunden ist.“
- Datenbank: Migration `003_state_raw.sql` (`lock_state.cloud_at`, `lock_state.nuki_raw`).

## 1.0.1
- **Behoben: Schloss bleibt auf „Öffnet …“ (oder „Sperrt auf/zu …“) stehen.** Die Bridge liefert
  in `/list` ihren zwischengespeicherten Zustand, Nuki Web in `/smartlock` den der Cloud – beide
  können nach einer Bedienung über Nuki-App, Keypad oder Knopf auf einem Zwischenzustand hängen
  bleiben. Jetzt: Bridge – nach ≥ 30 s im Zwischenzustand wird das Schloss selbst gefragt
  (`/lockState`, höchstens 1× pro Minute und Schloss) und dessen Antwort gespeichert; schlägt das
  fehl, gilt für diese Abfrage weiter `/list`. Nuki Web – nach ≥ 60 s wird das Schloss einzeln neu
  gelesen (`GET /smartlock/{id}`, höchstens alle 2 Minuten).
- **Anzeige:** ein Zwischenzustand, der nach 3 Minuten nicht endet, wird nicht mehr gezeigt –
  stattdessen der letzte feste Zustand mit „Zustand unklar – zuletzt: …“ (Portal, Startkachel,
  Schnellaktionen; App-API: `state.stale: true`, die App zeigt den festen Zustand).
- **Sicherheit:** automatisches Aufsperren nutzt nur den echten, frisch abgefragten Zustand; ist
  er „unklar“, wird abgelehnt (Grund `state_unclear`, „Zustand des Schlosses unklar“).
- **Diagnose** auf der Seite „Geräte“: pro Schloss Quelle (Bridge/Nuki Web), roher Nuki-Code,
  Herkunft (`/list`, `/lockState`, `/smartlock`, `/smartlock/{id}`), abweichender Code der
  Übersicht, letzter Lesezeitpunkt, „in Bewegung seit“. Debug-Protokoll, wenn ein Zwischenzustand
  neu gelesen wird (ohne Tokens).
- Gerätetypen geprüft (Bridge `deviceType` und Web `type`: 0 Smart Lock 1/2, 1 Box – ignoriert,
  2 Opener, 3 Smart Door, 4 Smart Lock 3/4, 5 neuere Smart Locks): unverändert korrekt.
- Datenbank: Migration `002_state_diagnostics.sql` (neue Spalten in `lock_state`).

## 1.0.0
Braucht **GateControl ≥ 1.169.0** (Push-Bilder, Schnellaktionen in Mitteilungen,
5-Sekunden-Hintergrundlauf). Kostenpflichtiges Zusatz-Plugin (`license.required`), nicht in
GateControl Lifetime enthalten.
- **Nuki:** pro Schloss wählbar die lokale **Nuki Bridge** (HTTP-API über das Zugriffsziel
  „Nuki Bridge“, mehrere Bridges möglich, Anmeldung mit gehashtem Token `ts`/`rnr`/`hash` – der
  Token steht nie in einer URL; Anfragen pro Bridge nacheinander, mit Timeouts) oder **Nuki Web**
  (Cloud, API-Token). Smart Lock (Typ 0, 3, 4, 5): zusperren, aufsperren, öffnen (Falle);
  Opener (Typ 2): Summer. Pro Schloss: Name, Quelle, welche Aktionen es gibt, Türsensor ja/nein,
  „offen zu lange“ nach N Minuten (Standard 5, 0 = aus), Nachtkontrolle (Standard 22:00, aus
  möglich). Zustand: zu/auf/geöffnet/sperrt/blockiert …, Tür offen/zu, Batterie kritisch und %,
  erreichbar, Stand. Abfrage alle 30 s (die Bridge-Liste, kein Funkverkehr zum Schloss), direkt
  nach jeder Aktion und alle 10 s, solange ein automatisches Aufsperren auf die Tür wartet.
  Nuki Web: Bedienungen am Schloss / Keypad werden aus dem Protokoll in den Verlauf übernommen.
- **Ring (inoffiziell, ohne Gewähr):** Anmelde-Assistent auf der Seite „Geräte“ (E-Mail +
  Passwort → Bestätigungscode per SMS/E-Mail/App). Gespeichert wird **nur das Refresh-Token**
  (verschlüsselt, es erneuert sich laufend – immer das neueste), nie Passwort oder E-Mail; eine
  Geräte-ID wird einmal pro Installation erzeugt. Klingeln und Kameras mit Name, Akku, online;
  jede Kamera kann mit einem Schloss verknüpft werden. Klingeln und Bewegung werden ohne
  Push-Empfang **abgefragt** (alle 5 s die aktiven Ereignisse, alle 30 s die Ereignisliste als
  Nachlauf, ohne Doppelte); Verzögerung etwa 5–15 s plus Bild. Bei Fehlern wird gebremst (5 s …
  5 min, bei 429 nach Retry-After). Ist Ring gestört, zeigt das Plugin „Ring-Verbindung
  gestört“ und benachrichtigt die Administratoren höchstens einmal am Tag – Nuki läuft weiter.
- **Rechte** (Seite „Berechtigungen“): pro Person und Schloss keine / ansehen / zu-/aufsperren /
  auch öffnen; optional ein Wochen-Zeitfenster pro Person (z. B. Mo–Fr 07:00–20:00, auch über
  Mitternacht); „Automatisch aufsperren bei Ankunft erlauben“ (Standard aus); pro Kamera
  Klingel-Push (Standard an) und Bewegungs-Push (Standard aus). Admins bekommen nichts
  automatisch. Kiosk-Geräte und nur per Geräte-Vertrauen erkannte Portal-Besucher sehen nur.
  **Jede Aktion wird auf dem Server erneut geprüft** (Recht, Zeitfenster, höchstens 10 pro
  Minute und Person) und in den Verlauf geschrieben – auch abgelehnte.
- **Schnellaktionen** (App-Verknüpfungen, Schnelleinstellungen, Widget): pro Schloss und Recht
  „Haustür zusperren“ / „… aufsperren“ / „… öffnen“ (Opener „… Summer“), Rückfrage bei auf/öffnen,
  Zustand als Untertitel, Symbole Schloss / offenes Schloss / Tür. IDs `<lockId>:lock|unlock|open`.
- **Klingel-Push mit Bild** (Thema „Klingel“, hoch): an alle mit mindestens „ansehen“ auf dem
  verknüpften Schloss; wer „auch öffnen“ darf, bekommt den Knopf **„Tür öffnen“** (Rückfrage und
  Geräte-Entsperrung in der App) und alle „Ansehen“. Bewegung (Thema „Bewegung“, Standard aus)
  nur für wer sich pro Kamera angemeldet hat, höchstens eine pro Kamera in 5 Minuten.
- **Automatisch aufsperren bei Ankunft** über die Familie-Regel „Person kommt heim“ → Aktion
  „Haustür aufsperren“. Angenommen nur, wenn alles stimmt: nur aufsperren (nie öffnen),
  Zustimmung und mindestens „zu-/aufsperren“, Zeitfenster, höchstens alle 10 Minuten pro
  Person und Schloss, Schloss erreichbar und zugesperrt (frisch abgefragt), Tür zu (mit
  Türsensor). Sonst abgelehnt mit Verlaufseintrag und Mitteilung „Automatisches Aufsperren
  abgelehnt: …“. Nach dem Aufsperren „Haustür automatisch aufgesperrt“ mit „Wieder zusperren“;
  wird die Tür in 3 Minuten nicht geöffnet, sperrt das Plugin wieder zu (mit Türsensor) bzw.
  fragt per Mitteilung (ohne).
- **Sicherheit:** Tür zu lange offen, Schloss blockiert, > 10 Minuten nicht erreichbar,
  Batterie kritisch (einmal am Tag), Nachtkontrolle mit „Zusperren“ – Thema „Tür & Schloss“.
- **Verlauf** (eigene Tabelle, 90 Tage): jede Aktion mit wer, über was (App, Portal,
  Mitteilung, Automatik, System, Nuki, Keypad) und Ergebnis; Klingeln und Bewegung mit Bild
  (Bilder 1–30 Tage, Standard 7).
- **Oberfläche:** Admin-Seiten „Geräte“, „Berechtigungen“, „Verlauf“, „Einstellungen“; Portal-Tab
  mit Schlosskarten, letzten Bildern („Neues Bild“) und Verlauf; Start-Kacheln pro Schloss;
  App-API für den nativen Tab (README).
- Gemeinsamer Baustein `server/notify.js` (in allen Plugins gleich): reicht ein Bild (`image`)
  an GateControl weiter und schickt eine Mitteilung ohne Bild erneut, wenn GateControl das Bild
  ablehnt.
