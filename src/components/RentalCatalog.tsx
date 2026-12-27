"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { GalleryViewer } from "./GalleryViewer";
import { listingPhotoUrl } from "@/lib/drivers";
import { waNumber } from "@/lib/phone";
import { formatSom } from "@/lib/data";
import { priceSom, RENTAL_CITIES, RENTAL_TYPES, type RentalCar } from "@/lib/rentals";

const track = (slug: string, channel: string) => {
  try { navigator.sendBeacon("/api/track", JSON.stringify({ kind: "rental", id: slug, channel })); } catch { /* ignore */ }
};

/** Rental cars with filters (city, type, gearbox) and sorting, all in the browser; the cars come from the build. */
export function RentalCatalog({ cars, city: fixedCity = null }: { cars: RentalCar[]; city?: string | null }) {
  const t = useTranslations("rent");
  const [city, setCity] = useState("");
  const [type, setType] = useState("");
  const [gear, setGear] = useState("");
  const [sort, setSort] = useState<"" | "cheap" | "dear">("");
  const cities = RENTAL_CITIES.filter((c) => cars.some((x) => x.cities.includes(c)));
  const types = RENTAL_TYPES.filter((k) => cars.some((x) => x.type === k));
  const list = useMemo(() => {
    const xs = cars.filter((c) => (!city || c.cities.includes(city)) && (!type || c.type === type) && (!gear || c.transmission === gear));
    if (sort) xs.sort((a, b) => (sort === "cheap" ? priceSom(a) - priceSom(b) : priceSom(b) - priceSom(a)));
    return xs;
  }, [cars, city, type, gear, sort]);
  const price = (c: RentalCar) => (c.price ? (c.currency === "USD" ? `$${c.price}` : `${formatSom(c.price)} ${t("som")}`) : null);

  return (
    <div className="rent">
      <div className="rent-bar">
        {!fixedCity && cities.length > 1 && (
          <select value={city} onChange={(e) => setCity(e.target.value)} aria-label={t("fCity")}>
            <option value="">{t("anyCity")}</option>
            {cities.map((c) => <option key={c} value={c}>{t(`city.${c}`)}</option>)}
          </select>
        )}
        {types.length > 1 && (
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t("fType")}>
            <option value="">{t("anyType")}</option>
            {types.map((k) => <option key={k} value={k}>{t(`type.${k}`)}</option>)}
          </select>
        )}
        <select value={gear} onChange={(e) => setGear(e.target.value)} aria-label={t("fGear")}>
          <option value="">{t("anyGear")}</option>
          <option value="auto">{t("gear.auto")}</option>
          <option value="manual">{t("gear.manual")}</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={t("fSort")}>
          <option value="">{t("sortDefault")}</option>
          <option value="cheap">{t("sortCheap")}</option>
          <option value="dear">{t("sortDear")}</option>
        </select>
        <span className="muted small">{t("found", { n: list.length })}</span>
      </div>

      {list.length === 0 && <p className="muted">{t("none")}</p>}
      <div className="rent-grid">
        {list.map((c, i) => {
          const photos = c.photos.map(listingPhotoUrl);
          const title = [c.name, c.year].filter(Boolean).join(" ");
          const wa = c.whatsapp ? `https://wa.me/${waNumber(c.whatsapp)}?text=${encodeURIComponent(t("waText", { car: title, firm: c.firm ?? "" }))}` : null;
          return (
            <article key={c.slug} className="rent-card">
              <GalleryViewer groups={[{ title, urls: photos }]} name={title} compact>
                {photos[0]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img data-i="0" src={photos[0]} alt={t("photoAlt", { car: title })} loading={i < 3 ? "eager" : "lazy"} className="rent-ph" />
                  : <div className="rent-ph rent-ph-empty">🚙</div>}
              </GalleryViewer>
              <div className="rent-body">
                <h3>{title}</h3>
                <p className="muted small rent-firm">{[c.firm, c.cities.map((x) => t(`city.${x}`)).join(", ")].filter(Boolean).join(" · ")}</p>
                <p className="rent-specs">
                  {[c.type && t(`type.${c.type}`), c.transmission && t(`gear.${c.transmission}`), c.drive && t(`drive.${c.drive}`), c.seats && t("seats", { n: c.seats })].filter(Boolean).map((s) => <span key={s as string}>{s}</span>)}
                </p>
                {c.terms && <p className="small muted rent-terms">{c.terms}</p>}
                <div className="rent-foot">
                  {price(c) ? <p className="rent-price"><span className="muted small">{t("from")}</span> <b>{price(c)}</b> <span className="muted small">{t("perDay")}</span></p> : <p className="muted small">{t("priceAsk")}</p>}
                  <div className="rent-actions">
                    {wa && <a className="btn sm wa" href={wa} target="_blank" rel="noopener" onClick={() => track(c.slug, "whatsapp")}>WhatsApp</a>}
                    {c.telegram && <a className="btn sm ghost" href={`https://t.me/${c.telegram.replace(/^@/, "")}`} target="_blank" rel="noopener" onClick={() => track(c.slug, "telegram")}>Telegram</a>}
                    {c.site && <a className="btn sm ghost" href={c.site} target="_blank" rel="noopener sponsored">{t("site")}</a>}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <div className="rent-cta">
        <div>
          <b>{t("ctaTitle")}</b>
          <p className="muted small" style={{ margin: "4px 0 0" }}>{t("ctaText")}</p>
        </div>
        <Link className="btn" href="/cabinet?add=rental#rentals">{t("ctaBtn")}</Link>
      </div>
    </div>
  );
}
