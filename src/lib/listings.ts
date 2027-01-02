import { waNumber } from "@/lib/phone";
/**
 * Listings stored in Supabase (owner edits, plans, new listings added in the dashboard).
 *
 * Read at build time (and on the rare runtime render) with the publishable key: RLS returns
 * published listings only. If Supabase is unreachable the site falls back to the migrated JSON,
 * so a build never fails because of the database.
 */
import { SUPABASE_KEY, SUPABASE_URL, proxiedStorage } from "./supabase-config";
import agency from "./agency.json";

export interface DbListing {
  slug: string;
  /** set once a host has claimed the listing (or added it from the dashboard) */
  owner_id?: string | null;
  kind: "stay" | "driver" | "rental";
  name: string;
  status: string;
  plan: "start" | "standard" | "premium" | "driver" | "rental";
  plan_until: string | null;
  whatsapp: string | null;
  telegram: string | null;
  phone: string | null;
  data: {
    description?: string; descriptionHtml?: string; priceFrom?: number; village?: string; type?: string;
    /** Owner-edited amenities and paid services; override the migrated ones when set. */
    free?: string[]; paid?: { name: string; price: number | null }[];
    location?: { name: string; value: string }[]; locationNote?: string;
    roomStock?: { name: string; value: string }[]; roomsNote?: string;
    /** Exact map point "lat,lng". */
    geo?: string;
    closedUntil?: string;
    /** Rating on other sites with a link (shown as a badge, the reviews themselves stay there). */
    externalRatings?: { site: "booking" | "airbnb" | "google" | "tripadvisor"; rating: number; count?: number; url: string }[];
    /** Owner-chosen catalogue cover, top-of-page photos and albums. */
    cover?: string; gallery?: string[]; albums?: { title: string; photos: string[] }[];
    rooms?: { name: string; description: string; photos: string[]; prices: { period: string; price: number; per: string }[] }[];
    videos?: { src?: unknown; poster?: unknown; vertical?: unknown }[];
  };
  legacy_id: number | null;
  created_at: string;
}

/** The agency number: shown instead of the host's own contacts on the free Start plan. */
export const AGENCY_WHATSAPP = agency.whatsapp; // src/lib/agency.json
/** True for the agency number: it is shown for WhatsApp only, never as a phone to call. */
export const isAgencyNumber = (n?: string | null) => !!n && n.replace(/\D/g, "") === AGENCY_WHATSAPP.replace(/\D/g, "");

const FIELDS = "slug,kind,name,status,plan,plan_until,whatsapp,telegram,phone,data,legacy_id,created_at,owner_id";

const STAMP = Date.now().toString(36);
let cache: Promise<Map<string, DbListing>> | null = null;

export function getDbListings(): Promise<Map<string, DbListing>> {
  cache ??= (async () => {
    try {
      // The stamp makes every build read fresh data: Next.js (and the Cloudflare build cache) would
      // otherwise replay the response saved by a previous build. Pages stay static.
      const res = await fetch(`${SUPABASE_URL}/rest/v1/listings?select=${FIELDS}&status=eq.published&limit=5000`, {
        cache: "force-cache",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "x-build": STAMP },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = JSON.parse(proxiedStorage(await res.text())) as DbListing[]; // photo links via www.issykkul.biz
      return new Map(rows.map((r) => [r.slug, r]));
    } catch (e) {
      console.warn("[listings] Supabase unavailable, using migrated content only:", e);
      return new Map();
    }
  })();
  return cache;
}

/** Paid plans fall back to Start when their end date has passed. */
export function effectivePlan(r: Pick<DbListing, "plan" | "plan_until">): "start" | "standard" | "premium" {
  if (r.plan === "start") return "start";
  if (r.plan_until && r.plan_until < new Date().toISOString().slice(0, 10)) return "start";
  return r.plan === "premium" ? "premium" : "standard";
}

/**
 * Contacts a tourist sees: the host's own on paid plans. Start shows no contact buttons at all, only the
 * inquiry form, which goes straight to the host (0037_start_form.sql). A stay still carrying the agency
 * number (migrated, host number unknown) is treated like Start.
 */
export function visibleContacts(
  plan: "start" | "standard" | "premium",
  r: Partial<Pick<DbListing, "whatsapp" | "telegram" | "phone">>,
): { whatsapp: string; telegram?: string; phone: string; direct: boolean } {
  if (plan === "start" || !r.whatsapp || isAgencyNumber(r.whatsapp)) return { whatsapp: "", phone: "", direct: false };
  return { whatsapp: r.whatsapp, telegram: r.telegram || undefined, phone: r.phone || r.whatsapp, direct: true };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Owner's plain-text description → simple HTML paragraphs. */
export const textToHtml = (t: string) =>
  t.split(/\n{2,}/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join("\n");

export interface DbReview {
  id: number; listing_slug: string; author: string; from_place: string | null; traveled_with: string | null;
  stay_month: string | null; rating: number; title: string | null; text: string; created_at: string; photos?: string[];
  reply?: string | null; reply_by?: "owner" | "service" | null; reply_at?: string | null;
}

let reviewsCache: Promise<Map<string, DbReview[]>> | null = null;

/** Reviews written on the new site and approved by the admin, grouped by listing. */
export function getDbReviews(): Promise<Map<string, DbReview[]>> {
  reviewsCache ??= (async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/reviews?select=*&status=eq.published&order=created_at.desc&limit=10000`, {
        cache: "force-cache",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "x-build": STAMP },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const m = new Map<string, DbReview[]>();
      for (const r of (await res.json()) as DbReview[]) m.set(r.listing_slug, [...(m.get(r.listing_slug) ?? []), r]);
      return m;
    } catch (e) {
      console.warn("[reviews] Supabase unavailable, using migrated reviews only:", e);
      return new Map();
    }
  })();
  return reviewsCache;
}

let hiddenCache: Promise<Set<string>> | null = null;

/** Listings an admin hid or deleted: migrated stays among them must disappear from the site too. */
export function getHiddenSlugs(): Promise<Set<string>> {
  hiddenCache ??= (async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/hidden_listing_slugs`, {
        method: "POST",
        cache: "force-cache",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json", "x-build": STAMP },
        body: "{}",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Set((await res.json()) as string[]);
    } catch (e) {
      console.warn("[listings] hidden slugs unavailable:", e);
      return new Set<string>();
    }
  })();
  return hiddenCache;
}

export interface PageOverride {
  path: string; section: string | null; h1: string | null; seo_title: string | null; seo_description: string | null;
  html: string | null; photo: string | null; hidden: boolean; is_new: boolean; updated_at: string; created_at?: string;
  /** stays under the article: null = the old site's related stays, a village slug, or 'none' (0030) */
  stay_village?: string | null;
}

let pagesCache: Promise<Map<string, PageOverride>> | null = null;

/** Text pages edited or created in the admin panel (page_overrides), by path. */
export function getPageOverrides(): Promise<Map<string, PageOverride>> {
  pagesCache ??= (async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/page_overrides?select=*`, {
        cache: "force-cache",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "x-build": STAMP },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Map((JSON.parse(proxiedStorage(await res.text())) as PageOverride[]).map((p) => [p.path, p]));
    } catch (e) {
      console.warn("[pages] Supabase unavailable, using migrated pages only:", e);
      return new Map<string, PageOverride>();
    }
  })();
  return pagesCache;
}

export interface ReviewOverride {
  review_id: number; listing_slug: string; author: string | null; title: string | null; text: string | null;
  rating: number | null; hidden: boolean;
  reply?: string | null; reply_by?: "owner" | "service" | null; reply_at?: string | null;
}

let reviewOverridesCache: Promise<Map<number, ReviewOverride>> | null = null;

/** Admin edits of migrated reviews (review_overrides), by review id. */
export function getReviewOverrides(): Promise<Map<number, ReviewOverride>> {
  reviewOverridesCache ??= (async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/review_overrides?select=*&limit=10000`, {
        cache: "force-cache",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "x-build": STAMP },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Map(((await res.json()) as ReviewOverride[]).map((o) => [o.review_id, o]));
    } catch (e) {
      console.warn("[reviews] overrides unavailable:", e);
      return new Map<number, ReviewOverride>();
    }
  })();
  return reviewOverridesCache;
}

/** A driver shown on route pages: car and languages only — never the phone, e-mail or plate. */
export type PublicDriver = {
  slug: string; name: string; car?: string; year?: string; vehicle?: string; drive?: string; seats?: string;
  languages: string[]; photo?: string; trips: number; rating: number | null; n: number; super: boolean; pro: boolean;
  /** wa.me digits — only filled by getAllDrivers() for /transfers (owner, Dec 2026); route pages never get it. */
  wa?: string;
};

let statsCache: Promise<Record<string, { trips: number; rating: number | null; n: number; super: boolean; pro?: boolean }>> | null = null;

/** Published drivers who serve a route (same rule as driver_serves(): no places = everywhere), best first. */
/** Every published driver with a WhatsApp button for /transfers (owner's choice, Dec 2026), same order as the route pages. */
export async function getAllDrivers(): Promise<PublicDriver[]> {
  return getRouteDrivers(null, null, true);
}

export async function getRouteDrivers(from: string | null, to: string | null, withWa = false): Promise<PublicDriver[]> {
  statsCache ??= fetch(`${SUPABASE_URL}/rest/v1/rpc/public_driver_stats`, {
    method: "POST", cache: "force-cache",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json", "x-build": STAMP },
    body: "{}", signal: AbortSignal.timeout(8000),
  }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const [rows, stats] = await Promise.all([getDbListings(), statsCache]);
  const out: PublicDriver[] = [];
  for (const r of rows.values()) {
    if (r.kind !== "driver") continue;
    const d = r.data as Record<string, unknown>;
    const cities = (d.cities as string[] | undefined) ?? [];
    if (from && to && cities.length && !cities.includes(from) && !cities.includes(to)) continue;
    const s = stats[r.slug] ?? { trips: 0, rating: null, n: 0, super: false };
    const str = (k: string) => (typeof d[k] === "string" || typeof d[k] === "number" ? String(d[k]) : undefined);
    out.push({
      slug: r.slug, name: r.name.split(/\s+/)[0], car: str("car"), year: str("year"), vehicle: str("vehicle"), drive: str("drive"),
      seats: str("seats"), languages: (d.languages as string[] | undefined) ?? [], photo: (d.photos as string[] | undefined)?.[0],
      trips: s.trips, rating: s.rating == null ? null : Number(s.rating), n: s.n, super: s.super, pro: !!s.pro,
      ...(withWa && !isAgencyNumber(r.whatsapp ?? r.phone) && waNumber(r.whatsapp ?? r.phone).length >= 10 ? { wa: waNumber(r.whatsapp ?? r.phone) } : {}),
    });
  }
  return out.sort((a, b) => +b.super - +a.super || +b.pro - +a.pro || b.trips - a.trips || (b.rating ?? 0) - (a.rating ?? 0) || +!!b.photo - +!!a.photo);
}
