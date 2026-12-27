import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import REDIRECTS from "./lib/redirects.json";

const intl = createMiddleware(routing);
const MAP = REDIRECTS as Record<string, string | null>;
const CANONICAL_HOST = "www.issykkul.biz";
const IMAGE_BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://img.issykkul.biz";

const GONE_HTML = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Страница удалена · Issykkul.Biz</title>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 16px;color:#0D2A31"><h1>Страница удалена</h1>
<p>Этой страницы больше нет на сайте.</p><p><a href="/" style="color:#0E8A8C">Перейти на главную Issykkul.Biz</a></p></body></html>`;

function permanent(req: NextRequest, to: string) {
  const url = req.nextUrl.clone();
  const [p, q] = to.split("?");
  url.pathname = p;
  url.search = q ? `?${q}` : "";
  return NextResponse.redirect(url, 301);
}

const CATALOG_FILTERS: [RegExp, string][] = [
  [/^chast/, "/chastnyy-sektor"],
  [/^mini/, "/mini-pansionaty"],
  [/^pansion/, "/pansionaty"],
  [/^kottedj|^kottedzh/, "/kottedzhi"],
  [/^sanator/, "/sanatorii"],
  [/^otel|^gostinic|^hotel/, "/oteli"],
  [/^baz|^tsentr|^centr|^co_|^pansionat_baz/, "/tsentry-otdykha"],
];

// sections of the old site that have no page of their own in the map
const OLD_SECTIONS: Record<string, string> = {
  "/katalog": "/stays", "/polnyyy-katalog": "/stays",
  "/katalog/chastnyyy-sektor": "/chastnyy-sektor", "/katalog/chastnyyy_sektor": "/chastnyy-sektor",
  "/katalog/mini-pansionatyy": "/mini-pansionaty", "/katalog/pansionatyy": "/pansionaty", "/pansionatyy": "/pansionaty",
  "/katalog/kottedjyy": "/kottedzhi", "/katalog/sanatorii": "/sanatorii", "/katalog/oteli": "/oteli",
  "/katalog/tsentryy-otdyyha": "/tsentry-otdykha", "/katalog/tsentryy_otdyyha": "/tsentry-otdykha", "/katalog/doma_otdyyha": "/tsentry-otdykha",
  "/otdyyh-na-issyyk-kule": "/guide/otdyh-na-issyk-kule", "/issyyk-kul6": "/guide/issyk-kul",
  "/podrobnosti-stat6ja": "/guide", "/katalog_statey": "/guide", "/katalog-statey": "/guide", "/otzyyvyy": "/otzyvy",
};
// first path segments that exist only on the old site: junk under them (/self.close (), /www.issykkul.biz…) is resolved too
const OLD_ROOTS = new Set(["katalog", "polnyyy-katalog", "issyyk-kul6", "otdyyh-na-issyyk-kule", "otzyyvyy", "podrobnosti-stat6ja",
  "katalog_statey", "katalog-statey", "pansionatyy", "zakaz_taksi_na_issyyk-kul6", "zakaz-taks-na-issyyk-kul6"]);

/** DotNetNuke served one page under several parent paths (/issyyk-kul6/ekskursii/x.aspx and /ekskursii/x.aspx):
 * old page name → its new page, only when every old URL with that name leads to the same page. */
const BY_NAME: Record<string, string | null> = {};
for (const [k, v] of Object.entries(MAP)) {
  const m = /\/([^/?]+\.aspx)$/.exec(k);
  if (!m || !v) continue;
  BY_NAME[m[1]] = m[1] in BY_NAME && BY_NAME[m[1]] !== v ? null : v;
}

/** A broken or cut old URL (Google keeps them: /issyyk-kul6/e, /katalog/sanatorii/avrora/self.close (), /otdyyh-na-issyyk-kule/karta-is-,
 * /aviabiletyy_v_bishkek.aspx): the nearest old page that we know — the same path with "_" as "-", a cut last segment completed,
 * else its parent, and so on up. */
function nearestOld(path: string): string | null {
  let p = path.replace(/\.aspx.*$/, "").replace(/\/+$/, "");
  let first = true;
  while (p.length > 1) {
    const alt = p.replace(/_+$/, "").replace(/_/g, "-");
    for (const k of [p + ".aspx", p, alt + ".aspx", alt]) if (MAP[k]) return MAP[k] as string;
    if (OLD_SECTIONS[p]) return OLD_SECTIONS[p];
    // a cut last segment (…/karta-is-): the only old page that starts with it
    const seg = p.slice(p.lastIndexOf("/") + 1).replace(/-+$/, "");
    if (first && seg.length >= 5) {
      const base = p.slice(0, p.lastIndexOf("/") + 1) + seg;
      const hits = Object.keys(MAP).filter((k) => k.startsWith(base) && MAP[k] && !k.slice(base.length).includes("/"));
      if (hits.length === 1) return MAP[hits[0]] as string;
    }
    first = false;
    const cut = p.lastIndexOf("/");
    if (cut <= 0) break;
    p = p.slice(0, cut);
  }
  return null;
}

/** Old DotNetNuke URLs (.aspx, ?revpage=…) → new pages; removed pages → 410. */
function legacy(req: NextRequest): NextResponse | null {
  const { pathname, search } = req.nextUrl;
  const lower = pathname.toLowerCase();

  // old photo URLs → photo storage (only once photos live elsewhere, to avoid a loop)
  if (lower.startsWith("/portals/") && IMAGE_BASE && !IMAGE_BASE.includes(CANONICAL_HOST)) {
    let key = lower;
    try { key = encodeURI(decodeURIComponent(pathname).toLowerCase()); } catch {}
    return NextResponse.redirect(IMAGE_BASE + key, 301);
  }
  const oldRoot = OLD_ROOTS.has(lower.split("/")[1] ?? "");
  if (!lower.endsWith(".aspx") && !lower.includes(".aspx/") && !MAP[lower]) {
    if (!oldRoot) return null;
    const to = nearestOld(lower);
    return to ? permanent(req, to) : null;
  }

  let q = search.toLowerCase();
  try { q = decodeURIComponent(q); } catch {}
  const withQuery = lower + q;
  const key = withQuery in MAP ? withQuery : lower in MAP ? lower : null;
  if (key === null) {
    // old catalog filters (/polnyyy-katalog/filter/<type>[-options].aspx) → category landing by the type word
    if (lower.startsWith("/polnyyy-katalog/filter/")) {
      const f = lower.slice(24);
      const to = CATALOG_FILTERS.find(([re]) => re.test(f))?.[1] ?? "/stays";
      return permanent(req, to);
    }
    // DotNetNuke home page (/Default.aspx, /Home.aspx, /tabid/36/Default.aspx). Only the home tab: an unknown
    // /tabid/N/ or ?tabid=N must stay a 404 — sending it home is a "soft 404" (Yandex.Webmaster flags it).
    const tab = /^\/tabid\/(\d+)\/(default|home)\.aspx$/.exec(lower)?.[1] ?? (/^\/(default|home)\.aspx$/.test(lower) ? (/[?&]tabid=(\d+)/.exec(q)?.[1] ?? "36") : null);
    if (tab === "36") return permanent(req, "/");
    if (lower === "/sitemap.aspx") return permanent(req, "/sitemap.xml");
    if (lower === "/login.aspx") return permanent(req, "/login");
    // old yearly price pages (/tsenyy-2025.aspx?page=…, any year) → the prices landing
    if (/^\/tseny+-\d{4}\.aspx$/.test(lower)) return permanent(req, "/tseny");
    const byName = BY_NAME[lower.slice(lower.lastIndexOf("/") + 1)];
    if (byName) return permanent(req, byName);
    const near = nearestOld(lower);
    if (near) return permanent(req, near);
    // unknown old page: a real 404 (a redirect to the home page is a "soft 404" for Yandex and Google)
    return null;
  }
  const target = MAP[key];
  if (target === null) return new NextResponse(GONE_HTML, { status: 410, headers: { "content-type": "text/html; charset=utf-8" } });
  return permanent(req, target);
}

// new-site pages that were merged into another one (301, with or without a locale prefix)
const MOVED: Record<string, string> = { "/arenda-avto-karakol": "/arenda-avto" };

export default function middleware(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  if (host === "issykkul.biz") {
    const url = req.nextUrl.clone();
    url.host = CANONICAL_HOST;
    url.port = "";
    url.protocol = "https:";
    return NextResponse.redirect(url, 301);
  }
  const m = /^(\/(?:en|ky))?(\/[^?]*?)\/?$/.exec(req.nextUrl.pathname);
  if (m && MOVED[m[2]]) return permanent(req, `${m[1] ?? ""}${MOVED[m[2]]}`);
  const res = legacy(req) ?? intl(req);
  // test addresses (*.workers.dev, localhost) must never be indexed: they duplicate the real site
  if (host !== CANONICAL_HOST) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  // all pages, plus old .aspx and /Portals/ URLs (they contain a dot, so the first rule skips them)
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)", "/(.*\\.aspx.*)", "/(Portals|portals)/(.*)",
    "/(katalog|polnyyy-katalog|issyyk-kul6|otdyyh-na-issyyk-kule|otzyyvyy|podrobnosti-stat6ja|katalog_statey|katalog-statey|pansionatyy|zakaz_taksi_na_issyyk-kul6)/(.*)"],
};
