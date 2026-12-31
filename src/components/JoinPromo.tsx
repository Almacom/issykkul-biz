import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { driverFreeLabel, driverFreeNow } from "@/lib/data";

/** Sign-up cards (host / driver) at the top of /otzyvy — the most visited page — and the host card next to the H1 of /stays (owner, Dec 2026). */
export async function JoinPromo({ only }: { only?: "host" } = {}) {
  const t = await getTranslations("join");
  const locale = await getLocale();
  return (
    <div className={`join-promo${only ? " one" : ""}`}>
      <Link className="join-card host" href="/pricing">
        <span className="join-ico" aria-hidden="true">🏡</span>
        <span className="join-txt"><b>{t("hostTitle")}</b><span>{t("hostText")}</span></span>
        <span className="btn sm">{t("hostBtn")}</span>
      </Link>
      {!only && <Link className="join-card driver" href="/become-driver">
        <span className="join-ico" aria-hidden="true">🚐</span>
        <span className="join-txt"><b>{t("driverTitle")}</b><span>{driverFreeNow() ? t("driverTextFree", { date: driverFreeLabel(locale) }) : t("driverText")}</span></span>
        <span className="btn sm sand">{t("driverBtn")}</span>
      </Link>}
    </div>
  );
}
