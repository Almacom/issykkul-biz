import { getTranslations } from "next-intl/server";
import type { PublicDriver } from "@/lib/listings";
import { listingPhotoUrl } from "@/lib/drivers";
import { DriverWaButton } from "@/components/DriverWaButton";

/** Driver cards of the route pages and /transfers: first name, photo, car, type, seats, 4×4, languages, badges, rating; never plate or e-mail. WhatsApp only when `wa` is set (/transfers). */
export async function DriverCards({ drivers }: { drivers: PublicDriver[] }) {
  const t = await getTranslations("tr");
  const tj = await getTranslations("driverJoin");
  return (
    <div className="rt-drivers">
      {drivers.map((d) => (
        <div key={d.slug} className="rt-drv">
          {d.photo
            ? <img src={listingPhotoUrl(d.photo)} alt={d.car ?? d.name} loading="lazy" decoding="async" />
            : <div className="rt-drv-ph">🚗</div>}
          <div className="rt-drv-body">
            <b>{d.name}</b>
            {d.car && <span>{d.car}{d.year && !d.car.includes(d.year) ? ` ${d.year}` : ""}</span>}
            <span className="muted small">
              {[d.vehicle && tj.has(`v.${d.vehicle}`) ? tj(`v.${d.vehicle}`) : null, d.seats ? t("seatsN", { n: d.seats }) : null, d.drive === "awd" ? "4×4" : null].filter(Boolean).join(" · ")}
            </span>
            {d.languages.length > 0 && <span className="muted small">🗣 {d.languages.join(", ")}</span>}
            <span className="small">
              {d.pro && <><span className="tag pro" title={t("proDriverHint")}>✓ PRO</span>{" "}</>}{d.super && <span className="tag super">🏅 {t("superDriver")}</span>}{" "}
              {d.rating != null && d.n > 0 ? <>★ {String(d.rating).replace(".", ",")} ({d.n})</> : <span className="muted">{t("rtDriverNew")}</span>}
              {d.trips > 0 && <span className="muted"> · {t("rtDriverTrips", { n: d.trips })}</span>}
            </span>
            {d.wa && <DriverWaButton slug={d.slug} wa={d.wa} text={t("drvWaText", { name: d.name })} label={t("drvWa")} />}
          </div>
        </div>
      ))}
    </div>
  );
}
