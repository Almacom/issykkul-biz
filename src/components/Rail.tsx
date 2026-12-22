"use client";

import { useRef } from "react";

/** Horizontal strip of cards (home village rows): scrolls by touch, wheel or the two round buttons on desktop. */
export function Rail({ children, prev, next }: { children: React.ReactNode; prev: string; next: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (dir: number) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };
  return (
    <div className="rail">
      <button type="button" className="rail-btn prev" aria-label={prev} onClick={() => go(-1)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div className="rail-track" ref={ref}>{children}</div>
      <button type="button" className="rail-btn next" aria-label={next} onClick={() => go(1)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  );
}
