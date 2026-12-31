"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { matches } from "@/lib/search";
import { useMoney } from "./Currency";
import { StaysMap, type MapStay, type MapVillage } from "./StaysMap";

/** What the browser needs to filter and sort one card (the card itself is rendered on the server). */
export interface CatalogItem {
  slug: string; village: string | null; type: string; price: number | null; rating: number | null;
  reviews: number; addedAt: string; oldId: number; name: string; rank: number;
}

export const PAGE_SIZE = 24;
const MAX_PRICE = 20000;
/** "Price per night up to" choices (som); ?max= from older links is added to the list. */
const PRICE_STEPS = [1000, 1500, 2000, 3000, 5000, 10000];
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
 * The filters live in the URL (?village=&type=&max=&q=&sort=&page=), as before; the lake map on top picks the village.
 */
export function StayCatalog({ items, villages, types, villageNames, map, compact, aside, children }: {
  items: CatalogItem[];
  villages: { slug: string; name: string }[];
  types: { key: string; label: string }[];
  /** village slug → its names in all languages (for the name search) */
  villageNames: Record<string, string[]>;
  /** /stays: the real map next to the list (stays with their points, village centres, locale prefix for links) */
  map?: { stays: MapStay[]; villages: MapVillage[]; hrefBase: string };
  /** category landings (/oteli, /tseny…): the page has its own H1 and no map, show only the count */
  compact?: boolean;
  /** /stays: the «Разместить объект» card next to the H1 (JoinPromo only="host") */
  aside?: React.ReactNode;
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

  const money = useMoney();
  const [open, setOpen] = useState(false);
  const active = [village, type, max < MAX_PRICE ? "max" : "", urlQ, sort].filter(Boolean).length;
  // the map shows what the filters leave (all pages), the card under the mouse lights its pin
  const mapStays = useMemo(() => {
    if (!map) return [];
    const on = new Set(shown.map((s) => s.slug));
    return map.stays.filter((s) => on.has(s.slug));
  }, [map, shown]);
  const [hover, setHover] = useState<string | null>(null);
  /** phones: the map opens full screen from the floating button */
  const [mapOpen, setMapOpen] = useState(false);
  /** the map sits next to the list from 901 px; narrower, it loads only when opened */
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 901px)");
    const f = () => setWide(q.matches);
    f();
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);

  return (
    <>
      {compact ? <p className="note">{t("stays.found", { count: shown.length })}</p> : <div className="sec-head">
        <div><h1 style={{ fontSize: "clamp(22px,3vw,34px)" }}>{t("stays.title")}</h1><p>{t("stays.found", { count: shown.length })}</p></div>
        {aside}
      </div>}
      <form className={`fbar${open ? " open" : ""}`} onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
        <button type="button" className="fbar-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t("stays.filters")}{active ? <span>{active}</span> : null}
        </button>
        <div className="fbar-fields">
          <label className="fb-q">{t("stays.searchName")}
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q.trim() !== urlQ && set({ q: q.trim() || null })}
              placeholder={t("stays.searchPh")} />
          </label>
          {villages.length > 1 && <label>{t("stays.village")}
            <select value={village} onChange={(e) => set({ village: e.target.value || null })}>
              <option value="">{t("home.anywhere")}</option>
              {villages.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
            </select>
          </label>}
          {types.length > 1 && <label>{t("stays.type")}
            <select value={type} onChange={(e) => set({ type: e.target.value || null })}>
              <option value="">{t("home.anyType")}</option>
              {types.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </label>}
          <label>{t("stays.priceUpTo")}
            <select value={max >= MAX_PRICE ? "" : String(max)} onChange={(e) => set({ max: e.target.value || null })}>
              <option value="">{t("stays.anyPrice")}</option>
              {[...new Set([...PRICE_STEPS, ...(max < MAX_PRICE ? [max] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{money(n)}</option>)}
            </select>
          </label>
          <label>{t("stays.sortBy")}
            <select value={sort} onChange={(e) => set({ sort: e.target.value || null })}>
              <option value="">{t("stays.sort.recommended")}</option>
              {SORT_KEYS.map((k) => <option key={k} value={k}>{t(`stays.sort.${k}`)}</option>)}
            </select>
          </label>
          {active > 0 && <a className="fb-reset" href={pathname} onClick={(e) => { e.preventDefault(); setQ(""); router.replace(pathname, { scroll: false }); }}>{t("stays.reset")}</a>}
        </div>
      </form>
      <div className={map ? "cat-split" : undefined}>
      <div style={{ minWidth: 0 }}>
        {!shown.length && <div className="empty">{t("stays.empty")}</div>}
        <div className="grid cat-grid" ref={grid}
          onMouseOver={map ? (e) => setHover((e.target as HTMLElement).closest<HTMLElement>("[data-slug]")?.dataset.slug ?? null) : undefined}
          onMouseLeave={map ? () => setHover(null) : undefined}>{children}</div>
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
      {map && (
        <aside className={`cat-mapbox${mapOpen ? " open" : ""}`}>
          <StaysMap stays={mapStays} villages={map.villages} village={village} hover={hover} hrefBase={map.hrefBase} active={wide || mapOpen}
            onVillage={(v) => { set({ village: v }); }} />
        </aside>
      )}
      </div>
      {map && (
        <button type="button" className="map-toggle" onClick={() => { setMapOpen(!mapOpen); window.scrollTo({ top: 0 }); }}>
          {mapOpen ? t("stays.showList") : t("stays.showMap")}
        </button>
      )}
    </>
  );
}
