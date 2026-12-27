import { createClient, processLock, type SupabaseClient } from "@supabase/supabase-js";

import { SUPABASE_KEY, SUPABASE_URL, supabaseApiUrl } from "./supabase-config";
export { SUPABASE_KEY, SUPABASE_URL, supabaseApiUrl };

let client: SupabaseClient | null = null;
/** the key the session was always stored under (derived from the project URL), kept when the client goes through the proxy */
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;

/** a request that hangs (bad mobile network) must fail instead of blocking sign-in forever */
function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
  const ctl = new AbortController();
  const id = setTimeout(() => ctl.abort(), 45_000);
  init?.signal?.addEventListener("abort", () => ctl.abort());
  return fetch(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(id));
}

/** Browser client (the cabinet and admin pages are client-rendered). */
export function supabase(): SupabaseClient {
  // in the browser, go through our own domain (/api/sb → Supabase): *.supabase.co is unreachable on some networks
  const url = supabaseApiUrl();
  client ??= createClient(url, SUPABASE_KEY, {
    global: { fetch: fetchWithTimeout },
    // processLock instead of the browser's navigator.locks: in some in-app browsers (Android Google / Telegram)
    // that lock never resolves and the dashboard hangs on «…» after sign-in
    auth: { flowType: "implicit", persistSession: true, detectSessionInUrl: true, lock: processLock, storageKey: STORAGE_KEY },
  });
  return client;
}

export type ListingStatus = "draft" | "pending" | "published" | "hidden";
export type ListingPlan = "start" | "standard" | "premium" | "driver" | "rental";

export interface Listing {
  id: number;
  slug: string;
  kind: "stay" | "driver" | "rental";
  owner_id: string | null;
  name: string;
  status: ListingStatus;
  plan: ListingPlan;
  plan_until: string | null;
  whatsapp: string | null;
  telegram: string | null;
  phone: string | null;
  data: {
    description?: string; descriptionHtml?: string; priceFrom?: number; village?: string; type?: string;
    free?: string[]; paid?: { name: string; price: number | null }[];
    car?: string; seats?: string; plate?: string; drive?: string; year?: string;
    /** Driver application (/become-driver). */
    email?: string; company?: boolean; vehicle?: string; languages?: string[]; cities?: string[]; photos?: string[];
    /** Owner-edited "Distances", "Room stock" and rooms; replace the migrated ones when set. */
    location?: { name: string; value: string }[]; locationNote?: string;
    roomStock?: { name: string; value: string }[]; roomsNote?: string;
    /** Exact map point "lat,lng". */
    geo?: string;
    externalRatings?: { site: "booking" | "airbnb" | "google" | "tripadvisor"; rating: number; count?: number; url: string }[];
    /** Owner-chosen catalogue cover, top-of-page photos and albums. */
    cover?: string; gallery?: string[]; albums?: { title: string; photos: string[] }[];
    rooms?: { name: string; description: string; photos: string[]; prices: { period: string; price: number; per: string }[] }[];
    /** Premium: busy nights "YYYY-MM-DD" (BusyCalendar) and when the host last changed them. */
    busy?: string[]; busyUpdated?: string;
    /** "YYYY-MM-DD": the stay takes no guests until this date (page shows a notice, no form or contacts). */
    closedUntil?: string;    /** Rental car (kind = "rental", /arenda-avto): company, price per day, gearbox, website, short terms. */
    firm?: string; price?: number; currency?: "USD" | "KGS"; transmission?: "auto" | "manual"; site?: string; terms?: string;
  };
  legacy_id: number | null;
  updated_at: string;
}

export interface Profile {
  id: string;
  full_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  role: "owner" | "driver" | "tourist" | "admin" | "superadmin";
  tg_chat_id?: number | null;
}

export interface Claim {
  id: number;
  listing_id: number;
  user_id: string;
  message: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  listings?: { name: string; slug: string } | null;
  profiles?: { email: string | null; full_name: string | null; phone: string | null } | null;
}

const TR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya", ө: "o", ү: "u", ң: "n",
};

/** URL slug for a new listing, e.g. "Гостевой дом Айгуль" → "gostevoy-dom-aygul-4f2k". */
export function makeSlug(name: string): string {
  const base = [...name.toLowerCase()].map((c) => TR[c] ?? c).join("")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "object";
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}
