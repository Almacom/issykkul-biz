"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { loadMyTrips, placeLabel, type TripRef } from "@/lib/transfers";
import { useAccount } from "./account/useAccount";

/**
 * Requests sent from this browser (kept in localStorage), so the tourist can get back to the offers.
 * A signed-in driver sees a link to the requests in the dashboard instead (the browser may still remember
 * requests sent earlier as a tourist).
 */
export function MyTrips() {
  const t = useTranslations("tr");
  const locale = useLocale();
  const { profile } = useAccount();
  const [trips, setTrips] = useState<TripRef[]>([]);
  useEffect(() => setTrips(loadMyTrips()), []);
  if (profile?.role === "driver") return (
    <div className="notice driver-note">
      <span>{t("driverNote")}</span> <Link className="btn sm" href="/cabinet">{t("driverNoteBtn")}</Link>
    </div>
  );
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
