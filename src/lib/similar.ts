import type { StaySummary } from "./content";

const plan = { premium: 2, standard: 1, start: 0 } as const;

/**
 * «Похожее жильё рядом» on a stay page: other stays of the same village, closest in price and of the same type first,
 * with a photo before those without; paid plans win a tie. Empty when the stay has no village.
 */
export function similarStays(stay: { slug: string; village: string | null; priceFrom: number | null; type: string }, index: StaySummary[], n = 6): StaySummary[] {
  if (!stay.village) return [];
  const score = (s: StaySummary) =>
    (stay.priceFrom && s.priceFrom ? Math.abs(Math.log(s.priceFrom / stay.priceFrom)) : 1.2) +
    (s.type === stay.type ? 0 : 0.5) +
    (s.photo ? 0 : 2) -
    plan[s.plan] * 0.15 -
    Math.min(s.reviewCount, 20) * 0.01;
  return index
    .filter((s) => s.slug !== stay.slug && s.village === stay.village)
    .map((s) => ({ s, k: score(s) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, n)
    .map((x) => x.s);
}
