import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteSearch } from "@/components/SiteSearch";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "search" });
  return { title: t("title"), robots: { index: false, follow: true } };
}

export default async function SearchPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("search");
  return (
    <section className="block">
      <div className="wrap">
        <h1 style={{ fontSize: "clamp(22px,3vw,34px)", marginBottom: 14 }}>{t("title")}</h1>
        <Suspense fallback={<p className="muted">…</p>}><SiteSearch /></Suspense>
      </div>
    </section>
  );
}
