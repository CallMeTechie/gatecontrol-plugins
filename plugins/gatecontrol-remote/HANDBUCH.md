<!-- version: 1.17.0 -->
# Fernzugriff – Handbuch

## Was das Plugin kann {#was-das-plugin-kann}

Fernzugriff ist das frühere „Remote Desktops“ von GateControl als eigenes Plugin. Du legst Geräte an – Windows-PCs, Server, einen Raspberry Pi, ein NAS – und verbindest dich mit ihnen:

- **im Browser** über RDP, VNC, SSH oder Telnet. Die Sitzung läuft auf einer Seite von GateControl in einem neuen Tab.
- **in den GateControl-Apps** (Android, Windows) mit RDP wie bisher. Die Apps merken vom Umzug nichts.

Dazu kommen Wake-on-LAN, Wartungsfenster, eine Erinnerung an das Erneuern der Zugangsdaten, Rechte je Person und Gruppe und der Verlauf aller Sitzungen.

Seit 1.10.0 gibt es den **GateControl-Schlüssel** als Anmeldeart: den SSH-Schlüssel aus Einstellungen › Fernwartung, den der Kern nie herausgibt und bei „Schlüssel wechseln“ überall selbst erneuert. **Gateways mit Fernwartung per SSH** stehen automatisch unter Geräte, und ein **Linux-Agent** trägt die Zeile des GateControl-Schlüssels auf Wunsch selbst ein (siehe [GateControl-Schlüssel](#gatecontrol-schluessel), [Gateways mit Fernwartung](#gateways) und [Wartung mit GateControl-Schlüssel](#agent-wartung)).

Seit 1.8.0 zeigt die Seite **Geräte als Karten oder Tabelle** mit Suche, Filtern und Icon-Knöpfen. **„Schlüssel automatisch einrichten“** trägt den SSH-Schlüssel von GateControl einmal mit Benutzer und Passwort auf dem Gerät ein – das Passwort wird nicht gespeichert. Für einen **Linux-Rechner mit Agent** erzeugt die Seite selbst den Code samt fertigem Befehl und zeigt live, wie sich das Gerät anmeldet; ein von Hand angelegtes Gerät lässt sich so auf den Agent umstellen. Vor dem Verbinden lassen sich **tmux-Sitzungen und Fenster beenden** (siehe [Schlüssel automatisch einrichten](#schluessel), [Linux-Gerät mit Agent](#agent-code) und [SSH im Terminal](#terminal)).

Seit 1.7.0 beginnt **„Gerät hinzufügen“ mit dem Ziel**: GateControl zeigt die Geräte im VPN, die Geräte hinter jedem Gateway und die freigegebenen Dienste zur Auswahl, prüft die Ports und wählt den Weg selbst (siehe [Gerät hinzufügen](#hinzufuegen)).

Seit 1.5.0 kann auch ein **Windows-PC seinen Bildschirm teilen** – mit „Bildschirm teilen“ in der GateControl-App für Windows, auch mit **Windows Home**. Wer hilft, sieht den Bildschirm im Browser und darf ihn nach der Bestätigung am PC mit Maus und Tastatur steuern (siehe [Windows-Bildschirm teilen](#windows-teilen)).

Seit 1.4.0 darf die helfende Person das Handy auf Wunsch auch **steuern** – tippen, wischen, schreiben, Zurück/Start/Übersicht –, wenn die Person am Handy das für diese Anfrage erlaubt. Das geht nur mit der App **von GitHub**; die App aus Google Play zeigt den Bildschirm nur (siehe [Handy steuern](#steuern)).

Seit 1.3.0 kann ein **Android-Handy seinen Bildschirm freigeben**: In der GateControl-App für Android schaltet die Person „Bildschirm freigeben“ ein, gibt den Code an die Person weiter, die helfen soll, und bestätigt am Handy. Wer hilft, sieht den Bildschirm im Browser – zunächst **nur ansehen** (siehe [Handy-Bildschirm freigeben](#handy)).

Seit 1.2.0 läuft **SSH im eigenen Terminal von GateControl** – im Browser und nativ in den Apps, mit **tmux** (die Sitzung läuft auf dem Gerät weiter, wenn die Verbindung abreißt) und geprüftem Host-Schlüssel. Sitzungen lassen sich auf Wunsch **aufzeichnen** und im Browser abspielen (siehe [SSH im Terminal](#terminal) und [Aufzeichnung](#aufzeichnung)).

Seit 1.1.0 melden sich **Windows-PCs selbst an**: Schaltet jemand in der GateControl-App für Windows „Remote Desktop erlauben“ ein, steht der PC sofort unter Fernzugriff › Geräte. Verbunden wird mit dem Code, der auf dem PC steht, und erst nach der Bestätigung am PC (siehe [Windows-PCs aus der App](#windows-pcs)).

Passwörter und SSH-Schlüssel speichert nicht das Plugin, sondern der verschlüsselte Tresor von GateControl. Das Plugin kennt nur einen Verweis darauf.

## Voraussetzungen {#voraussetzungen}

- GateControl **1.375.0** oder neuer. Damit gibt es die Seite „Rechner verbinden“ für Linux-Rechner, Dateien auf SSH-Geräten, und offene Sitzungen enden, sobald der Zugang entzogen wird. Seit 1.300.1 dunkelt GateControl auch die Kopfzeile ab, wenn ein langer Dialog die Seite verschiebt, und meldet dem Plugin den freien Platz richtig – die Dialoge passen damit genau ins Fenster.
- Für die Tastaturbelegung je Gerät und Browser-Sitzungen zu einem Windows-PC ohne hinterlegte Zugangsdaten: GateControl mit der Fernzugriff-Schnittstelle **Version 10** (gatecontrol#580). Mit einem älteren GateControl wählt die Sitzung immer die US-Belegung, und ohne Zugangsdaten kann die Anmeldung im Browser scheitern (siehe [Fehlersuche](#fehlersuche)).
- Für den GateControl-Schlüssel, die Gateways mit Fernwartung und die Wartung über den Linux-Agent: GateControl mit der Fernzugriff-Schnittstelle **Version 11** (GateControl **1.355.0** oder neuer) und in Einstellungen › Fernwartung „Fernwartung der Gateways erlauben“ und „Auch im Fernzugriff verwenden“. Für die Wartung über den Agent zusätzlich ein Linux-Agent mit Root-Helfer. Mit einem älteren GateControl fehlen diese Teile, alles andere bleibt wie bisher.
- Für „Schlüssel automatisch einrichten“, das Beenden von tmux-Sitzungen und Codes für den Linux-Agent auf der Admin-Seite: GateControl mit der Fernzugriff-Schnittstelle **Version 9** (GateControl **1.297.0** oder neuer). Mit einem älteren GateControl fehlen diese Knöpfe; „SSH-Schlüssel erzeugen“ bleibt, und den Code für den Agent erzeugst du wie bisher unter Benutzer › Gerät hinzufügen.
- Für den neuen Dialog „Gerät hinzufügen“: GateControl mit der Fernzugriff-Schnittstelle **Version 7** (GateControl **1.292.0** oder neuer). Mit einem älteren GateControl bleibt das bisherige Formular mit Reitern.
- Für Linux-Geräte: GateControl **1.289.0** oder neuer und auf dem Rechner der Agent **gatecontrol-agent** (siehe [Linux-Geräte](#linux)).
- Für „Bildschirm teilen“ am Windows-PC: GateControl **1.287.0** oder neuer und die GateControl-App für Windows (Pro) mit „Bildschirm teilen“. Maus und Tastatur so, wie sie sind (auch Tastenkombinationen, mehrere Bildschirme), bringt GateControl mit der Fernzugriff-Schnittstelle **Version 6** (GateControl 1.288.0 oder neuer); mit Version 5 geht Steuern mit Klicken, Ziehen, Scrollen und Text.
- Zum Steuern eines Handys: GateControl mit der Fernzugriff-Schnittstelle **Version 5** (GateControl 1.287.0 oder neuer) und die GateControl-App für Android **aus GitHub** mit eingeschalteter Bedienungshilfe „GateControl-Fernsteuerung“. Mit einem älteren GateControl oder der App aus Google Play geht nur Ansehen.
- Für die Bildschirm-Freigabe vom Handy: GateControl **1.286.0** oder neuer (Fernzugriff-Schnittstelle Version 4, Relais für den Bildstrom) und die GateControl-App für Android mit „Bildschirm freigeben“. Ein älteres GateControl lehnt die Anmeldung des Handys ab.
- GateControl **1.285.0** oder neuer (Fernzugriff-Schnittstelle Version 3: Terminal im Kern, tmux, Host-Schlüssel, Aufzeichnung; dazu Version 2: Anmeldung der Windows-PCs, Firewall je Sitzung, stille Signale an den PC).
- Für Aufzeichnungen: das Laufwerk `remote-recordings` aus der `docker-compose.yml` der neuen Version (GateControl und guacd). Ohne es wird nicht aufgezeichnet.
- Für Windows-PCs aus der App: die GateControl-App für Windows (Pro) mit „Remote Desktop erlauben“ und Windows **Pro, Enterprise oder Education**. Windows Home kann keinen Remote Desktop anbieten – dort gibt es „Bildschirm teilen“.
- Eine **eigene Lizenz** für Fernzugriff: Monat, Jahr oder Lifetime des Plugins. Fernzugriff ist **nicht** im GateControl-Plan und nicht in einer Server-Lifetime-Lizenz enthalten.
- Für Geräte im Heimnetz: ein Home-Gateway, das das Gerät erreicht.

## Einrichten {#einrichten}

1. Installiere Fernzugriff unter **Einstellungen › Plugins › Katalog** und trage die Lizenz unter **Einstellungen › Plugins › Fernzugriff › Lizenz** ein.
2. Hast du schon „Remote Desktops“ genutzt: Öffne **Einstellungen › Plugins › Fernzugriff** und klicke **„Daten übernehmen“** (siehe [Übernahme aus Remote Desktops](#uebernahme)).
3. Lege weitere Geräte unter **Fernzugriff › Geräte › „Gerät hinzufügen“** an (siehe [Geräte](#geraete)).
4. Vergib unter **Fernzugriff › Berechtigungen** die Rechte (siehe [Berechtigungen](#berechtigungen)).

### Übernahme aus Remote Desktops {#uebernahme}

„Daten übernehmen“ kopiert aus „Remote Desktops“:

- alle Ziele mit ihren Nummern und allen Einstellungen,
- die Zugangsdaten (sie bleiben im Tresor von GateControl),
- wer ein Ziel sehen durfte (Personen, Gruppen, alte App-Token),
- die Wartungsfenster und die letzten 20 000 Sitzungen.

Wer bisher ein RDP- oder VNC-Ziel sehen konnte, bekommt das Recht „Remote Desktops nutzen“. Wer ein SSH- oder Telnet-Ziel sah, bekommt „SSH nutzen“. Ein Ziel über ein Home-Gateway behält seinen Port auf dem Server.

**„Erneut übernehmen“** holt den Stand aus „Remote Desktops“ noch einmal. Übernommene Geräte und ihr Verlauf werden dabei ersetzt, Änderungen daran gehen verloren. Geräte, die du im Plugin angelegt hast, bleiben. Ein Recht, das du schon gesetzt hast, nimmt die Übernahme nie weg.

Die Übernahme kopiert, GateControl ändert dabei nichts an den alten Daten. Unter **Fernzugriff › Einstellungen** steht, wann zuletzt übernommen wurde.

**„Remote Desktops“ gibt es in GateControl nicht mehr** (in den Versionen nach 1.320): kein Menüpunkt, keine eigene Seite – Fernzugriff ist die einzige Stelle für RDP, SSH, VNC und Telnet. Die alten Ziele bleiben in GateControl gespeichert (auch in Sicherungen), bis du sie übernommen hast. Solange etwas nicht übernommen ist – oder sich danach geändert hat, etwa durch eine Wiederherstellung –, steht auf dem Dashboard und über den Seiten von Fernzugriff **„Alte Remote Desktops noch nicht übernommen“** mit **„Jetzt übernehmen“**. Die Apps erreichen alte Ziele erst nach der Übernahme. Ein GateControl bis 1.320 behält „Remote Desktops“ noch.

> **Hinweis:** Steht bei einem Gerät „Zugangsdaten neu eingeben“, konnte GateControl sie nicht mehr lesen, etwa nach einer Wiederherstellung auf einem anderen Server. Öffne das Gerät, gib Benutzername und Passwort neu ein und speichere.

### Gerät hinzufügen {#hinzufuegen}

„Gerät hinzufügen“ öffnet einen großen Dialog. Auf breiten Bildschirmen steht links die Liste und rechts gleich die Prüfung der Ports und der Weg zur Auswahl; dann folgt nur noch die Anmeldung. Auf schmalen Bildschirmen sind es drei Schritte:

1. **Ziel:** Du wählst aus einer Liste. „Im VPN“ stehen die VPN-Geräte mit ihrem Namen im VPN, „Hinter Gateway …“ die Geräte, die der Netzwerk-Wächter des Gateways im Heimnetz sieht (Name, Adresse, Hersteller und die offenen Ports SSH, RDP, VNC). Geräte ohne diese Ports stehen eine Zeile tiefer unter „anzeigen“. „Freigegebene Dienste“ sind L4-Routen, die nach SSH, RDP oder VNC aussehen, und „Anderes Ziel eingeben …“ nimmt einen Namen oder eine Adresse außerhalb deines Netzes. Suche und die Filter SSH, RDP, VNC helfen bei langen Listen. Grau steht, was schon ein Gerät ist oder sich selbst anmeldet (Windows-PCs mit der App, Linux-Rechner mit dem Agenten).

   **Gateways in einem Pool:** Gateways eines Failover-Pools sehen dasselbe Heimnetz. Sie stehen deshalb in *einem* Abschnitt „Heimnetz · Pool …“ mit dem Zustand „Online (2 von 2)“ bzw. „1 von 2 online“, und jedes Gerät steht nur einmal darin – dieselbe Adresse im selben Subnetz ist ein Gerät; die Ports aller Gateways werden zusammengeführt. Ein Gerät daraus läuft über den Pool: fällt ein Gateway aus, übernimmt das andere. Prüfen und Wecken gehen über ein Gateway des Pools, das gerade online ist. Gateways ohne Pool haben weiter ihren eigenen Abschnitt „Hinter Gateway …“.
2. **Verbindung:** Protokoll und Port stehen schon da. GateControl prüft beim Öffnen die Ports 22, 3389, 5900 und 23 dieses einen Geräts – über das Gateway oder vom Server aus – und zeigt den Weg als eine Zeile: **im VPN**, **über Gateway „…“** oder **übers Internet**. Was früher „Zugriff“ hieß, liegt unter „Erweitert“.
3. **Anmeldung:** Benutzername und Passwort, bei SSH als Vorgabe ein Schlüssel von GateControl (den öffentlichen Teil kopierst du einmal in `~/.ssh/authorized_keys`). „Auch im Browser verbinden“ ist bei neuen Geräten an.

Ganz oben in der Liste stehen **„Linux-Gerät mit Agent“** (siehe [Linux-Gerät mit Agent](#agent-code)) und **„Windows-PC oder Android-Handy“** – die kommen von selbst über die App.

Danach siehst du, was mit Vorgaben eingerichtet wurde. Sehen darf das Gerät zuerst nur, wer Admin ist – „Personen freigeben“ ändert das. Hat das Gerät noch ein zweites Protokoll offen, bietet GateControl „Auch per VNC anlegen?“ (bzw. SSH, RDP) mit allem vorausgefüllt an; ein Gerät hat ein Protokoll.

**Wenn es nicht glatt läuft:**

| Zustand | Was GateControl zeigt |
|---|---|
| Nicht erreichbar | Kein Port antwortet. Ist die MAC beim Wächter bekannt, kannst du das Gerät wecken. „Trotzdem anlegen“ geht, etwa für einen PC, der nur bei Bedarf läuft. |
| Port zu | Das gewählte Protokoll antwortet nicht, andere schon – mit „VNC nehmen“, „Anderen Port eingeben“ oder „Trotzdem anlegen“. |
| Gateway offline | Protokoll und Port stammen vom letzten Scan. Anlegen geht jetzt, prüfen erst, wenn das Gateway zurück ist. Steht das Gateway in einem Pool, nimmt GateControl den Pool. |
| Doppelt bekannt | Ein Gerät mit VPN-Client, das auch im Heimnetz steht. GateControl schlägt das VPN vor und fragt nur in diesem Fall. |
| Meldet sich selbst an | Windows-PCs mit der App und Linux-Rechner mit dem Agenten halten Adresse, Port und Firewall selbst aktuell – „Zum Gerät“ öffnet das vorhandene Gerät. |
| Extern, Port offen | Der Server erreicht das Ziel. Gespeichert wird es wie „Beide“: Der Browser geht über den Server, die Apps verbinden sich direkt. |
| Extern, kein Port | Der Hinweis, was fehlt: am einfachsten die GateControl-App auf dem PC, sonst ein Gateway in dem Netz oder eine Port-Freigabe am Router. |

**Der Weg:** Eine VPN-Adresse geht direkt. Eine Adresse im Heimnetz eines Gateways geht über das Gateway – den Port auf dem Server wählt GateControl selbst (40000–40999, nur im VPN erreichbar). Alles andere geht vom Server aus.

**Bearbeiten** öffnet denselben großen Dialog: links die Abschnitte („Ziel & Weg“, „Anmeldung“, bei SSH „Agent“ und „Terminal & tmux“, „Wer darf es nutzen“, „Wecken & Wartung“, „Anzeige & Leistung“, „Browser & Aufzeichnung“, „Notizen & Schlagwörter“) mit einer kurzen Zusammenfassung, rechts der gewählte Abschnitt. Ein Fehler beim Speichern färbt seinen Abschnitt rot und springt dorthin. „Anmeldung“ zeigt, ob die letzte Anmeldung fehlgeschlagen ist, die Wahl Passwort / Schlüssel von GateControl / eigener Schlüssel und – bei SSH – „Schlüssel automatisch einrichten“ bzw. den eingerichteten Schlüssel mit Fingerabdruck, Pfad, Herkunft und „Schlüssel entfernen“. „Ziel ändern“ (unter „Ziel & Weg“) öffnet Schritt 1 und 2. Übernommene Geräte behalten ihre Daten, auch den Port auf dem Server. Liegt die Adresse eines Geräts unter „Nur VPN“ im Heimnetz eines Gateways, schlägt GateControl „Über das Gateway verbinden“ vor – vorher lief so ein Gerät ins Leere.

### Geräte {#geraete}

**Die Liste:** Oben stehen die Kennzahlen (Geräte, online, offline, Anmeldung fehlgeschlagen, aktive Sitzungen, wartende Agent-Codes). Darunter die Suche (Name, Adresse, Besitzer, Schlagwort), die Protokoll-Chips, „Status, Weg, Anmeldung“ als Klappmenü (gesetzte Filter erscheinen als Chips mit ×; „Probleme“ heißt offline, Anmeldung fehlgeschlagen, Gateway-Port fehlt, Zugangsdaten unlesbar oder fällig), die Sortierung und der Umschalter **Karten | Tabelle**. Die Wahl merkt sich der Browser; ohne Wahl gibt es bis 12 Geräte Karten, ab 13 die Tabelle. In der Tabelle sortiert jeder Spaltenkopf.

- **Weg** je Gerät: über Gateway „…“ (Haus), im VPN bzw. App (Schild), Agent (Chip), Internet (Globus), Netz des Servers.
- **Anmeldung:** Passwort, Schlüssel (von GateControl), eigener Schlüssel, Agent-Schlüssel, Code + Bestätigung bzw. ohne Code – und rot **„Anmeldung fehlgeschlagen“**, wenn das Terminal zuletzt abgewiesen wurde. Die Karte bietet dann gleich „Schlüssel automatisch einrichten“ an.
- **Aktionen** sind Icon-Knöpfe mit Hinweis beim Zeigen oder mit der Tastatur: Verbinden (als einziger mit Text), Schlüssel, Prüfen bzw. „Ohne Code“ sperren/erlauben, Aufwecken, Bearbeiten, Aus-/Einschalten, Löschen (rot, immer mit Rückfrage). Seltenes steht im Menü **⋮**: tmux-Sitzungen, Mit Agent verbinden, Host-Schlüssel zurücksetzen, Verlauf, Duplizieren, Zugangsdaten erneuert, Auf Terminal umstellen.
- **Handy:** Unter etwa 700 px Breite wird daraus eine kompakte Liste mit rundem Verbinden-Knopf und ⋮; das Menü öffnet ein Blatt von unten mit allen Aktionen als Text.
- **Platzhalter:** Ein Agent-Code, der noch nicht eingelöst ist, steht als gestrichelte Karte „wartet“ in der Liste – mit „Befehl zeigen“ und „Entfernen“. Abgelaufen wird sie grau („Neuer Code“), nach 24 Stunden verschwindet sie.

Mit einem GateControl ohne Fernzugriff-Schnittstelle Version 7 (und für Geräte, die sich selbst anmelden) hat ein Gerät diese Reiter:

| Reiter | Was du einstellst |
|---|---|
| Verbindung | Host, Port, Zugriff, Schlagwörter, Beschreibung, ob es regelmäßig geprüft wird |
| Anmeldung | Benutzername, Passwort, SSH-Schlüssel, Domäne und was die Apps bekommen |
| Anzeige, Ressourcen, Leistung, Sitzung | wie bei Remote Desktops (nur RDP, Anzeige auch VNC) |
| Wecken & Wartung | Wake-on-LAN mit MAC-Adresse, Wartungsfenster, Erinnerung an neue Zugangsdaten |
| Browser | ob man sich im Browser verbinden darf, Zwischenablage, Ton |
| Terminal (nur SSH) | Terminal von GateControl oder Guacamole, tmux, Host-Schlüssel, SSH-Schlüssel erzeugen |
| Aufzeichnung | aus, wählbar oder immer |

**Zugriff:**

- **Nur VPN (intern):** Host ist die VPN-Adresse oder der Name des Rechners.
- **Öffentlicher Port-Forward:** Der Browser verbindet sich über den externen Hostnamen und Port.
- **Beide:** Die Apps nehmen den externen Weg, der Browser den internen.
- **Über ein Home-Gateway:** Host ist die Adresse im Heimnetz, dazu wählst du das Gateway oder einen Gateway-Pool. GateControl öffnet auf dem Server einen Port, den das Gateway ins Heimnetz weitergibt. Ist der Port belegt, nimm eine andere Zahl.

**Wartungsfenster:** eine Zeile je Fenster, zum Beispiel `Mo-Fr 22:00-06:00` oder `Sa 08:00-12:00`. Tage: Mo Di Mi Do Fr Sa So. Es gilt die Uhrzeit des Servers. In dieser Zeit verbindet sich niemand, auch nicht aus den Apps.

Bei Zugangsdaten bleiben leere Felder, wie sie sind. Mit „Gespeicherte Zugangsdaten löschen“ entfernst du alle.

### Windows-PCs aus der App {#windows-pcs}

Schaltet jemand in der GateControl-App für Windows **„Remote Desktop erlauben“** ein, meldet die App den PC an. Er steht dann sofort unter **Fernzugriff › Geräte** mit dem Hinweis „Angemeldet von der App“, dem Besitzer und der angemeldeten Person am PC.

- **Wer ihn sieht:** zuerst nur der Besitzer und die Administratoren. Der Besitzer kann in der App weitere Personen und Gruppen freigeben.
- **Nur mit Code (Standard):** Der PC zeigt einen Code aus 9 Ziffern (z. B. 482-913-075). Wer helfen will, öffnet im Portal den Tab Fernzugriff, tippt **„Code eingeben“** und wählt „Ansehen und steuern“ oder „Nur ansehen“. Am PC erscheint die Frage mit Name und Bild der Person. Erst wenn sie dort jemand erlaubt, öffnet sich die Sitzung. Ohne Antwort ist nach 30 Sekunden Schluss. Ein Code gilt einmal und höchstens 10 Minuten. Nach jeder Sitzung zeigt der PC einen neuen.
- **Ohne Code für Berechtigte:** Ein zweiter Schalter in der App. Dann verbinden sich Personen mit dem Recht „Remote Desktops nutzen“ und Zugriff auf den PC direkt, ohne Code und ohne Frage. Als Administrator kannst du das je PC mit **„„Ohne Code“ sperren“** verbieten.
- **Firewall je Sitzung:** Zwischen den Sitzungen ist Port 3389 am PC zu. Für eine Sitzung öffnet die App ihn nur für genau einen Gegenüber – im Browser für GateControl selbst, in einer App für das Gerät des Helfers – und schließt ihn mit dem Ende der Sitzung, spätestens nach 8 Stunden.
- **Schalter aus:** Der PC bleibt als „Abgemeldet“ in der Liste, der Verlauf bleibt. Offene Sitzungen enden, der Code verfällt.
- **Raten:** Nach 5 falschen Codes in 10 Minuten muss eine Person 15 Minuten warten. Für den ganzen Server gelten 30 Versuche je Stunde. Nach 10 falschen Codes auf einen PC verfällt dessen Code.

### Windows-Bildschirm teilen {#windows-teilen}

In der GateControl-App für Windows steht unter **Einstellungen › Sicherheit** neben „Remote Desktop erlauben“ der Schalter **„Bildschirm teilen“** – für Hilfe: Beide sehen dasselbe, niemand wird abgemeldet. Das geht mit jeder Windows-Ausgabe, auch **Windows Home**.

- **Helfen:** Im Portal den Tab Fernzugriff öffnen, **„Code eingeben“** tippen, den Code vom PC eintragen und „Ansehen und steuern“ oder „Nur ansehen“ wählen. Bietet der PC auch Remote Desktop an, wählst du die **Verbindung** („Bildschirm teilen“ oder „Remote Desktop“). Am PC erscheint die Frage mit deinem Namen; dort wählt die Person „Ablehnen“, „Nur ansehen“ oder „Ansehen und steuern“. Ohne Antwort ist nach 30 Sekunden Schluss.
- **Während der Freigabe** steht oben auf dem Bildschirm des PCs eine rote Leiste „… sieht deinen Bildschirm“ bzw. „… steuert deinen Bildschirm“ mit **„Beenden“** (beim Steuern auch **„Nur ansehen“**). Beenden trennt sofort, gedrückte Tasten werden losgelassen. Danach zeigt der PC einen neuen Code.
- **Steuern:** Maus und Tastatur gehen so an den PC, wie du sie benutzt – auch Tastenkombinationen. Was dein eigener Browser oder dein System abfängt (z. B. Alt+Tab), kommt nicht an. Einfügen schreibt Text. Hat der PC mehrere Bildschirme, wählst du oben in der Leiste, welchen du siehst.
- **Was nicht geht:** Die Windows-Abfrage für Administratorrechte (UAC), der Sperr- und Anmeldebildschirm und Strg+Alt+Entf lassen sich nicht fernbedienen – das kann nur die Person am PC. Solange so etwas offen ist, steht das Bild still und ein Hinweis erscheint.
- **Ohne Code für Berechtigte** spart beim Bildschirm nur den Code: **die Frage am PC bleibt immer.**
- **Über den Server:** Bild und Eingaben laufen über deinen GateControl-Server wie beim Handy. Er reicht sie nur weiter, speichert nichts und schreibt keine Eingabe ins Protokoll – es ist aber keine Ende-zu-Ende-Verschlüsselung.
- Für das Teilen braucht der PC kein offenes Port und keine VPN-Adresse; Remote Desktop braucht sie weiter.

### Schlüssel automatisch einrichten {#schluessel}

Statt den öffentlichen Schlüssel selbst nach `~/.ssh/authorized_keys` zu kopieren, meldet sich GateControl **einmal mit Benutzer und Passwort** am Gerät an, trägt seinen eigenen Schlüssel ein, testet ihn und stellt das Gerät auf „Anmeldung mit Schlüssel“ um. Nur Administratoren, nur bei SSH-Geräten, die du selbst angelegt hast.

1. Auf der Karte (nach „Anmeldung fehlgeschlagen“), im Menü ⋮ oder unter Bearbeiten › Anmeldung **„Schlüssel automatisch einrichten“** wählen.
2. Benutzer und Passwort eingeben und wählen, für welches Konto der Schlüssel gilt: **dieses Konto** (Vorgabe) oder **root über sudo** – dann muss das Konto sudo dürfen, und das Terminal meldet sich danach als root an (nur wenn `PermitRootLogin` Schlüssel zulässt, Debian-Vorgabe `prohibit-password`).
3. Ist noch kein Host-Schlüssel angeheftet, hält der Ablauf an und zeigt den Fingerabdruck – **bevor** das Passwort gesendet wird. Vergleiche ihn auf dem Gerät mit `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` und bestätige.
4. GateControl trägt die Zeile ein (Ordner 700, Datei 600), meldet sich neu nur mit dem Schlüssel an und zeigt Konto, Fingerabdruck, Pfad und Herkunft.

- **Das Passwort wird nicht gespeichert** – nicht im Tresor, nicht im Plugin, nicht im Protokoll. Unter „Erweitert“ (Vorgabe an) wird zusätzlich ein gespeichertes Passwort im Tresor gelöscht; ein liegengebliebenes falsches Passwort würde sonst vor dem Schlüssel probiert.
- **Nur von GateControl aus gültig** (Vorgabe, abschaltbar unter „Erweitert“): Die Zeile bekommt `from="…"` mit der Adresse, die das Gerät sieht (im VPN die des Servers, über ein Gateway dessen Heimnetz-Adresse, bei einem Pool alle), und `no-agent-forwarding,no-X11-forwarding,no-port-forwarding`. Fremde Zeilen bleiben unberührt; erkannt wird die eigene am Kommentar `gatecontrol:dev-<Nummer>`.
- **Ein vorhandener Schlüssel von GateControl** wird weiterverwendet. Einen von Hand eingefügten eigenen Schlüssel ersetzt nur das Häkchen unter „Erweitert“.
- **Höchstens 5 Versuche in 10 Minuten** je Gerät – das schützt vor einer Sperre durch fail2ban.
- **Schlüssel entfernen** (Bearbeiten › Anmeldung): GateControl meldet sich ein letztes Mal mit dem Schlüssel an, löscht nur seine Zeile und dann den Schlüssel im Tresor. Ist das Gerät nicht erreichbar, bleibt die Zeile dort stehen – die Meldung sagt es.
- Passwort-Anmeldung am Gerät danach selbst abschalten (`PasswordAuthentication no` in `/etc/ssh/sshd_config`) – GateControl ändert die sshd-Konfiguration nicht.

| Meldung | Was zu tun ist |
|---|---|
| Anmeldung abgelehnt | Benutzer oder Passwort stimmen nicht; am Gerät wurde nichts geändert. Passwort erneut eingeben. |
| Gerät erlaubt keine Anmeldung mit Passwort | Es nimmt nur Schlüssel. Die Zeile selbst eintragen (der Dialog zeigt sie zum Kopieren, „Eingetragen, Anmeldung testen“ prüft sie) oder den Linux-Agent nehmen. |
| sudo verlangt ein anderes Passwort / Konto darf sudo nicht | Das sudo-Passwort eingeben (wird ebenfalls nicht gespeichert) oder „Stattdessen für … einrichten“ (das Anmeldekonto selbst). |
| Keine Unix-Shell | Etwa Windows-OpenSSH: Zeile selbst eintragen, für Administratoren in `C:\ProgramData\ssh\administrators_authorized_keys`. |
| Datei nicht beschreibbar | Nur lesbares Dateisystem oder `chattr +i`. |
| Schlüssel wird nicht angenommen | Anderes `AuthorizedKeysFile`, `PubkeyAuthentication no` oder Rechte. GateControl nimmt seine Zeile wieder heraus. |
| Host-Schlüssel hat sich geändert | Gesperrt, kein Passwort gesendet. Erst „Host-Schlüssel zurücksetzen“, wenn die Änderung geplant war. |

### GateControl-Schlüssel {#gatecontrol-schluessel}

Der **GateControl-Schlüssel** ist der SSH-Schlüssel aus **Einstellungen › Fernwartung** („GateControl-SSH-Schlüssel“). Mit Version 11 von GateControl ist er eine Anmeldeart für jedes SSH-Gerät im Fernzugriff. Der private Teil bleibt im Kern: Das Plugin speichert nur den Verweis „GateControl-Schlüssel“, GateControl setzt den Schlüssel erst beim Verbindungsaufbau im Terminal ein.

- **Wählen** (Bearbeiten › Anmeldung, nur Administratoren): „GateControl-Schlüssel“ steht an erster Stelle. **Automatisch eintragen** meldet sich einmal mit Benutzer und Passwort an (Host-Schlüssel zuerst, Passwort wird nicht gespeichert) und schreibt die Zeile `from="…",no-agent-forwarding,no-X11-forwarding,no-port-forwarding,no-user-rc ssh-ed25519 … gatecontrol:dev-<Nummer>`. **Zeile selbst eintragen** zeigt die Zeile zum Kopieren; danach prüft „Eingetragen, Anmeldung testen“ sie. Neue SSH-Geräte aus „Gerät hinzufügen“ bekommen ihn als Vorgabe.
- **Gerätschlüssel:** Der bisherige „Schlüssel von GateControl“ heißt jetzt **Gerätschlüssel** – ein eigener Schlüssel nur für dieses Gerät. Er bleibt wählbar. Ein Gerät damit stellst du mit **„Auf GateControl-Schlüssel umstellen“** um: GateControl meldet sich mit dem Gerätschlüssel an und ersetzt dessen Zeile, ohne Passwort.
- **Verbinden:** nur im Terminal von GateControl, nur mit angeheftetem Host-Schlüssel (kein „beim ersten Mal vertrauen“) und nur, solange das Gerät dieselbe Adresse hat wie beim Eintragen. Wer das Gerät nutzen darf, regeln wie bisher seine Rechte.
- **Vor jeder Sitzung bestätigen** (Häkchen unter Anmeldung, Vorgabe aus): Die Seite fragt vor jeder Sitzung noch einmal nach, etwa bei einem Server mit sudo-Konto. Apps können das nicht und verbinden zu so einem Gerät nicht.
- **Schlüssel wechseln** in den Einstellungen: GateControl meldet sich mit dem alten Schlüssel an und trägt den neuen ein. Bis dahin steht das Gerät mit „neuer Schlüssel fehlt“ oder „wartet (offline)“ in der Liste – mit **„Erneut versuchen“** oder **„Mit Passwort eintragen …“**, wenn das Gerät den alten nicht mehr annimmt.
- **Schlüssel entfernen** oder Gerät löschen: GateControl nimmt seine Zeile mit dem Schlüssel heraus. Ist das Gerät nicht erreichbar, steht sie in den Einstellungen als „Zeile noch vorhanden“.

### Gateways mit Fernwartung {#gateways}

Jedes Gateway, bei dem **„Fernwartung per SSH“** an ist, steht automatisch unter Geräte – mit dem Abzeichen „Fernwartung“, ohne Adresse und ohne Zugangsdaten. Beim ersten Start von 1.10.0 übernimmt das Plugin die vorhandenen und meldet „n Gateways übernommen“; danach gleicht es beim Start, alle 5 Minuten und bei jeder Änderung in GateControl ab.

- **„Terminal öffnen …“** öffnet das Terminal des Kerns mit allen seinen Regeln: zuerst die Bestätigung (Passkey, sonst 2FA-Code, sonst Passwort), angehefteter Host-Schlüssel, eine Sitzung je Gateway und Person, Aufzeichnung und Aktivitätslog mit Meldung an die Administratoren. Nur im Browser.
- **Docker/Synology** stehen mit „Einrichtung offen“ da, bis die Zeile eingetragen ist – das geht in GateControl unter Gateways › Fernwartung per SSH › „Einrichten …“.
- **Ausschalten, Gateway löschen oder deaktivieren, Fernwartung verbieten oder Schlüssel widerrufen:** Das Gerät verschwindet hier von selbst (Notizen gehen dabei verloren, der Verlauf bleibt in GateControl).
- **Wer darf es nutzen:** standardmäßig nur Administratoren. Personen oder Gruppen lassen sich nur freigeben, wenn in den Einstellungen „Gateways im Fernzugriff freigeben“ an ist. Freigegebene sehen das Gateway dann im Portal (nur Browser, nie in den Apps). In der Berechtigungsmatrix erscheinen Gateways nicht.

### Linux-Gerät mit Agent {#agent-code}

Mit GateControl ab Fernzugriff-Schnittstelle Version 9 erzeugst du den Code für den Agent direkt hier:

1. **Gerät hinzufügen › „Linux-Gerät mit Agent“ › Weiter.**
2. Links Name, **Besitzer** (Vorgabe: du selbst; sonst eine Person mit dem Recht „Eigene Geräte freigeben“ – sie sieht das Gerät dann im Portal), SSH mit Konto (nicht root), tmux, „tmux installieren, falls es fehlt“, Desktop und **wer verbinden darf** wählen. Vorgabe ist **„Ohne Code für Berechtigte“** – an einem Server ohne Bildschirm bestätigt sonst niemand; beim Gerät einer anderen Person mit Desktop „Nur mit Code“.
3. **„Code erzeugen“**: rechts stehen der Code (10 Minuten, einmal), der fertige Befehl zum Kopieren und der **Live-Status** in vier Schritten – Code erzeugt, eingelöst, VPN verbunden, im Fernzugriff angemeldet. Jede Änderung links baut den Befehl neu, der Code bleibt. „Neuer Code“ macht den alten ungültig. Du kannst den Dialog schließen; der Code bleibt als Platzhalter in der Liste.

**Zeigt dir der Rechner selbst einen Code** (Einrichtungsseite oder Konsole des Agents)? Dann fülle hier nichts aus: „Code eingeben“ öffnet die Seite **Rechner verbinden** von GateControl. Dort gibst du den Code ein, siehst, was der Rechner über sich meldet, und bestätigst.

Mit GateControl ab der Fernzugriff-Schnittstelle Version 12 ist es **eine Zeile**. Füge sie auf dem Linux-Gerät ein, als root oder mit einem Konto, das sudo darf:

```
wget -qO- https://gate.example.org/agent.sh | GC_CODE=4C2E-8A17-D3F0-5B96 sh -s -- --name nas-keller --open
```

- **Was sie macht:** Sie prüft das System, lädt den Agent und vergleicht seine Prüfsumme, installiert Fehlendes (SSH, nftables, tmux), löst den Code ein und gibt SSH frei. Vorgabe ist ein eigenes Konto **gcwartung**, ohne Passwort und ohne Administratorrechte. „Vorhandenes Konto“ nimmt ein anderes, nie root. Die normale Internetverbindung bleibt.
- **SSH:** Lief auf dem Gerät bisher kein SSH, geht es danach nur mit Schlüsseln an, nicht mit Passwort (`/etc/ssh/sshd_config.d/01-gatecontrol.conf`). Lassen die vorhandenen Einstellungen doch Passwörter zu, bleibt SSH aus und die Zeile sagt, was zu ändern ist. Scheitert die Anmeldung, geht SSH wieder aus.
- **Systeme:** Debian ab 12, Ubuntu ab 22.04, Raspberry Pi OS ab 12, CachyOS und Arch, Fedora ohne Zusage. Der Kernel braucht WireGuard.
- **Noch einmal ausführen** schadet nicht. Mit einem benutzten oder falschen Code endet sie mit einem Fehler und ändert nichts an Anmeldung und Freigaben. Mit einem neuen Code meldet sie das Gerät neu an (den alten Eintrag löschst du dann).
- **Der Code** gilt einmal und 10 Minuten. Andere Konten des Geräts können ihn nicht mitlesen. Er steht danach nur im Verlauf der Eingaben. Wer das nicht möchte, lässt `GC_CODE=…` weg, dann fragt die Zeile danach.
- **Kein wget?** Der Dialog zeigt dieselbe Zeile mit curl.

„Schritte einzeln ausführen“ und ältere Versionen von GateControl zeigen den ausführlichen Weg (den Agent vorher [installieren](#linux)):

```
printf '%s\n' 4C2E-8A17-D3F0-5B96 | sudo gatecontrol-agent enroll https://gate.example.org --code-stdin --name nas-keller && \
sleep 3 && \
sudo gatecontrol-agent share ssh --as kim --tmux --install-tmux && \
sudo gatecontrol-agent share open
```

Die Server-Adresse kommt aus `GC_BASE_URL` von GateControl. Hängt es: Nach 2 Minuten ohne VPN fragt der Status nach `gatecontrol-agent.service` und dem UDP-Port; steht das VPN, aber fehlt die Freigabe, nennt er den Befehl `share ssh`.

**Mit Agent verbinden** (Bearbeiten › Agent oder Menü ⋮ eines SSH-Geräts): stellt ein **von Hand angelegtes Gerät** auf den Agent um. Es bleibt **ein** Gerät – gleiche Nummer, Name, Rechte, Verlauf, tmux-Name. Erst wenn sich der Agent anmeldet, wechseln Weg (eigenes VPN des Agents) und Anmeldung (Schlüssel des Agents); bis dahin geht der alte Weg. Das Passwort im Tresor und der Port über das Gateway werden entfernt, die alte Einstellung bleibt im Gerät gespeichert. Meldet der Agent **einen anderen Host-Schlüssel** als den angehefteten (neu installiert, falscher Rechner), wird nicht automatisch zusammengeführt: beide Geräte bleiben, bis du **„Als eigenes Gerät behalten“** oder **„Trotzdem zusammenführen“** wählst.

### Linux-Geräte {#linux}

Ein Linux-Rechner – mit oder ohne Desktop (Debian, Ubuntu, Raspberry Pi OS, CachyOS) – meldet sich über den Dienst **gatecontrol-agent** an (eigenes Paket, Repository `gatecontrol-linux-agent`). Im Portal steht im Tab Fernzugriff unter **„Linux-Gerät einrichten“** dieselbe Anleitung.

**Am einfachsten mit einer Zeile** am Linux-Rechner, mit der Adresse deines GateControl:

```
wget -qO- https://gate.example.org/agent.sh | sh
```

Sie installiert alles und zeigt einen Code und einen QR-Code. Ein Administrator bestätigt ihn in GateControl. Auf einem Rechner, der schon verbunden ist, aktualisiert dieselbe Zeile nur den Agent ([Aktualisieren](#agent-update)).

**Von Hand, in einzelnen Schritten:**

1. Paket installieren – die neueste Version von der Seite [Releases](https://github.com/CallMeTechie/gatecontrol-linux-agent/releases) (dort auch ältere Versionen und `SHA256SUMS`):
   - Debian, Ubuntu, Raspberry Pi OS: `curl -LO https://github.com/CallMeTechie/gatecontrol-linux-agent/releases/latest/download/gatecontrol-agent_amd64.deb && sudo apt install ./gatecontrol-agent_amd64.deb` – statt `amd64` je nach Rechner `arm64` oder `armhf` (`dpkg --print-architecture` nennt sie).
   - CachyOS, Arch: `curl -LO https://github.com/CallMeTechie/gatecontrol-linux-agent/releases/latest/download/gatecontrol-agent_x86_64.pkg.tar.zst && sudo pacman -U gatecontrol-agent_x86_64.pkg.tar.zst` (ARM: `aarch64`).
   - Fedora, openSUSE (ohne Zusage): `curl -LO https://github.com/CallMeTechie/gatecontrol-linux-agent/releases/latest/download/gatecontrol-agent_x86_64.rpm && sudo dnf install ./gatecontrol-agent_x86_64.rpm`.
2. Einen Code erzeugen – als Administrator unter **Fernzugriff › Geräte › Gerät hinzufügen › „Linux-Gerät mit Agent“** (GateControl mit Version 9, siehe [Linux-Gerät mit Agent](#agent-code)), sonst unter **Meine Geräte › Gerät hinzufügen** bzw. **Benutzer › Gerät hinzufügen** („App auf einem Gerät“, Rechte „Alles für die App“, VPN-Peer „Neuer Peer (automatisch)“) – und anmelden: `echo <code> | sudo gatecontrol-agent enroll https://<server> --code-stdin`. Der Agent baut WireGuard nur für das VPN-Netz auf (keine Standardroute, kein DNS).
3. Freigeben: `sudo gatecontrol-agent share ssh --as <konto> --tmux` und – mit Desktop – `sudo gatecontrol-agent share desktop`. `sudo gatecontrol-agent code` zeigt den Code für die helfende Person, `sudo gatecontrol-agent status` den Zustand.

- **SSH:** GateControl erzeugt für jedes Linux-Gerät einen eigenen Schlüssel im Tresor; der Agent trägt den öffentlichen Teil in `authorized_keys` des Kontos ein, gültig nur vom Server aus. Der **Host-Schlüssel** des Rechners wird bei der Anmeldung angeheftet – schon die erste Verbindung wird geprüft. Ist tmux da, läuft die Sitzung in tmux weiter, wenn die Verbindung abreißt.
- **Desktop:** erkannt werden KRdp (KDE), GNOME Remote Desktop, wayvnc (Raspberry Pi OS), xrdp und x11vnc. Den Port öffnet der Agent je Sitzung für genau eine Adresse.
- **Standard „nur mit Code“ und Bestätigung am Gerät:** Der Code allein verbindet nicht. Jede Anfrage wartet 30 Sekunden am Gerät: `sudo gatecontrol-agent requests` zeigt sie, `sudo gatecontrol-agent allow <id>` erlaubt, `deny <id>` lehnt ab. Das Portal zeigt der helfenden Person den passenden Befehl mit der Nummer der Anfrage. „Ohne Code für Berechtigte“: `sudo gatecontrol-agent share open`.
- **Geräte ohne Bildschirm, an denen niemand sitzt:** Mit `sudo gatecontrol-agent confirm code` genügt der Code – wer ihn hat, verbindet sich ohne Rückfrage. Das ist eine bewusste Einstellung (die CLI warnt); zurück mit `confirm ask`.
- **Helfen:** Im Portal **„Code eingeben“**, bei einem Gerät mit SSH und Desktop die **Verbindung** wählen (SSH oder Desktop).
- Unter Geräte (Admin) steht ein Linux-Gerät mit „Linux“, dem Konto, tmux, dem Desktop und dem angehefteten Host-Schlüssel.

### Agent aktualisieren {#agent-update}

Unter **Fernzugriff › Geräte** steht bei jedem Linux-Gerät die Version des Agents. Gibt es eine neue, erscheint **„Update verfügbar“** mit **„Aktualisieren“**. Das Fenster zeigt, wie weit der Rechner ist; du kannst es schließen. Anmeldung und Freigaben bleiben, eine offene Sitzung wird getrennt (in tmux läuft sie weiter).

- **Automatisch aktualisieren** (Bearbeiten › „Agent und Updates“, Vorgabe aus): nachts zwischen 3 und 5 Uhr nach der Uhr des Rechners, neue Versionen nach 3 Tagen, nie während einer Sitzung.
- **Der Agent ist zu alt für den Knopf?** Dann zeigt das Fenster eine Zeile. Füge sie einmal am Rechner ein, zum Beispiel über „Verbinden“. Danach geht es mit dem Knopf.
- **Am Rechner selbst:** `sudo gatecontrol-agent update`.
- **Es hat nicht geklappt?** Das Fenster nennt den Grund. Startet die neue Version nicht, kehrt der Rechner von selbst zur vorigen zurück. Mehr zeigt dort `sudo journalctl -u gatecontrol-agent-update`.
- **Sicherheit:** GateControl sagt dem Rechner nur, dass er nachsehen soll. Der Rechner lädt neue Versionen selbst von GitHub und installiert nur, was die Signatur des Projekts trägt.

Auslösen dürfen das nur Administratoren. Am Rechner selbst lässt es sich abschalten: `sudo gatecontrol-agent update --remote off`.

### Wartung mit GateControl-Schlüssel {#agent-wartung}

Ein Linux-Agent mit **Root-Helfer** (neuere Pakete von gatecontrol-agent) trägt die Zeile des GateControl-Schlüssels selbst ein. Der Dienst selbst läuft weiter ohne root.

1. **Am Rechner, einmal:** ein Konto freigeben – `sudo gatecontrol-agent ssh allow wartung`, auf Wunsch vorher ein eigenes Wartungskonto anlegen (`sudo gatecontrol-agent ssh account create wartung`, ohne Passwort, sudo nur mit `--sudo`). root ist nie möglich.
2. **Im Fernzugriff:** Bearbeiten › **Wartung** › „Wartung mit GateControl-Schlüssel“ einschalten und das Konto wählen. Zur Wahl stehen nur die am Rechner freigegebenen Konten.
3. Beim nächsten Heartbeat (spätestens nach einer Minute) schreibt der Agent die Zeile `from="<Server>",…,no-user-rc ssh-ed25519 … gatecontrol-agent:<Nummer>` und meldet den Fingerabdruck. Das Gerät meldet sich dann mit dem GateControl-Schlüssel an; die Zeile seines bisherigen Gerätschlüssels wird ersetzt.

- **Der Schalter ist ein dauerhafter Zustand:** Er geht mit jeder Antwort an den Agent. Am Rechner gilt die letzte Änderung – schaltet dort jemand mit `gatecontrol-agent share ssh …` um, zählt das.
- **Schlüssel wechseln:** Der Agent bekommt während des Wechsels beide Schlüssel und trägt beide ein, danach nur den neuen.
- **Ausschalten**, Konto wechseln, `unenroll` oder „Auch im Fernzugriff verwenden“ aus: Der Agent nimmt die Zeile heraus.
- **Zustände:** eingetragen (mit Fingerabdruck), Fehler des Agents (z. B. Konto nicht freigegeben), „Agent-Update nötig“ (ohne Root-Helfer – dann bleibt der Gerätschlüssel wie bisher).
- Code oder Bestätigung am Rechner gelten wie eingestellt: Der Schlüssel ersetzt nur die Anmeldung, nicht die Freigabe durch den Menschen am Gerät.

### Handy-Bildschirm freigeben {#handy}

In der GateControl-App für Android steht unter **Fernzugriff** der Schalter **„Bildschirm freigeben“**. Ist er an, meldet die App das Handy an und zeigt einen Code aus 9 Ziffern.

- **Helfen:** Im Portal den Tab Fernzugriff öffnen, **„Code eingeben“** tippen und den Code vom Handy eintragen. Am Handy erscheint „… möchte deinen Bildschirm sehen“ mit deinem Namen und Bild. Nach „Erlauben“ fragt Android noch einmal („Jetzt starten“). Erst dann öffnet sich bei dir die Seite mit dem Bildschirm des Handys.
- **Ansehen oder steuern:** Wähle beim Code „Ansehen und steuern“ oder „Nur ansehen“. Steuern geht nur, wenn die App des Handys von GitHub kommt – sonst bietet das Portal nur „Nur ansehen“ an (siehe [Handy steuern](#steuern)).
- **Während der Freigabe** zeigt das Handy eine rote Leiste und eine Mitteilung „Bildschirm wird geteilt“, beide mit **„Beenden“**. Beenden trennt sofort. Danach zeigt das Handy gleich einen neuen Code.
- **Ohne Code für Berechtigte:** Auch am Handy gibt es den zweiten Schalter. Dann tippen Personen mit Zugriff auf das Handy im Portal auf „Verbinden“ und sparen sich den Code. **Die Frage am Handy und die Abfrage von Android bleiben immer.**
- **Wer es sieht:** zuerst nur die Person selbst und die Administratoren; freigeben wie bei einem PC. Mit dem Recht „Support-Codes einlösen“ geht es mit dem Code auch ohne Zugriff.
- **Über den Server:** Das Bild läuft über deinen GateControl-Server. Er reicht es nur weiter und speichert nichts, es ist aber keine Ende-zu-Ende-Verschlüsselung. Banking-Apps, Passwortfelder und die Tresor-Seiten der App bleiben beim Helfer schwarz.
- Das Handy braucht kein VPN für die Freigabe. Es gilt als offline, wenn sich die App 20 Minuten nicht gemeldet hat.

### Handy steuern {#steuern}

Mit der GateControl-App für Android **aus GitHub** darf die helfende Person das Handy bedienen – aber nur, wenn die Person am Handy es **für genau diese Anfrage** erlaubt.

- **Am Handy einmal einrichten:** In der Karte „Bildschirm freigeben“ steht „Steuerung ist noch aus“. **„Steuerung einrichten“** erklärt, was der Bedienungshilfe-Dienst tut, und führt zu den Bedienungshilfen von Android. Dort „GateControl-Fernsteuerung“ einschalten. Ab Android 13 muss bei einer App von GitHub vorher in der App-Info „Eingeschränkte Einstellungen zulassen“ gewählt werden – die App zeigt den Weg. Abschalten geht jederzeit in den Bedienungshilfen.
- **Anfragen:** Im Portal „Ansehen und steuern“ wählen (bei „ohne Code“ den gleichnamigen Knopf). Am Handy steht dann „… möchte deinen Bildschirm sehen und steuern“ mit dem Feld **„Nur ansehen lassen“**. Ohne Haken darf die helfende Person steuern, mit Haken nur zusehen. Ist die Bedienungshilfe aus, bleibt es beim Ansehen.
- **Während gesteuert wird** zeigt das Handy eine rote Leiste „… steuert deinen Bildschirm“, eine Mitteilung und einen roten Rahmen mit „Steuern beenden“ über allen Apps. **„Nur ansehen“** (Leiste, Mitteilung) oder „Steuern beenden“ (Rahmen) nimmt die Steuerung sofort weg, das Ansehen läuft weiter. Zurück zum Steuern geht nur mit einer neuen Anfrage. „Beenden“ trennt ganz.
- **Was die helfende Person kann:** auf dem Bild klicken (tippen), gedrückt halten (lange drücken), ziehen (wischen), mit dem Mausrad scrollen, mit der rechten Maustaste zurück; Knöpfe Zurück, Start, Übersicht und Text. Getippter Text landet im Feld, das am Handy ausgewählt ist.
- **Was nicht geht:** die Sperre, die PIN-Eingabe und die Abfragen von Android lassen sich nicht fernbedienen. In Passwortfelder kann nicht ferngeschrieben werden. Ist nur eine App geteilt, gibt es keine Steuerung.
- **Datenschutz:** Der Dienst tippt und wischt nur in einer Sitzung, die bestätigt wurde, und sendet nichts außerhalb davon. Eingaben laufen wie das Bild über deinen GateControl-Server und landen in keinem Protokoll.

### SSH im Terminal {#terminal}

Ein SSH-Gerät verbindet sich entweder mit dem **Terminal von GateControl** oder wie bisher mit **Guacamole**. Neue SSH-Geräte bekommen das Terminal, vorhandene und übernommene bleiben bei Guacamole, bis du sie umstellst.

- **Umstellen:** Öffne das Gerät, Reiter **Terminal**, und klicke **„Im Terminal testen“**. Klappt die Verbindung, zeigt das Gerät „Terminal getestet“. Dann **„Auf Terminal umstellen“** im Menü ⋮ der Liste – oder **„Alle SSH-Geräte umstellen“** oben. Zurück geht es im Reiter Terminal unter „Verbinden mit“.
- **tmux:** Mit „Sitzung mit tmux fortsetzen“ läuft die Sitzung auf dem Gerät weiter, wenn die Verbindung abreißt oder du vom Handy zum PC wechselst. Der Name ist „gc-“ und der Kurzname des Geräts oder frei wählbar (Buchstaben, Ziffern, `_` und `-`). Im Portal wählst du vor dem Verbinden „Fortsetzen“ mit dem Namen der Sitzung oder „Neue Sitzung starten“. Fehlt tmux auf dem Gerät, gibt es eine normale Shell und einen Hinweis.
- **Host-Schlüssel:** Bei der ersten Verbindung zeigt das Terminal den Fingerabdruck des Geräts. Vergleiche ihn (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`) und bestätige. Danach verbindet GateControl nur noch mit genau diesem Schlüssel. Ändert er sich, ist die Verbindung gesperrt. War die Änderung geplant (neu installiertes Gerät), setzt du den Schlüssel im Reiter Terminal mit **„Host-Schlüssel zurücksetzen“** zurück.
- **SSH-Schlüssel statt Passwort:** **„Schlüssel automatisch einrichten“** trägt ihn mit einmal Benutzer und Passwort selbst ein (siehe [Schlüssel automatisch einrichten](#schluessel)). Ohne Version 9 legt **„SSH-Schlüssel erzeugen“** einen Schlüssel in GateControl an; den öffentlichen Teil trägst du auf dem Gerät in `~/.ssh/authorized_keys` ein. Der private Schlüssel bleibt im Tresor.
- **tmux-Sitzungen beenden** (Version 9): Vor dem Verbinden – im Portal, auf der Admin-Seite und in den Apps – lässt sich jede Sitzung aufklappen: Fenster mit Nummer, Name, laufendem Befehl und „aktiv“. **„Beenden“** beendet eine Sitzung, **„Schließen“** ein Fenster (beim letzten endet die Sitzung), **„Alle getrennten Sitzungen beenden“** (ab zwei) alle, an denen gerade niemand hängt – mit einer Liste zum Abwählen. Jede Rückfrage nennt, was darin läuft; ist jemand verbunden, steht das rot dabei. Das darf jede Person, die das Gerät verbinden darf. Es betrifft alle Sitzungen des Kontos, mit dem GateControl sich anmeldet (auch nicht fortsetzbare mit Leerzeichen im Namen), nicht die anderer Konten.

### Dateien {#dateien}

Auf SSH-Geräten im Terminal von GateControl kannst du im Browser Dateien ansehen, hoch- und herunterladen, umbenennen, neue Ordner anlegen und löschen – neben dem Terminal oder auf einer eigenen Seite. **Nach dem Update ist das aus, auch für Administratoren.** Es braucht ein GateControl mit Fernzugriff-Schnittstelle Version 15.

**Einschalten:** Unter **Berechtigungen** den Schalter **„Dateien im Fernzugriff erlauben“** einschalten. Darunter legst du je Gruppe oder Person fest:

| Einstellung | Bedeutung |
|---|---|
| Aus | keine Dateien (Standard) |
| Nur lesen | ansehen und herunterladen |
| Lesen und ändern | dazu hochladen, umbenennen, neue Ordner, löschen |
| Darf sudo in Dateien | mit dem sudo-Passwort des Geräts als Administrator (root) arbeiten, auch in Systemordnern |

- Das kommt zu **„SSH nutzen“** und dem Zugriff auf das Gerät dazu und ersetzt sie nicht. Administratoren dürfen beides, solange der Schalter an ist.
- **Öffnen:** mit **„Dateien“** beim Gerät (Portal und Geräteliste) oder im geöffneten Terminal unten mit **„Dateien“**.
- **Einmal im Terminal verbinden:** Der Host-Schlüssel muss bestätigt sein, bevor sich „Dateien“ öffnen lässt.
- **Löschen** legt die Datei in den Papierkorb auf dem Gerät. Von dort holst du sie 30 Tage lang zurück.
- **Direkt als root angemeldet:** Meldet sich GateControl am Gerät direkt als root an, gibt es an vielen Orten keinen sicheren Papierkorb. Dort lässt sich hier nichts löschen, nur im Terminal.
- **In den Apps:** Mit einem GateControl ab Fernzugriff-Schnittstelle Version 16 gelten Schalter und Rechte auch für die GateControl-Apps, sobald deine App „Dateien“ anbietet. „Im Browser verbinden“ muss dafür nicht an sein. Ein Zugang gilt nur für die App, die ihn geöffnet hat. Schaltest du ihr Gerät im VPN aus, enden auch die Dateien sofort.
- **Windows-App** (ab der Windows-App, die „Dateien“ mitbringt; sie erscheint nach diesem Update): „Dateien“ steht im Terminalfenster oben neben „Kopieren“ und beim Gerät neben „Fortsetzen“.
  - **Hochladen** mit dem Knopf, auch mehrere Dateien und ganze Ordner. Ziehen aus dem Explorer geht noch nicht. Verknüpfungen in einem Ordner lädt die App nicht hoch, sie nennt sie dir.
  - **Heruntergeladenes** liegt in deinem Ordner „Downloads“. „Im Ordner zeigen“ öffnet ihn. Zeichen, die Windows nicht erlaubt, werden zu „_“. Gibt es den Namen schon, bekommt die neue Datei eine Nummer.
  - **Warnung beim Öffnen:** Die App kennzeichnet Heruntergeladenes wie ein Browser, Windows fragt dann vor dem Start von Programmen nach. Manche Laufwerke können das nicht speichern (zum Beispiel USB-Sticks mit FAT). Dann sagt es die App.
  - **Tasten in der Liste:** F2 umbenennen, Entf löschen, Strg+C kopieren nach, Strg+X verschieben nach, Strg+A alles auswählen, Pfeiltasten und Eingabe. Strg+S speichert einen Text.
  - **Portable Fassung:** Dort gibt es kein Hoch- und Herunterladen. Alles andere geht.
- **Wegnehmen wirkt sofort:** Schaltest du den Schalter aus, nimmst du das Recht oder sudo weg oder änderst du „Lesen und ändern“ in „Nur lesen“, enden offene Dateibereiche und laufende Übertragungen. Ein Terminal läuft weiter. Dasselbe gilt, wenn das Gerät eine neue Adresse oder neue Zugangsdaten bekommt oder auf Guacamole umgestellt wird. Schaltest du „Im Browser verbinden“ aus, endet auch das Terminal im Browser.
- **Protokoll:** Jede Aktion steht mit Person, Gerät und Pfad im Aktivitätsprotokoll von GateControl, nie der Inhalt einer Datei.
- **Aufzeichnung:** Sie gilt für das Terminal, nicht für Dateien – auch bei „immer“. Was mit Dateien geschieht, hält das Protokoll fest.
- **Gateways:** Dateien gibt es dort neben dem Terminal, wenn zusätzlich in GateControl unter **Einstellungen › Fernwartung per SSH** „Dateien auf Gateways erlauben“ an ist. Die Bestätigung vor der Sitzung bleibt. In den Apps gibt es das nicht.
- **Nicht dabei:** Geräte mit Guacamole und Sitzungen, die am Gerät mit einem Code erlaubt wurden.

### Aufzeichnung {#aufzeichnung}

Aufgezeichnet wird nur, wenn du es erlaubst – je Gerät im Reiter **Aufzeichnung** und je Person oder Gruppe unter **Berechtigungen** (Spalte „Aufzeichnung“). Es gilt das Strengere von beiden.

- **Aus** (Standard): keine Aufzeichnung.
- **Wählbar:** Die Person hakt vor dem Verbinden „Diese Sitzung aufzeichnen“ an.
- **Immer:** Jede Sitzung wird aufgezeichnet, auch die von Familienmitgliedern. Vor dem Start erscheint immer der Hinweis „Diese Sitzung wird aufgezeichnet“, während der Sitzung ein roter Punkt. Die Person sieht es auch in ihrem Profil.

Beim SSH-Terminal wird aufgezeichnet, was das Terminal zeigt, keine Tastatureingaben. Bei RDP und VNC das Bild der Sitzung. Die Aufzeichnungen liegen verschlüsselt bei GateControl. Unter **Sitzungen › Aufzeichnungen** kannst du sie abspielen und löschen. Ansehen dürfen nur Administratoren und der Besitzer des Geräts, jedes Ansehen steht im Protokoll (Filter „Freigaben“). Wie lange sie bleiben, stellst du unter **Einstellungen** ein (Standard 30 Tage).

## Benutzen {#benutzen}

**Im Portal:** Der Tab **Fernzugriff** zeigt deine Geräte mit Zustand. „Verbinden“ öffnet die Sitzung in einem neuen Tab. Erscheint stattdessen „Sitzung öffnen“, tippe darauf. „Aufwecken“ schickt ein Wake-on-LAN-Paket. Bei einem Windows-PC „Nur mit Code“ steht dort „Code eingeben“. Mit dem Recht „Support-Codes einlösen“ gibt es „Code eingeben“ auch oben, für PCs, die du nicht in der Liste hast.

**In den Apps:** RDP-Geräte stehen wie bisher in den GateControl-Apps unter Remote Desktop. Als Administrator siehst du dort alle Geräte und alle angemeldeten PCs und verbindest dich wie im Portal: mit einem PC „ohne Code“ direkt, mit einem PC „Nur mit Code“ nur mit dem Code und der Bestätigung am PC. Den Code gibst du im Portal unter „Code eingeben“ ein. SSH-Geräte mit dem Terminal öffnen die Apps in einem eigenen Terminal, sobald die App das kann.

**Als Administrator:** Unter **Fernzugriff › Geräte** kannst du dich mit jedem Gerät verbinden – mit einem Windows-PC aus der App nur „ohne Code“, sonst wie alle mit dem Code. Unter **Sitzungen** siehst du den Verlauf, kannst offene Browser-Sitzungen beenden und alles als CSV laden. Der Filter **„Freigaben“** zeigt eingelöste und falsche Codes, Anfragen, Änderungen an „Ohne Code“ und das Öffnen und Schließen der Firewall.

**Im Profil:** Im Portal unter „Meine Geräte“ zeigt der Abschnitt **Fernzugriff**, was du darfst, deine angemeldeten PCs und den Verlauf ihrer Freigaben.

## Berechtigungen {#berechtigungen}

| Recht | Bedeutung |
|---|---|
| Remote Desktops nutzen | RDP und VNC zu den Geräten, die die Person erreichen darf |
| SSH nutzen | SSH und Telnet |
| Support-Codes einlösen | mit dem Code eines Windows-PCs verbinden, auch ohne Zugriff auf den PC; Standard aus |
| Eigene Geräte freigeben | den eigenen PC in der App anmelden und Codes zeigen; Standard an |

- Ein Recht setzt du je **Gruppe** oder je **Person**. „ja“ oder „nein“ bei der Person gilt vor ihren Gruppen.
- Ohne Eintrag hat eine Person ein Recht, sobald eine ihrer Gruppen es hat.
- **Administratoren** dürfen immer alles und erreichen jedes Gerät. In den Apps sehen sie jeden angemeldeten PC; einen PC „Nur mit Code“ erreichen auch sie nur mit Code und Bestätigung am PC.
- **Welche Geräte:** Je Gerät „Alle mit Recht“ oder „Nur ausgewählte“ Personen und Gruppen. Alte App-Token aus Remote Desktops gelten weiter, nur für die alten Apps.
- „Was darf diese Person?“ (Klick auf den Namen) zeigt Rechte und erreichbare Geräte einer Person.

Das Recht wird bei jedem Verbinden neu geprüft.

## Häufige Fragen / Fehlersuche {#fehlersuche}

**„Fernzugriff hat keine gültige Lizenz“:** Ohne Lizenz bleiben Geräte, Rechte und Verlauf erhalten, aber es öffnen sich keine neuen Sitzungen. Trag die Lizenz unter Einstellungen › Plugins › Fernzugriff › Lizenz ein.

**Ein Gerät fehlt im Portal:** Prüfe, ob die Person das Recht für das Protokoll hat und ob das Gerät auf „Nur ausgewählte“ steht. „Was darf diese Person?“ zeigt es dir.

**„Nur in den GateControl-Apps“:** Für das Gerät ist der Browser-Zugriff aus. Schalte ihn im Reiter „Browser“ ein.

**„Gateway-Port fehlt“:** Der Port auf dem Server ließ sich nicht einrichten, meist ist er belegt. Öffne das Gerät, wähle einen anderen „Port auf dem Server“ und speichere.

**Die Apps zeigen andere Geräte als das Portal:** Die Apps zeigen nur RDP-Geräte. Ein Ziel, das noch in den alten „Remote Desktops“ steht, sehen sie erst nach der Übernahme. Ohne Fernzugriff zeigt ein GateControl nach 1.320 in den Apps keine Remote Desktops mehr (die Android-App meldet „RDP ist nicht verfügbar“).

**„Der Host-Schlüssel des Geräts hat sich geändert“:** GateControl verbindet sich nicht, weil das Gerät einen anderen Schlüssel zeigt als beim ersten Mal. Hast du das Gerät neu aufgesetzt, setze den Schlüssel im Reiter Terminal zurück. Sonst: nicht verbinden und prüfen, wer da antwortet.

**Aufzeichnung startet nicht:** GateControl braucht das Laufwerk für Aufzeichnungen aus der neuen `docker-compose.yml`. Ohne es öffnet sich ein Gerät mit „immer aufzeichnen“ nicht. RDP- und VNC-Aufzeichnungen kommen erst, wenn auch guacd das Laufwerk hat (nach dem nächsten Update).

**tmux fehlt:** Installiere tmux auf dem Gerät (`sudo apt install tmux`). Bis dahin läuft die Sitzung ohne tmux.

**Das Handy erscheint nicht / „Bildschirm-Freigaben brauchen ein neueres GateControl“:** Die Person braucht das Recht „Eigene Geräte freigeben“, und GateControl braucht die Fernzugriff-Schnittstelle Version 4.

**Im Portal gibt es bei einem Handy nur „Nur ansehen“:** Die App am Handy kommt aus Google Play oder ist älter, oder GateControl hat die Fernzugriff-Schnittstelle Version 5 noch nicht. Steuern geht nur mit der App von GitHub.

**„Die Person am Gerät hat auf ‚Nur ansehen‘ gestellt“:** Am Handy wurde die Steuerung beendet. Du kannst weiter zusehen; zum Steuern brauchst du eine neue Anfrage.

**Der Helfer sieht nur „Warte auf das Bild vom Gerät …“:** Am Handy wurde die Abfrage von Android noch nicht mit „Jetzt starten“ bestätigt, oder die Person hat sie abgelehnt. Dann endet die Anfrage und der Helfer sieht „Die Freigabe wurde am Gerät beendet“.

**Der PC erscheint nicht:** Die Person braucht das Recht „Eigene Geräte freigeben“. Unter Windows Home gibt es keinen Remote Desktop – die App zeigt dann einen Hinweis.

**„Der PC hat die Verbindung nicht rechtzeitig geöffnet“:** Die App auf dem PC hat innerhalb von 15 Sekunden nicht gemeldet, dass Port 3389 offen ist. Ist die App gestartet und mit GateControl verbunden?

**„Zu viele falsche Codes“:** Warte 15 Minuten oder lass dir am PC einen neuen Code zeigen.

**Im Browser fragt Windows nach der Anmeldung nicht:** Verlangt der PC die Anmeldung auf Netzwerkebene (NLA), braucht die Sitzung im Browser Benutzername und Passwort, die die Sitzungsseite noch nicht abfragt. Hinterlege sie unter „Bearbeiten“ › Anmeldung oder verbinde dich aus der GateControl-App. Ist NLA am PC aus, zeigt Windows ohne hinterlegte Zugangsdaten seine Anmeldemaske (GateControl mit Fernzugriff-Schnittstelle Version 10; ein älteres GateControl versucht NLA trotzdem und meldet „Anmeldung fehlgeschlagen“).

**Im Browser stimmen y/z oder Sonderzeichen nicht:** Stelle unter „Bearbeiten“ › Ressourcen die **Tastaturbelegung** des PCs ein. „Wie im Browser“ nimmt Deutsch bei einem deutschen Browser, sonst Englisch (US).

## Neu in 1.17.0 {#neu-1-17-0}

- **Linux-Agent aktualisieren mit einem Klick** und auf Wunsch automatisch in der Nacht ([mehr](#agent-update)). Ein älterer Agent braucht davor einmal die Zeile, die GateControl dir zeigt.
- **Linux-Gerät einrichten** im Portal beginnt mit der einen Zeile.

## Neu in 1.16.1 {#neu-1-16-1}

- **Gelöscht bleibt gelöscht:** Ein neues Gerät bekommt nie mehr die Nummer eines gelöschten. „Mit Agent verbinden“ und die Liste der Sitzungen gehören damit immer zu dem Gerät, für das sie angelegt wurden. Du musst nichts tun.

## Neu in 1.16.0 {#neu-1-16-0}

- **Dateien in den GateControl-Apps:** vorbereitet für die Apps, die „Dateien“ anbieten. Es gelten derselbe Schalter und dieselben Rechte wie im
  Browser (siehe [Dateien](#dateien)). Braucht ein GateControl mit Fernzugriff-Schnittstelle Version 16. Mit einem älteren ändert sich nichts.

## Neu in 1.15.0 {#neu-1-15-0}

- **Zeigt dir der Rechner einen Code?** „Linux-Gerät mit Agent“ führt dann mit einem Klick auf die Seite „Rechner verbinden“ von GateControl ([mehr](#agent-code)).
- **Der Name, wie du ihn vergeben hast:** Beim Verbinden steht „Ölkeller“ statt `Oelkeller`. Weicht der Name im VPN ab, steht er am Ende dabei.

Braucht GateControl **1.375.0** oder neuer.

## Neu in 1.14.0 {#neu-1-14-0}

- **Dateien auf SSH-Geräten:** ansehen, hoch- und herunterladen, umbenennen, löschen im Browser, neben dem Terminal oder allein. Nach dem Update ist
  das für alle aus. Du schaltest es unter **Berechtigungen** ein und legst dort fest, wer nur lesen, wer ändern und wer sudo benutzen darf (siehe
  [Dateien](#dateien)). Braucht GateControl **1.373.0** oder neuer.

## Neu in 1.13.1 {#neu-1-13-1}

- **Gateways:** Nimmst du jemandem die Freigabe eines Gateways, das SSH-Recht oder die Gruppe weg, endet auch dessen offenes Gateway-Terminal
  sofort. Das braucht ein aktuelles GateControl (Fernzugriff-Schnittstelle Version 14). Mit einem älteren läuft das Terminal weiter, bis es beendet
  wird oder die Grenzen der Gateways greifen (30 Minuten ohne Eingabe, 8 Stunden).

## Neu in 1.13.0 {#neu-1-13-0}

- **Zugang entzogen heißt sofort beendet:** Nimmst du ein Recht oder eine Freigabe weg, schaltest ein Gerät aus oder löschst es, sperrst du „Ohne
  Code“ oder verlässt jemand die Gruppe, enden die offenen Sitzungen, die das nicht mehr dürfen. Andere laufen weiter. Eine Sitzung, die am Gerät
  mit Code bestätigt wurde, endet erst, wenn die Person gar keine Anfrage mehr stellen darf.
- **Abmelden beendet auch die Terminals:** Meldest du dich im Browser ab, enden die Sitzungen, die du dort geöffnet hast. Was in **tmux** läuft,
  läuft auf dem Gerät weiter, und du kannst es später fortsetzen.
- **Nicht betroffen:** Verbindungen der Windows-App, die direkt zu einem von Hand angelegten Gerät gehen, laufen nicht über GateControl. Sie
  enden erst mit dem Gerät oder der App.
- Braucht GateControl **1.372.1** oder neuer.

## Neu in 1.12.1 {#neu-1-12-1}

- **Linux-Gerät mit „Nur mit Code“:** Beim Verbinden im Portal zeigt „Code eingeben“ jetzt den Befehl, mit dem du den Code am Gerät siehst. Danach
  bekommst du dort den fertigen Befehl zum Erlauben.

## Neu in 1.12.0 {#neu-1-12-0}

- **Der KI-Assistent hilft beim Aufnehmen:** Bittest du ihn, einen neuen Linux-Server einzurichten, nimmt er ihn in demselben Plan in den Fernzugriff
  auf. Du gibst den Plan frei und fügst am Server eine Zeile ein, den Rest prüft GateControl. Dafür schaltest du unter
  **Einstellungen → Erweiterungen → KI-Assistent** den Bereich **„Fernzugriff einrichten“** ein.

## Neu in 1.11.0 {#neu-1-11-0}

- **Linux-Gerät mit Agent in einer Zeile** (GateControl mit Version 12): einfügen, fertig. Dazu ein eigenes Konto als Vorgabe, siehe [Linux-Gerät mit Agent](#agent-code).
- **Die Geräteliste aktualisiert sich selbst**, sobald sich an einem Gerät etwas ändert.
- **„Mit Code …“** auf der Karte zeigt, wie du ein Gerät mit „Nur mit Code“ erreichst und wie du es am Gerät umstellst. „Ohne Code“ schaltet das Gerät selbst ein. Einzige Ausnahme: Ein Administrator erzeugt den Code für sich selbst und wählt dabei „Ohne Code für Berechtigte“. Dann gilt das für sein Gerät schon ab der Anmeldung. Ändern kann einen Code nur, wer ihn erzeugt hat. Nach dem Sperren und Wieder-Erlauben mit dem Schloss ist das am Gerät noch einmal nötig.
- **„VPN nicht verbunden“** steht auf der Karte, wenn ein Linux-Gerät sich zwar meldet, sein VPN aber fehlt (Agent ab 1.1.1). Der Grund steht dabei; der Agent stellt die Verbindung von selbst wieder her.
- **Umstellen auf den GateControl-Schlüssel** zeigt „wird umgestellt“ und nennt den Grund, wenn es hängt. Meist hilft am Gerät `sudo systemctl enable --now gatecontrol-agent-ssh.path`.

## Neu in 1.10.0 {#neu-1-10-0}

- **GateControl-Schlüssel als Anmeldeart:** der Schlüssel aus Einstellungen › Fernwartung, automatisch mit einmal Passwort oder per Zeile und „Testen“ eingetragen; bei „Schlüssel wechseln“ erneuert GateControl ihn auf den Geräten selbst. Der bisherige „Schlüssel von GateControl“ heißt **Gerätschlüssel** und lässt sich per Knopf umstellen (siehe [GateControl-Schlüssel](#gatecontrol-schluessel)).
- **Vor jeder Sitzung bestätigen:** neues Häkchen je Gerät.
- **Gateways mit Fernwartung per SSH** stehen automatisch unter Geräte, „Terminal öffnen …“ mit allen Regeln des Kerns (siehe [Gateways mit Fernwartung](#gateways)).
- **Linux-Agent:** Schalter „Wartung mit GateControl-Schlüssel“ mit Kontowahl; der Agent trägt die Zeile selbst ein und meldet sie (siehe [Wartung mit GateControl-Schlüssel](#agent-wartung)).
- **Schlüsselwechsel:** Geräte zeigen „neuer Schlüssel fehlt“, „wartet (offline)“ oder „Einrichtung offen“ mit „Erneut versuchen“ und „Mit Passwort eintragen …“.

## Neu in 1.9.2 {#neu-1-9-2}

- **„Remote Desktops“ ist aus GateControl verschwunden:** Fernzugriff ist die einzige Stelle für RDP, SSH, VNC und Telnet. Nicht übernommene alte Ziele bleiben erhalten; GateControl zeigt dann „Alte Remote Desktops noch nicht übernommen – Jetzt übernehmen“ (siehe [Übernahme aus Remote Desktops](#uebernahme)). Am Plugin selbst ändert sich nichts.

## Neu in 1.9.1 {#neu-1-9-1}

- **Windows-PC im Browser ohne Zugangsdaten:** Die Sitzung versucht keine Anmeldung auf Netzwerkebene (NLA) mehr, Windows zeigt seine Anmeldemaske. Bisher brach sie mit „Anmeldung fehlgeschlagen“ ab, auch wenn NLA am PC aus war. Braucht GateControl mit Fernzugriff-Schnittstelle Version 10.
- **Zugangsdaten am PC:** Hast du unter „Bearbeiten“ › Anmeldung Benutzername und Passwort eines angemeldeten Windows-PCs hinterlegt, nutzt die Browser-Sitzung sie wie bei jedem anderen Gerät (mit NLA). Die Apps bekommen sie so, wie „Anmeldedaten an die Apps“ es erlaubt – bei einem angemeldeten PC steht das zuerst auf „Keine“.
- **Tastaturbelegung:** neue Einstellung je Gerät unter „Bearbeiten“ › Ressourcen. „Wie im Browser“ (Vorgabe) nimmt die Sprache deines Browsers: Deutsch → deutsche Belegung, sonst Englisch (US).

## Neu in 1.9.0 {#neu-1-9-0}

- **Administratoren sehen in den Apps alle PCs:** Unter Remote Desktop stehen für Administratoren alle Geräte und alle angemeldeten PCs, auch solche „Nur mit Code“ und gerade nicht erreichbare.
- **Verbinden wie im Portal:** Mit einem PC „ohne Code“ verbindest du dich als Administrator direkt, auch wenn er nicht für dich freigegeben ist; ein PC „Nur mit Code“ verlangt auch von dir den Code und die Bestätigung am PC. Für alle anderen bleibt alles wie bisher.

## Neu in 1.8.1 {#neu-1-8-1}

- **Dialoge passen ins Fenster:** „Gerät hinzufügen“, „Bearbeiten“ und der Assistent sind so hoch wie der freie Platz im Fenster, auch in einem niedrigeren Fenster. Bisher waren sie mindestens 420 Pixel hoch und ragten dann über das Fenster hinaus. Nur in einem sehr niedrigen Fenster (z. B. Handy quer) bleiben sie so hoch, dass die Knöpfe sichtbar sind; dann scrollt die Seite, ohne hellen Streifen.
- Braucht GateControl 1.300.1 oder neuer.

## Neu in 1.8.0 {#neu-1-8-0}

- **Geräte als Karten oder Tabelle** mit Suche, Protokoll-Chips, Filtern „Status, Weg, Anmeldung“ und Sortierung; Aktionen als Icon-Knöpfe mit Hinweis, Seltenes im Menü ⋮, auf dem Handy eine kompakte Liste mit Blatt von unten.
- **Großer Dialog** für „Gerät hinzufügen“ (Liste links, Prüfung rechts) und „Bearbeiten“ (Abschnitte links, neu „Anmeldung“ und „Agent“).
- **Schlüssel automatisch einrichten:** GateControl trägt seinen SSH-Schlüssel einmal mit Benutzer und Passwort ein – Host-Schlüssel zuerst, Passwort nie gespeichert, `from=` nur vom Server aus, auch für root über sudo. „Schlüssel entfernen“ löscht die Zeile auf dem Gerät wieder.
- **„Anmeldung fehlgeschlagen“** auf der Karte, wenn das Terminal abgewiesen wurde, mit dem passenden Knopf.
- **Linux-Gerät mit Agent:** Code, fertiger Befehl und Live-Status direkt auf der Admin-Seite; wartende Codes als Platzhalter in der Liste. **Mit Agent verbinden** stellt ein von Hand angelegtes Gerät auf den Agent um – ein Gerät statt zwei.
- **tmux:** Fenster ansehen, Sitzungen beenden, Fenster schließen, alle getrennten Sitzungen beenden – im Portal, auf der Admin-Seite und in den Apps.
- Braucht GateControl mit der Fernzugriff-Schnittstelle Version 9 (GateControl 1.297.0 oder neuer); mit einem älteren GateControl bleibt alles wie bisher, die neuen Knöpfe fehlen.

## Neu in 1.7.2 {#neu-1-7-2}

- **Gateways im Pool einmal:** Zwei Gateways desselben Failover-Pools zeigen in „Gerät hinzufügen“ einen gemeinsamen Abschnitt „Heimnetz · Pool …“ mit „Online (2 von 2)“ bzw. „1 von 2 online“, jedes Gerät nur einmal. Neue Geräte daraus laufen über den Pool; Prüfen und Wecken über ein Gateway, das online ist. Bei freier Eingabe einer Adresse im Heimnetz des Pools fragt der Assistent nicht mehr, welches Gateway.
- **Kein heller Streifen mehr beim Scrollen:** Der Assistent bleibt so hoch wie der sichtbare Platz und scrollt in sich; Kopf mit den Schritten und die Knöpfe bleiben stehen.

## Neu in 1.7.1 {#neu-1-7-1}

- **Linux-Agent herunterladen:** Die Anleitung „Linux-Gerät einrichten“ (Portal und [Linux-Geräte](#linux)) nennt jetzt die festen Download-Links, die immer die neueste Version des Agenten liefern, und die Seite mit allen Releases – statt Platzhaltern wie `<version>` und `<arch>`.

## Neu in 1.7.0 {#neu-1-7-0}

- **„Gerät hinzufügen“ neu in drei Schritten:** Ziel aus der Liste wählen (VPN, hinter jedem Gateway, freigegebene Dienste, anderes Ziel), Protokoll und Port stehen schon da, der Weg wird als eine Zeile gezeigt. Gezielte Prüfung von 22, 3389, 5900 und 23 des einen Geräts, kein neuer breiter Scan.
- **Port auf dem Server automatisch** über ein Gateway; das Feld steht nur noch unter „Erweitert“.
- **„Im Browser verbinden“ ist bei neuen Geräten an**; alte Geräte behalten ihren Wert. Neue Geräte sieht zuerst nur, wer Admin ist.
- **Bearbeiten auf einer Seite** mit Klappen statt zehn Reitern, „Ziel ändern“, Hinweis für alte Geräte mit einer Heimnetz-Adresse unter „Nur VPN“.
- **„Auch per VNC anlegen?“** nach dem Speichern, wenn das Gerät noch ein Protokoll offen hat.
- Die Apps merken nichts: die Daten behalten „Zugriff“ wie bisher. Mit einem älteren GateControl bleibt das bisherige Formular.

## Neu in 1.6.0 {#neu-1-6-0}

- **Linux-Geräte** über den Agenten **gatecontrol-agent** – mit oder ohne Desktop: SSH im Terminal von GateControl (mit tmux) und der Desktop über RDP oder VNC, Standard „nur mit Code“ und **Bestätigung jeder Anfrage am Gerät** (`gatecontrol-agent allow <id>`).
- **Eigener SSH-Schlüssel je Gerät** aus dem Tresor, der **Host-Schlüssel wird gleich angeheftet**.
- **Portal:** Anleitung „Linux-Gerät einrichten“, Wahl zwischen SSH und Desktop beim Code; Geräte-Liste mit „Linux“.

## Neu in 1.5.0 {#neu-1-5-0}

- **Windows-Bildschirm teilen** – „Bildschirm teilen“ in der GateControl-App für Windows, auch mit **Windows Home**: ansehen und nach der Bestätigung am PC mit Maus und Tastatur steuern, über dasselbe Relais wie die Handys.
- **Die Person am PC entscheidet jedes Mal** („Nur ansehen“ / „Ansehen und steuern“) und sieht oben eine Leiste mit „Beenden“; auch „ohne Code“ fragt der PC.
- **Portal:** bei einem PC mit Remote Desktop und Bildschirm die Wahl der Verbindung; Geräte-Liste mit „Windows · Bildschirm teilen“.
- Windows Home erscheint jetzt unter Geräte, sobald „Bildschirm teilen“ an ist.

## Neu in 1.4.0 {#neu-1-4-0}

- **Handy steuern** – „Ansehen und steuern“ für Handys mit der App von GitHub: tippen, wischen, scrollen, schreiben, Zurück/Start/Übersicht.
- **Die Person am Handy entscheidet jedes Mal** („Nur ansehen lassen“) und kann jederzeit auf „Nur ansehen“ stellen.
- Die App aus Google Play bleibt beim Ansehen; das Portal zeigt bei solchen Handys nur „Nur ansehen“.
- Verlauf: „steuern erlaubt“ und „Auf ‚Nur ansehen‘ gestellt“.

## Neu in 1.3.0 {#neu-1-3-0}

- **Android-Handys geben ihren Bildschirm frei** – Schalter „Bildschirm freigeben“ in der App, Code, Bestätigung am Handy und die Abfrage von Android; danach sofort ein neuer Code.
- Zunächst **nur ansehen**: der Bildschirm erscheint im Browser auf einer Seite von GateControl.
- **„Ohne Code für Berechtigte“** auch am Handy – die Frage am Handy bleibt.
- Handys stehen unter Geräte mit „Android-Handy“, im Portal mit „nur ansehen“; im Profil heißt der Abschnitt jetzt „Meine Geräte“.
- Protokoll: „Bildschirm wird angesehen“ und „Bildschirmfreigabe beendet“.

## Neu in 1.2.0 {#neu-1-2-0}

- **SSH im eigenen Terminal** von GateControl, im Browser und in den Apps – mit tmux („Fortsetzen“ / „Neue Sitzung“) und geprüftem Host-Schlüssel.
- Alte SSH-Geräte bleiben bei Guacamole; **umstellen** je Gerät oder alle auf einmal, vorher „Im Terminal testen“.
- **SSH-Schlüssel erzeugen** in GateControl, Host-Schlüssel ansehen und zurücksetzen.
- **Aufzeichnung** je Gerät und je Person oder Gruppe: aus, wählbar oder immer – „immer“ nur mit Hinweis vor dem Start.
- **Aufzeichnungen** unter Sitzungen abspielen und löschen, Aufbewahrung unter Einstellungen; Besitzer eines PCs sehen sie im Profil.

## Neu in 1.1.0 {#neu-1-1-0}

- **Windows-PCs aus der App:** „Remote Desktop erlauben“ in der GateControl-App für Windows meldet den PC an. Er erscheint sofort unter Geräte und bei allen Berechtigten.
- **Nur mit Code** (Standard) mit Bestätigung am PC, oder **ohne Code für Berechtigte**. Als Administrator kannst du „Ohne Code“ je PC sperren.
- **„Code eingeben“** im Portal-Tab, mit „Warte auf Bestätigung am Gerät …“.
- **Firewall je Sitzung:** Port 3389 öffnet sich nur für genau einen Gegenüber und nur für die Dauer der Sitzung.
- Die Rechte „Support-Codes einlösen“ und „Eigene Geräte freigeben“ wirken jetzt.
- Filter „Freigaben“ unter Sitzungen, deine PCs und ihr Verlauf im Profil.
- Neue Berechtigung **Benachrichtigungen** (nur stille Signale an den eigenen PC) – du bestätigst sie beim Update.

## Neu in 1.0.0 {#neu}

- Erste Version: Remote Desktops als Plugin mit den Seiten Geräte, Berechtigungen, Sitzungen und Einstellungen.
- Portal-Tab „Fernzugriff“ und Profil-Abschnitt „Fernzugriff“.
- Übernahme aus „Remote Desktops“ mit „Erneut übernehmen“.
- Die GateControl-Apps verbinden sich unverändert weiter, Zugangsdaten nur Ende-zu-Ende verschlüsselt.
- Eigene Lizenz, nicht im Plan und nicht in einer Server-Lifetime enthalten.
