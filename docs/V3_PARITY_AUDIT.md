# V2/V3-Funktionsabgleich – Abschluss der Implementierungsphase

Stand 04.12.2026. Referenz: V2.8.3 `3345ff5c37a1c1791595c40fdb9a7f7537b8325a` (main, assets/js/app.js); V3 Beta 9.9.3 `f67313da3c1ba76916b9ad4bd00107abc7fe57cb` (src/views/TripView.vue, Utils, Stores, Dienste). Grundlage: bisheriger Quellcode-Abgleich und dokumentierte Regression. Keine vollständige Zeile-für-Zeile-Gleichheit und keine gemessene Prozentabdeckung.

| Bereich | Ergebnis / Nachweis | Restabnahme |
|---|---|---|
| Reiseverwaltung, Anmeldung, Rollen | implementiert; A02/R01/A03 Browser; R01 manuell bestätigt | echte Owner/Editor/Viewer-RLS, kontoübergreifende Duplikatprüfung |
| Orte, Karte, Filter, Unterkünfte | implementiert; R03/R04 Browser und frühere Geräteabnahme | echte Karte, Touch, Realtime-Stichprobe |
| Tagesplanung, Termine, Probierliste | implementiert; P01/P02 Browser, frühere manuelle Abnahme; Probierliste aus früherem Teststand | kurze Geräte-/Synchronisationsstichprobe |
| Reiseübersicht | V2 tripStatusOverviewHtml → V3 tripOverview, Beta 9.9.1; 58/58 im CI | Darstellung auf echtem Gerät |
| Routen und Mobilität | P03/P03-M Browser und frühere manuelle Abnahme; Auto pro Abschnitt | echte Google-Routen, Transit und GPS |
| Heute, Zeitpuffer, Empfehlungen | scheduleForecast/freeTime/Today-Tests | aktuelle Zeit, Live-Daten, Handlungsempfehlung vor festem Termin |
| Öffnungszeiten | V2 plannedOpeningStatus/analyzeDayFeasibility → V3 plannedOpeningCheck/Today-Prognose, Beta 9.9.3 | CI ausstehend; reale Sonderöffnungszeiten nicht aus regulären Stunden ableitbar |
| Navigation | persistente Sitzung, Wake Lock, Hotel-Einzelziel (Korrektur Beta 9.9.3) | Hotel-Nachlauf, echte GPS-/Wake-Lock-/Neustartprüfung |
| Wetter | Offline-Cache und aktuelle Wetterwerte/Tagesperioden in Beta 9.9.1/2 | echte API und Offline-Anzeige |
| DB/TfL | Live-Board und Edge-Funktionen implementiert; frühere Geräteprüfung Beta 8.5 | aktuelle API, Fehlermeldung im Flugmodus |
| Offline | Snapshot, PMTiles, Routensignaturen, lokale Löschung, Speicherwartung; simulierte Browser-Tests | reale PWA-Shell, PMTiles, Downloadabbruch, Wiederverbindung, Storage-Kontrolle |
| Backup | Format 2 für dieselbe Reise, simulierter Export/Import und Fremdreise-Ablehnung bestanden | echte V2-Datei in V3-Testreise und V3-Datei in V2-Testreise, gemeinsame DB/RLS |

## Bewusste Abgrenzung

- V1-Backupimport bleibt vorerst in V2; keine automatische Übernahme alter lokaler Browserdaten. Diese Ausnahme bleibt sichtbar, eine V1-Importoption ist kein Stable-Blocker für die abgestimmte Nutzung.
- Parkplatzfunktion V3.1.0 (nicht für London benötigt).
- Geänderte UI/Architektur statt identischer Darstellung. Machbarkeit nur aus verfügbaren Informationen, keine erfundenen Wege-/Live-Daten; unbekannte Zeiten bleiben ungeprüft.
- Bekannte offene technische Punkte: QA-Lockfile, reale RLS-/Duplikatguard-Installation, Performance-Stichprobe und Cloudflare-Deployment.
- Beta 9.9.3 CI noch nicht vollständig bestätigt. Keine Aussage über abgeschlossene Restabnahme oder vollständige Parität. RC erst bei grünem CI und expliziter Prüfung der verbleibenden Blocker.

## CI-Abschluss
Beta 9.9.3 Run 47419310876: 64/64 Browser, 144/144 Unit, 7/7 Wartung grün; Produktivbranch f67313d. Implementierungsphase für vereinbarten Umfang abgeschlossen, keine vollständige empirische Paritätsaussage. RC.1 als separater Preview-Kandidat; echte Abnahme offen. QA-Lockfile weiterhin offen (lokaler Registry-Zugriff EAI_AGAIN).
