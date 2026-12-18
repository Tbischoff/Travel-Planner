# Travel Planner V3

Installierbare Reise-PWA für mehrere Reisen mit gemeinsamem Supabase-Datenbestand. V3 verwendet Vue 3, TypeScript, Pinia und Vite.

## Funktionsumfang

- Reiseauswahl, Mitglieder und Rollen (Owner, Editor, Viewer), Anmeldung und Kontoverwaltung.
- Google-Karte und Ortssuche, Kategorien, lokale Tipps, Unterkünfte, Besuchsstatus und automatische Synchronisierung.
- Plan: Tagesplanung mit Drag & Drop, Aktivitäten, Probierliste, Zeitfenster, Öffnungszeitwarnungen, Reiseübersicht, Tagesprognose und Plan B für Zeitkonflikte (geprüfte schnellere Wege oder kürzere flexible Besuche, nur nach bewusster Übernahme) sowie Plan B bei unpassenden Öffnungszeiten (kürzerer Besuch, freie Zeitfenster und nahe passende Orte; Wegezeiten separat prüfen) und wetterabhängige Alternativen aus der eigenen Ortsliste (stundenbezogene Vorhersage, Öffnungszeiten und Nähe; keine automatische Umplanung).
- Heute: Besuchsfortschritt, nächste Empfehlungen, freie Zeit, Tagesroute, Hotelnavigation, Wetter am Reiseziel und je Stopp.
- Fuß-/ÖPNV-/Kombirouten und individuelle Verkehrsart je Abschnitt (auch Auto); GPS-Navigation mit Pause, Wiederaufnahme und Wake Lock, soweit vom Gerät unterstützt.
- Mehr: Reiseorganisation (Reisedaten und vorhandene Unterkünfte), eigene Unterbereiche für DB-/TfL-Live-Fahrplan, Offline-Vorbereitung (PMTiles, Routen, lokale Reisedaten, Wetter, Wappen), gezielte lokale Löschung, JSON-Backup und App-Verwaltung. An-/Abreise: mehrere Reiseverbindungen mit Ortszeiten und UTC-Abweichungen, Buchungsinformationen, Tagesübersicht und Offline-Snapshot. Buchungen & Dokumente: Buchungsdetails mit Zuordnung zur Reise, zu Orten, Aktivitäten oder Verbindungen; private PDF-/Bildanhänge (max. 10 MB pro Datei), QR-Bildanzeige und ausdrücklich gewählte Offline-Kopien. Reisefinanzen bleiben geplant. Alte Links `?tab=tools` öffnen weiterhin das Mehr-Menü.

## Versionen und Betrieb

- V3-Entwicklung: `feature/v3-openboards`.
- V3-Produktion: `feature/v3-activities` (Cloudflare Pages: https://travel-planner-v3.pages.dev/).
- V2: `main`, Version 2.8.3, als Rückfalloption bis nach London.
- Die konkrete V3-Version steht in `package.json`; die Cloudflare-Bereitstellung muss separat bestätigt werden.

V3 importiert reisebezogene Supabase-Backups im Format 2 für dieselbe Reise. Alte V1-Backups werden nicht direkt unterstützt; V2 bleibt dafür als Rückfalloption. Der V2/V3-Backup-Roundtrip und die manuelle Rollenabnahme wurden mit RC.1 erfolgreich bestätigt. Der direkte Datenbank-Rollennachtest und die Prüfung reiseübergreifender Ortsreferenzen bleiben dokumentierte Restpunkte.

## Entwicklung und Qualität

Node.js 22: `npm ci`, `npm run dev`. Konfiguration der Supabase- und Google-Maps-Schlüssel gemäß Projektumgebung; keine produktiven Geheimnisse im Repository.

```sh
npm run typecheck
npm run lint
npm run test
npm run build
python3 -m unittest discover -s scripts -p 'test_offline_map_maintenance.py'
```

Browserregression siehe [Testautomatisierung](docs/V3_TEST_AUTOMATION.md). Die Browser-Tests verwenden simulierte Backend-/Google-/Wetterantworten und Desktop-/Mobilprofile; echte Geräte, API, RLS, Service Worker und PMTiles separat prüfen.

## Datenbankmigration V3.1.4

Vor Freigabe [202612150001_trip_connections.sql](supabase/migrations/202612150001_trip_connections.sql) im Supabase-Projekt ausführen. Die Migration ergänzt eine reisebezogene Tabelle mit RLS, unveränderlicher Reisezuordnung und Realtime. Owner/Editor dürfen schreiben, Viewer lesen. Rollen und Realtime zusätzlich am echten Backend prüfen. Offline-Snapshots und JSON-Backups enthalten Verbindungsdaten einschließlich Buchungsnummern; keine verschlüsselte Dokumentenablage. Alte Backups ohne Verbindungen lassen diese unverändert.

## Datenbankmigration V3.3.0

Vor Freigabe die bestehende Verbindungsmigration und [202612150002_hotel_stay_times.sql](supabase/migrations/202612150002_hotel_stay_times.sql) prüfen, danach [202612180001_trip_bookings.sql](supabase/migrations/202612180001_trip_bookings.sql) ausführen. Die Migration erstellt Reise-Buchungen und Dokumentmetadaten, einen privaten Storage-Bucket und Mitgliedschafts-/Schreibrollen-Policies. Direkte Datei- und Buchungslöschung erfolgt zuerst im Storage, dann in der Datenbank. Buchungen/Dokumente sind nicht im JSON-Backup enthalten. Offline-Kopien sind nicht zusätzlich verschlüsselt und lassen sich erst bei Onlinezugriff auf geänderte Rechte prüfen. Sie werden bei Logout, Reiseentfernung und bewusstem lokalen Löschen bestmöglich entfernt. Siehe [Abnahme](docs/V3_BOOKING_ACCEPTANCE.md).

## Release

- [Roadmap](docs/V3_RELEASE_ROADMAP.md)
- [V2/V3-Funktionsabgleich](docs/V3_PARITY_AUDIT.md)
- [Kompakte Release-Abnahme](docs/V3_RC_ACCEPTANCE.md)
- [Regressionstest](docs/V3_REGRESSION_TEST.md)
- [Historische V2-Dokumentation](docs/V2_HISTORY.md)

V3.0.0: explizite Freigabe vom 04.12.2026 nach 12/12 manuellen Testblöcken und 215/215 automatisierten RC-Tests. [Abnahmeprotokoll und offene technische Restpunkte](https://github.com/Tbischoff/Travel-Planner/blob/docs/v3-post-stable-roadmap/docs/V3_RC_RESULTS.md). Parkplatzfunktion ab V3.1.0.
