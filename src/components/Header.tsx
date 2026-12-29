import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { NavLinks } from "./NavLinks";
import { PrefsSwitch } from "./PrefsSwitch";
import { AccountBadge } from "./AccountBadge";

export async function Header() {
  const t = await getTranslations("nav");
  const locale = await getLocale();
  const items = [
    { href: "/stays", label: t("stays") },
    { href: "/transfers", label: t("transfers") },
    { href: "/arenda-avto", label: t("carRental") },
    { href: "/guide", label: t("guide") },
    { href: "/otzyvy", label: t("reviews") },
    { href: "/pricing", label: t("advertise") },
    { href: "/become-driver", label: t("becomeDriver") },
  ];
  return (
    <header className="top">
      <div className="wrap">
        <Link className="logo" href="/">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <path d="M2 17 L8 8 L11 12 L15 5 L24 17 Z" fill="var(--lake-deep)" />
            <path d="M13.3 7.6 L15 5 L16.8 7.8 L15.4 7.2 Z" fill="var(--snow)" />
            <ellipse cx="13" cy="20" rx="11" ry="3.2" fill="var(--lake)" />
          </svg>
          <span>Issykkul<b>.Biz</b></span>
        </Link>
        <NavLinks items={items} driverItems={[
          { href: "/cabinet#requests", label: t("driverRequests") },
          { href: "/cabinet#cars", label: t("driverCars") },
          { href: "/transfers/poputka-bishkek-karakol#rides", label: t("driverRides") },
          { href: "/become-driver#plan", label: t("driverPlan") },
        ]} />
        <form className="hsearch" action={locale === "ru" ? "/search" : `/${locale}/search`} method="get" role="search">
          <input type="search" name="q" placeholder={t("searchPh")} aria-label={t("searchPh")} />
          <button type="submit" aria-label={t("searchPh")}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </button>
        </form>
        <div className="top-tools">
          <Suspense fallback={<span className="prefs" />}><PrefsSwitch /></Suspense>
          <AccountBadge />
        </div>
      </div>
    </header>
  );
}
