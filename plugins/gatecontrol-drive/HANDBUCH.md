<!-- version: 1.38.2 -->
# Drive

## Was das Plugin kann

- **Dateien der Familie und des Teams auf deinem eigenen Speicher** – auf diesem Server, einer NAS oder in S3.
- **Bereiche mit Rechten:** Meine Dateien, Familie, Ordner der Kinder und Team-Ordner.
- **Versionen, Papierkorb, Links** für Personen ohne Konto und **Abgleich** mit allen Geräten (Apps).
- **Fotos:** Zeitleiste, Alben, Erinnerungen, Orte und Personen, Fotorahmen auf dem Wand-Tablet und dem GateControl-TV.
- **Tresor-Ordner:** Ende-zu-Ende verschlüsselte Ordner, die nur deine Geräte öffnen – auf Wunsch auch ein Ordner, der **nur auf einem deiner Geräte** liegt.
- **KI für Dokumente:** Art, Name und Fristen erkennen, Fragen an deine Dateien, Scans in Dokumente umwandeln, Fristen in den Familienkalender.
- **Schutz vor Erpressungstrojanern:** Drive stoppt ein Gerät, das ungewöhnlich viele Dateien ändert.
- **Import** aus Google Drive und OneDrive, **Office im Browser** mit einem eigenen Office-Server.
- **Zwischenspeicher im Heimnetz:** Gateways halten oft genutzte Dateien und die Vorschaubilder zu Hause vor; „offline verfügbar“ für einzelne Dateien und Ordner.

Drive ist ein eigenes Abo (Familie, Business oder Kombi, fünf Personen inklusive, mehr buchbar auf callmetechie.de) und nicht in GateControl Lifetime enthalten.

## Voraussetzungen

- GateControl **1.216.0** oder neuer (Zwischenspeicher im Heimnetz ab 1.231.0, Vorschaubilder darin ab 1.249.0).
- Eine Drive-Lizenz.
- Für die Familie und die Kinderordner: eine GateControl-Gruppe der Art Familie.
- Für KI und Import: der KI-Anbieter bzw. Cloud-Konten in GateControl.
- Optional ein Speicherziel (NAS über SMB oder WebDAV, S3 …) unter **Einstellungen › Plugins › Speicher**.

## Einrichten

1. **Personen einschalten:** Admin-Seite **„Personen“** – je Person **Familie** oder **Business** (je nach Lizenz). Nur eingeschaltete Personen nutzen Drive.
2. **Speicherorte:** **Einstellungen › Plugins › Drive › Speicherorte** – je Bereich dieser Server oder ein Speicherziel. Auf einer NAS in der lesbaren Form liegen die Dateien als normale Dateien.
3. **Team-Ordner** (Business): Admin-Seite **„Team-Ordner“** – Ordner anlegen und Personen oder Gruppen mit lesen, schreiben oder verwalten eintragen.
4. **Einstellungen** (**Einstellungen › Plugins › Drive › Einstellungen**): Versionen aufbewahren, Papierkorb leeren nach … Tagen, Platz je Person, „Eltern dürfen die Ordner der Kinder ansehen“, Schutz vor Erpressungstrojanern (ab wie vielen Dateien oder Prozent in welcher Zeit), Fotorahmen, KI für Dokumente, Import, Adresse des Office-Servers, Adresse von GateControl für Direktlinks, Tresor „Nur auf diesem Gerät“ (ab 1.32.0, zuerst aus – erst einschalten, wenn die Apps aller Personen aktuell sind).
5. **Sicherung:** Das Backup von GateControl sichert **keine Drive-Dateien**, nur die Datenbank. Liegen die Dateien nur an einem Ort, zeigt die Übersicht einen Hinweis. Sichere die Dateien selbst (z. B. Speicherziel S3 oder eine Sicherung der NAS).
6. **Zwischenspeicher im Heimnetz** (optional): am Gateway unter **Gateways › Zwischenspeicher** einschalten und wählen, welche Arten es hält.

## Benutzen

- **Portal-Tab „Drive“ und Apps:** links das Menü mit „Persönlich“ (Meine Dateien) und „Gemeinsam“ (Familie, Kinderordner, Team-Ordner) als Ordnerbaum, „Fotos“, „Alben“ und „Tresore“. Drive öffnet mit der **Übersicht**: zu erledigen, zuletzt geöffnet, neu in der Familie, Erinnerungen, Personen, Orte.
- **Dateien:** hochladen (auch ganze Ordner), neuer Ordner, umbenennen, verschieben, kopieren, Versionen, Papierkorb, teilen, „Direktlink kopieren“. Mehrere auswählen mit Strg/Umschalt und als ZIP laden, verschieben oder löschen.
- **Teilen:** Links für Personen ohne Konto; „Geteilte Links“ listet sie.
- **Geräte:** deine Geräte mit ihren gesicherten Ordnern und der letzten Sicherung.
- **Bilder und Videos ansehen:** Ein Klick auf ein Bild oder Video – in „Dateien“, in der Suche und in „Fotos“ – öffnet es groß, ohne es erst herunterzuladen. Mit den Pfeilen, den Pfeiltasten oder einem Wisch geht es zum nächsten Bild oder Video im selben Ordner. Bilder vergrößerst du mit dem Mausrad, „+“/„−“, einem Doppelklick oder zwei Fingern. Videos laufen direkt in Drive (Abspielen, Pause, Spulen, Ton, Vollbild); Drive merkt sich, wo du aufgehört hast, solange der Tab offen ist. Oben: Herunterladen, Teilen, Details und das Menü der Datei.
- **PDFs und Texte ansehen (Apps):** In der Android-App und der Windows-App öffnet ein Tipp auf eine PDF-, Text- oder Markdown-Datei sie direkt in der App – in derselben Ansicht wie Tresor-Dateien. Texte lassen sich dort markieren und kopieren. „Mit anderer App öffnen“ (Android) bzw. „Mit anderem Programm öffnen“ (Windows) bleibt in der Ansicht. Sehr große Dateien (PDF über 100 MB, Text über 2 MB) und Office-Dateien öffnen weiter in einer anderen App. Im Portal bietet ein Klick auf eine PDF wie bisher „Herunterladen“ an.
- **Fotos:** Zeitleiste nach Monat, „Nur Kamera-Uploads“, „Alle · Fotos · Videos“ (nur Fotos oder nur Videos zeigen; ein Video zeigt seine Länge, wenn das Gerät sie mitgeschickt hat), Alben, „Im Fotorahmen zeigen“, Suche nach Personen, Orten und Inhalt, Karte, „Wer ist das?“. Gesichter werden nur auf den Geräten erkannt; Drive speichert keine Gesichtsbilder.
- **Fotorahmen und GateControl-TV:** In den Apps wählst du unter „Fotos“ ein oder mehrere Fotos aus und tippst auf **„Für Fotorahmen freigeben“** (zurück mit **„Aus Fotorahmen entfernen“**). Die Fotos landen in deinem Album **„Fotorahmen“** (unter „Alben“, beim ersten Freigeben angelegt). Der Fotorahmen auf deinem GateControl-TV zeigt nur, was ausdrücklich freigegeben ist: deine freigegebenen Fotos und Familien-Alben mit „Im Fotorahmen zeigen“ – nie private Fotos anderer. Freigeben lassen sich nur Bilder (keine Videos), nichts aus einem Tresor, nichts aus den Ordnern der Kinder und nichts, was der Virenscan zurückhält. Kinder können keine Fotos freigeben. Die Wand-Tablets zeigen die freigegebenen Fotos ebenfalls.
- **Tresor-Ordner:** „Neu“ › „Neuer Tresor“, wer ihn öffnen darf (nur ich, Familie, Team-Ordner). Den Wiederherstellungsschlüssel sicher aufbewahren. Ein neues Gerät fragt mit „Freigabe anfragen“, ein schon freigegebenes gibt frei. Tresore sperren sich nach einigen Minuten ohne Eingabe; die KI liest sie nie. Ein Tipp auf eine Datei öffnet sie in der Tresor-Ansicht (Bilder, PDFs, Texte, in den Apps auch Videos) – siehe unten.
- **Erinnerungen:** In der Übersicht öffnet „Alle“ die Seite **„Erinnerungen“** (Portal, Android- und Windows-App mit Drive 1.26.0). Dort stehen: **Heute vor X Jahren** (jedes frühere Jahr, in dem du an diesem Tag – einen Tag davor oder danach mitgerechnet – mehr als 10 Fotos gemacht hast), **Ausflüge und Reisen** (Tage am Stück an einem Ort, der mindestens 40 km von zu Hause weg ist, ab 10 Fotos), **Mit Noah** & Co. (deine benannten Personen ab 10 Fotos), **Diesen Monat vor X Jahren** (ab 20 Fotos), **Jahresrückblick** (jedes vergangene Jahr ab 50 Fotos) und **Orte** (z. B. „Langenlonsheim · 12 Fotos“, ab 10 Fotos). Ein Tipp auf eine Karte zeigt die Fotos; ein Tipp auf ein Foto öffnet es groß. „Zu Hause“ ist der Ort, an dem du an den meisten Tagen fotografiert hast. **Erinnerungen zeigen nur private Fotos:** nichts aus deinem Arbeitsordner, nichts, was noch unter „Prüfen“ wartet, nichts aus Team-Ordnern. Die Karten „Heute vor X Jahren“ der Übersicht erscheinen ebenfalls erst ab mehr als 10 Fotos am Tag; an anderen Tagen zeigt die Kachel „Erinnerungen“ andere Sammlungen der Seite (ab Drive 1.28.0).
- **Videos finden:** In der Suche filtert „Alle · Fotos · Videos“ (Portal) bzw. „Videos“ (Apps) die Treffer. Ohne Suchwort zeigt „Videos“ die neuesten Videos.
- **Fotos und Videos vom Handy sichern (Android):** In der App unter **Drive › Foto-Sicherung**. „Auch Videos“ ist zuerst aus. Schaltest du es später ein, fragt die App: **„Alle Videos“** sichert auch die Videos, die schon auf dem Handy sind (Fotos werden dabei nicht noch einmal hochgeladen), **„Nur neue“** nur die ab jetzt. Was die Sicherung auslässt, steht unter **„Übersprungen“** mit dem Grund; **„Erneut versuchen“** probiert es noch einmal.
- **KI für Dokumente:** „Dokument-Infos“ an einer Datei, „Fragen“ unter der Suche, die Seite „Fristen“ mit „In den Familienkalender“, „Erinnern“ und „Erledigt“, „In Dokument umwandeln“ für Scans. Eine erledigte Frist gilt für alle, die die Datei sehen, und erinnert nicht mehr.
- **„Notizen & Aufgaben“** (wenn installiert): die Fristen deiner Dateien stehen dort mit Datum und Betrag – Fristen aus Team-Ordnern unter „Arbeit“. Dort abhaken ist dasselbe wie „Erledigt“ in Drive; antippen öffnet die Datei.
- **Importieren** aus Google Drive und OneDrive: verbinden, auswählen, Ziel wählen.
- **Im Browser bearbeiten** für Office-Dokumente, wenn ein Office-Server eingetragen ist.

### Dateien im Tresor ansehen – warum das sicher bleibt

Ein Tresor-Ordner bleibt Ende-zu-Ende verschlüsselt, auch wenn du dir eine Datei darin ansiehst:

- **Nur im Speicher:** Die Datei wird erst auf deinem Gerät entschlüsselt und nur im Arbeitsspeicher gezeigt – im Portal im Browser-Tab, in den Apps in der App. Es entsteht keine unverschlüsselte Datei auf der Festplatte, im Cache, in der Galerie oder als Vorschaubild. Videos laden die Apps verschlüsselt und entschlüsseln beim Abspielen immer nur das Stück, das gerade läuft.
- **Kein Umweg über andere Programme:** Die Ansicht gibt nichts an andere Apps oder Programme weiter. Nur „Herunterladen“ (Portal) und „Mit anderer App öffnen“ (Apps) holen die Datei bewusst aus dem Tresor – und fragen vorher, weil die andere App sie unverschlüsselt bekommt.
- **Sperren schließt die Ansicht:** Sperrt sich der Tresor (nach der eingestellten Zeit ohne Eingabe, beim Verlassen von Tab oder App, von Hand), schließt die Ansicht sofort und das Entschlüsselte wird gelöscht. Beim Ansehen zählt Blättern, Zoomen und ein laufendes Video als Nutzung.
- **Keine Bildschirmfotos:** In der Android-App und unter Windows lässt sich die Ansicht nicht abfotografieren und erscheint nicht in der Liste der letzten Apps.
- **Der Server sieht nichts Neues:** Er liefert nur verschlüsselte Daten und das Programm der Ansicht. Administratoren können Tresore weiterhin nicht öffnen.
- **Office-Dateien (Portal):** Word, Excel, PowerPoint und OpenDocument (docx, xlsx, pptx, odt, ods, odp) öffnen im Portal als **Leseansicht**: der Text mit Überschriften, Listen und Tabellen, bei Excel jedes Blatt als Reiter, bei PowerPoint Folie für Folie. Das Layout, Bilder und Diagramme fehlen; Formeln zeigen den zuletzt gespeicherten Wert. Makros, eingebettete Objekte und Verknüpfungen werden nicht ausgeführt und nichts wird aus dem Netz geladen. Ältere Formate (doc, xls, ppt), RTF und kennwortgeschützte Dateien bekommen einen Hinweis mit „Herunterladen“. In den Apps (Android, Windows) gibt es diese Ansicht noch nicht.
- **Grenzen:** Sehr große Dateien und im Browser auch Videos zeigt die Ansicht nicht an – du bekommst einen Hinweis und kannst die Datei bewusst herunterladen oder in der App ansehen.
- **Offline (Android-App):** siehe gleich unten „Wo liegt ein Tresor-Ordner?“.

### Wo liegt ein Tresor-Ordner? Zusätzlich offline oder nur auf diesem Gerät

Für jeden Ordner im Tresor gibt es drei Möglichkeiten. Sie klingen ähnlich, sind aber etwas ganz anderes:

| Wahl | Auf dem Server | Auf diesem Handy | Auf deinen anderen Geräten |
|---|---|---|---|
| **Nur auf dem Server** (Standard) | der Inhalt (verschlüsselt) | nichts | öffnen ihn mit Netz |
| **Zusätzlich offline** („Diesen Ordner offline halten“, „Offline verfügbar“) | der Inhalt bleibt dort | eine **zusätzliche** verschlüsselte Kopie | öffnen ihn wie immer |
| **Nur auf diesem Gerät** (ab Drive 1.32.0) | **nur ein Platzhalter**, kein Inhalt | die **einzige** Kopie | sehen nur „Nur auf ‹Gerät›“, öffnen nichts |

- **„Diesen Ordner offline halten“ / „Offline verfügbar“ ist nur eine zusätzliche Kopie.** Nichts wird vom Server genommen: Der Ordner bleibt auf dem Server und in den Versionen, und alle deine freigegebenen Geräte öffnen ihn weiter. Das Handy hält daneben eine verschlüsselte Kopie, damit er auch ohne Netz aufgeht. Geht das Handy verloren oder löschst du die App, ist nichts verloren. Auf dem Handy liegt nur der verschlüsselte Inhalt, genau so wie auf dem Server; geöffnet wird wie immer erst nach dem Entsperren, nur im Arbeitsspeicher. Dafür merkt sich das Handy den verpackten Tresor-Schlüssel; er bleibt mit dem Geräteschlüssel des Handys geschützt. Wird das Gerät aus dem Tresor entfernt oder meldest du dich ab, löscht die App diese Kopien. Auf dem PC heißt dieselbe Markierung „Auf Mobilgeräten offline verfügbar“.
- **„Nur auf diesem Gerät“ nimmt den Ordner vom Server.** Das Handy lädt alles, prüft jede Datei und verschlüsselt sie mit einem eigenen Schlüssel, der nur auf dem Handy liegt. Erst dann löscht Drive den Inhalt auf dem Server – mit allen Versionen, der Zeitreise, den Papierkorb-Einträgen aus diesem Ordner und den Offline-Kopien deiner anderen Handys. Übrig bleibt ein Platzhalter: dass es den Ordner gibt, auf welchem Gerät er liegt und seit wann – keine Dateien, keine Größen.
- **Nur in Tresoren „Nur ich“.** In einem Tresor der Familie oder eines Team-Ordners geht das nicht, weil der Ordner sonst den anderen weggenommen würde. Nur Unterordner eines Tresors, nicht der ganze Tresor.
- **24 Stunden „Rückgängig“.** Nach dem Umstellen liegt der alte Inhalt noch 24 Stunden unsichtbar auf dem Server. Bis dahin holt „Rückgängig“ auf dem Gerät alles zurück, wie es war. Danach ist er endgültig weg. Alle deine Geräte bekommen eine Mitteilung „Ordner nur noch auf einem Gerät“ – warst du das nicht, tippe innerhalb der 24 Stunden auf dem Gerät auf „Rückgängig“.
- **Wichtig: Geht das Gerät verloren, ist der Inhalt weg.** App deinstallieren, App-Daten löschen, Handy zurücksetzen, verloren oder kaputt – GateControl hat keine Kopie. Exportiere deshalb regelmäßig eine verschlüsselte Sicherung (in der App im Ordner-Menü); sie lässt sich nur mit dem Wiederherstellungsschlüssel des Tresors öffnen.
- **Auf anderen Geräten** steht der Ordner ausgegraut mit „Nur auf Pixel 8“ (der Name deines Geräts). Hineinlegen, Verschieben oder Kopieren in ihn geht dort nicht. Ist das Gerät verloren, entfernst du auf einem anderen deiner Geräte den Platzhalter („Platzhalter entfernen …“, frühestens 24 Stunden nach dem Umstellen).
- **Zurück auf den Server:** Auf dem Gerät im Ordner-Menü „Wieder auf dem Server speichern“. Die App lädt alles wieder hoch; danach ist der Ordner ein normaler Tresor-Ordner.
- **Was der Server nicht löschen kann:** Sicherungen außerhalb von Drive (NAS-Schnappschüsse, Hyper Backup, der Papierkorb einer NAS-Freigabe, S3-Versionierung) können den alten, verschlüsselten Inhalt noch so lange halten, wie ihre Aufbewahrung läuft. Ein Heim-Gateway bietet die Dateien nicht mehr an, kann eine schon geholte verschlüsselte Kopie aber behalten, bis es Platz braucht.

### Tresor löschen

Einen Tresor, den du nicht mehr brauchst, löschst du im Portal im Tresor über das Menü **⋯ › „Tresor löschen …“** oder mit einem Rechtsklick auf den Tresor im Menü unter „Tresore“ (in den Apps mit deren nächstem Update an denselben Stellen).

- **Sofort und unwiderruflich:** Der Tresor wird sofort und unwiderruflich gelöscht – mit allem Inhalt, allen Versionen, den Dateien im Speicher (auch auf einer NAS oder in S3), allen Schlüsseln, den freigegebenen Geräten und dem Wiederherstellungszugang. Es gibt **keinen Papierkorb und kein Rückgängig**. Niemand kann den Inhalt danach wieder öffnen, auch kein Administrator und auch nicht mit dem Wiederherstellungsschlüssel.
- **Bestätigen:** Der Dialog nennt die Zahl der Dateien, die Größe und ob der Tresor privat oder geteilt ist (mit der Zahl der Personen mit freigegebenem Gerät). Tippe zur Bestätigung den Namen des Tresors ein – erst dann wird der rote Knopf **„Endgültig löschen“** aktiv. Ist im Browser kein Schlüssel für den Tresor da, tippst du stattdessen **„LÖSCHEN“** ein.
- **Wer darf (ab Drive 1.37.0):** Immer nötig ist das Schreibrecht im Bereich. Dazu eines davon:
  - **Du hast ein eigenes, für den Tresor freigegebenes Gerät.** Löschen geht dann von jedem Gerät und Browser aus, auch von einem, das für den Tresor nicht freigegeben ist – ohne Wiederherstellungsschlüssel. Kein Schlüssel im Browser: du tippst „LÖSCHEN“ ein.
  - **Du verwaltest den Bereich** (bei „Meine Dateien“ du selbst, bei Team-Ordnern die Verwalter) **oder bist bei einem Familien-Tresor Elternteil** der Familie (wer in der Familie als Elternteil eingetragen ist). Das gilt auch, wenn noch Geräte für den Tresor freigegeben sind.
  - **Der Wiederherstellungsschlüssel** – dieser Weg bleibt für alle mit Schreibrecht.
  Kinder und andere Familienmitglieder ohne eigenes freigegebenes Gerät löschen einen Tresor nur mit dem Wiederherstellungsschlüssel.
- **Abwägung bei der Sicherheit:** Bis 1.36.0 brauchte das Löschen den Schlüssel eines freigegebenen Geräts oder den Wiederherstellungsschlüssel. Seit 1.37.0 genügt für Personen mit eigenem freigegebenem Gerät sowie für Verwalter und Eltern die Anmeldung mit der Bestätigung. Damit kann auch jemand, der deren Anmeldung (z. B. ein gestohlenes Anmelde-Token) in die Hände bekommt, einen Tresor löschen – lesen kann er ihn damit weiterhin nicht. Schutz: Geräte und Sitzungen, die du nicht mehr nutzt, abmelden; die anderen Personen mit freigegebenem Gerät bekommen bei jedem Löschen die Mitteilung „Tresor wurde gelöscht“, und der Server protokolliert den Weg.
- **Kein Gerät mehr freigegeben:** Dann kann niemand den Tresor mit einem Gerät öffnen. Verwalter bzw. Eltern entfernen ihn wie oben mit „LÖSCHEN“; die Sperre durch Ordner „Nur auf diesem Gerät“ (siehe unten) entfällt dann.
- **Geteilte Tresore** verschwinden für alle. Die anderen Personen mit freigegebenem Gerät bekommen die Mitteilung „Tresor wurde gelöscht“. Wer einen geteilten Tresor nur für sich nicht mehr sehen will, meldet stattdessen sein Gerät ab.
- **Offline-Kopien** des Tresors auf den Geräten werden gelöscht, sobald die Apps davon erfahren.
- **Ordner „Nur auf diesem Gerät“:** Liegt im Tresor ein Ordner nur auf einem Gerät, lässt sich der Tresor noch nicht löschen – sein Inhalt ist nicht auf dem Server und ginge ohne Rückweg verloren. Drive zeigt dann die betroffenen Ordner und Geräte. Hole sie zuerst zurück auf den Server oder exportiere und lösche sie auf dem jeweiligen Gerät.
- **Was der Server nicht löschen kann:** Sicherungen außerhalb von Drive (NAS-Schnappschüsse, der Papierkorb einer NAS-Freigabe, S3-Versionierung) können den verschlüsselten Inhalt noch so lange halten, wie ihre Aufbewahrung läuft. Ohne Schlüssel ist er nicht lesbar.

### Dateien im Tresor löschen

Was du **in einem Tresor** löschst – eine Datei, einen Ordner, mehrere auf einmal –, kommt **nie in den Papierkorb**. Es wird **sofort und unwiderruflich** gelöscht (ab Drive 1.37.0):

- **Was weg ist:** der Inhalt, alle Versionen, die Dateien im Speicher (auch auf einer NAS oder in S3), Offline-Markierungen und die Kopien des Heim-Gateways. „Wiederherstellen“ und „Rückgängig“ gibt es dafür nicht, auch nicht über den Schutz vor Erpressungstrojanern.
- **Im Portal** heißt der Menüpunkt im Tresor **„Endgültig löschen“**; der Dialog warnt, dass nichts in den Papierkorb kommt. Bei mehreren Dateien sagt die Rückfrage „… endgültig löschen?“.
- **Auf allen Wegen gleich:** auch beim Löschen über „Auf dem Gerät gelöscht, wird am … gelöscht“ (dann zum genannten Zeitpunkt endgültig), bei der Zeitreise eines Tresor-Ordners (was seitdem neu ist, wird endgültig gelöscht – die Vorschau sagt es) und beim Entfernen eines Platzhalters „Nur auf diesem Gerät“. Auch ältere Apps, die noch „In den Papierkorb“ anbieten, löschen in einem Tresor endgültig – der Server entscheidet.
- **Der Tresor-Ordner selbst** lässt sich so nicht löschen, nur über „Tresor löschen …“ (siehe oben).
- **Was schon im Papierkorb lag:** Tresor-Dateien, die vor 1.37.0 im Papierkorb gelandet sind, löscht Drive beim ersten Start von 1.37.0 endgültig.
- **Schutz vor Erpressungstrojanern:** Löschungen im Tresor zählen weiter mit. Schlägt der Schutz an, sperrt er das Gerät wie gewohnt – endgültig Gelöschtes kann sein „Rückgängig“ aber nicht zurückholen.

### Dateien in den Tresor legen – was mit dem Original passiert

Eine Datei, die du in einen Tresor legst, wird auf deinem Gerät verschlüsselt und so hochgeladen. Was danach mit der unverschlüsselten Datei auf deinem Gerät passiert, hängt davon ab, womit du sie hochlädst:

- **Android-App (ab 1.103.1):** Die App **verschiebt** die Datei in den Tresor – nach dem Hochladen löscht sie das Original auf dem Handy.
- **Windows-App (GateControl Pro, ab 1.81.3):** Die App **verschiebt** die Datei ebenfalls in den Tresor – nach dem Hochladen löscht sie das Original auf dem PC endgültig (es landet nicht im Papierkorb). Ist das Original gerade in einem anderen Programm geöffnet, schreibgeschützt oder hat es sich während des Hochladens geändert, bleibt es erhalten – die App sagt dir das dann.
- **Portal im Browser:** Ein Browser darf keine Dateien auf deinem Computer löschen. Das Original bleibt also erhalten. **Lösche es nach dem Hochladen selbst**, damit keine unverschlüsselte Kopie übrig bleibt. Das Portal sagt das im Tresor über der Dateiliste, beim Hineinziehen von Dateien und nach dem Hochladen („3 Dateien sind jetzt im Tresor. Bitte lösche jetzt die Originale auf deinem Gerät.“). Denk auch an Kopien im Download-Ordner – auch die löscht der Browser nicht.

## Berechtigungen

| Bereich | Wer | Recht |
|---|---|---|
| Meine Dateien | jede eingeschaltete Person | verwalten |
| Familie | Mitglieder der Familie mit Familien-Platz | schreiben |
| Kinder · Name | das Kind | verwalten |
| | seine Eltern, solange „Eltern dürfen die Ordner der Kinder ansehen“ an ist | lesen (das Kind bekommt einmal am Tag einen Hinweis) |
| Team-Ordner | eingetragene Personen und Gruppen mit Business-Platz | lesen / schreiben / verwalten |

„Lesen“ heißt ansehen und herunterladen, „schreiben“ auch hochladen, anlegen, umbenennen, verschieben, löschen. Ohne Platz antwortet Drive „nicht freigeschaltet“, ohne gültige Lizenz geht nichts außer der Anzeige. Administratoren sehen auf ihren Seiten Zahlen, Personen und Bereiche – Tresore können auch sie nicht öffnen.

## Häufige Fragen / Fehlersuche

**Eine Person sieht Drive nicht.**
Schalte sie auf der Seite „Personen“ ein. Ist die Lizenz voll, geht das erst nach einem weiteren gebuchten Platz.

**Ein Gerät ist „gestoppt“.**
Der Schutz vor Erpressungstrojanern hat ungewöhnlich viele Änderungen gesehen. Im roten Hinweis „Rückgängig machen“ oder, wenn du es warst, „War ich – freigeben“.

**Die Übersicht warnt „Drive-Dateien sind nicht gesichert“.**
Das GateControl-Backup sichert die Dateien nicht. Lege eine eigene Sicherung an oder nimm ein Speicherziel mit eigener Sicherung.

**„Im Browser bearbeiten“ fehlt.**
Unter Einstellungen ist keine Adresse eines Office-Servers eingetragen.

**Ein Tresor lässt sich auf einem neuen Gerät nicht öffnen.**
Frage mit „Freigabe anfragen“ an und gib auf einem schon freigegebenen Gerät frei – oder öffne ihn mit dem Wiederherstellungsschlüssel.

**Ein Video aus dem Tresor spielt im Browser nicht.**
Der Portal-Tab darf Videos nicht aus dem Speicher abspielen, und eine entschlüsselte Kopie auf der Festplatte wäre nicht mehr geschützt. Sieh dir das Video in der Android- oder Windows-App an oder lade es bewusst herunter.

**Ein Tresor-Ordner zeigt „Nur auf Pixel 8“ und öffnet sich nicht.**
Der Ordner liegt nur auf diesem Gerät (siehe „Wo liegt ein Tresor-Ordner?“). Öffne ihn dort oder hole ihn dort mit „Wieder auf dem Server speichern“ zurück. Hochladen in ihn geht nirgends sonst; eine ältere App meldet dann „Dieser Ordner liegt nur auf …“.

**„Nur auf diesem Gerät“ fehlt in der App.**
Ein Admin muss es unter **Einstellungen › Plugins › Drive** einschalten. Es geht nur in Tresoren „Nur ich“ und braucht eine aktuelle App.

**Dateien sind „vom Virenscan zurückgehalten“.**
Der Virenscan von GateControl prüft neue Dateien; gesperrte Dateien öffnet und teilt Drive nicht. Auch die Bild- und Videoansicht zeigt dann nur den Grund. Eine als Schadsoftware markierte Datei zeigt sie erst nach „Trotzdem ansehen“.

**Ein Video spielt im Browser nicht.**
Manche Videos kann der Browser nicht abspielen, oft MKV oder HEVC (H.265, z. B. von neueren iPhones). Drive sagt das und bietet „Herunterladen“ an. In den GateControl-Apps laufen die meisten davon. Hörst du nur den Ton, kann der Browser das Bild nicht entschlüsseln.

**Im Drive fehlen Videos vom Handy.**
Prüfe in der Android-App unter **Drive › Foto-Sicherung**, dass „Auch Videos“ an ist. Steht dort „GateControl darf deine Videos noch nicht sehen“, tippe auf **„Zugriff erlauben“** und wähle bei „Fotos und Videos“ **„Alle zulassen“**. Danach holt die App die Videos nach, die noch nicht im Drive sind. Unter **„Übersprungen“** steht, welche Dateien nicht hochgingen und warum.

**„Vollbild“ fehlt im Portal.**
Vollbild im Portal gibt es ab GateControl 1.244.0. Ältere Versionen zeigen das Video im Drive-Fenster.

**Ein Tag fehlt in den Erinnerungen.**
„Heute vor X Jahren“ zeigt nur Tage mit mehr als 10 privaten Fotos (der Tag davor und danach zählen mit). Fotos im Arbeitsordner, in Team-Ordnern und solche, die noch unter „Prüfen“ warten, zählen nicht – ordne sie unter **Fotos › Prüfen** als „Privat“ ein, dann zählen sie. Ausflüge und Orte brauchen Fotos mit Ortsangabe.

**Zu Hause bauen sich die Fotos nicht schneller auf.**
Die Vorschaubilder kommen erst nach und nach auf das Gateway (je Lauf einige Hundert, alle 15 Minuten). Prüfe am Gateway unter **Gateways › Zwischenspeicher**, dass er „aktiv“ ist und „Fotos“ bzw. „Drive“ eingeschaltet sind. Vorschaubilder aus dem Heimnetz braucht GateControl 1.249.0 und eine aktuelle App.

## Neu in 1.38.2

- **Browser aus einem Tresor entfernt:** Ist die Seite dabei noch offen, sagt sie das und schließt den Tresor.
- Kleine Verbesserungen an der Sperre der Tresore.

## Neu in 1.38.1

- **Beim Sperren schließen sich auch die Fenster der Tresore**, und was du dort eingetippt hast, ist weg. Öffne den Tresor wieder und fang neu an.
- **Sicherheitsnummer:** So heißt die Nummer zum Vergleichen jetzt überall, auch im Portal. Ältere Apps nennen sie noch „Sicherheitszahl“.

## Neu in 1.38.0

- **Nicht bestätigte Inhalte in Tresoren:** Kann das Portal einen Namen oder eine Datei nicht mit dem Schlüssel des Tresors bestätigen,
  steht dort „Nicht bestätigt“. Öffne „Ansehen“, prüfe den Inhalt und wähle dann „Reparieren“ oder „Endgültig löschen“. Ändere danach
  Passwörter, die darin stehen. Ältere Sicherungen enthalten die bisherige Fassung noch.
- **Neuer Wiederherstellungsschlüssel:** im offenen Tresor über das Menü **⋯**. Ist ein Schlüssel in diesem Browser beschädigt, hilft
  „Beheben“.

## Neu in 1.37.9

- Wird ein Tresor im Portal gesperrt, während er gerade öffnet, bleibt er zu. Fehlt dem Browser ein älterer Schlüssel, sagt die Seite,
  dass du ein anderes Gerät nehmen sollst.

## Neu in 1.37.8

- Sperrst du einen Tresor im Portal, während noch etwas hochgeladen oder freigegeben wird, wird es richtig fertig oder gar nicht
  gesendet.

## Neu in 1.37.7

- **Neuer Schlüssel für einen Tresor:** Bevor du ihn im Portal erzeugst, vergleichst du die Nummern der anderen Geräte und gibst den Wiederherstellungsschlüssel einmal ein. Hast du ihn nicht mehr, erzeugt die Seite einen neuen.

## Neu in 1.37.6

- **Neuer Schlüssel für einen Tresor:** Erzeugst du ihn im Portal, erkennen die Apps, dass er von einem eurer Geräte kommt, und fragen nicht nach. Du musst nichts tun.

## Neu in 1.37.5

- **Nach dem Einspielen einer Sicherung:** Drive sagt auch den Apps am Handy Bescheid. Sie nutzen das mit einer ihrer nächsten Versionen. Du musst nichts tun.

## Neu in 1.37.4

- **Nach dem Einspielen einer Sicherung:** Drive sagt Geräten jetzt, wenn ihr Stand neuer war als die Sicherung. Die Apps nutzen das mit einer ihrer nächsten Versionen. Du musst nichts tun.

## Neu in 1.37.3

- **Links zuverlässiger beenden:** Konnte GateControl einen Link beim Umbenennen, Verschieben oder Löschen gerade nicht beenden, versucht Drive es im Hintergrund weiter. Bis dahin steht der Link in der Liste weiter als aktiv.

## Neu in 1.37.2

- **Endgültig gelöscht beendet auch die Links:** Das gilt jetzt auch, wenn eine Datei direkt auf der NAS gelöscht oder ein Team-Ordner entfernt wird. In deiner Liste der Links stehen sie weiter als „beendet“.
- **Abgleich beim ersten Start:** Drive gleicht ältere Links einmal ab. Beendet es dabei welche, bekommen Administratoren eine Mitteilung mit der Anzahl. Wer den Link gemacht hat, legt bei Bedarf einen neuen an.

## Neu in 1.37.1

- **Speicherziel weg:** Gibt es die NAS nicht mehr, entfernt der Administrator sie in GateControl unter **Einstellungen › Plugins › Speicher**. Drive läuft dann mit den Dateien weiter, die noch auf dem Server liegen. Von einer verlorenen Datei bleibt die neueste ältere Version, falls sie noch da ist.
- **Verlorene Dateien wieder hochladen:** Solange das Speicherziel stillgelegt ist, nimmt Drive dieselbe Datei am selben Platz wieder an, statt „schon vorhanden“ zu melden. Links, Versionen und Alben bleiben.

## Neu in 1.37.0

- **Dateien im Tresor löschen – endgültig:** Was du in einem Tresor löschst, kommt nicht mehr in den Papierkorb, sondern ist sofort und unwiderruflich weg – mit allen Versionen. Tresor-Dateien, die noch im Papierkorb lagen, löscht Drive beim Start endgültig. Siehe „Dateien im Tresor löschen“.
- **Tresor löschen ohne Wiederherstellungsschlüssel:** Wer ein eigenes freigegebenes Gerät für den Tresor hat, löscht ihn jetzt von jedem Gerät und Browser aus mit „LÖSCHEN“. Verwalter und – bei Familien-Tresoren – Eltern dürfen das auch, solange noch Geräte freigegeben sind. Siehe „Tresor löschen“ (mit der Abwägung zur Sicherheit).
- **Portal:** Im Tresor heißt der Menüpunkt „Endgültig löschen“ (das Menü ⋯ an Dateien im Tresor öffnet wieder).

## Neu in 1.36.0

- **Familien-Tresor ohne freigegebenes Gerät:** Die Eltern der Familie dürfen ihn jetzt löschen – nach Eintippen von „LÖSCHEN“, ohne Wiederherstellungsschlüssel. Kinder und andere Familienmitglieder brauchen weiterhin den Wiederherstellungsschlüssel. Siehe „Tresor löschen“.
- **Apps:** Die Android- und die Windows-App bieten den Weg mit ihrem Menüpunkt „Tresor löschen“ ohne eigene Änderung an.

## Neu in 1.35.0

- **Tresor löschen:** Im Portal im Tresor über **⋯ › „Tresor löschen …“** oder per Rechtsklick in der Liste „Tresore“. Der Tresor wird sofort und unwiderruflich gelöscht – mit allem Inhalt, allen Versionen und allen Schlüsseln, ohne Papierkorb. Zur Bestätigung tippst du seinen Namen ein. Siehe „Tresor löschen“.
- **Geteilte Tresore:** Die anderen Personen mit freigegebenem Gerät bekommen die Mitteilung „Tresor wurde gelöscht“.
- **Apps:** Android- und Windows-App bekommen den Menüpunkt mit ihrem nächsten Update.

## Neu in 1.34.0

- **Familien-Alben am Fernseher ohne Anmeldung:** Ein Album der Familie zeigt der Fernseher ohne Anmeldung nur, wenn es jemand aus der Familie ausdrücklich freigibt – im Portal im Album mit „Am Fernseher ohne Anmeldung zeigen“. Jedes Familienmitglied kann die Freigabe mit „Vom Fernseher ohne Anmeldung nehmen“ zurücknehmen. Gehört die Person, die freigegeben hat, nicht mehr zur Familie, verschwindet das Album vom Fernseher.

## Neu in 1.33.0

- **Fotorahmen am Fernseher ohne Anmeldung:** Ab GateControl 1.329.0 gehört der Fernseher niemandem. Sein Fotorahmen zeigt nur Fotos, die jemand in der App mit „Für Fotorahmen freigeben“ ausgewählt hat. Nimmst du ein Foto dort wieder heraus, verschwindet es auch vom Fernseher. Deine übrigen Dateien sieht der Fernseher nicht.

## Neu in 1.32.0

- **Tresor: „Nur auf diesem Gerät“** – ein Ordner eines Tresors „Nur ich“ lässt sich vom Server nehmen und liegt dann nur noch auf einem deiner Geräte (mit dem nächsten Update der Android-App; der PC zeigt solche Ordner zunächst nur an). Der Server behält nur einen Platzhalter. 24 Stunden lang lässt sich das rückgängig machen, alle deine Geräte bekommen eine Mitteilung. Siehe „Wo liegt ein Tresor-Ordner?“.
- **Klarer erklärt:** „Diesen Ordner offline halten“ ist nur eine **zusätzliche** Kopie auf dem Handy – der Ordner bleibt auf dem Server. „Nur auf diesem Gerät“ ist das Gegenteil: die einzige Kopie liegt auf dem Gerät.
- **Für Admins:** Die neue Einstellung „Tresor: Nur auf diesem Gerät“ ist zuerst aus. Schalte sie erst ein, wenn die Android- und Windows-Apps aller Personen aktuell sind – ältere Apps zeigen einen solchen Ordner leer.
- **Im Portal** steht ein solcher Ordner ausgegraut mit „Nur auf ‹Gerät›“; ein Klick erklärt ihn.

## Neu in 1.31.0

- **„Für Fotorahmen freigeben“:** In den Apps wählst du im Foto-Tab mehrere Fotos aus und gibst sie für den Fotorahmen frei – oder nimmst sie mit „Aus Fotorahmen entfernen“ wieder heraus (mit dem nächsten Update der Apps). Drive legt dafür beim ersten Mal dein Album **„Fotorahmen“** an; im Portal siehst und änderst du es wie jedes Album.
- **Fotorahmen auf dem GateControl-TV:** Der TV zeigt nur ausdrücklich freigegebene Fotos – deine eigenen freigegebenen und die Familien-Alben, die ein Elternteil auf den Fotorahmen gelegt hat. Private Fotos anderer erscheinen dort nie. Sekunden je Bild und Reihenfolge stellt der Admin wie bisher unter Einstellungen › Plugins › Drive ein; „Fotorahmen“ aus schaltet ihn auch auf dem TV ab.
- **Nur Bilder:** keine Videos, nichts aus einem Tresor, nichts aus den Ordnern der Kinder, nichts, was der Virenscan zurückhält. Kinder geben keine Fotos frei.
- **Arbeitsfotos:** Ein Foto aus deinem Arbeitsordner, das du selbst freigibst, zeigt der Fotorahmen – du hast es ja ausdrücklich gewählt. In anderen Alben bleibt es wie bisher draußen.
- **Wand-Tablets** zeigen wie bisher alle Fotorahmen-Alben – jetzt auch die freigegebenen Fotos.

## Neu in 1.30.1

- **„Aufräumen“ in der Android-App fragt nicht mehr nach:** Die Fotoliste sagt der App jetzt, welcher Inhalt ein Foto ist. Ein Foto, das du beim Aufräumen schon als Arbeits- oder Privatfoto eingeordnet hast, erkennt die App so wieder – auch nachdem es verschoben, umbenannt oder noch einmal hochgeladen wurde – und schlägt es nicht mehr vor (mit dem nächsten Update der Android-App).
- **Für dich ändert sich sonst nichts:** Aussehen und Bedienung im Portal bleiben gleich.

## Neu in 1.30.0

- **Wer erinnert an Fristen?** Neu in den Einstellungen des Plugins (Einstellungen › Plugins › Drive): **„Fristen erinnert“** mit „Drive“ oder „Notizen & Aufgaben“. Voreingestellt ist „Drive“ – ohne dein Zutun ändert sich nichts.
- **Mit „Notizen & Aufgaben“** (ab dessen Version 1.7.0) kommt die Erinnerung von dort: als Aufgabe mit **„Erledigt“**, **„Später“** und **„Datei öffnen“**, auch als Alarm auf dem Handy und morgens in „Gestern offen geblieben“. Drive schickt dafür keine eigene Mitteilung – du bekommst jede Erinnerung nur einmal.
- **Die Frist bleibt an der Datei:** Erkannt, angezeigt und eingestellt wird sie weiter hier. „Erinnern“ und „Erinnerung entfernen“ wählst du wie bisher an der Frist; an der Erinnerung steht dann „über Notizen & Aufgaben“.
- **Erledigt gilt überall:** Hakst du die Frist hier oder dort ab, ist sie auf beiden Seiten erledigt.
- **Jederzeit zurück:** Stellst du wieder „Drive“ ein, erinnert Drive selbst wie bisher. Fehlt „Notizen & Aufgaben“, ist es älter oder gerade nicht erreichbar, erinnert Drive ebenfalls selbst; unter den Einstellungen steht dann der Grund.
- **Tresor:** Dateien im Tresor haben keine Fristen und keine Erinnerungen; ihr Name erscheint in keiner Mitteilung.
- Beim Update fragt GateControl einmal nach einem neuen Dienst von „Notizen & Aufgaben“, den Drive dafür aufruft.

## Neu in 1.29.1

- **Schneller auf langsamen Datenträgern:** Die Fotoseiten, die Übersicht und die Fristen lesen deutlich weniger von der Platte – vor allem bei sehr vielen Fotos und wenn du einen Arbeitsordner oder den Kamera-Ordner nutzt.
- **Weniger Schreibzugriffe im Hintergrund:** Drive schreibt seine internen Merker nur noch, wenn sich etwas geändert hat, und fasst die Einträge für den Zwischenspeicher im Heimnetz zusammen. Das entlastet Server, deren Datenträger beim Schreiben langsam ist (weniger Warnungen „slow plugin database statements“ im Protokoll).
- **Für dich ändert sich nichts:** Aussehen und Bedienung bleiben gleich. Das Update richtet sich beim Installieren selbst ein; auch bei einer großen Fotosammlung dauert das nur einen Moment.

## Neu in 1.29.0

- **Office-Dateien im Tresor ansehen:** Im Portal öffnet ein Klick auf eine Word-, Excel-, PowerPoint- oder OpenDocument-Datei (docx, xlsx, pptx, odt, ods, odp) im Tresor jetzt eine Leseansicht – Text, Überschriften, Listen und Tabellen; Excel-Blätter als Reiter, Präsentationen Folie für Folie. Die Datei wird dafür nur im Browser-Tab entschlüsselt und gelesen, der Server sieht weiterhin nichts davon.
- **Nur lesen, ohne Layout:** Schriften, Farben, Bilder und Diagramme zeigt die Ansicht nicht; Formeln stehen mit ihrem zuletzt gespeicherten Wert da. Zum Bearbeiten lädst du die Datei bewusst herunter.
- **Sicher auch bei fremden Dateien:** Makros, eingebettete Objekte und Verknüpfungen werden nicht ausgeführt, nichts wird nachgeladen. Eine Datei, die nicht wie eine Office-Datei aufgebaut ist, wird nicht angezeigt.
- **Nicht dabei:** die alten Formate doc, xls und ppt, RTF, Pages / Numbers / Keynote und kennwortgeschützte Dateien – dafür steht ein klarer Hinweis mit „Herunterladen“ da. Die Android- und die Windows-App zeigen Office-Dateien im Tresor noch nicht an.

## Neu in 1.28.3

- **Handbuch: Windows-App und Tresor:** Im Abschnitt „Dateien in den Tresor legen“ steht jetzt, ab welcher Version die Windows-App (GateControl Pro) Dateien in den Tresor verschiebt: ab 1.81.3. Sie löscht das Original auf dem PC dann endgültig (nicht über den Papierkorb). Ist das Original geöffnet, schreibgeschützt oder hat es sich beim Hochladen geändert, bleibt es erhalten und die App sagt es dir. Am Server ändert sich nichts.

## Neu in 1.28.2

- **Tresor: Hinweis auf das Original (Portal):** Lädst du im Portal Dateien in einen Tresor, bleibt das Original auf deinem Computer – ein Browser kann es nicht löschen (die Android-App verschiebt Dateien in den Tresor und löscht das Original). Das Portal sagt das jetzt deutlich: im Tresor über der Dateiliste, unter „Neu“ › „Dateien hochladen“, beim Hineinziehen von Dateien und nach dem Hochladen mit „… Dateien sind jetzt im Tresor. Bitte lösche jetzt die Originale auf deinem Gerät.“ Siehe „Dateien in den Tresor legen“.

## Neu in 1.28.1

- **Weniger Schreibarbeit beim nächtlichen Virenscan:** Drive speichert die Ergebnisse der Nachprüfung gesammelt und nur, wenn sich etwas geändert hat. Auf einem langsamen Datenträger gibt es dadurch keine Warnungen „scan state failed ERR_BUSY“ mehr; ist die Datenbank kurz beschäftigt, holt Drive das Speichern von selbst nach.

## Neu in 1.28.0

- **Erinnerungen in der Übersicht an jedem Tag:** Gibt es heute kein „Heute vor X Jahren“ (dafür braucht es mehr als 10 private Fotos an diesem Tag), zeigt die Kachel „Erinnerungen“ jetzt andere Sammlungen der Seite „Erinnerungen“ – zum Beispiel eine Reise, „Mit Noah“, „Diesen Monat vor X Jahren“ oder einen Jahresrückblick. Ein Tipp öffnet die Fotos, „Alle“ die Seite. Vorher fehlte die Kachel an solchen Tagen ganz.

## Neu in 1.27.1

- **Weniger Schreibarbeit** für den Zwischenspeicher im Heimnetz. Auf einem langsamen Datenträger (NAS mit Festplatten) bleibt GateControl dadurch flüssiger.

## Neu in 1.27.0

- **Fristen abhaken:** „Erledigt“ auf der Seite „Fristen“ – für alle, die die Datei sehen; danach kommt keine Erinnerung mehr.
- **Fristen in „Notizen & Aufgaben“:** Mit dem Plugin „Notizen & Aufgaben“ stehen deine Fristen dort (Team-Ordner unter „Arbeit“) und lassen sich dort abhaken. Ohne das Plugin ändert sich nichts.

## Neu in 1.26.1

- **Tresor-Dateien offline (Android-App):** Dateien, Ordner oder der ganze Tresor lassen sich auf dem Handy offline halten – nur verschlüsselt, geöffnet wird nach dem Entsperren im Arbeitsspeicher, auch ohne Netz (siehe „Dateien im Tresor ansehen“). Am Server ändert sich nichts.

## Neu in 1.26.0

- **Seite „Erinnerungen“:** „Alle“ bei den Erinnerungen der Übersicht öffnet jetzt eine eigene Seite mit „Heute vor X Jahren“ (jedes Jahr, nicht nur vier), „Ausflüge und Reisen“, „Mit Noah“ (deine Personen), „Diesen Monat vor X Jahren“, „Jahresrückblick“ und „Orte“ – jeweils mit Titelbild und Anzahl. Ein Tipp öffnet die Fotos.
- **Nur private Fotos:** Erinnerungen zeigen keine Fotos aus dem Arbeitsordner, keine, die noch unter „Prüfen“ warten, und keine aus Team-Ordnern – unabhängig von der früheren Einstellung „Arbeitsfotos nie in Erinnerungen und Fotorahmen“. Sie heißt jetzt „Arbeitsfotos nie im Fotorahmen“ und gilt nur noch für den Fotorahmen.
- **Erst ab mehr als 10 Fotos:** „Heute vor X Jahren“ erscheint – in der Übersicht und auf der Seite – nur, wenn an dem Tag (± 1 Tag) mehr als 10 private Fotos entstanden sind.
- Ältere Apps öffnen mit „Alle“ wie bisher „Fotos“.

## Neu in 1.25.0

- **Nur Fotos oder nur Videos:** In „Fotos“ wählst du „Alle · Fotos · Videos“. Videos zeigen ihre Länge.
- **Videos suchen:** Die Suche hat denselben Filter; „Videos“ ohne Suchwort zeigt die neuesten Videos.
- **Ältere Videos sichern (Android):** Wer „Auch Videos“ einschaltet, kann jetzt auch die Videos sichern, die schon auf dem Handy sind. War „Auch Videos“ schon an, holt die App die Videos von selbst nach, die noch nicht im Drive sind. Übersprungene Dateien zeigt die App mit dem Grund.

## Neu in 1.24.1

- **PDFs und Texte in den Apps ansehen:** Die Android- und die Windows-App zeigen PDFs, Texte und Markdown normaler Dateien jetzt selbst an, statt sie gleich an eine andere App zu geben (siehe „PDFs und Texte ansehen“). Am Server ändert sich nichts.

## Neu in 1.24.0

- **Vorschaubilder im Zwischenspeicher:** Die Heim-Gateways halten jetzt auch die kleinen Bilder der Foto- und Dateilisten bereit. Zu Hause erscheinen die Fotos in der App sofort, auch ältere. Die großen Vorschaubilder neuer Fotos liegen ebenfalls dort. Braucht GateControl 1.249.0.

## Neu in 1.23.0

- **Gescannte Dokumente über ihren Inhalt finden:** Scans, die „Drucken & Scannen“ als durchsuchbares PDF ablegt (Texterkennung am Gateway), bringen ihren Text mit – die Suche und „Fragen“ finden sie über das, was darin steht.

## Neu in 1.22.0

- **Tresor-Dateien ansehen:** Bilder, PDFs, Texte und Markdown öffnen im Portal mit einem Klick in einer eigenen Ansicht – entschlüsselt nur im Speicher des Browser-Tabs. Videos spielen die Apps ab.
- In der Ansicht: zoomen, „Tresore jetzt sperren“ und „Herunterladen“ (fragt vorher, weil die Kopie nicht verschlüsselt ist).

Davor in 1.21.0: Bilder und Videos in „Dateien“ groß ansehen, Videos direkt im Browser abspielen; in 1.20.1 dieses Handbuch im Reiter „Handbuch“.
