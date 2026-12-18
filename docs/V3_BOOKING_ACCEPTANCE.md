# V3.3.0 – Buchungen und Dokumente: Abnahme

## Freigabereihenfolge

1. V3.2.3: Quality und Browser-Regression auf dem genauen Commit grün; bestehende Verbindungs-/Hotelzeitmigrationen prüfen. V3.1.6 bleibt bis zur freigegebenen Übernahme produktiv.
2. V3.3.0 im Entwicklungsbranch bereitstellen. Vor realer Nutzung im Supabase-Projekt die Migrationen `202612150001_trip_connections.sql`, `202612150002_hotel_stay_times.sql` und `202612180001_trip_bookings.sql` in dieser Reihenfolge prüfen/anwenden. Kein Service-Role-Key im Browser.
3. Reale Storage-/RLS-Abnahme, Backup und manuelle Smartphone-Prüfung. Bei nicht grünem CI oder fehlenden Berechtigungsprüfungen keine Produktivfreigabe. Die automatisierten Playwright-Tests verwenden ausschließlich simulierte Supabase- und Storage-Antworten.

## Funktionsumfang und Grenzen

- Mehr → Buchungen & Dokumente: Titel, Buchungsart, Datum, Anbieter, Buchungsnummer, HTTPS-Link, Notizen und optionale Zuordnung zum Ort, zur Aktivität oder Verbindung derselben Reise. Entfernte Ziele bleiben als nicht verfügbare Zuordnung erkennbar. Synchronisierung durch Neuöffnen oder Aktuellisieren, kein Live-Push.
- Mehrere PDF-/PNG-/JPEG-/WebP-Dateien pro Buchung; maximal 10 MiB je Datei. Die App prüft die Dateisignatur, Storage begrenzt MIME-Typ und Dateigröße. Keine öffentliche URL, keine automatische QR-Erkennung: QR-Bilder können zum Scannen angezeigt werden. PDFs werden heruntergeladen und im Geräteviewer geöffnet. Es gibt keinen Virenscanner; nur vertrauenswürdige Reiseunterlagen hochladen.
- Online-Dateien liegen im privaten Bucket `travel-booking-documents`; Zugriff anhand der Reise-Mitgliedschaft, Änderung/Löschung durch Owner/Editor. Datei-IDs bilden den Objektpfad. Die Migration verhindert das Entfernen von Datei-Metadaten bei noch existierendem Objekt. Zum Löschen einer Buchung/Reise mit Dateien diese zuerst entfernen.
- Offline-Kopien werden erst nach ausdrücklicher Bestätigung im Browser-IndexedDB gesichert, nach Benutzer/Reise getrennt. Offline können geänderte Mitgliedschaftsrechte nicht überprüft werden. Kein zusätzlicher Verschlüsselungsschlüssel; Geräte-/Browserschutz nutzen. Bei Abmeldung, Online-Abgleich der Reisemitgliedschaft bzw. bewusstem Entfernen werden Kopien bestmöglich gelöscht. Vom Nutzer separat heruntergeladene PDFs bleiben in seinem Downloadordner.
- Buchungen und Dokumente sind bewusst vom bisherigen JSON-Reisebackup ausgeschlossen. Der Export enthält weiterhin die bisherigen Planungsdaten. Kein automatischer Dateiexport und keine automatische Übernahme von E-Mails.

## V3.3.1 – Intelligente Zuordnung

Beim Anlegen werden Titel, Anbieter, optionales Datum und bewusst gewählte Buchungsart mit den vorhandenen Reiseelementen verglichen. Eindeutige Treffer werden vorausgewählt; bei Mehrdeutigkeit oder nur ähnlichen Namen werden Vorschläge angezeigt, ohne automatisch zuzuordnen. Manuelle Zuordnung (auch „Allgemein zur Reise“) und manuell gewählte Buchungsart bleiben bestehen. Beim Bearbeiten einer Buchung bleiben gespeicherte Werte erhalten; Automatik kann ausdrücklich wieder aktiviert werden. Keine zusätzliche Datenbankmigration, keine externe API.

## V3.3.2 – Verbindungsnamen und Alternativen

- Heathrow Express im Titel oder Anbieter wird mit gespeicherten Bahnverbindungen Heathrow/LHR ↔ Paddington verglichen. Eindeutiger Treffer am Buchungsdatum wird zugeordnet; mehrere mögliche Fahrten bleiben zur Auswahl.
- Eindeutige gespeicherte Verbindungsnamen werden unabhängig von einer numerischen Zug-/Flugnummer erkannt. Bei passender Buchungsart und exaktem Abfahrtsdatum werden auch Verbindungen ohne vollständige Ortsübereinstimmung vorgeschlagen, aber nicht automatisch ausgewählt. Keine Ermittlung neuer Verbindungen und keine externe API.
- Wenn keine passende Reiseverbindung vorhanden ist, erscheint ein Hinweis. Manuelle Auswahl bleibt unverändert. Browser-Test M10/M11 auf Desktop und Mobil.

## Manuelle Prüfschritte am echten Backend

- Nach Migration SQL-Editor: Tabellen `trip_bookings`, `trip_booking_files`, Bucket privat (`public=false`), Dateigrenze 10485760 und vier MIME-Typen. RLS an beiden Tabellen aktivieren/prüfen. Andere Storage-Policies dürfen den neuen Bucket nicht für Nichtmitglieder öffnen; die Migration ergänzt restriktive Regeln für authenticated/anon.
- Owner legt Buchung mit Ort, Aktivität oder Verbindung an; Editor kann ändern und Datei hochladen; Viewer kann Daten und Datei lesen, aber nicht anlegen, ändern oder löschen. Nichtmitglied und anonyme Sitzung dürfen weder Metadaten noch den exakten Objektpfad lesen. Keine Tests mit Service-Role-Key (umgeht RLS).
- Zuordnung zu einer anderen Reise per direktem REST-Aufruf ablehnen, verschobene Reise-ID ablehnen, direkte Dateimetadaten-Löschung bei vorhandener Datei ablehnen.
- Buchungsdetails speichern, neu öffnen. PDF und echtes QR-Bild hochladen, ansehen, herunterladen. Falscher MIME-Typ, leerer Upload, Datei über 10 MiB ablehnen. Buchung mit Dateien nicht löschen, Datei erst über Storage entfernen, anschließend Buchung löschen. Nach fehlgeschlagenem Upload Dokumentliste aktualisieren und ggf. verbliebenen Eintrag entfernen. Reise mit Dokumenten erst nach deren Entfernung löschen.
- QR-Bild explizit offline speichern; Flugmodus, App neu starten, Buchungen & Dokumente öffnen, QR anzeigen; ungespeicherte Datei nicht verfügbar. Lokale Kopie löschen; nur Online-Datei bleibt. Logout/anderes Konto/Reisewechsel kontrollieren; Offline-Datenentfernung leert gezielt auch lokale Dokumentkopien.
- Download- und Speichergrenzen am realen Android und Desktop prüfen; anschließender Online-Abgleich und externe Rolle prüfen. Keine echten personenbezogenen Dokumente für die Abnahme verwenden.

## Weitere Meilensteine

V3.4.0 Reisefinanzen; V3.5.0 erweiterte intelligente Reiseoptimierung. Vor London Stabilisierung statt ungetesteter neuer Features priorisieren.
