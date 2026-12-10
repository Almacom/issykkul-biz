import { getTranslations } from "next-intl/server";
import { getTestimonials } from "@/lib/content";
import { TRANSFER_TESTIMONIALS } from "@/lib/transfers";
import { TestimonialCard } from "@/components/Testimonials";

/** Old site's client thanks about transfers (ids in TRANSFER_TESTIMONIALS), newest first; `shown` open, the rest in <details>. */
export async function TransferTestimonials({ shown = 6 }: { shown?: number }) {
  const t = await getTranslations("tr");
  const ids = new Set(TRANSFER_TESTIMONIALS);
  const items = (await getTestimonials()).filter((x) => ids.has(x.id)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  if (!items.length) return null;
  return (
    <section className="block sec-tight">
      <div className="wrap">
        <div className="sec-head"><div><div className="kicker">{t("tmKicker")}</div><h2>{t("tmTitle")}</h2><p>{t("tmLead", { n: items.length })}</p></div></div>
        <div className="tms">{items.slice(0, shown).map((x) => <TestimonialCard key={x.id} x={x} />)}</div>
        {items.length > shown && (
          <details className="more-reviews">
            <summary className="btn ghost" style={{ marginTop: 14 }}>{t("tmMore", { n: items.length - shown })}</summary>
            <div className="tms">{items.slice(shown).map((x) => <TestimonialCard key={x.id} x={x} />)}</div>
          </details>
        )}
      </div>
    </section>
  );
}
