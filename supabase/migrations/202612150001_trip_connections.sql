-- V3.1.4: additive, trip-scoped travel connections. Apply before enabling release.
begin;
create table if not exists public.trip_connections (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  direction text not null check (direction in ('arrival','departure','transfer')),
  mode text not null check (mode in ('flight','train','bus','ferry','car','other')),
  origin text not null check (char_length(btrim(origin)) between 1 and 200),
  destination text not null check (char_length(btrim(destination)) between 1 and 200),
  departure_date date not null,
  departure_time time not null,
  departure_offset integer not null check (departure_offset between -720 and 840),
  arrival_date date not null,
  arrival_time time not null,
  arrival_offset integer not null check (arrival_offset between -720 and 840),
  connection_number text not null default '' check (char_length(connection_number)<=100),
  booking_reference text not null default '' check (char_length(booking_reference)<=200),
  departure_details text not null default '' check (char_length(departure_details)<=300),
  arrival_details text not null default '' check (char_length(arrival_details)<=300),
  notes text not null default '' check (char_length(notes)<=2000),
  check (arrival_date + arrival_time - make_interval(mins => arrival_offset) >= departure_date + departure_time - make_interval(mins => departure_offset))
);
create index if not exists trip_connections_trip_date_idx on public.trip_connections(trip_id, departure_date);
alter table public.trip_connections enable row level security;
revoke all on public.trip_connections from anon, authenticated;
grant select,insert,update,delete on public.trip_connections to authenticated;
drop policy if exists connection_read on public.trip_connections;
create policy connection_read on public.trip_connections for select to authenticated using (
  exists (select 1 from public.trip_members m where m.trip_id = trip_connections.trip_id and m.user_id = (select auth.uid()))
);
drop policy if exists connection_insert on public.trip_connections;
create policy connection_insert on public.trip_connections for insert to authenticated with check (
  exists (select 1 from public.trip_members m where m.trip_id = trip_connections.trip_id and m.user_id = (select auth.uid()) and m.role in ('owner','editor'))
);
drop policy if exists connection_update on public.trip_connections;
create policy connection_update on public.trip_connections for update to authenticated using (
  exists (select 1 from public.trip_members m where m.trip_id = trip_connections.trip_id and m.user_id = (select auth.uid()) and m.role in ('owner','editor'))
) with check (
  exists (select 1 from public.trip_members m where m.trip_id = trip_connections.trip_id and m.user_id = (select auth.uid()) and m.role in ('owner','editor'))
);
drop policy if exists connection_delete on public.trip_connections;
create policy connection_delete on public.trip_connections for delete to authenticated using (
  exists (select 1 from public.trip_members m where m.trip_id = trip_connections.trip_id and m.user_id = (select auth.uid()) and m.role in ('owner','editor'))
);
-- Prevent moving rows across trips even for users who edit both trips.
create or replace function public.prevent_connection_trip_move() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.trip_id is distinct from old.trip_id then raise exception 'Reisezuordnung darf nicht geändert werden'; end if;
  return new;
end;
$$;
drop trigger if exists connection_trip_immutable on public.trip_connections;
create trigger connection_trip_immutable before update on public.trip_connections for each row execute function public.prevent_connection_trip_move();
alter table public.trip_connections replica identity full;
do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='trip_connections') then
    alter publication supabase_realtime add table public.trip_connections;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
