import { useTranslations } from "next-intl";
import type { Review } from "@/lib/content";

/** One review (server list and the live list in the browser). */
export function ReviewCard({ r }: { r: Review }) {
  const t = useTranslations("stay");
  return (
    <article className="review">
      <header>
        <div className="ava">{(r.author || "?")[0]}</div>
        <div>
          <b>{r.author}</b>{r.from ? <span className="note"> · {r.from}</span> : null}
          <div className="note">{r.date ? new Date(r.date).toLocaleDateString("ru-RU", { month: "long", year: "numeric" }) : ""}{r.with ? ` · ${r.with}` : ""}</div>
        </div>
        {r.rating > 0 && <span className="score">{r.rating.toFixed(1)}</span>}
      </header>
      {r.title && <h3>{r.title}</h3>}
      <p>{r.text}</p>
      {r.photos && r.photos.length > 0 && (
        <div className="review-photos">
          {r.photos.map((u) => (
            <a key={u} href={u} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {r.reply?.text && (
        <div className="review-reply">
          <b>{r.reply.by === "owner" ? t("replyOwner") : t("replyService")}</b>
          {r.reply.date && <span className="note"> · {new Date(r.reply.date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</span>}
          <p>{r.reply.text}</p>
        </div>
      )}
    </article>
  );
}
