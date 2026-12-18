-- V3.3.0. Additive private booking records and attachments. Apply once before enabling this feature.
begin;
create table if not exists public.trip_bookings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  kind text not null check (kind in ('flight','train','hotel','event','activity','transfer','other')),
  booking_date date,
  provider text not null default '' check (char_length(provider)<=200),
  reference text not null default '' check (char_length(reference)<=200),
  ticket_url text not null default '' check (char_length(ticket_url)<=2048 and (ticket_url='' or ticket_url ~* '^https://[^[:space:]]+$')),
  notes text not null default '' check (char_length(notes)<=2000),
  target_kind text not null default '' check (target_kind in ('','place','activity','connection')),
  target_id uuid,
  created_at timestamptz not null default now(),
  unique (trip_id,id),
  check ((target_kind='' and target_id is null) or (target_kind<>'' and target_id is not null))
);
create index if not exists trip_bookings_trip_date_idx on public.trip_bookings(trip_id,booking_date);
create table if not exists public.trip_booking_files (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  booking_id uuid not null,
  filename text not null check (char_length(btrim(filename)) between 1 and 240),
  mime_type text not null check (mime_type in ('application/pdf','image/png','image/jpeg','image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  foreign key (trip_id,booking_id) references public.trip_bookings(trip_id,id) on delete cascade
);
create index if not exists trip_booking_files_trip_idx on public.trip_booking_files(trip_id,booking_id);

-- Same role model as travel connections. All rows remain scoped to one trip.
alter table public.trip_bookings enable row level security;
alter table public.trip_booking_files enable row level security;
revoke all on public.trip_bookings,public.trip_booking_files from anon,authenticated;
grant select,insert,update,delete on public.trip_bookings to authenticated;
grant select,insert,delete on public.trip_booking_files to authenticated;
do $$
declare tab text;
begin
  foreach tab in array array['trip_bookings','trip_booking_files'] loop
    execute format('drop policy if exists booking_read on public.%I',tab);
    execute format('create policy booking_read on public.%I for select to authenticated using (exists(select 1 from public.trip_members m where m.trip_id=%I.trip_id and m.user_id=(select auth.uid())))',tab,tab);
    execute format('drop policy if exists booking_insert on public.%I',tab);
    execute format('create policy booking_insert on public.%I for insert to authenticated with check (exists(select 1 from public.trip_members m where m.trip_id=%I.trip_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''editor'')))',tab,tab);
    execute format('drop policy if exists booking_delete on public.%I',tab);
    execute format('create policy booking_delete on public.%I for delete to authenticated using (exists(select 1 from public.trip_members m where m.trip_id=%I.trip_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''editor'')))',tab,tab);
  end loop;
end $$;
drop policy if exists booking_update on public.trip_bookings;
create policy booking_update on public.trip_bookings for update to authenticated
using (exists(select 1 from public.trip_members m where m.trip_id=trip_bookings.trip_id and m.user_id=(select auth.uid()) and m.role in ('owner','editor')))
with check (exists(select 1 from public.trip_members m where m.trip_id=trip_bookings.trip_id and m.user_id=(select auth.uid()) and m.role in ('owner','editor')));

create or replace function public.validate_booking_target() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if new.trip_id is distinct from old.trip_id or new.id is distinct from old.id then
      raise exception 'Reisezuordnung darf nicht geändert werden';
    end if;
    if new.target_kind=old.target_kind and new.target_id is not distinct from old.target_id then return new; end if;
  end if;
  if new.target_kind='place' and not exists(select 1 from public.trip_places p where p.trip_id=new.trip_id and p.place_id=new.target_id)
    or new.target_kind='activity' and not exists(select 1 from public.trip_activities a where a.trip_id=new.trip_id and a.id=new.target_id)
    or new.target_kind='connection' and not exists(select 1 from public.trip_connections c where c.trip_id=new.trip_id and c.id=new.target_id) then
    raise exception 'Zuordnung gehört nicht zu dieser Reise';
  end if;
  return new;
end $$;
drop trigger if exists booking_target_valid on public.trip_bookings;
create trigger booking_target_valid before insert or update on public.trip_bookings for each row execute function public.validate_booking_target();

-- Private only; no public URLs, no service key in the browser. IDs are the entire object path.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('travel-booking-documents','travel-booking-documents',false,10485760,array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists travel_docs_read on storage.objects;
create policy travel_docs_read on storage.objects for select to authenticated using (
  bucket_id='travel-booking-documents' and exists(
    select 1 from public.trip_booking_files f join public.trip_members m on m.trip_id=f.trip_id
    where storage.objects.name=f.trip_id::text||'/'||f.booking_id::text||'/'||f.id::text and m.user_id=(select auth.uid())
  )
);
drop policy if exists travel_docs_insert on storage.objects;
create policy travel_docs_insert on storage.objects for insert to authenticated with check (
  bucket_id='travel-booking-documents' and exists(
    select 1 from public.trip_booking_files f join public.trip_members m on m.trip_id=f.trip_id
    where storage.objects.name=f.trip_id::text||'/'||f.booking_id::text||'/'||f.id::text and m.user_id=(select auth.uid()) and m.role in ('owner','editor')
  )
);
drop policy if exists travel_docs_delete on storage.objects;
create policy travel_docs_delete on storage.objects for delete to authenticated using (
  bucket_id='travel-booking-documents' and exists(
    select 1 from public.trip_booking_files f join public.trip_members m on m.trip_id=f.trip_id
    where storage.objects.name=f.trip_id::text||'/'||f.booking_id::text||'/'||f.id::text and m.user_id=(select auth.uid()) and m.role in ('owner','editor')
  )
);
-- Restrictive guards also exclude any existing broad policy from this private bucket.
drop policy if exists travel_docs_read_guard on storage.objects;
create policy travel_docs_read_guard on storage.objects as restrictive for select to authenticated using (
  bucket_id<>'travel-booking-documents' or exists(select 1 from public.trip_booking_files f join public.trip_members m on m.trip_id=f.trip_id
    where storage.objects.name=f.trip_id::text||'/'||f.booking_id::text||'/'||f.id::text and m.user_id=(select auth.uid()))
);
drop policy if exists travel_docs_insert_guard on storage.objects;
create policy travel_docs_insert_guard on storage.objects as restrictive for insert to authenticated with check (
  bucket_id<>'travel-booking-documents' or exists(select 1 from public.trip_booking_files f join public.trip_members m on m.trip_id=f.trip_id
    where storage.objects.name=f.trip_id::text||'/'||f.booking_id::text||'/'||f.id::text and m.user_id=(select auth.uid()) and m.role in ('owner','editor'))
);
drop policy if exists travel_docs_delete_guard on storage.objects;
create policy travel_docs_delete_guard on storage.objects as restrictive for delete to authenticated using (
  bucket_id<>'travel-booking-documents' or exists(select 1 from public.trip_booking_files f join public.trip_members m on m.trip_id=f.trip_id
    where storage.objects.name=f.trip_id::text||'/'||f.booking_id::text||'/'||f.id::text and m.user_id=(select auth.uid()) and m.role in ('owner','editor'))
);
drop policy if exists travel_docs_update_guard on storage.objects;
create policy travel_docs_update_guard on storage.objects as restrictive for update to authenticated using (bucket_id<>'travel-booking-documents') with check (bucket_id<>'travel-booking-documents');

drop policy if exists travel_docs_anon_guard on storage.objects;
create policy travel_docs_anon_guard on storage.objects as restrictive for all to anon using (bucket_id<>'travel-booking-documents') with check (bucket_id<>'travel-booking-documents');
-- Prevent a REST or cascading delete from silently orphaning an uploaded private file.
-- Files must be removed through Storage first; a booking/trip deletion is then possible.
create or replace function public.require_booking_object_removal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from storage.objects o where o.bucket_id='travel-booking-documents' and o.name=old.trip_id::text||'/'||old.booking_id::text||'/'||old.id::text) then
    raise exception 'Bitte zuerst die Dokumentdatei entfernen';
  end if;
  return old;
end $$;
revoke all on function public.require_booking_object_removal() from public,anon,authenticated;
drop trigger if exists booking_file_before_delete on public.trip_booking_files;
create trigger booking_file_before_delete before delete on public.trip_booking_files for each row execute function public.require_booking_object_removal();

notify pgrst,'reload schema';
commit;
