# V3.0.0 – Migrationsabschluss und Stable Release

Stand 03.12.2026. Abgestimmter Funktionsumfang für V3.0.0. Ziel: stabile Version vor London (01.–05.01.2027), angestrebt bis 27.12.2026, sofern die Freigabekriterien erfüllt sind. Kein fixes Veröffentlichungsversprechen.

## Reihenfolge

- [ ] Browser-CI stabilisieren (Ubuntu 24.04 statt 26.04; Playwright-Lockfile übernehmen; beide Profile grün).
- [ ] V2-Funktion freie Zeit/Zwischenstopps in Heute vervollständigen. Aktueller Standort, nächster fester Termin, Wege hin und weiter, Öffnungszeiten, Mindestaufenthalt und Sicherheitsreserve. Unsichere Wegezeiten klar als Schätzung markieren, keine erfundenen ÖPNV-Zeiten; keine Vorschläge für andere Tage oder besuchte Orte. Tests für Zeitpuffer, geschlossene Orte, zu wenig Zeit, fehlende Standort-/Zeitdaten.
- [ ] Screen Wake Lock für aktive Navigation integrieren. Bei Pause, Ende, Reisewechsel und Unmount freigeben; bei Rückkehr in sichtbare App erneut anfordern; fehlende Unterstützung bzw. abgelehnte Anforderung ohne Navigationsabbruch behandeln. Automatisierte Tests und Smartphone-Stichprobe.
- [ ] Navigationssitzung reisbezogen dauerhaft speichern und wiederherstellen (Tag, Ziel, Modus, pausiert/aktiv); keine veralteten Routen oder GPS-Positionen als aktuell ausgeben. Wiederaufnahme nur für passende Reise und gültiges Ziel; bei Beenden/Abmeldung bereinigen, keine GPS-Erfassung ohne erforderliche Berechtigung und bewusste Wiederaufnahme. Tests für Neustart, Pause, Zielverlust, Reisewechsel, Datenfehler.
- [ ] Automatisierte Regression erweitern: Orte, Plan, Heute, Aktivitäten, Routen, Realtime, Offline, Backup, Performance. Mock-Tests von echten Supabase-RLS-/Realtime- und Gerätetests unterscheiden.
- [ ] Abschließender V2/V3-Funktionsabgleich, gemeinsame Datenbank und Backup-Kompatibilität. Datenbank-Backups Version 2 prüfen; alte V1-Backups nur bei Bedarf bzw. ausdrücklich dokumentierter Ausnahme (V2 als Import-Rückfalloption).
- [ ] Release Candidate 3.0.0-rc.1 im Preview; keine neuen Funktionen.
- [ ] Kompakte manuelle Restabnahme: GPS, Wake Lock, PWA-Update, Offline-Neustart und Wiederverbindung, TfL/DB, Wetter, echte Berechtigungen, Backup-Roundtrip, keine kritischen Fehler.
- [ ] Abschließendes Fazit und ausdrückliche Freigabe, Rollback sichern; Version 3.0.0 produktiv deployen und Installation prüfen.

## Abgrenzung

Parkplatzfunktion erst V3.1.0. Keine weiteren neuen Features vor Stable. V2.8.3 bleibt bis nach London als Rückfalloption verfügbar; keine Datenbankänderungen ohne getrennte Prüfung der Kompatibilität. Produktivstand V3 Beta 9.6.3 bleibt bis zur Freigabe unverändert. Die Prozentangaben früherer Bestandsaufnahmen sind Schätzungen, keine gemessene Feature- oder Testabdeckung.

## Quellen im Repository

V2: main/assets/js/app.js (freeTimeSuggestion, requestNavigationWakeLock, resumeNavigationSession, validateBackupPayload).
V3: src/views/TripView.vue (nearbySuggestions, todayFeasibility, resumeDayNavigationV3, importTripBackup).
Weitere Test- und Freigabekriterien: V3_REGRESSION_TEST.md, V3_TEST_AUTOMATION.md.

## Fortschritt 03.12.2026

- Browser-CI auf Ubuntu 24.04 erfolgreich (Run 47218825720, Quality und Desktop/Mobil grün); Übernahme QA-Lockfile noch offen.
- Freie Zeit/Zwischenstopps in Beta 9.6.4 Entwicklung implementiert: Gehzeit konservativ geschätzt, max. 2 km Luftlinie je Teilweg, mindestens 15 Min. Reserve, mindestens 25 Min. Aufenthalt, Öffnungszeiten bei Ankunft und bis zum Aufbruch. Unbekannte Öffnungszeiten ausgeschlossen; keine ÖPNV-/Auto-Schätzung. CI und Geräteabnahme noch offen.
- Wake Lock, persistente Navigation und übrige Release-Prüfungen offen. Produktivstand unverändert.

## Fortschritt: Navigation Wake Lock

Beta 9.6.4 CI vollständig grün (Run 47219882767), Geräteabnahme P04-F offen. Beta 9.6.5 Entwicklung: Screen Wake Lock implementiert, 8 Unit-Fälle für Lebenszyklus, OS-Freigabe, fehlende API, Fehler und konkurrierende Anforderungen; CI und echte Smartphone-PWA-Prüfung offen. Persistente Navigationssitzung nächster Schritt. QA-Lockfile noch offen. Produktion unverändert.

## Fortschritt: persistente Navigation

Beta 9.6.6 Entwicklung: Navigation nach Neustart über Banner bewusst fortsetzen, pausiert öffnen oder verwerfen. Benutzer-/Reisebindung, stabiler Ziel-ID, Modus, Tag, Zustand, Blickrichtung; lokale Sitzung nach 24 Stunden ungültig. GPS/Route erst nach expliziter Wiederaufnahme, keine Koordinaten oder Live-Daten persistiert. Ende, expliziter Reisewechsel und Abmeldung entfernen Sitzung. 9 Unit-Fälle ergänzt. CI und Geräteprüfung offen; Beta 9.6.5 CI beim Beginn noch in Arbeit. QA-Lockfile und übrige Release-Prüfungen offen. Produktion unverändert.

## Fortschritt: Planungsautomation

Beta 9.6.6 CI 47221418955 erfolgreich und Produktivbranch aktualisiert (4ec8e30). Neue Freigaberegel: vollständig grüner CI-Lauf für den exakten Commit, nicht divergierender Produktivbranch und Backup, dann direkte Übernahme; Cloudflare separat bestätigen. Erste Stufe der Planungs-Browsertests ergänzt (4 Szenarien je Desktop/Mobil), CI offen. DnD/Aktivitäten und weitere Bereiche folgen. Keine Versionsanhebung für reine QA-Änderung; App-Funktionalität unverändert.

Beta 9.7.0: erste Planungs-CI 26/28; Ortsdialog-Überlagerung mobil und R03-Statuslocator korrigiert, Aktivitäts-Treffpunkt beim Editieren erhalten. DnD-Pointer und Aktivitäts-CRUD automatisiert ergänzt. 32 Browser-Ausführungen vorgesehen; Produktionsfreigabe erst bei vollständig grünem CI.

Erste Reisebegleitungstests (P04, P03-M, N01-S) ergänzt, 38 Browser-Ausführungen vorgesehen. CI offen, keine neue App-Version für reine QA-Änderung. Der vorherige Beta-9.7.0-Commit e24698f bleibt der separate Freigabekandidat, solange sein CI geprüft wird.

Reisebegleitung Stufe 2: deterministische Routenmetriken und Prognose/Reserve/fehlende Wegzeit in Browserprüfungen ergänzt, 42 geplante Ausführungen. Keine echte Live-Verbindung geprüft; App-Version für reine QA unverändert. CI ausstehend.

Beta 9.8.0: 37/38 im Run 47355633269, mobile Überlagerung bei gespeicherter Navigation korrigiert. 42 Browser-Ausführungen vorgesehen; CI noch offen. Produktiv bleibt Beta 9.7.0.

Backup-Browserautomation begonnen (B01, zwei Szenarien je Profil), 46 vorgesehene Ausführungen. Keine echte Datenbankmutation; keine neue App-Version für QA-Änderungen. Vorherigen Beta-9.8.0-Commit separat freigeben, falls dessen CI grün.

Offline-Datenmodus-Neustart und erneuter Online-Reload als Browser-Szenario ergänzt; 48 geplante Ausführungen. Keine echte Offline-App-Shell, PMTiles oder Live-Reconnect geprüft.

Beta 9.9.0: 46/48 in Run 47357049635, B01 Markerassertion nach Filterwechsel korrigiert. Viewer-Bedienoberfläche und Handler für gemeinsame Daten abgesichert. Zusätzliche Offline-Routen-Signaturtests; 52 geplante Browser-Ausführungen. Echte Supabase-RLS, PMTiles, PWA und Gerätepraxis bleiben separat offen. Produktiv bleibt Beta 9.8.0 bis grüner CI.

## V2/V3-Abgleich – Beta 9.9.1

Beta 9.9.0 CI 47414483224 grün (52/52) und Produktivbranch 953f71f. Cloudflare separat bestätigen. Vergleich V2 main 3345ff5 (assets/js/app.js) und V3 953f71f: Offline-Wetter (saveOfflineTripSnapshot/loadOfflineWeatherSnapshot), Reiseübersicht (tripStatusOverviewHtml), vollständiges Entfernen vorbereiteter Offline-Daten (removeAllOfflineData) fehlten bzw. waren nicht gleichwertig. 9.9.1 ergänzt Wettercache mit Zeitstand, aufklappbare Reiseübersicht mit konservativer Machbarkeit aus vorhandenen Routen, lokale Löschung von Snapshot/Wetter/Routen/Karte/Wappen der aktuellen Reise mit Bestätigung und persistierter Pause bis manuelle Vorbereitung. Einstellungen, Anmeldung und Online-Daten bleiben. CI ausstehend; reale Karte/Cache und Berechtigungen separat abnehmen. V1-Backup zurückgestellt; Hotel-Direktaktion, aktuelle Wetterwerte und weitere V2-Details noch gezielt prüfen. Kein RC vor Abschluss der offenen relevanten Abweichungen.

Beta 9.9.2: V2 Unterkunft-Direktnavigation (V2 computeNavigationRoute, V3 Einziel-Navigationsliste ohne Änderung der Tagesplanung, Sitzungsrestore) und aktuelle Wetterwerte/Tagesperioden ergänzt. 62 geplante Browser-Ausführungen. CI offen, keine neue Funktion außerhalb V2-Abgleich. Geplante Öffnungszeiten und verbleibende Paritätsdetails weiter prüfen; echte GPS- und Wetter-API-Abnahme offen.

Beta 9.9.3: V2 analyzeDayFeasibility/plannedOpeningStatus und whatNowRecommendation mit V3 abgeglichen. Geplante Öffnungszeitwarnungen in Agenda, Prognose, Heute und Reiseübersicht ergänzt (Beginn außerhalb, Ende nach Schließung, <=60 Minuten bis Schließung; unbekannte Zeiten bleiben ungeprüft). Empfehlung nutzt Ortszeit über Wetter-Zeitzone, Länder-/Ziel-Fallback, bei unbekannter Zone Gerätezeit. Fünf Unit-Fälle und P04 Browser-Szenario je Profil; 64 geplante Ausführungen. CI offen, keine echten Live-Daten bestätigt.

Beta 9.9.2 CI 47418400609: 60/62, Hotelstart in beiden Profilen fehlgeschlagen. Hotelziel im Reorder-Watcher separat behandeln; Kamera-Mock ergänzt. Beta 9.9.3 enthält Korrektur und Öffnungszeitwarnungen. Produktion bleibt 9.9.1 bis grünem Gesamtlauf.

## Vorbereitung Release Candidate (04.12.2026)

README auf V3 aktualisiert, historische V2-README nach docs/V2_HISTORY.md verschoben. Implementierungsstand und bewusste Ausnahmen in V3_PARITY_AUDIT.md dokumentiert; V3_RC_ACCEPTANCE.md bündelt 12 reale Restabnahmeblöcke. Beta 9.9.3 Quality Run 47419310876: 144 Unit-Tests in 24 Dateien und 7 Offline-Wartungstests bestanden, Typecheck/Lint/Build grün. Browser-Nachlauf noch offen. RC-Versionsanhebung erst nach grünem Lauf, nur Preview; abschließende Stable-Freigabe bleibt ausdrücklich erforderlich.

Beta 9.9.3 CI 47419310876 vollständig grün: 64 Browser-Ausführungen, 144 Unit- und 7 Speicherwartungstests. Produktivbranch auf f67313d aktualisiert; Backup der Beta 9.9.1 erstellt. Cloudflare separat bestätigen. 3.0.0-rc.1 auf Entwicklungsbranch vorbereitet, keine funktionalen Änderungen; Preview und eigener CI-Lauf ausstehend. QA-Lockfile bleibt offen: lokale npm-Registry nicht erreichbar (EAI_AGAIN); exakte Playwright-Version 1.56.1 und CI-generiertes Lockfile als Artefakt bleiben vorerst bestehen. Reale Abnahme einschließlich RLS und Backup bleibt Freigabegate, keine Stable-Freigabe.
