"use client";
import { useEffect, useState } from "react";
import { SUPABASE_KEY, supabaseApiUrl } from "@/lib/supabase-config";
import { reviewFromDb } from "@/lib/review-photos";
import type { Review } from "@/lib/content";
import { ReviewCard } from "./ReviewCard";

/**
 * Reviews approved after the last build: the page is static, so they are fetched in the browser
 * and shown above the others until the next build puts them into the HTML.
 */
export function LiveReviews({ slug, known }: { slug: string; known: number[] }) {
  const [fresh, setFresh] = useState<Review[]>([]);
  useEffect(() => {
    const have = new Set(known);
    fetch(`${supabaseApiUrl()}/rest/v1/reviews?select=*&listing_slug=eq.${encodeURIComponent(slug)}&status=eq.published&order=created_at.desc&limit=50`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => setFresh((rows as Parameters<typeof reviewFromDb>[0][]).map(reviewFromDb).filter((r) => !have.has(r.id))))
      .catch(() => {});
  }, [slug, known]);
  if (!fresh.length) return null;
  return <div className="reviews">{fresh.map((r) => <ReviewCard key={r.id} r={r} />)}</div>;
}
