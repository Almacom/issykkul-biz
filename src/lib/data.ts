/**
 * Subscription plans for hosts and drivers. Stays and articles migrated from the old site live in
 * src/lib/content.ts; transfers (requests and drivers' offers) in src/lib/transfers.ts + Supabase.
 */
export type Plan = "start" | "standard" | "premium" | "driver" | "rental";

/** Subscription prices in som. Yearly is roughly 2 months free. */
export const PLAN_PRICES: Record<Plan, { month: number; year: number }> = {
  start: { month: 0, year: 0 },
  standard: { month: 600, year: 6000 },
  premium: { month: 1200, year: 12000 },
  driver: { month: 500, year: 5000 },
  /** one rental car in the car rental catalogue (/arenda-avto) */
  rental: { month: 1000, year: 10000 },
};

/**
 * Peak season (owner's decision Dec 2026): the monthly host plans cost twice as much. Around the lake it is
 * April–September; in Karakol (ski season + summer) every month except March and November.
 * The yearly price and the driver plan stay the same. The month is the one the paid period starts in.
 */
export const PEAK_MONTHS = [4, 5, 6, 7, 8, 9];
export const KARAKOL_PEAK_MONTHS = [1, 2, 4, 5, 6, 7, 8, 9, 10, 12];
export const KARAKOL_VILLAGES = ["karakol"];
export const isKarakol = (village?: string | null) => !!village && KARAKOL_VILLAGES.includes(village);
export const isPeakMonth = (d: Date = new Date(), village?: string | null) =>
  (isKarakol(village) ? KARAKOL_PEAK_MONTHS : PEAK_MONTHS).includes(d.getMonth() + 1);
/** Plans without the peak-season price: drivers and rental cars. */
export const NO_PEAK: Plan[] = ["driver", "rental"];
export const peakMonthPrice = (plan: Plan) => (NO_PEAK.includes(plan) ? PLAN_PRICES[plan].month : PLAN_PRICES[plan].month * 2);
export function planPrice(plan: Plan, period: "month" | "year", start: Date = new Date(), village?: string | null): number {
  if (period === "year") return PLAN_PRICES[plan].year;
  if (NO_PEAK.includes(plan)) return PLAN_PRICES[plan].month;
  return isPeakMonth(start, village) ? peakMonthPrice(plan) : PLAN_PRICES[plan].month;
}
/** What a year costs month by month minus the yearly price (around the lake; Karakol saves more). */
export const yearSaving = (plan: Plan, village?: string | null) => {
  if (NO_PEAK.includes(plan)) return PLAN_PRICES[plan].month * 12 - PLAN_PRICES[plan].year;
  const peak = (isKarakol(village) ? KARAKOL_PEAK_MONTHS : PEAK_MONTHS).length;
  return PLAN_PRICES[plan].month * (12 - peak) + peakMonthPrice(plan) * peak - PLAN_PRICES[plan].year;
};

export const formatSom = (n: number) => n.toLocaleString("ru-RU").replace(/ /g, " ");

/** Drivers send prices without a paid plan until this date (exclusive). Same as app_settings.driver_free_until
 * in the DB (0032_driver_free.sql) — change both. */
export const DRIVER_FREE_UNTIL = "2027-02-01";
export const driverFreeNow = () => new Date().toISOString().slice(0, 10) < DRIVER_FREE_UNTIL;
/** The end date in words, as it reads after «до» / "until" / «чейин»: change together with DRIVER_FREE_UNTIL. */
export const driverFreeLabel = (locale: string) =>
  ({ ru: "1 февраля 2027", en: "1 February 2027", ky: "2027-жылдын 1-февралына" } as Record<string, string>)[locale] ?? "01.02.2027";
