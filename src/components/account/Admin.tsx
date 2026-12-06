"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase, type Claim, type Listing, type ListingPlan, type ListingStatus } from "@/lib/supabase";
import { PLAN_PRICES, formatSom, planPrice } from "@/lib/data";
import { listingPhotoUrl } from "@/lib/drivers";
import { TG_BOT } from "@/lib/transfers";
import { ReportsAdmin } from "./ReportsAdmin";
import { useAccount } from "./useAccount";
import { ListingEditor } from "./ListingEditor";
import { PagesAdmin } from "./PagesAdmin";
import { ReviewsAdmin, type PendingReview } from "./ReviewsAdmin";
import { TransfersAdmin } from "./TransfersAdmin";
import { ListingStats } from "./ListingStats";
import { InquiriesList } from "./InquiriesList";
import { PaymentsAdmin } from "./PaymentsAdmin";
import { RebuildButton } from "./RebuildButton";

type Tab = "stats" | "reports" | "claims" | "pending" | "drivers" | "payments" | "reviews" | "inquiries" | "transfers" | "all" | "admins" | "pages";
const TABS: Tab[] = ["all", "stats", "pages", "claims", "pending", "drivers", "payments", "reviews", "inquiries", "transfers", "reports", "admins"];


export function Admin() {
  const t = useTranslations("account");
  const tj = useTranslations("driverJoin");
  const { session, profile, loading } = useAccount();
  const [tab, setTabState] = useState<Tab>("all");
  // /admin#pages etc. opens a tab directly (links from the dashboard)
  useEffect(() => {
    const fromHash = () => {
      const h = location.hash.slice(1) as Tab;
      if (TABS.includes(h)) setTabState(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const setTab = (x: Tab) => { setTabState(x); history.replaceState(null, "", `#${x}`); };
  const [claims, setClaims] = useState<Claim[]>([]);
  const [drvMode, setDrvMode] = useState<"new" | "all">("new");
  const [pending, setPending] = useState<Listing[]>([]);
  const [revs, setRevs] = useState<PendingReview[]>([]);
  const [counts, setCounts] = useState({ all: 0, pages: 0, admins: 0, reviews: 0, trOpen: 0, trAll: 0, inqNew: 0, inqAll: 0, pay: 0, drivers: 0, repNew: 0 });

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: cs }, { data: ps }, { data: rs }] = await Promise.all([
      sb.from("claims").select("*, listings(name, slug), profiles(email, full_name, phone)").eq("status", "pending").order("created_at"),
      sb.from("listings").select("*").eq("status", "pending").order("created_at"),
      sb.from("reviews").select("*").eq("status", "pending").order("created_at"),
    ]);
    setRevs((rs as PendingReview[]) ?? []);
    // numbers for the other tabs
    const [all, admins, newPages, newReviews, idx, stays, trOpen, trAll, inqNew, inqAll, pay, drivers, reps] = await Promise.all([
      sb.from("listings").select("id", { count: "exact", head: true }),
      sb.from("admin_emails").select("email", { count: "exact", head: true }),
      sb.from("page_overrides").select("path", { count: "exact", head: true }).eq("is_new", true),
      sb.from("reviews").select("id", { count: "exact", head: true }).eq("status", "published"),
      fetch("/content/articles/index.json").then((r) => r.json()).catch(() => []) as Promise<unknown[]>,
      fetch("/content/stays/index.json").then((r) => r.json()).catch(() => []) as Promise<{ reviewCount: number }[]>,
      sb.from("transfer_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
      sb.from("transfer_requests").select("id", { count: "exact", head: true }),
      sb.from("inquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
      sb.from("inquiries").select("id", { count: "exact", head: true }),
      sb.from("plan_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("listings").select("id", { count: "exact", head: true }).eq("kind", "driver").neq("status", "pending"),
      sb.rpc("admin_reports"),
    ]);
    setCounts({
      all: all.count ?? 0, admins: admins.count ?? 0, pages: idx.length + (newPages.count ?? 0),
      reviews: stays.reduce((n, x) => n + (x.reviewCount || 0), 0) + (newReviews.count ?? 0),
      trOpen: trOpen.count ?? 0, trAll: trAll.count ?? 0, inqNew: inqNew.count ?? 0, inqAll: inqAll.count ?? 0, pay: pay.count ?? 0, drivers: drivers.count ?? 0,
      repNew: ((reps.data as { status: string }[] | null) ?? []).filter((x) => x.status === "new").length,
    });
    setClaims((cs as Claim[]) ?? []);
    setPending((ps as Listing[]) ?? []);
    if (!((ps as Listing[]) ?? []).some((l) => l.kind === "driver")) setDrvMode("all");
  }, []);

  const isAdmin = profile?.role === "admin" || profile?.role === "superadmin";
  const isSuper = profile?.role === "superadmin";
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  if (loading) return <p className="muted">…</p>;
  if (!session || !isAdmin) return (
    <div className="acc-box">
      <h1>{t("admin")}</h1>
      <p className="muted">{t("adminOnly")}</p>
      <Link className="btn" href={session ? "/cabinet" : "/login"}>{session ? t("cabinet") : t("loginTitle")}</Link>
    </div>
  );

  async function decideClaim(c: Claim, approve: boolean) {
    const sb = supabase();
    const { error } = approve
      ? await sb.rpc("approve_claim", { claim_id: c.id })
      : await sb.from("claims").update({ status: "rejected" }).eq("id", c.id);
    if (error) alert(error.message); else load();
  }

  async function setReview(id: number, status: "published" | "rejected") {
    const sb = supabase();
    const photos = revs.find((r) => r.id === id)?.photos ?? [];
    const { error } = await sb.from("reviews").update({ status, ...(status === "rejected" ? { photos: [] } : {}) }).eq("id", id);
    // a rejected review's photos are not needed: delete the files too
    if (!error && status === "rejected" && photos.length) await sb.storage.from("review-photos").remove(photos);
    if (error) alert(error.message); else load();
  }

  async function setStatus(l: Listing, status: ListingStatus) {
    const { error } = await supabase().from("listings").update({ status }).eq("id", l.id);
    if (error) alert(error.message); else load();
  }

  return (
    <div className="acc">
      <div className="acc-head">
        <div><h1>{t("admin")}</h1><p className="muted">{session.user.email}</p></div>
        <div className="acc-actions"><RebuildButton /><Link className="btn sm ghost" href="/cabinet">{t("cabinet")}</Link></div>
      </div>
      <div className="acc-tabs">
        <button className={tab === "claims" ? "on" : ""} onClick={() => setTab("claims")}>{t("tabClaims")} ({claims.length})</button>
        <button className={tab === "pending" ? "on" : ""} onClick={() => setTab("pending")}>{t("tabPending")} ({pending.filter((l) => l.kind !== "driver").length})</button>
        <button className={tab === "drivers" ? "on" : ""} onClick={() => setTab("drivers")}>{t("tabDrivers")} ({(() => { const n = pending.filter((l) => l.kind === "driver").length; return `${n ? `${n} / ` : ""}${counts.drivers + n}`; })()})</button>
        <button className={tab === "payments" ? "on" : ""} onClick={() => setTab("payments")}>{t("tabPayments")} ({counts.pay})</button>
        <button className={tab === "reviews" ? "on" : ""} onClick={() => setTab("reviews")}>{t("tabReviews")} ({revs.length ? `${revs.length} / ` : ""}{counts.reviews.toLocaleString("ru-RU")})</button>
        <button className={tab === "inquiries" ? "on" : ""} onClick={() => setTab("inquiries")}>{t("tabInquiries")} ({counts.inqNew ? `${counts.inqNew} / ` : ""}{counts.inqAll})</button>
        <button className={tab === "transfers" ? "on" : ""} onClick={() => setTab("transfers")}>{t("tabTransfers")} ({counts.trOpen ? `${counts.trOpen} / ` : ""}{counts.trAll})</button>
        <button className={tab === "reports" ? "on" : ""} onClick={() => setTab("reports")}>{t("tabReports")}{counts.repNew ? ` (${counts.repNew})` : ""}</button>
        <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>{t("tabAll")} ({counts.all})</button>
        <button className={tab === "stats" ? "on" : ""} onClick={() => setTab("stats")}>{t("tabStats")}</button>
        <button className={tab === "pages" ? "on" : ""} onClick={() => setTab("pages")}>{t("tabPages")} ({counts.pages})</button>
        {isSuper && <button className={tab === "admins" ? "on" : ""} onClick={() => setTab("admins")}>{t("tabAdmins")} ({counts.admins})</button>}
      </div>

      {tab === "reports" && <ReportsAdmin onChange={load} />}

      {tab === "claims" && (
        <section className="acc-sec">
          {claims.length === 0 && <p className="muted">{t("empty")}</p>}
          {claims.map((c) => (
            <div key={c.id} className="acc-card">
              <h3><Link href={`/stays/${c.listings?.slug}`} target="_blank">{c.listings?.name}</Link></h3>
              <p>{c.profiles?.email} {c.profiles?.full_name ? `· ${c.profiles.full_name}` : ""} {c.profiles?.phone ? `· ${c.profiles.phone}` : ""}</p>
              {c.message && <p className="acc-quote">{c.message}</p>}
              <p className="muted small">{new Date(c.created_at).toLocaleString("ru-RU")}</p>
              <div className="acc-actions">
                <button className="btn sm" onClick={() => decideClaim(c, true)}>{t("approve")}</button>
                <button className="btn sm ghost" onClick={() => decideClaim(c, false)}>{t("reject")}</button>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === "drivers" && (
        <div className="sub-nav">
          <a href="#drivers" className={drvMode === "new" ? "on" : ""} onClick={(e) => { e.preventDefault(); setDrvMode("new"); }}>{t("drvNew")} ({pending.filter((l) => l.kind === "driver").length})</a>
          <a href="#drivers" className={drvMode === "all" ? "on" : ""} onClick={(e) => { e.preventDefault(); setDrvMode("all"); }}>{t("drvAll")} ({counts.drivers})</a>
        </div>
      )}
      {tab === "drivers" && drvMode === "all" && <AllDrivers onChange={load} />}

      {(tab === "pending" || (tab === "drivers" && drvMode === "new")) && (
        <section className="acc-sec">
          {pending.filter((l) => (tab === "drivers") === (l.kind === "driver")).length === 0 && <p className="muted">{t("empty")}</p>}
          {pending.filter((l) => (tab === "drivers") === (l.kind === "driver")).map((l) => (
            <div key={l.id} className="acc-card">
              <h3>{l.name} <span className="muted small">({l.kind === "stay" ? t("kindStay") : t("kindDriver")})</span></h3>
              <p className="muted">{[l.data?.village, l.whatsapp, l.phone].filter(Boolean).join(" · ")}</p>
              {l.data?.description && <p className="acc-quote">{l.data.description}</p>}
              {l.kind === "driver" && (
                <>
                  <p className="small">{[l.data?.email, l.data?.company ? t("driverCompany") : null, l.data?.vehicle && tj(`v.${l.data.vehicle}`), l.data?.car, l.data?.seats && `${l.data.seats} ${t("seatsShort")}`, l.data?.drive && tj(`d.${l.data.drive}`), l.data?.plate].filter(Boolean).join(" · ")}</p>
                  {l.data?.languages?.length ? <p className="small muted">{l.data.languages.join(", ")}</p> : null}
                  {l.data?.cities?.length ? <p className="small">{l.data.cities.join(" · ")}</p> : null}
                  {l.data?.photos?.length ? (
                    <div className="review-photos">
                      {l.data.photos.map((k) => {
                        const u = listingPhotoUrl(k);
                        // eslint-disable-next-line @next/next/no-img-element
                        return <a key={k} href={u} target="_blank" rel="noopener"><img src={u} alt="" /></a>;
                      })}
                    </div>
                  ) : null}
                </>
              )}
              <div className="acc-actions">
                <button className="btn sm" onClick={() => setStatus(l, "published")}>{t("publish")}</button>
                <button className="btn sm ghost" onClick={() => setStatus(l, "hidden")}>{t("hide")}</button>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === "reviews" && <ReviewsAdmin uid={session.user.id} pending={revs} onDecide={setReview} total={counts.reviews} />}

      {tab === "transfers" && <TransfersAdmin isSuper={isSuper} />}
      {tab === "stats" && <ListingStats uid={session.user.id} />}
      {tab === "inquiries" && <InquiriesList all />}
      {tab === "payments" && <PaymentsAdmin onChange={load} />}
      {tab === "all" && <AllListings uid={session.user.id} isSuper={isSuper} />}
      {tab === "admins" && isSuper && <Admins />}
      {tab === "pages" && <PagesAdmin uid={session.user.id} />}
    </div>
  );
}

function Admins() {
  const t = useTranslations("account");
  const [rows, setRows] = useState<{ email: string; role: string }[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("admin");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const { data } = await supabase().from("admin_emails").select("email, role").order("email");
    setRows((data as { email: string; role: string }[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!em.includes("@")) return;
    const sb = supabase();
    const { error } = await sb.from("admin_emails").upsert({ email: em, role });
    if (!error) await sb.rpc("set_user_role", { p_email: em, p_role: role }); // if the person has already signed in
    setMsg(error ? error.message : t("adminAdded"));
    setEmail("");
    load();
  }
  async function remove(em: string) {
    if (!confirm(t("adminRemoveConfirm", { email: em }))) return;
    const sb = supabase();
    await sb.from("admin_emails").delete().eq("email", em);
    await sb.rpc("set_user_role", { p_email: em, p_role: "owner" });
    load();
  }

  return (
    <section className="acc-sec">
      <p className="muted">{t("adminsLead")}</p>
      <ul className="acc-list">
        {rows.map((r) => (
          <li key={r.email} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
            <span><b>{r.email}</b> · {t(`role.${r.role}`)}</span>
            <button className="btn sm ghost" onClick={() => remove(r.email)}>{t("remove")}</button>
          </li>
        ))}
      </ul>
      <form className="acc-inline" onSubmit={add} style={{ maxWidth: 640 }}>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" />
        <select value={role} onChange={(e) => setRole(e.target.value)} className="f-search" style={{ maxWidth: 170 }}>
          <option value="admin">{t("role.admin")}</option>
          <option value="superadmin">{t("role.superadmin")}</option>
        </select>
        <button className="btn sm">{t("adminAdd")}</button>
      </form>
      {msg && <p className="muted small">{msg}</p>}
    </section>
  );
}

const PER_PAGE = 30;

function AllListings({ uid, isSuper }: { uid: string; isSuper: boolean }) {
  const t = useTranslations("account");
  const tp = useTranslations("pricing.plans");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Listing[]>([]);
  const [open, setOpen] = useState<{ id: number; mode: "edit" | "plan" } | null>(null);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [plan, setPlan] = useState("");
  const [term, setTerm] = useState("");

  const load = useCallback(async () => {
    let req = supabase().from("listings").select("*", { count: "exact" }).order("name").range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
    const s = term.trim().replace(/[%,()]/g, " ");
    if (s) req = req.ilike("name", `%${s}%`);
    if (status) req = req.eq("status", status);
    if (plan) req = req.eq("plan", plan);
    const { data, count } = await req;
    setRows((data as Listing[]) ?? []);
    setTotal(count ?? 0);
  }, [page, term, status, plan]);

  useEffect(() => { load(); }, [load]);
  const pages = Math.max(1, Math.ceil((total ?? 0) / PER_PAGE));
  const pager = pages > 1 && (
    <div className="acc-actions" style={{ alignItems: "center" }}>
      <button className="btn sm ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>←</button>
      <span className="muted small">{t("pageOf", { n: page + 1, of: pages })}</span>
      <button className="btn sm ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>→</button>
    </div>
  );

  async function setVisible(l: Listing, show: boolean) {
    const { data, error } = await supabase().from("listings").update({ status: show ? "published" : "hidden" }).eq("id", l.id).select().single();
    if (error) alert(error.message); else replace(data as Listing);
  }
  // Migrated listings also live in the site's files: "delete" hides them for good; new ones are removed from the DB.
  async function removeListing(l: Listing) {
    if (!confirm(t("deleteConfirm", { name: l.name }))) return;
    const sb = supabase();
    const { error } = l.legacy_id != null
      ? await sb.from("listings").update({ status: "hidden" }).eq("id", l.id)
      : await sb.from("listings").delete().eq("id", l.id);
    if (error) alert(error.message); else setRows((xs) => (l.legacy_id != null ? xs.map((x) => (x.id === l.id ? { ...x, status: "hidden" } : x)) : xs.filter((x) => x.id !== l.id)));
  }
  const replace = (l: Listing) => setRows((xs) => xs.map((x) => (x.id === l.id ? l : x)));

  return (
    <section className="acc-sec">
      <form className="acc-inline" style={{ flexWrap: "wrap" }} onSubmit={(e) => { e.preventDefault(); setPage(0); setTerm(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("claimSearch")} />
        <select className="f-search" style={{ maxWidth: 180 }} value={status} onChange={(e) => { setPage(0); setStatus(e.target.value); }}>
          <option value="">{t("anyStatus")}</option>
          {["published", "pending", "hidden"].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}
        </select>
        <select className="f-search" style={{ maxWidth: 180 }} value={plan} onChange={(e) => { setPage(0); setPlan(e.target.value); }}>
          <option value="">{t("anyPlan")}</option>
          {["start", "standard", "premium", "driver"].map((x) => <option key={x} value={x}>{tp(`${x}.name`)}</option>)}
        </select>
        <button className="btn sm">{t("find")}</button>
      </form>
      <div className="acc-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="muted small">{total === null ? "…" : t("foundN", { n: total })}</span>
        {pager}
      </div>
      {rows.map((l) => (
        <div key={l.id} className="acc-card">
          <div className="acc-card-head">
            <div>
              <h3>{l.name}</h3>
              <p className="muted small">
                <span className={`tag st-${l.status}`}>{t(`status.${l.status}`)}</span>{" "}
                {tp(`${l.plan}.name`)}{l.plan_until ? ` · ${t("until", { date: new Date(l.plan_until).toLocaleDateString("ru-RU") })}` : ""}
                {" · "}{l.owner_id ? t("hasOwner") : t("noOwner")}
              </p>
            </div>
            <div className="acc-actions">
              <button className="btn sm ghost" onClick={() => setVisible(l, l.status !== "published")}>{l.status === "published" ? t("hide") : t("publish")}</button>
              {isSuper && <button className="btn sm ghost" onClick={() => removeListing(l)}>{t("delete")}</button>}
              <button className="btn sm ghost" onClick={() => setOpen(open?.id === l.id && open.mode === "plan" ? null : { id: l.id, mode: "plan" })}>{t("addPlan")}</button>
              <button className="btn sm" onClick={() => setOpen(open?.id === l.id && open.mode === "edit" ? null : { id: l.id, mode: "edit" })}>{t("edit")}</button>
            </div>
          </div>
          {open?.id === l.id && open.mode === "edit" && <ListingEditor listing={l} onSaved={replace} />}
          {open?.id === l.id && open.mode === "plan" && (
            <PlanForm listing={l} uid={uid} onDone={async () => {
              const { data } = await supabase().from("listings").select("*").eq("id", l.id).single();
              if (data) replace(data as Listing);
              setOpen(null);
            }} />
          )}
        </div>
      ))}
      {pager && <div style={{ justifySelf: "end" }}>{pager}</div>}
    </section>
  );
}

function addMonths(d: Date, n: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r.toISOString().slice(0, 10);
}

/** Records a manual payment; the database trigger then sets the listing's plan and end date. */
function PlanForm({ listing, uid, onDone }: { listing: Listing; uid: string; onDone: () => void }) {
  const t = useTranslations("account");
  const tp = useTranslations("pricing.plans");
  const [plan, setPlan] = useState<Exclude<ListingPlan, "start">>(listing.kind === "driver" ? "driver" : "standard");
  const [period, setPeriod] = useState<"month" | "year">("year");
  const [amount, setAmount] = useState(String(PLAN_PRICES[plan].year));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const from = listing.plan_until && new Date(listing.plan_until) > new Date() && listing.plan === plan ? new Date(listing.plan_until) : new Date();
  const ends = addMonths(from, period === "year" ? 12 : 1);

  function choose(p: typeof plan, per: typeof period) {
    setPlan(p); setPeriod(per); setAmount(String(planPrice(p, per)));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase().from("subscriptions").insert({
      listing_id: listing.id, plan, starts_at: from.toISOString().slice(0, 10), ends_at: ends,
      amount: parseInt(amount.replace(/\D/g, ""), 10) || 0, note: note.trim() || null, created_by: uid,
    });
    setBusy(false);
    if (error) alert(error.message); else onDone();
  }

  return (
    <form onSubmit={save} className="acc-form">
      <div className="acc-row">
        <label>{t("fPlan")}
          <select value={plan} onChange={(e) => choose(e.target.value as typeof plan, period)}>
            {(["standard", "premium", "driver"] as const).map((p) => <option key={p} value={p}>{tp(`${p}.name`)}</option>)}
          </select>
        </label>
        <label>{t("fPeriod")}
          <select value={period} onChange={(e) => choose(plan, e.target.value as typeof period)}>
            <option value="month">{t("month")}</option>
            <option value="year">{t("year")}</option>
          </select>
        </label>
        <label>{t("fAmount")}<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      <label>{t("fNote")}<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="MBank, 27.11" /></label>
      <p className="muted small">{t("planSummary", { plan: tp(`${plan}.name`), until: new Date(ends).toLocaleDateString("ru-RU"), sum: formatSom(parseInt(amount, 10) || 0) })}</p>
      <div className="acc-actions"><button className="btn sm" disabled={busy}>{t("activate")}</button></div>
    </form>
  );
}

interface DriverRow {
  id: number; slug: string; name: string; status: ListingStatus; plan: string; plan_until: string | null; whatsapp: string | null; phone: string | null;
  data: Listing["data"]; created_at: string; email: string | null; owner: string | null; tg: boolean;
  offers: number; completed: number; rating: { avg: number | null; n: number } | null; super: boolean;
  telegram?: string | null; updated_at?: string; owner_phone?: string | null; owner_since?: string; won?: number;
  subs?: { plan: string; starts: string; ends: string; amount: number; note: string | null; at: string }[];
  pay?: { plan: string; period: string; amount: number; method: string | null; note: string | null; status: string; at: string; decided: string | null }[];
  reviews?: { rating: number; text: string | null; at: string; code: string; tourist: string; route: string }[];
  trips?: { code: string; route: string; date: string; status: string; price: number }[];
}

const d = (x?: string | null) => (x ? new Date(x).toLocaleDateString("ru-RU") : "—");

/** Admin → «Водители» → «Все»: every driver with car, plan, trips and rating; publish or hide. */
function AllDrivers({ onChange }: { onChange: () => void }) {
  const t = useTranslations("account");
  const tj = useTranslations("driverJoin");
  const tp = useTranslations("pricing.plans");
  const [rows, setRows] = useState<DriverRow[] | null>(null);
  const [q, setQ] = useState("");
  const [more, setMore] = useState<number | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase().rpc("admin_drivers");
    if (error) alert(error.message);
    setRows((data as DriverRow[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  async function setStatus(r: DriverRow, status: ListingStatus) {
    const { error } = await supabase().from("listings").update({ status }).eq("id", r.id);
    if (error) alert(error.message); else { load(); onChange(); }
  }
  /** Telegram link for a driver who has not connected the bot: sent to the driver's WhatsApp, or copied. */
  async function tgLink(r: DriverRow) {
    const { data, error } = await supabase().rpc("admin_tg_link_for", { p_listing: r.id });
    if (error || !data) { alert(error?.message ?? "error"); return; }
    const link = `https://t.me/${TG_BOT}?start=d${data}`;
    const msg = t("drvTgMsg", { link });
    const wa = (r.whatsapp || r.owner_phone || "").replace(/\D/g, "");
    if (wa) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank");
    else { try { await navigator.clipboard.writeText(msg); } catch {} alert(`${t("drvTgCopied")}\n\n${msg}`); }
  }
  const s = q.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => !s || [r.name, r.email, r.whatsapp, r.data?.car, r.data?.plate].some((x) => x?.toLowerCase().includes(s)));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="acc-sec">
      <div className="acc-inline"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("drvSearch")} /></div>
      <p className="muted small" style={{ margin: 0 }}>{rows ? t("foundN", { n: shown.length }) : "…"}</p>
      {rows?.length === 0 && <p className="muted">{t("empty")}</p>}
      {shown.map((r) => (
        <div key={r.id} className="acc-card">
          <div className="car-card">
            {r.data?.photos?.[0]
              // eslint-disable-next-line @next/next/no-img-element
              ? <a href={listingPhotoUrl(r.data.photos[0])} target="_blank" rel="noopener"><img src={listingPhotoUrl(r.data.photos[0])} alt="" className="car-ph" /></a>
              : <span className="car-ph car-ph-empty">🚐</span>}
            <div className="car-info">
              <h3 style={{ margin: 0 }}>{r.name} {r.super && <span className="tag super">🏅</span>}</h3>
              <p className="small" style={{ margin: "4px 0" }}>
                {[r.data?.vehicle && tj(`v.${r.data.vehicle}`), r.data?.car, r.data?.seats && `${r.data.seats} ${t("seatsShort")}`, r.data?.drive && tj(`d.${r.data.drive}`), r.data?.plate].filter(Boolean).join(" · ")}
              </p>
              <p className="muted small" style={{ margin: "4px 0" }}>
                {[r.email, r.whatsapp && <a key="wa" href={`https://wa.me/${r.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener">WhatsApp {r.whatsapp}</a>, r.tg ? "Telegram ✓" : null]
                  .filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}{x}</span>)}
              </p>
              <p className="small" style={{ margin: "4px 0" }}>
                <span className={`tag st-${r.status}`}>{t(`status.${r.status}`)}</span>{" "}
                {tp(`${r.plan}.name`)}{r.plan_until ? ` · ${t("until", { date: new Date(r.plan_until).toLocaleDateString("ru-RU") })}` : ""}
                {r.plan !== "start" && r.plan_until && r.plan_until < today ? <span className="acc-error"> · {t("drvExpired")}</span> : null}
              </p>
              <p className="small muted" style={{ margin: "4px 0" }}>
                {t("drvStats", { offers: r.offers, completed: r.completed })}
                {r.rating?.n ? ` · ★ ${String(r.rating.avg).replace(".", ",")} (${r.rating.n})` : ""}
              </p>
              {r.data?.cities?.length ? <p className="small muted" style={{ margin: 0 }}>{r.data.cities.join(" · ")}</p> : null}
            </div>
            <div className="acc-actions" style={{ flexDirection: "column", alignItems: "stretch" }}>
              {r.status !== "published" && <button className="btn sm" onClick={() => setStatus(r, "published")}>{t("publish")}</button>}
              {r.status !== "hidden" && <button className="btn sm ghost" onClick={() => setStatus(r, "hidden")}>{t("hide")}</button>}
              {!r.tg && (r.email || r.owner) && <button className="btn sm tg" onClick={() => tgLink(r)} title={t("drvTgHint")}>{t("drvTgLink")}</button>}
              <button className="btn sm ghost" onClick={() => setMore(more === r.id ? null : r.id)}>{more === r.id ? t("close") : t("drvMore")}</button>
            </div>
          </div>
          {more === r.id && <DriverDetails r={r} />}
        </div>
      ))}
    </section>
  );
}

/** Everything about one driver: application data, all photos, plan history, payments, tourists' reviews, trips. */
function DriverDetails({ r }: { r: DriverRow }) {
  const t = useTranslations("account");
  const tj = useTranslations("driverJoin");
  const tp = useTranslations("pricing.plans");
  const tt = useTranslations("tr");
  const lastSub = r.subs?.[0];
  const info: [string, React.ReactNode][] = [
    [t("drvOwner"), [r.owner, r.email].filter(Boolean).join(" · ") || "—"],
    [t("drvContacts"), [r.whatsapp && `WhatsApp ${r.whatsapp}`, r.phone && `${t("drvPhone")} ${r.phone}`, r.owner_phone && r.owner_phone !== r.whatsapp && `${t("drvProfilePhone")} ${r.owner_phone}`, r.telegram && `Telegram ${r.telegram}`, r.tg ? t("drvTgBot") : null].filter(Boolean).join(" · ") || "—"],
    [t("drvType"), r.data?.company ? tt("carCompany") : tt("carSolo")],
    [t("drvCar"), [r.data?.vehicle && tj(`v.${r.data.vehicle}`), r.data?.car, r.data?.seats && `${r.data.seats} ${t("seatsShort")}`, r.data?.drive && tj(`d.${r.data.drive}`), r.data?.plate].filter(Boolean).join(" · ") || "—"],
    [t("drvLangs"), r.data?.languages?.join(", ") || "—"],
    [t("drvPlaces"), r.data?.cities?.length ? r.data.cities.join(", ") : t("drvAllPlaces")],
    [t("drvPlan"), <>{tp(`${r.plan}.name`)}{r.plan_until ? ` · ${t("until", { date: d(r.plan_until) })}` : ""}{lastSub ? ` · ${t("drvPlanUpdated", { date: d(lastSub.at) })}` : ""}</>],
    [t("drvDates"), t("drvDatesText", { created: d(r.created_at), updated: d(r.updated_at), since: d(r.owner_since) })],
    [t("drvTrips"), t("drvTripsText", { offers: r.offers, won: r.won ?? 0, completed: r.completed })],
    [t("drvRating"), r.rating?.n ? `★ ${String(r.rating.avg).replace(".", ",")} (${r.rating.n})${r.super ? ` · 🏅 ${tt("superDriver")}` : ""}` : t("drvNoRating")],
  ];
  return (
    <div className="drv-more">
      <dl className="cd-rows">{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {r.data?.photos && r.data.photos.length > 1 && (
        <div className="review-photos">
          {r.data.photos.map((k) => {
            const u = listingPhotoUrl(k);
            // eslint-disable-next-line @next/next/no-img-element
            return <a key={k} href={u} target="_blank" rel="noopener"><img src={u} alt="" /></a>;
          })}
        </div>
      )}

      <h4>{t("drvSubs")} ({r.subs?.length ?? 0})</h4>
      {r.subs?.length ? (
        <table className="drv-table"><thead><tr><th>{t("drvPlan")}</th><th>{t("drvPeriod")}</th><th>{t("drvAmount")}</th><th>{t("drvAdded")}</th><th>{t("drvNote")}</th></tr></thead>
          <tbody>{r.subs.map((x, i) => <tr key={i}><td>{tp(`${x.plan}.name`)}</td><td>{d(x.starts)} – {d(x.ends)}</td><td>{x.amount.toLocaleString("ru-RU")} сом</td><td>{d(x.at)}</td><td className="muted">{x.note ?? ""}</td></tr>)}</tbody>
        </table>
      ) : <p className="muted small">{t("drvNoSubs")}</p>}

      <h4>{t("drvPays")} ({r.pay?.length ?? 0})</h4>
      {r.pay?.length ? (
        <table className="drv-table"><thead><tr><th>{t("drvAdded")}</th><th>{t("drvPlan")}</th><th>{t("drvAmount")}</th><th>{t("drvStatus")}</th><th>{t("drvNote")}</th></tr></thead>
          <tbody>{r.pay.map((x, i) => <tr key={i}><td>{d(x.at)}</td><td>{tp(`${x.plan}.name`)} · {x.period === "year" ? t("drvYear") : t("drvMonth")}</td><td>{x.amount.toLocaleString("ru-RU")} сом</td>
            <td><span className={`tag ${x.status === "activated" ? "st-published" : x.status === "pending" ? "st-pending" : "st-hidden"}`}>{t(`payStatus.${x.status}`)}</span>{x.decided ? ` ${d(x.decided)}` : ""}</td>
            <td className="muted">{[x.method, x.note].filter(Boolean).join(" · ")}</td></tr>)}</tbody>
        </table>
      ) : <p className="muted small">{t("drvNoPays")}</p>}

      <h4>{t("drvReviews")} ({r.reviews?.length ?? 0})</h4>
      {r.reviews?.length ? r.reviews.map((x, i) => (
        <blockquote key={i} className="drv-review">
          <span className="stars-sm">{"★".repeat(x.rating)}<span className="muted">{"★".repeat(5 - x.rating)}</span></span>{" "}
          <span className="muted small">{d(x.at)} · {x.tourist} · {x.code} · {x.route}</span>
          {x.text && <div>{x.text}</div>}
        </blockquote>
      )) : <p className="muted small">{t("drvNoReviews")}</p>}

      <h4>{t("drvTripsList")} ({r.trips?.length ?? 0})</h4>
      {r.trips?.length ? (
        <table className="drv-table"><thead><tr><th>{t("drvDate")}</th><th>{t("drvRoute")}</th><th>{t("drvAmount")}</th><th>{t("drvStatus")}</th></tr></thead>
          <tbody>{r.trips.map((x) => <tr key={x.code}><td>{d(x.date)}</td><td>{x.code} · {x.route}</td><td>{x.price.toLocaleString("ru-RU")} сом</td><td>{t(`trStatus.${x.status}`)}</td></tr>)}</tbody>
        </table>
      ) : <p className="muted small">{t("drvNoTrips")}</p>}
    </div>
  );
}
