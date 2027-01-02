import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { villageName, type StaySummary, type Village } from "@/lib/content";
import { FromPrice } from "./Currency";
import { Photo } from "./Photo";

/** «Выбор гостей»: well reviewed by many guests (shown in the home village rows). */
export const isGuestPick = (s: StaySummary) => (s.rating ?? 0) >= 4.8 && s.reviewCount >= 10;

/** eager: the first card of a list that starts on the first screen (its photo is often the page's LCP on phones). */
export async function StayCard({ stay, villages, pick, eager }: { stay: StaySummary; villages: Village[]; pick?: boolean; eager?: boolean }) {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;
  return (
    <Link className="card" href={`/stays/${stay.slug}`}>
      <div className="ph">
        <Photo src={stay.photo} alt={stay.name} seed={stay.name.length} eager={eager} />
        {stay.closedUntil
          ? <span className="badge closed">{t("stay.closedBadge")}</span>
          : stay.plan === "premium" ? <span className="badge">{t("stay.premium")}</span>
          : stay.plan === "standard" ? <span className="badge verified" title={t("stay.verifiedHint")}>{t("stay.verified")}</span>
          : pick && isGuestPick(stay) ? <span className="badge pick">{t("stay.guestPick")}</span> : null}
      </div>
      <div className="body">
        <div className="meta">{t(`types.${stay.type}`)} · {villageName(villages, stay.village, locale)}</div>
        <h3>{stay.name}</h3>
        <div className="row">
          <span className="price">
            {stay.priceFrom ? <>{<FromPrice text={t("stay.from", { price: "@@P@@" })} som={stay.priceFrom!} />} <small>{t("stay.perNight")}</small></> : <small>{t("stay.priceOnRequest")}</small>}
          </span>
          {stay.reviewCount > 0 && stay.rating ? (
            <span className="rating">★ {stay.rating.toFixed(1)} · {t("stay.reviewsN", { n: stay.reviewCount })}</span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
