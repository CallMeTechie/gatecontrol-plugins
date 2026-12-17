# Smart Home (gatecontrol-smarthome)

Phoscon/deCONZ-Integration als GateControl-Plugin – bisher fest in GateControl eingebaut; seit 1.7.0 auch Shelly und
Tasmota über ein GateControl-Gateway.

## 1.29.0

Zigbee-Diagnose: das Smart-Home-Teil zum Bereich „Zigbee-Diagnose“ im Reiter „Funk“ von GateControl (GateControl 1.359.0,
Gateway 1.67.0 mit `radio-diag`). Feature-Erkennung (`gc.radio.events`, Hook optional): `gatecontrol` bleibt `>=1.326.0`,
`edge.minGateway` bleibt 1.49.0.

- **Hook `zigbeeDiag({ gatewayId, devices })`** (`server/zigdiag.js`) → `{ devices: [{ mac, name, room }], hints }`: Geräte
  über die IEEE (deCONZ `uniqueid`, zigbee2mqtt-Ressourcen genau dieses GateControl-Gateways); Raum = Bereich der Ressourcen
  des Geräts, bei einer Lampe ohne Bereich die einzige deCONZ-Gruppe, in der sie steht. `hints`: eingeschaltete Ketten am
  Server mit einem Auslöser des deCONZ-Gateways dieser Geräte → `{ code: 'server_chain', chain: { id, name }, path:
  '#chain:<id>' }` (Befund „Kette läuft am Server“). Fehler → leere Antwort.
- **„Auf deCONZ verlegen“:** `GET /rules?source=server` trägt je Kette mit deCONZ-Auslöser `deconz { gateway, movable,
  reason }`; `POST /rules/:id/to-deconz` macht daraus eine deCONZ-Regel des Gateways (`rules.create`, wie der Builder:
  ein Auslöser Bewegung/Kontakt/Wasser/Temperatur ohne „seit“, höchstens ein festes Zeitfenster, Schalten/Dimmen von
  Lampe, Steckdose, Gruppe, Szene, höchstens eine Wartezeit in ganzen Minuten vor einem einzigen Schritt → `delay`,
  `retrigger` restart/ignore/cancel → reset/ignore/cancel; Name auf 20 Zeichen gekürzt; ausgeschaltet bleibt
  ausgeschaltet) und entfernt die Kette am Server. Sonst `SMARTHOME_RULE_INVALID` mit `detail` `move_devices|trigger|
  triggers|conditions|steps|quick|used`. Liste und Editor zeigen den Hinweis „deCONZ-Geräte nur alle n s“ mit Knopf oder
  Grund.
- **„Was ist passiert?“:** `GET /rules/:id/timeline` (nur Admins, mit der anfragenden Person als `actorId`) holt
  `gc.radio.events` der Zigbee-Geräte der Kette (Auslöser, geschaltete Geräte, Lampen einer Gruppe/Szene; ≤ 32 je
  Gateway; deCONZ-Gateway → GateControl-Gateway über `gc.radio.gateways` `smarthome.index`), bei deCONZ-Regeln zusätzlich
  die Regel-Ereignisse (`rule` = `deconz_rule_id`), und verbindet sie mit `rule_runs`: Abläufe mit Auslöser → Regel/Lauf
  (Δ, „am Server x s später“) → Rückmeldung (`state` in 5 s nach Wartezeit; Gruppe: erste Lampe) bzw. `noack` mit
  „zuletzt gesehen“, `unreach`; Läufe/Regeln ohne Auslöser; Lücken > 2 h der Auslöser; zigbee2mqtt nur `cmd` (keine
  Bestätigung → „Befehl gesendet“). `what_happened` und `interval` in `GET /rules…`; ohne `gc.radio.events` kein Knopf.
- Seite „Logikketten“: Knopf „Was ist passiert?“ bei Ketten mit Zigbee-Geräten, Dialog mit Geräten („zuletzt gehört“),
  Abläufen (Pille je Ergebnis, Erklärung), Lücken, „Grenzen der Zeitleiste“, „Protokoll der Kette“; Deep-Link
  `?focus=chain:<id>` hebt die Kette hervor. Texte DE/EN, Handbuch „Was ist passiert? und Zigbee-Diagnose“, „Neu in 1.29.0“.
- Mock-Host: `gc.radio.events` (Opt-in `opts.radio.actions.events`), `host.zigbeeDiag()`. Tests `test/zigbee_diag.test.js`.

## 1.28.0

Shelly und Tasmota, die sich am MQTT-Broker des Gateways melden, übernimmt das Plugin von selbst – auch mit einem Konto,
das von Hand im Reiter „MQTT“ angelegt wurde (der Fall Tasmota 16, Standard-Build ohne mDNS, Topic = Konto, Full Topic
`tasmota/%topic%/%prefix%/`). „Gerät hinzufügen“ findet Geräte auch ohne mDNS. Feature-Erkennung, `gatecontrol` bleibt
`>=1.326.0`, `edge.minGateway` bleibt 1.49.0.

- **Edge-Teil:** Nachrichten auf `shellies/<name>/…` und `tasmota/<topic>/…` eines Geräts, das nicht in der Liste des
  Serverteils steht (der Broker gibt dem internen Konto die Topics aller Konten darunter – auch fremder), → einmal gefragt,
  was es ist (Tasmota `cmnd/STATUS 0`, Shelly Gen2+ `Shelly.GetDeviceInfo` mit `src <base>/gcinfo`, Gen1 `announce`) →
  Ereignis `seen { devices: [{ base, family, name, model, firmware, ip, mac, id }] }`, sobald es geantwortet oder live
  gemeldet hat (ein gespeichertes „Online“ allein reicht nicht); `gc.handle('seen')` für den Serverteil nach einem
  Neustart. `normalize`: Tasmota `stat/STATUS0` (auch geteilt: `STATUS`, `STATUS2`, `STATUS5`), Shelly
  `gcinfo/rpc`, `wifi.sta_ip`, Gen1 `info` (Adresse, MAC) und `announce` (`id`).
- **Serverteil:** `seen` (und `gc.edge.call 'seen'` nach `$started`/`$online`) → Gerät im Bereich „Neu“, Name aus dem
  Gerät, `configured`, ohne Konto des Plugins (`mqtt_user` leer, `config.adopted`) – das vorhandene Konto bleibt. Nicht
  übernommen: gleiche `base`, gleiche MAC unter anderem Topic, im Plugin entfernt (`settings edge.ignored`: Gateway,
  `base`, MAC). Routen `GET /edge/adopted`, `POST /edge/adopted/ack`, `GET /edge/ignored`, `POST /edge/ignored/restore`
  (holt `seen` sofort). „Neues MQTT-Passwort“ für ein übernommenes Gerät legt erst dann ein Konto des Plugins an.
- **Suche:** `discover` fragt zusätzlich `gc.lan.neighbors()` (Gateway-Merkmal `lan-neighbors`, ARP-Tabelle; ältere
  Gateways: nur mDNS wie bisher) und die Adressen der Geräte am Broker – nur private Adressen, nicht das Gateway selbst,
  höchstens 64 je Runde, 1/s, 2,5 s je Gerät, jede Adresse höchstens alle 30 min; kein Durchlauf des ganzen Subnetzes.
  `GET /edge/found` sagt `scanning`, „Gerät hinzufügen“ fragt solange nach (≤ 90 s).
- Seite: Hinweis „n Gerät(e) neu übernommen“ (Stil des Fund-Hinweises), „entfernte Geräte“ mit „Wieder aufnehmen“ im
  Dialog „Gerät hinzufügen“, „eigenes MQTT-Konto“ beim Gerät. Texte DE/EN, Handbuch „Shelly und Tasmota“, „Neu in 1.28.0“.
- Tests `test/edge_takeover.test.js` (Szenario Tasmota mit von Hand angelegtem Konto, entfernt → nicht wieder, Nachbarn).

## 1.27.0

„Gateway ersetzen“ löst die drei Aktionen rund ums neue Gateway direkt im Dialog aus – mit einem GateControl, das die
Funk-Aktionen des Administrators an Plugins gibt (`gc.radio.pair` & Co., GateControl 1.354.0). Feature-Test
(`replace.radioActions`): ohne sie bleibt alles wie in 1.26.0; `gatecontrol` bleibt `>=1.326.0`.

- **Einbinden mit einem Klick (Schritt 1):** `GET /replace/candidates` nennt unter `connect` die GateControl-Gateways mit
  deCONZ, die noch nicht im Smart Home sind (`gc.radio.gateways`, `smarthome.offer`). `POST /replace/connect { gateway }`
  ruft `gc.radio.connectSmarthome` – dieselbe Logik wie „Im Smart Home einbinden“ (Route, Zugriffsziel, deCONZ frei, dann
  der eigene Hook `connectFromGateway`). Antwort nach höchstens 20 s, sonst `{ state: 'running' }` und
  `GET /replace/connect?gateway=` fragt nach; danach ist das neue Gateway in der Liste gewählt.
- **Anlernen:** bei zigbee2mqtt jetzt auch aus dem Dialog (`gc.radio.pair`), deCONZ weiter über seine REST-API. Die Ansicht
  hat `join.until` (Restzeit, bei zigbee2mqtt von GateControl `gc.radio.pairState`) und `found`: was seit dem Anlernen
  aufgetaucht ist, über die IEEE den alten Einträgen zugeordnet – `moved` (mit altem Namen), `pairing` (GateControl hat es
  gesehen, noch nicht eingerichtet) oder `new` (war nicht am alten Gateway).
- **Touchlink** (nur mit der Capability `radio-touchlink` des Gateways; bei deCONZ über das GateControl-Gateway mit dem
  Zugriffsziel des Plugin-Gateways): `POST /replace/:id/touchlink` sucht, `GET /replace/:id/touchlink` liefert die Lampen in
  der Nähe (eine Lampe des alten Gateways mit Namen, `match`), `POST /replace/:id/touchlink/identify | reset { ieee }`.
  Nach dem Zurücksetzen lernt das Gateway 60 s an – der Dialog zeigt das wie das Anlernen. Ersetzt das vorläufige
  `gc.radio.touchlink` aus 1.26.0.
- Jeder Aufruf nennt den Administrator der Anfrage (`actorId`); Absagen des Gateways (`busy`, `not_running`, …) kommen als
  `reason` mit Text. Dialog DE/EN im Stil von 1.26.0 (`ui/replace.js`, `ui/admin.html`).
- Testhost: `opts.radio.actions` (`tools/testing/mock-host.js`). Tests `test/replace.test.js`; Handbuch „Gateway ersetzen“,
  „Neu in 1.27.0“.

## 1.26.0

„Gateway ersetzen“ (freigegebener Entwurf „Gateway ersetzen“ mit allen Empfehlungen; abweichend davon schlägt die Seite den
Austausch schon nach **2 Tagen** ohne Antwort vor, nicht nach 7). Baut auf dem Einbinden mit einem Klick auf (1.25.0,
Hook `connectFromGateway`); `gatecontrol` bleibt `>=1.326.0`.

- **`server/replace.js`, `migrations/008_replace.sql`** (`replacements`, `replacement_items`): ein Umzug von einem Ort
  (`d:<gateway>` deCONZ hier, `z:<GateControl-Gateway>` zigbee2mqtt) zu einem anderen, in beide Richtungen. Beim Start werden
  Geräte (mit IEEE: deCONZ `uniqueid` → IEEE-Teil, zigbee2mqtt `ieee`), deCONZ-Gruppen und die Ketten des alten Orts notiert
  (`old_json` für „Rückgängig“). Jeder Hintergrundlauf (und der Dialog) paart neu aufgetauchte Geräte (`pairUp`: gleiche
  uniqueid, dann gleiche Art/Messgröße, dann gleiche Klasse; Endpunkte/Kanäle der Reihe nach) und **die alte Zeile übernimmt
  die neue Identität** (`adopt`): ihre id bleibt, damit Name, Besitzer, Bereich, Art (`kind_set`), Ketten und Heizung
  weiter auf sie zeigen; die frische Zeile geht (Besitzer und Verweise wandern mit, auch Heizungsraum `t:<id>`, `members_json`,
  Versatz). deCONZ: der Name geht ins neue deCONZ; zigbee2mqtt: `named`.
- **Gruppen:** deCONZ merkt sich beim Abgleich die Lampen einer Gruppe (`capabilities.members`, uniqueids; im Portal
  ausgeblendet). Am neuen deCONZ wird die Gruppe angelegt, sobald alle ihre Lampen da sind (`POST /groups`, `PUT /groups/:id`);
  bei zigbee2mqtt wird sie eine Gruppe des Plugins (`server/vgroup.js`, `deconz_type 'vgroup'`, schaltet die Lampen einzeln,
  Zustand aus den Lampen, steht unter der Funk-Quelle).
- **Ketten:** eine deCONZ-Regel zieht zum neuen deCONZ (Objekte neu, höchstens alle 10 min ein neuer Versuch), sonst wird
  sie eine Kette am Server (`toV2`, `edgerules.check`); Taster eines WLAN-Geräts / „Andere Kette starten“ → „kann nicht
  umziehen“.
- **Abschluss** `{ rest: 'keep' | 'remove' }`: Nachzügler bleiben als „nicht erreichbar“ (`deconz_type 'moved'`, aus) und
  ziehen später noch um, oder gehen mit Besitzern und aus den Ketten; das alte deCONZ-Gateway wird entfernt. **Rückgängig**
  bis dahin (Zeilen zurück, Regeln/Gruppen am neuen deCONZ gelöscht).
- **Vorschlag** (`suggestion`): ein Gateway seit über 2 Tagen ohne Antwort und ein Zigbee-Gateway, das danach dazukam und in
  der letzten Stunde antwortete. Ein leeres deCONZ-Gateway gilt jetzt als erreicht (`last_seen_at`), wenn es seine Listen liefert.
- **Touchlink** nur, wenn GateControl `gc.radio.touchlink` hat und das Gateway `radio-touchlink` meldet (Server-Teil folgt).
- **Kollisionen** (`store.upsertResource`): eine deCONZ-id, die schon eine andere Zeile hat, parkt diese (`~<id>`, aus) –
  der Unique-Index `(gateway_id, deconz_type, deconz_id)` ließ sonst den ganzen Abschnitt des Abgleichs scheitern; eine andere
  uniqueid unter derselben id ist nie dieselbe Zeile (Besitzer gingen sonst ans falsche Gerät).
- **API** (nur Admins): `GET /replace`, `/replace/candidates?old`, `/replace/preview?old&new`, `POST /replace`,
  `GET /replace/:id`, `POST /replace/:id/join | touchlink | finish | undo`. Seite: Hinweis oben, Dialog in vier Schritten
  (`ui/replace.js`), „Gateway bearbeiten“ › „Durch anderes Gateway ersetzen …“, „Gateway ersetzen …“ bei zigbee2mqtt.
- Tests `test/replace.test.js`; Handbuch „Gateway ersetzen“, „Neu in 1.26.0“.

## 1.25.0

„Im Smart Home einbinden“ mit einem Klick (Wunsch: ein einfacher Weg, neue Gateways einzubinden – etwa ein Pi mit RaspBee
II statt eines defekten Phoscon-Geräts). Braucht für den Klick GateControl **1.351.0**; `gatecontrol` bleibt `>=1.326.0` –
ältere Server rufen den neuen Hook nie auf, dort bleibt „Phoscon verbinden“ wie bisher.

- **Hook `connectFromGateway({ target, index, name, unlocked })`** (`server/index.js` → `service.connectFromGateway`):
  GateControl hat die Route zu deCONZ auf dem Gateway als Zugriffsziel `index` zugewiesen und deCONZ 60 s freigegeben.
  Das Plugin holt sofort den Schlüssel (bei „nicht erreichbar“ – die neue Route ist evtl. noch nicht auf dem Gateway –
  bis zu 4 Versuche im Abstand von 3 s), legt das Gateway mit dem Namen des GateControl-Gateways an oder behält ein
  Gateway, das dieses Ziel schon nutzt (Name bleibt; der Schlüssel wird nur erneuert, wenn der alte nicht mehr geht),
  und synchronisiert. Antwort `{ ok: true, gateway: { id, name, created }, counts }` oder `{ ok: false, code }`
  (`DECONZ_LINK_BUTTON_NOT_PRESSED`, `DECONZ_UNREACHABLE`, `SMARTHOME_NO_TARGET`, `INVALID`, `SMARTHOME_BUSY` während
  eines Imports) – Codes statt Ausnahmen, die verlieren ihren Code auf dem Weg zum Host.
- **Leere Plätze der Zugriffsziele** (GateControl ≥ 1.351.0: eine gelöschte Route bleibt als Platz `missing: true`
  stehen, damit `target_index` der anderen Gateways gilt): `GET /gateways` liefert `target_missing`, die Seite zeigt
  „Route gelöscht (#…) – die Route gibt es nicht mehr …“; „Phoscon verbinden“ und „Bearbeiten“ bieten solche Plätze
  nicht an (außer dem eigenen im Bearbeiten-Dialog).
- Dialog „Phoscon verbinden“: Hinweis auf den Weg über die Gateway-Seite.
- Mock-Host (`tools/testing/mock-host.js`): `host.connectFromGateway(payload)` wie der Bootstrap des Hosts
  (`{ supported: false }` ohne Hook) und Ziele mit `missing: true`.
- Tests: `test/connect_from_gateway.test.js` (neues Gateway, vorhandenes mit gültigem / ungültigem Schlüssel, kein
  Schlüssel, Fehlercodes, erneute Versuche, leerer Platz).

## 1.24.0

Auslöser „Hausalarm“ in Ketten am Server (freigegebener Entwurf „Auslöser Hausalarm in den Smart-Home-Logikketten“, offene
Fragen nach den Empfehlungen entschieden). Braucht GateControl **1.339.0** (`gc.homeAlarm`, Berechtigung `homeAlarm`);
`gatecontrol` bleibt `>=1.326.0` – das Plugin prüft zur Laufzeit, ob es `gc.homeAlarm` gibt.

- **Auslöser `{ kind: 'alarm', level: 'high' | 'medium' | 'clear', gatewayId?, causes?, afterHigh? }`** (kompiliert
  `{ k: 'alarm', level, gw, causes?, high? }`), nur in Ketten am Server: `server/edgerules.js` lehnt ihn für Ketten am
  Gateway ab, `server/rules.js` auch für deCONZ-Regeln (`alarm_not_server`). „mittel“ mit Ursachen-Filter (`deauth`,
  `outage`, `sensor`; Standard ohne den ausgefallenen Funk-Sensor), „Entwarnung“ optional „nur nach hoch“, „hoch“ ohne
  Ursache (immer ein Angriff).
- **Nur Admins, keine Schnellaktion, kein Portal:** „Von Hand (App)“ in derselben Kette wird abgelehnt (`alarm_manual`),
  eine Portal-Freigabe auch (`alarm_quick`); `quick_users` werden beim Speichern geleert. Schnellaktionen und
  `/portal/chains` lassen solche Ketten aus.
- **Engine** (`edge/rules.js`): `onAlarm(ev)` startet die passenden Ketten sofort (`by: 'alarm'`, Kontext `ctx`: Stufe,
  Art, Ursache, Gateway, Vorfall, Beginn, Zahlen). Verspätet zugestellt (Zeitpunkt des Ereignisses `at`, ohne `at`
  `startedAt`, mehr als 10 Minuten vor dem Empfang – etwa nach einem Neustart nachgeholt) → nur ein Laufeintrag
  `skip` / `late`; ein Hochstufen spät im Vorfall schaltet sofort. Warte-Schritt `{ until: 'clear' }` („endet früher bei Entwarnung“):
  die Entwarnung des Vorfalls, der den Lauf startete, beendet das Warten (Code `clear`); kam sie schon während des
  Schaltens, entfällt das Warten.
- **Paralleles Schalten am Server** (`io.parallel`): aufeinanderfolgende Schalt-Schritte gehen zusammen hinaus
  (`Promise.all`); dasselbe Gerät zweimal beginnt einen neuen Block. Am Gateway bleibt es der Reihe nach.
- **`server/serverchains.js`:** Hook `gc.homeAlarm.on`, letzter `seq` und die letzten Kennungen in `gc.storage`
  (`homeAlarm`); `start()` holt Verpasstes mit `gc.homeAlarm.events({ after })` nach und entdoppelt über `id`; ein
  zurückgesetzter Speicher des Kerns (Cursor kleiner als `after`) wird übernommen. `GET /rules/devices?server=1` liefert
  `alarm { available, gateways }` und die Familie der WLAN-Geräte.
- **Protokoll:** `rule_runs.detail_json.ctx` → `runs[].alarm`; neue Codes `alarm`, `late`, `clear`, `by: 'alarm'`.
- **Seite:** „+ Hausalarm“ (rot, „nur am Server“; ohne `gc.homeAlarm` ausgegraut mit „ab GateControl 1.339.0“), Haken
  „endet früher bei Entwarnung“ am Warten, Vorlage „Bei Alarm nachts Licht an“ (Zigbee zuerst, „ignorieren“
  voreingestellt), Warnhinweis bei WLAN-Geräten (Tuya, Shelly, Tasmota) im Editor und in der Liste, Protokolltexte
  „ausgelöst durch Hausalarm …“, „Entwarnung, Warten vorzeitig beendet“, „verspätet, nicht geschaltet“ und bei
  deCONZ „bestätigt heißt angenommen“.
- **Manifest:** `permissions.homeAlarm: true` (das Update fragt einmal nach Zustimmung). `gatecontrol.ref` auf v1.339.0.
- **Mock-Host:** `gc.homeAlarm` (`tools/testing/mock-home-alarm.js`, ab `gatecontrol: '1.339.0'` oder `opts.homeAlarm`):
  `on`, `events`, `state`, `gateways`; `host.homeAlarm.raise / store / reset`.
- Tests: `test/home_alarm_engine.test.js`, `test/home_alarm_chains.test.js`, `tools/test/home-alarm-api.test.js`.
- Offen: Bei deCONZ-Lampen setzt `setResourceState` den Sollzustand weiter vorab in den Cache – „bestätigt“ heißt
  „angenommen“ (Entwurf Frage 10: getrennt zu korrigieren).

## 1.23.1

Fehlerbehebung im Test, kein geänderter Plugin-Code: Das Release 1.23.0 scheiterte (Tag vorhanden, kein GitHub-Release) an
`test/tuya_protocol.test.js` „a 3.3 device that hangs up on our key …“ – `'offline' !== 'key'`. 1.23.1 bringt die
Neuerungen von 1.23.0.

- **Ursache:** Die Statusabfrage enthält die Uhrzeit (`t`, ganze Sekunden aus `Date.now()`). Das Test-Gerät
  (`test/fixtures/tuya_device.js`) entschlüsselt sie mit seinem anderen Schlüssel; in etwa einer von 256 Sekunden ergibt
  das gültiges Padding, aber kein JSON. Das `JSON.parse` stand außerhalb des `try`, warf deshalb in unser `write` hinein,
  statt aufzulegen wie ein echtes Gerät – der Edge-Teil wertete das als „nicht erreichbar“ (`failed(d, false)`) und
  meldete nach drei Versuchen „offline“. Das Release lief in genau so eine Sekunde (29.11.2026, 21:00:01 UTC), die
  PR-CI nicht.
- **Behoben in der Test-Gerät-Nachbildung:** Auch eine Nutzlast, die zwar entschlüsselt, aber kein JSON ist, lässt das
  Gerät auflegen. `edge/tuya.js` bleibt unverändert: In GateControl wirft `gc.lan.tcp`-`write` nicht wegen der Antwort
  des Geräts; ein Gerät mit anderem Schlüssel legt auf und wird wie bisher nach drei Versuchen „key“.
- **Tests:** der bisherige Test unverändert, dazu derselbe Ablauf mit der Uhr auf 2026-11-29 21:00:01 UTC (vorher rot).

## 1.23.0

- **Haushaltsgeräte: Heizung und Logikketten (GateControl ≥ 1.329.0).** Ein GateControl TV ohne Anmeldung bekommt jetzt auch alle Heizungsräume (Karte mit Ist-Wert, Soll-Stepper, Presets; Boost / „Zurück zum Plan“ daneben) und alle eingeschalteten Logikketten mit „Von Hand (App)“ als Schnellaktionen – ohne Zuweisung bzw. Freigabe, `household: true` markiert. In den Räumen gelten die Grenzen einer zugewiesenen Person (Obergrenze des Raums, Boost nur ohne Obergrenze, kein Betrieb, kein „Plan heute aussetzen“, kein „Heizung abwesend“).
- **Reihenfolge beim Haushaltsgerät:** zuerst die Geräte wie in 1.22.0 (Lichter, Steckdosen, Gruppen, dann Rollläden, Szenen, Batterie-Sensoren), danach die Räume (höchstens 8) und zuletzt die Ketten (höchstens 8) – nur im Rest der 16 Schnellaktionen, damit die Geräte nicht verdrängt werden. Passt neben einer Raumkarte Boost / „Zurück zum Plan“ nicht mehr, kommt die Karte allein. Bei persönlicher Anmeldung bleibt alles wie bisher (Ketten, Räume, dann Geräte).
- **Client-API für die Apps** (`permissions.app`, neu): nur `GET portal/heating`, `POST portal/heating/rooms/:id`, `GET portal/chains`, `POST portal/chains/:id/run`; alles andere antwortet den Apps 404. `app.household.api` gibt genau diese vier Routen für Haushaltsgeräte frei; das Plugin prüft selbst (alle Räume mit den Grenzen einer zugewiesenen Person, alle Ketten mit „Von Hand (App)“).
- Das Update fragt einmal nach Zustimmung (neue Berechtigung `app`).

## 1.22.0

- **Haushaltsgeräte (GateControl ≥ 1.329.0):** Ein GateControl TV ohne Anmeldung bekommt alle eingeschalteten Geräte des Hauses (Lichter, Steckdosen, Gruppen, Szenen, Rollläden) als Schnellaktionen, `household: true` markiert, und darf sie schalten – ohne Zuweisung. Thermostate und Logikketten bleiben den Personen.
- `plugin.json` `app.household: {}` (nur Schnellaktionen).

## 1.21.0

- **Tuya Stufe 1 – WLAN-Geräte lokal** (freigegebener Entwurf „Tuya lokal“, Fragen 60–69 jeweils Variante a). Steckdosen/Leisten (`cz`, `pc`), Schalter (`kg`, `tdq`), Lampen und LED-Streifen (`dj`, `dd`, `fwd`, `dc`, `xdd`) über das GateControl-Gateway, ohne Tuya-Cloud im Betrieb.
  - **Edge-Teil** `edge/tuya.js` (neu): Protokolle 3.1 (MD5-Signatur, AES-ECB), 3.2/3.3 (Versionskopf, AES-ECB, CRC32), 3.4 (Sitzungsschlüssel, HMAC-SHA256) und 3.5 (6699-Rahmen, AES-GCM); „device22“ (3.3, DP_QUERY → CONTROL_NEW). Eine TCP-Verbindung je Gerät (`gc.lan.tcp`, Port 6668), Heartbeat 10 s, Abbruch nach 35 s Stille, Wiederverbinden 2 s … 60 s; alle 10 min eine Abfrage aller Datenpunkte. Scan über UDP 6666/6667/7000 (Broadcast-Anfrage an 7000 für 3.5-Geräte, `gc.lan.udp.send` mit `udp.broadcast`); ein Gerät ohne feste IP folgt einer neuen Adresse. Drei Fehlversuche „wie falscher Key“ bei per Scan sichtbarem Gerät (bzw. eine nicht passende Sitzungsprüfung) → `key`, danach nur alle 10 min. Datenpunkte ↔ Kanäle `switch:<n>` (Leistung `cur_power`) und `light:0` (Helligkeit, Weißton als Mired, Farbe H/S, Szenen) über ein Profil je Gerät.
  - `edge/index.js`: Konfiguration `tuya` [{ id, key, ip?, hint?, ver?, p }] (Keys mit `gc.store` `tuya` gehalten – Frage 62a), Basis `tuya/<id>`, Familie `tuya`; Befehle ohne MQTT (`commands` liefert `{ tuya }`, auch in Logikketten und für `gc.handle('command')`), neue Handler `tuya.scan` und `tuya.status`, `info.tuya`. Grenze: Verbindungen des Gateways − 4 (64 ab Gateway 1.49.0 → 60).
  - **Server-Teil** `server/tuya.js` (neu): Import aus der Tuya-Cloud (signierte OpenAPI-Anfragen, Regionen als `permissions.network.internet`, Geräteliste `iot-01/associated-users/devices`, Datenpunkte über `shadow/properties` und `specification`), aus devices.json (tinytuya) oder von Hand; Profile aus dem Mapping, der Kategorie oder dem ersten Status (Art `auto`); Hub (`wg2`) und Untergeräte nur angezeigt (Stufe 2), unbekannte Geräte mit wählbarem Ein/Aus-Datenpunkt als Schalter (Frage 65a). Keys nur als Secrets `tuya.key.<id>`, Zugang als `tuya.cloud` (abwählbar, Frage 66a); nie an den Browser. Optionale Rechte `tcp.lan`, `udp.port:6666/6667/7000`, `udp.broadcast` werden mit `gc.edge.requestCapability` angefragt. „Key passt nicht mehr“: eine Mitteilung je Gerät (Thema `gateway_unreachable`), „Key neu holen“ (Cloud, devices.json, von Hand).
  - Routen `/edge/tuya/status|request|import|scan|add|cloud`, `POST /edge/devices/:id/tuya_key`, `PUT /edge/devices/:id { tuya: { ip, dp } }`.
  - **Seite:** Assistent „Tuya-Geräte hinzufügen“ (`ui/tuya.js`, drei Schritte wie im Entwurf), Karten mit „Key passt nicht mehr“, „Rechte fehlen“, „Nicht unterstützt“, Tuya-Teil im Gerätedialog (feste IP, Key neu holen, Schalter-Datenpunkt).
  - **Widgets:** Farblampen (Tuya, deCONZ, zigbee2mqtt) bekommen Weißton (Kelvin) und acht feste Farben als Bedienelemente, Tuya-Lampen ihre Szenen (Frage 64a); nicht erreichbare Edge-Geräte (und „Key passt nicht mehr“) sperren die Bedienelemente (`disabled`). Portal: `ct`/`color` auch für Edge-Lampen.
- **Manifest:** `edge.optionalCapabilities` um `tcp { lan }` und `udp { ports: [6666, 6667, 7000], broadcast }` ergänzt (kein `update_pending`), `edge.minGateway` **1.49.0** (Gateways 1.46–1.48 lehnen ein Paket mit tcp/udp in `optionalCapabilities` ganz ab – **Gateway zuerst aktualisieren**), `gatecontrol` **>=1.326.0**, `permissions.network.internet` mit den sechs Regionen der Tuya-OpenAPI (das Update fragt einmal nach Zustimmung). `gatecontrol.ref` auf v1.326.0.
- Mock-Host: optionale `tcp.lan`/`udp.port:<n>`/`udp.broadcast`, `gatewaySupported`/`unsupported`.
- Tests: `tuya_protocol` (Rahmen, CRC/HMAC/GCM, 3.1-Signatur, Broadcasts, Datenpunkte, Verbindungen 3.1/3.3/3.4/3.5 gegen ein unabhängig geschriebenes Testgerät, falscher Key, device22), `tuya_edge`, `tuya_server` – nur selbst erzeugte Keys.
- Offen: Tuya-Zigbee-Hub (Stufe 2), Energie (`add_ele`) und Strom/Spannung werden noch nicht gezeigt; die Szenen-Werte sind die Standardszenen der Tuya-App und an echten Lampen noch zu prüfen.

## 1.20.0

- **Bug: Bereich umbenennen verlor den Heizplan.** Ein Raum war an den Namen seines Bereichs gebunden (`heat_rooms.room_key 'a:<Bereich>'`); nach dem Umbenennen bekam der neue Name eine neue, leere Zeile, Plan, Betrieb und eigene Temperaturen blieben an der alten hängen. Jetzt merkt sich jede Zeile ihre Thermostate (`members_json`, Migration `007_heating_ext.sql`; vorher aus `applied_json.done` bzw. `t:<id>`); ein Bereich, der weg ist, gibt seine Zeile an den Bereich, in dem seine Thermostate jetzt sind (auch wenn sie einzeln umziehen: eine inzwischen angelegte, nicht eingerichtete Zeile weicht). Die Raum-ID bleibt (Portal, Apps, Urlaub).
- **Feiertage wie Sonntag** (freigegebener Entwurf „Thermostate“): neu `server/holidays.js` (Ostern nach Meeus/Jones/Butcher, Feiertage je Bundesland, Bundesland aus dem Standort der Logikketten). Schalter je Plan (`heat_plans.holidays`, Standard an; Plan-Dialog „Ausnahmen“), Einstellung `heat_region` (auto | DE | Bundesland). `presetAt`/`changesOf`/`slotStart`/`todayOf` laufen an Feiertagen den Sonntag. Am Gateway: `heat.hol` (Daten dieses und des nächsten Jahres) und `room.hol`, `edge/heat.js planAt` nimmt sie.
- **Versatz je Thermostat** (`heat_thermostats`, −5…+5 °C, halbe Grad): `PUT /heating/rooms/:id { offsets: { <id>: n | null } }`, Feld im Raum-Dialog. Anzeige (`thermostats[].value/setpoint`) korrigiert, Befehle `Soll − Versatz` (Server, Gateway `th.off`). zigbee2mqtt-Thermostate am Gateway mit setzbarem `local_temperature_calibration` (Exposes) bekommen den Versatz als Kalibrierung (`commands` Op `calibration`, `normalize` liest `cal`); Event `cal` meldet dem Server, was sie melden – dann rechnet er nichts mehr ein (`thermostats[].calibrated`).
- **Boost-Temperatur einstellbar** (Einstellung `heat_boost`, 20–30 °C, Standard 30) für Thermostate ohne eigenen Boost, am Server und am Gateway (`heat.bt`); Hinweistexte nennen den Wert.
- **Fensterkontakte am Gateway** (GateControl-Gateway mit Kennung `radio-contacts`, gatecontrol-gateway#77): neue optionale Fähigkeit `gatecontrol/contacts/#` (der Server fragt einmal je Gateway danach). Ist sie bestätigt, bekommt ein Raum am Gateway die Kontakte, die das Gateway selbst hört (Bluetooth `ble:<MAC>`, zigbee2mqtt `z2m:<IEEE>` desselben Gateways) als `ct` mit der Wartezeit `wm`; `edge/index.js` abonniert `gatecontrol/contacts/#` nur dann, `edge/heat.js` senkt nach der Wartezeit selbst (offen zählt 2 h nach der letzten Meldung, offline nicht). Event `contacts` (`ok` sobald das Gateway liefert, `none`, `denied`, `error`, `off`); mit `ok` und ohne andere Fensterquelle schickt der Server kein `win` mehr für den Raum. Ohne neues Gateway oder Bestätigung: wie 1.19.0.
- `edge.capabilities` und `gatecontrol` unverändert; `edge.optionalCapabilities` um `gatecontrol/contacts/#` ergänzt (optional, kein `update_pending`).
- Offen: zigbee2mqtt-Räume am Server bekommen den Versatz als Soll-Korrektur, nicht als Gerätekalibrierung (GateControl reicht `local_temperature_calibration` noch nicht durch). Shelly TRV / BLU TRV: Korrektur über das Soll.

## 1.19.0

- **zigbee2mqtt-Thermostate mit Preset, Boost und Fenster** (GateControl-Gateway 1.47.0, gatecontrol-gateway#75,
  Kennung `z2m-thermostat-ext`). Alles nur, wenn das Gateway die Kennung meldet und die caps des Geräts das Feld nennen
  – sonst wie 1.18.0.
  - **Server-Teil:** `server/zigbee.js` liest die Kennung aus `gc.radio.zigbee().gateways[].capabilities` (oder
    `.features`) und übernimmt dann für Thermostate `caps.boost` → `capabilities.boost` / `state.boost`, `caps.boostTime`
    → `capabilities.boost_time { min, max, step, unit }`, `caps.windowOpen` / `caps.windowDetection` →
    `capabilities.window_open` / `state.window_open`, `caps.presets` → `capabilities.presets`, `values.preset` →
    `state.preset`; `setState` schickt `boost` und – nur zusammen mit `boost: true` – `boost_time` (auf Grenzen und
    Schritt). Ohne Kennung kommt auch ein `caps.boost` nicht mehr in die Ressource (bisher vorweggenommen seit 1.14.0).
  - **Heizung am Server:** Boost über den Boost des Geräts (`{ boost: true }`, mit `boost_time` in der Einheit des
    Geräts, wenn es `s` oder `min` nennt), danach `{ setpoint, boost: false }`; „Aus“ nach einem Boost schaltet ihn mit
    aus. `window_open: true` eines Thermostats zählt wie ein Fensterkontakt des Raums (gleiche Regeln: Einstellung des
    Plans, 1 / 2 / 5 min, Frostschutz, `ttl` 2 h am Gateway). Raumansicht: `thermostats[].device_preset`, `.window_open`,
    `window.devices`, `boost.device`; Status „Boost (Gerät)“ (de/en), wenn jedes erreichbare Thermostat selbst boostet.
    „Wird übertragen“ für zigbee2mqtt-Thermostate am Gateway während eines Boosts: erledigt, sobald das Gerät seinen
    Boost oder 30 °C meldet; ohne Kennung weiß der Server nicht, welchen Weg das Gateway nimmt, und zählt es nicht.
  - **Plan am Gateway:** `edge/index.js` liest aus den Exposes (`zigbee2mqtt/bridge/devices`) einen setzbaren binären
    Boost (`boost_heating` vor `boost`) mit `value_on` und `value_off`; dann schickt `edge/heat.js` `{ <prop>: value_on }`
    statt 30 °C und am Ende `{ <prop>: value_off }` mit dem Soll (erledigt, sobald das Gerät es meldet; ein schon
    laufender Boost wird nicht noch einmal geschickt). Fehlt etwas davon: 30 °C wie bisher. `commands` kennt für
    zigbee2mqtt-Thermostate `boost` (mit `prop`, `on`, `off`), `normalize` liest den gemeldeten Boost.
  - **Seiten:** nur vorhandene Elemente – Status-Text / Hinweis „Boost (Gerät)“, beim Thermostat „Preset am Gerät“,
    „Fenster offen (Gerät)“ und die Fensterregel; die Fenster-Anzeige der App-Karte auch für Geräte-Fenster.
- Die Warnung bei „zigbee2mqtt abgelehnt“ (Log und Hinweis `chain.z2m_unavailable` de/en) nennt auch die Heizung.
- `edge.capabilities`, `edge.optionalCapabilities` und `gatecontrol` unverändert – kein `update_pending`.
  Hinweis: GateControl reicht die neuen Felder und die Kennung heute noch nicht an Plugins durch (`homeRadio.js`
  `cleanZigbeeCaps` / `cleanZigbeeValues` / `cleanCommand`, `pluginZigbee().gateways`); bis dahin gilt am Server
  1.18.0, der Boost am Gateway (Exposes) wirkt schon.

## 1.18.0

- **zigbee2mqtt-Thermostate im Plan am Gateway** (Fortsetzung von 1.17.0, gleiche Entscheidungen: Zuständigkeit Gateway vs.
  Server, `gc.store`, Bestätigung über das gemeldete Soll, höchstens 3 Versuche, Fenster-Gültigkeit 2 h, ≤ 8 Thermostate
  je Raum, ≤ 24 Räume je Gateway).
  - **Zuständigkeit:** Ein Raum, dessen Thermostate alle am selben Gateway hängen – Shelly/BLU TRV und/oder
    zigbee2mqtt-Thermostate dieses Gateways (`capabilities.gateway_id`) –, läuft am Gateway, zigbee2mqtt aber nur, wenn
    die optionale Fähigkeit `mqtt.topic:zigbee2mqtt/#` für das Gateway bestätigt ist (`gc.edge.capabilities`, je
    Gateway höchstens einmal pro Minute gefragt) und das Gateway das Topic nicht ablehnt (Ereignis `z2m` `denied` → Raum
    zurück an den Server; nach `$started` wird neu gefragt). Ohne Bestätigung, mit deCONZ oder mit Thermostaten an zwei
    Gateways bleibt der Raum am Server wie bisher. Die Heizung fragt die Fähigkeit nicht an (das tun nur die Ketten).
  - **Übergabe** wie 1.17.0: ab dem Wechsel schickt der Server dem Raum nichts mehr; das Gateway schickt nur, was ein
    Thermostat noch nicht meldet – ein Soll, das der Server schon geschickt hat, geht nicht noch einmal hinaus. Wird die
    Bestätigung zurückgenommen, übernimmt der Server wieder, das Gateway bekommt den Raum nicht mehr.
  - **Edge-Teil:** `edge/heat.js` nimmt Thermostate `fam: 'z2m'` (`zigbee2mqtt/0x<IEEE>`, `thermostat:0`, `name`,
    `step`, `modes`); Befehle an `zigbee2mqtt/<Name>/set` mit dem Soll-Feld, das das Gerät anbietet
    (`occupied_heating_setpoint` vor `current_heating_setpoint`, aus den Exposes von `zigbee2mqtt/bridge/devices`, sonst
    aus seiner Meldung – ohne Meldung wartet es), Aus als `system_mode: off` (sonst Frostschutz), zurück aus Aus bzw.
    eigener Plan (`auto`) beim Senden des Plans → `system_mode: heat`, Boost 30 °C. „Erledigt“, sobald Soll und Modus
    gemeldet sind. `normalize.parseZ2m` kennt `kind: 'thermostat'` → `thermostat:0` { temp, target, sp, mode, valve };
    `commands` `setpoint` (mit `prop`) / `mode` für zigbee2mqtt-Thermostate. `edge/index.js` abonniert `zigbee2mqtt/#`
    auch für die Thermostate der Heizung (auch aus `gc.store` nach einem Neustart ohne Server), wertet
    `zigbee2mqtt/<Name>/availability` aus (offline → wartet) und meldet `z2m` wie für die Ketten.
  - **Server-Teil:** `server/heating.js` `edgeGatewayOf` / `load` (Bestätigung), `edgeConfig` (zigbee2mqtt-Einträge),
    `edgePending` (Aus mit `system_mode off`, Boost 30 °C); `server/edge.js` setzt `denied` bei `$started` zurück.
  - **Seiten:** nur der vorhandene Hinweis „Plan läuft am Gateway“ und der Text im Plan-Editor.
- `edge.capabilities` und `edge.optionalCapabilities` unverändert (`zigbee2mqtt/#` ist schon optional) – kein
  `update_pending`. Kein Eingriff in Gateway oder Server nötig.

## 1.17.0

- **Thermostate Stufe 2** (freigegebener Entwurf „Thermostate“): Shelly TRV (Gen1) und Shelly BLU TRV über ein Shelly BLU
  Gateway Gen3 als Thermostate der Heizung; der Wochenplan je Raum läuft für sie **am Gateway**, auch ohne Server.
  - **Edge-Teil:** `normalize` liest `shellies/<id>/info` des Shelly TRV (`thermostats[]`: Ist, Soll, Ventil, eigener
    Zeitplan, Boost-Minuten, Fenster, Batterie) und die Komponenten `blutrv:200…` des BLU Gateway (`status/blutrv:<id>`,
    NotifyStatus / NotifyFullStatus: `current_C`, `target_C`, `pos`, `battery`, `paired`) als Kanal `thermostat:<n>`.
    `commands`: `setpoint` (Gen1 `thermostat/<n>/command/target_t`, BLU RPC `BluTrv.Call` → `TRV.SetTarget`), `boost`
    (Gen1 `boost_minutes`), `schedule_off` (Gen1 `schedule` 0).
  - **Plan am Gateway** (neu `edge/heat.js`): `gc.edge.configure { heat: { v, tz, plans, rooms } }`; das Gateway rechnet
    je Raum wie `server/heating.js decide` (Aus · Fenster · Boost · von Hand · Urlaub · Von Hand · Plan mit Abwesend ·
    gehaltenes Soll) in der Zeitzone des Servers und schickt nur bei neuer Signatur (echter Schaltpunkt). Ein Thermostat
    gilt als erledigt, sobald es das Soll meldet, sonst höchstens 3 Versuche im Abstand von 5 min; nicht erreichbare
    (offline, 2 h still, BLU nicht gekoppelt) bekommen es, sobald sie sich melden. Konfiguration und Angewandtes liegen in
    `gc.store` `heat` – nach einem Neustart ohne Server läuft der Plan weiter, nichts wird doppelt geschickt. Eine
    Konfiguration ohne `heat` (älterer Server-Teil) lässt die Räume, wie sie sind. `info` zeigt `heat`, neuer Handler `heat`.
  - **Zuständigkeit:** Ein Raum, dessen Thermostate alle Shelly/BLU TRV desselben Gateways sind (≤ 8 je Raum, ≤ 24
    Räume je Gateway), läuft am Gateway (`room.edge`); der Server schickt dessen Thermostaten **nie** Befehle, er
    schickt dem Gateway den Raum, wenn sich etwas ändert (Plan, Presets, von Hand, Boost, Betrieb, Urlaub, Abwesend,
    Fenster) – `pushEdge` nach jedem Lauf und jeder Änderung, fehlgeschlagen nach 5 min erneut, sonst bei `$online`.
    Fenster offen kommt mit `ttl` (2 h, erneuert, solange es offen ist): ohne Server endet es am Gateway von selbst.
    Gemischte Räume (mit zigbee2mqtt/deCONZ oder TRVs an zwei Gateways) bleiben am Server, ein TRV darin bekommt Befehle
    über sein Gateway. „Wird übertragen“ zählt für Gateway-Räume Thermostate, die das Soll noch nicht melden.
  - **Server-Teil:** Kanal `thermostat:<n>` → Ressource `thermostat` (`capabilities.trv` gen1 | blu, `gateway_id`,
    Grenzen 5–30 °C, `boost` nur Gen1); reine Thermostat-Geräte gelten 2 h als erreichbar; `setState` für
    Thermostate (`setpoint`, `boost`/`boost_minutes`, `schedule_on: false`). Thermostate sind keine Ressourcen von
    Ketten am Gateway; Server-Ketten lesen sie wie zigbee2mqtt-Thermostate als Temperatur. Passt die Heizung nicht mehr
    in die 48 KB der Konfiguration, geht sie ohne `heat` (das Gateway behält seinen Plan, Warnung einmal).
  - **Seiten:** Raumseite „Plan läuft am Gateway“ (Name des Gateways) statt „am Server“, Quelle „Shelly“; Gerätekarte und
    Kanäle zeigen Thermostate (Ist, Soll, Ventil); Hinweis im Plan-Editor ergänzt.
- `edge.capabilities` unverändert (`shellies/#` deckt Shelly TRV und BLU Gateway ab) – kein `update_pending`;
  `edge.optionalCapabilities` unverändert. Kein Eingriff in Gateway oder Server nötig.

## 1.16.0

- **Heizungs-Karte der Apps** mit den Widget-Erweiterungen von GateControl 1.317.1 (`"gatecontrol": ">=1.317.1"`):
  - **Ohne Behelfs-Option:** die choice der Presets hat nur noch Komfort / Eco / Nacht / Frost; gilt kein Preset
    (Boost, von Hand, Fenster offen, Aus), ist `value: null` – der Status-Text sagt weiter, was gilt. Die fünfte
    Option („Boost“, „Von Hand“, „Fenster“, „Aus“) und ihre Texte `heat.choice.window/off/manual` sind entfernt; ein
    Lauf mit einer anderen id als einem Preset → `qa.unknown`.
  - **Tagesbalken** `widget.timeline` aus `roomView.today` (Stunden, `now` = jetzt), je Preset eine Farbe, die auf
    hellen und dunklen Karten mindestens 3:1 erreicht (Komfort `#ea580c`, Eco `#16a36a`, Nacht `#5b7cf5`, Frost
    `#2b93b5`, Soll von Hand / gehalten `#8b6be8`); Lücken, wo nichts gilt; mehr als 12 Abschnitte → die kürzesten
    Nachbarn werden zusammengefasst; an Tagen der Zeitumstellung reicht der Balken bis 23 bzw. 25; im Betrieb „Aus“ kein Balken.
  - **Gesperrte Regler:** bei offenem Fenster, ohne erreichbares Thermostat oder im Betrieb „Aus“ bleiben Stepper
    und choice mit `disabled: true` (statt weggelassen); der Host lehnt ihre Läufe mit 409 `control_disabled` ab.
- `edge.capabilities` unverändert – kein `update_pending`.
- Mock-Host (GateControl 1.317.1, `opts.gatecontrol`): choice `value: null`, `control.disabled` (409
  `control_disabled`), `widget.timeline`; `gatecontrol.ref` auf v1.317.1. Smart-Home-Tests laufen gegen 1.317.1.

## 1.15.0

- **zigbee2mqtt in Logikketten am Gateway** über die optionale Edge-Fähigkeit von GateControl 1.317.0
  (`edge.optionalCapabilities: { mqtt: { topics: ['zigbee2mqtt/#'] } }`, `"gatecontrol": ">=1.317.0"`).
  `edge.capabilities` bleiben unverändert (`shellies/#`, `tasmota/#`, mDNS, LAN) – kein `update_pending`, Smart Home
  läuft auf allen Gateways ohne neue Bestätigung weiter.
  - **Edge-Teil:** abonniert `zigbee2mqtt/#` nur, wenn der Server-Teil eine Liste von zigbee2mqtt-Geräten schickt
    (nur für bestätigte Gateways, deren Ketten solche Geräte nutzen); Namen aus `zigbee2mqtt/bridge/devices`,
    Zustände über `normalize.parseZ2m`, Befehle an `zigbee2mqtt/<Name>/set` (Vorlage: die in 1.12.0 entfernte
    Umsetzung, angepasst – auch Kanäle der Art „Schalter“). Antwortet das Gateway mit `denied` (Gateway vor 1.46.0
    ohne optionale Fähigkeiten – sie gibt es ab Gateway 1.46.0 –, oder die Bestätigung ist noch nicht angekommen), laufen Shelly und Tasmota weiter, der
    Edge-Teil versucht es jede Minute neu und meldet Ereignis `z2m` { state } (`info` zeigt `z2m`).
  - **Server-Teil:** zigbee2mqtt-Geräte eines Gateways sind Ressourcen seiner Ketten, wenn der Host
    `gc.edge.capabilities` / `requestCapability` kennt (sonst wie bisher `foreign_resource`; Version-1-Ketten nehmen
    sie nie). Beim Speichern einer Kette mit solchen Geräten ohne Bestätigung → `gc.edge.requestCapability`
    (Hinweis höchstens 1×/24 h), die Kette wird gespeichert, aber nicht ans Gateway geschickt; `rule.z2m`
    `approval` / `unavailable` und `rule.z2m_link` (`/gateways#gw/<id>/edge`), `GET /rules/devices` liefert `z2m`.
    Der Hintergrund prüft je Gateway mit solchen Ketten, ob bestätigt (oder zurückgenommen) wurde, und schickt die
    Liste neu. Protokoll des Plugins: „chains … wait for zigbee2mqtt/#“ bzw. „not available on gateway … yet“.
  - **Seite:** Hinweis im Editor „Für zigbee2mqtt bitte unter Gateways › <Gateway> › Edge-Plugins bestätigen“ mit
    Knopf „Zum Gateway“, Pille „wartet auf Bestätigung“ / „ab Gateway 1.46.0“ und Hinweis an der Kette, Meldung nach
    dem Speichern.
- Heizung (1.14.0) unverändert am Server.
- Mock-Host: `gc.edge.capabilities` / `requestCapability` (GateControl 1.317.0, `opts.edge.optional`,
  `host.edgeRequests`); `gatecontrol.ref` auf v1.317.0.

## 1.14.0

- **Heizung** (freigegebener Entwurf „Thermostate“, Stufe 1a; neu `server/heating.js`, Migration `006_heating.sql`:
  `heat_house`, `heat_plans`, `heat_rooms`). Raum = Bereich der Thermostate (`a:<Bereich>`), ohne Bereich ein Raum je
  Thermostat (`t:<id>`); ein Soll je Raum für alle Thermostate, Fensterkontakte desselben Bereichs gehören dazu.
  - **Presets** Komfort / Eco / Nacht / Frostschutz (Haus 21 / 18 / 17 / 7 °C), Überschreiben je Plan und je Raum.
  - **Wochenpläne** je Raum (7 Tage, Abschnitte im 15-min-Raster, höchstens 12 je Tag, nur Presets), ein Plan je Raum.
  - **Planer im Server-Teil** (`tick`, ~30 s): rechnet je Raum, was jetzt gilt, und schickt es nur bei Änderung
    (Signatur mit Schaltpunkt) an jedes Thermostat; verpasste Schaltpunkte werden nachgeholt, fehlgeschlagene Befehle
    nach 5 min wiederholt, nicht erreichbare Geräte bekommen den Wert, sobald sie wieder da sind; ohne Server halten
    die Thermostate das letzte Soll. Ein eigener Plan im Gerät (Modus `auto`, deCONZ `preset: auto`, `schedule_on`)
    wird beim Senden auf manuell/heat gestellt.
  - Vorrang: Aus · Fenster offen · Boost · von Hand bis zum nächsten Schaltpunkt · Urlaub · „Von Hand“ auf Dauer ·
    Plan (mit „Heizung abwesend“: Komfort → Eco, je Plan abschaltbar) · gehaltenes Soll eines Raums ohne Plan.
  - **Betrieb** Nach Plan / Von Hand / Aus (Aus: Modus `off`, sonst Frostschutz; danach der Modus von vorher),
    „Zurück zum Plan“, „Plan heute aussetzen“ (bis Mitternacht).
  - **Boost** 15 / 30 / 60 min: deCONZ mit `config.preset` → `preset: boost` (danach `manual`), zigbee2mqtt mit
    `caps.boost` (ein späteres Gateway) → `boost`, sonst Soll 30 °C (bzw. Gerätemaximum).
  - **Fenster offen:** Kontakt im Bereich länger als 1 / 2 / 5 min (Plan, ohne Plan 2) → Frostschutz, danach was dann
    gilt. Die Mitteilung `window_open` heißt dann „Fenster offen, Heizung heruntergeregelt“ und kommt auch, wenn
    kein Thermostat heizt.
  - **Urlaub** für das ganze Haus: von – Rückkehr, Preset (Vorgabe Eco) und je Raum, Vorheizen (Vorgabe 4 h),
    Vorrang vor den Plänen; verschwindet nach der Rückkehr.
  - **Rechte:** Admins alles (`/heating…`); Personen, denen ein Thermostat des Raums zugewiesen ist, im Portal
    (`GET /portal/heating`, `POST /portal/heating/rooms/:id`) Soll, Preset, Boost, Zurück zum Plan – Betrieb und
    „Plan heute aussetzen“ nur Admins. Optionale Obergrenze je Raum (`max_setpoint`) für Zugewiesene, auch als
    `stepper.max` der Apps; über ihr kein Boost für sie.
- **Seite „Heizung“** (neu `ui/heating.html`, `ui/heating.js`, gemeinsam mit dem Portal `ui/heatui.js`): Übersicht
  Räume / Pläne / Presets, Schalter „Heizung abwesend“, „Urlaub planen“, Wochenplan-Editor (Vorlagen, Räume,
  eigene Temperaturen, Abschnitte, teilen, Tag kopieren, Ausnahmen, Hinweis auf eigenen Plan im Gerät), Raumseite
  (Ist/Soll, − / +, Betrieb, Presets, Boost, heutiger Plan, Geräte), Raum-Einstellungen (eigene Werte, Obergrenze).
  **Portal „Zuhause“:** Heizung mit den eigenen Räumen und ihrer Raumseite; Thermostate stehen nicht mehr als
  einzelne Kacheln da.
- **Schnellaktionen der Apps** je Raum (höchstens 8 der 16): Karte `heat:<raum>` (Ist als `value`, Ventil als
  `badge`, Fenster / Feuchte / Batterie als `readings`, Plan-Text als `status`, Soll als `stepper` mit Schritt 0,5 –
  ohne die Rundung auf ganze Zahlen –, Presets als `choice`), Knöpfe `heat:<raum>:boost` (Boost 30 min / beenden)
  und `heat:<raum>:plan` im selben `device`; `heat:away` (Toggle mit `targets`, nur Admins) für die Familie-Regeln
  über `gc.actions.run` mit `state`. Solange der Host `choice.value: null` nicht kennt, bekommt die `choice` bei
  Boost, von Hand, Fenster und Aus eine fünfte Option („Boost“, „Von Hand“ …), die ausgewählt ist – so leuchtet kein
  falsches Preset; sie zu wählen ändert nichts. Bei offenem Fenster oder ohne erreichbares Thermostat keine Regler.
- **deCONZ-Thermostate** (`ZHAThermostat`) sind jetzt Art `thermostat`: `heatsetpoint`, `mode`, Ventil, Batterie,
  `preset`, `schedule_on`; gesetzt über `PUT /sensors/<id>/config`. Sync-Zähler `thermostats`.
- **Keine neue Edge-Fähigkeit** (`edge.capabilities` wie 1.13.0, Test).
- Tests: Planer mit Fake-Uhr (Schaltpunkte, Nachholen, Fehler/Wiederholung, nicht erreichbar, von Hand, Betrieb,
  Aus, ohne Plan, Plan löschen, abwesend, Urlaub mit Vorheizen, Boost, eigener Plan im Gerät, Fenster offen,
  keine Schreibzugriffe ohne Änderung), deCONZ-Thermostate (Sync, Steuern, Boost über Preset), Mitteilung
  „heruntergeregelt“, Rechte (Portal-Umfang, Obergrenze, Admin-API), Schnellaktionen (Widget, Schritt 0,5, Extra-
  Option, Boost-Zeit, Fenster, nicht erreichbar, Toggle mit `state`), Manifest.

## 1.13.0

- **Batteriestand in den Schnellaktionen/Widgets der Apps** (`widget.badge` von GateControl, ab 1.175.0; ältere Hosts
  lassen ihn weg): `{ icon, value, unit: '%', state, label }` – Symbol eine Batterie mit 0–3 Balken nach Füllstand
  (SVG-Pfad 24×24), Wert in ganzen Prozent, `state` `good` | `warn` (≤ Einstellung „Batterie schwach“, Standard 15 %)
  | `crit` (≤ 5 %, deCONZ `lowbattery` ohne Prozentwert – dann `value: 'schwach'`/`'low'` –, oder ein schlafender
  Shelly länger als 26 h still → `label` „Batterie leer?“). Schläft ein Shelly H&T (oder ist ein Gerät nicht
  erreichbar), trägt das `label` das Alter des letzten Werts („Batterie, vor 2 h“, ≤ 20 Zeichen). Neu
  `server/battery.js` (eine Stelle für Apps, Portal und Seite).
  - An jedem Widget eines Geräts mit Batterie (Dimmer, Messsteckdose, Rollladen „Auf“); ein Schalter ohne eigenes
    Widget bekommt mit Batterie ein kleines (An/Aus als Wert, Art als Status, `power: true`).
  - **Sensoren mit Batterie** (Shelly H&T, deCONZ, zigbee2mqtt, Bluetooth) erscheinen als Knopf `sensor:<id>` mit
    Widget (Messwert, Feuchte als Messung, „schläft, Wert vor …“ im Status, `power: false`) – nach Schaltern,
    Rollläden und Szenen, innerhalb der 16. `runQuickAction` schaltet nichts und antwortet mit dem aktuellen Widget.
    Sensoren ohne Batterie und Taster bleiben draußen.
  - deCONZ-Sensoren speichern jetzt `config.battery` als `state.battery` und `state.lowbattery`.
- **Seite und Portal:** kleines Batteriesymbol mit Prozentwert an der Karte (deCONZ, zigbee2mqtt, Bluetooth, Shelly/
  Tasmota; `S.batteryChip`), Farbe aus `battery_level` (`good` | `warn` | `crit`) – neu in `GET /resources`,
  `GET /ble/resources`, `GET /edge/devices[/:id]` und im Portal (`state.battery_level`, auch für Geräte, nicht nur
  Sensoren). Thermostat-Karten bleiben unverändert.
- **Art je Kanal** auch für zigbee2mqtt-Geräte mit mehreren Kanälen: `PUT /resources/:id { kind: light | plug |
  relay }` (nur ein Kanal, `capabilities.channel`), gespeichert als `capabilities.kind_set` und bei jedem Bericht
  behalten; Auswahl „Art“ im Dialog „Besitzer verwalten“. Wirkt auf Symbol, Begriffe und Schnellaktion; ein Kanal
  bleibt nur schaltbar (`capabilities.bri: false` – auch in Ketten am Server). Shelly/Tasmota hatten die Art je
  Ausgang (Licht, Steckdose, Schalter; Rollladen nur im Rollladen-Modus des Geräts) schon seit 1.7.0.
- **Benutzername am Gerät** (Shelly Gen1 HTTP Basic, Tasmota `user=`) war seit 1.10.0 da – Einrichtungsdialog,
  „Bearbeiten“ › Verbindung, Edge-Teil (`setup { httpUser }`); unverändert. Das Gerätepasswort wird weiter nur für
  den einen Vorgang benutzt und nie gespeichert.
- **Keine neue Edge-Fähigkeit** (`edge.capabilities` wie 1.12.0, Test) – kein `update_pending` am Gateway.
- Tests: Badge (Stufen, Schwelle aus der Einstellung, Alter, „Batterie leer?“, Länge, Symbol nach Hostprüfung),
  Sensor-Karten deCONZ und Shelly H&T (schlafend / überfällig, Lauf), zigbee2mqtt mit Batterie (Rollladen, Dimmer,
  einfache Steckdose, Antwort eines Laufs), Art je Kanal (bleibt, Schnellaktion, Kette dimmt nicht, ungültige Arten,
  Geräte ohne Kanäle), Edge-Fähigkeiten unverändert.

## 1.12.0

- **Logikketten, Stufe 2** nach dem freigegebenen Entwurf (gleiche Seite, gleiche Bausteine):
  - **Sonnenauf-/-untergang** mit Versatz (−180…180 min) als WENN (`{ kind: 'sun', event, offset }` → Edge
    `{ k: 'sun', ev, off }`) und als Grenze von „Zeit zwischen“ (`from`/`to` auch `{ sun, offset }`). Gerechnet wird
    auf dem Gateway (`edge/sun.js`, NOAA-Näherung, ±1–2 min) mit dem **Standort des Ortes**: `GET/PUT /rules/location`
    (`gc.settings` `sun.<gateway>` / `sun.server`, auf 0,01° gerundet), mitgeschickt als `gc.edge.configure { sun }`.
    Ohne Standort zeigt der Editor einen Hinweis mit Breite/Länge; „Sonne“ löst dann nie aus, „Zeit zwischen“ mit
    Sonne gilt als offen. Der Testlauf zeigt die Sonnenzeit des Tages (`checks[].range`, `sun`).
  - **„seit X min“** (`for: 1…1440`) an Geräte-Auslösern (feuert, wenn der Zustand so lange gilt) und -Bedingungen.
  - **Kontakt, Bewegung, Wasser** (`contact` / `motion` / `water`, Felder `open` / `presence` / `water`) für Sensoren
    von zigbee2mqtt, deCONZ und Bluetooth (nur Version 2, in Ketten am Server).
  - **„Andere Kette starten“** (`{ kind: 'chain', ruleId }`, nur derselbe Ort, nie sich selbst): die andere Kette
    prüft ihr „Nur wenn“; höchstens 4 Ketten tief. Die Schleifenprüfung kennt Kettenstarts: gegenseitiges Starten
    ohne „Nur wenn“ wird abgelehnt, mit „Nur wenn“ als Hinweis gezeigt. Fehlt die gestartete Kette, gilt die Kette
    als „Gerät fehlt“.
  - **„Mitteilung senden“** (`{ kind: 'notify', text ≤ 200, users? }`): das Gateway meldet den Schritt mit dem
    Ereignis `notify` (vom Gateway bis zu 1 h gepuffert), der Server schickt über den vorhandenen Notifier
    (`gc.notify`, neues Thema `chains` „Logikketten“, Budget geteilt mit den übrigen Mitteilungen), nur an `users`,
    wenn gesetzt; doppelt gelieferte Ereignisse einmal. Liste: „läuft am Gateway“ + „+ Mitteilung über Server“.
  - **„Von Hand (App)“** (`{ kind: 'manual' }`): Ketten als Schnellaktion der Apps (siehe unten).
- **Keine neue Edge-Fähigkeit:** Das Update braucht keine Bestätigung am Gateway (kein `update_pending`) –
  Shelly/Tasmota und die Ketten aus 1.11 laufen weiter. zigbee2mqtt-Geräte sind deshalb nur in Ketten am Server
  dabei (über GateControls `gc.radio`); Ketten am Gateway mit zigbee2mqtt bräuchten `mqtt.topic: zigbee2mqtt/#`, und
  GateControl kennt (noch) keine optionalen oder bei Bedarf angefragten Edge-Fähigkeiten.
- **Ketten über mehrere Gateways / gemischt mit deCONZ oder zigbee2mqtt:** neuer Ort `source: 'server'` (`gateway_id 0`), Editor-Wahl
  „Mehrere Gateways (über Server)“, gelbe Box und Pille **„läuft am Server“**, nicht offline-fähig. Sie laufen mit
  derselben Engine (`edge/rules.js`) im Server-Teil (`server/serverchains.js`): Geräte `res/<id>` aus dem Zustands-
  Cache (alle 2 s gelesen, Shelly/Tasmota sofort nach dem Bündel), Schalten über `service.setResourceState`
  (auch Szenen), Protokoll in `rule_runs` mit `gateway_id 0` (`GET /rules/runs?server=1`), Bremse, Testlauf
  (`POST /rules/test { source: 'server' }`). Taster bleiben in Ketten an ihrem Gateway.
- **Server-API für App-Schnellaktionen:** Ketten mit „Von Hand (App)“ erscheinen in `quickActions` als Knopf
  `chain:<id>` (zuerst, höchstens 8; Gerät `chains`) – für Administratoren alle, für andere nur, wenn ein
  Administrator sie freigegeben hat (`quick_users`, Migration 005, `POST/PUT /rules { quick_users }`,
  `GET /rules/people`). `runQuickAction` prüft erneut und startet mit „Nur wenn“ (Edge `test { id, run, by: 'app' }`
  bzw. Server-Engine). Zusätzlich Portal-API für eigene App-Ansichten: `GET /portal/chains`,
  `POST /portal/chains/:id/run` → `{ ok, result: started | running | skip | unknown | stopped | error, message }`.
- Editor: `GET /rules/devices` liefert die Geräte eines Ortes (Gateway: Shelly/Tasmota; Server:
  alle mit Ortsnamen).
- Tests: Sonnenzeiten, Sonne/„seit“/Ketten/Mitteilung/Von Hand/`res`-Schritte der Engine, Edge-Teil
  (gleiche Fähigkeiten wie 1.11, `notify`), Server (Kompilieren, Standort, Schleifen, Server-Ketten end-to-end, Mitteilungen,
  Schnellaktionen mit Rechten, Portal-API) und der fehlende Test aus Stufe 1: `buttons: true` (SetOption73) geht vom
  Einrichtungs-Job des Servers nur auf Wunsch (nur `true`) an das Gateway.

## 1.11.0

- **Logikketten, Stufe 1 (Shelly und Tasmota am GateControl-Gateway, offline-fähig):** neuer Editor nach dem
  freigegebenen Entwurf – **WENN** (Ereignisse, eines genügt: Taster kurz/doppelt/dreifach/lang, Zustandswechsel,
  Wert über/unter, Uhrzeit), **NUR WENN** (UND/ODER, eine Ebene: Gerätezustand, Wert über/unter, Zeit zwischen,
  Wochentage), **DANN** (Schritte der Reihe nach: Schalten/Dimmen/Rollladen, Warten bis 24 h; höchstens 20 Schritte)
  und „ausgelöst, während sie läuft“: von vorn starten, ignorieren, abbrechen wenn „Nur wenn“ nicht mehr gilt.
  Definition `version: 2` (`server/edgerules.js`), kompiliert zu `{ v: 2, when, cond, steps, re }` für den Edge-Teil
  (`edge/rules.js`); das Gateway rechnet die Uhrzeit selbst mit der Zeitzone des Servers. Server und Edge prüfen
  jede Kette (wie `cleanRule`), nur Administratoren bearbeiten.
- **Taster:** `edge/normalize.js` gibt Tastendrücke als Ereignis an die Ketten (nicht als Zustand) – Shelly Gen1
  `input_event/<n>` (doppelt gemeldete Zähler und retained Meldungen zählen nicht), Gen2+ `NotifyEvent`
  (single/double/triple/long_push), Tasmota `stat/RESULT` `ButtonN.Action` (SetOption73). Die Einrichtungshilfe setzt
  `SetOption73 1` bei Tasmota auf Wunsch („Tasten als Taster für Logikketten melden“), sonst Hinweis im Editor.
- **Testlauf** (`POST /rules/test`, Edge `test`): prüft eine gespeicherte Kette oder den Entwurf im Editor mit den
  Werten vom Gateway und schaltet nichts; „Trotzdem ausführen“ überspringt „Nur wenn“ und steht im Protokoll als
  „von Hand“.
- **Protokoll** (`GET /rules/runs`, Tabelle `rule_runs`, Migration 004): letzte 200 Läufe je Gateway mit Auslöser,
  Prüfungen, Schritten und Bestätigung der Geräte. Der Edge-Teil hält einen Ring der letzten 200 Läufe (`gc.store`
  `runs`, höchstens einmal pro Minute geschrieben), meldet sie mit dem Ereignis `runs` und reicht nach, was der Server
  verpasst hat (Edge `runs`, nach `$online` / `$started`).
- **Schleifen- und Ratenbremse:** Beim Speichern wird eine sichere Schleife abgelehnt (`SMARTHOME_RULE_LOOP`), eine
  mögliche als Hinweis gezeigt, andere Ketten mit demselben Gerät genannt (`POST /rules/check`). Am Gateway: eigene
  Rückmeldung 2 s ignoriert, mehr als 10 Läufe pro Minute → Kette angehalten (der Server schaltet sie aus und zeigt
  den Grund, „Wieder starten“), höchstens 60 Befehle pro Minute je Gateway.
- **Startansicht „Alle Quellen“**, gruppiert nach Ort, mit Ort-Pille an jeder Kette (grün am Gateway, blau deCONZ),
  „heute n×“, rote Karte für angehaltene Ketten. deCONZ-Regeln bleiben unverändert (alter Editor).
- **Bestehende Ketten (1.10)** laufen unverändert; der Editor zeigt sie als „wird wahr: A und B“, gespeichert werden
  sie als `version: 2` (keine Datenmigration). Name einer Kette am Gateway bis 40 Zeichen. Grenzen: 40 Ketten je
  Gateway, 20 Schritte je Kette, Größe der Liste wie bisher geprüft.
- Kein neues Gateway nötig: MQTT-Topics (`shellies/#`, `tasmota/#`), `gc.store` und Timer reichen; Mindestversion
  des Gateways bleibt 1.19.0.
- Tests: Edge-Engine (Schritte, Warten, Retrigger, Uhrzeit, Bedingungen, Bremsen, Bestätigung, Testlauf),
  Taster in `normalize`, Edge-Teil (Ring, Nachreichen, Anhalten über einen Neustart), Server (v2, v1-Kompatibilität,
  Schleifenprüfung, Protokoll, Testlauf, nur Admins), Texte der Seite.

## 1.10.0

- **Logikketten für Shelly und Tasmota:** Die Seite „Logikketten“ kennt neben den deCONZ-Gateways die
  GateControl-Gateways als Quelle. Auslöser: Ausgang an/aus, Rollladen offen/geschlossen, Leistung, Temperatur und
  Feuchte über/unter einem Wert; Aktionen: schalten, dimmen, Rollladen Auf/Zu/Stopp/Position; Zeitfenster, Verzögerung
  und „bei erneuter Auslösung“ wie bisher. Die Regeln laufen im **Edge-Teil auf dem Gateway** (`edge/rules.js`): eine
  MQTT-Meldung des Geräts → Regel → MQTT-Befehl, ohne Umweg über den Server und auch, wenn er nicht erreichbar ist
  (die Liste liegt in `gc.store` des Edge-Teils). Sie feuern, wenn die Bedingungen eintreten (steigende Flanke der
  UND-Verknüpfung); was beim Anlegen, beim Start oder bei der ersten Meldung eines Geräts schon gilt, zählt nicht.
  Der Server-Teil prüft und übersetzt die Definition (`server/edgerules.js`) und schickt sie mit der Geräteliste
  (`gc.edge.configure { devices, rules, tz }`); das Ereignis `fired` trägt „Zuletzt ausgelöst“ ein. Tabelle `rules`:
  neue Spalten `source` (`deconz` | `edge`) und `last_fired_at` (Migration 003). Höchstens 40 Regeln je Gateway.
  deCONZ-Regeln bleiben unverändert.
- **Batteriegeräte (Shelly H&T):** „schläft – letzte Meldung vor …“ statt „nicht erreichbar“, nach mehr als 26 Stunden
  mit der Frage „Batterie leer?“; Hinweis „Batterie schwach“ ab dem Wert der Einstellung (Standard 15 %), auch im
  Portal. Die Kennzahl „Nicht erreichbar“ zählt schlafende Geräte nicht. Ein Shelly ab Gen2 an USB-Strom
  (`devicepower:0.external.present`) gilt als wach.
- **Benutzername am Gerät:** Für Shelly Gen1 (HTTP Basic) und Tasmota ist der Benutzername der Geräte-Weboberfläche je
  Gerät einstellbar (Standard `admin`) – im Schritt „Das Gerät hat ein Passwort“ und unter „Bearbeiten“ › Verbindung.
  Gespeichert wird nur der Name; das Gerätepasswort wird wie bisher für den einen Vorgang benutzt und nie gespeichert.
  „Neues MQTT-Passwort setzen“ nimmt jetzt wahlweise das Gerätepasswort an und trägt das Konto dann auch in ein
  geschütztes Gerät ein. Shelly ab Gen2 kennen nur `admin`.
- **zigbee2mqtt** (mit GateControl nach 1.258.4 und einem Gateway nach 1.34.2; ältere liefern die Felder nicht, dann
  bleibt alles wie bisher): **Mehrkanal-Geräte** – eine Ressource je Kanal (`caps.channels`, `values.ch`), geschaltet
  mit `{ on, channel }`; die bisherige Ressource des Geräts wird Kanal 1 und behält Name, Bereich und Besitzer.
  **Thermostate** – neue Art `thermostat` mit Ist-/Soll-Temperatur und Modus, Karte auf der Seite, Kachel im Portal
  (− / +, Modus), Soll innerhalb der Grenzen des Geräts. **OTA-Updates** – „Update verfügbar“, „Aktualisieren“,
  Fortschritt und „Nach Update suchen“ auf der Karte (`POST /resources/:id/ota`, `gc.radio.command(id, { ota })`).
- Geräte von zigbee2mqtt lassen sich im Dialog „Besitzer verwalten“ umbenennen (der Server konnte es schon, das Feld
  fehlte).
- Dialoge und Rückfragen holen den Anfang des Rahmens in den sichtbaren Bereich – über ein nicht fixiertes Element;
  für die fixierte Dialogfläche scrollt Chromium die umgebende Seite nicht.
- Regel-Editor: Gerät, Felder und × stehen in einer Zeile, solange Platz ist.
- Tests: Regel-Engine und Edge-Teil gegen simulierte MQTT-Meldungen (Shelly Gen1/Gen2, Tasmota), Server-Teil der
  Edge-Regeln, schlafende Geräte, Benutzername, zigbee2mqtt-Kanäle/Thermostate/OTA.

## 1.9.1

- **Weniger Schreibvorgänge:** der Abgleich mit Phoscon/deCONZ (alle 30 s) schreibt eine Leuchte, Gruppe, Szene oder einen Sensor nur noch, wenn sich etwas geändert hat, und alle Änderungen eines Abgleichs in **einer** Transaktion – vorher jede Ressource bei jedem Abgleich (im Protokoll von GateControl 1.253.5: `UPDATE resources …` 935 Mal in der Stunde, je ~300 ms auf einem langsamen Datenträger). Eine fehlende Ressource wird einmal abgeschaltet, nicht bei jedem Abgleich wieder.
- „Zuletzt gesehen“ eines Gateways (`gateways.last_seen_at`) höchstens einmal je Minute.
- Bluetooth-Sensoren, zigbee2mqtt-Geräte und Shelly/Tasmota-Kanäle: dieselben Werte noch einmal werden nicht geschrieben.
- Test: eine Stunde Abgleich ohne Änderung schreibt nichts, zwei geänderte Ressourcen sind ein Commit (`writes.test.js`).

## 1.9.0

- **Zigbee-Geräte von zigbee2mqtt über ein GateControl-Gateway:** Mit einem GateControl, das zigbee2mqtt kennt
  (`gc.radio.zigbee` / `gc.radio.command`; ein Gateway nach 1.30.0 mit „zigbee2mqtt“ unter Gateway › Funk),
  erscheinen die dort angelernten Geräte – Lichter (Helligkeit, Farbe, Farbtemperatur), Steckdosen/Schalter,
  Rollläden, Sensoren und Taster – unter der Quelle „Funk (GateControl-Gateway)“ des Gateways, zusammen mit den
  Bluetooth-Sensoren. Schalten, Besitzer, Bereiche, Umbenennen, Portal „Zuhause“ und „In Smart Home benennen“ wie bei
  den anderen Quellen; geschaltet wird über das Gateway (`zigbee2mqtt/<Name>/set`), der echte Zustand kommt mit dem
  nächsten Bericht. Ein Gerät, das zigbee2mqtt nicht mehr kennt (oder ein Gateway zurück auf deCONZ), wird hier
  ausgeschaltet – Besitzer bleiben. Keine neue Berechtigung (`permissions.radio`), keine neue Edge-Fähigkeit; ohne
  `gc.radio.zigbee` (älteres GateControl) bleibt alles wie bisher.
- Verschlüsselte Bluetooth-Sensoren (BTHome mit Schlüssel, Xiaomi-Originalfirmware mit Bindkey) liefern Werte, sobald
  der Schlüssel in GateControl eingetragen ist – im Plugin ändert sich dafür nichts.

## 1.8.1

- Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0): `HANDBUCH.md` / `HANDBOOK.md` im Paket, in `plugin.json` unter `handbook`. Ältere GateControl-Versionen ignorieren es; die Mindestversion bleibt `>=1.228.1`.

## 1.8.0
- **Bluetooth-Sensoren über ein GateControl-Gateway:** Mit einem GateControl, das Funk kennt (`gc.radio`, Phase 3c
  Schritt 2), erscheinen die Bluetooth-Thermometer und -Sensoren, die du in GateControl unter Gateway › Funk
  „Übernommen“ hast (BTHome, Xiaomi mit ATC/pvvx-Firmware, Shelly BLU), als Sensoren im Plugin – eigene Quelle
  „Bluetooth-Sensoren (GateControl-Gateway)“ je Gateway, mit Temperatur bzw. Feuchte, Batterie, Bereich und Besitzern
  wie jeder andere Sensor, auch im Portal „Zuhause“. Gibt man einen Sensor in GateControl zurück, verschwindet er hier.
  Neue Berechtigung `permissions.radio` (ältere GateControl-Versionen ignorieren sie – dann bleibt alles wie bisher).
- **„In Smart Home benennen“:** Lampen und Sensoren lassen sich im Dialog „Zuweisen“ umbenennen – deCONZ-Geräte direkt
  in deCONZ (alle Teile eines Zigbee-Geräts zugleich, wie in Phoscon), Bluetooth-Sensoren im Plugin (der Name bleibt).
  GateControls Link `/plugins/gatecontrol-smarthome?focus=zigbee:<MAC>` bzw. `ble:<MAC>` (Reiter „Funk“ nach dem
  Anlernen) öffnet die richtige Quelle, zeigt das Gerät und öffnet den Dialog (`GET /find`). Der Link braucht ein
  GateControl, das `?focus=` an die Seite weitergibt; ältere zeigen die Seite ohne Sprung.

## 1.7.2
- **Verständlichere Protokollzeile, wenn MQTT aus ist:** Statt „the MQTT broker of this gateway is off – retrying
  every minute“ sagt der Edge-Teil jetzt, dass MQTT auf dem Gateway noch nicht eingeschaltet ist, wo man es
  einschaltet (GateControl: Gateways › Gateway › MQTT) und dass er sich danach von selbst verbindet. GateControl
  zeigt dazu beim Plugin und im Protokoll einen Hinweis mit dem Knopf „MQTT einschalten“ (de/en).

## 1.7.1
- **Warum ein Gateway „nicht verbunden“ ist:** Mit einem GateControl, das den Grund kennt (`gc.edge.gateways()` mit
  `reason`), zeigen „Quelle hinzufügen“, die Quellenauswahl und eine gescheiterte Einrichtung („Gerät erreicht“,
  „MQTT eintragen“) statt „Das Gateway ist gerade nicht verbunden.“ den Grund: Gateway offline, Edge-Dienst fehlt in
  der Compose-Datei, Edge-Container läuft nicht, Netzgrenze fehlt (Synology: `xt_owner`) oder der Edge-Container
  erreicht GateControl nicht – jeweils mit dem Weg zur Gateway-Seite. Ältere GateControl-Versionen: Text wie bisher.

## 1.7.0
- **Shelly und Tasmota über ein GateControl-Gateway** (GateControl ≥ 1.228.1, Gateway ≥ 1.19.0): neben
  Phoscon/deCONZ-Gateways gibt es Quellen vom Typ „GateControl-Gateway“ – je Gateway, auf dem der neue
  **Edge-Teil** von „Smart Home“ eingeschaltet ist (GateControl: Gateways › Gateway › Edge-Plugins) und der lokale
  MQTT-Broker läuft. „Quelle hinzufügen“ zeigt je Gateway, ob der Edge-Teil läuft, noch aus ist oder das Gateway zu
  alt ist; „Phoscon verbinden“ steht im selben Dialog.
- **Edge-Teil** (`edge/`, 32 MB, Fähigkeiten: mDNS `_shelly._tcp`/`_http._tcp`, HTTP im Heimnetz, MQTT `shellies/#`
  und `tasmota/#`): findet Shelly- und Tasmota-Geräte im Heimnetz, liest ihre Meldungen am Broker des Gateways und
  meldet sie gebündelt (alle 2 s, nur Änderungen) an den Server, schaltet, dimmt und fährt Rollläden per MQTT und
  fragt die Geräte alle 10 Minuten nach ihrem Stand.
- **Unterstützt:** Shelly Gen2/3/4 (Schalter mit Leistungsmessung, Rollladen/Cover, Licht/Dimmer, Plug S, H&T),
  Shelly Gen1 (Relais, Roller, Dimmer, H&T), Tasmota (POWER/POWERn, Dimmer, Shutter, ENERGY mit Leistung und
  „Heute“, Temperatur/Feuchte aus SENSOR); online/offline über LWT bzw. `online`. Unbekannte Meldungen werden
  ignoriert.
- **Gerät hinzufügen:** gefundene Geräte automatisch einrichten – eigenes MQTT-Konto je Gerät (nur seine Topics
  `shellies/<name>/#` bzw. `tasmota/<name>/#`), Gerät erreicht, Gerätepasswort (nur für diesen Vorgang, nie
  gespeichert oder protokolliert; Shelly Gen2+ mit Digest), MQTT im Gerät eintragen und neu starten, warten bis
  es sich meldet – als Schrittliste live. Oder **von Hand**: die Daten zum Kopieren (das Passwort nur in diesem
  Fenster) mit Anleitung je Gerätetyp und „Warte auf das Gerät …“.
- **Gerät bearbeiten:** Name, Bereich, Art je Ausgang (Licht, Steckdose, Schalter; Paar als Rollladen, Markise oder
  Tor), wer es bedienen darf, neues MQTT-Passwort (trägt es im Gerät ein, sonst zum Abtippen), Entfernen (löscht
  auch das MQTT-Konto).
- **Seite:** Quellenauswahl getrennt nach deCONZ und „über Gateway“, Hinweis „n neue Geräte gefunden“, Kennzahlen
  Geräte / eingeschaltet / Leistung jetzt / nicht erreichbar, Karten für Rollläden, Strommessung, Dimmer, Sensoren
  und nicht erreichbare Geräte (LWT offline oder 30 Minuten ohne Meldung, Batteriesensoren 26 Stunden).
- **Bereich** für alle Geräte – auch deCONZ (im Dialog „Besitzer verwalten“): die Seite und das Portal „Zuhause“
  gruppieren danach, Geräte ohne Bereich stehen wie bisher.
- **Portal und Apps** wie bei deCONZ: eigene Shelly-/Tasmota-Geräte schalten und dimmen (Zielzustand an/aus),
  Rollläden als Tasten Auf / Stopp / Zu mit Position als Widget (Regler), Leistung als Wert im Widget von Steckdosen
  und Schaltern, „Heute“ als Zusatzwert. An den Apps ist nichts Neues nötig.
- Logikketten bleiben bei deCONZ-Gateways.
- Mindestversion GateControl 1.228.1 (`gc.edge`, `gc.mqtt.accounts`). Ohne diese Schnittstellen läuft deCONZ
  unverändert weiter und die Seite zeigt einen Hinweis statt Shelly/Tasmota.

## 1.6.1
- **Batterie-Hinweis ohne Wiederholungen**: Ein Gerät mit mehreren Sensoren (z. B. ein
  Bewegungsmelder mit Bewegung, Helligkeit und Temperatur) stand bisher mit jedem Sensor
  einzeln in „Batterie schwach“ – jetzt einmal pro Gerät, mit dem niedrigsten Wert.

## 1.6.0
- **Zielzustand statt Umschalten** (GateControl ≥ 1.173.0): Lampen, Steckdosen und Gruppen
  nennen ihre Befehle („Einschalten“ / „Ausschalten“, englisch „Turn on“ / „Turn off“) und
  nehmen einen gewünschten Zustand an: eine Regel (z. B. der Familie: „alle weg → Licht aus“)
  oder eine App, die „aus“ verlangt, schaltet aus – ein schon ausgeschaltetes Licht bleibt
  aus. Szenen bleiben Tasten.
- Ohne Zielzustand (Apps, ältere GateControl-Versionen) wird wie bisher umgeschaltet – das
  Plugin läuft weiter ab GateControl 1.154.0.

## 1.5.1
- **Keine eigene Seitenüberschrift mehr**: GateControl zeigt den Seitentitel im Kopf; die
  Seiten „Smart Home“ und „Logikketten“ beginnen direkt mit ihrer Knopfleiste (Gateway-Auswahl,
  Verbindung testen, … bzw. Zurück, Neue Regel) – Überschrift und Beschreibung oben entfallen.

## 1.5.0
- Geräte: jede Lampe, Steckdose und Gruppe ist ein eigenes Gerät (Name und Symbol); die
  Szenen einer Gruppe gehören zum Gerät der Gruppe, wenn die Person diese Gruppe hat, sonst
  sind sie ein eigenes Gerät – die GateControl-Apps ab 1.38.0 zeigen so z. B. „Wohnzimmer“
  mit Schalter, Helligkeit und den Szenen als eine Zeile.
- Widget: der große Wert heißt „Helligkeit“ (für die Auswahl, was das Widget zeigt).
- Optional: GateControl ab 1.172.0 gibt die neuen Felder weiter, ältere Versionen lassen
  sie weg – die Mindestversion bleibt unverändert.

## 1.4.0
- Widget für den Start-Tab der GateControl-Apps: dimmbare Lampen und Gruppen bringen
  bei ihrer Schnellaktion jetzt ein Widget mit – eingeschaltet die Helligkeit in Prozent
  als großer Wert, ausgeschaltet „Aus“; darunter die Art (Licht/Gruppe, ggf. „nicht
  erreichbar“) und ein Helligkeitsregler (1–100 %). Steckdosen, Schalter-Lampen ohne
  Dimmung und Szenen bleiben einfache Schaltflächen.
- Helligkeitsregler bedienen: die Helligkeit wird am Gateway gesetzt und die Lampe bzw.
  Gruppe dabei eingeschaltet (nur für eigene Geräte, Prüfung wie beim Schalten); jede
  Antwort – auch das Umschalten – liefert das Widget mit dem neuen Zustand. Ein
  unbekannter Regler oder Wert ändert nichts.
- Neuer Text „Helligkeit“/„Brightness“ (Beschriftung des Reglers).
- Optional: GateControl ab 1.171.0 zeigt die Widgets, ältere Versionen lassen das Feld
  weg – die Mindestversion bleibt unverändert.

## 1.3.0
- Schnellaktionen für die GateControl-Apps (Verknüpfungen auf dem Startbildschirm,
  Schnelleinstellungen, Widget): je ein Schalter für die eigenen Lampen, Steckdosen und
  Gruppen (an/aus, Zustand aus dem zuletzt abgefragten Stand) und je eine Taste für die
  Szenen eigener Gruppen; höchstens 16, Schalter vor Szenen.
- Sichtbar und auslösbar ist genau das, was die Person im Portal „Zuhause“ schalten darf
  (Zuweisung durch einen Administrator); die Prüfung läuft beim Auslösen erneut.
- Optional: GateControl-Versionen ohne Schnellaktionen rufen sie nie auf –
  die Mindestversion bleibt unverändert.

## 1.2.0
- Farben ändern geht wieder: Die Farbvorgaben schickten Farbton/Sättigung, Farblampen
  mit „xy“-Farbraum (die meisten, z. B. „Extended color light“) bekamen dadurch keine
  Farbe. Die Vorgaben werden für diese Lampen jetzt in xy umgerechnet.
- Lampen mit Farbe **und** Farbtemperatur zeigen beide Regler (Seite und Portal).
- Portal „Zuhause“: Farbauswahl und Farbtemperatur für zugewiesene Lampen
  (nach Anmeldung), zusätzlich zu Schalter und Helligkeit.

## 1.1.0
- Benachrichtigungen über die Benachrichtigungszentrale von GateControl (Apps, Portal),
  jeweils als eigenes Thema, das jede Person selbst an- und abschalten kann:
  - **Alarm (Wasser, Rauch, CO)** (an, Priorität hoch): Wasser-, Rauch-/Feuer-, CO- oder
    Alarmsensor löst aus; endet der Alarm, ersetzt eine Entwarnung die Meldung.
  - **Fenster lange offen** (aus): Kontakt länger als N Minuten offen (Einstellung,
    Standard 15) – auf Gateways mit Thermostaten nur, während geheizt wird.
  - **Batterie schwach** (an): Sensorbatterie unter der Schwelle (Einstellung, Standard
    15 %) oder „Batterie schwach“ gemeldet; höchstens einmal pro Gerät und Tag, alle
    Geräte eines Gateways in einer Meldung.
  - **Gateway nicht erreichbar** (an, Priorität hoch): Gateway antwortet 5 Minuten lang
    nicht; ist es wieder da, ersetzt „wieder erreichbar“ die Meldung.
- Grundlage ist die ohnehin laufende Hintergrund-Abfrage (keine zusätzlichen Anfragen an
  die Gateways). Der zuletzt gesehene Zustand wird gespeichert: kein erneutes Melden nach
  einem Neustart, und beim ersten Lauf wird nichts gemeldet, was schon vorher so war.
- Empfänger: Alarm, Batterie und Gateway nach der Regel des Themas in GateControl
  (System › Benachrichtigungen); „Fenster offen“ an die dem Sensor zugewiesenen Personen,
  sonst ebenfalls nach der Regel. Eigene Obergrenze unter dem Limit von GateControl
  (30/h), Alarme haben Vorrang.
- Neue Einstellungen: Minuten für „Fenster offen“, Schwelle für „Batterie schwach“,
  Sprache der Benachrichtigungen (Deutsch/English).
- Neue Berechtigung **Benachrichtigungen** (`permissions.notify`) – beim Update fragt
  GateControl nach der Zustimmung. Benötigt GateControl ab 1.154.0.

## 1.0.0
- Erste Version als Plugin, Funktionsumfang der eingebauten Smart-Home-Integration:
  Gateways verbinden (API-Key automatisch holen oder eintragen), testen, synchronisieren;
  Lichter, Steckdosen, Gruppen, Szenen, Sensoren und Schalter; Steuerung (Ein/Aus,
  Helligkeit, Farbe, Farbtemperatur, Szenen); Besitzer je Gerät; Logikketten auf dem
  Gateway (Auslöser, Zeitfenster, Verzögerung mit ignorieren/zurücksetzen/abbrechen);
  Hintergrund-Abfrage (Abfrageintervall einstellbar).
- Portal: Abschnitt „Smart Home“ im gemeinsamen Tab „Zuhause“ (nur für Personen mit
  zugewiesenen Geräten), Kacheln auf der Startseite (Geräte und Sensorwerte) und
  Treffer in der Portal-Suche.
- Mehrere Gateways: je Gateway ein Zugriffsziel (GateControl-Route, VPN-Gerät oder Adresse),
  zugewiesen unter Einstellungen → Plugins → Smart Home → Zugriffsziele.
- deCONZ-API-Keys werden als verschlüsselte Plugin-Geheimnisse gespeichert.
- Übernahme der Daten der eingebauten Integration (Gateways inkl. API-Key und Route,
  Geräte, Besitzer, Regeln) – angeboten von GateControl ab 1.149.0.
