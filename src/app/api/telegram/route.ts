import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-config";

/**
 * Telegram webhook for @IssykkulBizBot. The update is passed to the Supabase function tg_webhook together
 * with Telegram's secret header; the function checks the secret and links the chat or answers.
 * Always 200, otherwise Telegram keeps retrying.
 */
export async function POST(req: Request) {
  try {
    const update = await req.json();
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/tg_webhook`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_secret: req.headers.get("x-telegram-bot-api-secret-token") ?? "", p_update: update }),
    });
  } catch {}
  return new Response("ok");
}
