import { img, type StaySummary } from "@/lib/content";
import { VILLAGE_LATLNG, parseGeo } from "@/lib/geo";
import { thumbSrcSet } from "@/lib/thumbs";
import type { MapStay, MapVillage } from "@/components/StaysMap";

/** Data for StaysMap (/stays next to the list, home «Где остановиться»): exact points from the listing editor, the others at their village; small photos for the pin cards. */
export function staysMapData(stays: StaySummary[], villages: { slug: string; name: Record<string, string> }[], locale: string): { stays: MapStay[]; villages: MapVillage[] } {
  return {
    stays: stays.map((s) => {
      const url = img(s.photo);
      const small = thumbSrcSet(url)?.split(" ")[0];
      return { slug: s.slug, name: s.name, village: s.village, price: s.priceFrom, rating: s.rating, reviews: s.reviewCount, point: parseGeo(s.geo), photo: small ?? url };
    }),
    villages: villages.filter((v) => VILLAGE_LATLNG[v.slug]).map((v) => ({ slug: v.slug, name: v.name[locale], point: VILLAGE_LATLNG[v.slug] })),
  };
}
