import type { MetadataRoute } from "next";
import { getArticle, getArticleIndex, getStayBySlug, getStayIndex } from "@/lib/content";
import { SITE_URL } from "@/lib/site";

/** Russian pages, plus the EN/KY versions that are translated (the others are noindex). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [stays, articles] = await Promise.all([getStayIndex(), getArticleIndex()]);
  const paths = [...new Set(["/", "/stays", "/guide", "/transfers", "/pricing", ...stays.map((s) => `/stays/${s.slug}`), ...articles.map((a) => a.path)])];
  const priority = (p: string) => (p === "/" ? 1 : p.startsWith("/stays/") ? 0.8 : 0.6);
  const out: MetadataRoute.Sitemap = paths.map((p) => ({ url: `${SITE_URL}${p === "/" ? "" : p}`, priority: priority(p) }));
  for (const locale of ["en", "ky"] as const) {
    for (const p of ["/", "/stays", "/transfers", "/pricing"]) out.push({ url: `${SITE_URL}/${locale}${p === "/" ? "" : p}`, priority: priority(p) * 0.8 });
    for (const s of stays) if ((await getStayBySlug(s.slug, locale))?.translated) out.push({ url: `${SITE_URL}/${locale}/stays/${s.slug}`, priority: 0.6 });
    for (const a of articles) if ((await getArticle(a.path, locale))?.translated) out.push({ url: `${SITE_URL}/${locale}${a.path}`, priority: 0.5 });
  }
  return out;
}
