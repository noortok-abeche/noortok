import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/*
 * Self-service account deletion with password re-authentication.
 *
 * All actions require a valid caller JWT (verified via auth.getUser) EXCEPT none —
 * this is a fully authenticated-only endpoint.
 *
 * Endpoints (POST, JSON body):
 *
 *  1. { action: "request", password: "..." }
 *     - Verifies the password with the GoTrue admin API (sign-in attempt).
 *     - On success marks deletion_requested_at = now() via RPC (7-day grace period,
 *       Instagram-style). Signing in again before the window ends cancels it
 *       (handled client-side by clearing the flag on next login).
 *     - Admins are refused (admin_cannot_self_delete).
 *
 *  2. { action: "confirm", password: "..." }
 *     - Verifies the password again, then hard-deletes the auth user with the
 *       admin API. All dependent rows cascade (videos/comments are anonymized via
 *       ON DELETE SET NULL). Returns success and the client signs out locally.
 *
 *  3. { action: "cancel" }
 *     - Cancels a pending deletion request (no password needed; caller session proves
 *       identity since a pending-deletion account can still sign in during grace).
 */

interface RateBucket { count: number; resetAt: number; }
const rateBuckets = new Map<string, RateBucket>();
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;

function rateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "auth_required" }, 401);
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData?.user) return json({ error: "auth_required" }, 401);
    const callerId = userData.user.id;
    const callerEmail = userData.user.email ?? "";

    const ip = (req.headers.get("x-forwarded-for") ?? "anon").split(",")[0].trim();

    const body = await req.json().catch(() => null) as {
      action?: string;
      password?: string;
    } | null;
    if (!body?.action) return json({ error: "invalid_request" }, 400);

    if (body.action === "cancel") {
      if (rateLimited(`cancel:${ip}`)) return json({ error: "rate_limited" }, 429);
      const { error: rpcError } = await admin.rpc("cancel_account_deletion");
      if (rpcError) {
        console.error("cancel rpc failed", rpcError);
        return json({ error: "server_error" }, 500);
      }
      return json({ success: true });
    }

    // request + confirm both need password re-authentication
    const password = typeof body.password === "string" ? body.password : "";
    if (!password) return json({ error: "invalid_request" }, 400);
    if (rateLimited(`${body.action}:${ip}`)) return json({ error: "rate_limited" }, 429);

    // Verify password by attempting a real sign-in (GoTrue checks the password).
    const { error: signInError } = await admin.auth.signInWithPassword({
      email: callerEmail,
      password,
    });
    // Phone-only accounts use the synthetic <digits>@noortok.app email, which is
    // stored on the user, so callerEmail is always populated here.
    if (signInError) return json({ error: "wrong_password" }, 403);

    // Password OK — check admin status server-side.
    const { data: profile } = await admin
      .from("noortok_users")
      .select("is_admin")
      .eq("user_id", callerId)
      .maybeSingle();
    if (profile?.is_admin) return json({ error: "admin_cannot_self_delete" }, 403);

    if (body.action === "request") {
      const { data: scheduled, error: rpcError } = await admin.rpc("mark_account_deletion_requested");
      if (rpcError) {
        console.error("request rpc failed", rpcError);
        return json({ error: "server_error" }, 500);
      }
      return json({ success: true, scheduled_for: scheduled });
    }

    if (body.action === "confirm") {
      const { error: deleteError } = await admin.auth.admin.deleteUser(callerId);
      if (deleteError) {
        console.error("deleteUser failed", deleteError);
        return json({ error: "delete_failed" }, 502);
      }
      return json({ success: true });
    }

    return json({ error: "invalid_request" }, 400);
  } catch (err) {
    console.error("delete-account error", err);
    return json({ error: "server_error" }, 500);
  }
});
