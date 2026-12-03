-- Beta 9.6: generator guard and staged cleanup. Install before activating new main workflows.
-- No files are removed by this migration. Storage API is the only file deletion mechanism.
begin;
alter table public.offline_map_jobs add column if not exists integrity_verified_at timestamptz;
create table if not exists public.offline_map_cleanup_queue (
  object_key text primary key,
  trip_id uuid not null,
  reason text not null check (reason in ('covered','deleted_trip','unreferenced_failed')),
  size_bytes bigint not null check (size_bytes >= 0),
  object_updated_at timestamptz not null,
  archived_job jsonb,
  staged_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.offline_map_cleanup_queue enable row level security;
revoke all on public.offline_map_cleanup_queue from public, anon, authenticated;
grant select on public.offline_map_cleanup_queue to service_role;

create or replace function public.claim_offline_map_job(
  p_job uuid,p_trip uuid,p_min_lon double precision,p_min_lat double precision,
  p_max_lon double precision,p_max_lat double precision,p_zoom integer,p_run bigint
) returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('offline-map:'||p_trip::text,0));
  update public.offline_map_jobs j set status='processing',started_at=pg_catalog.now(),github_run_id=p_run
  where j.id=p_job and j.trip_id=p_trip and j.status='queued'
    and j.min_lon=p_min_lon and j.min_lat=p_min_lat and j.max_lon=p_max_lon and j.max_lat=p_max_lat and j.max_zoom=p_zoom
    and exists(select 1 from public.trips t where t.id=p_trip);
  return found;
end; $$;

create or replace function public.finish_offline_map_job(p_job uuid,p_trip uuid,p_run bigint,p_size bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare k text := p_trip::text||'/'||p_job::text||'.pmtiles';
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('offline-map:'||p_trip::text,0));
  update public.offline_map_jobs j set status='ready',map_url=k,file_name=p_job::text||'.pmtiles',
    file_size=p_size,completed_at=pg_catalog.now(),integrity_verified_at=pg_catalog.now(),error_message=null
  where j.id=p_job and j.trip_id=p_trip and j.status='processing' and j.github_run_id=p_run
    and p_size>0 and exists(select 1 from public.trips t where t.id=p_trip)
    and exists(select 1 from storage.objects o where o.bucket_id='offline-maps' and o.name=k and o.metadata->>'size'=p_size::text);
  return found;
end; $$;

-- Only verified, still present, same-trip replacement archives qualify.
create or replace function public.offline_map_has_replacement(p_old jsonb)
returns boolean language sql stable security definer set search_path='' as $$
select exists(
  select 1 from public.offline_map_jobs j join storage.objects o
    on o.bucket_id='offline-maps' and o.name=j.map_url
  where j.trip_id=(p_old->>'trip_id')::uuid and j.id<>(p_old->>'id')::uuid
    and j.status='ready' and j.integrity_verified_at is not null
    and j.map_url=j.trip_id::text||'/'||j.id::text||'.pmtiles'
    and j.file_size>0 and o.metadata->>'size'=j.file_size::text
    and j.min_lon<=(p_old->>'min_lon')::double precision
    and j.min_lat<=(p_old->>'min_lat')::double precision
    and j.max_lon>=(p_old->>'max_lon')::double precision
    and j.max_lat>=(p_old->>'max_lat')::double precision
    and j.max_zoom>=(p_old->>'max_zoom')::integer
    and j.completed_at>(p_old->>'completed_at')::timestamptz
);
$$;

-- Inventory is restricted to canonical UUID/UUID.pmtiles keys. Other objects are never touched.
create or replace function public.offline_map_cleanup_plan()
returns table(object_key text,trip_id uuid,reason text,size_bytes bigint,object_updated_at timestamptz,archived_job jsonb)
language sql stable security definer set search_path='' as $$
with objects as materialized (
  select o.name,(split_part(o.name,'/',1))::uuid as tid,
         (o.metadata->>'size')::bigint as bytes,coalesce(o.updated_at,o.created_at) as changed
  from storage.objects o
  where o.bucket_id='offline-maps'
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pmtiles$'
    and o.metadata->>'size' ~ '^[0-9]{1,15}$'
    and coalesce(o.updated_at,o.created_at)<now()-interval '48 hours'
)
select o.name,o.tid,
  case when j.id is not null and j.status='ready' then 'covered'
       when j.id is not null then 'unreferenced_failed'
       else 'deleted_trip' end,
  o.bytes,o.changed,case when j.id is not null then to_jsonb(j) end
from objects o left join public.offline_map_jobs j
  on o.name=j.trip_id::text||'/'||j.id::text||'.pmtiles'
where not exists(select 1 from public.offline_map_cleanup_queue q where q.object_key=o.name)
  and not exists(select 1 from public.offline_map_jobs a where a.trip_id=o.tid and a.status in ('queued','processing'))
  and not exists(select 1 from public.offline_map_jobs a where a.map_url=o.name and a.id is distinct from j.id)
  and (
    (j.id is null and not exists(select 1 from public.trips t where t.id=o.tid))
    or (j.status='ready' and j.map_url=o.name and public.offline_map_has_replacement(to_jsonb(j)))
    or (j.status='failed' and j.map_url is null and j.completed_at<now()-interval '48 hours')
  );
$$;

-- One atomic retirement per object. A 48h grace period starts AFTER the job is retired.
-- Retiring the row first prevents old clients choosing a file that is being deleted.
create or replace function public.stage_offline_map_cleanup(p_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare r record; t uuid;
begin
  if p_key !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]pmtiles$' then return false; end if;
  t:=split_part(p_key,'/',1)::uuid;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('offline-map:'||t::text,0));
  select * into r from public.offline_map_cleanup_plan() p where p.object_key=p_key;
  if not found then return false; end if;
  insert into public.offline_map_cleanup_queue(object_key,trip_id,reason,size_bytes,object_updated_at,archived_job)
    values(r.object_key,r.trip_id,r.reason,r.size_bytes,r.object_updated_at,r.archived_job);
  if r.archived_job is not null then
    delete from public.offline_map_jobs j where j.id=(r.archived_job->>'id')::uuid and to_jsonb(j)=r.archived_job;
    if not found then raise exception 'Job changed during cleanup'; end if;
  end if;
  return true;
end; $$;

-- Recheck references, replacement coverage, age and exact storage metadata before API deletion.
create or replace function public.offline_map_cleanup_allowed(p_key text)
returns boolean language sql stable security definer set search_path='' as $$
select exists(
  select 1 from public.offline_map_cleanup_queue q join storage.objects o on o.bucket_id='offline-maps' and o.name=q.object_key
  where q.object_key=p_key and q.deleted_at is null and q.staged_at<now()-interval '48 hours'
    and coalesce(o.updated_at,o.created_at)=q.object_updated_at and o.metadata->>'size'=q.size_bytes::text
    and not exists(select 1 from public.offline_map_jobs j where j.map_url=q.object_key or j.trip_id::text||'/'||j.id::text||'.pmtiles'=q.object_key
       or (j.trip_id=q.trip_id and j.status in ('queued','processing')))
    and (not exists(select 1 from public.trips t where t.id=q.trip_id)
         or q.reason='unreferenced_failed'
         or (q.reason='covered' and public.offline_map_has_replacement(q.archived_job)))
);
$$;

create or replace function public.finish_offline_map_cleanup(p_key text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.offline_map_cleanup_queue q set deleted_at=now()
    where q.object_key=p_key and q.deleted_at is null
      and not exists(select 1 from storage.objects o where o.bucket_id='offline-maps' and o.name=q.object_key);
  return found;
end; $$;

-- Only eligible or already absent queue entries, so protected entries cannot starve the batch.
create or replace function public.offline_map_cleanup_ready()
returns table(object_key text,reason text,size_bytes bigint,staged_at timestamptz)
language sql stable security definer set search_path='' as $$
select q.object_key,q.reason,q.size_bytes,q.staged_at from public.offline_map_cleanup_queue q
where q.deleted_at is null and (public.offline_map_cleanup_allowed(q.object_key)
  or not exists(select 1 from storage.objects o where o.bucket_id='offline-maps' and o.name=q.object_key))
order by q.staged_at,q.object_key limit 100;
$$;

-- After guarded generator is active, a late workflow cannot claim a failed queued job.
-- Processing jobs require a separate GitHub terminal-state check; age alone is insufficient.
create or replace function public.expire_offline_map_queue()
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  update public.offline_map_jobs set status='failed',completed_at=now(),error_message='Wartender Kartenauftrag nach 24 Stunden abgelaufen.'
  where status='queued' and started_at is null and github_run_id is null and created_at<now()-interval '24 hours';
  get diagnostics n = row_count;
  return n;
end; $$;

-- Called only after the trusted maintenance runner verified a completed GitHub run.
create or replace function public.expire_offline_map_processing(p_job uuid,p_run bigint)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.offline_map_jobs set status='failed',completed_at=now(),
    error_message='GitHub-Workflow abgeschlossen, Kartenauftrag nicht erfolgreich beendet.'
  where id=p_job and status='processing' and github_run_id=p_run
    and coalesce(started_at,created_at)<now()-interval '60 minutes';
  return found;
end; $$;

revoke all on function public.offline_map_cleanup_ready(),public.expire_offline_map_processing(uuid,bigint) from public,anon,authenticated;
grant execute on function public.offline_map_cleanup_ready(),public.expire_offline_map_processing(uuid,bigint) to service_role;

revoke all on function public.claim_offline_map_job(uuid,uuid,double precision,double precision,double precision,double precision,integer,bigint),
  public.finish_offline_map_job(uuid,uuid,bigint,bigint),public.offline_map_has_replacement(jsonb),
  public.offline_map_cleanup_plan(),public.stage_offline_map_cleanup(text),
  public.offline_map_cleanup_allowed(text),public.finish_offline_map_cleanup(text),public.expire_offline_map_queue()
from public,anon,authenticated;
grant execute on function public.claim_offline_map_job(uuid,uuid,double precision,double precision,double precision,double precision,integer,bigint),
  public.finish_offline_map_job(uuid,uuid,bigint,bigint),public.offline_map_cleanup_plan(),
  public.stage_offline_map_cleanup(text),public.offline_map_cleanup_allowed(text),public.finish_offline_map_cleanup(text),
  public.expire_offline_map_queue() to service_role;
commit;
