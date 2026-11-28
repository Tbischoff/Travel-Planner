begin;
alter table public.trip_places add column if not exists travel_mode text check (travel_mode in ('auto','walk','transit','car'));
alter table public.trip_activities add column if not exists travel_mode text check (travel_mode in ('auto','walk','transit','car'));
commit;
