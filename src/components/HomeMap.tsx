"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { StaysMap, type MapStay, type MapVillage } from "./StaysMap";

/**
 * Home «Где остановиться»: the same real map as /stays (owner, Dec 2026). MapLibre loads only when the map
 * scrolls into view (keeps the home page fast); a village pin opens /stays?village=.
 */
export function HomeMap({ stays, villages, hrefBase }: { stays: MapStay[]; villages: MapVillage[]; hrefBase: string }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="home-map">
      <StaysMap stays={stays} villages={villages} village="" hover={null} hrefBase={hrefBase} active={seen}
        onVillage={(v) => router.push({ pathname: "/stays", query: { village: v } })} />
    </div>
  );
}
