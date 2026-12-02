"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { PLACES, placeCanonical, placeLabel } from "@/lib/transfers";
import { useAccount } from "./account/useAccount";

const DRAFT = "tr-draft"; // the filled form survives the trip to sign-in / registration

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/**
 * One request → drivers reply with prices (create_transfer_request, 0025_tourists_ratings.sql).
 * Needs an account: a guest fills the form, then signs in or registers and comes back to it (draft in sessionStorage).
 */
export function TransferRequestForm({ initialFrom = "", initialTo = "" }: { initialFrom?: string; initialTo?: string }) {
  const t = useTranslations("tr");
  const locale = useLocale() as "ru" | "en" | "ky";
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ from: placeLabel(initialFrom, locale), to: placeLabel(initialTo, locale), date: "", time: "", passengers: "2", name: "", whatsapp: "", email: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { session, profile, loading } = useAccount();
  const [needAuth, setNeedAuth] = useState(false);
  const [next, setNext] = useState("/transfers");
  useEffect(() => {
    setNext(location.pathname + location.search);
    try {
      const d = sessionStorage.getItem(DRAFT);
      if (d) setF((x) => ({ ...x, ...JSON.parse(d) }));
    } catch {}
  }, []);
  // signed in: name, WhatsApp and e-mail from the profile
  useEffect(() => {
    if (!profile) return;
    setF((x) => ({ ...x, name: x.name || profile.full_name || "", whatsapp: x.whatsapp || profile.phone || "", email: x.email || profile.email || "" }));
  }, [profile]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!session) {
      try { sessionStorage.setItem(DRAFT, JSON.stringify(f)); } catch {}
      setNeedAuth(true);
      return;
    }
    setBusy(true);
    setErr("");
    const { data, error } = await supabase().rpc("create_transfer_request", {
      p_from: placeCanonical(f.from), p_to: placeCanonical(f.to), p_date: f.date, p_time: f.time, p_passengers: Number(f.passengers),
      p_note: f.note, p_name: f.name, p_whatsapp: f.whatsapp, p_email: f.email || null,
    });
    setBusy(false);
    const row = (data as { code: string; token: string }[] | null)?.[0];
    if (error || !row?.token) {
      const m = error?.message ?? "";
      setErr(m.includes("too_many") ? t("errTooMany") : m.includes("date_in_past") ? t("errDate") : m.includes("auth_required") ? t("needAccount") : t("errSend"));
      return;
    }
    try { sessionStorage.removeItem(DRAFT); } catch {}
    router.push(`/transfers/trip?t=${row.token}`);
  }

  return (
    <form onSubmit={send} className="tr-form">
      <datalist id="tr-places">{PLACES.map((p) => <option key={p.ru} value={p[locale]} />)}</datalist>
      <div className="tr-grid">
        <label className="tr-wide">{t("from")}<input required list="tr-places" value={f.from} onChange={set("from")} placeholder={t("fromPh")} /></label>
        <label className="tr-wide">{t("to")}<input required list="tr-places" value={f.to} onChange={set("to")} placeholder={t("toPh")} /></label>
        <label>{t("date")}<input required type="date" min={today} value={f.date} onChange={set("date")} /></label>
        <label>{t("time")}
          <select value={f.time} onChange={set("time")}>
            <option value="">{t("timeAny")}</option>
            {TIMES.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>{t("passengers")}
          <select value={f.passengers} onChange={set("passengers")}>
            {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>{t("name")}<input required minLength={2} maxLength={60} value={f.name} onChange={set("name")} /></label>
        <label>WhatsApp<input required type="tel" value={f.whatsapp} onChange={set("whatsapp")} placeholder="+7 900 000 00 00" /></label>
        <label>{t("email")}<input type="email" value={f.email} onChange={set("email")} placeholder={t("optional")} /></label>
        <label className="tr-full">{t("note")}<input maxLength={500} value={f.note} onChange={set("note")} placeholder={t("notePh")} /></label>
      </div>
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      {needAuth && !session && (
        <div className="notice tr-auth">
          <p style={{ margin: "0 0 10px" }}><b>{t("needAccountTitle")}</b> {t("needAccount")}</p>
          <div className="acc-actions">
            <Link className="btn" href={`/register?next=${encodeURIComponent(next)}`}>{t("register")}</Link>
            <Link className="btn ghost" href={`/login?next=${encodeURIComponent(next)}`}>{t("signIn")}</Link>
          </div>
        </div>
      )}
      <div className="tr-submit">
        <button className="btn" disabled={busy || loading}>{busy ? "…" : t("getPrices")}</button>
        <span className="muted small">{session ? t("formNote") : t("formNoteGuest")}</span>
      </div>
    </form>
  );
}
