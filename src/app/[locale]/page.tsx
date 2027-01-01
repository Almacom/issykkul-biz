import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { pageAlternates } from "@/lib/i18n-content";
import { IMAGE_BASE, STAY_TYPES, byPromotion, getArticleIndex, getReviews, getStayIndex, getVillages, type Review, type StaySummary } from "@/lib/content";
import { villageCounts } from "@/components/LakeMap";
import { HomeMap } from "@/components/HomeMap";
import { staysMapData } from "@/lib/stays-map";
import { HeroSearch } from "@/components/HeroSearch";
import { TRANSFER_ROUTES, placeLabel } from "@/lib/transfers";
import { StayCard } from "@/components/StayCard";
import { Rail } from "@/components/Rail";
import { LANDINGS } from "@/lib/landings";
import { Photo } from "@/components/Photo";

/** The site has worked since 2010 (17 years at the 2027 relaunch); grows by itself every year. */
const SITE_YEARS = Math.max(17, new Date().getFullYear() - 2010);

/** Category landing page for each stay type (e.g. guest → /chastnyy-sektor). */
const TYPE_LANDING: Record<string, string> = Object.fromEntries(
  Object.entries(LANDINGS).filter(([, l]) => l.types?.length === 1 && !l.village).map(([slug, l]) => [l.types![0], slug]),
);

/** Photo per accommodation category that shows what it is (picked from the listings' own grounds albums). */
const CATEGORY_PHOTOS: Record<string, string> = {
  guest: "/portals/0/gha_imgs/adilet-dvor/dvor-gostevoy-dom-adilet-na-issyk-kule-17_56.jpg",
  cottage: "/portals/0/gha_imgs/sanrayz-villas-v-pansionate-kolumb/vid-kottedzha-sanrayz-villas41_662.jpg",
  pansionat: "/portals/0/gha_imgs/vavilon-territoriya/lyuks-2-kh-mestnyy-v-domakh-pansionat-vavilon-na-issyk-kule6.jpg_851_34.jpg",
  hotel: "/portals/0/gha_imgs/delfin/%D0%B4%D0%B5%D0%BB%D1%8C%D1%84%D0%B8%D0%BD%20%D0%B4%D0%B5%20%D0%BB%D1%8E%D0%BA%D1%81%201.jpg",
  minipansionat: "/portals/0/gha_imgs/valencia/valencia1.jpg",
  resort: "/portals/0/gha_imgs/capriz/capriz2.jpg",
  sanatorium: "/portals/0/gha_imgs/goluboi-issykkul/stolovaya-goluboi-issykkul-14_242.jpg",
};



/** Popular transfer routes shown on the home page. */
const HOME_ROUTES = ["aeroport-manas-issyk-kul", "bishkek-cholpon-ata", "bishkek-karakol", "aeroport-manas-karakol", "almaty-karakol", "bishkek-bosteri"];

/**
 * Three recent five-star reviews for the home page: from the most reviewed stays, one per stay and village,
 * text long enough to say something but short enough for a card. Picked at build time.
 */
/** Villages with their own row of stays on the home page (titles in home.vrow.<slug>). */
const HOME_VILLAGES = ["bosteri", "cholpon-ata", "karakol"];

async function homeReviews(stays: StaySummary[]): Promise<(Review & { stay: StaySummary })[]> {
  const pool = [...stays].filter((s) => s.reviewCount >= 10).sort((a, b) => b.reviewCount - a.reviewCount).slice(0, 30);
  const lists = await Promise.all(pool.map(async (s) => (await getReviews(s.slug))
    .filter((r) => r.rating >= 5 && r.text.length >= 160 && r.text.length <= 420 && r.author)
    .map((r) => ({ ...r, stay: s }))));
  const best = lists.map((l) => l.sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0]).filter((r) => r !== undefined)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const out: (Review & { stay: StaySummary })[] = [];
  const villagesUsed = new Set<string | null>();
  for (const r of best) {
    if (villagesUsed.has(r.stay.village)) continue;
    villagesUsed.add(r.stay.village);
    out.push(r);
    if (out.length === 3) break;
  }
  return out;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: pageAlternates(locale, "/") };
}

export default async function Home({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const [stays, villages, articles] = await Promise.all([getStayIndex(), getVillages(), getArticleIndex(locale)]);
  // Home "Popular with tourists": Premium listings only once there are enough of them (a paid perk);
  // until then Premium first, the rest filled by number of reviews and rating.
  const sorted = [...stays].sort(byPromotion);
  const premium = sorted.filter((s) => s.plan === "premium");
  const top = (premium.length >= 4 ? premium : sorted).slice(0, 8);
  // Recently added: newest old-site ids first (DB created_at once owners add listings), not repeating the popular block.
  const topSlugs = new Set(top.map((s) => s.slug));
  const newest = [...stays].filter((s) => !topSlugs.has(s.slug)).sort((a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? "") || (b.oldId ?? 0) - (a.oldId ?? 0)).slice(0, 8);
  // Airbnb-style rows for the three main places: the village's best stays (Premium first, then reviews), not repeating «Popular».
  const villageRows = HOME_VILLAGES.map((slug) => ({
    slug,
    name: villages.find((v) => v.slug === slug)?.name[locale] ?? slug,
    count: stays.filter((s) => s.village === slug).length,
    list: sorted.filter((s) => s.village === slug && !s.closedUntil && !topSlugs.has(s.slug)).slice(0, 10),
  })).filter((r) => r.list.length >= 4);
  // Categories: count per type, photo = cover of the most reviewed listing of that type, link = category landing.
  const categories = STAY_TYPES.map((type) => {
    const list = stays.filter((s) => s.type === type);
    const best = [...list].filter((s) => s.photo).sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0))[0];
    return { type, count: list.length, photo: CATEGORY_PHOTOS[type] ?? best?.photo ?? null, href: TYPE_LANDING[type] ? `/${TYPE_LANDING[type]}` : `/stays?type=${type}` };
  }).filter((c) => c.count > 0).sort((a, b) => b.count - a.count);
  const reviewsTotal = stays.reduce((n, s) => n + (s.reviewCount || 0), 0);
  // Average rating over all reviews (weighted by each stay's count); the reviews block is Russian text, so not on /en.
  const rated = stays.filter((s) => s.rating && s.reviewCount);
  const ratedCount = rated.reduce((n, s) => n + s.reviewCount, 0);
  const avgRating = ratedCount ? rated.reduce((n, s) => n + (s.rating ?? 0) * s.reviewCount, 0) / ratedCount : 0;
  const quotes = locale === "en" ? [] : await homeReviews(stays);
  const withStays = villages.filter((v) => stays.some((s) => s.village === v.slug));
  const guides = articles.filter((a) => a.section === "guide/sela" || a.section === "guide/ekskursii").slice(0, 6);

  const villageList = withStays.map((v) => ({ slug: v.slug, name: v.name[locale] }));
  const counts = villageCounts(stays);
  const byCount = [...withStays].sort((a, b) => (counts.get(b.slug) ?? 0) - (counts.get(a.slug) ?? 0));
  const routes = HOME_ROUTES.map((slug) => TRANSFER_ROUTES.find((r) => r.slug === slug)).filter((r) => r !== undefined);
  const guideCards = guides.filter((a) => a.photo).slice(0, 3);

  return (
    <>
      <section className="hero">
        {/* Lake Issyk-Kul near Cholpon-Ata, photo by Bgag, CC0 (Wikimedia Commons). Stored in R2 under site/. */}
        <picture className="scene">
          <source type="image/webp" srcSet={`${IMAGE_BASE}/site/hero-1000.webp 1000w, ${IMAGE_BASE}/site/hero-1280.webp 1280w, ${IMAGE_BASE}/site/hero-1920.webp 1920w`} sizes="100vw" />
          <img src={`${IMAGE_BASE}/site/hero-1920.jpg`} srcSet={`${IMAGE_BASE}/site/hero-1000.jpg 1000w, ${IMAGE_BASE}/site/hero-1280.jpg 1280w, ${IMAGE_BASE}/site/hero-1920.jpg 1920w`} sizes="100vw" alt={t("home.eyebrow")} fetchPriority="high" />
        </picture>
        <div className="shade" />
        <div className="wrap">
          <h1>{t("home.title")}</h1>
          <p className="lead">{t("home.lead")}</p>
          <HeroSearch villages={villageList} types={categories.map((c) => ({ key: c.type, label: t(`types.${c.type}`) }))} />
          <p className="hero-since">{t("home.since", { years: SITE_YEARS, stays: stays.length, reviews: reviewsTotal })}</p>
        </div>
      </section>

      <section className="block shore">
        <div className="wrap">
          <div className="sec-head"><div><h2>{t("home.shoreTitle")}</h2><p>{t("home.shoreLead")}</p></div></div>
          <div className="shore-map">
            <HomeMap {...staysMapData(stays, villages, locale)} hrefBase={locale === "ru" ? "" : `/${locale}`} />
          </div>
          <ul className="shore-list">
            {byCount.map((v) => (
              <li key={v.slug}><Link href={{ pathname: "/stays", query: { village: v.slug } }}>{v.name[locale]} <span>{counts.get(v.slug)}</span></Link></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="block sec-tight">
        <div className="wrap">
          <div className="sec-head"><div><h2>{t("home.popular")}</h2></div><Link className="btn ghost sm" href="/stays">{t("home.seeAll")}</Link></div>
          <div className="grid">{top.map((s) => <StayCard key={s.slug} stay={s} villages={villages} />)}</div>
          <div className="type-row">
            <h3>{t("home.catTitle")}</h3>
            <ul>
              {categories.map((c) => (
                <li key={c.type}><Link href={c.href}>{t(`home.cat.${c.type}`)} <span>{c.count}</span></Link></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="block sec-tight">
        <div className="wrap">
          <div className="trp">
            <div className="trp-top">
              <h2>{t("home.trTitle")}</h2>
              <ul className="trp-pros">
                {[1, 2, 3].map((i) => (
                  <li key={i}>
                    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <div><b>{t(`home.trPro${i}t`)}</b><span>{t(`home.trPro${i}`)}</span></div>
                  </li>
                ))}
              </ul>
              <ul className="trp-routes">
                {routes.map((r) => (
                  <li key={r.slug}>
                    <Link href={`/transfers/${r.slug}`}>
                      <b>{placeLabel(r.from, locale)} — {placeLabel(r.to, locale)}</b>
                      <span>{t("home.routeMeta", { km: r.km, h: r.hours })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="trp-cta">
              <p>{t("home.trLead")}</p>
              <Link className="btn" href="/transfers#request">{t("home.trButton")}</Link>
            </div>
          </div>
        </div>
      </section>

      {villageRows.length > 0 && (
        <section className="block sec-tight">
          <div className="wrap vrows">
            {villageRows.map((r) => (
              <div key={r.slug} className="vrow">
                <Link className="vrow-head" href={`/stays?village=${r.slug}`}>
                  <h2>{t(`home.vrow.${r.slug}`)}</h2>
                  <span className="vrow-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                  <span className="vrow-count">{t("home.vrowCount", { n: r.count })}</span>
                </Link>
                <Rail prev={t("home.railPrev")} next={t("home.railNext")}>
                  {r.list.map((s) => <StayCard key={s.slug} stay={s} villages={villages} pick />)}
                </Rail>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="block sec-tight">
        <div className="wrap">
          <div className="sec-head"><div><h2>{t("home.howTitle")}</h2><p>{t("home.howLead")}</p></div></div>
          <ol className="how">
            {[1, 2, 3].map((i) => (
              <li key={i}><h3>{t(`home.how${i}t`)}</h3><p>{t(`home.how${i}`)}</p></li>
            ))}
          </ol>
        </div>
      </section>

      {quotes.length === 3 && (
        <section className="block sec-tight">
          <div className="wrap">
            <div className="hrev">
              <div className="hrev-head">
                <h2>{t("home.revTitle")}</h2>
                <div className="hrev-score">
                  <b>{avgRating.toLocaleString(locale === "ky" ? "ky-KG" : "ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>
                  <span className="stars" aria-hidden="true">★★★★★</span>
                </div>
                <p>{t("home.revScore", { count: ratedCount.toLocaleString("ru-RU") })}</p>
                <Link className="btn ghost sm" href="/otzyvy">{t("home.revAll")}</Link>
              </div>
              <div className="hrev-list">
                {quotes.map((r) => (
                  <figure key={r.id} className="hrev-card">
                    <span className="stars" aria-label={t("home.revStars")}>★★★★★</span>
                    <blockquote>{r.text}</blockquote>
                    <figcaption>
                      <span className="ava" aria-hidden="true">{r.author[0]}</span>
                      <span>
                        <span><b>{r.author}</b>{r.from ? <span className="note"> · {r.from}</span> : null}</span>
                        <Link href={`/stays/${r.stay.slug}`}>{r.stay.name}{r.stay.village ? ` · ${villages.find((v) => v.slug === r.stay.village)?.name[locale] ?? ""}` : ""}</Link>
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {guides.length > 0 && (
        <section className="block sec-tight">
          <div className="wrap">
            <div className="sec-head"><div><h2>{t("guide.title")}</h2><p>{t("guide.lead")}</p></div><Link className="btn ghost sm" href="/guide">{t("guide.all")}</Link></div>
            {guideCards.length === 3 ? (
              <div className="gcards">
                {guideCards.map((a) => (
                  <Link key={a.path} className="gcard" href={a.path}>
                    <div className="ph"><Photo src={a.photo!} alt={a.h1} /></div>
                    <b>{a.h1}</b>
                    {a.excerpt && <span>{a.excerpt}</span>}
                  </Link>
                ))}
              </div>
            ) : <ul className="alist">{guides.map((a) => <li key={a.path}><Link href={a.path}>{a.h1}</Link></li>)}</ul>}
          </div>
        </section>
      )}

      <section className="block sec-tight">
        <div className="wrap">
          <div className="sec-head"><div><h2>{t("home.newTitle")}</h2></div><Link className="btn ghost sm" href="/stays?sort=newest">{t("home.seeAll")}</Link></div>
          <div className="grid">{newest.map((s) => <StayCard key={s.slug} stay={s} villages={villages} />)}</div>
        </div>
      </section>

      <section className="block sec-tight">
        <div className="wrap">
          <div className="cta">
            <div>
              <h2>{t("home.ctaTitle")}</h2>
              <p>{t("home.ctaLead")}</p>
              <p style={{ marginTop: 22 }}><Link className="btn cta-btn" href="/pricing">{t("home.ctaButton")}</Link></p>
            </div>
            <div className="nums">
              <div><b>0%</b>{t("home.cta1")}</div>
              <div><b>{t("home.cta2v")}</b>{t("home.cta2")}</div>
              <div><b>{t("home.cta3v")}</b>RU · EN · KG</div>
              <div><b>{t("home.factYearsN", { n: SITE_YEARS })}</b>{t("home.cta4")}</div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
