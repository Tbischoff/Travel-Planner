-- V3 RC security gate: shared V2/V3 Supabase database.
-- Reviewed against live function definition supplied on 2026-12-04.
-- Do not remove the existing PERMISSIVE ALL policies: their write
-- operations are constrained by RESTRICTIVE v154 policies.
-- Preserve the existing RPC signature, owner and grants.
BEGIN;

CREATE OR REPLACE FUNCTION public.delete_place_from_trip(
  p_trip_id uuid,
  p_place_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_name text;
  v_other_refs integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_edit_trip(p_trip_id) THEN
    RAISE EXCEPTION 'Keine Bearbeitungsberechtigung für diese Reise'
      USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_name FROM public.places WHERE id = p_place_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Ort wurde nicht gefunden';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trip_places
    WHERE trip_id = p_trip_id AND place_id = p_place_id
  ) THEN
    RAISE EXCEPTION 'Ort gehört nicht zu dieser Reise';
  END IF;

  DELETE FROM public.trip_places
  WHERE trip_id = p_trip_id AND place_id = p_place_id;

  SELECT count(*) INTO v_other_refs
  FROM public.trip_places WHERE place_id = p_place_id;

  IF v_other_refs = 0 THEN
    DELETE FROM public.places WHERE id = p_place_id;
    RETURN jsonb_build_object(
      'place_id', p_place_id,
      'place_name', v_name,
      'deleted_from_database', true
    );
  END IF;

  RETURN jsonb_build_object(
    'place_id', p_place_id,
    'place_name', v_name,
    'deleted_from_database', false
  );
END;
$function$;

COMMIT;
