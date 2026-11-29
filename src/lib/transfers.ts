/**
 * Transfers: tourists send one request, drivers with a paid "driver" plan reply with prices
 * (Supabase functions in supabase/migrations/0007_transfers.sql). Places and popular routes for the forms.
 */

/** Typical pick-up / drop-off points; the form also accepts any free text. */
export const TRANSFER_PLACES = [
  "Аэропорт Манас (Бишкек)", "Бишкек", "Аэропорт Алматы", "Алматы", "Аэропорт Иссык-Куль (Тамчы)",
  "Чолпон-Ата", "Бостери", "Каракол", "Балыкчы", "Тамчы", "Чок-Тал", "Кара-Ой", "Булан-Сёгётту",
  "Ананьево", "Тамга", "Бокомбаево", "Каджы-Сай", "Джети-Огуз", "Каракол (горнолыжная база)",
];

/** Popular routes: approximate distance and driving time (shown as a guide, prices come from drivers). */
export const TRANSFER_ROUTES: { from: string; to: string; km: number; hours: string }[] = [
  { from: "Аэропорт Манас (Бишкек)", to: "Чолпон-Ата", km: 270, hours: "3.5–4" },
  { from: "Аэропорт Манас (Бишкек)", to: "Бостери", km: 280, hours: "3.5–4" },
  { from: "Бишкек", to: "Чолпон-Ата", km: 250, hours: "3.5" },
  { from: "Бишкек", to: "Каракол", km: 400, hours: "6" },
  { from: "Аэропорт Манас (Бишкек)", to: "Тамга", km: 350, hours: "5" },
  { from: "Алматы", to: "Чолпон-Ата", km: 470, hours: "7–8" },
  { from: "Аэропорт Иссык-Куль (Тамчы)", to: "Чолпон-Ата", km: 40, hours: "0.5" },
  { from: "Чолпон-Ата", to: "Каракол", km: 150, hours: "2.5" },
];

/** Telegram bot for notifications (supabase/migrations/0008_telegram.sql). */
export const TG_BOT = "IssykkulBizBot";

/** Requests this browser created: { code, token } — so the tourist can reopen them ("My trips"). */
export const MY_TRIPS_KEY = "myTrips";

export interface TripRef { code: string; token: string; from: string; to: string; date: string }

export function loadMyTrips(): TripRef[] {
  try {
    return JSON.parse(localStorage.getItem(MY_TRIPS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function saveMyTrip(t: TripRef) {
  try {
    const list = loadMyTrips().filter((x) => x.token !== t.token);
    localStorage.setItem(MY_TRIPS_KEY, JSON.stringify([t, ...list].slice(0, 20)));
  } catch {}
}
