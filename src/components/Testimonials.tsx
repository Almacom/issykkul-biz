import { getTranslations } from "next-intl/server";
import { img, type Testimonial } from "@/lib/content";

const SHOWN = 24;

/** Thanks from the agency's clients (old site's "Отзывы наших клиентов"), on the «О нас» page. All in the HTML; the rest open with <details>. */
export const TestimonialCard = ({ x }: { x: Testimonial }) => (
    <article className="tm">
      <header>
        {x.photo
          ? // eslint-disable-next-line @next/next/no-img-element
            <img src={img(x.photo)!} alt="" loading="lazy" className="tm-ph" />
          : <span className="tm-ph tm-ini">{(x.author || "?")[0]}</span>}
        <div>
          <b>{x.author}</b>
          <div className="note">{x.date ? new Date(x.date).toLocaleDateString("ru-RU", { month: "long", year: "numeric" }) : ""}{x.about ? ` · ${x.about}` : ""}</div>
        </div>
      </header>
      <p>{x.text}</p>
    </article>
);

export async function Testimonials({ items, stats }: { items: Testimonial[]; stats: { years: number; reviews: number } }) {
  const t = await getTranslations("about");
  const card = (x: Testimonial) => <TestimonialCard key={x.id} x={x} />;
  return (
    <div className="about">
      <div className="about-stats">
        <div><b>{t("yearsN", { n: stats.years })}</b><span>{t("years")}</span></div>
        <div><b>{items.length}</b><span>{t("thanks")}</span></div>
        <div><b>{stats.reviews.toLocaleString("ru-RU")}</b><span>{t("reviews")}</span></div>
      </div>
      <h2 className="vsec">{t("title")}</h2>
      <div className="tms">{items.slice(0, SHOWN).map(card)}</div>
      {items.length > SHOWN && (
        <details className="more-reviews">
          <summary className="btn ghost">{t("more", { n: items.length - SHOWN })}</summary>
          <div className="tms">{items.slice(SHOWN).map(card)}</div>
        </details>
      )}
    </div>
  );
}
