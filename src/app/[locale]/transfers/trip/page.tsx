import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { TripView } from "@/components/TripView";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tr" });
  return { title: t("tripTitle"), robots: { index: false, follow: false } };
}

/** The tourist's private request page; the token in ?t= is the only key. */
export default async function TripPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("tr");
  return (
    <section className="block">
      <div className="wrap" style={{ maxWidth: 820 }}>
        <h1 style={{ fontSize: "clamp(22px,3vw,32px)", marginBottom: 16 }}>{t("tripTitle")}</h1>
        <Suspense fallback={<p className="muted">…</p>}><TripView /></Suspense>
      </div>
    </section>
  );
}
