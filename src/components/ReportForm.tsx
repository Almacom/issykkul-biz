"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

/** «Пожаловаться»: a reason and optional details; the complaint goes to the admins (Telegram + e-mail). */
export function ReportForm({ title, reasons, current, send, initialReason }: {
  title: string;
  reasons: { value: string; label: string }[];
  current: string | null | undefined;           // reason already sent
  send: (reason: string, text: string) => Promise<string | null>; // → error text or null
  initialReason?: string;
}) {
  const t = useTranslations("trust");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(initialReason ?? reasons[0]?.value ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const label = (v: string | null | undefined) => reasons.find((r) => r.value === v)?.label ?? v ?? "";

  if (done) return <p className="notice small" style={{ margin: 0 }}>{t("sent")}</p>;
  if (!open) return (
    <p className="small muted" style={{ margin: 0 }}>
      {current ? <>{t("already", { reason: label(current) })} </> : null}
      <button type="button" className="linkbtn" onClick={() => setOpen(true)}>{current ? t("change") : title}</button>
    </p>
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const m = await send(reason, text);
    setBusy(false);
    if (m) setErr(m); else setDone(true);
  }
  return (
    <form onSubmit={submit} className="acc-form report-form">
      <b>{title}</b>
      <label>{t("reason")}
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
      <label>{t("text")}<textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      <div className="acc-actions">
        <button className="btn sm" disabled={busy}>{busy ? "…" : t("send")}</button>
        <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>{t("cancel")}</button>
      </div>
    </form>
  );
}
