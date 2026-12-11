import done from "./thumbs.json";

/**
 * Small WebP copies of the photos in R2 (img.issykkul.biz): w/720/<key>.webp, cached for a year.
 * Made by scripts/migrate/make_thumbs.py; thumbs.json lists the R2 keys that have them (server-only: keep it out of
 * client components). Photos without copies (new uploads, Storage) keep the original only.
 */
const BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://img.issykkul.biz";
const HAS = new Set<string>(done as string[]);

/** srcset for a full photo URL, or undefined when there are no small copies. */
export function thumbSrcSet(url: string | null | undefined): string | undefined {
  if (!url || !url.startsWith(BASE + "/") || url.includes("?")) return undefined;
  const path = url.slice(BASE.length + 1);
  let key = path;
  try { key = decodeURIComponent(path); } catch { return undefined; }
  if (!HAS.has(key)) return undefined;
  return `${BASE}/w/720/${path}.webp 720w, ${url} 1600w`;
}
