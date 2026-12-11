"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { matches } from "@/lib/search";
import { Money } from "./Currency";

/** What the browser needs to filter and sort one card (the card itself is rendered on the server). */
export interface CatalogItem {
  slug: string; village: string | null; type: string; price: number | null; rating: number | null;
  reviews: number; addedAt: string; oldId: number; name: string; rank: number;
}

export const PAGE_SIZE = 24;
const MAX_PRICE = 20000;
const SORT_KEYS = ["cheap", "expensive", "rating", "reviews", "newest"] as const;
type SortKey = (typeof SORT_KEYS)[number];

const SORTS: Record<SortKey, (a: CatalogItem, b: CatalogItem) => number> = {
  cheap: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
  expensive: (a, b) => (b.price ?? -1) - (a.price ?? -1),
  rating: (a, b) => (b.reviews >= 3 ? b.rating ?? 0 : 0) - (a.reviews >= 3 ? a.rating ?? 0 : 0) || b.reviews - a.reviews,
  reviews: (a, b) => b.reviews - a.reviews,
  newest: (a, b) => b.addedAt.localeCompare(a.addedAt) || b.oldId - a.oldId,
};

/**
 * The stays catalogue (/stays) filtered, sorted and paged in the browser: the page itself is static (all cards are
 * rendered once at build time, see src/app/[locale]/stays/page.tsx), so filters cost the server nothing.
 * The filters live in the URL (?village=&type=&max=&q=&sort=&page=&view=), as before.
 */
export function StayCatalog({ items, villages, types, villageNames, map, compact, children }: {
  items: CatalogItem[];
  villages: { slug: string; name: string }[];
  types: { key: string; label: string }[];
  /** village slug → its names in all languages (for the name search) */
  villageNames: Record<string, string[]>;
  map?: React.ReactNode;
  /** category landings (/oteli, /tseny…): the page has its own H1 and no map, show only the count */
  compact?: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const grid = useRef<HTMLDivElement>(null);

  const sort = (SORT_KEYS as readonly string[]).includes(sp.get("sort") ?? "") ? (sp.get("sort") as SortKey) : "";
  const village = sp.get("village") ?? "";
  const type = sp.get("type") ?? "";
  const max = Math.min(Number(sp.get("max")) || MAX_PRICE, MAX_PRICE);
  const view = sp.get("view") === "map" ? "map" : "list";
  const urlQ = (sp.get("q") ?? "").trim().slice(0, 60);
  const [q, setQ] = useState(urlQ);
  useEffect(() => setQ(urlQ), [urlQ]);

  const shown = useMemo(() => items
    .filter((s) => (!village || s.village === village) && (!type || s.type === type) && (max >= MAX_PRICE || (s.price ?? 0) <= max))
    .filter((s) => !urlQ || matches(urlQ, s.name, ...(villageNames[s.village ?? ""] ?? [])))
    .sort(sort ? SORTS[sort] : (a, b) => a.rank - b.rank), [items, village, type, max, urlQ, sort, villageNames]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(sp.get("page")) || 1), pages);

  // show this page's cards in this order, hide the rest
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const pos = new Map(shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((s, i) => [s.slug, i]));
    for (const card of Array.from(el.children) as HTMLElement[]) {
      const i = pos.get(card.dataset.slug ?? "");
      card.hidden = i === undefined;
      card.style.order = i === undefined ? "" : String(i);
    }
  }, [shown, page]);

  /** Change the URL (no page reload; the server is not asked). */
  const set = (patch: Record<string, string | null>, scrollTop = false) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) if (v) next.set(k, v); else next.delete(k);
    if (!("page" in patch)) next.delete("page");
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      {compact ? <p className="note">{t("stays.found", { count: shown.length })}</p> : <div className="sec-head">
        <div><h1 style={{ fontSize: "clamp(22px,3vw,34px)" }}>{t("stays.title")}</h1><p>{t("stays.found", { count: shown.length })}</p></div>
        <div className="tabs">
          <a href="#" className={view === "list" ? "on" : undefined} onClick={(e) => { e.preventDefault(); set({ view: null, page: sp.get("page") }); }}>{t("stays.list")}</a>
          <a href="#" className={view === "map" ? "on" : undefined} onClick={(e) => { e.preventDefault(); set({ view: "map", page: sp.get("page") }); }}>{t("stays.map")}</a>
        </div>
      </div>}
      <div className="cat">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
          <div>
            <h4>{t("stays.sortBy")}</h4>
            <select value={sort} onChange={(e) => set({ sort: e.target.value || null })}>
              <option value="">{t("stays.sort.recommended")}</option>
              {SORT_KEYS.map((k) => <option key={k} value={k}>{t(`stays.sort.${k}`)}</option>)}
            </select>
          </div>
          <div>
            <h4>{t("stays.searchName")}</h4>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q.trim() !== urlQ && set({ q: q.trim() || null })}
              placeholder={t("stays.searchPh")} className="f-search" />
          </div>
          {villages.length > 1 && <div>
            <h4>{t("stays.village")}</h4>
            <select value={village} onChange={(e) => set({ village: e.target.value || null })}>
              <option value="">{t("home.anywhere")}</option>
              {villages.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
            </select>
          </div>}
          {types.length > 1 && <div>
            <h4>{t("stays.type")}</h4>
            <div className="chips">
              <label className="chip"><input type="radio" name="type" checked={!type} onChange={() => set({ type: null })} />{t("home.anyType")}</label>
              {types.map((x) => (
                <label key={x.key} className="chip"><input type="radio" name="type" checked={type === x.key} onChange={() => set({ type: x.key })} />{x.label}</label>
              ))}
            </div>
          </div>}
          <div>
            <h4>{t("stays.priceUpTo")}: {max >= MAX_PRICE ? "∞" : <Money som={max} />}</h4>
            <input type="range" min={500} max={MAX_PRICE} step={500} value={max} aria-label={t("stays.priceUpTo")}
              onChange={(e) => set({ max: Number(e.target.value) >= MAX_PRICE ? null : e.target.value })} />
          </div>
          <a className="btn ghost sm" href={pathname} onClick={(e) => { e.preventDefault(); setQ(""); router.replace(pathname, { scroll: false }); }}>{t("stays.reset")}</a>
        </form>
        <div style={{ minWidth: 0 }}>
          {view === "map" && <div className="mapbox" style={{ marginBottom: 20 }}>{map}</div>}
          {!shown.length && <div className="empty">{t("stays.empty")}</div>}
          <div className="grid cat-grid" ref={grid}>{children}</div>
          {pages > 1 && (
            <nav className="pager" aria-label="pagination">
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) =>
                n === page ? <span key={n} aria-current="page">{n}</span> : (
                  <a key={n} href={`?page=${n}`} aria-label={t("pager.page", { n })}
                    onClick={(e) => { e.preventDefault(); set({ page: n === 1 ? null : String(n) }, true); }}>{n}</a>
                ),
              )}
            </nav>
          )}
        </div>
      </div>
    </>
  );
}
