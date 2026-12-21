import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { StaySummary, Village } from "@/lib/content";
import { VILLAGE_XY } from "@/lib/geo";

const LAKE = "M40 215 C60 160 140 120 230 108 C330 80 450 72 560 88 C690 104 820 130 905 175 C950 200 945 238 900 258 C800 300 660 330 520 335 C400 340 280 335 190 312 C110 292 45 260 40 215 Z";
/** Ridges of the Kungey Ala-Too (north) and Terskey Ala-Too (south), drawn as thin contour lines. */
const RIDGES = [
  "M20 58 C120 30 200 52 290 34 C380 18 470 40 560 26 C660 12 760 36 860 22 C920 14 960 30 990 24",
  "M60 74 C150 56 240 70 330 56 C420 44 520 60 610 48 C700 38 800 56 900 46",
  "M30 372 C140 350 240 372 340 356 C440 342 540 366 640 352 C740 340 840 360 980 346",
  "M80 356 C180 338 280 354 380 342 C480 330 580 348 680 336 C780 326 880 340 960 330",
];

/** Villages named on the map and where the name goes (the north shore is crowded: the rest show on hover and in the list under the map). */
const LABELS: Record<string, "above" | "below" | "left" | "above-left" | "above-right"> = {
  balykchy: "below", tamchy: "above", "cholpon-ata": "above-left", bosteri: "above-right", ananyevo: "above",
  karakol: "left", tamga: "below", "kadzhi-say": "below", bokonbaevo: "below",
};

export function villageCounts(stays: StaySummary[]) {
  const counts = new Map<string, number>();
  for (const s of stays) if (s.village) counts.set(s.village, (counts.get(s.village) ?? 0) + 1);
  return counts;
}

/**
 * Schematic map of Issyk-Kul: one pin per village with the number of places, linking to the catalogue filtered
 * by that village. Each pin carries data-v=<slug> so the catalogue can mark the selected one.
 */
export function LakeMap({ stays, villages, locale, highlight, labels, scroll = true }: {
  stays: StaySummary[]; villages: Village[]; locale: Locale; highlight?: string | null;
  /** mountain range names, e.g. { north: "Кунгей Ала-Тоо", south: "Терскей Ала-Тоо" } */
  labels?: { north: string; south: string };
  /** false in the catalogue: picking a village only changes the filter, the page stays where it is */
  scroll?: boolean;
}) {
  const counts = villageCounts(stays);
  return (
    <svg className="lakemap" viewBox="0 0 1000 400" role="img" aria-label="Issyk-Kul map">
      <defs>
        <radialGradient id="lake-depth" cx="52%" cy="52%" r="60%">
          <stop offset="0" stopColor="#7DBDE6" />
          <stop offset=".55" stopColor="#A9D3EF" />
          <stop offset="1" stopColor="#D8ECF9" />
        </radialGradient>
      </defs>
      {RIDGES.map((d, i) => <path key={i} d={d} fill="none" stroke="#CBD3DA" strokeWidth={i % 2 ? 1 : 1.5} />)}
      {labels && <>
        <text x="500" y="16" textAnchor="middle" className="lm-range">{labels.north}</text>
        <text x="500" y="394" textAnchor="middle" className="lm-range">{labels.south}</text>
      </>}
      <path d={LAKE} fill="url(#lake-depth)" stroke="var(--lake)" strokeWidth="2" />
      <path d={LAKE} fill="none" stroke="#fff" strokeWidth="1.2" strokeDasharray="2 7" opacity=".7" transform="translate(500 215) scale(.78 .62) translate(-500 -215)" />
      <text x="560" y="222" textAnchor="middle" className="lm-name">ЫСЫК-КӨЛ</text>
      {villages.map((v) => {
        const xy = VILLAGE_XY[v.slug];
        if (!xy) return null;
        const n = counts.get(v.slug) ?? 0;
        const on = highlight === v.slug;
        const north = v.shore === "n";
        const r = n ? 9 + Math.min(n, 60) / 7 : 4;
        const pos = LABELS[v.slug] ?? (on ? (north ? "above" : "below") : null);
        const label = pos && (() => {
          const [x, y, anchor] = pos === "below" ? [0, r + 17, "middle"] : pos === "left" ? [-r - 6, 5, "end"]
            : pos === "above-left" ? [6, -r - 7, "end"] : pos === "above-right" ? [-6, -r - 7, "start"] : [0, -r - 7, "middle"];
          return <text x={x} y={y} textAnchor={anchor as "middle"} className="lm-label">{v.name[locale]}</text>;
        })();
        const dot = (
          <g transform={`translate(${xy[0]} ${xy[1]})`} data-v={v.slug} className={`lm-pin${n ? "" : " empty"}${on ? " on" : ""}`}>
            <title>{n ? `${v.name[locale]}: ${n}` : v.name[locale]}</title>
            <circle r={r} />
            {n > 0 && <text y="4.5" textAnchor="middle" className="lm-n">{n}</text>}
            {label}
          </g>
        );
        return n
          ? <Link key={v.slug} href={{ pathname: "/stays", query: { village: v.slug } }} scroll={scroll} aria-label={`${v.name[locale]}: ${n}`}>{dot}</Link>
          : <g key={v.slug}>{dot}</g>;
      })}
    </svg>
  );
}
