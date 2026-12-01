import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { ListingEditPage } from "@/components/account/ListingEditPage";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account" });
  return { title: t("editListing"), robots: { index: false, follow: false } };
}

/** /cabinet/edit?slug=… — the listing editor opened from the "Edit" button on a stay page. */
export default async function Page({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <section className="block">
      <div className="wrap"><Suspense fallback={<p className="muted">…</p>}><ListingEditPage /></Suspense></div>
    </section>
  );
}
