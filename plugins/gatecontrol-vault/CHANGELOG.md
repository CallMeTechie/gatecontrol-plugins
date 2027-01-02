# Vault (gatecontrol-vault)

Passwort-Manager auf dem eigenen GateControl-Server – Ende-zu-Ende verschlüsselt.

## 1.8.4

Migration 006 (Spalte an `emergency`), keine neue Berechtigung.

- **Vertrauenspersonen:** Der Server merkt sich, wann der Zugang für eine Vertrauensperson zuletzt erneuert wurde. Die Apps können das später anzeigen.

## 1.8.3

- **Zugang wiederherstellen im Portal:** Neues Hauptpasswort und neuer Wiederherstellungsschlüssel gelten erst nach „Fertig“, und die Seite
  sagt das jetzt. Brichst du ab, wird gesperrt oder bleibt die Antwort des Servers aus, steht da, was gilt oder dass es offen ist.
  „Fertig“ lässt sich dann noch einmal wählen.
- **Gespeicherter Schlüssel beschädigt:** Passt dein Hauptpasswort oder dein Wiederherstellungsschlüssel, lässt sich der dazu gespeicherte
  Schlüssel aber nicht verwenden, sagt das Portal genau das und was jetzt hilft.
- Neue Schlüsselpakete werden vor dem Senden einmal geöffnet und müssen zum Konto passen. `PUT account` nimmt `publicKey` an und prüft
  ihn; `rev` eines Kontos beginnt bei einer eigenen Zahl (Migration 005).

## 1.8.2

- **Der Abgleich sagt, welche Tresore für die Person beendet sind** (`GET sync` → `ended: [{ id, created, at }]`, Migration 004, Tabelle
  `endings`): gelöscht, oder kein Mitglied mehr. Nur Kennung, Anlage- und Endzeitpunkt, nur für die Person selbst, 400 Tage lang. Der Tresor
  nennt dafür `created`. Fehlt ein
  Tresor ohne diese Angabe, zum Beispiel nach dem Einspielen einer älteren Sicherung, behalten die Apps ihre Kopie.

## 1.8.1

- **Der persönliche Tresor behält seinen Schlüssel**, geteilte Tresore wechseln ihn nur nachvollziehbar: Ein neuer
  Schlüssel schließt an den bisherigen an (README „Kryptoformat“, `follows` in `ui/crypto.js`, Testfälle für alle Apps in
  `test/fixtures/vault-next-key-vectors.json`). Kann die Portalseite einen Schlüssel nicht zuordnen, bleibt alles lesbar,
  gespeichert wird damit nichts (`err.key_check`). Umschläge und Einträge haben dasselbe Format wie bisher.
- `GET sync` nennt `epoch`: ein anderer Wert, wenn die Daten aus einer Sicherung stammen (Migration 003, Tabelle `starts`).

## 1.8.0

- **Backup-Codes am Login- und 2FA-Eintrag** (`backup`, Schlüssel auf oberster Ebene im verschlüsselten Eintrag:
  `{ codes: [{ c, used? }], added?, source? }`; kein Schlüssel ohne Codes; Server unverändert). Regeln in allen
  Clients gleich: Code NFC, Steuerzeichen / Komma → Leerzeichen, Leerraum zusammengefasst, getrimmt, 1–64 Zeichen
  (länger: verworfen, nie gekürzt), so gespeichert wie im Original; gleich ohne Leerzeichen / „-“ und ohne
  Groß-/Kleinschreibung (der erste bleibt, verbraucht wenn einer es ist); höchstens 50; `used` ISO-Tag. `backup` in
  anderer Form (spätere Version) bleibt unverändert und ist hier schreibgeschützt. Gemeinsame Testfälle für
  client-core und Android: **`test/fixtures/backup-code-vectors.json`** (inkl. PDF-Fälle als Text-Items).
- **Bereich „Backup-Codes“** unter dem 2FA-Code: offene Codes verdeckt bis „Anzeigen“, verbrauchte durchgestrichen
  sichtbar, Klick kopiert, „Nächsten kopieren“; Kopieren hakt **nicht** ab, sondern fragt „Als verbraucht
  markieren?“; Häkchen = neue Fassung. Leserecht und Notfallzugriff: sehen und kopieren, nicht abhaken („Abhaken nur
  mit Schreibrecht“). „Alle Backup-Codes entfernen“.
- **Warnung fest:** ≤ 2 übrig gelb, 0 rot (Abzeichen „7/10“ in der Liste, Hinweis am Eintrag, Hinweis über der
  Liste); Navigation **„Fällig“ › „Wenige Backup-Codes“** neben „Läuft bald ab“. Ein einzelner Wiederherstellungscode
  („1/1“) warnt nie. Gerechnet nur nach dem Entsperren im Tab.
- **Import-Dialog** („Importieren …“ am Eintrag, „Neu“ › „Backup-Codes importieren“, „Importieren / Exportieren“
  leitet eine Datei mit Codes hierher): Datei wählen (auch mehrere nacheinander), Ziehen, Strg+V, von Hand. Text
  (.txt/.csv/.md, ≤ 64 KB; UTF-8, UTF-16 mit BOM, sonst Windows-1252) und **PDF direkt** (≤ 5 MB): die Textebene wird
  im Tab gelesen (`ui/pdftext.js`, eigener Code ohne Bibliothek – Objekte auch in Objekt-Streams, Seitenbaum,
  Inhalts-Streams und Form-XObjects, FlateDecode über `DecompressionStream`, ASCIIHex/85, PNG-Prädiktoren,
  ToUnicode-CMaps, WinAnsi/Differences, Breiten aus Widths / W); `VaultLogic.pdfText` baut aus den Textpositionen
  Zeilen und Spalten (zweispaltige Listen werden gelesen, nummerierte Codes nach Nummer sortiert). Gescannte PDFs:
  ehrlicher Hinweis, keine Texterkennung; geschützte PDFs: Hinweis „kopieren und einfügen“.
- **Parser** (`parseBackupCodes`): Spalten an 3+ Leerzeichen, Tab, Komma / Semikolon und Listennummern mitten in der
  Zeile; Listenzeichen weg; `[x]` / `✓` / `~~…~~` / „(verbraucht)“ → verbraucht; Kandidaten 6–32 Zeichen in bis zu 8
  Gruppen; Datum, Uhrzeit, Telefonnummern ignoriert; die häufigste Form (Gruppenlängen + Zeichenklasse) mit ≥ 3
  Codes ist sicher, Abweichler (auch mit „?“) unsicher und nicht vorgewählt; ein einzelner langer Code =
  Wiederherstellungscode. Dienst aus Kopfzeile oder Dateiname, Konto aus E-Mail / „Konto:“ / Kopfzeile.
- **Vorschau und Korrektur:** gelesener Text mit Markierungen, Form („4+4 Ziffern“), Plausibilität („üblich sind
  10“), „Codes bearbeiten“ (ein Code pro Zeile, ✓ = verbraucht). **Ziel** (`backupTarget`): Name / Adresse / App
  des Dienstes und Benutzername; Vorwahl nur bei eindeutigem Treffer (der Benutzername allein wählt nie), sonst
  „Neuer Eintrag“ (Login ohne Passwort). Ein neuer Satz **ersetzt** den alten mit Hinweis, der alte bleibt im Verlauf.
- **Danach:** „Originaldatei löschen?“ – das Portal kann keine Dateien löschen und sagt das; nach Einfügen der
  Hinweis, dass es die Zwischenablage nicht leeren kann.
- **Notiz / Zusatzfeld:** „In der Notiz stehen n Backup-Codes – übernehmen?“ (Block unter einer Überschrift mit ≥ 3
  gleichen Codes, Zusatzfeld „Backup / Recovery Codes / Wiederherstellungscodes“), Zeilen auf Wunsch entfernt.
  **Import aus Bitwarden, KeePass, 1Password, …:** Häkchen „Backup-Codes übernehmen“ (an).
- **Konflikte:** unterscheiden sich zwei Fassungen nur in `backup.codes[].used`, führt der Tab sie zusammen
  (`backupMerge`, mit Basis dreiseitig) und speichert erneut – beim Abhaken und beim Speichern des Formulars.
- **CSV:** Zeile `backup: 1047 2291 ✓, 3385 6102` in `fields` (keine neue Spalte); beim Re-Import ist ✓ = heute.
- Behoben: „Läuft bald ab“ sprang nach dem minütlichen Abgleich auf „Alle“ zurück.
- Tests: `logic.test.js` (Vektoren, PDF-Leser mit echten PDFs aus Browser- und Office-Export, Scan, geschützte PDF
  und erzeugten PDFs, Eintrag, Liste, CSV, Importe), `portal.test.js` (Rauchtest: Ziehen, PDF, Einfügen und
  Bearbeiten, Abhaken mit Nachfrage, Warnung und Filter, zusammengeführter Konflikt, Notiz, Import, Leserecht,
  Sperren).

## 1.7.0

- **Tags für Einträge** (`tags`, Feld auf oberster Ebene im verschlüsselten Eintrag; Server unverändert). Regeln in
  allen Clients gleich: Unicode NFC, Steuerzeichen / Zeilenumbrüche / Tab / Komma → Leerzeichen, Leerraum
  zusammengefasst, getrimmt, führendes `#` weg, höchstens 40 Zeichen (Codepoints) und 20 Tags je Eintrag, gleich bei
  gleicher Kleinschreibung (`de`, erste Schreibweise bleibt), alphabetisch gespeichert, kein Schlüssel ohne Tags.
  `tags` in einem anderen Format (spätere Version) bleibt unverändert und ist hier nicht bearbeitbar. Gemeinsame
  Testvektoren für client-core und Android: **`test/fixtures/tag-vectors.json`**.
- **Bearbeiten:** Feld „Tags“ vor „Favorit“ mit Chips, Vorschlägen (zuerst aus dem Zieltresor, dann aus anderen
  Tresoren, „Neuer Tag „…““; vorhandene Schreibweise wird übernommen), Enter / Komma / Tab übernimmt, Rücktaste
  entfernt den letzten.
- **Anzeige:** Zeile „Tags“ im Detail (Klick filtert), bis zu zwei Tags je Listenzeile und „+n“; Tags werden
  durchsucht.
- **Filter über der Liste:** Tag-Chips mit Anzahl im gewählten Tresor, „Ohne Tag“, bei mehr als 8 Tags die häufigsten
  und „Alle Tags …“; immer UND mit Tresor, Favoriten, „Läuft bald ab“, Papierkorb und Suche; Filterzeile mit „Filter
  zurücksetzen“. Auch in der Notfallansicht (schreibgeschützt).
- **„Tags verwalten“:** alle Tags mit Anzahl und Tresoren; Umbenennen (auf vorhandenen Namen = Zusammenführen) und
  Entfernen in allen Tresoren mit Schreibrecht oder in einem; Tresore „nur lesen“ bleiben und werden genannt;
  Einträge im Papierkorb werden mitgeändert; gespeichert als Stapel mit `baseRev`, Konflikt → neu laden und einmal
  wiederholen, Rest wird gemeldet.
- **Import:** Bitwarden-Ordner und -Sammlungen (JSON und CSV), KeePassXC-Gruppen ohne Wurzelgruppe, Einträge aus dem
  KeePass-Papierkorb nur auf Wunsch, 1Password-Tags (`;` und `,`), LastPass `grouping` und weitere CSV-Spalten werden
  zu Tags; Vorschau mit „… als Tags übernehmen“ und optional einem zusätzlichen Tag für alle („Import <Datum>“).
- **Export / eigenes CSV:** Tags als Zeile `tags: A, B` in der Spalte `fields` (keine neue Spalte – ältere Versionen
  lesen die Datei weiter und machen daraus das weitere Feld „tags“).
- **Notiz → API-Keys:** neue API-Keys übernehmen die Tags der Notiz.
- Tests: `logic.test.js` (Vektoren, Filter, Vorschläge, Umbenennen, Importe), `portal.test.js` (Rauchtest: Eingabe,
  Filter, Verwalten mit nur-lesen-Tresor, Papierkorb und Konflikt, Import, Export, Sperren; Notfallansicht).

## 1.6.0

- **Neue Art „API-Key / Secret“** (`type: "apikey"`) im Portal-Tab: API-Tokens, Schlüsselpaare (AWS, OAuth-Client),
  CI-Secrets und SSH-Schlüssel. Felder im verschlüsselten Eintrag (alle Text, alle optional) – identisch mit
  client-core (`src/utils/vault.js`) und Android (`VaultApiKey.kt`): `service`, `secret`, `keyId`, `environment`
  (`production` | `staging` | `test` | `development`), `scopes`, `envName`, `expires`, `remind` (`"0"` aus, fehlt = 14),
  `created`, `rotated`, `preset` (`generic` | `github-token` | `github-actions` | `aws` | `oauth` | `ssh`). Bewusst
  kein `password` / `username`: ein API-Key wird nie fürs automatische Ausfüllen vorgeschlagen.
- **Vorlagen:** „Neu“ › „API-Key / Secret“ › „Welche Art von Schlüssel?“ (Allgemein, GitHub-Token,
  GitHub-Actions-Secret, AWS-Zugangsschlüssel, OAuth-Client, SSH-Schlüssel); im Formular als Auswahl „Vorlage“. Die
  Vorlage ändert nur Feldnamen und Vorschläge.
- **Formate erkannt – nur im Tab** (`VaultLogic.detectSecret`, dieselbe Tabelle wie client-core): GitHub `ghp_` /
  `github_pat_` / `gho_`, AWS `AKIA` / `ASIA`, Stripe `sk_live_` / `sk_test_`, GitLab `glpat-`, Slack `xoxb-` /
  `xoxp-`, PEM-Kopf, öffentlicher SSH-Schlüssel → Dienst, Vorlage und ggf. Umgebung vorgeschlagen. Eine AWS Access
  Key ID im Secret-Feld wird erkannt und lässt sich nach „Access Key ID“ verschieben. Mehrzeilige Werte (privater
  Schlüssel) behalten ihre Zeilen.
- **Detail:** Dienst, Umgebung, Key-ID, Secret (verdeckt), Variablenname, Berechtigungen, Läuft ab, Erstellt,
  Zuletzt rotiert; „Secret kopieren“, „Key-ID kopieren“, **„Als Umgebungsvariablen kopieren“** (`NAME=wert`, AWS mit
  `AWS_ACCESS_KEY_ID`, Werte mit Sonderzeichen in einfachen Anführungszeichen). Ehrlicher Hinweis: die Apps leeren die
  Zwischenablage nach 30 s, der abgeschottete Portal-Rahmen kann das nicht zuverlässig.
- **Ablauf-Erinnerung nur nach dem Entsperren** (kein Server-Push, der Server kennt kein Datum): Hinweis über der
  Liste („1 API-Key ist abgelaufen, 2 laufen bald ab.“), Markierung in der Liste, neuer Navigationspunkt **„Läuft
  bald ab“** (nach Datum), Hinweis im Detail mit „Als rotiert markieren …“ / „Neuen Wert eintragen …“ und
  „Erinnerung ausschalten“. Schnellwahl 30 Tage / 90 Tage / 1 Jahr / Läuft nicht ab; Erinnerung 7 / 14 / 30 Tage
  vorher oder aus.
- **Rotieren:** Dialog „Schlüssel erneuert?“ – neuer Wert (gleicher Wert wird abgelehnt), neues Ablaufdatum,
  „Zuletzt rotiert“ = heute; der alte Wert bleibt im Verlauf.
- **Notiz → API-Key:** Notizen mit Zeilen wie `NAME=wert`, `export NAME="wert"`, `Name: wert` oder einem Wert
  bekannten Formats (eine Folgezeile „läuft ab 31.03.2027“ wird das Ablaufdatum) zeigen die Werte verdeckt und bieten
  **„In API-Key umwandeln …“** an: neue Einträge (erkannte Zeilen auf Wunsch aus der Notiz entfernt, die vorige
  Fassung bleibt im Verlauf) oder die Notiz selbst wird zum API-Key. Hinweis über der Liste („… Notizen sehen aus, als
  enthielten sie API-Keys.“, ausblendbar). Dieselben Regeln wie client-core `noteSecrets` / `convertNote`.
- **Generator:** zusätzlich „Hex (Bytes)“ und „Base64url (Bytes)“ mit 16–64 Bytes (`format`, `bytes`) für eigene
  Secrets; im API-Key-Formular voreingestellt auf Hex, 32 Bytes.
- **Export / Import verlustfrei zwischen Portal und Apps:** der CSV-Export schreibt das Secret eines API-Keys in die
  Spalte `password` (unverändert, ohne Formel-Schutz), die Key-ID in `username`, alles andere als `name: wert` in
  `fields`. Der Import der eigenen Datei liest jetzt **jede Art mit ihren Feldern** zurück (vorher nur Logins und
  Notizen), eine unbekannte Art wird eine Notiz mit allem im Text. Bitwarden-SSH-Schlüssel (Typ 5) → API-Key mit
  Vorlage „SSH-Schlüssel“ (privater Schlüssel = Secret, öffentlicher = Key-ID, Fingerprint als eigenes Feld). Alles
  byte-gleich mit client-core `exportCsv` / `parseImport`.
- **Einträge einer neueren Version** (eine Art, die diese Version nicht kennt) werden nicht mehr als „ließ sich nicht
  öffnen“ verworfen, sondern schreibgeschützt gezeigt: „Unbekannte Art – nur lesen“, „App aktualisieren“, alle Felder
  verdeckt. Speichern wird abgelehnt (`read_only`; `VaultCrypto.encryptItem` schreibt nur bekannte Arten), Papierkorb
  und Wiederherstellen lassen sie unverändert.
- **Ältere Apps** zeigen API-Keys nicht an, lassen sie aber unverändert. Mindestversionen: Android 1.175.0, Windows Pro
  1.132.0, Windows Community 1.53.0 (Handbuch „API-Keys und Secrets“).
- Tests: `logic.test.js` (Formate, Notizen, Ablauf, Export/Re-Import, Bitwarden, unbekannte Arten – dieselben Fälle wie
  client-core, Schlüssel nur als Laufzeit-Dummies), `crypto.test.js`, `portal.test.js` (Rauchtest des ganzen Ablaufs).

## 1.5.0

- **„Passt zu“ pro Eintrag:** Im Bearbeiten-Formular steht unter den Websites die Auswahl „Ganzer Domain (Standard)“ /
  „Nur genau dieser Adresse“. Laufen unter einer Domain mehrere Dienste (z. B. `nas.example.test` und
  `cloud.example.test`), schlagen die Apps einen so markierten Eintrag nur noch auf genau seinem Host vor. Gespeichert
  im verschlüsselten Eintrag als `"match": "exact"`; „Ganzer Domain“ entfernt den Schlüssel wieder. Ein unbekannter
  Wert (einer späteren Version) zählt wie „Ganzer Domain“ und bleibt beim Speichern erhalten. Die Ansicht zeigt
  „Passt zu: Nur genau dieser Adresse“.
- **Reihenfolge beim Vorschlagen:** zuerst Einträge, deren Host genau passt, dann die mit nur gleicher Domain
  (`VaultLogic.pageMatch` / `forPage`, dieselbe Regel wie in den Apps). Host-Vergleich ohne Groß/Klein, Port und
  abschließenden Punkt; `www.` ist ein eigener Host.
- **Import aus Bitwarden:** Adressen mit Abgleich „Host“ (1) oder „Exakt“ (3) werden zu „Nur genau dieser Adresse“,
  wenn alle Web-Adressen des Logins so eingestellt sind; sonst bleibt „Ganzer Domain“.
- Die Apps (Desktop, Android) ziehen nach; ältere Apps behalten den Schlüssel unverändert.

## 1.4.3

- **Weniger Schreibvorgänge:** die Person (`people`) und „zuletzt gesehen“ des Tresor-Kontos (`accounts.seen_at`) höchstens alle 10 Minuten (die Sprache sofort, wenn sie sich ändert), ein Wandtablet einmal als Kiosk-Gerät – vorher bei jeder Anfrage und jedem Abgleich der Apps (im Protokoll von GateControl 1.253.5 je ~300 ms auf einem langsamen Datenträger).
- Test: eine Stunde Abgleich alle 30 s schreibt beides höchstens 6 Mal (`writes.test.js`).

## 1.4.2

- Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0): `HANDBUCH.md` / `HANDBOOK.md` im Paket, in `plugin.json` unter `handbook`. Ältere GateControl-Versionen ignorieren es; die Mindestversion bleibt `>=1.197.0`.

## 1.4.1
- **„Verstecktes Netz“:** Der WLAN-Editor im Portal-Tab hat eine Checkbox „Verstecktes Netz“ (wie die Apps). Sie
  wird im Eintrag als `hidden` gespeichert; der WLAN-QR-Code und eine Freigabe bekommen dann `H:true`, damit Handys
  auch ein Netz finden, das seinen Namen nicht ausstrahlt. Die Ansicht zeigt „Verstecktes Netz: Ja“.

## 1.4.0
- **WLAN freigeben – auf dem Wandtablet und der Portal-Startseite:** Bei einem WLAN-Eintrag gibt es den Bereich
  „Freigaben“ mit „Freigabe auf Wandtablet“ und „Freigabe auf Portalseite“. Dauer: 5 Minuten, 1 Stunde, 24 Stunden
  oder dauerhaft. Laufende Freigaben stehen am Eintrag mit Restzeit und lassen sich jederzeit beenden.
- **Wandtablet:** Die Startseite des Wandtablets (Plugin **Familie** ab 1.14.0, Wand-Tablet eingeschaltet) zeigt eine
  Karte „WLAN“ mit Netzname, großem QR-Code und dem Passwort per Tippen; nach Ablauf verschwindet sie von selbst.
- **Portal-Startseite:** Alle angemeldeten Portal-Nutzer sehen auf der Startseite dieselbe Karte (QR-Code, Passwort per
  „Anzeigen“, Restzeit) – nie ein Kiosk-Gerät, nie ohne Anmeldung, nie in der Start-Karte der Apps. Braucht
  **GateControl 1.197.0**.
- **Sicherheit, bewusst entschieden:** Vault bleibt Ende-zu-Ende verschlüsselt. Eine Freigabe ist eine **Kopie**: Die
  App entschlüsselt nur Netzname, Sicherheit und Passwort des Eintrags und legt diese Kopie lesbar auf dem Server ab,
  damit Tablet und Portal sie zeigen können. Der Dialog sagt das vorher. Nur WLAN-Einträge, nur diese Felder; nur wer
  im Tresor schreiben darf, gibt frei oder beendet; die Mitglieder des Tresors sehen laufende Freigaben. Das Ende
  setzt der Server durch (abgelaufene werden nie ausgeliefert und gelöscht), „Beenden“ löscht sofort. Papierkorb,
  Löschen oder Verschieben des Eintrags und das Löschen des Tresors beenden die Freigabe; eine Änderung des Eintrags
  nicht – die Freigabe zeigt dann den alten Stand und der Eintrag bietet „Aktualisieren“ an.
- Höchstens 4 laufende Freigaben je Ziel, 30 Freigaben pro Person und Stunde. Jede Freigabe und jedes Ende steht im
  Protokoll (wer, welcher Eintrag, wo, wie lange – ohne Inhalt); die Übersicht für Administratoren zählt die laufenden.
- App-API: `GET wifi-shares`, `POST wifi-shares`, `DELETE wifi-shares/<id>` (README „WLAN-Freigaben“). Das Update
  fragt einmal nach der neuen Berechtigung „Dienste anderer Plugins: Familie – WLAN auf dem Wand-Tablet zeigen“.
- Der WLAN-QR-Code kennt jetzt auch versteckte Netze (`H:true`, Feld `hidden`).

## 1.3.0
- **2FA mit der Kamera scannen:** Neben „QR-Code aus Bild“ gibt es beim 2FA-Schlüssel den Knopf „Mit Kamera
  scannen“. GateControl öffnet dafür seinen eigenen Kamera-Dialog, liest den QR-Code der Website (oder den Export
  aus Google Authenticator) und gibt dem Vault-Tab nur den gelesenen Text – das Kamerabild bleibt in GateControl und
  wird nirgends gespeichert, die Kamera geht sofort wieder aus. Andere QR-Codes nimmt der Dialog nicht.
- Danach geht es weiter wie mit einem Bild: Schlüssel übernehmen, leeren Titel und Benutzernamen ergänzen, bei einem
  Export mit mehreren Konten eines auswählen, HOTP wird abgelehnt.
- Wird der Tab gesperrt, während der Kamera-Dialog offen ist, wird das Ergebnis verworfen.
- Der Knopf erscheint ab **GateControl 1.196.0**; auf älteren Versionen bleibt „QR-Code aus Bild“. Das Update fragt
  einmal nach der neuen Berechtigung „QR-Codes: Kamera zum Scannen von QR-Codes (das Bild bleibt in GateControl, das
  Plugin bekommt nur den gelesenen Text)“.

## 1.2.0
- **2FA per QR-Code einrichten:** Beim Anlegen oder Bearbeiten eines Logins oder eines 2FA-Codes gibt es neben dem
  2FA-Schlüssel den Knopf „QR-Code aus Bild“. Dort ein Bild wählen, einen Screenshot mit Strg+V einfügen oder das Bild
  hineinziehen: Der Schlüssel wird übernommen, ein leerer Titel kommt vom Anbieter, bei Logins ein leerer
  Benutzername vom Konto.
- Nur zeitbasierte Codes (TOTP): Für HOTP-Codes, Bilder ohne 2FA-QR-Code und Bilder, die der Browser nicht lesen kann,
  sagt der Tab, was nicht geht.
- **Export aus Google Authenticator:** Enthält der QR-Code mehrere Konten, wählt man eines davon aus; Konten, die Vault
  nicht nutzen kann (HOTP), werden angezeigt, lassen sich aber nicht wählen. Bei einem Export aus mehreren QR-Codes
  liest man die anderen einzeln ein.
- Das Bild wird nur im Browser-Tab gelesen und danach verworfen – es wird weder gespeichert noch gesendet. Ein
  Ergebnis, das erst nach dem Sperren fertig wird, wird verworfen.
- Mit der Kamera scannen geht im Portal-Tab nicht: Der Browser gibt dem abgeschotteten Tab keine Kamera. Ein Foto
  oder Screenshot des QR-Codes funktioniert.

## 1.1.0
- **Vault im Portal:** Der neue Portal-Tab „Vault“ ist der ganze Passwort-Manager im Browser – Ende-zu-Ende
  verschlüsselt wie in den Apps. Entschlüsselt wird nur in diesem Browser-Tab: Er sperrt nach 5 Minuten ohne Eingabe,
  beim Schließen und mit „Jetzt sperren“; dabei werden alle Schlüssel und alles Entschlüsselte verworfen. Im Browser
  wird nichts gespeichert – der Tab arbeitet nur online.
- **Einrichten und Entsperren im Browser:** Hauptpasswort (mindestens 12 Zeichen, mit Stärke-Anzeige),
  Wiederherstellungsschlüssel zum Kopieren oder als Textdatei, erst nach „Ich habe ihn sicher aufbewahrt“ wird Vault
  angelegt. Passwort vergessen: mit dem Wiederherstellungsschlüssel ein neues Hauptpasswort und einen neuen
  Wiederherstellungsschlüssel wählen. Das Hauptpasswort lässt sich auch im Portal ändern.
- **Einträge:** Tresore mit Anzahl, Suche, Favoriten; Logins, 2FA-Codes (mit laufendem Code), Notizen, Karten, WLAN
  (mit QR-Code für Gäste) und Identitäten ansehen, anlegen und bearbeiten – mit weiteren Feldern und
  Passwort-Generator. Geheimes bleibt verdeckt, bis man es anzeigt; Kopieren mit einem Klick. Papierkorb und Verlauf
  (frühere Fassungen wiederherstellen).
- **Teilen und Notfallzugriff:** Geteilte Tresore anlegen, umbenennen, löschen, Personen mit Rolle hinzufügen – vorher
  die Sicherheitsnummer vergleichen. Vertrauenspersonen mit Wartezeit festlegen, Anfragen ablehnen oder freigeben,
  einen freigegebenen Vault nur lesend öffnen.
- **Importieren und Exportieren:** Bitwarden (JSON/CSV), Chrome/Edge, 1Password, KeePass und Firefox (CSV) mit
  Vorschau und Erkennung von Doppelten; Export als unverschlüsselte CSV-Datei erst nach Warnhinweis und Hauptpasswort.
- Gleichzeitige Änderungen gehen nicht verloren: Wurde ein Eintrag inzwischen woanders geändert, lädt der Tab die neue
  Fassung und fragt, ob die eigene gespeichert oder als Kopie abgelegt werden soll. Während eines Schlüsselwechsels
  speichert der Tab mit dem neuen Schlüssel; den Wechsel selbst erledigen weiterhin die Apps.
- Der Portal-Tab erscheint nicht auf Wand-Tablets (Kiosk-Geräten) und nur nach einer Anmeldung im Portal.
- Sicherheit im Browser: Bei der Wiederherstellung gelten neues Passwort und neuer Schlüssel erst nach „Ich habe ihn
  sicher aufbewahrt“; solange ein Wiederherstellungsschlüssel angezeigt wird, sperrt der Tab nicht von selbst. Die
  Seite bleibt bedienbar, während das Hauptpasswort geprüft wird; wird dabei gesperrt, wird nichts gesendet. Konten,
  die mehr als 256 MB für das Hauptpasswort verlangen, öffnet der Tab nicht (das schützt vor einem Server, der den
  Browser überlasten will). Im CSV-Export werden Werte, die eine Tabellenkalkulation als Formel ausführen würde, mit
  einem ' entschärft (Passwörter und 2FA-Schlüssel bleiben unverändert).

## 1.0.1
- **Schlüsselwechsel nur noch einer zur Zeit:** Starten zwei Verwalter gleichzeitig einen Schlüsselwechsel, lehnt der
  Server den zweiten ab (`rekeying`); dessen App macht mit dem bereits begonnenen Wechsel weiter. Bisher konnten
  Einträge unter einem Schlüssel landen, den der Tresor danach nicht mehr kannte. Ein Wechsel, der einen Tag lang
  ohne Fortschritt hängt, darf neu begonnen werden.

## 1.0.0
- **Der Server-Teil von Vault.** Logins, 2FA-Codes, Notizen, Karten und WLAN-Zugänge liegen verschlüsselt auf dem
  eigenen Server. Ver- und entschlüsselt wird nur in den Apps (Android, Windows, später das Portal); der Server
  speichert ausschließlich Daten, die er nicht lesen kann – auch ein Administrator nicht.
- **Persönlicher Tresor und geteilte Tresore** (z. B. „Familie“, „Team“) mit Rollen: *lesen*, *bearbeiten*,
  *verwalten*. Wer einen geteilten Tresor verlässt oder entfernt wird, löst einen Schlüsselwechsel aus, den die App
  eines Verwalters im Hintergrund erledigt.
- **Offline und ohne VPN:** Die Apps halten eine verschlüsselte Kopie und gleichen über die normale Server-Adresse
  ab – nur die Änderungen seit dem letzten Abgleich. Gleichzeitige Änderungen gehen nie verloren: beide Fassungen
  bleiben erhalten.
- **Papierkorb (30 Tage) und Versionen** (die letzten 10 je Eintrag).
- **Wiederherstellung:** Wiederherstellungsschlüssel bei der Einrichtung (zum Ausdrucken, als QR oder Wortliste) und
  **Notfallzugriff** für Vertrauenspersonen mit Wartezeit (1 Stunde bis 30 Tage): Die Anfrage kommt als Mitteilung,
  Ablehnen geht bis zum Ende der Wartezeit. Kein Zurücksetzen durch den Admin.
- **Admin-Seite „Übersicht“:** wer Vault eingerichtet hat und Zahlen – keine Inhalte, keine Schlüssel.
- Mitteilungen: „Tresor mit dir geteilt“ und Notfallzugriff (angefordert, abgelehnt, freigegeben).
- App-API und Kryptoformat im README.
