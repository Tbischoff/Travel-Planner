import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

interface OfflineMapRequest {
  trip_id: string;
  destination: string;
  min_lon: number;
  min_lat: number;
  max_lon: number;
  max_lat: number;
  max_zoom?: number;
}
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !serviceKey) return json({ error: "Supabase-Konfiguration fehlt." }, 500);

    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json({ error: "Nicht angemeldet." }, 401);
    const authOptions = { persistSession: false, autoRefreshToken: false };
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: authOptions,
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser(token);
    if (userError || !user) return json({ error: "Anmeldung ungültig oder abgelaufen." }, 401);

    const body = await req.json().catch(() => null) as OfflineMapRequest | null;
    if (!body || typeof body !== "object") return json({ error: "Ungültige Kartendaten." }, 400);
    const { trip_id, min_lon, min_lat, max_lon, max_lat, max_zoom = 15 } = body;
    const destination = typeof body.destination === "string" ? body.destination.trim() : "";
    if (typeof trip_id !== "string" || !uuid.test(trip_id) || !destination || destination.length > 300 ||
      ![min_lon, min_lat, max_lon, max_lat].every(Number.isFinite) ||
      min_lon < -180 || max_lon > 180 || min_lat < -90 || max_lat > 90 ||
      min_lon >= max_lon || min_lat >= max_lat ||
      !Number.isInteger(max_zoom) || max_zoom < 1 || max_zoom > 18) {
      return json({ error: "Ungültiger Kartenausschnitt oder Zoomstufe." }, 400);
    }

    // Retain the caller's existing RLS read permission before using the narrowly
    // scoped privileged reservation. The RPC independently checks membership.
    const { data: trip, error: tripError } = await userClient.from("trips")
      .select("id").eq("id", trip_id).maybeSingle();
    if (tripError || !trip) return json({ error: "Keine Berechtigung für diese Reise." }, 403);

    // Never forward the user Authorization header into the service-role client.
    const admin = createClient(url, serviceKey, { auth: authOptions });
    const { data: reserved, error: reservationError } = await admin.rpc("reserve_offline_map_job", {
      p_actor: user.id, p_trip_id: trip_id, p_destination: destination,
      p_min_lon: min_lon, p_min_lat: min_lat, p_max_lon: max_lon, p_max_lat: max_lat, p_max_zoom: max_zoom,
    }).single();
    if (reservationError || !reserved) {
      console.error("Offline map reservation failed", reservationError?.code, reservationError?.message);
      return json({ error: "Offline-Kartenauftrag konnte nicht reserviert werden." },
        reservationError?.code === "42501" ? 403 : 500);
    }
    const { job_id, decision } = reserved as { job_id: string; decision: string };
    if (!uuid.test(job_id)) return json({ error: "Ungültiger Kartenauftrag." }, 500);
    if (decision === "busy") {
      return json({ error: "Für diese Reise läuft bereits ein Kartenauftrag für einen anderen Bereich. Bitte nach dessen Abschluss erneut versuchen.", job_id }, 409);
    }
    if (decision === "stale") {
      return json({ error: "Ein älterer Kartenauftrag ist noch offen. Bitte zuerst dessen GitHub-Status prüfen; es wird kein weiterer Auftrag erzeugt.", job_id }, 409);
    }
    if (decision === "reuse_ready" || decision === "reuse_active") {
      // Check that the caller can actually poll the returned job under RLS.
      const { data: existing, error: readError } = await userClient.from("offline_map_jobs")
        .select("id,status").eq("id", job_id).eq("trip_id", trip_id).maybeSingle();
      if (readError || !existing) return json({ error: "Vorhandener Kartenauftrag ist für dieses Konto nicht lesbar. Keine neue Karte erstellt." }, 403);
      return json({ success: true, job_id, status: existing.status, destination, reused: true, decision }, decision === "reuse_ready" ? 200 : 202);
    }
    if (decision !== "dispatch") return json({ error: "Unbekannte Kartenreservierung." }, 500);

    // Only the transaction that reserved a NEW job may dispatch.
    // Never overwrite processing/ready status if GitHub already claimed it.
    const failQueued = async (message: string) => {
      const { error } = await admin.from("offline_map_jobs").update({
        status: "failed", error_message: message, completed_at: new Date().toISOString(),
      }).eq("id", job_id).eq("trip_id", trip_id).eq("status", "queued");
      if (error) console.error("Could not mark queued job failed", job_id, error.message);
    };
    const githubToken = Deno.env.get("GITHUB_TOKEN");
    const githubOwner = Deno.env.get("GITHUB_OWNER");
    const githubRepo = Deno.env.get("GITHUB_REPO");
    if (!githubToken || !githubOwner || !githubRepo) {
      await failQueued("GitHub-Konfiguration fehlt.");
      return json({ error: "GitHub-Konfiguration fehlt.", job_id }, 500);
    }
    const workflowUrl = "https://api.github.com/repos/" +
      encodeURIComponent(githubOwner) + "/" + encodeURIComponent(githubRepo) +
      "/actions/workflows/build-offline-map.yml/dispatches";
    const pending = () => json({
      success: true, job_id, status: "queued", destination, reused: false,
      decision: "dispatch_uncertain",
      warning: "GitHub-Antwort unklar. Auftrag wird nicht erneut gestartet; GitHub-Status prüfen.",
    }, 202);
    let response: Response;
    try {
      response = await fetch(workflowUrl, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + githubToken,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          "User-Agent": "Travel-Planner-Supabase",
        },
        body: JSON.stringify({
          ref: "main",
          inputs: { job_id, trip_id, destination,
            min_lon: String(min_lon), min_lat: String(min_lat), max_lon: String(max_lon),
            max_lat: String(max_lat), max_zoom: String(max_zoom) },
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      console.error("GitHub dispatch outcome uncertain", job_id, error instanceof Error ? error.message : String(error));
      return pending();
    }
    if (!response.ok) {
      console.error("GitHub dispatch HTTP error", job_id, response.status);
      // Explicit rejection only. A timeout or server-side failure can occur
      // after GitHub accepted a dispatch. Preserve that reservation.
      if (![400, 401, 403, 404, 405, 422, 429].includes(response.status)) return pending();
      await failQueued("GitHub workflow dispatch failed (" + response.status + ")");
      return json({ error: "GitHub-Kartenerstellung konnte nicht gestartet werden.", job_id, github_status: response.status }, 502);
    }
    return json({ success: true, job_id, status: "queued", destination, reused: false, decision: "dispatch" }, 202);
  } catch (error) {
    console.error("prepare-offline-map unexpected error", error instanceof Error ? error.message : String(error));
    return json({ error: "Interner Fehler beim Vorbereiten der Offline-Karte." }, 500);
  }
});
