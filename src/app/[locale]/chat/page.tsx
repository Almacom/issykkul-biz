import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { StayChat } from "@/components/StayChat";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "chat" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** Private chat about a stay (Start plan): ?t=<token> for the tourist, ?id= for the host / admins with a session. */
export default async function ChatPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("chat");
  return (
    <section className="block">
      <div className="wrap" style={{ maxWidth: 760 }}>
        <h1 style={{ fontSize: "clamp(22px,3vw,32px)", marginBottom: 16 }}>{t("title")}</h1>
        <Suspense fallback={<p className="muted">…</p>}><StayChat /></Suspense>
      </div>
    </section>
  );
}
