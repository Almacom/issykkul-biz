"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";

/**
 * "Ask about free rooms" on a stay page: dates, guests and a WhatsApp go to public.create_inquiry() (0021_inquiries.sql).
 * The host sees it in the dashboard and gets an e-mail (info@ gets it while the stay has no host account). Folded under a button so the contact card stays short.
 */
export function InquiryForm({ slug, primary }: { slug: string; primary?: boolean }) {
  const t = useTranslations("inquiry");
  const today = new Date().toISOString().slice(0, 10);
  const [open, setOpen] = useState(!!primary); // Start plan: the form is the only way to reach the host
  const [f, setF] = useState({ name: "", whatsapp: "", from: "", to: "", guests: "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (f.website) { setState("done"); return; } // honeypot for bots
    setState("busy"); setErr("");
    const { error } = await supabase().rpc("create_inquiry", {
      p_slug: slug, p_name: f.name, p_whatsapp: f.whatsapp, p_from: f.from || null, p_to: f.to || null, p_guests: f.guests, p_message: f.message,
    });
    if (!error) { setState("done"); return; }
    setState("idle");
    const m = error.message;
    setErr(m.includes("bad_whatsapp") ? t("errWhatsapp") : m.includes("too_many") ? t("errTooMany") : m.includes("date") ? t("errDates") : t("errSend"));
  }

  if (state === "done") return <p className="notice" style={{ margin: 0 }}>{t("done")}</p>;
  if (!open) return <button type="button" className="btn ghost" style={{ width: "100%" }} onClick={() => setOpen(true)}>{t("open")}</button>;
  return (
    <form onSubmit={send} className="acc-form inq-form">
      <b>{t("title")}</b>
      <div className="acc-row">
        <label>{t("from")}<input type="date" min={today} value={f.from} onChange={set("from")} /></label>
        <label>{t("to")}<input type="date" min={f.from || today} value={f.to} onChange={set("to")} /></label>
      </div>
      <label>{t("guests")}<input maxLength={40} value={f.guests} onChange={set("guests")} placeholder={t("guestsPh")} /></label>
      <label>{t("name")}<input required minLength={2} maxLength={60} value={f.name} onChange={set("name")} /></label>
      <label>WhatsApp<input required type="tel" value={f.whatsapp} onChange={set("whatsapp")} placeholder="+7 900 000 00 00" /></label>
      <label>{t("message")}<textarea rows={3} maxLength={1000} value={f.message} onChange={set("message")} placeholder={t("messagePh")} /></label>
      <input className="rf-hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} aria-hidden="true" />
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn" disabled={state === "busy"}>{state === "busy" ? "…" : t("send")}</button>
      <span className="muted small">{t("note")}</span>
    </form>
  );
}
