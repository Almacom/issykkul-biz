"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { TG_BOT, placeLabel } from "@/lib/transfers";
import { waNumber } from "@/lib/phone";
import { driverFreeNow } from "@/lib/data";

interface Offer { id: number; price: number; note: string | null; created_at: string; listings: { name: string; slug: string; whatsapp: string | null } | null }
interface Request {
  id: number; code: string; token: string; from_place: string; to_place: string; trip_date: string; trip_time: string | null;
  passengers: number; note: string | null; name: string; whatsapp: string; email: string | null; status: "open" | "chosen" | "completed" | "cancelled" | "expired";
  chosen_offer: number | null; created_at: string; transfer_offers: Offer[];
}

const PER_PAGE = 20;
const wa = (n: string) => `https://wa.me/${waNumber(n)}`;

/** Admin: every transfer request (tourist, route, date) with the drivers' prices; open requests can be cancelled. */
export function TransfersAdmin({ isSuper = false }: { isSuper?: boolean }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const [status, setStatus] = useState<"" | Request["status"]>("");
  const [page, setPage] = useState(0);
  // default: waiting for prices → chosen → completed → cancelled, nearest trip first; or by trip date first
  const [sort, setSort] = useState<"status" | "date">("status");
  const [rows, setRows] = useState<Request[] | null>(null);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    let q = supabase().from("transfer_requests")
      .select("*, transfer_offers(id, price, note, created_at, listings(name, slug, whatsapp))", { count: "exact" })
      .order(sort === "status" ? "status_rank" : "trip_date")
      .order(sort === "status" ? "trip_date" : "status_rank")
      .order("created_at", { ascending: false }).range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
    if (status) q = q.eq("status", status);
    const { data, count } = await q;
    setRows((data as Request[]) ?? []);
    setTotal(count ?? 0);
  }, [page, status, sort]);
  useEffect(() => { load(); }, [load]);

  async function cancel(r: Request) {
    if (!confirm(t("trCancelConfirm", { code: r.code }))) return;
    const { error } = await supabase().from("transfer_requests").update({ status: "cancelled" }).eq("id", r.id);
    if (error) alert(error.message); else load();
  }

  /** Superadmin: set any status; "chosen" needs one of the request's offers (the driver gets the usual Telegram alert). */
  async function setStatus2(r: Request, st: Request["status"], offer: number | null) {
    if ((st === "chosen" || st === "completed") && !offer) { alert(t("trNeedOffer")); return; }
    const { error } = await supabase().from("transfer_requests")
      .update({ status: st, chosen_offer: st === "chosen" || st === "completed" ? offer : st === "open" ? null : r.chosen_offer }).eq("id", r.id);
    if (error) alert(error.message); else load();
  }

  // admin's own Telegram: new requests come to the bot with the tourist's WhatsApp (tg_on_new_request)
  const [tgOn, setTgOn] = useState<boolean | null>(null);
  useEffect(() => {
    (async () => {
      const sb = supabase();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return;
      const { data } = await sb.from("profiles").select("tg_chat_id").eq("id", u.user.id).maybeSingle();
      setTgOn(!!data?.tg_chat_id);
    })();
  }, []);
  async function connectTelegram() {
    const { data } = await supabase().rpc("tg_link_driver_start");
    if (data) window.open(`https://t.me/${TG_BOT}?start=d${data}`, "_blank");
  }

  const [waFor, setWaFor] = useState<number | null>(null);
  const [waLinks, setWaLinks] = useState<WaLink[] | null>(null);
  const [waSent, setWaSent] = useState<string[]>([]);
  async function toggleWa(id: number) {
    if (waFor === id) { setWaFor(null); return; }
    setWaFor(id); setWaLinks(null);
    const { data, error } = await supabase().rpc("admin_wa_links", { p_request: id });
    if (error) alert(error.message);
    setWaLinks((data as WaLink[]) ?? []);
  }

  /** WhatsApp to the tourist (RU + EN): choose a driver in advance on the request page. */
  const remindLink = (r: Request) => {
    const vals = {
      name: r.name, code: r.code, n: r.transfer_offers.length,
      route: `${placeLabel(r.from_place, "ru")} → ${placeLabel(r.to_place, "ru")}`,
      date: new Date(r.trip_date + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long" }) + (r.trip_time ? `, ${r.trip_time}` : ""),
      link: `https://www.issykkul.biz/transfers/trip?t=${r.token}`,
    };
    return `${wa(r.whatsapp)}?text=${encodeURIComponent(t(r.transfer_offers.length ? "trRemindMsg" : "trRemindMsgNoPrices", vals))}`;
  };

  /** One message for the drivers' WhatsApp group: no tourist details; wa.me without a number opens the chat picker. */
  const groupLink = (r: Request) => {
    const site = "https://www.issykkul.biz";
    const text = t("waGroupMsg", {
      code: r.code, n: r.passengers,
      route: `${placeLabel(r.from_place, "ru")} → ${placeLabel(r.to_place, "ru")}`,
      date: new Date(r.trip_date + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long" }) + (r.trip_time ? `, ${r.trip_time}` : ""),
      cabinet: `${site}/cabinet#requests`, join: `${site}/become-driver`,
      free: driverFreeNow() ? t("waGroupFree") : "",
    });
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  return (
    <section className="acc-sec">
      {tgOn !== null && (
        <div className="tg-row">
          {tgOn
            ? <span className="tag st-published">✓ {t("tgAdminOn")}</span>
            : <button className="btn sm tg" onClick={connectTelegram}>{t("tgAdminConnect")}</button>}
          <span className="muted small">{t("tgAdminHint")}</span>
        </div>
      )}
      <div className="sub-nav">
        {(["", "open", "chosen", "completed", "cancelled", "expired"] as const).map((s) => (
          <a key={s || "all"} href="#transfers" className={status === s ? "on" : ""} onClick={(e) => { e.preventDefault(); setStatus(s); setPage(0); }}>
            {s ? t(`trStatus.${s}`) : t("trAll")}
          </a>
        ))}
      </div>
      <div className="acc-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="acc-actions" style={{ alignItems: "center" }}>
          <span className="muted small">{rows ? t("foundN", { n: total }) : "…"}</span>
          <select className="cur-switch" value={sort} onChange={(e) => { setSort(e.target.value as "status" | "date"); setPage(0); }} aria-label={t("trSort")}>
            <option value="status">{t("trSortStatus")}</option>
            <option value="date">{t("trSortDate")}</option>
          </select>
        </span>
        {pages > 1 && (
          <span className="acc-actions" style={{ alignItems: "center" }}>
            <button className="btn sm ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>←</button>
            <span className="muted small">{t("pageOf", { n: page + 1, of: pages })}</span>
            <button className="btn sm ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>→</button>
          </span>
        )}
      </div>
      {rows?.length === 0 && <p className="muted">{t("empty")}</p>}
      {rows?.map((r) => (
        <div key={r.id} className="acc-card">
          <div className="acc-card-head">
            <div>
              <h3 style={{ margin: 0 }}>{placeLabel(r.from_place, locale)} → {placeLabel(r.to_place, locale)}</h3>
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                #{r.code} · {new Date(r.trip_date + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}
                {r.trip_time ? `, ${r.trip_time}` : ""} · {t("trPassengers", { n: r.passengers })}
                {" · "}{t("trCreated")} {new Date(r.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </p>
            </div>
            <span className={`tag st-${r.status === "open" ? "pending" : r.status === "chosen" || r.status === "completed" ? "published" : "hidden"}`}>{r.status === "open" && r.transfer_offers.length ? t("trStatusPriced", { n: r.transfer_offers.length }) : t(`trStatus.${r.status}`)}</span>
          </div>
          <p style={{ margin: "8px 0" }}>
            <b>{r.name}</b> · <a href={wa(r.whatsapp)} target="_blank" rel="noopener">WhatsApp {r.whatsapp}</a>
            {r.email ? <> · <a href={`mailto:${r.email}`}>{r.email}</a></> : null}
          </p>
          {r.note && <p className="acc-quote">{r.note}</p>}
          {r.transfer_offers.length > 0 ? (
            <ul className="tr-admin-offers">
              {[...r.transfer_offers].sort((a, b) => a.price - b.price).map((o) => (
                <li key={o.id} className={o.id === r.chosen_offer ? "chosen" : ""}>
                  <b>{o.price.toLocaleString("ru-RU")} сом</b> — {o.listings?.name ?? "?"}
                  {o.listings?.whatsapp && <> · <a href={wa(o.listings.whatsapp)} target="_blank" rel="noopener">WhatsApp</a></>}
                  {o.note ? <span className="muted"> · {o.note}</span> : null}
                  {o.id === r.chosen_offer && <span className="tag st-published"> {t("trChosen")}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="muted small">{t("trNoOffers")}</p>}
          <div className="acc-actions">
            <a className="btn sm ghost" href={`/transfers/trip?t=${r.token}`} target="_blank" rel="noopener">{t("trOpen")}</a>
            {r.status === "open" && <button className="btn sm ghost" onClick={() => cancel(r)}>{t("trCancel")}</button>}
            {r.status === "open" && <button className="btn sm wa" onClick={() => toggleWa(r.id)}>📲 {t("waDrivers")}</button>}
            {r.status === "open" && <a className="btn sm wa" href={groupLink(r)} target="_blank" rel="noopener">👥 {t("waGroup")}</a>}
            {r.status === "open" && <a className="btn sm wa" href={remindLink(r)} target="_blank" rel="noopener">{t("trRemindBtn")}</a>}
          </div>
          {waFor === r.id && (
            <div className="wa-list">
              <p className="muted small" style={{ margin: 0 }}>{t("waDriversHint")}</p>
              {waLinks === null && <p className="muted small">…</p>}
              {waLinks?.length === 0 && <p className="muted small">{t("waNone")}</p>}
              {waLinks?.map((d) => (
                <a key={d.url} className={`wa-item${waSent.includes(d.url) ? " sent" : ""}`} href={d.url} target="_blank" rel="noopener"
                  onClick={() => setWaSent((x) => [...x, d.url])}>
                  <b>{d.name}</b> <span className="muted small">{d.phone}</span>
                  {d.offered ? <span className="tag st-published">{t("waOffered")}</span> : d.tg ? <span className="tag">Telegram ✓</span> : !d.registered ? <span className="tag st-pending">{t("waNotSigned")}</span> : null}
                  {waSent.includes(d.url) && <span className="small"> ✓</span>}
                </a>
              ))}
            </div>
          )}
          {isSuper && <StatusEditor r={r} onSave={(st, offer) => setStatus2(r, st, offer)} />}
        </div>
      ))}
    </section>
  );
}

type WaLink = { name: string; phone: string; url: string; tg: boolean; registered: boolean; offered: boolean };

function StatusEditor({ r, onSave }: { r: Request; onSave: (st: Request["status"], offer: number | null) => void }) {
  const t = useTranslations("account");
  const [st, setSt] = useState(r.status);
  const [offer, setOffer] = useState<number | null>(r.chosen_offer ?? r.transfer_offers[0]?.id ?? null);
  useEffect(() => { setSt(r.status); setOffer(r.chosen_offer ?? r.transfer_offers[0]?.id ?? null); }, [r]);
  const needsOffer = st === "chosen" || st === "completed";
  const changed = st !== r.status || (needsOffer && offer !== r.chosen_offer);
  return (
    <div className="tr-status-edit">
      <label className="small muted">{t("trSetStatus")}{" "}
        <select value={st} onChange={(e) => setSt(e.target.value as Request["status"])}>
          {(["open", "chosen", "completed", "cancelled", "expired"] as const).map((x) => <option key={x} value={x}>{t(`trStatus.${x}`)}</option>)}
        </select>
      </label>
      {needsOffer && (
        r.transfer_offers.length ? (
          <label className="small muted">{t("trSetOffer")}{" "}
            <select value={offer ?? ""} onChange={(e) => setOffer(Number(e.target.value))}>
              {[...r.transfer_offers].sort((a, b) => a.price - b.price).map((o) => (
                <option key={o.id} value={o.id}>{o.listings?.name ?? "?"} — {o.price.toLocaleString("ru-RU")} сом</option>
              ))}
            </select>
          </label>
        ) : <span className="small acc-error">{t("trNeedOffer")}</span>
      )}
      <button className="btn sm" disabled={!changed || (needsOffer && !offer)} onClick={() => onSave(st, needsOffer ? offer : null)}>{t("trSave")}</button>
    </div>
  );
}
