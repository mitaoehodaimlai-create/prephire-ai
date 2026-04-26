import type { Handler, HandlerEvent } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

// Table name → Supabase table mapping
const TABLE_MAP: Record<string, string> = {
  Access_Log:      "access_logs",
  Session_Log:     "session_logs",
  Answer_Log:      "answer_logs",
  Analysis_Report: "analysis_reports",
  Intro_Log:       "intro_logs",
};

export const handler: Handler = async (event: HandlerEvent) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  const supabaseUrl  = process.env.SUPABASE_URL;
  const supabaseKey  = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    // Graceful degradation — log warning but don't break the app
    console.warn("Supabase env vars missing — skipping DB log");
    return { statusCode: 200, body: JSON.stringify({ ok: true, skipped: true }) };
  }

  try {
    const payload = JSON.parse(event.body || "{}");
    const { sheet, ...data } = payload;
    const table = TABLE_MAP[sheet] || "misc_logs";

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { error } = await supabase.from(table).insert([
      { ...data, logged_at: new Date().toISOString() },
    ]);

    if (error) {
      console.error("Supabase insert error:", error);
      return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true }),
    };
  } catch (err) {
    console.error("db-log function error:", err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Internal server error" }),
    };
  }
};
