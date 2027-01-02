# Drive (gatecontrol-drive)

Dateien der Familie und des Teams auf dem eigenen Speicher – auf diesem Server, einer NAS oder in S3.

## 1.38.2

Keine neue Berechtigung, keine Migration.

- **Browser aus einem Tresor entfernt:** Ist die Seite dabei noch offen, sagt sie das und schließt den Tresor.
- Kleine Verbesserungen an der Sperre der Tresore.

## 1.38.1

Weboberfläche. Keine neue Berechtigung, keine Migration.

- **Beim Sperren schließen sich auch die Fenster der Tresore**, und eingetippte Angaben werden geleert. Beim Verlassen des Tabs bleibt das
  Feld für den Wiederherstellungsschlüssel offen, bis die Sperre nach Zeit greift. Ein neuer Wiederherstellungsschlüssel bleibt stehen,
  bis du „Weiter“ wählst.
- **„Sicherheitsnummer“** heißt die Nummer zum Vergleichen jetzt überall, wie in den Apps.

## 1.38.0

- **Nicht bestätigte Inhalte in Tresoren erkennen und neu schützen:** Lässt sich ein Name oder eine Datei nicht mit dem Schlüssel des
  Tresors bestätigen, zeigt das Portal sie als „Nicht bestätigt“. Du siehst sie dir an und wählst „Reparieren“ (neu verschlüsseln)
  oder „Endgültig löschen“. Von selbst ändert sich nichts. Wer nur lesen darf, sieht die Kennzeichnung ohne diese Knöpfe.
- **Beschädigter Schlüssel in diesem Browser:** Die Seite sagt es und hilft mit dem Wiederherstellungsschlüssel oder einer neuen
  Freigabe durch ein anderes Gerät (`POST vaults/<id>/devices` mit `again: true`, nur solange ein anderes Gerät freigegeben ist).
- **Neuer Wiederherstellungsschlüssel:** im Menü ⋯ eines offenen Tresors. Der bisherige gilt, bis du den neuen gesichert hast.
- **API:** `expect: { nameCipher, rev }` bei `PATCH` und `DELETE nodes/<id>` und bei `uploads/commit` in einen Tresor: Hat sich der
  Eintrag inzwischen geändert, antwortet Drive mit `409 conflict`.

## 1.37.9

- **Gesperrt bleibt gesperrt:** Wird ein Tresor im Portal gesperrt, während er gerade öffnet, bleibt er zu, bis du „Entsperren“ wählst.
  Auch entschlüsselte Namen merkt sich die Seite dann nicht mehr. „Tresor löschen“ startet die Zeit bis zur Sperre neu.
- **Ältere Schlüssel:** Fehlt diesem Browser ein älterer Schlüssel, lässt sich trotzdem ein neuer erzeugen. Freigeben geht dann nur
  von einem anderen Gerät aus, die Seite sagt das.

## 1.37.8

- **Tresore im Portal: Sperren mitten in einer Arbeit:** Hochladen, Freigeben und neue Schlüssel arbeiten jetzt mit einer
  eigenen Kopie des Tresorschlüssels. Wird währenddessen gesperrt, wird Begonnenes richtig fertig oder gar nicht gesendet.
  Umschläge für dieses Gerät und den Wiederherstellungsschlüssel werden vor dem Senden geprüft.

## 1.37.7

- **Neuer Schlüssel eines Tresors im Portal nur nach Vergleich:** Vorher zeigt die Seite jedes andere freigegebene Gerät mit seiner
  Sicherheitsnummer und einem leeren Häkchen. Der neue Schlüssel geht genau an diese Geräte. Der Wiederherstellungsschlüssel
  wird einmal eingegeben oder neu erzeugt.

## 1.37.6

- **Neuer Tresorschlüssel schließt an den bisherigen an:** Beim Wechsel im Portal entstehen die Umschläge der Geräte so,
  dass die Apps den Anschluss erkennen (README „Kryptografie“, `wrapNext` in `ui/vaultcrypto.js`). Format wie bisher, ältere
  Apps öffnen sie wie gewohnt.

## 1.37.5

- **Apps erkennen eine eingespielte Sicherung:** `GET me` und `GET offline` nennen `restored`. Der Wert ändert sich mit jeder eingespielten
  Sicherung und sonst nie, mehr sagt er nicht.

## 1.37.4

- **Änderungsliste nach dem Einspielen einer Sicherung:** `GET changes` antwortet mit `reset: true`, wenn der Stand des Geräts neuer war als
  die Sicherung (Migration 029, Tabelle `changes_gaps`). Apps, die das Feld nicht kennen, arbeiten wie bisher.

## 1.37.3

- **Team-Ordner:** Die Nummer eines neuen Team-Ordners nimmt wie die eines Eintrags die Uhr dazu. So ist sie auch auf einem neu
  aufgesetzten Server höher als jede, zu der es auf einem Speicherziel schon einen Ordner gibt. Vorhandene Nummern bleiben.
- **Links beenden:** Lehnt GateControl das Beenden eines Links gerade ab, gilt er nicht als beendet. Die Hintergrund-Aufgabe versucht
  es alle fünf Minuten wieder.

## 1.37.2

- **Nummern werden nicht wiederverwendet** (`numbers.js`, Migration 028): Ein neuer Eintrag bekommt die höchste aus vorhandener
  Nummer + 1, je entfernter Nummer + 1 (`meta.node_seq`) und Sekunden seit 2020. Das gilt auch nach dem Einspielen einer
  Sicherung. Neue Nummern sind deshalb neunstellig, vorhandene bleiben. Team-Ordner zählen ebenso weiter (`meta.team_seq`).
  Alle Stellen, die Einträge anlegen oder entfernen, gehen durch `addNode` und `dropNodes`.
- **Endgültig gelöscht beendet auch die Links:** ebenso, wenn eine Datei auf dem NAS gelöscht oder ein Team-Ordner entfernt
  wird. In der Liste der Links bleiben sie als beendet stehen, ohne Eintrag (`nodeId: null`).
- Beim ersten Start gleicht Drive ältere Links und Vermerke einmal ab. Beendet es dabei Links, bekommen die Administratoren eine
  Mitteilung mit der Anzahl (Thema `links_ended`).
- Office: Das Zugriffs-Token gilt für den Eintrag, für den es ausgestellt wurde.

## 1.37.1

- **Speicherziel, das es nicht mehr gibt:** Entfernt ein Administrator es endgültig (GateControl, Einstellungen › Plugins ›
  Speicher), kommen die verlorenen Dateien als `removed` mit `lost: true` im Journal an. Gibt es von einer solchen Datei
  noch eine ältere Version auf dem Server, wird die neueste davon zur Datei (`sync.js` olderInstead); sonst geht der
  Knoten samt Versionen, erkanntem Text, Albumplätzen und Markierungen. Eine ältere Drive-Version hätte die Versionen
  mitgelöscht; GateControl verlangt dafür deshalb diese.
- **Behoben: „schon vorhanden“, obwohl die Bytes weg sind.** Ist das Speicherziel stillgelegt und liegt keine Kopie auf dem
  Server, meldet `POST uploads/check` die Datei als nicht vorhanden; `uploads/commit` legt denselben Inhalt (SHA-256 und
  Größe) unter derselben Medien-ID wieder ab (`gc.media.restore`): keine neue Version, keine Änderung für andere Geräte.
- Admin-Seite „Bereiche“: Zustand „Speicher stillgelegt“.
- Mit einem älteren GateControl ändert sich nichts.

## 1.37.0

- **Nichts aus einem Tresor kommt in den Papierkorb (Feature-Wort `vaultPurge`).** Wird in einem Tresor eine Datei oder
  ein Ordner gelöscht, ist er sofort und unwiderruflich weg – mit allen Versionen, den Dateien im Speicher (NAS, S3),
  Offline-Markierungen und den Nutzungen des Heim-Zwischenspeichers (`nodes.purgeTree`). Gilt auf allen Wegen: `DELETE
  nodes/<id>` (Antwort zusätzlich `purged: true`; auch ältere Apps, die „in den Papierkorb“ meinen), `ops` `trash`
  (`POST ops/check` nennt `forGood`; kein Rückgängig für diese Schritte, ein reiner Tresor-Job ohne `undoUntil`), fällig
  werdende Löschmarken, die Zeitreise eines Tresor-Ordners (Vorschau `forGood: true`), „Platzhalter entfernen“ und
  „Rückgängig“ von „Nur auf diesem Gerät“. Änderungsprotokoll: `delete` und `purge`.
- **Der Tresor-Ordner selbst** geht nur noch über „Tresor löschen“: `DELETE nodes/<id>`, eine Löschmarke und `ops` trash
  antworten `403 { reason: 'vault_delete' }` – ebenso ein Ordner, der (aus einer alten Version) noch einen Tresor enthält.
- **Papierkorb:** `GET trash` listet nichts aus Tresoren, `POST trash/<id>/restore` und `ops` `restore` antworten für
  Tresor-Knoten `404`. Was aus Tresoren noch im Papierkorb lag, löscht Drive beim Start endgültig (und in der
  Haushaltsführung alle 5 Minuten), protokolliert als `vault trash purged <Stapel> <Dateien>`.
- **Tresor löschen ohne Wiederherstellungsschlüssel:** Neuer Weg `'member'` – wer ein eigenes freigegebenes Gerät des
  Tresors hat, löscht ihn mit `confirm: 'DELETE'` allein, von jedem Gerät aus (`summary.ways` `['device', 'member', …]`,
  `via: 'member'`). Der Weg `'manage'` (Verwalter, im Familienbereich Eltern) gilt jetzt auch, solange noch Geräte
  freigegeben sind. Kinder und andere ohne eigenes Gerät: weiterhin nur mit dem Wiederherstellungsschlüssel (`403 {
  reason: 'device' }`). Gerätenachweis und Wiederherstellungsschlüssel bleiben als Wege. Abwägung im Handbuch: ein
  gestohlenes Anmelde-Token reicht für diese Personen jetzt zum Löschen (nicht zum Lesen).
- **Portal:** Im Tresor „Endgültig löschen“ mit Warnung statt „In den Papierkorb“ (einzeln, Mehrfachauswahl,
  Rechtsklick; Zeitreise im Tresor mit eigenem Hinweis); „Tresor löschen …“ aus einem nicht freigegebenen Browser mit
  „LÖSCHEN“ für Personen mit freigegebenem Gerät bzw. Verwalter/Eltern. Behoben: Das Menü ⋯ an Dateien und Ordnern im
  Tresor öffnete nicht (Skriptfehler).
- Schutz vor Erpressungstrojanern: Löschungen im Tresor zählen weiter (eine Zeile `delete` je Löschung); sein
  „Rückgängig“ kann endgültig Gelöschtes nicht zurückholen.
- Tests: `vault_purge.test.js` (neu), `vault_delete.test.js`, `portal_vault_delete.test.js`, `vault.test.js`,
  `vault_local.test.js`, `vaults_apart.test.js`; `big_speed.test.js` erlaubt die neue Abfrage über den kleinen
  Papierkorb-Index.

## 1.36.0

- **Tresor löschen: Eltern bei einem Familien-Tresor ohne freigegebenes Gerät.** Die Familie hat keinen Verwalter
  (Rolle `manage`), deshalb ließ sich ein Familien-Tresor ohne freigegebenes Gerät (`keyless`) bisher nur mit dem
  Wiederherstellungsschlüssel löschen. Jetzt dürfen ihn die **Eltern** der Familie mit der Bestätigung allein entfernen
  (`confirm: 'DELETE'`, im Portal „LÖSCHEN“ eintippen). Eltern = Gruppenrolle `parent` in der Familiengruppe von
  GateControl (`people.families`, dieselbe Quelle wie beim Einblick der Eltern in die Ordner der Kinder); Schreibrecht im
  Bereich bleibt Pflicht.
- **Gleicher Weg `'manage'`:** `GET vaults/<id>/summary` nennt für Eltern `ways: [..., 'manage']`, die Antwort `via:
  'manage'` – die Apps brauchen keine Änderung. Kinder und andere Familienmitglieder: weiterhin `403 { reason: 'manage'
  }`. Ist noch ein Gerät freigegeben, gilt für alle wie bisher nur Gerät oder Wiederherstellungsschlüssel (`403 {
  reason: 'device' }`).
- Push, Live-Ereignis und Änderungsprotokoll unverändert. **Portal:** Der Dialog sagt bei Eltern „Als Elternteil der
  Familie kannst du ihn entfernen“ (Text `p.v.delete_text_keyless_family`).
- Tests: Elternteil erlaubt (API und Portal), Kind abgelehnt, Elternteil einer anderen Familie sieht ihn nicht, mit
  freigegebenem Gerät abgelehnt (`vault_delete.test.js`, `portal_vault_delete.test.js`).

## 1.35.0

- **Tresor löschen (Feature-Wort `vaultDelete`):** `DELETE vaults/<id> { confirm: 'DELETE', deviceId + proof | recoveryAuth }`
  (gleich: `POST vaults/<id>/delete`) löscht einen Tresor **sofort und unwiderruflich** – kein Papierkorb, kein
  Rückgängig: alle Knoten (auch im Papierkorb und unter Platzhaltern verborgene), die Medien der Dateien und ihrer
  Versionen im Speicher, Verlauf, Offline-Markierungen, die Nutzungen des Heim-Zwischenspeichers, alle Schlüssel (auch
  die des Wiederherstellungsschlüssels), die Geräte, Platzhalter und offene Nachweise – in einer Transaktion über die
  vorhandenen Wege (`nodes.purgeRows`, `vault.forget`).
- **Wer darf:** Schreibrecht im Bereich und ein freigegebenes Tresor-Gerät der Person mit Gerätenachweis (`POST
  vaults/<id>/challenge` – dieselbe HPKE-Herausforderung wie `…/local/challenge`) oder der Nachweis des
  Wiederherstellungsschlüssels (`recoveryAuth`). Ist kein Gerät des Tresors mehr freigegeben, darf ein Verwalter des
  Bereichs (Rolle `manage`) ihn ohne Nachweis entfernen; ein Familien-Tresor ohne Gerät braucht den
  Wiederherstellungsschlüssel (die Familie hat keinen Verwalter). Fehler: `400 invalid { field: 'confirm' }`, `403 {
  reason: 'device' | 'proof' | 'recovery_auth' | 'manage' }`.
- **„Nur auf diesem Gerät“:** abgelehnt wie bisher, jetzt mit Liste: `409 local_only { reason: 'vault_delete', folders:
  [{ nodeId, parentId, nameCipher, keyVersion, deviceId, deviceName, platform, deviceState, state, since }] }` (nicht bei
  einem Tresor ohne freigegebenes Gerät).
- **`GET vaults/<id>/summary`:** Dateien, Ordner, Größe, Versionen, Papierkorb, Personen und Geräte mit Freigabe,
  `keyless`, `ways` (wie die Person löschen darf), `local` – für den Dialog.
- **Mitteilungen:** Push „Tresor wurde gelöscht“ (Thema `vault`) an alle Personen mit freigegebenem Gerät außer der
  auslösenden, ohne Namen (`data.drive.nameCipher` für Apps mit Schlüssel); Live-Ereignis `vault { event: 'deleted' }`
  an alle Leser des Bereichs; im Änderungsprotokoll `purge` des Tresor-Ordners ohne Namen.
- **Portal:** „Tresor löschen …“ im neuen Menü ⋯ der Tresor-Ansicht (dort auch „Sperren“) und per Rechtsklick in der
  Liste „Tresore“. Der Dialog nennt Dateien, Größe, privat oder geteilt mit der Zahl der Personen; der rote Knopf
  „Endgültig löschen“ wird erst aktiv, wenn der Name stimmt (ohne Schlüssel in diesem Browser: „LÖSCHEN“, mit dem
  Wiederherstellungsschlüssel oder als Verwalter). Bei Ordnern „Nur auf diesem Gerät“ zeigt er sie mit ihrem Gerät.

## 1.34.0

- **Familien-Alben am Fernseher ohne Anmeldung (Haushaltsgeräte, GateControl ≥ 1.329.0):** Ein Album im Bereich einer Familie erscheint im Fotorahmen eines GateControl TV ohne Anmeldung nur, wenn jemand mit Zugriff darauf es ausdrücklich für den Haushalt freigibt: `PATCH albums/<id> { household: true }` (Lesen genügt, kein Kind einer Familie), zurücknehmen mit `{ household: false }` – das darf jedes Familienmitglied mit Zugriff. Gespeichert als `albums.household_by` (Migration 027, schreibt keine Zeile: anfangs ist nichts freigegeben).
- Die Freigabe gilt nur, solange die freigebende Person das Album noch lesen darf. Verliert sie den Zugriff (Familie verlassen, Kind geworden, Bereich archiviert), zeigt der Fernseher nichts mehr davon und die Freigabe wird gelöscht; sie lebt auch nicht wieder auf, wenn der Zugriff zurückkommt. Wie bei jedem Album ohne den Arbeitsordner dieser Person, nur Vorschaubilder, `frame_on` gilt.
- Ein im Portal für die Wandtablets eingeschaltetes Album (`frame`) und Alben aus „Meine Dateien“ erscheinen weiterhin nicht am Haushaltsgerät; die einzeln freigegebenen Fotos („Für Fotorahmen freigeben“) wie bisher.
- Album-Antwort zusätzlich `household`, `householdBy`, `canHousehold`; Feature-Wort `householdAlbums`. Im Portal: Knopf „Am Fernseher ohne Anmeldung zeigen“ / „Vom Fernseher ohne Anmeldung nehmen“ im Album und ein Abzeichen.

## 1.33.0

- **Fotorahmen auf Haushaltsgeräten (GateControl ≥ 1.329.0):** Ein GateControl TV ohne Anmeldung zeigt im Fotorahmen nur die Fotos, die Personen in der App einzeln „Für Fotorahmen freigeben“ (ihr eigenes Album „Fotorahmen“) – nie ein im Portal eingeschaltetes Album, nie etwas anderes aus Drive. Nur Vorschaubilder, nie die Datei.
- `plugin.json` `app.household`: nur `GET frame`.

## 1.32.0

Tresor: „Nur auf diesem Gerät“, Stufe 1 – der Server (`server/vaultlocal.js`, Migration 026, Feature-Wort `vaultLocal`).

- **Neue Einstellung „Tresor: Nur auf diesem Gerät“** (`vault_local`, **Voreinstellung aus**): Erst einschalten, wenn die
  Android- und Windows-Apps Platzhalter zeigen – ältere Apps sehen einen solchen Ordner leer, ihr Hochladen dorthin
  scheitert mit `409 local_only` (lesbare Meldung). Ausgeschaltet bleiben bestehende Platzhalter, wie sie sind; nur neue
  gibt es nicht (`403 feature_off`).
- **Ein Ordner eines Tresors liegt nur auf einem Gerät:** Der Server behält den Ordner als **Platzhalter** (derselbe
  Knoten, verschlüsselter Name) – keine Dateien, keine Unterordner, keine Größe – und weiß nur, auf welchem Tresor-Gerät
  er liegt und seit wann. Nur in Tresoren „Nur ich“ (`409 local_shared` in Tresoren der Familie oder eines Team-Ordners),
  nur Unterordner, nicht verschachtelt (`409 local_nested`), nur von einem freigegebenen Tresor-Gerät der Person mit
  Schreibrecht.
- **Routen `vaults/<id>/local/…`:** `GET` (Liste), `POST` (Umstellen beginnen: Zustand `moving`, Sperre 30 Minuten,
  Manifest aller Knoten darunter, Zahl und Größe der Versionen und der Papierkorb-Einträge), `POST …/challenge`
  (Gerätenachweis), `POST …/<nodeId>/lease`, `DELETE …/<nodeId>` (abbrechen), `POST …/<nodeId>/commit` (mit Nachweis und
  Manifest; `409 conflict { reason: 'changed', changed, added, removed }`), `POST …/<nodeId>/undo`, `POST
  …/<nodeId>/return` und `…/return/commit` (zurück auf den Server), `POST …/<nodeId>/forget` (Platzhalter entfernen),
  `GET …/<nodeId>`.
- **Gerätenachweis:** Abschluss, Rückweg und Entfernen vom Gerät selbst verlangen eine Zufallszahl, die der Server mit
  HPKE an den öffentlichen Geräteschlüssel versiegelt (wie die Wraps, Info `gcdrive-v1:local-proof:<vaultId>:<deviceId>`),
  60 Sekunden gültig, einmal. Ein gestohlenes Anmelde-Token reicht nicht, um Tresor-Inhalt am Papierkorb vorbei zu löschen.
- **24 Stunden Sicherheitsfrist:** Nach dem Umstellen liegt der Inhalt unsichtbar auf dem Server (in keinem Papierkorb,
  nicht abrufbar, Pfade frei wie im Papierkorb), „Rückgängig“ holt ihn zurück – mit Pfaden, Versionen und den
  Papierkorb-Einträgen von damals (`nodes.local_trash`). Danach löscht der Hintergrundlauf endgültig: Medien, Versionen,
  Texte, Zeitreise, Offline-Markierungen aller Personen, Nutzungen des Heim-Zwischenspeichers (Angebote zieht der nächste
  Lauf in der nächsten Minute zurück), Büro-Sperren.
- **Sperren:** Hochladen, Ordner anlegen, Verschieben, Kopieren in einen Platzhalter, „Offline verfügbar“ für ihn →
  `409 local_only { deviceName }`; während des Umstellens jede Änderung darunter → `409 local_moving`. Ein Platzhalter
  (oder ein Ordner, der einen enthält) geht nicht in den Papierkorb, bekommt keine Löschmarke und keine Zeitreise; in
  Aufträgen (`ops`) `blocked` mit `local_only` / `local_moving`. Umbenennen und Verschieben des Platzhalters selbst
  gehen. Während des Rückwegs darf nur das GateControl-Gerät hochladen, das ihn begonnen hat.
- **Anzeige:** `local { nodeId, vaultId, deviceId, deviceName, platform, deviceState, state, since, mine, thisDevice?,
  leaseUntil?, purgeAt?, undo? }` an Platzhaltern in `GET children`, `GET nodes/<id>` und `GET changes` (`?deviceId=` →
  `thisDevice`); `GET children` eines Platzhalters ist leer und trägt `local`. Im Änderungsprotokoll ein `delete` je
  Knoten direkt darunter und `local` für den Platzhalter.
- **Kein Wächter-Alarm:** Das Umstellen zählt nicht als Massenlöschung. Stattdessen eine Mitteilung (Thema `vault`) an
  alle Geräte der Person („Ordner nur noch auf einem Gerät“, mit Gerätenamen; der Ordnername ist verschlüsselt und steht
  nicht darin) und das Live-Ereignis `vault` (`local`, `local_undone`, `local_returned`, `local_forgotten`,
  `local_cancelled`).
- **Portal:** Ein Platzhalter steht ausgegraut mit „Nur auf ‹Gerät›“; ein Klick erklärt ihn, statt ihn zu öffnen.
- Handbuch: „Diesen Ordner offline halten“ klarer erklärt (zusätzliche Kopie) gegenüber „Nur auf diesem Gerät“.
- Kein GateControl-Release nötig: nur vorhandene Schnittstellen (`gc.media`, `gc.homeCache`, `gc.notify`, `gc.events`).
- Tests: `test/vault_local.test.js` (Nachweis gegen `ui/vaultcrypto.js`, Ablauf, Sperren, Frist, Rückgängig, Rückweg,
  Entfernen, abgelaufene Sperren, nichts Lesbares auf dem Server, Migration 026), `test/portal_vaultlocal.test.js`.

## 1.31.0

„Für Fotorahmen freigeben“ und der Fotorahmen auf dem GateControl-TV.

- **Neue Routen `GET|POST|DELETE frame/photos`** (`server/frameshare.js`) für die Apps: einzelne Fotos (Knoten-IDs, ≤ 500)
  für den Fotorahmen freigeben, wieder entfernen und abfragen (`?ids=1,2,3`: welche davon freigegeben sind). Die Fotos
  liegen im eigenen Fotorahmen-Album der Person – ein gewöhnliches Album ihrer eigenen Dateien („Fotorahmen“ /
  „Photo frame“, `frame: true`), das beim ersten Freigeben entsteht; Migration 025 (`albums.frame_owner`). Im Portal
  ein Album wie jedes andere; gelöscht entsteht es beim nächsten Freigeben neu, ausgeschaltet schaltet es das nächste
  Freigeben wieder ein. Antworten: `{ album | null, ids, count }`, beim Freigeben zusätzlich `added` und `skipped
  [{ id, reason }]` (`not_found`, `not_image`, `vault`, `blocked`, `child`), beim Entfernen `removed`.
- **Nur Bilder**, die die Person liest – keine Videos, nichts aus einem Tresor, nichts vom Virenscan Gesperrtes,
  nichts aus dem Ordner eines Kindes. Ein Kind einer Familie gibt nichts frei (`403 forbidden { field: 'frame' }`,
  wie `mayFrame`).
- **`GET frame` auch für App-Geräte** (der GateControl-TV, Plattform `android-tv`, aber jedes App-Gerät der Person):
  dieselben Felder `{ on, ready, seconds, order, items [{ url, takenAt }] }`, nur aus Fotorahmen-Alben in Bereichen,
  die die Person liest, und davon nur Bilder, die sie liest (nie die privaten Fotos anderer – deren eigenes
  Fotorahmen-Album liegt in ihren Dateien). Vorschau-only-URLs, für die Person signiert. `frame_on` gilt,
  `frame_accounts` (Kiosk-Konten) nicht. Das Portal bekommt weiter keinen Fotorahmen (404); Kiosk-Geräte unverändert.
- Das eigene Fotorahmen-Album lässt den Arbeitsordner nicht weg – jedes Foto darin wurde ausdrücklich freigegeben.
- Feature-Wort **`framePhotos`** in `GET me` `features`.

## 1.30.1

„Aufräumen“ der Android-App: entschiedene Fotos bleiben entschieden.

- **`GET photos` (und jede Liste mit Foto-Einträgen: Alben, Erinnerungen, Orte, Personen) trägt `sha256`** – die
  SHA-256 des Inhalts wie am Knoten (`null`, wenn unbekannt). Die Android-App merkt sich ihre Aufräum-Entscheidungen
  (Arbeit / privat) künftig am Inhalt und schlägt ein Foto nach Verschieben, Umbenennen oder erneutem Hochladen
  derselben Bytes (neue Knoten-ID) nicht wieder vor. Bisher kannte die Fotoliste nur die Knoten-ID.
- Keine Migration, kein neues Feature-Wort: Ältere Apps ignorieren das Feld, eine App ohne es fällt auf Knoten-ID und
  Größe mit Aufnahmezeit zurück.

## 1.30.0

„Aufgaben und Erinnerungen“, Stufe 5 – an Fristen kann „Notizen & Aufgaben“ erinnern.

- **Neue Einstellung „Fristen erinnert“** (Einstellungen › Plugins › Drive, `deadline_reminders`): **Drive**
  (Voreinstellung – nichts ändert sich) oder **Notizen & Aufgaben** (ab dessen Version 1.7.0). Neu: `server/duehub.js`,
  Migration 024 (`doc_reminders.handed_at`).
  - Nichts zieht um: Die Frist bleibt an der Datei, die Erinnerung der Person (`POST deadlines/<id>/remind`) bleibt hier
    und wird hier gesetzt und entfernt. Mit „Notizen & Aufgaben“ übergibt Drive seine offenen Erinnerungen an den Hub
    (`gatecontrol-notizen:deadline_reminders`, immer die ganze Liste, ≤ 500), der sie als Aufgaben mit „Erledigt“ und
    „Später“ klingeln lässt, auch als Alarm auf dem Gerät und in „Gestern offen geblieben“.
  - **Keine doppelte Meldung:** Was der Hub übernommen hat (`handed_at`), sendet Drive nicht selbst. Der Hub fragt vor
    dem ersten Klingeln zurück (neuer Dienst `deadline_claim { v, id, userId }` → `{ ok, send }`), Drive vermerkt dabei
    „gesendet“ – eine Erinnerung kommt so von genau einer Seite.
  - **Rückfälle:** Einstellung wieder auf „Drive“ – alles ist wieder Drives (der Hub bekommt eine leere Liste und räumt
    auf). Hub nicht installiert, älter, angehalten oder er lehnt ab (Quelle Drive dort aus, Berechtigung fehlt): Drive
    sendet selbst, was fällig wird; die Statuszeile der Einstellungsseite sagt, warum. Eine Erinnerung, die beim Hub
    fällig war und älter als ein Tag ist, wird nicht nachträglich gesendet.
  - Übergeben werden nur Erinnerungen an Fristen, die nicht abgehakt sind, von Dateien außerhalb eines Tresors, die die
    Person noch liest, in den Tagen, die Drive dem Hub als Einträge meldet. Eine Erinnerung, die in weniger als 5
    Minuten fällig ist und noch nicht beim Hub liegt, bleibt Drives.
- **Tresor:** Fristen an Tresor-Dateien gibt es nicht. Zur Sicherheit prüft jetzt auch der Hintergrundlauf selbst: Liegt
  doch eine Erinnerung an einer Tresor-Datei, geht ihr Name in keine Mitteilung – weder aus Drive noch über den Hub.
- API: `Deadline.reminder.by` `'drive' | 'notizen'` (wer klingelt); Feature-Wort `deadlineHub` in `GET me`, solange der
  Hub erinnert. Die Routen `deadlines/<id>/remind` und `…/done` sind unverändert.
- Portal: „· über Notizen & Aufgaben“ an der Erinnerung („Fristen“, „Dokument-Infos“).
- Neue Berechtigung `gatecontrol-notizen:deadline_reminders` – GateControl fragt beim Update einmal danach.
- Tests: `test/duehub.test.js` (beide Plugins echt, jedes in seinem Mock-Host: Voreinstellung, Übergabe, einmal
  klingeln, Ändern / Entfernen / Erledigen in beide Richtungen, gelöschte Aufgabe, Weg zurück, Hub fehlt / älter /
  lehnt ab / gerade weg, Drive gerade weg, `deadline_claim`, Tresor, zwei Personen), `test/portal_ai_import.test.js`.

## 1.29.1

Weniger Lese- und Schreibarbeit auf einem langsamen Datenträger. Anlass: das Protokoll von GateControl („slow plugin
database statements“) auf einem Server mit langsamer Platte. Gemessen an einem Test-Drive mit 50 000 Fotos, 5 000
Dokumenten, 3 Tresoren und 200 000 Einträgen im Änderungsprotokoll (41 MB Datenbank; „gelesen“ = was SQLite mit leerem
Zwischenspeicher von der Platte holt). An der Oberfläche und an den Antworten der API ändert sich nichts.

- **Eine Seite Fotos** (`GET photos`, Alben, Erinnerungen): Die Seite wird jetzt im Index gesucht und nur ihre Zeilen
  werden gelesen. Vorher las SQLite zum Sortieren die Zeile **jedes** Fotos der Bereiche (12 MB → 4 MB je Seite; im
  Protokoll 1,1 s für 121 Zeilen).
- **Fotos unter einem Ordner und mit Arbeitsordner** (Kamera-Ordner, „Privat“ / „Arbeit“): Die Ordner eines Baums
  laufen über den neuen Index `nodes_dirs` (nur Ordner, Migration `023_dirs.sql`). Vorher baute SQLite sich in jeder
  solchen Anweisung einen Index aller Ordner selbst und las dafür alle Dateien und Ordner (25 MB → 4 MB).
- **„Heute vor X Jahren“:** die Fotos eines Tages über den Index der Aufnahmezeit (3,7 MB → 0,15 MB je Jahr).
- **Fristen** (Übersicht, `GET deadlines`, Abgleich mit „Notizen & Aufgaben“ alle 2 Minuten): von den Fristen zu ihren
  Dateien statt über jede Datei der Bereiche (56 MB → 0,7 MB; 47 ms → 0,7 ms).
- **Änderungsprotokoll der Übersicht:** Anfang und Ende einzeln (`MIN` und `MAX` je für sich) statt eines Laufs über
  das ganze Protokoll (4,2 MB → 0,02 MB).
- **Tresore außerhalb des obersten Ordners** (Hintergrundlauf, jede Minute): von den Tresoren aus statt über alle
  Dateien und Ordner (13 MB → 0,03 MB; im Protokoll einmal 5,8 s).
- **Bestand für den Zwischenspeicher im Heimnetz:** eine Abfrage der neuesten Fotos statt zwei, und nur die 13 Spalten,
  die der Bestand braucht, statt aller 39 (Antwort an das Plugin 9 MB → 2,6 MB je Lauf).
- **Schreiben nur bei Änderung:**
  - Die Zeit der Aufräumrunde (`meta housekeeping_at`) steht höchstens einmal je Stunde in der Datenbank statt alle
    5 Minuten – das war der häufigste langsame Schreibzugriff im Protokoll. Die Aufräumrunde läuft wie bisher alle
    5 Minuten; nach einem Neustart des Plugins innerhalb der Stunde läuft sie einmal sofort.
  - Zwischenspeicher: Was ein Lauf anbietet und zurückzieht, wird in **einer Transaktion** geschrieben (vorher ein
    Schreibzugriff je Datei, bis zu 250 je Lauf). „Es gibt noch mehr zu tun“ und „fehlgeschlagen, gleich noch einmal“
    merkt sich das Plugin im Arbeitsspeicher statt in `meta`; die Zeit des Laufs steht nur noch im Zustand
    (`home_cache_state`, der Schlüssel `home_cache_at` entfällt). Ein Lauf, der wie der vorige scheitert, schreibt den
    Zustand erst nach 15 Minuten wieder.
  - „Zuletzt gesehen“ der Geräte: Innerhalb von 10 Minuten nach dem Schreiben wird gar keine Anweisung mehr geschickt.
    Vorher ging sie mit jeder Anfrage einer App an die Datenbank und wartete dort auf die Schreibsperre, obwohl sie
    nichts änderte (im Protokoll bis 0,9 s). Geschrieben wird weiterhin höchstens alle 10 Minuten.
- **Migration `023_dirs.sql`:** ein Index nur über die Ordner. Das Anlegen liest die Tabelle der Dateien einmal und
  schreibt eine Handvoll Seiten (Test-Drive: 10 ms, 4 KB); eine Datei, die hochgeladen oder geändert wird, schreibt
  ihn nie.
- Tests: `test/big_speed.test.js` (Abfragepläne und dieselben Zeilen wie 1.29.0 auf denselben Daten, Migration mit
  Altdaten), `test/writes.test.js` (Schreibzugriffe).

## 1.29.0

- **Office-Dateien im Tresor ansehen (Portal):** Ein Klick auf eine Word-, Excel-, PowerPoint- oder OpenDocument-Datei
  in einem Tresor zeigt jetzt ihren Inhalt statt nur des Hinweises „lässt sich nicht sicher anzeigen“. Die normale
  Office-Vorschau läuft auf dem Server (Collabora / OnlyOffice, Umwandlung in PDF) und scheidet im Tresor aus – der
  Server bekäme den Klartext. Stattdessen liest der Browser-Tab die entschlüsselten Bytes selbst, nur im
  Arbeitsspeicher (`ui/vaultoffice.js`, eigener Code, **keine neue Bibliothek**, ~56 KB, kommt mit
  `GET viewer/vaultview`):
  - **Formate:** docx, docm, dotx, dotm · xlsx, xlsm, xltx, xltm · pptx, pptm, ppsx, ppsm, potx · odt, ott, ods, ots,
    odp, otp.
  - **Word / Writer:** Überschriften, Absätze, fett / kursiv / unterstrichen / durchgestrichen, hoch- und tiefgestellt,
    Aufzählungen und nummerierte Listen (mit Zählung), Tabellen (auch verbundene Zellen in einer Zeile), Ausrichtung,
    Seitenumbrüche als Linie. Bilder erscheinen als „[Bild]“.
  - **Excel / Calc:** jedes Blatt als Reiter, Tabelle mit Spaltenbuchstaben und Zeilennummern, Zahlen wie ihr Format
    sie zeigt (Datum, Uhrzeit, Prozent, feste Nachkommastellen, Tausenderpunkt, Währung), Wahrheitswerte, Fehlerwerte.
    **Formeln werden nie gerechnet oder gelesen** – gezeigt wird der zuletzt gespeicherte Wert.
  - **PowerPoint / Impress:** die Folien in ihrer Reihenfolge als Text (Titel, Absätze mit Ebene, Tabellen).
  - **Leseansicht, kein Layout:** Schriften, Farben, Spalten, Kopf- und Fußzeilen, Fußnoten, Kommentare, Diagramme und
    Bilder fehlen; die Ansicht sagt es über dem Dokument. Bearbeiten geht nicht.
  - **Nicht gelesen** werden die alten Binärformate (doc, xls, ppt …), RTF und iWork: ein Hinweis, der das Format
    nennt, mit „Herunterladen“ – entschlüsselt wird dann gar nichts. Kennwortgeschützte Dateien: eigener Hinweis.
  - Grenze: 32 MB je Datei; sehr große Inhalte werden gekürzt (2.000 Zeilen × 100 Spalten je Blatt, 40 Blätter,
    400 Folien, 4 Mio. Zeichen Text) und die Ansicht sagt es.
- **Office-Dateien sind nicht vertrauenswürdig – so bleibt die Ansicht sicher:**
  - **Kein HTML aus der Datei:** Der Leser liefert nur ein Modell aus Text, Ja/Nein-Marken (fett, kursiv …) und
    Zählern; die Ansicht baut daraus Elemente und Textknoten (`textContent`). Es gibt kein `innerHTML`, keinen
    HTML-Sanitizer, der etwas übersehen könnte, keine Adresse, keinen Stil und keine Farbe aus der Datei. Was eine
    Datei als `<script>…` oder `onerror=…` schreibt, steht als Text da. (Der Frame erlaubt Inline-Skripte – HTML einer
    Datei dürfte ihn nie erreichen.)
  - **Makros, eingebettete Objekte, Verknüpfungen:** `vbaProject.bin`, OLE-Objekte, `altChunk`-HTML, externe
    Beziehungen (`TargetMode="External"`), Feldfunktionen (`INCLUDEPICTURE`, DDE) und Formeln werden nie gelesen,
    geschweige denn ausgeführt oder geladen. Der Frame hat ohnehin kein Netz (`connect-src 'none'`).
  - **XML:** eigener kleiner Leser ohne DTD – eine `<!DOCTYPE>`-/`<!ENTITY>`-Deklaration beendet das Lesen („enthält
    etwas, das in einer Office-Datei nicht vorkommen darf“). Keine Entity der Datei wird je definiert oder aufgelöst
    (keine „Billion Laughs“, keine externen Entities); höchstens 256 Ebenen.
  - **ZIP:** eigener Leser (Entpacken über `DecompressionStream` des Browsers) mit Grenzen: 5.000 Einträge, 48 MB je
    entpacktem Teil, 128 MB zusammen – auch wenn die Datei kleinere Größen behauptet. ZIP64, verschlüsselte Einträge
    und andere Verfahren werden abgelehnt.
  - Wie bei jeder Tresor-Ansicht: nur im Speicher, keine URL, kein Download ohne Nachfrage; Schließen und Sperren
    überschreiben die Bytes und leeren die Ansicht.
- Texte `p.vv.office_*` (Deutsch und Englisch); `p.vv.office_note` entfällt. Keine neue Berechtigung, keine Migration,
  kein neuer Endpunkt (`GET viewer/vaultview` liefert Leser und Ansicht zusammen, weiter weit unter 1 MiB).
- **Apps:** Android und Windows zeigen Office-Dateien im Tresor weiterhin nur mit Hinweis; siehe README „Viewing vault
  files“.
- Tests: `test/vault_office.test.js` (echte Dateien aus LibreOffice in `test/fixtures/office`, präparierte Dateien:
  Skript-Text, `javascript:`-Verknüpfungen, `altChunk`, OLE, Makros, Feldfunktionen, DDE-Formeln, DOCTYPE / Entities /
  XXE, zu tiefe Verschachtelung, ZIP-Bombe, falsche Größen, ZIP64, verschlüsselte Einträge, OLE-Container,
  abgeschnittene Archive, Wiederholungen in ods) und `test/portal_vaultview.test.js` (Ansicht im Portal: nur harmlose
  Elemente und Attribute, Reiter, Folien, Hinweise, Sperren).

## 1.28.3

- **Nur Dokumentation: Windows-App und Tresor.** HANDBUCH und HANDBOOK, Abschnitt „Dateien in den Tresor legen – was
  mit dem Original passiert“: Statt „mit dem nächsten Update der Windows-App“ steht jetzt die echte Version. Die
  Windows-App (GateControl Pro) **verschiebt** Dateien ab **1.81.3** in einen Tresor und löscht das Original auf dem PC
  endgültig (nicht über den Papierkorb); ist das Original geöffnet, schreibgeschützt oder hat es sich während des
  Hochladens geändert, bleibt es erhalten und die App sagt es. README entsprechend ergänzt. Kein Code geändert, keine
  Migration.

## 1.28.2

- **Tresor im Portal: Hinweis auf das Original.** Ein Browser kann keine Datei auf dem Computer löschen – lädt man im
  Portal Dateien in einen Tresor (`ui/vault.js`, im Browser verschlüsselt), bleibt das unverschlüsselte Original liegen.
  Die Android-App (ab 1.103.1) und bald die Windows-App **verschieben** dagegen in den Tresor. Das Portal sagt es jetzt
  deutlich (Texte `p.v.upload_note`, `p.v.upload_hint`, `p.v.drop`, `p.v.drop_note`, `p.v.uploaded_n` auf Deutsch und
  Englisch):
  - **vorher** im geöffneten Tresor über der Dateiliste (nur mit Schreibrecht): „Die Dateien werden verschlüsselt in den
    Tresor hochgeladen. Das Original auf deinem Gerät bleibt erhalten – lösche es danach selbst, damit keine
    unverschlüsselte Kopie übrig bleibt.“; unter „Neu“ › „Dateien hochladen“: „Verschlüsselt – das Original bleibt auf
    deinem Gerät“; beim Hineinziehen: „Zum Verschlüsseln in den Tresor loslassen“ mit „Das Original auf deinem Gerät
    bleibt erhalten – lösche es danach selbst.“,
  - **währenddessen** derselbe Hinweis im Hochlade-Fenster,
  - **danach** im Hochlade-Fenster: „3 Dateien sind jetzt im Tresor. Bitte lösche jetzt die Originale auf deinem Gerät.
    Der Browser kann sie nicht löschen – auch nicht im Download-Ordner.“ (bis „Schließen“).
  Andere Wege vom Computer in einen Tresor gibt es im Portal nicht: eine neue Version entsteht über dasselbe Hochladen
  („Neue Version“ bei gleichem Namen), Verschieben und Kopieren bleiben innerhalb von Drive.
- Handbuch: neuer Abschnitt „Dateien in den Tresor legen – was mit dem Original passiert“ (Android, Windows, Browser).
- Tests: `test/portal_vault.test.js` prüft die Hinweise (Tresor, Menü, Ablegen, nach dem Hochladen von zwei Dateien) und
  dass außerhalb eines Tresors keiner erscheint.

## 1.28.1

- **Virenscan-Zustände in einem Rutsch:** Die nächtliche Nachprüfung von GateControl meldet jede Datei einzeln
  (Hook `mediaScanned`). Drive schrieb jede Meldung als eigenen Schreibvorgang – auf einem Datenträger mit kurzen
  Hängern dauerte ein `INSERT INTO media_scan … ON CONFLICT … DO UPDATE` bis zu 8 s, die Meldungen stauten sich, und
  GateControl wies weitere Aufrufe mit `ERR_BUSY` ab („scan state failed ERR_BUSY“, eine Warnung je Datei). Jetzt
  sammelt Drive die Meldungen (100 ms, höchstens 200) und schreibt sie in **einer Transaktion**; was während eines
  Schreibvorgangs ankommt, ist der nächste Stapel. Es schreibt immer nur ein Stapel, die Meldungen stauen keine
  Host-Aufrufe mehr.
- **Kein Schreiben ohne Änderung:** Ein Ergebnis mit demselben Zustand, `blocked` und Fund (fast jede Datei ist nachts
  wieder „sauber“) schreibt nichts – auch nicht beim Öffnen einer Datei (`check`) oder bei `gc.media.info`.
- **Datenbank beschäftigt:** `ERR_BUSY` / `SQLITE_BUSY` → derselbe Stapel nach 0,25 s, 1 s und 3 s noch einmal; danach
  warten die Dateien 30 s auf den nächsten Lauf (höchstens zehnmal, dann fragen die Aufräumrunde bzw. das nächste
  Öffnen GateControl erneut). Statt einer Warnung je Datei eine Zeile je Lauf: „scan states deferred (database busy)“
  mit `deferred`, `dropped` und `written`. Ein anderer Fehler: eine Warnung „scan state failed“ je Stapel mit `files`.
- Tests: `test/scan_writes.test.js` (ein Stapel = ein Commit, dieselben Ergebnisse noch einmal = kein Schreiben,
  `ERR_BUSY` wiederholt, `SQLITE_BUSY` auf den nächsten Lauf verschoben, aufgegeben nach zehn Läufen, ≤ 100 Parameter
  je Anweisung).

## 1.28.0

- **Erinnerungen in der Übersicht auch ohne „Heute vor X Jahren“:** Seit 1.26.0 zeigt die Übersicht nur Tage mit mehr
  als 10 privaten Fotos – an den meisten Tagen fehlte damit die ganze Kachel „Erinnerungen“ samt „Alle“. Neu in
  `GET overview`: **`memoryPicks`** – immer ein Array; `[]`, solange `memories` einen Tag hat, sonst bis zu 4 Sammlungen
  der Seite „Erinnerungen“ für heute, genau so, wie `GET memories` sie liefert (`id`, `kind`, `count`, `cover`, `from`,
  `to` und die Felder der Art). Für Abwechslung zuerst je eine Reise, Person, „Diesen Monat vor X Jahren“,
  Jahresrückblick und Ort, dann aufgefüllt in der Reihenfolge der Seite; nie `day`. Nur private Fotos wie auf der Seite.
  Neues Merkmal `memoryPicks` in `GET me`.
- **Günstig:** dieselben Abfragen wie `GET memories` (`server/memories.js` – `picks()`), nur die Titelbilder der
  gewählten Sammlungen; nur berechnet, wenn `memories` leer ist. `test/memories_speed.test.js` prüft auch die Übersicht
  mit `memoryPicks` bei 50 000 Fotos (jede Anweisung < 200 ms).
- **Portal:** Die Kachel „Erinnerungen“ zeigt an solchen Tagen die Sammlungen als Karten mit dem Titel wie auf der Seite
  „Erinnerungen“ („2024 im Rückblick“, „Hamburg“, „Mit Noah“ …), Anzahl und Titelbild; eine Karte öffnet ihre Fotos,
  „Alle“ die Seite. Aussehen und Breite (2fr) wie bisher.

## 1.27.1

- **Weniger Schreibvorgänge:** ein Eintrag in `meta` (Zwischenspeicher im Heimnetz: „neu planen“, Zustand) wird nur geschrieben, wenn sich sein Wert ändert – die Markierung „neu planen“ wurde vorher bei jeder Änderung neu geschrieben.
- Test: zwanzigmal markiert, einmal geschrieben (`writes.test.js`).

## 1.27.0

- **Fristen abhaken:** `POST deadlines/<id>/done` / `DELETE deadlines/<id>/done` → `{ deadline }` – erledigt (bezahlt,
  gekündigt …) für alle, die die Datei lesen; jede Frist trägt `done: { at, by } | null`. Eine erledigte Frist schickt
  keine Erinnerung mehr. Die Seite „Fristen“ im Portal hat dafür „Erledigt“ / „Doch nicht erledigt“. Neue Spalten
  `doc_deadlines.done_at` / `done_by`; eine neue Erkennung behält eine Frist gleicher Art und gleichen Tags und damit
  ihren Haken.
- **Fristen in „Notizen & Aufgaben“:** Ist das Plugin „Notizen & Aufgaben“ (`gatecontrol-notizen`) installiert, stehen
  die Fristen (von vor 7 Tagen bis in 180 Tagen, höchstens 1000) dort – für alle mit Drive-Zugang, die die Datei lesen;
  Fristen in Team-Ordnern als „Arbeit“ (`area: 'work'`), sonst „Privat“. Titel wie im Kalender („Kfz-Versicherung
  kündigen“), darunter der Dateiname, bei einer Zahlung der Betrag. Abhaken dort ist dasselbe wie „Erledigt“ in Drive;
  Antippen öffnet die Datei (`node/<id>`).
  - Drive schickt nur echte Änderungen (`gatecontrol-notizen:todo_changed`, Vertrag v1, Tabelle `todo_sent`): höchstens
    alle 2 Minuten im Hintergrund (wer welche Bereiche liest, wird wie in den Apps für jeden Platz ermittelt) und wenige
    Sekunden nach einer Änderung an einer Frist; viele in einem Aufruf.
  - Neue Dienste für den Hub (nur `gatecontrol-notizen`, je 600 Aufrufe pro Stunde): `todo_items` (seitenweise,
    ≤ 16 KB) und `todo_complete`.
  - Ohne den Hub ändert sich nichts: kein Aufruf, keine Einträge.

## 1.26.1

- **Doku: Tresor-Dateien offline in der Android-App.** Die App hält Tresor-Dateien, -Ordner oder den ganzen Tresor über
  die Markierungen von „Offline verfügbar“ (`PUT nodes/<id>/offline` auf Tresor-Knoten) auf dem Handy – nur den
  Ciphertext, wie ihn der Server hat; zum Entsperren ohne Netz merkt sie sich die verpackten Schlüssel des Geräts
  (`GET vaults/<id>/keys`). README (Bedrohungstabelle „Viewing vault files“, Spalte Android) und Handbuch ergänzt. Nur
  Doku – am Plugin ändert sich nichts.

## 1.26.0

- **Seite „Erinnerungen“:** `GET memories?date=` → `{ date, home, collections }` – die Sammlungen der privaten Fotos mit
  Anzahl, Titelbild (`cover`) und Zeitraum, in dieser Reihenfolge: **Heute vor X Jahren** (`day`, jedes frühere Jahr mit
  mehr als 10 Fotos an diesem Tag ± 1 Tag), **Ausflüge und Reisen** (`trip`, Tage am Stück an einem Ort mindestens 40 km
  von zu Hause, ab 10 Fotos, die neuesten 30), **Mit Noah & Co.** (`person`, benannte Personen ab 10 Fotos, höchstens 20),
  **Diesen Monat vor X Jahren** (`month`, ab 20), **Jahresrückblick** (`year`, vergangene Jahre ab 50) und **Orte**
  (`place`, ab 10, höchstens 20). Die Mindestzahlen sind Konstanten in `server/memories.js`. Zuhause ist der Ort mit
  Fotos an den meisten Tagen. `GET memories/photos?id=&before=&limit=` → `{ id, items, next }` – die Fotos einer
  Sammlung seitenweise wie `GET photos`. Neues Merkmal `memoryCollections` in `GET me`.
- **Nur private Fotos in Erinnerungen:** `GET memories`, `GET photos/memories` und die Karten der Übersicht lassen den
  Arbeitsordner, mit „Prüfen“ markierte Fotos und Team-Ordner weg – unabhängig von `workInMemories`. Die Einstellung
  bleibt und gilt nur noch für den Fotorahmen (Portal: „Arbeitsfotos nie im Fotorahmen“).
- **Übersicht:** `memories` zeigt nur Tage mit mehr als 10 privaten Fotos und trägt `id` (die Sammlung für
  `GET memories/photos`).
- **Schnell auch bei 50 000 Fotos:** eine gruppierte Abfrage auf dem neuen abdeckenden Index `nodes_memories`
  (Migration 021), die Seiten auf `nodes_taken`, `nodes_geo_place` bzw. `faces_person`. `test/memories_speed.test.js`
  prüft jede Anweisung (< 200 ms) und die Abfragepläne.
- **Portal:** „Alle“ und die Karten bei „Erinnerungen“ öffnen die neue Seite (`ui/memories.js`); eine Karte zeigt ihre
  Fotos als Kacheln, ein Klick öffnet sie in der Ansicht.

## 1.25.0

- **Nur Fotos oder nur Videos:** `GET photos` nimmt `media=image|video` – ebenso `photos/months`, `memories`,
  `classes`, `places`, `map` und `suggest`; ohne den Parameter wie bisher beides, ein anderer Wert → `400 invalid`
  (`field: 'media'`). Neues Merkmal `mediaFilter` in `GET me`.
- **Suche nach Videos:** `GET search` nimmt `media=image|video` – nur Bilder oder nur Videos (keine Ordner), auch in
  den Treffern im erkannten Text. Mit `media` darf `q` leer sein: die neuesten Bilder bzw. Videos.
- **Länge eines Videos:** `uploads/commit { durationMs }` (nur bei `video/*`; 0 oder mehr als 7 Tage: unbekannt, keine
  Zahl → `400 invalid`). Knoten und Foto-Einträge tragen `durationMs`; eine Kopie und ein Verschieben behalten sie, eine
  neue Version ohne die Angabe nicht. Migration 020 (`nodes.duration_ms`).
- **Portal:** „Alle · Fotos · Videos“ in „Fotos“ und über den Treffern der Suche; ein Video zeigt seine Länge auf der
  Kachel. Die Android-App sichert jetzt auch ältere Videos nach (siehe Handbuch).

## 1.24.1

- **Handbuch: PDFs und Texte in den Apps ansehen.** Die Android- und die Windows-App öffnen PDFs, Texte und Markdown
  normaler Dateien jetzt in ihrer eigenen Ansicht (dieselben Seiten wie die Tresor-Ansicht, der Inhalt wie bei „Öffnen“
  über `GET nodes/<id>/content`), mit „Mit anderer App öffnen“ / „Mit anderem Programm öffnen“ in der Ansicht. Office und
  sehr große Dateien wie bisher in einer anderen App. Nur Doku – am Plugin ändert sich sonst nichts.

## 1.24.0

- **Vorschaubilder im Zwischenspeicher im Heimnetz** (GateControl 1.249.0+): Drive bietet den Heim-Gateways auch
  GateControls Vorschaubilder an – die kleinen aller Bilder und Videos, die es dort anbietet, und der neuesten 8000 Fotos
  (Priorität 95), die großen der neuen, geöffneten und offline gehaltenen Bilder (45). Eine Datei ohne Vorschaubild
  bleibt draußen; ein Vorschaubild, das GateControl erst macht, kommt beim nächsten Lauf. Höchstens 12 000.
- Die Antworten der Apps tragen zu jedem angebotenen Vorschaubild den Hinweis fürs Heimnetz: `preview.lan` /
  `preview.largeLan`, in `GET photos` `previewLan` / `largeLan` – ein Aufruf `gc.homeCache.lanHints` je Antwort. Neues
  Merkmal `homeCachePreviews` in `GET me`: Die Apps schicken dann ihre LAN-Adressen (`X-GC-Local`) auch mit den Listen.
- `admin/overview` › `homeCache` zählt die Vorschaubilder getrennt (`previews`, `previewBytes`); `files` und `bytes`
  sind die Dateien allein. Migration 019 (`home_cache.preview`).
- Ein älteres GateControl: nichts davon (sein `offer` nähme die Datei statt des Vorschaubilds).

## 1.23.0

- **Erkannter Text über `save_file`:** Der Dienst `save_file` nimmt `text` (wie `uploads/commit { text }` der Apps) und
  speichert ihn als erkannten Text der Datei – die Suche und „Fragen“ finden sie über ihren Inhalt. Damit kommen die
  durchsuchbaren PDFs von „Drucken & Scannen“ (1.1.0, Texterkennung auf dem Gateway) mit ihrem Text ins Drive. Kein Text
  bei Tresor-Dateien (wie bisher), `text` kein String → `invalid`.

## 1.22.0

- **Tresor-Dateien ansehen, ohne den Tresor zu verlassen.** Bilder, PDFs, Texte und Markdown öffnen im Portal-Tab in
  einer eigenen Ansicht, nur im Speicher des Tabs entschlüsselt (README „Viewing vault files“). Bisher ließ sich eine
  Tresor-Datei im Portal nur herunterladen.
  - Bilder: mit `ImageDecoder` direkt aus den Bytes (keine URL), sonst `createImageBitmap`; auf `<canvas>` gezeichnet,
    Zoom (Einpassen, +/−, Strg+Mausrad, Doppelklick), JPEG-Ausrichtung aus EXIF.
  - PDF: Mozilla pdf.js 6.4.299 (Apache-2.0, `vendor/pdfjs`) rendert die Seiten im Frame, ohne Netz, ohne eval, ohne
    Skripte und Formulare des PDFs. pdf.js kommt erst beim ersten PDF, in Stücken unter 1 MiB (`GET viewer/pdfjs?part=`).
  - Text und Markdown als Text (Überschriften, Listen, Code), nie als HTML der Datei.
  - Die Ansicht selbst ist nicht Teil der Seite: `GET viewer/vaultview` bringt Skript, Stil und Texte beim ersten Öffnen.
  - Schließen, Sperren (von Hand, nach Zeit, beim Verlassen des Tabs) und Schließen des Tabs löschen alles: Bytes mit
    Nullen überschrieben, Bilder und Seiten geleert, pdf.js beendet. Eine Entschlüsselung, die beim Sperren noch läuft,
    bricht beim nächsten Lesen ab.
  - „Herunterladen“ bleibt der einzige Weg aus dem Tresor und fragt vorher („nicht verschlüsselt“).
  - Videos, Office-Dateien, HEIC und zu große Dateien (Bilder 64 MB, PDF 100 MB, Text 8 MB) zeigen einen Hinweis und
    werden gar nicht erst entschlüsselt. Videos spielen die Apps ab: Der Frame darf Medien nur von GateControls
    `/plugin-media/` abspielen.
  - In der Ansicht: „Tresore jetzt sperren“.
- Neu: `server/viewer.js`, `ui/vaultview.js`, `ui/vaultview.css`, `vendor/pdfjs/` (mit Lizenz). Keine neue Berechtigung,
  kein neues Feature-Flag; die Apps (Android, Windows) zeigen Tresor-Dateien ab ihren nächsten Versionen ebenfalls im
  Speicher an.

## 1.21.0

- **Bild- und Videoansicht im Portal** (`ui/viewer.js`, `window.DriveViewer`): ein Klick auf ein Bild oder Video in
  „Dateien“, in der Suche und in „Fotos“ öffnet es groß statt eines Downloads bzw. des kleinen Vorschau-Dialogs. Vor und
  zurück (Pfeile, Pfeiltasten, Wischen) durch die Bilder und Videos des gezeigten Ordners bzw. der gezeigten Fotos;
  Zoom für Bilder (Mausrad, +/−/0, Doppelklick, zwei Finger) und Verschieben im Zoom; oben Herunterladen, Teilen (wer
  darf), Details (Größe, Art, Datum, von wem, Ort in Drive, Herkunft) und das Menü der Datei. Erst die große Vorschau,
  darüber das Original; HEIC bleibt bei der Vorschau. Die Ansicht steht im Fluss der Seite in der Höhe, die das Frame
  hat (`--gc-viewport-height`), die Liste ist so lange ausgeblendet.
- **Videos direkt abspielen:** `<video controls preload="metadata">` mit der signierten URL aus
  `GET nodes/<id>/content` – GateControl beantwortet Range-Anfragen (`206`, `Content-Range`, `416`) mit dem gespeicherten
  Typ, der Browser lädt nur, was er spielt. Die Stelle bleibt, solange der Tab offen ist (je Datei und Fassung).
  Typen, die Browser selten können (MKV, AVI, WMV …: `canPlayType` leer), zeigen zuerst einen Hinweis mit
  „Herunterladen“ und „Trotzdem abspielen“; ein Abspielfehler oder ein Video ohne Bild (HEVC) sagt es ebenso.
  Vollbild, wo das Frame es darf (`document.fullscreenEnabled`; GateControl gibt Plugins mit Video-Typen
  `allow="fullscreen"` ab GateControl 1.244.0).
- **Herunterladen** von Bildern und Videos (Menü und Ansicht) lädt jetzt wirklich herunter: die Bytes über
  `GC.mediaBytes` (16 MiB je Aufruf), dann als Download des Frames; über 512 MB ein Hinweis auf „Speichern unter“ bzw.
  die Apps.
- **Virenscan:** eine gesperrte Datei (`scan.blocked`) zeigt in der Ansicht nur ihren Grund und fragt keine URL an; eine
  markierte erst nach „Trotzdem ansehen“ (das Herunterladen fragt wie bisher).
- Seitenbudget des Portal-Tabs im Test von 0,5 auf 0,6 MB (die Grenze von GateControl bleibt 1 MB).
- Tests: `test/viewer_range.test.js` (Range über die signierte URL und die App-Route, 416, Virenscan 423),
  `test/portal_viewer.test.js` (Ansicht, Tasten, Zoom, Details, Video, Virenscan, nicht abspielbar, „Fotos“).

## 1.20.1

- Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0): `HANDBUCH.md` / `HANDBOOK.md` im Paket, in `plugin.json` unter `handbook`. Ältere GateControl-Versionen ignorieren es; die Mindestversion bleibt `>=1.216.0`.

## 1.20.0
- **Zwischenspeicher im Heimnetz** (GateControl ≥ 1.231.0, neue Berechtigung `homeCache`, Feature `homeCache`,
  README „Home cache“). Heim-Gateways mit eingeschaltetem Zwischenspeicher halten Drive-Dateien im Heimnetz vor; Apps
  zu Hause laden sie von dort mit LAN-Geschwindigkeit. Drive bietet über `gc.homeCache.offer` an:
  - **Drive:** Dateien, die jemand in den letzten 30 Tagen geöffnet hat (wie „Zuletzt geöffnet“), und alles, was
    jemand „offline verfügbar“ gemacht hat.
  - **Fotos:** Originale der in den letzten 90 Tagen aufgenommenen Bilder und Videos.
  - **Tresor:** nur verschlüsselte Dateien (in 30 Tagen geholt oder offline verfügbar). Das Gateway kann sie nicht
    lesen, am Gateway standardmäßig aus.
  - Priorität: offline verfügbar 90, in 7 Tagen geöffnet 70, in 30 Tagen 60, Foto aus 30 Tagen 40, aus 90 Tagen 30.
    Welche Arten ein Gateway hält, schaltet der Admin am Gateway (Gateways › Zwischenspeicher).
- **Nur wer die Datei sehen darf:** Jedes Angebot nennt die Personen, die die Datei gerade sehen dürfen (`userIds`:
  Leser des Bereichs, Familienrollen, Kinderordner nur mit „Eltern dürfen ansehen“, Team-Ordner samt Gruppen, nur mit
  Platz). Ein Gateway hält die Datei nur, wo eine davon Geräte hat; den Hinweis bekommt nur eine davon. Gleicher Inhalt
  in mehreren Dateien ist ein Angebot.
- **Zurückgezogen** (`withdraw`) wird, was gelöscht oder im Papierkorb ist, vom Virenscan zurückgehalten wird, älter
  als seine Frist ist, in einem archivierten Team-Ordner liegt oder niemand mehr sehen darf. Zugriffsänderungen (Platz,
  Team-Ordner, Einstellung) wirken in der nächsten Minute.
- **Downloads mit `lan`:** `GET nodes/<id>/content` einer App liefert zusätzlich `lan { url, sha256, tlsSha256, exp }`,
  wenn die App im Heimnetz eines Gateways ist, das die Datei hält. Dafür schickt die App ihre LAN-Adressen als
  `X-GC-Local` oder `?local=`. Die App lädt dort mit Zertifikats-Pinning, prüft `sha256` und fällt sonst auf den
  normalen Download zurück. Nur dieser Endpunkt bekommt `lan`, auch für Foto-Originale. Das Portal im Browser bekommt
  nie einen Hinweis. Drive fragt GateControl nur bei Dateien, die es angeboten hat.
- **Offline verfügbar** (Feature `offline`, mit jeder GateControl-Version): `PUT|DELETE nodes/<id>/offline` für eine
  Datei oder einen Ordner samt Inhalt, `GET offline` listet sie. Höchstens 500 je Person (Migration 018).
- **Hintergrund:** Alle 15 Minuten (nach einer Änderung in der nächsten Minute) bringt Drive die Angebote in Ordnung.
  Erst Rückzüge, dann nach Priorität, höchstens 250 Aufrufe je Lauf, der Rest in der nächsten Minute. Unveränderte
  Angebote werden nicht erneut geschickt. Fehler einer Datei überspringen nur diese, ein anderer Fehler beendet den
  Lauf und er kommt in einer Minute wieder.
- **Admin:** Die Übersicht und die Einstellungsseite zeigen eine Zeile „Zwischenspeicher im Heimnetz: n Dateien (x GB)
  den Heim-Gateways angeboten“, nach einem gescheiterten Lauf als Warnung. `GET admin/overview` hat dafür `homeCache`.
- **Ohne `gc.homeCache`** (GateControl vor 1.231.0, Berechtigung nicht bestätigt): alles wie bisher, nur „offline
  verfügbar“ wird schon gespeichert. Die Mindestversion bleibt 1.216.0.
- Noch nicht: Vorschaubilder im Zwischenspeicher. GateControl nimmt nur eigene Media-Dateien eines Plugins an, die
  Vorschauen sind Dateien von GateControl.

## 1.19.1
- **Fotos laden wieder bei mehr als 100 Einträgen.** Den Virenscan-Zustand fragte Drive in Teilen zu 400 Dateien ab;
  GateControl erlaubt höchstens 100 Werte je Abfrage. Fotos, Alben-Cover, Freigabe-Links und Ordner mit mehr als 100
  Dateien scheiterten mit „too many parameters“. Jetzt in Teilen zu `store.CHUNK`.

## 1.19.0
- **Virenscan von GateControl** (Feature `scan`, README „Virus scan“). GateControl prüft ab der Version nach 1.222.0
  jede Datei direkt nach dem Speichern. Drive übernimmt das Ergebnis (`scan` aus `gc.media.info`) bei jedem Weg in den
  Baum – Upload, Upload-Link, NAS-Journal, Import, Mail und GateDrop, Kopie, Office – und merkt es sich je Datei
  (Migration 017, `media_scan`). Jede Datei in einer Antwort trägt dann `scan { state, blocked, finding }`, ebenso
  Foto-Einträge. Ältere GateControl-Versionen liefern kein `scan`: Dann fehlt das Feld und es ändert sich nichts.
  Die Mindestversion bleibt 1.216.0.
- **Später fertige Prüfungen** (große Dateien, nächtliche Nachprüfung mit neuen Signaturen, Freigabe oder Löschen durch
  einen Admin) kommen über den neuen Hook `mediaScanned`. Jede Änderung steht als `op: 'scan'` im Änderungsprotokoll
  und löst das Live-Ereignis aus. Dateien, die noch „Wird geprüft“ sind, fragt die Hintergrundpflege erneut ab, falls
  ein Hook verloren ging.
- **Gesperrte Dateien** (`blocked`: Quarantäne, Prüfung läuft, nicht prüfbar und blockiert) haben keine Vorschau.
  Inhalt, Versionen, Office, Freigabe-Links und Mails `give_file`/`share_link` antworten `423 scan_pending | quarantined
  | scan_blocked` mit verständlichem Text. ZIPs und Links einer Auswahl lassen sie weg (`skipped`, Grund `blocked`), der
  Fotorahmen zeigt sie nicht, Kopien behalten den Zustand.
- **Portal:** Kennzeichen „Wird geprüft …“, „Gesperrt – Schadsoftware“, „Gesperrt – nicht prüfbar“, „Warnung –
  Schadsoftware“ und dezent „Nicht prüfbar“. Ein Klick auf eine gesperrte Datei öffnet ihr Menü mit dem Grund, ohne
  Vorschau, Download, Office oder Teilen. Eine nur markierte Datei fragt vor dem Herunterladen. Ein vom Virenscan
  abgelehnter Upload zeigt „Datei abgelehnt – Schadsoftware gefunden.“
- Für die Apps: Felder, Codes und Texte im README „Virus scan“.

## 1.18.1
- Behoben: „Wer ist das?“ im Portal zeigte nach „Nächste Person“ wieder eine Person, die die Runde schon hatte. Es nahm
  die erste Person ohne Namen außer der gerade benannten aus `GET people`. Jetzt ist es eine Runde wie in der
  Android-App: Wer gezeigt wurde (benannt, ausgeblendet, zusammengeführt oder übersprungen), kommt in ihr nicht wieder,
  auch wenn das Neuladen scheitert (dann gilt die zuletzt geladene Liste). Neu sind „Überspringen“ und am Ende „Alle
  durchgesehen“ mit „Zurück“. Übersprungene bleiben unter „Wer ist das?“ für die nächste Runde.
- Die Seite einer Person benennt nur sie: danach „Fertig“ statt „Nächste Person“.
- Nur das Portal; der Server und die Schnittstelle bleiben gleich.

## 1.18.0
- **Übersicht als neuer Einstieg** (Feature `overview`, README „Overview“). Drive hat jetzt drei Seiten: Übersicht,
  Dateien und Fotos. `GET overview` liefert alles für die Übersicht in einer Anfrage: Zu erledigen, Zuletzt geöffnet,
  Erinnerungen, Personen, Orte, Neu in Familie und den Speicher. Leere Teile fehlen. Mit einigen tausend Dateien
  antwortet sie in deutlich unter 300 ms.
- **Zu erledigen:** die nächsten drei Fristen ab heute (wie `GET deadlines`) mit ihrer Anzahl, die Fotos zum Prüfen und
  die Mail-Anhänge „Zum Ablegen“ mit dem Ordner-Vorschlag. Die Anhänge kommen über Mails Dienst `tofile_count`
  (Mail ≥ 1.7.0). Der Administrator bestätigt die neue Berechtigung beim Update. Ohne Mail fehlt die Zahl (`null`).
- **Zuletzt geöffnet:** Drive merkt sich, welche Dateien eine Person in der App, am PC oder im Portal öffnet,
  herunterlädt oder im Office öffnet (Migration 016, `recent_opens`). Dafür rufen die Clients nichts Neues auf. Öffnet
  eine App ihre schon geladene Kopie, meldet sie das mit `POST nodes/<id>/opened` (`204`, ohne erneuten Download). Was ein
  PC für einen abgeglichenen Ordner holt, zählt nicht, ebenso Fotos, Videos und Tresor-Dateien. Bis es genug Öffnungen
  gibt, füllt Drive mit den zuletzt geänderten bzw. hochgeladenen Dateien der Person auf.
- **Neu in Familie:** was andere in den letzten 14 Tagen in Familie und Team-Ordnern hinzugefügt oder geändert haben,
  zusammengefasst je Person, Ordner und Stunde („Marc hat 14 Fotos hinzugefügt“).
- **Erinnerungen, Personen, Orte:** die Tage vor einem, zwei, … Jahren mit Titelbild und Anzahl, bis zu acht benannte
  Personen und die Zahl der unbenannten, die drei häufigsten Orte mit einem Bündel für die kleine Karte.
- **Portal:** Oben steht der Umschalter Übersicht | Dateien | Fotos. Drive öffnet auf der Übersicht, ein Direktlink
  öffnet weiter seine Datei bzw. seinen Ordner. Die Übersicht ist ein Raster aus Kacheln wie unter Windows, auf dem Handy
  einspaltig. Fotos zeigt nur noch die Bilder: Erinnerungen und das Band „N Fotos zu prüfen“ sind weg, die Zahl steht am
  Chip „Prüfen“. Karte und Personen stehen oben.

## 1.17.0
- **Fristen auch in den Mail-Kalender** (Feature `deadlineMailCalendar`, README „Deadlines into a calendar of Mail“).
  Fristen aus Dokumenten können jetzt außer in den Familienkalender auch in einen Kalender des Mail-Plugins (ab 1.6.0)
  eingetragen werden: Outlook/Microsoft 365, GMX/Web.de über CalDAV oder die eigenen GateControl-Kalender. Drive nutzt
  dafür nur Mails Dienste `calendar_list` und `calendar_add`. Der Administrator bestätigt sie beim Update
  (`permissions.services`). Ohne Mail läuft Drive wie bisher.
- **Ziel pro Person und Bereich** (`deadlinesTarget`): `null` (nicht eintragen), `{ kind: 'family' }` oder
  `{ kind: 'mail', calendarId, label }`. Ein Mail-Kalender gehört immer einer Person, darum wählt jede Person ihr Ziel
  selbst, auch im Bereich Familie. Gesetzt wird es mit `PATCH areas/<id> { deadlinesTarget }` oder
  `PUT deadlines/targets`, gelesen mit `GET deadlines/targets`. `GET deadlines/calendars` liefert die Auswahl.
- **Übergang:** Der Bereichsschalter `deadlinesToCalendar` bleibt die Vorgabe „Familienkalender“ für alle ohne eigene
  Wahl. So geht nichts verloren und es wird nichts umgeschrieben. Ältere Apps sehen `deadlinesToCalendar` (an, solange ein
  Ziel gesetzt ist). Schalten sie um, gilt ihr Schalter und die eigene Wahl der Person entfällt.
- **Automatisch:** Neu erkannte Fristen kommen in das Ziel der Person, deren Upload bzw. „Erkennen“ sie gefunden hat.
- **Von Hand:** `POST deadlines/<id>/calendar { target }`. Im Mail-Kalender steht als Notiz der Dateiname mit „In Drive
  öffnen“. Es gilt die Erinnerung für ganztägige Termine des Kalenders, Drives eigene Erinnerung bleibt. Eine Frist trägt
  `calendar { eventId, at, target { kind, label } }` (der neueste Eintrag) und `calendars` (alle). Fehler:
  `409 mail_unavailable { reason }`.
- **Portal:** In den Drive-Einstellungen heißt die Zeile je Bereich „Fristen aus Meine Dateien“ bzw. „Fristen aus
  Familie“. Mit Mail zeigt sie das Ziel („Nicht eintragen“, „Familienkalender“, „Outlook.com · Kalender“) und öffnet die
  Auswahl, nach Konto gruppiert. „In Kalender eintragen“ fragt nach dem Ziel, das des Bereichs steht oben; danach steht
  dort „Im Kalender · …“.
- Migration 015: `doc_calendar` je Person, Frist und Ziel (bisherige Einträge: Familienkalender), `deadline_targets`.

## 1.16.0
- **Orte und Personen in den Fotos** (Features `photoPlaces` und `photoPeople`, README „Places and people“). Bilder gehen
  dafür an niemanden: die Handys lesen den Aufnahmeort (EXIF) und erkennen Gesichter auf dem Gerät; Drive speichert
  Koordinaten, Ortsnamen und Gesichtsmerkmale (Zahlen) und gruppiert sie. Personen und Namen gehören jeder Person selbst.
- **Orte:** `uploads/commit { geo: { lat, lon } }` und `PUT nodes/<id>/geo { lat, lon } | { none: true }` (Orte
  nachtragen, `GET photos?unlocated=1`). Fotos und Knoten tragen `geo { lat, lon, place { key, name, district, region,
  country } }` und `located`. `GET photos/places` (Orte nach Anzahl), `GET photos/map?bbox=&zoom=` (Bündel je Zoomstufe,
  höchstens 200), Filter `place=`, `bbox=`, `districts=1`. Einstellungen `keepGeo` (Standard an) und `DELETE photos/geo`.
  `stripGeoOnShare` gibt es nicht: Links liefert GateControl selbst aus, Drive kann die Bytes einer Datei nicht ändern.
- **Ortsnamen offline aus GeoNames** (`cities1000`, © GeoNames, https://www.geonames.org, Lizenz **CC BY 4.0**): auf
  Name, Position, Land, Region und deutschen bzw. englischen Namen gekürzt (`server/places.txt.gz`, 2,7 MB), geladen beim
  ersten Bedarf, der nächste Ort über ein Raster – kein Dienst, kein Netz. Stadt bzw. Gemeinde mit Ortsteil, Namen auf
  Deutsch, wo GeoNames sie hat.
- **Personen:** `PUT nodes/<id>/faces { model: 'sface-2021dec', faces }` (Vektoren der Geräte, YuNet + SFace),
  `GET photos?unfaced=1`, `GET people` mit Fortschritt, `GET|PATCH people/<id>` („Zusammen mit“, Orte, Jahre, unsichere
  Treffer; ein Name, den schon eine andere Person trägt, führt beide zusammen), `POST people/<id>/merge`,
  `GET people/<id>/similar` („Sieht aus wie …“), `GET people/<id>/uncertain`, `POST people/<id>/confirm`,
  `POST faces/<id>/move`, Filter `person=` und `with=people`. Der Server gruppiert bei jedem `PUT faces` schrittweise
  (Mittelpunkte je Person im Speicher, Schwellen `same` 0,42, `maybe` 0,30, `merge` 0,45). Einstellungen `people`
  (Standard aus; Ausschalten löscht alle Gesichtsdaten → `deleted`) und `peopleKids` (Ordner der Kinder, Standard aus).
  Änderungen an Personen schreiben die Op `people` ins Änderungsprotokoll.
- **Suche:** `q` findet auch Personen und Orte (Stadt, Ortsteil, Region, Land – Deutsch und Englisch, ohne Akzente, auch
  der Wortanfang); jedes Wort muss passen: „mama hamburg“. `search` nennt `people` und `places`.
  `GET photos/suggest?q=` liefert Vorschläge beim Tippen (Personen, Orte, Bildinhalte).
- **Portal:** die Suche mit Marken (Person, Ort) und Vorschlägen, Ergebnis nach Tagen mit Ortsteil, rechts Karte und
  Ortsteile; „Karte“ (OpenStreetMap über GateControl, `ui.maps`, mit Bündeln und dem Hinweis auf GeoNames),
  „Personen“, eine Person („Ist das auch …?“, „Zusammen mit“, Orte), „Wer ist das?“ mit „Sieht aus wie …“ und in den
  Einstellungen „Orte und Personen“ mit „Alle Gesichtsdaten löschen“.
- `plugin.json` `ui.maps: true`. Migration 014 (`geo_places`, `persons`, `faces`, `face_scans`, `face_rejects`, Spalten
  für den Ort an `nodes`, Schalter in `photo_settings`).

## 1.15.0
- **Dienste für GateControl Mail.** Drei neue Dienste und zwei Erweiterungen von `save_file` (README „Services for
  other plugins“):
  - `suggest_folder { mediaId, name, from?, subject?, date? }` → `{ suggestion: { folderId, areaId, path, where, name,
    confidence, reason }, kind?, title?, sha256Exists }` – wohin ein Mail-Anhang gehört: die Regel der Person für den
    Absender („Immer für diesen Absender“, `rule`), der Ordner, in den die Dateien des Absenders zuletzt kamen
    (`learned`), KI für Dokumente (`ai`, nur Bereiche mit KI, das Bild nur wenn erlaubt), die Art des Dokuments nach
    Name und Betreff (`kind`, ein Ordner wie „Rechnungen“). Nur Ordner mit Schreibrecht, nie ein Tresor.
    `sha256Exists`: dieselbe Datei liegt schon in einem lesbaren Bereich.
  - `save_file` mit `source { plugin, label, ref }`: die Datei zeigt ihre Herkunft („Aus Mail von Stadtwerke, 03.11.“) –
    jeder Datei-Knoten trägt `source` mit `appLink` `gatecontrol://plugin/gatecontrol-mail/message/<ref>`, das Portal
    zeigt sie in der Vorschau. `learn { from, always? }` merkt sich Absender → Ordner.
  - `give_file { nodeId }` übergibt eine lesbare Datei (bis 50 MB, kein Ordner, kein Tresor) an den Aufrufer
    (`gc.media.handOver`).
  - `browse { area?, folderId?, dirs? }` → `{ folder, items, next }`: der Inhalt eines lesbaren Ordners für die Auswahl
    in Mails Portal („Aus Drive“, „Anderer Ordner“); nie das Innere eines Tresors.
  - `share_link { nodeId, expiresDays (1…90, Standard 14), password? }` → `{ url, expiresAt }`: ein Download-Link über
    GateControls öffentliche Links (nur mit Schreibrecht, nie Tresor). GateControl hält einen Link höchstens 30 Tage –
    längere Wünsche enden dann; `password` ist die PIN des Links (4 bis 8 Ziffern).
- **Neue Berechtigung – Admin bestätigt beim Update:** `permissions.services` nennt zusätzlich
  `gatecontrol-mail:new_draft`. GateControl erlaubt eine Übergabe von Dateien (`give_file`) nur an ein Plugin, dessen
  Dienst der Gebende nennt.
- **Braucht GateControl ≥ 1.216.0:** jeder Dienst hat `maxPerHour: 600` – 600 Aufrufe je Stunde und aufrufendem
  Plugin statt der gemeinsamen 60 (GateControl bis 1.215 lehnt das Feld ab).
- Migration 013 (`filing_rules`, `node_sources`).

## 1.14.0
- **KI in Drive (D1–D5).** Die KI schlägt nur vor, übernommen wird mit einem Tipp. Alles läuft über den KI-Anbieter von
  GateControl wie „KI für Dokumente“ (Einstellung *doc_ai*); ohne ihn sind die Funktionen ausgeblendet. Nie Tresor-Dateien,
  nur Dateien, die die Person lesen darf.
- **Neue Berechtigung – Admin bestätigt beim Update:** `permissions.services: ["gatecontrol-familie:calendar_add"]` (Fristen
  in den Familienkalender). Der Zweck der KI-Anfragen nennt jetzt auch Fragen und Scans.
- **Fristen und Familienkalender (Feature `deadlineCalendar`):** neue Fristarten `warranty` (Garantieende) und `renewal`
  (Vertragsverlängerung – das Datum ist der letzte Tag zum Kündigen). `GET deadlines` trägt `doc { kind, title, sender,
  amount, currency }`, `foundAt` und `calendar`. `POST deadlines/<id>/calendar` legt über den Dienst `calendar_add` des
  Plugins Familie einen ganztägigen Termin für die Person an („Kfz-Versicherung kündigen“) → `{ deadline }` mit
  `calendar { eventId, at }`; einmal je Person. Familie nicht da oder verweigert: `409 familie_unavailable { reason }`.
  Pro Bereich `PATCH areas/<id> { deadlinesToCalendar }` (Standard aus): neue Fristen kommen von selbst in den
  Kalender der Person, die hochgeladen oder „Erkennen“ gewählt hat, sonst des Bereichsbesitzers.
- **Fragen an die Dokumente (Feature `docAsk`):** `POST ask { q, area? }` → `{ status: 'answered' | 'not_found', answer,
  sources [{ nodeId, name, path, areaId, page, quote }], terms, areas, deadline }`. Die Frage allein geht an die KI
  (Suchbegriffe), Drive sucht ohne KI im erkannten Text und in den Dokument-Infos, die besten 8 Dateien gehen als
  Ausschnitte (≤ 2 000 Zeichen) an die KI; eine Quelle zählt nur mit einem Zitat, das wirklich darin steht. Nur Bereiche
  mit „KI für Dokumente“, nie der Papierkorb. Höchstens 30 Fragen je Stunde und Person (`429 rate_limited`).
- **Scans werden Dokumente (Feature `scanDocs`):** `POST scans/classify` (gedruckt, Handschrift, Tabelle, Whiteboard –
  erst der Text, das Bild nur wenn nötig und erlaubt), `POST scans/convert` erzeugt eine Excel-Datei (Kopfzeile fixiert,
  Zahlen als Zahl, Datum als Datum, Spaltenbreiten, Summenzeile als Formel), eine Word-Datei (Überschriften,
  Stichpunkte, Aufgaben als Checkliste, „Offen“, das Whiteboard-Foto obenauf bzw. der handschriftliche Scan als letzte
  Seite) oder den Text eines durchsuchbaren PDFs (mit Bildern auch das PDF selbst, der Text unsichtbar darüber) – selbst
  geschrieben, ohne Fremdbibliothek. GateControl lässt Plugins keine eigenen Dateien anlegen: die App bzw. das Portal
  lädt die erzeugten Bytes hoch und legt sie mit `POST scans/save` ab (erkannter Text → Suche und Fragen; Original
  behalten oder in den Papierkorb). Einstellung *scan_keep_original* (Standard an). Jede KI-Anfrage von Fragen und Scans ist so
  begrenzt, dass die Antwort unter 60 s bleibt.
- **Fotos nach Inhalt finden (Feature `photoSearch`):** `PUT nodes/<id>/labels { labels, source: 'device' }` – die
  Bildbegriffe, die das Handy erkannt hat; `GET photos?q=` findet Fotos mit deutschen Wörtern (≈ 400 ML-Kit-Begriffe mit
  Synonymen, auch Wortanfang und Mehrzahl) und liefert `search { terms, labels, total, chips }`; `GET photos?unlabeled=1`
  für das Nachtragen; Foto-Items tragen `labeled`.
- **Portal:** „Dateien | Fragen“ unter der Suche (Frage mit Enter, Antwortkarte mit Quellen und Zitat, „Frist in den
  Familienkalender“, „nichts gefunden“ mit „Gesucht nach“), „Fristen“ nach Monat mit „In den Familienkalender“ und
  „Erinnern“, „In Dokument umwandeln“ für Bilder und PDF-Scans („Scan prüfen“: Word, Excel, PDF mit Vorschau, Name,
  Ordner, „Original-Scan behalten“, Kostenzeile), „Fotos nach Inhalt suchen“ mit den Chips „+ Meer“; in den
  Drive-Einstellungen „Neue Fristen in den Familienkalender“ je Bereich.
- D4 (Ablegen gleich nach dem Scan) ist nur in den Apps – der Server bleibt dafür unverändert.
- Der Familienkalender braucht **Familie ab 1.15.3** (nimmt `calendar_add` von Drive an). Ein älteres Familie verweigert
  Drive (`forbidden`): „In den Familienkalender“ antwortet dann mit `409 familie_unavailable { reason: 'forbidden' }` und
  `deadlineCalendar` verschwindet für 6 Stunden aus `GET me` (dann wird es wieder versucht).

## 1.13.0
- **Arbeitsfotos getrennt (Feature `photoClasses`):** Die Handys ordnen ein neues Foto nach dem WLAN, in dem es
  aufgenommen wurde (Firma / Zuhause), oder nach ihrer eigenen KI ein – beides nur auf dem Handy. Drive hält, was alle
  Geräte und das Portal teilen:
  - **Arbeitsordner je Person:** `GET|PUT photos/settings` → `{ workFolder, workSubfolders, workInMemories, folder }` –
    ein Ordner, in den man schreibt (auch ein Team-Ordner), kein Tresor, nicht `Bilder/Kamera-Uploads` oder ein Ordner
    darüber (`400 invalid { field: 'workFolder', reason }`). Auf allen Geräten dieselbe Einstellung.
  - **Prüfen-Marker:** `POST photos/review { ids, review, hint? }` (hint = KI-Wahrscheinlichkeit „Arbeit“ in %), Rechte
    wie Schreiben, alles oder nichts. `review: { hint }` an Knoten und Foto-Items, op `review` im Änderungsprotokoll.
    Verschieben in den oder aus dem Arbeitsordner (auch als Sammel-Auftrag, auch ein Ordner mit Fotos darin) beendet
    den Marker.
  - **Klassen:** `class=work|private|review` an `GET photos` und `photos/months`, Zähler `GET photos/classes`; Foto-Items
    tragen `work` (die Tasche).
  - Erinnerungen und Fotorahmen lassen den Arbeitsordner weg, solange `workInMemories` aus ist (Standard).
  - Keine neue Berechtigung.
- Portal: Chips „Alle | Privat | Arbeit | Prüfen (N)“, Hinweisband „N Fotos zu prüfen – aufgenommen außerhalb von Firma
  und Zuhause“, gelbes Fragezeichen und blaue Tasche an den Kacheln; sind alle ausgewählten Fotos zu prüfen, stehen
  „Arbeit“ und „Privat“ vorne (mit dem KI-Hinweis des Handys), sonst „Zuordnung“. Snackbar „N Fotos → Ziel“ mit
  „Rückgängig“. Drive-Einstellungen: Abschnitt „Arbeitsfotos“ mit dem Arbeitsordner.

## 1.12.2
- **Sammel-Aufträge antworten sofort:** `POST ops` und `POST ops/<id>/undo` arbeiteten bis zu 5 s innerhalb der
  Anfrage am Auftrag, bevor sie antworteten – in den Apps drehte der Knopf im Dialog „Ziel wählen“ so lange, und der
  Fortschritt erschien erst, als der Auftrag fast fertig war. Jetzt legt die Anfrage den Auftrag an und antwortet
  gleich: ein kleiner Auftrag ohne Kopie (höchstens 50 Knoten samt Ordnerinhalt) bekommt höchstens 0,3 s und kommt
  meist fertig zurück (`done`), jeder andere kommt `running` zurück und läuft direkt nach der Antwort im Serverprozess
  weiter (nach einem Neustart im Hintergrundlauf) – das Live-Ereignis `op` meldet den Fortschritt mit den Dateien.
  Kopien laufen nie mehr in der Anfrage (bisher nur Dateien über 16 MB nicht).
- Die Antwort trägt die Dateien des Auftrags (`op.files`, höchstens 50 wie das Live-Ereignis), damit die Apps sie
  von Anfang an zeigen.
- Das Live-Ereignis kann vor der Antwort ankommen: Clients behalten einen beendeten Stand (`updatedAt`). Das Portal
  tut das jetzt (sonst blieb die Karte des Auftrags stehen) und zeigt die Snackbar mit „Rückgängig“ trotzdem. Eine
  Kopie, deren Bytes das Portal bringt, erfährt es über das Ereignis (der Server meldet, sobald alles auf Bytes wartet).
- Behoben: Ein Auftrag, der angelegt wurde, während der Serverprozess gerade nach laufenden Aufträgen schaute, wartete
  bis zum nächsten Hintergrundlauf. Der Fix aus 1.12.1 (ein Auftrag endet immer nach dem letzten Element) bleibt.

## 1.12.1
- Behoben: Ein Sammel-Auftrag endete nicht, wenn die Zeit seiner Anfrage (5 s) oder eines Abschnitts im Serverprozess
  bzw. Hintergrundlauf gerade während des letzten Elements ablief (langsames Speicherziel, z. B. 5 Dateien
  verschieben). Er blieb `running` mit `done == total` – ohne letztes Live-Ereignis `op`, ohne Rückgängig und belegte
  einen der 5 Plätze je Person. Die Elemente selbst waren verschoben. Der Auftrag endet jetzt immer nach dem letzten
  Element; so hängengebliebene Aufträge beendet der Hintergrundlauf.
- **Die Dateien eines Auftrags:** `GET ops/<id>?files=1` liefert `op.files` – je Element `{ seq, nodeId, name, size,
  isDir, state: 'waiting'|'running'|'done'|'skipped'|'failed', reason?, bytesDone? }` (bei Kopien die Dateien und die
  gewählten Ordner; Tresor: `name` null, `nameCipher`) – höchstens 500 ab kurz vor dem gerade laufenden, der Rest in
  `filesMore`. `GET ops?files=1` und das Live-Ereignis `op` tragen höchstens 50 je Auftrag. Das laufende Element hat
  keine `bytesDone` (Fortschritt ohne Maß). Ohne `files=1` bleibt alles wie bisher.

## 1.12.0
- **Mehrere auf einmal (Server, Feature `bulk`):** Verschieben, Kopieren, Papierkorb, Wiederherstellen und endgültig
  Löschen einer Auswahl als ein Auftrag mit Fortschritt, Abbrechen und Rückgängig.
  - `POST ops/check` zeigt vorher Anzahl, Größe, gleiche Namen am Ziel (zusammengeführte Ordner mit ihrem Inhalt,
    „gleicher Inhalt“) und was nicht geht (`forbidden`, `root`, `into_itself`, `same_folder`, `encrypted`, `locked`,
    `not_found`) samt Platz am Ziel.
  - `POST ops` mit `onConflict` `version` (Standard) / `rename` / `skip`; gleicher Inhalt am Ziel gilt als erledigt und
    wird nie doppelt gespeichert. `GET ops`, `GET|DELETE ops/<id>`, `POST ops/<id>/undo` (15 Minuten), Live-Ereignis
    `op`. Kleine Aufträge sind in der Antwort fertig, große laufen im Serverprozess weiter und nach einem Neustart im
    Hintergrundlauf. Grenzen: 10 000 Knoten, 5 laufende Aufträge je Person, Speicherplatz (`507 quota`).
  - **Kopieren** ist neu: Dateien mit ihrem aktuellen Inhalt, Ordner mit allem darin. GateControl kann Mediendateien
    nicht kopieren – die Bytes bringt ein Gerät (`POST ops/<id>/transfers`), Ordner, leere Dateien und gleicher Inhalt
    kommen sofort. Änderungsprotokoll, Live-Ereignis, Schutz vor Erpressungstrojanern und Abgleich sehen Kopien wie
    neue Dateien; KI für Dokumente nach der Einstellung des Bereichs.
  - Rechte je Element; Kopieren braucht nur Leserecht an der Quelle. Tresore: nichts hinein oder hinaus, der
    Tresor-Ordner selbst nie; innerhalb desselben Tresors Verschieben, Kopieren (Ciphertext unverändert) und Löschen.
- **ZIP einer Auswahl** (`POST zip`, Feature `zip`): ein Ordner oder bis zu 20 Dateien, gestreamt von GateControl über
  einen Link von 15 Minuten, der in keiner Liste steht.
- **Ein Link für mehrere Dateien** (`POST links { nodeIds }`, Feature `multiLink`): bis zu 20 Dateien; Ordner dabei:
  `400 invalid { reason: 'mixed' }`. Kommt eine der Dateien in den Papierkorb, endet der Link.
- Portal: **Mehrfachauswahl wie am Desktop** – Checkboxen mit Kopf (alle / einige / keine), Klick wählt (der Name
  öffnet wie bisher), Strg / Umschalt, Strg+A, Esc, grüne Aktionsleiste, Rechtsklick-Menü, Strg+X / C / V, Entf, F2,
  Ziehen auf Ordner in der Liste und im Menübaum (mit Strg: kopieren), Tastenkürzel-Zeile; „Ziel wählen“, „Gleiche
  Namen am Ziel“, Auftragskarten mit Abbrechen, Snackbar mit „Rückgängig“, „neu hier“. Fotos: Strg / Umschalt, „Alle“ /
  „Keine“ je Monat, ZIP, Verschieben, Löschen.
- **Mit GateControl ≥ 1.215.0:** Kopieren läuft ganz auf dem Server (`gc.media.copy`, Feature `copyServer`,
  `transfer: 'server'`) – auch wenn alle Apps zu sind; wartende Kopien eines älteren GateControl gehen nach dem Update
  dort weiter. ZIP und ein Link für mehrere gehen für jede Auswahl (Ordner als ihre Dateien mit Pfad, Feature
  `zipMixed`).
- Behoben: Links endeten bei mehr als 100 auf einmal verschobenen oder gelöschten Knoten nicht (zu viele Parameter je
  Abfrage).
- Datenbank-Migration `010_ops.sql`; keine neue Berechtigung.

## 1.11.0
- **Tresore nur im Menü (wie bei OneDrive):** Tresor-Ordner liegen immer im Wurzelordner ihres Bereichs und erscheinen
  nicht mehr unter den Dateien. Neues Feature `vaultsApart` in `GET me`.
  - `GET nodes/<id>/children` lässt Tresor-Ordner weg (`total` passt dazu); `vaults=1` listet sie wie bisher, innerhalb
    eines Tresors ist alles wie bisher. Neu `dirs=1`: nur Ordner (ohne Tresore), nach Name, jeder mit `hasDirs` – für
    den Ordnerbaum im Menü.
  - `POST vaults`: `parentId` bestimmt nur den Bereich, der Tresor kommt in dessen Wurzelordner (ältere Apps
    funktionieren weiter). Tresor-Ordner lassen sich nicht mehr verschieben (`400 invalid { field: 'parentId' }`),
    umbenennen und löschen wie bisher; Wiederherstellen aus dem Papierkorb und Zeitreise lassen sie oben.
  - Tresor-Ordner älterer Versionen in Unterordnern ziehen beim Start und im Hintergrund (idempotent) in den
    Wurzelordner ihres Bereichs – mit Verlauf, Änderungsprotokoll (`move`) und Live-Ereignis; die Pfade der Dateien
    folgen. Die Verschlüsselung hängt nicht am Elternordner, Namen und Inhalte bleiben lesbar.
- Portal: **Menü mit Ordnerbaum** (Persönlich / Gemeinsam, aufklappbar, der offene Ordner hervorgehoben), **Tresore**
  nur dort, unten eine Icon-Leiste (Papierkorb, Speicher, Geräte, Geteilte Links, Fristen, Importieren, Vorfälle,
  Einstellungen). „Neu“ mit Neuer Ordner, Hochladen, Ordner hochladen und **Neuer Tresor** („Wer darf ihn öffnen?“:
  Nur ich, Familie, Team-Ordner). **Tresor-Sperre:** öffnen mit „Entsperren“, sperrt nach 1 / 3 / 5 / 15 Minuten ohne
  Nutzung, beim Verlassen und immer beim Schließen des Tabs (Schlüssel und Namen vergessen). **Drive-Einstellungen**
  als eigene Seite (Sicherung, Tresore, KI für Dokumente pro Bereich – aus den Ordner-Werkzeugen hierher –, Ansicht,
  Benachrichtigungen). Gerätebestätigung per WebAuthn gibt es im Portal nicht (der Rahmen hat einen opaken Ursprung).
- Keine neue Berechtigung, keine Datenbank-Migration, weiterhin GateControl ≥ 1.208.0.

## 1.10.0
- **Fotos sind Dateien (wie bei OneDrive):** Bilder und Videos liegen in ihren Ordnern und erscheinen auch in der
  Dateiansicht; „Fotos“ ist nur eine Ansicht über alle Bilder und Videos. Neues Feature `photosFolder` in `GET me`.
  - `GET photos`, `photos/months` und `photos/memories` nehmen `folder=<Knoten-ID>`: nur dieser Ordner und alle
    Ordner darunter (Leserecht nötig, sonst `404`; Tresor `409 encrypted`; Datei, ungültige ID oder Ordner außerhalb
    von `area` `400 invalid { field: 'folder' }`).
  - `camera=1`: dasselbe für die **Kamera-Uploads**, den festen, sprachunabhängigen Ordner `Bilder/Kamera-Uploads` in
    „Meine Dateien“ (die Foto-Sicherung der Apps legt darunter `<Jahr>/<Monat>` ab). Gibt es ihn nicht, sind die
    Antworten leer. `folder` und `camera` zusammen: `400 invalid { field: 'camera' }`; `camera` mit einem anderen
    Bereich als „Meine Dateien“: `400 invalid { field: 'area' }`. `photos/memories` nimmt jetzt auch `area`.
  - Neu: `GET photos/camera` → `{ folder: { id, path, areaId } | null }` und `POST photos/camera` → `{ folder, created }`
    (legt fehlende Ordner an wie `POST nodes`, mit Rechteprüfung, Änderungsprotokoll und Live-Ereignis; eine Datei im
    Weg: `409 exists`).
  - Tresor-Inhalte erscheinen nie, auch nicht über `folder` oder `camera`.
- Portal: Schalter „Nur Kamera-Uploads“ auf der Seite „Fotos“ (nur mit `photosFolder`; gemerkt, solange der Tab offen
  ist). Bilder und Videos bleiben in der Dateiansicht sichtbar.
- Keine neue Berechtigung, keine Migration, weiterhin GateControl ≥ 1.208.0.

## 1.9.0
- **Tresor-Ordner (Ende-zu-Ende verschlüsselt):** Inhalte und Namen verschlüsseln die Geräte, der Server bekommt nur
  Chiffretext, Größen, Zeitpunkte, öffentliche Schlüssel und verpackte Schlüssel. Neue Tabellen `vaults`,
  `vault_devices`, `vault_wraps` und die Spalten `vault_id`, `name_cipher`, `key_version` an `nodes` (Migration 009).
  - API: `POST|GET vaults`, `GET vaults/<id>`, `GET vaults/<id>/keys?deviceId=` (nur eigene Geräte),
    `GET|PUT vaults/<id>/recovery`, `GET|POST vaults/<id>/devices` (Freigabe-Anfrage, Push-Thema `vault`),
    `POST vaults/<id>/devices/<deviceId>/approve`, `DELETE vaults/<id>/devices/<deviceId>`, `POST vaults/<id>/rotate`.
  - Knoten im Tresor: `encrypted`, `vaultId`, `nameCipher`, `keyVersion`; der Klarname ist opak (32 Hexzeichen, auch
    auf der NAS). `POST nodes`, `uploads/commit` und `PATCH nodes/<id>` nehmen `encrypted`, `nameCipher`,
    `keyVersion`; ein veralteter Schlüssel ergibt `409 stale_key`.
  - Kryptografie: X25519-Geräteschlüssel, Tresor-Schlüssel per HPKE (RFC 9180, DHKEM(X25519), HKDF-SHA256,
    AES-256-GCM) je Gerät verpackt, Namen und Inhalte mit AES-256-GCM (1-MiB-Blöcke, Header `GCDV`),
    Wiederherstellungsschlüssel im Format des Vault-Plugins (56 Zeichen Crockford-Base32 mit Prüfbytes); wer sich damit
    selbst freischaltet, weist ihn mit `recoveryAuth` nach (der Server kennt nur dessen SHA-256).
    Sicherheitszahl zum Vergleichen beim Freigeben. Genaue Beschreibung im README, feste Testvektoren in
    `test/vault-vectors.json`.
  - Wer den Bereich verliert, dessen Geräte werden widerrufen und der Tresor verlangt einen neuen Schlüssel
    (`needsRotation`). Neue Dateien bekommen ihn, ältere bleiben für die Übrigen lesbar.
  - Kein Tresor-Inhalt in Vorschau, Textsuche, Suche, öffentlichen Links (`409 encrypted`; ein Ordner-Link auf einen
    Ordner, in dem ein Tresor entsteht, endet mit `endedWhy: 'vault'`), Alben, Fotorahmen und Office.
  - Die KI für Dokumente (1.8.0) liest keine Tresor-Datei: Sie kommt nicht in die Warteschlange, `GET nodes/<id>/insight`
    liefert `status: 'off'`, `POST nodes/<id>/insight` und `…/insight/apply` antworten `409 encrypted`. Fristen gibt
    es dort keine, sie erscheinen nicht in `GET deadlines` und nehmen keine Erinnerung (`409 encrypted`).
  - Der Import (1.8.0) schreibt nie in einen Tresor: Ein Ziel im Tresor ergibt `409 encrypted`, ein laufender Job mit
    einem solchen Ziel endet mit `failed` / `encrypted`. Der Erpressungsschutz filtert dort nicht nach Entropie. Papierkorb, Versionen und Zeitreise (auch der
    verschlüsselte Name) funktionieren weiter.
  - Portal (braucht GateControl ≥ 1.211.0 für `GC.keys` und `GC.mediaBytes`): „Tresor-Ordner“ anlegen
    (Wiederherstellungsschlüssel einmal anzeigen, kopieren oder als Textdatei speichern), öffnen, Dateien
    verschlüsselt hochladen und entschlüsselt herunterladen, umbenennen, Freigabe anfragen, mit dem
    Wiederherstellungsschlüssel öffnen, andere Geräte freigeben, den Schlüssel erneuern. Der Geräteschlüssel ist nicht
    exportierbar.
- **Office im Browser (WOPI-Host für Collabora Online und OnlyOffice):** neue Einstellung `office_url`, neues
  Zugriffsziel „Office-Server“ für die Discovery. „Im Browser bearbeiten“ im Portal (`POST nodes/<id>/office`,
  neuer Tab über `GC.openTab`).
  - CheckFileInfo, GetFile, PutFile (neue Version), Lock, Unlock, RefreshLock, GetLock (Tabelle `office_locks`).
  - Prüfung der Proof Keys, wenn die Discovery welche liefert.
  - Das `access_token` gilt 4 Stunden für eine Datei, eine Person und ein Recht; bei jedem Aufruf werden die Rechte
    erneut geprüft.
  - Braucht GateControl ≥ 1.211.0 (`permissions.publicEndpoints`). `me.features` enthält `office` nur, wenn alles
    eingerichtet ist.
- **Neue Berechtigungen – der Admin muss beim Update zustimmen:**
  - `permissions.publicEndpoints`: Der Office-Server erreicht die WOPI-Endpunkte ohne Portal-Sitzung, nur mit einem
    kurzlebigen Token pro Datei und Person; Bodies bis 512 MB werden als Medien gespeichert.
  - Das Heimnetz-Zugriffsziel `office`: Darüber wird die Discovery gelesen. Der Admin weist es nach dem Update unter
    Plugins › Drive › Zugriffsziele zu.
  GateControl zeigt beide Berechtigungen beim Update an. Ohne Zuweisung des Zugriffsziels und ohne `office_url` fehlt
  nur das Feature `office`, alles andere läuft.
- `me.features`: `vault`, `office`.
## 1.8.0
- **KI für Dokumente** (Feature `docAi`): Für neue Dokumente schlägt die KI Art, Titel, Datum, Absender, Betrag, einen
  Zielordner des Bereichs, einen Dateinamen und Fristen vor. Nichts passiert automatisch – übernommen wird per Klick.
  - Nutzt den KI-Dienst von GateControl ≥ 1.214.0 (`gc.ai`, neue Berechtigung `ai` mit Text und Bildern). Ohne ihn, wenn der Admin
    das Plugin dort sperrt oder die neue Einstellung `doc_ai` aus ist, fehlt `docAi` in `GET me` `features`, Knoten haben
    kein `insight` und `GET nodes/<id>/insight` antwortet `status: 'off'`.
  - Datensparsam: gesendet wird der erkannte Text (`uploads/commit { text }`), nie die Datei. Bilder ohne Text (nur JPEG,
    PNG, WebP, GIF) nur, wenn GateControl „Bilder an KI senden“ erlaubt – automatisch nur mit der neuen Einstellung
    `doc_ai_images` (Standard aus), sonst auf Wunsch (`POST nodes/<id>/insight`). HEIC- und PDF-Scans nur als Text.
  - Kosten: höchstens eine Erkennung je Fassung (`rev`), keine Wiederholung ohne Anlass (neue Fassung oder `POST …/insight`),
    die Warteschlange arbeitet der Hintergrund ab – höchstens drei Erkennungen je Lauf.
  - `GET nodes/<id>/insight` → `{ status, kind, title, date, sender, amount, currency, suggestion { folderId, folderPath,
    name } | null, deadlines, error, at }`; `POST nodes/<id>/insight`; `POST nodes/<id>/insight/apply { name?, folder? }`
    → `{ node, insight }` (ein belegter Name wird zu „… (2)“). Jeder Dateiknoten trägt `insight { status, kind }`.
  - Pro Bereich an oder aus: `PATCH areas/<id> { docAi }`, `GET me`/`GET areas` liefern `docAi` je Bereich. Standard: aus
    in Kinderordnern, sonst an.
  - Rechte: Lesen genügt zum Ansehen und für eigene Erinnerungen; Erkennen, Übernehmen und Umschalten brauchen Schreibrecht.
- **Fristen:** `GET deadlines?from=&to=`, `POST deadlines/<id>/remind { daysBefore }`, `DELETE deadlines/<id>/remind`.
  Erinnert wird über Drives eigene Mitteilung (neues Thema `deadline`) am Tag minus N Tage, je Person. Das Familie-Plugin
  bietet keinen Erinnerungsdienst, den ein anderes Plugin aufrufen darf – deshalb erinnert Drive selbst.
- **Import aus Google Drive und OneDrive** (Feature `cloudImport`): neue Portal-Seite „Importieren“ – Konto verbinden,
  durchsuchen, Dateien oder ganze Ordner wählen, Zielordner wählen.
  - Nutzt die Cloud-Konten von GateControl ≥ 1.213.0 (`gc.cloud`, neue Berechtigung `cloudImport`) und die neue
    Einstellung `cloud_import`. Das Portal öffnet die Anmeldung mit `GC.openUrl` und wertet die Rückkehr aus
    (`cloud=connected` bzw. `cloud=error&cloudError=…`); danach laufen wartende Importe weiter. Eine abgelaufene
    Verbindung (`error: 'auth'`) zeigt „Neu verbinden“.
  - Aufträge laufen im Hintergrund als die Person, setzen nach einem Abbruch dort fort, wo sie waren, und zeigen ihren
    Fortschritt (Live-Ereignis `import`).
  - Ordnerstruktur und Änderungsdatum (`mtime`) bleiben erhalten. Ein vorhandener Name wird zur neuen Version, gleiche
    Bytes werden übersprungen, ein gleichnamiger Ordner wird weiterverwendet.
  - API: `GET import/sources`, `POST import/connect`, `DELETE import/connections/<id>`, `GET import/browse`,
    `POST|GET import/jobs`, `GET import/jobs/<id>`, `POST import/jobs/<id>/resume`, `DELETE import/jobs/<id>`.
- Der Hintergrund läuft jetzt jede Minute (`permissions.background.intervalSeconds: 60`); das Aufräumen bleibt bei alle
  5 Minuten.
- Neue Fehlercodes: `feature_off` (403), `unsupported` (422), `cloud_auth` (409), `cloud_error` (502), `rate_limit` (429),
  `too_large` (413), `job_limit` (409).
- Migration `008_insights_imports.sql`.
- **Hinweis:** Die neuen Berechtigungen `ai` und `cloudImport` verhindern das automatische Update – der Admin muss 1.8.0
  bestätigen.

## 1.7.0
- **Zeitreise:** Ein Ordner lässt sich mit allem darin auf einen Zeitpunkt zurücksetzen.
  - `GET nodes/<id>/timetravel?at=` zeigt vorher, was passiert: `restore`, `revert`, `move`, `trash`, Beispiele,
    `limited`, `historySince`, zusätzlich `lost`, `ops` und `max`. `POST nodes/<id>/timetravel { at }` führt es aus
    und antwortet mit `restored`, `reverted`, `moved`, `trashed`, `failed`, `lost` und `before`.
  - Gelöschtes kommt aus dem Papierkorb, Dateien bekommen die Fassung von damals, Namen und Ordner werden wie damals,
    seitdem Neues kommt in den Papierkorb. Endgültig gelöscht wird nichts.
  - „Rückgängig“ ist eine Zeitreise auf `before`.
  - Dafür ist Schreibrecht auf den Ordner nötig. Der Schutz vor Erpressungstrojanern beobachtet die Zeitreise nicht.
  - Ab 1.7.0 merkt sich Drive vor jeder Umbenennung, Verschiebung und Wiederherstellung den alten Stand (Tabelle
    `node_log`). Ältere Umbenennungen kann die Zeitreise nicht zurückdrehen (`limited`).
  - Fassungen, die älter sind als die Versionsaufbewahrung (`versions_days`, `versions_max`), sind weg. Die Vorschau
    zählt sie als `lost`.
  - Fassungen, die eine Zeitreise anlegt, behält Drive für ihr Rückgängig mindestens so lange wie den Papierkorb –
    egal was `versions_max` und `versions_days` sagen.
- **Aufnahmedatum:** `uploads/commit { takenAt }` (ISO-8601 oder Millisekunden). Ein falsches Format ergibt `400`
  mit `field: 'takenAt'`. Mehr als einen Tag in der Zukunft oder vor 1900 wird ignoriert.
  - Jeder Knoten hat `takenAt`: das gesendete Datum, sonst `mtime`, sonst den Zeitpunkt des Hochladens. Bei Ordnern
    ist es `null`.
  - Das Portal liest beim Hochladen das EXIF-Aufnahmedatum aus JPEGs, sonst nimmt es das Dateidatum.
- **Fotos** (`GET photos`, `photos/months`, `photos/memories`) und **Alben** (`GET|POST albums`,
  `GET|PATCH|DELETE albums/<id>`, `POST|DELETE albums/<id>/items`).
  - Im Portal gibt es die neuen Seiten „Fotos“ (Zeitleiste nach Monaten, „Vor einem Jahr“, Mehrfachauswahl) und
    „Alben“ (Titelbild, Umbenennen, Herausnehmen, Löschen).
  - Ein Album gehört zu einem Bereich. Wer den Bereich lesen kann, sieht das Album; wer dort schreiben darf, darf es
    ändern.
- **Fotorahmen am Wandtablet:** Alben mit `frame: true` laufen als Diashow im neuen Portal-Abschnitt „Fotorahmen“
  (Tab „Zuhause“) – nur auf Kiosk-Geräten.
  - Kiosk-Geräte erreichen nur `GET frame`, alles andere von Drive ist für sie gesperrt.
  - Sie bekommen nur Vorschaubilder in Anzeigegröße, ohne Namen. Das braucht **GateControl ≥ 1.210.0** (Adressen nur
    für das Vorschaubild), davor zeigt der Rahmen einen Hinweis.
  - Den Rahmen darf einschalten, wer im Bereich des Albums schreiben darf – nie ein Kind, im Familienbereich nur
    Eltern und Admins.
  - Neue Einstellungen: `frame_on`, `frame_seconds`, `frame_order`, `frame_accounts`.
- **Speicher:** `GET storage[?all=1]` liefert die Belegung je Bereich (bei Admins mit „alle“ auch je Person), die
  größten Dateien und Duplikate. `POST storage/versions/prune` räumt alte Versionen auf (nur Admins und Verwalter).
  - Im Portal gibt es die Seite „Speicher“ mit Duplikaten zum Behalten oder Löschen (in den Papierkorb).
  - Die Admin-Übersicht zeigt eine kurze Speicher-Zusammenfassung.
- Behoben: Ordner mit mehr als etwa 100 Einträgen ließen sich nicht in den Papierkorb legen oder endgültig löschen.
  GateControl nimmt höchstens 100 Parameter je Datenbankbefehl, Drive teilt die Listen jetzt auf.
- `features` in `GET me` enthält zusätzlich `timeTravel`, `takenAt`, `photos`, `albums`, `frame` und `storage`.
- Migration `007`. Keine neuen Rechte, das Update kommt automatisch.

## 1.6.0
- **Direktlinks ins Portal:** `GET me` liefert `links: { node, drive }` – absolute Adressen des Drive-Tabs im Portal,
  `node` mit dem Platzhalter `{id}` (z. B. `https://gc.example.de/portal?drive={id}#plg-gatecontrol-drive`). Apps
  ersetzen nur `{id}`. Ohne bekannte Adresse ist `links` `null`.
  - Die Adresse kommt aus der neuen Einstellung „Adresse von GateControl für Direktlinks“ (`portal_url`) oder aus der
    öffentlichen Adresse, auf der GateControl seine Links baut. Drive lernt sie aus der Adresse eines geteilten Links
    (beim Anlegen, sonst höchstens einmal pro Stunde über `gc.publicLinks.list`).
  - Das Portal öffnet beim Laden den Knoten aus `drive=<id>` seiner Frame-Adresse: ein Ordner öffnet sich, bei einer
    Datei ihr Ordner, die Datei wird markiert und angezeigt. **GateControl 1.208.0 reicht den Parameter noch nicht an
    den Frame weiter** – bis dahin öffnet der Link den Drive-Tab.
  - Neu im Aktionsmenü: „Direktlink kopieren“.
  - Mitteilungen (`link_upload`, `child_view`, `guard`) tragen `data.link` und den Knopf „Öffnen“ (`open_portal`).
- **Ordner hochladen im Portal:** „Ordner hochladen“ (`<input webkitdirectory>`) neben dem Ziehen ganzer Ordner. Die
  Unterordner entstehen, auch leere, dazu der Gesamtfortschritt. Leere Dateien gehen wie bisher per `size: 0`.
- **Schutz vor Erpressungstrojanern** (Einstellung „Schutz vor Erpressungstrojanern aktiv“, Standard an):
  - Drive beobachtet je Gerät, was eine App ändert: neue Dateien, neue Fassungen, Umbenennen und Verschieben, Löschen
    (auch das verzögerte Löschen der Sicherung, `?after=`).
  - Verdächtig ist, wenn ein Gerät im Zeitfenster (`guard_minutes`, 10 Minuten) viele bestehende Dateien überschreibt,
    umbenennt oder löscht (`guard_files`, 50, oder `guard_percent`, 20 % eines Bereichs mit mindestens 20 Dateien) und
    mindestens die Hälfte davon ein Merkmal zeigt. Neue Dateien zählen nie – viele Fotos hochladen ist kein Angriff.
  - Merkmale: bekannte Endungen von Erpressungstrojanern oder eine neue, zufällige Endung; der Hinweis des Geräts, dass
    der Inhalt zufällig aussieht (`uploads/commit { entropy }`, 0–8); Originale, die kurz nach einer gleichnamigen Datei
    mit anderer Endung gelöscht werden.
  - Dann wird das Gerät gesperrt. Schreibende Anfragen antworten mit `423 { code: 'device_locked', error:
    'device_locked', incident }`, Lesen geht weiter. Die Person und die Admins bekommen eine Mitteilung mit Direktlink,
    dazu kommt das Live-Ereignis `guard { incident }`.
  - `GET me` nennt `guard { on, locked, incident }` für das fragende Gerät und `incidents` (offene Vorfälle der Person).
  - `POST guard/incidents/<id>/undo` setzt jede Datei auf den Stand vor dem Vorfall zurück und gibt das Gerät frei:
    Fassung, Name und Ordner kommen zurück, Gelöschtes kommt aus dem Papierkorb, Löschmarkierungen enden, neu
    Angelegtes kommt in den Papierkorb.
    `POST …/release` gibt das Gerät nur frei. Beides dürfen die Person und Admins, beides ist idempotent.
  - Im Portal erscheint ein auffälliges Banner mit Beispielen, „Rückgängig machen“, „War ich – freigeben“ und „Alle
    Änderungen“. Admins sehen die Seite „Vorfälle“, die Admin-Übersicht zeigt gestoppte Geräte ganz oben.
- `features` in `GET me` enthält zusätzlich `links` und `guard`.
- Migration `006`. Keine neuen Rechte, das Update kommt automatisch. Neu sind fünf Einstellungen und das
  Mitteilungsthema `guard`.

## 1.5.0
- **Geräte:** PCs und Handys, die Ordner mit Drive sichern oder abgleichen, melden sich jetzt an.
  - `PUT devices/<id> { name, platform?, version? }` meldet ein Gerät an oder aktualisiert es (zuletzt gesehen). Die
    `id` vergibt das Gerät selbst und behält sie. Sie gilt je Person.
  - Gerätenamen sind je Person eindeutig, ohne auf Groß- und Kleinschreibung zu achten. Ein zweiter „PC“ heißt
    „PC (2)“. So teilen sich zwei PCs mit gleichem Hostnamen nicht mehr denselben Ordner.
  - Jedes Gerät bekommt seinen Ordner „Meine Dateien › Geräte › <Name>“. Die Antwort enthält ihn als
    `folder { id, name, path, where }`. Ein vorhandener Ordner mit diesem Namen, den kein anderes Gerät nutzt, wird
    übernommen (das hat eine ältere App angelegt). Wird ein Gerät umbenannt, zieht sein Ordner mit.
  - `GET devices` liefert meine Geräte mit Ordnern und letzter Sicherung. `PUT devices/<id>/folders` speichert die
    Ordnerliste (`localPath`, `mode: 'backup' | 'sync'`, `nodeId`, `lastBackup`). `DELETE devices/<id>` vergisst ein
    Gerät, seine Dateien bleiben.
  - Im Portal gibt es die neue Seite „Geräte“ mit den Ordnern, der letzten Sicherung und „Gerät vergessen“.
- **Verzögertes Löschen:** `DELETE nodes/<id>?after=<Sekunden>` (höchstens 365 Tage) legt die Datei oder den Ordner
  erst später in den Papierkorb. `PATCH nodes/<id> { deleteAt }` setzt den Zeitpunkt genau, `deleteAt: null` hebt ihn
  auf.
  - Bis dahin bleibt alles normal sichtbar. Der Knoten trägt `deleteAt`, `deletedOnDevice` (Name des Geräts) und
    `deleteMarkedBy`. Das Änderungsprotokoll schreibt dafür `mark` und `unmark`.
  - Eine neue Fassung, eine zurückgeholte Version, Umbenennen, Verschieben oder etwas Neues im markierten Ordner hebt
    die Markierung auf.
  - Der Hintergrundlauf legt fällige Knoten in den Papierkorb, im Namen der Person, die markiert hat.
  - Das Portal zeigt dezent „wird am … gelöscht“ und bietet „Behalten“ an.
- **Leere Dateien:** GateControl nimmt beim Hochladen keine 0 Byte an. `uploads/commit { parentId, name, size: 0 }`
  ohne `mediaId` legt deshalb eine leere Datei ohne Medienobjekt an (`mediaId: null`, `size: 0`, SHA-256 der leeren
  Datei).
  - `GET nodes/<id>/content` liefert dafür `empty: true` und eine leere `data:`-Adresse.
  - Versionen gehen in beide Richtungen. `uploads/check` erkennt zwei leere Dateien als gleich.
  - Das Portal lädt leere Dateien jetzt auch hoch.
- `GET me` nennt in `features` die Fähigkeiten dieses Drive (`devices`, `deleteAfter`, `emptyFiles` …). So prüft eine
  App vorher, ob sie die neuen Wege nutzen kann.
- Bestehende Apps arbeiten unverändert weiter: Ohne `after` löscht `DELETE` sofort wie bisher, und die neuen Felder
  erscheinen nur, wenn sie gesetzt sind.
- Migration `005`. Keine neuen Rechte, das Update kommt automatisch.

## 1.4.0
- **Dienst `save_file` für einen gewählten Ordner:** Andere Plugins (Messenger, GateDrop, Schule) können jetzt statt
  `area` + `path` auch `folderId` + `name` übergeben. Das ist ein Ordner, den die Person in einer App gewählt hat.
  Er muss ihr gehören oder für sie beschreibbar sein, sonst lautet die Antwort `forbidden` oder `not_found`.
- Jede Antwort von `save_file` enthält jetzt `where` mit dem Ablageort in Lesbar, zum Beispiel
  „Meine Dateien › Messenger › Foto.jpg“. Damit kann das aufrufende Plugin melden, wo die Datei gelandet ist.
- Keine neuen Rechte, das Update kommt automatisch.

## 1.3.0
- **Scans durchsuchbar:** Die App erkennt den Text eines Scans auf dem Handy und schickt ihn mit dem Hochladen mit
  (`uploads/commit { text }`, höchstens 100.000 Zeichen).
  - `GET search` findet Dateien jetzt auch über diesen Text. Treffer im Namen kommen zuerst. Jeder Treffer hat `match`
    (`name` oder `text`), Treffer im Text zusätzlich `snippet` mit etwa 120 Zeichen rund um die Fundstelle.
  - Eine neue Fassung ohne Text, das Zurückholen einer älteren Fassung und das endgültige Löschen entfernen den
    gespeicherten Text.
- **Neue Einstellung „Scans speichern als“:** PDF (Standard) oder Bild. Die App nimmt das als Vorgabe beim Scannen,
  ändern lässt es sich pro Scan. `GET me` liefert es als `settings.scanFormat` mit.
- Braucht weiterhin GateControl 1.208.0. Es kommen keine neuen Rechte dazu, darum installiert GateControl das Update
  automatisch, wenn automatische Updates an sind.

## 1.2.0
- **Löschen auf allen Geräten:** Beim Löschen kann die App fragen: nur auf diesem Gerät, auch auf dem Server oder auf
  allen Geräten.
  - `DELETE nodes/<id>?everywhere=1` legt die Datei oder den Ordner wie bisher in den Papierkorb. Dazu merkt sich der
    Server einen Löschauftrag für alle Geräte der Person, die gelöscht hat. Jedes dieser Geräte entfernt seine eigene
    Kopie, sobald es das nächste Mal online ist, etwa das Foto, das die Foto-Sicherung in der Galerie gelassen hat.
  - Ein Auftrag hat einen Eintrag je Datei (bei einem Ordner jede Datei darin, höchstens 5000) mit `nodeId`, `name`,
    `sha256`, `size` und `mime`. Die Antwort enthält zusätzlich `wipe: { id, devices, files }`.
  - `GET wipes` liefert die offenen Einträge des fragenden Geräts. Mit `POST wipes/done { ids }` meldet das Gerät sie
    als erledigt. Hat jedes Gerät einen Eintrag erledigt, verschwindet er.
  - `GET me` hat jetzt `wipes` (offene Einträge dieses Geräts) und `devices` (wie viele Geräte ein neuer Auftrag
    erreicht). Die Apps bekommen sofort das Live-Ereignis `wipes`.
  - Gemeint sind die Geräte, die Drive in den letzten 180 Tagen gesehen hat.
  - Wer die Datei aus dem Papierkorb zurückholt, beendet den Auftrag. Geräte, die schon gelöscht haben, bleiben ohne
    Kopie.
  - Aufträge enden spätestens nach 90 Tagen. Auf Geräte, die GateControl nicht mehr kennt, wartet Drive nicht weiter.
- **Portal:** „In den Papierkorb“ bietet „Auch auf allen meinen Geräten löschen“ an, sobald Drive Geräte der Person
  kennt.
- **Neues Recht `permissions.devices`:** Erst damit nennt GateControl Drive das fragende Gerät (`user.device`).
  Dadurch ist auch `device` im Änderungsprotokoll (`changes`) bei App-Änderungen gefüllt. Weil das Update ein neues
  Recht verlangt, installiert GateControl es nicht automatisch; ein Admin muss es bestätigen.
- Braucht weiterhin GateControl 1.208.0.

## 1.1.0
- **Vorschaubilder in allen Listen** (GateControls Vorschaubilder, `media.previews`):
  - Jede Datei in den Antworten der App- und Portal-API hat jetzt `preview: { url, largeUrl }` oder `null`. Das gilt für
    `nodes/<id>`, `children`, `by-path`, `search`, `changes`, `versions` (`current`), `uploads/check` und `uploads/commit`.
  - Die App bekommt GateControls App-Adresse `/api/v1/client/plugins/gatecontrol-drive/media/<mediaId>/preview`. Sie wird
    mit dem Geräte-Token abgerufen, mit denselben Rechten wie die Datei, und darf dauerhaft im Cache bleiben.
  - Das Portal bekommt eine signierte Adresse für die Seite.
  - `?size=large` liefert die große Fassung (1280 px statt 320 px).
- **Fotos, Bilder, HEIC und Videos:**
  - Für JPEG, PNG, WebP, GIF und AVIF macht GateControl die Vorschaubilder selbst.
  - Für HEIC-Fotos und Videos schickt die hochladende App ein eigenes Vorschaubild
    (`PUT …/media/<mediaId>/preview`, JPEG/WebP/PNG bis 512 KB), am besten gleich nach dem Upload und vor
    `uploads/commit`.
- **Portal:**
  - Kacheln und Liste zeigen die Vorschaubilder statt der Symbole, auch für HEIC und Videos mit Vorschaubild.
  - Die Vorschau eines HEIC-Fotos zeigt das große Vorschaubild, weil der Browser HEIC nicht anzeigen kann.
- Kein Vorschaubild (`null`) haben Dokumente und Dateien im Papierkorb. Ordner haben das Feld nicht.
- Braucht GateControl 1.208.0.

## 1.0.0
- **Erste Veröffentlichung im Plugin-Katalog.** Drive ist ein eigenes Abo und nicht in GateControl Lifetime enthalten:
  - **Familie:** nur Familienmitglieder.
  - **Business:** nur Team.
  - **Kombi:** beides.
  - Fünf Personen sind enthalten, weitere werden im Kundenkonto auf callmetechie.de hinzugebucht. Danach holt
    „Lizenz jetzt abrufen“ die neue Zahl sofort.
- Katalog-Eintrag mit Beschreibung, Rechten und Vorschau (Symbol „cloud“).
- Die Apps (Android, Windows) folgen; bis dahin wird Drive im Portal benutzt.

## 0.3.0
- **Admin-Seiten** unter Einstellungen › Plugins › Drive (nach dem Mockup):
  - **Übersicht:**
    - Lizenz mit Stufe und Personen („3 von 5 Personen“, Familie/Business getrennt, Hinweis bei Überschreitung).
    - „Lizenz jetzt abrufen“ nach dem Hinzubuchen.
    - Alle Bereiche mit Speicherort, Belegung, Dateien, Verschlüsselung und Zustand.
  - **Personen:** jedes Konto mit Auswahl „nicht freigeschaltet“, „Familie“ oder „Business“, so wie die Lizenz es
    erlaubt.
  - **Team-Ordner:**
    - Anlegen, bearbeiten, archivieren und entfernen (nur leere).
    - Mitglieder sind Personen oder ganze Gruppen, ausgewählt mit GateControls eigener Auswahl, und haben die Rechte
      Lesen, Schreiben oder Verwalten.
    - Platz pro Team-Ordner.
- **Hinweis „Das GateControl-Backup sichert keine Drive-Dateien“:**
  - Auffällig, solange ein Bereich nur auf diesem Server, in einem Ordner oder auf einer NAS liegt. Admins bekommen
    dann einmal pro Woche eine Mitteilung (Thema `backup_hint`).
  - Dezent, wenn alles in S3 liegt.
  - Abschaltbar mit „Ausblenden“ oder in den Einstellungen.
- **Dienste für andere Plugins** (für „In Drive speichern“ in Messenger, GateDrop, Schule):
  - `list_areas`: wohin eine Person speichern darf.
  - `save_file`: eine übergebene Datei unter einem Pfad ablegen; fehlende Ordner entstehen dabei, bei gleichem Namen
    gibt es einen freien Namen oder eine neue Version.
  - Es gelten die Rechte der Person: Freischaltung und Schreibrecht im Bereich.

## 0.2.0
- **Portal-Tab „Drive“** nach dem Mockup:
  - Bereiche links (auf dem Handy als Reihe oben), Kacheln mit Vorschaubildern oder Liste, Pfad, Sortieren, Suche.
  - Hochladen über den Knopf oder durch Hineinziehen von Dateien und ganzen Ordnern. Gibt es den Namen schon, fragt
    Drive: als neue Version, beide behalten oder überspringen, auf Wunsch für alle weiteren Dateien.
  - Vorschau für Bilder, Videos und Ton; andere Dateien werden heruntergeladen.
  - Neuer Ordner, Umbenennen, Verschieben (auch in einen anderen Bereich), ältere Versionen (ansehen,
    wiederherstellen, löschen), Papierkorb (wiederherstellen, endgültig löschen).
  - Live: Ändert ein anderes Gerät etwas im angezeigten Bereich, lädt der Ordner neu.
  - Eltern sehen im Ordner eines Kindes den Hinweis, dass das Kind davon erfährt.
- **Teilen mit Menschen ohne Konto** (Links v2 von GateControl):
  - Datei oder Ordner: „Ansehen“, „Ansehen + Laden“ oder bei Ordnern „Hochladen“.
  - Gültig 1, 7 oder 30 Tage oder ohne Ablauf (nur wenn der Admin das erlaubt), auf Wunsch mit PIN.
  - Seite „Geteilte Links“ mit Zustand, Öffnungen, Downloads, Protokoll und „Beenden“.
  - Über einen Upload-Link hochgeladene Dateien landen sofort im Ordner. Wer den Link erstellt hat, bekommt eine
    Mitteilung („… ist über deinen Link angekommen“, Thema `link_upload`).
  - Wird ein geteilter Ordner umbenannt, verschoben oder gelöscht, beendet Drive seine Links. So zeigt ein alter Link
    nie einen neuen Ordner gleichen Namens. Eine Datei im Papierkorb beendet ihre Links ebenso.
- App-/Portal-API: `POST links`, `GET links`, `GET links/<token>/events`, `DELETE links/<token>`;
  `GET nodes/<id>/children?thumbs=1` liefert Vorschaubilder; `GET me` nennt die Namen der Personen.
- Braucht weiterhin GateControl 1.207.0. Der Admin muss Links unter Einstellungen › Plugins › Drive › Berechtigungen
  erlauben.

## 0.1.0
- **Erste Fassung (noch nicht veröffentlicht):** der Kern des Plugins ohne Oberfläche – die App-/Portal-API, auf
  der Portal, Android und Windows aufbauen.
- **Bereiche:** *Meine Dateien* für jede Person, *Familie* für die Mitglieder einer GateControl-Familiengruppe,
  *Kinder · Name* für jedes Kind (die Eltern dürfen hineinsehen, solange die Einstellung an ist; das Kind erfährt
  einmal am Tag, wer hineingesehen hat) und *Team-Ordner*, die ein Admin für Personen und Gruppen mit den Rechten
  Lesen, Schreiben oder Verwalten anlegt. Jeder Bereich hat einen eigenen Speicherort, den der Admin in GateControl
  festlegt (Server, NAS, S3).
- **Personen und Lizenz:** Ein Admin schaltet Personen als Familie oder Business frei; gezählt wird gegen die Lizenz
  (Familie, Business oder Kombi mit Zusatzpersonen). Familien-Bereiche brauchen eine Familien-Person, Team-Ordner eine
  Business-Person. Eine Lizenz ohne Stufe (z. B. Lifetime) hat keine Grenze.
- **Dateien:** Ordner anlegen, umbenennen, verschieben – auch zwischen Bereichen –, Hochladen über GateControls
  fortsetzbaren Upload, Konflikte erkennen (`baseRev`), Versionen mit Wiederherstellen, Papierkorb mit
  Wiederherstellen und endgültigem Löschen, Suche.
- **Lesbar auf der NAS:** Die Dateien liegen auf einer NAS unter ihrem Pfad; Änderungen, die dort direkt gemacht
  werden, übernimmt Drive (Abgleich über GateControls Journal).
- **Abgleich mit Geräten:** Änderungsprotokoll (`GET changes?since=`) und ein Live-Ereignis `changed` an alle, die
  den Bereich lesen.
- Braucht GateControl 1.207.0.
