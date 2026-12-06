import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PLAN_PRICES, driverFreeLabel, driverFreeNow, formatSom } from "@/lib/data";
import { placeLabel } from "@/lib/transfers";
import { DriverApplyForm } from "@/components/DriverApplyForm";
import { ApplyForNote, OpenRequestsPublic } from "@/components/OpenRequestsPublic";
import { PricingPlans } from "@/components/PricingPlans";

type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "driverJoin" });
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: { canonical: "/become-driver" } };
}

/** For drivers: why join, how it works, and the application form (like bettertransfer.co/become-a-driver). */
export default async function BecomeDriverPage({ params }: P) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("driverJoin");
  const price = formatSom(PLAN_PRICES.driver.month);
  return (
    <>
      <section className="block dj-hero">
        <div className="wrap dj-hero-grid">
          <div>
            <p className="eyebrow">{t("eyebrow")}</p>
            <h1>{t("title")}</h1>
            <p className="lead">{t("lead")}</p>
            {driverFreeNow() && <p className="dj-free">{t("freePromo", { date: driverFreeLabel(locale) })}</p>}
            <div className="acc-actions">
              <a className="btn" href="#apply">{t("ctaApply")}</a>
              <Link className="btn ghost" href="/cabinet">{t("ctaLogin")}</Link>
            </div>
          </div>
          {/* what a request looks like for a driver */}
          <div className="dj-sample" aria-hidden="true">
            <div className="dj-sample-head"><span>{t("sampleTitle")}</span><span className="tag st-published">{t("sampleNew")}</span></div>
            <b className="dj-sample-route">{placeLabel("Аэропорт Манас (Бишкек)", locale)} → {placeLabel("Чолпон-Ата", locale)}</b>
            <p className="muted">{t("sampleWhen")}</p>
            <div className="dj-sample-price"><span>{t("samplePrice")}</span><b>4 500 сом</b></div>
            <span className="btn sm">{t("sampleSend")}</span>
          </div>
        </div>
      </section>

      <section className="block" id="requests" style={{ scrollMarginTop: 80 }}>
        <div className="wrap" style={{ maxWidth: 860 }}>
          <h2>{t("reqTitle")}</h2>
          <p className="muted">{t("reqLead")}</p>
          <OpenRequestsPublic />
        </div>
      </section>

      <section className="block">
        <div className="wrap">
          <div className="dj-cards">
            {(["noCommission", "yourPrice", "direct", "telegram"] as const).map((k, i) => (
              <div key={k} className="dj-card">
                <span className="dj-ico">{["0%", "✎", "☎", "✈"][i]}</span>
                <h3>{t(`b.${k}.title`)}</h3>
                <p className="muted">{t(`b.${k}.text`, { price })}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="block">
        <div className="wrap">
          <h2>{t("howTitle")}</h2>
          <ol className="dj-steps">
            {(["apply", "check", "plan", "requests"] as const).map((k, i) => (
              <li key={k}><span className="dj-num">{i + 1}</span><div><b>{t(`s.${k}.title`)}</b><p className="muted">{t(`s.${k}.text`, { price })}</p></div></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="block" id="plan" style={{ scrollMarginTop: 80 }}>
        <div className="wrap">
          {driverFreeNow() && <p className="dj-free">{t("freePromo", { date: driverFreeLabel(locale) })}</p>}
          <PricingPlans plans={["driver"]} title={t("planTitle")} lead={t("planLead")} ctaHref="#apply" />
        </div>
      </section>

      <section className="block" id="apply" style={{ scrollMarginTop: 80 }}>
        <div className="wrap" style={{ maxWidth: 860 }}>
          <h2>{t("formTitle")}</h2>
          <p className="muted">{t("formLead")}</p>
          <ApplyForNote />
          <DriverApplyForm />
        </div>
      </section>
    </>
  );
}
