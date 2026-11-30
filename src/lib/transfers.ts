/**
 * Transfers: tourists send one request, drivers with a paid "driver" plan reply with prices
 * (Supabase functions in supabase/migrations/0007_transfers.sql). Places and popular routes for the forms.
 */

/** Typical pick-up / drop-off points; the form also accepts any free text. */
/** Places offered in the request form. Requests store the Russian name (drivers read it); visitors see their language. */
export const PLACES: { ru: string; en: string; ky: string }[] = [
  { ru: "Аэропорт Манас (Бишкек)", en: "Manas Airport (Bishkek)", ky: "Манас аэропорту (Бишкек)" },
  { ru: "Бишкек", en: "Bishkek", ky: "Бишкек" },
  { ru: "Аэропорт Алматы", en: "Almaty Airport", ky: "Алматы аэропорту" },
  { ru: "Алматы", en: "Almaty", ky: "Алматы" },
  { ru: "Аэропорт Иссык-Куль (Тамчы)", en: "Issyk-Kul Airport (Tamchy)", ky: "Ысык-Көл аэропорту (Тамчы)" },
  { ru: "Чолпон-Ата", en: "Cholpon-Ata", ky: "Чолпон-Ата" },
  { ru: "Бостери", en: "Bosteri", ky: "Бостери" },
  { ru: "Каракол", en: "Karakol", ky: "Каракол" },
  { ru: "Балыкчы", en: "Balykchy", ky: "Балыкчы" },
  { ru: "Тамчы", en: "Tamchy", ky: "Тамчы" },
  { ru: "Чок-Тал", en: "Chok-Tal", ky: "Чок-Тал" },
  { ru: "Кара-Ой", en: "Kara-Oi", ky: "Кара-Ой" },
  { ru: "Булан-Сёгётту", en: "Bulan-Sogottu", ky: "Булан-Сөгөттү" },
  { ru: "Ананьево", en: "Ananyevo", ky: "Ананьево" },
  { ru: "Тамга", en: "Tamga", ky: "Тамга" },
  { ru: "Бокомбаево", en: "Bokonbaevo", ky: "Боконбаев" },
  { ru: "Каджы-Сай", en: "Kaji-Say", ky: "Кажы-Сай" },
  { ru: "Джети-Огуз", en: "Jeti-Oguz", ky: "Жети-Өгүз" },
  { ru: "Каракол (горнолыжная база)", en: "Karakol (ski base)", ky: "Каракол (тоо лыжа базасы)" },
];
export const TRANSFER_PLACES = PLACES.map((p) => p.ru);

type Lang = "ru" | "en" | "ky";
/** Russian name → the visitor's language (free text stays as typed). */
export const placeLabel = (name: string, locale: string) => PLACES.find((p) => p.ru === name)?.[locale as Lang] ?? name;
/** What the visitor typed or picked → the Russian name stored in the request (if it is one of ours). */
export const placeCanonical = (label: string) => {
  const s = label.trim().toLowerCase();
  return PLACES.find((p) => [p.ru, p.en, p.ky].some((x) => x.toLowerCase() === s))?.ru ?? label.trim();
};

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
