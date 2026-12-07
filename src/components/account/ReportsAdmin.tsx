"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { waNumber } from "@/lib/phone";

interface Report {
  id: number; role: "tourist" | "driver"; reason: string; text: string | null; status: "new" | "resolved"; at: string;
  code: string; token: string; from: string; to: string; date: string;
  tourist: string; tourist_whatsapp: string | null; tourist_email: string | null; tourist_no_shows: number;
  driver: string | null; driver_whatsapp: string | null; driver_email: string | null; driver_listing: number | null; driver_status: string | null;
  driver_reports: number; driver_rating: { avg: number | null; n: number } | null;
}
interface Blocked { id: number; kind: "phone" | "email"; value: string; reason: string | null; at: string }

const wa = (n: string) => `https://wa.me/${waNumber(n)}`;

/** Admin → «Жалобы»: complaints tourist ⇄ driver, block a phone / e-mail, the block list. */
export function ReportsAdmin({ onChange }: { onChange: () => void }) {
  const t = useTranslations("account");
  const ts = useTranslations("trust");
  const [rows, setRows] = useState<Report[] | null>(null);
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const [add, setAdd] = useState({ kind: "phone", value: "", reason: "" });

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: r, error }, { data: b }] = await Promise.all([sb.rpc("admin_reports"), sb.rpc("admin_blocklist")]);
    if (error) alert(error.message);
    setRows((r as Report[]) ?? []);
    setBlocked((b as Blocked[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function call(fn: string, args: object) {
    const { error } = await supabase().rpc(fn, args);
    if (error) alert(error.message); else { load(); onChange(); }
  }
  async function block(kind: string, value: string | null, reason: string) {
    if (!value || !confirm(ts("blockConfirm", { value }))) return;
    await call("admin_block", { p_kind: kind, p_value: value, p_reason: reason });
  }
  async function republish(id: number) {
    const { error } = await supabase().from("listings").update({ status: "published" }).eq("id", id);
    if (error) alert(error.message); else load();
  }
  const reason = (r: Report) => ts(r.reason === "no_show" ? (r.role === "tourist" ? "r.no_show_driver" : "r.no_show_tourist") : `r.${r.reason}`);

  return (
    <section className="acc-sec">
      <p className="muted small" style={{ margin: 0 }}>{ts("adminHint")}</p>
      {rows?.length === 0 && <p className="muted">{t("empty")}</p>}
      {rows?.map((r) => (
        <div key={r.id} className={`acc-card${r.status === "resolved" ? " muted" : ""}`}>
          <div className="acc-card-head">
            <div>
              <h3 style={{ margin: 0 }}>{r.role === "tourist" ? ts("fromTourist") : ts("fromDriver")}: {reason(r)}</h3>
              <p className="muted small" style={{ margin: "4px 0" }}>
                <a href={`/transfers/trip?t=${r.token}`} target="_blank" rel="noopener">{r.code}</a> · {r.from} → {r.to} · {new Date(r.date + "T00:00:00").toLocaleDateString("ru-RU")} · {new Date(r.at).toLocaleString("ru-RU")}
              </p>
              {r.text && <p className="acc-quote">{r.text}</p>}
            </div>
            <span className={`tag ${r.status === "new" ? "st-pending" : "st-published"}`}>{r.status === "new" ? ts("stNew") : ts("stResolved")}</span>
          </div>
          <div className="small" style={{ display: "grid", gap: 4 }}>
            <div>
              <b>{ts("tourist")}:</b> {r.tourist}
              {r.tourist_whatsapp && <> · <a href={wa(r.tourist_whatsapp)} target="_blank" rel="noopener">WhatsApp {r.tourist_whatsapp}</a></>}
              {r.tourist_email && <> · {r.tourist_email}</>}
              {r.tourist_no_shows ? <span className="acc-error"> · {ts("noShowsN", { n: r.tourist_no_shows })}</span> : null}
              {" "}{r.tourist_whatsapp && <button className="linkbtn" onClick={() => block("phone", r.tourist_whatsapp, `${r.code}: ${reason(r)}`)}>{ts("blockPhone")}</button>}
            </div>
            {r.driver && (
              <div>
                <b>{ts("driver")}:</b> {r.driver}
                {r.driver_whatsapp && <> · <a href={wa(r.driver_whatsapp)} target="_blank" rel="noopener">WhatsApp {r.driver_whatsapp}</a></>}
                {r.driver_email && <> · {r.driver_email}</>}
                {" · "}{ts("driverReportsN", { n: r.driver_reports })}
                {r.driver_rating?.n ? ` · ★ ${String(r.driver_rating.avg).replace(".", ",")} (${r.driver_rating.n})` : ""}
                {r.driver_status === "hidden" && <span className="acc-error"> · {ts("driverHidden")}</span>}
                {" "}{r.driver_whatsapp && <button className="linkbtn" onClick={() => block("phone", r.driver_whatsapp, `${r.code}: ${reason(r)}`)}>{ts("blockPhone")}</button>}
                {r.driver_email && <> · <button className="linkbtn" onClick={() => block("email", r.driver_email, `${r.code}: ${reason(r)}`)}>{ts("blockEmail")}</button></>}
                {r.driver_status === "hidden" && r.driver_listing && <> · <button className="linkbtn" onClick={() => republish(r.driver_listing!)}>{ts("republish")}</button></>}
              </div>
            )}
          </div>
          <div className="acc-actions">
            <button className="btn sm ghost" onClick={() => call("admin_resolve_report", { p_id: r.id, p_resolved: r.status === "new" })}>
              {r.status === "new" ? ts("resolve") : ts("reopen")}
            </button>
          </div>
        </div>
      ))}

      <h2 style={{ marginTop: 24 }}>{ts("blocklist")} ({blocked.length})</h2>
      <form className="acc-inline" onSubmit={(e) => { e.preventDefault(); block(add.kind, add.value, add.reason).then(() => setAdd({ ...add, value: "", reason: "" })); }}>
        <select value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value })}>
          <option value="phone">{ts("kindPhone")}</option>
          <option value="email">E-mail</option>
        </select>
        <input value={add.value} onChange={(e) => setAdd({ ...add, value: e.target.value })} placeholder={add.kind === "phone" ? "+996 …" : "name@mail.com"} required />
        <input value={add.reason} onChange={(e) => setAdd({ ...add, reason: e.target.value })} placeholder={ts("blockReason")} />
        <button className="btn sm">{ts("blockAdd")}</button>
      </form>
      {blocked.map((b) => (
        <div key={b.id} className="acc-card" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
          <span className="small"><b>{b.kind === "phone" ? `+${b.value}` : b.value}</b>{b.reason ? ` · ${b.reason}` : ""} <span className="muted">· {new Date(b.at).toLocaleDateString("ru-RU")}</span></span>
          <button className="btn sm ghost" onClick={() => confirm(ts("unblockConfirm")) && call("admin_unblock", { p_id: b.id })}>{ts("unblock")}</button>
        </div>
      ))}
    </section>
  );
}
