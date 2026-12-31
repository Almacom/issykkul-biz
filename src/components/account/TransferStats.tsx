"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";

interface Totals {
  requests: number; priced: number; open: number; chosen: number; completed: number; expired: number; cancelled: number;
  passengers: number; offers: number; drivers: number; avg_price: number | null; median_first_price_min: number | null;
  wa_clicks: number; wa_requests: number; wa_direct: number; rides: number; ride_clicks: number;
}
interface Stats {
  totals: Totals;
  weeks: { week: string; requests: number; priced: number; chosen: number; clicks: number }[];
  routes: { from: string; to: string; requests: number; priced: number; chosen: number; avg_price: number | null }[];
  drivers: { name: string; offers: number; won: number; clicks: number; direct: number; avg_price: number | null; pro: boolean }[];
}

const LAUNCH = "2026-12-02";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 864e5));
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const som = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("ru-RU")} сом`);

/** Admin → «Статистика трансферов»: requests, prices, choices and WhatsApp clicks by week, route and driver (`admin_transfer_stats()`). */
export function TransferStats() {
  const t = useTranslations("account");
  const [from, setFrom] = useState(LAUNCH);
  const [to, setTo] = useState(iso(new Date()));
  const [s, setS] = useState<Stats | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase().rpc("admin_transfer_stats", { p_from: from, p_to: to });
    if (error) alert(error.message);
    setS((data as Stats) ?? null);
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const x = s?.totals;
  const wait = (m: number | null) => (m == null ? "—" : m < 60 ? t("tsMin", { n: m }) : t("tsHours", { n: Math.round(m / 6) / 10 }));

  return (
    <section className="acc-sec">
      <div className="acc-inline" style={{ flexWrap: "wrap", alignItems: "end" }}>
        <label className="small">{t("stFrom")}<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="small">{t("stTo")}<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <span className="acc-actions">
          <button className="btn sm ghost" onClick={() => { setFrom(LAUNCH); setTo(iso(new Date())); }}>{t("stSinceLaunch")}</button>
          <button className="btn sm ghost" onClick={() => { setFrom(daysAgo(6)); setTo(iso(new Date())); }}>{t("st7")}</button>
          <button className="btn sm ghost" onClick={() => { setFrom(daysAgo(29)); setTo(iso(new Date())); }}>{t("st30")}</button>
        </span>
      </div>
      {!x ? <p className="muted">…</p> : (
        <>
          <div className="ts-kpis">
            {[
              [t("tsRequests"), x.requests.toLocaleString("ru-RU"), t("tsPassengers", { n: x.passengers })],
              [t("tsPriced"), x.priced, pct(x.priced, x.requests)],
              [t("tsChosen"), x.chosen, pct(x.chosen, x.priced) + " " + t("tsOfPriced")],
              [t("tsWa"), x.wa_clicks, t("tsWaReq", { n: x.wa_requests })],
              [t("tsWaDirect"), x.wa_direct, t("tsWaDirectHint")],
              [t("tsOffers"), x.offers, t("tsDrivers", { n: x.drivers })],
              [t("tsAvg"), som(x.avg_price), ""],
              [t("tsFirst"), wait(x.median_first_price_min), t("tsMedian")],
              [t("tsRides"), x.rides, t("tsRideClicks", { n: x.ride_clicks })],
            ].map(([k, v, h]) => (
              <div key={String(k)} className="ts-kpi"><span className="muted small">{k}</span><b>{v}</b>{h && <span className="muted small">{h}</span>}</div>
            ))}
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {t("tsStatuses", { open: x.open, completed: x.completed, expired: x.expired, cancelled: x.cancelled })} {t("tsWaNote")}
          </p>

          <h3>{t("tsByWeek")}</h3>
          <div className="st-wrap"><table className="drv-table st-table">
            <thead><tr><th>{t("tsWeek")}</th><th className="num">{t("tsRequests")}</th><th className="num">{t("tsPriced")}</th><th className="num">{t("tsChosen")}</th><th className="num">WhatsApp</th></tr></thead>
            <tbody>{s.weeks.slice().reverse().map((w) => (
              <tr key={w.week}><td>{new Date(w.week).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}</td>
                <td className="num">{w.requests}</td><td className="num">{w.priced}</td><td className="num">{w.chosen || ""}</td><td className="num">{w.clicks || ""}</td></tr>
            ))}</tbody>
          </table></div>

          <h3>{t("tsByRoute")}</h3>
          <div className="st-wrap"><table className="drv-table st-table">
            <thead><tr><th>{t("tsRoute")}</th><th className="num">{t("tsRequests")}</th><th className="num">{t("tsPriced")}</th><th className="num">{t("tsChosen")}</th><th className="num">{t("tsAvg")}</th></tr></thead>
            <tbody>{s.routes.map((r) => (
              <tr key={r.from + r.to}><td>{r.from} → {r.to}</td><td className="num">{r.requests}</td><td className="num">{r.priced || ""}</td><td className="num">{r.chosen || ""}</td><td className="num">{r.avg_price ? som(r.avg_price) : ""}</td></tr>
            ))}</tbody>
          </table></div>

          <h3>{t("tsByDriver")}</h3>
          <div className="st-wrap"><table className="drv-table st-table">
            <thead><tr><th>{t("tsDriver")}</th><th className="num">{t("tsOffers")}</th><th className="num">{t("tsChosen")}</th><th className="num" title={t("tsWaHint")}>{t("tsWaCol")}</th><th className="num" title={t("tsWaDirectHint")}>{t("tsWaDirectCol")}</th><th className="num">{t("tsAvg")}</th></tr></thead>
            <tbody>{s.drivers.map((d, i) => (
              <tr key={i}><td>{d.name}{d.pro && <> <span className="tag pro">✓ PRO</span></>}</td><td className="num">{d.offers || ""}</td><td className="num">{d.won || ""}</td><td className="num">{d.clicks || ""}</td><td className="num">{d.direct || ""}</td><td className="num">{d.avg_price ? som(d.avg_price) : ""}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      )}
    </section>
  );
}
