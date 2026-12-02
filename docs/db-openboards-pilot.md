# OpenBoards pilot (Beta 8.1)
Deploy supabase/functions/db-openboards/index.ts as a new Edge Function, keeping JWT verification enabled. Existing DB_CLIENT_ID and DB_API_KEY secrets are used. The function additionally checks a signed-in Supabase user. Use a valid user access token (not the anon key) for tests.
POST {"action":"departures","eva":"8000206","minutes":60}
POST {"action":"arrivals","eva":"8000206","minutes":60}
Expected: HTTP 200, provider db-openboards, board.departures or board.arrivals array. Empty arrays are valid. Check stopPlaces for station identity. HTTP 401 from function indicates missing/invalid user session; upstreamStatus 401/403 indicates DB credentials/subscription. No raw upstream errors or secrets returned. Pilot returns original board including referenced stopPlaces and messages. No cache or UI integration yet; do not enable automatic polling. Existing v2 function remains untouched.
