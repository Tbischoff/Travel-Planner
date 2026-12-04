# V3.0.0-rc.1 – Abnahmeprotokoll

Getesteter Commit: 2b7d24f62d733fea13803d39ff50d589374ff109
CI 47420146426: 215/215 automatisierte Ausführungen; Cloudflare Preview erfolgreich. Produktion bleibt Beta 9.9.3 bis Stable-Freigabe.

## RC01 – PWA-Update und Neustart (04.12.2026)

Nutzerrückmeldung: 10/10 bestanden, keine Anmerkungen. Einzelne Geräte/Browser nicht separat dokumentiert.

- [x] Preview-Version lässt sich öffnen
- [x] Versionsanzeige zeigt 3.0.0-rc.1
- [x] PWA lässt sich installieren bzw. aktualisieren
- [x] Anmeldung funktioniert weiterhin
- [x] Bestehende Reisen werden angezeigt
- [x] Eine vorhandene Reise lässt sich öffnen
- [x] Karte, Orte und Tagesplanung werden geladen
- [x] App vollständig schließen und erneut öffnen
- [x] Anmeldung und Reisedaten bleiben erhalten
- [x] Keine auffälligen Darstellungs- oder Ladefehler

RC01 abgeschlossen. RC02–RC12 zum Zeitpunkt von RC01 offen. RC02 umfasst UI-Rollenprüfung und getrennte serverseitige RLS-/Duplikatguard-Prüfung; ausgeblendete Schaltflächen allein sind kein Nachweis für RLS. Ausschließlich Testreisen/Testkonten benutzen.

## RC02 – Benutzerrollen und Berechtigungen (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 15/15 bestanden, keine Anmerkungen.

### Besitzer
- [x] Testreise öffnen
- [x] Mitglieder hinzufügen und Rollen ändern
- [x] Orte und Tagesplanung bearbeiten

### Editor
- [x] Freigegebene Reise öffnen
- [x] Ort hinzufügen, bearbeiten und löschen
- [x] Tagesplanung und Besuchsstatus ändern
- [x] Mitgliederverwaltung nicht möglich

### Viewer
- [x] Freigegebene Reise öffnen
- [x] Orte hinzufügen, bearbeiten und löschen nicht möglich
- [x] Tagesplanung und Besuchsstatus nicht veränderbar
- [x] Aktivitäten nicht bearbeitbar
- [x] Backup-Export möglich, Import nicht möglich

### Zugriffsschutz
- [x] Nicht freigegebene Reisen werden nicht angezeigt
- [x] Nach Entzug der Mitgliedschaft ist die Reise nicht mehr zugänglich
- [x] Identische Reise mit zweitem Benutzerkonto kann nicht erneut angelegt werden

Manuelle Rollen-/Zugriffsprüfung bestanden; direkte serverseitige RLS-Negativtests (Schreib- und Leseversuche mit tatsächlichen Testbenutzer-JWTs, ohne privilegierte Schlüssel) nicht separat nachgewiesen. Kontoübergreifender Duplikatschutz in der App vom Nutzer bestätigt; parallele Anlage nicht gesondert geprüft. RC02 UI-Abnahme abgeschlossen, RLS-Nachweis als technischer Restpunkt vor Stable. RC03–RC12 offen. 25/25 manuell bestätigte Einzelprüfungen, 2/12 manuelle Checklisten abgeschlossen. Getesteter RC-Commit unverändert.

## RC03 – Synchronisierung und Touch-Drag-&-Drop (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 13/13 bestanden, keine Anmerkungen.

### Desktop → Smartphone
- [x] Ort hinzufügen – Liste und Kartenmarker erscheinen automatisch
- [x] Kategorie und Notiz ändern – Änderungen werden übernommen
- [x] Geplante Uhrzeit ändern – Tagesplanung wird aktualisiert

### Smartphone → Desktop
- [x] Besuchsstatus ändern – Änderung wird übernommen
- [x] Ort einem anderen Reisetag zuordnen – Tagesplanung wird aktualisiert
- [x] Testort löschen – Liste und Kartenmarker werden aktualisiert

### Drag & Drop
- [x] Stoppreihenfolge auf dem Smartphone per Touch ändern
- [x] Animation und Schriftbild bleiben sauber
- [x] Neue Reihenfolge erscheint automatisch auf dem Desktop
- [x] Routenberechnung berücksichtigt die neue Reihenfolge
- [x] Reihenfolge bleibt nach App-Neustart erhalten

### Datenintegrität
- [x] Keine manuelle Aktualisierung zur Synchronisierung erforderlich
- [x] Keine doppelten oder verschwundenen Orte und Kartenmarker

RC03 abgeschlossen. 38/38 manuell bestätigte Einzelprüfungen, 3/12 manuelle Checklisten abgeschlossen. RC04–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC04 – Routenberechnung und Tagesprognose (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 19/19 bestanden, keine Anmerkungen.

### Routenberechnung
- [x] Fußroute wird korrekt berechnet und dargestellt
- [x] ÖPNV-Route zeigt plausible Verbindungen und Fahrzeiten
- [x] Kombimodus wählt sinnvolle Verkehrsmittel
- [x] Individuelles Verkehrsmittel Auto für einen Abschnitt funktioniert
- [x] Entfernungen und Fahrzeiten sind plausibel
- [x] Änderung eines Verkehrsmittels aktualisiert den betroffenen Abschnitt

### Tagesprognose
- [x] Zeitpuffer zwischen Stopps wird plausibel berechnet
- [x] Zu knapp geplante Übergänge werden erkannt
- [x] Zeitliche Überschneidungen werden erkannt
- [x] Änderung der Sicherheitsreserve aktualisiert die Bewertung
- [x] Feste Aktivitäten werden berücksichtigt

### Öffnungszeiten und Reiseübersicht
- [x] Besuch innerhalb der Öffnungszeiten wird korrekt bewertet
- [x] Besuch außerhalb der Öffnungszeiten erzeugt einen Warnhinweis
- [x] Geplantes Besuchsende nach Schließung erzeugt einen Warnhinweis
- [x] Machbarkeitsstatus in der Reiseübersicht wird korrekt aktualisiert

### Heute und Handlungsempfehlungen
- [x] Nächster Programmpunkt wird sinnvoll angezeigt
- [x] Tagesprognose stimmt mit der Planung überein
- [x] Bereits besuchte Orte werden bei Empfehlungen übersprungen
- [x] Tagesroute lässt sich korrekt anzeigen

RC04 abgeschlossen. 57/57 manuell bestätigte Einzelprüfungen, 4/12 manuelle Checklisten abgeschlossen. RC05–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC05 – GPS-Navigation und Wake Lock (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 23/23 bestanden, keine Anmerkungen.

### Navigationsstart
- [x] Navigation aus Heute starten
- [x] Aktueller GPS-Standort wird korrekt ermittelt
- [x] Route zum ausgewählten Ziel wird angezeigt
- [x] Entfernung und voraussichtliche Ankunftszeit sind plausibel

### Aktive Navigation
- [x] Positionsmarker folgt der tatsächlichen Bewegung
- [x] Karte folgt dem Standort
- [x] Live-Wegweisung aktualisiert sich während der Bewegung
- [x] Verbleibende Entfernung und Gehzeit werden aktualisiert
- [x] Abweichung von der Route führt zu einer sinnvollen Neuberechnung

### Wake Lock und Steuerung
- [x] Bildschirm bleibt während aktiver Navigation eingeschaltet
- [x] Navigation lässt sich pausieren
- [x] Bildschirmaktivhaltung wird bei Pause aufgehoben
- [x] Navigation lässt sich fortsetzen
- [x] Bildschirmaktivhaltung wird erneut aktiviert

### Wiederherstellung
- [x] App während aktiver Navigation vollständig schließen und erneut öffnen
- [x] Hinweis auf gespeicherte Navigation erscheint
- [x] Navigation lässt sich pausiert wiederherstellen
- [x] Richtiges Ziel und Verkehrsmittel bleiben erhalten
- [x] Nach Fortsetzen wird der aktuelle Standort neu ermittelt

### Ziel und Abschluss
- [x] Zielerreichung wird korrekt erkannt
- [x] Wechsel zum nächsten Stopp funktioniert
- [x] Navigation lässt sich vollständig beenden
- [x] Nach erneutem App-Start erscheint keine beendete Navigationssitzung

RC05 abgeschlossen. 80/80 manuell bestätigte Einzelprüfungen, 5/12 manuelle Checklisten abgeschlossen. RC06–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC06 – Navigation zur Unterkunft (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 13/13 bestanden, keine Anmerkungen.

### Anzeige der Unterkunft
- [x] Unterkunft wird unter Heute angezeigt
- [x] Unterkunft lässt sich auf der Karte anzeigen
- [x] Schaltfläche „Zum Hotel“ ist vorhanden

### Navigation
- [x] Navigation zur Unterkunft lässt sich direkt starten
- [x] Richtige Unterkunft wird als Navigationsziel angezeigt
- [x] Navigation enthält ausschließlich das Hotel als Ziel (Stopp 1/1)
- [x] Verkehrsmittel lässt sich wechseln
- [x] Route und Ankunftszeit sind plausibel

### Wiederherstellung und Datenintegrität
- [x] Hotelnavigation bleibt nach App-Neustart wiederherstellbar
- [x] Navigation lässt sich vollständig beenden
- [x] Unterkunft wird nicht zusätzlich in die Tagesplanung aufgenommen
- [x] Besuchsstatus der übrigen Programmpunkte bleibt unverändert
- [x] Ursprüngliche Tagesnavigation lässt sich anschließend wieder starten

RC06 abgeschlossen. 93/93 manuell bestätigte Einzelprüfungen, 6/12 manuelle Checklisten abgeschlossen. RC07–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC07 – Live-Daten und Wetter (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 19/19 bestanden, keine Anmerkungen.

### Deutsche Bahn
- [x] Koblenz Hbf über die Stationssuche finden
- [x] Aktuelle Abfahrten werden angezeigt
- [x] Aktuelle Ankünfte werden angezeigt
- [x] Gleis- und Verspätungsinformationen sind plausibel
- [x] Manuelle Aktualisierung funktioniert

### Transport for London
- [x] Paddington über die Stationssuche finden
- [x] Unterschiedliche Teilstationen lassen sich auswählen
- [x] Live-Ankünfte mit Linien und Fahrtrichtungen werden angezeigt
- [x] Linienstatus und Verkehrsstörungen werden angezeigt
- [x] Manuelle Aktualisierung funktioniert

### Wetter (Open-Meteo)
- [x] Aktuelles Wetter am Reiseziel wird angezeigt
- [x] Temperatur, gefühlte Temperatur und Wind sind plausibel
- [x] Tagesvorhersage mit Regenwahrscheinlichkeit wird angezeigt
- [x] Morgen-, Mittags- und Abendprognose werden angezeigt
- [x] Stundenwetter an geplanten Stopps entspricht der Besuchszeit
- [x] Bei fehlender Vorhersage werden keine erfundenen Wetterwerte angezeigt

### Fehlerbehandlung
- [x] DB- und TfL-Live-Abfragen im Flugmodus erzeugen verständliche Hinweise
- [x] Gespeicherte Wetterdaten werden offline entsprechend gekennzeichnet
- [x] Nach Wiederherstellung der Internetverbindung funktionieren die Abfragen erneut

RC07 abgeschlossen. 112/112 manuell bestätigte Einzelprüfungen, 7/12 manuelle Checklisten abgeschlossen. RC08–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC08 – Offline-Nutzung und PWA-Neustart im Flugmodus (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 25/25 bestanden, keine Anmerkungen.

### Vorbereitung
- [x] Offline-Daten lassen sich vollständig vorbereiten
- [x] Offline-Kartenpaket wird erfolgreich heruntergeladen
- [x] Tagesrouten für Fuß, Kombi und ÖPNV werden gespeichert
- [x] Lokale Reisedaten und Wetterdaten sind verfügbar

### Offline-Neustart
- [x] Flugmodus aktivieren und App vollständig schließen
- [x] Installierte PWA lässt sich offline erneut öffnen
- [x] Anmeldung bleibt erhalten
- [x] Vorbereitete Reise lässt sich öffnen

### Offline-Karte und GPS
- [x] Offline-Karte wird vollständig angezeigt
- [x] Straßen und Kartenbeschriftungen sind sichtbar
- [x] Zoomen und Verschieben der Karte funktioniert
- [x] Orte und Kartenmarker werden korrekt angezeigt
- [x] Unterkunft wird weiterhin separat angezeigt
- [x] Aktueller GPS-Standort lässt sich bei verfügbarem GPS anzeigen

### Offline-Planung und Routen
- [x] Gespeicherte Orte und Aktivitäten sind verfügbar
- [x] Tagesplanung und Reihenfolge werden korrekt angezeigt
- [x] Gespeicherte Reiseübersicht ist verfügbar
- [x] Tagesroute lässt sich offline anzeigen
- [x] Entfernungen und Fahrzeiten entsprechen den vorbereiteten Daten
- [x] Gespeicherte ÖPNV-Details sind verfügbar

### Wetter und Stabilität
- [x] Gespeicherte Wettervorhersage wird angezeigt
- [x] Stundenwetter an geplanten Stopps ist verfügbar
- [x] Zeitpunkt der Wetteraktualisierung wird angezeigt
- [x] Offline-Status ist eindeutig erkennbar
- [x] Keine blockierenden Ladeanzeigen oder Fehlermeldungen

RC08 abgeschlossen. 137/137 manuell bestätigte Einzelprüfungen, 8/12 manuelle Checklisten abgeschlossen. RC09–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC09 – Offline-Reisewechsel und Wiederverbindung (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 19/19 bestanden, keine Anmerkungen.

### Tages- und Routenwechsel
- [x] Zwischen verschiedenen Reisetagen wechseln
- [x] Orte, Aktivitäten und Unterkunft werden dem richtigen Tag zugeordnet
- [x] Zwischen Fuß-, Kombi- und ÖPNV-Routen wechseln
- [x] Gespeicherte Routengeometrie und Fahrzeiten passen zum gewählten Modus
- [x] Nicht vorbereitete Routen werden als nicht verfügbar gekennzeichnet

### Offline-Reisewechsel
- [x] Reiseauswahl lässt sich offline öffnen
- [x] Zu einer anderen vorbereiteten Reise wechseln
- [x] Passende Offline-Karte wird geladen
- [x] Orte, Tagesplanung und Wetter gehören zur ausgewählten Reise
- [x] Zur ursprünglichen Reise zurückwechseln
- [x] Keine Vermischung von Reisedaten oder Kartenmarkern

### Wiederverbindung
- [x] Flugmodus deaktivieren
- [x] Online-Status wird automatisch erkannt
- [x] Online-Karte ist wieder verfügbar
- [x] Aktuelle Wetterdaten werden erneut geladen
- [x] Live-Fahrplanabfragen funktionieren wieder
- [x] Routen lassen sich erneut online berechnen
- [x] Änderungen an Reisedaten werden wieder synchronisiert
- [x] Kein manueller App-Neustart erforderlich

RC09 abgeschlossen. 156/156 manuell bestätigte Einzelprüfungen, 9/12 manuelle Checklisten abgeschlossen. RC10–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC10 – Downloadabbruch und Offline-Datenverwaltung (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 19/19 bestanden, keine Anmerkungen.

### Downloadabbruch
- [x] Offline-Aktualisierung einer vorbereiteten Testreise starten
- [x] Internetverbindung während der laufenden Aktualisierung unterbrechen
- [x] Verständlicher Hinweis bei fehlgeschlagener Aktualisierung erscheint
- [x] Vorhandenes Offline-Kartenpaket bleibt erhalten
- [x] Bereits gespeicherte Tagesrouten bleiben verfügbar
- [x] Nach Wiederverbindung lässt sich die Aktualisierung erneut durchführen

### Aktualisierung und veraltete Routen
- [x] Tagesplanung ändern und veraltete Offline-Routen werden erkannt
- [x] Nur Tagesrouten aktualisieren funktioniert
- [x] Aktualisierte Routen entsprechen der neuen Tagesplanung

### Offline-Daten entfernen
- [x] Nur Offline-Karte entfernen funktioniert
- [x] Gespeicherte Reisedaten und Tagesrouten bleiben dabei erhalten
- [x] Alle vorbereiteten Offline-Daten entfernen funktioniert
- [x] Automatische Offline-Vorbereitung wird pausiert
- [x] Entfernte Offline-Daten werden nach Neustart nicht automatisch neu erstellt
- [x] Andere vorbereitete Reisen bleiben unverändert
- [x] Online-Reisedaten in Supabase bleiben vollständig erhalten

### Erneute Vorbereitung
- [x] Offline-Daten lassen sich manuell erneut vorbereiten
- [x] Pausierung der automatischen Vorbereitung wird aufgehoben
- [x] Offline-Karte, Routen und Wetter sind erneut verfügbar

RC10 abgeschlossen. 175/175 manuell bestätigte Einzelprüfungen, 10/12 manuelle Checklisten abgeschlossen. RC11–RC12 offen; separate serverseitige RLS-Prüfung aus RC02 weiterhin offen. Getesteter RC-Commit unverändert.

## RC11 – Backup-Kompatibilität zwischen V2 und V3 (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 20/20 bestanden, keine Anmerkungen.

### V2 → V3
- [x] Backup in V2 exportieren
- [x] JSON-Datei wird erfolgreich heruntergeladen
- [x] Testort oder geplante Uhrzeit nach dem Export verändern
- [x] Backup in V3 importieren
- [x] Ursprüngliche Daten werden wiederhergestellt
- [x] Orte, Kategorien und Notizen sind vollständig vorhanden
- [x] Tageszuordnung, Uhrzeiten und Reihenfolge stimmen
- [x] Aktivitäten und Probierliste sind vollständig vorhanden

### V3 → V2
- [x] Backup in V3 exportieren
- [x] JSON-Datei wird erfolgreich heruntergeladen
- [x] Testdaten nach dem Export verändern
- [x] Backup lässt sich in V2 importieren
- [x] Ursprüngliche Testdaten werden wiederhergestellt
- [x] Tagesplanung und Aktivitäten stimmen überein

### Sicherheit und Datenintegrität
- [x] Backup einer anderen Reise wird in V3 abgelehnt
- [x] Ungültige JSON-Datei wird in V3 abgelehnt
- [x] Andere Reisen bleiben unverändert
- [x] Keine doppelten Orte oder Aktivitäten nach Wiederherstellung
- [x] Wiederhergestellte Daten erscheinen auch auf dem zweiten Gerät
- [x] Daten bleiben nach App-Neustart erhalten

RC11 abgeschlossen. Format-2-Backup-Kompatibilität beider Versionen durch manuellen Nutzertest bestätigt; kein Nachweis für V1-Import oder atomare Wiederherstellung bei Fehlern. 195/195 manuell bestätigte Einzelprüfungen, 11/12 manuelle Checklisten abgeschlossen. RC12 und separate serverseitige RLS-Prüfung aus RC02 offen. Getesteter RC-Commit unverändert.

## RC12 – Performance und Speicherverwaltung (04.12.2026)

Nutzerrückmeldung für V3.0.0-rc.1: 20/20 bestanden, keine Anmerkungen.

### Performance
- [x] App startet nach vollständigem Schließen in angemessener Zeit
- [x] Reiseauswahl wird zügig geladen
- [x] Wechsel zwischen verschiedenen Reisen erfolgt ohne auffällige Verzögerung
- [x] Wechsel zwischen Heute, Plan, Orte und Werkzeuge funktioniert flüssig
- [x] Karte lässt sich flüssig verschieben und zoomen
- [x] Auch bei vielen Kartenmarkern bleibt die App bedienbar
- [x] Wiederholte Reisewechsel verursachen keine zunehmenden Verzögerungen

### API-Abfragen und Routen
- [x] Bereits berechnete Routen werden bei unveränderter Planung wiederverwendet
- [x] Wiederholte Tageswechsel verursachen keine auffälligen Ladezeiten
- [x] Routenberechnung blockiert nicht die restliche Bedienung
- [x] Reisewechsel während laufender Offline-Vorbereitung bleibt möglich

### Offline-Speicherverwaltung
- [x] Erneute Vorbereitung eines unveränderten Kartenbereichs erzeugt keine zusätzlichen PMTiles-Dateien in Supabase
- [x] Speicherverbrauch bleibt bei wiederholter Offline-Vorbereitung weitgehend konstant
- [x] Unterschiedliche Reisen besitzen ihre jeweils passenden Kartenpakete
- [x] Löschen einer eigens dafür angelegten Testreise entfernt nach erfolgreicher Speicherwartung das zugehörige Kartenpaket
- [x] Andere Kartenpakete bleiben unverändert

### Stabilität
- [x] Keine Abstürze oder eingefrorenen Ansichten
- [x] Keine dauerhaft blockierenden Ladeanzeigen
- [x] Keine auffälligen Fehler in der Browserkonsole
- [x] App bleibt nach längerer Nutzung zuverlässig bedienbar

## Gesamtfazit der manuellen RC-Abnahme

Alle 12 Checklisten RC01–RC12 laut Nutzerrückmeldung bestanden: 215/215 Einzelprüfungen, keine Anmerkungen. Performance qualitativ bestätigt; keine quantitativen Benchmarks vorgelegt. Exakter RC-Commit 2b7d24f62d733fea13803d39ff50d589374ff109: 144 Vitest-, 7 Python- und 64 Browser-Testausführungen erfolgreich (CI 47420146426), Cloudflare Preview erfolgreich. Zusammen 430 erfolgreiche Testausführungen, keine Aussage über vollständige Codeabdeckung oder Fehlerfreiheit. V2/V3-Backup-Format 2 beidseitig bestätigt. Echte serverseitige RLS-Negativtests als gesonderter technischer Freigabepunkt weiterhin offen; Rollenprüfung in der App ersetzt diese nicht. QA-Lockfile weiterhin technischer Restpunkt. Stable-Versionsanhebung und Produktivdeployment erst nach abschließender Bewertung und ausdrücklicher Nutzerfreigabe. Der RC-Commit und Produktivbranch bleiben unverändert.

## RLS – erster Policy-Befund (04.12.2026)

Nutzer hat die pg_policies-Ausgabe aus Supabase übermittelt. RLS für alle acht geprüften Tabellen aktiviert. Fünf ältere ALL-Policies auf trips, trip_places, trip_days, trip_activities und trip_try_items erlauben laut Ausdruck is_trip_member für alle Operationen; spezifische v154-Schreibpolicies verwenden is_trip_owner bzw. can_edit_trip. Bei permissiven Policies werden zutreffende Regeln per OR kombiniert (PostgreSQL-Standard). Damit besteht ein potenzieller serverseitiger Schreibzugriff für Viewer, sofern entsprechende Tabellenprivilegien vorliegen. Policy-Typ, effektive Grants und Funktionsdefinitionen sind noch nicht nachgewiesen; kein tatsächlicher unberechtigter Zugriff festgestellt. RC02 UI-Ergebnis bleibt gültig, Sicherheitsfreigabe blockiert. Gezielte read-only Metadatenprüfung, anschließende gemeinsame V2/V3-Policy-Korrektur (ALL in SELECT-only überführen, bestehende spezifische Schreibpolicies erhalten, RPC-Kompatibilität sicherstellen), Transaktion und Rollback-basierte Negativ-/Positivtests vorgesehen. Keine Datenbankänderung vorgenommen. Keine Stable-Freigabe bis geklärt.

## RLS – Policy-Typen und RPC-Befund (04.12.2026)

Nutzer hat alle drei ergänzenden Metadatenabfragen geliefert. Alle v154-Schreibpolicies auf den fünf Tabellen sind RESTRICTIVE; die jeweiligen ALL-Policies sind PERMISSIVE. Die ursprünglich vermutete OR-Umgehung ist damit widerlegt: Mitgliedschaft UND passende Schreibberechtigung erforderlich. Keine ALL-Policy entfernen. Authenticated hat CRUD-Grants auf sieben Tabellen; trip_members nur SELECT. Geprüfte Hilfsfunktionen can_edit_trip/can_edit_place verlangen owner/editor; is_trip_owner verlangt owner. create_trip prüft Login, update_trip/delete_trip prüfen Owner. Die live gelieferte SECURITY DEFINER RPC delete_place_from_trip prüft hingegen nur is_trip_member: Viewer erfüllt diese Bedingung; bei EXECUTE und RLS-umgehendem Funktionsowner kann er Orte entgegen dem UI-Rollenmodell entfernen. Kein tatsächlicher Missbrauch festgestellt. Minimaler Patch in docs/sql/V3_RC_DELETE_PLACE_PERMISSION.sql vorbereitet (can_edit_trip, 42501, Signatur/Grants/übriges Verhalten erhalten), nicht auf Supabase angewendet. Effektive EXECUTE-Rechte, Funktionsowner/RLS-Umgehung, weitere erreichbare SECURITY DEFINER RPCs und direkte Rollen-Negativ-/Positivtests noch offen. Keine vollständige Sicherheitsfreigabe. RC und Produktion unverändert.

## RLS – erweiterter RPC-Befund und Nachtest (04.12.2026)

Nutzer hat 33 SECURITY DEFINER Funktionen einschließlich Owner und effektiver EXECUTE-Grants geliefert. Live-Definition delete_place_from_trip enthält jetzt can_edit_trip und SQLSTATE 42501; Korrektur auf gemeinsamer Supabase-Datenbank damit per Metadaten bestätigt, direkter Laufzeitnachweis noch offen. Weitere geprüfte Mitgliedschafts-/Schreib-RPCs enthalten Rollenprüfungen. Offline-Map-Wartungs- und Reservierungsfunktionen sowie Duplikat-Trigger nicht für authenticated/anon ausführbar. Einige ältere Funktionen haben unnötige anon-EXECUTE-Grants, blockieren aber nicht autorisierte Nutzer im Funktionscode; Triggerfunktionen nicht direkt als normale RPC nutzbar. get_trip_members liefert E-Mail an Reisemitglieder (Legacy-Verhalten, Datenschutzentscheidung). Direkte places-DELETE-Policy erlaubt Editoren einer beliebigen verknüpften Reise globales Löschen; Auswirkungen auf andere Reisen anhand FK-Definitionen prüfen. Vorbereitung gezielter Rollback-Nachtests: docs/sql/V3_RC_RLS_RUNTIME_TEST.sql (bestehende dedizierte Testreise und disposable Testort; reale registrierte Identitäten simuliert mit SET LOCAL ROLE und JWT-Claims, keine HTTP-Authentifizierung, keine Ausführung durch Assistenten). Keine weitere DB-Änderung, RC/Prod unverändert. Stable weiterhin nicht freigegeben.

## Freigabeentscheidung V3.0.0 (04.12.2026)

Nutzer erteilt ausdrückliche Stable-Freigabe nach 12/12 manuellen Checklisten (215/215) und 215/215 automatisierten RC-Testausführungen. Vollständiges SQL-Runtime-Testskript wurde wegen fehlendem eindeutig benannten RLS-Testort bei der Vorbereitung abgebrochen, nicht ausgeführt; auch verkürzte serverseitige Nachtests auf Nutzerwunsch nicht als Freigabevoraussetzung weiterverfolgt. Die RLS-Metadatenprüfung (PERMISSIVE plus RESTRICTIVE) und die korrigierte delete_place_from_trip-Funktionsdefinition sind bestätigt; die tatsächliche Ausführung unter authentifizierten Rollen, direkte reiseübergreifende places-DELETE-Referenzwirkungen, überflüssige anon-EXECUTE-Grants und QA-Lockfile bleiben dokumentierte technische Restpunkte. Keine Behauptung vollständiger Sicherheitsabnahme. Keine neue Schemaänderung. V2.8.3 bleibt unverändert. Letzte Produktivbeta gesichert unter backup/v3-production-beta-9.9.3-before-3.0.0 (f67313da3c1ba76916b9ad4bd00107abc7fe57cb). Stable-Commit 136e765c3e08b802d40f959be27d1fa50689e8ad basiert direkt auf dem abgenommenen RC.1; Versionsmetadaten, Versionshistorie und README angepasst, keine funktionale Änderung. Produktivpromotion nur nach erfolgreichem neuen Quality-/Browser-CI und Preview-Build. V3.1.0 gemäß separater Post-Stable-Roadmap.

## Stable-Promotion (04.12.2026)

Nutzer hat Produktivdeployment nach erfolgreichem CI ausdrücklich beauftragt. Stable-Commit 136e765c3e08b802d40f959be27d1fa50689e8ad: CI 47427287726 abgeschlossen, Quality und Desktop/Mobil-Browserregression erfolgreich; Cloudflare-Preview f7a2c427 erfolgreich. Backup-Branch vor Promotion auf f67313da verifiziert, Vergleich ahead 3/behind 0. Produktivbranch feature/v3-activities per Fast-Forward auf exakt geprüften Stable-Commit aktualisiert und anschließend verifiziert. Cloudflare-Produktivbuild a7a93ab2-7cb1-48d8-befe-b94b9782cd69 und neuer Push-CI 47428380808 gestartet; Live-Bereitstellung und PWA-Update noch nicht bestätigt. Keine weiteren Funktions- oder Datenbankänderungen; dokumentierte Sicherheitsrestpunkte unverändert.

## Stable-Produktivbuild bestätigt (04.12.2026)

Produktivbranch weiterhin 136e765c3e08b802d40f959be27d1fa50689e8ad. Push-CI 47428380808 abgeschlossen, success; Quality und Desktop/Mobil-Browserregression erfolgreich. Cloudflare-Check 145375121887 meldet Deploy successful für denselben Commit und das Produktivdeployment a7a93ab2-7cb1-48d8-befe-b94b9782cd69. Direkter Abruf von https://travel-planner-v3.pages.dev/version.json aus Assistenzumgebung nicht möglich; ausgelieferte Version auf Hauptdomain und installiertes PWA-Update noch durch Nutzer zu bestätigen. Technische Sicherheitsrestpunkte unverändert, V2 und vorherige Beta gesichert.
