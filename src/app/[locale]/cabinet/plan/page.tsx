import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { PlanPurchase } from "@/components/account/PlanPurchase";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "planBuy" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** /cabinet/plan?listing=<slug>&plan=<plan>&period=<month|year> — choose and pay for a plan. */
export default async function Page({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <section className="block">
      <div className="wrap" style={{ maxWidth: 760 }}><Suspense fallback={<p className="muted">…</p>}><PlanPurchase /></Suspense></div>
    </section>
  );
}
