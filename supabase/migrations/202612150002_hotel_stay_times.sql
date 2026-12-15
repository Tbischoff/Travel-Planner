-- V3.1.7: optional local hotel times, scoped to each trip's place relation.
-- Additive; older app versions can continue reading and editing stays.
begin;
alter table public.trip_places
  add column if not exists stay_checkin_time time without time zone,
  add column if not exists stay_checkout_time time without time zone;
notify pgrst, 'reload schema';
commit;
