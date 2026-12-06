import { SUPABASE_URL } from "@/lib/supabase-config";

/**
 * Same-origin proxy to Supabase (auth, REST, RPC, storage) for the browser client.
 * Some networks (mobile operators, Russia) cannot reach *.supabase.co, but they can reach www.issykkul.biz:
 * then sign-in hung on «…» and forms failed. Only the Supabase API is forwarded, nothing else.
 */
const HOP = ["host", "connection", "content-length", "accept-encoding", "cf-connecting-ip", "cf-ray", "cf-visitor", "cf-ipcountry", "x-forwarded-for", "x-forwarded-proto", "x-real-ip", "cookie"];

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const allowed = ["auth", "rest", "storage", "functions"];
  if (!path?.length || !allowed.includes(path[0])) return new Response("Not found", { status: 404 });
  const src = new URL(req.url);
  // public photos (cars, rooms, reviews, articles): served from the Cloudflare edge cache after the first request
  const isPhoto = req.method === "GET" && path[0] === "storage" && path.slice(1, 4).join("/") === "v1/object/public";
  const edge = isPhoto ? (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default : undefined;
  if (edge) {
    const hit = await edge.match(req.url).catch(() => undefined);
    if (hit) return hit;
  }
  const target = `${SUPABASE_URL}/${path.map(encodeURIComponent).join("/")}${src.search}`;
  const headers = new Headers(req.headers);
  for (const h of HOP) headers.delete(h);
  const hasBody = !["GET", "HEAD"].includes(req.method);
  const res = await fetch(target, { method: req.method, headers, body: hasBody ? await req.arrayBuffer() : undefined, redirect: "manual" });
  const out = new Headers(res.headers);
  for (const h of ["content-encoding", "content-length", "transfer-encoding", "set-cookie"]) out.delete(h);
  if (isPhoto && res.ok) {
    out.set("Cache-Control", "public, max-age=604800");
    out.delete("vary");
    const resp = new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
    if (edge) await edge.put(req.url, resp.clone()).catch(() => {});
    return resp;
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

export const GET = proxy, POST = proxy, PATCH = proxy, PUT = proxy, DELETE = proxy, HEAD = proxy, OPTIONS = proxy;
