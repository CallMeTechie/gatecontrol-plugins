<!-- version: 1.26.2 -->
# Mail

## Was das Plugin kann

- **Alle E-Mail-Konten an einem Ort:** GMX, WEB.DE, T-Online, Gmail, Outlook.com, Microsoft 365 oder jedes andere IMAP-Konto – in der GateControl-App und im Portal-Tab „Mail“.
- **Ein gemeinsamer Posteingang** („Alle Posteingänge“), aufgeteilt in **Relevant** und **Sonstige**. Push bei neuer Mail.
- **Schutz vor Zählpixeln:** Bilder aus dem Internet lädt Mail erst nach „Bilder laden“ oder „Immer von diesem Absender“.
- **Senden** mit „Rückgängig“ (10 Sekunden) und „Später senden“.
- **Anhänge in Drive** speichern und aus Drive anhängen.
- **KI** über den KI-Anbieter von GateControl: „Kurz gesagt“, „Zu tun“ und Antwortvorschläge.
- **Kalender:** eigene GateControl-Kalender, die Kalender der Konten (Microsoft 365, CalDAV wie GMX oder WEB.DE, Gmail nur lesend), Einladungen, Erinnerungen; Termine aus Familie und Alltag und Geburtstage eingeblendet.
- **Kontakte:** ein Adressbuch mit den Kontakten der Konten, Gruppen und Dubletten-Abgleich.
- **Frei/Gebucht, geteilte Kalender und Ressourcen** (ab 1.9.0): Termine mit anderen planen, Kalender teilen, Räume, Fahrzeuge und Geräte buchen.

## Voraussetzungen

- GateControl **1.219.0** oder neuer (der Reiter „Ressourcen“ und Buchungsanfragen per E-Mail ab 1.225.0, Vorschlag für Absendername und Signatur aus dem Profil ab 1.280.0).
- Eine **Lizenz** mit Plätzen für Personen (Familie oder Business).
- Für Anhänge in Drive: das Plugin Drive ab 1.15.0. Für die KI: ein KI-Anbieter in GateControl.
- Für Outlook.com und Microsoft 365: die Microsoft-Anmeldung (die Registrierung des Herstellers ist voreingestellt).

## Einrichten

### Als Administrator

Unter **Einstellungen › Plugins › Mail › Einstellungen**:

1. **Wer Mail nutzen darf:** alle oder ausgewählte Personen und Gruppen. Jede erlaubte Person bekommt beim ersten Öffnen einen Platz der Lizenz, solange Platz ist. Die Karte **„Personen und Lizenz“** zeigt „x von y Personen“ und jede Person mit ihrem Platz.
2. **Konten je Person** (1–20), **Aufbewahrung** (1/3/6/12/24 Monate oder alles), **Anhänge** (bei Bedarf laden oder immer bis 10 MB) und **Speicher je Person** (1–100 GB).
3. **KI** (Leiste „Kurz gesagt“, Sortieren, automatisches Ablegen in Drive), **Kalender** und **Kontakte** ein- oder ausschalten.
4. **Microsoft:** die voreingestellte Registrierung oder eine eigene Client-ID. Blockiert eure Firma die Zustimmung durch Benutzer, öffnet der Microsoft-Admin den Freigabe-Link auf dieser Seite.
5. **Speicherorte** (optional): Wo die Anhänge liegen, wählst du unter **Einstellungen › Plugins › Mail › Übersicht › Speicherorte** – dieser Server oder ein Speicherziel (NAS, S3, OneDrive, Google Drive).
6. **Ressourcen** (optional): Reiter **„Ressourcen“** – Räume, Fahrzeuge, Geräte mit Name, Art, Standort, Plätzen, wer buchen darf, automatischer Zusage oder Freigabe und Regeln.

Administratoren sehen nur Zahlen – nie die Mails, Termine oder Kontakte anderer.

### Als Person: Konto hinzufügen

Im Portal-Tab **„Mail“** (oder in der App) › Einstellungen › **„Konto hinzufügen“** und den Anbieter wählen:

- **GMX / WEB.DE:** erst im Webmail unter Einstellungen › POP3/IMAP-Abruf den Zugriff per IMAP erlauben, dann E-Mail und Passwort.
- **T-Online:** das E-Mail-Passwort aus dem Telekom-Kundencenter, nicht das Passwort deines Telekom-Logins.
- **Gmail:** ein **App-Passwort** – Bestätigung in zwei Schritten einschalten, dann unter myaccount.google.com › Sicherheit › App-Passwörter eins erstellen.
- **Outlook.com / Microsoft 365:** Anmeldung bei Microsoft. Im Portal zeigt Mail einen Code, den du auf der Seite von Microsoft eingibst. GateControl sieht dein Passwort nie.
- **Anderes Konto (IMAP):** Server und Zugangsdaten deines Anbieters.

Absendername und Signatur schlägt Mail aus deinem Profil vor („Mein Profil“: Vor- und Nachname). Du kannst beides ändern oder leeren, bevor du verbindest.

Die Zugangsdaten werden verschlüsselt gespeichert. Die erste Synchronisierung holt die neuesten Mails zuerst.

## Benutzen

### Mails

- **Mehrere Mails auf einmal:** In der App lange auf eine Mail drücken, im Portal das Kästchen vor der Mail anklicken (Umschalt-Klick wählt einen Bereich). Dann gelten Archivieren, Löschen, Verschieben, Kopieren, Gelesen/Ungelesen, Markieren und Spam für alle ausgewählten. **„Alle N auswählen“** nimmt jede Mail des Ordners, auch die noch nicht geladenen (bis 2000). Danach holt **„Rückgängig“** im Hinweis unten alles zurück – zwei Minuten lang.
- **Verschieben und Kopieren** in einen Ordner desselben Kontos; zuletzt benutzte Ordner stehen oben. In Ordner anderer Konten kopieren kommt später.
- **Löschen:** Die Mails kommen in den Papierkorb. Mit **„Vor dem Löschen fragen“** (Einstellungen) fragt Mail vorher, sonst gibt es „Rückgängig“. Im Papierkorb wird endgültig gelöscht – das fragt Mail immer. Hat ein Konto keinen Papierkorb, löscht Mail nichts und sagt es.
- **Wischen / Schnellaktionen:** In den Einstellungen für jede Richtung eine von sieben Aktionen: Archivieren, Löschen, Gelesen/Ungelesen, Markieren, Verschieben, In Spam oder Nichts. Das gilt für alle deine Geräte; ältere Apps zeigen die drei neuen Aktionen als „Nichts“.
- **Relevant / Sonstige:** Newsletter und automatische Mails landen meist in „Sonstige“, Mails von Leuten, denen du schreibst, in „Relevant“. Ordnest du einen Absender um, merkt sich Mail das.
- **Unterhaltungen und Filter:** Mit „Mit Anhang“ (oder in Relevant/Sonstige) steht eine Unterhaltung mit ihrer neuesten Mail, die zum Filter passt.
- **Suchen:** Schon beim Tippen erscheinen Treffer (ab zwei Zeichen). Die Wörter dürfen in beliebiger Reihenfolge stehen, auch das letzte muss nicht fertig sein; ä/ae/a und ß/ss sind gleich. "In Anführungszeichen" bleibt ein Textstück zusammen. Kurz nach dem letzten Buchstaben (oder mit Enter) kommen Treffer aus den Mailtexten und ältere Mails vom Anbieter darunter dazu. Beim Anbieter wird nach höchstens drei Wörtern gesucht, den längsten; dort kann ein weiteres Wort fehlen. Esc bringt die vorige Liste zurück.
- **Lesen:** Bilder erst nach „Bilder laden“. Anhänge mit **„In Drive speichern“** (mit Vorschlag für den Ordner) oder „Alle in Drive speichern“.
- **Schreiben:** „Senden“ geht nach 10 Sekunden raus – bis dahin „Rückgängig“. „Später senden“ plant die Mail. Ist der Server nicht erreichbar, versucht Mail es dreimal; danach kommt die Mitteilung „Eine Mail konnte nicht gesendet werden“.
- **KI:** „Kurz gesagt“ fasst zusammen, „Zu tun“ findet Aufgaben, dazu Antwortvorschläge. Einen Punkt aus „Zu tun“ antippen › **„Erledigt“** hakt ihn ab (durchgestrichen), „Wieder offen“ nimmt das zurück.
- **„Notizen & Aufgaben“** (wenn installiert): Punkte aus „Zu tun“ sind nur Vorschläge – erst **„Als Aufgabe übernehmen“** (Punkt antippen) trägt sie dort ein; deine markierten Mails stehen dort immer. Beides erscheint in „Mein Tag“ bzw. bei den Aufgaben – Mails geschäftlicher Konten unter „Arbeit“. Dort abhaken erledigt den Punkt in Mail bzw. entfernt die Markierung der Mail; antippen öffnet die Mail.

### Kalender und Kontakte

- **Kalender:** Tag, Woche, Monat, Liste; Termine anlegen, ändern, löschen; Einladungen beantworten (die Karte in der Mail). Erinnerungen kommen als Push.
- **Frei/Gebucht:** Im Termin zeigt Mail je Person und Ressource frei oder gebucht – nie Titel – und **„Vorschläge, bei denen alle können“** in deiner Arbeitszeit.
- **Arbeitszeit:** im Portal unter Kalender › Kalender-Einstellungen, in den Apps unter Mail › Einstellungen › Kalender – die Arbeitstage und „Von“/„Bis“ (Standard Mo–Fr 8–18 Uhr). Vorschläge kommen nur aus dieser Zeit.
- **Teilen:** im Menü eines eigenen Kalenders „Teilen“ mit Personen oder Gruppen – Frei/Gebucht, Lesen oder Bearbeiten. Mit dir Geteiltes steht unter „Mit mir geteilt“. Ist ein Kalender mit dir auf „Bearbeiten“ geteilt, kannst du dort auch neue Termine anlegen (ohne Teilnehmer).
- **Ressource buchen** im Kalender oder „Ressource hinzufügen“ im Termin. Mit Freigabe geht eine Anfrage an die Freigebenden; sie sehen sie unter „Anfragen“.
- **Kalender „Aufgaben“** (ab 1.15.0, mit Notizen & Aufgaben ab 1.3.0): Aufgaben mit Datum und Uhrzeit stehen als Termin von 30 Minuten in einem eigenen Kalender „Aufgaben“ – ohne Termin-Erinnerung, denn erinnert wird über die Aufgabe. Geändert wird in Notizen & Aufgaben; eine erledigte Aufgabe bleibt als „✓ …“ stehen. Der Kalender ist immer ein GateControl-eigener Kalender, auch wenn du ein Microsoft- oder CalDAV-Konto hast. Ausblenden kannst du ihn wie jeden Kalender; abschalten in Notizen & Aufgaben › Einstellungen.
- **Termine in „Notizen & Aufgaben“** (ab 1.18.0, mit Notizen & Aufgaben ab 1.9.0): Die Schnell-Eingabe dort legt echte Termine in deinem Kalender an, und deine Termine der nächsten 30 Tage stehen dort auf der Übersicht. Siehe „Neu in 1.18.0“.
- **Kontakte:** Suche, Gruppen, Dubletten zusammenführen, vCard-Import und -Export, „Als Kontakt speichern“ aus einer Mail.

### Mitteilungen

Neue Mail, Mail nicht gesendet, Termin-Erinnerung, Einladung, geteilter Kalender, Buchungsanfrage, Zusage oder Absage einer Buchung. Jede Person schaltet die Themen in den Mitteilungs-Einstellungen von GateControl ab.

Buchungsanfragen sowie Zusagen und Absagen kommen ab GateControl 1.225.0 auch per E-Mail an die Adresse deines GateControl-Kontos. Abschalten kannst du das je Thema mit **„Auch per E-Mail“**: im Portal unter Benachrichtigungen und in den Apps unter Einstellungen › Benachrichtigungen.

## Berechtigungen

- Mail nutzt nur, wen der Administrator erlaubt und wer einen Platz der Lizenz hat. Ohne Platz zeigt das Portal „Mail ist für dich noch nicht freigeschaltet“.
- Jede Person sieht nur ihre eigenen Konten, Mails, Kalender und Kontakte – und was andere mit ihr teilen.
- Private Termine sind bei jeder Freigabe „gebucht“. Frei/Gebucht schaltet jede Person in ihren Mail-Einstellungen ab.
- Ressourcen buchen nur die Personen und Gruppen, die der Administrator einträgt.

## Häufige Fragen / Fehlersuche

**GMX oder WEB.DE lehnt die Anmeldung ab.**
Erlaube im Webmail unter Einstellungen › POP3/IMAP-Abruf den Zugriff per IMAP.

**Gmail lehnt das Passwort ab.**
Gmail braucht ein App-Passwort statt deines normalen Passworts.

**„Die Microsoft-Anmeldung ist noch nicht eingerichtet“.**
Der Administrator richtet sie unter Einstellungen › Plugins › Mail › Einstellungen ein.

**Für mein Microsoft-Konto fehlen die Rechte für Kalender und Kontakte.**
Melde dich noch einmal bei Microsoft an. Erlaubt eure Firma das nur dem Microsoft-Admin, gib ihm den Freigabe-Link weiter.

**„Notizen & Aufgaben“ sagt „Microsoft braucht noch deine Zustimmung“.**
Dort unter „Umziehen › Microsoft To Do“ auf „Bei Microsoft zustimmen“ tippen und den Code eingeben. Blockiert eure Firma die Zustimmung durch Benutzer, gibt der Microsoft-Admin `Tasks.ReadWrite` über den Freigabe-Link frei.

**Ein Anhang lässt sich gerade nicht öffnen.**
Liegen die Anhänge auf einem Speicherziel, das nicht erreichbar ist, versucht Mail es später erneut.

**Frei/Gebucht zeigt „unbekannt“.**
Die Person hat Frei/Gebucht abgeschaltet oder ist nicht in GateControl. Kolleginnen in Microsoft 365 erscheinen über dein Microsoft-Konto.

## Neu in 1.26.2

- **Entwurf auf zwei Geräten:** Mail fragt auch bei schlechter Verbindung, welcher Text gelten soll.
- **Verwerfen:** Liegt die Mail schon im Postausgang, wird sie nicht gelöscht. Anhalten kannst du sie dort mit „Bearbeiten“.

## Neu in 1.26.1

- **Ein leerer Entwurf bleibt**, wenn du inzwischen auf einem anderen Gerät weitergeschrieben hast. Du findest ihn unter „Entwürfe“.

## Neu in 1.26.0

- **Entwürfe in der Weboberfläche:** Was du in einer neuen Mail schreibst, speichert Mail kurz danach von selbst als Entwurf, auch wenn du das Fenster schließt. Unter „Entwürfe“ in der Leiste öffnest du ihn wieder, mit Anhängen und Absender.
- **Lässt sich nicht speichern** (zum Beispiel ohne Verbindung): Das Fenster bleibt offen, und Mail versucht es weiter. Mit „Verwerfen“ kommst du trotzdem heraus.
- **Auf zwei Geräten geöffnet:** Hat sich der Entwurf anderswo geändert, zeigt Mail dir den anderen Text und fragt, was bleiben soll. „Beide behalten“ macht aus deinem einen eigenen Entwurf.
- **Löschen:** über den Papierkorb in der Liste oder „Verwerfen“, beides mit Rückfrage. Ein gelöschter Entwurf lässt sich nicht zurückholen.

## Neu in 1.25.2

- **In der Weboberfläche gehen wieder:** Konto entfernen, Kalender, Kontakt oder Gruppe löschen, Verknüpfung lösen und Zusammenführen rückgängig. Mail fragt vorher in einem eigenen Fenster.
- **Anhang aus Drive:** Die neue Mail bleibt offen. Bei Dateien über 20 MB wählst du „Als Kopie“ oder „Als Link“.

## Neu in 1.25.1

- **Leere Einträge verschwinden:** In manchen Ordnern standen Einträge ohne Absender und Betreff. Mail holt diese Mails nach dem Update einmal im Hintergrund neu. Gibt es eine Mail auf dem Mailserver nicht mehr, verschwindet ihr Eintrag. Du musst nichts tun.

## Neu in 1.25.0

- **KI-Suche im Browser:** „Mit KI“ und „Antwort aus den Treffern“ gibt es jetzt auch im Portal, am PC und am Handy.
- **„Mit KI“:** Schreib einen Satz ins Suchfeld und drück auf „Mit KI“ oder Strg+Enter. Die Filter stehen darunter. Tipp auf einen, um ihn zu ändern, auf ✕, um ihn zu entfernen.
- **„Antwort aus den Treffern“:** Der Knopf steht über den Treffern. Du siehst vorher, welche Mails an wen gehen. Erst „Mails senden und fragen“ schickt sie ab.
- **Zu jedem Satz der Beleg:** Darunter steht das Zitat mit Name, Mailadresse und Datum. Ein Klick öffnet die Mail. Die KI kann sich irren, prüfe wichtige Angaben.
- **Weniger Spuren:** Was du im Browser suchst, steht nicht mehr im Zugriffsprotokoll des Servers.
- **Was es kostet (für Administratoren):** Unter Einstellungen › Plugins › Mail › „KI“ steht bei beiden Schaltern, was die letzten Sätze und Fragen gekostet haben. Die Beträge rechnet GateControl aus. Kennt es den Preis des Modells nicht, nimmt es einen absichtlich hohen Wert an. Vor der ersten Frage steht dort noch keine Zahl, denn der Preis hängt vom KI-Modell und von der Länge der Mails ab. Eine KI zu Hause kostet nichts je Frage.

## Neu in 1.24.1

- **Ordner bleiben nicht mehr stehen:** Haben sich in einem Ordner auf einen Schlag mehr als 500 Mails geändert, zum Beispiel im Papierkorb nach dem Löschen sehr vieler Mails, hat Mail ihn bei manchen Anbietern nicht mehr abgeglichen. Das holt Mail jetzt von selbst nach.
- **Langsame Anbieter:** Mail verschiebt und löscht in kleineren Gruppen und wartet länger auf die Antwort.
- **Lehnt der Anbieter das Verschieben ab,** etwa weil das Postfach voll ist, bleiben die Mails in der Liste, und Mail sagt es.

## Neu in 1.24.0

- **„Antwort aus den Treffern“:** Stell eine Frage zu den gefundenen Mails, zum Beispiel „Wann läuft mein Vertrag aus?“. Die KI antwortet und nennt zu jeder Aussage die Mail und die Stelle darin. Die Apps zeigen den Knopf nach ihrem nächsten Update, das Portal ab Version 1.25.0.
- **Du entscheidest, was hinausgeht:** Vorher siehst du, welche Mails an wen gehen, und kannst sie abwählen. Höchstens fünf sind es, Werbung ist schon abgewählt. Absendername, Betreff, Datum und Text gehen mit. Empfänger und Anhänge bleiben hier.
- **Läuft die KI bei dir zu Hause**, verlässt nichts das Haus, und die App sagt das auch.
- **Ohne Beleg keine Antwort:** Jeder Satz braucht ein wörtliches Zitat aus der genannten Mail, sonst fällt er weg. Internetadressen, Ruf- und Kontonummern werden entfernt, die findest du in der Mail selbst. Die KI kann sich trotzdem irren, prüfe wichtige Angaben.
- **Grenzen:** zehn Fragen je Person und Stunde, dazu das Monatslimit. Mails aus Konten, die von der KI ausgenommen sind, lassen sich nicht auswählen.
- **Für Administratoren:** Der eigene Schalter „Antwort aus den Treffern“ steht unter Einstellungen › Plugins › Mail › „KI“. War „Kurz gesagt“ oder „KI bei der Suche“ vor dem Update aus, beginnt er auf „aus“.

## Neu in 1.23.0

- **Sehr viele Mails auf einmal:** Löschen, Verschieben, Archivieren, Spam, Gelesen und Markieren gehen jetzt auch mit Tausenden Mails und bei langsamen Anbietern. Im Browser siehst du, wie weit es ist („120 von 600 Mails erledigt“).
- **Klappt etwas nicht,** bleiben diese Mails in der Liste und markiert. „Rückgängig“ gilt für alles, was verschoben wurde, auch solange der Auftrag noch läuft.
- **Microsoft-Konten** sind dabei deutlich schneller.

## Neu in 1.22.0

- **„Mit KI“ suchen:** Beschreibe in einem Satz, was du suchst, zum Beispiel „Rechnung vom Stromanbieter aus dem Sommer mit Anhang“. Die KI macht daraus Suchfilter, die du ändern oder entfernen kannst. Die Apps zeigen den Knopf nach ihrem nächsten Update, das Portal ab Version 1.25.0.
- **An die KI geht nur der Satz**, dazu das heutige Datum und die Sprache. Keine Mail, keine Adresse, kein Kontoname. Sie wird nur gefragt, wenn du auf den Knopf drückst.
- **Findet sich vom geratenen Absender nichts**, sucht die App ohne ihn weiter und sagt es dazu.
- **Für Administratoren:** Der Schalter „KI bei der Suche“ steht unter Einstellungen › Plugins › Mail › „KI“. Er ist eingeschaltet, außer „Kurz gesagt“ und das Sortieren mit KI waren vor dem Update beide aus. Es gelten auch das Monatslimit und die Konten, die von der KI ausgenommen sind. Je Person sind es höchstens 20 Sätze in der Stunde.

## Neu in 1.21.1

- **Konto ohne eindeutigen Papierkorb:** Im Browser steht beim Löschen jetzt, was zu tun ist.

## Neu in 1.21.0

- **Suchen beim Tippen:** Im Portal erscheinen die Treffer schon, während du schreibst, ohne Enter. Die Apps können das nach ihrem nächsten Update.
- **Zuerst schnell, dann gründlich:** Gesucht wird zuerst in Betreff, Absender, Empfänger und Anriss. Hältst du kurz inne, folgen die Texte der Mails und dann ältere Mails beim Anbieter. Diese Treffer stehen unter eigenen Überschriften, damit nichts verrutscht.
- **Mehrere Wörter** müssen alle vorkommen, aber nicht nebeneinander. Umlaute sind egal: „muller“ findet „Müller“. Die Fundstelle ist hervorgehoben.
- **Tipp für Administratoren:** Mit eingeschalteter Volltextsuche (Einstellungen › Plugins › Mail › „Suche“) sind die Mailtexte von Anfang an dabei.

## Neu in 1.20.5

- **Kopie in „Gesendet“:** Der bisherige Ordner bleibt es, auch wenn er weiter unten liegt oder es zwei passende gibt. Hat ein Konto gar keinen, sagt Mail nach dem Senden, dass die Kopie fehlt.
- **Papierkorb nicht eindeutig:** Mail nennt dir die Ordner, die es sein könnten.

## Neu in 1.20.4

- **Löschen legt Mails zuverlässig in den Papierkorb**, auch viele auf einmal und mit ganzen Unterhaltungen. Endgültig gelöscht wird nur, was du im Papierkorb auswählst. Ältere Apps lassen Mails im Papierkorb liegen: Aktualisiere dann die App oder öffne Mail im Browser.
- **Konto ohne Papierkorb:** Mail löscht dann nichts und sagt es dir. Lege beim Anbieter auf oberster Ebene einen Ordner „Papierkorb“ an, Mail findet ihn beim nächsten Löschen. Das gilt auch, wenn es zwei gleich gute Ordner gibt, etwa „Trash“ und „Papierkorb“: Dann wählt Mail keinen.
- **„Rückgängig“ nach Kopieren** entfernt nur, was sicher die Kopie ist.

## Neu in 1.20.3

- **Nachprüfung im Hintergrund:** Nutzen mehrere Personen Mail, vergleicht Mail gespeicherte Texte einmal in Ruhe mit dem Mailserver und lädt neu, was nicht übereinstimmt. Du kannst währenddessen normal weiterarbeiten. In deinem Postfach ändert sich nichts.

## Neu in 1.20.2

- **Aufgeräumt:** Mail räumt nach dem Update einmal im Hintergrund auf. Bei einzelnen Mails werden Text, Anhänge oder die KI-Zusammenfassung beim nächsten Öffnen neu geladen, das kann einen Moment dauern. In deinem Postfach ändert sich nichts.

## Neu in 1.20.1

- **Fehlt ein Anhang, sagt Mail es:** Leitest du eine Mail weiter und die ursprüngliche Mail wird vor dem Senden gelöscht, geht deine Mail nicht ohne den Anhang hinaus. Du bekommst eine Mitteilung mit dem Namen des Anhangs, der Entwurf bleibt. Nimm den Anhang heraus oder füge ihn neu an und sende noch einmal.

## Neu in 1.20.0

- **Ungelesene Mails besser erkennbar:** Im Portal-Tab „Mail“ hat eine ungelesene Mail jetzt einen grünen Punkt vor der Zeile, einen leicht grün getönten Hintergrund, den Absender fett, den Betreff halbfett und die Uhrzeit grün. Gelesene Mails stehen ruhiger in Grau. Der kleine Punkt am Bild zeigt weiter die Farbe des Kontos. Eine geöffnete oder angehakte Mail ist kräftiger hinterlegt und umrandet. Screenreader sagen „Ungelesen“ an.

## Neu in 1.19.2

- **Kein ständiges Neu-Anmelden mehr:** Lehnt dein Mail-Anbieter die Anmeldung einmal ab (Wartung, zu viele Verbindungen, kurze Störung), versucht Mail es nach 10 Minuten erneut, statt sofort das Passwort zu verlangen. Erst wenn die Anmeldung wiederholt scheitert, zeigt Mail „Anmeldung abgelehnt“ – und probiert es danach selbst weiter (nach 15 Minuten, nach 1 Stunde, dann alle 6 Stunden). Klappt es wieder, geht es ohne neues Passwort weiter. Ein abgelehnter Versand ändert am Abruf deines Postfachs nichts mehr.

## Neu in 1.19.1

- **Aufgaben aus Werbung aufgeräumt:** Aufgaben, die vor 1.19.0 automatisch aus Werbe-Mails oder Newslettern angelegt wurden (z. B. Rabatt- oder Gutschein-Fristen), verschwinden beim Update einmalig aus „Notizen & Aufgaben“. Was du selbst mit „Als Aufgabe übernehmen“ eingetragen hast, und automatisch angelegte Punkte aus anderen Mails bleiben.

## Neu in 1.19.0

- **Keine Aufgaben mehr ungefragt aus Mails:** Bisher landete alles, was die KI in einer geöffneten Mail als „Zu tun“ fand, automatisch in „Notizen & Aufgaben“ – auch Fristen aus Werbung. Jetzt bleibt „Zu tun“ ein Vorschlag in der Mail. Punkt antippen › **„Als Aufgabe übernehmen“** trägt ihn ein, „Aus den Aufgaben nehmen“ nimmt ihn wieder heraus.
- **Werbung und Newsletter:** Mails mit Abmelde-Link (List-Unsubscribe), Verteiler-Mails, Mails, die die KI oder du nach „Sonstige“ sortiert hast, und Mails mit typischen Rabatt-, Gutschein- oder Sale-Betreffs bekommen keine „Zu tun“-Vorschläge mehr. Einzelne Rabatt- oder Gutschein-Punkte fallen auch bei anderen Mails weg.
- **Was schon eingetragen war, bleibt:** Aufgaben, die vor dem Update automatisch aus Mails angelegt wurden, verschwinden nicht von selbst. Du kannst sie dort abhaken oder in der Mail „Aus den Aufgaben nehmen“; nach 30 Tagen verschwinden sie wie bisher.
- Für Administratoren: keine neue Zustimmung, keine neue Einstellung.

## Neu in 1.18.0

- **Termine aus „Notizen & Aufgaben“:** Dort gibt es in der Schnell-Eingabe jetzt die Art „Termin“ (Notizen & Aufgaben ab 1.9.0). Ein solcher Termin steht direkt in deinem Kalender hier – in deinem Standardkalender oder in dem, den du wählst. Mit Ort, mit der Erinnerung deines Kalenders (oder einer gewählten), ganztägig oder mit Uhrzeit, auch als Serie.
- **Deine Termine auf der Aufgaben-Übersicht:** Mail meldet die Termine der nächsten 30 Tage an „Notizen & Aufgaben“. Sie stehen dort unter „Termine heute“, „Demnächst“ und „Geplant“. Welche Kalender erscheinen, stellst du in „Notizen & Aufgaben“ ein (Einstellungen › „Termine aus dem Kalender“). Abonnierte Kalender und der Kalender „Aufgaben“ sind dort zunächst aus.
- **Was nicht gemeldet wird:** Einladungen, die du noch nicht beantwortet oder abgesagt hast, abgesagte Termine, und aus geteilten Kalendern alles, was du dort nur als „Gebucht“ siehst.
- **Direkt zum Termin:** Tippst du in „Notizen & Aufgaben“ im Portal auf einen Termin, öffnet sich hier der Kalender mit diesem Termin.
- **„Mehr Angaben …“:** In der Schnell-Eingabe von „Notizen & Aufgaben“ im Portal öffnet dieser Knopf hier das Formular „Neuer Termin“ – schon ausgefüllt mit Titel, Tag, Uhrzeit, Ort, Kalender, Erinnerung und Wiederholung. Gespeichert wird hier, mit allem, was das Formular kann (Teilnehmer, Beschreibung …).
- Für Administratoren: Das Update von Mail braucht keine neue Zustimmung. Das Update von „Notizen & Aufgaben“ auf 1.9.0 fragt einmal nach der Berechtigung „Kalender in Mail auflisten“.

## Neu in 1.17.3

- **„In Drive speichern“ bei ungewöhnlichen Anhängen:** Anhänge mit einem ungewöhnlichen oder fehlenden Dateityp – zum Beispiel weitergeleitete Mails (.eml), HTML-Seiten oder Dateien ohne Typangabe – lassen sich in Microsoft-Konten jetzt öffnen und in Drive speichern; Mail bestimmt den Typ dann aus der Dateiendung oder legt die Datei als Download ab. Vorher endete das mit „Etwas ist schiefgegangen“.
- **Klare Meldung statt Fehler:** Nimmt GateControl oder Drive eine Datei dieser Art trotzdem nicht an, sagt Mail das jetzt so („Diese Art von Datei kann GateControl nicht annehmen“) statt „Etwas ist schiefgegangen“ oder „Drive ist nicht erreichbar“.

## Neu in 1.17.2

- **Ältere Mails in der richtigen Reihenfolge:** Blätterst du über die Aufbewahrung hinaus, holt Mail die älteren Mails jetzt nach ihrem Datum vom Server. Vorher kamen sie in der Reihenfolge, in der sie im Ordner gelandet sind – in importierten oder umgezogenen Ordnern rutschten dabei neuere Mails über die Stelle, an der du schon warst, und tauchten nie auf (oder die Liste sprang).
- **Ende der Liste bleibt das Ende:** Hat Mail alle älteren Mails eines Ordners geholt, merkt es sich das jetzt auch über den nächsten Abgleich hinaus. Vorher fragte die Liste an ihrem Ende jedes Mal erneut beim Server nach und zeigte „Weitere laden“, obwohl nichts mehr kam. Räumt Mail alte, ungelesene Mails wieder weg, holt die Liste sie beim Weiterblättern erneut.

## Neu in 1.17.1

- **„Mit Anhang“ zeigt alle Unterhaltungen:** Steckt der Anhang nur in einer älteren Mail, die über die Aufbewahrung hinaus auf dem Server liegt, erscheint die Unterhaltung jetzt auch. Beim Weiterblättern holt Mail ältere Mails vom Server, bis die Seite voll ist; „Weitere laden“ hört erst auf, wenn der Server keine älteren Mails mehr hat.
- **Schneller bei „Mit Anhang“:** Die Liste liest nur noch die Mails mit Anhang, nicht mehr jede Mail des Ordners.
- **Kontakte:** Der Abgleich schreibt Kontakte, die sich nicht geändert haben, nicht mehr neu. Deine Apps bekommen dafür keine Meldung mehr – weniger Arbeit für Server und Telefon.
- **Virenscan:** Viele Prüfergebnisse auf einmal (etwa nach der nächtlichen Nachprüfung) schreibt Mail gesammelt; Ergebnisse, die gleich bleiben, schreibt es gar nicht.

## Neu in 1.17.0

- **Absendername und Signatur aus deinem Profil:** Mit GateControl 1.280.0 hast du ein eigenes Profil („Mein Profil“ im Portal und in der App). Fügst du ein Konto hinzu, stehen dein Vor- und Nachname von dort schon als Absendername und als Signatur im Formular. Du kannst beides ändern oder leeren.
- **Beim Bearbeiten eines Kontos:** Weicht der Absendername von deinem Profil ab oder ist die Signatur leer, bietet der Kontodialog „Übernehmen“ an. Gespeichert wird erst mit „Speichern“.
- **Nur ein Vorschlag:** Änderst du später deinen Namen im Profil, bleiben Absendername und Signatur deiner Konten, wie sie sind. Sie gelten weiter je Konto.
- Ohne Namen im Profil oder auf einem älteren GateControl schlägt Mail wie bisher deinen Anzeigenamen vor. Beim Update fragt GateControl einmal nach der neuen Berechtigung „Nutzerprofil“ (liest Vor- und Nachname).

## Neu in 1.16.0

- **Dein Adressbuch im Messenger:** Ist der Messenger (ab 1.18.0) mit WhatsApp-Verknüpfung installiert, zeigt „Neuer Chat“ deine Kontakte mit Telefonnummer im Abschnitt „Aus deinem Adressbuch“. Der Messenger liest nur deine eigenen Kontakte, nur Name und Telefonnummern, und ändert nichts daran.
- **Mobil zuerst:** Hat ein Kontakt mehrere Nummern, stehen Mobilnummern vorn, dann Geschäftlich und Privat; Festnetznummern stehen ausgegraut unten.
- Sind die Kontakte in Mail ausgeschaltet oder hast du keinen Platz in Mail, fehlt der Abschnitt im Messenger.

## Neu in 1.15.1

- **Schnellere Suche bei eingeschalteter Volltextsuche:** Die Suche sieht die Mails, die schon im Suchverzeichnis stehen, nicht mehr zusätzlich einzeln an. Das spart bei jeder Suche viele Zugriffe auf den Datenträger – am meisten bei großen Postfächern und langsamen Platten. Die Ergebnisse sind dieselben.
- Ist die Volltextsuche ausgeschaltet, ändert sich nichts.

## Neu in 1.15.0

- **Kalender „Aufgaben“:** Ist Notizen & Aufgaben (ab 1.3.0) installiert, steht jede Aufgabe mit Datum und Uhrzeit als Termin von 30 Minuten in einem eigenen Kalender „Aufgaben“ – bei der Person, der die Aufgabe gehört. So siehst du Aufgaben neben deinen Terminen.
- **Keine doppelte Meldung:** Der Termin hat keine eigene Erinnerung. Erinnert wird über die Aufgabe, mit den Knöpfen „Erledigt“ und „Später“.
- **Ändern in Notizen & Aufgaben:** Titel, Uhrzeit, Verschieben, Erledigen und Löschen ziehen im Kalender nach. Eine erledigte Aufgabe bleibt als „✓ …“ stehen und gibt die Zeit frei; eine gelöschte verschwindet. Was du am Termin im Kalender änderst, überschreibt die Aufgabe bei ihrer nächsten Änderung.
- **Immer ein GateControl-Kalender:** auch mit Microsoft-365- oder CalDAV-Konto. So gibt es ihn für alle, er hängt nicht an der Erreichbarkeit eines Anbieters, und kein Anbieter hängt dem Termin eine eigene Erinnerung an.
- **Abschalten:** für alle in den Plugin-Einstellungen von Notizen & Aufgaben („Aufgaben mit Uhrzeit in den Kalender eintragen“), für dich selbst in Notizen & Aufgaben › Einstellungen. Die Termine werden dann wieder entfernt.

## Neu in 1.14.0

- **Volltextsuche als Option:** Unter Einstellungen › Plugins › Mail gibt es die neue Karte „Suche“ mit dem Schalter **„Volltextsuche“**. Sie ist ausgeschaltet, bis ein Administrator sie einschaltet – nach dem Update ändert sich also erst einmal nichts.
- **Eingeschaltet** führt Mail ein Suchverzeichnis über Betreff, Absender, Empfänger und Text aller Mails. Die Suche muss dann nicht mehr bei jeder Anfrage alle Mails lesen und wird deutlich schneller. Gefunden wird wie gewohnt, auch mitten im Wort („rechnung“ findet „Stromrechnung“), und Groß- und Kleinschreibung spielt auch bei Umlauten keine Rolle mehr.
- **Speicherbedarf:** Das Verzeichnis belegt etwa so viel Speicher wie die Texte der Mails selbst. Nach dem Einschalten baut Mail es im Hintergrund auf, die neuesten Mails zuerst – bei großen Postfächern und langsamen Datenträgern dauert das eine Weile. Die Suche findet in dieser Zeit trotzdem alles. Neben dem Schalter steht der Zustand: aus, wird aufgebaut (noch N Mails), fertig oder wird entfernt.
- **Ein oder zwei Zeichen:** Nur bei eingeschalteter Volltextsuche sucht Mail mit ein oder zwei Zeichen in Betreff, Absender, Empfänger und Anriss, nicht im ganzen Text. Ab drei Zeichen wird auch der Text durchsucht. Ist die Volltextsuche aus, bleibt alles wie bisher.
- **Ausschalten** entfernt das Verzeichnis wieder, Stück für Stück im Hintergrund. Sein Platz wird in der Datenbank frei und von neuen Mails wieder genutzt; die Datenbankdatei selbst wird dabei nicht kleiner.

## Neu in 1.13.1

- **Der Abgleich im Hintergrund bleibt im Takt:** Antwortet ein Mail-Anbieter nicht oder nur langsam, hält das die anderen Konten nicht mehr auf. Jedes Konto bekommt reihum seine Zeit; große Postfächer werden in Häppchen abgeglichen und beim nächsten Lauf fortgesetzt.
- **Klarere Meldungen im Protokoll:** Ist ein Konto nicht erreichbar, steht dort einmal, welches Konto es ist und warum – und wenn es wieder da ist.
- **Schonender für langsame Datenträger:** Gibt es in einem Ordner nichts Neues, schreibt Mail nichts mehr auf die Platte.

## Neu in 1.13.0

- **Mehrere Mails auf einmal:** auswählen (App: lange drücken, Portal: Kästchen und Umschalt-Klick), „Alle N auswählen“ für den ganzen Ordner, dann Archivieren, Löschen, Verschieben, Kopieren, Gelesen/Ungelesen, Markieren oder Spam für alle.
- **Kopieren** in einen anderen Ordner desselben Kontos und **Verschieben** jetzt auch im Portal.
- **„Rückgängig“** nach Verschieben, Kopieren, Archivieren, Löschen und Spam – zwei Minuten lang; gelöschte Mails kommen aus dem Papierkorb zurück in ihren Ordner.
- **Unterhaltungen:** Eine Aktion auf eine Unterhaltung gilt für alle ihre Mails in diesem Ordner – die Zeile verschwindet wirklich.
- **Wischen mit sieben Aktionen** (neu: Markieren, Verschieben, In Spam) und **„Vor dem Löschen fragen“** in den Einstellungen.

## Neu in 1.12.1

- **Weniger Schreibarbeit beim Kalenderabgleich mit Microsoft 365:** Mail schreibt Termine und Ordner nur noch, wenn sich wirklich etwas geändert hat. Auf einem langsamen Datenträger (NAS mit Festplatten) bleibt GateControl dadurch flüssiger.

## Neu in 1.12.0

- **Umzug von Microsoft To Do:** „Notizen & Aufgaben“ kann deine Aufgaben aus Microsoft To Do übernehmen – über dein Microsoft-Konto in Mail. Microsoft fragt dazu einmal nach deiner Zustimmung (Code auf microsoft.com/devicelogin). „Notizen & Aufgaben“ bekommt nur Zugang zu deinen Aufgaben, nie zu deinen Mails. Deine Mails laufen dabei normal weiter.
- Eigene Microsoft-Registrierung: sie braucht zusätzlich die Berechtigung `Tasks.ReadWrite` (steht auf der Admin-Seite).

## Neu in 1.11.0

- **„Zu tun“ abhaken:** Punkte aus „Zu tun“ lassen sich als erledigt markieren.
- **„Notizen & Aufgaben“:** Mit dem Plugin „Notizen & Aufgaben“ stehen „Zu tun“ und markierte Mails dort und lassen sich dort abhaken. Ohne das Plugin ändert sich nichts.

## Neu in 1.10.1

- **Schneller bei großen Postfächern:** Mail liest für den belegten Speicher und den Hintergrundabgleich nicht mehr alle gespeicherten Mails. Der erste Start nach dem Update bereitet das einmal vor – bei sehr vielen Mails dauert das bis zu einer Minute.
- **„Mit Anhang“** in der Unterhaltungsansicht zeigt jetzt jede Unterhaltung mit einem Anhang, auch wenn die letzte Antwort keinen hat.

Zuletzt in 1.10.0: die **Arbeitszeit** im Portal einstellen (Kalender-Einstellungen). In 1.9.1: dieses Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0). In 1.9.0: Frei/Gebucht mit Terminvorschlägen, geteilte GateControl-Kalender und buchbare Ressourcen (Räume, Fahrzeuge, Geräte).
