import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getReviews, getStayBySlug, getStayIndex, getVillages, img, villageName, withImageBase } from "@/lib/content";
import { LANDINGS } from "@/lib/landings";
import { FromPrice, Money } from "@/components/Currency";
import { StayFeatures } from "@/components/StayFeatures";
import { ReviewForm } from "@/components/ReviewForm";
import { LiveReviews } from "@/components/LiveReviews";
import { GalleryViewer, type PhotoGroup } from "@/components/GalleryViewer";
import { SITE_URL } from "@/lib/site";
import { contentMeta } from "@/lib/i18n-content";
import { Photo } from "@/components/Photo";
import { StayMap } from "@/components/StayMap";
import { EditStayButton } from "@/components/EditStayButton";
import { InquiryForm } from "@/components/InquiryForm";
import { ContactButtons } from "@/components/ContactButtons";
import { BusyCalendar } from "@/components/BusyCalendar";
import { Reviews } from "@/components/Reviews";
import { StayCard } from "@/components/StayCard";
import { similarStays } from "@/lib/similar";

type P = { params: Promise<{ locale: Locale; slug: string }> };
export const dynamicParams = false;

/** Rating → word, like booking sites: 4.5+ excellent, 4+ very good, 3.5+ good. */
const ratingWord = (r: number) => (r >= 4.5 ? "excellent" : r >= 4 ? "veryGood" : r >= 3.5 ? "good" : "ok");

export async function generateStaticParams() {
  const stays = await getStayIndex();
  return routing.locales.flatMap((locale) => stays.map((s) => ({ locale, slug: s.slug })));
}

const TYPE_LANDING: Record<string, string> = Object.fromEntries(
  Object.entries(LANDINGS).filter(([, l]) => l.types?.length === 1 && !l.village).map(([slug, l]) => [l.types![0], slug]),
);

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = await getStayBySlug(slug, locale);
  if (!s) return {};
  const full = locale === "ru" || s.translated;
  return {
    title: { absolute: full ? s.seoTitle : `${s.name} — Issyk-Kul` },
    description: full ? s.seoDescription : undefined,
    ...(await contentMeta(`/stays/${slug}`, locale, async (l) => !!(await getStayBySlug(slug, l))?.translated)),
    openGraph: { images: s.photos[0] ? [img(s.photos[0])!] : undefined },
  };
}

export default async function StayPage({ params }: P) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [stay, villages, reviews, index] = await Promise.all([getStayBySlug(slug, locale), getVillages(), getReviews(slug), getStayIndex()]);
  if (!stay) notFound();
  const t = await getTranslations();
  const vName = villageName(villages, stay.village, locale);
  const closedDate = stay.closedUntil ? new Date(`${stay.closedUntil}T12:00:00Z`).toLocaleDateString(locale === "ky" ? "ky-KG" : locale, { day: "numeric", month: "long", year: "numeric" }) : "";
  const similar = similarStays(stay, index.filter((s) => !s.closedUntil));
  const v = villages.find((x) => x.slug === stay.village);
  const landing = TYPE_LANDING[stay.type];
  const gallery = stay.photos.slice(0, 5);
  const albumGroups: PhotoGroup[] = [
    ...(stay.albums ?? []).map((a) => ({ title: a.title, urls: a.photos.map((p) => img(p)!) })),
    ...stay.rooms.filter((r) => r.photos.length).map((r) => ({ title: r.name, urls: r.photos.map((p) => img(p)!) })),
  ];
  // photos added in the dashboard (data.gallery) are in no album: show them first in the viewer
  const inAlbums = new Set(albumGroups.flatMap((g) => g.urls));
  const loose = stay.photos.map((p) => img(p)!).filter((u, i, all) => u && !inAlbums.has(u) && all.indexOf(u) === i);
  // vertical host videos go into the photo viewer (first group; the last top tile opens them), horizontal ones get a full-width block
  const vertVideos = (stay.videos ?? []).filter((v) => v.vertical);
  const wideVideos = (stay.videos ?? []).filter((v) => !v.vertical);
  const posters = Object.fromEntries(vertVideos.map((v) => [v.src, v.poster ?? ""]));
  const photoGroups: PhotoGroup[] = loose.length ? [{ title: "", urls: loose }, ...albumGroups] : albumGroups;
  const groups: PhotoGroup[] = vertVideos.length ? [{ title: t("stay.videos"), urls: vertVideos.map((v) => v.src) }, ...photoGroups] : photoGroups;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": stay.type === "hotel" ? "Hotel" : "LodgingBusiness",
    name: stay.name,
    description: stay.seoDescription,
    url: `${SITE_URL}/stays/${slug}`,
    image: stay.photos.slice(0, 5).map((p) => img(p)),
    address: { "@type": "PostalAddress", addressLocality: vName, addressRegion: "Иссык-Кульская область", addressCountry: "KG" },
    priceRange: stay.priceFrom ? `от ${stay.priceFrom} KGS` : undefined,
    aggregateRating: stay.reviewCount && stay.rating
      ? { "@type": "AggregateRating", ratingValue: stay.rating, reviewCount: stay.reviewCount, bestRating: 5, worstRating: 1 }
      : undefined,
    review: reviews.slice(0, 5).map((r) => ({
      "@type": "Review", author: { "@type": "Person", name: r.author || "Гость" }, datePublished: r.date || undefined,
      name: r.title || undefined, reviewBody: r.text, reviewRating: r.rating ? { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 } : undefined,
    })),
  };

  return (
    <section className="block pagesec">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="wrap">
        <div className="crumbs">
          <Link href="/stays">{t("nav.stays")}</Link>
          {landing && <> / <Link href={`/${landing}`}>{t(`types.${stay.type}`)}</Link></>}
          {v && <> / <Link href={{ pathname: "/stays", query: { village: v.slug } }}>{vName}</Link></>}
        </div>
        <GalleryViewer groups={groups} name={stay.name} posters={posters}>
          <div className="gallery">
            {(gallery.length ? gallery : [null, null, null, null, null]).map((p, i) => vertVideos.length && i === 4 ? (
              <div key={i} data-i={0} className="gal-vid">
                <Photo src={vertVideos[0].poster ?? p} alt={`${stay.name} — ${t("stay.videos")}`} seed={i + stay.name.length} sizes="(max-width: 700px) calc(50vw - 20px), 25vw" />
              </div>
            ) : (
              <div key={i} data-i={p ? groups.flatMap((g) => g.urls).indexOf(img(p)!) : undefined}>
                <Photo src={p} alt={`${stay.name} — ${i + 1}`} seed={i + stay.name.length} eager={i === 0} full={i === 0}
                  sizes={i === 0 ? "(max-width: 700px) calc(100vw - 32px), 60vw" : "(max-width: 700px) calc(50vw - 20px), 25vw"} />
              </div>
            ))}
          </div>
        </GalleryViewer>
        <div className="listing">
          <div style={{ display: "grid", gap: 26, minWidth: 0 }}>
            <div className="stay-head">
              <div>
                <div className="meta" style={{ color: "var(--muted)", fontWeight: 700, fontSize: 14 }}>
                  {t(`types.${stay.type}`)} · {vName}{v ? ` · ${t(`shore.${v.shore}`)}` : ""}
                  {stay.plan !== "start" && !stay.closedUntil && <span className="verified-tag" title={t("stay.verifiedHint")}>{t("stay.verified")}</span>}
                </div>
                <h1 style={{ marginTop: 6 }}>{locale === "ru" || stay.translated ? stay.h1 : stay.name}</h1>
                {stay.closedUntil && <p className="closed-note">{t("stay.closedTitle", { date: closedDate })}</p>}
                <EditStayButton slug={slug} />
              </div>
              <div className="head-side">
              {stay.reviewCount > 0 && stay.rating ? (
                <a className="rating-box" href="#reviews">
                  <span className="rb-label">{t("stay.ratingBased", { n: stay.reviewCount })}</span>
                  <span className="rb-main">
                    <b>{t(`stay.ratingWord.${ratingWord(stay.rating)}`)} {stay.rating.toFixed(1).replace(".", locale === "en" ? "." : ",")}/5</b>
                    <span className="stars" style={{ ["--fill" as string]: `${(stay.rating / 5) * 100}%` }} aria-hidden="true">★★★★★</span>
                  </span>
                </a>
              ) : null}
                {stay.externalRatings?.map((x) => (
                  <a key={x.site + x.url} className="ext-rating" href={x.url} target="_blank" rel="nofollow noopener noreferrer">
                    <span>{t(`stay.ext.${x.site}`)}</span>
                    <b>{String(x.rating).replace(".", locale === "en" ? "." : ",")}<small>/{x.site === "booking" ? 10 : 5}</small></b>
                    {x.count ? <span className="note">{t("stay.extCount", { n: x.count })} →</span> : <span className="note">→</span>}
                  </a>
                ))}
                <a className="write-review" href="#write-review">
                  <span>{t("reviewForm.stayed")}</span>
                  <b>✎ {t("reviewForm.open")}</b>
                </a>
              </div>
            </div>
            {locale !== "ru" && !stay.translated && <div className="notice">{t("guide.ruOnly")}</div>}
            <div className="prose" dangerouslySetInnerHTML={{ __html: withImageBase(stay.descriptionHtml) }} />
            {!!wideVideos.length && (
              <div>
                <h2 style={{ fontSize: 22, marginBottom: 10 }}>{t("stay.videos")}</h2>
                <div className="stay-videos">
                  {wideVideos.map((v) => (
                    <video key={v.src} src={v.src} poster={v.poster} controls playsInline preload="none" />
                  ))}
                </div>
              </div>
            )}
            {stay.info && <StayFeatures info={stay.info} />}
            {stay.rooms.length > 0 && (
              <div>
                <h2 style={{ fontSize: 22, marginBottom: 10 }}>{t("stay.rooms")}</h2>
                {stay.priceNote && <p className="notice" style={{ whiteSpace: "pre-line" }}>{stay.priceNote}</p>}
                <div className="rooms">
                  {stay.rooms.map((r, i) => (
                    <div key={i} className={`room${r.photos.length ? "" : " noph"}`}>
                      {r.photos.length > 0 && (
                        <GalleryViewer groups={[{ title: r.name, urls: r.photos.map((p) => img(p)!) }]} name={stay.name} compact>
                          <div className="rph" data-i={0}><Photo src={r.photos[0]} alt={r.name} sizes="(max-width: 700px) calc(100vw - 70px), 200px" /></div>
                        </GalleryViewer>
                      )}
                      <div>
                        <h3>{r.name}</h3>
                        {r.description && <p className="note" style={{ margin: 0 }}>{r.description}</p>}
                        <div className="prices">
                          {r.prices.length ? r.prices.map((p, j) => (
                            <div key={j}><span>{p.period}</span><b><Money som={p.price} /> <small className="note">/ {p.per}</small></b></div>
                          )) : <div><span>{t("stay.priceOnRequest")}</span></div>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {stay.plan === "premium" && <div><BusyCalendar slug={slug} /></div>}
            {stay.foodHtml && (
              <div>
                <h2 style={{ fontSize: 22, marginBottom: 10 }}>{t("stay.food")}</h2>
                <div className="prose" dangerouslySetInnerHTML={{ __html: withImageBase(stay.foodHtml) }} />
              </div>
            )}
            <div>
              <h2 style={{ fontSize: 22, marginBottom: 10 }}>{t("stay.location")}</h2>
              <StayMap name={stay.name} village={villageName(villages, stay.village, "ru")} geo={stay.geo} locale={locale} />
            </div>
            <div>
              <h2 id="reviews" style={{ fontSize: 22, marginBottom: 10, scrollMarginTop: 90 }}>{t("stay.reviews")}{reviews.length ? ` (${stay.reviewCount})` : ""}</h2>
              <LiveReviews slug={slug} known={reviews.filter((r) => r.id >= 1_000_000_000).map((r) => r.id)} />
              {reviews.length > 0 ? <Reviews reviews={reviews} /> : <p className="note">{t("reviewForm.first")}</p>}
              <div style={{ marginTop: 16 }}><ReviewForm slug={slug} /></div>
            </div>
            {similar.length > 0 && (
              <div>
                <h2 style={{ fontSize: 22, marginBottom: 12 }}>{t("stay.similar", { village: vName })}</h2>
                <div className="grid">{similar.map((s) => <StayCard key={s.slug} stay={s} villages={villages} />)}</div>
                {stay.village && <p style={{ margin: "12px 0 0" }}><Link href={`/stays?village=${stay.village}`}>{t("stay.allIn", { village: vName })} →</Link></p>}
              </div>
            )}
          </div>
          <aside className="contact">
            <div>
              {stay.priceFrom
                ? <><span className="big">{<FromPrice text={t("stay.from", { price: "@@P@@" })} som={stay.priceFrom!} />}</span> <span className="note">{t("stay.perNight")}</span></>
                : <span className="big" style={{ fontSize: 20 }}>{t("stay.priceOnRequest")}</span>}
            </div>
            {stay.closedUntil ? (
              <div className="closed-box">
                <b>{t("stay.closedTitle", { date: closedDate })}</b>
                <span>{t("stay.closedText")}</span>
                {stay.village && <Link className="btn sm" href={`/stays?village=${stay.village}`}>{t("stay.allIn", { village: vName })}</Link>}
              </div>
            ) : (<>
              <ContactButtons kind="stay" id={slug} live={slug} phone={stay.phone ?? stay.whatsapp} whatsapp={stay.whatsapp} telegram={stay.telegram}
                waText={t("stay.waText", { name: stay.name })}
                labels={{ whatsapp: t("stay.askWa"), telegram: t("stay.telegram"), showPhone: t("stay.showPhone") }} />
              <p className="note" style={{ margin: 0 }}>{stay.directContacts === false ? t(stay.claimed ? "stay.formOnlyHost" : "stay.formOnly") : t("stay.direct")}</p>
              {!stay.claimed && stay.plan === "start" && (
                <div className="unclaimed">
                  <b>{t("stay.unclaimedTitle")}</b>
                  <span>{t("stay.unclaimedText")}</span>
                  <Link href={`/login?role=owner&next=${encodeURIComponent(`/cabinet?claim=${slug}`)}`}>{t("stay.unclaimedOwner")} →</Link>
                </div>
              )}
              <InquiryForm slug={slug} primary={stay.directContacts === false} chat={stay.directContacts === false} />
            </>)}
          </aside>
        </div>
      </div>
    </section>
  );
}
