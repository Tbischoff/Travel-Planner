-- OFF-01/02/05: deploy before the replacement prepare-offline-map Edge Function.
-- Deploy only together with the verified prepare-offline-map Edge Function.
-- Called exclusively by the service-role client AFTER authenticating the JWT.
begin;
create or replace function public.reserve_offline_map_job(
  p_actor uuid, p_trip_id uuid, p_destination text,
  p_min_lon double precision, p_min_lat double precision,
  p_max_lon double precision, p_max_lat double precision, p_max_zoom integer
) returns table(job_id uuid, decision text)
language plpgsql security definer set search_path = ''
as $$
declare selected_id uuid;
  selected_time timestamptz;
begin
  if p_actor is null or p_trip_id is null or not exists (
    select 1 from public.trip_members m where m.trip_id=p_trip_id and m.user_id=p_actor and m.role in ('owner','editor','viewer')
  ) then raise exception using errcode='42501', message='Keine Berechtigung für diese Reise.'; end if;
  if (p_min_lon >= -180 and p_max_lon <= 180 and p_min_lon < p_max_lon
      and p_min_lat >= -90 and p_max_lat <= 90 and p_min_lat < p_max_lat
      and p_max_zoom between 1 and 18) is not true then
    raise exception using errcode='22023', message='Ungültiger Kartenbereich.';
  end if;
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='0A000', message='Kartenreservierung erfordert READ COMMITTED.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('offline-map:' || p_trip_id::text,0));

  select j.id into selected_id from public.offline_map_jobs j
  where j.trip_id=p_trip_id and j.status='ready'
    and j.min_lon<=p_min_lon and j.max_lon>=p_max_lon
    and j.min_lat<=p_min_lat and j.max_lat>=p_max_lat and j.max_zoom>=p_max_zoom
    and j.file_size>0
    and j.map_url like p_trip_id::text || '/%'
    and exists(select 1 from storage.objects o where o.bucket_id='offline-maps' and o.name=j.map_url)
  order by j.completed_at desc nulls last,j.created_at desc,j.id
  limit 1;
  if found then return query select selected_id,'reuse_ready'::text; return; end if;

  select j.id,
    case when j.status='processing' then coalesce(j.started_at,j.created_at) else j.created_at end
    into selected_id, selected_time
  from public.offline_map_jobs j
  where j.trip_id=p_trip_id and j.status in ('queued','processing')
  order by ((case when j.status='processing' then coalesce(j.started_at,j.created_at) else j.created_at end)
    > pg_catalog.now() - interval '60 minutes') desc nulls last,
    (j.min_lon<=p_min_lon and j.max_lon>=p_max_lon and j.min_lat<=p_min_lat and j.max_lat>=p_max_lat and j.max_zoom>=p_max_zoom) desc nulls last,j.created_at desc
  limit 1;
  if found then
    -- Age alone cannot prove a workflow has stopped. Block instead of
    -- creating another job until an administrator checks the GitHub run.
    if selected_time is null or selected_time <= pg_catalog.now() - interval '60 minutes' then
      return query select selected_id,'stale'::text; return;
    end if;
    if exists(select 1 from public.offline_map_jobs j where j.id=selected_id
      and j.min_lon<=p_min_lon and j.max_lon>=p_max_lon and j.min_lat<=p_min_lat and j.max_lat>=p_max_lat and j.max_zoom>=p_max_zoom) then
      return query select selected_id,'reuse_active'::text;
    else
      return query select selected_id,'busy'::text;
    end if;
    return;
  end if;

  insert into public.offline_map_jobs(trip_id,requested_by,destination,min_lon,min_lat,max_lon,max_lat,max_zoom,status)
    values(p_trip_id,p_actor,p_destination,p_min_lon,p_min_lat,p_max_lon,p_max_lat,p_max_zoom,'queued')
    returning id into selected_id;
  return query select selected_id,'dispatch'::text;
end;
$$;
revoke all on function public.reserve_offline_map_job(uuid,uuid,text,double precision,double precision,double precision,double precision,integer) from public,anon,authenticated;
grant execute on function public.reserve_offline_map_job(uuid,uuid,text,double precision,double precision,double precision,double precision,integer) to service_role;
commit;
-- No storage deletes, no status updates of existing jobs.
