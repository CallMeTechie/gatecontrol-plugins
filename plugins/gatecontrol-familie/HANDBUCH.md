<!-- version: 1.34.0 -->
# Familie

## Neu in 1.34.0

- **DNS-Schutz:** Kinder, die laut Familie 18 oder älter sind, gelten dort als erwachsen. Du musst nichts einstellen.
- Braucht GateControl 1.423.0 oder neuer.

## Neu in 1.33.4

- **Orte für Regeln:** Löschst du einen Ort und legst einen neuen an, hält kein Handy den neuen mehr für den alten, auch wenn es die Änderung noch nicht kennt. Du musst nichts einstellen.

## Neu in 1.33.3

- **Sehr lange Packlisten:** Viele oder sehr lange Packlisten hielten den Umzug von Familie nach „Notizen & Aufgaben“ und den Abgleich danach auf. Jetzt gehen sie in Teilen. Bricht der Umzug ab, bleibt in Familie alles, wie es ist, und er beginnt später von selbst neu. Dafür braucht es beide Plugins auf dem neuen Stand.

## Neu in 1.33.2

- **Pinnwand und Packlisten:** Was jemand in „Notizen & Aufgaben“ genau während des Abgleichs änderte oder löschte, konnte in Familie bis zum nächsten Tag fehlen. Jetzt kommt es beim nächsten Abgleich mit. Du musst nichts einstellen.

## Neu in 1.33.1

- **Einkaufsliste:** Was jemand genau während des Abgleichs abhakt oder aufschreibt, konnte auf den anderen Geräten fehlen. Jetzt kommt es beim nächsten Abgleich mit. Du musst nichts einstellen.

## Neu in 1.33.0

- **Protokoll der Regeln:** Manche Aktionen sind erst nur unterwegs, z. B. „Verriegeln“ beim Auto. Das Protokoll zeigt dann „unterwegs“ und später „erledigt“, „fehlgeschlagen“ mit dem Grund oder „nicht bestätigt“. Dafür braucht es GateControl 1.391.0 und Fahrzeuge 1.8.0.
- **Keine zweite Mitteilung:** Klappt so eine Aktion erst später nicht, meldet sich das andere Plugin selbst, z. B. Fahrzeuge bei den Besitzern des Autos.

## Neu in 1.32.0

- **Mitteilung, wenn eine Regel nicht klappt:** Konnte ein Schritt nicht ausgeführt werden, z. B. „Verriegeln“, bekommt die Person, der die Regel gehört, eine Mitteilung mit dem Grund. Denselben Grund meldet Familie erst wieder, wenn die Regel zwischendurch geklappt hat, spätestens nach etwa einem Tag. Ausnahme: Klappt das Verriegeln von Auto oder Tür nicht, kommt jedes Mal eine Mitteilung; sie ersetzt die vorige. War nur eine Bedingung nicht erfüllt oder nichts zu tun, kommt nichts.
- **Abschalten:** Thema „Regel hat nicht geklappt“ in deinen Benachrichtigungs-Einstellungen. In der Ruhezeit kommt die Mitteilung ohne Ton.

## Neu in 1.31.0

- **Der Fernseher zeigt die Familien-Wand:** Ab GateControl 1.329.0 gehört der Fernseher niemandem. Ohne Anmeldung zeigt er Termine, Aufgaben und die Einkaufsliste wie ein Wand-Tablet; Einträge abhaken und hinzufügen geht. Ortung, SOS und die Notfallkarte gibt es dort nicht.

## Neu in 1.30.0

- **Meine Orte:** Bei einer Orts-Erinnerung kannst du einen Ort aus „Mein Profil › Meine Orte“ wählen. Punkt und Radius kommen aus dem Profil. Verschiebst du den Ort dort, folgt die Erinnerung.
- **Regeln mit eigenen Orten:** Für eine Regel „kommt an“ oder „verlässt“ stehen im Portal neben den Familie-Orten auch die Orte, die ihr im Profil für die Familie freigegeben habt („Sichtbar für Familie“ oder „Alle“). Ein Ort mit „Nur ich“ erscheint nicht.
- **Gelöscht oder nicht mehr freigegeben:** Die Erinnerung oder Regel bleibt am letzten Punkt. In der Regel steht „nicht mehr freigegeben“, du kannst einen anderen Ort wählen.
- Im Profil steht bei jedem Ort, wie viele Erinnerungen und Regeln ihn nutzen.
- Braucht GateControl 1.298.0 oder neuer.

## Neu in 1.29.0

- **Telegram bei „Andere Messenger“:** Bietet dein Server die Telegram-Brücke an (Plugin Messenger ab 1.24.0), steht je Kind eine Zeile **Telegram** mit eigenem Schalter, zunächst aus. Darunter der Schalter **„Telegram-Kanäle“** – erst, wenn Telegram frei ist, und zunächst aus: Aus heißt, Telegram-Kanäle erscheinen beim Kind nicht.

## Neu in 1.28.0

- **Signal bei „Andere Messenger“:** Bietet dein Server die Signal-Brücke an (Plugin Messenger ab 1.23.0), steht in der Karte **„Andere Messenger“** neben WhatsApp eine Zeile **Signal** je Kind – mit eigenem Schalter, zunächst aus. Zurücknehmen trennt die Verknüpfung des Kindes bei Signal. Die Altersgrenzen der Dienste gelten weiter, das prüfen die Eltern selbst.

## Neu in 1.27.0

- **„Wer sieht dein Bild?“ aus dem Profil:** Mit dem neuen GateControl wählt jede Person in ihrem Profil, wer ihr Bild sieht. Familie hält sich daran: Mitglieder, Anwesenheit und Wünsche zeigen das Bild so, wie die Person es der Familie zeigt. Bei „Nur ich“ sehen die anderen ihre Initialen in ihrer Farbe.
- **Wand-Tablet:** Dort erscheinen nur Bilder, die für alle auf dem Server freigegeben sind, sonst die Initialen.
- Auf einem älteren GateControl ändert sich nichts.

## Neu in 1.26.0

- **Geburtstage der Eltern aus dem Profil:** Mit GateControl 1.280.0 hat jede Person ein eigenes Profil („Mein Profil“ im Portal und in der App) mit ihrem Geburtstag. Bei **Erwachsenen** (Eltern) führt jetzt das Profil: Familie zeigt den Geburtstag von dort, in den Terminen, auf dem Wand-Tablet und bei der Erinnerung am Tag. Auf der Admin-Seite **„Mitglieder & Ortung“** steht er nur noch zum Ansehen da, mit dem Zusatz „aus dem Profil“.
- **Kinder bleiben bei den Eltern:** Den Geburtstag eines Kindes tragen weiter die Eltern auf „Mitglieder & Ortung“ ein. Daraus ergibt sich das Alter, und mit 18 endet die Ortung.
- **Einmal übernommen:** Hat Familie für einen Elternteil noch keinen Geburtstag und steht im Profil einer mit Jahr, übernimmt Familie ihn einmal – aber nur, wenn die Person ihn mindestens der Familie zeigt. Ein Geburtstag, den jemand auf „Nur ich“ stellt, erscheint bei den anderen nicht. Löscht die Person ihn im Profil, verschwindet auch die Übernahme. Einen Wert, den ihr früher selbst eingetragen habt, behält Familie, solange das Profil leer ist.
- **Ohne Jahr:** Hat jemand das Geburtsjahr verborgen, zeigt Familie nur Tag und Monat, ohne Alter.
- **„Meine Daten herunterladen“** im Profil enthält jetzt auch deinen Teil von Familie: deine Rolle, deinen Geburtstag, wie Familie ihn führt, und deine eigene Notfall-Karte (nur deine; bei den Notfallkontakten nur Bezeichnung und Hinweis, keine Nummern).
- Beim Update fragt GateControl einmal nach der neuen Berechtigung „Nutzerprofil“ (liest den Geburtstag). Auf einem älteren GateControl ändert sich nichts: Die Geburtstage pflegt ihr wie bisher auf „Mitglieder & Ortung“.

## Neu in 1.25.0

- **Neue Chats per Nummer – eigener Schalter je Kind:** In der Karte **„Andere Messenger“** steht unter jedem Dienst ein zweiter Schalter „Neue Chats per Nummer“. Ist er an, darf das Kind im Chat selbst einen neuen WhatsApp-Chat mit einer Telefonnummer beginnen. **Zunächst aus**; er geht nur, solange der Dienst selbst freigeschaltet ist. Antworten in bestehenden Chats bleiben davon unberührt.
- Den Schalter gibt es mit dem Plugin Messenger ab 1.16.0 auf einem GateControl-Server, der Nummern über die Brücke prüfen kann. Mit einem älteren Messenger fehlt er – für Kinder bleiben neue Chats per Nummer dann aus.

## Neu in 1.24.0

- **Aufgaben und Orts-Erinnerungen ziehen um – per Knopf:** Mit „Notizen & Aufgaben“ (ab 1.6.0) können die Aufgaben der Familie und die Orts-Erinnerungen dorthin umziehen. Der Knopf steht unter **Einstellungen › Plugins › Familie › Funktionen**, in der Karte „Aufgaben und Orts-Erinnerungen in „Notizen & Aufgaben““. Die Karte zeigt vorher, was umzieht und wie viel. **Von selbst zieht nichts um**, auch nicht beim Update.
- **Was mitkommt:** Wiederholungen, Zuweisungen, „reihum“ samt dem Stand, wer gerade dran ist, „wer zuerst“ und die Zahl der Sterne. Eine Aufgabe für mehrere, die jede Person für sich abhakt, wird zu einer Aufgabe je Person.
- **Sterne bleiben hier:** Gezählt und abgerechnet wird weiter im Familien-Plugin – auch wenn in „Notizen & Aufgaben“ abgehakt wird. Wochenziel, Taschengeld und Wünsche sind unverändert.
- **Wandtablet, Karten im Chat und ältere Apps** arbeiten weiter wie bisher und zeigen die Aufgaben aus „Notizen & Aufgaben“.
- **Erinnert** wird nach dem Umzug von „Notizen & Aufgaben“ – nichts meldet sich doppelt.
- **Orts-Erinnerungen** werden dort Aufgaben mit Ort. Erinnerungen, die anderen Bescheid sagen („… ist angekommen“), und ausgeschaltete bleiben hier.
- **Rückweg:** „Zurückholen“ in derselben Karte gibt dem Familien-Plugin alles zurück – auf dem Stand des letzten Abgleichs. Was es nur in „Notizen & Aufgaben“ gibt (Unteraufgaben, Notizen, Anhänge), kommt nicht mit.
- Beim Update fragt GateControl einmal nach den neuen Diensten von „Notizen & Aufgaben“, die das Familien-Plugin dafür aufruft.

## Neu in 1.23.0

- **Andere Messenger – Eltern schalten frei:** Bietet dein GateControl-Server Brücken zu anderen Messengern an (dort noch eine Vorschau, mit dem Plugin Messenger ab 1.13.0), sehen Eltern im Portal-Tab „Familie“ die Karte **„Andere Messenger“**. Je Kind und Dienst (zuerst WhatsApp) gibt es einen Schalter: Darf das Kind sein eigenes Konto mit dem Chat in GateControl verknüpfen? Zunächst ist alles aus. Verknüpfen muss das Kind selbst, im Chat unter „Einstellungen › Verknüpfte Dienste“.
- **Zurücknehmen trennt:** Sperrst du einen Dienst wieder, wird die Verknüpfung des Kindes getrennt; sein Konto beim Dienst bleibt bestehen. Die Altersgrenzen der Dienste gelten weiter.
- Beim Aktualisieren fragt GateControl einmal nach den zwei neuen Diensten des Messengers, die das Familien-Plugin dafür ruft.

## Neu in 1.22.0

- **Orte für „Notizen & Aufgaben“:** Mit „Notizen & Aufgaben“ ab 1.5.0 kann eine Aufgabe an einem Ort hängen. „Zuhause“ (der Standort aus den Einstellungen) und die Regel-Orte der Familie stehen dort zur Wahl – nur für Mitglieder der Familie.
- **Überwachte Orte teilen:** Android erlaubt einer App 100 überwachte Orte. Das Familien-Plugin nennt „Notizen & Aufgaben“, wie viele Orte dein Handy für Orts-Erinnerungen und Regel-Orte schon überwacht – nur die Zahl, keinen Ort. Die Orts-Erinnerungen der Familie haben Vorrang.
- Die Orts-Erinnerungen bleiben, wo sie sind; für dich ändert sich hier nichts.

## Was das Plugin kann

Die Familie in der GateControl-App (eigener Tab), im Portal (Tab „Familie“) und auf einem Wand-Tablet. Alles bleibt auf deinem Server. Jede Funktion schaltest du einzeln ein oder aus:

- **Alltag:** gemeinsame Einkaufslisten (offline nutzbar, „Ich gehe einkaufen“), Aufgaben mit Erinnerung (fest, reihum oder wer zuerst), Termine und Geburtstage, Pinnwand und Packlisten, Essensplan.
- **Unterwegs:** Abholen & Fahrten („Wer holt Tim?“), Orts-Erinnerungen beim Ankommen oder Verlassen.
- **Kinder & Sicherheit:** Sterne für Kinder, Kinder orten auf Anfrage (das Kind sieht jede Abfrage, endet mit 18), „Bin angekommen“ und SOS, Notfall-Karte.
- **Geld:** Taschengeld (nur Buchhaltung), Wunschlisten, Haushaltsbuch.
- **Zuhause:** Anwesenheit per App oder Heim-WLAN mit Smart-Home-Regeln (nur mit Zustimmung), Regeln und Erinnerungen, **Internet zu Hause** (Pause und „Heute länger“ für Kinder).
- **Zusammenspiel:** Gruppe „Familie“ in GateControl und im Messenger, Termine aus Alltag und Schule, Schnellaktionen anderer Plugins in Regeln.

## Voraussetzungen

- GateControl **1.216.0** oder neuer (Anwesenheit über das Heimnetz ab 1.230.0, Internet zu Hause ab 1.231.0, „Internet pausieren“ in Regeln ab 1.259.0, Geburtstage aus dem Profil ab 1.280.0).
- GateControl-Konten für alle Familienmitglieder.
- Für die Anwesenheit über das Heimnetz und Internet zu Hause: ein GateControl-Gateway mit Netzwerk-Wächter bzw. DNS-Filter, auf dem die Handys den Personen zugeordnet sind.
- Für den Familien-Chat: das Plugin Messenger. Für Schalten im Smart Home: das Plugin des Geräts (z. B. Smart Home, Tür & Kamera).

## Einrichten

1. **Mitglieder:** Admin-Seite **„Mitglieder & Ortung“** – GateControl-Konten als **Elternteil** oder **Kind** hinzufügen, mit Geburtsdatum (für Kinder Pflicht), Farbe, Sterne-Ziel und Ortungsart je Kind (*Kind bestätigt*, *Automatisch*, *Aus*). Ab GateControl 1.280.0 kommt der Geburtstag der Eltern aus ihrem Profil; das Feld ist dann für Eltern gesperrt.
2. **Funktionen:** Admin-Seite **„Funktionen“** – die gewünschten Funktionen einschalten. Mit „Vorschau als …“ siehst du den App-Tab so, wie ein Mitglied ihn sieht. Hier schaltest du auch die Gruppe „Familie“ im Messenger.
3. **Einstellungen** (**Einstellungen › Plugins › Familie › Einstellungen**): Zeitzone, Sprache der Mitteilungen, Breiten- und Längengrad des Zuhauses (für „nach Sonnenuntergang“), „Kinder dürfen eigene Erinnerungen anlegen“, Einkaufen und früher Schulschluss.
4. **Anwesenheit & Smart Home** (optional): Jede Person stimmt selbst zu („Anwesenheit teilen“ in der App bzw. im Portal die Karte „Wie erkennt die Familie, dass ich zu Hause bin?“). Für das Heim-WLAN ordnet ein Administrator das Handy am Gateway der Person zu; die Person schaltet es selbst ein. Regeln legen Eltern auf der Seite **„Anwesenheit & Smart Home“** oder im Portal an.
5. **Wand-Tablet** (optional):
   1. Ein eigenes GateControl-Konto anlegen (z. B. „Küche“, Rolle Mitglied, kein Administrator).
   2. Unter „Mitglieder & Ortung“ als **„Wand-Tablet“** hinzufügen.
   3. In GateControl das Konto öffnen › **„Kiosk-Gerät koppeln“**. Auf dem Tablet den QR-Code scannen oder `https://<dein Portal>/portal/kiosk` öffnen und den Code eingeben.
   4. Den Kiosk-Browser des Tablets auf `https://<dein Portal>/portal` stellen.
   Die Kopplung hält 90 Tage und verlängert sich bei jeder Benutzung. Beenden: in GateControl beim Benutzer › „Kiosk-Geräte“ › „Widerrufen“ oder „Abmelden“ auf dem Tablet.

## Benutzen

- **App-Tab „Familie“ und Portal-Tab „Familie“:** Übersicht des Tages, Einkaufslisten, Aufgaben, Termine, Pinnwand, Essensplan, Wunschlisten, Taschengeld, Fahrten und die eingeschalteten Funktionen.
- **Kinder orten** (Eltern): Anfrage mit Countdown und Karte. Das Kind sieht jede Abfrage; bei *Kind bestätigt* sendet oder lehnt es ab. Höchstens 30 Anfragen pro Kind und Tag.
- **„Bin angekommen“ und SOS** (App): „Bin angekommen“ an die Eltern, SOS als dringende Mitteilung mit Position – auch in der Ruhezeit.
- **Regeln:** z. B. „Alle sind unterwegs“ › Licht aus, „Erste Person kommt heim“ › Szene, „Kind allein zu Hause“ › Mitteilung an die Eltern; mit Zeitfenster und „nach Sonnenuntergang“. Eltern können im Reiter **„Internet zu Hause“** des Regel-Editors das Internet eines Kindes pausieren oder fortsetzen lassen, z. B. „täglich 18:30 › Internet von Tim 30 Min. pausieren“.
- **Internet zu Hause** (Eltern, Portal): je minderjährigem Kind „Pause …“ (30 Min., 1 Std., bis morgen 7 Uhr, bis Uhrzeit), „Pause beenden“, „Heute länger …“. Das Kind bekommt Bescheid – auch wenn eine Pause oder Extra-Zeit von selbst abläuft. Die Karte zeigt, ob das Kind zu Hause ist (wenn es seine Anwesenheit teilt) und wer oder welche Regel pausiert hat. Unterwegs im Mobilfunk gilt das nicht. Die Mitteilungen laufen im Thema „Internet zu Hause“, das jede Person in den Benachrichtigungs-Einstellungen für sich abschalten kann.
- **Wand-Tablet:** Termine, Aufgaben zum Abhaken, Einkauf, Essen, wer zu Hause ist, „Schule heute“ (mit Plugin Schule), WLAN-Karte (mit Plugin Vault).
- **„Notizen & Aufgaben“** (wenn installiert): deine Aufgaben, die Aufgaben der Kinder (für Eltern), Einkaufslisten mit Offenem und die Erinnerungen von heute stehen dort in „Mein Tag“. Abhaken dort zählt in Familie (mit Sternen). **Pinnwand und Packlisten** ziehen dann in „Notizen & Aufgaben“ um – du siehst und bearbeitest sie in Familie weiter wie bisher, und im Hub stehen sie als Notizbücher „Pinnwand“ und „Packlisten“ für die ganze Familie. Ist das Plugin einmal nicht erreichbar, arbeitet Familie weiter und gleicht später ab; Vorlagen bleiben in Familie.

## Berechtigungen

- **Eltern** legen Aufgaben, Termine und Regeln an, orten Kinder, sehen Haushaltsbuch und Taschengeld aller Kinder, steuern Internet zu Hause und schalten frei, welche anderen Messenger ein Kind mit dem Chat verknüpfen darf (Karte „Andere Messenger“, nur mit den Brücken des Plugins Messenger).
- **Kinder** haken Aufgaben ab, sehen ihr Taschengeld, senden „Bin angekommen“ und SOS. Ab dem 18. Geburtstag endet die Ortung von selbst.
- **Wand-Tablet** hakt Aufgaben ab und fügt Einkäufe hinzu, sieht aber keine Positionen.
- Portal-Besuche, die nur über Geräte-Vertrauen erkannt sind, lesen nur – keine Positionen, kein SOS, keine Anwesenheit.
- Anwesenheit und Orte zählen in Regeln nur für Personen, die selbst zugestimmt haben.
- „Internet pausieren“ in einer Regel läuft im Namen des Elternteils, der die Regel zuletzt gespeichert hat. Ist diese Person kein Elternteil der Familie mehr, läuft der Schritt nicht; das Protokoll der Regel sagt es.

## Häufige Fragen / Fehlersuche

**Der App-Tab „Familie“ fehlt.**
Die Person ist kein Mitglied, oder keine Funktion ist eingeschaltet.

**Eine Ortung meldet „Keine Antwort von …s Handy“.**
Das Handy hat 10 Minuten nicht geantwortet (aus, kein Netz, App beendet). Versuch es später noch einmal; zwischen zwei Anfragen liegen mindestens 60 Sekunden.

**Eine Regel löst nicht aus.**
Haben alle betroffenen Personen „Anwesenheit teilen“ eingeschaltet? Eine Regel greift einmal pro Wechsel und höchstens alle 10 Minuten. Das Protokoll der Regeln zeigt jeden Lauf; scheitert ein Schritt, bekommt die Person, der die Regel gehört, eine Mitteilung; „Aktion nicht mehr verfügbar“ heißt, das andere Plugin bietet die Schnellaktion nicht mehr an.

**Das Wand-Tablet lässt sich nicht koppeln.**
Ein Administrator-Konto oder ein deaktiviertes Konto kann kein Wand-Tablet sein. Nimm ein eigenes Konto mit der Rolle Mitglied.

**Eine Änderung an der Pinnwand fehlt in „Notizen & Aufgaben“ (oder umgekehrt).**
Änderungen in Familie gehen sofort hinüber, Änderungen im Hub kommen nach spätestens 15 Minuten (meist nach einer halben Minute). War „Notizen & Aufgaben“ nicht erreichbar, holt Familie das beim nächsten Lauf nach.

**Der Geburtstag eines Elternteils fehlt oder lässt sich nicht ändern.**
Ab GateControl 1.280.0 kommt er aus dem Profil der Person. Sie trägt ihn unter „Mein Profil“ ein und wählt bei „Wer sieht ihn?“ mindestens „Familie“. Steht er dort auf „Nur ich“, sehen ihn die anderen nicht.

**Die Karte „Internet zu Hause“ fehlt.**
Sie braucht GateControl 1.231.0 und ein Gateway mit DNS-Filter, und sie erscheint nur für Eltern nach der Anmeldung.

**Eine Regel pausiert das Internet nicht („nicht ausgeführt“).**
Der Schritt braucht GateControl 1.259.0 oder neuer und ein Gateway mit DNS-Filter. „Nicht mehr erlaubt“ heißt: Wer die Regel zuletzt gespeichert hat, ist kein Elternteil der Familie mehr – ein Elternteil öffnet die Regel und speichert sie neu. „Kein minderjähriges Kind der Familie mehr“: den Schritt entfernen.

## Neu in 1.21.0

- **Einkaufslisten in „Notizen & Aufgaben“:** Ist das Plugin „Notizen & Aufgaben“ (ab 1.4.0) installiert, können die Einkaufslisten dorthin umziehen. Unter **Einstellungen › Plugins › Familie › Funktionen** zeigt die Karte „Einkaufslisten in ‚Notizen & Aufgaben‘“, was umzieht (z. B. „2 Einkaufslisten mit 14 Punkten“); **Umziehen** startet den Umzug. Von selbst zieht nichts um.
- **Was sich ändert:** Die Listen stehen danach unter „Aufgaben“, bleiben mit der ganzen Familie geteilt und können an einer Aufgabe hängen („bei Lidl einkaufen“). Sind alle Punkte abgehakt, ist die Aufgabe erledigt.
- **Was bleibt:** Die Karte „Einkaufsliste“ im Familien-Tab, das Wand-Tablet und die Karten im Chat bleiben und zeigen die Listen „aus Notizen & Aufgaben“. „Ich gehe einkaufen“ und „Kannst du einkaufen gehen?“ funktionieren wie bisher.
- **Sicher:** Das Familien-Plugin behält eine Kopie. Wird „Notizen & Aufgaben“ abgeschaltet oder entfernt, arbeitet es damit weiter. Mit **Zurückholen** gehören die Listen wieder dem Familien-Plugin. Der Umzug lässt sich wiederholen, ohne dass etwas doppelt entsteht.
- **Ohne „Notizen & Aufgaben“** ändert sich nichts.

## Neu in 1.20.0

- **Regeln können das Internet pausieren:** Im Regel-Editor gibt es den Reiter „Internet zu Hause“ – je Kind „Pausieren“ (30 Min., 1 Std., 2 Std., bis Uhrzeit) oder „Fortsetzen“. Die Regel handelt im Namen des Elternteils, der sie gespeichert hat (GateControl ≥ 1.259.0).
- **„Zeit abgelaufen“:** Läuft eine Pause oder Extra-Zeit von selbst aus, bekommt das Kind Bescheid.
- **Karte „Internet zu Hause“:** zeigt „zu Hause · WLAN“, „zu Hause · App“ oder „unterwegs“ und nennt die Regel, die pausiert hat.

## Neu in 1.19.0

- **„Notizen & Aufgaben“:** Mit dem Plugin „Notizen & Aufgaben“ stehen Aufgaben, Einkaufslisten und Erinnerungen der Familie dort in „Mein Tag“ und lassen sich dort abhaken. Pinnwand und Packlisten ziehen dorthin um und bleiben in Familie sichtbar und bearbeitbar. Ohne das Plugin ändert sich nichts.

## Neu in 1.18.1

- Dieses Handbuch im Reiter „Handbuch“ (GateControl ≥ 1.241.0).

Zuletzt in 1.18.0: Internet zu Hause – Eltern pausieren das Internet eines Kindes im Heimnetz oder geben ihm „Heute länger“; das Kind bekommt Bescheid.
