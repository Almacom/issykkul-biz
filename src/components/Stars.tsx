"use client";
import { useState } from "react";

/** Average rating "★ 4,8 (12)". */
export function Stars({ value, n }: { value: number | null | undefined; n?: number }) {
  if (!value) return null;
  return <span className="stars-sm" title={String(value)}>★ {String(value).replace(".", ",")}{n ? <span className="muted"> ({n})</span> : null}</span>;
}

/** 1–5 star input. */
export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="star-pick" onMouseLeave={() => setHover(0)} role="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} role="radio" aria-checked={value === n} aria-label={`${n}`}
          className={(hover || value) >= n ? "on" : ""} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}>★</button>
      ))}
    </div>
  );
}
