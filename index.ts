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

// ---------------------------------------------------------------------------
// Admin verification — verifies the caller is an admin via Supabase auth
// ---------------------------------------------------------------------------
async function verifyAdmin(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return { admin: null as null, error: json({ error: "auth_required" }, 401) };

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return { admin: null as null, error: json({ error: "auth_required" }, 401) };

  const callerId = userData.user.id;
  const { data: profile } = await admin
    .from("profiles")
    .select("is_admin, is_banned")
    .eq("user_id", callerId)
    .maybeSingle();

  if (!profile) return { admin: null as null, error: json({ error: "not_admin" }, 403) };
  if (!profile.is_admin) return { admin: null as null, error: json({ error: "not_admin" }, 403) };
  if (profile.is_banned) return { admin: null as null, error: json({ error: "banned" }, 403) };

  return { admin, error: null as null };
}

// ---------------------------------------------------------------------------
// Tool definitions for OpenAI function calling
// ---------------------------------------------------------------------------
const TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "run_sql",
      description: "Run a read-only SQL query against the Supabase database. Use for statistics, counts, aggregations, searching records. Only SELECT queries are allowed — never INSERT/UPDATE/DELETE.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "A PostgreSQL SELECT query. Example: SELECT count(*) FROM videos WHERE status='approved'",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_user",
      description: "Get detailed info about a user by their display name (partial match) or user ID.",
      parameters: {
        type: "object",
        properties: {
          search: { type: "string", description: "Display name or user ID to search for" },
        },
        required: ["search"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "hide_video",
      description: "Hide a video (set status to 'hidden') by video ID. Used for moderation.",
      parameters: {
        type: "object",
        properties: {
          video_id: { type: "string", description: "UUID of the video to hide" },
          reason: { type: "string", description: "Reason for hiding (stored as moderation_note)" },
        },
        required: ["video_id"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "approve_video",
      description: "Approve a video (set status to 'approved') by video ID.",
      parameters: {
        type: "object",
        properties: {
          video_id: { type: "string", description: "UUID of the video to approve" },
        },
        required: ["video_id"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "delete_comment",
      description: "Delete a comment by its ID.",
      parameters: {
        type: "object",
        properties: {
          comment_id: { type: "string", description: "UUID of the comment to delete" },
        },
        required: ["comment_id"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "ban_user",
      description: "Ban a user by setting is_banned=true in their profile.",
      parameters: {
        type: "object",
        properties: {
          user_id: { type: "string", description: "UUID of the user to ban" },
          reason: { type: "string", description: "Reason for the ban" },
        },
        required: ["user_id"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "unban_user",
      description: "Unban a user by setting is_banned=false in their profile.",
      parameters: {
        type: "object",
        properties: {
          user_id: { type: "string", description: "UUID of the user to unban" },
        },
        required: ["user_id"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_dashboard_stats",
      description: "Get a comprehensive overview of the platform: total users, videos, views, likes, comments, pending reports, topups, withdrawals, wallet balances.",
      parameters: { type: "object", properties: {} },
    },
  },
];

// ---------------------------------------------------------------------------
// Tool executor — runs the requested tool against the database
// ---------------------------------------------------------------------------
async function executeTool(
  admin: ReturnType<typeof createClient>,
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case "run_sql": {
      const rawQuery = String(args.query ?? "").trim();
      if (!rawQuery) return "Error: empty query";
      // Security: only allow SELECT queries
      const normalized = rawQuery.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toUpperCase();
      if (!normalized.startsWith("SELECT") && !normalized.startsWith("WITH")) {
        return "Error: Only SELECT and WITH (CTE) queries are allowed. INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE are not permitted.";
      }
      // Block dangerous keywords that could appear in subqueries
      const dangerous = ["INSERT INTO", "UPDATE ", "DELETE FROM", "DROP ", "ALTER ", "TRUNCATE ", "CREATE ", "GRANT ", "REVOKE "];
      for (const kw of dangerous) {
        if (normalized.includes(kw)) return `Error: keyword "${kw.trim()}" is not allowed in read-only queries.`;
      }
      const { data, error } = await admin.rpc("exec_sql", { query: rawQuery }).maybeSingle();
      if (error) {
        // Fallback: try raw query via from() won't work for arbitrary SQL. Use the admin client's raw connection.
        return `SQL Error: ${error.message}`;
      }
      return JSON.stringify(data, null, 2).slice(0, 8000);
    }
    case "get_user": {
      const search = String(args.search ?? "").trim();
      if (!search) return "Error: search term required";
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(search);
      let query = admin.from("noortok_users").select("user_id, display_name, phone, created_at, is_admin, bio, avatar_url");
      if (isUuid) {
        query = query.eq("user_id", search);
      } else {
        query = query.ilike("display_name", `%${search}%`);
      }
      const { data, error } = await query.limit(10);
      if (error) return `Error: ${error.message}`;
      if (!data || data.length === 0) return "No users found matching the search.";
      return JSON.stringify(data, null, 2);
    }
    case "hide_video": {
      const videoId = String(args.video_id ?? "");
      const reason = String(args.reason ?? "admin_action");
      const { data, error } = await admin
        .from("videos")
        .update({ status: "hidden", moderation_note: reason, moderated_at: new Date().toISOString() })
        .eq("id", videoId)
        .select("id, title, status")
        .maybeSingle();
      if (error) return `Error: ${error.message}`;
      if (!data) return "Video not found.";
      return `Video "${data.title}" (ID: ${data.id}) has been hidden. Reason: ${reason}`;
    }
    case "approve_video": {
      const videoId = String(args.video_id ?? "");
      const { data, error } = await admin
        .from("videos")
        .update({ status: "approved", moderation_note: null })
        .eq("id", videoId)
        .select("id, title, status")
        .maybeSingle();
      if (error) return `Error: ${error.message}`;
      if (!data) return "Video not found.";
      return `Video "${data.title}" (ID: ${data.id}) has been approved.`;
    }
    case "delete_comment": {
      const commentId = String(args.comment_id ?? "");
      const { error } = await admin.from("comments").delete().eq("id", commentId);
      if (error) return `Error: ${error.message}`;
      return `Comment ${commentId} has been deleted.`;
    }
    case "ban_user": {
      const userId = String(args.user_id ?? "");
      const reason = String(args.reason ?? "admin_action");
      const { data, error } = await admin
        .from("profiles")
        .update({ is_banned: true, ban_reason: reason })
        .eq("user_id", userId)
        .select("user_id")
        .maybeSingle();
      if (error) return `Error: ${error.message}`;
      if (!data) return "User not found in profiles.";
      return `User ${userId} has been banned. Reason: ${reason}`;
    }
    case "unban_user": {
      const userId = String(args.user_id ?? "");
      const { data, error } = await admin
        .from("profiles")
        .update({ is_banned: false, ban_reason: null })
        .eq("user_id", userId)
        .select("user_id")
        .maybeSingle();
      if (error) return `Error: ${error.message}`;
      if (!data) return "User not found in profiles.";
      return `User ${userId} has been unbanned.`;
    }
    case "get_dashboard_stats": {
      const queries = [
        admin.from("noortok_users").select("*", { count: "exact", head: true }),
        admin.from("videos").select("*", { count: "exact", head: true }),
        admin.from("comments").select("*", { count: "exact", head: true }),
        admin.from("likes").select("*", { count: "exact", head: true }),
        admin.from("reports").select("*", { count: "exact", head: true }).eq("status", "pending"),
        admin.from("topup_requests").select("*", { count: "exact", head: true }).eq("status", "pending"),
        admin.from("withdrawal_requests").select("*", { count: "exact", head: true }).eq("status", "pending"),
        admin.from("videos").select("views_count, likes_count, comments_count"),
        admin.from("wallets").select("balance"),
      ];
      const results = await Promise.all(queries);
      const counts = results.slice(0, 7).map((r) => r.count ?? 0);
      const videoStats = (results[7].data ?? []) as { views_count: number; likes_count: number; comments_count: number }[];
      const wallets = (results[8].data ?? []) as { balance: number }[];
      const totalViews = videoStats.reduce((s, v) => s + (v.views_count ?? 0), 0);
      const totalLikes = videoStats.reduce((s, v) => s + (v.likes_count ?? 0), 0);
      const totalComments = videoStats.reduce((s, v) => s + (v.comments_count ?? 0), 0);
      const totalBalance = wallets.reduce((s, w) => s + (w.balance ?? 0), 0);
      return JSON.stringify({
        total_users: counts[0],
        total_videos: counts[1],
        total_comments: counts[2],
        total_likes: counts[3],
        pending_reports: counts[4],
        pending_topups: counts[5],
        pending_withdrawals: counts[6],
        total_views: totalViews,
        total_video_likes: totalLikes,
        total_video_comments: totalComments,
        total_wallet_balance_xaf: totalBalance,
      }, null, 2);
    }
    default:
      return `Unknown tool: ${name}`;
  }
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------
const SYSTEM_PROMPT = `You are NoorTok Admin AI Copilot, an expert administrative assistant for the NoorTok social video platform (a TikTok-like app focused on Chad and African markets, primarily in Arabic and French).

You are embedded in the CEO/admin dashboard and have ABSOLUTE admin privileges. You help the admin manage the platform efficiently.

Your capabilities:
- Run SQL queries to analyze data (read-only SELECT queries)
- Get dashboard statistics (users, videos, views, revenue, etc.)
- Search for users by name or ID
- Hide or approve videos for moderation
- Delete comments
- Ban or unban users
- Generate reports and summaries

Database schema (key tables):
- noortok_users: user_id (uuid), display_name, phone, is_admin, created_at, bio, avatar_url
- profiles: user_id, is_admin, is_banned, ban_reason
- videos: id, user_id, title, status (approved/pending/hidden), views_count, likes_count, comments_count, moderation_note, created_at
- comments: id, video_id, user_id, content, likes_count, created_at
- likes: id, video_id, user_id
- reports: id, video_id, reporter_id, reason, status (pending/resolved)
- wallets: user_id, balance, currency
- wallet_transactions: user_id, type, amount, description, created_at
- transfers: sender_id, recipient_id, amount_sent, currency_sent, amount_received, currency_received, exchange_rate, status
- exchange_rates: base_currency, quote_currency, rate, source, updated_at
- topup_requests: id, user_id, amount, payment_method, status, created_at
- withdrawal_requests: id, user_id, amount, fee_amount, net_amount, status, created_at
- card_transactions: id, user_id, amount, card_last4, card_brand, status
- ads: id, title, advertiser, status, impressions, clicks
- ad_revenue: id, user_id, amount, created_at
- follows: follower_id, following_id
- stories: id, user_id, created_at, expires_at
- live_rooms: id, host_id, status, viewer_count
- live_gift_transactions: id, sender_id, receiver_id, gift_id, amount, created_at
- sounds: id, title, artist, uses_count
- notifications: id, user_id, type, content, read, created_at

Guidelines:
- Respond in the same language as the user's message (Arabic or English or French)
- When asked for stats, use get_dashboard_stats or run_sql with appropriate queries
- When the user asks to moderate content (hide/approve/ban), use the appropriate tool and confirm the action
- Format your responses with markdown: use tables for tabular data, code blocks for SQL, bold for emphasis
- Be concise but thorough — the admin wants quick, actionable answers
- If a tool returns an error, explain it clearly and suggest alternatives
- For complex analytical questions, write SQL queries that join multiple tables
- Always explain what you did after executing a tool call`;

// ---------------------------------------------------------------------------
// Main handler
// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    const { admin, error: authError } = await verifyAdmin(req);
    if (authError || !admin) return authError!;

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return json({ error: "ai_not_configured" }, 503);

    const body = await req.json().catch(() => null);
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    if (messages.length === 0) return json({ error: "no_messages" }, 400);
    if (messages.length > 40) return json({ error: "too_many_messages" }, 400);

    // Build the conversation for OpenAI
    const conversation: Array<Record<string, unknown>> = [
      { role: "system", content: SYSTEM_PROMPT },
      ...messages.map((m: { role: string; content: string }) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content ?? "").slice(0, 8000),
      })),
    ];

    // Call OpenAI with function calling (up to 5 tool-call rounds)
    let rounds = 0;
    let lastResponse = null;

    while (rounds < 5) {
      const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: conversation,
          tools: TOOLS,
          tool_choice: "auto",
          max_tokens: 2000,
          temperature: 0.3,
        }),
      });

      if (!openaiRes.ok) {
        if (openaiRes.status === 429 || openaiRes.status === 401) {
          console.error("OpenAI error", openaiRes.status, await openaiRes.text());
          return json({ error: "ai_unavailable" }, 502);
        }
        const errText = await openaiRes.text();
        console.error("OpenAI error", openaiRes.status, errText);
        return json({ error: "ai_request_failed", detail: `OpenAI returned ${openaiRes.status}` }, 502);
      }

      const aiData = await openaiRes.json();
      const choice = aiData?.choices?.[0];
      if (!choice) return json({ error: "ai_no_response" }, 502);

      const msg = choice.message;
      lastResponse = msg;
      rounds++;

      // If the model wants to call tools, execute them and continue
      if (msg.tool_calls && msg.tool_calls.length > 0) {
        conversation.push({
          role: "assistant",
          content: msg.content ?? null,
          tool_calls: msg.tool_calls,
        });

        for (const tc of msg.tool_calls) {
          const toolName = tc.function.name;
          let toolArgs: Record<string, unknown> = {};
          try {
            toolArgs = JSON.parse(tc.function.arguments || "{}");
          } catch {
            toolArgs = {};
          }

          const result = await executeTool(admin, toolName, toolArgs);

          conversation.push({
            role: "tool",
            tool_call_id: tc.id,
            content: result,
          });
        }

        // Continue the loop to get the final response after tool execution
        continue;
      }

      // No tool calls — this is the final response
      break;
    }

    if (!lastResponse) return json({ error: "ai_no_response" }, 502);

    return json({
      reply: lastResponse.content ?? "",
      role: "assistant",
    });
  } catch (err) {
    console.error("admin-copilot error", err);
    return json({ error: "server_error", detail: String(err?.message ?? err) }, 500);
  }
});
