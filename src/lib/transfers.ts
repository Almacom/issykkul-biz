/**
 * Transfers: tourists send one request, drivers with a paid "driver" plan reply with prices
 * (Supabase functions in supabase/migrations/0007_transfers.sql). Places and popular routes for the forms.
 */

/** Typical pick-up / drop-off points; the form also accepts any free text. */
/** Places offered in the request form. Requests store the Russian name (drivers read it); visitors see their language. */
export const PLACES: { ru: string; en: string; ky: string }[] = [
  { ru: "Аэропорт Манас (Бишкек)", en: "Manas Airport (Bishkek)", ky: "Манас аэропорту (Бишкек)" },
  { ru: "Бишкек", en: "Bishkek", ky: "Бишкек" },
  { ru: "Бишкек (ж/д вокзал)", en: "Bishkek (railway station)", ky: "Бишкек (темир жол вокзалы)" },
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
  { ru: "Граница Каркара (Кеген)", en: "Karkara border (Kegen)", ky: "Каркыра чек арасы (Кеген)" },
  { ru: "Ала-Тоо Резорт (Жыргалан)", en: "Ala-Too Resort (Jyrgalan)", ky: "Ала-Тоо Резорт (Жыргалаң)" },
  { ru: "Лесное (Ак-Суу)", en: "Lesnoe (Ak-Suu)", ky: "Лесное (Ак-Суу)" },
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

/**
 * Popular routes, each with its own page /transfers/<slug> (src/app/[locale]/transfers/[route]/page.tsx):
 * approximate distance and driving time (a guide; prices come from drivers), the destination village for stays,
 * and a note in src/messages (tr.rtNote.<slug>). Four slugs are the old site's transfer pages (kept for search).
 */
/** custom: a keyword page (e.g. «попутка») with its own title, H1, lead and FAQ in tr.rtCustom.<slug>; not listed among routes. */
export interface TransferRoute { slug: string; from: string; to: string; km: number; hours: string; village?: string; custom?: boolean; air?: boolean; noBadges?: boolean; formFrom?: string; formTo?: string; /** «Попутки» feed at the top of the page (RidesFeed), above the request form */ rides?: boolean }
export const TRANSFER_ROUTES: TransferRoute[] = [
  { slug: "aeroport-manas-issyk-kul", from: "Аэропорт Манас (Бишкек)", to: "Чолпон-Ата", km: 270, hours: "3.5–4", village: "cholpon-ata" },
  { slug: "aeroport-manas-bosteri", from: "Аэропорт Манас (Бишкек)", to: "Бостери", km: 280, hours: "3.5–4", village: "bosteri" },
  { slug: "aeroport-manas-karakol", from: "Аэропорт Манас (Бишкек)", to: "Каракол", km: 420, hours: "6–7", village: "karakol" },
  { slug: "aeroport-manas-tamga", from: "Аэропорт Манас (Бишкек)", to: "Тамга", km: 350, hours: "5", village: "tamga" },
  { slug: "bishkek-cholpon-ata", from: "Бишкек", to: "Чолпон-Ата", km: 250, hours: "3.5", village: "cholpon-ata" },
  { slug: "bishkek-bosteri", from: "Бишкек", to: "Бостери", km: 260, hours: "3.5–4", village: "bosteri" },
  { slug: "bishkek-karakol", from: "Бишкек", to: "Каракол", km: 400, hours: "6", village: "karakol" },
  { slug: "balykchy-bishkek", from: "Балыкчы", to: "Бишкек", km: 175, hours: "2.5" },
  { slug: "bishkek-balykchy", from: "Бишкек", to: "Балыкчы", km: 175, hours: "2.5", village: "balykchy" },
  { slug: "bishkek-kara-oy", from: "Бишкек", to: "Кара-Ой", km: 230, hours: "3–3.5", village: "kara-oy" },
  { slug: "bishkek-bokonbaevo", from: "Бишкек", to: "Бокомбаево", km: 265, hours: "4", village: "bokonbaevo" },
  { slug: "zhd-vokzal-bishkek-issyk-kul", from: "Бишкек (ж/д вокзал)", to: "Чолпон-Ата", km: 250, hours: "3.5", village: "cholpon-ata" },
  { slug: "almaty-issyk-kul", from: "Алматы", to: "Чолпон-Ата", km: 470, hours: "7–8", village: "cholpon-ata" },
  { slug: "almaty-karakol", from: "Алматы", to: "Каракол", km: 620, hours: "9–10", village: "karakol" },
  { slug: "aeroport-issyk-kul", from: "Аэропорт Иссык-Куль (Тамчы)", to: "Чолпон-Ата", km: 40, hours: "0.5–1", village: "cholpon-ata" },
  { slug: "cholpon-ata-karakol", from: "Чолпон-Ата", to: "Каракол", km: 150, hours: "2.5", village: "karakol" },
  { slug: "karakol-lesnoe", from: "Каракол", to: "Лесное (Ак-Суу)", km: 10, hours: "0.5" },
  { slug: "lesnoe-karakol", from: "Лесное (Ак-Суу)", to: "Каракол", km: 10, hours: "0.5", village: "karakol" },
  { slug: "karakol-granitsa-karkara", from: "Каракол", to: "Граница Каркара (Кеген)", km: 110, hours: "2–2.5" },
  { slug: "granitsa-karkara-karakol", from: "Граница Каркара (Кеген)", to: "Каракол", km: 110, hours: "2–2.5", village: "karakol" },
  { slug: "karakol-ala-too-resort", from: "Каракол", to: "Ала-Тоо Резорт (Жыргалан)", km: 60, hours: "1–1.5" },
  { slug: "ala-too-resort-karakol", from: "Ала-Тоо Резорт (Жыргалан)", to: "Каракол", km: 60, hours: "1–1.5", village: "karakol" },
  { slug: "karakol-gornolyzhnaya-baza", from: "Каракол", to: "Каракол (горнолыжная база)", km: 7, hours: "0.5" },
  { slug: "gornolyzhnaya-baza-karakol", from: "Каракол (горнолыжная база)", to: "Каракол", km: 7, hours: "0.5", village: "karakol" },
  { slug: "poputka-bishkek-karakol", from: "Бишкек", to: "Каракол", km: 400, hours: "6", village: "karakol", custom: true, rides: true },
  { slug: "marshrutka-bishkek-karakol", from: "Бишкек", to: "Каракол", km: 400, hours: "6–7", village: "karakol", custom: true },
  { slug: "kak-doehat-iz-bishkeka-v-karakol", from: "Бишкек", to: "Каракол", km: 400, hours: "6", village: "karakol", custom: true },
  { slug: "samolet-bishkek-karakol", from: "Бишкек", to: "Каракол", km: 400, hours: "1", village: "karakol", custom: true, air: true },
  { slug: "aeroport-karakol", from: "Каракол", to: "Каракол (горнолыжная база)", km: 0, hours: "", village: "karakol", custom: true, noBadges: true, formTo: "" },
  { slug: "kak-dobratsya-do-karakola", from: "Бишкек", to: "Каракол", km: 400, hours: "6", village: "karakol", custom: true, noBadges: true, formFrom: "" },
  { slug: "gornolyzhnyy-kurort-karakol", from: "Каракол", to: "Каракол (горнолыжная база)", km: 7, hours: "0.5", village: "karakol", custom: true, noBadges: true, formFrom: "" },
  { slug: "karakol-bishkek", from: "Каракол", to: "Бишкек", km: 400, hours: "6" },
  { slug: "bishkek-ala-too-resort", from: "Бишкек", to: "Ала-Тоо Резорт (Жыргалан)", km: 460, hours: "7–7.5" },
  { slug: "ala-too-resort-bishkek", from: "Ала-Тоо Резорт (Жыргалан)", to: "Бишкек", km: 460, hours: "7–7.5" },
  { slug: "bishkek-gornolyzhnaya-baza", from: "Бишкек", to: "Каракол (горнолыжная база)", km: 410, hours: "6.5" },
  { slug: "gornolyzhnaya-baza-bishkek", from: "Каракол (горнолыжная база)", to: "Бишкек", km: 410, hours: "6.5" },
];
export const routeBySlug = (slug: string) => TRANSFER_ROUTES.find((r) => r.slug === slug);

/** "How to get there" articles get the transfer request form; the start point is prefilled:
 * Kazakhstan cities come via Almaty, the rest (Russia etc.) fly into Manas, the Bishkek article starts in Bishkek. */
const VIA_ALMATY = ["almaty", "karaganda", "petropavlovsk", "ust-kamenogorsk", "pavlodar", "astana", "shimkent", "taraz", "chimbulak"];
export function articleTransferFrom(path: string): string | null {
  const m = path.match(/^\/guide\/kak-dobratsya\/([^/]+)$/);
  if (!m) return null;
  if (m[1] === "kak-doehat-ot-bishkeka-do-ozera-issyk-kul") return "Бишкек";
  return VIA_ALMATY.some((c) => m[1].startsWith(c)) ? "Алматы" : "Аэропорт Манас (Бишкек)";
}

/**
 * Hot spring articles get the «Заказать трансфер» button and form too (owner, Dec 2026). Value = the destination
 * prefilled in the form: a PLACES name where the spring sits in one (drivers are matched by these names), else "".
 */
export const SPRING_ARTICLES: Record<string, string> = {
  "/guide/ekskursii/gorjachie-istochniki-issyk-kulja": "",
  "/guide/ekskursii/gorjachiy-istochnik-ak-suu-kench": "Лесное (Ак-Суу)",
  "/guide/ekskursii/ushiele-altyn-arashan": "Лесное (Ак-Суу)", // the UAZ jeeps to the springs leave from Lesnoe
  "/guide/ekskursii/gorjachie-istochniki-djuuku-na-issyk-kule": "",
  "/guide/ekskursii/gorjachie-istochniki-ak-bermet": "Кара-Ой",
  "/guide/ekskursii/gorjachie-istochniki-evraziya": "Кара-Ой",
  "/guide/ekskursii/gorjachie-istochniki-goluboy-issyk-kul": "Чолпон-Ата",
  "/guide/ekskursii/thermal-spa-cholpon-ata": "Чолпон-Ата",
  "/guide/ekskursii/istochnik-ysyk-suu": "",
  "/guide/ekskursii/istochnik-tash-suu": "",
  "/guide/ekskursii/gorjachiy-istochnik-kaynar": "",
};

/** Telegram bot for notifications (supabase/migrations/0008_telegram.sql). */
export const TG_BOT = "IssykkulBizBot";

/** Ids in public/content/testimonials.json of the old site's client thanks that are about transfers (shown on /transfers and route pages). */
export const TRANSFER_TESTIMONIALS = [300, 258, 250, 227, 226, 224, 217, 210, 178, 165, 142, 128, 127, 120, 94, 93, 67, 57, 51, 46, 33, 19, 12, 11, 9];

/**
 * Share / search thumbnail of the transfer pages (Dec 2026: Google showed a snowy guest house from the old
 * stays block for the rides page). Partner Silk Way Trips' own car photo, cropped to 1200×630, R2 `site/og-transfer.jpg`.
 */
export const transferOg = (title: string, locale: string) => {
  const images = [{ url: "https://img.issykkul.biz/site/og-transfer.jpg", width: 1200, height: 630, alt: title }];
  return { openGraph: { siteName: "Issykkul.Biz", locale, type: "website" as const, title, images }, twitter: { card: "summary_large_image" as const, title, images } };
};
