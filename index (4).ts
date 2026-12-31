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
 * Password reset via SMS OTP.
 *
 * Endpoints (all POST, body is JSON):
 *
 *  1. { action: "request", phone: "+235..." }
 *     - Public. Generates a 6-digit code, stores its hash in
 *       password_reset_otps, and sends it via SMS through a configured
 *       provider (Twilio by default). Rate limited per IP.
 *     - If no SMS provider secret is configured, the code is returned in
 *       `dev_code` so it can be surfaced during development/testing.
 *
 *  2. { action: "verify", phone: "+235...", code: "123456", password: "newpass" }
 *     - Public. Verifies the code against the stored hash, and if valid,
 *       looks up the auth.users account whose email is <digits>@noortok.app
 *       and updates its password with the service role admin API.
 *
 *  3. { action: "admin_request", user_id: "uuid" }
 *     - Requires a valid caller JWT that belongs to an admin. Looks up the
 *       target user's phone from noortok_users, generates a code, and sends
 *       it via SMS. Returns dev_code when no SMS provider is configured.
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

function emailFromPhone(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, "");
  return `${digits}@noortok.app`;
}

function generateCode(): string {
  const n = Math.floor(100000 + Math.random() * 900000);
  return String(n);
}

async function hashCode(code: string): Promise<string> {
  // Use Web Crypto SHA-256; codes are short-lived and single-use.
  const data = new TextEncoder().encode(`noortok-reset::${code}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendSms(phone: string, message: string): Promise<{ ok: boolean; error?: string }> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_FROM_NUMBER");
  if (!sid || !token || !from) {
    return { ok: false, error: "no_sms_provider" };
  }
  try {
    const auth = btoa(`${sid}:${token}`);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: phone, From: from, Body: message }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error("twilio send failed", res.status, text);
      return { ok: false, error: "send_failed" };
    }
    return { ok: true };
  } catch (err) {
    console.error("twilio error", err);
    return { ok: false, error: "send_failed" };
  }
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

    const body = await req.json().catch(() => null) as {
      action?: string;
      phone?: string;
      code?: string;
      password?: string;
      user_id?: string;
    } | null;

    if (!body || !body.action) return json({ error: "invalid_request" }, 400);

    // --- Admin-triggered reset request ---
    if (body.action === "admin_request") {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: callerData, error: callerError } = await admin.auth.getUser(token);
      if (callerError || !callerData?.user) return json({ error: "auth_required" }, 401);

      const { data: callerProfile } = await admin
        .from("noortok_users")
        .select("is_admin")
        .eq("user_id", callerData.user.id)
        .maybeSingle();
      if (!callerProfile?.is_admin) return json({ error: "forbidden" }, 403);

      const targetId = String(body.user_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(targetId)) return json({ error: "invalid_request" }, 400);

      const { data: targetUser } = await admin
        .from("noortok_users")
        .select("phone")
        .eq("user_id", targetId)
        .maybeSingle();
      const phone = targetUser?.phone;
      if (!phone) return json({ error: "no_phone" }, 400);

      const result = await issueCode(admin, phone, true);
      return json(result);
    }

    // --- Public request: send code ---
    if (body.action === "request") {
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (!phone) return json({ error: "invalid_request" }, 400);

      const ip = (req.headers.get("x-forwarded-for") ?? "anon").split(",")[0].trim();
      if (rateLimited(`req:${ip}`)) return json({ error: "rate_limited" }, 429);

      const result = await issueCode(admin, phone, false);
      return json(result);
    }

    // --- Public verify: check code and set new password ---
    if (body.action === "verify") {
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!phone || !code || !password) return json({ error: "invalid_request" }, 400);
      if (password.length < 6) return json({ error: "weak_password" }, 400);

      const ip = (req.headers.get("x-forwarded-for") ?? "anon").split(",")[0].trim();
      if (rateLimited(`verify:${ip}`)) return json({ error: "rate_limited" }, 429);

      const { data: records } = await admin
        .from("password_reset_otps")
        .select("id, code_hash, attempts, expires_at, consumed_at")
        .eq("phone", phone)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!records) return json({ error: "no_code" }, 400);
      if (records.consumed_at) return json({ error: "code_used" }, 400);
      if (new Date(records.expires_at).getTime() < Date.now()) return json({ error: "code_expired" }, 400);
      if (records.attempts >= 5) {
        await admin.from("password_reset_otps").update({ consumed_at: new Date().toISOString() }).eq("id", records.id);
        return json({ error: "too_many_attempts" }, 429);
      }

      const hash = await hashCode(code);
      if (hash !== records.code_hash) {
        await admin.from("password_reset_otps").update({ attempts: records.attempts + 1 }).eq("id", records.id);
        return json({ error: "invalid_code" }, 400);
      }

      // Mark consumed
      await admin.from("password_reset_otps").update({ consumed_at: new Date().toISOString() }).eq("id", records.id);

      // Find the auth user by their synthetic email and update password.
      const email = emailFromPhone(phone);
      const { data: list, error: listError } = await admin.auth.admin.listUsers({ perPage: 1, page: 1 });
      if (listError) {
        console.error("listUsers failed", listError);
        return json({ error: "server_error" }, 500);
      }
      // listUsers doesn't filter by email; search the retrieved page. For
      // small user bases this is fine; for larger ones we'd page through.
      const user = list.users.find((u) => u.email === email);
      if (!user) {
        // Fall back to a direct lookup via the users table mapping.
        const { data: userRow } = await admin.from("users").select("id").eq("email", email).maybeSingle();
        if (!userRow) return json({ error: "account_not_found" }, 404);
        const { error: updateError } = await admin.auth.admin.updateUserById(userRow.id, { password });
        if (updateError) {
          console.error("updateUserById failed", updateError);
          return json({ error: "update_failed" }, 502);
        }
        return json({ success: true });
      }
      const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password });
      if (updateError) {
        console.error("updateUserById failed", updateError);
        return json({ error: "update_failed" }, 502);
      }
      return json({ success: true });
    }

    return json({ error: "invalid_request" }, 400);
  } catch (err) {
    console.error("reset-password error", err);
    return json({ error: "server_error" }, 500);
  }
});

async function issueCode(
  admin: ReturnType<typeof createClient>,
  phone: string,
  byAdmin: boolean,
): Promise<{ success: boolean; dev_code?: string; error?: string }> {
  const code = generateCode();
  const codeHash = await hashCode(code);

  // Invalidate previous unconsumed codes for this phone.
  await admin
    .from("password_reset_otps")
    .update({ consumed_at: new Date().toISOString() })
    .eq("phone", phone)
    .is("consumed_at", null);

  const { error: insertError } = await admin.from("password_reset_otps").insert({
    phone,
    code_hash: codeHash,
    requested_by_admin: byAdmin,
  });
  if (insertError) {
    console.error("otp insert failed", insertError);
    return { success: false, error: "server_error" };
  }

  const smsResult = await sendSms(phone, `NoorTok: رمز استعادة كلمة المرور هو ${code}`);
  if (smsResult.ok) {
    return { success: true };
  }
  // No SMS provider configured — return the code for dev/testing.
  if (smsResult.error === "no_sms_provider") {
    return { success: true, dev_code: code };
  }
  return { success: false, error: smsResult.error ?? "send_failed" };
}
