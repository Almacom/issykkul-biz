"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { PLACES } from "@/lib/transfers";

/** Home hero search with two tabs: stays (→ /stays?village=&type=) and a transfer (→ /transfers?from=&to=#request). */
export function HeroSearch({ villages, types }: { villages: { slug: string; name: string }[]; types: { key: string; label: string }[] }) {
  const t = useTranslations("home");
  const locale = useLocale() as Locale;
  const [tab, setTab] = useState<"stay" | "transfer">("stay");
  const base = locale === "ru" ? "" : `/${locale}`;
  return (
    <div className="hs">
      <div className="hs-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "stay"} onClick={() => setTab("stay")}>{t("tabStay")}</button>
        <button type="button" role="tab" aria-selected={tab === "transfer"} onClick={() => setTab("transfer")}>{t("tabTransfer")}</button>
      </div>
      {tab === "stay" ? (
        <form className="hs-form" action={`${base}/stays`} method="get">
          <label>{t("where")}
            <select name="village" defaultValue="">
              <option value="">{t("anywhere")}</option>
              {villages.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
            </select>
          </label>
          <label>{t("type")}
            <select name="type" defaultValue="">
              <option value="">{t("anyType")}</option>
              {types.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </label>
          <button className="btn" type="submit">{t("findStay")}</button>
        </form>
      ) : (
        <form className="hs-form" action={`${base}/transfers#request`} method="get">
          <label>{t("from")}
            <select name="from" defaultValue={PLACES[0].ru}>
              {PLACES.map((p) => <option key={p.ru} value={p.ru}>{p[locale]}</option>)}
            </select>
          </label>
          <label>{t("to")}
            <select name="to" defaultValue="">
              <option value="">{t("toAny")}</option>
              {PLACES.map((p) => <option key={p.ru} value={p.ru}>{p[locale]}</option>)}
            </select>
          </label>
          <button className="btn" type="submit">{t("getPrices")}</button>
        </form>
      )}
      <p className="hs-note">{tab === "stay" ? t("stayNote") : t("trNote")}</p>
    </div>
  );
}
