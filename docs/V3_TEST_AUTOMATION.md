# V3 – Automatisierte Regressionstests

Ziel: wiederholbare Prüfungen in GitHub Actions statt vollständiger manueller Checklisten nach jeder Korrektur. Keine automatisierten Schreibzugriffe auf die Produktivdatenbank.

## Testebenen und Abdeckung

| Bereich | Bereits vorhanden bzw. Ausbaustufe 1 | Nächster Ausbau / verbleibende Abnahme |
|---|---|---|
| A01–A04 | Auth-Store, Router-Guards, UI-Rollen | Browser-Login, Update, Recovery; echte RLS mit Testkonten |
| R01–R04 | Marker-Bestandsabgleich, Realtime-Relevanz | Browser-Reiseanlage, Filter, zwei Sessions, CRUD mit isolierten Daten |
| P01–P02 | Einzelne Basisfunktionen | Browser-Drag-and-Drop, Planung, Aktivitäten |
| P03 | Routen-/Transit-Hilfen, Cache; echte Query-Konstruktion für Verkehrsmittel gegen Mock | Browser-Routenansicht, zwei Sessions, reale API-Stichprobe |
| P04 | Prognose und Öffnungszeiten (Ausbaustufe 1) | Browser-Tagesfortschritt und Empfehlungen, GPS-Abnahme |
| P05 | Noch offen | Wetter-Fixtures und Browser-Anzeige |
| N01 | Teilweise Routing-Hilfen | GPS-Simulation im Browser, echter Außentest |
| T01–T04 | Transit-Normalisierung, Matching, Live-Session und Reichweite | Browser-Ablauf mit Fixtures; echte Anbieter-Stichprobe |
| O01–O08 | Offline-Routen, Kartenwiederverwendung und Python-Wartung | Browser offline, Service Worker, Speicher/PWA auf echten Geräten |
| B01/E01 | Noch offen | Backup-Roundtrip und Performance-Budget |

## Ausführung

GitHub Actions > v3 CI. Automatisch bei Push auf V3-Branches; manuell per workflow_dispatch, sofern der Workflow auf dem Default-Branch verfügbar ist. JUnit-Artefakt je Lauf für die tatsächlich ausgeführten Vitest-Fälle. Lokal: npm ci, npm run typecheck, npm run lint, npm run test, npm run build. Die Tests simulieren externe Daten und ersetzen keine echte Geräte- oder Sicherheitsabnahme.

## Ausbaustufe 2

Playwright mit Desktop- und mobilem Chromium, deterministischen API-Fixtures und zwei getrennten Browser-Kontexten. Installation mit festgeschriebener Version und Lockfile. Zunächst getrennte Testumgebung ohne produktive Secrets; anschließend isoliertes Supabase-Testprojekt oder lokale Supabase-Instanz für echte RLS und Realtime. Keine automatisierte Freigabe auf Produktion ohne grünen CI-Lauf.

## Manuelle Restabnahme

Nach erfolgreichem CI nur geänderte Funktion, realer GPS-/ÖPNV-Test, PWA-Update, Offline-Neustart sowie reale API-/RLS-Stichproben nach Relevanz. Nicht automatisierte oder nicht ausgeführte Fälle bleiben ausdrücklich offen.

## Ausbaustufe 2 – Browser-Grundlage

Playwright 1.56.1 als separates QA-Paket unter qa/e2e, Desktop Chromium und emuliertes Pixel 7. CI baut eine getrennte App mit ausschliesslich fiktiver Supabase-URL, Browser-Fixtures blockieren fremde HTTP-Zugriffe und Service Worker. Kein Zugriff auf produktive Daten. 10 Szenarien je Browserprofil (20 Ausführungen): Gastschutz, Login/Reload/Logout, falsches Passwort, Reset-Anforderung und Redirect, Reise-Filter, rollenabhängige UI, Reise-CRUD, Duplikat-Fehleranzeige, isolierte Sessions. Diese Tests bestätigen weder tatsächliche RLS noch Echtzeit-Synchronisierung oder Karten-/PWA-Funktion. Paketversion festgeschrieben; Lockfile wird beim ersten CI-Lauf erzeugt und als Artefakt bereitgestellt, danach ins Repository übernehmen. Browser-Reports und Fehlerspuren als Artefakt; CI-Ergebnis offen.

## Freigabe V3.0.0 (Stable)

Vor Release: alle CI-Jobs grün, Browser-Testabdeckung und offene manuelle Prüffälle auswerten, tatsächliche RLS/Realtime mit separaten Testkonten prüfen, gezielte PWA-Update-/Offline-Neustart-/GPS-/Live-API-Abnahme, Backup-Wiederherstellung in Testreise, keine offenen kritischen Fehler, Rollback-Branch und dokumentierte Freigabe. Version erst nach expliziter Freigabe auf 3.0.0 anheben. Prod bleibt bis dahin Beta 9.6.3.

## CI-Nachbefund (03.12.2026)

Run 47216527142: Quality-Job vollständig grün. Browser-Job scheiterte vor Testausführung bei Chromium-Installation: `Playwright does not support chromium on ubuntu26.04-x64`. Browser-Runner auf ubuntu-24.04 festgelegt; neuer CI-Lauf ausstehend. Die 20 Browser-Ausführungen sind noch nicht als bestanden zu werten. Lockfile-Übernahme weiterhin offen.

## Browser-CI und P04-F

Run 47218825720 erfolgreich, beide Browserprofile und Quality-Job grün. Lockfile des separaten QA-Pakets noch nicht übernommen. 10 weitere Vitest-Fälle zur freien Zeit/Zwischenstopps in Beta 9.6.4 ergänzt; Ausführung im neuen CI noch zu bestätigen.

## Beta 9.7 – Planungs-Browsertests, erste Stufe

Vier zusätzliche E2E-Szenarien in planning.e2e.mjs, je Desktop/Mobil (8 Ausführungen): kombinierte Filter/Marker, Orte CRUD mit Besuchsstatus und Reload, Tageszuordnung/Zeit-Autosave mit Reload, Tageswechsel/Alle-Orte. Zustandsbehaftete REST-Fixtures mit getrennten places/trip_places/trip_days, simulierte Map/Marker; externe Anfragen blockiert, Offline-Generierung bewusst abgelehnt, keine echte Realtime-/Routing-/Clusterprüfung. CI ausstehend; DnD/Aktivitäten nächste Stufe.

## Planungsautomation Stufe 2 – Beta 9.7.0

Erster Lauf 47349072623: Quality grün, Browser 26/28; R03 Desktop scheiterte am exakten Buttonnamen (Symbol plus Text), Mobile an überlagerndem Orte-Panel nach Anlage. Statusprüfung auf Klasse und Text umgestellt, Panel nach erfolgreicher Anlage geschlossen. Zwei weitere Szenarien je Desktop/Mobil: Drag & Drop mit Maus-Pointer (auch im mobilen Viewport), Ghost-Typografie und gespeicherter Reihenfolge; gebuchte Aktivität mit Zeitvalidierung, Treffpunkt, Buchung, Bearbeitung, Tageswechsel und Löschung. Korrektur: bestehende Google-Treffpunktdaten bleiben beim Öffnen einer Aktivität zur Bearbeitung erhalten. Insgesamt 32 geplante Browser-Ausführungen, neuer CI-Lauf ausstehend; echte Touch-Gesten, Realtime, Kartenrouting und Geräteprüfung weiterhin offen.

## Nachlauf Beta 9.7.0

Run 47349948949: Quality grün, Browser 30/32. Alle bisherigen Planungs-, Filter- und Orts-Tests sowie DnD-Pointer in Desktop/Mobil erfolgreich; P02 scheitert in beiden Profilen beim Auffinden des simulierten Google-Auswahlbuttons. Die Fixture erhält eindeutigen zugänglichen Namen und Test-ID; der Test prüft explizit die gemountete Komponente. Ursache des fehlenden Locators (umgebendes Label) ist eine Hypothese, neuer CI-Lauf muss sie bestätigen. Keine echte Google-Suche geprüft. Produktion bleibt bis zum grünen Gesamtlauf unverändert.

## Reisebegleitung – erste Browser-Szenarien

Drei weitere isolierte Szenarien in planning.e2e.mjs (je Desktop/Mobil): P04 Heute-Fortschritt und nächste Empfehlung nach Besuch/Reload, P03-M Verkehrsmittel je Zielstopp inkl. korrekter Place-ID und Reset/Reload, N01-S Wiederherstellung einer gespeicherten Sitzung bewusst pausiert mit Ziel/Modus und Löschung bei Beenden. Insgesamt 38 vorgesehene Browser-Ausführungen. Keine echte GPS-/Routen-/Wake-Lock- oder Netzprüfung. CI ausstehend; Vorgängercommit bleibt unabhängig freigabefähig, falls dessen CI grün ist.

## Reisebegleitung – Routenmetriken und Prognose

Zwei weitere Browser-Szenarien je Profil (42 Ausführungen insgesamt). Google-Routes-Fixture liefert nur auf explizite Aktivierung feste Testwerte (Fuß 20, ÖPNV 12, Auto 5 Minuten); keine realen Fahrplandaten oder Geometrieprüfung. Der Test prüft Konflikt -5 Min., knappe Reserve 3 Min., machbar 10 Min., veränderte Sicherheitsreserve und Anzeige in Heute. Zusätzlich fehlende Wegzeit darf nicht als machbar erscheinen. CI ausstehend.

## Beta 9.8.0 – mobile Navigationswiederherstellung

Run 47355633269: 37/38 Browser-Ausführungen; Heute und Verkehrsmittel in beiden Profilen, gespeicherte Navigation am Desktop bestanden. Mobil blockierte die Karte den Wiederherstellungsbutton. Banner im mobilen Viewport fixiert mit eigenem Stapelindex, Ortsliste bei Wiederherstellung geschlossen. Nachlauf inklusive neuer Routen-/Prognose-Szenarien ausstehend; reale GPS-/Offline-/Wake-Lock-Prüfung bleibt offen.

## Offline und Datensicherheit – erste Backup-Szenarien

B01 Export V2 mit Orte/Tage/Zuordnungen/Aktivitäten/Probierliste, Roundtrip mit absichtlich geänderten Testdaten und Löschen überholter Zuordnungen, Schutz eines Eintrags anderer Reise. Zweiter Test lehnt falsche Backup-Version, fremde Reise und ungültige Ortsreferenzen vor DB-Schreibzugriff ab. Fixture unterstützt Einzelabruf Reise sowie Upsert und not.in-Pruning. 46 vorgesehene Browser-Ausführungen; keine reale Supabase-Transaktion/RLS oder V2-Dateikompatibilität bestätigt. CI offen.

O05/O06: Datenmodus-Neustart mit lokalem Snapshot, keine Reise-REST-Lesezugriffe, Rückkehr online per Reload und Aktualisierung des Snapshots. Die App-Shell kommt aus dem Preview-Server, kein Service Worker oder Flugmodus nachgestellt. Backup-Roundtrip wartet auf die tatsächliche Seitennavigation nach Import. 48 geplante Browser-Ausführungen, CI offen.

## Beta 9.9.0

Run 47357049635: Quality grün, Browser 46/48; ungültige Backups und Offline-Datenmodus in beiden Profilen bestanden. Roundtrip-Datenbankassertions bestanden, Markerassertion vor Wechsel von Standardfilter Noch offen zu Orte fehlgeschlagen; Testreihenfolge korrigiert. Ergänzt: A03 Viewer-UI und Schreibguards, O03/O07 drei gespeicherte Routenmodi, veraltete Signaturen und erneutes Aktualisieren bei simulierten Routen. Insgesamt 52 vorgesehene Browser-Ausführungen. Keine echte RLS-, PMTiles- oder Service-Worker-Prüfung. CI ausstehend.

Beta 9.9.0 Run 47414483224: 52/52 grün. Beta 9.9.1 ergänzt drei Szenarien je Profil (58 geplant): simuliertes Tages-/Stundenwetter mit Offline-Datenmodus, Reiseübersicht/Tageswechsel, gezielte lokale Löschung/Pause/erneute Vorbereitung. Keine tatsächliche Wetter-API, Flugmodus, PMTiles- oder RLS-Prüfung. CI offen.

Beta 9.9.2: P05 aktuelle Wetterwerte und Tagesperioden, N01-H Einzelziel Hotel mit simuliertem GPS und pausierter Sitzungswiederherstellung; 62 geplante Browser-Ausführungen. CI offen.

Beta 9.9.3: geplante Öffnungszeiten (5 Unit-Fälle, Browser P04 in zwei Profilen), Warnhinweise in Plan/Heute/Übersicht, Ortszeit für Empfehlungen. 64 geplante Browser-Ausführungen, CI offen.

Beta 9.9.2 CI 47418400609: 60/62; Hotelnavigation in beiden Profilen beim Start nicht sichtbar. Ursache aus Codeanalyse: Watcher übernimmt beim Wechsel auf die separate Hotel-Stoppfolge noch die vorherige Tagesstopp-ID. Hotelzweig korrigiert, Google-Maps-Fixture um Kamera-/Zentrierfunktionen für aktive GPS-Navigation ergänzt. Nachlauf gemeinsam mit Beta 9.9.3 offen.

Beta 9.9.3 Quality Run 47419310876: 144 Vitest-Tests (24 Dateien) und 7 Python-Wartungstests grün; Browser-Lauf zum Zeitpunkt der Dokumentation noch ausstehend. Reale Restabnahme gebündelt in V3_RC_ACCEPTANCE.md.

Beta 9.9.3 Run 47419310876: 215/215 automatisierte Ausführungen (64 Browser, 144 Vitest, 7 Python). RC.1 ohne funktionale Änderungen, eigener CI-Lauf offen. QA-Lockfile weiterhin nicht eingecheckt (lokaler npm-Registry-Zugriff EAI_AGAIN); exakter Playwright-Pin und CI-Artefakt bleiben.
