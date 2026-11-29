# Alltag (gatecontrol-alltag)

Müllabfuhr und Kalender des Haushalts als GateControl-Plugin.

## 1.6.0

- **Haushaltsgeräte (GateControl ≥ 1.329.0):** Ein GateControl TV ohne Anmeldung bekommt von `app/events` nur die Abfuhrpläne für alle – nie einen Kalender, nie einen Plan einzelner Personen; seine Abfall-Kachel ist `household: true` markiert.
- `plugin.json` `app.household`: `GET app/events`, Push `waste` (Abfall morgen).

## 1.5.1

- **Weniger Schreibvorgänge:** findet die Erinnerungsprüfung (jede Minute) nichts Neues, wird ihr Stand höchstens alle 10 Minuten gespeichert (kv.set) – vorher bei jeder Prüfung, weil er die Uhrzeit der Prüfung trug. Was gesendet wurde, wird sofort gespeichert.
- Test: eine Stunde Prüfungen ohne Fälliges speichert den Stand höchstens 6 Mal (`writes.test.js`).

## 1.5.0

- **Müllabfuhr in „Notizen & Aufgaben“:** Ist das Plugin „Notizen & Aufgaben“ (`gatecontrol-notizen`) installiert,
  stehen die Abfuhrtermine der nächsten 14 Tage dort in „Mein Tag“ – am Vorabend („Gelber Sack rausstellen“,
  `lead: 'evening'`). Eine Zeile je Plan, Tag und Tonne; sehen dürfen sie die Personen des Plans (ein Plan für alle:
  alle Konten, höchstens 50). Abhaken lässt sich dort nichts (Alltag kennt kein „rausgestellt“).
  - Alltag schickt nur echte Änderungen (`gatecontrol-notizen:todo_changed`, Vertrag v1): Was der Hub bekommen hat,
    steht in der neuen Tabelle `todo_sent` (Kennung, Prüfsumme, Zeit); verglichen wird höchstens einmal pro Minute im
    Hintergrund und wenige Sekunden nach einer Änderung im Plugin. Viele Änderungen gehen in einem Aufruf.
  - Neue Dienste für den Hub (nur `gatecontrol-notizen` darf sie aufrufen, je 600 Aufrufe pro Stunde): `todo_items`
    (die Termine einer Person, seitenweise, ≤ 16 KB) und `todo_complete` (antwortet `read_only`).
  - Ohne den Hub ändert sich nichts: kein Aufruf, keine Einträge.

## 1.4.1

- Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0): `HANDBUCH.md` / `HANDBOOK.md` im Paket, in `plugin.json` unter `handbook`. Ältere GateControl-Versionen ignorieren es; die Mindestversion bleibt `>=1.216.0`.

## 1.4.0
- **Kalender in Mail:** Mail 1.2.0 blendet die Alltag-Kalender einer Person in seinen Kalender ein (nur lesend) und
  ruft die Dienste dafür für jede Person auf.
  - `calendar_query` und `calendar_list` erlauben je 1800 Aufrufe pro Stunde (`services.provides.<name>.maxPerHour`).
  - `calendar_query` nimmt zusätzlich `cursor?` und antwortet mit `next: cursor | null`: höchstens 50 Termine (und
    höchstens etwa 15 KB) je Seite, die nächste mit `cursor: next`. Bisher fielen Termine nach dem 50. stillschweigend weg.
  - Jeder Termin trägt zusätzlich `endMs | null` (Ende; `null` ohne Ende), `uid` (Schlüssel des Vorkommens im Kalender:
    UID und Beginn, bleibt beim Neuladen gleich) und `location | null` (≤ 80).
  - Bestehende Aufrufer (Familie) ohne `cursor` bekommen wie bisher die erste Seite; ein falscher `cursor` → `invalid`.
- Braucht GateControl 1.216.0 (`maxPerHour`; ältere Versionen lehnen den Schlüssel ab).

## 1.3.0
- **Kalender für andere Plugins** (`services.provides`, GateControl ≥ 1.177.0 – ein älteres GateControl ruft
  die Dienste einfach nie auf, die Mindestversion bleibt 1.164.0): Familie 1.9.0 nutzt sie für Regeln und
  Erinnerungen mit der Bedingung „Termin heute/morgen“.
  - `calendar_query { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', subIds?: [number], match?: string }` →
    `{ ok: true, events: [{ title, date, startMs, allDay, subId, subName, time }], subscriptions: [{ id, name }] }`
    – die Termine der Kalender, die die aufrufende Person sieht (wie im Portal und in der App; ein Admin sieht
    alle Kalender; ohne Person nichts), höchstens 62 Tage, `match`: Titel enthält (ohne Groß/Klein, ≤ 80),
    höchstens 50 Termine (Titel ≤ 80), `time` „HH:MM“ in der Zeitzone des Plugins (ganztägig `null`).
    Abgeschaltete Kalender ⇒ leer. Fehler `{ ok: false, code: 'invalid' }`.
  - `calendar_list {}` → `{ ok: true, subscriptions: [{ id, name }] }`.
  Die Adresse eines Kalenders verlässt das Plugin auch hier nie.

## 1.2.0
- **Termine und Abfuhrtermine für die GateControl-App** (`permissions.app`, ohne eigenen
  App-Tab): `GET app/events?from=YYYY-MM-DD&to=YYYY-MM-DD` (höchstens 62 Tage, Vorgabe heute
  + 31 Tage) liefert der App die Termine der Kalender, die der Person zugeordnet sind, und die
  Abfuhrtermine der Pläne, die sie sieht – dieselbe Sichtbarkeit wie im Portal; ein
  abgeschalteter Bereich liefert eine leere Liste. Antwort `{ ok, events: [{ id, title, date,
  time, endTime, allDay, calendar: { id, name, color }, endDate, location }], waste: [{ date,
  kinds, color, plan: { id, name }, fractions: [{ name, type, color }] }] }` (Zeiten in der
  Zeitzone des Plugins). Nur für Aufrufe aus der App (`req.user.app`), sonst `403 FORBIDDEN`.
  Die Familie-App zeigt diese Termine in ihrer Terminübersicht mit der Kalenderfarbe.
- Braucht GateControl 1.164.0 (Berechtigung „Daten für die GateControl-App bereitstellen“).

## 1.1.0
- **Erinnerung je Abfuhrplan:** im Dialog „Abfuhrplan hinzufügen/bearbeiten“ gibt es den
  Abschnitt „Erinnerung“: *Keine*, *Am Abholtag*, *1 Tag vorher* (Vorgabe), *2 Tage vorher*
  oder *3 Tage vorher* mit Uhrzeit (Vorgabe: Standard-Uhrzeit aus den Plugin-Einstellungen,
  18:00) und optional „Zusätzlich am Abholtag um …“ (Vorgabe 06:30, aus). Die Zeiten gelten
  in der Zeitzone des Plugins, auch an den Tagen der Zeitumstellung.
- Der Text passt zum Vorlauf: „Heute: …“, „Morgen: …“, „Übermorgen: …“, „Am Do, 15.10.: …“
  (englisch „Today“, „Tomorrow“, „Day after tomorrow“, „On Thu 15 Oct“).
- Jede Erinnerung (Plan, Abholtag, Art) kommt höchstens einmal: eine geänderte Einstellung
  wiederholt keine schon gesendete Erinnerung desselben Tages. Was durch eine Änderung (oder
  einen neuen Plan, neue Termine) schon vorbei ist, wird höchstens für den nächsten Abholtag
  des Plans nachgeholt – keine Flut alter Erinnerungen. Ausfallzeiten werden wie bisher
  nachgeholt, solange die Erinnerung sinnvoll ist (bis zum Beginn des Abholtags, am Abholtag
  bis 12 Uhr).
- Die Karte des Plans zeigt die Einstellung („Erinnerung: 1 Tag vorher, 18:00 · zusätzlich am
  Abholtag 06:30“) statt der allgemeinen Zeile „Erinnerung am Vorabend um …“.
- Bestehende Pläne behalten das Verhalten von 1.0.0 (Vorabend zur Standard-Uhrzeit, auf Wunsch
  am Morgen), bis ihre Erinnerung im Dialog geändert wird (Migration `002_plan_reminder`, leere
  Spalten = Plugin-Einstellungen). Die Plugin-Einstellungen sind jetzt die Vorgaben für neue
  Pläne und für Pläne ohne eigene Einstellung.
- API: `POST/PUT /plans` nehmen `reminder: { lead: 'off' | 0–3, time: 'HH:MM', extra, extra_time }`
  (oder `null` = Plugin-Einstellungen) und prüfen die Werte (`REMINDER_INVALID`).
- Oberfläche: die Seite wiederholt den Kopf von GateControl nicht mehr (kein „Plugin · Alltag“,
  kein großer Titel) und hat keinen eigenen Hintergrund – sie beginnt mit den Reitern
  Müllabfuhr / Kalender.

## 1.0.0
- Erste Version mit zwei Bereichen, die sich in den Plugin-Einstellungen einzeln
  abschalten lassen: **Müllabfuhr** und **Kalender**.
- Müllabfuhr: Abfuhrpläne (mehrere Adressen möglich, z. B. Zuhause und Eltern) aus
  - Online-Abfallkalendern mit geführter Auswahl (Anbieter → Gemeinde/Entsorger → Ort →
    Straße → Hausnummer) und Vorschau: **AbfallNavi** (regio iT, `*.regioit.de`),
    **abfall.io / AbfallPlus** (v3, `api.abfall.io`, `widgets.abfall.io`) und **AWIDO**
    (`awido.cubefour.de`); Abruf höchstens zweimal am Tag, bei Fehlern mit wachsendem
    Abstand (30 Minuten … 12 Stunden), die letzten guten Termine bleiben erhalten;
    letzte Aktualisierung und Fehler auf der Seite;
  - einer hochgeladenen ICS-Datei der Gemeinde (bis 900 KB) oder
  - eigenen Regeln (Tonne, erster Termin, alle N Wochen, optional bis);
  - plus Ausnahmen (Termin entfällt oder wird verschoben) für jede Quelle.
- Tonnen werden nach Stichworten erkannt (Restmüll, Bio, Papier, Gelber Sack/Wertstoff,
  Glas, Sperrmüll, Schadstoffe, Grünschnitt/Weihnachtsbaum, Sonstiges) mit Farbe und
  Symbol; umbenennen, umfärben, Art ändern oder ausblenden pro Plan.
- Kalender: iCal-Abos über eine Internet-Adresse von Google Kalender, iCloud oder Outlook
  (webcal:// wird zu https://; andere Server werden abgelehnt) oder über das Zugriffsziel
  „Kalender (Heimnetz)“ für Nextcloud, Radicale usw. mit optionaler Basic-Anmeldung.
  Die Internet-Adresse und die Anmeldedaten sind verschlüsselte Plugin-Geheimnisse und
  werden nie wieder an den Browser gegeben oder protokolliert. Abruf alle 30 Minuten
  (mit ETag/Last-Modified), bei Fehlern mit wachsendem Abstand (15 Minuten … 6 Stunden).
- Eigener ICS-Leser ohne Abhängigkeiten: Zeilenumbrüche, Maskierung, ganztägige
  Termine, Zeitzonen (IANA, Windows-/Outlook-Namen), UTC und schwebende Zeiten,
  Wiederholungen (täglich/wöchentlich/monatlich/jährlich mit INTERVAL, COUNT, UNTIL,
  BYDAY auch 2TU/-1FR, BYMONTHDAY, BYMONTH, BYSETPOS, WKST) in der Zeitzone des
  Termins (Sommerzeit-sicher), EXDATE, RDATE, geänderte und abgesagte Einzeltermine;
  feste Obergrenzen (5 MB, Anzahl Termine und Wiederholungen).
- Erinnerungen über die Benachrichtigungszentrale (GateControl ab 1.154.0):
  Thema „Müllabfuhr“ am Vorabend (Standard 18:00) und auf Wunsch am Morgen
  (Standard 06:30), an alle Abonnenten des Themas oder nur an die Personen des Plans;
  Thema „Termine“ zu Beginn oder 10/15/30/60 Minuten vorher, ganztägige Termine am
  Morgen (Standard 07:00), nur an die Personen des Kalenders. Ein Neustart wiederholt
  nichts und verliert nichts, was noch sinnvoll ist; eigenes Stundenbudget.
  „Test-Erinnerung senden“ je Bereich.
- Portal „Zuhause“: Abschnitt „Müllabfuhr“ mit den nächsten Abfuhrtagen (auch bei
  Gerätevertrauen) und „Termine“ (heute + 7 Tage, Einzelheiten nur nach Anmeldung,
  sonst nur die Anzahl); Kacheln „Nächste Abfuhr“ und „Heute“ auf der Startseite;
  Portal-Suche über kommende Termine (nur nach Anmeldung).
- Einstellungen: Bereiche ein/aus, Zeitzone (Standard Europe/Berlin), Uhrzeiten der
  Erinnerungen, Sprache der Benachrichtigungen.
- Sicherung: Pläne, Termine und Kalender-Abos liegen in der Plugin-Datenbank, die
  Kalender-Adressen und Anmeldedaten als Plugin-Geheimnisse – beides ist in
  GateControl-Sicherungen enthalten (Geheimnisse verschlüsselt, beim Wiederherstellen neu
  verschlüsselt).
