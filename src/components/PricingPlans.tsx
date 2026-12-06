"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PLAN_PRICES, formatSom, peakMonthPrice, yearSaving, type Plan } from "@/lib/data";
import { Link } from "@/i18n/navigation";
import { useAccount } from "./account/useAccount";

/**
 * Plan cards with a month / year switch. /pricing shows the hosts' plans; /become-driver shows the driver plan
 * (its button leads to the application form).
 */
export function PricingPlans({ plans = ["start", "standard", "premium"], title, lead, ctaHref }: {
  plans?: Plan[]; title?: string; lead?: string; ctaHref?: string;
}) {
  const t = useTranslations("pricing");
  const tc = useTranslations();
  const [bill, setBill] = useState<"month" | "year">("month");
  const { profile } = useAccount();

  return (
    <>
      <div className="sec-head">
        <div>{title === undefined ? <h1 style={{ fontSize: "clamp(22px,3vw,34px)" }}>{t("title")}</h1> : <h2>{title}</h2>}<p>{lead ?? t("lead")}</p></div>
        <div className="tabs" role="group">
          <button className={bill === "month" ? "on" : undefined} onClick={() => setBill("month")}>{t("monthly")}</button>
          <button className={bill === "year" ? "on" : undefined} onClick={() => setBill("year")}>{t("yearly")}</button>
        </div>
      </div>
      <div className={`plans${plans.length === 1 ? " plans-one" : ""}`}>
        {plans.map((p) => {
          const price = PLAN_PRICES[p][bill];
          const save = yearSaving(p);
          const peak = bill === "month" && price > 0 && peakMonthPrice(p) !== price ? peakMonthPrice(p) : 0;
          const hl = p === "premium";
          return (
            <div key={p} className={`plan${hl ? " hl" : ""}`} data-tag={t("popular")}>
              <div><h3>{t(`plans.${p}.name`)}</h3><p className="who">{t(`plans.${p}.who`)}</p></div>
              <div className="amt">
                {price ? `${formatSom(price)} ${tc("som")}` : t("free")} {price ? <small>{bill === "year" ? t("perYear") : t("perMonth")}</small> : null}
              </div>
              <div className="save">{bill === "year" && save > 0 ? t("save", { sum: formatSom(save) }) : peak ? <>{t("peak", { price: formatSom(peak) })}<br /><span className="muted">{t("peakKarakol")}</span></> : ""}</div>
              <ul>
                {(t.raw(`plans.${p}.f`) as string[]).map((f) => <li key={f}>{f}</li>)}
                {(t.raw(`plans.${p}.no`) as string[]).map((f) => <li key={f} className="no">{f}</li>)}
              </ul>
              {ctaHref && profile?.role !== "driver"
                ? <a className="btn" href={ctaHref}>{t(`plans.${p}.cta`)}</a>
                : <Link className={`btn${hl || ctaHref ? "" : " ghost"}`} href={p === "start" ? "/register?role=owner" : `/cabinet/plan?plan=${p}&period=${bill}`}>{ctaHref ? t("buy") : t("choose")}</Link>}
            </div>
          );
        })}
      </div>
    </>
  );
}
