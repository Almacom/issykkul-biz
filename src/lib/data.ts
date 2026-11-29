/**
 * Subscription plans for hosts and drivers. Stays and articles migrated from the old site live in
 * src/lib/content.ts; transfers (requests and drivers' offers) in src/lib/transfers.ts + Supabase.
 */
export type Plan = "start" | "standard" | "premium" | "driver";

/** Subscription prices in som. Yearly is roughly 2 months free. */
export const PLAN_PRICES: Record<Plan, { month: number; year: number }> = {
  start: { month: 0, year: 0 },
  standard: { month: 600, year: 6000 },
  premium: { month: 1200, year: 12000 },
  driver: { month: 500, year: 5000 },
};

export const formatSom = (n: number) => n.toLocaleString("ru-RU").replace(/ /g, " ");
