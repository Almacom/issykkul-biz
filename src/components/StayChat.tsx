"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { waNumber } from "@/lib/phone";
import { useAccount } from "./account/useAccount";

type Role = "tourist" | "host" | "service";
interface Msg { id: number; sender: Role; body: string; at: string }
interface Chat {
  id: number; slug: string; stay: string; cover: string | null; role: Role; status: "new" | "answered" | "booked" | "closed";
  booked_at: string | null; paid: boolean; open: boolean; has_host: boolean; name: string;
  date_from: string | null; date_to: string | null; guests: string | null; created_at: string;
  tourist: { whatsapp: string; email: string | null } | null;
  host: { name: string | null; whatsapp: string | null; phone: string | null; telegram: string | null } | null;
  messages: Msg[];
}
const day = (x: string | null) => (x ? new Date(x + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : "");
const time = (x: string) => new Date(x).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Chat between a tourist and a Start-plan host (0045_stay_chat.sql). The tourist opens it by ?t=<token>, the host and
 * admins by ?id= with their session. Contacts in messages are hidden until the tourist presses «Бронирую» (or the
 * stay has a paid plan); the host sees an upsell to «Стандарт», where tourists' WhatsApp is shown at once.
 */
export function StayChat() {
  const t = useTranslations("chat");
  const q = useSearchParams();
  const token = q.get("t") ?? "";
  const id = Number(q.get("id") ?? "") || null;
  const { session, loading } = useAccount();
  const [chat, setChat] = useState<Chat | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const key = /^[0-9a-f-]{36}$/i.test(token) ? { p_token: token, p_id: null } : { p_token: null, p_id: id };

  const load = useCallback(async () => {
    if (!key.p_token && !key.p_id) { setChat(null); return; }
    const { data, error } = await supabase().rpc("stay_chat", key);
    setChat(error ? null : (data as Chat));
  }, [key.p_token, key.p_id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!loading) load(); }, [load, loading, session]);
  // new messages: refresh every 20 s while the page is visible
  useEffect(() => {
    const tick = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20_000);
    return () => clearInterval(tick);
  }, [load]);
  const count = chat?.messages.length ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [count]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setErr(""); setNote("");
    const { data, error } = await supabase().rpc("stay_chat_send", { ...key, p_body: text });
    setBusy(false);
    if (error) { setErr(error.message.includes("closed") ? t("errClosed") : error.message.includes("too_many") ? t("errTooMany") : t("errSend")); return; }
    if ((data as { masked?: boolean })?.masked) setNote(t("masked"));
    setText("");
    load();
  }
  async function book() {
    if (!confirm(t("bookConfirm"))) return;
    setBusy(true); setErr("");
    const { error } = await supabase().rpc("stay_chat_book", key);
    setBusy(false);
    if (error) { setErr(error.message.includes("no_answer") ? t("errNoAnswer") : t("errSend")); return; }
    load();
  }
  async function close() {
    if (!chat || !confirm(t("closeConfirm"))) return;
    const { error } = await supabase().rpc("stay_chat_close", { p_id: chat.id });
    if (!error) load();
  }

  if (chat === undefined || loading) return <p className="muted">…</p>;
  if (chat === null) {
    return (
      <div className="notice">
        <p style={{ marginTop: 0 }}>{t("notFound")}</p>
        {!session && <Link className="btn sm" href={`/login?next=${encodeURIComponent(`/chat?id=${id ?? ""}`)}`}>{t("signIn")}</Link>}
      </div>
    );
  }

  const me = chat.role;
  const answered = chat.messages.some((m) => m.sender !== "tourist");
  const who = (s: Role) => (s === "tourist" ? chat.name : s === "host" ? t("host") : "Issykkul.Biz");
  const dates = chat.date_from ? `${day(chat.date_from)}${chat.date_to ? ` — ${day(chat.date_to)}` : ""}` : "";
  const contact = (label: string, wa: string | null | undefined, extra?: React.ReactNode) => (
    <div className="chat-contacts">
      <b>{label}</b>
      {wa && <a className="btn sm" href={`https://wa.me/${waNumber(wa)}`} target="_blank" rel="noopener">WhatsApp · {wa}</a>}
      {extra}
    </div>
  );

  return (
    <div className="chat">
      <div className="chat-head">
        <div>
          <Link href={`/stays/${chat.slug}`} target="_blank"><b>{chat.stay}</b></Link>
          <div className="muted small">{[dates, chat.guests, me !== "tourist" ? chat.name : ""].filter(Boolean).join(" · ")}</div>
        </div>
        <span className={`tag ${chat.status === "booked" ? "st-published" : chat.status === "closed" ? "st-hidden" : "st-pending"}`}>{t(`status.${chat.status}`)}</span>
      </div>

      {me === "host" && !chat.open && (
        <div className="notice chat-upsell">
          <p style={{ margin: 0 }}>{t("hostHidden")}</p>
          <Link className="btn sm sand" href={`/cabinet/plan?listing=${chat.slug}`}>{t("upsell")}</Link>
        </div>
      )}
      {me === "tourist" && !chat.booked_at && <p className="muted small" style={{ margin: 0 }}>{t("touristHidden")}</p>}
      {me === "service" && <p className="muted small" style={{ margin: 0 }}>{chat.has_host ? t("serviceHasHost") : t("serviceNoHost")}</p>}

      {chat.booked_at && me === "tourist" && chat.host && contact(t("hostContacts"), chat.host.whatsapp, <>
        {chat.host.phone && <a className="btn sm ghost" href={`tel:${chat.host.phone.replace(/[^\d+]/g, "")}`}>{chat.host.phone}</a>}
        {chat.host.telegram && <a className="btn sm ghost" href={`https://t.me/${chat.host.telegram.replace(/^@/, "")}`} target="_blank" rel="noopener">Telegram</a>}
        {!chat.host.whatsapp && !chat.host.phone && !chat.host.telegram && <span className="muted small">{t("hostWillWrite")}</span>}
      </>)}
      {me !== "tourist" && chat.tourist && contact(t("touristContacts"), chat.tourist.whatsapp, chat.tourist.email && <a className="btn sm ghost" href={`mailto:${chat.tourist.email}`}>{chat.tourist.email}</a>)}

      <div className="chat-msgs">
        {chat.messages.length === 0 && <p className="muted small">{t("empty")}</p>}
        {chat.messages.map((m) => (
          <div key={m.id} className={`chat-msg${m.sender === me ? " mine" : ""}${m.sender === "service" && me !== "service" ? " svc" : ""}`}>
            <div className="chat-meta">{who(m.sender)} · {time(m.at)}</div>
            <div className="chat-body">{m.body}</div>
          </div>
        ))}
        <div ref={end} />
      </div>

      {chat.status !== "closed" ? (
        <form className="chat-form" onSubmit={send}>
          <textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("placeholder")} />
          <div className="acc-actions">
            <button className="btn" disabled={busy || !text.trim()}>{busy ? "…" : t("send")}</button>
            {me === "tourist" && !chat.booked_at && (
              <button type="button" className="btn sand" disabled={busy || !answered} onClick={book} title={answered ? "" : t("errNoAnswer")}>{t("book")}</button>
            )}
            {me !== "tourist" && <button type="button" className="btn ghost sm" onClick={close}>{t("close")}</button>}
          </div>
          {note && <p className="muted small" style={{ margin: 0 }}>{note}</p>}
          {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
          {me === "tourist" && !chat.booked_at && <p className="muted small" style={{ margin: 0 }}>{answered ? t("bookHint") : t("waitHint")}</p>}
        </form>
      ) : <p className="muted">{t("closed")}</p>}

      {me === "tourist" && !session && <p className="muted small">{t("saveLink")}</p>}
    </div>
  );
}
