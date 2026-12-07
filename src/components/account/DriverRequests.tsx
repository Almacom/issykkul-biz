"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase, type Listing } from "@/lib/supabase";
import { TG_BOT, placeLabel } from "@/lib/transfers";
import { driverFreeLabel, driverFreeNow } from "@/lib/data";
import { StarPicker, Stars } from "../Stars";
import { ReportForm } from "../ReportForm";
import { waNumber } from "@/lib/phone";

type Rating = { avg: number | null; n: number };
type Given = { rating: number; text: string | null } | null;

interface OpenRequest {
  id: number; code: string; from: string; to: string; date: string; time: string | null; passengers: number;
  note: string | null; offers: number; best: number | null; my_price: number | null; tourist_rating?: Rating | null; no_shows?: number;
}
interface MyOffer {
  id: number; price: number; code: string; from: string; to: string; date: string; time: string | null; passengers: number;
  status: Status; name: string | null; whatsapp: string | null; note: string | null; offers: number; best: number | null;
  request_id: number; can_complete?: boolean; tourist_rating?: Rating | null; my_rating?: Given; their_rating?: Given;
  my_report?: string | null; no_shows?: number | null;
}
type Status = "waiting" | "won" | "completed" | "lost" | "cancelled" | "expired";
const STATUSES: Status[] = ["waiting", "won", "completed", "lost", "cancelled", "expired"];
const TAG: Record<Status, string> = { waiting: "st-pending", won: "st-published", completed: "st-published", lost: "st-hidden", cancelled: "st-hidden", expired: "st-hidden" };

const fmt = (n: number) => n.toLocaleString("ru-RU");
const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short", weekday: "short" });

/** Driver dashboard: open transfer requests (send a price — paid "driver" plan required, free until DRIVER_FREE_UNTIL) and own offers. */
export function DriverRequests({ listing, tgOn }: { listing: Listing; tgOn: boolean }) {
  const t = useTranslations("tr");
  const ts = useTranslations("trust");
  const today = new Date().toISOString().slice(0, 10);
  const locale = useLocale();
  const pl = (x: string) => placeLabel(x, locale);
  const [tab, setTab] = useState<"new" | "mine">("new");
  const [filter, setFilter] = useState<Status | "">("");
  const [open, setOpen] = useState<OpenRequest[]>([]);
  const [mine, setMine] = useState<MyOffer[]>([]);
  const [stats, setStats] = useState<{ completed: number; super: boolean; rating: Rating } | null>(null);
  const [price, setPrice] = useState<Record<number, string>>({});
  const [note, setNote] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<Record<number, string>>({});
  const free = driverFreeNow();
  const active = listing.status === "published" && (free || (listing.plan === "driver" && (!listing.plan_until || listing.plan_until >= new Date().toISOString().slice(0, 10))));

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: o }, { data: m }, { data: st }] = await Promise.all([sb.rpc("driver_open_requests"), sb.rpc("driver_my_offers"), sb.rpc("my_driver_stats")]);
    setStats(st as typeof stats);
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
    setMsg({ ...msg, [r.id]: error ? (error.message.includes("plan_required") ? t("planRequired") : error.message.includes("closed") ? t("closed") : error.message.includes("new_driver_limit") ? ts("newDriverLimit") : error.message.includes("blocked") ? ts("blockedDriver") : error.message) : t("sent") });
    if (!error) load();
  }

  return (
    <section className="acc-sec" id="requests" style={{ scrollMarginTop: 90 }}>
      <h2>{t("driverTitle")}</h2>
      {stats && (
        <div className="drv-stats">
          <span className="stat"><b>{stats.completed}</b><span className="muted small">{t("statCompleted")}</span></span>
          <span className="stat"><b>{stats.rating?.avg ? `★ ${String(stats.rating.avg).replace(".", ",")}` : "—"}</b><span className="muted small">{t("statRating", { n: stats.rating?.n ?? 0 })}</span></span>
          {stats.super
            ? <span className="tag super">🏅 {t("superDriver")} · {t("superDiscount")}</span>
            : <span className="muted small">{t("superHowTo", { left: Math.max(0, 10 - stats.completed) })}</span>}
        </div>
      )}
      <div className="tg-row">
        {tgOn
          ? <span className="tag st-published">✓ {t("tgOn")}</span>
          : <button className="btn sm tg" onClick={connectTelegram}>{t("tgConnectDriver")}</button>}
        <span className="muted small">{t("tgDriverHint")}</span>
      </div>
      {free && listing.status === "published" && <div className="notice">{t("driverFree", { date: driverFreeLabel(locale) })}</div>}
      {!active && (
        <div className="notice">
          {listing.status !== "published" ? t("driverPending") : t("driverNoPlan")} <Link href="/become-driver#plan">{t("driversPlan")}</Link>
        </div>
      )}
      <div className="sub-nav">
        <a href="#requests" className={tab === "new" ? "on" : ""} onClick={(e) => { e.preventDefault(); setTab("new"); }}>{t("tabNew")} ({open.filter((r) => !r.my_price).length})</a>
        <a href="#requests" className={tab === "mine" ? "on" : ""} onClick={(e) => { e.preventDefault(); setTab("mine"); }}>{t("myOffers")} ({mine.length})</a>
      </div>

      {tab === "new" && <>
      <p className="muted small" style={{ margin: 0 }}>{t("placesHint")}</p>
      {open.length === 0 && <p className="muted">{t("noRequests")}</p>}
      {open.map((r) => (
        <div key={r.id} className="acc-card">
          <div className="acc-card-head">
            <div>
              <h3>{pl(r.from)} → {pl(r.to)}</h3>
              <p className="muted">{day(r.date)}{r.time ? `, ${r.time}` : ""} · {t("paxN", { n: r.passengers })} · {r.code}</p>
              {r.note && <p className="acc-quote">{r.note}</p>}
              {r.no_shows ? <p className="acc-error small" style={{ margin: "4px 0" }}>⚠️ {ts("noShowsWarn", { n: r.no_shows })}</p> : null}
              <p className="small" style={{ margin: "4px 0" }}>{t("touristRating")}: {r.tourist_rating?.n ? <Stars value={r.tourist_rating.avg} n={r.tourist_rating.n} /> : <span className="muted">{t("touristNew")}</span>}</p>
              <p className="muted small">{t("offersSoFar", { n: r.offers })}{r.best ? ` · ${t("bestSoFar", { price: fmt(r.best) })}` : ""}</p>
            </div>
            {r.my_price ? <span className="tag st-pending">{t("offer.waiting")}</span> : <span className="tag st-published">{t("isNew")}</span>}
          </div>
          <div className="acc-inline" style={{ maxWidth: 640 }}>
            <input inputMode="numeric" placeholder={r.my_price ? String(r.my_price) : t("yourPrice")} value={price[r.id] ?? ""} onChange={(e) => setPrice({ ...price, [r.id]: e.target.value })} disabled={!active} />
            <input placeholder={t("offerNote")} value={note[r.id] ?? ""} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} disabled={!active} maxLength={300} />
            <button className="btn sm" onClick={() => send(r)} disabled={!active}>{r.my_price ? t("updatePrice") : t("sendPrice")}</button>
          </div>
          {r.my_price ? <p className="muted small" style={{ margin: 0 }}>{t("yourCurrent", { price: fmt(r.my_price) })}{r.best && r.my_price <= r.best ? ` · ${t("youAreBest")}` : ""}</p> : null}
          {msg[r.id] && <p className="muted small" style={{ margin: 0 }}>{msg[r.id]}</p>}
        </div>
      ))}
      </>}

      {tab === "mine" && <>
        <div className="sub-nav">
          <a href="#requests" className={filter === "" ? "on" : ""} onClick={(e) => { e.preventDefault(); setFilter(""); }}>{t("allStatuses")} ({mine.length})</a>
          {STATUSES.map((st) => {
            const n = mine.filter((o) => o.status === st).length;
            return n ? <a key={st} href="#requests" className={filter === st ? "on" : ""} onClick={(e) => { e.preventDefault(); setFilter(st); }}>{t(`offer.${st}`)} ({n})</a> : null;
          })}
        </div>
        {mine.length === 0 && <p className="muted">{t("noOffersYet")}</p>}
        {mine.filter((o) => !filter || o.status === filter).map((o) => (
          <div key={o.id} className={`acc-card offer-${o.status}`}>
            <div className="acc-card-head">
              <div>
                <h3>{pl(o.from)} → {pl(o.to)}</h3>
                <p className="muted">{day(o.date)}{o.time ? `, ${o.time}` : ""} · {t("paxN", { n: o.passengers })} · {o.code}</p>
                <p style={{ margin: "4px 0 0" }}>{t("yourOffer")}: <b>{fmt(o.price)} сом</b>
                  {o.status === "waiting" && <span className="muted small"> · {t("offersSoFar", { n: o.offers })}{o.best ? ` · ${o.price <= o.best ? t("youAreBest") : t("bestSoFar", { price: fmt(o.best) })}` : ""}</span>}
                </p>
              </div>
              <span className={`tag ${TAG[o.status]}`}>{t(`offer.${o.status}`)}</span>
            </div>
            {(o.status === "won" || o.status === "completed") && o.whatsapp && (
              <div className="notice" style={{ marginTop: 8 }}>
                <b>{t("wonContact")}</b> {o.name} · <a href={`https://wa.me/${waNumber(o.whatsapp)}`} target="_blank" rel="noopener">WhatsApp {o.whatsapp}</a>
                {o.tourist_rating?.n ? <> · <Stars value={o.tourist_rating.avg} n={o.tourist_rating.n} /></> : null}
                {o.note && <div className="muted small">{o.note}</div>}
                {o.no_shows ? <div className="acc-error small">⚠️ {ts("noShowsWarn", { n: o.no_shows })}</div> : null}
                <div className="small" style={{ marginTop: 6 }}>🛡 {ts("driverSafety")}</div>
                <div className="muted small disclaimer">{t("disclaimerDriver")}</div>
              </div>
            )}
            {(o.status === "won" || o.status === "completed") && (
              <div style={{ marginTop: 6 }}>
                <ReportForm title={o.date <= today ? ts("noShowTourist") : ts("reportTourist")} current={o.my_report}
                  initialReason={o.date <= today ? "no_show" : "cancelled"}
                  reasons={(o.date <= today ? ["no_show", "cancelled", "rude", "other"] : ["cancelled", "rude", "other"]).map((v) => ({ value: v, label: ts(v === "no_show" ? "r.no_show_tourist" : `r.${v}`) }))}
                  send={async (reason, text) => {
                    const { error } = await supabase().rpc("report_tourist", { p_request: o.request_id, p_reason: reason, p_text: text });
                    if (error) return error.message.includes("too_early") ? ts("tooEarly") : t("errSend");
                    load(); return null;
                  }} />
              </div>
            )}
            {o.status === "won" && !o.can_complete && <p className="muted small" style={{ margin: "6px 0 0" }}>{t("completeLater")}</p>}
            {(o.can_complete || o.status === "completed") && <CompleteTrip o={o} onDone={load} />}
          </div>
        ))}
      </>}
    </section>
  );
}

/** The chosen driver closes the trip (from its date on) and rates the tourist; the rating can be changed later. */
function CompleteTrip({ o, onDone }: { o: MyOffer; onDone: () => void }) {
  const t = useTranslations("tr");
  const done = o.status === "completed";
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(o.my_rating?.rating ?? 0);
  const [text, setText] = useState(o.my_rating?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (done && !rating) { setErr(t("pickStars")); return; }
    setBusy(true); setErr("");
    const { error } = await supabase().rpc("complete_transfer", { p_request: o.request_id, p_rating: rating || null, p_text: text });
    setBusy(false);
    if (error) { setErr(error.message.includes("too_early") ? t("completeLater") : t("errSend")); return; }
    setOpen(false); onDone();
  }
  return (
    <div className="complete-box">
      {done && (
        <p className="small" style={{ margin: "0 0 6px" }}>
          ✅ {t("completedNote")}
          {o.their_rating && <> · {t("touristRatedYou")}: <span className="stars-sm">{"★".repeat(o.their_rating.rating)}</span>{o.their_rating.text ? ` «${o.their_rating.text}»` : ""}</>}
        </p>
      )}
      {done && o.my_rating && !open && (
        <p className="small" style={{ margin: 0 }}>{t("youRatedTourist")}: <span className="stars-sm">{"★".repeat(o.my_rating.rating)}</span>{o.my_rating.text ? ` «${o.my_rating.text}»` : ""}{" "}
          <button type="button" className="linkbtn" onClick={() => setOpen(true)}>{t("rateChange")}</button></p>
      )}
      {!open && !(done && o.my_rating) && (
        <button className="btn sm" onClick={() => setOpen(true)}>{done ? t("rateTourist") : t("completeBtn")}</button>
      )}
      {open && (
        <form onSubmit={send} className="acc-form" style={{ marginTop: 6 }}>
          <span className="rf-label">{t("rateTouristQ", { name: o.name ?? "" })}</span>
          <StarPicker value={rating} onChange={setRating} />
          <label>{t("rateText")}<textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("rateTouristPh")} /></label>
          {!done && <span className="muted small">{t("completeHint")}</span>}
          {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
          <div className="acc-actions">
            <button className="btn sm" disabled={busy}>{busy ? "…" : done ? t("rateSend") : t("completeConfirm")}</button>
            <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>{t("cancelBtn")}</button>
          </div>
        </form>
      )}
    </div>
  );
}
