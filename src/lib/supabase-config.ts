/** Public project URL and publishable key — safe in the browser; access is limited by RLS. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://khsashrpjnbiywhshlan.supabase.co";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY ?? "sb_publishable_QXrgalyv4lEfvSckWNPchQ_P0JoHv19";

/** Base URL for Supabase calls from the browser: on issykkul.biz through our own /api/sb proxy (supabase.co is blocked on some networks). */
export function supabaseApiUrl(): string {
  return typeof window !== "undefined" && /(^|\.)issykkul\.biz$/.test(window.location.hostname) ? `${window.location.origin}/api/sb` : SUPABASE_URL;
}

/** Public Storage files (car / room / review / article photos) are shown through our domain too, with edge caching. */
export const STORAGE_PUBLIC = "https://www.issykkul.biz/api/sb/storage/v1/object/public";
/** Rewrites direct Supabase Storage links (in saved URLs, HTML, JSON text) to the www.issykkul.biz proxy. */
export const proxiedStorage = (s: string) => s.split(`${SUPABASE_URL}/storage/v1/object/public`).join(STORAGE_PUBLIC);
