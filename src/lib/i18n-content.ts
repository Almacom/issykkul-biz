/**
 * English / Kyrgyz versions of the migrated content, made by scripts/translate/translate.py:
 *   /i18n/<locale>/strings.json          {russian: translation} for short strings
 *   /i18n/<locale>/<kind>/<file>.json    {hashText(russian): translation} for long texts of one page
 * Lookups are by the Russian text itself, so a text edited after the last run shows in Russian
 * (and the page stays noindex) until the next run translates it.
 */
import type { Locale } from "@/i18n/routing";
import { readContent } from "./content";

/** FNV-1a 32 over UTF-8 + length — the same as fnv() in translate.py. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, "0")}_${s.length}`;
}

export type Translate = (s: string) => string | undefined;

/** A lookup for one page (`kind/file`, e.g. "stays/adilet"); undefined for Russian. */
export async function translator(locale: Locale, file?: string): Promise<Translate | undefined> {
  if (locale === "ru") return undefined;
  const [strings, page] = await Promise.all([
    readContent<Record<string, string>>(`/i18n/${locale}/strings.json`),
    file ? readContent<Record<string, string>>(`/i18n/${locale}/${file}.json`) : Promise.resolve(null),
  ]);
  if (!strings && !page) return () => undefined;
  return (s) => (s ? strings?.[s] ?? page?.[hashText(s)] : undefined);
}

/** Replace the strings at field paths like "rooms[].prices[].period" with their translations (copy). */
export function localize<T>(obj: T, fields: string[], tr: Translate): T {
  const out = structuredClone(obj);
  for (const f of fields) {
    const parts = f.match(/[^.[\]]+|\[\]/g) ?? [];
    const go = (o: unknown, i: number, set: (v: string) => void): void => {
      if (i === parts.length) {
        if (typeof o === "string") { const v = tr(o); if (v) set(v); }
        return;
      }
      const p = parts[i];
      if (p === "[]") {
        if (Array.isArray(o)) o.forEach((x, k) => go(x, i + 1, (v) => { o[k] = v; }));
      } else if (o && typeof o === "object" && p in o) {
        const rec = o as Record<string, unknown>;
        go(rec[p], i + 1, (v) => { rec[p] = v; });
      }
    };
    go(out, 0, () => {});
  }
  return out;
}

// must match STAY_FIELDS / ARTICLE_FIELDS in scripts/translate/translate.py
export const STAY_FIELDS = [
  "h1", "seoTitle", "seoDescription", "descriptionHtml", "foodHtml", "priceNote",
  "rooms[].name", "rooms[].description", "rooms[].prices[].period", "rooms[].prices[].per",
  "albums[].title", "info.location[].name", "info.locationNote", "info.rooms[].name", "info.rooms[].value",
  "info.roomsNote", "info.free[]", "info.paid[].name", "info.paid[].text",
];
export const ARTICLE_FIELDS = ["h1", "seoTitle", "seoDescription", "html", "faq[].q", "faq[].a", "albums[].title"];
export const INDEX_FIELDS = ["h1", "seoTitle", "seoDescription", "excerpt"];

const localePath = (locale: Locale, path: string) => (locale === "ru" ? path : `/${locale}${path === "/" ? "" : path}`);

/** Self canonical + hreflang to all three languages, for pages whose UI is fully translated (home, catalogue, pricing…). */
export function pageAlternates(locale: Locale, path: string) {
  return { canonical: localePath(locale, path), languages: { ru: path, en: localePath("en", path), ky: localePath("ky", path), "x-default": path } };
}

/**
 * canonical / hreflang / robots for a migrated page. Russian is always indexed; EN and KY are indexed
 * once translated (otherwise they show Russian text: noindex, canonical to the Russian page).
 */
export async function contentMeta(path: string, locale: Locale, isTranslated: (l: Locale) => Promise<boolean>) {
  const others = (["en", "ky"] as const);
  const done = Object.fromEntries(await Promise.all(others.map(async (l) => [l, await isTranslated(l)] as const))) as Record<"en" | "ky", boolean>;
  if (locale !== "ru" && !done[locale]) return { alternates: { canonical: path }, robots: { index: false, follow: true } };
  const languages: Record<string, string> = { ru: path, "x-default": path };
  for (const l of others) if (done[l]) languages[l] = localePath(l, path);
  return { alternates: { canonical: localePath(locale, path), languages } };
}
