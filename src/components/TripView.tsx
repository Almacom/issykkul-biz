"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-config";
import { placeLabel, saveMyTrip } from "@/lib/transfers";
import { useMoney } from "./Currency";

interface Offer {
  id: number; price: number; note: string | null; created_at: string; driver: string;
  car: string | null; seats: string | null; whatsapp: string | null; phone: string | null; plate: string | null;
}
interface Trip {
  code: string; from: string; to: string; date: string; time: string | null; passengers: number; note: string | null;
  name: string; status: "open" | "chosen" | "cancelled"; chosen: number | null; offers: Offer[];
}

async function rpc<T>(fn: string, body: object): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(String((await res.json().catch(() => ({})))?.message ?? res.status));
  return (await res.json().catch(() => null)) as T;
}

/** The tourist's request page (/transfers/trip?t=TOKEN): offers cheapest first, choose a driver, see their contacts. */
export function TripView() {
  const t = useTranslations("tr");
  const locale = useLocale();
  const money = useMoney();
  const token = useSearchParams().get("t") ?? "";
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [tg, setTg] = useState<{ code: string; on: boolean; bot: string } | null>(null);

  const load = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) { setTrip(null); return; }
    try {
      const d = await rpc<Trip | null>("get_transfer_request", { p_token: token });
      setTrip(d);
      if (d) rpc<{ code: string; on: boolean; bot: string }>("get_transfer_request_tg", { p_token: token }).then(setTg).catch(() => {});
      if (d) saveMyTrip({ code: d.code, token, from: d.from, to: d.to, date: d.date });
    } catch { setTrip(null); }
  }, [token]);

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000); // drivers reply over the next hours: refresh every minute
    return () => clearInterval(id);
  }, [load]);

  async function choose(id: number) {
    setBusy(true);
    await rpc("choose_transfer_offer", { p_token: token, p_offer: id }).catch(() => {});
    await load();
    setBusy(false);
  }
  async function cancel() {
    if (!confirm(t("cancelConfirm"))) return;
    await rpc("cancel_transfer_request", { p_token: token }).catch(() => {});
    load();
  }

  if (trip === undefined) return <p className="muted">…</p>;
  if (trip === null) return <div className="notice">{t("notFound")} <Link href="/transfers">{t("newRequest")}</Link></div>;

  const chosen = trip.offers.find((o) => o.id === trip.chosen);
  const date = new Date(trip.date + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long", weekday: "short" });
  const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, "")}?text=${encodeURIComponent(t("waText", { code: trip.code, from: trip.from, to: trip.to, date }))}`;

  return (
    <div className="trip">
      <div className="trip-card">
        <div className="trip-top">
          <span className="trip-code">{trip.code}</span>
          <span className={`tag tr-${trip.status}`}>{t(`status.${trip.status}`)}</span>
        </div>
        <div className="trip-route"><b>{placeLabel(trip.from, locale)}</b><span aria-hidden="true">→</span><b>{placeLabel(trip.to, locale)}</b></div>
        <div className="trip-meta">
          <span>{date}{trip.time ? `, ${trip.time}` : ""}</span>
          <span>{t("paxN", { n: trip.passengers })}</span>
        </div>
        {trip.note && <p className="muted small" style={{ margin: 0 }}>{trip.note}</p>}
      </div>

      {chosen && (
        <div className="trip-chosen">
          <h2>{t("yourDriver")}</h2>
          <p className="trip-driver"><b>{chosen.driver}</b>{chosen.car ? ` · ${chosen.car}` : ""}{chosen.plate ? ` · ${chosen.plate}` : ""}</p>
          <p className="muted">{t("payAtPickup", { price: money(chosen.price) })}</p>
          <div className="acc-actions">
            {chosen.whatsapp && <a className="btn wa" href={wa(chosen.whatsapp)} target="_blank" rel="noopener">{t("writeDriver")}</a>}
            {chosen.phone && <a className="btn ghost" href={`tel:${chosen.phone}`}>{chosen.phone}</a>}
          </div>
        </div>
      )}

      {tg && trip.status === "open" && (
        <div className="tg-row">
          {tg.on
            ? <span className="tag st-published">✓ {t("tgOnTourist")}</span>
            : <a className="btn sm tg" href={`https://t.me/${tg.bot}?start=r${tg.code}`} target="_blank" rel="noopener">{t("tgConnectTourist")}</a>}
          {!tg.on && <span className="muted small">{t("tgTouristHint")}</span>}
        </div>
      )}

      <div>
        <h2 className="vsec">{t("offersTitle")} {trip.offers.length > 0 && <span className="muted">({trip.offers.length})</span>}</h2>
        {trip.offers.length === 0 && trip.status === "open" && <div className="notice">{t("waiting")}</div>}
        <div className="offers">
          {trip.offers.map((o, i) => (
            <div key={o.id} className={`offer${o.id === trip.chosen ? " on" : ""}`}>
              <div>
                {i === 0 && trip.offers.length > 1 && <span className="tag st-published">{t("best")}</span>}
                <b className="offer-price">{money(o.price)}</b> <span className="muted small">{t("perCar")}</span>
                <div>{o.driver}{o.car ? ` · ${o.car}` : ""}{o.seats ? ` · ${t("seatsN", { n: o.seats })}` : ""}</div>
                {o.note && <div className="muted small">{o.note}</div>}
              </div>
              {trip.status !== "cancelled" && o.id !== trip.chosen && (
                <button className="btn sm" disabled={busy} onClick={() => choose(o.id)}>{trip.chosen ? t("switchTo") : t("choose")}</button>
              )}
              {o.id === trip.chosen && <span className="tag st-published">{t("chosen")}</span>}
            </div>
          ))}
        </div>
      </div>

      <div className="muted small">
        {t("keepLink")}{" "}
        {trip.status !== "cancelled" && <button className="linkbtn" onClick={cancel}>{t("cancel")}</button>}
      </div>
    </div>
  );
}
