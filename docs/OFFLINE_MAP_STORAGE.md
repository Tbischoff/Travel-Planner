# Offline-Karten: OFF-01 bis OFF-05

Ausgangsbefund laut Nutzeranalyse: 151 Dateien, davon 36 ohne zugeordneten Job; 44 identische Budapest-Karten. Schätzung der Einsparung ~3,065 GB; keine Löschfreigabe. London enthält mehrere unterschiedliche Bereiche: niemals blind nur eine Datei pro Reise behalten.

## Beta 9.5 (Preview)
V3 prüft lokale Coverage-Metadaten, dann ausreichende fertige Serverkarten und laufende Aufträge derselben Reise. Unzureichende oder fehlende Metadaten lösen keine falsche Wiederverwendung aus. Vorhandenes lokales Paket bleibt bei Fehlern erhalten. Legacy-Pakete können einmal erneut aus dem Storage heruntergeladen werden. Kein automatischer Dateilöschvorgang. V2 und alte V3-Clients nutzen weiterhin die bestehende Edge Function.

## Server-Sperre: Integration erforderlich
Die bereitgestellte Edge Function prepare-offline-map ist nicht im Repository. Historisch wurde ein queued-Job angelegt und GitHub mit ref main dispatcht. Vor Änderung den tatsächlich deployten Quellcode sichern/prüfen. Die vorbereitete SQL-Datei ../supabase/offline-map-reservation.sql ist **nicht installiert** und muss gegen das echte Schema geprüft werden.
- JWT serverseitig verifizieren; actor ausschließlich aus getUser() bestimmen. Service-role RPC reserve_offline_map_job aufrufen, niemals actor aus Requestbody übernehmen.
- reuse_ready / reuse_active: unverändertes Antwortformat mit job_id, **kein** GitHub-Dispatch.
- busy: HTTP 409 mit verständlichem Hinweis; keinen unpassenden Job an ältere Clients zurückgeben.
- dispatch: nur für neu reservierten Job genau einmal Workflow starten. Bei sicher abgelehntem Dispatch Job als failed markieren; bei unklarer Netzantwort erst GitHub prüfen, nicht blind erneut dispatchen.
- Alle Clients einschließlich V2 sollen nach der serverseitigen Freigabe davon profitieren. Keine RLS-Lockerung. Jobstatus queued/processing älter als 60 min ist nur ein Kandidat für Prüfung, kein Beweis, dass kein Workflow mehr läuft.
- Workflow auf main prüfen: per-trip concurrency hat nur einen Pending-Slot, neuere Dispatches können wartende Runs ersetzen. Vor einer Löschung oder Wiederaufnahme tatsächlichen GitHub-Runzustand verifizieren. Kein Workflow wurde geändert.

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
