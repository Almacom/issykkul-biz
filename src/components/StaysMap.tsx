"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Map as MlMap, Marker } from "maplibre-gl";

type Ml = typeof import("maplibre-gl");
/** A stay with its own point, or the other stays of a village as one group. ll = [lng, lat]. */
type Thing = { key: string; ll: [number, number]; n: number; stay?: MapStay; village?: MapVillage };
import "maplibre-gl/dist/maplibre-gl.css";
import { useMoney } from "./Currency";

/** One stay on the map: an exact point (data.geo) gets its own price pin, the rest count towards their village pin. */
export interface MapStay {
  slug: string; name: string; village: string | null; price: number | null; rating: number | null; reviews: number;
  point: [number, number] | null; photo: string | null;
}
export interface MapVillage { slug: string; name: string; point: [number, number] }

/** Free vector tiles, no key and no request limits (openfreemap.org); light style so the price pins stand out. */
const STYLE = "https://tiles.openfreemap.org/styles/positron";
/** The whole lake with Karakol and the south shore. */
const LAKE: [[number, number], [number, number]] = [[76.05, 42.0], [78.75, 42.85]];

/**
 * Real map for the stays catalogue (like Airbnb's): price pins for stays with an exact point, one pin per village
 * with the number of the other stays (a click picks that village in the filters), hover on a card lights its pin.
 * MapLibre is loaded only in the browser, when the map is first shown.
 */
export function StaysMap({ stays, villages, village, hover, onVillage, hrefBase, active = true }: {
  stays: MapStay[]; villages: MapVillage[]; village: string; hover: string | null;
  onVillage: (slug: string) => void;
  /** locale prefix for stay links ("" for ru, "/en", "/ky") */
  hrefBase: string;
  /** false while hidden (phones, list view): the map is created on first show */
  active?: boolean;
}) {
  const t = useTranslations();
  const money = useMoney();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<{ m: Marker; slugs: Set<string>; vils: Set<string> }[]>([]);
  const lib = useRef<Ml | null>(null);
  const [ready, setReady] = useState(false);
  const onVillageRef = useRef(onVillage);
  onVillageRef.current = onVillage;

  // create the map once it is first visible
  useEffect(() => {
    if (!active || map.current || !box.current) return;
    let gone = false;
    import("maplibre-gl").then((mod) => {
      const ml = ((mod as { default?: Ml }).default ?? mod) as Ml;
      if (gone || !box.current) return;
      const m = new ml.Map({
        container: box.current, style: STYLE, bounds: LAKE, fitBoundsOptions: { padding: 20 },
        attributionControl: { compact: true }, cooperativeGestures: false, dragRotate: false, pitchWithRotate: false,
      });
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      m.touchZoomRotate.disableRotation();
      map.current = m;
      lib.current = ml;
      m.on("load", () => setReady(true));
      m.on("zoomend", () => draw.current());
    });
    return () => { gone = true; };
  }, [active]);

  useEffect(() => () => { map.current?.remove(); map.current = null; }, []);
  // the box changes size when shown on phones
  useEffect(() => { if (active) requestAnimationFrame(() => map.current?.resize()); }, [active]);

  // what goes on the map: stays with their own point, and one group per village for the rest
  const things = useMemo(() => {
    const out: Thing[] = [];
    const rest = new Map<string, number>();
    for (const s of stays) {
      if (s.point) out.push({ key: s.slug, ll: [s.point[1], s.point[0]], n: 1, stay: s });
      else if (s.village) rest.set(s.village, (rest.get(s.village) ?? 0) + 1);
    }
    for (const v of villages) {
      const n = rest.get(v.slug);
      if (n) out.push({ key: "v:" + v.slug, ll: [v.point[1], v.point[0]], n, village: v });
    }
    return out;
  }, [stays, villages]);

  // draw the pins; those closer than ~60 px on screen merge into one round count (a click zooms in to them)
  const draw = useRef<() => void>(() => {});
  draw.current = () => {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml) return;
    markers.current.forEach((x) => x.m.remove());
    markers.current = [];
    const R = 60;
    const pts = things.map((x) => ({ x, p: m.project(x.ll) })).sort((a, b) => b.x.n - a.x.n);
    const used = new Set<number>();
    pts.forEach((a, i) => {
      if (used.has(i)) return;
      used.add(i);
      const group = [a];
      pts.forEach((b, j) => {
        if (!used.has(j) && Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) < R) { used.add(j); group.push(b); }
      });
      const slugs = new Set<string>();
      const vils = new Set<string>();
      for (const g of group) {
        if (g.x.stay) slugs.add(g.x.stay.slug);
        if (g.x.village) vils.add(g.x.village.slug);
      }
      const el = document.createElement("button");
      el.type = "button";
      let at = a.x.ll;
      if (group.length > 1) {
        const total = group.reduce((n, g) => n + g.x.n, 0);
        el.className = "mp-clu";
        el.textContent = String(total);
        el.setAttribute("aria-label", t("stays.mapZoom", { n: total }));
        const b = new ml.LngLatBounds();
        group.forEach((g) => b.extend(g.x.ll));
        at = [(b.getWest() + b.getEast()) / 2, (b.getSouth() + b.getNorth()) / 2];
        el.addEventListener("click", (e) => { e.stopPropagation(); m.fitBounds(b, { padding: 80, maxZoom: 15, duration: 500 }); });
      } else if (a.x.stay) {
        const st = a.x.stay;
        el.className = st.price ? "mp-price" : "mp-dot";
        if (st.price) el.textContent = money(st.price);
        el.setAttribute("aria-label", st.name);
        el.title = st.name;
      } else {
        const v = a.x.village!;
        el.className = "mp-vil" + (v.slug === village ? " on" : "");
        const b = document.createElement("b");
        b.textContent = v.name;
        const c = document.createElement("span");
        c.textContent = String(a.x.n);
        el.append(b, c);
        el.title = t("stays.mapVillage", { name: v.name, n: a.x.n });
        el.addEventListener("click", (e) => { e.stopPropagation(); onVillageRef.current(v.slug); });
      }
      const mk = new ml.Marker({ element: el }).setLngLat(at);
      if (group.length === 1 && a.x.stay) mk.setPopup(new ml.Popup({ offset: 18, closeButton: false, maxWidth: "260px" }).setDOMContent(card(a.x.stay)));
      mk.addTo(m);
      markers.current.push({ m: mk, slugs, vils });
    });
    light();
  };

  function card(s: MapStay) {
    const a = document.createElement("a");
    a.className = "mp-card";
    a.href = `${hrefBase}/stays/${s.slug}`;
    if (s.photo) {
      const im = document.createElement("img");
      im.src = s.photo;
      im.alt = "";
      im.loading = "lazy";
      a.append(im);
    }
    const name = document.createElement("b");
    name.textContent = s.name;
    const meta = document.createElement("span");
    meta.textContent = [s.price ? t("stay.from", { price: money(s.price) }) : t("stay.priceOnRequest"),
      s.rating && s.reviews ? `★ ${s.rating.toFixed(1)} · ${s.reviews}` : ""].filter(Boolean).join("  ·  ");
    a.append(name, meta);
    return a;
  }

  // new list or village: fit the view to it (the whole lake when no village is picked), then draw
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml || !ready) return;
    if (village && things.length) {
      const b = new ml.LngLatBounds();
      things.forEach((x) => b.extend(x.ll));
      m.fitBounds(b, { padding: 60, maxZoom: 14, duration: 0 });
    } else m.fitBounds(LAKE, { padding: 20, duration: 0 });
    draw.current();
  }, [things, village, ready]);

  // the currency switch changes the price labels
  useEffect(() => { draw.current(); }, [money]);

  // light the pin of the card under the mouse (its own pin, its group, or its village)
  const hoverRef = useRef(hover);
  hoverRef.current = hover;
  function light() {
    const h = stays.find((s) => s.slug === hoverRef.current);
    for (const x of markers.current) {
      const on = !!h && (x.slugs.has(h.slug) || (!h.point && !!h.village && x.vils.has(h.village)));
      x.m.getElement().classList.toggle("hot", on);
      x.m.getElement().style.zIndex = on ? "5" : "";
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(light, [hover]);

  return <div className="stays-map" ref={box} />;
}
