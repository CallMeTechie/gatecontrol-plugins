<!-- version: 1.8.4 -->
# Vault

## Was das Plugin kann

- **Passwort-Manager auf deinem eigenen Server:** Logins, 2FA-Codes, Notizen, Karten, WLAN-Zugänge, Identitäten sowie API-Keys und Secrets.
- **Ende-zu-Ende verschlüsselt:** Ver- und entschlüsselt wird nur in den GateControl-Apps (Android, Windows) und im Portal-Tab „Vault“ im Browser. Der Server speichert nur Daten, die er nicht lesen kann – auch kein Administrator.
- **Persönlicher Tresor** und **geteilte Tresore** (z. B. Familie, Team) mit Rollen.
- **Offline** in den Apps, Abgleich ohne VPN über die normale Adresse des Servers.
- **Wiederherstellungsschlüssel** bei vergessenem Hauptpasswort und **Notfallzugriff** für Vertrauenspersonen.
- **Tags** wie „Bank“ oder „Arbeit“ zum Ordnen und Filtern – Ordner aus Bitwarden und Gruppen aus KeePass werden beim Import zu Tags.
- **Papierkorb** (30 Tage) und die letzten 10 Fassungen jedes Eintrags.
- **2FA aus einem QR-Code** – aus einem Bild, einem Screenshot oder mit der Kamera.
- **Backup-Codes** am Login- oder 2FA-Eintrag: abhaken, was verbraucht ist, und eine Warnung, wenn nur noch wenige übrig sind – importiert aus der Textdatei oder PDF des Dienstes.
- **WLAN freigeben** auf dem Wandtablet und der Portal-Startseite, für eine Zeit, die du wählst.

## Voraussetzungen

- GateControl **1.197.0** oder neuer (für „Mit Kamera scannen“ im Portal 1.196.0 oder neuer).
- Für die WLAN-Freigabe auf dem Wandtablet: das Plugin **Familie** ab 1.14.0 mit eingeschaltetem Wand-Tablet.

## Einrichten

Jede Person richtet Vault selbst ein – in der App oder im Portal-Tab **„Vault“**:

1. **„Vault einrichten“** und ein **Hauptpasswort** wählen. Das Hauptpasswort kennt nur die Person. Niemand kann es zurücksetzen, auch kein Administrator.
2. Den **Wiederherstellungsschlüssel** aufschreiben, kopieren oder als Textdatei speichern und an einem sicheren Ort aufbewahren. Ohne ihn sind die Daten bei vergessenem Hauptpasswort verloren.
3. Bestätigen, dass du ihn sicher aufbewahrt hast. Erst dann ist Vault eingerichtet.

Für Administratoren gibt es nichts einzurichten. Die Admin-Seite **„Übersicht“** zeigt nur, wer Vault nutzt, und Zahlen – nie Namen von Tresoren oder Einträgen.

## Benutzen

### Einträge

- **„Neu“** legt einen Eintrag an: Login, 2FA-Code, Notiz, Karte, WLAN, Identität oder API-Key / Secret, mit eigenen Feldern und dem Passwort-Generator.
- Geheime Felder bleiben verdeckt, bis du **„Anzeigen“** klickst. **„Kopieren“** legt den Wert in die Zwischenablage.
- 2FA: neben dem 2FA-Schlüssel **„QR-Code aus Bild“** (Bild wählen, Screenshot mit Strg+V einfügen oder hineinziehen) oder **„Mit Kamera scannen“**. Auch der Export aus Google Authenticator wird erkannt.
- **„Passt zu“** (unter den Websites): „Ganzer Domain (Standard)“ schlägt den Eintrag auf allen Adressen derselben Domain vor, „Nur genau dieser Adresse“ nur auf genau dem eingetragenen Host (ohne Port, `www.` zählt als eigener Host). Nützlich, wenn unter einer Domain mehrere Dienste laufen, z. B. `nas.example.test` und `cloud.example.test`. Passt ein Host genau, steht der Eintrag vor denen mit nur gleicher Domain.
- WLAN-Einträge zeigen einen **QR-Code** zum Verbinden; „Verstecktes Netz“ für ein Netz, das seinen Namen nicht ausstrahlt.
- **Papierkorb:** Gelöschtes bleibt 30 Tage. **Verlauf:** die letzten 10 Fassungen eines Eintrags.
- **Importieren / Exportieren:** Import aus anderen Passwort-Managern; der Export als CSV ist **unverschlüsselt** – das Portal warnt vorher und fragt noch einmal nach dem Hauptpasswort.

### Tags {#tags}

- Beim Bearbeiten steht vor „Favorit“ das Feld **„Tags“**: Namen tippen, **Enter**, **Komma** oder **Tab** übernimmt, **Rücktaste** im leeren Feld entfernt den letzten Tag, das **×** am Tag entfernt genau diesen. Unter dem Feld schlägt Vault vorhandene Tags vor – zuerst die aus dem gewählten Tresor, dann aus deinen anderen Tresoren. Gibt es einen Tag schon, wird seine Schreibweise übernommen („bank“ wird „Bank“).
- Höchstens **20 Tags** je Eintrag mit je **40 Zeichen**. Ein Komma ist kein Teil eines Tags; „Privat/Familie“ ist **ein** Tag (keine Ordner). Groß- und Kleinschreibung zählen nicht als Unterschied, Umlaute schon („Büro“ ≠ „Buro“).
- Die Liste zeigt bis zu zwei Tags je Eintrag, das Detail die Zeile **„Tags“** – ein Klick auf einen Tag filtert die Liste.
- **Filter:** Über der Liste stehen die Tags mit ihrer Anzahl im gewählten Tresor, dazu **„Ohne Tag“**. Ein Tag zur Zeit; erneutes Klicken hebt den Filter auf. Er gilt zusätzlich zu Tresor, Favoriten und Suche; die Zeile darüber zeigt, was gerade gefiltert ist, mit **„Filter zurücksetzen“**. Die Suche findet Einträge auch über ihre Tags.
- **„Tags verwalten“** (links in der Navigation): jeder Tag mit Anzahl und Tresoren. **Umbenennen** (auf einen vorhandenen Namen: beide werden zusammengeführt) und **Entfernen** ändern alle Einträge in den Tresoren, in denen du schreiben darfst – wahlweise nur in einem Tresor. Tresore, die du nur sehen darfst, bleiben unverändert und werden genannt. Einträge im Papierkorb werden mitgeändert. Jede Änderung ist eine neue Fassung im Verlauf.
- Tags gehören zum Eintrag: In einem geteilten Tresor sieht sie jeder, der den Tresor sieht. Beim Notfallzugriff sind sie schreibgeschützt sichtbar und filterbar.
- **Import:** Ordner und Sammlungen aus Bitwarden, Gruppen aus KeePass(XC) (ohne die oberste Gruppe), die Tags aus 1Password und die Ordner aus LastPass werden zu Tags – abwählbar mit **„… als Tags übernehmen“**. Optional bekommt jeder importierte Eintrag zusätzlich einen Tag wie „Import 06.12.2026“. Einträge aus dem KeePass-Papierkorb werden nur übernommen, wenn du das Häkchen setzt.
- **Export:** Die CSV-Datei enthält die Tags als Zeile `tags: Bank, Finanzen` in der Spalte `fields`. Ältere Versionen lesen sie als weiteres Feld „tags“.

> **Ältere Apps** zeigen Tags noch nicht an, lassen sie beim Speichern aber unverändert. Die Apps ziehen nach.

### Backup-Codes {#backup-codes}

Beim Einrichten von 2FA gibt fast jeder Dienst eine Liste mit **Backup-Codes** aus – für den Fall, dass das Handy mit der 2FA-App fehlt. Jeder Code gilt nur einmal. Vault legt sie direkt am **Login- oder 2FA-Eintrag** ab:

- **Importieren:** Am Eintrag unter dem 2FA-Code **„Importieren …“**, oder **„Neu“ › „Backup-Codes importieren“**. Dann die Datei **hineinziehen**, **„Datei wählen …“** oder den Text mit **Strg+V** einfügen. Gelesen werden **.txt, .csv, .md** (bis 64 KB) und **PDF-Dateien** (bis 5 MB). Auch **„Importieren / Exportieren“** erkennt eine Datei mit Backup-Codes und leitet sie hierher.
- **PDF:** Vault liest die Textebene der PDF direkt im Browser-Tab – auch zweispaltige Listen. Eine **gescannte** PDF (nur ein Bild) hat keinen Text; das sagt der Dialog, eine Texterkennung gibt es nicht. Eine **geschützte** PDF lässt sich nicht lesen – markiere dann die Codes in der PDF, kopiere sie und füge sie ein.
- **Vorschau:** Vault zeigt den gelesenen Text mit Markierungen (Code, unsicher, ignoriert), zählt die Codes und nennt ihre Form, z. B. „4+4 Ziffern“. Codes, die **anders aussehen** als die übrigen (z. B. mit einem „?“), sind gelb und nicht vorgewählt. **„Codes bearbeiten“** öffnet die Liste als Textfeld – ein Code pro Zeile, ein verbrauchter mit ✓ am Ende. Kopf- und Fußzeilen, Datum, Uhrzeit und Telefonnummern werden ignoriert; durchgestrichene oder mit „[x]“ / „✓“ markierte Codes werden als verbraucht übernommen.
- **Speichern in:** Vault schlägt den passenden Eintrag vor (Name, Adresse oder App des Dienstes, dazu der Benutzername). Gibt es keinen eindeutigen, ist **„Neuer Eintrag“** vorgewählt – ein Login ohne Passwort, nur mit den Codes. Hat der Eintrag schon Codes, **ersetzt** der neue Satz sie (der Dienst macht die alten meist ungültig); die alten bleiben im **Verlauf**.
- **Am Eintrag:** Offene Codes sind verdeckt, bis du **„Anzeigen“** klickst; verbrauchte bleiben durchgestrichen sichtbar, damit du sie mit dem Ausdruck abgleichen kannst. Ein Klick auf einen Code **kopiert** ihn, **„Nächsten kopieren“** nimmt den ersten offenen. Abgehakt wird **nie von selbst**: Nach dem Kopieren fragt Vault **„Als verbraucht markieren?“**, oder du setzt das Häkchen selbst. Jedes Häkchen ist eine neue Fassung im Verlauf.
- **Warnung:** Bei **2 oder weniger** übrigen Codes wird das Abzeichen in der Liste gelb („2/10“), bei **0** rot, und der Eintrag erscheint unter **„Fällig“ › „Wenige Backup-Codes“**. Ein einzelner langer **Wiederherstellungscode** wird als „1/1“ geführt und löst keine Warnung aus.
- **Codes in der Notiz:** Stehen Backup-Codes heute unter einer Überschrift wie „Backup-Codes“ in der Notiz oder in einem Zusatzfeld „Recovery Codes“, bietet der Eintrag **„In der Notiz stehen 10 Backup-Codes – übernehmen?“** an; die Zeilen verlassen auf Wunsch die Notiz. Beim **Import** aus Bitwarden, KeePass oder 1Password passiert dasselbe mit **„Backup-Codes übernehmen“**.
- **Geteilte Tresore:** Haken zwei Personen gleichzeitig verschiedene Codes ab, führt Vault beide Stände **automatisch zusammen** – es entsteht keine Konfliktkopie. Mit dem Recht **„Sehen“** und im Notfallzugriff siehst du die Codes und kannst sie kopieren, aber nicht abhaken.
- **Danach:** Die Codes stehen verschlüsselt im Vault. Lösche die **Originaldatei** – das Portal kann Dateien auf deinem Gerät nicht löschen und sagt das. Auch die Zwischenablage kann der Portal-Tab nicht leeren; die Apps tun das nach 30 Sekunden.
- **Datenschutz:** Die Datei verlässt den Browser-Tab nicht. Der Server sieht weder Codes noch ihre Anzahl noch den Dienst; die Suche durchsucht keine Codes.
- **Export:** Die CSV-Datei enthält die Codes als Zeile `backup: 1047 2291 ✓, 3385 6102` in der Spalte `fields` (✓ = verbraucht).

> **Ältere Apps** zeigen Backup-Codes noch nicht an, lassen sie beim Speichern aber unverändert. Die Apps ziehen nach.

### API-Keys und Secrets {#api-keys}

Für API-Tokens, Schlüsselpaare (z. B. AWS, OAuth-Client), CI-Secrets und SSH-Schlüssel gibt es die Art **„API-Key / Secret“**:

- **„Neu“ › „API-Key / Secret“** fragt zuerst nach der **Vorlage**: Allgemein, GitHub-Token, GitHub-Actions-Secret, AWS-Zugangsschlüssel, OAuth-Client oder SSH-Schlüssel. Die Vorlage ändert nur Feldnamen und Vorschläge.
- Felder: **Dienst / Anbieter** (steht in der Liste und wird durchsucht), das **Secret** (verdeckt, auch mehrzeilig wie ein privater Schlüssel), **Umgebung** (Produktion, Staging, Test, Entwicklung), **Key-ID / Client-ID**, **Berechtigungen / Scopes** (nur zur Übersicht), **Variablenname**, **Läuft ab am** mit Erinnerung, **Erstellt am** und **Zuletzt rotiert**.
- **Eingefügt, erkannt:** Bekannte Formate (z. B. GitHub `ghp_` / `github_pat_`, AWS `AKIA`, Stripe, GitLab, Slack, PEM- und SSH-Schlüssel) werden **nur im Browser-Tab bzw. in der App** erkannt; Vault schlägt dann Dienst und Vorlage vor. Nichts davon wird verschickt.
- **Kopieren:** das Secret, die Key-ID oder **„Als Umgebungsvariablen kopieren“** (`NAME=wert`, bei AWS beide Variablen). Die Apps leeren kopierte Secrets nach 30 Sekunden aus der Zwischenablage; der Portal-Tab kann das nicht zuverlässig – überschreibe die Zwischenablage nach dem Einfügen.
- **Secret erzeugen:** Der Generator kann zusätzlich **Hex** und **Base64url** aus 16–64 zufälligen Bytes – für eigene Secrets (Webhook, Signatur). Tokens eines Anbieters kommen vom Anbieter.
- **Ablauf-Erinnerung:** 7, 14 (Standard) oder 30 Tage vorher, oder aus. Erinnert wird **nur nach dem Entsperren** – im Portal-Tab mit einem Hinweis über der Liste, einer Markierung am Eintrag und dem Filter **„Läuft bald ab“**. Der Server kennt kein Datum und schickt keine Mitteilung.
- **Rotieren:** „Als rotiert markieren …“ bzw. „Neuen Wert eintragen …“ nimmt den neuen Wert und ein neues Ablaufdatum; „Zuletzt rotiert“ wird heute. Der alte Wert bleibt im Verlauf (letzte 10 Fassungen).
- **Notizen mit Schlüsseln:** Erkennt Vault in einer Notiz Zeilen wie `GITHUB_TOKEN=…` oder `Wetter-API Key: …`, bietet die Notiz **„In API-Key umwandeln …“** an – als neue Einträge (die Zeilen verlassen auf Wunsch die Notiz) oder die Notiz selbst wird zum API-Key.
- API-Keys werden beim **automatischen Ausfüllen nie vorgeschlagen**.
- **Import / Export:** Der CSV-Export enthält API-Keys (Secret in der Spalte `password`, Key-ID in `username`, der Rest in `fields`); Portal und Apps lesen die Datei gegenseitig ohne Verlust. SSH-Schlüssel aus Bitwarden werden zu API-Keys mit der Vorlage „SSH-Schlüssel“.

> **Mindestversionen der Apps:** Android **1.175.0**, Windows Pro **1.132.0**, Windows Community **1.53.0**. Ältere Apps zeigen API-Keys **nicht an** (sie melden „ließ sich nicht öffnen“), lassen sie aber unverändert – auch beim Schlüsselwechsel eines Tresors. Notfallzugriff und CSV-Export einer älteren App enthalten sie nicht. Aktualisiere deshalb alle Geräte, bevor du API-Keys anlegst.

**Einträge einer neueren Version:** Kennt diese Version eine Art von Eintrag noch nicht, zeigt der Portal-Tab ihn schreibgeschützt mit verdeckten Feldern („App aktualisieren“) statt ihn auszublenden; geändert wird er hier nicht, verloren geht nichts.

### Tresore teilen

Unter **„Tresore & Teilen“** legst du geteilte Tresore an und fügst Personen hinzu. Vor dem Hinzufügen zeigt Vault eine **Sicherheitsnummer** – vergleiche sie mit der Person (z. B. am Telefon). Rollen:

- **Sehen** – Einträge sehen und kopieren,
- **Bearbeiten** – auch anlegen, ändern, löschen,
- **Verwalten** – auch Personen hinzufügen und entfernen, Rollen ändern, den Tresor umbenennen oder löschen.

Ein Tresor hat immer mindestens eine verwaltende Person. Der persönliche Tresor wird nie geteilt.

### Notfallzugriff

Unter **„Notfallzugriff“** benennst du Vertrauenspersonen mit einer Wartezeit (1 bis 720 Stunden). Fordert eine Vertrauensperson Zugriff an, bekommst du eine Mitteilung und kannst ablehnen. Erst wenn die Wartezeit um ist (oder du früher zustimmst), kann sie alle deine Tresore lesen – nur lesen. Du kannst den Zugriff jederzeit zurücknehmen.

### WLAN freigeben

Bei einem WLAN-Eintrag unter **„Freigaben“**: **„Freigabe auf Wandtablet“** oder **„Freigabe auf Portalseite“**, für 5 Minuten, 1 Stunde, 24 Stunden oder dauerhaft. Laufende Freigaben stehen mit Restzeit am Eintrag und lassen sich jederzeit beenden.

> **Hinweis:** Eine Freigabe ist eine **lesbare Kopie** von Netzname, Sicherheit und Passwort auf dem Server – sonst könnten Tablet und Portal sie nicht zeigen. Der Dialog sagt das vorher. Die Portal-Startseite zeigt sie allen angemeldeten Personen, nie einem Kiosk-Gerät und nie ohne Anmeldung.

### Sperren

Der Portal-Tab sperrt sich nach 5 Minuten ohne Eingabe, bei **„Jetzt sperren“** und beim Schließen. Die Schlüssel liegen nur im Speicher des Tabs.

## Berechtigungen

- Vault nutzen kann jede angemeldete Person – nie ein Kiosk-Gerät und nie ein Besuch, der nur über Geräte-Vertrauen erkannt ist.
- In geteilten Tresoren gelten die Rollen Sehen, Bearbeiten, Verwalten. WLAN freigeben oder eine Freigabe beenden darf nur, wer im Tresor mindestens bearbeiten darf.
- Administratoren sehen nur die Übersicht mit Zahlen. Es gibt **kein Zurücksetzen durch einen Administrator**.

## Häufige Fragen / Fehlersuche

**Ich habe mein Hauptpasswort vergessen.**
Wähle beim Entsperren den Wiederherstellungsschlüssel. Danach wählst du ein neues Hauptpasswort und bekommst einen neuen Wiederherstellungsschlüssel – der alte gilt dann nicht mehr. Ohne Wiederherstellungsschlüssel helfen nur ein freigegebener Notfallzugriff oder geteilte Tresore anderer.

**Das Portal zeigt „Bitte melde dich an“.**
Vault braucht eine richtige Anmeldung im Portal. Auf Kiosk-Geräten gibt es Vault nicht.

**„Mit Kamera scannen“ fehlt.**
Das braucht GateControl 1.196.0 oder neuer. „QR-Code aus Bild“ geht immer.

**Beim Speichern meldet Vault eine neuere Fassung.**
Jemand hat den Eintrag inzwischen geändert. Wähle „Meine Fassung speichern“ (die andere bleibt im Verlauf) oder speichere als Kopie.

**Ein API-Key fehlt in der App.**
Die App ist älter als Android 1.175.0, Windows Pro 1.132.0 bzw. Windows Community 1.53.0. Nach dem Update erscheint er; er ging nicht verloren.

**Warum erinnert mich der Server nicht an ablaufende Schlüssel?**
Das Ablaufdatum ist Ende-zu-Ende verschlüsselt – der Server kennt es nicht. Erinnert wird in der App und im Portal-Tab, sobald Vault entsperrt ist.

**Die PDF mit meinen Backup-Codes wird nicht gelesen.**
Ist sie gescannt (nur ein Bild), hat sie keinen Text – tippe die Codes mit „Von Hand eingeben“ ab. Ist sie geschützt, öffne sie, markiere die Codes, kopiere sie und füge sie im Dialog mit Strg+V ein.

**Ein Backup-Code lässt sich nicht abhaken.**
Dafür brauchst du im Tresor mindestens das Recht „Bearbeiten“. Im Notfallzugriff sind die Codes nur lesbar.

**Ein Tag lässt sich nicht umbenennen.**
Tags in Tresoren, die du nur sehen darfst, bleiben, wie sie sind – der Dialog nennt sie. Wer im Tresor bearbeiten darf, kann sie ändern.

**Die WLAN-Karte auf dem Tablet zeigt ein altes Passwort.**
Eine Freigabe ist eine Kopie. Nach einer Änderung am Eintrag bietet der Eintrag „Aktualisieren“ an.

## Neu in 1.8.4

- **Vertrauenspersonen:** Der Server merkt sich, wann der Zugang für eine Vertrauensperson zuletzt erneuert wurde. Die Apps können das später anzeigen.

## Neu in 1.8.3

- **Zugang wiederherstellen:** Dein neues Hauptpasswort und der neue Wiederherstellungsschlüssel gelten erst, wenn du auf „Fertig“ klickst. Bis dahin gelten die alten.
- **Schlüssel beschädigt:** Stimmt dein Passwort, aber der dazu gespeicherte Schlüssel ist beschädigt, sagt die Seite das und was hilft. Stelle bis dahin auf keinem Gerät Fingerabdruck oder Windows Hello um und installiere die App nicht neu.

## Neu in 1.8.2

- **Tresor fehlt nach dem Einspielen einer Sicherung:** War ein Tresor in der Sicherung noch nicht enthalten, behalten die Apps mit einer ihrer nächsten Versionen ihre Kopie. Du kannst sie weiter lesen und in einen neuen Tresor übernehmen.

## Neu in 1.8.1

- **Schlüssel der Tresore:** Die Apps und diese Seite achten jetzt genauer darauf, woher ein neuer Schlüssel kommt. Kann die Seite einen nicht zuordnen, kannst du alles weiter lesen, aber nichts speichern. Prüfe den Tresor dann in einer GateControl-App.

## Neu in 1.8.0

- **Backup-Codes** am Login- und 2FA-Eintrag: verdeckt bis „Anzeigen“, kopieren, abhaken mit Nachfrage „Als verbraucht“, Warnung bei 2 oder weniger übrigen und Filter **„Wenige Backup-Codes“** unter „Fällig“. Siehe [Backup-Codes](#backup-codes).
- **Import** aus Textdatei, **PDF** (Textebene, auch zweispaltig), Einfügen und Ziehen – mit Vorschau, Korrektur und Vorschlag des passenden Eintrags; ein neuer Satz ersetzt den alten (der bleibt im Verlauf).
- Codes aus der **Notiz** oder einem Zusatzfeld übernehmen; beim Import aus Bitwarden, KeePass und 1Password ebenso.
- Gleichzeitiges Abhaken in geteilten Tresoren wird **automatisch zusammengeführt**.

## Neu in 1.7.0

- **Tags** für Einträge: Eingabe mit Vorschlägen, Anzeige in Liste und Detail, **Filter** über der Liste (mit „Ohne Tag“), **„Tags verwalten“** zum Umbenennen und Entfernen über alle Tresore. Siehe [Tags](#tags).
- **Import:** Ordner, Sammlungen und Gruppen aus Bitwarden, KeePass, 1Password und LastPass werden zu Tags; der Export enthält sie.
- „In API-Key umwandeln“: neue API-Keys übernehmen die Tags der Notiz.

## Neu in 1.6.0

- **API-Keys und Secrets** als eigene Art mit Vorlagen (GitHub, GitHub Actions, AWS, OAuth, SSH), Erkennung bekannter Formate im Tab, **Ablauf-Erinnerung** nach dem Entsperren, Filter **„Läuft bald ab“**, **Rotieren**, „Als Umgebungsvariablen kopieren“ und **„In API-Key umwandeln“** für Notizen. Siehe [API-Keys und Secrets](#api-keys).
- Generator: **Hex / Base64url** aus zufälligen Bytes.
- Einträge einer neueren Version werden schreibgeschützt angezeigt statt ausgeblendet.
- Apps: ab Android 1.175.0, Windows Pro 1.132.0, Windows Community 1.53.0.

## Neu in 1.5.0

- **„Passt zu“** pro Eintrag: ganzer Domain oder nur genau diese Adresse. Der Import aus Bitwarden übernimmt „Host“ und „Exakt“. Die Apps ziehen nach.

## Neu in 1.4.3

- **Weniger Schreibarbeit:** „Zuletzt gesehen“ eines Kontos geht jetzt auf 10 Minuten genau. Auf einem langsamen Datenträger (NAS mit Festplatten) bleibt GateControl dadurch flüssiger.

## Neu in 1.4.2

- Dieses Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0).

Zuletzt in 1.4.1: „Verstecktes Netz“ im WLAN-Editor des Portals; QR-Code und Freigabe finden dann auch Netze ohne ausgestrahlten Namen.
