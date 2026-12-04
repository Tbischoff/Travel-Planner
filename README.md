# Travel Planner V3

Installierbare Reise-PWA für mehrere Reisen mit gemeinsamem Supabase-Datenbestand. V3 verwendet Vue 3, TypeScript, Pinia und Vite.

## Funktionsumfang

- Reiseauswahl, Mitglieder und Rollen (Owner, Editor, Viewer), Anmeldung und Kontoverwaltung.
- Google-Karte und Ortssuche, Kategorien, lokale Tipps, Unterkünfte, Besuchsstatus und automatische Synchronisierung.
- Plan: Tagesplanung mit Drag & Drop, Aktivitäten, Probierliste, Zeitfenster, Öffnungszeitwarnungen, Reiseübersicht und Tagesprognose.
- Heute: Besuchsfortschritt, nächste Empfehlungen, freie Zeit, Tagesroute, Hotelnavigation, Wetter am Reiseziel und je Stopp.
- Fuß-/ÖPNV-/Kombirouten und individuelle Verkehrsart je Abschnitt (auch Auto); GPS-Navigation mit Pause, Wiederaufnahme und Wake Lock, soweit vom Gerät unterstützt.
- Werkzeuge: DB-/TfL-Livedaten, Offline-Vorbereitung (PMTiles, Routen, lokale Reisedaten, Wetter, Wappen), gezielte lokale Löschung und JSON-Backup.

## Versionen und Betrieb

- V3-Entwicklung: `feature/v3-openboards`.
- V3-Produktion: `feature/v3-activities` (Cloudflare Pages: https://travel-planner-v3.pages.dev/).
- V2: `main`, Version 2.8.3, als Rückfalloption bis nach London.
- Die konkrete V3-Version steht in `package.json`; die Cloudflare-Bereitstellung muss separat bestätigt werden.

V3 importiert reisebezogene Supabase-Backups im Format 2 für dieselbe Reise. Alte V1-Backups werden nicht direkt unterstützt; V2 bleibt dafür als Rückfalloption. Ein echter V2/V3-Backup-Roundtrip und Datenbankrollen sind Teil der Restabnahme.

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

## Release

- [Roadmap](docs/V3_RELEASE_ROADMAP.md)
- [V2/V3-Funktionsabgleich](docs/V3_PARITY_AUDIT.md)
- [Kompakte Release-Abnahme](docs/V3_RC_ACCEPTANCE.md)
- [Regressionstest](docs/V3_REGRESSION_TEST.md)
- [Historische V2-Dokumentation](docs/V2_HISTORY.md)

Keine Stable-Freigabe ohne bestätigte Restabnahme und ausdrückliche Freigabe. Parkplatzfunktion erst V3.1.0.
