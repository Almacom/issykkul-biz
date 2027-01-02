/**
 * One route for all migrated text pages: guide articles, blog, travellers' stories,
 * category landings (/chastnyy-sektor, /oteli-v-bosteri ...), FAQ, terms, reviews.
 * All languages are pre-rendered; EN/KY pages not translated yet (scripts/translate) show the Russian text with a notice and noindex.
 */
import { groupArticles } from "@/lib/guide-groups";
import { JoinPromo } from "@/components/JoinPromo";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { contentMeta, pageAlternates } from "@/lib/i18n-content";
import {
  byPromotion, getArticle, getArticleIndex, getReviews, getStayIndex, getTestimonials, getVillages, STAY_TYPES, withImageBase, villageName, type Article, type ArticleSummary, type Review, type StaySummary,
} from "@/lib/content";
import { LANDINGS, landingStays } from "@/lib/landings";
import { RENTAL_LANDINGS, getRentalCars } from "@/lib/rentals";
import { RentalCatalog } from "@/components/RentalCatalog";
import { ArticleBody } from "@/components/ArticleBody";
import { FaqView } from "@/components/FaqView";
import { parseFaq } from "@/lib/faq";
import { Testimonials } from "@/components/Testimonials";
import { WeatherWidget } from "@/components/WeatherWidget";
import { ArticleAlbums } from "@/components/ArticleAlbums";
import { Photo } from "@/components/Photo";
import { Scene } from "@/components/Scene";
import { VILLAGE_XY } from "@/lib/geo";
import { StayCard } from "@/components/StayCard";
import { Suspense } from "react";
import { PAGE_SIZE, StayCatalog, type CatalogItem } from "@/components/StayCatalog";
import { Reviews } from "@/components/Reviews";
import { TransferRequestForm } from "@/components/TransferRequestForm";
import { SPRING_ARTICLES, articleTransferFrom } from "@/lib/transfers";

/** Popular articles that show both sign-up cards under the H1 (owner, Dec 2026); /otzyvy has them above its list. */
const JOIN_BOTH = ["/guide/kogda-ehat/novyy-god-na-issyk-kule"];

type P = { params: Promise<{ locale: Locale; path: string[] }> };

const SECTIONS = ["guide/sela", "guide/ekskursii", "guide/plyazhi", "guide/kak-dobratsya", "guide/kogda-ehat", "guide/tury", "guide/detskie-lagerya", "guide", "blog", "rasskazy"];

export async function generateStaticParams() {
  const idx = await getArticleIndex();
  const paths = new Set(idx.map((a) => a.path));
  paths.add("/guide");
  for (const sec of SECTIONS) paths.add(`/${sec}`); // section pages exist even without their own text (e.g. /blog)
  const reviewPages = Math.ceil((await getStayIndex()).reduce((n, s) => n + (s.reviewCount || 0), 0) / REVIEWS_PER_PAGE);
  for (let n = 2; n <= reviewPages; n++) paths.add(`/otzyvy/${n}`);
  return routing.locales.flatMap((locale) => [...paths].map((p) => ({ locale, path: p.replace(/^\//, "").split("/") })));
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, path } = await params;
  const p = "/" + path.map(decodeURIComponent).join("/");
  const t = await getTranslations({ locale, namespace: "guide" });
  const a = await getArticle(p, locale);
  const ru = locale === "ru";
  const rp = p.match(/^\/otzyvy\/(\d+)$/);
  if (rp) {
    const base = await getArticle("/otzyvy");
    const total = (await getStayIndex()).reduce((n, s) => n + (s.reviewCount || 0), 0);
    return { title: `${(base?.seoTitle ?? "Отзывы").replace(/\d+ реальных отзывов/, `${total} реальных отзывов`)} — ${t("page", { n: rp[1] })}`, alternates: { canonical: p }, robots: ru ? undefined : { index: false, follow: true } };
  }
  if (!a && p === "/guide") return { title: t("title"), description: t("lead"), alternates: pageAlternates(locale, "/guide") };
  if (!a && SECTIONS.includes(p.slice(1))) return { title: t(`sections.${p.slice(1)}`), alternates: { canonical: p }, robots: ru ? undefined : { index: false, follow: true } };
  if (!a) return {};
  if (LANDINGS[p.slice(1)]?.ownText) {
    const tl = await getTranslations({ locale, namespace: `landing.${p.slice(1)}` });
    return { title: { absolute: tl("title", { year: SEASON }) }, description: tl("description"), alternates: { canonical: p } };
  }
  // the old title carried the old site's review counter: show the real number
  const seoTitle = p === "/otzyvy"
    ? a.seoTitle.replace(/\d+ реальных отзывов/, `${(await getStayIndex()).reduce((n, s) => n + (s.reviewCount || 0), 0)} реальных отзывов`)
    : a.seoTitle;
  return {
    title: { absolute: ru || a.translated ? seoTitle : a.h1 },
    description: a.seoDescription || undefined,
    ...(await contentMeta(p, locale, async (l) => !!(await getArticle(p, l))?.translated)),
  };
}

/**
 * «Читайте также» under an article: articles about the same village first, then the next ones of the same section
 * (wrapping round, so each page links to different neighbours), then other guide articles — only those with a photo.
 */
function alsoRead(a: Article, idx: ArticleSummary[], n = 4): ArticleSummary[] {
  const pos = idx.findIndex((x) => x.path === a.path);
  const pool = idx.filter((x) => x.path !== a.path && x.photo && SECTIONS.includes(x.section) && !SECTIONS.includes(x.path.slice(1)));
  const turn = (list: ArticleSummary[]) => [...list.filter((x) => idx.indexOf(x) > pos), ...list.filter((x) => idx.indexOf(x) < pos)];
  const out: ArticleSummary[] = [];
  for (const x of [...(a.village ? pool.filter((y) => y.village === a.village) : []), ...turn(pool.filter((y) => y.section === a.section)), ...turn(pool)]) {
    if (out.length >= n) break;
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

function childrenOf(section: string, idx: ArticleSummary[], self: string) {
  return idx.filter((a) => a.path !== self && (a.section === section || (section === "guide" && a.path.split("/").length === 3 && a.path.startsWith("/guide/"))));
}

/**
 * Section pages on the old site had their own list of teasers (small image, link, excerpt) inside the text.
 * The new page shows cards instead, so only the introduction before that list is kept.
 */
function sectionIntro(html: string): string {
  const cut = html.search(/<div class="teasers"|<a class="teaser"|<img|<ul|<ol|<table/i);
  return cut > 0 ? html.slice(0, cut) : html;
}

const REVIEWS_PER_PAGE = 30;

/** Season shown in titles like «Цены … 2026»: the summer of the current year. */
const SEASON = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0);

/** Page numbers with gaps: 1 … 4 5 [6] 7 8 … 39 */
function pageList(cur: number, total: number): (number | "…")[] {
  const set = new Set([1, total, cur - 2, cur - 1, cur, cur + 1, cur + 2].filter((n) => n >= 1 && n <= total));
  const out: (number | "…")[] = [];
  [...set].sort((a, b) => a - b).forEach((n, i, arr) => { if (i && n - arr[i - 1] > 1) out.push("…"); out.push(n); });
  return out;
}

async function latestReviews(limit = Infinity) {
  const stays = await getStayIndex();
  const withRev = stays.filter((s) => s.reviewCount > 0);
  const lists = await Promise.all(withRev.map(async (s) => (await getReviews(s.slug)).map((r) => ({ ...r, stay: s }))));
  return lists.flat().sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, limit === Infinity ? undefined : limit);
}

export default async function TextPage({ params }: P) {
  const { locale, path } = await params;
  setRequestLocale(locale);
  const p = "/" + path.map(decodeURIComponent).join("/");
  const trHow = articleTransferFrom(p);
  const t = await getTranslations();
  // /otzyvy/2, /otzyvy/3… are pages of the reviews list
  const reviewsPageNo = Number(p.match(/^\/otzyvy\/(\d+)$/)?.[1] ?? (p === "/otzyvy" ? 1 : 0));
  const [found, idx, villages] = await Promise.all([getArticle(reviewsPageNo > 1 ? "/otzyvy" : p, locale), getArticleIndex(locale), getVillages()]);
  // a section without its own text on the old site (e.g. /blog) still gets a page with the cards of its articles
  const article: Article | null = found ?? (p !== "/guide" && SECTIONS.includes(p.slice(1))
    ? { path: p, section: p.slice(1), h1: t(`guide.sections.${p.slice(1)}`), seoTitle: "", seoDescription: "", village: null, html: "", relatedStays: [] }
    : null);
  const isGuideRoot = p === "/guide";
  if (!article && !isGuideRoot) notFound();

  const landingKey = p.slice(1);
  const isLanding = !!LANDINGS[landingKey];
  // car rental catalogue pages (/arenda-avto): the page's intro, the cars, then the rest of its text
  const isRental = landingKey in RENTAL_LANDINGS;
  const rentalCars = isRental ? await getRentalCars(RENTAL_LANDINGS[landingKey]) : [];
  const sectionKey = p.slice(1);
  const isSectionIndex = SECTIONS.includes(sectionKey);
  // Village guide pages: stays in the village first, then the article, then nearby villages.
  const villageSlug = article?.section === "guide/sela" ? article.village : null;
  // «Заказать трансфер» (button under the H1 + form after the text): «Как добраться» articles (start prefilled),
  // hot spring articles and village pages (destination prefilled; owner, Dec 2026)
  const tr = trHow !== null ? { from: trHow, to: "" }
    : p in SPRING_ARTICLES ? { from: "", to: SPRING_ARTICLES[p] }
    : villageSlug ? { from: "", to: villageName(villages, villageSlug, "ru") } : null;
  const stays = (isLanding || villageSlug || article?.relatedStays.length || article?.stayVillage) ? await getStayIndex() : [];
  const villageStays = villageSlug ? stays.filter((s) => s.village === villageSlug).sort(byPromotion) : [];
  const nearby = villageSlug && VILLAGE_XY[villageSlug]
    ? Object.entries(VILLAGE_XY)
        .filter(([slug]) => slug !== villageSlug)
        .map(([slug, [x, y]]) => {
          const [vx, vy] = VILLAGE_XY[villageSlug];
          const list = stays.filter((s) => s.village === slug).sort(byPromotion);
          const page = idx.find((a) => a.section === "guide/sela" && a.village === slug)?.path;
          return { slug, dist: Math.hypot(x - vx, y - vy), count: list.length, photo: list.find((s) => s.photo)?.photo ?? null, href: page ?? `/stays?village=${slug}` };
        })
        .filter((v) => v.count > 0)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 8)
    : [];
  const villageTitle = villageSlug ? villageName(villages, villageSlug, locale) : "";
  const landing = isLanding ? LANDINGS[landingKey] : undefined;
  const landingList = isLanding ? landingStays(landingKey, stays, article?.relatedStays ?? []) : [];
  if (isLanding && !landing?.byPrice) landingList.sort(byPromotion);
  // stays under an article: chosen in the admin (a village or none), else the old site's related stays
  const related = isLanding ? []
    : article?.stayVillage === "none" ? []
    // several villages "a,b": nearest first (e.g. the Ala-Too Resort article: Sovetskoe, then Karakol)
    : article?.stayVillage ? article.stayVillage.split(",").flatMap((v) => stays.filter((s) => s.village === v.trim()).sort(byPromotion)).slice(0, 8)
    : article?.relatedStays.length
      ? article.relatedStays.map((s) => stays.find((x) => x.slug === s)).filter((x): x is NonNullable<typeof x> => !!x).slice(0, 8)
      : [];
  const isReviewsPage = reviewsPageNo > 0;
  // "Reviews with photos" on the old site was the list of tourists' stories: show them as cards
  const cardsSection = p === "/otzyvy/s-foto" ? "rasskazy" : isSectionIndex ? sectionKey : null;
  const allReviews: (Review & { stay: StaySummary })[] = isReviewsPage ? await latestReviews() : [];
  const reviewsPages = Math.max(1, Math.ceil(allReviews.length / REVIEWS_PER_PAGE));
  const curReviewsPage = Math.min(Math.max(reviewsPageNo, 1), reviewsPages);
  const reviews = allReviews.slice((curReviewsPage - 1) * REVIEWS_PER_PAGE, curReviewsPage * REVIEWS_PER_PAGE);
  const reviewsTotal = isReviewsPage ? (await getStayIndex()).reduce((n, s) => n + (s.reviewCount || 0), 0) : 0;

  const readMore = article && !isLanding && !cardsSection && !isReviewsPage && SECTIONS.includes(article.section) ? alsoRead(article, idx) : [];

  const crumbSection = article && SECTIONS.find((s) => s !== "guide" && article.section === s);

  const trBox = tr && (
    <div id="transfer" className="tr-box" style={{ scrollMarginTop: 90 }}>
      <h2 style={{ fontSize: 24, margin: "0 0 6px" }}>{t("tr.artTitle")}</h2>
      <p className="muted" style={{ margin: "0 0 14px" }}>{t("tr.artLead")}</p>
      <TransferRequestForm initialFrom={tr.from} initialTo={tr.to} />
    </div>
  );

  return (
    <section className="block pagesec">
      {article?.faq && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org", "@type": "FAQPage",
          mainEntity: article.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }).replace(/</g, "\\u003c") }} />
      )}
      <div className="wrap">
        {(article?.section.startsWith("guide") || isGuideRoot) && (
          <div className="crumbs">
            <Link href="/guide">{t("nav.guide")}</Link>
            {crumbSection && crumbSection !== sectionKey && <> / <Link href={`/${crumbSection}`}>{t(`guide.sections.${crumbSection}`)}</Link></>}
          </div>
        )}
        <h1 style={{ fontSize: "clamp(24px,3.4vw,38px)", marginBottom: 18, maxWidth: "28ch" }}>{landing?.ownText ? t(`landing.${landingKey}.h1`, { year: SEASON }) : article ? article.h1 : t("guide.title")}</h1>
        {/^\/rasskazy(\/\d+)?$/.test(p) || villageSlug ? <JoinPromo only="host" /> : JOIN_BOTH.includes(p) && <JoinPromo />}
        {article && !isLanding && !isSectionIndex && (article.published || article.updated) && (() => {
          const d = (x: string) => new Date(x).toLocaleDateString(locale === "en" ? "en-GB" : "ru-RU", { day: "numeric", month: "long", year: "numeric" });
          const pub = article.published ? d(article.published) : null;
          const upd = article.updated ? d(article.updated) : null;
          return (
            <p className="muted small art-date" style={{ margin: "-8px 0 18px" }}>
              {pub && <time dateTime={article.published!.slice(0, 10)}>{t("guide.published", { date: pub })}</time>}
              {upd && upd !== pub && <>{pub ? " · " : ""}<time dateTime={article.updated!.slice(0, 10)}>{t("guide.updated", { date: upd })}</time></>}
            </p>
          );
        })()}
        {landing?.ownText && (
          <p className="note" style={{ fontSize: 17, margin: "0 0 18px", maxWidth: "70ch" }}>
            {t(`landing.${landingKey}.lead`)}{" "}
            <Link href="/transfers">{t(`landing.${landingKey}.transfers`)}</Link>
          </p>
        )}
        {locale !== "ru" && article && !article.translated && !isSectionIndex && <div className="notice">{t("guide.ruOnly")}</div>}
        {tr && <p style={{ margin: "0 0 22px" }}><a className="btn" href="#transfer">🚖 {t("tr.artJump")}</a></p>}

        {isGuideRoot && (
          <div style={{ display: "grid", gap: 34 }}>
            <p className="note" style={{ fontSize: 17, margin: 0 }}>{t("guide.lead")}</p>
            {SECTIONS.filter((s) => s !== "guide").map((s) => {
              // photo cards: articles with a photo first, 4 per section, then a link to the whole section
              const list = idx.filter((a) => a.section === s && a.path !== `/${s}`);
              if (!list.length) return null;
              const top = [...list.filter((a) => a.photo), ...list.filter((a) => !a.photo)].slice(0, 4);
              return (
                <div key={s}>
                  <div className="sec-head" style={{ marginBottom: 12 }}>
                    <div><h2 style={{ fontSize: 22, margin: 0 }}><Link href={`/${s}`}>{t(`guide.sections.${s}`)}</Link></h2></div>
                    {list.length > top.length && <Link className="btn ghost sm" href={`/${s}`}>{t("home.seeAll")} ({list.length}) →</Link>}
                  </div>
                  <div className="acards">
                    {top.map((a, i) => (
                      <Link key={a.path} href={a.path} className="acard">
                        <div className="ph"><Photo src={a.photo} alt={a.h1} seed={i + 11} /></div>
                        <div className="body"><h3>{a.h1}</h3></div>
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {article && villageSlug && (
          <div style={{ display: "grid", gap: 44 }}>
            <div>
              <div className="kicker">{t("guide.vStaysKicker")}</div>
              <h2 className="vsec">{t("guide.vStaysTitle", { name: villageTitle })}</h2>
              {villageStays.length > 0 ? (
                <>
                  <p className="note">{t("stays.found", { count: villageStays.length })}</p>
                  <div className="grid">{villageStays.map((s, i) => <StayCard key={s.slug} stay={s} villages={villages} eager={i === 0} />)}</div>
                </>
              ) : (
                <p className="note">{t("guide.vStaysNone")} <Link href="/stays">{t("home.seeAll")} →</Link></p>
              )}
            </div>
            <div style={{ display: "grid", gap: 24 }}>
              <div>
                <div className="kicker">{t("guide.vInfoKicker")}</div>
                <h2 className="vsec">{t("guide.vInfoTitle", { name: villageTitle })}</h2>
              </div>
              {article.html && <ArticleBody html={article.html} />}
              {article.albums?.length ? <ArticleAlbums albums={article.albums} name={villageTitle} /> : null}
            </div>
            {trBox}
            {nearby.length > 0 && (
              <div>
                <div className="kicker">{t("guide.vNearKicker")}</div>
                <h2 className="vsec">{t("guide.vNearTitle")}</h2>
                <div className="villages">
                  {nearby.map((v, i) => (
                    <Link key={v.slug} className="vcard" href={v.href}>
                      {v.photo ? <Photo src={v.photo} alt={villageName(villages, v.slug, locale)} /> : <Scene seed={40 + i} mood={i % 4} horizon={200} />}
                      <span><b>{villageName(villages, v.slug, locale)}</b><small>{t("stays.found", { count: v.count })}</small></span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {article && !villageSlug && (
          <div style={{ display: "grid", gap: 30 }}>
            {/* category landings: listings first, the SEO text at the end */}
            {isLanding && (() => {
              // filters, sorting and pages in the browser (the same StayCatalog as /stays), the page stays static
              const items: CatalogItem[] = landingList.map((s, i) => ({
                slug: s.slug, village: s.village, type: s.type, price: s.priceFrom, rating: s.rating, reviews: s.reviewCount,
                addedAt: s.addedAt ?? "", oldId: s.oldId ?? 0, name: s.name, rank: i,
              }));
              const lv = villages.filter((v) => landingList.some((s) => s.village === v.slug))
                .map((v) => ({ slug: v.slug, name: v.name[locale] })).sort((a, b) => a.name.localeCompare(b.name, locale));
              const lt = STAY_TYPES.filter((k) => landingList.some((s) => s.type === k)).map((k) => ({ key: k, label: t(`types.${k}`) }));
              const vn = Object.fromEntries(villages.map((v) => [v.slug, Object.values(v.name)]));
              const cards = landingList.map((s, i) => <div key={s.slug} data-slug={s.slug} hidden={i >= PAGE_SIZE}><StayCard stay={s} villages={villages} eager={i === 0} /></div>);
              const plain = <div><p className="note">{t("stays.found", { count: landingList.length })}</p><div className="grid cat-grid">{cards}</div></div>;
              return (
                <div>
                  <Suspense fallback={plain}>
                    <StayCatalog compact items={items} villages={lv} types={lt} villageNames={vn}>{cards}</StayCatalog>
                  </Suspense>
                </div>
              );
            })()}
            {p === "/guide/pogoda-na-issyk-kule" && <WeatherWidget />}
            {isRental && (() => {
              const html = article.html ?? "";
              const cut = html.indexOf("<h2");
              return <>
                {cut > 0 && <div className="prose" dangerouslySetInnerHTML={{ __html: withImageBase(html.slice(0, cut)) }} />}
                <RentalCatalog cars={rentalCars} city={RENTAL_LANDINGS[landingKey]} />
                {html && <ArticleBody html={cut > 0 ? html.slice(cut) : html} />}
              </>;
            })()}
            {isRental ? null : p === "/faq" && article.html ? <FaqView {...parseFaq(withImageBase(article.html))} />
              : article.html && !landing?.ownText && <ArticleBody html={cardsSection ? sectionIntro(article.html) : article.html} />}
            {!villageSlug && trBox}
            {p === "/o-nas" && (
              <Testimonials
                items={await getTestimonials()}
                stats={{ years: Math.max(17, new Date().getFullYear() - 2010), reviews: (await getStayIndex()).reduce((n, s) => n + (s.reviewCount || 0), 0) }}
              />
            )}
            {article.albums?.length ? <ArticleAlbums albums={article.albums} name={article.h1} /> : null}
            {cardsSection && (() => {
              const kids = childrenOf(cardsSection, idx, p);
              const cards = (list: typeof kids) => (
                <div className="acards">
                  {list.map((a, i) => (
                    <Link key={a.path} href={a.path} className="acard">
                      <div className="ph"><Photo src={a.photo} alt={a.h1} seed={i + 7} /></div>
                      <div className="body">
                        <h3>{a.h1}</h3>
                        {a.excerpt && <p>{a.excerpt}</p>}
                      </div>
                    </Link>
                  ))}
                </div>
              );
              const groups = groupArticles(cardsSection, kids);
              if (!groups) return cards(kids);
              return (
                <>
                  <nav className="chips">{groups.map((g) => <a key={g.key} href={`#${g.key}`} className="chip">{t(`guide.groups.${g.key}`)} <span>{g.items.length}</span></a>)}</nav>
                  {groups.map((g) => (
                    <div key={g.key} id={g.key} className="agroup">
                      <h2 style={{ fontSize: 22, marginBottom: 12 }}>{g.hub ? <Link href={g.hub}>{t(`guide.groups.${g.key}`)} →</Link> : t(`guide.groups.${g.key}`)}</h2>
                      {cards(g.items)}
                    </div>
                  ))}
                </>
              );
            })()}
            {related.length > 0 && !isReviewsPage && (
              <div>
                <h2 style={{ fontSize: 22, marginBottom: 12 }}>{t("guide.where")}</h2>
                <div className="grid">{related.map((s) => <StayCard key={s.slug} stay={s} villages={villages} />)}</div>
              </div>
            )}
            {readMore.length > 0 && (
              <div>
                <h2 style={{ fontSize: 22, marginBottom: 12 }}>{t("guide.alsoRead")}</h2>
                <div className="acards">
                  {readMore.map((a, i) => (
                    <Link key={a.path} href={a.path} className="acard">
                      <div className="ph"><Photo src={a.photo} alt={a.h1} seed={i + 3} /></div>
                      <div className="body">
                        <h3>{a.h1}</h3>
                        {a.excerpt && <p>{a.excerpt}</p>}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {reviews.length > 0 && (
              <>
                <JoinPromo />
                <p className="note" style={{ fontSize: 17, margin: 0 }}>{t("reviews.pageLead", { n: reviewsTotal.toLocaleString("ru-RU") })}{curReviewsPage > 1 ? ` ${t("pager.page", { n: curReviewsPage })}.` : ""}</p>
                <div className="reviews">
                  {reviews.map((r) => (
                    <div key={r.id} className="rv-item">
                      <Link className="rv-stay" href={`/stays/${r.stay.slug}`}>
                        <span className="ph"><Photo src={r.stay.photo} alt={r.stay.name} seed={r.stay.name.length} /></span>
                        <span><b>{r.stay.name}</b><small>{t(`types.${r.stay.type}`)} · {villageName(villages, r.stay.village, locale)} · {t("reviews.allOf", { n: r.stay.reviewCount })}</small></span>
                      </Link>
                      <Reviews reviews={[r]} />
                    </div>
                  ))}
                </div>
                {reviewsPages > 1 && (
                  <nav className="pager" aria-label="pagination">
                    {curReviewsPage > 1 && <Link href={curReviewsPage === 2 ? "/otzyvy" : `/otzyvy/${curReviewsPage - 1}`} aria-label={t("pager.prev")}>‹</Link>}
                    {pageList(curReviewsPage, reviewsPages).map((n, i) =>
                      n === "…" ? <span key={`gap${i}`} className="gap">…</span>
                        : n === curReviewsPage ? <span key={n} aria-current="page">{n}</span>
                        : <Link key={n} href={n === 1 ? "/otzyvy" : `/otzyvy/${n}`} aria-label={t("pager.page", { n })}>{n}</Link>,
                    )}
                    {curReviewsPage < reviewsPages && <Link href={`/otzyvy/${curReviewsPage + 1}`} aria-label={t("pager.next")}>›</Link>}
                  </nav>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
