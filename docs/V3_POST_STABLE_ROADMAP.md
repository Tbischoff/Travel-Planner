# Travel Planner – vereinbarte Roadmap nach V3.0.0

Abgestimmt am 04.12.2026. Ziel: Weiterentwicklung zum intelligenten Reisebegleiter. Keine neuen Funktionen vor der Stable-Freigabe; zunächst RC-Abnahme und Fehlerkorrekturen. Erfahrungen der London-Reise (01.–05.01.2027) in die Priorisierung einbeziehen. Die Versionszuordnung ist ein Plan, keine Terminzusage.

| Version | Schwerpunkt | Geplanter Umfang |
|---|---|---|
| 3.0.0 | Stable | RC-Abnahme, Stabilität, ausdrückliche Freigabe und Produktivdeployment |
| 3.1.0 | Mobilität | Parkplatz speichern, separater Marker, Rücknavigation, Parkdauer/-kosten, optionale Erinnerung; An-/Abreise mit Flug/Zug, Check-in/out, Abfahrtszeit mit Reserve und Buchungsdaten |
| 3.2.0 | Intelligente Reiseplanung | Tagesreihenfolge optimieren unter Berücksichtigung fester Termine, Öffnungszeiten und Wegezeiten; dynamischer Plan B bei Verzögerung, Störung, Schließung oder Wetter; Alternativen und Tagesverschiebungen vorschlagen |
| 3.3.0 | Reiseorganisation | Tickets, Hotelbuchungen, Reisedokumente und Aktivitätszuordnung; geschützter Offline-Zugriff |
| 3.4.0 | Reisefinanzen | Budget, geplante/tatsächliche Ausgaben, Kategorien, Kostenaufteilung und Fremdwährungen |

## Leitlinien

- Keine automatische Änderung der Reiseplanung ohne Bestätigung. Ausgangsplan und Alternativvorschlag vergleichbar darstellen.
- Fehlende oder veraltete Live-Daten kennzeichnen; keine erfundenen Wegezeiten oder Garantien.
- Berechtigungen, Offline-Fähigkeit, Datenintegrität und geräteübergreifende Synchronisierung bei neuen Funktionen berücksichtigen.
- Dokumente und Buchungsinformationen geschützt speichern; lokale Offline-Kopien ausdrücklich verwaltbar machen.
- Jede Erweiterung mit automatisierter Regression, gezielter Geräteabnahme und bestehender CI-Freigaberegel absichern.

## Technische Querschnittsthemen

Hohe Priorität: echte PWA-Offline-Tests, isolierte RLS-/Realtime-Tests, datensparsame Fehlerprotokollierung, API-Verbrauchsübersicht, Speicherübersicht je Reise. Anschließend Performance-Regression. Konkrete Umsetzung und Priorisierung nach Stable und Praxiserfahrung; vorhandene Freigabegates bleiben unverändert.

Diese Datei liegt bewusst auf einem separaten Dokumentationsbranch, damit der RC-Commit unverändert bleibt. Nach Stable in die Entwicklungsdokumentation übernehmen.
