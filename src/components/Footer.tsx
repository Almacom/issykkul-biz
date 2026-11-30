import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export async function Footer() {
  const t = await getTranslations("footer");
  return (
    <footer>
      <div className="wrap">
        <span>{t("about")}</span>
        <span className="foot-links">
          <Link href="/o-nas">{t("aboutUs")}</Link>
          <Link href="/faq">FAQ</Link>
          <Link href="/pricing">{t("owners")}</Link>
        </span>
      </div>
    </footer>
  );
}
