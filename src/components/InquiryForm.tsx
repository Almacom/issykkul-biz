"use client";
import { useEffect, useState } from "react";
import { goal } from "@/lib/goal";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { useAccount } from "./account/useAccount";

/**
 * "Ask about free rooms" on a stay page.
 * Paid plans: dates, guests and a WhatsApp go to public.create_inquiry() (0021) — the host answers in WhatsApp.
 * Start plan (`chat`): public.create_stay_chat() (0045) opens a chat on the site (/chat?t=<token>); the host answers there
 * and sees the tourist's contacts only after the tourist presses «Бронирую». The e-mail is where answers are announced.
 */
export function InquiryForm({ slug, primary, chat }: { slug: string; primary?: boolean; chat?: boolean }) {
  const t = useTranslations("inquiry");
  const router = useRouter();
  const { profile } = useAccount();
  const today = new Date().toISOString().slice(0, 10);
  const [open, setOpen] = useState(!!primary); // Start plan: the form is the only way to reach the host
  const [f, setF] = useState({ name: "", email: "", whatsapp: "", from: "", to: "", guests: "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  // signed-in tourists: their name, e-mail and phone are already known
  useEffect(() => {
    if (!profile) return;
    setF((x) => ({ ...x, name: x.name || profile.full_name || "", email: x.email || profile.email || "", whatsapp: x.whatsapp || profile.phone || "" }));
  }, [profile]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (f.website) { setState("done"); return; } // honeypot for bots
    setState("busy"); setErr("");
    const common = { p_slug: slug, p_name: f.name, p_whatsapp: f.whatsapp, p_from: f.from || null, p_to: f.to || null, p_guests: f.guests, p_message: f.message };
    if (chat) {
      const { data, error } = await supabase().rpc("create_stay_chat", { ...common, p_email: f.email });
      if (!error && data) { goal("inquiry_sent"); router.push(`/chat?t=${data}`); return; }
      fail(error?.message ?? "");
      return;
    }
    const { error } = await supabase().rpc("create_inquiry", common);
    if (!error) { goal("inquiry_sent"); setState("done"); return; }
    fail(error.message);
  }
  function fail(m: string) {
    setState("idle");
    setErr(m.includes("bad_whatsapp") ? t("errWhatsapp") : m.includes("bad_email") ? t("errEmail") : m.includes("too_many") ? t("errTooMany") : m.includes("date") ? t("errDates") : t("errSend"));
  }

  if (state === "done") return <p className="notice" style={{ margin: 0 }}>{t("done")}</p>;
  if (!open) return <button type="button" className="btn ghost" style={{ width: "100%" }} onClick={() => { setOpen(true); goal("inquiry_open"); }}>{t("open")}</button>;
  return (
    <form onSubmit={send} className="acc-form inq-form">
      <b>{t("title")}</b>
      <div className="acc-row">
        <label>{t("from")}<input type="date" min={today} value={f.from} onChange={set("from")} /></label>
        <label>{t("to")}<input type="date" min={f.from || today} value={f.to} onChange={set("to")} /></label>
      </div>
      <label>{t("guests")}<input maxLength={40} value={f.guests} onChange={set("guests")} placeholder={t("guestsPh")} /></label>
      <label>{t("name")}<input required minLength={2} maxLength={60} value={f.name} onChange={set("name")} /></label>
      {chat && <label>E-mail<input required type="email" maxLength={120} value={f.email} onChange={set("email")} placeholder="name@mail.ru" /></label>}
      <label>WhatsApp<input required type="tel" value={f.whatsapp} onChange={set("whatsapp")} placeholder="+7 900 000 00 00" /></label>
      <label>{t("message")}<textarea rows={3} maxLength={1000} value={f.message} onChange={set("message")} placeholder={t("messagePh")} /></label>
      <input className="rf-hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} aria-hidden="true" />
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn" disabled={state === "busy"}>{state === "busy" ? "…" : chat ? t("sendChat") : t("send")}</button>
      <span className="muted small">{chat ? t("noteChat") : t("note")}</span>
    </form>
  );
}
