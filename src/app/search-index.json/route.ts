import { getArticle, getArticleIndex, getStayBySlug, getStayIndex, getVillages } from "@/lib/content";
import { searchKey } from "@/lib/search";

/**
 * Site-wide search index, built once at build time and searched in the visitor's browser (/search),
 * so searching costs the worker nothing. Each entry: kind, title, url, a short snippet and a
 * transliterated key of the title and of the text.
 */
export const dynamic = "force-static";

export type SearchKind = "stay" | "village" | "excursion" | "beach" | "route" | "article";
export interface SearchEntry { k: SearchKind; t: string; u: string; s: string; p?: string | null; tk: string; xk: string }

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

function kindOf(section: string): SearchKind {
  if (section === "guide/sela") return "village";
  if (section === "guide/ekskursii") return "excursion";
  if (section === "guide/plyazhi") return "beach";
  if (section === "guide/kak-dobratsya" || section === "transfers") return "route";
  return "article";
}

export async function GET() {
  const [stays, articles, villages] = await Promise.all([getStayIndex(), getArticleIndex(), getVillages()]);
  const out: SearchEntry[] = [];

  for (const s of stays) {
    const full = await getStayBySlug(s.slug);
    const v = villages.find((x) => x.slug === s.village);
    const extra = [
      v ? Object.values(v.name).join(" ") : "",
      ...(full?.info?.free ?? []),
      ...(full?.info?.paid ?? []).map((p) => p.name),
      ...(full?.albums ?? []).map((a) => a.title),
      plain(full?.descriptionHtml ?? "").slice(0, 600),
    ].join(" ");
    out.push({ k: "stay", t: s.name, u: `/stays/${s.slug}`, s: v?.name.ru ?? "", p: s.photo, tk: searchKey(s.name), xk: searchKey(extra) });
  }

  for (const a of articles) {
    if (a.path === "/otzyvy" || a.path.startsWith("/otzyvy/")) continue;
    const full = await getArticle(a.path);
    const text = plain(full?.html ?? "").slice(0, 1500);
    out.push({ k: kindOf(a.section), t: a.h1, u: a.path, s: (a.excerpt ?? "").slice(0, 140), p: a.photo ?? null, tk: searchKey(a.h1), xk: searchKey(`${a.seoTitle} ${text}`) });
  }

  return Response.json(out, { headers: { "Cache-Control": "public, max-age=3600" } });
}
