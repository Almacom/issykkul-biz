import { img } from "@/lib/content";
import { thumbSrcSet } from "@/lib/thumbs";
import { Scene } from "./Scene";

/** Real photo when available, otherwise the drawn placeholder. Small WebP copies via srcset where they exist. */
export function Photo({ src, alt, seed = 1, eager, full, sizes = "(max-width: 700px) calc(100vw - 32px), 380px" }: {
  src: string | null | undefined; alt: string; seed?: number; eager?: boolean; sizes?: string;
  /** big photos (stay page gallery): let the browser pick the original on wide or dense screens. Cards (default)
   * always take the 720 px WebP copy: phones with 3× screens otherwise download the 1600 px original (mobile LCP). */
  full?: boolean;
}) {
  const url = img(src);
  if (!url) return <Scene seed={seed} mood={seed % 4} />;
  const set = thumbSrcSet(url);
  if (set && !full) {
    const small = set.split(" ")[0];
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="photo" src={small} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />;
  }
  // the 720 px copy is announced as 1100w: a phone (≤ ~1100 device px for a full-width photo) still takes it, desktops take the original
  const srcSet = set?.replace(" 720w,", " 1100w,");
  return (
    // Plain <img>: photos come from R2 (img.issykkul.biz), the copies are made ahead of time.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="photo" src={url} srcSet={srcSet} sizes={srcSet ? sizes : undefined} alt={alt}
      loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
  );
}
