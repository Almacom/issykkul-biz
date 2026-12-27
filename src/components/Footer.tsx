import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AGENCY_WHATSAPP } from "@/lib/listings";

/** The agency's pages on social networks (same as on the old site). */
const SOCIAL: { name: string; href: string; path: string }[] = [
  { name: "Instagram", href: "https://www.instagram.com/issykkul.biz/", path: "M12 7.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2Zm0 7.6a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm4.8-8.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2ZM12 3.6c2.3 0 2.5 0 3.4.1 2.3.1 3.3 1.2 3.4 3.4v8.8c-.1 2.2-1.1 3.3-3.4 3.4-.9.1-1.1.1-3.4.1s-2.5 0-3.4-.1c-2.3-.1-3.3-1.2-3.4-3.4V7.1c.1-2.2 1.1-3.3 3.4-3.4.9-.1 1.1-.1 3.4-.1ZM12 2c-2.4 0-2.7 0-3.6.1C5.2 2.2 3.4 4 3.2 7.2 3.1 8.1 3.1 8.4 3.1 12s0 3.9.1 4.8c.2 3.2 1.9 5 5.2 5.1.9.1 1.2.1 3.6.1s2.7 0 3.6-.1c3.2-.1 5-1.9 5.2-5.1.1-.9.1-1.2.1-4.8s0-3.9-.1-4.8c-.2-3.2-1.9-5-5.2-5.1C14.7 2 14.4 2 12 2Z" },
  { name: "YouTube", href: "https://www.youtube.com/user/IssykkulBiz", path: "M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z" },
  { name: "Facebook", href: "https://www.facebook.com/issykkul.biz", path: "M13.5 21v-7.5h2.5l.4-3h-2.9V8.7c0-.9.3-1.5 1.5-1.5h1.5V4.6c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.2H8v3h2.6V21h2.9Z" },
  { name: "VK", href: "https://vk.com/issykkul_hotels", path: "M12.8 17.5C7 17.5 3.7 13.5 3.6 6.8h2.9c.1 4.9 2.2 7 3.9 7.4V6.8h2.7V11c1.7-.2 3.4-2.1 4-4.2h2.7a8 8 0 0 1-3.7 5.2 8.4 8.4 0 0 1 4.3 5.5h-3a5.3 5.3 0 0 0-4.3-3.8v3.8h-.3Z" },
  { name: "X", href: "https://twitter.com/issykkul_hotels", path: "M17.6 3.5h2.9l-6.4 7.3 7.5 9.9h-5.9l-4.6-6-5.3 6H2.9l6.8-7.8L2.5 3.5h6l4.2 5.5 4.9-5.5Zm-1 15.4h1.6L7.7 5.1H6l10.6 13.8Z" },
  { name: "Одноклассники", href: "https://ok.ru/group/53906217042155", path: "M12 12.3a4.6 4.6 0 1 0 0-9.3 4.6 4.6 0 0 0 0 9.3Zm0-6.6a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm1.9 10.4a8.6 8.6 0 0 0 2.7-1.1 1.3 1.3 0 1 0-1.4-2.3 5.9 5.9 0 0 1-6.4 0 1.3 1.3 0 1 0-1.4 2.3c.8.5 1.7.9 2.7 1.1l-2.6 2.6a1.3 1.3 0 1 0 1.9 1.9l2.6-2.6 2.6 2.6a1.3 1.3 0 0 0 1.9-1.9l-2.6-2.6Z" },
];

export async function Footer() {
  const t = await getTranslations("footer");
  const tn = await getTranslations("nav");
  const wa = `https://wa.me/${AGENCY_WHATSAPP.replace(/\D/g, "")}`;
  const year = new Date().getFullYear();
  return (
    <footer className="foot">
      <svg className="foot-wave" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 62 C 320 18 620 4 900 18 S 1300 58 1440 44 V90 H0Z" fill="var(--foot-wave)" />
        <path d="M0 78 C 360 40 700 30 1000 44 S 1320 76 1440 66 V90 H0Z" fill="var(--foot-bg)" />
      </svg>
      <div className="foot-body">
        <div className="wrap foot-cols">
          <div>
            <h4>{t("connect")}</h4>
            <div className="foot-social">
              {SOCIAL.map((s) => (
                <a key={s.name} href={s.href} target="_blank" rel="noopener" aria-label={s.name} title={s.name}>
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={s.path} fill="currentColor" /></svg>
                </a>
              ))}
            </div>
            <p>Issykkul.Biz<br />2010 – {year}<br />{t("place")}</p>
            <p className="foot-small">© {t("rights")}<br /><Link href="/terms">{t("terms")}</Link> · <Link href="/sitemap">{t("sitemap")}</Link></p>
          </div>
          <div>
            <h4>{t("useful")}</h4>
            <ul>
              <li><Link href="/guide/pogoda-na-issyk-kule">{t("weather")}</Link></li>
              <li><Link href="/guide/kak-dobratsya">{t("howToGet")}</Link></li>
              <li><Link href="/transfers">{tn("transfers")}</Link></li>
              <li><Link href="/arenda-avto">{tn("carRental")}</Link></li>
              <li><Link href="/tseny">{t("prices")}</Link></li>
              <li><Link href="/guide/web-kamery-na-issyk-kule">{t("webcams")}</Link></li>
              <li><Link href="/guide/poleznye-sovety">{t("tips")}</Link></li>
            </ul>
          </div>
          <div>
            <h4>{t("explore")}</h4>
            <ul>
              <li><Link href="/stays">{t("stays")}</Link></li>
              <li><Link href="/guide/sela">{t("villages")}</Link></li>
              <li><Link href="/guide/plyazhi">{t("beaches")}</Link></li>
              <li><Link href="/guide/ekskursii">{t("excursions")}</Link></li>
              <li><Link href="/rasskazy">{t("stories")}</Link></li>
              <li><Link href="/otzyvy">{t("reviews")}</Link></li>
            </ul>
          </div>
          <div>
            <h4>{t("contact")}</h4>
            <ul>
              <li><a href={wa} target="_blank" rel="noopener">{t("writeWa")}</a></li>
              <li><Link href="/o-nas">{t("aboutUs")}</Link></li>
              <li><Link href="/faq">{t("faq")}</Link></li>
            </ul>
            <h4>{t("owners")}</h4>
            <ul>
              <li><Link href="/pricing">📣 {t("advertise")}</Link></li>
              <li><Link href="/login">🔒 {t("login")}</Link></li>
              <li><Link href="/register?role=owner">⚙︎ {t("register")}</Link></li>
              <li><Link href="/become-driver">🚐 {t("becomeDriver")}</Link></li>
            </ul>
          </div>
        </div>
        <div className="wrap foot-note">{t("note")}</div>
      </div>
    </footer>
  );
}
