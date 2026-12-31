"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase, type Listing } from "@/lib/supabase";
import { NO_PEAK, PLAN_PRICES, formatSom, isKarakol, isPeakMonth, planPrice, yearSaving, type Plan } from "@/lib/data";
import agency from "@/lib/agency.json";
import { useAccount } from "./useAccount";

type Paid = Exclude<Plan, "start">;
const PAYMENTS = (agency as { payments?: { name: string; details: string; holder?: string; qr?: string; link?: string }[] }).payments ?? [];
const WA = agency.whatsapp.replace(/\D/g, "");

/**
 * Buying a plan: listing → plan → period → how to pay → "I have paid" (plan_requests, 0022). The admin checks the
 * payment and activates the plan; the request status shows in the dashboard.
 */
export function PlanPurchase() {
  const t = useTranslations("planBuy");
  const tp = useTranslations("pricing.plans");
  const q = useSearchParams();
  const { session, loading } = useAccount();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const wantPlan = q.get("plan");
  const [slug, setSlug] = useState(q.get("listing") ?? "");
  const [plan, setPlan] = useState<Paid>((q.get("plan") as Paid) || "standard");
  const [period, setPeriod] = useState<"month" | "year">(q.get("period") === "month" ? "month" : "year");
  const [method, setMethod] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!session) return;
    supabase().from("listings").select("*").eq("owner_id", session.user.id).order("name").then(({ data }) => {
      const ls = (data as Listing[]) ?? [];
      setListings(ls);
      // no ?listing=: take the first listing the asked plan fits (a host with rental cars clicking «Стандарт» gets a stay, not a car)
      const kind = wantPlan === "driver" ? "driver" : wantPlan === "rental" ? "rental" : wantPlan ? "stay" : null;
      setSlug((s) => s || (kind && ls.find((l) => l.kind === kind)?.slug) || ls[0]?.slug || "");
    });
  }, [session, wantPlan]);

  const listing = useMemo(() => listings?.find((l) => l.slug === slug), [listings, slug]);
  // drivers buy the driver plan, hosts standard / premium
  // guests (no listing yet) see the family of the plan they picked on /pricing
  const kind = listing?.kind ?? (plan === "driver" ? "driver" : plan === "rental" ? "rental" : "stay");
  const plans: Paid[] = kind === "driver" ? ["driver"] : kind === "rental" ? ["rental"] : ["standard", "premium"];
  useEffect(() => { if (listing && !plans.includes(plan)) setPlan(plans[0]); }, [listing]); // eslint-disable-line react-hooks/exhaustive-deps
  // super drivers (10+ completed trips, rating 4.5+) get 10% off the driver plan (0025_tourists_ratings.sql)
  const [superDriver, setSuperDriver] = useState(false);
  useEffect(() => {
    if (session) supabase().rpc("my_driver_stats").then(({ data }) => setSuperDriver(!!(data as { super?: boolean } | null)?.super));
  }, [session]);
  const discount = plan === "driver" && superDriver;
  // the new period starts today, or the day after the current paid plan ends (decide_plan_request extends it)
  const start = useMemo(() => {
    const today = new Date();
    const until = listing && listing.plan !== "start" && listing.plan_until ? new Date(`${listing.plan_until}T12:00:00`) : null;
    if (until) until.setDate(until.getDate() + 1);
    return until && until > today ? until : today;
  }, [listing]);
  // the stay's village sets the peak months (Karakol differs); migrated stays keep it in the static search index
  const [village, setVillage] = useState<string | null>(null);
  useEffect(() => {
    if (!listing || listing.kind !== "stay") return;
    const v = (listing.data as { village?: string } | null)?.village;
    if (v) { setVillage(v); return; }
    fetch("/search-index.json").then((r) => r.json()).then((xs: { u: string; s: string }[]) => {
      const s = xs.find((x) => x.u === `/stays/${listing.slug}`)?.s;
      setVillage(s === "Каракол" ? "karakol" : null);
    }).catch(() => {});
  }, [listing]);
  const price = (per: "month" | "year") => planPrice(plan, per, start, village);
  const amount = discount ? Math.round(price(period) * 0.9) : price(period);
  const save = yearSaving(plan, village);
  const peak = !NO_PEAK.includes(plan) && isPeakMonth(start, village);

  async function paid(e: React.FormEvent) {
    e.preventDefault();
    if (!listing || !session) return;
    setState("busy"); setErr("");
    const { error } = await supabase().from("plan_requests").insert({
      listing_id: listing.id, user_id: session.user.id, plan, period, amount, method: method || null, note: note.trim() || null,
    });
    if (error) { setState("idle"); setErr(error.message); } else setState("done");
  }

  if (loading) return <p className="muted">…</p>;
  // guests see plans and prices first; sign-up is the last step (owner, Dec 2026)
  const next = encodeURIComponent(`/cabinet/plan?plan=${plan}&period=${period}`);
  if (session && listings === null) return <p className="muted">…</p>;
  if (session && listings && !listings.length) return (
    <div className="acc-box">
      <h1>{t("title")}</h1>
      <p className="muted">{t("noListings")}</p>
      <Link className="btn" href="/cabinet">{t("toCabinet")}</Link>
    </div>
  );
  if (state === "done") return (
    <div className="acc-box">
      <h1>{t("doneTitle")}</h1>
      <p>{t("doneText", { plan: tp(`${plan}.name`), name: listing?.name ?? "" })}</p>
      <Link className="btn" href="/cabinet">{t("toCabinet")}</Link>
    </div>
  );

  const waText = t("waText", { plan: tp(`${plan}.name`), period: t(period), amount: formatSom(amount), name: listing?.name ?? "" });
  return (
    <form className="acc-form plan-buy" onSubmit={paid}>
      <h1 style={{ margin: 0 }}>{t("title")}</h1>
      {listings && listings.length > 1 && (
        <label>{t("listing")}
          <select value={slug} onChange={(e) => setSlug(e.target.value)}>
            {listings.map((l) => <option key={l.slug} value={l.slug}>{l.name}</option>)}
          </select>
        </label>
      )}
      {listing && listing.plan !== "start" && listing.plan_until && (
        <p className="notice" style={{ margin: 0 }}>{t("current", { plan: tp(`${listing.plan}.name`), date: new Date(listing.plan_until).toLocaleDateString("ru-RU") })}</p>
      )}
      <div className="plan-pick">
        {plans.map((p) => (
          <button type="button" key={p} className={`plan-opt${plan === p ? " on" : ""}`} onClick={() => setPlan(p)}>
            <b>{tp(`${p}.name`)}</b><span className="muted small">{tp(`${p}.who`)}</span>
          </button>
        ))}
      </div>
      <div className="plan-pick">
        {(["month", "year"] as const).map((per) => (
          <button type="button" key={per} className={`plan-opt${period === per ? " on" : ""}`} onClick={() => setPeriod(per)}>
            <b>{discount ? <><s className="muted">{formatSom(price(per))}</s> {formatSom(Math.round(price(per) * 0.9))}</> : formatSom(price(per))} сом</b>
            <span className="muted small">{t(per)}{per === "year" && save > 0 ? ` · ${t("save", { sum: formatSom(save) })}` : ""}</span>
          </button>
        ))}
      </div>

      {discount && <p className="notice" style={{ margin: 0 }}>🏅 {t("superDiscount")}</p>}
      {period === "month" && !NO_PEAK.includes(plan) && (
        <p className="muted small" style={{ margin: 0 }}>{peak ? t("peakNow", { base: formatSom(PLAN_PRICES[plan].month) }) : t("peakLater", { price: formatSom(PLAN_PRICES[plan].month * 2), months: t(isKarakol(village) ? "peakKarakol" : "peakLake") })}</p>
      )}
      {!session ? (
        <div className="acc-card pay-box">
          <h2 style={{ margin: 0, fontSize: 20 }}>{t("guestTitle")}</h2>
          <p style={{ margin: 0 }}>{t(plan === "driver" ? "guestTextDriver" : "guestText", { amount: formatSom(amount) })}</p>
          <div className="acc-actions">
            {plan === "driver"
              ? <Link className="btn" href="/become-driver#apply">{t("register")}</Link>
              : <Link className="btn" href={`/register?role=owner&next=${next}`}>{t("register")}</Link>}
            <Link className="btn ghost" href={`/login?next=${next}`}>{t("login")}</Link>
          </div>
        </div>
      ) : <>
      <div className="acc-card pay-box">
        <h2 style={{ margin: 0, fontSize: 20 }}>{t("howToPay", { amount: formatSom(amount) })}</h2>
        {PAYMENTS.length ? (
          <ul className="pay-list">
            {PAYMENTS.map((m) => (
              <li key={m.name}>
                <b>{m.name}</b> {m.details && <span className="pay-details">{m.details}</span>}{m.holder ? <span className="muted"> · {m.holder}</span> : null}
                {m.qr && (<>
                  <p className="small" style={{ margin: "4px 0 0" }}>{t("qrHint", { amount: formatSom(amount) })}</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.qr} alt={`QR ${m.name}`} className="pay-qr" width={220} height={220} />
                  {m.link && <a className="btn sm" href={m.link} target="_blank" rel="noopener">{t("qrOpen")}</a>}
                </>)}
              </li>
            ))}
          </ul>
        ) : <p style={{ margin: 0 }}>{t("noDetails")}</p>}
        <a className="btn ghost" href={`https://wa.me/${WA}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener">{PAYMENTS.length ? t("askWa") : t("getDetailsWa")}</a>
      </div>

      <div className="acc-row">
        <label>{t("method")}
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="">—</option>
            {["QR", "MBank", "Элсом", "О!Деньги", t("other")].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label>{t("note")}<input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePh")} /></label>
      </div>
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn" disabled={state === "busy" || !listing}>{state === "busy" ? "…" : t("paid", { amount: formatSom(amount) })}</button>
      <p className="muted small" style={{ margin: 0 }}>{t("paidHint")}</p>
      </>}
    </form>
  );
}
