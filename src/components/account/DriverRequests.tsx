"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase, type Listing } from "@/lib/supabase";
import { TG_BOT } from "@/lib/transfers";

interface OpenRequest {
  id: number; code: string; from: string; to: string; date: string; time: string | null; passengers: number;
  note: string | null; offers: number; best: number | null; my_price: number | null;
}
interface MyOffer {
  id: number; price: number; code: string; from: string; to: string; date: string; time: string | null; passengers: number;
  status: "waiting" | "won" | "lost" | "cancelled"; name: string | null; whatsapp: string | null; note: string | null;
}

const fmt = (n: number) => n.toLocaleString("ru-RU");
const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short", weekday: "short" });

/** Driver dashboard: open transfer requests (send a price — paid "driver" plan required) and own offers. */
export function DriverRequests({ listing, tgOn }: { listing: Listing; tgOn: boolean }) {
  const t = useTranslations("tr");
  const [open, setOpen] = useState<OpenRequest[]>([]);
  const [mine, setMine] = useState<MyOffer[]>([]);
  const [price, setPrice] = useState<Record<number, string>>({});
  const [note, setNote] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<Record<number, string>>({});
  const active = listing.status === "published" && listing.plan === "driver" && (!listing.plan_until || listing.plan_until >= new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: o }, { data: m }] = await Promise.all([sb.rpc("driver_open_requests"), sb.rpc("driver_my_offers")]);
    setOpen((o as OpenRequest[]) ?? []);
    setMine((m as MyOffer[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function connectTelegram() {
    const { data } = await supabase().rpc("tg_link_driver_start");
    if (data) window.open(`https://t.me/${TG_BOT}?start=d${data}`, "_blank");
  }

  async function send(r: OpenRequest) {
    const p = parseInt((price[r.id] ?? "").replace(/\D/g, ""), 10);
    if (!p) return;
    const { error } = await supabase().rpc("make_transfer_offer", { p_request: r.id, p_price: p, p_note: note[r.id] ?? "" });
    setMsg({ ...msg, [r.id]: error ? (error.message.includes("plan_required") ? t("planRequired") : error.message.includes("closed") ? t("closed") : error.message) : t("sent") });
    if (!error) load();
  }

  return (
    <section className="acc-sec">
      <h2>{t("driverTitle")}</h2>
      <div className="tg-row">
        {tgOn
          ? <span className="tag st-published">✓ {t("tgOn")}</span>
          : <button className="btn sm tg" onClick={connectTelegram}>{t("tgConnectDriver")}</button>}
        <span className="muted small">{t("tgDriverHint")}</span>
      </div>
      {!active && (
        <div className="notice">
          {listing.status !== "published" ? t("driverPending") : t("driverNoPlan")} <Link href="/pricing">{t("driversPlan")}</Link>
        </div>
      )}
      {open.length === 0 && <p className="muted">{t("noRequests")}</p>}
      {open.map((r) => (
        <div key={r.id} className="acc-card">
          <div className="acc-card-head">
            <div>
              <h3>{r.from} → {r.to}</h3>
              <p className="muted">{day(r.date)}{r.time ? `, ${r.time}` : ""} · {t("paxN", { n: r.passengers })} · {r.code}</p>
              {r.note && <p className="acc-quote">{r.note}</p>}
              <p className="muted small">{t("offersSoFar", { n: r.offers })}{r.best ? ` · ${t("bestSoFar", { price: fmt(r.best) })}` : ""}</p>
            </div>
          </div>
          <div className="acc-inline" style={{ maxWidth: 640 }}>
            <input inputMode="numeric" placeholder={r.my_price ? String(r.my_price) : t("yourPrice")} value={price[r.id] ?? ""} onChange={(e) => setPrice({ ...price, [r.id]: e.target.value })} disabled={!active} />
            <input placeholder={t("offerNote")} value={note[r.id] ?? ""} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} disabled={!active} maxLength={300} />
            <button className="btn sm" onClick={() => send(r)} disabled={!active}>{r.my_price ? t("updatePrice") : t("sendPrice")}</button>
          </div>
          {r.my_price ? <p className="muted small" style={{ margin: 0 }}>{t("yourCurrent", { price: fmt(r.my_price) })}</p> : null}
          {msg[r.id] && <p className="muted small" style={{ margin: 0 }}>{msg[r.id]}</p>}
        </div>
      ))}

      {mine.length > 0 && (
        <>
          <h2 style={{ marginTop: 12 }}>{t("myOffers")}</h2>
          <ul className="acc-list">
            {mine.map((o) => (
              <li key={o.id}>
                <b>{o.from} → {o.to}</b> · {day(o.date)}{o.time ? `, ${o.time}` : ""} · {fmt(o.price)} сом ·{" "}
                <span className={`tag ${o.status === "won" ? "st-published" : o.status === "waiting" ? "st-pending" : "st-hidden"}`}>{t(`offer.${o.status}`)}</span>
                {o.status === "won" && o.whatsapp && (
                  <div style={{ marginTop: 6 }}>
                    {o.name} · <a href={`https://wa.me/${o.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener">WhatsApp {o.whatsapp}</a>
                    {o.note && <span className="muted"> · {o.note}</span>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
