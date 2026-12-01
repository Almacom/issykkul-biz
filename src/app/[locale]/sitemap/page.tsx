import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getArticleIndex, getStayIndex, getVillages, villageName } from "@/lib/content";
import { LANDINGS } from "@/lib/landings";

type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "siteMap" });
  return { title: t("title"), alternates: { canonical: "/sitemap" } };
}

const GUIDE_SECTIONS = ["guide", "guide/sela", "guide/ekskursii", "guide/plyazhi", "guide/kak-dobratsya", "guide/kogda-ehat", "guide/tury", "guide/detskie-lagerya", "transfers", "blog", "rasskazy"];

/** Human-readable site map (the XML one for search engines is /sitemap.xml). */
export default async function SiteMapPage({ params }: P) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const [stays, articles, villages] = await Promise.all([getStayIndex(), getArticleIndex(locale), getVillages()]);
  const byVillage = new Map<string, typeof stays>();
  for (const s of [...stays].sort((a, b) => a.name.localeCompare(b.name, "ru"))) {
    const k = s.village ?? "";
    byVillage.set(k, [...(byVillage.get(k) ?? []), s]);
  }
  const villagesSorted = [...byVillage.keys()].sort((a, b) => (byVillage.get(b)!.length - byVillage.get(a)!.length));
  const landings = articles.filter((a) => LANDINGS[a.path.slice(1)]);
  const sectionTitle = (s: string) => (s === "transfers" ? t("nav.transfers") : t(`guide.sections.${s}`));
  const main: [string, string][] = [
    ["/stays", t("nav.stays")], ["/guide", t("nav.guide")], ["/transfers", t("nav.transfers")], ["/otzyvy", t("footer.reviews")],
    ["/pricing", t("footer.owners")], ["/become-driver", t("footer.becomeDriver")], ["/o-nas", t("footer.aboutUs")], ["/faq", t("footer.faq")], ["/terms", t("footer.terms")],
  ];
  return (
    <section className="block pagesec smap">
      <div className="wrap">
        <h1 style={{ fontSize: "clamp(26px,3.4vw,40px)" }}>{t("siteMap.title")}</h1>
        <div className="smap-cols">
          <div>
            <h2>{t("siteMap.main")}</h2>
            <ul>{main.map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
            <h2>{t("siteMap.categories")}</h2>
            <ul>{landings.map((a) => <li key={a.path}><Link href={a.path}>{a.h1}</Link></li>)}</ul>
          </div>
          <div className="smap-wide">
            <h2>{t("siteMap.guide")}</h2>
            <div className="smap-sections">
              {GUIDE_SECTIONS.map((s) => {
                const list = articles.filter((a) => a.section === s && !LANDINGS[a.path.slice(1)]);
                if (!list.length) return null;
                return (
                  <div key={s}>
                    <h3>{s === "guide" ? <Link href="/guide">{sectionTitle(s)}</Link> : <Link href={`/${s}`}>{sectionTitle(s)}</Link>} <span className="muted small">({list.length})</span></h3>
                    <ul>{list.map((a) => <li key={a.path}><Link href={a.path}>{a.h1}</Link></li>)}</ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <h2>{t("siteMap.stays", { n: stays.length })}</h2>
        <div className="smap-sections">
          {villagesSorted.map((v) => (
            <div key={v || "other"}>
              <h3>{v ? <Link href={`/stays?village=${v}`}>{villageName(villages, v, locale)}</Link> : t("siteMap.other")} <span className="muted small">({byVillage.get(v)!.length})</span></h3>
              <ul>{byVillage.get(v)!.map((s) => <li key={s.slug}><Link href={`/stays/${s.slug}`}>{s.name}</Link></li>)}</ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
