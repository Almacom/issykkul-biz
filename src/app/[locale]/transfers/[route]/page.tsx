import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { getStayIndex, getVillages } from "@/lib/content";
import { TRANSFER_ROUTES, placeLabel, routeBySlug } from "@/lib/transfers";
import { TransferRequestForm } from "@/components/TransferRequestForm";
import { driverFreeLabel, driverFreeNow } from "@/lib/data";
import { StayCard } from "@/components/StayCard";
import { getRouteDrivers } from "@/lib/listings";
import { listingPhotoUrl } from "@/lib/drivers";
import { TransferTestimonials } from "@/components/TransferTestimonials";
import { RidesFeed } from "@/components/RidesFeed";

type P = { params: Promise<{ locale: Locale; route: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return routing.locales.flatMap((locale) => TRANSFER_ROUTES.map((r) => ({ locale, route: r.slug })));
}

const lp = (locale: Locale, path: string) => (locale === "ru" ? path : `/${locale}${path}`);

/** Route pages are fully translated (UI strings + per-route notes), so every language is indexed with hreflang. */
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, route } = await params;
  const r = routeBySlug(route);
  if (!r) return {};
  const t = await getTranslations({ locale, namespace: "tr" });
  const v = { from: placeLabel(r.from, locale), to: placeLabel(r.to, locale), km: r.km, h: r.hours };
  const path = `/transfers/${r.slug}`;
  return {
    title: { absolute: r.custom ? t(`rtCustom.${r.slug}.title`) : t("rtTitle", v) },
    description: r.custom ? t(`rtCustom.${r.slug}.desc`) : t("rtDesc", v),
    alternates: { canonical: lp(locale, path), languages: { ru: path, en: lp("en", path), ky: lp("ky", path), "x-default": path } },
  };
}

export default async function RoutePage({ params }: P) {
  const { locale, route } = await params;
  setRequestLocale(locale);
  const r = routeBySlug(route);
  if (!r) notFound();
  const t = await getTranslations("tr");
  const from = placeLabel(r.from, locale), to = placeLabel(r.to, locale);
  const v = { from, to, km: r.km, h: r.hours };
  const [stays, villages, drivers] = await Promise.all([getStayIndex(), getVillages(), getRouteDrivers(r.formFrom ?? r.from, r.formTo ?? r.to)]);
  const tj = await getTranslations("driverJoin");
  const near = r.village ? stays.filter((s) => s.village === r.village).sort((a, b) => Number(!!b.photo) - Number(!!a.photo)).slice(0, 6) : [];
  const others = TRANSFER_ROUTES.filter((x) => !x.custom && x.slug !== r.slug && (x.from === r.from || x.to === r.to || x.from === r.to)).slice(0, 8);
  // keyword pages (custom) have their own H1, lead and FAQ
  const c = (k: string) => (r.custom ? t(`rtCustom.${r.slug}.${k}`) : t(k, v));
  const faq = [1, 2, 3, 4].map((i) => ({ q: c(`rtQ${i}`), a: c(`rtA${i}`) }));

  // «Попутка» page (owner, Dec 2026): visitors there look for a ride, so nothing but the rides feed and the driver banner
  if (r.rides) return (
    <section className="block tr-hero">
      <div className="wrap">
        <p className="muted small" style={{ margin: "0 0 8px" }}><Link href="/transfers">{t("rtBack")}</Link> / {c("rtH1")}</p>
        <h1 className="tr-h1">{c("rtH1")}</h1>
        <p className="tr-lead">{c("rtLead")}</p>
        <div className="rt-rides"><RidesFeed from={r.from} to={r.to} only /></div>
        <div className="driver-banner rt-driver">
          <div>
            <b>🚖 {t("rtDriverTitle")}</b>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {t("rtDriverText", { from, to })}{driverFreeNow() && <> <b>{t("rtDriverFree", { date: driverFreeLabel(locale) })}</b></>}
            </p>
          </div>
          <Link className="btn" href="/become-driver">{t("rtDriverCta")}</Link>
        </div>
      </div>
    </section>
  );

  return (
    <>
      <section className="block tr-hero">
        <div className="wrap">
          <p className="muted small" style={{ margin: "0 0 8px" }}><Link href="/transfers">{t("rtBack")}</Link> / {r.custom ? c("rtH1") : `${from} — ${to}`}</p>
          <h1 className="tr-h1">{c("rtH1")}</h1>
          <p className="tr-lead">{c("rtLead")}</p>
          {!r.noBadges && (
            <div className="tr-badges">
              <span><b>{r.km} км</b> {t("rtDistance")}</span>
              <span><b>~{r.hours} ч</b> {r.air ? t("rtFlight") : t("rtTime")}</span>
              <span><b>0%</b> {t("noCommission")}</span>
              <span>{t("payDriver")}</span>
            </div>
          )}
          <div id="request" className="tr-box">
            <TransferRequestForm initialFrom={r.formFrom ?? r.from} initialTo={r.formTo ?? r.to} />
          </div>
        </div>
      </section>

      {/* other route pages: the drivers' rides feed only when there are rides for this route */}
      {!r.noBadges && !r.air && (
        <RidesFeed from={r.from} to={r.to} hideEmpty section />
      )}

      {/* recruit drivers: route pages rank well in search, drivers find them too */}
      <section className="block sec-tight">
        <div className="wrap">
          <div className="driver-banner rt-driver">
            <div>
              <b>🚖 {t("rtDriverTitle")}</b>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                {t("rtDriverText", { from, to })}{driverFreeNow() && <> <b>{t("rtDriverFree", { date: driverFreeLabel(locale) })}</b></>}
              </p>
            </div>
            <Link className="btn" href="/become-driver">{t("rtDriverCta")}</Link>
          </div>
        </div>
      </section>

      <section className="block sec-tight">
        <div className="wrap rt-cols">
          <div>
            <h2>{t("rtAbout")}</h2>
            <p>{t(`rtNote.${r.slug}`)}</p>
            <ol className="rt-steps">
              {[1, 2, 3].map((i) => <li key={i}><b>{t(`step${i}t`)}.</b> {t(`step${i}`)}</li>)}
            </ol>
          </div>
          <div>
            <h2>{t("rtFaqTitle")}</h2>
            {faq.map((f) => <details key={f.q} className="rt-faq"><summary>{f.q}</summary><p>{f.a}</p></details>)}
          </div>
        </div>
      </section>

      {near.length > 0 && (
        <section className="block sec-tight">
          <div className="wrap">
            <div className="sec-head">
              <div><h2>{t("rtStaysTitle", { to })}</h2></div>
              <Link href={{ pathname: "/stays", query: { village: r.village } }}>{t("rtStaysAll", { to })} →</Link>
            </div>
            <div className="grid">{near.map((s) => <StayCard key={s.slug} stay={s} villages={villages} />)}</div>
          </div>
        </section>
      )}

      {drivers.length > 0 && (
        <section className="block sec-tight">
          <div className="wrap">
            <div className="sec-head">
              <div><h2>{t("rtDriversTitle")}</h2><p className="muted" style={{ margin: "4px 0 0" }}>{t("rtDriversLead", { n: drivers.length })}</p></div>
              <a href="#request">{t("getPrices")} →</a>
            </div>
            <div className="rt-drivers">
              {drivers.slice(0, 12).map((d) => (
                <div key={d.slug} className="rt-drv">
                  {d.photo
                    ? <img src={listingPhotoUrl(d.photo)} alt={d.car ?? d.name} loading="lazy" decoding="async" />
                    : <div className="rt-drv-ph">🚗</div>}
                  <div className="rt-drv-body">
                    <b>{d.name}</b>
                    {d.car && <span>{d.car}{d.year && !d.car.includes(d.year) ? ` ${d.year}` : ""}</span>}
                    <span className="muted small">
                      {[d.vehicle && tj.has(`v.${d.vehicle}`) ? tj(`v.${d.vehicle}`) : null, d.seats ? t("seatsN", { n: d.seats }) : null, d.drive === "awd" ? "4×4" : null].filter(Boolean).join(" · ")}
                    </span>
                    {d.languages.length > 0 && <span className="muted small">🗣 {d.languages.join(", ")}</span>}
                    <span className="small">
                      {d.pro && <><span className="tag pro" title={t("proDriverHint")}>✓ PRO</span>{" "}</>}{d.super && <span className="tag super">🏅 {t("superDriver")}</span>}{" "}
                      {d.rating != null && d.n > 0 ? <>★ {String(d.rating).replace(".", ",")} ({d.n})</> : <span className="muted">{t("rtDriverNew")}</span>}
                      {d.trips > 0 && <span className="muted"> · {t("rtDriverTrips", { n: d.trips })}</span>}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="muted small" style={{ marginTop: 10 }}>{t("rtDriversNote")}</p>
          </div>
        </section>
      )}

      <TransferTestimonials shown={3} />

      {others.length > 0 && (
        <section className="block sec-tight">
          <div className="wrap">
            <div className="sec-head"><div><h2>{t("rtOther")}</h2></div></div>
            <div className="tr-routes">
              {others.map((x) => (
                <Link key={x.slug} className="tr-route" href={`/transfers/${x.slug}`}>
                  <span className="muted small">{placeLabel(x.from, locale)}</span>
                  <b>→ {placeLabel(x.to, locale)}</b>
                  <span className="muted small">{t("kmHours", { km: x.km, h: x.hours })}</span>
                  <span className="tr-route-cta">{t("getPrices")} →</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org", "@type": "FAQPage",
        mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      }).replace(/</g, "\\u003c") }} />
    </>
  );
}
