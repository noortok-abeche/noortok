import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { RtcRole, RtcTokenBuilder } from "npm:agora-access-token@2.0.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) {
      return new Response(JSON.stringify({ error: "Authentication required" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authorization } } },
    );
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Authentication required" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body = await req.json() as { channelName?: string; role?: "host" | "audience" };
    const channelName = body.channelName?.trim();
    if (!channelName || !/^[a-zA-Z0-9_-]{1,64}$/.test(channelName)) {
      return new Response(JSON.stringify({ error: "Invalid channel" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: room, error: roomError } = await supabase
      .from("live_rooms")
      .select("host_user_id, status")
      .eq("channel_name", channelName)
      .eq("status", "live")
      .maybeSingle();
    if (roomError || !room || (body.role === "host" && room.host_user_id !== user.id)) {
      return new Response(JSON.stringify({ error: "Live room unavailable" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const appId = Deno.env.get("AGORA_APP_ID");
    if (!appId) {
      return new Response(JSON.stringify({ error: "Live streaming is not configured" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const certificate = Deno.env.get("AGORA_APP_CERTIFICATE");
    const uid = user.id;
    const role = body.role === "host" ? RtcRole.PUBLISHER : RtcRole.SUBSCRIBER;
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    const token = certificate
      ? RtcTokenBuilder.buildTokenWithAccount(appId, certificate, channelName, uid, role, expiresAt)
      : null;

    return new Response(JSON.stringify({ appId, channelName, uid, token, expiresAt }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch {
    return new Response(JSON.stringify({ error: "Unable to create a live session" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
