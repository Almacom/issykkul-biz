"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { FaqCat } from "@/lib/faq";
import agency from "@/lib/agency.json";

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/** booking.com-style help: search, category tiles, questions that open on click (parsed by parseFaq in src/lib/faq.ts). */
export function FaqView({ cats, intro }: { cats: FaqCat[]; intro: string }) {
  const t = useTranslations("faq");
  const [q, setQ] = useState("");
  const words = norm(q).split(/\s+/).filter((w) => w.length > 1);
  const shown = useMemo(() => (words.length === 0 ? cats : cats
    .map((c) => ({ ...c, items: c.items.filter((it) => words.every((w) => norm(it.q).includes(w) || norm(it.text).includes(w))) }))
    .filter((c) => c.items.length)), [cats, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = shown.reduce((n, c) => n + c.items.length, 0);

  return (
    <div className="faq">
      <div className="faq-search">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} />
        {words.length > 0 && <span className="muted small">{t("found", { n: found })}</span>}
      </div>

      {words.length === 0 && (
        <>
          {intro.replace(/<[^>]+>|&nbsp;|\s/g, "") && <div className="prose" dangerouslySetInnerHTML={{ __html: intro }} />}
          <div className="faq-tiles">
            {cats.map((c) => (
              <a key={c.id} href={`#${c.id}`} className="faq-tile">
                <span className="faq-ic" aria-hidden>{c.icon}</span>
                <b>{c.title}</b>
                <span className="muted small">{t("questions", { n: c.items.length })}</span>
              </a>
            ))}
          </div>
        </>
      )}

      {shown.map((c) => (
        <section key={c.id} id={c.id} className="faq-cat">
          <h2><span aria-hidden>{c.icon}</span> {c.title}</h2>
          {c.items.map((it) => (
            <details key={it.id} id={it.id} className="faq-q" open={words.length > 0 && found <= 3}>
              <summary>{it.q}</summary>
              <div className="prose" dangerouslySetInnerHTML={{ __html: it.html }} />
            </details>
          ))}
        </section>
      ))}
      {words.length > 0 && found === 0 && <p className="muted">{t("none")}</p>}

      <div className="cta faq-help">
        <div>
          <h2>{t("helpTitle")}</h2>
          <p>{t("helpText")}</p>
        </div>
        <div className="acc-actions">
          <a className="btn sand" href={`https://wa.me/${agency.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(t("waText"))}`} target="_blank" rel="noopener">{t("helpWa")}</a>
          <Link className="btn ghost" href="/stays" style={{ color: "inherit", borderColor: "currentColor" }}>{t("helpStays")}</Link>
        </div>
      </div>
    </div>
  );
}
