"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { loadMyTrips, placeLabel, type TripRef } from "@/lib/transfers";

/** Requests sent from this browser (kept in localStorage), so the tourist can get back to the offers. */
export function MyTrips() {
  const t = useTranslations("tr");
  const locale = useLocale();
  const [trips, setTrips] = useState<TripRef[]>([]);
  useEffect(() => setTrips(loadMyTrips()), []);
  if (!trips.length) return null;
  return (
    <div className="mytrips">
      <h3>{t("myTrips")}</h3>
      <ul className="acc-list">
        {trips.map((x) => (
          <li key={x.token}><Link href={`/transfers/trip?t=${x.token}`}><b>{x.code}</b> · {placeLabel(x.from, locale)} → {placeLabel(x.to, locale)} · {x.date}</Link></li>
        ))}
      </ul>
    </div>
  );
}
