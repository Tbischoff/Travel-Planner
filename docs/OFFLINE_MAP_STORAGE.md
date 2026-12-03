# Offline-Karten: OFF-01 bis OFF-05

Ausgangsbefund laut Nutzeranalyse: 151 Dateien, davon 36 ohne zugeordneten Job; 44 identische Budapest-Karten. Schätzung der Einsparung ~3,065 GB; keine Löschfreigabe. London enthält mehrere unterschiedliche Bereiche: niemals blind nur eine Datei pro Reise behalten.

## Beta 9.5 (Preview)
V3 prüft lokale Coverage-Metadaten, dann ausreichende fertige Serverkarten und laufende Aufträge derselben Reise. Unzureichende oder fehlende Metadaten lösen keine falsche Wiederverwendung aus. Vorhandenes lokales Paket bleibt bei Fehlern erhalten. Legacy-Pakete können einmal erneut aus dem Storage heruntergeladen werden. Kein automatischer Dateilöschvorgang. V2 und alte V3-Clients nutzen weiterhin die bestehende Edge Function.

## Server-Sperre: Implementierung zur Installation bereit

Originalfunktion vom Nutzer geprüft: jeder Aufruf insertierte einen neuen queued-Job und dispatchte main. V2 pollt anhand job_id, genau wie V3.
1. Aktuellen Edge-Code lokal sichern. SQL-Datei [offline-map-reservation.sql](../supabase/offline-map-reservation.sql) im SQL Editor ausführen (keine Storage-Löschung, keine Änderung bestehender Jobs).
2. Edge Function [prepare-offline-map/index.ts](../supabase/functions/prepare-offline-map/index.ts) vollständig ersetzen und deployen. Bestehende JWT-Einstellungen unverändert lassen. Vorhandene GitHub-Secrets und serverseitiges SUPABASE_SERVICE_ROLE_KEY verwenden; niemals Schlüssel in Client oder Chat kopieren.
3. RPC nur service_role. JWT und RLS-Reisezugriff vor Aufruf prüfen, Mitgliedschaft (owner/editor/viewer) zusätzlich in RPC. Bei wiederverwendetem Auftrag prüft der Edge-Code die Lesbarkeit unter bestehender RLS. Keine allgemeine RLS-Lockerung. Echte Policies für Job-Lesen und Storage-Download mit mehreren Konten prüfen; falls diese nur requested_by erlauben, keine neue Karte als Ersatz erzwingen.
4. reuse_ready / reuse_active: job_id wie bisher, kein Dispatch. busy / stale: 409, kein Dispatch. dispatch: nur für den neuen Job genau einmal Workflow starten. Bei eindeutiger Ablehnung queued auf failed setzen; bei unklarer Netzantwort/5xx nicht erneut dispatchen.
5. Alte queued/processing Jobs werden bewusst nicht automatisch als fehlgeschlagen markiert. Erst konkrete GitHub-Runs prüfen. Fertige ausreichend große Karten haben Vorrang. Falls kein passender Ready-Job existiert, blockiert ein alter offener Job weitere Erstellung, bis der Status geklärt ist.
6. Beide Versionen verwenden dieselbe Edge Function; Installation wirkt produktiv. Keine Frontend-Produktivfreigabe in diesem Schritt. GitHub-Workflow auf main ist unverändert. Separate Absicherung gegen manuell doppelt gestartete Workflow-Runs folgt vor der Bereinigung.

Installation der SQL-Funktion und Deployment der Edge Function durch Nutzer bestätigt. Cloudflare Preview Beta 9.5 (f42cfb3) laut Nutzerscreenshot erfolgreich; Produktiv-Frontend weiterhin Beta 9.4.1.

## Erster Live-Nachtest (03.12.2026)

Produktiv-Frontend Beta 9.4.1, Budapest, Vergleich der vom Nutzer übermittelten SQL-Auswertungen vor und nach der angeforderten wiederholten Offline-Aktualisierung:

| Reiseziel | Ready vorher | Ready nachher | MiB vorher/nachher |
|---|---:|---:|---:|
| Budapest | 44 | 44 | 621,68 |
| Durbach | 5 | 5 | 128,26 |
| Florenz | 2 | 2 | 7,64 |
| Frankfurt | 3 | 3 | 15,04 |
| Frankfurt am Main | 3 | 3 | 15,10 |
| London | 58 | 58 | 1.780,10 |
| Gesamt | 115 | 115 | 2.567,82 |

Auch failed (1) und queued (2) unverändert. Insgesamt 118 Jobs vor/nach. Keine zusätzlichen Aufträge oder Dateigrößen laut Jobinventar. OFF-01: Zählervergleich erfolgreich; vollständiger Download-/Offline-Funktionstest und tatsächliches Storage-Inventar sowie GitHub-Dispatch-Anzahl noch separat bestätigen. Keine Löschfreigabe. Weitere Tests: Beta 9.5, lokale Wiederverwendung, größere Abdeckung, zweites Gerät, parallele Anfragen und gezielte Prüfung der zwei London-Altjobs.

## Read-only Dry Run
Exportiere vollständige Inventare als CSV (SQL Editor; ausschließlich SELECT):
```sql
select id,trip_id,status,map_url,min_lon,min_lat,max_lon,max_lat,max_zoom,
       created_at,started_at,completed_at
from public.offline_map_jobs;
select name,metadata->>'size' as size_bytes,created_at,updated_at
from storage.objects where bucket_id='offline-maps';
```
Dateien lokal speichern als jobs.csv und objects.csv. Die Python-Standardbibliothek genügt:
```sh
python3 scripts/offline_map_audit.py --jobs jobs.csv --objects objects.csv > offline-map-review.json
```
Optional --protected protected.txt enthält weitere bekannte Referenzen (eine Objektadresse pro Zeile). KEEP = maximaler Bereich bzw. neueste gleichwertige Karte; HOLD = nicht sicher beurteilbar (auch kürzlich geänderte Dateien, erwartete Pfade von nicht fertigen Jobs, unbekannte Referenzen); REVIEW_DUPLICATE = alle bekannten Ready-Jobs durch eine beibehaltene Karte derselben Reise abgedeckt; REVIEW_ORPHAN = weder Job-URL noch erwarteter Job-Pfad. Keine Löschbefehle, keine Zugangsdaten, keine Netzwerkverbindung.

Vor späterer Löschung: vollständige aktuelle Referenzen und aktive Jobs prüfen, PMTiles-Integrität/Abdeckung der zu erhaltenden Dateien überprüfen, Bereinigung mit serverseitiger Reservierung koordinieren (keine laufenden Downloads/Builds). Jobreferenzen konsistent halten, erst dann freigegebene Schlüssel über Supabase Storage API löschen, nie DELETE auf storage.objects. Abgebrochene/fehlgeschlagene Löschungen protokollieren und wiederholbar machen. Verwaiste Dateien nicht allein aufgrund fehlender Jobs löschen.

## Nachtest
1. Gleiche Karte zweimal aktualisieren, kein neuer Job/Objekt.
2. Neuer Ort innerhalb bestehender erforderlicher Coverage, kein neuer Job.
3. Ort außerhalb der Coverage, neue Karte erforderlich; bei Fehler alte behalten.
4. Zweites Gerät ohne lokales Paket lädt fertige Karte.
5. Zwei Geräte gleichzeitig: serverseitig genau ein Dispatch (erst nach Integration).
6. Queued/processing Altjobs, fehlende Storage-Datei, niedrigere Zoomstufe und Netzabbruch prüfen.
7. Dry Run mit vollständigem Inventar prüfen; erst danach Storage-API-Bereinigung gesondert freigeben.

## Reset des Kartenbestands (03.12.2026)

Nutzer bestätigte Preview-Test Beta 9.5 einschließlich lokaler Wiederverwendung. Vollständiges Inventar: 151 Storage-Objekte, 118 Jobs (115 ready, 2 queued, 1 failed), 6 Reisen. Referenzsuche in zehn anderen public-Tabellen ohne Treffer. Nutzer bestätigte keine laufende Kartenerstellung und entschied sich für vollständige Neuerstellung statt selektiver Löschung. Bucket offline-maps durch Nutzer geleert, anschließend ausschließlich offline_map_jobs bereinigt. Kontrollabfrage: 0 Jobs, 0 Kartendateien, 6 Reisen. Nach angeforderter zweimaliger Offline-Aktualisierung Budapest auf Produktivversion Beta 9.4.1: genau 1 ready Job, 14,86 MB (dezimal). Neuerstellung und Job-Wiederverwendung erfolgreich laut Nutzerabfrage; tatsächliches neues Storage-Inventar separat kontrollieren. Weitere fünf Reisen noch nicht bestätigt. Kein automatischer Löschmechanismus installiert. Produktiv-Frontend nicht geändert. Größere Coverage, parallele Anfragen und dauerhafte Bereinigung bleiben offen.

## Beta 9.6 – staged maintenance (installation pending)

New SQL migration `supabase/offline-map-maintenance.sql` installs atomic queued-job claim and verified ready transition. Generator validates workflow inputs before any writes, records run ID, runs PMTiles verify and checks storage size. Repeated dispatch or late queued job cannot claim a non-queued row. Existing workflow on main remains unchanged until separately promoted; install SQL first and ensure all old runs are complete.

Maintenance is service-role only, daily (03:17 UTC) on default branch and read-only unless repository variable OFFLINE_MAP_CLEANUP_ENABLED=true. Manual dispatch defaults to dry run. Phase 1 retires only canonical older files fully covered by a newer verified same-trip map, or aged files from deleted trips, or failed jobs with unreferenced upload. Archived job metadata stays in the RLS-protected queue. Phase 2 waits 48h AFTER retirement and rechecks file metadata, all job references, active jobs and verified replacement before deleting via Storage API; records completion only if storage metadata is absent. Maximum 100 candidates / eligible pending per run; protected entries do not block later eligible entries. No direct SQL deletion from storage.objects. Deleting a trip is handled by daily maintenance after protection periods, not immediately. Old queued jobs expire after 24h only with guarded generator installed; processing jobs with a recorded run ID are reconciled only after the maintenance runner confirms the correct GitHub workflow is completed and SQL checks the 60-minute minimum age; legacy jobs without run IDs remain manual review. Never enable writes before actual SQL/worker/maintenance dry-run testing, review any new external references and ensure no old unguarded runs or other writers. Existing cards created before the verified generator are not accepted as replacements for automatic retirement until a newer verified map exists. All current local packages are untouched.

Deployment order: SQL migration, guarded generator on main, verify new test job including recorded run id and integrity timestamp, promote maintenance workflow/script to main with variable unset, run dry-run, only then explicitly enable scheduled writes. Revoke enable variable to stop automatic cleanup. No extra secret required. Python unit tests: python3 -m unittest discover -s scripts -p 'test_offline_map_maintenance.py'. Real Supabase and workflow dispatch must still be tested; preview CI alone is insufficient.

## Beta 9.6.1 – migration syntax and map coverage regression

User reported syntax error line 141 and coverage warning on London and Budapest. Corrected both malformed dollar-quoted function bodies (lines 141/146 and 162/169), standard PL/pgSQL END delimiters. Previous migration transaction failed; rerun complete corrected migration, then verify RPCs. V3 permits only negligible 1e-12 degree serialization differences, not materially smaller extents or lower zoom. When a returned ready job fails coverage, make at most one new atomic reservation; never force dispatch or accept inadequate coverage. Failed existing downloads fall back to authoritative server reservation (missing Storage object can be regenerated; accessible existing file is reused). Regression tests added. Exact live cause of coverage mismatch not confirmed until device retest. No main workflow promotion or cleanup activation in this patch.

### Manueller Nachtest Beta 9.6.1 (03.12.2026)

5/5 bestätigt: Budapest Offline-Vorbereitung, London Offline-Vorbereitung und erneute Aktualisierung, Kartenanzeige im Flugmodus bestanden. Budapest erneute Aktualisierung im ergänzenden Nachtest ebenfalls bestanden. Korrigierte SQL-Migration noch nicht ausdrücklich als erfolgreich bestätigt. Storage-Zähler nach Test noch offen; keine Aktivierung der automatischen Löschung oder Promotion des Generators.

## Aktivierung der täglichen Wartung (03.12.2026)

SQL-Migration durch Nutzer als ausgeführt bestätigt. Beta 9.6.1 manuelle Abnahme 5/5, CI 47202622762 erfolgreich. Generator auf main 75b01d6f: Live-Run 47203311494 erfolgreich (Koblenz ready, 3689382 Bytes, Integritätszeitstempel und Run-ID vorhanden). Wartung zunächst read-only auf main 587d582b; Run 47203708435 erfolgreich, 7/7 Unit-Tests, tatsächlicher Dry Run candidates=[], pending=[]. Nutzer hat anschließend explizit automatische Löschung beauftragt. Aktivierung auf main 3345ff5c: täglich 03:17 UTC, ausschließlich main, manuell standardmäßig dry-run, apply optional. Not-Aus: Repository-Variable OFFLINE_MAP_CLEANUP_DISABLED=true setzt auch geplante Läufe auf dry-run. Vorhandene SQL-Schutzfristen unverändert (Dateialter mindestens 48h, danach weitere 48h seit Vormerkung). Tatsächlicher Löschvorgang und nichtleere Kandidatenliste noch nicht live bestätigt; Koblenz-Löschung durch Nutzer nicht bestätigt. Keine Änderung an produktiven Frontends. Früher beschriebene OFFLINE_MAP_CLEANUP_ENABLED-Repository-Variable ist durch die explizite Freigabe auf main mit neuem Not-Aus ersetzt.
