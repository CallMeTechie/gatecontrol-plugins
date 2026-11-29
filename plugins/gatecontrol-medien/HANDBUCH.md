<!-- version: 1.8.0 -->
# Medien – Handbuch

## Was das Plugin kann {#was-das-plugin-kann}

Medien bringt deine eigene Sammlung aus **Jellyfin** und den **Freigaben deiner NAS** (SMB, WebDAV) in die GateControl-Apps – auf das Handy, GateControl TV und GateControl für Windows. Du richtest die Quellen **einmal im Server** ein. Jede Person mit dem Recht „Medien“ sieht Medien danach auf jedem ihrer Geräte von selbst, mit den Quellen, die du ihr freigibst. Am Gerät wird nichts eingegeben.

- **Jellyfin**: Jede Person bekommt ihren eigenen Jellyfin-Benutzer, so bleiben Fortschritt und „Gesehen“ je Person. Die Geräte melden sich unsichtbar über Quick Connect an. In Jellyfins Geräteliste steht jedes Gerät als „GateControl · …“.
- **NAS-Freigaben**: ein Paar aus SMB (zu Hause) und WebDAV (zu Hause und unterwegs) oder eine einzelne Freigabe. Unterwegs geht nur WebDAV. Das Passwort eines Lese-Benutzers liegt verschlüsselt im Server und geht nur an berechtigte Geräte.
- **Zu Hause direkt, unterwegs durch das VPN.** Zu Hause spielen die Geräte direkt im Heimnetz. Unterwegs laufen Videos durch das VPN über den GateControl-Server und das Gateway (die Route der Quelle), nicht direkt ins Heimnetz. Das Plugin selbst liefert nur die Liste, Adressen und Zugänge.
- **„Auf TV/PC abspielen“**: Das Handy schickt Titel und Stelle an den eigenen Fernseher oder PC und bleibt Fernbedienung.

## Voraussetzungen {#voraussetzungen}

- GateControl ab 1.328.0.
- Eine **eigene Lizenz für Medien**. Sie ist nicht in GateControl Lifetime oder einem Paket enthalten.
- **Jellyfin ab 10.9** mit Quick Connect (z. B. das Synology-Paket) und/oder SMB/WebDAV-Freigaben auf der NAS.
- Ein Gateway im Heimnetz und eine **Route** für Jellyfin bzw. das WebDAV der NAS (Domain → Gateway → Ziel). Über sie erreicht der Server die Quelle (Zugriffsziel), und über sie spielen die Geräte unterwegs durch das VPN. Eine nur intern freigegebene Route genügt. Das Heimnetz selbst gibt der Server nicht in den Tunnel.
- Die GateControl-Apps in einer Version mit Medien vom Server.
- Zum **Umwandeln** (optional): ein Gateway ab 1.50.0 auf der NAS (Docker, amd64) mit eingeschalteter Funktion **„Videos umwandeln“** und das Recht „Videos umwandeln“ für Medien (siehe [Videos umwandeln](#umwandeln-nachts)).

## Einrichten {#einrichten}

### Zugriffsziele {#zugriffsziele}

Ein eigener Schritt ist nicht nötig: Wo der Server eine Quelle erreicht, wählst du nur im Quellen-Dialog (**„Wo läuft Jellyfin?“**, **„Wo liegt die NAS?“**). Mit **„Prüfen und speichern“** erlaubt Medien dem Server selbst, dieses Ziel zu erreichen (die **Server-Freigabe**). Dafür hat Medien die Berechtigung **„Zugriffsziele selbst zuweisen“**. Sie gilt nur in deiner Sitzung als Administrator, und jede Änderung steht im Aktivitätsprotokoll. Ab GateControl 1.325.0 zeigt **Einstellungen › Plugins › Medien › Einstellungen** keine Zugriffsziele mehr – es gibt nur noch diese eine Stelle. Bestehende Zuweisungen bleiben gültig, der Dialog bietet sie unter „Andere Route oder Adresse …“ an. Zuweisungen, die keine Quelle mehr nutzt (nach dem Löschen oder Ändern einer Quelle), räumt Medien selbst wieder ab – die es selbst angelegt hat, auch mitten in der Liste. Deine eigenen Adressen bleiben stehen.

- **Jellyfin-Server (HTTP)**: Port 8096. Für mehrere Jellyfin-Server je Server ein Ziel.
- **WebDAV der NAS**: zum Prüfen von Anmeldung und Ordner einer Freigabe.
- **SMB der NAS**: nur Erreichbarkeit (mit einem VPN-Peer als NAS). Der Server spricht kein SMB, die Anmeldung per SMB prüfen die Geräte.

Im Reiter Quellen steht bei jeder Quelle, **über** welche Route sie läuft, und **„Server-Freigabe: aktiv“**. Entfernst du eine Quelle, entfernt Medien ihre Server-Freigabe mit, wenn keine andere Quelle sie nutzt. Die Freigaben anderer Quellen bleiben dabei immer, wie sie sind.

### Jellyfin hinzufügen {#jellyfin}

1. In Jellyfin: **Dashboard › API-Schlüssel › „+“**, App-Name „GateControl“. Den Schlüssel kopieren.
2. In GateControl: **Einstellungen › Plugins › Medien › Quellen › Quelle hinzufügen › Jellyfin-Server**.
3. **Wo läuft Jellyfin?** Routen, die nach Jellyfin aussehen (Name oder Port 8096), stehen oben zur Wahl. Alles andere – jede Route, ein VPN-Peer oder eine schon zugewiesene Adresse – unter **„Andere Route oder Adresse …“**.
4. Den **API-Schlüssel** einfügen. Den **Namen** übernimmt Medien beim Prüfen aus Jellyfin (Servername).
5. **Prüfen und speichern**: erreichbar, Version, Schlüssel gültig, Quick Connect – das Ergebnis steht im Dialog und auf der Quelle. Ist Quick Connect aus, schaltet **„In Jellyfin einschalten“** es nach Rückfrage in der Jellyfin-Konfiguration ein. Der Schlüssel ist danach nur noch ersetzbar, nicht mehr lesbar.

Unter **„Erweitert“** stehen, vorbelegt: der Name, die **Adresse zu Hause** (aus dem Ziel der Route, z. B. `http://192.168.2.151:8096`, sonst die Adresse, die Jellyfin selbst meldet), **Unterwegs** (durch das VPN oder die Ausnahme ohne VPN, beide über die **HTTPS-Adresse für unterwegs** `https://<Domain der Route>`) und **Herunterladen für offline**.

Die DSM-Firewall muss TCP 8096 vom Gateway zulassen – auch unterwegs kommt der Verkehr über das Gateway. Die Suche im Heimnetz (UDP 7359) wird nicht gebraucht.

### NAS-Freigabe hinzufügen {#freigabe}

1. In DSM einen eigenen Benutzer nur mit **Leserecht** auf die Medien-Freigaben anlegen (z. B. „medien-lesen“, ohne DSM-Anmeldung).
2. **Quelle hinzufügen › NAS-Freigabe**: **Wo liegt die NAS?** (Route, VPN-Peer oder schon zugewiesene Adresse), **Freigabename** (z. B. `video`), **Benutzer** und **Passwort**.
3. **Prüfen und speichern.** Der Server meldet sich vor dem Speichern per WebDAV mit Benutzer und Passwort an und sucht den Ordner – das Ergebnis steht im Dialog. Schlägt die Prüfung fehl, bleibt der Dialog offen: Angaben korrigieren oder mit **„Trotzdem speichern“** übernehmen. SMB prüfen die Geräte selbst im Heimnetz. Medien legt die SMB-Adresse (`smb://<NAS>/video`) und – wenn die NAS per HTTPS erreichbar ist – die WebDAV-Adresse (`https://<NAS>:5006/video`) selbst an und erlaubt dem Server, die NAS zu erreichen.

Unter **„Erweitert“**: Name, SMB- und WebDAV-Adresse, das Zertifikat (SHA-256, zum Anheften bei selbst signierten Zertifikaten) und Unterwegs (`https://<Domain der Route>/<Freigabe>`, über das WebDAV der NAS). Bei einem VPN-Peer als NAS trägst du die Heimnetz-Adressen dort selbst ein – die VPN-Adresse des Peers ist zu Hause nicht erreichbar. Nimm IP-Adressen statt Namen wie `\\nas`. Eine reine SMB-Freigabe gibt es unterwegs nicht – unterwegs nur WebDAV über eine Route.

### Netz: zu Hause direkt, unterwegs über VPN {#netz}

- **Zu Hause** spielen die Geräte direkt im Heimnetz, nie über den Server oder den Tunnel, auch wenn das VPN an ist. Ob ein Gerät zu Hause ist, erkennt es selbst über das WLAN/LAN (nie durch den Tunnel): Es fragt den Jellyfin-Server (passende Server-ID) oder prüft das angeheftete Zertifikat der WebDAV-Freigabe. Gibt es beides nicht, prüft es, ob die Heimadresse der Quelle antwortet (z. B. SMB-Port 445 der NAS) – das reicht, damit das Gerät zu Hause nicht durch das VPN geht, ist aber nicht eindeutig: Ein fremdes Netz mit derselben Adresse antwortet auch. Solche Quellen zeigt der Reiter Quellen mit **„Heimnetz nicht eindeutig“**; eindeutig werden sie mit einer WebDAV-Adresse samt Zertifikat (SHA-256). Die Server-ID von Jellyfin merkt sich das Plugin beim Speichern; war Jellyfin da aus, holt „Prüfen“ oder der nächste Abgleich (alle 5 Minuten) sie nach. Eine beliebige 192.168.1.x-Adresse allein reicht nicht.
- **Unterwegs** gehen Medien **nur durch das VPN**. Ist es aus, schaltet die App es beim Abspielen selbst ein. Ohne VPN spielt die App unterwegs nichts ab und sagt „Unterwegs nur über VPN“.
- **Der Weg unterwegs:** Durch den Tunnel erreichen die Geräte nicht die Heimadresse (z. B. `http://192.168.1.20:8096`), denn der Server gibt das Heimnetz nicht in den Tunnel. Sie spielen über die **HTTPS-Adresse für unterwegs**: die Route der Quelle (`https://jellyfin.example.test`, bei einer NAS `https://nas.example.test/video` über WebDAV). Das Video läuft dann durch das VPN über den GateControl-Server und das Gateway zum Ziel. Das VPN löst die Domain der Route auf; eine nur intern freigegebene Route genügt. Der Dialog belegt die Adresse aus der gewählten Route vor („Erweitert › HTTPS-Adresse für unterwegs“). Bei Quellen ohne gespeicherte Adresse (vor 1.3.0 angelegt) nimmt Medien die Domain der Route, über die die Quelle läuft – neu speichern ist nicht nötig. Ohne Route (z. B. Jellyfin auf einem VPN-Peer, reine SMB-Freigabe) zeigt der Reiter Quellen „unterwegs nicht erreichbar“.
- **Ausnahme „Unterwegs ohne VPN erlauben“**: im Quellen-Dialog je Quelle oder unter Einstellungen › Netz für alle Quellen. Dann spielen die Geräte unterwegs ohne VPN über dieselbe HTTPS-Adresse – die Route muss dafür öffentlich erreichbar sein. Die Ausnahme braucht eine im Dialog gespeicherte Adresse. Eine Adresse mit `http://` nimmt der Dialog nicht an.

### Personen verknüpfen {#personen}

Reiter **Personen**:

- **Medien**: das Recht, den Bereich Medien in den Apps zu sehen. „wie Gruppen“ übernimmt es aus den Gruppen (Tabelle Gruppen darunter). Administratoren haben es ohne Einstellung.
- **Jellyfin-Benutzer**: automatisch per Name (ganzer Name oder Vorname, Groß/klein egal), sonst von Hand wählen, „bewusst ohne“ oder **„In Jellyfin anlegen“** (normaler Benutzer mit zufälligem Passwort, das niemand sieht). Bibliotheken und Altersgrenze stellst du in Jellyfin je Benutzer ein. Jellyfin-Administratoren bietet die Liste nicht an. Wer selbst Jellyfin-Admin ist, bekommt einen zweiten, normalen Benutzer.
- **Häkchen je Quelle**: wer die Quelle sieht. „Standard“ entfernt die eigene Einstellung einer Person.

Für ein Familien-TV legst du in GateControl eine Person „Wohnzimmer“ an und verknüpfst sie mit einem Jellyfin-Benutzer „familie“.

## Benutzen {#benutzen}

- In den Apps erscheint **Medien** von selbst, sobald die Person das Recht und mindestens eine Quelle hat. **Medien › Quellen** ist dort nur eine Anzeige.
- **Reiter Geräte**: alle Apps von Personen mit Medien-Recht, ob sie bei Jellyfin angemeldet sind, welche Freigabe-Passwörter sie bekommen haben und was sie über ihren Weg melden. **Abmelden** löscht das Gerät in Jellyfin und schickt ihm eine stille Mitteilung (Zugänge und Downloads löschen). Solange die Person das Recht hat, meldet es sich danach selbst neu an.
- **Passwort ersetzen**: Alle berechtigten Geräte bekommen das neue Passwort beim nächsten Kontakt.
- **Übersicht** (Seitenleiste Apps › Medien): Lizenz, Zahlen, Zustand der Quellen, Protokoll.
- **Umwandeln**: welche Videos nicht überall abspielbar sind (siehe [Videos umwandeln](#umwandeln)).
- **„Auf TV/PC abspielen“** (Einstellung unter Geräte): Das Handy bietet die eigenen GateControl-TV-Geräte und PCs mit GateControl Pro an. Der Fernseher holt das Video selbst von der NAS.

## Videos umwandeln: die Liste {#umwandeln}

Reiter **Umwandeln** (Seitenleiste Apps › Medien, nur für Administratoren): die Filme und Folgen aus Jellyfin, die nicht auf allen Geräten laufen – bewertet für ein **Android-Handy**, den **Fire TV Cube (3. Gen.)** und die **Windows-App**. Die Liste kommt aus Jellyfin (Bild, Ton, Untertitel jeder Datei). Beim ersten Öffnen sieht Medien alle Filme und Folgen durch, danach alle 30 Minuten nur Änderungen und einmal am Tag alles. **Neu prüfen** startet sofort einen vollen Durchlauf.

| Stufe | Bedeutung | Beispiele |
|---|---|---|
| **Umwandeln** | Mindestens ein Gerät spielt die Datei nicht direkt, und die NAS schafft das Umwandeln beim Abspielen nicht flüssig – es ruckelt. | H.264 mit 10 Bit (High 10), 4:2:2/4:4:4 oder 12 Bit, Dolby Vision Profil 5 |
| **Hinweis** | Jellyfin wandelt beim Abspielen um, die NAS schafft das. | HEVC 10 Bit, AV1, MPEG-2, VC-1, DivX/Xvid, WMV, AVI, Bild-Untertitel (PGS, VobSub) auf Windows |
| **Info** | Fällt nur auf. | DTS, DTS-HD, TrueHD, AC3/E-AC3 als Standard-Tonspur, interlaced |

Je Zeile stehen der **Grund**, die drei **Geräte** (✓ spielt direkt, ~ je nach Gerät, ✕ spielt nicht direkt), die **Größe** vorher und geschätzt nachher und die geschätzte **Dauer** auf der NAS. Ein Klick auf den Titel zeigt die Details mit einer Erklärung je Grund. Filter, Suche (Titel oder Ordner) und Sortierung helfen bei großen Sammlungen. Hat eine Datei mehrere Versionen und spielt eine davon überall, steht sie nicht in der Liste.

**Beim Abspielen gestockt:** Wandelt Jellyfin eine Datei der Liste gerade langsamer als in Echtzeit um, merkt sich Medien das (mit Jellyfins Grund, z. B. `VideoBitDepthNotSupported`), und die Datei rückt nach oben.

**Geschätzt, nicht gemessen:** Größe und Dauer gelten für eine NAS mit Intel J3455 (Apollo Lake) und das Ziel H.264 8 Bit per Hardware; Ton, Untertitel und Kapitel blieben unverändert. Eine 20-Minuten-Folge in 1080p50 mit 10 Bit braucht danach etwa 15–30 Minuten.

Ohne Gateway mit dem Dienst „umwandeln“ zeigt die Seite nur die Liste und sagt, was fehlt. Die Videos spielen trotzdem: Jellyfin wandelt live um, bei „Umwandeln“ mit Ruckeln.

## Videos umwandeln {#umwandeln-nachts}

Ab Medien 1.6.0 wandelt das **Gateway auf der NAS** die Videos der Liste um – in H.264 mit 8 Bit, per Intel-Grafik. Ton, Untertitel, Kapitel und Schriften werden kopiert, die Datei behält Namen und Ort. Jellyfin behält so das Video mit „gesehen“ und Fortschritt.

**Einrichten (einmal):**

1. Gateway ab 1.50.0 auf der NAS. In GateControl: **Gateways › Gateway › Funktionen › Geräte im Heimnetz › „Videos umwandeln“** einschalten, unter **„Ordner und Benutzer“** die Medienordner (z. B. `/volume2/mediathek`) und die UID/GID eines eigenen DSM-Benutzers mit Schreibrecht nur auf diese Ordner eintragen.
2. **docker-compose.yml herunterladen** und auf der NAS übernehmen (sie enthält den Dienst „umwandeln“).
3. Beim Update auf Medien 1.6.0 das neue Recht **„Videos umwandeln“** bestätigen (Einstellungen › Plugins › Medien). Ohne das Recht bleibt die Seite bei der Liste.

Fehlt etwas, steht oben auf der Seite, was zu tun ist (Gateway zu alt, Funktion aus, Dienst fehlt, Gruppe der Grafik fehlt …).

**Umwandeln:**

- **Umwandeln** bei einer Zeile merkt die Datei für die nächste Nacht vor, **„Alle über Nacht“** alle offenen Zeilen der Stufe „Umwandeln“. Mit den Kästchen wählst du mehrere aus. **⋮ › Jetzt umwandeln** startet sofort, auch tagsüber.
- **Nachts 1–6 Uhr** (Ortszeit des Servers, unter **Einstellungen** änderbar): eine Datei nach der anderen. Eine neue startet nur, wenn sie voraussichtlich vor dem Ende des Fensters fertig wird; eine laufende darf fertig werden. Die Dauer rechnet Medien mit dem gemessenen Tempo des Gateways (anfangs 3 × Echtzeit mit Grafik).
- **Reihenfolge:** „Jetzt“, dann Folgen einer Serie, die gerade jemand schaut (in Folgenreihenfolge), dann „beim Abspielen gestockt“, dann in der Reihenfolge des Vormerkens.
- **Pause beim Schauen:** Spielt Jellyfin gerade etwas ab, hält das Gateway an und macht nach der Wiedergabe weiter (abschaltbar unter Einstellungen). Fällt der Server aus, läuft es nach drei Minuten von selbst weiter.
- **Läuft gerade** zeigt Fortschritt, Tempo, Restzeit und freien Platz, mit **Pause** und **Abbrechen** (das Original bleibt unverändert).
- Nur **MKV**-Dateien in den Medienordnern des Gateways. MP4 und AVI stehen mit „kommt später“ in der Liste.

**Prüfung:** Das Gateway prüft vor dem Tausch Spuren, Dauer, Kapitel und einen kompletten Probelauf. Danach liest Jellyfin die Datei neu ein, und Medien prüft, dass Jellyfin 8 Bit und dieselbe Laufzeit sieht. **„geprüft ›“** zeigt den Vergleich Original/Neu, den Probelauf, Jellyfins Befund und wo das Original liegt.

**Papierkorb:** Das Original liegt im Ordner `.gc-papierkorb` derselben Freigabe, standardmäßig **14 Tage** (Einstellung **Papierkorb-Tage**), dann löscht das Gateway es. Die Kachel **Papierkorb** öffnet die Liste mit **Wiederherstellen** (die umgewandelte Datei wird ersetzt, Jellyfin liest neu ein, Medien wandelt sie nicht wieder von selbst um), **Jetzt löschen** und **Papierkorb leeren**. Bei Btrfs mit Schnappschüssen wird der Platz erst frei, wenn auch die Schnappschüsse ablaufen.

**Fehler:** *Zu wenig Platz* – die Datei bleibt vorgemerkt und kommt in der nächsten Nacht wieder dran. *Keine Grafik / Gruppe fehlt* – Medien hält das Umwandeln für dieses Gateway an, bis es wieder bereit meldet. *Datei geändert* – sie wird neu bewertet. Sonst ein Fehlversuch; nach **zwei** Fehlversuchen wird die Datei übersprungen (Filter **Fehler**, mit den letzten Zeilen von ffmpeg). In jedem Fehlerfall bleibt das Original unverändert.

**Am Morgen** bekommen die Administratoren eine Mitteilung „3 Videos umgewandelt · 1 Fehler“ – nur wenn in der Nacht etwas geschah (Thema „Medien: Videos umgewandelt“).

**Aus der App angefragt:** Personen können in den Apps „Umwandeln anfragen“. Die Datei bekommt in der Liste „aus der App angefragt“ (Filter **Angefragt**); vormerken entscheidest du.

**Einstellungen** (Zahnrad): Zeitfenster, Anhalten beim Schauen, Papierkorb-Tage (1–365) und Qualität (16–32, Standard 23; kleiner = besser und größer). Papierkorb-Tage und Qualität gelten für die Funktion des Gateways.

Ein Update des Gateways in der Nacht startet die laufende Umwandlung neu.

## Berechtigungen {#berechtigungen}

| Wer | Was |
|---|---|
| Administratoren | richten alles ein. Sie haben das Recht „Medien“, solange es nicht für sie ausgeschaltet ist. |
| Personen mit „Medien“ | sehen Medien in ihren Apps mit den Quellen, die für sie freigegeben sind. |
| Kinder (Familie: Kind) | sehen NAS-Freigaben nur mit der Einstellung „Kinder sehen NAS-Freigaben“. Bei Jellyfin gilt der Jugendschutz ihres Jellyfin-Benutzers. |
| Geräte | bekommen ein NAS-Passwort nur mit Gerätebindung, einer aktiven Person mit Recht auf die Freigabe. Der Jellyfin-Zugang entsteht auf dem Gerät selbst, der Server sieht ihn nie. |

Das Plugin-Recht **„Videos umwandeln“** (ab 1.6.0) erlaubt Medien, dem Gateway Dateien aus den Medienordnern zum Umwandeln zu geben – die Datei wird dabei ersetzt, das Original bleibt im Papierkorb. Der Administrator bestätigt es beim Update. Die Seite „Umwandeln“ sehen nur Administratoren.

Der Jellyfin-Schlüssel verlässt den Server nie. Das Protokoll nennt Personen, Geräte und Quellen, nie Passwörter, Schlüssel, Codes oder Jellyfin-Zugänge.

## Häufige Fragen / Fehlersuche {#fehlersuche}

- **„Der Admin muss Quick Connect in Jellyfin einschalten“**: Quellen › Jellyfin › „In Jellyfin einschalten“, oder in Jellyfin Dashboard › Allgemein › Quick Connect.
- **„Der Admin muss dich … mit Jellyfin verknüpfen“**: Reiter Personen, Jellyfin-Benutzer wählen oder anlegen.
- **Jellyfin nicht erreichbar**: Richtige Route bzw. richtiger Peer unter „Wo läuft Jellyfin?“? Gateway online? DSM-Firewall Port 8096?
- **„durch den Tunnel nicht erreichbar“** im Reiter Geräte: Stimmt die HTTPS-Adresse für unterwegs der Quelle (die Domain der Route)? Ist die Route an, das Gateway online, und lässt die DSM-Firewall das Gateway zu (8096, 5006)?
- **Ein Handy ist verloren**: in GateControl entfernen (Jellyfin ist sofort bzw. nach höchstens 5 Minuten zu). Das NAS-Passwort lässt sich von einem Gerät, das nicht mehr online kommt, nicht zurückholen: Passwort in DSM ändern und unter Quellen ersetzen.
- **Lizenz**: Ohne eigene Lizenz für Medien blenden die Apps Medien aus. Eine GateControl-Lifetime-Lizenz zählt hier nicht.

## Neu in 1.8.0

- **Eigene Filme, wenn du am Fernseher angemeldet bist:** Meldest du dich am Haushalts-Fernseher an (ab GateControl 1.330.0), zeigt Medien dort deinen Jellyfin-Benutzer – deine Bibliotheken, „Weiterschauen“ und dein Fortschritt. Der Fernseher meldet sich dafür mit einer eigenen Anmeldung bei Jellyfin an; die des Haushalts bleibt.
- **Nach dem Abmelden** (auch automatisch) ist sofort wieder „Fernseher (Haushalt)“ dran. Deine Jellyfin-Anmeldung am Fernseher wird dabei gelöscht, spätestens nach 4½ Stunden.
- **Ohne Jellyfin-Benutzer** (oder ohne das Recht „Medien“) bleibt der Fernseher beim Haushalt und sagt das kurz.
- NAS-Freigaben, „Auf TV abspielen“ und GateDrop bleiben beim Haushalt. Der Reiter „Geräte“ zeigt eine Anmeldung am Fernseher mit „(am Fernseher angemeldet)“.
- Behoben: Die Jellyfin-Anmeldung des Haushalts-Fernsehers wurde alle 5 Minuten gelöscht; „Medien zurücksetzen“ in der App schlug fehl.

## Neu in 1.7.0

- **Filme am Fernseher ohne Anmeldung:** Ab GateControl 1.329.0 gehört der Fernseher niemandem. Er sieht die Medien, die alle sehen. Für Jellyfin verknüpft der Admin auf der Seite „Personen“ die Zeile „Fernseher (Haushalt)“ mit einem Jellyfin-Benutzer (z. B. „Wohnzimmer“); danach meldet sich der Fernseher dort neu an.
- „Auf TV abspielen“ geht von jedem Handy aus; nur das Handy, das die Wiedergabe gestartet hat, steuert sie.

## Neu in 1.6.0 {#neu-1-6-0}

- **Videos umwandeln:** Das Gateway auf der NAS wandelt die Videos der Liste nachts um – vormerken, „Alle über Nacht“, „Jetzt umwandeln“, Pause beim Schauen, Prüfung in Jellyfin, Papierkorb mit Wiederherstellen (siehe [Videos umwandeln](#umwandeln-nachts)).
- **Neues Recht „Videos umwandeln“** – bitte beim Update bestätigen. Braucht GateControl ab 1.328.0 und ein Gateway ab 1.50.0.
- **Mitteilung am Morgen** an die Administratoren, wenn in der Nacht etwas umgewandelt wurde.
- **App-API:** `v1/convert/status` nennt Warteschlange, Platz, Startzeit und Fortschritt; `v1/convert/request` („Umwandeln anfragen“).

## Neu in 1.5.0 {#neu-1-5-0}

- **Reiter „Umwandeln“:** Die Liste der Videos, die nicht auf Handy, Fire TV oder Windows laufen, mit Grund, Geräten, Größe und geschätzter Dauer (siehe [Videos umwandeln](#umwandeln)). Umwandeln selbst kommt mit dem Dienst auf dem Gateway.
- **„Beim Abspielen gestockt“:** Dateien, die Jellyfin beim Abspielen zu langsam umwandelt, stehen oben.

## Neu in 1.4.1 {#neu-1-4-1}

- **„Auf TV/PC abspielen“ – Lautstärke:** Am PC lassen sich Lautstärke und Stummschaltung vom Handy aus steuern.
- **Nur PCs mit GateControl Pro als Ziel:** Der Community-Client spielt keine Medien ab und erscheint nicht mehr in der Auswahl. Bisher kam dort nach einer Weile nur „keine Antwort“.

## Neu in 1.4.0 {#neu-1-4-0}

- **NAS-Freigabe vor dem Speichern prüfen:** Wie beim Jellyfin-Dialog prüft „Prüfen und speichern“ zuerst – WebDAV-Anmeldung und Ordner – und zeigt das Ergebnis im Dialog. Bei einem Fehler bleibt der Dialog offen, mit „Trotzdem speichern“ übernimmst du die Angaben so.
- **Ungenutzte Zugriffsziele weg:** Zuweisungen, die Medien selbst angelegt hat und die keine Quelle mehr nutzt, räumt Medien jetzt auch mitten in der Liste ab; die anderen Quellen werden dabei passend umgestellt. Deine eigenen Adressen bleiben (siehe [Zugriffsziele](#zugriffsziele)).
- **„Auf TV/PC abspielen“:** Jedes Gerät erfährt seine eigene Geräte-ID gleich mit der Quellenliste, nicht erst mit der ersten Cast-Nachricht.

## Neu in 1.3.0 {#neu-1-3-0}

- **Unterwegs über die Route:** Die Geräte bekommen unterwegs auch im Modus „nur über VPN“ die HTTPS-Adresse für unterwegs und spielen damit durch den Tunnel über die Route (GateControl-Server → Gateway → Jellyfin bzw. WebDAV). Bisher versuchten sie die Heimadresse durch den Tunnel, die dort nie ankam.
- **Bestehende Quellen** ohne gespeicherte Adresse bekommen die Domain ihrer Route von selbst – neu speichern ist nicht nötig.
- **Dialog:** Das Feld „HTTPS-Adresse für unterwegs“ gilt für beide Modi und steht immer unter „Erweitert“. Der Reiter Quellen zeigt „unterwegs über VPN: https://…“ oder „unterwegs nicht erreichbar“.
- Handbuch [Netz](#netz) berichtigt: kein VPN nötig, das das Heimnetz in den Tunnel gibt, sondern eine Route; eine nur intern freigegebene genügt. Unterwegs nur WebDAV, kein SMB.

## Neu in 1.2.0 {#neu-1-2-0}

- **Eine Stelle für Quellen:** Der Dialog fragt nur noch das Nötige – **„Wo läuft Jellyfin?“**, API-Schlüssel und den Namen aus Jellyfin; bei NAS-Freigaben **„Wo liegt die NAS?“**, Freigabename, Benutzer und Passwort. Alles andere steht vorbelegt unter **„Erweitert“**.
- **Server-Freigabe automatisch:** Mit „Prüfen und speichern“ erlaubt Medien dem Server, das gewählte Ziel zu erreichen; der Dialog sagt vorher, welches. SMB- und WebDAV-Adresse entstehen aus der NAS und dem Freigabenamen.
- **Reiter Quellen:** je Quelle „über“ mit der Route und „Server-Freigabe: aktiv“. Beim Entfernen geht eine Freigabe mit, die keine andere Quelle nutzt.
- GateControl zeigt die Zugriffsziele von Medien unter Einstellungen nicht mehr (siehe [Zugriffsziele](#zugriffsziele)). Braucht GateControl ab 1.325.0.

## Neu in 1.1.0 {#neu-1-1-0}

- **Einrichtung an einer Stelle:** Jellyfin-Server und NAS-Freigaben legst du nur noch unter Medien › Quellen an. Im Dialog wählst du die Route oder den Peer, beim Speichern weist Medien das Zugriffsziel selbst zu. Der Knopf „Zugriffsziele öffnen“ ist weg (siehe [Zugriffsziele](#zugriffsziele)).
- **Adressen vorbelegt:** Die Heimnetz-Adresse kommt aus dem Ziel der Route, die HTTPS-Adresse für unterwegs aus ihrer Domain. Beides lässt sich überschreiben.
- Zugriffsziele, die du schon zugewiesen hast, bleiben gültig. Braucht GateControl ab 1.324.0.

## Neu in 1.0.1 {#neu-1-0-1}

- **Heimnetz für jede Quelle erkannt:** Bisher erkannten die Geräte das Heimnetz nur an einem Jellyfin mit bekannter Server-ID oder an einer WebDAV-Freigabe mit angeheftetem Zertifikat. Bei einer reinen SMB-Freigabe oder einem Jellyfin, der beim Speichern aus war, gingen die Geräte auch zu Hause durch das VPN. Jetzt bekommt jede Quelle eine Erkennung, notfalls „die Heimadresse antwortet“ (siehe [Netz](#netz)).
- **Reiter Quellen und Übersicht:** Zeile „Heimnetz-Erkennung“ und das Zeichen **„Heimnetz nicht eindeutig“**.

## Neu in 1.0.0 {#neu-1-0-0}

Erste Version: Jellyfin und NAS-Freigaben zentral im Server, Recht „Medien“ und Sicht je Quelle, automatische Zuordnung zu Jellyfin-Benutzern, Anmeldung der Geräte ohne Eingabe über Quick Connect, Widerruf, Netz-Regel (zu Hause direkt, unterwegs über VPN, Ausnahme mit HTTPS-Adresse), „Auf TV/PC abspielen“.
