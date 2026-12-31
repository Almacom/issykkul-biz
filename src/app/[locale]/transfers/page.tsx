import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { pageAlternates } from "@/lib/i18n-content";
import { Link } from "@/i18n/navigation";
import { driverFreeLabel, driverFreeNow } from "@/lib/data";
import { getArticleIndex } from "@/lib/content";
import { TRANSFER_ROUTES, placeLabel, transferOg } from "@/lib/transfers";
import { TransferRequestForm } from "@/components/TransferRequestForm";
import { TransferFormFromUrl } from "@/components/TransferFormFromUrl";
import { MyTrips } from "@/components/MyTrips";
import { TransferTestimonials } from "@/components/TransferTestimonials";
import { DriverCards } from "@/components/DriverCards";
import { getAllDrivers } from "@/lib/listings";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tr" });
  return { title: t("metaTitle"), description: t("metaDescription"), ...transferOg(t("metaTitle"), locale), alternates: pageAlternates(locale, "/transfers") };
}

export default async function TransfersPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("tr");
  const drivers = (await getAllDrivers()).filter((d) => d.wa);
  const guides = (await getArticleIndex(locale)).filter((a) => a.section === "transfers" || a.section === "guide/kak-dobratsya").slice(0, 8);

  return (
    <>
      <section className="block tr-hero">
        <div className="wrap">
          <div className="kicker">{t("kicker")}</div>
          <h1 className="tr-h1">{t("h1")}</h1>
          <p className="tr-lead">{t("lead")}</p>
          <div className="tr-badges">
            <span><b>0%</b> {t("noCommission")}</span>
            <span><b>0 сом</b> {t("noPrepay")}</span>
            <span>{t("payDriver")}</span>
          </div>
          <div id="request" className="tr-box">
            <Suspense fallback={<TransferRequestForm />}><TransferFormFromUrl /></Suspense>
          </div>
          <MyTrips />
        </div>
      </section>

      <section className="block sec-tight">
        <div className="wrap">
          <div className="sec-head"><div><div className="kicker">{t("howKicker")}</div><h2>{t("howTitle")}</h2></div></div>
          <ol className="tr-steps">
            {[1, 2, 3, 4, 5].map((i) => (
              <li key={i}><span className="n">0{i}</span><h3>{t(`step${i}t`)}</h3><p>{t(`step${i}`)}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="block sec-tight">
        <div className="wrap">
          <div className="sec-head"><div><div className="kicker">{t("routesKicker")}</div><h2>{t("routesTitle")}</h2><p>{t("routesLead")}</p></div></div>
          <div className="tr-routes">
            {TRANSFER_ROUTES.filter((r) => !r.custom).map((r) => (
              <Link key={r.slug} className="tr-route" href={`/transfers/${r.slug}`}>
                <span className="muted small">{placeLabel(r.from, locale)}</span>
                <b>→ {placeLabel(r.to, locale)}</b>
                <span className="muted small">{t("kmHours", { km: r.km, h: r.hours })}</span>
                <span className="tr-route-cta">{t("getPrices")} →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {drivers.length > 0 && (
        <section className="block sec-tight" id="drivers">
          <div className="wrap">
            <div className="sec-head">
              <div><h2>{t("allDriversTitle")}</h2><p className="muted" style={{ margin: "4px 0 0" }}>{t("allDriversLead", { n: drivers.length })}</p></div>
              <a href="#request">{t("getPrices")} →</a>
            </div>
            <DriverCards drivers={drivers} />
            <p className="muted small" style={{ marginTop: 10 }}>{t("allDriversNote")}</p>
          </div>
        </section>
      )}

      <TransferTestimonials />

      <section className="block sec-tight">
        <div className="wrap">
          <div className="cta">
            <div>
              <h2>{t("driversTitle")}</h2>
              <p>{t("driversLead")}{driverFreeNow() && <> <b>{t("rtDriverFree", { date: driverFreeLabel(locale) })}</b></>}</p>
            </div>
            <div className="acc-actions">
              <Link className="btn sand" href="/become-driver">{t("driversJoin")}</Link>
              <Link className="btn ghost" href="/become-driver#plan" style={{ color: "inherit", borderColor: "currentColor" }}>{t("driversPlan")}</Link>
            </div>
          </div>
        </div>
      </section>

      {guides.length > 0 && (
        <section className="block sec-tight">
          <div className="wrap">
            <div className="sec-head"><div><h2>{t("guidesTitle")}</h2></div></div>
            <ul className="alist">{guides.map((a) => <li key={a.path}><Link href={a.path}>{a.h1}</Link></li>)}</ul>
          </div>
        </section>
      )}
    </>
  );
}
