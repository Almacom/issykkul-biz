import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CurrencyProvider } from "@/components/Currency";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Analytics } from "@/components/Analytics";
import { Manrope, Unbounded } from "next/font/google";
import "../globals.css";

/**
 * Fonts are downloaded at build time and served from our own domain with a preload (next/font): no render-blocking
 * request to fonts.googleapis.com on every page (mobile LCP in Search Console's Core Web Vitals).
 */
const manrope = Manrope({ subsets: ["latin", "cyrillic"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-manrope" });
const unbounded = Unbounded({ subsets: ["latin", "cyrillic"], weight: ["400", "600", "700"], display: "swap", variable: "--font-unbounded" });

import { SITE_URL } from "@/lib/site";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("title"), template: "%s · Issykkul.Biz" },
    description: t("description"),
    openGraph: { siteName: "Issykkul.Biz", locale, type: "website" },
  };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <html lang={locale} className={`${manrope.variable} ${unbounded.variable}`}>
      <body>
        <NextIntlClientProvider>
          <CurrencyProvider>
            <Header />
            <main>{children}</main>
            <Footer />
          </CurrencyProvider>
        </NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
