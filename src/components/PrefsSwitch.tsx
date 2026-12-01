"use client";
import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { CURRENCIES } from "@/lib/currency";
import { useCurrencyChoice } from "./Currency";

const LABEL: Record<string, string> = { ru: "RU", en: "EN", ky: "KG" };
const NAME: Record<string, string> = { ru: "Русский", en: "English", ky: "Кыргызча" };
const SHORT: Record<string, string> = { KGS: "сом", RUB: "₽", USD: "$", KZT: "₸" };

/** One header button for language and currency ("RU · сом ▾"), so the menu has room on smaller screens. */
export function PrefsSwitch() {
  const locale = useLocale();
  const t = useTranslations("currency");
  const tl = useTranslations("prefs");
  const path = usePathname();
  const qs = useSearchParams().toString();
  const href = qs ? `${path}?${qs}` : path;
  const { cur, setCur } = useCurrencyChoice();
  const ref = useRef<HTMLDetailsElement>(null);

  // close on a click outside
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  return (
    <details className="prefs" ref={ref}>
      <summary aria-label={tl("label")}>{LABEL[locale]} · {SHORT[cur]} <span aria-hidden="true">▾</span></summary>
      <div className="prefs-menu">
        <span className="prefs-title">{tl("language")}</span>
        <div className="prefs-row">
          {routing.locales.map((l) => (
            <Link key={l} href={href} locale={l} hrefLang={l} className={l === locale ? "on" : undefined} title={NAME[l]}>{LABEL[l]}</Link>
          ))}
        </div>
        <span className="prefs-title">{t("label")}</span>
        <div className="prefs-row">
          {CURRENCIES.map((c) => (
            <button key={c} type="button" className={c === cur ? "on" : undefined} title={t(c)}
              onClick={() => { setCur(c); if (ref.current) ref.current.open = false; }}>{SHORT[c]}</button>
          ))}
        </div>
      </div>
    </details>
  );
}
