-- Travel Planner: R01-D – Duplikatprüfung (V2 und V3, gemeinsame Datenbank)
-- Im Supabase SQL Editor als Datenbank-Administrator ausführen.
-- Bestehende Duplikate bleiben erhalten; keine Daten werden gelöscht.
-- Normale Supabase/PostgREST-Transaktionen verwenden READ COMMITTED.
begin;

create or replace function public.guard_duplicate_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $guard$
declare
  normalized_name text := pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(new.name, ''), '[[:space:]]+', ' ', 'g')));
  normalized_destination text := pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(new.destination, ''), '[[:space:]]+', ' ', 'g')));
  duplicate_id uuid;
  owner_name text;
begin
  -- Bearbeiten derselben Reise ohne Änderung der Identität zulassen,
  -- insbesondere bei bereits vorhandenen Altdubletten.
  if tg_op = 'UPDATE' then
    if normalized_name is not distinct from pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(old.name, ''), '[[:space:]]+', ' ', 'g')))
       and normalized_destination is not distinct from pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(old.destination, ''), '[[:space:]]+', ' ', 'g')))
       and new.start_date is not distinct from old.start_date
       and new.end_date is not distinct from old.end_date then
      return new;
    end if;
  end if;

  -- Gleiche normalisierte Identität serialisieren. Unter READ COMMITTED
  -- sieht die nachfolgende Abfrage den inzwischen abgeschlossenen Insert.
  -- Bei anderen Isolationsebenen lieber sicher ablehnen als ein Duplikat zulassen.
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode = '0A000', message = 'Reiseänderungen erfordern READ COMMITTED.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    pg_catalog.jsonb_build_array('travel-planner-trip-duplicate-v1', normalized_name, normalized_destination, new.start_date, new.end_date)::text, 0
  ));

  select t.id into duplicate_id
  from public.trips as t
  where t.id is distinct from new.id
    and pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(t.name, ''), '[[:space:]]+', ' ', 'g'))) = normalized_name
    and pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(t.destination, ''), '[[:space:]]+', ' ', 'g'))) = normalized_destination
    and t.start_date is not distinct from new.start_date
    and t.end_date is not distinct from new.end_date
  order by t.created_at nulls last, t.id
  limit 1;

  if not found then
    return new;
  end if;

  -- Nur den bestehenden Profil-Benutzernamen des Besitzers beim exakten
  -- Treffer offenlegen; keine E-Mail, UUID, Reisedetails oder Mitgliederliste.
  -- Bei älteren Reisen ist der ursprüngliche Ersteller nicht separat erfasst.
  if auth.uid() is not null then
    select nullif(pg_catalog.btrim(p.username), '') into owner_name
    from public.trip_members as m
    join public.profiles as p on p.id = m.user_id
    where m.trip_id = duplicate_id and m.role = 'owner'
      and p.username is not null
      and pg_catalog.strpos(p.username, '@') = 0
      and pg_catalog.btrim(p.username) <> ''
    order by m.created_at nulls last, m.user_id
    limit 1;
  end if;

  raise exception using
    errcode = '23505',
    message = 'Diese Reise existiert bereits. ' ||
      case when owner_name is null then 'Besitzername nicht verfügbar.'
           else 'Besitzer: ' || owner_name || '. Bitte wende dich an den Besitzer, wenn du teilnehmen möchtest.' end;
end;
$guard$;

revoke all on function public.guard_duplicate_trip() from public, anon, authenticated;

drop trigger if exists guard_duplicate_trip on public.trips;
create trigger guard_duplicate_trip
before insert or update of name, destination, start_date, end_date on public.trips
for each row execute function public.guard_duplicate_trip();

commit;

-- Kontrolle (soll genau eine Zeile mit enabled = O liefern):
select tgname, tgenabled as enabled
from pg_catalog.pg_trigger
where tgrelid = 'public.trips'::regclass
  and tgname = 'guard_duplicate_trip' and not tgisinternal;

-- Rollback, falls erforderlich (als Admin; keine Reisedaten werden geändert):
-- begin;
-- drop trigger if exists guard_duplicate_trip on public.trips;
-- drop function if exists public.guard_duplicate_trip();
-- commit;
