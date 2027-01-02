"use client";
import { InquiriesList } from "./InquiriesList";
import { StayChats } from "./StayChats";
import { listingPhotoUrl } from "@/lib/drivers";
import { placeLabel } from "@/lib/transfers";
import agency from "@/lib/agency.json";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase, makeSlug, type Claim, type Listing } from "@/lib/supabase";
import { useAccount } from "./useAccount";
import { ListingEditor } from "./ListingEditor";
import { DriverRequests } from "./DriverRequests";
import { MyTripsList } from "../MyTrips";
import { RentalEditor } from "./RentalEditor";
import { useSearchParams } from "next/navigation";
import { withExtraVillages } from "@/lib/villages-extra";

const STAY_TYPE_KEYS = ["guest", "cottage", "pansionat", "minipansionat", "hotel", "apartment", "resort", "sanatorium", "yurt"] as const;

const AGENCY_WA = agency.whatsapp.replace(/\D/g, "");

export function Cabinet() {
  const t = useTranslations("account");
  const tp = useTranslations("pricing.plans");
  const tj = useTranslations("driverJoin");
  const tr = useTranslations("rent");
  const locale = useLocale();
  const { session, profile, loading } = useAccount();
  const [listings, setListings] = useState<Listing[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [clicks, setClicks] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<number | null>(null);
  const q = useSearchParams();
  const [addRental, setAddRental] = useState(q.get("add") === "rental");

  const load = useCallback(async (uid: string) => {
    const sb = supabase();
    const [{ data: ls }, { data: cs }] = await Promise.all([
      sb.from("listings").select("*").eq("owner_id", uid).order("name"),
      sb.from("claims").select("*, listings(name, slug)").eq("user_id", uid).order("created_at", { ascending: false }),
    ]);
    const mine = (ls as Listing[]) ?? [];
    setListings(mine);
    setClaims((cs as Claim[]) ?? []);
    if (mine.length) {
      const since = new Date(Date.now() - 30 * 864e5).toISOString();
      const { data: cl } = await sb.from("contact_clicks").select("listing_slug").in("listing_slug", mine.map((l) => l.slug)).gte("created_at", since);
      const n: Record<string, number> = {};
      for (const c of (cl ?? []) as { listing_slug: string }[]) n[c.listing_slug] = (n[c.listing_slug] ?? 0) + 1;
      setClicks(n);
    }
  }, []);

  // plan payments waiting for the admin, per listing
  const [payPending, setPayPending] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!session) return;
    supabase().from("plan_requests").select("listing_id").eq("user_id", session.user.id).eq("status", "pending")
      .then(({ data }) => setPayPending(new Set(((data as { listing_id: number }[]) ?? []).map((r) => r.listing_id))));
  }, [session]);

  // admins: what is waiting for them, shown on the dashboard tiles
  const [todo, setTodo] = useState<Record<string, number>>({});
  useEffect(() => {
    if (profile?.role !== "admin" && profile?.role !== "superadmin") return;
    const sb = supabase();
    const n = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
    Promise.all([
      n(sb.from("claims").select("id", { count: "exact", head: true }).eq("status", "pending")),
      n(sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending").neq("kind", "driver")),
      n(sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending").eq("kind", "driver")),
      n(sb.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending")),
      n(sb.from("transfer_requests").select("id", { count: "exact", head: true }).eq("status", "open")),
      n(sb.from("inquiries").select("id", { count: "exact", head: true }).eq("status", "new")),
      n(sb.from("plan_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
    ]).then(([claims, pending, drivers, reviews, transfers, inquiries, payments]) => setTodo({ claims, pending, drivers, reviews, transfers, inquiries, payments }));
  }, [profile]);

  // a driver who applied on /become-driver before having an account: link the application first
  useEffect(() => {
    if (!session) return;
    supabase().rpc("claim_driver_applications").then(() => load(session.user.id), () => load(session.user.id));
  }, [session, load]);

  if (loading) return <p className="muted">…</p>;
  // a guest from /arenda-avto fills the car in first; sign-up is the last step (RentalEditor keeps a draft)
  if (!session && addRental) return (
    <div className="acc-card" id="rentals" style={{ maxWidth: 820, margin: "0 auto" }}>
      <h1 style={{ marginTop: 0 }}>{t("addRental")}</h1>
      <p className="muted">{tr("guestHint")}</p>
      <RentalEditor onSaved={() => {}} />
      <p className="muted small">{tr("guestHaveAccount")} <Link href="/login?next=%2Fcabinet%3Fadd%3Drental">{t("loginTitle")}</Link></p>
    </div>
  );
  if (!session) return (
    <div className="acc-box">
      <h1>{t("cabinet")}</h1>
      <p className="muted">{t("needLogin")}</p>
      <Link className="btn" href={addRental ? "/login?next=%2Fcabinet%3Fadd%3Drental" : "/login"}>{t("loginTitle")}</Link>
    </div>
  );

  const isAdmin = profile?.role === "admin" || profile?.role === "superadmin";
  const adminHref = locale === "ru" ? "/admin" : `/${locale}/admin`;
  const replace = (l: Listing) => setListings((xs) => xs.map((x) => (x.id === l.id ? l : x)));
  const cars = listings.filter((l) => l.kind === "driver");
  const stays = listings.filter((l) => l.kind === "stay");
  const rentals = listings.filter((l) => l.kind === "rental");
  // drivers see their cars; the "find your guest house / add a listing" blocks are for hosts
  const isDriver = profile?.role === "driver" || (cars.length > 0 && stays.length === 0);
  // tourists: their transfer requests; host blocks only once they own or claim something
  const isTourist = profile?.role === "tourist" && listings.length === 0 && claims.length === 0;

  return (
    <div className="acc">
      <div className="acc-head">
        <div>
          <h1>{t("cabinet")}</h1>
          <p className="muted">{session.user.email}</p>
        </div>
        <div className="acc-actions">
          {(profile?.role === "admin" || profile?.role === "superadmin") && <Link className="btn sm sand" href="/admin">{t("admin")}</Link>}
          <button className="btn sm ghost" onClick={() => supabase().auth.signOut()}>{t("signOut")}</button>
        </div>
      </div>

      {isAdmin && (
        <section className="acc-sec">
          <h2>{t("manageSite")}</h2>
          <div className="admin-tiles">
            {([["payments", "tabPayments"], ["pending", "tabPending"], ["drivers", "tabDrivers"], ["claims", "tabClaims"], ["reviews", "tabReviews"], ["inquiries", "tabInquiries"], ["transfers", "tabTransfers"], ["stats", "tabStats"], ["all", "tabAll"], ["pages", "tabPages"]] as const).map(([h, k]) => (
              <a key={h} className={`admin-tile${todo[h] ? " has-todo" : ""}`} href={`${adminHref}#${h}`}>
                {t(k)}{todo[h] ? <span className="nav-count">{todo[h]}</span> : null}
              </a>
            ))}
            {profile?.role === "superadmin" && <a className="admin-tile" href={`${adminHref}#admins`}>{t("tabAdmins")}</a>}
          </div>
        </section>
      )}

      {isDriver && cars.length > 0 && <DriverRequests listing={cars.find((l) => l.status === "published") ?? cars[0]} tgOn={!!profile?.tg_chat_id} />}

      {(isDriver || cars.length > 0) && (
        <section className="acc-sec" id="cars" style={{ scrollMarginTop: 90 }}>
          <div className="acc-head" style={{ marginBottom: 0 }}>
            <h2 style={{ margin: 0 }}>{t("myCars")}</h2>
            {(cars.length === 0 || cars.some((l) => l.data?.company)) && <Link className="btn sm ghost" href="/become-driver#apply">{t("addCar")}</Link>}
          </div>
          {cars.length === 0 && <p className="muted">{t("noCars")}</p>}
          {cars.map((l) => (
            <div key={l.id} className="acc-card">
              <div className="car-card">
                {l.data?.photos?.[0]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={listingPhotoUrl(l.data.photos[0])} alt="" className="car-ph" />
                  : <span className="car-ph car-ph-empty">🚐</span>}
                <div className="car-info">
                  <h3 style={{ margin: 0 }}>{l.data?.car || l.name}</h3>
                  <p className="muted small" style={{ margin: "4px 0" }}>
                    {[l.data?.vehicle && tj(`v.${l.data.vehicle}`), l.data?.year, l.data?.seats && `${l.data.seats} ${t("seatsShort")}`, l.data?.drive && tj(`d.${l.data.drive}`), l.data?.plate].filter(Boolean).join(" · ")}
                  </p>
                  <p className="muted small" style={{ margin: 0 }}>
                    <span className={`tag st-${l.status}`}>{t(`status.${l.status}`)}</span>{" "}
                    {tp(`${l.plan}.name`)}{l.plan_until ? ` · ${t("until", { date: new Date(l.plan_until).toLocaleDateString("ru-RU") })}` : ""}
                  </p>
                  {l.status === "pending" && <p className="small" style={{ margin: "6px 0 0" }}>{t("carPending")}</p>}
                  {payPending.has(l.id) ? <p className="small" style={{ margin: "6px 0 0" }}><span className="tag st-pending">{t("payPending")}</span></p>
                    : <Link className="btn sm ghost" style={{ marginTop: 8 }} href={`/cabinet/plan?listing=${l.slug}&plan=driver`}>{l.plan === "start" ? t("buyPlan") : t("extendPlan")}</Link>}
                  {l.data?.cities?.length ? (
                    <p className="small" style={{ margin: "6px 0 0" }}><b>{t("carPlaces")}:</b> {l.data.cities.map((c) => placeLabel(c, locale)).join(", ")}</p>
                  ) : null}
                </div>
                <button className="btn sm" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? t("close") : t("edit")}</button>
              </div>
              {open === l.id && <ListingEditor listing={l} onSaved={replace} />}
            </div>
          ))}
          <p className="muted small">
            {t("payHint")}{" "}
            <a href={`https://wa.me/${AGENCY_WA}?text=${encodeURIComponent(t("payTextDriver", { names: cars.map((l) => [l.data?.car || l.name, l.data?.plate].filter(Boolean).join(" ")).join(", ") || "—", email: session.user.email ?? "" }))}`} target="_blank" rel="noopener">WhatsApp</a>
            {" · "}<Link href="/become-driver#plan">{t("plansLink")}</Link>
          </p>
        </section>
      )}

      {(rentals.length > 0 || addRental) && (
        <section className="acc-sec" id="rentals" style={{ scrollMarginTop: 90 }}>
          <div className="acc-head" style={{ marginBottom: 0 }}>
            <h2 style={{ margin: 0 }}>{t("myRentals")}</h2>
            {!addRental && <button className="btn sm ghost" onClick={() => setAddRental(true)}>{t("addRental")}</button>}
          </div>
          <p className="muted small">{t("rentalsHint")} <Link href="/arenda-avto">{t("rentalsCatalog")}</Link></p>
          {addRental && (
            <div className="acc-card">
              <h3 style={{ marginTop: 0 }}>{t("addRental")}</h3>
              <RentalEditor uid={session.user.id} onSaved={(l) => { setListings((xs) => [...xs, l]); setAddRental(false); setOpen(l.id); }} onCancel={() => setAddRental(false)} />
            </div>
          )}
          {rentals.map((l) => (
            <div key={l.id} className="acc-card">
              <div className="car-card">
                {l.data?.photos?.[0]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={listingPhotoUrl(l.data.photos[0])} alt="" className="car-ph" />
                  : <span className="car-ph car-ph-empty">🚙</span>}
                <div className="car-info">
                  <h3 style={{ margin: 0 }}>{[l.name, l.data?.year].filter(Boolean).join(" ")}</h3>
                  <p className="muted small" style={{ margin: "4px 0" }}>
                    {[l.data?.firm, l.data?.price ? (l.data.currency === "KGS" ? `${l.data.price} сом` : `$${l.data.price}`) : null].filter(Boolean).join(" · ")}
                    {" · "}{t("clicks30", { n: clicks[l.slug] ?? 0 })}
                  </p>
                  <p className="muted small" style={{ margin: 0 }}>
                    <span className={`tag st-${l.status}`}>{t(`status.${l.status}`)}</span>{" "}
                    {tp(`${l.plan}.name`)}{l.plan_until ? ` · ${t("until", { date: new Date(l.plan_until).toLocaleDateString("ru-RU") })}` : ""}
                  </p>
                  {l.status === "pending" && <p className="small" style={{ margin: "6px 0 0" }}>{t("rentalPending")}</p>}
                  {payPending.has(l.id) ? <p className="small" style={{ margin: "6px 0 0" }}><span className="tag st-pending">{t("payPending")}</span></p>
                    : <Link className="btn sm ghost" style={{ marginTop: 8 }} href={`/cabinet/plan?listing=${l.slug}&plan=rental`}>{l.plan === "start" ? t("buyPlan") : t("extendPlan")}</Link>}
                </div>
                <button className="btn sm" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? t("close") : t("edit")}</button>
              </div>
              {open === l.id && <RentalEditor uid={session.user.id} listing={l} onSaved={replace} />}
            </div>
          ))}
        </section>
      )}

      {(isTourist || profile?.role === "tourist") && (
        <section className="acc-sec" id="trips">
          <div className="acc-head" style={{ marginBottom: 0 }}>
            <h2 style={{ margin: 0 }}>{t("myTransfers")}</h2>
            <Link className="btn sm" href="/transfers">{t("newTransfer")}</Link>
          </div>
          <MyTripsList title={false} />
          <p className="muted small">{t("myTransfersHint")}</p>
        </section>
      )}

      <StayChats />

      {stays.length > 0 && <InquiriesList names={Object.fromEntries(stays.map((l) => [l.slug, l.name]))} />}

      {((!isDriver && !isTourist) || stays.length > 0) && <section className="acc-sec">
        <h2>{t("myListings")}</h2>
        {stays.length === 0 && <p className="muted">{t("noListings")}</p>}
        {stays.map((l) => (
          <div key={l.id} className="acc-card">
            <div className="acc-card-head">
              <div>
                <h3>{l.name}</h3>
                <p className="muted">
                  <span className={`tag st-${l.status}`}>{t(`status.${l.status}`)}</span>{" "}
                  {tp(`${l.plan}.name`)}{l.plan_until ? ` · ${t("until", { date: new Date(l.plan_until).toLocaleDateString("ru-RU") })}` : ""}
                  {" · "}{t("clicks30", { n: clicks[l.slug] ?? 0 })}
                </p>
              </div>
              <div className="acc-actions">
                {l.status === "published" && l.kind === "stay" && l.legacy_id != null && <Link className="btn sm ghost" href={`/stays/${l.slug}`}>{t("view")}</Link>}
                {payPending.has(l.id) ? <span className="tag st-pending">{t("payPending")}</span>
                  : <Link className="btn sm ghost" href={`/cabinet/plan?listing=${l.slug}`}>{l.plan === "start" ? t("buyPlan") : t("extendPlan")}</Link>}
                <button className="btn sm" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? t("close") : t("edit")}</button>
              </div>
            </div>
            {open === l.id && <ListingEditor listing={l} onSaved={replace} />}
          </div>
        ))}
        <p className="muted small">
          {t("payHint")}{" "}
          <a href={`https://wa.me/${AGENCY_WA}?text=${encodeURIComponent(t("payTextHost", { names: stays.map((l) => `«${l.name}»`).join(", ") || "—", email: session.user.email ?? "" }))}`} target="_blank" rel="noopener">WhatsApp</a>
          {" · "}<Link href="/pricing">{t("plansLink")}</Link>
        </p>
      </section>}

      {!isDriver && cars.length > 0 && <DriverRequests listing={cars.find((l) => l.status === "published") ?? cars[0]} tgOn={!!profile?.tg_chat_id} />}

      {claims.length > 0 && (
        <section className="acc-sec">
          <h2>{t("myClaims")}</h2>
          <ul className="acc-list">
            {claims.map((c) => (
              <li key={c.id}>{c.listings?.name} — <span className={`tag cl-${c.status}`}>{t(`claim.${c.status}`)}</span></li>
            ))}
          </ul>
        </section>
      )}

      {isTourist && <p className="muted small">{t("touristHostHint")} <Link href="/pricing">{t("plansLink")}</Link></p>}
      {!isDriver && !isTourist && <ClaimSearch uid={session.user.id} claimed={claims.map((c) => c.listing_id)} onDone={() => load(session.user.id)} />}
      {!isDriver && !isTourist && <NewListing uid={session.user.id} onDone={() => load(session.user.id)} />}
      {rentals.length === 0 && !addRental && !isTourist && (
        <p className="muted small">{t("rentalOffer")} <button className="linkbtn" onClick={() => setAddRental(true)}>{t("addRental")}</button></p>
      )}
    </div>
  );
}

function ClaimSearch({ uid, claimed, onDone }: { uid: string; claimed: number[]; onDone: () => void }) {
  const t = useTranslations("account");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Pick<Listing, "id" | "name" | "slug">[] | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // from a stay page («Это ваш объект?»): /cabinet?claim=<slug> → that stay is found and picked
  useEffect(() => {
    const slug = new URLSearchParams(location.search).get("claim");
    if (!slug) return;
    supabase().from("listings").select("id, name, slug").is("owner_id", null).eq("slug", slug).maybeSingle().then(({ data }) => {
      if (!data) return;
      setFound([data as Pick<Listing, "id" | "name" | "slug">]); setPick((data as Listing).id); setQ((data as Listing).name);
      setTimeout(() => document.getElementById("claim")?.scrollIntoView({ behavior: "smooth" }), 300);
    });
  }, []);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim().replace(/[%,()]/g, " ");
    if (term.length < 2) return;
    const { data } = await supabase().from("listings").select("id, name, slug").is("owner_id", null).eq("kind", "stay").ilike("name", `%${term}%`).order("name").limit(15);
    setFound((data as Pick<Listing, "id" | "name" | "slug">[]) ?? []);
  }

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    if (pick == null) return;
    setBusy(true);
    const { error } = await supabase().from("claims").insert({ listing_id: pick, user_id: uid, message: message.trim() || null });
    setBusy(false);
    if (error) setMsg(error.code === "23505" ? t("claimDup") : error.message);
    else { setMsg(t("claimSent")); setPick(null); setMessage(""); onDone(); }
  }

  return (
    <section className="acc-sec" id="claim">
      <h2>{t("claimTitle")}</h2>
      <p className="muted">{t("claimLead")}</p>
      <form onSubmit={search} className="acc-inline">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("claimSearch")} />
        <button className="btn sm">{t("find")}</button>
      </form>
      {found && found.length === 0 && <p className="muted">{t("nothingFound")}</p>}
      {found && found.length > 0 && (
        <ul className="acc-list">
          {found.map((l) => (
            <li key={l.id}>
              <Link href={`/stays/${l.slug}`} target="_blank">{l.name}</Link>{" "}
              {claimed.includes(l.id)
                ? <span className="muted">— {t("claim.pending")}</span>
                : <button className="linkbtn" onClick={() => { setPick(l.id); setMsg(""); }}>{t("thisIsMine")}</button>}
              {pick === l.id && (
                <form onSubmit={claim} className="acc-form">
                  <label>{t("claimMessage")}<textarea rows={3} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("claimPlaceholder")} /></label>
                  <div className="acc-actions"><button className="btn sm" disabled={busy}>{t("sendClaim")}</button></div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="muted">{msg}</p>}
    </section>
  );
}

function NewListing({ uid, onDone }: { uid: string; onDone: () => void }) {
  const t = useTranslations("account");
  const [show, setShow] = useState(false);
  const tt = useTranslations("types");
  const locale = useLocale();
  const [f, setF] = useState({ name: "", kind: "stay", type: "guest", village: "", whatsapp: "", phone: "", priceFrom: "", description: "", car: "", year: "", seats: "", plate: "" });
  const [villages, setVillages] = useState<{ slug: string; name: Record<string, string> }[]>([]);
  useEffect(() => {
    if (show && !villages.length) fetch("/content/villages.json").then((r) => r.json()).then((xs) => setVillages(withExtraVillages(xs))).catch(() => {});
  }, [show, villages.length]);
  // the WhatsApp given at registration
  useEffect(() => {
    if (!show) return;
    supabase().from("profiles").select("phone").eq("id", uid).maybeSingle().then(({ data }) => {
      const ph = (data as { phone: string | null } | null)?.phone;
      if (ph) setF((x) => (x.whatsapp ? x : { ...x, whatsapp: ph }));
    });
  }, [show, uid]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const { error } = await supabase().from("listings").insert({
      slug: makeSlug(f.name), kind: f.kind, owner_id: uid, name: f.name.trim(), status: "pending", plan: "start",
      whatsapp: f.whatsapp.trim() || null, phone: f.phone.trim() || null,
      data: {
        type: f.kind === "stay" ? f.type : undefined,
        car: f.kind === "driver" ? f.car.trim() || undefined : undefined,
        year: f.kind === "driver" ? f.year.replace(/\D/g, "").slice(0, 4) || undefined : undefined,
        seats: f.kind === "driver" ? f.seats.trim() || undefined : undefined,
        plate: f.kind === "driver" ? f.plate.trim() || undefined : undefined,
        village: f.village || undefined,
        priceFrom: parseInt(f.priceFrom.replace(/\D/g, ""), 10) || undefined,
        description: f.description.trim() || undefined,
      },
    });
    setBusy(false);
    if (error) setMsg(error.message);
    else { setMsg(t("createdPending")); setShow(false); setF({ name: "", kind: "stay", type: "guest", village: "", whatsapp: "", phone: "", priceFrom: "", description: "", car: "", year: "", seats: "", plate: "" }); onDone(); }
  }

  return (
    <section className="acc-sec">
      <h2>{t("newTitle")}</h2>
      {!show ? (
        <button className="btn sm ghost" onClick={() => setShow(true)}>{t("newButton")}</button>
      ) : (
        <form onSubmit={create} className="acc-form">
          <div className="acc-row">
            <label>{t("fName")}<input required value={f.name} onChange={set("name")} /></label>
            <label>{t("fKind")}
              <select value={f.kind} onChange={set("kind")}>
                <option value="stay">{t("kindStay")}</option>
                <option value="driver">{t("kindDriver")}</option>
              </select>
            </label>
            {f.kind === "stay" && (
              <label>{t("fType")}
                <select value={f.type} onChange={set("type")}>
                  {STAY_TYPE_KEYS.map((k) => <option key={k} value={k}>{tt(k)}</option>)}
                </select>
              </label>
            )}
            <label>{t("fVillage")}
              <select required value={f.village} onChange={set("village")}>
                <option value="">—</option>
                {[...villages].sort((a, b) => (a.name[locale] ?? a.name.ru).localeCompare(b.name[locale] ?? b.name.ru)).map((v) => (
                  <option key={v.slug} value={v.slug}>{v.name[locale] ?? v.name.ru}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="acc-row">
            <label>WhatsApp<input required value={f.whatsapp} onChange={set("whatsapp")} placeholder="+996 555 123 456" /></label>
            <label>{t("fPhone")}<input value={f.phone} onChange={set("phone")} /></label>
            {f.kind === "stay" && <label>{t("fPrice")}<input inputMode="numeric" value={f.priceFrom} onChange={set("priceFrom")} placeholder="2000" /></label>}
          </div>
          {f.kind === "driver" && (
            <div className="acc-row">
              <label>{t("fCar")}<input required value={f.car} onChange={set("car")} placeholder="Toyota Alphard" /></label>
              <label>{t("fYear")}<input inputMode="numeric" maxLength={4} value={f.year} onChange={set("year")} placeholder="2015" /></label>
              <label>{t("fSeats")}<input inputMode="numeric" value={f.seats} onChange={set("seats")} placeholder="6" /></label>
              <label>{t("fPlate")}<input value={f.plate} onChange={set("plate")} placeholder="01KG123ABC" /></label>
            </div>
          )}
          <label>{t("fDescription")}<textarea rows={4} value={f.description} onChange={set("description")} /></label>
          <div className="acc-actions">
            <button className="btn sm" disabled={busy}>{t("create")}</button>
            <button type="button" className="btn sm ghost" onClick={() => setShow(false)}>{t("cancel")}</button>
          </div>
        </form>
      )}
      {msg && <p className="muted">{msg}</p>}
    </section>
  );
}
