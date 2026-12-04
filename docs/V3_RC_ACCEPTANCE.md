# V3.0.0-rc.1 – kompakte Restabnahme

Status: RC.1 auf Entwicklungsbranch vorbereitet; eigener CI-Lauf und Cloudflare-Preview müssen bestätigt werden. Nur Testreisen/Testkonten benutzen, keine produktiven Reise-Backups importieren und keine realen Reisepakete löschen. Smartphone mit installierter PWA und Desktop verwenden. Version, Gerät, Datum und Ergebnis pro Block erfassen: bestanden / fehlgeschlagen / nicht geprüft. Bei Fehler Screenshot und Reproduktionsschritte. Frühere Detailtests bleiben als Nachweise erhalten; diese Liste konzentriert sich auf nicht realistisch simulierte Funktionen.

| ID | Prüfschritt | Soll-Ergebnis |
|---|---|---|
| RC01 | Cloudflare Preview öffnen, PWA aktualisieren, neu starten | RC-Version korrekt, Anmeldung und bestehende Reisen erhalten |
| RC02 | Testreise mit Owner/Editor/Viewer öffnen; Ort ändern, Viewer-Schreibversuch und fremde Reisezugriffe kontrollieren | Rollen und serverseitige RLS stimmen; kein unzulässiger Zugriff; kontoübergreifender Duplikatschutz bestätigt |
| RC03 | Desktop und Smartphone: Ort/Kategorie/Uhrzeit ändern, auf Smartphone per Touch umsortieren | Änderungen ohne Reload beidseitig sichtbar; Reihenfolge korrekt, keine doppelten Marker |
| RC04 | Zwei echte nahe Stopps, Fuß/Kombi/ÖPNV/Auto-Abschnitt und feste Aktivität prüfen | plausible Geometrie, Zeit/Distanz; korrekte Prognose, Öffnungszeiten und nächster Termin |
| RC05 | GPS-Fußnavigation starten, bewegen, Bildschirm aktiv halten, pausieren/fortsetzen, App schließen/neu öffnen | Standort und Wegweisung plausibel; Wake Lock nur aktiv; bewusste Wiederaufnahme ohne alte GPS-Daten |
| RC06 | Heute → Zum Hotel; Ziel und Modus prüfen; Navigation pausiert wieder öffnen und beenden | genau ein Ziel, kein zusätzlicher Tagesstopp, keine Besuchsstatusänderung |
| RC07 | DB Koblenz Hbf, TfL Paddington und Wetter für echtes Reiseziel abrufen | aktuelle, plausible Daten und erkennbare Zeitstände; keine erfundenen Live-Daten |
| RC08 | Testreise vollständig offline vorbereiten, Flugmodus, PWA vollständig schließen und öffnen | Karte/Labels/Marker, Tagesplan, Wetter mit Zeitstand und vorbereitete Routen verfügbar |
| RC09 | Offline Reisetag/Modus wechseln, vorbereitete Testreise wechseln, danach wieder online | passende Daten/Geometrie, Live-Verbindungen offline als nicht verfügbar, Online-Aktualisierung ohne alte Daten |
| RC10 | Offline-Aktualisierung unterbrechen; anschließend gezielt lokale Daten einer Testreise entfernen und neu vorbereiten | vorhandenes Paket bleibt bei Fehler erhalten; keine Löschung anderer Reisen; keine automatische Wiedererstellung bei Pause |
| RC11 | Format-2-Backup einer Testreise in V2 exportieren und V3 importieren; anschließend V3-Export in V2 prüfen | Orte, Tage, Termine, Zeiten, Reihenfolge und Probierliste stimmen; andere Reisen unverändert |
| RC12 | Kaltstart, wiederholte Reisewechsel, gleicher Kartenbereich/gleiche Route; Storage-Übersicht kontrollieren | keine Blockade, unnötigen Duplikate oder auffälligen API-/Speicherzuwächse; keine Fehlerkonsole mit blockierenden Fehlern |

## Freigabegates

1. Exakter RC-Commit: vollständiges Quality-/Browser-CI erfolgreich, Preview-Build bestätigt.
2. RC01–RC12 bestanden bzw. begründete nichtkritische Ausnahme ausdrücklich akzeptiert; keine offenen kritischen Fehler.
3. V2.8.3 und letzter stabiler Produktivbranch als Rückfalloption sichern; keine ungetestete Schemaänderung.
4. Explizite Nutzerfreigabe für 3.0.0. Versionsanhebung und erneuter CI-Lauf; danach Produktivbranch aktualisieren, Cloudflare/PWA-Installation bestätigen.

Kein RC automatisch auf Produktion übernehmen; die bisherige Beta-Freigaberegel gilt für vollständig grüne Beta-Stände. Stable benötigt die abschließende Abnahme.
