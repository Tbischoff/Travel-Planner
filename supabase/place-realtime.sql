-- Beta 9.6.2: notify authorized subscribers about changes to shared place metadata.
-- No data changes; do not broaden SELECT grants or RLS policies.
begin;
do $migration$
begin
  if not exists (
    select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='places' and c.relrowsecurity
  ) then
    raise exception 'RLS must be enabled on public.places before enabling Realtime';
  end if;
  if not exists (select 1 from pg_catalog.pg_publication where pubname='supabase_realtime') then
    raise exception 'Publication supabase_realtime does not exist';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='places'
  ) then
    alter publication supabase_realtime add table public.places;
  end if;
end;
$migration$;
commit;

select schemaname,tablename from pg_catalog.pg_publication_tables
where pubname='supabase_realtime' and schemaname='public'
  and tablename in ('places','trip_places','trip_activities','trip_try_items')
order by tablename;
