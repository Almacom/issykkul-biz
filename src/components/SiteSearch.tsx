"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { searchKey } from "@/lib/search";
import type { SearchEntry, SearchKind } from "@/app/search-index.json/route";

const IMAGE_BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://img.issykkul.biz";
const ORDER: SearchKind[] = ["stay", "village", "excursion", "beach", "route", "article"];
const PER_GROUP = 8;

/** Site-wide search in the browser over /search-index.json (stays, villages, excursions, beaches, routes, articles). */
export function SiteSearch() {
  const t = useTranslations("search");
  const router = useRouter();
  const q = useSearchParams().get("q") ?? "";
  const [input, setInput] = useState(q);
  const [index, setIndex] = useState<SearchEntry[] | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});

  useEffect(() => setInput(q), [q]);
  useEffect(() => {
    fetch("/search-index.json").then((r) => r.json()).then(setIndex).catch(() => setIndex([]));
  }, []);

  const groups = useMemo(() => {
    const words = q.split(/\s+/).map(searchKey).filter((w) => w.length >= 2);
    if (!index || !words.length) return null;
    const hits = index
      .map((e) => {
        if (!words.every((w) => e.tk.includes(w) || e.xk.includes(w))) return null;
        const inTitle = words.filter((w) => e.tk.includes(w)).length;
        return { e, score: inTitle * 10 + (e.tk.startsWith(words[0]) ? 5 : 0) };
      })
      .filter((x): x is { e: SearchEntry; score: number } => !!x)
      .sort((a, b) => b.score - a.score);
    return ORDER.map((k) => ({ k, items: hits.filter((h) => h.e.k === k).map((h) => h.e) })).filter((g) => g.items.length);
  }, [index, q]);

  const total = groups?.reduce((n, g) => n + g.items.length, 0) ?? 0;

  return (
    <div className="search-page">
      <form className="search-box" onSubmit={(e) => { e.preventDefault(); router.push({ pathname: "/search", query: { q: input.trim() } }); }}>
        <input type="search" autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("placeholder")} aria-label={t("placeholder")} />
        <button className="btn">{t("find")}</button>
      </form>
      {q && index === null && <p className="muted">…</p>}
      {q && groups && <p className="muted">{total ? t("found", { n: total, q }) : t("nothing", { q })}</p>}
      {!q && <p className="muted">{t("hint")}</p>}
      {groups?.map((g) => (
        <section key={g.k} className="search-group">
          <h2>{t(`kind.${g.k}`)} <span className="muted">({g.items.length})</span></h2>
          <div className="search-results">
            {(more[g.k] ? g.items : g.items.slice(0, PER_GROUP)).map((e) => (
              <Link key={e.u} href={e.u} className="search-item">
                <span className="ph">
                  {e.p
                    ? // eslint-disable-next-line @next/next/no-img-element
                      <img src={IMAGE_BASE + e.p} alt="" loading="lazy" />
                    : <span className="ph-empty" />}
                </span>
                <span><b>{e.t}</b>{e.s && <small>{e.s}</small>}</span>
              </Link>
            ))}
          </div>
          {g.items.length > PER_GROUP && !more[g.k] && (
            <button className="btn sm ghost" onClick={() => setMore({ ...more, [g.k]: true })}>{t("showAll", { n: g.items.length })}</button>
          )}
        </section>
      ))}
    </div>
  );
}
