"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { isAgencyNumber } from "@/lib/listings";
import { waNumber } from "@/lib/phone";

type OStatus = "todo" | "sent" | "agreed" | "refused" | "remove";
const OSTATUS: OStatus[] = ["todo", "sent", "agreed", "refused", "remove"];
const TAG: Record<OStatus, string> = { todo: "st-pending", sent: "st-pending", agreed: "st-published", refused: "st-hidden", remove: "st-hidden" };

interface Row {
  id: number; slug: string; name: string; village: string | null; status: string; plan: string; plan_until: string | null;
  owner: string | null; owner_phone: string | null; whatsapp: string | null; phone: string | null;
  wa: number; tg: number; ph: number; inq: number;
  o_contact: string | null; o_status: OStatus; o_note: string | null; o_at: string | null;
}

const LAUNCH = "2026-12-02"; // the new site went live
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 864e5));

/**
 * Admin → «Статистика»: demand per stay for a period (contact clicks, availability questions) and the outreach
 * list for offering plans to hosts: host contact, status, note, a ready WhatsApp message with the stay's numbers.
 */
export function ListingStats({ uid }: { uid: string }) {
  const t = useTranslations("account");
  const tp = useTranslations("pricing.plans");
  const [from, setFrom] = useState(LAUNCH);
  const [to, setTo] = useState(iso(new Date()));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"" | OStatus | "owned" | "free">("");
  const [edit, setEdit] = useState<number | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase().rpc("admin_listing_stats", { p_from: from, p_to: to });
    if (error) alert(error.message);
    setRows((data as Row[]) ?? []);
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) =>
      (!s || [r.name, r.village, r.o_contact, r.owner].some((x) => x?.toLowerCase().includes(s)))
      && (!only || (only === "owned" ? !!r.owner : only === "free" ? !r.owner : r.o_status === only)));
  }, [rows, q, only]);
  const sum = (k: "wa" | "tg" | "ph" | "inq") => shown.reduce((n, r) => n + r[k], 0);
  const days = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 864e5) + 1);

  async function save(r: Row, patch: Partial<Pick<Row, "o_contact" | "o_status" | "o_note">>) {
    const next = { ...r, ...patch };
    const { error } = await supabase().from("host_outreach").upsert({
      listing_id: r.id, contact: next.o_contact || null, status: next.o_status, note: next.o_note || null,
      updated_at: new Date().toISOString(), updated_by: uid,
    });
    if (error) { alert(error.message); return false; }
    setRows((xs) => (xs ?? []).map((x) => (x.id === r.id ? { ...next, o_at: new Date().toISOString() } : x)));
    return true;
  }

  // the host's number for the message: outreach contact, else the owner's, else a non-agency number on the listing
  const hostNumber = (r: Row) => [r.o_contact, r.owner_phone, r.whatsapp, r.phone].find((n) => n && /\d{7,}/.test(n.replace(/\D/g, "")) && !isAgencyNumber(n)) ?? "";
  const message = (r: Row) => t("outMsg", { name: r.name, n: r.wa + r.tg + r.ph + r.inq, days });

  function csv() {
    const head = ["name", "village", "plan", "owner", "whatsapp_clicks", "telegram_clicks", "phone_clicks", "questions", "host_contact", "status", "note", "url"];
    const lines = shown.map((r) => [r.name, r.village ?? "", r.plan, r.owner ?? "", r.wa, r.tg, r.ph, r.inq, r.o_contact ?? "", r.o_status, r.o_note ?? "", `https://www.issykkul.biz/stays/${r.slug}`]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const blob = new Blob(["﻿" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `issykkul-stats-${from}-${to}.csv`; a.click();
  }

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
      <div className="acc-inline" style={{ flexWrap: "wrap" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("stSearch")} />
        <select className="f-search" style={{ maxWidth: 240 }} value={only} onChange={(e) => setOnly(e.target.value as typeof only)}>
          <option value="">{t("stAll")}</option>
          <option value="free">{t("stNoOwner")}</option>
          <option value="owned">{t("stOwned")}</option>
          {OSTATUS.map((s) => <option key={s} value={s}>{t(`out.${s}`)}</option>)}
        </select>
        <button className="btn sm ghost" onClick={csv} disabled={!shown.length}>{t("stCsv")}</button>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        {rows ? t("stTotals", { n: shown.length, wa: sum("wa"), tg: sum("tg"), ph: sum("ph"), inq: sum("inq"), days }) : "…"}
      </p>
      <div className="st-wrap">
        <table className="drv-table st-table">
          <thead><tr>
            <th>{t("stStay")}</th><th title="WhatsApp">WA</th><th title="Telegram">TG</th><th title={t("drvPhone")}>☎</th><th>{t("stQuestions")}</th>
            <th>{t("stHost")}</th><th>{t("stOutreach")}</th><th />
          </tr></thead>
          <tbody>
            {shown.map((r) => {
              const num = hostNumber(r);
              return (
                <tr key={r.id} className={r.status !== "published" ? "st-off" : ""}>
                  <td>
                    <Link href={`/stays/${r.slug}`} target="_blank"><b>{r.name}</b></Link>
                    <div className="muted small">{[r.village, tp(`${r.plan}.name`), r.plan_until && t("until", { date: new Date(r.plan_until).toLocaleDateString("ru-RU") }), r.status !== "published" && t(`status.${r.status}`)].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="num">{r.wa || ""}</td><td className="num">{r.tg || ""}</td><td className="num">{r.ph || ""}</td><td className="num">{r.inq || ""}</td>
                  <td className="small">{r.owner ? <>✓ {r.owner}</> : <span className="muted">{t("stNoOwnerShort")}</span>}{num && <div>{num}</div>}</td>
                  <td className="small">
                    <span className={`tag ${TAG[r.o_status]}`}>{t(`out.${r.o_status}`)}</span>
                    {r.o_note && <div className="muted">{r.o_note}</div>}
                  </td>
                  <td className="st-act">
                    {num && <a className="btn sm wa" href={`https://wa.me/${waNumber(num)}?text=${encodeURIComponent(message(r))}`} target="_blank" rel="noopener"
                      onClick={() => { if (r.o_status === "todo") save(r, { o_status: "sent" }); }}>{t("stWrite")}</a>}
                    <button className="btn sm ghost" onClick={() => setEdit(edit === r.id ? null : r.id)}>{edit === r.id ? t("close") : t("edit")}</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {edit != null && (() => {
        const r = (rows ?? []).find((x) => x.id === edit);
        return r ? <OutreachEditor key={r.id} r={r} message={message(r)} onSave={async (p) => { if (await save(r, p)) setEdit(null); }} onClose={() => setEdit(null)} /> : null;
      })()}
      <p className="muted small">{t("stHint")}</p>
    </section>
  );
}

function OutreachEditor({ r, message, onSave, onClose }: {
  r: Row; message: string; onSave: (p: Partial<Pick<Row, "o_contact" | "o_status" | "o_note">>) => void; onClose: () => void;
}) {
  const t = useTranslations("account");
  const [f, setF] = useState({ o_contact: r.o_contact ?? "", o_status: r.o_status, o_note: r.o_note ?? "" });
  const [copied, setCopied] = useState(false);
  return (
    <div className="cd-back" onClick={onClose} role="presentation">
      <form className="cd acc-form" style={{ padding: 20 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
        <h2 style={{ margin: 0 }}>{r.name}</h2>
        <label>{t("stContact")}<input value={f.o_contact} maxLength={120} onChange={(e) => setF({ ...f, o_contact: e.target.value })} placeholder="+996 555 123 456" /></label>
        <label>{t("stOutreach")}
          <select value={f.o_status} onChange={(e) => setF({ ...f, o_status: e.target.value as OStatus })}>
            {OSTATUS.map((s) => <option key={s} value={s}>{t(`out.${s}`)}</option>)}
          </select>
        </label>
        <label>{t("stNote")}<textarea rows={3} maxLength={1000} value={f.o_note} onChange={(e) => setF({ ...f, o_note: e.target.value })} /></label>
        <label>{t("stMessage")}<textarea rows={9} readOnly value={message} /></label>
        <div className="acc-actions">
          <button className="btn sm">{t("save")}</button>
          <button type="button" className="btn sm ghost" onClick={async () => { await navigator.clipboard.writeText(message).catch(() => {}); setCopied(true); }}>{copied ? "✓" : t("stCopy")}</button>
          <button type="button" className="btn sm ghost" onClick={onClose}>{t("cancel")}</button>
        </div>
      </form>
    </div>
  );
}
