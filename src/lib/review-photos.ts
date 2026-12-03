import type { DbReview } from "./listings";
import type { Review } from "./content";
import { SUPABASE_URL } from "./supabase-config";

/** Public URL of a review photo in the Storage bucket "review-photos" (0011_review_photos.sql). */
export const reviewPhotoUrl = (key: string) => `${SUPABASE_URL}/storage/v1/object/public/review-photos/${key}`;

/** Reviews written on the new site get ids above the migrated ones. */
export const reviewFromDb = (r: DbReview): Review => ({
  id: 1_000_000_000 + r.id, author: r.author, from: r.from_place ?? "", rating: r.rating, date: r.created_at.slice(0, 10),
  title: r.title ?? "", text: r.text, with: r.traveled_with ?? "", photos: (r.photos ?? []).map(reviewPhotoUrl),
  reply: r.reply ? { text: r.reply, by: r.reply_by ?? "service", date: r.reply_at?.slice(0, 10) } : null,
});
