-- V3.3.6: completion is independent of booking status and scheduled times.
begin;
alter table public.trip_activities
  add column if not exists completed boolean not null default false;
notify pgrst, 'reload schema';
commit;
