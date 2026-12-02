import { NextResponse } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-config";

/**
 * POST /api/rebuild — the "Обновить сайт" button in /admin. Only admins: the caller's Supabase session is checked
 * and the role read from profiles. Then the GitHub workflow .github/workflows/rebuild.yml is started; it pushes an
 * empty commit and Cloudflare rebuilds the site (about 5–10 minutes).
 * Needs the Worker secret GH_REBUILD_TOKEN: a GitHub fine-grained token for this repository with "Actions: read and write".
 */
const REPO = "Almacom/issykkul-biz";

async function secret(name: string): Promise<string | undefined> {
  if (process.env[name]) return process.env[name];
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as Record<string, string | undefined>)[name];
  } catch {
    return undefined;
  }
}

export async function POST(req: Request) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const auth = { apikey: SUPABASE_KEY, Authorization: `Bearer ${jwt}` };
  const user = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: auth }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!user?.id) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const rows = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${user.id}`, { headers: auth }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  if (!["admin", "superadmin"].includes(rows?.[0]?.role)) return NextResponse.json({ error: "admins_only" }, { status: 403 });

  const token = await secret("GH_REBUILD_TOKEN");
  if (!token) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/rebuild.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "issykkul-biz-admin", "X-GitHub-Api-Version": "2022-11-28" },
    body: JSON.stringify({ ref: "main", inputs: { by: String(user.email ?? "admin").slice(0, 80) } }),
  }).catch(() => null);
  if (!res || res.status !== 204) return NextResponse.json({ error: "github_failed", status: res?.status ?? 0 }, { status: 502 });
  return NextResponse.json({ ok: true });
}
