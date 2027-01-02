# Changelog

## 1.4.0

Braucht GateControl **1.427.0** (`gc.vpnDns` 6, `gc.vpnDns.home`). Seiten zu Hause brauchen Gateways mit der Fähigkeit `home-proof`; mit älteren ändert sich dort nichts.

* **Eine Seite auch zu Hause ohne VPN erlauben** (`server/home.js`): mit dem DNS-Filter des Heimnetz-Gateways. Welches Gerät jemand benutzt,
  stellt das Gateway fest; wem es gehört, sagt ein Administrator. Kinder fragen wie bisher ihre Eltern (`pages/answer`).
* **„Um Zuordnung bitten“** (`ui/home-admin.js`): Karte in der Übersicht mit „Vom Gateway gesehen“ und „Vom Gerät behauptet“, Profil und Sperrzeiten
  danach, Hinweis auf Router und Verstärker. Hat sich inzwischen etwas geändert, wird neu gefragt. Mitteilungen `home_device`.
* **App-API**: `status.home`, `pages/home-prove|recent|check|allow|end|ask|request|withdraw` (README).

## 1.3.0

Braucht GateControl **1.423.0** (`gc.vpnDns` 5, `permissions.vpnDnsPages`).

* **„Diese Seite eine Stunde erlauben“** (`server/pages.js`): eine gesperrte Seite für ein Gerät und 15 Minuten, 1 Stunde oder bis
  morgen 7 Uhr freigeben. Erwachsene für die eigenen Geräte, Eltern für ihre Kinder, Admins für alle. Portal: zuletzt Gesperrtes (nur
  für die Person selbst), Adresse eingeben, laufende Freigaben mit „Beenden“.
* **Kinder fragen ihre Eltern**: Mitteilung mit „1 Std. erlauben“ / „Ablehnen“ (Hook `notifyAction`), die erste Antwort zählt.
  Zwei Stunden gültig, nach einem Nein am selben Tag nicht noch einmal, höchstens zehn Fragen am Tag.
* **Geändert: Kinder unterbrechen den Schutz nicht mehr selbst** (`pause.children`, ab Werk aus, nur bei „Alle Benutzer“). Bestehende
  Installationen mit Kindern in der Familie: einmal eine Mitteilung an die Admins und ein Hinweis in der Übersicht mit „Wieder erlauben“.
  Laufende Unterbrechungen bleiben. Ab 18 (Familie 1.34.0) wie Erwachsene.
* **Einstellungen**: Karte „Einzelne Seiten erlauben“ – an/aus, wer, längste Dauer, Kinder dürfen fragen, zuletzt Gesperrtes zeigen;
  „Gerade erlaubt“ nennt Person, Gerät und Zahl, nie die Seite.
* **App-API**: `status.pages`, `pages/recent|check|allow|end|ask|answer` (README); Grund `children` in `may.reason`. Ältere Apps zeigen
  für Kinder „Unterbrechen nicht erlaubt“.
* Neue Berechtigungen: `vpnDnsPages`, Dienst `gatecontrol-familie:family_roles`.

## 1.2.0

Läuft weiter ab GateControl **1.268.0** (keine neue Server-Funktion nötig).

* **App-API: `status.profile.home`** (`true` | `false`): das Profil des Geräts „gilt zu Hause und unterwegs“ – es ist
  mit dem Profil des DNS-Filters eines Heimnetzes verbunden (`profiles[].home`) und der DNS-Filter dort ist
  eingeschaltet. Nur eine Ergänzung; ältere Apps übergehen das Feld.
* **Portal**: „Profil „Kinder“ · gilt zu Hause und unterwegs“ bei einem solchen Profil.
* README „App-API“: `profile.home`; die 404 des Kerns (Plugin nicht installiert / aus / ohne Lizenz) trägt ab
  GateControl 1.301.0 `reason: "plugin_unavailable"` und ist so von der 404 des Plugins (`not_found`, Gerät oder
  Person unbekannt) zu unterscheiden.

## 1.1.2

* Aufgeräumt: Die Textschlüssel des Dialogs „DNS-Schutz einrichten“ heißen wieder normal – `wz.s1`, `wz.s3`,
  `wz.c3`, `wz.c3_sub`, `wz.lists_hint`, `wz.k_switch`, `wz.k_switch_sub`, `wz.switch_hint` statt `…_new` (DE/EN).
  Der Zusatz stammte aus der Zeit mit zwei Wegen (Umzug von Pi-hole / neu einrichten). Oberfläche und Texte sind
  unverändert.

## 1.1.1

Braucht GateControl **1.268.0** – dort ist die Pi-hole-Anbindung entfernt (`status().pihole` meldet immer „nicht
eingerichtet“, `releasePihole()` tut nichts). Auf älteren Servern bleibt 1.1.0 mit dem Umzugsdialog.

* **Umzug von Pi-hole entfernt**: Der Dialog „DNS-Schutz einrichten“ kennt nur noch den Weg „neu einrichten“
  (Willkommen, Listen, Einschalten, Fertig). Entfallen sind der Hinweis „Pi-hole-DNS-Kette aktiv“ mit Adresse und
  Gateway, die Liste „Standardliste von Pi-hole“ als Vorauswahl, das Feld „Ausnahmen aus Pi-hole einfügen“ und die
  Pi-hole-Texte beim Umschalten und am Ende.
* `POST admin/setup/start` nimmt nur noch `lists` (`allow` wird ignoriert); `POST admin/setup/finish` ruft
  `releasePihole()` nicht mehr auf und antwortet ohne `pihole`.
* „Schutz ausschalten“ (Einstellungen): Der Hinweis nennt nur noch die normalen DNS-Server.
* Handbuch: Abschnitt „Umzug von Pi-hole“ durch einen Hinweis ersetzt.
* Mock-Host: `gc.vpnDns` wie Server 1.268.0 – kein Pi-hole mehr, `releasePihole()` als Leerfunktion.

## 1.1.0

Braucht GateControl **1.267.0** (`gc.vpnDns.version` 4).

* **Umgehung erschweren** (Einstellungen): Schalter **„Fremden DNS und DoT sperren“** (Standard aus,
  `blockForeignDns`). Die Karte zeigt, ob die Regeln gelten („aktiv für N Geräte“, „ruht“, Fehler von iptables). Gilt
  nur für Geräte, die gerade gefiltert werden – Geräte mit eigenem DNS-Server, ausgenommene Geräte und Gateways
  bleiben unberührt; im Rückfall, bei ausgeschaltetem Schutz und während einer Unterbrechung entfallen die Regeln.
  DNS über HTTPS (DoH) wird nicht gesperrt.
* **Profile gemeinsam mit dem Heimnetz**: Im Profil-Dialog **„Mit Heimnetz-Profil verbinden“** – ein Profil des
  DNS-Filters eines Gateways übernehmen, „im Heimnetz neu anlegen“ oder „Verbindung lösen“. Ein verbundenes Profil
  „gilt zu Hause und unterwegs“: Listen, Sichere Suche, Zeiten, eigene Einträge und Personen stehen im Heimnetz-Profil
  und sind im Dialog mit „Heimnetz“ markiert; Name, Gruppen und Geräte bleiben je Seite eigen.
* **„Internet pausieren“ aus Familie wirkt auch unterwegs** (Schalter in den Einstellungen, Standard an,
  `homeInternet`): Übersicht, Geräte, Protokoll, „Domain prüfen“ und das Portal zeigen „Internet pausiert“; solange
  wird kein „Unterbrechen“ angeboten (es würde die Pause nicht aufheben). Zähler „Gesperrt durch … Internet pausiert“.
* **Domain prüfen** nennt den treffenden Eintrag („Treffer tiktok.com mit allen Unterseiten“) und bei eigenen
  Einträgen, ob sie für alle oder im Profil gelten. **Übersicht**: „Gesperrt durch“ Listen / für alle gesperrt / im
  Profil gesperrt / Zeiten. **Protokoll**: „Immer gesperrt (für alle)“ bzw. „Profil „…“ · Immer gesperrt“ kommt vom
  Server (`scope`) statt aus einer Ableitung; Filter „Eigene Einträge: für alle / im Profil“.
* **Umzug von Pi-hole**, Schritt 1: nennt, wo Pi-hole eingetragen ist (Adresse, Gateway).
* **Mitteilungen**: „Auch Benutzer benachrichtigen“ (Standard aus) – „Filter ausgefallen / läuft wieder“ geht dann
  auch an alle, deren VPN-Geräte gefiltert werden.
* **App-API** (nur Ergänzungen, ältere Apps laufen unverändert): `status.internet`, `may.reason: "internet_paused"`,
  `devices[].internetPaused` / `timesSuspended`, `pause.minutes` (gewählte Dauer), `people[].pause` und
  `people[].internet`, `scope` in den Protokoll-Einträgen; `POST pause` antwortet während einer Internet-Pause mit
  403 `not_allowed` (`reason: "internet_paused"`).

## 1.0.0

Erste Version: die Verwaltung des DNS-Schutzes von GateControl für die VPN-Geräte. GateControl (ab 1.264.0) filtert
selbst – ein eigener Filter-Dienst hinter dem DNS des VPN –, dieses Plugin legt fest, was für wen gesperrt wird,
unterbricht den Schutz und zeigt Zähler (`permissions.vpnDns`, `gc.vpnDns`). Ohne das Plugin (oder ohne Lizenz) läuft
der Filter nicht; die Einstellungen bleiben erhalten.

* **Einstellungsseite** (Einstellungen › Plugins › DNS-Schutz › Einstellungen) mit den Reitern
  * **Übersicht** – Zustand (aktiv, unterbrochen, Rückfall), Zähler von heute, Top gesperrte Domains, aktive Listen;
    Unterbrechen für alle VPN-Geräte (5 Min., 30 Min., 1 Std., bis ich wieder einschalte), „+30 Min.“, „Wieder
    einschalten“, im Rückfall „Filter-Dienst neu starten“.
  * **Listen & Ausnahmen** – Listen aus dem Katalog für das Standardprofil, „Jetzt aktualisieren“, „Domain prüfen“
    (für ein Gerät oder Profil, mit „Für alle erlauben“ / „Nur im Profil … erlauben“), „Immer erlaubt“ und „Immer
    gesperrt“.
  * **Profile** – Listen, Sichere Suche, Zeiten, eigene Einträge und Mitglieder (Gruppen, Personen, Geräte); Gerät
    schlägt Person schlägt Gruppe schlägt Standard; „Mitglieder dürfen unterbrechen“ je Profil.
  * **Geräte** – alle VPN-Geräte mit wirksamem Profil und Zählern, Hinweis auf Geräte mit eigenem DNS-Server,
    „Profil ändern“ (eigenes Profil, ganz ausnehmen), Unterbrechung eines Geräts beenden.
  * **Protokoll** – Abfrageprotokoll ein/aus (Standard aus), Aufbewahrung, wer es sehen darf, Suche und Filter,
    „Erlauben“ / „Sperren“ aus einer Zeile, „Protokoll leeren“.
  * **Einstellungen** – Schutz aus-/einschalten, „Weiterleiten an“ (Quad9, Cloudflare, eigener Dienst, DNS-Server
    des Servers) mit Rückfall, wer in der App unterbrechen darf (nur Admins, alle, je Profil), längste Dauer,
    „Bis ich wieder einschalte“ für Benutzer, Mitteilungen.
* **Einrichten und Umzug von Pi-hole** – ein Dialog in vier Schritten beim ersten Aufruf: erkennt eine aktive
  Pi-hole-DNS-Kette, Listen wählen (Ausnahmen aus Pi-hole einfügen), umschalten mit Proben, fertig. Pi-hole gibt die
  DNS-Kette erst ab, wenn der Filter wirklich antwortet; scheitert ein Schritt, bleibt alles wie zuvor.
* **Unterbrechen** – jeder für die eigenen Geräte; Admins für alle; Eltern (Familie-Plugin, Personengruppe der Art
  „Familie“) auch für die Mitglieder ihrer Familie, nie für Admins. „Bis ich wieder einschalte“ ist für Benutzer
  gesperrt, bis ein Admin es freigibt; jede Unterbrechung endet für Benutzer spätestens nach der längsten Dauer.
* **Portal-Tab „DNS-Schutz“** – eigener Zustand, Unterbrechen und Wieder einschalten, eigene Geräte, für Admins
  und Eltern „Für andere unterbrechen“, das eigene Abfrageprotokoll (wenn der Admin es Benutzern zeigt).
* **App-API** für die Android- und die Windows-App (`/api/v1/client/plugins/gatecontrol-dns/api/…`): `GET status`,
  `POST pause`, `POST resume`, `GET people`, `GET log` – siehe README.
* **Mitteilungen**: Filter ausgefallen / läuft wieder (an die Admins), Unterbrechung beendet (an die Person),
  Wochenbericht montags (an die Admins, abschaltbar).

Noch nicht enthalten, weil GateControl 1.264.0 es noch nicht kann: „Fremden DNS und DoT sperren“ und „Profile
gemeinsam nutzen mit dem Heimnetz“.
