import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { pageAlternates } from "@/lib/i18n-content";
import { STAY_TYPES, byPromotion, getStayIndex, getVillages, img } from "@/lib/content";
import { VILLAGE_LATLNG, parseGeo } from "@/lib/geo";
import { thumbSrcSet } from "@/lib/thumbs";
import type { MapStay, MapVillage } from "@/components/StaysMap";
import { StayCard } from "@/components/StayCard";
import { PAGE_SIZE, StayCatalog, type CatalogItem } from "@/components/StayCatalog";
import { JoinPromo } from "@/components/JoinPromo";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "stays" });
  // filtered views (?village=… etc.) are the same static page, canonical to the catalogue
  return { title: t("title"), alternates: pageAlternates(locale, "/stays") };
}

/**
 * Stays catalogue. Built once (static): every card is rendered here, and StayCatalog filters, sorts and pages
 * them in the browser from the URL (?village=&type=&max=&q=&sort=&page=&view=). No server work per request —
 * this page used to be rendered on every request and hit the Workers CPU limit.
 */
export default async function StaysPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const [all, villages] = await Promise.all([getStayIndex(), getVillages()]);
  const stays = [...all].sort(byPromotion);
  const items: CatalogItem[] = stays.map((s, i) => ({
    slug: s.slug, village: s.village, type: s.type, price: s.priceFrom, rating: s.rating, reviews: s.reviewCount,
    addedAt: s.addedAt ?? "", oldId: s.oldId ?? 0, name: s.name, rank: i,
  }));
  const withStays = villages.filter((v) => all.some((s) => s.village === v.slug)).map((v) => ({ slug: v.slug, name: v.name[locale] }));
  const villageNames = Object.fromEntries(villages.map((v) => [v.slug, Object.values(v.name)]));
  // the map next to the list: exact points from the listing editor, the others at their village; small photos for the pin cards
  const mapStays: MapStay[] = stays.map((s) => {
    const url = img(s.photo);
    const small = thumbSrcSet(url)?.split(" ")[0];
    return { slug: s.slug, name: s.name, village: s.village, price: s.priceFrom, rating: s.rating, reviews: s.reviewCount,
      point: parseGeo(s.geo), photo: small ?? url };
  });
  const mapVillages: MapVillage[] = villages.filter((v) => VILLAGE_LATLNG[v.slug]).map((v) => ({ slug: v.slug, name: v.name[locale], point: VILLAGE_LATLNG[v.slug] }));
  const types = STAY_TYPES.map((k) => ({ key: k, label: t(`types.${k}`) }));
  // every card, the first page visible until the browser takes over
  const cards = stays.map((s, i) => <div key={s.slug} data-slug={s.slug} hidden={i >= PAGE_SIZE}><StayCard stay={s} villages={villages} eager={i === 0} /></div>);
  const plain = (
    <>
      <div className="sec-head"><div><h1 style={{ fontSize: "clamp(22px,3vw,34px)" }}>{t("stays.title")}</h1><p>{t("stays.found", { count: stays.length })}</p></div><JoinPromo only="host" /></div>
      <div className="grid cat-grid">{cards}</div>
    </>
  );

  return (
    <section className="block">
      <div className="wrap">
        <Suspense fallback={plain}>
          <StayCatalog items={items} villages={withStays} types={types} villageNames={villageNames}
            map={{ stays: mapStays, villages: mapVillages, hrefBase: locale === "ru" ? "" : `/${locale}` }} aside={<JoinPromo only="host" />}>
            {cards}
          </StayCatalog>
        </Suspense>
      </div>
    </section>
  );
}
