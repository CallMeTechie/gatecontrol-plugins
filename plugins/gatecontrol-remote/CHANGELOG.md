# Changelog

## 1.17.0

Mindestversion unverändert **GateControl 1.375.0**. Die eine Zeile für ältere Agenten braucht `gc.remote` **Version 17**, der Knopf einen Agenten,
der Aufträge annimmt.

- **Agent aktualisieren per Knopf:** Unter **Geräte** stehen die Version des Linux-Agents und „Update verfügbar“. „Aktualisieren“ zeigt den Fortschritt
  und bei Fehlern den Grund. GateControl sagt dem Rechner nur, dass er nachsehen soll. Was er installiert, prüft und entscheidet er selbst.
- **Automatisch aktualisieren** je Gerät, Vorgabe aus: nachts, neue Versionen nach 3 Tagen, nie während einer Sitzung.
- **Ältere Agenten** bekommen stattdessen die eine Zeile, ohne Code.
- **Portal, „Linux-Gerät einrichten“:** die eine Zeile zuerst, die einzelnen Schritte ausklappbar.
- Neu für Administratoren: `POST admin/devices/<id>/agent-update` `{ what: 'install' | 'look' }`, `PUT …` `{ auto }`. Der Herzschlag des Agents hat `update`.

## 1.16.1

- **Nummern von Geräten werden nur einmal vergeben** (Migration 013): Ein neues Gerät bekommt eine Nummer über jeder, die es gab, auch
  nach dem Einspielen einer Sicherung. „Mit Agent verbinden“ und die Listen der Sitzungen meinen damit immer das Gerät, für das sie
  angelegt wurden. Neue Nummern sind neunstellig, vorhandene bleiben.
- Mehrere Geräte, die gleichzeitig angelegt werden, sind immer getrennte Geräte.
- Mit einem Gerät gehen auch sein gemerkter SSH-Schlüssel und sein Code.

## 1.16.0

Mindestversion unverändert **GateControl 1.375.0**. Dateien in den Apps gibt es erst mit einem GateControl, dessen `gc.remote` **Version 16** hat, und mit
einer App, die sie anbietet.

- **Dateien in den GateControl-Apps** (`gc.remote` Version 16): `GET devices` nennt sie auch dort, `POST devices/<id>/files` und `POST devices/<id>/connect` mit
  `files: true` geben ein Ticket. Es gelten derselbe Hauptschalter, dieselben Rechte, „Vor jeder Sitzung bestätigen“ und derselbe sofortige Entzug.
- **Ein Ticket gehört genau der App, die fragt.** Kein Browser und kein anderes Gerät kann es öffnen.
- „Im Browser verbinden“ zählt in den Apps nicht. Ausschalten beendet nur die Dateien im Browser.
- Eine App, die nicht danach fragt, bekommt am Terminal wie bisher keine Dateien. Gateways und Sitzungen mit Code bleiben ausgenommen.

## 1.15.0

Mindestversion jetzt **GateControl 1.375.0** (Seite „Rechner verbinden“).

- **„Zeigt dir der Rechner einen Code?“** in „Linux-Gerät mit Agent“ öffnet die Seite „Rechner verbinden“ von GateControl. Der Code wird nur dort
  eingegeben, das Plugin sieht ihn nicht.
- **Der Name, wie du ihn vergeben hast:** Beim Verbinden steht „Ölkeller“ statt `Oelkeller`. Weicht der Name im VPN ab, steht er am Ende dabei.

## 1.14.0

Mindestversion jetzt **GateControl 1.373.0** (`gc.remote` Version 15).

- **Dateien auf SSH-Geräten:** Knopf „Dateien“ in der Geräteliste, im Portal und im Terminal von GateControl.
- **Aus nach dem Update, auch für Administratoren.** Hauptschalter „Dateien im Fernzugriff erlauben“ unter Berechtigungen. Darunter je Person und
  Gruppe „Dateien“ (Aus, Nur lesen, Lesen und ändern) und „Darf sudo in Dateien“, zusätzlich zu „SSH nutzen“ und dem Zugriff auf das Gerät.
- **Entzug wirkt sofort:** Schalter aus, Recht weg, „Lesen und ändern“ → „Nur lesen“ oder sudo weg beendet Dateibereiche und Übertragungen. Ein
  Terminal daneben läuft weiter. Auch eine neue Adresse, neue Zugangsdaten, Guacamole statt Terminal oder „Im Browser verbinden“ aus beenden die
  Dateien des Geräts, Letzteres auch Terminals im Browser.
- **Gleichzeitiges Speichern:** Zwei Änderungen zur selben Zeit an Rechten, Einstellungen oder einem Gerät heben sich nicht mehr gegenseitig auf.
- **Berechtigungen am Handy:** je Person untereinander statt als Tabelle, die Auswahl ist ganz zu lesen.
- Apps bekommen am Terminal nie Dateien, auch wenn sie sich nicht als App melden.
- **Gateways:** Dateien neben dem Terminal, wenn auch GateControl „Dateien auf Gateways erlauben“ eingeschaltet hat. Es gelten dieselben Rechte.
- Nicht für Guacamole, Sitzungen mit Code und die Apps. Dateibereiche zählen nicht zu den Grenzen für Sitzungen.

## 1.13.1

Mindestversion unverändert **GateControl 1.372.1**. Die Gateway-Terminals enden erst mit einem GateControl, dessen `gc.remote` **Version 14** hat.

- **Auch Terminals der Gateways enden sofort,** wenn die Person das Gateway nicht mehr nutzen darf: Freigabe, SSH-Recht oder Gruppe weg
  (`gc.remote.gatewaySsh.end`). Terminals, die auf der Gateway-Seite von GateControl geöffnet wurden, berührt das Plugin nicht.

## 1.13.0

Mindestversion jetzt **GateControl 1.372.1** (`gc.remote` Version 13).

- **Wird der Zugang entzogen, enden offene Sitzungen sofort:** Recht oder Freigabe weg, Gerät ausgeschaltet oder gelöscht, Person nicht mehr in
  der Gruppe, „Ohne Code“ aus oder gesperrt, SSH am Linux-Gerät nicht mehr freigegeben (`server/recheck.js`). Das gilt für Terminal, RDP/VNC im
  Browser, geteilte Bildschirme und die Firewall-Regeln der Windows-PCs, auch für noch nicht geöffnete Tickets. Geprüft wird nach jeder
  Änderung, beim Hook `groupsChanged` und einmal je Hintergrundlauf.
- **Jede Sitzung wird an dem gemessen, was sie erlaubt hat** (Migration 011, `tickets`): Eine am Gerät mit Code bestätigte Sitzung läuft
  weiter, wenn sich nur Freigabe oder „Ohne Code“ ändern. Sind die Gruppen gerade nicht lesbar, endet nichts.
- **Verlauf** nennt die Gründe „Zugang entzogen“, „Gerät gesperrt oder entfernt“ und „in GateControl abgemeldet“.
- **Firewall und Bildschirm schließen mit der Sitzung:** GateControl nennt das Ticket einer Sitzung nur beim Start. Das Plugin merkt es sich
  jetzt, sonst blieb die Regel am PC nach einer Browser-Sitzung bis zu 8 Stunden offen.
- **Handys lassen sich auf der Admin-Seite ausschalten und umbenennen.** Bisher scheiterte das an der fehlenden Adresse. Was App oder Agent
  meldet (Adresse, Port, Protokoll), ändert die Seite bei diesen Geräten nicht.
- **Kann die App eines Handys nicht mehr gesteuert werden,** endet eine Sitzung, die steuert. „Nur ansehen“ am Handy stuft wie bisher nur herab.
- **„gesperrt“ statt „aus“** bei Geräten, die der KI-Assistent beim Zurücknehmen eines Schritts ausgeschaltet hat.

## 1.12.1

Mindestversion unverändert **GateControl 1.300.1**.

- **„Code eingeben“ sagt beim richtigen Gerät, wo der Code steht:** Bei Linux zeigt der Dialog im Portal den Befehl
  `sudo gatecontrol-agent code` statt „in der GateControl-App auf dem PC“. Für Handys und ohne gewähltes Gerät passt der Text auch.
- **„Mit Code …“ auf der Geräteseite** nennt nur noch den Befehl für den Code und sagt, dass im Portal verbunden wird. Den fertigen
  Befehl zum Erlauben zeigt das Portal, der Platzhalter `<id>` ist weg.
- Öffnet der Browser die Sitzung nicht von selbst, steht dort „Tippe auf ‚Sitzung öffnen‘“ statt „wird geöffnet …“.

## 1.12.0

Mindestversion unverändert **GateControl 1.300.1**. Der KI-Assistent nutzt das erst mit einem GateControl, das `assistantActions` kennt; ältere
übergehen den Abschnitt.

- **Der KI-Assistent kann einen Linux-Server aufnehmen:** Aktion `linux_device` in `plugin.json` (`assistantActions`) und der Hook
  `assistantAction` (`server/assistant.js`). Freigabe, „Bist du es?“, Code, Befehl, Not-Aus und das Sperren macht GateControl. Das
  Plugin bekommt nur die Kennung des Codes und sagt, wann sich das Gerät mit seinem Konto angemeldet hat und ob es ohne Zustimmung
  verbinden lässt. Das Gerät gehört der Person, die den Plan freigegeben hat.
- **Codes eines Plans stehen nicht im Plugin** (Migration 010, `plan`): Die Geräteliste zeigt den Platzhalter ohne Code und
  Befehl. Ändern und Löschen gehen dort erst, wenn er abgelaufen ist (`plan_managed`).
- Wird der Schritt zurückgenommen oder beendet, ist das Gerät ausgeschaltet, nicht gelöscht (`remote_assistant_closed`), auch
  Tage später. Sein Name ist dann für einen neuen Plan frei.

## 1.11.0

Mindestversion unverändert **GateControl 1.300.1**. Der Befehl in einer Zeile braucht `gc.remote` **Version 12**
(`GET /agent.sh`); ohne sie zeigt der Dialog die Schritte wie bisher.

- **Linux-Gerät mit Agent: eine Zeile.** `wget -qO- https://<server>/agent.sh | GC_CODE=<code> sh -s --` erledigt alles
  (`gc.remote.enrollment.installer`, `oneLine` in den Antworten von `admin/enroll`). Dazu „Was macht der Befehl?“, die Zeile mit
  curl und „Schritte einzeln ausführen“ zum Aufklappen.
- **Eigenes Konto als Vorgabe:** `gcwartung`, ohne Passwort und ohne Administratorrechte (`ssh.own`). Ein vorhandenes Konto
  ist wählbar, nie root.
- **„Ohne Code für Berechtigte“ kommt zuverlässig an:** Erzeugt ein Administrator den Code für sich selbst und wählt es dabei
  selbst, gilt es ab der Anmeldung des Geräts. Ändern kann einen Code nur, wer ihn erzeugt hat, und nur bis er
  eingelöst ist; das steht im Protokoll (`remote_enroll_changed`). Die einzelnen Schritte sind jetzt ein zusammenhängender Befehl; vorher konnte die Passwortfrage von sudo die
  folgenden Zeilen verschlucken. „Ohne tmux“ wird richtig übergeben (`--tmux=false`).
- **Die Geräteliste aktualisiert sich selbst** (Ereignis `devices`, dazu einmal pro Minute, nie unter einem offenen Dialog).
  Vorher blieb sie stehen, bis jemand die Seite neu lud.
- **„Nur mit Code“ mit einem Weg:** Statt keines Knopfs steht dort „Mit Code …“ mit der Anleitung und dem Befehl zum Umstellen
  am Gerät. Das Schloss fragt nach und sagt, dass Wieder-Erlauben allein nicht genügt.
- **Umstellen auf den GateControl-Schlüssel:** in den ersten drei Minuten neutral „wird umgestellt“ statt rot „neuer
  Schlüssel fehlt“. Danach der Grund (Hilfsdienst aus, Gerät offline, Fehler des Agents) mit dem nächsten Schritt. Solange die
  Zeile nicht gilt, meldet das Plugin den Stand mit jedem Herzschlag statt alle 10 Minuten. Ausgeschaltet und entfernt zeigt
  die Karte keinen Fehler mehr.
- **„VPN nicht verbunden“ statt online:** Meldet der Agent (ab 1.1.1), dass sein Tunnel fehlt, sagt die Karte das samt Grund
  und bietet kein „Verbinden“ an (`vpn_down`). Seine Meldungen kommen über die öffentliche Adresse und sagten bisher nichts
  über das VPN. Ältere Agenten verhalten sich wie bisher.
- **Richtiger Text, wenn ein Gerät nicht antwortet:** „Der Name des Rechners lässt sich nicht auflösen“ stand für jede
  Nichterreichbarkeit. Jetzt steht dort der nächste Schritt; echte Namensfehler sind getrennt (`name_unresolved`).
- Die einzelnen Schritte geben den Code über die Standardeingabe weiter (`--code-stdin`, Agent ab 1.2.0): Er steht nicht in der
  Prozessliste und nicht im Protokoll von sudo.
- Hinweise auf `status`, `code` und `requests` des Agents stehen mit `sudo` da: Der Dienst antwortet nur root.
- Der Dialog wartet mit „Fertig“ kurz auf die SSH-Freigabe (der Agent meldet sich vorher schon einmal an).

## 1.10.0

Mindestversion unverändert **GateControl 1.300.1**. Der GateControl-Schlüssel, die Gateways mit Fernwartung und die
Wartung über den Linux-Agent brauchen `gc.remote` **Version 11** (GateControl 1.355.0, gatecontrol#648); ohne sie bleibt
alles wie in 1.9.2. `gatecontrol.ref` auf v1.355.0.

- **„GateControl-Schlüssel“ als Anmeldeart** (`server/keys.js`, `devices.js`): der zentrale SSH-Schlüssel aus Einstellungen ›
  Fernwartung. Das Plugin speichert nur den Verweis `gc:server`, nie einen Schlüssel; GateControl setzt ihn erst im Terminal
  ein (nur `engine: 'term'`, nur mit angeheftetem Host-Schlüssel). Nur Administratoren (`actorId`). Eintragen automatisch
  (`install-key` mit `core: true` → `installKey { coreKey }`) oder als Zeile (`POST admin/devices/<id>/core-key-line` →
  `coreKey.lineFor`, danach `test-key` → `testKey { credential: 'gc:server' }`); Entfernen über `removeKey`. Standard für neue
  SSH-Geräte im Assistenten, wenn GateControl ihn freigibt.
- **„Gerätschlüssel“:** der bisherige „Schlüssel von GateControl“ (je Gerät) heißt so und bleibt wählbar.
  **„Auf GateControl-Schlüssel umstellen“** (`POST admin/devices/<id>/core-key-adopt` → `coreKey.adopt`) ohne Passwort; der
  Gerätschlüssel verschwindet danach aus dem Tresor. Ein Passwort oder eigener Schlüssel später nimmt zuerst die Zeile des
  GateControl-Schlüssels heraus.
- **„Vor jeder Sitzung bestätigen“** (`confirm_session`, Standard aus): Sitzungen nur mit `confirm: true` (Admin-Seite und
  Portal fragen nach, `confirm_required` sonst; Apps können es nicht und verbinden zu so einem Gerät nicht).
- **Gateways mit „Fernwartung per SSH“** (`server/gateways.js`, Migration `009_gateway_ssh.sql`: Geräteart `gateway`,
  `core_peer_id`): Abgleich mit `gatewaySsh.list()` beim Start, alle 5 Minuten und auf die Hooks
  `gc.remote.on('gatewaySsh' | 'coreKey')`; beim ersten Lauf „n Gateways übernommen“. Ausgeschaltet, gelöscht, deaktiviert,
  nicht erlaubt oder Schlüssel widerrufen: Gerät weg. „Terminal öffnen …“ über `gatewaySsh.open` (Kern-Ticket, Bestätigung
  auf der Terminal-Seite, nur Browser). Docker/Synology „Einrichtung offen“. Standard nur Administratoren; Freigabe an
  Personen/Gruppen nur bei „Gateways im Fernzugriff freigeben“ (`share_off` sonst) und dann nur im Portal der Genannten. Nicht
  in den Apps, der alten App-API und der Berechtigungsmatrix; nicht bearbeit- oder löschbar (`gateway_managed`).
- **Linux-Agent: „Wartung mit GateControl-Schlüssel“** (`server/hosts.js`, `PUT admin/devices/<id>/agent-ssh { on, account }`):
  nur mit Root-Helfer (`agent_update` sonst), nur ein am Rechner freigegebenes Konto (`account_not_allowed`), nie root. Die
  Antworten von `host/register` und `host/state` tragen `ssh: { keys, keyMode, from, wanted }` – `wanted` dauerhaft
  (`{ on: false }` ohne Konto, auch wenn der Schlüssel nicht freigegeben ist). Der Heartbeat meldet `ssh.applied`, `helper`,
  `accounts`, `error`; `offered`/`user` folgen dem Zustand am Rechner. `applied` geht an `coreKey.report` (bei Änderung, sonst
  alle 10 Minuten), das Gerät nutzt danach `gc:server`. Ein Agent mit Helfer darf sich ohne Freigabe anmelden.
- **Zustände während eines Schlüsselwechsels** (`coreKey.info()`): „neuer Schlüssel fehlt“, „wartet (offline)“, „wartet auf
  den Agent“, „Einrichtung offen“, „Zeile noch vorhanden“ mit „Erneut versuchen“ (`core-key-retry` → `coreKey.update`) und
  „Mit Passwort eintragen …“.
- Mock-Host: `gc.remote` Version 11 (`opts.remote.v11`, `opts.remote.coreKey`, `host.remoteGatewaySsh`/`remoteCoreKey`).
  Tests `test/corekey.test.js`. Texte DE/EN, Handbuch „GateControl-Schlüssel“, „Gateways mit Fernwartung“, „Wartung mit
  GateControl-Schlüssel“, „Neu in 1.10.0“.

## 1.9.2

Mindestversion unverändert **GateControl 1.300.1**. Nur Handbuch, kein Code.

- **„Remote Desktops“ gibt es in GateControl nicht mehr** (gatecontrol#582): kein Menüpunkt, keine Seite `/rdp`, keine Admin-API `/api/v1/rdp`; die alte App-API `/api/v1/client/rdp*`
  beantwortet nur noch dieses Plugin (`clientFacade`, auch vor der Übernahme), ohne Plugin `403 remote_plugin_required`.
  Die alten Ziele bleiben in GateControl als Altbestand (Tabellen `rdp_routes`/`rdp_sessions`, auch in Sicherungen), bis sie
  übernommen sind; bis dahin zeigt GateControl auf dem Dashboard, im Plugin-Bereich und über den Seiten dieses Plugins
  „Alte Remote Desktops noch nicht übernommen – Jetzt übernehmen“ (auch nach einer Änderung oder einer
  Wiederherstellung nach der letzten Übernahme). Der Hook `legacyImport`, der Datensatz `remote` und `gc.remote` bleiben
  unverändert (Version 10).
- Handbuch: „Übernahme aus Remote Desktops“ (der Satz „Remote Desktops bleibt in GateControl erhalten“ galt nur bis
  GateControl 1.320.x), „Fehlersuche“ (die Liste der Apps kommt nur noch aus dem Plugin), „Neu in 1.9.2“.

## 1.9.1

Mindestversion unverändert **GateControl 1.300.1**. Tastaturbelegung und RDP ohne NLA bei fehlenden Zugangsdaten brauchen
`gc.remote` **Version 10** (gatecontrol#580); ohne sie bleibt alles wie in 1.9.0.

- **Browser-Sitzung zu einem angemeldeten Windows-PC** (`server/support.js` `connectTo`): Sind am PC Zugangsdaten hinterlegt
  („Bearbeiten“ › Anmeldung), bekommt die Sitzung den Tresor-Handle wie jedes andere Gerät (`connect.js` `open`; „Der Browser
  nutzt immer alles“) – GateControl verhandelt dann NLA (`security=any`). Ohne Zugangsdaten macht GateControl mit Version 10
  `security=tls` statt `any`: Bisher forderte FreeRDP zuerst NLA an, Windows bot es an (nur nicht Pflicht) und CredSSP
  scheiterte mit leeren Zugangsdaten („Authentication failure“), auch bei NLA aus am PC. Nicht lesbare Zugangsdaten:
  `credential_unreadable`, bevor die Firewall aufgeht. Nie bei einem Linux-Gerät (dessen Eintrag ist der SSH-Schlüssel des Agenten).
- **Alte App-Schnittstelle** (`server/facade.js` `connectHost`): Zugangsdaten eines PCs gehen an die App, soweit
  „Anmeldedaten an die Apps“ (`credential_mode`) es erlaubt – wie bei `connect` jedes anderen Geräts nur als Tresor-Handle für
  GateControls ECDH; `credential_mode`/`domain` stehen dann in der Antwort. Ein angemeldeter PC startet mit „Keine“, daher
  unverändert, bis ein Administrator es umstellt. Nicht lesbar: 409 `credentials_invalid` vor der Firewall.
- **Tastaturbelegung** (`keyboard_layout`, „Bearbeiten“ › Ressourcen): „Wie im Browser“ (`auto`, Vorgabe) oder eine der
  Keymaps von guacd 1.6. Mit `gc.remote` Version 10 geht eine feste Belegung als `options.keyboard_layout` an die Sitzung
  (Portal, Admin-Seite, alte App-API `browserSession`, PCs); bei `auto` wählt GateControl nach der Sprache des Browsers
  (`de` → `de-de-qwertz`, sonst `en-us-qwerty`). Ein älteres GateControl bekommt die Option nie.
- Mock-Host: `gc.remote` Version 10 (`opts.remote.v10`, `options.keyboard_layout`). Tests `test/rdp-pc.test.js`. Texte DE/EN,
  Handbuch „Voraussetzungen“, „Fehlersuche“, „Neu in 1.9.1“.

## 1.9.0

Mindestversion unverändert **GateControl 1.300.1**.

- **Administratoren sehen in den Apps alle PCs** (alte App-Schnittstelle `/api/v1/client/rdp*`, `server/facade.js`):
  `list`, `status`, `statusAdmin` und `statusAll` zeigen einem Administrator (Rolle `admin` aus `gc.users.get`, wie
  überall im Plugin) jedes eingeschaltete RDP-Gerät und jeden angemeldeten PC – auch „Nur mit Code“ und offline. Bisher
  galt für die Apps eines Administrators die Zugriffsliste wie für alle anderen.
- **Verbinden wie im Portal:** Administratoren erreichen jedes Gerät (`rights.js`). Aus der App verbinden sie sich mit
  jedem PC, auf dem „Ohne Code für Berechtigte“ an ist, ohne Code und ohne Frage, auch wenn sie nicht auf seiner
  Zugriffsliste stehen (Firewall-Regel für die VPN-Adresse der App wie bei allen), und mit jedem Gerät von GateControl
  wie auf der Admin-Seite. Ein PC „Nur mit Code“ oder mit gesperrtem „Ohne Code“ antwortet auch Administratoren mit
  `403 code_required`: Code und Bestätigung am PC.
- Für alle anderen Personen bleibt alles wie in 1.8.1. Portal, Admin-Seite und die neue App-Schnittstelle des Plugins
  sind unverändert.
- Tests (`test/facade.test.js`, `test/hosts.test.js`), Handbuch „Benutzen“, „Berechtigungen“, „Neu in 1.9.0“.

## 1.8.1

Mindestversion **GateControl 1.300.1** (`gatecontrol.ref` = v1.300.1, gatecontrol#532).

- **Keine Mindesthöhe von 420 px mehr** (`ui/style.css`): Der Assistent (`.rmx-modal`, `.rm-wiz`) und der große Dialog
  (`.rm-dlg`, `.rm-dlg.xl`) halten sich an `--gc-viewport-height` (abzüglich 64 bzw. 32 px). Die 420 px (1.7.2) fingen
  ab, dass `GC.viewport` einem Rahmen auf einer Seite, die kürzer als das Fenster ist, nur seine eigene Höhe oder
  weniger meldete; mit ihnen ragte der Dialog in einem Fenster unter etwa 600 px Höhe über das Fenster hinaus
  (1280×560: 420 statt 326 px, die Seite scrollte). GateControl 1.300.1 zählt den `min-height`-Füller der Seite nicht
  mehr als Inhalt und dunkelt Kopfzeile und untere Navigation über dem Rahmen mit ab.
- **Untergrenze 300 px:** `GC.viewport` ist mindestens 200 px; ohne Untergrenze bliebe in einem sehr niedrigen Fenster
  (1440×400, Handy quer 844×390) vom Assistenten nur Kopf und Schritte, die Knöpfe wären abgeschnitten. Mit 300 px
  passen Kopf, Schritte, etwas Inhalt und Knöpfe; die Seite scrollt dort, GateControl 1.300.1 dunkelt Kopfzeile und
  untere Navigation dabei mit ab (geprüft im Browser gegen v1.300.1: 1440×900, 1280×560, 1440×400, 844×390,
  390×844, hell/dunkel).
- Handbuch „Voraussetzungen“ und „Neu in 1.8.1“.

## 1.8.0

Entwürfe „SSH-Schlüssel und tmux“ und „Fernzugriff-Seite neu“ (freigegeben mit allen Empfehlungen; Vertrag `contract-fz-1.8`). Braucht GateControl mit `gc.remote` **Version 9** (`hostKeys.scan`, `installKey`, `testKey`, `removeKey`, `tmux.list` mit Fenstern, `tmux.kill`, `enrollment.*`). Mindestversion **GateControl 1.297.0** (`gatecontrol.ref` = v1.297.0, gatecontrol#517); ohne Version 9 fehlen die neuen Knöpfe, alles andere bleibt wie in 1.7.2.

- **Schlüssel automatisch einrichten** (`server/keys.js`, `ui/keys.js`): `POST admin/devices/<id>/hostkey-scan` (Fingerabdruck vor dem Passwort, Bestätigung bei nicht angeheftetem Host-Schlüssel), `POST …/install-key` (dieses Konto oder root über sudo, `from=` nur vom Server aus, gespeichertes Passwort löschen, eigenen Schlüssel nur auf Nachfrage ersetzen; Schritte mit Dauer, Fehler mit Schritt und Versuchen, höchstens 5 in 10 Minuten), `POST …/test-key` (Kopierweg), `DELETE …/key` (Zeile auf dem Gerät, dann Tresor). Das Passwort wird nie gespeichert oder protokolliert. Protokoll `remote_key_installed`, `remote_key_install_failed`, `remote_key_removed`. Der erzeugte Schlüssel heißt mit Version 9 `gatecontrol:dev-<id>`.
- **Anmeldung fehlgeschlagen:** ein `auth_failed` des Terminals merkt sich das Gerät (`lastAuthFailed`), eine gelungene Anmeldung oder die Einrichtung nimmt es weg. `adminView` hat `way` (home, vpn, agent, net, server), `auth` (password, gc_key, own_key, agent, code, failed) und `key`; die Wegdetails des Editors heißen jetzt `wayDetail`.
- **tmux beenden** (Portal, Apps, Admin-Seite): `GET devices/<id>/tmux?windows=1` (Sitzungen mit `id` und `windowList`, `kill`), `POST devices/<id>/tmux/kill { session, window? }`, `POST devices/<id>/tmux/kill-detached { sessions }` – Recht wie das Auflisten, angehängte Sitzungen nie bei „alle getrennten“. Protokoll `remote_tmux_killed`. Dialog in `RM.tmuxDialog` (Fenster aufklappen, Beenden, Schließen, alle getrennten mit Liste zum Abwählen, Rückfragen T2–T4).
- **Linux-Gerät mit Agent** (`server/enroll.js`, `ui/agent.js`, Migration `008_enroll.sql`): `POST/GET/PUT/DELETE admin/enroll[/<ticket>]` – Code, fertiger Befehl, Live-Status in vier Schritten (alle 3 s), Hinweise (kein Handshake, keine Freigabe, Recht fehlt), Platzhalter in der Liste (alle 15 s, 24 Stunden), „Neuer Code“ zieht den alten zurück. **Mit Agent verbinden:** `adoptDeviceId` – `hosts.registerLinux` stellt das von Hand angelegte Gerät um (gleiche Nummer, Name, Rechte, Verlauf, tmux-Name; Passwort und Listener weg, alte Einstellung in `config.agent_previous`); anderer Host-Schlüssel → zwei Geräte bis `merge`/`keep`. Protokoll `remote_enroll_created`, `remote_agent_adopted`. Ohne Version 9 zeigt die Zeile den Weg über „Benutzer › Gerät hinzufügen“.
- **Admin-Seite neu:** Karten oder Tabelle (`rm.devices.view` im Browser, Vorgabe bis 12 Karten), Suche, Protokoll-Chips, Filter „Status, Weg, Anmeldung“, Sortierung (Spaltenköpfe), Icon-Knöpfe mit Tooltip (Tastatur auch) und `aria-label` mit Gerätename, Menü ⋮ (tmux, Agent, Host-Schlüssel, Verlauf, Duplizieren – `POST admin/devices/<id>/duplicate`, Zugangsdaten erneuert, Auf Terminal umstellen), unter 700 px kompakte Liste mit Blatt von unten. Großer Dialog (`min(1100px, 100% − 32px)`, Höhe aus `--gc-viewport-height`) für „Gerät hinzufügen“ (Liste links, Prüfung rechts; „Linux-Gerät mit Agent“, „Windows-PC oder Android-Handy“) und „Bearbeiten“ (Abschnittsliste mit Zusammenfassung und Fehlermarke; neu „Anmeldung“ und „Agent“). Ein Linux-Gerät „ohne Code“ verbindet auch von der Admin-Seite (mit tmux-Liste).
- Mock-Host: `gc.remote` Version 9 (`opts.remote.v9`; `hostKeys.scan`, `installKey`, `testKey`, `removeKey`, `tmux.list` mit Fenstern, `tmux.kill`, `enrollment.*`, `host.remoteEnrollRedeem` / `remoteEnrollHandshake`). Texte DE/EN, Handbuch „Schlüssel automatisch einrichten“, „Linux-Gerät mit Agent“, „Neu in 1.8.0“. Tests `test/v9.test.js`.

## 1.7.2

Nur das Plugin; GateControl unverändert (Mindestversion 1.292.0, `gatecontrol.ref` bleibt).

- **Gateways eines Pools zusammen:** `GET admin/candidates` liefert zusätzlich `homes` (`server/homes.js`): die Gateways eines Failover-Pools (`pool` je Gateway aus `gc.remote.candidates`) als ein Heimnetz mit `members`, `onlineCount`/`total` und den Geräten aller Gateways – dieselbe Adresse im selben Subnetz des Pools ist ein Gerät (ohne gemeldetes Subnetz: dieselbe Adresse), Ports vereinigt, Name und Hersteller vom besten Eintrag (Gateway online, Gerät online, Name, Hersteller, zuletzt gesehen), `via` je Gateway mit dessen `ref`. Gateways ohne Pool bleiben je ein Heimnetz wie bisher. `gateways` bleibt unverändert.
- **Assistent:** ein Abschnitt „Heimnetz · Pool „…““ mit „Online (2 von 2)“ / „1 von 2 online“; das Ziel läuft über den Pool (`gateway_pool_id`, Listener `{ poolId }` – die L4-Route bekommt `target_pool_id`, der Kern wählt das Gateway). Prüfen über ein Gateway des Pools, das online ist und das Gerät sieht; Wecken über eines, das die MAC kennt (dessen `ref`), ein Gateway online zuerst. Freigegebene Dienste mit Pool-Ziel werden ebenfalls über ein Gateway des Pools geprüft.
- **Weg-Regel** (`server/way.js`): die Gateways eines Pools sind bei freier Eingabe *eine* Wahl (ein Gateway online daraus), keine Frage „Welches Gateway?“ mehr zwischen ihnen.
- **Heller Streifen beim Scrollen behoben:** Der Assistent wuchs über das Fenster, der Rahmen und mit ihm die Seite von GateControl scrollten, und der Rahmen glitt unter die klebende, halbdurchsichtige Kopfzeile von GateControl – die dort nicht abgedunkelt wird, weil das Abdunkeln der Seite die Fläche des Rahmens ausspart. Jetzt hält sich der Dialog an die Höhe aus `GC.viewport` (mindestens 420 px), nur sein Inhalt scrollt (`overscroll-behavior: contain`), Kopf mit Schritten und Fuß bleiben stehen; jeder Schritt beginnt oben.
- Texte DE/EN, Handbuch „Gerät hinzufügen“ und „Neu in 1.7.2“. Tests `test/pools.test.js`.

## 1.7.1

- **Linux-Agent herunterladen:** „Linux-Gerät einrichten“ im Portal und die Handbücher (Abschnitt „Linux-Geräte“) nennen die festen Links von `gatecontrol-linux-agent`, die immer die neueste Version liefern (`releases/latest/download/gatecontrol-agent_<arch>.deb` mit `amd64`/`arm64`/`armhf`, `gatecontrol-agent_x86_64.pkg.tar.zst`, `gatecontrol-agent_x86_64.rpm`), und die Seite mit allen Releases – statt Platzhaltern wie `./gatecontrol-agent_<version>_<arch>.deb` ohne Bezugsquelle. Im Portal holt `$(dpkg --print-architecture)` das passende `.deb`. Handbuch „Neu in 1.7.1“.
- Test `test/ui.test.js`: Portal und Handbücher enthalten die Links, keine Platzhalter mehr.

## 1.7.0

„Gerät hinzufügen“ neu (Entwurf „Gerät hinzufügen“, freigegeben mit allen 8 Empfehlungen; Vertrag `contract-geraet-v7`). Braucht GateControl mit `gc.remote` Version 7 (`candidates`, `scan`, `listenPort: 'auto'`, `wake` mit `watch`; gatecontrol#509). Mindestversion **GateControl 1.292.0** (`gatecontrol.ref` = v1.292.0). Ohne Version 7 bleibt das bisherige Formular mit Reitern.

- **Assistent in drei Schritten** (`ui/wizard.js`): Ziel aus der Liste von `GET admin/candidates` (Im VPN, Hinter Gateway „…“ mit Online-Zustand, Freigegebene Dienste, Außerhalb), Suche und Filter SSH/RDP/VNC, Geräte ohne Fernzugriffs-Ports eine Zeile tiefer; Verbindung mit gezielter Prüfung von 22, 3389, 5900, 23 (`POST admin/candidates/scan`), Weg als eine Zeile, „Zugriff“ unter „Erweitert“; Anmeldung mit Tresor-Hinweis und SSH-Schlüssel von GateControl als Vorgabe.
- **Zustände:** nicht erreichbar (Wecken über den Wächter `POST admin/candidates/wake`, ohne dass das Plugin die MAC sieht), Port zu, Gateway offline, doppelt bekannt (VPN empfohlen, Auswahl nur hier), meldet sich selbst an („Zum Gerät“), extern mit/ohne Port (Hinweisliste).
- **Weg-Regel** `server/way.js` (`POST admin/way`): VPN-Adresse → intern; Heimnetz eines Gateways → Gateway bzw. dessen Pool, Port auf dem Server automatisch (`listenPort: 'auto'`); sonst Netz des Servers bzw. Internet wie „Beide“ (Browser über den Server, Apps direkt). Die Daten behalten `access_mode`, die Fassade für die Apps bleibt gleich.
- **Bearbeiten auf einer Seite** mit Klappen und Zusammenfassung, „Ziel ändern“ (Schritt 1 und 2), `way` in `GET admin/devices/<id>`, Hinweis „Über das Gateway verbinden“ für alte Geräte mit Heimnetz-Adresse unter „Nur VPN“. Geräte, die sich selbst anmelden, behalten das Formular mit Reitern.
- **Neue Geräte:** „Im Browser verbinden“ an (alte behalten ihren Wert), zuerst nur für Admins (`access: 'admins'`), nach dem Speichern „Auch per VNC anlegen?“ mit allem vorausgefüllt.
- Fehlertext `gateway_offline`; Texte DE/EN, Handbuch „Gerät hinzufügen“ und „Neu in 1.7.0“.
- Mock-Host: `gc.remote` Version 7 (`opts.remote.v7`: `candidates`, `scan`, `listenPort: 'auto'`, `wake` mit `watch`). Tests `test/wizard.test.js`.

## 1.6.0

Stufe 4 „Linux-Agent“ (Agent `gatecontrol-agent`, Repository `gatecontrol-linux-agent`; Vertrag Stufe 4). Braucht `gc.remote` ≥ 3 (`vault.generate`, `hostKeys`, Terminal); Mindestversion **GateControl 1.289.0** (`gatecontrol.ref` = v1.289.0) – mit dem Kern-Teil für Linux (gatecontrol#506: Netz in der Antwort von `POST /api/v1/client/enroll`, `X-Client-Platform: linux` im Push, Anleitung in „Gerät hinzufügen“).

- **Linux-Geräte:** `host/register { platform: 'linux', name, appVersion, os, ssh: { offered, user, port: 22, tmux, hostKey }, desktop: { offered, kind, protocol, port, ready }, shareMode? }` → Gerät `kind: 'host'`, `platform: 'linux'`, an der VPN-Adresse (`no_vpn` ohne), `protocol: 'ssh'` (Terminal, `tmux_enabled` nach tmux) oder der Desktop (`rdp`/`vnc`). Migration `007_linux.sql` (`ssh_offered`, `ssh_user`, `tmux_version`, `host_key_*`, `desktop_*`, `os_id`). Geprüft: Konto (nicht root), Host-Schlüssel (`host_key_invalid`), Desktop-Art und -Port.
- **SSH-Schlüssel je Gerät:** `gc.remote.vault.generate` beim ersten Anmelden und bei einem anderen Konto; die Antwort gibt `host.ssh: { publicKey, from }` (Hub-Adresse) für `authorized_keys`. `key_unavailable` ohne `vault.generate`.
- **Host-Schlüssel:** `gc.remote.hostKeys.pin({ targetId: 'dev-<id>', … })` bei der Anmeldung und wenn der Herzschlag einen anderen meldet (Protokoll `remote_host_key_changed`, `source: 'agent'`).
- **Anfragen `kind: 'ssh' | 'desktop'`:** `code/redeem`, `devices/<id>/connect` und das Signal `remote.request`; SSH ist immer `control`. Erlaubt → SSH: Ticket des Terminals (`requests/<id>/connect { tmux?, record? }`, die Erlaubnis am Gerät steht für den Zugriff; der Agent fragt standardmäßig am Gerät – `gatecontrol-agent allow <id>`, „der Code genügt“ nur als bewusste Einstellung `confirm code`), danach `remote.code.void`; Desktop: Firewall öffnet **den Port des Desktop-Servers** für genau eine Adresse, dann RDP/VNC zum Gerät. `ssh_off` / `desktop_off`. „Ohne Code“: SSH direkt ins Terminal für Berechtigte.
- **Herzschlag Linux:** tmux, Desktop lauscht, VPN-Adresse, Host-Schlüssel.
- **Portal:** beim Warten auf ein Linux-Gerät der Befehl für die Person dort: „Am Gerät bestätigen: sudo gatecontrol-agent allow <id>“; die Anleitung nennt den Schritt.
- **Anzeige:** `GET devices`/Portal mit `platform: 'linux'`, `ssh: { offered, tmux }`, `desktop`; Portal: Wahl SSH/Desktop beim Code, Knopf „Desktop“ neben SSH, Anleitung **„Linux-Gerät einrichten“** für Personen mit „Eigene Geräte freigeben“; Geräte (Admin): „Linux“, Konto, tmux, Desktop, Host-Schlüssel. Neue Fehlertexte `ssh_off`, `desktop_off`, `host_key_invalid`, `key_unavailable`.
- Tests `test/linux.test.js`.

## 1.5.0

Stufe 7 „Windows teilen“. Bildschirm-Freigaben von PCs brauchen GateControl mit dem Relais `gc-screen.v1` (`gc.remote` ≥ 4), Steuern `gc.remote` ≥ 5; Maus und Tastatur, wie sie sind, und mehrere Bildschirme kommen mit `gc.remote` Version 6 (gatecontrol#504). Volle Funktion ab GateControl 1.288.0.

- **Zweiter Schalter am PC:** `host/register` (Windows) nimmt `screen: { view, control }` („Bildschirm teilen“) und `rdp.offered` („Remote Desktop erlauben“; fehlt = an, ältere Apps). Ein Gerät je App-Installation: `protocol: 'rdp'`, solange Remote Desktop angeboten wird (der Bildschirm daneben, wenn geteilt), sonst `protocol: 'screen'`. **Windows Home mit „Bildschirm teilen“ wird ein Gerät** (ohne VPN-Adresse, ohne 3389); ohne den Schalter weiter `home_edition`. Ohne Relais im Kern: `screen_unavailable` (Home) bzw. nur Remote Desktop. Beide Schalter aus = `DELETE host`. Geht ein Schalter aus, enden seine Anfragen und Sitzungen (Relais bzw. Firewall-Regeln). Migration `006_windows_screen.sql` (`screen_view`, `rdp_offered`).
- **Art der Anfrage:** `POST code/redeem` und `POST devices/<id>/connect` nehmen `kind: 'screen' | 'rdp'`. Ohne `kind`: im Browser der Bildschirm, wenn der PC ihn teilt, sonst Remote Desktop, wenn angeboten, sonst der Bildschirm – Apps vor 1.5 (`via: 'app'`, mstsc) bekommen weiter Remote Desktop. `screen_off` / `rdp_off`, wenn das Gewählte am PC aus ist; unbekanntes `kind` → `invalid`.
- **Bildschirm eines PCs wie beim Handy:** immer am PC bestätigt, auch „ohne Code“ (anders als Remote Desktop „ohne Code“); Steuern nur, wenn angefragt, die App es kann (`screen.control`), GateControl Version 5 hat **und** die Person am PC `mode: 'control'` ausdrücklich wählt – sonst Ansehen mit `modeReason` (`pc_view_only` | `server_view_only`). Erlaubt → Ticket von `gc.remote.screen` (Sender = App-Gerät des PCs), keine Firewall. `host/screen/<id>/end`, `remote.screen.end`, `remote_screen_*` wie bei Handys.
- **Anzeige:** `GET devices` / Portal: `screen: { view, control }` und `rdp` auch für PCs; Portal mit „Ansehen und steuern“ / „Nur ansehen“ / „Remote Desktop“ und Wahl der Verbindung beim Code; Geräte (Admin) mit „Windows · Bildschirm teilen“. Neuer Fehlertext `screen_off`.
- Mock-Host: `gc.remote` Version 6 (`opts.gatecontrol ≥ '1.288.0'` oder `opts.remote.v6`). Tests `test/windows-screen.test.js`.

## 1.4.0

Stufe 6 „Android steuern“. Steuern braucht GateControl mit `gc.remote` Version 5 (`gc.remote.screen` mit `mode: 'control'`, Rückkanal im Relais `gc-screen.v1`, Ereignis-Phase `mode`) und die GateControl-App für Android **aus GitHub** (Bedienungshilfe-Dienst); ohne beides bleibt es beim Ansehen wie in 1.3. `gatecontrol.ref` und die Mindestversion bleiben auf dem aktuellen master (1.286.0) – nach dem Server-Release anheben.

- **Anfrage „Ansehen und steuern“ an ein Handy:** `POST code/redeem { mode: 'control' }` und „ohne Code“ `POST devices/<id>/connect { mode: 'control' }` ergeben eine Anfrage mit `mode: 'control'` nur, wenn die App des Handys gesteuert werden kann (`screen.control` aus `host/register` / `host/state`, Migration `005_control.sql`) und GateControl Version 5 hat – sonst `mode: 'view'` mit `modeReason` (`phone_view_only` | `server_view_only`). Signal `remote.request` und `pending` tragen den Modus.
- **Die Person am Handy entscheidet jedes Mal:** `POST host/requests/<id> { decision: 'allow', mode: 'control' }` – Steuern nur, wenn angefragt **und** ausdrücklich gewählt; ohne `mode` (alte Apps, „Nur ansehen lassen“) wird es Ansehen. Das Ticket von `gc.remote.screen` bekommt genau diesen Modus; `requests/<id>/connect` nennt ihn.
- **Herabstufen:** Das Ereignis `phase: 'mode'` von GateControl (das Handy hat auf „Nur ansehen“ gestellt, die Bedienungshilfe ging aus, nur eine App geteilt) setzt Anfrage und Verlauf auf `view`; Protokoll `remote_screen_mode { mode, reason }`. `remote_request_allowed.details.mode` ist der erlaubte Modus (`asked`, wenn weniger erlaubt wurde).
- **Rechte:** unverändert – „Support-Codes einlösen“ oder Zugriff auf das Handy mit „Remote Desktops nutzen“.
- **Anzeige:** Geräte (Admin) „Bildschirm über den Server · ansehen und steuern (App von GitHub)“, Portal mit „Ansehen und steuern“ / „Nur ansehen“, Hinweis bei Handys, die nur angesehen werden können, und „Die Person am Handy erlaubt nur Ansehen.“; Verlauf mit „steuern erlaubt“ und „Auf ‚Nur ansehen‘ gestellt“.
- Mock-Host: `gc.remote` Version 5 (`opts.gatecontrol ≥ '1.287.0'` oder `opts.remote.v5`), `host.remoteScreenMode(ref, reason)`.

## 1.3.0

Stufe 5 „Android ansehen“. Für Handys braucht es GateControl ≥ 1.286.0 mit `gc.remote` Version 4 (`gc.remote.screen`, Relais `gc-screen.v1`); ohne sie bleibt alles wie in 1.2 und ein Handy bekommt `screen_unavailable`.

- **Handys aus der App:** `host/register { platform: 'android', name, appVersion, screen: { view, control }, shareMode? }` legt ein Gerät der Art `host` mit `platform: 'android'` und `protocol: 'screen'` an (ohne VPN-Adresse, ohne Firewall – das Handy verbindet sich selbst mit dem Relais von GateControl). Code, `host/state`, `host/share`, `host/access`, `DELETE host` wie bei Windows; ein Handy gilt 20 Minuten nach dem letzten Lebenszeichen als offline.
- **Anfrage und Bestätigung:** eine Anfrage an ein Handy ist immer „Nur ansehen“ (`kind: 'screen'` in Anfrage und Signal `remote.request`), auch „ohne Code“ fragt das Handy immer (`POST devices/<id>/connect` → `{ request }`). Erlaubt → Ticket des Relais über `gc.remote.screen`: das Handy bekommt die Sender-Seite in der Antwort von `POST host/requests/<id>` (`screen: { ref, expiresAt, wsPath }`), der Helfer die Betrachter-Seite aus `POST requests/<id>/connect` (`session: { ref, engine: 'screen', protocol: 'screen', mode: 'view' }`) → `GC.openSession(ref)` im Browser, `POST /api/v1/client/remote/screen-token` in einer App.
- **Ende:** `POST host/screen/<id>/end { reason: consent_denied | stopped | failed }` (Android-Abfrage abgelehnt oder vor dem Bild beendet); Ereignisse von GateControl beenden die Anfrage (`endReason`), das Handy hört `remote.screen.end`, wenn der Helfer oder das Plugin beendet hat. Schalter aus beendet ein laufendes Relais.
- **Anzeige:** Geräte (Admin) mit „Android-Handy“ und „Bildschirm über den Server · nur ansehen“, Portal mit „Nur ansehen“ und Warten auf die Bestätigung nach „Verbinden“ ohne Code, Profil-Abschnitt „Meine Geräte“. Die alten Apps sehen keine Handys.
- **Protokoll:** `remote_screen_started`, `remote_screen_ended` (`reason`, `durationSeconds`). Migration `004_screen.sql` (`requests.kind`, `screen_ref`, `screen_started_at`, `end_reason`).
- Neuer Fehler: `screen_unavailable`. Mock-Host: `gc.remote` Version 4 (`opts.gatecontrol ≥ '1.286.0'` oder `opts.remote.v4`), `host.remoteScreenStart` / `host.remoteScreenEnd`.

## 1.2.0

Stufe 3 „SSH mit tmux und Aufzeichnung“. Benötigt GateControl ≥ 1.285.0 (`gc.remote` Version 3: Terminal im Kern, `tmux.list`, `hostKeys`, `vault.generate`, Aufzeichnungen).

- **SSH im Terminal von GateControl:** Feld `ssh_engine` (`term` | `guac`) je SSH-Gerät; neue Geräte bekommen das Terminal (xterm.js im Browser, nativ in den Apps), vorhandene und übernommene bleiben bei Guacamole (Migration `003_terminal.sql`). Umstellen wählbar je Gerät, „Alle SSH-Geräte umstellen“, vorher „Im Terminal testen“ (Admin-Verbinden mit `engine: 'term'`, ein erfolgreicher Start merkt sich das Gerät: `term_tested_at`). Protokoll `remote_ssh_engine_changed`.
- **tmux:** `tmux_enabled` (Standard an) und `tmux_name` (Standard `gc-<Kurzname>`, Namen nur `A-Z a-z 0-9 _ -`, bis 32 Zeichen, vom Plugin und von GateControl geprüft). Portal: „Fortsetzen: <Sitzung>“ (Liste über `gc.remote.tmux.list`) oder „Neue Sitzung starten“. App-API `GET devices/<id>/tmux`.
- **Host-Schlüssel und Schlüssel:** die erste Verbindung im Terminal fragt nach dem Fingerabdruck, danach prüft GateControl jede Verbindung; eine Abweichung sperrt (`host_key_mismatch`, Protokoll `remote_host_key_changed`). Im Editor (Reiter Terminal): gespeicherter Host-Schlüssel, „Host-Schlüssel zurücksetzen“ (`remote_host_key_reset`), „SSH-Schlüssel erzeugen“ – ein ed25519-Schlüssel aus GateControl, das Plugin zeigt nur den öffentlichen Teil zum Eintragen.
- **Native Terminals der Apps:** `POST devices/<id>/connect { via: 'app', tmux?, record? }` → `{ session: { ref, expiresAt, engine: 'term', recording, tmux } }`; die App holt mit `ref` ein Token bei GateControl (`POST /api/v1/client/remote/term-token`) und öffnet den WebSocket `gc-term.v1`. Ein Gerät mit Guacamole öffnet keine App (`invalid`), der Browser-Schalter gilt nur für den Browser.
- **Aufzeichnung:** `recording` je Gerät (`off` | `optional` | `always`, Reiter Aufzeichnung) und je Person oder Gruppe (Spalte unter Berechtigungen); es gilt das Strengere. „Wählbar“: die Person hakt „Diese Sitzung aufzeichnen“ an; „immer“: Hinweis im Portal, auf der Sitzungsseite von GateControl und im Profil der Person, eine App muss mit `record: true` bestätigen (`recording_required`). Ohne Laufwerk bei GateControl startet eine Pflicht-Aufzeichnung nicht (`recording_unavailable`).
- **Aufzeichnungen:** Liste unter Sitzungen (Gerät, Person, Zeit, Dauer, Größe), „Abspielen“ (Abspielseite von GateControl über `GC.openSession`, nur für die Person, die abspielt) und „Löschen“; Besitzer eines PCs sehen die Aufzeichnungen ihrer PCs im Profil. Aufbewahrung `recordingDays` (Standard 30, Einstellungen). App-API `GET recordings`, `POST recordings/<id>/play`. Protokoll `remote_recording_viewed`, `remote_recording_deleted`.
- Neue Fehler: `host_key_mismatch`, `host_key_unpinned`, `tmux_unavailable`, `credential_required`, `auth_failed`, `recording_required`, `recording_unavailable`, `recording_busy`.

## 1.1.0

Stufe 2 „Windows-Schalter“. GateControl ≥ 1.284.0 (`gc.remote` Version 2: `req.user.device.vpnIp`, `hubAddress`, `peerAddress`, `from`, Signal-Topics, Fassade `wake`/`statusAdmin`/`statusAll`).

- **Windows-PCs aus der App:** App-API `host/register`, `host/state` (Herzschlag alle 60 s, 3 verpasste = offline), `PUT host/share`, `DELETE host`, `host/code`, `GET/PUT host/access`, `host/requests/<id>`, `GET/POST host/firewall`. Ein PC wird ein Gerät der Art `host` (Besitzer, App-Installation, Edition, RDP an/aus, angemeldete Person); zuerst sieht ihn nur der Besitzer (und Admins). Recht „Eigene Geräte freigeben“ nötig (`no_share_right`); Windows Home: `home_edition`, kein Gerät.
- **Codes:** 9 Ziffern (3 × 3) aus `crypto.randomInt`, ≤ 10 Minuten, einmal, nur als HMAC gespeichert; ein neuer ersetzt den alten. Raten: 5 falsche in 10 Minuten je Person → 15 Minuten `code_locked`, 30 Versuche je Stunde für den Server, 10 falsche auf einen PC → dessen Code verfällt (Signal `remote.code.void`).
- **Einlösen und Bestätigung:** `POST code/redeem` (Portal und App) → Anfrage; der PC bekommt ein stilles Signal `remote.request` mit Name und Bild, die Person dort erlaubt („Ansehen“ / „Ansehen und steuern“) oder lehnt ab; 30 Sekunden ohne Antwort → abgelaufen. `GET requests/<id>`, `POST requests/<id>/connect` (Browser → Sitzung, App → Verbindungsdaten). Recht „Support-Codes einlösen“ oder „Remote Desktops nutzen“ mit Zugriff auf den PC.
- **Ohne Code für Berechtigte:** Schalter des Besitzers (`shareMode: open`), je PC vom Admin sperrbar („„Ohne Code“ sperren“, `allow_open`). Dann `POST devices/<id>/connect` ohne Code und ohne Frage – auch für die alten Apps über die Fassade.
- **Firewall je Sitzung:** Signal `remote.firewall.open` (nur die Hub-Adresse für den Browser, nur die VPN-Adresse des Helfers für eine App, `until` ≤ 8 h), der PC meldet `host/firewall`; ohne Meldung in 15 s `firewall_timeout`. Schließen mit dem Ende der Sitzung (Ereignis von GateControl, `sessionEnd` der App), nach `until`, beim Abschalten, bei nie geöffneten Sitzungen.
- **Sichtbarkeit:** Geräte (Spalte Besitzer, „Angemeldet von der App“, Nur mit Code / Ohne Code), Portal-Tab („Code eingeben“, „Warte auf Bestätigung am Gerät …“), neue App-API `GET devices`, alte Apps nur „ohne Code“. Live über `gc.events` (`devices`).
- **Fassade:** `wake`, `statusAdmin`, `statusAll` für die Admin-API, die die Windows-App nutzt (`/api/v1/rdp/:id/wol`, `/:id/status`, `/status`).
- **Protokoll:** eigene Tabelle `share_log` (`remote_code_redeemed`, `remote_code_failed`, `remote_share_changed`, `remote_request_allowed|denied|expired`, `remote_firewall_open|close`, `remote_host_registered|removed`), Filter „Freigaben“ unter Sitzungen, die eigenen PCs und ihr Verlauf im Profil-Abschnitt.
- Neue Berechtigung `notify` mit dem stillen Signal-Topic `remote_signal` (der Admin bestätigt sie beim Update). Migration `002_hosts.sql`.

## 1.0.0

Erste Version: „Remote Desktops“ von GateControl als Shop-Plugin **Fernzugriff** (`gatecontrol-remote`), mit dem heutigen Funktionsumfang. GateControl ≥ 1.281.0 (`gc.remote` Version 1); der Kern behält guacd, die Tunnel, die Sitzungsseite, den Schlüsseltresor, die L4-Ports der Gateways und Wake-on-LAN.

- **Seite „Geräte“:** alle Einstellungen eines bisherigen Ziels – RDP, VNC, SSH, Telnet; Zugriff „Nur VPN“, „Öffentlicher Port-Forward“, „Beide“ oder „Über ein Home-Gateway“ (Gateway oder Gateway-Pool, eigener Port auf dem Server über `gc.remote.listener`); Anmeldung (Benutzername, Passwort, SSH-Schlüssel, Passphrase, Domäne, was die Apps bekommen), Anzeige, Ressourcen, Leistung, Sitzung (RemoteApp, Startprogramm, Microsoft-RD-Gateway), Wake-on-LAN, Wartungsfenster („Mo-Fr 08:00-18:00“), Erinnerung an das Erneuern der Zugangsdaten, Browser-Zugriff, Schlagwörter, Notizen. Zugangsdaten liegen nur im Tresor von GateControl, das Plugin hält den Griff. „Verbinden“ (auch nur ansehen), „Aufwecken“, „Prüfen“, „Alle prüfen“, Aus/Ein, Löschen; Kennzahlen oben.
- **Seite „Berechtigungen“:** die Rechte „Remote Desktops nutzen“ (RDP, VNC), „SSH nutzen“ (SSH, Telnet), „Support-Codes einlösen“ und „Eigene Geräte freigeben“ (die letzten beiden vorbereitet für spätere Versionen) je Gruppe und Person – „ja“/„nein“ bei der Person vor ihren Gruppen, Standard: nur „Eigene Geräte freigeben“ an; Administratoren dürfen immer alles. Darunter die Matrix Personen und Gruppen × Geräte: „Alle mit Recht“ oder „Nur ausgewählte“. „Was darf diese Person?“ zeigt Rechte und erreichbare Geräte einer Person.
- **Seite „Sitzungen“:** Verlauf der App- und Browser-Sitzungen (Gerät, Person oder Token, Weg, Dauer, Grund), offene Browser-Sitzungen beenden, Export als CSV; Aufbewahrung einstellbar. Aufzeichnung kommt mit einer späteren Version.
- **Seite „Einstellungen“:** Lizenzstand, Stand der Übernahme, eigene Grenzen (Browser-Sitzungen je Person und Gerät, zusätzlich zu GateControl), wie oft die Geräte geprüft werden, Aufbewahrung des Verlaufs.
- **Portal-Tab „Fernzugriff“:** die Geräte, die die Person erreichen darf, mit Zustand und „Verbinden“ (öffnet GateControls Sitzungsseite über `GC.openSession`; braucht der Browser einen zweiten Tipp, erscheint „Sitzung öffnen“) und „Aufwecken“. Sichtbar für Personen mit „Remote Desktops nutzen“ oder „SSH nutzen“. Live aktualisiert, wenn ein Gerät online oder offline geht.
- **Profil-Abschnitt „Fernzugriff“** (Meine Geräte im Portal): „Das darfst du (vom Admin festgelegt)“ – die vier Rechte und wie viele Geräte erreichbar sind.
- **Übernahme aus „Remote Desktops“** (Hook `legacyImport`, Datensatz `remote`): Ziele mit ihren IDs und allen Einstellungen, Zugangsdaten als Tresor-Griffe, Personen-, Gruppen- und Token-Listen, Wartungsfenster und die letzten 20 000 Sitzungen. Gateway-Ziele bekommen den Listener `route-<id>`, der den L4-Port der alten Route weiterverwendet. Wer ein Ziel bisher sah, bekommt das passende Recht – ein Recht, das ein Administrator schon entschieden hat, bleibt. „Erneut übernehmen“ ersetzt übernommene Geräte und ihren Verlauf; selbst angelegte Geräte (IDs ab 100000) bleiben.
- **Alte App-Schnittstelle** (Hook `clientFacade`, `/api/v1/client/rdp*`): Liste, Zustand, Verbindungsdaten, Browser-Sitzung, Start/Herzschlag/Ende der App-Sitzungen im alten Format – Android und Windows laufen unverändert weiter. Zugangsdaten nur über GateControl mit ECDH (`ecdh_required` ohne Schlüssel, kein RSA, kein Klartext), bei „Nur Benutzername“ ohne Passwort. Scope `client:rdp` oder `full-access`; das eigene Gerät der App fehlt in der Liste. Erst mit dem GateControl nach 1.281.0 (Feld `server` im Aufruf) – davor antwortet weiter der Kern aus seinen Tabellen.
- **Lizenz:** nur mit eigener Lizenz `gatecontrol-remote` (Monat, Jahr oder Lifetime des Plugins), nicht im GateControl-Plan und nicht in einer Server-Lifetime. Ohne Lizenz bleiben Geräte, Rechte und Verlauf; neue Sitzungen gibt es nicht (`unlicensed` mit Hinweis).
- Hintergrund (jede Minute): Geräte prüfen (alle 5 Minuten, einstellbar), App-Sitzungen ohne Rückmeldung nach 5 Minuten beenden („keine Rückmeldung der App“), Browser-Sitzungen nach einem Neustart von GateControl schließen, Verlauf aufräumen.
