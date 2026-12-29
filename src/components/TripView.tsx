"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { placeLabel } from "@/lib/transfers";
import { isAgencyNumber } from "@/lib/listings";
import { useAccount } from "./account/useAccount";
import { StarPicker, Stars } from "./Stars";
import { listingPhotoUrl } from "@/lib/drivers";
import { useMoney } from "./Currency";
import { ReportForm } from "./ReportForm";
import { waNumber } from "@/lib/phone";

interface Offer {
  id: number; price: number; note: string | null; created_at: string; driver: string;
  car: string | null; seats: string | null; whatsapp: string | null; phone: string | null; plate: string | null;
  vehicle?: string | null; drive?: string | null; year?: string | null; company?: boolean; photos?: string[]; languages?: string[]; cities?: string[];
  about?: string | null; since?: string; trips?: number; super?: boolean; pro?: boolean;
  rating?: { avg: number | null; n: number }; reviews?: { rating: number; text: string; date: string }[];
}
interface Trip {
  code: string; from: string; to: string; date: string; time: string | null; passengers: number; note: string | null;
  name: string; status: "open" | "chosen" | "completed" | "cancelled" | "expired"; chosen: number | null; offers: Offer[];
  can_rate?: boolean; mine?: boolean; guest?: boolean; my_rating?: { rating: number; text: string | null } | null;
  can_rechoose?: boolean; my_report?: string | null;
}

/** Calls go with the visitor's session: only the request's own tourist (or an admin) gets it back. */
async function rpc<T>(fn: string, body: object): Promise<T> {
  const { data, error } = await supabase().rpc(fn, body);
  if (error) throw new Error(error.message);
  return data as T;
}


const cheapest = (os: Offer[]) => os.reduce<Offer | null>((b, o) => (!b || o.price < b.price ? o : b), null)?.id;
/** Offers by price (cheapest first), car year (newest first) or rating (best, then most reviews); missing values go last, ties by price. */
function sortOffers(os: Offer[], by: "price" | "year" | "rating"): Offer[] {
  const key = (o: Offer): number[] => {
    if (by === "year") { const y = parseInt(o.year ?? "", 10); return [Number.isFinite(y) ? -y : 1, o.price]; }
    if (by === "rating") return [o.rating?.avg != null ? -o.rating.avg : 1, -(o.rating?.n ?? 0), o.price];
    return [o.price];
  };
  return [...os].sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return a.created_at.localeCompare(b.created_at);
  });
}

/** The tourist's request page (/transfers/trip?t=TOKEN): offers cheapest first, choose a driver, see their contacts. */
export function TripView() {
  const t = useTranslations("tr");
  const ts = useTranslations("trust");
  const locale = useLocale();
  const money = useMoney();
  const token = useSearchParams().get("t") ?? "";
  const { session, profile, loading: authLoading } = useAccount();
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [car, setCar] = useState<Offer | null>(null);
  const [sort, setSort] = useState<"price" | "year" | "rating">("price");
  const [tg, setTg] = useState<{ code: string; on: boolean; bot: string } | null>(null);

  const load = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) { setTrip(null); return; }
    try {
      let d = await rpc<Trip | null>("get_transfer_request", { p_token: token });
      // a guest's request opened by a signed-in tourist (e.g. right after registering from this page) → their account
      if (d?.guest && session && profile && profile.role !== "admin" && profile.role !== "superadmin") {
        if (await rpc<boolean>("claim_transfer_request", { p_token: token }).catch(() => false)) d = await rpc<Trip | null>("get_transfer_request", { p_token: token });
      }
      setTrip(d);
      if (d) rpc<{ code: string; on: boolean; bot: string }>("get_transfer_request_tg", { p_token: token }).then(setTg).catch(() => {});
    } catch { setTrip(null); }
  }, [token, session, profile]);

  useEffect(() => {
    if (authLoading) return;
    load();
    const id = setInterval(load, 60_000); // drivers reply over the next hours: refresh every minute
    return () => clearInterval(id);
  }, [load, authLoading, session]);

  async function choose(id: number) {
    if (!confirm(trip?.chosen ? ts("switchConfirm") : t("chooseConfirm"))) return;
    setBusy(true);
    await rpc("choose_transfer_offer", { p_token: token, p_offer: id }).catch((e: Error) => { if (e.message.includes("choice_limit")) alert(ts("choiceLimit")); });
    await load();
    setBusy(false);
  }
  async function cancel() {
    if (!confirm(t("cancelConfirm"))) return;
    await rpc("cancel_transfer_request", { p_token: token }).catch(() => {});
    load();
  }

  if (trip === undefined) return <p className="muted">…</p>;
  if (trip === null) return session
    ? <div className="notice">{t("notFound")} <Link href="/transfers">{t("newRequest")}</Link></div>
    : (
      <div className="notice">
        <p style={{ margin: "0 0 10px" }}>{t("tripSignIn")}</p>
        <Link className="btn sm" href={`/login?next=${encodeURIComponent(`/transfers/trip?t=${token}`)}`}>{t("signIn")}</Link>
      </div>
    );

  const chosen = trip.offers.find((o) => o.id === trip.chosen);
  const date = new Date(trip.date + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long", weekday: "short" });
  const wa = (n: string) => `https://wa.me/${waNumber(n)}?text=${encodeURIComponent(t("waText", { code: trip.code, from: trip.from, to: trip.to, date }))}`;
  // PRO drivers share their WhatsApp before being chosen: the tourist may ask them first
  // every driver who sent a price: the tourist may message him before choosing (0059_all_drivers_whatsapp.sql)
  // WhatsApp clicks before choosing → contact_clicks as «trip-<code>-o<offer id>» (owner checks whether tourists use them)
  const trackWa = (o: Offer) => { try { navigator.sendBeacon("/api/track", JSON.stringify({ kind: "trip", id: `trip-${trip.code}-o${o.id}`, channel: "whatsapp" })); } catch { /* ignore */ } };
  const waPro = (o: Offer) => o.whatsapp && o.id !== trip.chosen && trip.status === "open"
    ? `https://wa.me/${waNumber(o.whatsapp)}?text=${encodeURIComponent(t("waProText", { price: money(o.price), code: trip.code, from: trip.from, to: trip.to, date }))}` : null;

  return (
    <div className="trip">
      <div className="trip-card">
        <div className="trip-top">
          <span className="trip-code">{trip.code}</span>
          <span className={`tag tr-${trip.status}`}>{t(`status.${trip.status}`)}</span>
        </div>
        <div className="trip-route"><b>{placeLabel(trip.from, locale)}</b><span aria-hidden="true">→</span><b>{placeLabel(trip.to, locale)}</b></div>
        <div className="trip-meta">
          <span>{date}{trip.time ? `, ${trip.time}` : ""}</span>
          <span>{t("paxN", { n: trip.passengers })}</span>
        </div>
        {trip.note && <p className="muted small" style={{ margin: 0 }}>{trip.note}</p>}
      </div>

      {chosen && (
        <div className="trip-chosen">
          <h2>{t("yourDriver")}</h2>
          <p className="trip-driver"><b>{chosen.driver}</b>{chosen.car ? ` · ${chosen.car}` : ""}{chosen.plate ? ` · ${chosen.plate}` : ""}
            {" "}<button type="button" className="linkbtn" onClick={() => setCar(chosen)}>{t("carDetails")}</button></p>
          <p className="muted">{t("payAtPickup", { price: money(chosen.price) })}</p>
          <div className="acc-actions">
            {chosen.whatsapp && <a className="btn wa" href={wa(chosen.whatsapp)} target="_blank" rel="noopener">{t("writeDriver")}</a>}
            {chosen.phone && !isAgencyNumber(chosen.phone) && <a className="btn ghost" href={`tel:${chosen.phone}`}>{chosen.phone}</a>}
          </div>
          <div className="safety">
            <b>🛡 {ts("safetyTitle")}</b>
            <ul>
              <li>{ts("safetyPrepay")}</li>
              <li>{chosen.plate ? ts("safetyPlate", { plate: chosen.plate }) : ts("safetyPlateNo")}</li>
              <li>{ts("safetyPrice", { price: money(chosen.price) })}</li>
              <li>{ts("safetySite")}</li>
            </ul>
          </div>
          <ReportForm title={ts("reportDriver")} current={trip.my_report}
            reasons={["no_show", "other_car", "price_up", "prepay", "rude", "other"].map((v) => ({ value: v, label: ts(v === "no_show" ? "r.no_show_driver" : `r.${v}`) }))}
            send={async (reason, text) => {
              try { await rpc("report_driver", { p_token: token, p_reason: reason, p_text: text }); load(); return null; }
              catch { return t("errSend"); }
            }} />
          <p className="muted small disclaimer">{t("disclaimerTourist")}</p>
        </div>
      )}

      {trip.guest && !session && (
        <div className="notice trip-guest">
          <p style={{ margin: "0 0 10px" }}>{t("guestSave")}</p>
          <div className="acc-actions">
            <Link className="btn sm" href={`/register?role=tourist&next=${encodeURIComponent(`/transfers/trip?t=${token}`)}`}>{t("register")}</Link>
            <Link className="btn sm ghost" href={`/login?next=${encodeURIComponent(`/transfers/trip?t=${token}`)}`}>{t("signIn")}</Link>
          </div>
        </div>
      )}

      {chosen && trip.can_rate && trip.mine && <RateDriver token={token} driver={chosen.driver} mine={trip.my_rating ?? null} onDone={load} />}

      {tg && trip.status === "open" && (
        <div className="tg-row">
          {tg.on
            ? <span className="tag st-published">✓ {t("tgOnTourist")}</span>
            : <a className="btn sm tg" href={`https://t.me/${tg.bot}?start=r${tg.code}`} target="_blank" rel="noopener">{t("tgConnectTourist")}</a>}
          {!tg.on && <span className="muted small">{t("tgTouristHint")}</span>}
        </div>
      )}

      <div>
        <h2 className="vsec">{t("offersTitle")} {trip.offers.length > 0 && <span className="muted">({trip.offers.length})</span>}</h2>
        {trip.offers.length === 0 && trip.status === "open" && (() => {
            const trip0 = new Date(trip.date + "T00:00:00");
            const days = Math.round((trip0.getTime() - Date.now()) / 864e5);
            if (days <= 21) return <div className="notice">{t("waiting")}</div>;
            const from = new Date(trip0.getTime() - 14 * 864e5).toLocaleDateString(locale === "en" ? "en-GB" : "ru-RU", { day: "numeric", month: "long" });
            return <div className="notice">{t("waitingFar", { from })}</div>;
          })()}
        {trip.status === "expired" && <div className="notice">{t("expiredNote")} <Link href="/transfers">{t("expiredNew")}</Link></div>}
        {trip.offers.length > 0 && trip.status === "open" && <p className="muted small">🛡 {ts("safetyBefore")}</p>}
        {trip.offers.length > 1 && (
          <label className="offer-sort small">{t("sortBy")}{" "}
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="price">{t("sortPrice")}</option>
              <option value="year">{t("sortYear")}</option>
              <option value="rating">{t("sortRating")}</option>
            </select>
          </label>
        )}
        <div className="offers">
          {sortOffers(trip.offers, sort).map((o) => (
            <div key={o.id} className={`offer${o.id === trip.chosen ? " on" : ""}`}>
              <button type="button" className="offer-info" onClick={() => setCar(o)} title={t("carDetails")}>
                {o.photos?.[0] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={listingPhotoUrl(o.photos[0])} alt="" className="offer-ph" />
                )}
                <span>
                {o.id === cheapest(trip.offers) && trip.offers.length > 1 && <span className="tag st-published">{t("best")}</span>}
                <b className="offer-price">{money(o.price)}</b> <span className="muted small">{t("perCar")}</span>
                <span className="offer-line">{o.driver}{o.car ? ` · ${o.car}${o.year ? ` ${o.year}` : ""}` : ""}{o.seats ? ` · ${t("seatsN", { n: o.seats })}` : ""}</span>
                {(o.super || o.pro || o.rating?.n) ? (
                  <span className="offer-line small">
                    {o.pro && <span className="tag pro" title={t("proDriverHint")}>✓ PRO</span>} {o.super && <span className="tag super">🏅 {t("superDriver")}</span>} <Stars value={o.rating?.avg} n={o.rating?.n} />
                    {o.trips ? <span className="muted"> · {t("tripsDone", { n: o.trips })}</span> : null}
                  </span>
                ) : null}
                {o.note && <span className="offer-line muted small">{o.note}</span>}
                <span className="offer-more small">{t("carDetails")} →</span>
                </span>
              </button>
              {(trip.status === "open" || trip.status === "chosen") && o.id !== trip.chosen && trip.can_rechoose !== false && (
                <button className="btn sm" disabled={busy} onClick={() => choose(o.id)}>{trip.chosen ? t("switchTo") : t("choose")}</button>
              )}
              {o.id === trip.chosen && <span className="tag st-published">{t("chosen")}</span>}
              {waPro(o) && <a className="btn sm wa" href={waPro(o)!} target="_blank" rel="noopener" onClick={() => trackWa(o)}>{t("waPro")}</a>}
            </div>
          ))}
        </div>
      </div>

      {car && <CarDialog o={car} waHref={waPro(car)} onWa={() => trackWa(car)} chosen={car.id === trip.chosen} canChoose={(trip.status === "open" || trip.status === "chosen") && car.id !== trip.chosen && trip.can_rechoose !== false} busy={busy}
        onChoose={async () => { await choose(car.id); setCar(null); }} onClose={() => setCar(null)} />}

      <div className="muted small">
        {trip.mine ? t("keepLink") : t("keepLinkGuest")}{" "}
        {(trip.status === "open" || trip.status === "chosen") && <button className="linkbtn" onClick={cancel}>{t("cancel")}</button>}
      </div>
    </div>
  );
}

/** Popup with everything the tourist may see about a driver's offer: photos, car, languages, places. */
function CarDialog({ o, waHref, onWa, chosen, canChoose, busy, onChoose, onClose }: {
  o: Offer; waHref: string | null; onWa: () => void; chosen: boolean; canChoose: boolean; busy: boolean; onChoose: () => void; onClose: () => void;
}) {
  const t = useTranslations("tr");
  const tj = useTranslations("driverJoin");
  const locale = useLocale();
  const money = useMoney();
  const photos = o.photos ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((x) => Math.min(photos.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    document.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose, photos.length]);
  const rows: [string, string][] = [
    [t("carType"), [o.vehicle ? tj(`v.${o.vehicle}`) : "", o.car ?? ""].filter(Boolean).join(" · ")],
    [tj("fYear"), o.year ?? ""],
    [t("carSeats"), o.seats ?? ""],
    [tj("fDrive"), o.drive ? tj(`d.${o.drive}`) : ""],
    [t("carPlate"), o.plate ?? (chosen ? "" : t("carPlateHidden"))],
    [t("carDriver"), `${o.driver} · ${o.company ? t("carCompany") : t("carSolo")}`],
    [t("carLangs"), (o.languages ?? []).join(", ")],
    [t("carPlaces"), (o.cities ?? []).map((c) => placeLabel(c, locale)).join(", ")],
    [t("carRating"), o.rating?.avg ? `★ ${String(o.rating.avg).replace(".", ",")} (${o.rating.n})` : t("carNoRating")],
    [t("carTrips"), String(o.trips ?? 0)],
    [t("carSince"), o.since ? new Date(o.since).toLocaleDateString("ru-RU", { month: "long", year: "numeric" }) : ""],
  ];
  return (
    <div className="cd-back" onClick={onClose} role="presentation">
      <div className="cd" role="dialog" aria-modal="true" aria-label={o.car ?? o.driver} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="cd-x" onClick={onClose} aria-label={t("close")}>✕</button>
        {photos.length > 0 && (
          <div className="cd-gal">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={listingPhotoUrl(photos[i])} alt={o.car ?? ""} className="cd-main" />
            {photos.length > 1 && (
              <>
                <button type="button" className="cd-nav l" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="←">‹</button>
                <button type="button" className="cd-nav r" disabled={i === photos.length - 1} onClick={() => setI(i + 1)} aria-label="→">›</button>
                <div className="cd-thumbs">
                  {photos.map((p, j) => (
                    <button type="button" key={p} className={j === i ? "on" : ""} onClick={() => setI(j)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={listingPhotoUrl(p)} alt="" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <div className="cd-body">
          <h2>{o.car || (o.vehicle ? tj(`v.${o.vehicle}`) : o.driver)}</h2>
          {o.pro && <p style={{ margin: "0 0 6px" }}><span className="tag pro">✓ PRO</span> <span className="muted small">{t("proDriverHint")}</span></p>}
          {o.super && <p style={{ margin: "0 0 6px" }}><span className="tag super">🏅 {t("superDriver")}</span> <span className="muted small">{t("superDriverHint")}</span></p>}
          <p className="cd-price"><b>{money(o.price)}</b> <span className="muted small">{t("perCar")}</span></p>
          {o.note && <p className="acc-quote">{o.note}</p>}
          <dl className="cd-rows">
            {rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          {o.about && <p className="small">{o.about}</p>}
          {!!o.reviews?.length && (
            <div className="cd-reviews">
              <h3>{t("driverReviews")}</h3>
              {o.reviews.map((r, j) => (
                <blockquote key={j}><span className="stars-sm">{"★".repeat(r.rating)}<span className="muted">{"★".repeat(5 - r.rating)}</span></span> <span className="muted small">{new Date(r.date).toLocaleDateString("ru-RU")}</span><br />{r.text}</blockquote>
              ))}
            </div>
          )}
          {!chosen && !waHref && <p className="muted small">{t("carContactsHint")}</p>}
          <div className="acc-actions">
            {canChoose && <button type="button" className="btn" disabled={busy} onClick={onChoose}>{t("choose")}</button>}
            {waHref && <a className="btn wa" href={waHref} target="_blank" rel="noopener" onClick={onWa}>{t("waPro")}</a>}
            {chosen && <span className="tag st-published">{t("chosen")}</span>}
            <button type="button" className="btn ghost" onClick={onClose}>{t("close")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** After the trip (completed by the driver, or its date has come): the tourist rates the driver; can be changed later. */
function RateDriver({ token, driver, mine, onDone }: { token: string; driver: string; mine: { rating: number; text: string | null } | null; onDone: () => void }) {
  const t = useTranslations("tr");
  const [edit, setEdit] = useState(!mine);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [text, setText] = useState(mine?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (location.hash === "#rate") document.getElementById("rate")?.scrollIntoView({ behavior: "smooth" }); }, []);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) { setErr(t("pickStars")); return; }
    setBusy(true); setErr("");
    try { await rpc("rate_driver", { p_token: token, p_rating: rating, p_text: text }); setEdit(false); onDone(); }
    catch { setErr(t("errSend")); }
    setBusy(false);
  }
  return (
    <div className="trip-rate" id="rate">
      <h2>{t("rateTitle", { driver })}</h2>
      {!edit && mine ? (
        <p style={{ margin: 0 }}>
          <span className="stars-lg">{"★".repeat(mine.rating)}<span className="muted">{"★".repeat(5 - mine.rating)}</span></span>
          {mine.text && <span className="acc-quote" style={{ display: "block" }}>{mine.text}</span>}
          <span className="muted small">{t("rateThanks")} </span><button type="button" className="linkbtn" onClick={() => setEdit(true)}>{t("rateChange")}</button>
        </p>
      ) : (
        <form onSubmit={send} className="acc-form">
          <StarPicker value={rating} onChange={setRating} />
          <label>{t("rateText")}<textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("rateTextPh")} /></label>
          {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
          <div><button className="btn" disabled={busy}>{busy ? "…" : t("rateSend")}</button></div>
        </form>
      )}
    </div>
  );
}
