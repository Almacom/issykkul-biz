"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { placeLabel } from "@/lib/transfers";
import { Link } from "@/i18n/navigation";
import { useAccount } from "./account/useAccount";

type Req = { id: number; code: string; from: string; to: string; date: string; passengers: number; offers: number; my_price: number | null };

/**
 * Real open transfer requests on /become-driver, without the tourist's details (public_open_requests(), 0038).
 * A signed-in driver sends a price right here; anyone else is sent to the application form below.
 */
export function OpenRequestsPublic() {
  const t = useTranslations("driverJoin");
  const tr = useTranslations("tr");
  const ts = useTranslations("trust");
  const locale = useLocale();
  const { session, profile } = useAccount();
  const isDriver = profile?.role === "driver";
  const [list, setList] = useState<Req[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Record<number, string>>({});

  const load = useCallback(() => {
    supabase().rpc("public_open_requests").then(({ data }) => setList((data as Req[]) ?? []), () => setList([]));
  }, []);
  useEffect(load, [load, session?.user.id]);

  const date = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale === "ky" ? "ky-KG" : locale, { day: "numeric", month: "long", weekday: "short" });

  function offer(r: Req) {
    if (!isDriver) {
      window.dispatchEvent(new CustomEvent("apply-for", { detail: r.code }));
      document.getElementById("apply")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    setOpen(r.id);
    setPrice(r.my_price ? String(r.my_price) : "");
  }

  async function send(r: Req) {
    const p = parseInt(price.replace(/\D/g, ""), 10);
    if (!p) return;
    setBusy(true);
    const { error } = await supabase().rpc("make_transfer_offer", { p_request: r.id, p_price: p, p_note: "" });
    setBusy(false);
    const m = error?.message ?? "";
    setMsg({ ...msg, [r.id]: !error ? tr("sent") : m.includes("plan_required") ? t("reqPending") : m.includes("closed") ? tr("closed")
      : m.includes("new_driver_limit") ? ts("newDriverLimit") : m.includes("blocked") ? ts("blockedDriver") : m });
    if (!error) { setOpen(null); load(); }
  }

  if (list === null) return <p className="muted">…</p>;
  return (
    <>
      {list.length === 0 ? <p className="muted">{t("reqEmpty")}</p> : (
        <div className="pub-reqs">
          {list.map((r) => (
            <div key={r.id} className="pub-req">
              <div className="pub-req-main">
                <b>{placeLabel(r.from, locale)} → {placeLabel(r.to, locale)}</b>
                <span className="muted small">{date(r.date)} · {t("reqPassengers", { n: r.passengers })} · {r.offers ? t("reqOffers", { n: r.offers }) : t("reqNoOffers")}</span>
                {r.my_price && <span className="small">{t("reqYour", { price: r.my_price.toLocaleString("ru-RU") })}</span>}
                {msg[r.id] && <span className="small notice" style={{ margin: 0 }}>{msg[r.id]}</span>}
              </div>
              {open === r.id ? (
                <form className="pub-req-form" onSubmit={(e) => { e.preventDefault(); send(r); }}>
                  <input inputMode="numeric" autoFocus required value={price} onChange={(e) => setPrice(e.target.value)} placeholder={tr("yourPrice")} aria-label={tr("yourPrice")} />
                  <button className="btn sm" disabled={busy}>{busy ? "…" : t("reqSend")}</button>
                </form>
              ) : (
                <button type="button" className="btn sm" onClick={() => offer(r)}>{r.my_price ? t("reqChange") : t("reqOffer")}</button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="muted small" style={{ marginTop: 10 }}>{isDriver ? t("reqNoteDriver") : t("reqNote")}</p>
    </>
  );
}

/** Above the application form: "fill in the form, then you can send a price for IK-…" after a click on a request. */
export function ApplyForNote() {
  const t = useTranslations("driverJoin");
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setCode((e as CustomEvent<string>).detail);
    window.addEventListener("apply-for", on);
    return () => window.removeEventListener("apply-for", on);
  }, []);
  if (!code) return null;
  return (
    <p className="notice">
      {t("reqApply", { code })}{" "}
      <Link href={`/login?role=driver&next=${encodeURIComponent("/become-driver#requests")}`}>{t("reqLogin")} →</Link>
    </p>
  );
}
