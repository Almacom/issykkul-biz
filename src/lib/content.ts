/**
 * Content migrated from the old site lives as JSON in /public/content
 * (built by scripts/migrate/build_content.py). It is served as static assets,
 * so it does not count towards the worker size limit.
 *
 * - On Cloudflare: read through the ASSETS binding.
 * - During `next build` / `next dev`: read from disk.
 */
import { freshYear } from "@/lib/year";
import type { Locale } from "@/i18n/routing";
import { sanitizeHtml } from "./sanitize";
import { reviewFromDb } from "./review-photos";
import brokenImages from "./broken-images.json";
import outdatedImages from "./outdated-images.json";
import betterCovers from "./better-covers.json";
import { thumbSrcSet } from "./thumbs";
import { ARTICLE_FIELDS, INDEX_FIELDS, STAY_FIELDS, localize, translator } from "./i18n-content";
import { effectivePlan, getDbListings, getDbReviews, getHiddenSlugs, getPageOverrides, getReviewOverrides, textToHtml, visibleContacts, type DbListing, type DbReview } from "./listings";
import { withExtraVillages } from "@/lib/villages-extra";

const memo = new Map<string, Promise<unknown>>();

async function fromAssets(path: string): Promise<unknown | undefined> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const assets = (env as { ASSETS?: { fetch: (u: string) => Promise<Response> } }).ASSETS;
    if (!assets) return undefined;
    const res = await assets.fetch(`https://assets.local${path}`);
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

async function fromDisk(path: string): Promise<unknown | undefined> {
  try {
    const fs = await import("node:fs/promises");
    const p = await import("node:path");
    const text = await fs.readFile(p.join(process.cwd(), "public", path), "utf8");
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function readContent<T>(path: string): Promise<T | null> {
  if (!memo.has(path)) {
    memo.set(path, (async () => (await fromDisk(path)) ?? (await fromAssets(path)) ?? null)());
  }
  return memo.get(path) as Promise<T | null>;
}

/* ---------- types ---------- */

export type StayType = "guest" | "cottage" | "pansionat" | "minipansionat" | "hotel" | "sanatorium" | "resort" | "yurt" | "apartment";
export const STAY_TYPES: StayType[] = ["guest", "pansionat", "minipansionat", "hotel", "cottage", "apartment", "sanatorium", "resort"];

export interface Village { slug: string; name: Record<Locale, string>; shore: "n" | "s" | "e" | "w" }

export interface StaySummary {
  slug: string;
  type: StayType;
  village: string | null;
  name: string;
  priceFrom: number | null;
  rating: number | null;
  reviewCount: number;
  plan: "start" | "standard" | "premium";
  photo: string | null;
  photoCount: number;
  /** Object id on the old site — grows with the date the listing was added. */
  oldId?: number;
  /** When the listing was added in the dashboard (listings created on the new site). */
  addedAt?: string;
  /** Temporarily closed until this date ("YYYY-MM-DD", from data.closedUntil, only while in the future at build time). */
  closedUntil?: string;
  /** Exact point "lat,lng" from the listing editor (data.geo), for the catalogue map. */
  geo?: string | null;
}

export interface Room {
  name: string;
  description: string;
  photos: string[];
  prices: { period: string; price: number; per: string }[];
}

export interface Stay extends StaySummary {
  oldId: number;
  h1: string;
  seoTitle: string;
  seoDescription: string;
  descriptionHtml: string;
  foodHtml: string;
  priceNote: string;
  rooms: Room[];
  photos: string[];
  /** Host videos (listing editor data.videos): MP4 in R2 with a poster frame, shown under the description. */
  videos?: { src: string; poster?: string; vertical?: boolean }[];
  /** Object albums from the old site (grounds, beach, cafe…), shown before room photos. */
  albums?: { title: string; photos: string[] }[];
  cover?: string | null;
  /** Old site's additional info: distances, room stock, free and paid services. */
  info?: import("@/components/StayFeatures").StayInfo | null;
  whatsapp: string;
  telegram?: string;
  phone?: string;
  /** false on the Start plan: the agency's contacts are shown instead of the host's. */
  directContacts?: boolean;
  /** EN/KY: the main text is translated (the page is indexed in that language). */
  translated?: boolean;
  /** Exact point "lat,lng" set in the dashboard (StayMap). */
  geo?: string | null;
  /** A host has claimed this page (false: compiled by the service from public data). */
  claimed?: boolean;
  /** Rating on Booking / Airbnb / Google / Tripadvisor with a link (set in the listing editor). */
  externalRatings?: { site: "booking" | "airbnb" | "google" | "tripadvisor"; rating: number; count?: number; url: string }[];
}

export interface Review {
  id: number; author: string; from: string; rating: number; date: string; title: string; text: string; with: string;
  /** Photo URLs (reviews written on the new site). */
  photos?: string[];
  /** Public reply under the review, written in the admin (0031_review_replies.sql). */
  reply?: { text: string; by: "owner" | "service"; date?: string } | null;
}

export interface ArticleSummary {
  path: string; section: string; h1: string; seoTitle: string; seoDescription: string; village: string | null;
  /** Card data for section pages. */
  photo?: string | null; excerpt?: string;
}
export interface Article extends ArticleSummary {
  html: string;
  relatedStays: string[];
  /** set in the admin (page_overrides.stay_village): show stays of this village instead, or 'none' */
  stayVillage?: string | null;
  faq?: { q: string; a: string }[];
  albums?: { title: string; photos: string[] }[];
  /** EN/KY: the text is translated (the page is indexed in that language). */
  translated?: boolean;
  /** pages added in the admin: when (page_overrides.created_at, 0043); edited text: when it was last changed */
  published?: string | null;
  updated?: string | null;
}

/* ---------- accessors ---------- */

export interface Testimonial { id: number; author: string; date: string; about: string; text: string; photo: string | null }
/** Thanks from the agency's clients on the old site (scripts/migrate/collect_testimonials.py). */
export const getTestimonials = async () => (await readContent<Testimonial[]>("/content/testimonials.json")) ?? [];

export const getVillages = async () => withExtraVillages((await readContent<Village[]>("/content/villages.json")) ?? []);
/* Migrated JSON + Supabase: owner edits and plans override the JSON; listings added on the new site are appended. */

/** Adds reviews approved on the new site to the migrated count and average rating. */
function withNewReviews<T extends StaySummary>(s: T, revs: DbReview[] | undefined): T {
  if (!revs?.length) return s;
  const oldSum = (s.rating ?? 0) * (s.reviewCount ?? 0);
  const count = (s.reviewCount ?? 0) + revs.length;
  return { ...s, reviewCount: count, rating: Math.round(((oldSum + revs.reduce((n, r) => n + r.rating, 0)) / count) * 100) / 100 };
}

/** data.closedUntil while it is still ahead (checked at build time). */
const closedUntil = (r: DbListing) => {
  const d = r.data?.closedUntil;
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= new Date().toISOString().slice(0, 10) ? d : undefined;
};

/** Old-site obj-thumbs (270 px) look blurry on cards: a wider photo of the same stay (scripts/migrate/pick_covers.py). */
const BETTER_COVERS = betterCovers as Record<string, string>;
const withBetterCover = <T extends StaySummary>(s: T): T => (BETTER_COVERS[s.slug] ? { ...s, photo: BETTER_COVERS[s.slug] } : s);

function applyDb<T extends StaySummary>(s: T, r: DbListing | undefined): T {
  if (!r) return s;
  return {
    ...s,
    name: r.name || s.name,
    village: r.data?.village ?? s.village,
    type: (r.data?.type as StayType) ?? s.type,
    plan: effectivePlan(r),
    priceFrom: r.data?.priceFrom ?? s.priceFrom,
    photo: r.data?.cover ?? r.data?.gallery?.[0] ?? s.photo,
    closedUntil: closedUntil(r),
    geo: r.data?.geo || null,
  };
}

function summaryFromDb(r: DbListing): StaySummary {
  return {
    slug: r.slug,
    type: ((r.data?.type as StayType) ?? "guest"),
    village: r.data?.village ?? null,
    name: r.name,
    priceFrom: r.data?.priceFrom ?? null,
    rating: null,
    reviewCount: 0,
    plan: effectivePlan(r),
    photo: r.data?.cover ?? r.data?.gallery?.[0] ?? null,
    photoCount: r.data?.gallery?.length ?? 0,
    addedAt: r.created_at,
    closedUntil: closedUntil(r),
    geo: r.data?.geo || null,
  };
}

export const getStayIndex = async (): Promise<StaySummary[]> => {
  const [base, db, revs, hidden] = await Promise.all([readContent<StaySummary[]>("/content/stays/index.json"), getDbListings(), getDbReviews(), getHiddenSlugs()]);
  const list = (base ?? []).filter((s) => !hidden.has(s.slug)).map(withBetterCover).map((s) => applyDb(s, db.get(s.slug)))
    .map((s) => (isBrokenImage(s.photo) ? { ...s, photo: null } : s));
  const known = new Set(list.map((s) => s.slug));
  for (const r of db.values()) if (r.kind === "stay" && !known.has(r.slug)) list.push(summaryFromDb(r));
  const edited = await editedReviewSlugs();
  return Promise.all(list.map((s) => withEditedReviews(s, edited, revs.get(s.slug))));
};

/** «цены 2026» in titles and descriptions → the current year (freshYear in src/lib/year.ts). */
const fresh = <T extends { h1: string; seoTitle: string; seoDescription: string } | null>(x: T): T =>
  x && { ...x, h1: freshYear(x.h1), seoTitle: freshYear(x.seoTitle), seoDescription: freshYear(x.seoDescription) };
export const getStayBySlug = async (slug: string, locale: Locale = "ru"): Promise<Stay | null> => fresh(await stayBySlug(slug, locale));
const stayBySlug = async (slug: string, locale: Locale): Promise<Stay | null> => {
  const [ruBase, db, hidden, tr] = await Promise.all([
    readContent<Stay>(`/content/stays/${slug}.json`), getDbListings(), getHiddenSlugs(), translator(locale, `stays/${slug}`),
  ]);
  const base = ruBase && tr ? localize(ruBase, STAY_FIELDS, tr) : ruBase;
  const t = (x: string) => tr?.(x) ?? x;
  if (hidden.has(slug)) return null;
  const r = db.get(slug);
  if (!base && !(r && r.kind === "stay")) return null;
  const stay: Stay = base
    ? applyDb(base, r)
    : {
        ...summaryFromDb(r!),
        oldId: 0,
        h1: r!.name,
        seoTitle: `${r!.name} — Иссык-Куль`,
        seoDescription: (r!.data?.description ?? "").slice(0, 160),
        descriptionHtml: "",
        foodHtml: "",
        priceNote: "",
        rooms: [],
        photos: [],
        whatsapp: "",
      };
  // renamed in the dashboard: the page heading and title follow the new name (the migrated ones kept the old)
  const norm = (x: string) => x.replace(/\s+/g, " ").trim();
  if (base && r?.name && norm(r.name) !== norm(base.name)) {
    stay.h1 = t(r.name);
    stay.seoTitle = `${t(r.name)} — цены, фото, отзывы`;
  }
  if (Array.isArray(r?.data?.videos)) stay.videos = r!.data.videos!
    .filter((v) => typeof v?.src === "string" && /^https:\/\//.test(v.src))
    .map((v) => ({ src: v.src as string, poster: typeof v.poster === "string" ? v.poster : undefined, vertical: v.vertical === true }));
  if (r?.data?.descriptionHtml) stay.descriptionHtml = sanitizeHtml(t(r.data.descriptionHtml));
  else if (r?.data?.description) stay.descriptionHtml = textToHtml(t(r.data.description));
  if (r?.data?.free || r?.data?.paid) {
    stay.info = {
      ...(stay.info ?? {}),
      ...(r.data.free ? { free: r.data.free.map(t) } : {}),
      ...(r.data.paid ? { paid: r.data.paid.map((p) => ({ name: t(p.name), price: p.price, text: "" })) } : {}),
    };
  }
  const dd = r?.data;
  if (dd?.geo) stay.geo = dd.geo;
  if (dd?.externalRatings?.length) stay.externalRatings = dd.externalRatings.filter((x) => /^https:\/\//.test(x.url) && x.rating > 0);
  if (dd?.cover) stay.cover = dd.cover;
  if (dd?.gallery?.length) stay.photos = [...dd.gallery, ...stay.photos.filter((p) => !dd.gallery!.includes(p))];
  if (dd?.albums) stay.albums = dd.albums.map((a) => ({ title: t(a.title), photos: a.photos }));
  if (dd?.location || dd?.roomStock) {
    stay.info = {
      ...(stay.info ?? {}),
      ...(dd.location ? { location: dd.location.map((x) => ({ name: t(x.name), value: t(x.value) })), locationNote: dd.locationNote ? t(dd.locationNote) : undefined } : {}),
      ...(dd.roomStock ? { rooms: dd.roomStock.map((x) => ({ name: t(x.name), value: t(x.value) })), roomsNote: dd.roomsNote ? t(dd.roomsNote) : undefined } : {}),
    };
  }
  if (dd?.rooms) {
    stay.rooms = dd.rooms.map((x) => ({
      name: t(x.name), description: x.description ? t(x.description) : "", photos: x.photos ?? [],
      prices: (x.prices ?? []).map((p) => ({ period: t(p.period), price: p.price, per: t(p.per) })),
    }));
    const min = Math.min(...stay.rooms.flatMap((x) => x.prices.map((p) => p.price)).filter((n) => n > 0));
    if (!dd.priceFrom && Number.isFinite(min)) stay.priceFrom = min;
  }
  if (tr) {
    const main = r?.data?.descriptionHtml || r?.data?.description || ruBase?.descriptionHtml || "";
    stay.translated = main ? !!tr(main) : !!tr(ruBase?.h1 ?? "");
  }
  // drop photos that did not survive the move (see isBrokenImage)
  stay.photos = okPhotos(stay.photos);
  if (isBrokenImage(stay.cover)) stay.cover = stay.photos[0] ?? null;
  if (isBrokenImage(stay.photo)) stay.photo = stay.photos[0] ?? null;
  if (stay.albums) stay.albums = stay.albums.map((x) => ({ ...x, photos: okPhotos(x.photos) })).filter((x) => x.photos.length);
  stay.rooms = (stay.rooms ?? []).map((x) => ({ ...x, photos: okPhotos(x.photos) }));
  stay.claimed = !!r?.owner_id;
  const c = visibleContacts(stay.plan, r ?? { whatsapp: base?.whatsapp });
  const revs = (await getDbReviews()).get(slug);
  return { ...(await withEditedReviews(stay, await editedReviewSlugs(), revs)), whatsapp: c.whatsapp, telegram: c.telegram, phone: c.phone, directContacts: c.direct };
};
export const getReviews = async (slug: string): Promise<Review[]> => {
  const [old, db, over] = await Promise.all([readContent<Review[]>(`/content/reviews/${slug}.json`), getDbReviews(), getReviewOverrides()]);
  const fresh: Review[] = (db.get(slug) ?? []).map(reviewFromDb);
  // admin edits of migrated reviews: changed text / name / rating, or hidden
  const edited = (old ?? []).flatMap((r) => {
    const o = over.get(r.id);
    if (!o) return [r];
    if (o.hidden) return [];
    return [{
      ...r, author: o.author ?? r.author, title: o.title ?? r.title, text: o.text ?? r.text, rating: o.rating ?? r.rating,
      reply: o.reply ? { text: o.reply, by: o.reply_by ?? "service", date: o.reply_at?.slice(0, 10) } : r.reply,
    }];
  });
  return [...fresh, ...edited];
};

/** Count and average rating from the reviews themselves, for stays whose migrated reviews an admin edited. */
async function withEditedReviews<T extends StaySummary>(s: T, editedSlugs: Set<string>, revs: DbReview[] | undefined): Promise<T> {
  if (!editedSlugs.has(s.slug)) return withNewReviews(s, revs);
  const all = await getReviews(s.slug);
  const rated = all.filter((r) => r.rating > 0);
  const rating = rated.length ? Math.round((rated.reduce((n, r) => n + r.rating, 0) / rated.length) * 100) / 100 : null;
  return { ...s, reviewCount: all.length, rating };
}
const editedReviewSlugs = async () => new Set([...(await getReviewOverrides()).values()].map((o) => o.listing_slug));
const plainText = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** Migrated article index + admin edits (title, photo, hidden) + pages created in the admin panel. */
export const getArticleIndex = async (locale: Locale = "ru"): Promise<ArticleSummary[]> => {
  const [ruBase, over, tr] = await Promise.all([readContent<ArticleSummary[]>("/content/articles/index.json"), getPageOverrides(), translator(locale)]);
  const base = ruBase && tr ? ruBase.map((a) => localize(a, INDEX_FIELDS, tr)) : ruBase;
  const list = (base ?? []).filter((a) => !over.get(a.path)?.hidden).map((a) => {
    const o = over.get(a.path);
    if (!o) return a;
    return {
      ...a,
      h1: o.h1 || a.h1, seoTitle: o.seo_title || a.seoTitle, seoDescription: o.seo_description || a.seoDescription,
      photo: o.photo || a.photo, excerpt: o.html ? plainText(o.html).slice(0, 180) : a.excerpt,
    };
  });
  for (const o of over.values()) {
    if (!o.is_new || o.hidden || list.some((a) => a.path === o.path)) continue;
    list.push({
      path: o.path, section: o.section ?? "guide", h1: o.h1 ?? o.path, seoTitle: o.seo_title || o.h1 || "", seoDescription: o.seo_description ?? "",
      village: null, photo: o.photo, excerpt: plainText(o.html ?? "").slice(0, 180),
    });
  }
  return list.map((a) => fresh(isBrokenImage(a.photo) ? { ...a, photo: null } : a));
};

export const getArticle = async (path: string, locale: Locale = "ru"): Promise<Article | null> => fresh(await articleByPath(path, locale));
const articleByPath = async (path: string, locale: Locale): Promise<Article | null> => {
  const file = path.replace(/^\//, "").replace(/\//g, "__");
  const [ruBase, over, tr] = await Promise.all([readContent<Article>(`/content/articles/${file}.json`), getPageOverrides(), translator(locale, `articles/${file}`)]);
  const o = over.get(path);
  if (o?.hidden) return null;
  if (!ruBase && !o?.is_new) return ruBase;
  const base = ruBase && tr ? localize(ruBase, ARTICLE_FIELDS, tr) : ruBase;
  const t = (x: string | null | undefined) => (x ? tr?.(x) ?? x : x);
  const a: Article = base ?? {
    path, section: o!.section ?? "guide", h1: t(o!.h1) ?? "", seoTitle: "", seoDescription: "", village: null, html: "", relatedStays: [],
  };
  if (tr) {
    const main = o?.html || ruBase?.html || "";
    a.translated = main ? !!tr(main) : !!tr(o?.h1 || ruBase?.h1 || "");
  }
  if (a.albums) a.albums = a.albums.map((x) => ({ ...x, photos: okPhotos(x.photos) })).filter((x) => x.photos.length);
  if (!o) return a;
  return {
    ...a,
    h1: t(o.h1) || a.h1, seoTitle: t(o.seo_title) || t(o.h1) || a.seoTitle, seoDescription: t(o.seo_description) || a.seoDescription,
    html: o.html != null ? sanitizeHtml(t(o.html)!) : a.html,
    stayVillage: o.stay_village ?? null,
    published: o.is_new ? o.created_at ?? o.updated_at : null,
    updated: o.html != null ? o.updated_at : null,
  };
};

const planRank = { premium: 2, standard: 1, start: 0 } as const;
export const byPromotion = (a: StaySummary, b: StaySummary) =>
  Number(!!a.closedUntil) - Number(!!b.closedUntil) || planRank[b.plan] - planRank[a.plan] || (b.reviewCount ?? 0) - (a.reviewCount ?? 0) || (b.rating ?? 0) - (a.rating ?? 0);

/** Photos are served from Cloudflare R2 (bucket issykkul-photos) via img.issykkul.biz. */
export const IMAGE_BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://img.issykkul.biz";
/**
 * Old-site photos that are HTML error pages in R2 (the old server did not return them during the move):
 * src/lib/broken-images.json, list in migration/broken-images.txt. They are left out of pages until restored.
 */
/** Old-site photos that no longer show the place as it is (e.g. a pool before renovation): src/lib/outdated-images.json, hidden the same way. */
const BROKEN = new Set<string>([...(brokenImages as string[]), ...(outdatedImages as string[])]);
const imgKey = (p: string) => {
  let k = p.replace(/^https?:\/\/[^/]+/i, "");
  try { k = decodeURIComponent(k); } catch {}
  return k.toLowerCase();
};
export const isBrokenImage = (p: string | null | undefined) => !!p && BROKEN.has(imgKey(p));
const okPhotos = (xs: string[] | undefined) => (xs ?? []).filter((p) => !isBrokenImage(p));

export const img = (p: string | null | undefined) => (p ? (p.startsWith("http") ? p : IMAGE_BASE + p) : null);

/** The agency number takes WhatsApp text only (owner's choice): no call links, no number shown in page text. */
const AGENCY_TEL = /<a\b[^>]*href="tel:[^"]*709[^"]*009[^"]*004[^"]*"[^>]*>[\s\S]*?<\/a>/gi;
const AGENCY_TEXT = /(WhatsApp:?\s*)?\+996[\s-]?\(?709\)?[\s-]?009[\s-]?004/g;

/** The old map page embedded Google maps in iframes, lost in the move: a heading about the map + an empty paragraph → the map again. */
const mapFrame = (zoom: number) =>
  `<iframe class="prose-map" src="https://maps.google.com/maps?q=${encodeURIComponent("Issyk-Kul Lake")}&z=${zoom}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen title="Issyk-Kul"></iframe>`;
const EMPTY_MAP = /(<p>\s*<strong>([^<]*(?:карт|map|карта)[^<]*)<\/strong>\s*<\/p>)\s*<p>\s*<\/p>/gi;

/**
 * The webcams page embedded Elcat players (webcam.elcat.kg:5443, no longer answers). The same Elcat cameras now stream HLS
 * from webcam.elcat.kg/<camera>/index.m3u8 (CORS open): each old player becomes a <video> started by ProseVideo, with a link
 * to the camera's page on kg.camera (the rights holder). The stray «г. Ош» heading of the old page goes too.
 */
const KG_CAMERA: Record<string, string> = {
  "589225622301509711776199": "Cholpon-Ata_Center_07_03_2022",
  "p4fGSLpw1PpJ1670843020669": "KarVen_4_Seasons",
  "052275274688088298715032": "Karakol_Vezd_25_11_2019",
  "995816260846723504129014": "Karakol_LyzhBaza_cam1",
};
const ELCAT_FRAME = /<iframe\b[^>]*src="[^"]*webcam\.elcat\.kg[^"]*name=([^"&]+)[^"]*"[^>]*><\/iframe>/gi;
const video = (src: string, link: string, label: string) =>
  `<figure class="cam-video"><video data-hls="${src}" muted playsinline controls preload="none"></video>` +
    `<figcaption>Прямая трансляция · <a href="${link}" target="_blank" rel="noopener">${label}</a></figcaption></figure>`;
const camFigure = (cam: string) => video(`https://webcam.elcat.kg/${cam}/index.m3u8`, `https://kg.camera/ru/camera/${cam}`, "kg.camera (ЭлКат)");
const camButton = (_: string, name: string) => (KG_CAMERA[name] ? camFigure(KG_CAMERA[name]) : "");
/** Cameras added after the old page: inserted before the Cholpon-Ata one, west to east. */
const EXTRA_CAMS = `<h2>Балыкчы — западный берег Иссык-Куля</h2>${camFigure("Balykchi")}`;
/** Kyrgyztelecom's Issyk-Kul cameras (list: online.kt.kg/gen/cameras), appended at the end of the page, west to east. */
const KT_CAMS: [number, string][] = [
  [37, "Боомское ущелье — дорога из Бишкека на Иссык-Куль"],
  [16, "Балыкчы, пляж Green City"],
  [42, "Бостери"],
  [21, "Тюп"],
  [12, "Каракол"],
  [39, "Каркыра — урочище у границы с Казахстаном"],
  [19, "Боконбаево — южный берег"],
];
const ktFigure = (n: number) => video(`https://stream.kt.kg:5443/live/camera${n}.m3u8`, "https://online.kt.kg/", "online.kt.kg (Кыргызтелеком)");
// .cam-optional: ProseVideo removes a camera whose stream fails (and the section when none is left)
const KT_SECTION = `<div class="cam-optional"><h2>Камеры Кыргызтелекома на Иссык-Куле</h2>` +
  KT_CAMS.map(([n, title]) => `<div class="cam-item"><h3>${title}</h3>${ktFigure(n)}</div>`).join("") + `</div>`;
const isWebcamsPage = (html: string) => html.includes("webcam.elcat.kg");

/** Rewrites image paths inside migrated HTML to the current image host; hides the agency phone number. */
export const withImageBase = (html: string) =>
  (isWebcamsPage(html) ? html + KT_SECTION : html)
    .replace(ELCAT_FRAME, camButton)
    .replace(/<h2>\s*г\. Ош, гора Сулайман-Тоо\s*<\/h2>/g, "")
    .replace(/<h2>Это вид на город\s*<a /, (m) => EXTRA_CAMS + m)
    .replace(/город<a /g, "город <a ")
    .replace(EMPTY_MAP, (_, head: string, text: string) => head + mapFrame(/мира|world|дүйнө/i.test(text) ? 3 : 9))
    .replace(AGENCY_TEL, "")
    .replace(AGENCY_TEXT, "Написать в WhatsApp")
    .replace(/<img\b[^>]*\bsrc="([^"]+)"[^>]*>/gi, (tag, src: string) => (isBrokenImage(src) ? "" : tag))
    // a photo at the start of a text paragraph (<p><img>Text…): the old site floated it beside the text
    .replace(/(<p\b[^>]*>\s*)<img\b(?![^>]*\bclass=)([^>]*>)(?=\s*[^\s<])/gi, '$1<img class="img-side"$2')
    .replace(/src="\/portals\//gi, `src="${IMAGE_BASE}/portals/`)
    .replace(/<img\b[^>]*>/gi, fastImg());

/**
 * Article photos on phones (Core Web Vitals, LCP): the first photo loads at once with high priority, the rest lazily,
 * and photos with small WebP copies get a srcset, so a phone downloads ~720 px WebP instead of the full PNG/JPEG.
 */
function fastImg() {
  let n = 0;
  return (tag: string) => {
    const first = n++ === 0;
    let out = tag;
    const src = tag.match(/\bsrc="([^"]+)"/i)?.[1];
    const set = !/\bsrcset=/i.test(tag) ? thumbSrcSet(src) : undefined;
    if (set) out = out.replace(/<img\b/i, `<img srcset="${set}" sizes="(max-width: 860px) calc(100vw - 32px), 800px"`);
    if (!/\bloading=/i.test(out)) out = out.replace(/<img\b/i, first ? '<img loading="eager" fetchpriority="high"' : '<img loading="lazy" decoding="async"');
    return out;
  };
}

export function villageName(villages: Village[], slug: string | null, locale: Locale): string {
  const v = villages.find((x) => x.slug === slug);
  return v ? v.name[locale] : locale === "en" ? "Issyk-Kul" : locale === "ky" ? "Ысык-Көл" : "Иссык-Куль";
}
