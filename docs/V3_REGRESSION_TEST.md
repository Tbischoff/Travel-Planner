# Travel Planner v3 – Regressionstest Beta 9.4

## Vorgehen
- Ausschließlich Preview und Testreise verwenden; keine produktiven Reisen löschen.
- Version und Gerät/Browser dokumentieren; Tests auf Smartphone (installierte PWA) und Desktop.
- Ergebnisse je Prüffall als bestanden, fehlgeschlagen oder nicht geprüft protokollieren.
- Bei Fehler: Datum, Reisetag, Verkehrsart, Online-/Offline-Status, Schritte und Screenshot erfassen.
- Automatisierte Tests verwenden simulierte API-Antworten. Sie ersetzen weder reale API- noch Geräte- oder RLS-Prüfungen.

## Abnahmefälle

| ID | Bereich | Durchführung / Soll-Ergebnis |
|---|---|---|
| A01 | Update | Preview laden; Versionsanzeige entspricht Release; Update installiert ohne Datenverlust. |
| A02 | Konto | Anmelden, abmelden und erneut anmelden; geschützte Reiseansicht ist ohne Anmeldung nicht erreichbar. |
| A03 | Rollen | Mit Testkonten Owner, Editor und Viewer prüfen; Schreibrechte und echte Datenbankzugriffe entsprechen Rolle. |
| A04 | Passwort | Passwort-Reset mit Testkonto; Link öffnet Recovery-Ansicht und erlaubt neues Passwort. |
| R01 | Reisen | Testreise anlegen, bearbeiten, auswählen; Reisewechsel auch während Offline-Vorbereitung möglich. |
| R02 | Synchronisierung | Auf Gerät A Ort und Uhrzeit ändern; Gerät B zeigt Änderung ohne manuelles Neuladen. |
| R03 | Orte | Suche, Hinzufügen über Karte, Duplikaterkennung und Kategorien prüfen. |
| R04 | Karte | Tagesfilter, kombinierte Filter, Unterkunftsmarker und besuchte Orte korrekt. |
| P01 | Planung | Stopps per Drag & Drop verschieben; Reihenfolge wird gespeichert. |
| P02 | Termine | Aktivität mit fester Uhrzeit und Start-/Zielort anlegen; Zeitkonflikt korrekt. |
| P03 | Routen | Fuß/Kombi/ÖPNV wechseln; Auto als Abschnittsmodus setzen; Geometrie, Distanz, Dauer plausibel. |
| P04 | Heute | Ort als besucht markieren/rückgängig; verbleibende Route und Prognose korrekt. |
| P05 | Wetter | Wetter am Tag und Stopp nur bei vorhandener Vorhersage anzeigen. |
| N01 | Navigation | GPS-Navigation starten, pausieren, fortsetzen und Zielwechsel prüfen; keine veralteten Ergebnisse. |
| T01 | DB | Koblenz Hbf suchen, Abfahrten/Ankünfte und Gleis-/Verspätungsangaben prüfen. |
| T02 | TfL | Bus 65 und Circle/District für geplante Stopps prüfen; nur passende Richtung und Ausstieg. |
| T03 | Live | Automatische Aktualisierung, Ablauf, erneutes Öffnen und alternative Linien prüfen. |
| T04 | Fehler | Flugmodus bei Live-Abfrage; verständliche Meldung, keine erfundenen Live-Daten. |
| O01 | Vorbereitung | Offline-Daten online aktualisieren; gültige Routen getrennt nach Verkehrsart; fehlende Abschnitte sichtbar. |
| O02 | Karte | Flugmodus: Karte, Straßenbeschriftung, Marker und Unterkunft. |
| O03 | Routen | Offline zwischen Fuß/Kombi/ÖPNV wechseln; Fahrzeit, Geometrie und gespeicherte ÖPNV-Details stimmen überein. |
| O04 | Tagesplan | Offline Tag wechseln und besuchten Stopp überspringen; unbekannte neue Strecke nicht falsch zuordnen. |
| O05 | Neustart | PWA vollständig schließen, offline erneut öffnen und vorbereitete Reise wechseln. |
| O06 | Wiederverbindung | Flugmodus aus; Online-Karte und Live-Daten erneut verfügbar. |
| O07 | Aktualität | Tagesplan ändern; veraltete Pakete neu vorbereiten, andere gültige Verkehrsarten nicht überschreiben. |
| O08 | Download | Verbindung während Aktualisierung trennen; vorhandenes Paket bleibt erhalten. |
| B01 | Backup | Testreise exportieren und in dieselbe Testreise wiederherstellen; Daten und Zuordnungen vergleichen. |
| E01 | Performance | App-Kaltstart und Reisewechsel beobachten; bei wiederholter gleicher Strecke keine unnötigen API-Abfragen. |

## Testergebnisse und Befunde (03.12.2026)

- A04: bestanden nach Korrektur der Passwort-Reset-Weiterleitung in Supabase (Nutzerrückmeldung).
- R01: alle vier bisherigen Einzelprüfungen bestanden (Anlegen, Bearbeiten, Reisewechsel, Reisewechsel während Offline-Vorbereitung).
- R02: Produktiv-Nachtest Beta 9.6.1 vollständig bestanden (11/11); R03: Beta 9.6.2 bestanden (23/23); R04: Beta 9.6.2 Produktion bestanden (29/29); P01: Beta 9.6.2 Produktion bestanden (33/33); P02: Beta 9.6.2 Produktion bestanden (31/31); P03: Beta 9.6.2 Produktion bestanden (46/46); P04 offen.
- Andere manuelle Prüffälle: Status noch nicht vollständig bestätigt.

### R01-D – Duplikatprüfung (offener Zusatzbefund)

Ist: Identische Reisen können mehrfach angelegt werden.

Soll: Bei übereinstimmendem Namen, Reiseziel, Start- und Enddatum wird ein Duplikat erkannt, auch wenn der angemeldete Nutzer nicht Mitglied der vorhandenen Reise ist. Groß-/Kleinschreibung und äußere bzw. wiederholte Leerzeichen sollen normalisiert werden. Prüfung beim Anlegen und Bearbeiten; beim Bearbeiten die eigene Reise ausschließen. Speichern eines Duplikats verhindern; verständlichen Hinweis direkt im Dialog anzeigen. Gewünscht ist zusätzlich der Erstellername; bei Nichtmitgliedern darf ein Anzeigename nur nach einer geeigneten Freigaberegel offengelegt werden, keine E-Mail, IDs oder sonstigen privaten Reisedaten. Keine Erweiterung allgemeiner RLS-Leserechte. Serverseitige Prüfung mit Schutz gegen gleichzeitige Anlage; bestehende Duplikate nicht automatisch löschen. Gemeinsame V2/V3-Datenbank vor Migration berücksichtigen.

Nachtest: eigenes Duplikat, Duplikat eines anderen Kontos ohne Mitgliedschaft, unterschiedliche Schreibweise/Leerzeichen, abweichender Zeitraum, Bearbeitung ohne Selbsttreffer, parallele Anlage, Zugriffsschutz und bestehende V2-Funktionalität prüfen.

Status: App-Anpassung und SQL-Migration in Beta 9.4.1 vorbereitet. Datenbankinstallation und Nachtest ausstehend. Die Datenbank speichert bei bestehenden Reisen keinen separaten Ersteller; deshalb wird der Benutzername des Besitzers (initial der Ersteller) angezeigt, nicht als historischer Ersteller behauptet. Keine E-Mail-Fallbacks. Siehe [SQL-Migration](../supabase/trip-duplicate-guard.sql).

### R02-M – Kartenmarker bei Synchronisierung (03.12.2026)

Produktion Beta 9.4.1: Testreise Florenz auf Smartphone und Desktop geöffnet. Neu angelegter Ort University Hospital Meyer erscheint auf dem Desktop in der Liste, aber der eigene Kartenmarker fehlt. R02 teilweise fehlgeschlagen; Uhrzeit-Synchronisierung noch offen.

Ursache: Realtime lädt die Liste neu, aber die bisherige Markerpflege aktualisiert nur vorhandene Instanzen. Beta 9.4.3 gleicht den Markerbestand zentral ab. Nachtest: Ort hinzufügen, löschen, Koordinaten und Kategorie ändern; Marker und Liste auf beiden Geräten ohne Neuladen prüfen; Filter und Unterkunftsmarker kontrollieren. Danach Uhrzeit-Synchronisierung prüfen. Automatisierte Tests prüfen den Bestandsabgleich; Geräte-/Google-Maps-Test ausstehend.

## Freigabekriterien
- GitHub CI: Typecheck, ESLint (0 Fehler / 0 Warnungen), Tests und Build erfolgreich.
- Cloudflare Preview erfolgreich; Version auf Gerät bestätigt.
- Kritische Abnahmefälle zu Authentifizierung, Datenintegrität, Routing, PWA und Offline-Modus bestanden.
- Keine offenen blockierenden Fehler; nicht geprüfte Fälle ausdrücklich dokumentiert.
- Produktiv-Branch erst nach ausdrücklicher Freigabe aktualisieren.

### R02 – Produktiv-Nachtest Beta 9.6.1 (03.12.2026)

Nutzer bestätigt 11/11 ohne Auffälligkeiten: Version auf Smartphone und Desktop, gleiche Testreise, Ort auf Smartphone hinzugefügt, automatische Desktop-Liste und Kartenmarker, Kategorieänderung und Übernahme, geplante Uhrzeit Desktop und Übernahme Smartphone, Testort gelöscht und Liste/Marker auf beiden Geräten entfernt. R02-M geschlossen. Produktivversion auf beiden Geräten bestätigt. R03 als nächster manueller Testblock. Ausschließlich Testreisen verwenden; tatsächliche automatische Storage-Löschung separat noch zu bestätigen.

### R03 – Ortsstammdaten-Realtime (03.12.2026)

Beta 9.6.1 Produktion: 5/11 bestätigt (Suche, Hinzufügen Suche/Karte, Karten-Popup, Duplikaterkennung). R03 blockiert: Änderungen an Text und/oder Kategorie am Desktop erscheinen nicht unmittelbar auf dem Smartphone. Restliche Fälle nicht bestätigt. Ursache im Code: updatePlaceDetails schreibt public.places, die bestehende Subscription überwacht lediglich trip_places, trip_activities, trip_try_items. Beta 9.6.2 ergänzt UPDATE-Subscription für places, beschränkt Refresh auf IDs der aktuellen Reise, schützt laufende lokale Bearbeitung und bündelt parallele Refreshs; Nachladen beim Fokus-/Online-Wechsel und SUBSCRIBED. SQL place-realtime.sql ergänzt die Realtime-Publikation idempotent bei aktivierter RLS, keine Rechteerweiterung. Live-Publikationsstatus/Policies und Geräte-Nachtest offen. Test: Name/Kategorie/Notiz in beide Richtungen mit Karte, Liste, Popup ohne Neuladen; danach übrige R03-Prüffälle. R02 erneut stichprobenartig prüfen. Keine Produktivfreigabe in diesem Commit.

### R03 – Geräte-Nachtest Beta 9.6.2 (03.12.2026)

Nutzer meldet 23/23 bestanden, keine Auffälligkeiten: Version und Testreise auf beiden Geräten, Name/Kategorie/Notiz in beide Richtungen, automatische Ortsliste, Kartenmarker/Markerfarbe und geöffnetes Popup, Suche und Hinzufügen über Suche/Karte, Duplikaterkennung, Besuchsstatus setzen/zurücksetzen, Persistenz, Löschen, geplante Uhrzeit, Wiederverbindung nach Offline-Betrieb und aktualisierte Offline-Ortsdaten. Realtime-Publikation für alle vier Tabellen per SQL bestätigt; Replica Identity unauffällig. Separate RLS-Rollenprüfung bleibt offen. R03 geschlossen; R04 Karte als nächster manueller Testblock. Keine allgemeine Produktivfreigabe.

### R04 – Kartenfunktionen, Produktion Beta 9.6.2 (03.12.2026)

Nutzer bestätigt Produktivversion geladen und 29/29 Prüffälle bestanden, keine Auffälligkeiten. Grundfunktionen 5/5 (Karte, Marker, Zoom, Clustering); Tagesauswahl und Filter 9/9 (Alle, nicht zugeordnete Orte, Kategorie, unbesuchte Orte, lokale Tipps, Kombination, Reset, Suche); Unterkunft und Marker 5/5 (Tagesanzeige, Filter-/Suchausnahme, kein Clustering, Besuchsstatus und Reset); Interaktion und Ansichten 6/6 (Popup, Fokus, Tabs, Smartphone und Desktop); Realtime bei aktiven Filtern 4/4 (Kategorie, Besuchsstatus, Anlage, Löschung). R04 geschlossen. P01 Tagesplanung als nächster manueller Testblock in Produktion. Offline-Kartentests und separate RLS-/Rollenprüfung weiterhin offen. Keine allgemeine Produktivfreigabe.

### P01 – Tagesplanung, Produktion Beta 9.6.2 (03.12.2026)

Nutzer bestätigt 33/33 bestanden, keine Auffälligkeiten. Grundfunktionen 6/6; Tagesplanung bearbeiten 8/8 (Tageszuordnung, Start-/Endzeiten, Tagesanker); Drag & Drop 6/6 (Desktop und Smartphone, Animation, Schriftbild, Reihenfolge und Route); automatische Speicherung/Persistenz 6/6; geräteübergreifende Synchronisierung 7/7 (Reihenfolge in beide Richtungen, Tageszuordnungen und Uhrzeiten, Heute-Ansicht, keine doppelten oder verschwundenen Stopps). P01 geschlossen. P02 Termine und Aktivitäten als nächster manueller Testblock in Produktion. Detailtests für Routing, Prognose, Offline und Rollen bleiben offen. Keine allgemeine Produktivfreigabe.

### P02 – Termine und Aktivitäten, Produktion Beta 9.6.2 (03.12.2026)

Nutzer bestätigt 31/31 bestanden, keine Auffälligkeiten. Anlage 8/8 (Titel, Beschreibung, Tageszuordnung, feste Start-/Endzeit, Start-/Zielort, Anzeige); Bearbeitung und Persistenz 6/6; Integration in Tagesplanung 5/5 (zeitliche Reihenfolge, Heute, Routenanker, Dauer/Prognose, benachbarte Orte); Zeitkonflikte 6/6 (konfliktfreier Fall, Termin-/Stoppüberschneidung, unzureichende Wegezeit, verständlicher Hinweis und Auflösung); Synchronisierung und Löschen 6/6 (Anlage, Änderung, Uhrzeiten, Löschung auf beiden Geräten und Tagesplanung). P02 geschlossen. P03 Routenberechnung als nächster manueller Testblock in Produktion. Offline-Routing, Rollen und allgemeine Freigabe weiterhin separat offen.

### P03 – Routenberechnung, Produktion Beta 9.6.2 (03.12.2026)

Nutzer bestätigt 46/46 bestanden, keine Auffälligkeiten. Grundfunktionen 7/7 (Tagesroute, Geometrie, Reihenfolge, Start-/Endanker, Distanz, Dauer und Abschnitte); Fußroute 4/4; ÖPNV 6/6 (Haltestellen, Linien, Ein-/Ausstieg, Umstiege und Fußwege); Kombi 5/5; individuelle Verkehrsmittel 8/8 (Fuß/ÖPNV/Auto, abschnittsbezogene Änderung, Erhalt bei Moduswechsel und Neustart); dynamische Aktualisierung 7/7 (Reihenfolge, Anlage/Löschung, Start-/Endpunkt, Modus- und Tageswechsel); Heute/Plan 5/5 (Darstellung, Modi, Abschnitte, Distanz/Dauer); Speicherung und Fehlerbehandlung 4/4 (Persistenz, geräteübergreifende Synchronisierung, Kennzeichnung fehlender Abschnitte, plausible Werte). P03 geschlossen. P04 Heute-Ansicht als nächster manueller Testblock in Produktion. Offline-Routing, Live-Verkehrsdaten und GPS-Navigation weiterhin separat offen.

### P03-M – Verkehrsmittel pro Stopp, Nachbefund Beta 9.6.2 (03.12.2026)

Bei P04-Vorbereitung zeigt die Produktiv-App zwischen UNI und Parcheggio Parco beim Speichern des Verkehrsmittels: Cannot coerce the result to a single JSON object. P03-Speicherung und Synchronisierung für Ortsstopps wieder offen; P04 nicht abgeschlossen. Codeursache: DayStop verwendet places.id, Update und Abruf verwendeten trip_places.id statt place_id. Beta 9.6.3 korrigiert beide Zugriffe (weiterhin trip_id-Filter und genau ein aktualisierter Datensatz), behält activity-ID-Zuordnung, ersetzt nach vollständig erfolgreichem Abruf den lokalen Moduscache inklusive Auto/Null und ergänzt Regressionstests. Keine SQL-Migration. Nachtest: Ort und Aktivität, Fuß/ÖPNV/Auto/Automatisch, anderer Client, Neustart, Abschnittsroute und Offline-Cache, keine Änderungen anderer Reise. Build/CI und Gerätetest offen; keine Produktivfreigabe in diesem Commit.

### P03-M – Produktiv-Nachtest Beta 9.6.3 (03.12.2026)

Nutzer bestätigt Installation der Beta 9.6.3 und 22/22 Einzelprüfungen bestanden, keine Auffälligkeiten. Fehlerkorrektur 6/6 (Fuß, ÖPNV, Auto, Automatisch ohne Speicherfehler); Routenberechnung 5/5 (Abschnitt, Distanz/Dauer, andere Abschnitte unverändert, Tagesmodus, Aktivitätsziel); Speicherung und Synchronisierung 7/7 (Tab-/Tageswechsel, Neustart, beide Richtungen, Automatisch, Heute/Plan); Offline-Verhalten 4/4 (Vorbereitung, Flugmodus, passende Route, Wiederverbindung). P03-M geschlossen; P03 wieder bestanden auf Basis des ursprünglichen 46/46-Tests und gezielten Nachtests. P04 Heute-Ansicht wird in Beta 9.6.3 Produktion fortgesetzt. Allgemeine Offline-Abnahme und separate CI-/Rollenprüfung weiterhin nicht durch diesen Nachtest abgedeckt.

## Automatisierte Regression – Ausbaustufe 1

CI bei Push auf V3-Branches und manuell: Typecheck, Lint, Vitest, Python-Offline-Wartungstests und Build; JUnit-Bericht als Artefakt. Vorhandene 18 TS-Testdateien werden um drei ergänzt: P03-M tatsächliche Supabase-Abfragekonstruktion (Mock, korrekte place_id/id und trip_id, Fehler/Cache-Schutz), P04 Tagesprognose (Produktionsfunktion, feste Zeitwerte und Leg-Dauern), P04 Öffnungszeiten (geplante und aktuelle Zeit, Zeitzone, unbekannt, Ruhetage, Mitternacht). Keine Live-Zugriffe oder Produktionsdaten. Keine Versionsanhebung oder Produktivübernahme. CI-Erfolg muss bestätigt werden.

### Testautomatisierung Stufe 2

Stufe 1 CI erfolgreich (Run 47215583720). Browser-Grundlage mit 10 Szenarien je Desktop-/Mobilprofil, isolierten Auth-/REST-/Geocoding-Fixtures und eigener CI-Qualitätsstufe ergänzt; Erstlauf offen. Produktivstand unverändert. V3.0.0 Stable erst nach dokumentierter Freigabe, siehe V3_TEST_AUTOMATION.md. Offene manuelle Fälle bleiben offen.

### V3.0.0 – Migrationsabschluss und Browser-CI

Erster Browser-CI-Lauf 47216527142: Quality erfolgreich, Browserinstallation auf Ubuntu 26.04 nicht unterstützt. Browserjob auf Ubuntu 24.04 festgelegt; Nachlauf offen. V2/V3-Codevergleich identifiziert freie Zeit/Zwischenstopps, Navigation-Wake-Lock und Wiederherstellung aktiver Navigation als noch zu migrierende Kernfunktionen. Altes V1-Backupformat optional; Parkplatzfunktion auf V3.1.0 verschoben. Siehe V3_RELEASE_ROADMAP.md. Keine Produktionsänderung.

### P04-F – freie Zeit (V2-Migration)

Beta 9.6.4 Entwicklung: in Heute nur am aktuellen Reisetag und mit Standort; nächster noch offener fester Termin, keine Empfehlung bei laufendem Termin, Hin- und Weiterweg, geschätzte Gehzeit, mindestens 15 Min. Reserve, mindestens 25 Min. Aufenthalt, bestätigte regelmäßige Öffnungszeiten begrenzen Besuchsdauer. Unbekannte oder nicht fußläufige Wege verlangen Routenprüfung. Keine Änderung der Planung durch Vorschlag. 10 automatisierte Unit-Fälle ergänzt; Geräte- und CI-Nachtest offen. Browser-CI des Vorgängercommits erfolgreich (47218825720).

### N01-W – Screen Wake Lock (V2-Migration)

Beta 9.6.5 Entwicklung: aktive Navigation bei sichtbarer Seite fordert Screen Wake Lock an; Pause/Ende/Tageswechsel/Reisewechsel/pagehide/Unmount geben frei; Rückkehr oder Fortsetzen fordert neu an. Fehler und fehlende API blockieren Navigation nicht. 8 Unit-Fälle ergänzt; echter Display-Test auf Smartphone und neuer CI-Lauf ausstehend. Beta 9.6.4 CI grün (47219882767).

### N01-S – persistente Navigation

Beta 9.6.6 Entwicklung: Sitzung lokal benutzer- und reisbezogen mit stabilem Ziel, Tag, Modus, Zustand, Blickrichtung; 24h Ablauf. Banner nach Laden der Reise, keine automatische GPS-Navigation; bewusst fortsetzen, pausiert öffnen oder verwerfen; veraltete/fehlende Ziele abweisen. Bei Ende, Reisewechsel, Abmeldung bereinigen. 9 Unit-Prüfungen (Speicherung, Trennung, Ablauf, ungültige Daten, Reihenfolge, Speicherausfall); CI und Geräteprüfung ausstehend.

### R03/R04/P01 – Browserautomation Stufe 1

4 Szenarien je Desktop/Mobil ergänzt, siehe qa/e2e/planning.e2e.mjs. Datenbankpersistenz innerhalb der Fixture bei Ortserstellung, Bearbeitung, Besuchsstatus, Löschung und Planung wird per gespeicherten Zeilen und Reload geprüft. Kombinierte Filter und Marker-Sichtbarkeit sowie Tageswechsel geprüft. CI noch ausstehend. Echte Google Maps, Realtime, Offline, DnD und Aktivitäten nicht als bestanden gewertet.

### R03/P01/P02 – Browserautomation Stufe 2

CI 47349072623: 26/28; Desktop-R03 Locator mit Symbol und Mobile-R03 Overlay nach Ortsanlage korrigiert. Zwei zusätzliche Browser-Szenarien in beiden Profilen für DnD-Pointer/Reihenfolge/Ghost-Typografie sowie Aktivitäts-CRUD, Zeitvalidierung und Erhalt des Treffpunkts. Beta 9.7.0 CI und echte Touch-/Geräteprüfung ausstehend.

Nachlauf 47349948949: 30/32 Browser-Ausführungen bestanden. R03-Korrektur und DnD in beiden Profilen bestätigt; P02 beim Locator des Google-Mock-Buttons fehlgeschlagen. Test-ID/ARIA-Name ergänzt, Nachlauf offen.

### P04 / P03-M / N01-S – Reisebegleitung

Run 47355633269: 37/38; Fehler bei mobiler Wiederherstellung durch Kartenüberlagerung. Banner und Ortsliste korrigiert. Routen-/Prognose-Szenarien ergänzt; vollständiger Nachlauf Beta 9.8.0 offen.

### B01 – Backup-Browserautomation

Export/Import-Roundtrip und Ablehnung von Version/Fremdreise/ungültigen Referenzen ergänzt. Fixtures simulieren REST-Schreibzugriffe, keine echte RLS-/Transaktionsprüfung. CI ausstehend.

### B01 / O05 / O06 / A03 / O03 / O07

Run 47357049635: 46/48; Offline-Datenmodus und Backup-Ablehnung in beiden Profilen bestanden. Roundtrip Markerassertion nach Standardfilter korrigiert. Betrachter-Schreibschutz UI/Handler ergänzt, Offline-Routen-Signatur und Aktualisierung simuliert. CI 9.9.0 noch offen.
