import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const BLOCKING_CATEGORIES = [
  "sexual",
  "sexual/minors",
  "violence/graphic",
  "self-harm/intent",
  "self-harm/instructions",
  "hate/threatening",
  "harassment/threatening",
  "illicit/violent",
];
const SEXUAL_SCORE_THRESHOLD = 0.35;
const MAX_FRAMES = 4;
const MAX_FRAME_CHARS = 1_500_000;

type ModerationResult = {
  flagged: boolean;
  categories: Record<string, boolean>;
  category_scores: Record<string, number>;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function moderate(apiKey: string, text: string, imageUrl: string | null): Promise<ModerationResult> {
  const input: unknown[] = [];
  if (text) input.push({ type: "text", text });
  if (imageUrl) input.push({ type: "image_url", image_url: { url: imageUrl } });
  const res = await fetch("https://api.openai.com/v1/moderations", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "omni-moderation-latest", input }),
  });
  if (!res.ok) throw new Error(`moderation request failed: ${res.status}`);
  const data = await res.json();
  const result = data?.results?.[0];
  if (!result || typeof result.categories !== "object") throw new Error("unexpected moderation response");
  return result as ModerationResult;
}

function blockingHits(result: ModerationResult): string[] {
  const hits = BLOCKING_CATEGORIES.filter((c) => result.categories?.[c]);
  if (!hits.includes("sexual") && (result.category_scores?.["sexual"] ?? 0) >= SEXUAL_SCORE_THRESHOLD) {
    hits.push("sexual");
  }
  return hits;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData?.user) return json({ error: "auth_required" }, 401);
    const callerId = userData.user.id;

    const body = await req.json().catch(() => null);
    const videoId = typeof body?.video_id === "string" ? body.video_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(videoId)) return json({ error: "invalid_request" }, 400);

    const frames: string[] = Array.isArray(body?.frames)
      ? body.frames
          .filter((f: unknown): f is string =>
            typeof f === "string" && f.startsWith("data:image/jpeg;base64,") && f.length <= MAX_FRAME_CHARS)
          .slice(0, MAX_FRAMES)
      : [];

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return json({ status: "skipped" });

    const { data: claimed, error: claimError } = await admin
      .from("videos")
      .update({ ai_scanned_at: new Date().toISOString() })
      .eq("id", videoId)
      .eq("user_id", callerId)
      .is("ai_scanned_at", null)
      .select("id, title, status, image_url, poster_url, video_url")
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return json({ status: "already_scanned" });

    const storagePrefix = `${supabaseUrl}/storage/v1/object/public/videos/`;
    const storedImage = [claimed.poster_url, claimed.image_url].find(
      (u: string | null) => typeof u === "string" && u.startsWith(storagePrefix) && u !== claimed.video_url,
    ) ?? null;

    const images = [...(storedImage ? [storedImage] : []), ...frames];
    const caption = String(claimed.title ?? "").slice(0, 2000);

    let results: ModerationResult[];
    try {
      const jobs = images.length > 0
        ? images.map((img, i) => moderate(apiKey, i === 0 ? caption : "", img))
        : [moderate(apiKey, caption, null)];
      results = await Promise.all(jobs);
    } catch (err) {
      console.error("moderation failed", err);
      await admin.from("videos").update({ ai_scanned_at: null }).eq("id", videoId);
      return json({ status: "error" }, 502);
    }

    const hits = [...new Set(results.flatMap(blockingHits))];

    if (hits.length === 0) {
      await admin.from("videos").update({ ai_scan_categories: [] }).eq("id", videoId);
      return json({ status: claimed.status === "hidden" ? "hidden" : "clean" });
    }

    const update: Record<string, unknown> = { ai_scan_categories: hits };
    if (claimed.status !== "hidden") {
      update.status = "hidden";
      update.moderation_note = "auto_flagged_ai";
      update.moderated_at = new Date().toISOString();
    }
    const { error: hideError } = await admin.from("videos").update(update).eq("id", videoId);
    if (hideError) throw hideError;

    return json({ status: "hidden" });
  } catch (err) {
    console.error("moderate-video error", err);
    return json({ error: "server_error" }, 500);
  }
});
