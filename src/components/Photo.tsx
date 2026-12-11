import { img } from "@/lib/content";
import { thumbSrcSet } from "@/lib/thumbs";
import { Scene } from "./Scene";

/** Real photo when available, otherwise the drawn placeholder. Small WebP copies via srcset where they exist. */
export function Photo({ src, alt, seed = 1, eager, sizes = "(max-width: 700px) calc(100vw - 32px), 380px" }: {
  src: string | null | undefined; alt: string; seed?: number; eager?: boolean; sizes?: string;
}) {
  const url = img(src);
  if (!url) return <Scene seed={seed} mood={seed % 4} />;
  const srcSet = thumbSrcSet(url);
  return (
    // Plain <img>: photos come from R2 (img.issykkul.biz), the copies are made ahead of time.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="photo" src={url} srcSet={srcSet} sizes={srcSet ? sizes : undefined} alt={alt}
      loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
  );
}
