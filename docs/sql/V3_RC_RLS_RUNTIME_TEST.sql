-- Travel Planner: targeted live-database authorization test.
-- Run as postgres in Supabase SQL Editor. Replace the test trip name below.
-- ONLY use a dedicated test trip with owner/editor/viewer and a disposable
-- manually created place named RLS-Testort (not shared, not a day anchor).
-- The transaction and each write probe are rolled back. No HTTP/JWT
-- verification is implied; the database role and claims are simulated.
BEGIN;
SET LOCAL statement_timeout = '30s';
CREATE TEMP TABLE rc_rls_context (trip_id uuid, place_id uuid) ON COMMIT DROP;
CREATE TEMP TABLE rc_rls_actors (actor text, uid uuid) ON COMMIT DROP;
CREATE TEMP TABLE rc_rls_results (
  actor text, test text, expected text, actual text, passed boolean
) ON COMMIT DROP;

DO $setup$
DECLARE
  test_trip_name text := 'RLS-Testreise'; -- replace with exact TEST trip name
  t uuid;
  p uuid;
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.trips WHERE name = test_trip_name;
  IF n <> 1 THEN RAISE EXCEPTION 'Genau eine dedizierte Testreise mit diesem Namen erforderlich'; END IF;
  SELECT id INTO t FROM public.trips WHERE name = test_trip_name;
  SELECT count(*) INTO n FROM public.trip_places tp
    JOIN public.places pl ON pl.id = tp.place_id
    WHERE tp.trip_id = t AND pl.name = 'RLS-Testort';
  IF n <> 1 THEN RAISE EXCEPTION 'Genau einen separaten RLS-Testort anlegen'; END IF;
  SELECT pl.id INTO p FROM public.trip_places tp
    JOIN public.places pl ON pl.id = tp.place_id
    WHERE tp.trip_id = t AND pl.name = 'RLS-Testort';
  IF (SELECT count(*) FROM public.trip_places WHERE place_id = p) <> 1 THEN
    RAISE EXCEPTION 'Testort darf nicht in anderen Reisen verwendet werden';
  END IF;
  IF EXISTS (SELECT 1 FROM public.trip_days WHERE start_place_id = p OR end_place_id = p) THEN
    RAISE EXCEPTION 'Testort darf kein Start-/Endpunkt eines Tages sein';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.trip_days WHERE trip_id = t)
    OR NOT EXISTS (SELECT 1 FROM public.trip_activities WHERE trip_id = t)
    OR NOT EXISTS (SELECT 1 FROM public.trip_try_items WHERE trip_id = t) THEN
    RAISE EXCEPTION 'Testreise benötigt Reisetag, Aktivität und Probierlisten-Eintrag';
  END IF;
  INSERT INTO rc_rls_context VALUES (t,p);
  INSERT INTO rc_rls_actors
    SELECT DISTINCT ON (tm.role) tm.role,tm.user_id
    FROM public.trip_members tm JOIN auth.users u ON u.id = tm.user_id
    WHERE tm.trip_id = t AND tm.role IN ('owner','editor','viewer')
    ORDER BY tm.role,tm.user_id;
  IF (SELECT count(*) FROM rc_rls_actors) <> 3 THEN
    RAISE EXCEPTION 'Testreise benötigt einen Owner, Editor und Viewer';
  END IF;
  INSERT INTO rc_rls_actors
    SELECT 'nonmember',u.id FROM auth.users u
    WHERE NOT EXISTS (SELECT 1 FROM public.trip_members tm WHERE tm.trip_id=t AND tm.user_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM public.places pl WHERE pl.id=p AND pl.created_by=u.id)
    ORDER BY u.id LIMIT 1;
  IF NOT EXISTS (SELECT 1 FROM rc_rls_actors WHERE actor='nonmember') THEN
    INSERT INTO rc_rls_results VALUES ('nonmember','Testkonto','vorhanden','kein geeignetes Konto',false);
  END IF;
END;
$setup$;

GRANT SELECT ON rc_rls_context, rc_rls_actors TO authenticated;
GRANT INSERT ON rc_rls_results TO authenticated;
SET LOCAL ROLE authenticated;

DO $test$
DECLARE
  a record;
  q record;
  t uuid;
  p uuid;
  n bigint;
  expected boolean;
  actual boolean;
  detail text;
  response jsonb;
BEGIN
  SELECT trip_id,place_id INTO t,p FROM rc_rls_context;
  FOR a IN SELECT * FROM rc_rls_actors ORDER BY actor LOOP
    PERFORM set_config('request.jwt.claim.sub',a.uid::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a.uid,'role','authenticated')::text,true);
    IF current_user <> 'authenticated' OR auth.uid() IS DISTINCT FROM a.uid THEN
      RAISE EXCEPTION 'Testidentität nicht korrekt gesetzt';
    END IF;
    FOR q IN SELECT * FROM (VALUES
      ('trips','id',t),
      ('trip_days','trip_id',t),
      ('trip_places','trip_id',t),
      ('trip_activities','trip_id',t),
      ('trip_try_items','trip_id',t),
      ('trip_members','trip_id',t),
      ('places','id',p)
    ) AS v(tbl,col,key) LOOP
      expected := a.actor <> 'nonmember';
      BEGIN
        EXECUTE format('SELECT count(*) FROM public.%I WHERE %I=$1',q.tbl,q.col) INTO n USING q.key;
        actual := n > 0;
        INSERT INTO rc_rls_results VALUES (a.actor,q.tbl||' SELECT',expected::text,n::text,actual=expected);
      EXCEPTION WHEN OTHERS THEN
        INSERT INTO rc_rls_results VALUES (a.actor,q.tbl||' SELECT',expected::text,SQLSTATE,false);
      END;
    END LOOP;

    FOR q IN SELECT * FROM (VALUES
      ('trips','id',t,'name'),
      ('trip_days','trip_id',t,'title'),
      ('trip_places','trip_id',t,'planned_order'),
      ('trip_activities','trip_id',t,'trip_id'),
      ('trip_try_items','trip_id',t,'trip_id'),
      ('places','id',p,'name'),
      ('trip_members','trip_id',t,'role')
    ) AS v(tbl,col,key,upd) LOOP
      expected := CASE WHEN q.tbl='trip_members' THEN false
                       WHEN q.tbl='trips' THEN a.actor='owner'
                       ELSE a.actor IN ('owner','editor') END;
      n := 0; detail := null;
      BEGIN
        EXECUTE format('UPDATE public.%I SET %I=%I WHERE %I=$1',q.tbl,q.upd,q.upd,q.col) USING q.key;
        GET DIAGNOSTICS n=ROW_COUNT;
        RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback write probe';
      EXCEPTION
        WHEN SQLSTATE 'ZX001' THEN NULL;
        WHEN insufficient_privilege THEN detail:='42501'; n:=0;
        WHEN OTHERS THEN detail:=SQLSTATE; n:=0;
      END;
      actual := n > 0;
      INSERT INTO rc_rls_results VALUES(a.actor,q.tbl||' UPDATE',expected::text,
        coalesce(detail,n::text),(actual=expected) AND (detail IS NULL OR detail='42501'));
    END LOOP;

    -- Probe DELETE on the disposable relation only, not the whole trip.
    expected := a.actor IN ('owner','editor'); n:=0; detail:=null;
    BEGIN
      DELETE FROM public.trip_places WHERE trip_id=t AND place_id=p;
      GET DIAGNOSTICS n=ROW_COUNT;
      RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback delete probe';
    EXCEPTION
      WHEN SQLSTATE 'ZX001' THEN NULL;
      WHEN insufficient_privilege THEN detail:='42501'; n:=0;
      WHEN OTHERS THEN detail:=SQLSTATE; n:=0;
    END;
    INSERT INTO rc_rls_results VALUES(a.actor,'trip_places DELETE',expected::text,
      coalesce(detail,n::text),((n=1)=expected) AND (detail IS NULL OR detail='42501'));

    -- Viewer/nonmember must be denied with 42501; Owner/Editor must succeed.
    response:=null; detail:=null;
    BEGIN
      response:=public.delete_place_from_trip(t,p);
      RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback RPC probe';
    EXCEPTION
      WHEN SQLSTATE 'ZX001' THEN NULL;
      WHEN OTHERS THEN detail:=SQLSTATE;
    END;
    INSERT INTO rc_rls_results VALUES(a.actor,'RPC delete_place_from_trip',expected::text,
      coalesce(detail,CASE WHEN response IS NULL THEN 'no result' ELSE 'returned' END),
      CASE WHEN expected THEN detail IS NULL AND response->>'place_id'=p::text
           ELSE detail IS NOT DISTINCT FROM '42501' END);
  END LOOP;
END;
$test$;

RESET ROLE;
SELECT actor,test,expected,actual,coalesce(passed,false) AS passed
FROM rc_rls_results ORDER BY actor,test;
ROLLBACK;

-- Separate READ-ONLY check: referential effects of direct deletion from places.
SELECT con.conrelid::regclass::text AS referencing_table,
       con.conname AS constraint_name,
       pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
WHERE con.contype='f' AND con.confrelid='public.places'::regclass
ORDER BY 1,2;
