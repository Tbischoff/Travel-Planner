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
