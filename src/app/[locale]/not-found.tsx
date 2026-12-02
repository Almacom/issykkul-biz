import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AGENCY_WHATSAPP } from "@/lib/listings";

/** 404 inside the site layout: search, the main sections and the agency WhatsApp. */
export default async function NotFound() {
  const t = await getTranslations("notFound");
  const tn = await getTranslations("nav");
  const locale = await getLocale();
  return (
    <section className="block">
      <div className="wrap nf">
        <p className="nf-code">404</p>
        <h1>{t("title")}</h1>
        <p className="muted">{t("lead")}</p>
        <form className="nf-search" action={locale === "ru" ? "/search" : `/${locale}/search`} method="get" role="search">
          <input type="search" name="q" placeholder={t("searchPh")} aria-label={t("searchPh")} />
          <button className="btn">{t("search")}</button>
        </form>
        <div className="nf-links">
          <Link className="btn ghost" href="/">{t("home")}</Link>
          <Link className="btn ghost" href="/stays">{tn("stays")}</Link>
          <Link className="btn ghost" href="/guide">{tn("guide")}</Link>
          <Link className="btn ghost" href="/transfers">{tn("transfers")}</Link>
        </div>
        <p className="muted small">{t("help")} <a href={`https://wa.me/${AGENCY_WHATSAPP.replace(/\D/g, "")}`} target="_blank" rel="noopener">WhatsApp</a></p>
      </div>
    </section>
  );
}
