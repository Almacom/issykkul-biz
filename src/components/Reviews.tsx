import { getTranslations } from "next-intl/server";
import type { Review } from "@/lib/content";
import { ReviewCard } from "./ReviewCard";

export async function Reviews({ reviews, limit = 20 }: { reviews: Review[]; limit?: number }) {
  const t = await getTranslations("reviews");
  if (!reviews.length) return null;
  const card = (r: Review) => <ReviewCard key={r.id} r={r} />;
  // All reviews are in the HTML (good for search engines); the rest open with a native <details>, no JS needed.
  return (
    <div className="reviews">
      {reviews.slice(0, limit).map(card)}
      {reviews.length > limit && (
        <details className="more-reviews">
          <summary className="btn ghost">{t("more", { n: reviews.length - limit })}</summary>
          <div className="reviews">{reviews.slice(limit).map(card)}</div>
        </details>
      )}
    </div>
  );
}
