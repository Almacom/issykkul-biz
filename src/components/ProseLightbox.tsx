"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

const IMG_LINK = /\.(jpe?g|png|webp|gif)(\?|#|$)/i;

/**
 * Photo viewer for the article HTML rendered just before it (server-side, so the text is not sent twice):
 * a click on a linked photo (<a href=photo><img></a>) opens it full screen instead of leaving the page;
 * arrows, keys and swipes go through every linked photo of the article.
 */
export function ProseLightbox() {
  const t = useTranslations("stay");
  const ref = useRef<HTMLSpanElement>(null);
  const [urls, setUrls] = useState<string[]>([]);
  const [cur, setCur] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const prose = ref.current?.previousElementSibling as HTMLElement | null;
    if (!prose) return;
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      const a = el.closest("a");
      if (!a || !el.closest("img") || e.metaKey || e.ctrlKey) return;
      const all = Array.from(prose.querySelectorAll<HTMLAnchorElement>("a[href]")).filter((x) => x.querySelector("img") && IMG_LINK.test(x.href));
      const i = all.indexOf(a as HTMLAnchorElement);
      if (i < 0) return;
      e.preventDefault();
      setUrls(all.map((x) => x.href));
      setCur(i);
    };
    prose.addEventListener("click", onClick);
    return () => prose.removeEventListener("click", onClick);
  }, []);

  const step = useCallback((d: number) => setCur((c) => (c === null ? c : (c + d + urls.length) % urls.length)), [urls.length]);

  useEffect(() => {
    if (cur === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCur(null);
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [cur, step]);

  return (
    <>
      <span ref={ref} hidden />
      {cur !== null && (
        <div
          className="gv-full"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setCur(null); }}
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urls[cur]} alt={`${cur + 1} / ${urls.length}`} />
          {urls.length > 1 && (
            <>
              <button type="button" className="gv-nav prev" onClick={() => step(-1)} aria-label={t("prev")}>‹</button>
              <button type="button" className="gv-nav next" onClick={() => step(1)} aria-label={t("next")}>›</button>
              <div className="gv-count">{cur + 1} / {urls.length}</div>
            </>
          )}
          <button type="button" className="gv-x" onClick={() => setCur(null)} aria-label={t("close")}>✕</button>
        </div>
      )}
    </>
  );
}
