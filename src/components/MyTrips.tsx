"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { placeLabel } from "@/lib/transfers";
import { useAccount } from "./account/useAccount";

export interface MyTrip {
  code: string; token: string; from: string; to: string; date: string; time: string | null;
  status: "open" | "chosen" | "completed" | "cancelled" | "expired"; offers: number; best: number | null; to_rate: boolean;
}
const TAG = { open: "st-pending", chosen: "st-published", completed: "st-published", cancelled: "st-hidden", expired: "st-hidden" } as const;

/** The signed-in tourist's transfer requests (my_transfer_requests()); nothing for guests. */
export function MyTripsList({ title = true }: { title?: boolean }) {
  const t = useTranslations("tr");
  const locale = useLocale();
  const { session } = useAccount();
  const [trips, setTrips] = useState<MyTrip[] | null>(null);
  useEffect(() => {
    if (!session) { setTrips(null); return; }
    supabase().rpc("my_transfer_requests").then(({ data }) => setTrips((data as MyTrip[]) ?? []));
  }, [session]);
  if (!trips?.length) return null;
  return (
    <div className="mytrips">
      {title && <h3>{t("myTrips")}</h3>}
      <ul className="acc-list">
        {trips.map((x) => (
          <li key={x.token}>
            <Link href={`/transfers/trip?t=${x.token}`}>
              <b>{x.code}</b> · {placeLabel(x.from, locale)} → {placeLabel(x.to, locale)} ·{" "}
              {new Date(x.date + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}
            </Link>{" "}
            <span className={`tag ${TAG[x.status]}`}>{t(`status.${x.status}`)}</span>{" "}
            {x.status === "open" && <span className="muted small">{t("offersSoFar", { n: x.offers })}</span>}
            {x.to_rate && <Link className="tag st-pending" href={`/transfers/trip?t=${x.token}#rate`}>★ {t("rateDriverShort")}</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** /transfers: the tourist's requests; a signed-in driver gets a link to the requests in the dashboard. */
export function MyTrips() {
  const t = useTranslations("tr");
  const { profile } = useAccount();
  if (profile?.role === "driver") return (
    <div className="notice driver-note">
      <span>{t("driverNote")}</span> <Link className="btn sm" href="/cabinet">{t("driverNoteBtn")}</Link>
    </div>
  );
  return <MyTripsList />;
}
