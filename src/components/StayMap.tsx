import { getTranslations } from "next-intl/server";

/**
 * Location of a stay: an embedded Google map (no API key) plus links to Google Maps and 2GIS.
 * With an exact point set in the dashboard (data.geo = "lat,lng") the map shows it; otherwise Google
 * searches "name, village, Issyk-Kul" — it often finds the place itself, else it shows the village.
 */
export async function StayMap({ name, village, geo, locale }: { name: string; village: string; geo?: string | null; locale: string }) {
  const t = await getTranslations("stay");
  const query = geo || `${name}, ${village}, Иссык-Кульская область, Кыргызстан`;
  const hl = locale === "en" ? "en" : "ru";
  const src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${geo ? 16 : 14}&hl=${hl}&output=embed`;
  return (
    <div className="staymap">
      <iframe src={src} title={t("location")} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
      <div className="staymap-bar">
        <span className="muted small">{geo ? t("mapExact") : t("mapApprox", { village })}</span>
        <span className="staymap-links">
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`} target="_blank" rel="noopener">Google Maps</a>
          <a href={geo ? `https://2gis.kg/geo/${geo.split(",").reverse().join(",")}` : `https://2gis.kg/search/${encodeURIComponent(`${name} ${village}`)}`} target="_blank" rel="noopener">2ГИС</a>
        </span>
      </div>
    </div>
  );
}
