<!-- version: 1.29.0 -->
# Smart Home

## Was das Plugin kann

- **Phoscon/deCONZ-Gateways** einbinden (z. B. ConBee oder RaspBee): Lichter, Steckdosen, Gruppen, Szenen, Sensoren und Schalter. Ein/Aus, Helligkeit, Farbe, Farbtemperatur, Szenen.
- **Shelly und Tasmota** über ein GateControl-Gateway im Heimnetz (ab 1.7.0): Schalter mit Leistungsmessung, Dimmer, Rollläden, Markisen und Tore, Temperatur- und Feuchtesensoren – ohne Hersteller-Cloud.
- **Bluetooth-Sensoren** über ein GateControl-Gateway (ab 1.8.0): Thermometer und Sensoren, die du in GateControl unter Funk übernommen hast – auch verschlüsselte, wenn ihr Schlüssel dort eingetragen ist.
- **Zigbee-Geräte von zigbee2mqtt** über ein GateControl-Gateway (ab 1.9.0): Lichter, Steckdosen, Rollläden, Sensoren und Taster, die du in GateControl unter Funk mit zigbee2mqtt angelernt hast. Ab 1.10.0 auch Schalter mit mehreren Kanälen, Thermostate und Firmware-Updates.
- **Tuya-WLAN-Geräte lokal** über ein GateControl-Gateway (ab 1.21.0): Steckdosen, Leisten, Schalter, Lampen und LED-Streifen von Tuya (Smart Life) ohne Tuya-Cloud im Betrieb ([Tuya](#tuya)).
- **Besitzer und Bereiche:** Du weist Geräte Personen zu. Diese Personen bedienen sie im Portal „Zuhause“ und in der App.
- **Logikketten:** für deCONZ auf dem deCONZ-Gateway; für Shelly und Tasmota auf dem GateControl-Gateway (ab 1.10.0) – seit 1.11.0 mit Tastern, Uhrzeit, Bedingungen mit UND/ODER, Schritten mit Wartezeiten, Testlauf und Protokoll; seit 1.12.0 mit Sonnenauf-/untergang, „seit X min“, Ketten über mehrere Gateways (am Server), Mitteilungen und Schnellaktionen in der App; seit 1.15.0 auch mit Geräten von zigbee2mqtt am Gateway, sobald ein Admin das für das Gateway bestätigt hat.
- **Heizung** (ab 1.14.0): Heizkörper-Thermostate von zigbee2mqtt, deCONZ und – ab 1.17.0 – Shelly TRV und Shelly BLU TRV je Raum mit Presets, Wochenplänen, Boost, „Fenster offen“, Urlaub und „Heizung abwesend“ ([Heizung](#heizung)). Hängen alle Thermostate eines Raums an einem Gateway (Shelly TRV, BLU TRV, ab 1.18.0 auch zigbee2mqtt nach Bestätigung), läuft sein Plan dort – auch ohne Server.
- **Mitteilungen:** Alarm (Wasser, Rauch, CO), Fenster lange offen, Batterie schwach, Gateway nicht erreichbar.
- **Schnellaktionen und Widgets** in den GateControl-Apps für die eigenen Geräte – seit 1.13.0 mit dem Batteriestand von Batteriegeräten.

## Voraussetzungen

- GateControl **1.326.0** oder neuer (seit 1.21.0).
- Für alles am GateControl-Gateway (Shelly, Tasmota, zigbee2mqtt, Tuya, Plan am Gateway): ein Gateway **1.49.0** oder neuer (seit 1.21.0). **Gateway zuerst aktualisieren**, dann das Plugin – ältere Gateways lehnen Smart Home 1.21.0 ab.
- Für deCONZ: ein Phoscon/deCONZ-Gateway, das GateControl erreicht (über eine Route, ein VPN-Gerät oder eine Adresse).
- Für Shelly und Tasmota: ein GateControl-Gateway im selben Heimnetz, mit den Diensten `edge` und `mqtt` in seiner Compose-Datei.
- Für Bluetooth-Sensoren: ein GateControl mit Funk (Reiter „Funk“ beim Gateway) und ein Gateway mit Bluetooth.
- Für zigbee2mqtt: ein GateControl, das zigbee2mqtt kennt, und ein Gateway nach 1.30.0 mit „zigbee2mqtt“ im Reiter „Funk“ (dafür sind Edge und MQTT des Gateways an). Für mehrere Kanäle, Thermostate und Firmware-Updates: GateControl nach 1.258.4 und ein Gateway nach 1.34.2. Für Boost, Fenster und Preset von zigbee2mqtt-Thermostaten (ab 1.19.0): ein Gateway ab 1.47.0 und ein GateControl, das diese Angaben an Plugins weitergibt ([Boost, Fenster und Preset](#heizung-z2m-ext)).
- Für Tuya: die bestätigten zusätzlichen Rechte des Gateways und einmal einen Tuya-IoT-Zugang oder eine devices.json von tinytuya ([Tuya](#tuya)).
- Für zigbee2mqtt in Logikketten am Gateway (ab 1.15.0): ab Gateway 1.46.0 und die Bestätigung unter **Gateways › Gateway › Edge-Plugins** ([zigbee2mqtt am Gateway](#logikketten-z2m)).
- Für den Auslöser „Hausalarm“ (ab 1.24.0): GateControl **1.339.0** oder neuer mit eingerichtetem WLAN-Wächter ([Hausalarm](#logikketten-hausalarm)). Mit einem älteren GateControl läuft alles andere wie bisher, der Knopf ist dann ausgegraut.
- Für „Was ist passiert?“ (ab 1.29.0): GateControl **1.359.0** oder neuer und ein Gateway **1.67.0** oder neuer ([Zigbee-Diagnose](#zigbee-diagnose)). Mit einem älteren GateControl fehlt nur dieser Knopf.

## Einrichten

### Phoscon/deCONZ verbinden

**Ein GateControl-Gateway mit RaspBee oder ConBee (ab 1.25.0, GateControl ab 1.351.0): ein Klick.** Unter **Gateways › dein Gateway › Funk** (oder in Schritt 4 des Assistenten) auf **„Im Smart Home einbinden“** klicken. GateControl legt die Route an, weist sie dem Plugin zu und gibt deCONZ kurz frei; das Plugin holt sich sofort den Schlüssel, legt das Gateway mit dem Namen deines GateControl-Gateways an und synchronisiert es. Die Meldung sagt, wie viele Lichter und Sensoren es gefunden hat. Ist das Gateway hier schon verbunden, behält es seinen Namen; nur ein nicht mehr gültiger Schlüssel wird erneuert. Sagt die Meldung „keinen Schlüssel gegeben“: in **Phoscon** › Einstellungen › Gateway › Erweitert › **„App authentifizieren“** drücken und innerhalb von 60 Sekunden noch einmal klicken.

**Ein anderes Phoscon-Gerät (oder eine ältere GateControl-Version)** verbindest du von Hand:

1. **Zugriffsziel zuweisen:** **Einstellungen › Plugins › Smart Home › Einstellungen › Zugriffsziele** › dem Ziel „Phoscon/deCONZ-Gateway“ dein Gateway zuweisen (Route, VPN-Gerät oder Adresse). Für mehrere Gateways weist du das Ziel mehrfach zu.
2. In **Phoscon** › Einstellungen › Gateway › Erweitert › **„App authentifizieren“** drücken. Danach hast du 60 Sekunden.
3. Im Plugin › **„Quelle hinzufügen“** › **„Phoscon verbinden“**: Name und Zugriffsziel wählen. Das Feld **API-Key** leer lassen – GateControl holt den Key dann selbst. Hast du schon einen Key, kannst du ihn eintragen.
4. **„Verbindung testen“** und **„Synchronisieren“**. Danach stehen Lichter, Steckdosen, Gruppen, Szenen, Sensoren und Schalter auf der Seite.

Der API-Key wird verschlüsselt gespeichert.

**Altes Gerät ersetzt?** Das neue Gateway kommt als weiteres Gateway dazu. Wurde die Route des alten gelöscht, steht bei ihm „Zugriffsziel: Route gelöscht (#…) – die Route gibt es nicht mehr“; die anderen Gateways behalten ihr Ziel. Lösche das alte Gateway unter **„Bearbeiten“ › „Entfernen“** (seine Geräte, Besitzer und Regeln gehen mit). Ein gelöschtes Ziel wird für neue Gateways nicht angeboten.

### Shelly und Tasmota über ein Gateway {#shelly-tasmota}

1. **Compose-Datei prüfen:** Das Gateway braucht die Dienste `edge` und `mqtt` (seit Plugin 1.21.0: Gateway ab 1.49.0). Fehlen sie, steht auf der Gateway-Seite „Edge-Dienst fehlt“ mit dem Knopf „docker-compose.yml herunterladen“. Neue Datei einsetzen und das Projekt neu erstellen. Das Raspberry-Pi-Image pflegt seine Compose-Datei selbst.
2. **MQTT einschalten:** **Gateways** › dein Gateway › **MQTT**.
3. **Edge-Teil einschalten:** **Gateways** › dein Gateway › **Edge-Plugins** › „Smart Home“ einschalten.
4. Im Plugin › **„Quelle hinzufügen“**: Je Gateway steht dort, ob der Edge-Teil läuft und der MQTT-Broker an ist.
5. **„Gerät hinzufügen“:** Das Gateway sucht Shelly- und Tasmota-Geräte im Heimnetz. Wähle eines, gib Name und Bereich ein und klicke **„Automatisch einrichten“**. Hat das Gerät ein Passwort, fragt GateControl einmal danach (es wird nicht gespeichert). GateControl legt ein eigenes MQTT-Konto für das Gerät an, trägt es im Gerät ein und startet es neu.
6. Geräte, die nicht in der Liste stehen (z. B. ein schlafender Shelly H&T), richtest du **„Von Hand …“** ein: GateControl zeigt Server, Benutzer, Passwort und Präfix zum Kopieren und eine Anleitung je Gerätetyp. Das Passwort siehst du nur in diesem Fenster.
7. **Anderer Benutzername am Gerät:** Fragt GateControl nach dem Gerätepasswort, steht darüber das Feld „Benutzername am Gerät“ (Shelly der ersten Generation und Tasmota). Voreingestellt ist `admin`; hast du am Gerät einen anderen Namen vergeben, trägst du ihn hier ein. GateControl merkt sich den Namen beim Gerät, das Passwort nicht. Später änderst du ihn unter **„Bearbeiten“ › Verbindung**. Shelly ab der zweiten Generation kennen nur `admin`.

GateControl ändert am Gerät nur die MQTT-Einstellungen. Cloud, WLAN und Zeitpläne bleiben, wie sie sind.

**Gerät meldet sich von selbst (ab 1.28.0):** Hast du einen Shelly oder ein Tasmota schon selbst mit dem MQTT-Broker des Gateways verbunden – auch mit einem Konto, das du im Reiter **MQTT** von Hand angelegt hast –, übernimmt Smart Home das Gerät von selbst, sobald es sich am Broker meldet. Es heißt so wie im Gerät (Tasmota: FriendlyName, Shelly: Name oder Kennung) und steht im Bereich **„Neu“**; oben steht „1 Gerät neu übernommen“ – Name, Bereich und Art passt du über **„Bearbeiten“** an, **„Gesehen“** blendet den Hinweis aus. Das Konto bleibt, wie es ist (die Karte zeigt „eigenes MQTT-Konto“). Damit Smart Home das Gerät sieht, müssen seine Topics zum Konto passen: Tasmota mit Topic = Kontoname und Full Topic `tasmota/%topic%/%prefix%/` (Vorlage „Tasmota“), Shelly mit dem Präfix `shellies/<Kontoname>` (Vorlage „Shelly“). Passt das nicht, zeigt GateControl im Reiter **MQTT** beim Konto „sendet auf gesperrte Topics“ mit dem Knopf **„Korrigieren“**.

**Entfernt heißt entfernt:** Ein Gerät, das du hier entfernst, übernimmt Smart Home nicht wieder von selbst – auch nicht unter einem anderen Topic (gleiche MAC). Unter **„Gerät hinzufügen“** steht „… entfernte Geräte werden nicht automatisch übernommen“; dort holst du es mit **„Wieder aufnehmen“** zurück. Richtest du es selbst wieder ein, ist es ebenfalls zurück.

**Gefunden ohne mDNS (ab 1.28.0):** Viele Tasmota-Geräte (Standard-Build) melden sich nicht per mDNS. „Gerät hinzufügen“ fragt darum zusätzlich die Nachbarn des Gateways im Heimnetz (die Geräte, die das Gateway kennt; Gateway 1.66.0 oder neuer) und die Adressen der Geräte am Broker – höchstens 64 auf einmal, eines pro Sekunde, jedes höchstens alle 30 Minuten, nie das ganze Netz. Solange das läuft, steht „Suche im Heimnetz …“ da; gefundene Geräte erscheinen unter **„Im Heimnetz gefunden“** und lassen sich **„Automatisch einrichten“**.

**Heizkörper-Thermostate (ab 1.17.0):** Ein **Shelly TRV** richtest du wie jedes Shelly-Gerät ein. Ein **Shelly BLU TRV** kommt über ein **Shelly BLU Gateway Gen3**: Richte das BLU Gateway hier ein und koppel die BLU TRVs in der Shelly-App mit dem BLU Gateway – jedes gekoppelte TRV erscheint dann als eigenes Thermostat. Die Thermostate stehen danach unter **Heizung** ([Heizung](#heizung)); ihr Soll stellst du dort, nicht auf der Gerätekarte.

### Bluetooth-Sensoren

1. In GateControl beim Gateway im Reiter **„Funk“** den Sensor anlernen und **übernehmen** (BTHome, Xiaomi mit ATC/pvvx-Firmware, Shelly BLU).
2. Der Sensor erscheint im Plugin unter der Quelle „Funk (GateControl-Gateway)“ mit Temperatur, Feuchte und Batterie. Gibst du ihn in GateControl zurück, verschwindet er hier.
3. Sendet er verschlüsselt (BTHome mit Schlüssel, Xiaomi-Originalfirmware), trägst du seinen Schlüssel in GateControl beim Sensor ein – danach kommen seine Werte auch hier an.

### Zigbee-Geräte von zigbee2mqtt {#zigbee2mqtt}

1. In GateControl beim Gateway im Reiter **„Funk“** als Zigbee-Dienst **„zigbee2mqtt“** wählen und mit **„Anlernen starten“** die Geräte koppeln.
2. Die Geräte erscheinen von selbst im Plugin unter der Quelle „Funk (GateControl-Gateway)“ des Gateways: Lichter mit Helligkeit, Farbe und Farbtemperatur, Steckdosen und Schalter, Rollläden (Auf / Stopp / Zu), Sensoren und Taster.
3. Besitzer, Bereich und Name gibst du wie bei den anderen Geräten. Ein Name, den du hier vergibst, bleibt; sonst gilt der Name aus zigbee2mqtt.
4. Entfernst du ein Gerät in GateControl aus dem Zigbee-Netz, wird es hier ausgeblendet – seine Besitzer bleiben, falls es wiederkommt.
5. **Mehrere Kanäle:** Ein 2- oder 3-fach-Schalter steht als eine Karte je Kanal da („Kanal 1“, „Kanal 2“ …). Jeder Kanal hat eigenen Namen, Bereich und Besitzer und wird einzeln geschaltet. Seit 1.13.0 wählst du je Kanal unter **„Besitzer verwalten“ › Art**, wofür er steht: Licht, Steckdose oder Schalter. Das ändert Symbol, Begriffe und die Schnellaktion der Apps, nicht das Gerät; ein Kanal wird nur ein- und ausgeschaltet, nie gedimmt.
6. **Thermostate:** Die Karte zeigt Ist- und Soll-Temperatur. Das Soll stellst du mit dem Regler, den Modus (Aus, Heizen, Automatik) mit den Knöpfen darunter. Zugewiesene Personen stellen das Soll im Portal mit − und +.
7. **Firmware-Updates:** Kann ein Gerät Updates über Funk, steht unten auf seiner Karte „Firmware“. **„Nach Update suchen“** fragt zigbee2mqtt; gibt es eines, steht dort „Update verfügbar“ mit dem Knopf **„Aktualisieren“**. Ein Update dauert 10 bis 60 Minuten, die Karte zeigt den Fortschritt. Ein Batteriegerät muss dafür wach sein – betätige es einmal.

### Tuya-Geräte (lokal, ab 1.21.0) {#tuya}

WLAN-Steckdosen, Steckdosenleisten, Schalter, Lampen und LED-Streifen von Tuya (Smart Life) steuert das Gateway **direkt im Heimnetz** – ohne Tuya-Cloud im Betrieb. Die Cloud brauchst du nur einmal, um die Schlüssel der Geräte (Local Keys) zu holen.

**Vorher am Gateway:**

1. **Gateway auf 1.49.0 oder neuer aktualisieren** – zuerst, vor dem Update dieses Plugins. Ältere Gateways (1.46 bis 1.48) lehnen Smart Home 1.21.0 ganz ab; dann laufen dort auch Shelly, Tasmota und zigbee2mqtt nicht.
2. **Zusätzliche Rechte bestätigen:** Tuya braucht „TCP im Heimnetz“ (`tcp.lan`), „UDP 6666, 6667, 7000“ (`udp.port:…`) und „UDP-Broadcast“ (`udp.broadcast`). Fehlen sie, fragt der Assistent sie an („Rechte anfragen“). Ein Admin bestätigt sie unter **Gateways › Gateway › Edge-Plugins › Zusätzliche Rechte (optional)** – einzeln oder alle auf einmal (ab der Server-Version mit diesem Knopf). Nur Gateways mit Tuya bekommen diese Rechte; das Update des Plugins läuft ohne neue Zustimmung durch.

**Geräte hinzufügen:** Quelle (das Gateway) wählen › **„Tuya-Geräte hinzufügen“** (auch unter „Quelle hinzufügen“ beim Gateway). Der Assistent hat drei Schritte:

1. **Keys holen** – einer von drei Wegen:
   - **Tuya-IoT-Zugang:** Access ID, Access Secret und Rechenzentrum deines Cloud-Projekts. So bekommst du sie (einmalig, etwa 15 Minuten): auf der Website der Tuya IoT Platform ein kostenloses Entwickler-Konto anlegen; Cloud › Projekt anlegen, Rechenzentrum wie dein Smart-Life-Konto (z. B. Mitteleuropa); im Projekt die Dienste „IoT Core“ und „Authorization“ abonnieren (Testzeitraum, danach kostenlos verlängerbar); Geräte › App-Konto verknüpfen (QR-Code in der Smart-Life- bzw. Tuya-App scannen); Access ID und Secret aus der Projektübersicht kopieren. Der Zugang wird verschlüsselt behalten, damit „Key neu holen“ später ohne neue Eingabe geht (abwählbar, „Zugang löschen“ entfernt ihn).
   - **devices.json hochladen:** die Datei von „tinytuya wizard“ von deinem Rechner. GateControl fragt keine Cloud; die Datei wird nur im Browser gelesen und nicht gespeichert.
   - **Von Hand:** Geräte-ID und Local Key (16 Zeichen) eines Geräts, wahlweise die Art und eine feste IP. „Automatisch erkennen“ liest die Datenpunkte des Geräts.
2. **Im Heimnetz finden:** Das Gateway lauscht etwa 15 Sekunden auf die Meldungen der Geräte (UDP 6666/6667/7000, 3.5-Geräte werden einmal gefragt) und ordnet ID → IP und Protokoll zu. Hake an, was übernommen werden soll, und passe die Namen an. „Nicht gefunden“: Gerät aus, in einem anderen Netz (Gast-WLAN, VLAN) oder ein 3.5-Gerät, das sich nur auf Anfrage meldet – dann die IP eintragen.
3. **Fertig.** Bereich, Besitzer und Art je Kanal gibst du danach wie bei Shelly unter **„Bearbeiten“**.

**Was geht:** Steckdosen und Leisten (je Kanal und USB eine Karte, Leistung in Watt), Schalter (je Kanal, Art Licht/Steckdose/Schalter wählbar), Lampen und LED-Streifen (Ein/Aus, Helligkeit, Weißton, Farbe, bei neueren Lampen die vier Szenen Nacht, Lesen, Arbeit, Freizeit). Protokolle 3.1 bis 3.5. Andere Geräte (Luftreiniger, Kameras, Saugroboter …) sind **nicht unterstützt**: Sie erscheinen im Assistenten mit „nicht unterstützt“; hat ein solches Gerät einen Ein/Aus-Datenpunkt, kannst du ihn als Schalter übernehmen. Ein Gerät „von Hand“, dessen Art sich nicht erkennen lässt, steht unter „Nicht unterstützt“ mit seinen Datenpunkten; unter „Bearbeiten“ wählst du dort „Ein/Aus als Schalter zeigen“.

**Bedienen:** Die Geräte sind normale Smart-Home-Geräte: Seite, Portal „Zuhause“ (mit Farbe und Weißton), Schnellaktionen und Widgets der Apps (Helligkeit, Weißton in Kelvin, acht feste Farben, Szenen), **Logikketten am Gateway** (z. B. „Leistung der Waschmaschine unter 5 W → Mitteilung“, ein Shelly-Taster schaltet eine Tuya-Lampe) – auch ohne Server und Internet. Das Gateway hält je Gerät eine Verbindung; Änderungen am Gerät selbst (Taste am Schalter) kommen sofort an.

**Nach der Einrichtung vom Internet trennen (empfohlen):** Im Router bzw. in der Firewall den Internetzugang der Tuya-Geräte sperren (am besten feste IPs per DHCP-Reservierung) oder ein eigenes WLAN ohne Internet, das das Gateway erreicht. GateControl braucht nur das Heimnetz. Die Tuya-App steuert die Geräte dann unterwegs nicht mehr, und deren Zeitpläne laufen eventuell nicht mehr – lege sie als Logikketten an. Ohne Internet gibt es keine Firmware-Updates.

**Key passt nicht mehr:** Koppelst du ein Gerät in der Tuya-App neu, bekommt es einen neuen Local Key. Die Karte zeigt dann „Key passt nicht mehr“ (das Gerät ist im Heimnetz sichtbar, lehnt den Key aber ab), Admins bekommen einmal eine Mitteilung (Thema „Gateway nicht erreichbar“), das Gateway versucht es nur noch alle 10 Minuten. **„Key neu holen“:** aus der Tuya-Cloud (gespeicherter Zugang; das Gerät muss dafür kurz online sein), aus einer neuen devices.json oder von Hand.

**Sicherheit:** Local Keys und der Tuya-Zugang liegen verschlüsselt als Plugin-Secrets am Server, nie im Browser, im Portal oder in den Apps. Das Gateway bekommt die Keys über seinen Edge-Kanal und **speichert sie im Speicher des Plugins auf dem Gateway**, damit die Geräte nach einem Neustart auch ohne Server laufen – der Datenträger des Gateways ist damit so schutzwürdig wie die WLAN-Daten der Geräte. Die Cloud fragt das Plugin nur auf Knopfdruck („Geräte holen“, „Key neu holen“). Die Lokal-Verschlüsselung älterer Tuya-Geräte (3.1–3.3) ist schwach: am besten ein eigenes WLAN bzw. VLAN.

**Grenzen:** höchstens etwa 60 Tuya-Geräte je Gateway (eine Verbindung je Gerät, 64 je Edge-Teil). Viele Tuya-Geräte nehmen nur **eine** lokale Verbindung an – läuft daneben Home Assistant oder ein anderes Lokal-Werkzeug, stören sie sich. Batterie-WLAN-Geräte (Tür, Rauch, Thermometer) melden sich nur in die Cloud und gehen lokal nicht. Geräte in einem Netz, das das Gateway nicht erreicht, gehen nicht.

**Zigbee-Geräte am Tuya-Hub** (Stufe 2, noch nicht): Hub und Untergeräte stehen im Assistenten, lassen sich aber noch nicht übernehmen. Empfehlung: zum Zigbee-Stick des Gateways umziehen – dann laufen sie ohne Tuya über zigbee2mqtt, mit Heizungsplan am Gateway:

1. In der Tuya-App das Gerät entfernen.
2. In GateControl beim Gateway **Funk › zigbee2mqtt › „Anlernen starten“**.
3. Das Gerät in den Kopplungsmodus bringen (meist Taste 5 Sekunden halten).
4. Im Plugin Name, Bereich und Besitzer vergeben ([zigbee2mqtt](#zigbee2mqtt)).

### Gateway ersetzen (ab 1.26.0) {#gateway-ersetzen}

Ist ein Zigbee-Gateway defekt oder tauschst du es aus (z. B. ein altes Phoscon-Gerät gegen einen Raspberry Pi mit GateControl-Gateway und RaspBee II), zieht **„Gateway ersetzen“** alles auf das neue um: Namen, Besitzer, Bereiche, die Art eines Ausgangs, Logikketten, Heizung und Gruppen. Das geht von deCONZ zu deCONZ, aber auch zu zigbee2mqtt und umgekehrt.

- **Von selbst:** Ist ein Gateway **seit über 2 Tagen** nicht erreichbar und gibt es ein neues Zigbee-Gateway, das erst danach dazugekommen ist, zeigt die Seite oben den Hinweis „… ist seit … Tagen nicht erreichbar. Du hast ein neues Zigbee-Gateway …“ mit **„Ersetzen …“**.
- **Von Hand:** **„Gateway bearbeiten“ › „Durch anderes Gateway ersetzen …“**; bei den zigbee2mqtt-Geräten eines GateControl-Gateways der Knopf **„Gateway ersetzen …“** oben.

So geht es:

1. **Neues Gateway wählen.** Angeboten werden alle anderen Zigbee-Gateways – mit Namen, deCONZ oder zigbee2mqtt und ob sie erreichbar sind. Ein GateControl-Gateway mit RaspBee oder ConBee, das noch nicht im Smart Home ist, steht darunter mit **„Im Smart Home einbinden“** – ein Klick genügt, Route und Schlüssel holt GateControl selbst, danach ist es als neues Gateway gewählt (ab 1.27.0 mit GateControl 1.354.0; vorher: **Gateways › das Gateway › Funk › „Im Smart Home einbinden“**). Ein anderes Phoscon-Gerät im Heimnetz verbindest du über „Anderes Phoscon-Gerät im Heimnetz …“.
2. **Übersicht.** Der Dialog zeigt, was mitzieht (Geräte, Logikketten, Heizung), was neu angelegt wird (Gruppen) und was nicht mitgeht: Szenen und Phoscons eigene Regeln lagen nur im alten Gerät.
3. **Neu anlernen.** Die Geräte hängen noch im alten Zigbee-Netz und müssen am neuen Gateway neu angelernt werden – Schritt für Schritt, auch über Tage. **„Anlernen starten (3 min)“** startet das Anlernen – bei deCONZ und (ab 1.27.0 mit GateControl 1.354.0) auch bei zigbee2mqtt; sonst startest du es bei zigbee2mqtt in GateControl (Gateway › Funk). Solange es läuft, zeigt der Dialog die Restzeit und unter **„Neu gefunden“** jedes Gerät, das auftaucht: welchem alten Eintrag es zugeordnet wurde, ob es noch eingerichtet wird oder ob es ein neues Gerät ist, das nicht am alten Gateway war. Lampen: aus- und einschalten (bei manchen 5- bis 6-mal) oder – wo das Gateway es kann (Gateway 1.62.0+) – **„Lampen in der Nähe suchen (Touchlink)“**: Lampe höchstens 50 cm neben das Gateway halten, suchen, erst **„Blinken lassen“**, dann **„Zurücksetzen“**; danach lernt das Gateway sie 60 Sekunden lang an. Eine Lampe des alten Gateways steht dabei mit ihrem Namen. Sensoren: Knopf etwa 5 Sekunden drücken, während das Anlernen läuft. Jedes Gerät wird über seine feste Zigbee-Kennung (IEEE) erkannt und nimmt **seinen Eintrag** mit: Name, Besitzer, Bereich, Art und alle Verweise. Einen doppelten Eintrag gibt es nicht. Solange der Umzug offen ist, steht oben „Umzug läuft – 7 von 17“.
4. **Abschließen.** Geräte, die noch nicht aufgetaucht sind, **behältst** du als „nicht erreichbar“ (Standard – sie ziehen trotzdem noch um, sobald sie angelernt sind) oder du **entfernst** sie mit ihren Besitzern und aus den Logikketten. Ein altes deCONZ-Gateway verschwindet erst jetzt aus dem Plugin; ein altes zigbee2mqtt-Gateway entfernst du in GateControl.

Bis zum Abschluss lässt sich alles **rückgängig machen** (falls das alte Gateway doch zurückkommt). Nur Administratoren des Plugins dürfen ersetzen; jeder Schritt steht im Protokoll des Plugins.

Was mit Ketten und Gruppen passiert:

- **Logikketten:** Verweise auf die Geräte bleiben gültig. Eine Regel, die auf dem alten deCONZ lief, wird auf dem neuen deCONZ neu angelegt, sobald ihre Geräte da sind. Zieht es zu zigbee2mqtt (oder von zigbee2mqtt weg), läuft sie danach als Kette am Server. Eine Kette mit Tastern eines WLAN-Geräts oder „Andere Kette starten“ kann nicht umziehen – der Dialog nennt sie.
- **Heizung:** Räume, Pläne und der Versatz bleiben am Thermostat.
- **Gruppen:** Bei deCONZ legt das Plugin sie am neuen Gateway mit gleichem Namen und gleichen Lampen neu an, sobald die Lampen da sind; bei zigbee2mqtt bleiben es Gruppen des Plugins, die ihre Lampen einzeln schalten. Welche Lampen in einer Gruppe sind, merkt sich das Plugin ab 1.26.0 bei jedem Abgleich – war das alte Gateway schon vorher weg, wird die Gruppe ohne Lampen angelegt; die Lampen ordnest du dann in Phoscon zu.

### Geräte zuweisen und benennen

- **„Besitzer verwalten“** (Dialog „Besitzer zuweisen“): welche Personen ein Gerät bedienen dürfen, und der **Bereich** (z. B. Wohnzimmer). Seite und Portal gruppieren nach Bereich.
- Im selben Dialog kannst du Lampen und Sensoren umbenennen. deCONZ-Geräte werden dabei direkt in deCONZ umbenannt, Geräte von zigbee2mqtt und Bluetooth-Sensoren hier.
- Bei Shelly und Tasmota legst du unter **„Bearbeiten“** außerdem die Art je Ausgang fest (Licht, Steckdose, Schalter) – bei einem Shelly 2PM, Pro 4PM oder Tasmota mit mehreren Relais für jeden Ausgang einzeln. Ein Paar als Rollladen, Markise oder Tor gibt es nur, wenn das Gerät selbst im Rollladen-Modus läuft. Die Art bestimmt Symbol, Begriffe und Schnellaktion; in Logikketten bleibt jeder Ausgang schaltbar, gedimmt wird nur ein Dimmer.
- Bei zigbee2mqtt-Geräten mit mehreren Kanälen wählst du die Art je Kanal im Dialog „Besitzer verwalten“ ([zigbee2mqtt](#zigbee2mqtt)).

### Einstellungen

Unter **Einstellungen › Plugins › Smart Home › Einstellungen**: Abfrageintervall (Sekunden), „Fenster offen“ nach … Minuten (Standard 15), „Batterie schwach“ unter … % (Standard 15), Sprache der Mitteilungen.

## Benutzen

- **Portal „Zuhause“:** Jede Person sieht dort die Geräte, die ihr zugewiesen sind – schalten, dimmen, Farbe, Szenen, Rollläden mit Auf / Stopp / Zu. Wer keine Geräte hat, sieht den Abschnitt nicht.
- **App:** Schnellaktionen (Startbildschirm, Schnelleinstellungen, Widget) für die eigenen Lampen, Steckdosen, Gruppen und Szenen, Rollläden mit Positionsregler, Leistung im Widget. Seit 1.13.0 zeigen Batteriegeräte ihren Batteriestand als kleines Symbol mit Prozentwert neben dem Namen – gelb ab der Einstellung „Batterie schwach“, rot ab 5 %. Sensoren mit Batterie (Shelly H&T, Zigbee-, Bluetooth-Sensoren) stehen als Karte mit ihrem Wert dabei; ein schlafender Shelly H&T zeigt den letzten Wert und wie alt er ist, nach mehr als 26 Stunden ohne Meldung „Batterie leer?“. Auf der Seite und im Portal steht dasselbe Batteriesymbol an der Karte.
- **Logikketten** (Seite „Logikketten“): Die Liste zeigt alle Quellen, nach Ort gruppiert. Regeln eines deCONZ-Gateways laufen auf diesem Gateway. Ketten für Shelly und Tasmota laufen auf dem GateControl-Gateway, an dem die Geräte hängen – siehe [Logikketten für Shelly und Tasmota](#logikketten-edge).
- **Regeln anderer Plugins** (z. B. Familie: „Alle weg → Licht aus“) schalten genau den gewünschten Zustand.

### Logikketten für Shelly und Tasmota {#logikketten-edge}

Die Seite **„Logikketten“** zeigt zuerst **alle Quellen**, nach Ort gruppiert. An jeder Kette steht, wo sie läuft: grün **„läuft am Gateway“** (Shelly und Tasmota, auch ohne Server), blau **„läuft auf deCONZ“** (wie bisher). Oben wählst du eine einzelne Quelle.

Eine Kette hat drei Teile:

1. **WENN – eines davon passiert** (ein Ereignis genügt): ein **Taster** (Taste 1–4: kurz, doppelt, dreifach, lang), ein Ausgang **geht an** oder **aus**, ein Rollladen **wird geöffnet** oder **geschlossen**, **Leistung**, **Temperatur** oder **Feuchte** steigen über oder fallen unter einen Wert, eine **Uhrzeit**.
2. **NUR WENN** (optional) – **alle (UND)** oder **eine (ODER)** dieser Bedingungen gilt gerade: ein Gerät ist an/aus/offen/geschlossen, ein Wert liegt über/unter, **Zeit zwischen** zwei Uhrzeiten, **Wochentage**.
3. **DANN – der Reihe nach:** **Schalten** (an, aus, Helligkeit, Rollladen Auf/Zu/Stopp/Position) und **Warten** (Sekunden, Minuten, Stunden; höchstens 24 Stunden je Schritt). Höchstens 20 Schritte.

Darunter legst du fest, was passiert, wenn die Kette **ausgelöst wird, während sie noch läuft**: von vorn starten (die Wartezeit beginnt neu – gut für „Licht 3 Minuten an“), ignorieren, oder ignorieren und **abbrechen, sobald „Nur wenn“ nicht mehr gilt**.

**Taster:** Shelly Gen1 (`input_event`) und Shelly ab Gen2 (Plus i4 und andere) melden Tastendrücke von selbst. **Tasmota** meldet sie nur mit `SetOption73 1` – wähle beim automatischen Einrichten **„Tasten als Taster für Logikketten melden“** oder setze es in der Konsole des Geräts. Die Taste schaltet das Relais dann nicht mehr selbst.

**Prüfung beim Speichern:** Würden sich zwei Ketten sicher gegenseitig hin- und herschalten (A schaltet X aus, B schaltet X wieder an, ohne „Nur wenn“), lässt sich die Kette nicht speichern. Eine mögliche Schleife wird als Hinweis gezeigt, ebenso andere Ketten, die dasselbe Gerät schalten.

**Bremsen am Gateway:** Läuft eine Kette mehr als 10-mal in einer Minute, hält das Gateway sie an. Sie steht dann rot umrandet mit dem Grund in der Liste; **„Wieder starten“** schaltet sie wieder ein. Auf ihre eigene Rückmeldung reagiert eine Kette 2 Sekunden lang nicht. Je Gateway gehen höchstens 60 Befehle pro Minute hinaus.

**Testlauf:** „Testen“ an einer Kette (oder „Testlauf“ im Editor) zeigt, ob die Bedingungen gerade gelten – mit den Werten vom Gateway. Er schaltet nichts. **„Trotzdem ausführen“** schaltet wirklich und überspringt „Nur wenn“; im Protokoll steht das als „von Hand“.

**Protokoll:** die letzten 200 Läufe je Gateway – Zeit, Kette, Auslöser, Ergebnis (ausgeführt, übersprungen, teilweise, abgebrochen, angehalten) und der Ablauf eines Laufs. Läufe, während der Server nicht erreichbar war, kommen nach („nachgereicht“), sobald das Gateway wieder verbunden ist.

Die Ketten laufen im Edge-Teil auf dem Gateway, auch wenn der Server gerade nicht erreichbar ist. Uhrzeiten gelten in der Zeitzone des Servers; das Gateway rechnet sie selbst. Je Gateway gehen höchstens 40 Ketten. Alle Geräte einer Kette müssen am selben Gateway hängen.

### zigbee2mqtt am Gateway (ab 1.15.0) {#logikketten-z2m}

Auch Geräte von zigbee2mqtt am selben Gateway – Lichter, Steckdosen, Schalter mit mehreren Kanälen, Rollläden, Kontakte, Bewegungsmelder, Wassersensoren und Fernbedienungen (als Taster) – können in einer Kette am Gateway stehen. Sie laufen dann wie Shelly und Tasmota auf dem Gateway, auch ohne Server. Thermostate gehören zur Heizung und stehen in keiner Kette am Gateway ([Plan am Gateway](#heizung-gateway)).

- **Bestätigung:** Dafür braucht der Edge-Teil zusätzlich das MQTT-Thema `zigbee2mqtt/#`. Das ist eine **optionale Fähigkeit**: Smart Home läuft auf allen Gateways ohne neue Bestätigung weiter, nur zigbee2mqtt in Ketten muss ein Admin je Gateway freigeben – unter **Gateways › Gateway › Edge-Plugins › Zusätzliche Rechte (optional)**.
- **Beim Speichern** einer Kette mit einem zigbee2mqtt-Gerät fragt Smart Home diese Freigabe an (Hinweis im Aktivitätsprotokoll, höchstens einmal am Tag). Die Kette wird gespeichert; der Editor und die Liste zeigen **„wartet auf Bestätigung“** mit dem Hinweis „Für zigbee2mqtt bitte unter Gateways › Gateway › Edge-Plugins bestätigen“ und dem Knopf **„Zum Gateway“**. Bis dahin laufen nur diese Ketten nicht – alle anderen Ketten des Gateways laufen weiter.
- **Nach der Bestätigung** bekommt das Gateway die Ketten innerhalb von etwa einer halben Minute; der Hinweis verschwindet. Nimmt ein Admin die Freigabe zurück, warten die Ketten wieder.
- **Ältere Gateways** (vor Gateway 1.46.0) kennen optionale Fähigkeiten noch nicht und lehnen `zigbee2mqtt/#` ab. Die Kette steht dann mit der Pille **„ab Gateway 1.46.0“** in der Liste; Shelly und Tasmota laufen weiter. Nach einem Update ab Gateway 1.46.0 geht es von selbst.
- Die Geräte heißen in zigbee2mqtt so, wie zigbee2mqtt sie nennt (`zigbee2mqtt/bridge/devices`); ein Umbenennen in zigbee2mqtt stört die Ketten nicht.
- Mit einem GateControl vor 1.317.0 stehen zigbee2mqtt-Geräte nur in [Ketten am Server](#logikketten-server) zur Verfügung.

**Bestehende Regeln (bis 1.10)** laufen unverändert weiter. Im Editor erscheinen ihre Auslöser als **„wird wahr: A und B“**; beim Speichern wird daraus eine Kette im neuen Format.

### Sonne, „seit X min“, andere Ketten, Mitteilungen (ab 1.12.0) {#logikketten-stufe-2}

- **Sonnenauf- und -untergang:** „+ Uhrzeit / Sonne“ löst bei Sonnenaufgang oder -untergang aus, mit Minuten davor (−) oder danach. Auch **„Zeit zwischen“** kennt die Sonne, z. B. „Sonnenuntergang–23:30“. Dafür braucht die Kette den **Standort des Gateways**: Fehlt er, zeigt der Editor einen Hinweis mit zwei Feldern für Breite und Länge (auf 0,01° gerundet, etwa 1 km). Ohne Standort löst „Sonne“ nie aus, und „Zeit zwischen“ mit Sonne gilt als offen. Der Testlauf zeigt die Sonnenzeit des Tages, z. B. „Sonnenuntergang (16:31)“.
- **„seit X min“:** Ein Zustand oder Wert muss so lange gelten – als Auslöser („Waschmaschine unter 5 W seit 3 min“) und als Bedingung („Stehlampe ist aus seit 10 min“). Steigt der Wert vorher wieder, passiert nichts. Nach einem Neustart des Gateways zählt die Zeit neu.
- **Kontakte, Bewegung, Wasser** (zigbee2mqtt, deCONZ, Bluetooth) sind Auslöser und Bedingungen in Ketten am Server („Kellertür wird geöffnet“, „Bewegung erkannt“) – zigbee2mqtt seit 1.15.0 auch am Gateway ([zigbee2mqtt am Gateway](#logikketten-z2m)).
- **Andere Kette starten:** Ein Schritt startet eine andere Kette desselben Orts. Sie prüft ihr eigenes „Nur wenn“. Ketten, die sich ohne „Nur wenn“ gegenseitig starten, lassen sich nicht speichern; mit „Nur wenn“ gibt es einen Hinweis. Eine Kette startet sich nicht selbst, und nach vier Ketten hintereinander ist Schluss.
- **Mitteilung senden:** Ein Schritt schickt eine Mitteilung über das Thema **„Logikketten“** (System › Benachrichtigungen) – an alle, die es abonniert haben, oder nur an die angehakten Personen. Den Versand übernimmt der Server: Eine Kette am Gateway schaltet auch ohne Server weiter, ihre Mitteilung kommt dann, sobald das Gateway wieder verbunden ist (bis zu einer Stunde). In der Liste steht dann „+ Mitteilung über Server“.

### Ketten über mehrere Gateways (läuft am Server) {#logikketten-server}

Wählst du im Editor als Ort **„Mehrere Gateways (über Server)“**, kannst du Geräte aller Gateways verbinden – auch deCONZ und Geräte von zigbee2mqtt (Lichter, Steckdosen, Rollläden, Sensoren) sowie Bluetooth-Sensoren. Geräte von zigbee2mqtt eines Gateways gehen seit 1.15.0 auch in Ketten an diesem Gateway ([zigbee2mqtt am Gateway](#logikketten-z2m)); hier verbindest du sie mit Geräten anderer Gateways. Die Box oben wird gelb, die Kette trägt die gelbe Pille **„läuft am Server“**. Solche Ketten laufen nicht offline: Ohne Server oder mit einem getrennten Gateway passiert nichts. Sie reagieren mit 2–3 Sekunden Verzögerung, deCONZ-Geräte mit dem Abfrageintervall – der [Hausalarm](#logikketten-hausalarm) ohne Verzögerung. Taster gehen nur in Ketten an ihrem Gateway. Testlauf, Protokoll, Bremse und Schleifenprüfung gelten wie am Gateway. Für die Sonne nimmt der Server den eigenen Standort oder den eines Gateways. Eine solche Kette mit deCONZ-Auslöser lässt sich oft mit einem Klick **auf deCONZ verlegen** ([Zigbee-Diagnose](#zigbee-diagnose)).

### Hausalarm als Auslöser (ab 1.24.0) {#logikketten-hausalarm}

Erkennt der **WLAN-Wächter** von GateControl einen Angriff oder Ausfall, kann eine Kette darauf reagieren – zum Beispiel gehen nachts die Außenlichter an. Den Auslöser **„+ Hausalarm“** gibt es nur am Ort **„Mehrere Gateways (über Server)“**: Nur der Server stuft den Alarm ein, ein Gateway allein kennt „hoch“ nicht. Ohne GateControl 1.339.0 ist der Knopf ausgegraut („ab GateControl 1.339.0“).

- **Stufe:** **hoch** (WLAN-Angriff und mindestens ein überwachtes Gerät weg; Standard), **mittel** oder **Entwarnung**. Bei „mittel“ wählst du die Ursache: Angriff (Deauth), Ausfall (Router/Strom, WLAN/AP) und – standardmäßig abgewählt – „Funk-Sensor ausgefallen“, sonst geht bei jedem Router-Neustart oder Stromausfall das Licht an. Bei „Entwarnung“ sorgt **„nur nach hoch“** dafür, dass ein kurzer Router-Neustart (mittel → Entwarnung) die Kette nicht startet.
- **Gateway:** alle Wächter-Gateways oder ein bestimmtes.
- **Wie schnell:** Die Kette startet sofort, wenn der Server den Alarm einstuft – ohne die 2–3 Sekunden anderer Ketten am Server. Die Erkennung selbst braucht Zeit: „hoch“ steht meist 45–90 Sekunden nach Beginn fest.
- **Warten bis Entwarnung:** Am Schritt „Warten“ gibt es am Server den Haken **„endet früher bei Entwarnung“**. Kommt die Entwarnung dieses Alarms während der Wartezeit, laufen die folgenden Schritte (z. B. „Licht aus“) sofort. Lichter, die schon vor dem Alarm an waren, gehen danach ebenfalls aus.
- **Schalten gleichzeitig:** Mehrere Schalt-Schritte hintereinander schickt der Server seit 1.24.0 gleichzeitig los (in jeder Kette am Server). Eine WLAN-Lampe, die nicht antwortet, hält die anderen Lichter nicht mehr bis zu 10 Sekunden auf. Kommt dasselbe Gerät zweimal hintereinander, bleibt die Reihenfolge.
- **Zu spät:** Ein Alarm, der älter als 10 Minuten ist (etwa weil das Gateway seine Meldungen erst später schicken konnte oder Smart Home gerade neu startete), schaltet nichts mehr. Das Protokoll zeigt dann „übersprungen · verspätet, nicht geschaltet“. Es zählt der Zeitpunkt der Meldung selbst, nicht der Beginn des Vorfalls: War ein Vorfall 15 Minuten „mittel“ und wird dann „hoch“, schaltet die Kette sofort.
- **Nichts geht verloren:** Smart Home merkt sich den letzten Alarm, den es bearbeitet hat, und holt nach einem Neustart oder Update nach, was in der Zwischenzeit kam – jeden Alarm nur einmal.
- **Wird die Kette erneut ausgelöst, während sie läuft:** Für Hausalarm-Ketten ist „ignorieren“ voreingestellt. So startet das Hochstufen von „mittel“ auf „hoch“ die Kette nicht zweimal.
- **WLAN-Geräte:** Schaltet eine Hausalarm-Kette ein WLAN-Gerät (Tuya, Shelly, Tasmota), zeigt der Editor einen Hinweis und die Liste „1 WLAN-Gerät (Tuya): bei einem Angriff womöglich nicht erreichbar“. Bei einem Deauth-Angriff ist es womöglich nicht erreichbar, der Lauf endet dann „teilweise“. Zigbee über deCONZ stört ein Deauth-Angriff nicht, einen Störsender im 2,4-GHz-Band aber schon. Speichern kannst du trotzdem.
- **Vorlage „Bei Alarm nachts Licht an“:** Bei einer neuen Kette am Ort „Mehrere Gateways (über Server)“ füllt sie den Editor: Hausalarm hoch · Sonnenuntergang–Sonnenaufgang · ein Licht an (Zigbee zuerst) · 15 min warten (endet früher bei Entwarnung) · Licht aus. Die Lichter wählst du selbst; weitere fügst du mit „+ Schalten“ hinzu.
- **Nur für Admins:** Hausalarm-Ketten legen nur Administratoren an. Sie werden nie zur Schnellaktion („Von Hand (App)“ geht in derselben Kette nicht) und nicht für das Portal freigegeben. Das Protokoll („ausgelöst durch Hausalarm …“, „Entwarnung, Warten vorzeitig beendet“) sehen nur Admins.
- **deCONZ:** Im Protokoll heißt „bestätigt“ bei deCONZ-Lampen bisher „angenommen“: Ob die Lampe erreichbar war, zeigt erst die nächste Abfrage. Das Protokoll sagt das dazu.
- Die Push-Mitteilung „WLAN-Angriff erkannt“ schickt GateControl selbst; Smart Home verdoppelt sie nicht.

### Von Hand (App): Ketten als Schnellaktion {#logikketten-app}

Der Auslöser **„+ Von Hand (App)“** macht eine Kette zur Schnellaktion „Starten“ in den GateControl-Apps (z. B. „Gute Nacht“). Administratoren dürfen sie immer starten; Personen aus dem Portal nur, wenn du sie im Editor dafür **freigibst**. „Nur wenn“ gilt auch beim Start aus der App. Im Protokoll steht der Lauf als „aus der App“.

### Was ist passiert? und Zigbee-Diagnose (ab 1.29.0) {#zigbee-diagnose}

GateControl prüft im Reiter **Gateways › Gateway › Funk › „Zigbee-Diagnose“**, wie gut das Zigbee-Netz läuft (GateControl 1.359.0, Gateway 1.67.0). Smart Home liefert dafür die **Namen und Räume** der Geräte – der Raum ist der **Bereich** eines Geräts, bei einer Lampe ohne Bereich die deCONZ-Gruppe, in der sie als einzige steht. Daraus erkennt die Diagnose etwa „Kein fester Router im Wintergarten“. Trag darum bei Bewegungsmeldern, Schaltern und Kontakten einen Bereich ein.

**„Was ist passiert?“** Bei jeder Kette mit Zigbee-Geräten (deCONZ, zigbee2mqtt) steht dieser Knopf in **Logikketten**. Er zeigt die letzten 48 Stunden als Zeitleiste, neueste zuerst:

- **Auslöser empfangen** – z. B. „Schalter Küche: Taste 1 gedrückt (am Gateway empfangen)“ mit der Uhrzeit auf die Zehntelsekunde.
- **Regel / Kette ausgelöst** – bei deCONZ „Regel ausgelöst“ (deCONZ meldet das auf die Sekunde), bei Ketten am Gateway und am Server der Lauf aus dem Protokoll. Sieht eine Kette am Server die Bewegung erst Sekunden später, steht das dabei („Kette am Server sieht es 28 s später“).
- **Gerät hat reagiert** – „Küchenlicht meldet „an“ 0,4 s“. Kommt in 5 Sekunden nichts, steht dort „keine Rückmeldung in 5 s. Zuletzt gesehen …“ und darunter, was das heißt: Der Auslöser kam an, der Befehl ging raus, die Lampe hat ihn nicht bestätigt – der Weg zur Lampe ist gestört. „nicht erreichbar“ heißt meist: ohne Strom (Wandschalter?).
- **Lange Lücken:** Hat ein auslösendes Gerät über 2 Stunden nichts gesendet, markiert die Zeitleiste die Lücke; oben steht bei jedem Gerät, wann es zuletzt etwas gesendet hat.

Die Einträge speichert nur das Gateway (48 Stunden, im Arbeitsspeicher); GateControl holt sie nur, wenn du sie ansiehst. Die Zeitleiste sehen nur Administratoren. Ohne GateControl 1.359.0 gibt es den Knopf nicht; ein Gateway vor 1.67.0 meldet „zu alt“.

**Grenzen – ehrlich:** Ein Tastendruck, der nie ankam, hinterlässt keine Spur. „Regel ausgelöst“ kennt deCONZ nur auf die Sekunde; sehr schnelle Wiederholungen fasst die Zeitleiste zusammen. „Meldet an“ gibt es nur von Lampen, die ihren Zustand zurückmelden (fast alle von Hue, IKEA, Ledvance); bei Gruppen zählt die erste Lampe, die antwortet. Ein direkt an Lampen gekoppelter Schalter funkt an deCONZ vorbei – dann sieht man nur die Lampe. Mit zigbee2mqtt zeigt die Zeitleiste nur die Befehle, die das Gateway schickt.

**„Auf deCONZ verlegen“:** Eine Kette am Server mit einem Auslöser von deCONZ sieht deCONZ-Geräte nur im Abfrageintervall (Standard 30 s): Eine kurze Bewegung kann zu spät kommen oder ganz durchrutschen. Die Liste und der Editor sagen das bei solchen Ketten. Hängen alle Geräte der Kette am selben deCONZ-Gateway und kann deCONZ, was sie tut, wird sie mit **einem Klick** zur deCONZ-Regel – dann schaltet deCONZ direkt, ohne Server und ohne Wartezeit. deCONZ kann: **einen** Auslöser (Bewegung, Kontakt, Wasser, Temperatur – ohne „seit X min“), als „Nur wenn“ höchstens **ein festes Zeitfenster**, als „Dann“ Schalten und Dimmen von Lampen, Steckdosen, Gruppen und Szenen, davor höchstens **eine Wartezeit in ganzen Minuten** vor einem einzigen Schritt. Der Name wird auf 20 Zeichen gekürzt; die Kette am Server und ihr Protokoll entfallen. Geht es nicht, steht der Grund daneben (z. B. „eine andere Kette startet sie“). GateControl zeigt solche Ketten in der Diagnose als Befund „Kette läuft am Server“.

## Heizung {#heizung}

Die Heizung findest du unter **Smart Home › Heizung** (Knopf oben auf der Seite). Sie steuert die Heizkörper-Thermostate von zigbee2mqtt, ab 1.14.0 auch von deCONZ (Soll-Temperatur und Modus) und ab 1.17.0 Shelly TRV und Shelly BLU TRV über ein GateControl-Gateway ([Shelly und Tasmota](#shelly-tasmota)).

### Räume

- Ein **Raum** ist der **Bereich** seiner Thermostate (Dialog „Besitzer verwalten“). Ein Thermostat ohne Bereich ist ein Raum für sich. Benennst du den Bereich um, behält der Raum seinen Plan (ab 1.20.0, [mehr](#heizung-1-20)).
- Alle Thermostate eines Raums bekommen **ein gemeinsames Soll**. „Ist“ ist der Mittelwert der Thermostate.
- Fensterkontakte mit demselben Bereich gehören zum Raum.
- Die Übersicht zeigt je Raum Ist, was gerade gilt (Farbe des Presets; violett: von Hand; rot: Boost; gelb umrandet: Fenster offen oder Gerät nicht erreichbar) und den heutigen Plan. **„Öffnen“** führt zur Raumseite.

### Presets

- Es gibt vier feste Presets: **Komfort, Eco, Nacht, Frostschutz** (Vorgabe 21 / 18 / 17 / 7 °C).
- Die Temperaturen des Hauses stellst du unter **„Presets“** ein. Ein Plan oder ein Raum kann eigene haben; die des Raums gelten vor denen des Plans.
- **Boost** ist kein Preset, sondern eine Aktion für 15, 30 oder 60 Minuten. Kann das Thermostat selbst Boost (deCONZ mit Preset, Shelly TRV, ab 1.19.0 auch zigbee2mqtt – [Boost, Fenster und Preset](#heizung-z2m-ext)), nutzt GateControl das, sonst stellt es 30 °C (auch beim BLU TRV; ab 1.20.0 einstellbar, [Boost-Temperatur](#heizung-1-20)). Danach gilt wieder, was vorher galt. Der Status heißt dann „Boost (Gerät)“.

### Wochenplan

1. **„Neuer Plan“** öffnet den Editor. Gib einen Namen ein, wähle eine Vorlage und die Räume, für die der Plan gilt. Ein Raum hat genau einen Plan.
2. Jeder Wochentag ist ein Balken aus Abschnitten. Tippe einen Abschnitt an und ändere **Von**, **Bis** und **Preset**. Schaltpunkte rasten auf 15 Minuten. **„Abschnitt teilen“** macht aus einem Abschnitt zwei, **„Tag kopieren nach …“** übernimmt den Tag für andere Tage.
3. Unter **Ausnahmen** stellst du „Fenster offen“ (nach 1, 2 oder 5 Minuten), „Niemand zu Hause“ und ab 1.20.0 „Feiertage wie Sonntag“ ein.
4. **„Plan speichern“** – der Plan schickt sofort, was jetzt gilt.

Der Plan **läuft am Server**: Etwa alle 30 Sekunden prüft er jeden Raum und schickt zu jedem Schaltpunkt das Soll. Ist der Server weg, halten die Thermostate das letzte Soll; ein verpasster Schaltpunkt wird nachgeholt, sobald der Server wieder da ist. Antwortet ein Thermostat nicht, versucht es der Plan nach 5 Minuten erneut; ein schlafendes Batteriegerät bekommt den Wert, sobald es wieder da ist.

Hat ein Thermostat einen **eigenen Wochenplan im Gerät** (Modus „Automatik“, deCONZ-Preset „auto“, Zeitplan an oder der Zeitplan eines Shelly TRV), zeigt der Editor einen Hinweis. Sobald der Plan sendet, stellt GateControl das Gerät auf „manuell“ bzw. „Heizen“. Der Plan im Gerät wird nicht gelöscht.

### Plan am Gateway (ab 1.17.0) {#heizung-gateway}

Sind alle Thermostate eines Raums Shelly TRV oder BLU TRV **desselben Gateways** (höchstens 8 je Raum, 24 Räume je Gateway), läuft der Plan dieses Raums **am Gateway**. Die Raumseite zeigt dann „Plan läuft am Gateway“.

**zigbee2mqtt-Thermostate (ab 1.18.0)** zählen auch dazu – allein oder zusammen mit Shelly TRV / BLU TRV desselben Gateways –, sobald ein Admin für dieses Gateway die zusätzliche Fähigkeit `zigbee2mqtt/#` unter **Gateways › Gateway › Edge-Plugins** bestätigt hat (dieselbe wie für [zigbee2mqtt am Gateway](#logikketten-z2m), ab Gateway 1.46.0). Ohne Bestätigung bleibt der Raum am Server wie bisher; nach der Bestätigung wechselt er spätestens nach einer Minute ans Gateway, ohne dass ein Soll doppelt geschickt wird. Am Gateway gilt: das Soll geht direkt an zigbee2mqtt (das Feld, das das Thermostat anbietet), **Aus** schaltet das Thermostat aus, wo es das kann (sonst Frostschutz), ein eigener Plan im Gerät („Automatik“) wird auf „Heizen“ gestellt, **Boost** stellt 30 °C – ab 1.19.0 nutzt das Gateway den Boost des Thermostats, wenn zigbee2mqtt ihn mit Ein- und Aus-Wert anbietet (`boost_heating` oder `boost`).

- Das Gateway stellt die Thermostate zu jedem Schaltpunkt selbst – auch wenn der Server nicht erreichbar ist und auch nach einem Neustart des Gateways.
- Für diese Räume schickt **nur das Gateway** Befehle, der Server nie. Was du änderst (Plan, Presets, von Hand, Boost, Betrieb, Urlaub, „Heizung abwesend“), schickt der Server dem Gateway als neuen Plan; das Gateway setzt es sofort um. Kommt der Server nach einem Ausfall zurück, wird nichts doppelt geschickt.
- Eine Änderung von Hand gilt auch am Gateway bis zum nächsten Schaltpunkt, ein Boost bis zu seinem Ende.
- **Fenster offen** meldet der Server (Kontakte aller Quellen). Ist er weg, gilt ein offenes Fenster am Gateway höchstens noch 2 Stunden, danach wieder der Plan.
- Ohne Server kommen keine neuen Änderungen dazu; „Wird übertragen“ zeigt die Raumkarte, bis das Thermostat das neue Soll meldet. Ein Thermostat, das sein Soll nach drei Versuchen nicht meldet, bleibt bis zum nächsten Schaltpunkt in Ruhe – so wird ein Dreh am Gerät nicht überschrieben.
- Räume mit Thermostaten von deCONZ, mit Thermostaten an zwei Gateways oder mit zigbee2mqtt ohne Bestätigung laufen weiter am Server; ein Shelly TRV darin bekommt sein Soll über sein Gateway.

### Raumseite und Betrieb

- **− / +** ändert das Soll in halben Grad, ein **Preset** setzt seine Temperatur. Beides gilt **bis zum nächsten Schaltpunkt**; dann übernimmt wieder der Plan. **„Zurück zum Plan“** beendet es früher.
- **Betrieb:** **Nach Plan**, **Von Hand** (das Soll gilt auf Dauer, ohne Schaltpunkte) oder **Aus** (Modus „Aus“, wo das Thermostat ihn hat, sonst Frostschutz). Den Betrieb ändert nur ein Admin.
- **„Plan heute aussetzen“** hält das jetzige Soll bis Mitternacht.
- Ein Raum **ohne Plan** behält sein Soll; eine Änderung gilt dort auf Dauer.
- Unten stehen die Geräte des Raums mit Ist, Soll, Ventil und Batterie.

Was gilt, von oben nach unten: Aus · Fenster offen · Boost · Änderung von Hand · Urlaub · Von Hand · Plan (mit „Heizung abwesend“) · Soll eines Raums ohne Plan.

### Fenster offen

Ist ein Kontakt im Raum länger offen als im Plan eingestellt (Vorgabe 2 Minuten; ohne Plan immer 2 Minuten), stellt der Plan den Raum auf **Frostschutz**. Nach dem Schließen gilt wieder, was dann dran ist. Die Fenster-Erkennung im Thermostat bleibt an. Die Mitteilung „Fenster lange offen“ heißt dann **„Fenster offen, Heizung heruntergeregelt“**.

### Boost, Fenster und Preset von zigbee2mqtt-Thermostaten (ab 1.19.0) {#heizung-z2m-ext}

Meldet das GateControl-Gateway (ab 1.47.0) für seine zigbee2mqtt-Thermostate Boost, Fenster und Preset, nutzt die Heizung das – nur für Thermostate, die das laut zigbee2mqtt können:

- **Boost** über den Boost des Thermostats statt 30 °C. Nennt das Gerät die Einheit seiner Boost-Dauer (Sekunden oder Minuten), stellt GateControl die Dauer mit ein; sonst gilt die Dauer, die im Gerät eingestellt ist. Am Ende schaltet GateControl den Boost aus und schickt das Soll, das dann gilt.
- **Fenster offen**, das das Thermostat selbst meldet (z. B. seine Fenster-Erkennung oder ein angeschlossener Kontakt), zählt wie ein Fensterkontakt des Raums – mit denselben Regeln (Minuten aus dem Plan, Frostschutz, am Gateway höchstens 2 Stunden ohne Server). Auf der Raumseite steht beim Thermostat „Fenster offen (Gerät)“.
- Das **Preset im Gerät** (z. B. „manual“, „schedule“) steht auf der Raumseite beim Thermostat. Der Plan stellt es nicht um.

Meldet das Gateway das nicht (älteres Gateway oder ein GateControl, das die Angaben noch nicht weitergibt), bleibt alles wie in 1.18.0.

### Feiertage, Versatz und Fensterkontakte am Gateway (ab 1.20.0) {#heizung-1-20}

- **Feiertage wie Sonntag:** Im Wochenplan unter **Ausnahmen** (Standard an). An gesetzlichen Feiertagen gilt dann der Sonntag des Plans – am Server und im Plan am Gateway (das Gateway bekommt die Liste der Feiertage mit, auch für die Zeit ohne Server). Welches Bundesland, stellst du in den Einstellungen des Smart Home unter **„Heizung: Feiertage von“** ein. **Automatisch** nimmt das Bundesland des Standorts der Logikketten (Sonnenauf- und -untergang); ohne Standort oder außerhalb Deutschlands gelten die bundeseinheitlichen Feiertage. Die Feiertage rechnet GateControl selbst aus (Ostern und die festen Tage), ohne Internetdienst. Nicht dabei: Feiertage einzelner Orte (z. B. Augsburger Friedensfest) und einmalige Feiertage. In Bayern zählt Mariä Himmelfahrt mit.
- **Versatz je Thermostat:** Im Raum unter **„Bearbeiten“** (eigene Temperaturen) je Thermostat −5 bis +5 °C in halben Grad. Misst ein Thermostat 1 °C zu viel (z. B. direkt am Heizkörper), trägst du −1 ein: angezeigt wird die korrigierte Temperatur, und das Thermostat bekommt ein um den Versatz verschobenes Soll, damit der Raum die gewünschte Temperatur erreicht. Ein zigbee2mqtt-Thermostat im Plan am Gateway, das eine eigene Kalibrierung hat (`local_temperature_calibration`), bekommt den Wert stattdessen als Kalibrierung; sobald es sie meldet, steht beim Thermostat „(im Gerät)“ und das Soll geht unverändert. Shelly TRV, BLU TRV, deCONZ und zigbee2mqtt-Räume am Server: GateControl rechnet den Versatz ein.
- **Boost-Temperatur:** Thermostate ohne eigenen Boost (z. B. Shelly BLU TRV) bekommen während eines Boosts das Soll aus der Einstellung **„Heizung: Boost-Temperatur“** (20–30 °C, Standard 30).
- **Fensterkontakte am Gateway:** Läuft der Plan eines Raums am Gateway und hört das Gateway den Fensterkontakt des Raums selbst (Bluetooth, z. B. Shelly BLU Door/Window, oder zigbee2mqtt desselben Gateways), senkt das Gateway den Raum auch **ohne Server** – mit denselben Regeln: nach der Wartezeit des Plans Frostschutz, nach dem Schließen zurück; ein „offen“ gilt höchstens 2 Stunden nach der letzten Meldung des Kontakts. Dafür braucht es ein GateControl-Gateway mit der Kennung `radio-contacts` (ab der Version nach 1.47.0) und die zusätzliche Fähigkeit **`gatecontrol/contacts/#`**, die ein Admin unter **Gateways › Gateway › Edge-Plugins** bestätigt (Smart Home fragt einmal danach). Ohne beides senkt der Server wie bisher.
- **Bereich umbenennen:** Ein Raum gehört zu seinen Thermostaten, nicht zum Namen des Bereichs. Benennst du den Bereich um – auch Gerät für Gerät –, behält der Raum Plan, Betrieb, eigene Temperaturen und Obergrenze. Hast du dem neuen Bereich in der Zwischenzeit selbst etwas eingestellt, gilt das.

### Urlaub und Heizung abwesend

- **„Urlaub planen“:** Beginn, Rückkehr, Preset für alle Räume (Vorgabe Eco) und abweichend je Raum. Der Urlaub hat Vorrang vor den Plänen. **Vorheizen** (Vorgabe 4 Stunden): So lange vor der Rückkehr gelten wieder die Pläne, damit es warm ist. Nach der Rückkehr verschwindet der Urlaub von selbst.
- **„Heizung abwesend“** (Schalter oben, und als Schnellaktion für Admins in der App): Komfort wird in allen Räumen zu Eco, deren Plan „Niemand zu Hause“ erlaubt. Die Familie-Regeln „Alle weg“ / „Erste Person kommt“ können ihn schalten, wenn du die Schnellaktion dort auswählst.

### Wer darf was

- **Admins:** alles – Pläne, Presets des Hauses, Urlaub, Betrieb, Obergrenzen.
- **Zugewiesene Personen** (wem ein Thermostat des Raums zugewiesen ist) sehen den Raum im Portal „Zuhause“ und in der App und ändern dort Soll, Preset und Boost.
- Unter **„Raum einstellen“** legst du eine **Obergrenze** fest (z. B. Kinderzimmer höchstens 22 °C). Sie gilt für zugewiesene Personen im Portal und in der App (der Regler geht nicht höher); Boost gibt es für sie in diesem Raum dann nicht.

### In der App

Jeder Raum ist eine Karte: Ist-Temperatur, Ventil, Fenster, Feuchte und Batterie, darunter der Plan als Text („Komfort · nach Plan bis 08:00, dann Eco 18,0 °C“), das Soll mit − / + in halben Grad, die vier Presets und ein Tagesbalken mit dem heutigen Plan (je Preset eine Farbe, eine Marke für jetzt). Daneben die Knöpfe **Boost 30 min** / **Boost beenden** und **Zurück zum Plan**, wenn es passt. Gilt gerade kein Preset (Boost, von Hand, Fenster offen, Aus), ist keines der vier hervorgehoben; was gilt, steht im Text. Bei offenem Fenster, wenn kein Thermostat antwortet oder der Raum aus ist, bleiben Soll und Presets sichtbar, sind aber gesperrt (grau) – der Grund steht im Text.

## Berechtigungen

- Administratoren richten Quellen und Geräte ein und weisen sie zu.
- Personen bedienen nur Geräte, die ihnen zugewiesen sind. Das prüft der Server bei jedem Schalten erneut.
- Heizung: Zugewiesene Personen ändern in ihren Räumen Soll, Preset und Boost (bis zur Obergrenze des Raums); Pläne, Presets des Hauses, Urlaub und Betrieb nur Admins ([Heizung](#heizung)).
- „Fenster offen“ geht an die Personen, denen der Sensor zugewiesen ist. Alarm, Batterie und Gateway gehen nach der Regel des Themas in den Mitteilungs-Einstellungen von GateControl.
- **Hausalarm-Ereignisse empfangen** (ab 1.24.0): Smart Home erfährt die Alarme des WLAN-Wächters – Stufe, Art, Ursache, Gateway und nur die Zahl der überwachten bzw. fehlenden Geräte, nie MAC-Adressen oder Gerätenamen. Hausalarm-Ketten legen nur Admins an ([Hausalarm](#logikketten-hausalarm)).

## Häufige Fragen / Fehlersuche

**Ein Schalter oder Bewegungsmelder schaltet manchmal nicht.**
In **Logikketten** bei der Kette auf **„Was ist passiert?“** gehen ([Zigbee-Diagnose](#zigbee-diagnose)): Fehlt der Auslöser, kam der Funk nie an; fehlt „Regel ausgelöst“, lag es an der Regel; meldet die Lampe nichts, ist der Weg zur Lampe gestört. Steht bei der Kette „läuft am Server“ mit deCONZ-Auslöser: „Auf deCONZ verlegen“.

**Das alte Phoscon-Gateway ist kaputt, das neue ist da – wie ziehen die Geräte um?**
Mit „Gateway ersetzen“ ([Gateway ersetzen](#gateway-ersetzen)). Ist das alte seit über 2 Tagen nicht erreichbar, schlägt die Seite es selbst vor.

**„Phoscon-Link-Fenster abgelaufen“.**
Drücke in Phoscon noch einmal „App authentifizieren“ und verbinde innerhalb von 60 Sekunden.

**„Noch kein Gateway mit dem Edge-Teil von „Smart Home““.**
Schalte ihn unter Gateways › dein Gateway › Edge-Plugins ein ([Shelly und Tasmota](#shelly-tasmota)).

**„Edge-Dienst fehlt“ oder „Edge-Container läuft nicht“.**
Die Compose-Datei des Gateways ist zu alt oder der Container ist gestoppt. Die Gateway-Seite zeigt, was zu tun ist.

**„MQTT-Broker ist aus“.**
Schalte MQTT unter Gateways › dein Gateway › MQTT ein. Der Edge-Teil verbindet sich danach von selbst.

**Ein Shelly oder Tasmota ist „nicht erreichbar“.**
Das Gerät hat sich abgemeldet oder seit 30 Minuten nichts gemeldet. Strom und WLAN prüfen.

**Ein Shelly H&T zeigt „schläft“.**
Das ist richtig so: Batteriegeräte wachen nur alle paar Stunden auf oder wenn sich der Wert ändert. Die Karte zeigt den letzten Wert und wann er kam. Meldet sich das Gerät länger als 26 Stunden nicht, fragt die Karte „Batterie leer?“. Unter dem Wert der Einstellung „Batterie schwach“ (Standard 15 %) steht ein Hinweis auf der Karte.

**Eine Kette für Shelly oder Tasmota löst nicht aus.**
Steht beim Gateway „nicht verbunden“, kommen Änderungen erst an, wenn es wieder da ist. Ist MQTT auf dem Gateway aus, kann die Kette nicht schalten. Ein Zustand löst nur beim Wechsel aus: Gilt er beim Anlegen schon, wartet die Kette auf das nächste Mal. Der **Testlauf** und das **Protokoll** zeigen, welche Bedingung gerade nicht gilt.

**Eine Kette mit Sonne löst nicht aus.**
Im Editor fehlt der Standort des Gateways (Hinweis unter WENN). Breite und Länge eintragen ([Sonne](#logikketten-stufe-2)).

**Ein Tasmota-Taster löst nichts aus.**
Tasmota meldet Tasten nur mit `SetOption73 1` (siehe [Logikketten](#logikketten-edge)).

**Eine Kette ist „angehalten“.**
Sie lief mehr als 10-mal in einer Minute – meist schaltet eine andere Kette dasselbe Gerät zurück. Prüfe die Ketten, dann „Wieder starten“.

**„Nach Update suchen“ meldet „Suche fehlgeschlagen“.**
Das Gerät schläft (Batteriegerät: einmal betätigen) oder zigbee2mqtt erreicht den Update-Server nicht – das Gateway braucht dafür Internet.

**Das automatische Einrichten scheitert.**
Richte das Gerät „Von Hand …“ ein. Die Anleitung steht im Fenster.

**Eine Kette mit zigbee2mqtt am Gateway läuft nicht („wartet auf Bestätigung“ / „ab Gateway 1.46.0“).**
„Wartet auf Bestätigung“: Ein Admin gibt unter **Gateways › Gateway › Edge-Plugins** die zusätzliche Fähigkeit `zigbee2mqtt/#` frei. „ab Gateway 1.46.0“: das Gateway aktualisieren – zigbee2mqtt in Ketten am Gateway gibt es ab Gateway 1.46.0 ([zigbee2mqtt am Gateway](#logikketten-z2m)).

**Ein Gerät von zigbee2mqtt lässt sich nicht schalten („zigbee2mqtt auf dem Gateway antwortet gerade nicht“).**
Im Reiter „Funk“ des Gateways nachsehen: Läuft zigbee2mqtt, sind Edge und MQTT an? Neue Geräte erscheinen spätestens nach einer halben Minute.

**Tuya: „Rechte fehlen“ oder der Assistent findet nichts.**
Die zusätzlichen Rechte für Tuya sind am Gateway noch nicht bestätigt (Gateways › Gateway › Edge-Plugins › Zusätzliche Rechte), oder das Gateway ist älter als 1.49.0 ([Tuya](#tuya)).

**Ein Tuya-Gerät ist „nicht erreichbar“.**
Strom und WLAN prüfen. Läuft daneben Home Assistant oder ein anderes Lokal-Werkzeug, belegt es oft die einzige lokale Verbindung des Geräts. Liegt das Gerät in einem anderen Netz, unter „Bearbeiten“ eine feste IP eintragen, die das Gateway erreicht.

**Ein Tuya-Gerät zeigt „Key passt nicht mehr“.**
Es wurde in der Tuya-App neu gekoppelt: „Key neu holen“ ([Tuya](#tuya)).

**„Access ID oder Access Secret passt nicht“ / „Das Tuya-Projekt darf das nicht“.**
Werte aus der Projektübersicht kopieren und das Rechenzentrum deines App-Kontos wählen; im Projekt „IoT Core“ und „Authorization“ abonnieren bzw. verlängern und das App-Konto verknüpfen. Die Fehlernummer der Tuya-Cloud steht in Klammern dahinter.

## Neu in 1.29.0

- **„Was ist passiert?“ je Kette** (GateControl 1.359.0, Gateway 1.67.0): Zeitleiste der letzten 48 Stunden – Auslöser empfangen, Regel oder Kette ausgelöst, Gerät hat reagiert, mit Zeiten, fehlenden Rückmeldungen und langen Lücken ([Zigbee-Diagnose](#zigbee-diagnose)).
- **„Auf deCONZ verlegen“:** Ketten am Server mit deCONZ-Auslöser sagen, dass sie deCONZ-Geräte nur im Abfrageintervall sehen, und werden mit einem Klick zur deCONZ-Regel, wenn alle Geräte am selben deCONZ hängen.
- **Räume für die Zigbee-Diagnose** von GateControl: Namen und Bereiche der Geräte, Hinweis auf Ketten am Server.

## Neu in 1.28.0

- **Geräte am MQTT-Broker werden von selbst übernommen:** Ein Shelly oder Tasmota, das sich mit gültigem Konto am Broker des Gateways meldet – auch mit einem von Hand angelegten Konto –, erscheint im Bereich „Neu“ mit seinem eigenen Namen; oben steht „n Gerät(e) neu übernommen“. Entfernte Geräte kommen nicht ungefragt wieder („Wieder aufnehmen“ unter „Gerät hinzufügen“) ([Shelly und Tasmota](#shelly-tasmota)).
- **„Gerät hinzufügen“ findet auch Geräte ohne mDNS:** zusätzlich die Nachbarn des Gateways (Gateway 1.66.0+) und die Adressen der Geräte am Broker.

## Neu in 1.27.0

- **Gateway ersetzen ohne Seitenwechsel** (mit GateControl 1.354.0): Im Dialog bindest du ein neues GateControl-Gateway mit einem Klick ein, startest das Anlernen auch bei zigbee2mqtt und siehst die Restzeit und die neu gefundenen Geräte mit ihrem alten Eintrag. Wo das Gateway es kann, suchst du Lampen in der Nähe per Touchlink, lässt sie blinken und setzt sie zurück ([Gateway ersetzen](#gateway-ersetzen)).

## Neu in 1.26.0

- **Gateway ersetzen:** Ein defektes oder ausgetauschtes Zigbee-Gateway gibt alles an ein neues ab – Namen, Besitzer, Bereiche, Art, Logikketten, Heizung und Gruppen; deCONZ und zigbee2mqtt in beide Richtungen. Die Geräte ziehen beim Neu-Anlernen nach und nach um, auch über Tage, bis du abschließt; bis dahin lässt es sich rückgängig machen ([Gateway ersetzen](#gateway-ersetzen)).
- **Hinweis oben auf der Seite**, wenn ein Gateway seit über 2 Tagen nicht erreichbar ist und ein neues Zigbee-Gateway da ist.
- **Gruppen merken sich ihre Lampen**, damit sie sich auf einem neuen Gateway neu anlegen lassen.
- **deCONZ vergibt Nummern neu:** Tauschen zwei Geräte ihre Nummer, behält jedes seinen Eintrag und seine Besitzer, und der Abgleich bricht nicht mehr ab.

## Neu in 1.25.0

- **Ein Klick vom Gateway aus:** „Im Smart Home einbinden“ auf der Gateway-Seite von GateControl (ab 1.351.0) verbindet das Gateway hier vollständig – Schlüssel holen, Gateway anlegen (Name des GateControl-Gateways) oder aktualisieren, synchronisieren ([Phoscon/deCONZ verbinden](#phoscon-deconz-verbinden)).
- **Gelöschte Route:** Ein Gateway, dessen Route gelöscht wurde, zeigt „Route gelöscht (#…)“ mit Hinweis; solche Ziele werden für neue Gateways nicht mehr angeboten.
- Im Dialog „Phoscon verbinden“ ein Hinweis auf den Weg über die Gateway-Seite.

## Neu in 1.24.0

- **Hausalarm als Auslöser:** Ketten am Ort „Mehrere Gateways (über Server)“ können auf den WLAN-Wächter von GateControl reagieren – Stufe hoch, mittel (mit Ursache) oder Entwarnung, alle oder ein Gateway ([Hausalarm](#logikketten-hausalarm)). Braucht GateControl 1.339.0; davor ist der Knopf ausgegraut.
- **„Warten … endet früher bei Entwarnung“:** Kommt die Entwarnung, laufen die Aus-Schritte sofort.
- **Vorlage „Bei Alarm nachts Licht an“** und ein Hinweis, wenn eine Hausalarm-Kette WLAN-Geräte (Tuya, Shelly, Tasmota) schaltet.
- **Schalten gleichzeitig:** Schalt-Schritte hintereinander gehen in Ketten am Server gleichzeitig los; ein Gerät, das nicht antwortet, hält die anderen nicht mehr auf.
- **Protokoll:** „ausgelöst durch Hausalarm …“, „Entwarnung, Warten vorzeitig beendet“, „verspätet, nicht geschaltet“ (Meldung erst mehr als 10 Minuten später zugestellt) und bei deCONZ der Hinweis „bestätigt heißt angenommen“.
- Das Update fragt einmal nach Zustimmung (neue Berechtigung „Hausalarm-Ereignisse empfangen“).

## Neu in 1.23.1

- **1.23.0 kommt mit dieser Version:** 1.23.0 wurde nicht veröffentlicht (ein Test der Tuya-Anbindung schlug beim Bauen fehl). 1.23.1 bringt dieselben Neuerungen – siehe unten. Für dich ändert sich sonst nichts.

## Neu in 1.23.0

- **Heizung und Logikketten am Fernseher ohne Anmeldung:** Ab GateControl 1.329.0 zeigt der Fernseher auch alle Heizungsräume und alle Logikketten mit „Von Hand (App)“ – nach den Geräten des Hauses, soweit unter den 16 Schnellaktionen noch Platz ist. In den Räumen gelten die Grenzen einer zugewiesenen Person (z. B. die Obergrenze des Raums).
- Das Update fragt einmal nach Zustimmung (Zugriff der Apps auf Heizung und Ketten).

## Neu in 1.22.0

- **Licht und Rollläden am Fernseher ohne Anmeldung:** Ab GateControl 1.329.0 gehört der Fernseher niemandem. Er zeigt die Geräte des Hauses als Schnellaktionen und schaltet sie – ohne dass sie jemandem zugewiesen sein müssen.

## Neu in 1.21.0

- **Tuya-Geräte lokal:** WLAN-Steckdosen, Leisten, Schalter, Lampen und LED-Streifen von Tuya (Smart Life) über das Gateway, ohne Tuya-Cloud im Betrieb – Protokolle 3.1 bis 3.5, Assistent „Tuya-Geräte hinzufügen“ (Tuya-IoT-Zugang, devices.json oder von Hand), Suche im Heimnetz, Logikketten am Gateway, „Key neu holen“ ([Tuya](#tuya)).
- **Wichtig:** zuerst das Gateway auf **1.49.0** aktualisieren, dann dieses Plugin. GateControl ab **1.326.0**. Das Update fragt einmal nach Zustimmung für die Internet-Ziele der Tuya-Cloud (nur für „Geräte holen“ und „Key neu holen“); die Rechte für Tuya am Gateway sind optional und werden je Gateway bestätigt.
- **Farblampen in den Apps:** Widgets haben jetzt neben der Helligkeit einen Regler für den Weißton (Kelvin) und acht feste Farben – auch für Farblampen von deCONZ und zigbee2mqtt; Tuya-Lampen dazu ihre Szenen.
- Ist ein Shelly-, Tasmota- oder Tuya-Gerät nicht erreichbar, sind die Regler im Widget gesperrt.

## Neu in 1.20.0

- **Bereich umbenennen** behält den Heizplan des Raums (vorher bekam der umbenannte Bereich einen neuen, leeren Raum).
- **Feiertage wie Sonntag** je Wochenplan, Bundesland in den Einstellungen (Standard: aus dem Standort), auch im Plan am Gateway.
- **Versatz je Thermostat** (−5 bis +5 °C) im Raum unter „Bearbeiten“; zigbee2mqtt-Thermostate am Gateway mit eigener Kalibrierung bekommen ihn als Kalibrierung.
- **Boost-Temperatur** für Thermostate ohne eigenen Boost (z. B. BLU TRV) einstellbar, 20–30 °C.
- **Fensterkontakte am Gateway:** mit einem Gateway mit `radio-contacts` und der bestätigten Fähigkeit `gatecontrol/contacts/#` senkt das Gateway den Raum bei offenem Fenster auch ohne Server ([mehr](#heizung-1-20)).

## Neu in 1.19.0

- **zigbee2mqtt-Thermostate mit Boost, Fenster und Preset:** Boost über den Boost des Geräts, „Fenster offen“ vom Gerät wie ein Fensterkontakt, das Preset des Geräts auf der Raumseite – mit einem Gateway ab 1.47.0 ([Boost, Fenster und Preset](#heizung-z2m-ext)). Ohne bleibt alles wie bisher.
- Im Plan am Gateway nutzt das Gateway den Boost eines zigbee2mqtt-Thermostats, wenn zigbee2mqtt ihn anbietet; sonst weiter 30 °C.
- Der Hinweis „zigbee2mqtt ist auf dem Gateway noch nicht verfügbar“ nennt auch die Heizung. Das Update braucht keine neue Bestätigung.

## Neu in 1.18.0

- **zigbee2mqtt-Thermostate im Plan am Gateway:** Hängen alle Thermostate eines Raums am selben Gateway (zigbee2mqtt und/oder Shelly TRV / BLU TRV), läuft sein Wochenplan dort – auch ohne Server ([Plan am Gateway](#heizung-gateway)).
- Für zigbee2mqtt braucht es die Bestätigung von `zigbee2mqtt/#` am Gateway (wie für Logikketten); ohne sie bleibt alles wie bisher am Server. Sonst braucht das Update keine neue Bestätigung.

## Neu in 1.17.0

- **Shelly TRV und Shelly BLU TRV** (über ein Shelly BLU Gateway Gen3) sind Thermostate der Heizung ([Shelly und Tasmota](#shelly-tasmota)).
- **Plan am Gateway:** Hängen alle Thermostate eines Raums an einem Gateway, läuft sein Wochenplan dort – auch ohne Server ([Plan am Gateway](#heizung-gateway)).
- Das Update braucht keine neue Bestätigung am Gateway: Smart Home nutzt dafür `shellies/#`, das schon freigegeben ist.

## Neu in 1.16.0

- **Heizung in der App:** Jede Raumkarte zeigt einen **Tagesbalken** mit dem heutigen Plan.
- Bei offenem Fenster oder wenn kein Thermostat antwortet, sind Soll und Presets **gesperrt** (grau) statt ausgeblendet; der Grund steht auf der Karte.
- Gilt gerade kein Preset (Boost, von Hand), ist keines hervorgehoben – den fünften Knopf („Boost“, „Von Hand“) gibt es nicht mehr.
- Braucht GateControl 1.317.1 und eine aktuelle App. Das Update braucht keine neue Bestätigung am Gateway.

## Neu in 1.15.0

- **zigbee2mqtt in Ketten am Gateway:** Lichter, Steckdosen, Rollläden, Kontakte, Bewegung, Wasser und Fernbedienungen von zigbee2mqtt laufen in Ketten am Gateway – auch ohne Server ([zigbee2mqtt am Gateway](#logikketten-z2m)).
- Dafür bestätigt ein Admin je Gateway die optionale Fähigkeit `zigbee2mqtt/#`; Smart Home fragt beim Speichern danach. Bis dahin laufen nur diese Ketten nicht.
- Das Update braucht keine neue Bestätigung am Gateway: Shelly, Tasmota, die bisherigen Ketten und die Heizung laufen ohne Unterbrechung weiter. Es braucht GateControl 1.317.0.

## Neu in 1.14.0

- **Heizung:** Räume aus den Bereichen der Thermostate, vier Presets, Wochenpläne, Boost, „Fenster offen“, Urlaub mit Vorheizen und „Heizung abwesend“; der Plan läuft am Server ([Heizung](#heizung)).
- **deCONZ-Thermostate** sind jetzt steuerbar (Soll und Modus), nicht nur Temperaturanzeige.
- **In der App** ist jeder Raum eine Karte mit Ist, Soll in halben Grad, Presets, Boost und „Zurück zum Plan“; Admins schalten dort „Heizung abwesend“.
- Die Mitteilung zu einem offenen Fenster heißt „Fenster offen, Heizung heruntergeregelt“, wenn die Heizung den Raum heruntergeregelt hat.
- Das Update braucht keine neue Bestätigung am Gateway.

## Neu in 1.13.0

- **Batteriestand in den Apps:** Batteriegeräte zeigen in Schnellaktionen und Widgets ein Batteriesymbol mit Prozentwert, gelb ab „Batterie schwach“, rot ab 5 %; Sensoren mit Batterie erscheinen als Karte. Der Shelly H&T zeigt den letzten Wert mit seinem Alter. Auf der Seite und im Portal steht ein kleines Batteriesymbol an der Karte; deCONZ-Sensoren liefern ihren Batteriestand jetzt mit.
- **Art je Kanal** auch bei zigbee2mqtt-Geräten mit mehreren Kanälen (Licht, Steckdose, Schalter). Bei Shelly und Tasmota gab es die Art je Ausgang schon.
- **Benutzername am Gerät** für Shelly der ersten Generation und Tasmota gibt es seit 1.10.0 ([Shelly und Tasmota](#shelly-tasmota)) – das Gerätepasswort wird weiterhin nur für den einen Vorgang benutzt und nie gespeichert.
- Das Update braucht keine neue Bestätigung am Gateway.

## Neu in 1.12.0

- **Logikketten, Stufe 2:** Sonnenauf- und -untergang mit Versatz (Standort des Gateways), „seit X min“, Kontakte und Bewegung, Schritte „Andere Kette starten“ und „Mitteilung senden“ ([Stufe 2](#logikketten-stufe-2)).
- **Ketten über mehrere Gateways** – auch mit deCONZ und zigbee2mqtt – laufen am Server, gelb gekennzeichnet ([läuft am Server](#logikketten-server)).
- Das Update braucht keine neue Bestätigung am Gateway: Shelly, Tasmota und die Ketten aus 1.11 laufen ohne Unterbrechung weiter.
- **Von Hand (App):** Ketten als Schnellaktion in den Apps; für Personen aus dem Portal nur nach Freigabe ([Schnellaktion](#logikketten-app)).

## Neu in 1.11.0

- **Logikketten, Stufe 1** (Shelly und Tasmota am GateControl-Gateway): Taster, Uhrzeit, Bedingungen mit UND/ODER, Schritte der Reihe nach mit Wartezeiten, Testlauf, Protokoll, Schutz vor Schleifen. Die Liste zeigt alle Quellen auf einen Blick ([Logikketten](#logikketten-edge)).
- Beim automatischen Einrichten eines Tasmota kannst du die Tasten als Taster melden lassen (`SetOption73`).

## Neu in 1.10.0

- **Logikketten für Shelly und Tasmota:** Auslöser, Bedingungen und Aktionen wie bei deCONZ – sie laufen auf dem GateControl-Gateway ([Logikketten für Shelly und Tasmota](#logikketten-edge)).
- **Shelly H&T und andere Batteriegeräte** zeigen „schläft – letzte Meldung vor …“ statt „nicht erreichbar“, dazu einen Hinweis bei schwacher Batterie.
- **Benutzername am Gerät:** Für Shelly der ersten Generation und Tasmota stellst du einen anderen Namen als `admin` ein ([Shelly und Tasmota](#shelly-tasmota)).
- **zigbee2mqtt:** Schalter mit mehreren Kanälen, Thermostate und Firmware-Updates ([zigbee2mqtt](#zigbee2mqtt)). Dafür braucht es GateControl nach 1.258.4 und ein Gateway nach 1.34.2.
- Dialoge erscheinen jetzt im sichtbaren Bereich, auch wenn du weit unten auf der Seite bist.

## Neu in 1.9.1

- **Weniger Schreibarbeit:** Smart Home speichert Geräte nur noch, wenn sich ihr Zustand geändert hat. „Zuletzt gesehen“ eines Gateways geht auf die Minute genau. Auf einem langsamen Datenträger (NAS mit Festplatten) bleibt GateControl dadurch flüssiger.

## Neu in 1.9.0

- **Zigbee-Geräte von zigbee2mqtt** über ein GateControl-Gateway – geschaltet und zugewiesen wie die anderen Geräte ([zigbee2mqtt](#zigbee2mqtt)).
- Verschlüsselte Bluetooth-Sensoren liefern Werte, sobald ihr Schlüssel in GateControl eingetragen ist.

Zuletzt in 1.8.1: dieses Handbuch im Reiter „Handbuch“; in 1.8.0: Bluetooth-Sensoren über ein GateControl-Gateway.
