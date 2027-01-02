<script setup lang="ts">
const appVersion = import.meta.env.VITE_APP_VERSION
import { useRoute, useRouter } from 'vue-router'
const route = useRoute()
const router = useRouter()
const history = [
  { title: 'v3.3.9 · Januar 2027', changes: ['Eine gemeinsame GPS-Standortverfolgung für die normale Karte, Routenvorschau und Navigation. Der Standortmarker und die Entfernungen aktualisieren sich bei neuen GPS-Daten. Standortalter und Genauigkeit werden angezeigt; im Hintergrund wird die Überwachung ausgesetzt und beim Öffnen neu gestartet. Routenvorschauen und Abreiseprognosen bleiben unabhängig von laufenden GPS-Daten, neue Routen werden nur bei Bedarf berechnet.'] },
  { title: 'v3.3.8 · Januar 2027', changes: ['Routenvorschau zeichnet den tatsächlichen Routenverlauf auch bei ÖPNV und Kombi direkt ein. Die Karte wird unterhalb des kompakteren Vorschaufensters auf die gesamte Strecke zentriert; beim Ein- und Ausklappen der Wegbeschreibung passt sich die Kartenzentrierung an. Route zentrieren stellt die Übersicht wieder her.'] },
  { title: 'v3.3.7 · Januar 2027', changes: ['Routenvorschau vom einmalig ermittelten aktuellen Standort zu einem gespeicherten Ort oder Google-Kartenort (auch ungeplant oder schon besucht), mit Kartenroute, Wegbeschreibung, Entfernung und Wegzeit. Fuß, ÖPNV, Kombi und Auto. Erst der separate Button Navigation starten aktiviert GPS-Tracking und Live-Wegweisung. Die Tagesroute bleibt während Vorschau und Navigation ausgeblendet und wird beim Schließen wiederhergestellt, sofern sie vorher angezeigt war. Neue Routen benötigen Internet; keine Datenbankmigration.'] },
  { title: 'v3.3.6 · Januar 2027', changes: ['Aktivitäten unabhängig von der Uhrzeit als abgeschlossen markieren und wieder öffnen (Heute, Plan, Kartenpopup und Navigation). Der Buchungsstatus und geplante Zeiten bleiben erhalten. Abgeschlossene Aktivitäten zählen zum Fortschritt und werden bei der verbleibenden Tagesroute und Navigation übersprungen. Synchronisierung über additive Supabase-Migration; zum Speichern ist Internet erforderlich.'] },
  { title: 'v3.3.5 · Januar 2027', changes: ['In meiner Nähe: kompakte Vorschau mit maximal fünf nach Entfernung sortierten Orten, separater Trefferliste und Kartenansicht. Umkreis wählbar zwischen 500 m, 1 km (Standard), 2 km, 5 km und 10 km. Tagesplanung und gespeicherte Orte bleiben unverändert. Keine Datenbankmigration.'] },
  { title: 'v3.3.4 · Januar 2027', changes: ['Standort-Taste schließt offene Orts-, Aktivitäts- und Google-Maps-Infofenster sofort, auch während laufender Standortabfrage und beim Wechsel zur Positionsansicht der Navigation. Ausstehende Kartenfokussierungen werden verworfen. Route und Reiseplanung bleiben erhalten. Keine Datenbankmigration.'] },
  { title: 'v3.3.3 · Dezember 2026', changes: ['An- und Abreise: automatische, verkehrsmittelbezogene Ortsvorschläge für Abfahrts- und Ankunftsfelder über die bestehende Google-Places-Suche. Freitext bleibt möglich, Abfragen erst ab drei Zeichen mit Verzögerung. Bei bestätigten Orten in unterstützten Regionen wird die zum Datum und zur Uhrzeit passende GMT-Abweichung zur Übernahme angeboten. Keine automatische Fahrplanabfrage oder Datenbankmigration.'] },
  { title: 'v3.3.2 · Dezember 2026', changes: ['Buchungszuordnung verbessert: gespeicherte Verbindungsnamen und Heathrow Express zwischen Heathrow/LHR und Paddington werden erkannt. Passende Verbindungen am gewählten Datum und derselben Buchungsart werden auch ohne vollständigen Streckennamen vorgeschlagen; reine Datum-/Typ-Treffer bleiben bewusst manuell. Sichtbarer Hinweis bei fehlendem Treffer und zugängliche Formularfelder. Keine Datenbankmigration.'] },
  { title: 'v3.3.1 · Dezember 2026', changes: ['Intelligente Buchungszuordnung: lokale Vorschläge anhand von Titel, Anbieter, Datum, Buchungsart und gespeicherten Orts-/Aktivitätsnamen bzw. Verbindungsnummern und Strecken. Eindeutige Treffer werden mit passender Buchungsart vorausgewählt, mehrere plausible Treffer bleiben zur Auswahl. Manuelle Auswahl und bereits gespeicherte Zuordnungen haben Vorrang. Keine zusätzliche Datenbankmigration oder externe API.'] },
  { title: 'v3.3.0 · Dezember 2026', changes: ['Buchungen und Dokumente unter Mehr: Buchungsnummern, Datum, Anbieter, Ticket-Links, Zuordnung zu Ort, Aktivität oder Verbindung; mehrere private PDF-/Bilddateien je Buchung, QR-Bildanzeige und ausdrücklich gespeicherte Offline-Dateien. Rollenprüfung, maximal 10 MB pro Datei, lokale Kopien nicht zusätzlich verschlüsselt, kein JSON-Backup dieser Dokumente. Neue Supabase-Migration erforderlich; echte Storage-/RLS-Abnahme vor Freigabe.'] },
  { title: 'v3.2.3 · Dezember 2026', changes: ['Manuelle Zeiteingabe in Ort und Aktivitätsbeginn: kurze Stundenangaben und kompakte Uhrzeiten werden beim Verlassen des Feldes oder mit Enter in HH:MM umgewandelt; ungültige Zeiten erhalten eine sichtbare Fehlermeldung und überschreiben keine gespeicherten Werte. Native Uhrzeitauswahl bleibt erhalten. Keine Datenbankmigration.'] },
  { title: 'v3.2.2 · Dezember 2026', changes: ['Öffnungszeiten-Plan B in Heute und Plan: kürzere Besuche bei mindestens 20 Minuten verbleibender Öffnungszeit, andere freie Zeitfenster und nahe noch unverplante Alternativen derselben Kategorie mit bekannten passenden Öffnungszeiten. Keine automatische Umplanung; Wege und Verbindungen separat prüfen. Keine Datenbankmigration.'] },
  { title: 'v3.2.1 · Dezember 2026', changes: ['Wetter-Plan B in Heute und Plan: stündliche Niederschlagsprognose für geplante potenziell wetterabhängige Stopps; nahe noch unverplante Alternativen aus der eigenen Ortsliste mit passenden bekannten Öffnungszeiten. Vorschläge ohne automatische Umplanung, Hinweise auf geschätzten Wetterschutz und noch ungeprüfte Anfahrt. Gespeicherte Prognosen höchstens 24 Stunden alt. Keine Datenbankmigration.'] },
  { title: 'v3.2.0 · Dezember 2026', changes: ['Intelligente Tagesoptimierung – Plan B in Heute und Plan: konkrete Vorschläge bei berechneten Zeitkonflikten, schnelleres geprüftes Verkehrsmittel oder kürzerer flexibler Besuch mit mindestens 20 Minuten Aufenthalt. Vorher-/Nachher-Puffer und bewusste Übernahme; gebuchte Aktivitäten, besuchte Orte und unbekannte Wegzeiten bleiben unangetastet. Keine Datenbankmigration.'] },
  { title: 'v3.1.11 · Dezember 2026', changes: ['Abreiseprognose vereinfacht: Startpunkt, automatischer Abfahrtsort, Verkehrsmittel und Abfahrt berechnen. Eindeutige Suchergebnisse werden direkt verwendet; Auswahl nur bei Mehrdeutigkeit. Zeitpuffer, manuelle Wegzeit, Abfahrtsort-Korrektur und optionale Anschlussberechnung in erweiterten Einstellungen. Standardpuffer nach Verbindungsart ohne zusätzliche Reserve. Keine Datenbankmigration.'] },
  { title: 'v3.1.10 · Dezember 2026', changes: ['Abreiseprognose: verkehrsmittelbezogene Suche nach konkreten Bahnhöfen, Flughäfen, Haltestellen und Fährterminals; Ortsauswahl direkt in der App. Nahe vorherige Verbindungen als vorgeschlagener Start mit Anschluss-Puffer und Konflikthinweisen; manuell überschreibbar. Keine zusätzliche Datenbankmigration.'] },
  { title: 'v3.1.9 · Dezember 2026', changes: ['Abreiseprognose: Startpunkt auf Feste Adresse und Aktueller Standort vereinfacht. Adresse einer eindeutigen passenden Unterkunft vorausgefüllt; Check-out-Hinweis bleibt bei passender Adresse erhalten. Standort kann auf Wunsch aktualisiert werden. Keine zusätzliche Datenbankmigration.'] },
  { title: 'v3.1.8 · Dezember 2026', changes: ['Abreiseprognose auch für die Anreise, einschließlich Ankunft am Folgetag. Eigene Startadresse (z. B. Wohnadresse) ohne Speicherung als Reiseort; bei Adresssuche Start und Ziel vor Routenberechnung bestätigen. Verbesserte Feldbeschriftungen und Browser-Tests. Keine zusätzliche Datenbankmigration.'] },
  { title: 'v3.1.7 · Dezember 2026', changes: ['Optionale lokale Check-in- und Check-out-Uhrzeiten pro Unterkunft und Reise, Anzeige am Aufenthalts- bzw. Abreisetag; neue Supabase-Migration erforderlich. Abreiseprognose in Plan und Heute mit einstellbaren Puffern, Anfahrtsberechnung oder manueller Wegzeit, GMT-korrekter Aufbruchzeit, Check-out-Hinweisen und möglichen Konflikten im Tagesplan. Routen und Puffer sind Planungsschätzungen.'] },
  { title: 'v3.1.6 · Dezember 2026', changes: ['Unterkunftsmanagement unter Mehr: chronologische Aufenthalte mit Check-in, Check-out und Anzahl der Nächte; Übersicht fehlender und überlappender Übernachtungen, direkte Zeitraum-Bearbeitung und bestätigtes Löschen. Hinweise auf Check-in und Check-out in Heute. Bestehende Kartenmarker, Navigation, Synchronisierung und Offline-Daten bleiben erhalten; keine Datenbankmigration.'] },
  { title: 'v3.1.5 · Dezember 2026', changes: ['An- und Abreise: verkehrsmittelabhängige Beschriftungen (Abflug, Terminal/Gate, Gleis, Anleger usw.), GMT-Abweichungen mit bekannten Beispielstädten passend zum jeweiligen Datum, Hilfe zur Sommerzeit und kompakte Auswahl gebräuchlicher Offsets. Bearbeitung direkt in der ausgewählten Verbindungskarte. Keine Datenbankmigration.'] },
  { title: 'v3.1.4 · Dezember 2026', changes: ['An- und Abreise unter Mehr: mehrere Flüge, Züge, Busse, Fähren, Autofahrten und Transfers verwalten; lokale Abfahrts- und Ankunftszeiten mit UTC-Abweichung, Buchungsinformationen, Tagesübersicht, Synchronisierung und Offline-Lesezugriff. Neue Reiseverbindungen in JSON-Backups enthalten. Supabase-Migration erforderlich.'] },
  { title: 'v3.1.3 · Dezember 2026', changes: ['Werkzeuge durch Mehr ersetzt: vier Hauptreiter bleiben erhalten, separate Unterbereiche für Reisedaten, bestehende Unterkünfte, Live-Fahrplan, Offline-Vorbereitung, Datensicherung und App-Verwaltung. Geplante Reisefunktionen gekennzeichnet; Rückkehr aus Versionsinformationen direkt zur App-Verwaltung. Keine Datenbankmigration.'] },
  { title: 'v3.1.2 · Dezember 2026', changes: ['Parkplätze direkt unter Heute löschen; lokale Parkdaten werden bereinigt. GPS-Adresse mit Straßenname und Hausnummer, optional bestätigter öffentlicher Parkplatzname aus Google Maps; ursprüngliche GPS-Koordinaten bleiben erhalten.'] },
  { title: 'v3.1.1 · Dezember 2026', changes: ['Parkplatz: direkte Rücknavigation, Parkbeginn, optionale Parkdauer, Gebühren mit Währung, Ablaufhinweis in der geöffneten App und Parkvorgang beenden. Parkdaten lokal je Benutzer und Reise; Parkplatzposition wie bisher synchronisiert.'] },
  { title: 'v3.1.0 · Dezember 2026', changes: ['Parkplatz am aktuellen GPS-Standort speichern, als zusätzlichen Reisetagesstopp verwalten und als separaten P-Marker online/offline anzeigen; neue Speicherung online.', 'In meiner Nähe dauerhaft in Heute: alle gespeicherten Orte im Umkreis von 5 km unabhängig von Tagesplanung, Kategorie oder Besuchsstatus, nach Entfernung sortiert; Standort aktualisieren und Ort auf Karte öffnen.'] },
  { title: 'v3.0.0 · Dezember 2026', changes: ['Erste Stable-Freigabe nach bestandener manueller und automatisierter RC-Abnahme. Funktionsumfang von RC.1 unverändert; serverseitige Löschberechtigung separat korrigiert.'] },
  { title: 'v3.0.0-rc.1 · Dezember 2026', changes: ['Release Candidate zur abschließenden Geräte- und Datenbankabnahme. Funktionsumfang der Beta 9.9.3 unverändert; keine neuen Funktionen.'] },
  { title: 'v3.0.0-beta.9.9.3 · Dezember 2026', changes: ['V2-Funktionsabgleich: Öffnungszeitwarnungen im Tagesplan, Heute und Reiseübersicht, Ortszeit des Reiseziels für Handlungsempfehlungen.'] },
  { title: 'v3.0.0-beta.9.9.2 · Dezember 2026', changes: ['V2-Funktionsabgleich: Unterkunft in Heute mit direkter Einziel-Navigation und Sitzungswiederherstellung; aktuelle Wetterwerte am Reiseziel und Morgen-/Mittag-/Abendprognose.'] },
  { title: 'v3.0.0-beta.9.9.1 · Dezember 2026', changes: ['V2-Funktionsabgleich: Offline-Wetter mit Zeitstand, reiseweite Statusübersicht, gezieltes Entfernen vorbereiteter Offline-Daten und manuelle Reaktivierung.'] },
  { title: 'v3.0.0-beta.9.9.0 · Dezember 2026', changes: ['Betrachter: Schreibaktionen in Ortsverwaltung, Tagesplanung und Besuchsstatus werden in der Oberfläche unterbunden. Browserprüfungen für Backup, lokale Reisedaten und veraltete Offline-Routen erweitert.'] },
  { title: 'v3.0.0-beta.9.8.0 · Dezember 2026', changes: ['Hinweis zur gespeicherten Navigation liegt auch auf Mobilgeräten oberhalb der Karte; Wiederaufnahme öffnet die Navigation ohne überlagernde Ortsliste. Browserregression für Heute, Verkehrsmittel, Navigation und Tagesprognose erweitert.'] },
  { title: 'v3.0.0-beta.9.7.0 · Dezember 2026', changes: ['Ortsliste schließt nach dem Hinzufügen eines Ortes, damit das Popup mobil bedienbar bleibt. Bestehende Google-Treffpunkte von Aktivitäten bleiben beim Bearbeiten erhalten. Automatisierte Browserregression für Reiseplanung erweitert.'] },
  { title: 'v3.0.0-beta.9.6.6 · Dezember 2026', changes: ['Navigation nach Neustart wiederherstellen: Ziel-ID, Reisetag, Verkehrsmittel und Zustand lokal gespeichert; bewusst fortsetzen oder pausiert öffnen. Keine alten GPS- oder Live-Daten.'] },
  { title: 'v3.0.0-beta.9.6.5 · Dezember 2026', changes: ['Screen Wake Lock während aktiver Navigation, automatische Freigabe bei Pause, Ende und Hintergrund; erneute Anforderung beim Fortsetzen und Rückkehr.'] },
  { title: 'v3.0.0-beta.9.6.4 · Dezember 2026', changes: ['Heute: freie Zeit vor dem nächsten festen Termin, passende Zwischenstopps mit geschätztem Hin- und Weiterweg, Öffnungszeiten und Sicherheitsreserve. Keine Empfehlungen bei nicht abschätzbarer Route.'] },
  { title: 'v3.0.0-beta.9.6.3 · Dezember 2026', changes: ['Verkehrsmittel je Stopp: korrekte Orts-ID beim Speichern und Laden, Bereinigung veralteter lokaler Zuordnungen nach erfolgreichem Serverabruf.'] },
  { title: 'v3.0.0-beta.9.6.2 · Dezember 2026', changes: ['Ortsstammdaten geräteübergreifend aktualisieren: Name, Kategorie, Notiz und Koordinaten; laufende Bearbeitungen schützen und nach Wiederverbindung synchronisieren. Realtime-Publikation separat in Supabase prüfen.'] },
  { title: 'v3.0.0-beta.9.6.1 · Dezember 2026', changes: ['Offline-Karten: Rundungsabweichungen an Kartengrenzen tolerieren, unpassenden Kartenauftrag einmal serverseitig neu prüfen und fehlende Storage-Dateien nicht dauerhaft blockieren. SQL-Wartungsmigration korrigiert.'] },
  { title: 'v3.0.0-beta.9.6 · Dezember 2026', changes: ['Serverseitige Kartenwartung vorbereitet: geschützter Generator, gestufte Bereinigung, Schutzfrist und Ablauf alter wartender Aufträge. Aktivierung nach separater Datenbank- und Workflow-Abnahme.'] },
  { title: 'v3.0.0-beta.9.5 · Dezember 2026', changes: ['Offline-Karten: vorhandene lokale Karte, passende Serverkarte und laufenden Auftrag vor Neuerstellung prüfen; Kartengrenzen und Zoom lokal zusammen mit dem Paket speichern. Bereinigung bleibt separat und zunächst schreibgeschützt.'] },
  { title: 'v3.0.0-beta.9.4.3 · Dezember 2026', changes: ['Geräteübergreifende Synchronisierung gleicht jetzt auch Kartenmarker ab: neue, gelöschte und verschobene Orte; unveränderte Marker bleiben erhalten.', 'Regressionstests für Markerabgleich ergänzt.'] },
  { title: 'v3.0.0-beta.9.4.2 · Dezember 2026', changes: ['Individuelle Verkehrsmittelwahl: veraltete Strecken sofort verwerfen; nur passende Routenergebnisse wiederverwenden. Speicherstatus und Fehler direkt am Auswahlfeld; Regressionstest ergänzt.'] },
  { title: 'v3.0.0-beta.9.4.1 · Dezember 2026', changes: ['Reise-Speicherfehler direkt im Dialog; SQL-Migration zur kontenübergreifenden Duplikatprüfung vorbereitet (separat in Supabase auszuführen).', 'Regressionstest für Streckenabschnitte vom realen Supabase-Client entkoppelt.'] },
  { title: 'v3.0.0-beta.9.4 · Dezember 2026', changes: ['Regressionstests für Login-Schutz, Rollen, Routenanzeige online/offline und Verkehrsdaten-API ergänzt; vollständige manuelle Abnahmecheckliste dokumentiert.'] },
  { title: 'v3.0.0-beta.9.3.1 · Dezember 2026', changes: ['Build-Korrektur: Passwort-Zurücksetzen-Ansicht korrekt per Lazy Loading eingebunden.'] },
  { title: 'v3.0.0-beta.9.3 · Dezember 2026', changes: ['Gemeinsamer begrenzter Routencache, weniger doppelte TfL-Stammdatenabfragen und bedarfsgerecht geladene Ansichten. Live-Abfahrten und GPS-Navigation bleiben direkt.'] },
  { title: 'v3.0.0-beta.9.2.1 · Dezember 2026', changes: ['Build-Korrektur: eindeutiger Variablenname für das bisherige Offline-Routenpaket.'] },
  { title: 'v3.0.0-beta.9.2 · Dezember 2026', changes: ['Offline-Routen je Verkehrsart getrennt gespeichert und auf Vollständigkeit geprüft; sichere Zuordnung zu Stopppaaren, verbesserte Wiederverbindung und Download-Sicherheit.'] },
  { title: 'v3.0.0-beta.9.1 · Dezember 2026', changes: ['Vue-Templates mit ESLint formatiert; überflüssigen Template-Container entfernt. Keine neuen Funktionen.'] },
  { title: 'v3.0.0-beta.9 · Dezember 2026', changes: ['Qualitätssicherung: Worker-Umgebungen korrekt konfiguriert, API- und Offline-Kartentypen präzisiert, leere Fehlerbehandlungen dokumentiert.'] },
  { title: 'v3.0.0-beta.8.6.13 · Dezember 2026', changes: ['Build-Korrektur: reaktiver Drag-and-drop-Status für die integrierten ÖPNV-Streckendetails.'] },
  { title: 'v3.0.0-beta.8.6.12 · Dezember 2026', changes: ['ÖPNV- und Live-Details direkt an den Strecken in Plan und Heute, einschließlich besonderer Start- und Zielabschnitte.', 'Tagesprognose auf Zeitinformationen fokussiert; technische Live-Diagnose aus Oberfläche entfernt.', 'Einheitlicher sichtbarer App-Titel Travel Planner.'] },
  { title: 'v3.0.0-beta.8.6.11 · Dezember 2026', changes: ['Kompaktere TfL-Live-Beschriftung; Reisetag-Hinweis nur in der Vorschau; Aktualisierungszeit mit Londoner Ortszeit.', 'Produktivfreigabe des getesteten ÖPNV-Funktionsstands.'] },
  { title: 'v3.0.0-beta.8.6.10 · Dezember 2026', changes: ['TfL-Live-Aktivierung bleibt bei Routen-Neuberechnung und erneutem Öffnen desselben Reiseabschnitts im laufenden App-Speicher erhalten.', 'Abgelaufene Prognosen werden als veraltet gekennzeichnet; automatische Wiederholung bei fehlenden gültigen Daten.'] },
  { title: 'v3.0.0-beta.8.6.9 · Dezember 2026', changes: ['Kompakte Live-Prognosen mit hervorgehobener nächster Verbindung und Diagnose am Ende.', 'TfL automatisch alle 30 Sekunden nach manueller Aktivierung bei geöffneten Details; abgelaufene Prognosen ausblenden.', 'Alternative U-Bahn-Linien nur bei bestätigtem Streckenverlauf und gemeinsamem Ein- und Ausstieg.'] },
  { title: 'v3.0.0-beta.8.6.8 · Dezember 2026', changes: ['TfL: Streckenverlauf und Ausstieg prüfen; alternative Endstationen bei geeigneten Zügen berücksichtigen.', 'Countdown, Richtung, Bahnsteig bzw. Haltestelle und Ortszeit London; Diagnose standardmäßig geschlossen bei Erfolg.', 'Nahe Orte auf 5 km begrenzt und bei Reisevorschau ausgeblendet.'] },
  { title: 'v3.0.0-beta.8.6.7 · Dezember 2026', changes: ['ÖPNV-Details unabhängig von der Kartenroute; passende gespeicherte Linieninformationen auch offline; gezielte Neuberechnung fehlender Verbindungsdetails.'] },
  { title: 'v3.0.0-beta.8.6.6 · Dezember 2026', changes: ['TfL-Linienhaltestellen als primäre Quelle, lokale Entfernungsprüfung und verbesserte Zuordnungsdiagnose.'] },
  { title: 'v3.0.0-beta.8.6.5 · Dezember 2026', changes: ['TfL-Umkreissuche anhand der Google-Haltestellenposition; Diagnose der Zuordnung und kurzzeitiger Stationscache.'] },
  { title: 'v3.0.0-beta.8.6.4 · Dezember 2026', changes: ['TfL-Stationsnamen und Haltestellenbuchstaben auflösen; HTTP-Fehler verständlicher anzeigen.'] },
  { title: 'v3.0.0-beta.8.6.3 · Dezember 2026', changes: ['Live-Daten auch unter Heute; manuelle Anbieterauswahl bei unbekanntem Reiseland; kommende Navigationsabschnitte.'] },
  { title: 'v3.0.0-beta.8.6.2 · Dezember 2026', changes: ['Manuell abrufbare Echtzeitinformationen zu ÖPNV-Verbindungen in Heute und Navigation (Preview).'] },
  { title: 'v3.0.0-beta.8.5 · Dezember 2026', changes: ['Live-Fahrplan für DB und TfL unter Werkzeuge (Testversion).'] },
  { title: 'v3.0.0-beta.7.4 · Dezember 2026', changes: ['Google-Kartenorte direkt zur Reise hinzufügen; Ortsdaten übernehmen und vorhandene Orte öffnen.'] },
  { title: 'v3.0.0-beta.7.3 · Dezember 2026', changes: ['Stabilitätskorrektur: getesteten Funktionsstand von Beta 7 wiederhergestellt.'] },
  { title: 'v3.0.0-beta.7 · Dezember 2026', changes: ['Unterkünfte als permanente separate Kartenmarker; Filter für unbesuchte Orte und lokale Tipps.', 'Offline-Marker folgen Tages- und Ortsfiltern; besuchte Orte werden visuell unterschieden.'] },
  { title: 'v3.0.0-beta.6.3 · Dezember 2026', changes: ['Kombi als Standard für Tagesrouten; Heute übernimmt die Verkehrsmittelauswahl aus Plan. Individuelle Abschnittsvorgaben bleiben vorrangig.'] },
  { title: 'v3.0.0-beta.6.2 · Dezember 2026', changes: ['Tagesroute direkt im Heute-Tab ein- und ausblenden.'] },
  { title: 'v3.0.0-beta.6.1 · Dezember 2026', changes: ['Initialisierungsreihenfolge des aktiven Tabs korrigiert, damit der Routen-Watcher beim Build korrekt typisiert wird.'] },
  { title: 'v3.0.0-beta.6 · Dezember 2026', changes: ['Heute-Route berücksichtigt verbleibende Orte; Plan bleibt vollständig.', 'Offline-Anzeige vorhandener Teilstrecken ohne Überschreiben des vollständigen Pakets.'] },
  { title: 'v3.0.0-beta.5.1 · Dezember 2026', changes: ['Offline-Vorbereitung bekannter Strecken auch bei dynamischem Start-/Zielpunkt; separater Teilstatus und Hinweis.'] },
  { title: 'v3.0.0-beta.5 · Dezember 2026', changes: ['Lokale Speicherung der Start-/Zieloptionen je Reisetag.', 'Offline-Routen mit festen Start- und Zielorten; dynamischer Standort benötigt Online-Routing.', 'Erweiterte Streckenmetriken und Aktualisierung der Offline-Routensignatur.'] },
  { title: 'v3.0.0-beta.4 · Dezember 2026', changes: ['Individuelle Start- und Zielorte je Reisetag mit Supabase-Speicherung und Online-Routing.'] },
  { title: 'v3.0.0-beta.3 · Dezember 2026', changes: ['Ein gemeinsamer Button für Update-Suche und Installation mit statusabhängiger Beschriftung.'] },
  { title: 'v3.0.0-beta.2 · Dezember 2026', changes: ['Automatische Update-Prüfung beim Öffnen einer Reise.', 'Anzeige der verfügbaren Version und robustere Aktivierung.', 'Bereinigung alter App-Shell-Caches; Offline-Reisedaten bleiben unberührt.', 'Erweiterte PWA-Icons.'] },
  { title: 'v3.0.0-beta.1 · Dezember 2026', changes: ['Installierbare PWA mit Graphite-Kompass.', 'Service Worker und integrierte App-Updates.', 'Zentrale Versionsnummer aus package.json.'] },
  { title: 'v3.0.0-dev · Dezember 2026', changes: ['Werkzeuge neu gestaltet; Versionsinformationen innerhalb der App.', 'Manuelle Suche nach neuen Builds.', 'Reisewechsel während der Offline-Vorbereitung; gespeicherte Daten bleiben erhalten.', 'Reiseübersicht mit Filtern und lokalem Offline-Status.'] },
  { title: 'v3.0.0-dev · November 2026', changes: ['Kartenansicht und Filtermenü überarbeitet.', 'Heute-Ansicht mit Wetter, Handlungsempfehlungen und direkter Navigation.', 'Tagesrouten zwischen Stopps, Zeitprognose und Konflikthinweise.', 'Offline-Karten und vorbereitete Tagesrouten.'] },
  { title: 'v3.0.0-dev · Oktober 2026', changes: ['Migration der Orte und Aktivitäten in die neue Vue-Oberfläche.', 'Tagesplanung per Drag & Drop und automatische Speicherung.', 'Reisebezogene Synchronisierung und Navigation.'] },
  { title: 'v2.8.3 · Dezember 2026 (v2)', changes: ['Kategoriefilter berücksichtigt Unterkünfte in der Ortsliste; Unterkunft bleibt Kartenbezugspunkt.'] },
  { title: 'v2.8.2 · November 2026 (v2)', changes: ['Vorgängerstand der v2-Produktivversion.'] },
  { title: 'v2.0.1 (v2)', changes: ['Admin-Benutzerverwaltung nur für Administratoren sichtbar.', 'Mitglieder anhand des Benutzernamens auswählen.'] },
  { title: 'v2.0.0 (v2)', changes: ['Mehrere Reisen, Reiseauswahl und Mitgliederrollen.', 'Reisebezogene Orte, Aktivitäten, Unterkünfte, Tagesplanung und Offline-Daten.', 'Benutzerkonten und überarbeiteter Update-Workflow.'] }
]
function goBack() { void router.push(route.query.from === 'trip' ? { path: '/trip', query: { tab: 'more', section: 'settings' } } : '/trips') }
</script>
<template>
  <main class="versions-page">
    <button
      class="back"
      type="button"
      @click="goBack"
    >
      ← Zurück
    </button>
    <h1>Versionsinformationen</h1>
    <p>Aktuell geladene Version: <strong>v{{ appVersion }}</strong></p>
    <p class="note">
      Entwicklungshistorie · bisher dokumentierte Meilensteine
    </p>
    <section
      v-for="entry in history"
      :key="entry.title"
    >
      <h2>{{ entry.title }}</h2><ul>
        <li
          v-for="change in entry.changes"
          :key="change"
        >
          {{ change }}
        </li>
      </ul>
    </section>
  </main>
</template>
<style scoped>
.versions-page{max-width:760px;margin:0 auto;padding:24px 16px 48px;color:#243b37}.versions-page h1{font-size:26px;margin:18px 0 8px}.versions-page h2{font-size:17px;margin:0 0 10px}.versions-page section{border:1px solid #d9e4e0;background:white;border-radius:12px;padding:16px;margin:12px 0}.versions-page ul{padding-left:20px;margin:0;line-height:1.55}.versions-page li+li{margin-top:5px}.note{color:#65736e;font-size:13px}.back{font:inherit;border:1px solid #d9e4e0;background:white;color:#2f625d;border-radius:8px;padding:10px 14px;cursor:pointer}
</style>
