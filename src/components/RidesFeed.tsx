"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { SUPABASE_KEY, supabaseApiUrl } from "@/lib/supabase-config";
import { PLACES, placeCanonical, placeLabel } from "@/lib/transfers";
import { listingPhotoUrl } from "@/lib/drivers";
import { shrinkImage } from "@/lib/image";
import { useAccount } from "./account/useAccount";

export type Ride = {
  id: number; from: string; to: string; now: boolean; at: string | null; round: boolean; seats: number; parcels: boolean;
  price: number | null; note: string | null; created: string; name: string; car: string | null; photo: string | null;
  whatsapp: string; site: boolean; pro: boolean; mine?: boolean;
};

const MINE = "issykkul-rides"; // guest rides: { id: token } in localStorage, to show «Снять» on them
const TZ = "Asia/Bishkek";

/** Bishkek with its airport and station count as one place, the same for Almaty and Karakol with its ski base. */
function area(place: string) {
  const s = place.toLowerCase();
  if (s.includes("бишкек") || s.includes("манас") || s.includes("bishkek") || s.includes("manas")) return "bishkek";
  if (s.includes("алматы") || s.includes("almaty")) return "almaty";
  if (s.includes("каракол") || s.includes("karakol")) return "karakol";
  return placeCanonical(place).toLowerCase();
}

const mine = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(MINE) ?? "{}"); } catch { return {}; } };

/**
 * «Попутки» like in the Telegram groups (0058_rides.sql): live feed of rides for this route (both directions, then any
 * ride touching one of its ends) with a WhatsApp button, and a form anyone may use to post a ride — no account needed;
 * a signed-in driver posts under his listing. «Зарегистрироваться как водитель» opens /become-driver prefilled.
 */
export function RidesFeed({ from, to, hideEmpty = false, section = false, only = false }: { from: string; to: string; hideEmpty?: boolean; section?: boolean; /** the page has nothing but the feed (no request form) */ only?: boolean }) {
  const t = useTranslations("ride");
  const locale = useLocale();
  const { session } = useAccount();
  const [list, setList] = useState<Ride[] | null>(null);
  const [own, setOwn] = useState<Record<string, string>>({});
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(() => {
    supabase().rpc("public_rides").then(({ data }) => setList((data as Ride[]) ?? []), () => setList([]));
  }, []);
  useEffect(() => {
    load(); setOwn(mine());
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(load, [load, session?.user.id]); // signed-in driver: «mine» marks his rides

  const rides = useMemo(() => {
    if (!list) return [];
    const a = area(from), b = area(to);
    const score = (r: Ride) => {
      const x = area(r.from), y = area(r.to);
      if ((x === a && y === b) || (x === b && y === a)) return 2;
      return [a, b].includes(x) || [a, b].includes(y) ? 1 : 0;
    };
    return list.map((r) => ({ r, s: score(r) })).filter((x) => x.s > 0).sort((p, q) => q.s - p.s).map((x) => x.r);
  }, [list, from, to]);

  async function remove(id: number) {
    await supabase().rpc("delete_ride", { p_id: id, p_token: own[id] ?? null });
    const m = mine(); delete m[id]; localStorage.setItem(MINE, JSON.stringify(m)); setOwn(m);
    load();
  }

  // hideEmpty: nothing at all until rides for this route exist (other route pages)
  if (hideEmpty && (list === null || rides.length === 0) && !formOpen) return null;

  const feed = (
    <div className="rides" id="rides">
      <div className="rides-head">
        <div>
          <h2>{t("title")}</h2>
          <p className="muted">{t("lead")}</p>
        </div>
        {!formOpen && <button type="button" className="btn" onClick={() => setFormOpen(true)}>＋ {t("formTitle")}</button>}
      </div>

      {formOpen && <RideForm defFrom={from} defTo={to} onClose={() => setFormOpen(false)} onPosted={(id, token) => {
        if (token) { const m = { ...mine(), [id]: token }; localStorage.setItem(MINE, JSON.stringify(m)); setOwn(m); }
        load();
      }} />}

      <div className="rides-chat">
        {list === null && <p className="muted small">…</p>}
        {list !== null && rides.length === 0 && (
          <div className="ride-empty">
            <p>{only ? t("emptyOnly") : t("empty")}</p>
            {only
              ? !formOpen && <button type="button" className="btn sm ghost" onClick={() => setFormOpen(true)}>{t("driverCta")}</button>
              : <a className="btn sm ghost" href="#request">{t("request")}</a>}
          </div>
        )}
        {rides.map((r) => <RideCard key={r.id} r={r} locale={locale} isMine={!!own[r.id] || !!r.mine} onRemove={() => remove(r.id)} />)}
      </div>
    </div>
  );
  return section ? <section className="block sec-tight"><div className="wrap">{feed}</div></section> : feed;
}

function useWhen() {
  const t = useTranslations("ride");
  const locale = useLocale();
  const loc = locale === "ky" ? "ky-KG" : locale;
  return (iso: string, withDay = true) => {
    const d = new Date(iso);
    const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: TZ });
    const time = d.toLocaleTimeString(loc, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
    if (!withDay) return time;
    const now = new Date();
    if (day(d) === day(now)) return `${t("today")} ${time}`;
    if (day(d) === day(new Date(now.getTime() + 864e5))) return `${t("tomorrow")} ${time}`;
    return `${d.toLocaleDateString(loc, { timeZone: TZ, day: "numeric", month: "short", weekday: "short" })}, ${time}`;
  };
}

function RideCard({ r, locale, isMine, onRemove }: { r: Ride; locale: string; isMine: boolean; onRemove: () => void }) {
  const t = useTranslations("ride");
  const tr = useTranslations("tr");
  const when = useWhen();
  const pl = (x: string) => placeLabel(x, locale);
  const whenText = r.now || !r.at ? t("now") : when(r.at);
  const wa = `https://wa.me/${r.whatsapp}?text=${encodeURIComponent(t("waText", { from: pl(r.from), to: pl(r.to), when: whenText }))}`;
  const track = () => { try { navigator.sendBeacon("/api/track", JSON.stringify({ kind: "ride", id: `ride-${r.id}`, channel: "whatsapp" })); } catch { /* ignore */ } };
  return (
    <article className="ride">
      <header className="ride-from">
        <span className="ride-ava" aria-hidden="true">{(r.name[0] ?? "?").toUpperCase()}</span>
        <b>{r.name}</b>
        {r.pro && <span className="tag pro" title={tr("proDriverHint")}>✓ PRO</span>}
        {r.site && !r.pro && <span className="tag">✓ {t("siteBadge")}</span>}
        {isMine && <span className="tag">{t("mine")}</span>}
      </header>
      {r.photo && <img className="ride-photo" src={listingPhotoUrl(r.photo)} alt={r.car ?? ""} loading="lazy" decoding="async" />}
      <ul className="ride-lines">
        <li><span aria-hidden="true">👤</span>{t("who")}: {t("driver")}</li>
        <li><span aria-hidden="true">🏠</span>{t("from")}: <b>{pl(r.from)}</b></li>
        <li><span aria-hidden="true">🏙️</span>{t("to")}: <b>{pl(r.to)}</b></li>
        <li className={r.now ? "ride-now" : undefined}><span aria-hidden="true">⏰</span>{t("when")}: <b>{whenText}</b></li>
        {r.round && <li><span aria-hidden="true">🔄</span>{t("round")}</li>}
        {r.car && <li><span aria-hidden="true">🚘</span>{t("car")}: {r.car}</li>}
        <li><span aria-hidden="true">💺</span>{t("seats", { n: r.seats })}</li>
        {r.parcels && <li><span aria-hidden="true">📦</span>{t("parcels")}</li>}
        {r.price != null && <li><span aria-hidden="true">💰</span><b>{t("perSeat", { price: r.price.toLocaleString("ru-RU") })}</b></li>}
      </ul>
      {r.note && <p className="ride-note">{r.note}</p>}
      <footer className="ride-foot">
        <a className="btn wa sm" href={wa} target="_blank" rel="noopener nofollow" onClick={track}>{t("write")}</a>
        {isMine && <button type="button" className="btn sm ghost" onClick={onRemove}>{t("del")}</button>}
        <time dateTime={r.created}>{when(r.created, false)}</time>
      </footer>
    </article>
  );
}

function RideForm({ defFrom, defTo, onClose, onPosted }: { defFrom: string; defTo: string; onClose: () => void; onPosted: (id: number, token: string | null) => void }) {
  const t = useTranslations("ride");
  const locale = useLocale() as "ru" | "en" | "ky";
  const router = useRouter();
  const { profile } = useAccount();
  const asDriver = profile?.role === "driver";
  const [f, setF] = useState({
    from: placeLabel(defFrom, locale), to: placeLabel(defTo, locale), now: true, at: "", seats: "4", round: false, parcels: false,
    price: "", note: "", name: "", wa: "", car: "", register: false,
  });
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [needGuest, setNeedGuest] = useState(false); // a driver without a published listing posts as a guest
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const guest = !asDriver || needGuest;
  useEffect(() => {
    if (profile) setF((x) => ({ ...x, name: x.name || profile.full_name || "", wa: x.wa || profile.phone || "" }));
  }, [profile]);

  const minAt = () => {
    const d = new Date(Date.now() + 15 * 60_000); d.setSeconds(0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setOk("");
    if (guest && f.name.trim().length < 2) { setErr(t("errName")); return; }
    if (guest && f.wa.replace(/\D/g, "").length < 9) { setErr(t("errWa")); return; }
    if (!f.now && !f.at) { setErr(t("errTime")); return; }
    setBusy(true);
    let key: string | null = null;
    if (photo) {
      const k = `apply/${crypto.randomUUID()}.jpg`;
      const up = await fetch(`${supabaseApiUrl()}/storage/v1/object/listing-photos/${k}`, {
        method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "image/jpeg" }, body: photo.blob,
      }).catch(() => null);
      if (up?.ok) key = k;
    }
    const { data, error } = await supabase().rpc("post_ride", {
      p_from: placeCanonical(f.from), p_to: placeCanonical(f.to), p_now: f.now, p_at: f.now ? null : new Date(f.at).toISOString(),
      p_round: f.round, p_seats: Number(f.seats) || 4, p_parcels: f.parcels, p_price: f.price ? Number(f.price.replace(/\D/g, "")) : null,
      p_note: f.note, p_name: f.name, p_whatsapp: f.wa, p_car: f.car, p_photo: key,
    });
    setBusy(false);
    if (error) {
      const m = error.message;
      if (m.includes("bad_name") && !guest) { setNeedGuest(true); setErr(t("errName")); return; }
      setErr(m.includes("too_many") ? t("errTooMany") : m.includes("bad_time") ? t("errTime") : m.includes("bad_route") ? t("errRoute")
        : m.includes("bad_name") ? t("errName") : m.includes("bad_whatsapp") ? t("errWa") : m.includes("blocked") ? t("errBlocked") : t("err"));
      return;
    }
    const res = data as { id: number; token: string };
    onPosted(res.id, guest ? res.token : null);
    if (guest && f.register) {
      setOk(t("postedReg"));
      const q = new URLSearchParams({ name: f.name.trim(), wa: f.wa.trim(), model: f.car.trim() });
      setTimeout(() => router.push(`/become-driver?${q}#apply`), 900);
      return;
    }
    setOk(t("posted"));
    setTimeout(onClose, 1200);
  }

  return (
    <form className="ride-form" onSubmit={send}>
      <div className="ride-form-head">
        <div><b>{t("formTitle")}</b><p className="muted small">{t("formLead")}</p></div>
        <button type="button" className="btn sm ghost" onClick={onClose}>{t("cancel")}</button>
      </div>
      <datalist id="ride-places">{PLACES.map((p) => <option key={p.ru} value={p[locale]} />)}</datalist>
      <div className="ride-grid">
        <label>{t("from")}<input required list="ride-places" value={f.from} onChange={set("from")} /></label>
        <label>{t("to")}<input required list="ride-places" value={f.to} onChange={set("to")} /></label>
        <div className="ride-when">
          <span>{t("when")}</span>
          <div className="seg">
            <button type="button" className={f.now ? "on" : ""} onClick={() => setF((x) => ({ ...x, now: true }))}>{t("whenNow")}</button>
            <button type="button" className={!f.now ? "on" : ""} onClick={() => setF((x) => ({ ...x, now: false }))}>{t("whenTime")}</button>
          </div>
          {!f.now && <input type="datetime-local" required min={minAt()} value={f.at} onChange={set("at")} aria-label={t("time")} />}
        </div>
        <label>{t("seatsLabel")}<input type="number" min={1} max={20} value={f.seats} onChange={set("seats")} /></label>
        <label>{t("priceLabel")}<input inputMode="numeric" placeholder={t("pricePh")} value={f.price} onChange={set("price")} /></label>
        <label className="ride-check"><input type="checkbox" checked={f.round} onChange={set("round")} /> {t("round")}</label>
        <label className="ride-check"><input type="checkbox" checked={f.parcels} onChange={set("parcels")} /> {t("parcels")}</label>
        {guest ? (
          <>
            <label>{t("name")}<input required value={f.name} onChange={set("name")} maxLength={60} autoComplete="name" /></label>
            <label>{t("wa")}<input required type="tel" value={f.wa} onChange={set("wa")} placeholder="+996 …" autoComplete="tel" /></label>
            <label>{t("carLabel")}<input value={f.car} onChange={set("car")} placeholder={t("carPh")} maxLength={60} /></label>
          </>
        ) : (
          <p className="muted small ride-wide">{t("signedAs", { name: profile?.full_name ?? "" })}</p>
        )}
        <div className="ride-photo-pick">
          <span>{t("photo")}</span>
          {photo
            ? <span className="ride-thumb"><img src={photo.url} alt="" /><button type="button" onClick={() => setPhoto(null)} aria-label={t("del")}>×</button></span>
            : <label className="btn sm ghost">{t("photoAdd")}<input type="file" accept="image/*" hidden onChange={async (e) => {
                const file = e.target.files?.[0]; if (!file) return;
                const b = await shrinkImage(file); if (b) setPhoto({ blob: b, url: URL.createObjectURL(b) });
              }} /></label>}
        </div>
        <label className="ride-wide">{t("note")}<textarea rows={2} maxLength={300} value={f.note} onChange={set("note")} placeholder={t("notePh")} /></label>
        {guest && (
          <label className="ride-check ride-wide ride-reg">
            <input type="checkbox" checked={f.register} onChange={set("register")} />
            <span><b>{t("register")}</b><br /><span className="muted small">{t("registerHint")}</span></span>
          </label>
        )}
      </div>
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      {ok && <p className="ride-ok">{ok}</p>}
      <button className="btn" disabled={busy}>{busy ? "…" : t("publish")}</button>
    </form>
  );
}
